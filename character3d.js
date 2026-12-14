// =====================================================================
//  CHARACTERS ON THE GRASS: turns a drawn character (front + back, part by part) into a little 3D paper figure.
//
//  buildCharacter(skin) -> { group, height, eye, update(dt, { speed, airborne }) }
//    - every body part is a flat picture with a front and a back side
//    - the parts are put together from where the ink actually is: the legs stand on the ground, the body sits on the legs,
//      the head on the body, the hair over the head, the arms hang from the shoulders
//    - so longer legs / a taller body make a taller character (height = the size of its collision body, eye = where its eyes are)
//    - simple animations that work for any drawing: walking (legs + arms swing), standing (breathing), in the air (arms up)
//  The character faces -z (turn the group to face somewhere else).
// =====================================================================
import * as THREE from 'https://unpkg.com/three@0.127.0/build/three.module.js'
import { PART_SIZES, DEFAULT_CHARACTER, HAIR_OFFSET, OLD_HAIR_SIZE } from './characterDefault.js'

// the pictures are shown a little darker than drawn: the dreamy glow on the grass would wash pale colours out to white otherwise
const SHADE = 0xb4b4b4

// ---- standing in water ----
// Every part of a character is a see-through picture, and the pond's surface is see-through too: the order they were drawn in
// depended on distance, so some parts (hair, legs) were covered by the water and others were not. Now the water is always drawn first
// and every part tints itself the same way below the water line (grassWorld fills in these numbers once the pond is known).
export const WATER = {
    top: { value: -1e9 },                                   // height of the water surface
    box: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) },    // the pond: min x, min z, max x, max z
    tint: { value: new THREE.Color(0x3340d0) },
}
function underwater(material) {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uWTop = WATER.top; shader.uniforms.uWBox = WATER.box; shader.uniforms.uWTint = WATER.tint
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldC;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldC = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldC;\nuniform float uWTop;\nuniform vec4 uWBox;\nuniform vec3 uWTint;')
            .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
                {
                    float depthBelow = uWTop - vWorldC.y;
                    float inPond = step(uWBox.x, vWorldC.x) * step(vWorldC.x, uWBox.z) * step(uWBox.y, vWorldC.z) * step(vWorldC.z, uWBox.w);
                    float k = inPond * smoothstep(0.0, 0.05, depthBelow) * clamp(0.4 + depthBelow * 1.1, 0.4, 0.75);
                    diffuseColor.rgb = mix(diffuseColor.rgb, uWTint, k);
                    diffuseColor.a *= 1.0 - 0.3 * k;
                }`)
    }
    return material
}

export const PX = 0.019                 // room units per little pixel of a drawing (the default man is about 1.65 tall)
export { DEFAULT_CHARACTER }

const loadImage = (url) => new Promise((resolve) => {
    if (!url) return resolve(null)
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => resolve(null)
    im.src = url
})

// where the ink is in a picture: { x0, y0, x1, y1 } (inclusive), or null when it is empty
export function inkBox(source, w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'); g.drawImage(source, 0, 0)
    const d = g.getImageData(0, 0, w, h).data
    let x0 = w, y0 = h, x1 = -1, y1 = -1
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    return x1 < 0 ? null : { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

// soft joints: the end of a part that joins the body fades out over a few pixels, so the joins don't look cut.
// fade = { edge: 'top' | 'bottom' | 'left' | 'right', px }
function fadedCopy(image, size, fade) {
    const [w, h] = size
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'); g.drawImage(image, 0, 0)
    if (!fade) return c
    const b = inkBox(c, w, h)
    if (!b) return c
    const img = g.getImageData(0, 0, w, h), d = img.data
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dist = fade.edge === 'top' ? y - b.y0 : fade.edge === 'bottom' ? b.y1 - y : fade.edge === 'left' ? x - b.x0 : b.x1 - x
        if (dist < fade.px) d[(y * w + x) * 4 + 3] *= Math.max(0.15, (dist + 1) / (fade.px + 1))
    }
    g.putImageData(img, 0, 0)
    return c
}

// dither joints: where a part in front overlaps the part behind it near their joint (an arm over the body, the chin over
// the neck), the front part breaks up into a screen-door dot pattern, the closer to the joint the fewer dots. The part
// behind shows through the gaps, so the two outlines melt into one instead of one hard line cutting over the other.
// It only happens where the part behind really has ink, so nothing turns see-through, and the more an arm swings over
// the body the more of it dithers.
// joint = { at: Object3D whose origin is the joint, r: radius in little pixels, behind: the mesh behind (same side) }
const DITHER_DOT = 2                       // screen pixels per dither dot
function ditherJoint(material, joint) {
    const u = {
        uJoint: { value: new THREE.Vector4(0, -1e5, 0, 0.0001) },
        uBehind: { value: null },
        uBehindInv: { value: new THREE.Matrix4() },
        uBehindSize: { value: new THREE.Vector2(1, 1) },
    }
    const waterHook = material.onBeforeCompile          // (the water tint set up in sidePlane / the hair: keep it, this part adds to it)
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, u)
        shader.vertexShader = 'varying vec3 vJointWorld;\n' + shader.vertexShader.replace('#include <project_vertex>',
            '#include <project_vertex>\nvJointWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = `varying vec3 vJointWorld;
            uniform vec4 uJoint;
            uniform sampler2D uBehind;
            uniform mat4 uBehindInv;
            uniform vec2 uBehindSize;
            float jointBayer(vec2 p) {          // 4x4 Bayer matrix, 0..1
                vec2 q = mod(floor(p), 4.0);
                vec4 r = q.y < 0.5 ? vec4(0., 8., 2., 10.) : q.y < 1.5 ? vec4(12., 4., 14., 6.) : q.y < 2.5 ? vec4(3., 11., 1., 9.) : vec4(15., 7., 13., 5.);
                float m = q.x < 0.5 ? r.x : q.x < 1.5 ? r.y : q.x < 2.5 ? r.z : r.w;
                return (m + 0.5) / 16.0;
            }
` + shader.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
            {
                float f = clamp(distance(vJointWorld, uJoint.xyz) / uJoint.w, 0.0, 1.0);
                if (f < 1.0) {
                    vec2 buv = (uBehindInv * vec4(vJointWorld, 1.0)).xy / uBehindSize + 0.5;
                    float behind = (buv.x > 0.0 && buv.x < 1.0 && buv.y > 0.0 && buv.y < 1.0) ? texture2D(uBehind, buv).a : 0.0;
                    float keep = mix(0.15, 1.0, f * f * (3.0 - 2.0 * f));
                    if (behind > 0.5 && keep < jointBayer(gl_FragCoord.xy / ${DITHER_DOT.toFixed(1)})) discard;
                }
            }`)
        if (waterHook) waterHook(shader)
    }
    const tmp = new THREE.Vector3()
    return function update() {           // before the mesh draws: where the joint and the part behind are right now
        const b = joint.behind
        joint.at.getWorldPosition(tmp); u.uJoint.value.set(tmp.x, tmp.y, tmp.z, joint.r * PX)
        u.uBehind.value = b.material.map
        u.uBehindInv.value.copy(b.matrixWorld).invert()
        u.uBehindSize.value.set(b.geometry.parameters.width, b.geometry.parameters.height)
    }
}

function texture(image) {
    const t = new THREE.Texture(image)
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false
    t.encoding = THREE.sRGBEncoding
    t.needsUpdate = true
    return t
}

// one side of one part: a flat picture placed so that point (ax, ay) of the picture (in little pixels) sits at the parent's origin
// depth = how far in front of the body this part sits (arms in front, legs tucked behind), order = drawing order (soft edges blend over what is behind)
function sidePlane(image, size, ax, ay, back, depth = 0.002, fade = null, order = 0) {
    const [w, h] = size
    const material = underwater(new THREE.MeshBasicMaterial({ map: texture(fadedCopy(image, size, fade)), color: SHADE, transparent: true, alphaTest: 0.04, side: THREE.FrontSide }))
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * PX, h * PX), material)
    mesh.renderOrder = order
    // a picture's x runs left to right as you look at it. The front side is seen from in front (it is turned round),
    // the back side from behind.
    const sx = (ax - w / 2) * PX, sy = (h / 2 - ay) * PX
    if (back) { mesh.position.set(-sx, -sy, depth) }
    else { mesh.rotation.y = Math.PI; mesh.position.set(sx, -sy, -depth) }
    return mesh
}

// ---------- hair: a chain of stiff little bands ----------
// The hair picture is cut into thin bands. From the middle of the head upwards the bands bounce and sway like before, but
// the effect fades out towards the middle (the middle of the head is anchored). From the middle of the head downwards the bands
// hang from each other like a chain: each one follows the one above it a little late, so the hair wiggles and swings.
const HAIR_BAND = 3                                  // little pixels per band
function hairChain(cy, H) {
    const up = [cy]; while (up[up.length - 1] > 0) up.push(Math.max(0, up[up.length - 1] - HAIR_BAND))          // rows (from the middle up to the top edge)
    const down = [cy]; while (down[down.length - 1] < H) down.push(Math.min(H, down[down.length - 1] + HAIR_BAND))   // rows (from the middle down to the bottom edge)
    const n = down.length - 1
    return { cy, H, up, down, n, phi: new Float32Array(n + 1), psi: new Float32Array(n + 1), omega: new Float32Array(n + 1), omegaZ: new Float32Array(n + 1), seed: Math.random() * 6.28 }
}
// one side of the hair as a strip of rows: only the two edges of every row are real vertices, the picture is stretched between them
function hairRibbon(image, chain, ax, ay, back) {
    const { up, down, H } = chain, W = image.width
    const rows = [...up.slice().reverse(), ...down.slice(1)]                 // every row boundary, top to bottom
    const upCount = up.length                                                  // rows[0 .. upCount-1] are the upper ones (the last one is the middle of the head)
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(rows.length * 2 * 3), uv = new Float32Array(rows.length * 2 * 2), index = []
    rows.forEach((py, i) => { uv.set([0, 1 - py / H, 1, 1 - py / H], i * 4) })
    for (let i = 0; i < rows.length - 1; i++) {
        const a = i * 2, b = i * 2 + 1, c = i * 2 + 2, d = i * 2 + 3            // top left, top right, bottom left, bottom right (as the viewer sees them)
        index.push(a, c, b, c, d, b)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index)
    const material = underwater(new THREE.MeshBasicMaterial({ map: texture(fadedCopy(image, [W, H], null)), color: SHADE, transparent: true, alphaTest: 0.04, side: THREE.FrontSide }))
    const mesh = new THREE.Mesh(g, material)
    mesh.renderOrder = 4; mesh.frustumCulled = false
    // the back is seen from behind (x runs left to right), the front from in front (x is mirrored)
    const sx = back ? 1 : -1, z = back ? 0.007 : -0.007
    const uL = sx * (0 - ax) * PX, uR = sx * (W - ax) * PX                     // sideways distance of the left / right edge from the middle line
    const cy = (ay - chain.cy) * PX                                              // the middle of the head (height, in the head's space)
    function shape(bounce) {
        const sway = bounce.sway + bounce.y * 2
        // above the middle of the head: swing and lift as before, but the effect grows from nothing at the middle to its full size at the top edge
        for (let i = 0; i < upCount; i++) {
            const d = chain.cy - rows[i], f = chain.cy > 0 ? d / chain.cy : 0
            const th = sway * f, c = Math.cos(th), sn = Math.sin(th), yy = d * PX
            const lift = bounce.y * f
            let o = (i * 2) * 3
            pos[o] = uL * c - yy * sn; pos[o + 1] = cy + uL * sn + yy * c + lift; pos[o + 2] = z
            o += 3
            pos[o] = uR * c - yy * sn; pos[o + 1] = cy + uR * sn + yy * c + lift; pos[o + 2] = z
        }
        // from the middle down: a chain of stiff bands, each leaning at its own angle
        let px = 0, py = cy, pz = 0
        for (let j = 0; j <= chain.n; j++) {
            let ang = 0
            if (j > 0) {
                const len = (down[j] - down[j - 1]) * PX, phi = chain.phi[j], psi = chain.psi[j]
                px += len * Math.sin(phi); py -= len * Math.cos(phi) * Math.cos(psi); pz += len * Math.sin(psi)
                ang = j < chain.n ? (phi + chain.phi[j + 1]) / 2 : phi
            }
            const c = Math.cos(ang), sn = Math.sin(ang), i = upCount - 1 + j
            let o = (i * 2) * 3
            pos[o] = px + uL * c; pos[o + 1] = py + uL * sn; pos[o + 2] = z + pz
            o += 3
            pos[o] = px + uR * c; pos[o + 1] = py + uR * sn; pos[o + 2] = z + pz
        }
        g.attributes.position.needsUpdate = true
    }
    return { mesh, shape }
}

// the chain's motion: every band follows the one above it with a delay (a spring), is pulled back towards hanging straight down,
// and is pushed by the walking sway and a little breeze that runs down the hair
function stepChain(chain, dt, t, drive) {
    const n = chain.n
    const K = 200, C = 28, G = 55
    for (let j = 1; j <= n; j++) {
        const along = j / n
        const wave = Math.sin(t * 2.3 - j * 0.32 + chain.seed) * (0.5 + 1.2 * drive.move) * along
        const breeze = Math.sin(j * 1.7 + chain.seed) * drive.bump * 0.5 * along
        // sideways (x): the hair trails behind when the body moves / turns, and is flung out by speeding up or turning fast
        const pushX = (drive.sway * 5.5 + wave * 1.5 + breeze * 1.5 - drive.vx * 6 - drive.ax * 0.2 - drive.yaw * 4.5) * along
        // forwards / backwards (z): the same
        const pushZ = (-drive.vz * 6 - drive.az * 0.2 + wave * 0.6) * along
        for (const [ang, om, push] of [[chain.phi, chain.omega, pushX], [chain.psi, chain.omegaZ, pushZ]]) {
            const parent = ang[j - 1], parentV = j > 1 ? om[j - 1] : 0
            om[j] += (-K * (ang[j] - parent) - C * (om[j] - parentV) - G * ang[j] + push) * dt
            ang[j] += om[j] * dt
            if (ang[j] > 0.9) { ang[j] = 0.9; om[j] *= 0.5 } else if (ang[j] < -0.9) { ang[j] = -0.9; om[j] *= 0.5 }
            const rel = ang[j] - parent
            if (rel > 0.5) { ang[j] = parent + 0.5; om[j] *= 0.5 } else if (rel < -0.5) { ang[j] = parent - 0.5; om[j] *= 0.5 }
        }
    }
}

export async function buildCharacter(skin) {
    skin = skin || DEFAULT_CHARACTER
    const parts = Object.keys(PART_SIZES)
    const img = { front: {}, back: {} }
    await Promise.all(['front', 'back'].flatMap((side) => parts.map(async (p) => { img[side][p] = await loadImage(skin[side] && skin[side][p]) })))
    // a part with nothing drawn on either side falls back to the default man's part (so nobody can be invisible by accident)
    for (const p of parts) if (p !== 'hair' && !img.front[p] && !img.back[p]) {
        img.front[p] = await loadImage(DEFAULT_CHARACTER.front[p]); img.back[p] = await loadImage(DEFAULT_CHARACTER.back[p])
    }
    for (const side of ['front', 'back']) {
        const old = img[side].hair
        if (old && old.width === OLD_HAIR_SIZE[0] && old.height === OLD_HAIR_SIZE[1]) {
            const c = document.createElement('canvas'); [c.width, c.height] = PART_SIZES.hair
            c.getContext('2d').drawImage(old, HAIR_OFFSET[0], HAIR_OFFSET[1]); img[side].hair = c
        }
    }
    // the hair box may have been made bigger (each side, top, bottom): its pictures are bigger and the box starts further out from the head
    const hb = Array.isArray(skin.hairBox) && skin.hairBox.length === 3 ? skin.hairBox.map((n) => Math.max(0, Math.round(Number(n)) || 0)) : [0, 0, 0]
    const hairOff = [HAIR_OFFSET[0] + hb[0], HAIR_OFFSET[1] + hb[1]]
    const sizeOf = (p, side) => (p === 'hair' && img[side].hair ? [img[side].hair.width, img[side].hair.height] : PART_SIZES[p])
    const box = { front: {}, back: {} }
    for (const side of ['front', 'back']) for (const p of parts) box[side][p] = img[side][p] ? inkBox(img[side][p], ...sizeOf(p, side)) : null
    const fb = (p) => box.front[p] || box.back[p]        // the size of a part, from whichever side has ink

    // body measurements (in little pixels) from the drawing
    const legLen = Math.max(fb('legR') ? fb('legR').h : 20, fb('legL') ? fb('legL').h : 20)
    const torsoH = fb('torso') ? fb('torso').h : 30, torsoW = fb('torso') ? fb('torso').w : 30
    const headH = fb('head') ? fb('head').h : 30
    const hipY = legLen * PX, shoulderY = hipY + (torsoH - 6) * PX, neckY = hipY + (torsoH - 1) * PX
    const hipX = Math.max(2, torsoW * 0.2) * PX, shoulderX = Math.max(3, torsoW / 2 - 5) * PX

    const group = new THREE.Group()
    const body = new THREE.Group()          // everything that bobs while breathing / walking
    group.add(body)
    const pivots = {}

    // add both sides of a part to `parent`; anchor(side, inkbox) -> the point of the picture (little pixels) that goes on parent's origin
    // how each part joins: how far in front it sits, when it is drawn, and (for parts in front of the body) the joint
    // where it dithers into the body behind it: at = the joint's pivot, r = how far the dots reach (little pixels)
    const joint = {}                         // filled in below as the pivots are made: name -> Object3D at the joint
    const JOIN = {
        torso: { depth: 0.003, order: 1 },
        legR: { depth: 0.001, order: 0 },
        legL: { depth: 0.001, order: 0 },
        head: { depth: 0.003, order: 2, dither: { at: 'neck', r: 6 } },
        armR: { depth: 0.005, order: 3, dither: { at: 'armR', r: 11 } },
        armL: { depth: 0.005, order: 3, dither: { at: 'armL', r: 11 } },
    }
    const meshes = {}                        // part -> { front, back } meshes
    function addPart(p, parent, anchor) {
        for (const side of ['front', 'back']) {
            const im = img[side][p], b = box[side][p]
            if (!im || !b) continue
            const [ax, ay] = anchor(side, b)
            const j = JOIN[p] || {}
            const mesh = sidePlane(im, PART_SIZES[p], ax, ay, side === 'back', j.depth, null, j.order || 0)
            parent.add(mesh); (meshes[p] = meshes[p] || {})[side] = mesh
        }
    }
    // legs hang from the hips (ink top at the hip)
    for (const [p, x] of [['legR', hipX], ['legL', -hipX]]) {
        const pivot = new THREE.Group(); pivot.position.set(x, hipY, 0); body.add(pivot); pivots[p] = pivot
        addPart(p, pivot, (side, b) => [(b.x0 + b.x1 + 1) / 2, b.y0])
    }
    // the body stands on the hips (ink bottom at the hip, one pixel of overlap)
    const torso = new THREE.Group(); torso.position.set(0, hipY - PX, 0); body.add(torso); pivots.torso = torso
    addPart('torso', torso, (side, b) => [(b.x0 + b.x1 + 1) / 2, b.y1 + 1])
    // the head (and hair over it) sits on the neck
    const head = new THREE.Group(); head.position.set(0, neckY - PX, 0); body.add(head); pivots.head = head
    joint.neck = head
    const headAnchor = (side, b) => [(b.x0 + b.x1 + 1) / 2, b.y1 + 1]
    addPart('head', head, headAnchor)
    // hair: a strip per side that bends (see hairRibbon): the middle of the head is where it is anchored
    const hairGroup = new THREE.Group(); head.add(hairGroup)
    const ribbons = [], chains = new Map()
    for (const side of ['front', 'back']) {
        const im = img[side].hair, hb2 = box[side].hair, b = box[side].head || fb('head')
        if (!im || !hb2 || !b) continue
        const [hx, hy] = headAnchor(side, b)                       // the head's anchor point, in the hair picture (the hair box sits over the head: see HAIR_OFFSET)
        const ax = hx + hairOff[0], ay = hy + hairOff[1]
        const mid = Math.max(HAIR_BAND, Math.min(im.height - HAIR_BAND, ay - b.h * 0.5))      // the middle of the head
        const key = mid + '|' + im.height
        if (!chains.has(key)) chains.set(key, hairChain(mid, im.height))
        const r = hairRibbon(im, chains.get(key), ax, ay, side === 'back')
        hairGroup.add(r.mesh); ribbons.push(r)
    }
    // arms: from the shoulders, the hand end outwards; they hang down a bit and swing
    for (const [p, x, dir] of [['armR', shoulderX, 1], ['armL', -shoulderX, -1]]) {
        const swing = new THREE.Group(); swing.position.set(x, shoulderY, 0); body.add(swing)
        const down = new THREE.Group(); swing.add(down)
        pivots[p] = { swing, down, dir }
        joint[p] = down                     // the arm's inner end sits on this group's origin
        // the end of the arm that touches the body: for the right arm that is the right end of its front picture, the left end from behind
        addPart(p, down, (side, b) => {
            const inner = (p === 'armR') === (side === 'front') ? b.x1 + 1 : b.x0
            return [inner, (b.y0 + b.y1 + 1) / 2]
        })
    }

    // dithered joints: each front part melts into the body picture on the same side
    for (const p in JOIN) {
        const dj = JOIN[p].dither
        if (!dj || !meshes[p]) continue
        for (const side of ['front', 'back']) {
            const m = meshes[p][side], behind = meshes.torso && meshes.torso[side]
            if (m && behind) m.onBeforeRender = ditherJoint(m.material, { at: joint[dj.at], r: dj.r, behind })
        }
    }

    const height = (legLen + torsoH + headH - 2) * PX
    const eye = hipY + (torsoH - 1) * PX + headH * 0.55 * PX
    let phase = 0, t = 0, air = 0, move = 0
    const pose = { sit: 0, lay: 0, dance: 0 }          // how far into each pose the figure is (0-1), eased in and out
    // hair bounce: a little spring that the head's ups and downs set going
    const hair = { y: 0, vy: 0, lastY: 0, lastV: 0, sway: 0 }
    // how the whole figure moves through the world (and turns: the camera turns the player): the hair is thrown about by it
    const track = { has: false, p: new THREE.Vector3(), yaw: 0, v: new THREE.Vector3(), a: new THREE.Vector3(), yawRate: 0 }
    const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpE = new THREE.Euler()
    function trackMotion(dt) {
        group.updateWorldMatrix(true, false)
        head.getWorldPosition(tmpP); group.getWorldQuaternion(tmpQ)
        tmpE.setFromQuaternion(tmpQ, 'YXZ')
        if (!track.has) { track.has = true; track.p.copy(tmpP); track.yaw = tmpE.y; return }
        tmpV.copy(tmpP).sub(track.p).divideScalar(dt)                       // world velocity
        let dy = tmpE.y - track.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI
        track.p.copy(tmpP); track.yaw = tmpE.y
        if (tmpV.length() > 25 || Math.abs(dy) / dt > 25) { track.v.set(0, 0, 0); track.a.set(0, 0, 0); track.yawRate = 0; return }     // (a jump to somewhere else: ignore)
        tmpV.applyQuaternion(tmpQ.invert())                                   // ... as the figure sees it: x sideways, z forwards / backwards
        const k = Math.min(1, dt * 10)
        const nv = track.v.clone().lerp(tmpV, k)
        track.a.copy(nv).sub(track.v).divideScalar(dt); track.v.copy(nv)
        track.yawRate += (dy / dt - track.yawRate) * k
    }
    function update(dt, state = {}) {
        t += dt
        const speed = state.speed || 0
        move += ((speed > 0.2 ? 1 : 0) - move) * Math.min(1, dt * 8)
        air += ((state.airborne ? 1 : 0) - air) * Math.min(1, dt * 10)
        phase += dt * (4 + Math.min(speed, 6) * 2.2)
        const s = Math.sin(phase) * move * (1 - air)
        pivots.legR.rotation.x = s * 0.55
        pivots.legL.rotation.x = -s * 0.55
        for (const k of ['armR', 'armL']) {
            const a = pivots[k]
            a.swing.rotation.x = (k === 'armR' ? -s : s) * 0.5
            a.down.rotation.z = -a.dir * (1.25 * (1 - air) + 0.25 * air) + a.dir * Math.sin(t * 1.7) * 0.03 * (1 - move)   // hanging down; up in the air
        }
        pivots.legR.rotation.z = air * 0.18; pivots.legL.rotation.z = -air * 0.18
        body.position.y = Math.abs(Math.sin(phase)) * 0.03 * move + Math.sin(t * 2) * 0.006 * (1 - move)   // bounce while walking, breathe while standing
        pivots.head.rotation.z = Math.sin(t * 1.3) * 0.02 * (1 - move)
        // ---- poses: Z sit on the floor, X lie down, C dance (the walk / breathing above is blended out as a pose blends in) ----
        {
            const want = state.emote || 0, k = Math.min(1, dt * 7)
            pose.sit += ((want === 1 ? 1 : 0) - pose.sit) * k
            pose.lay += ((want === 2 ? 1 : 0) - pose.lay) * k
            pose.dance += ((want === 3 ? 1 : 0) - pose.dance) * k
            const any = Math.max(pose.sit, pose.lay, pose.dance)
            if (any > 0.002) {
                const mix = (a, b, w) => a + (b - a) * w
                // sitting: hips down to the floor, legs straight out in front, arms resting
                const drop = Math.max(0, hipY - 0.11)
                body.position.y = mix(body.position.y, -drop, pose.sit)
                pivots.legR.rotation.x = mix(pivots.legR.rotation.x, 1.5, pose.sit); pivots.legL.rotation.x = mix(pivots.legL.rotation.x, 1.5, pose.sit)
                pivots.legR.rotation.z = mix(pivots.legR.rotation.z, 0.12, pose.sit); pivots.legL.rotation.z = mix(pivots.legL.rotation.z, -0.12, pose.sit)
                for (const k2 of ['armR', 'armL']) { const a = pivots[k2]; a.swing.rotation.x = mix(a.swing.rotation.x, -0.5, pose.sit); a.down.rotation.z = mix(a.down.rotation.z, -a.dir * 1.0, pose.sit) }
                // lying: the whole body tips over onto its back, head towards the back, centred on where you are
                body.rotation.x = pose.lay * (Math.PI / 2)
                body.position.z = -height * 0.5 * pose.lay
                body.position.y += 0.035 * pose.lay
                for (const k2 of ['armR', 'armL']) { const a = pivots[k2]; a.down.rotation.z = mix(a.down.rotation.z, -a.dir * 1.35, pose.lay) }
                // dancing: bouncing on the beat, hips swaying, arms up and swinging, little steps
                const beat = t * 7.5, d = pose.dance
                body.position.y += (Math.abs(Math.sin(beat)) * 0.07 + 0.02) * d
                body.rotation.y = Math.sin(beat * 0.5) * 0.45 * d
                body.rotation.z = Math.sin(beat * 0.5 + 1) * 0.1 * d
                pivots.legR.rotation.x = mix(pivots.legR.rotation.x, Math.sin(beat) * 0.55, d); pivots.legL.rotation.x = mix(pivots.legL.rotation.x, -Math.sin(beat) * 0.55, d)
                for (const k2 of ['armR', 'armL']) {
                    const a = pivots[k2], side = k2 === 'armR' ? 1 : -1
                    a.down.rotation.z = mix(a.down.rotation.z, -a.dir * (2.5 + Math.sin(beat + side) * 0.35), d)       // up in the air
                    a.swing.rotation.x = mix(a.swing.rotation.x, Math.sin(beat * 0.5 + side * 1.6) * 0.7, d)
                }
                pivots.head.rotation.z += Math.sin(beat * 0.5) * 0.14 * d
            } else { body.rotation.x = 0; body.rotation.y = 0; body.rotation.z = 0; body.position.z = 0 }
        }
        if (dt > 0) {
            const y = body.position.y + air * 0.02
            const v = (y - hair.lastY) / dt, a = THREE.MathUtils.clamp((v - hair.lastV) / dt, -40, 40)
            hair.lastY = y; hair.lastV = v
            hair.vy += (-260 * hair.y - 9 * hair.vy - a * 0.9) * dt         // spring pulled back to rest, pushed by the head's bumps
            hair.y = THREE.MathUtils.clamp(hair.y + hair.vy * dt, -0.025, 0.025)
            trackMotion(dt)
            const lag = THREE.MathUtils.clamp(-track.v.x * 0.035 - track.yawRate * 0.05, -0.35, 0.35)       // the top of the hair is thrown the opposite way
            hair.sway += (Math.sin(phase * 0.5) * 0.05 * move + lag - hair.sway) * Math.min(1, dt * 8)
            const drive = { move, sway: Math.sin(phase * 0.5) * move + Math.sin(t * 1.1) * 0.12, bump: THREE.MathUtils.clamp(a * 0.02, -1, 1),
                vx: track.v.x, vz: track.v.z, ax: THREE.MathUtils.clamp(track.a.x, -60, 60), az: THREE.MathUtils.clamp(track.a.z, -60, 60), yaw: THREE.MathUtils.clamp(track.yawRate, -8, 8) }
            const sub = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 120)))), h2 = Math.min(dt, 1 / 30) / sub      // (small steps keep the springs stable)
            for (const c of chains.values()) for (let q = 0; q < sub; q++) stepChain(c, h2, t, drive)
        }
        for (const r of ribbons) r.shape(hair)
    }
    update(0)
    return { group, height, eye, update, pose }
}
