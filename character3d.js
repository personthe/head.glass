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
// the dances (hold C in the grass to choose). Emote 3 = the first one; the others are 10 + their number (so the old "3 = dancing" still means the first dance)
export const DANCES = ['Groove', 'Wave', 'Robot', 'Disco', 'Jacks', 'Spin', 'Flail', 'Hype', 'Sway']
export const danceEmote = (i) => (i <= 0 ? 3 : 10 + i)
export const danceIndex = (emote) => (emote >= 10 ? Math.min(DANCES.length - 1, emote - 10) : 0)
export const isDanceEmote = (emote) => emote === 3 || (emote >= 10 && emote < 10 + DANCES.length)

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

// where the ink is sideways in a band of rows (ya .. yb, inclusive) of a picture: { x0, x1 } or null
function inkCols(source, w, h, ya, yb) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'); g.drawImage(source, 0, 0)
    const d = g.getImageData(0, 0, w, h).data
    let x0 = w, x1 = -1
    for (let y = Math.max(0, ya); y <= Math.min(h - 1, yb); y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x }
    return x1 < 0 ? null : { x0, x1 }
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
    return { cy, H, up, down, n, phi: new Float32Array(n + 1), psi: new Float32Array(n + 1), omega: new Float32Array(n + 1), omegaZ: new Float32Array(n + 1), st: new Float32Array(n + 1), sv: new Float32Array(n + 1), seed: Math.random() * 6.28 }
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
    mesh.renderOrder = 4
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), (W + H) * PX * 1.3 + 0.5)      // (the hair moves every frame, so it gets a roomy fixed sphere instead of one worked out again each time: it is skipped when it is off screen)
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
                const len = (down[j] - down[j - 1]) * PX * (1 + chain.st[j]), phi = chain.phi[j], psi = chain.psi[j]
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
function stepAxis(ang, om, j, parent, parentV, push, dt) {
    const K = 200, C = 28, G = 55
    om[j] += (-K * (ang[j] - parent) - C * (om[j] - parentV) - G * ang[j] + push) * dt
    ang[j] += om[j] * dt
    if (ang[j] > 0.9) { ang[j] = 0.9; om[j] *= 0.5 } else if (ang[j] < -0.9) { ang[j] = -0.9; om[j] *= 0.5 }
    const rel = ang[j] - parent
    if (rel > 0.5) { ang[j] = parent + 0.5; om[j] *= 0.5 } else if (rel < -0.5) { ang[j] = parent - 0.5; om[j] *= 0.5 }
}
function stepChain(chain, dt, t, drive) {
    const n = chain.n, phi = chain.phi, psi = chain.psi, omega = chain.omega, omegaZ = chain.omegaZ
    for (let j = 1; j <= n; j++) {
        const along = j / n
        const wave = Math.sin(t * 2.3 - j * 0.32 + chain.seed) * (0.5 + 1.2 * drive.move) * along
        const breeze = Math.sin(j * 1.7 + chain.seed) * drive.bump * 0.5 * along
        // sideways (x): the hair trails behind when the body moves / turns, and is flung out by speeding up or turning fast
        const pushX = (drive.sway * 5.5 + wave * 1.5 + breeze * 1.5 - drive.vx * 6 - drive.ax * 0.2 - drive.yaw * 4.5) * along
        // forwards / backwards (z): the same
        const pushZ = (-drive.vz * 6 - drive.az * 0.2 + wave * 0.6) * along
        stepAxis(phi, omega, j, phi[j - 1], j > 1 ? omega[j - 1] : 0, pushX, dt)
        stepAxis(psi, omegaZ, j, psi[j - 1], j > 1 ? omegaZ[j - 1] : 0, pushZ, dt)
        // up and down: every band is a little spring that stretches when the head speeds up (a jump, a step) and squashes when it stops (landing, crouching), then bounces back
        const st = chain.st, sv = chain.sv
        sv[j] += (-95 * st[j] - 7 * sv[j] + (drive.ay * 0.62 + Math.sin(t * 9 - j * 0.5 + chain.seed) * drive.move * 0.9) * (0.35 + 0.65 * along)) * dt
        st[j] += sv[j] * dt
        if (st[j] > 0.5) { st[j] = 0.5; sv[j] *= 0.5 } else if (st[j] < -0.35) { st[j] = -0.35; sv[j] *= 0.5 }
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
    // legs: each hangs from the middle of its THIGH (the top few rows of the drawing, not the middle of the whole drawing: a foot pointing out would drag the leg with it),
    // and the two are spaced from where the body ends at the hips, but never so close that the thighs overlap
    const legTop = (p, side) => {
        const im = img[side][p], b = box[side][p]
        if (!im || !b) return null
        const c = inkCols(im, ...PART_SIZES[p], b.y0, b.y0 + Math.max(1, Math.min(5, Math.floor(b.h / 4))))
        return c ? { cx: (c.x0 + c.x1 + 1) / 2, w: c.x1 - c.x0 + 1 } : null
    }
    const legCx = (p, side, b) => { const t = legTop(p, side); return t ? t.cx : (b.x0 + b.x1 + 1) / 2 }
    let hipX = Math.max(2, torsoW * 0.2) * PX
    {
        const side = img.front.torso ? 'front' : 'back', tb = box[side].torso
        let bottomW = torsoW
        if (tb && img[side].torso) { const c = inkCols(img[side].torso, ...PART_SIZES.torso, tb.y1 - 3, tb.y1); if (c) bottomW = c.x1 - c.x0 + 1 }     // (the hips: the last rows of the body)
        const tr = legTop('legR', 'front') || legTop('legR', 'back'), tl = legTop('legL', 'front') || legTop('legL', 'back')
        const need = ((tr ? tr.w : 6) + (tl ? tl.w : 6)) / 4 + 0.5                           // half the distance between the leg centres at least
        hipX = Math.max(need, Math.max(2, bottomW * 0.25)) * PX
    }
    const shoulderX = Math.max(3, torsoW / 2 - 5) * PX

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
    // each leg is two pictures (thigh and shin) joined at a knee that sits half way down the drawn leg, so it can bend when you crouch
    const legInk = Math.max(fb('legR') ? fb('legR').h : 0, fb('legL') ? fb('legL').h : 0)
    const kneeDown = legInk >= 6 ? Math.round(legInk / 2) : 0                  // how many little pixels below the hip the knee is (0 = a leg too small to bend)
    for (const [p, x] of [['legR', hipX], ['legL', -hipX]]) {
        const pivot = new THREE.Group(); pivot.position.set(x, hipY, 0); body.add(pivot); pivots[p] = pivot
        if (!kneeDown) { addPart(p, pivot, (side, b) => [legCx(p, side, b), b.y0]); continue }
        const knee = new THREE.Group(); knee.position.set(0, -kneeDown * PX, 0); pivot.add(knee); pivots[p + 'Knee'] = knee
        const [pw, ph] = PART_SIZES[p]
        for (const side of ['front', 'back']) {
            const im = img[side][p], b = box[side][p]
            if (!im || !b) continue
            const K = Math.min(ph - 1, b.y0 + kneeDown)                          // the picture row where the knee is
            const part = (y0, y1) => { const c = document.createElement('canvas'); c.width = pw; c.height = y1 - y0; c.getContext('2d').drawImage(im, 0, y0, pw, y1 - y0, 0, 0, pw, y1 - y0); return c }
            const ax = legCx(p, side, b), j = JOIN[p]
            const up = sidePlane(part(0, K), [pw, K], ax, b.y0, side === 'back', j.depth, null, j.order || 0)
            const low = sidePlane(part(K, ph), [pw, ph - K], ax, 0, side === 'back', j.depth, null, j.order || 0)
            pivot.add(up); knee.add(low)
            ;(meshes[p] = meshes[p] || {})[side] = up
        }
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
        const armLen = Math.max(fb(p) ? fb(p).w : 0, 0), elbowOut = armLen >= 10 ? Math.round(armLen / 2) : 0     // the elbow is half way along the drawn arm
        if (!elbowOut) {
            addPart(p, down, (side, b) => {
                const inner = (p === 'armR') === (side === 'front') ? b.x1 + 1 : b.x0
                return [inner, (b.y0 + b.y1 + 1) / 2]
            })
            continue
        }
        const elbow = new THREE.Group(); elbow.position.set(dir * elbowOut * PX, 0, 0); down.add(elbow); pivots[p].elbow = elbow
        const [aw, ah] = PART_SIZES[p], jn = JOIN[p]
        for (const side of ['front', 'back']) {
            const im = img[side][p], b = box[side][p]
            if (!im || !b) continue
            const innerRight = (p === 'armR') === (side === 'front')
            const inner = innerRight ? b.x1 + 1 : b.x0, ey = (b.y0 + b.y1 + 1) / 2
            const ec = Math.max(1, Math.min(aw - 1, innerRight ? inner - elbowOut : inner + elbowOut))      // the picture column where the elbow is
            const part = (x0, x1) => { const c = document.createElement('canvas'); c.width = x1 - x0; c.height = ah; c.getContext('2d').drawImage(im, x0, 0, x1 - x0, ah, 0, 0, x1 - x0, ah); return c }
            const upper = innerRight ? sidePlane(part(ec, aw), [aw - ec, ah], inner - ec, ey, side === 'back', jn.depth, null, jn.order || 0)
                                     : sidePlane(part(0, ec), [ec, ah], inner, ey, side === 'back', jn.depth, null, jn.order || 0)
            const lower = innerRight ? sidePlane(part(0, ec), [ec, ah], ec, ey, side === 'back', jn.depth, null, jn.order || 0)
                                     : sidePlane(part(ec, aw), [aw - ec, ah], 0, ey, side === 'back', jn.depth, null, jn.order || 0)
            down.add(upper); elbow.add(lower)
            ;(meshes[p] = meshes[p] || {})[side] = upper
        }
    }

    // accessories: little drawings pinned on a part. Each is drawn on a picture a bit bigger than the part (it may hang over the edge: a hat above the head)
    // and put on the same joint as the part, a hair's breadth in front of it, so it moves with the part. From behind it is seen mirrored (if it shows from behind).
    {
        const ACC = 24, M = 64
        const holder = { head, torso, legR: pivots.legR, legL: pivots.legL, armR: pivots.armR.down, armL: pivots.armL.down }
        const anchorOf = (p, side, b) => {
            if (p === 'head') return headAnchor(side, b)
            if (p === 'torso') return [(b.x0 + b.x1 + 1) / 2, b.y1 + 1]
            if (p === 'legR' || p === 'legL') return [legCx(p, side, b), b.y0]
            const inner = (p === 'armR') === (side === 'front') ? b.x1 + 1 : b.x0
            return [inner, (b.y0 + b.y1 + 1) / 2]
        }
        const list = Array.isArray(skin.acc) ? skin.acc.slice(0, 3) : []
        for (const a of list) {
            if (!a || !holder[a.part] || !PART_SIZES[a.part]) continue
            const art = await loadImage(a.img), artBack = await loadImage(a.imgBack)
            if (!art && !artBack) continue
            const [pw, ph] = PART_SIZES[a.part], j = JOIN[a.part]
            const sc = Math.max(0.5, Math.min(2.5, Number(a.scale) || 1)), aw = ACC * sc
            const ax0 = Math.max(-aw + 4, Math.min(pw - 4, Math.round(Number(a.x)) || 0)), ay0 = Math.max(-aw + 4, Math.min(ph - 4, Math.round(Number(a.y)) || 0))
            for (const side of ['front', 'back']) {
                if (side === 'back' && a.both === false) continue
                const b = box[side][a.part] || fb(a.part)
                if (!b) continue
                const c = document.createElement('canvas'); c.width = pw + 2 * M; c.height = ph + 2 * M
                const g = c.getContext('2d'); g.imageSmoothingEnabled = false
                if (side === 'front') { if (!art) continue; g.drawImage(art, M + ax0, M + ay0, aw, aw) }
                else if (artBack) g.drawImage(artBack, M + pw - ax0 - aw, M + ay0, aw, aw)
                else if (art) { g.save(); g.translate(M + pw - ax0, M + ay0); g.scale(-1, 1); g.drawImage(art, 0, 0, aw, aw); g.restore() }
                else continue
                const [ax, ay] = anchorOf(a.part, side, b)
                const overHair = a.over !== false && (a.part === 'head' || a.part === 'torso')          // (the hair is drawn at order 4, 0.007 out: a bit in front of it and after it)
                holder[a.part].add(sidePlane(c, [pw + 2 * M, ph + 2 * M], ax + M, ay + M, side === 'back', overHair ? 0.0095 : (j.depth || 0.002) + 0.0015, null, overHair ? 5 : (j.order || 0) + 0.5))
            }
        }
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
    let phase = 0, t = 0, air = 0, move = 0, crouchK = 0, dirF = 0, dirR = 0
    const loc = { rx: 0, ry: 0, rz: 0 }               // how the body is turned / leaned by walking
    // crouching: the thigh swings forward, the shin back, so the feet stay put and the hips come down.
    // How far the knees bend is worked out from THIS character's legs: the hips come down by about 55% of the leg length.
    const thigh = kneeDown * PX, shin = Math.max(0.001, (legInk - kneeDown) * PX)
    const shinBack = (a) => Math.asin(Math.min(1, thigh * Math.sin(a) / shin))
    const hipDrop = (a) => (thigh + shin) - (thigh * Math.cos(a) + shin * Math.cos(shinBack(a)))
    let crouchMax = 0
    if (kneeDown) { crouchMax = 1.45; for (let a = 0; a < 1.45; a += 0.01) if (hipDrop(a) >= 0.55 * (thigh + shin)) { crouchMax = a; break } }
    let danceStyle = 0
    // what each dance asks of the body at this moment: knee bend, hop, body turn / lean, head tilt, each leg (thigh forward, knee fold, thigh out) and each arm (up, elbow, swing)
    const danceTargets = (style, t) => {
        const beat = t * 7.5, h = beat * 0.5, cm = crouchMax, sn = Math.sin
        const o = { bend: 0, hop: 0, ry: 0, rz: 0, hz: 0, legs: [{ th: 0, kn: 0, out: 0 }, { th: 0, kn: 0, out: 0 }], arms: [{ lam: -1.25, elb: 0, sw: 0 }, { lam: -1.25, elb: 0, sw: 0 }] }
        for (let i = 0; i < 2; i++) {
            const side = i === 0 ? 1 : -1, ph = i === 0 ? 0 : Math.PI, L = o.legs[i], A = o.arms[i]
            if (style === 0) {
                o.bend = cm * 0.35 * (0.5 + 0.5 * sn(beat * 2 - 1.57)); o.hop = Math.abs(sn(beat)) * 0.07 + 0.02; o.ry = sn(h) * 0.45; o.rz = sn(h + 1) * 0.1; o.hz = sn(h) * 0.14
                const lift = Math.max(0, sn(h + ph)); L.th = 0.55 * lift; L.kn = 0.9 * lift
                A.lam = 1.25 + 0.3 * sn(h + side * 1.57); A.elb = 0.15 + 0.5 * sn(beat + side * 1.6); A.sw = sn(h + side * 1.6) * 0.45
            } else if (style === 1) {          // wave: arms waving overhead one after the other, a side-step
                o.bend = cm * 0.2 * (0.5 + 0.5 * sn(beat * 2)); o.ry = sn(h) * 0.2; o.rz = sn(h) * 0.12; o.hz = sn(h) * 0.1
                L.out = i === 0 ? Math.max(0, sn(h)) * 0.3 : Math.max(0, -sn(h)) * 0.3
                A.lam = 1.3 + 0.3 * sn(beat * 0.5 + (i ? Math.PI : 0)); A.elb = 0.5 * sn(beat * 2 + side)
            } else if (style === 2) {          // robot: stiff poses that snap on the beat
                const k = Math.floor(t * 4.5) % 4
                o.ry = [0, 0.5, 0, -0.5][k]; o.bend = cm * 0.12 * (k % 2); o.hz = [0, 0.2, 0, -0.2][k]
                const lift = i === 0 ? (k === 1 ? 0.5 : 0) : (k === 3 ? 0.5 : 0); L.th = lift; L.kn = lift * 1.1
                A.lam = (i === 0 ? [0, 0.8, 0, -0.4] : [0, -0.4, 0, 0.8])[k]; A.elb = 1.3
            } else if (style === 3) {          // disco: one arm points to the sky, the other hand on the hip, hips swinging
                const pt = sn(h * 0.5) > 0 ? 0 : 1
                o.bend = cm * 0.3 * (0.5 + 0.5 * sn(beat * 2 - 1.57)); o.ry = sn(h) * 0.35; o.rz = sn(h) * 0.14; o.hz = sn(beat) * 0.08
                L.out = 0.12; L.th = 0.25 * Math.max(0, sn(h + ph)); L.kn = 0.4 * Math.max(0, sn(h + ph))
                if (i === pt) { A.lam = 1.1 + 0.1 * sn(beat); A.sw = 0.25 } else { A.lam = -0.7; A.elb = 1.7 }
            } else if (style === 4) {          // jumping jacks
                const u = 0.5 + 0.5 * sn(beat * 1.3 - 1.57)
                o.hop = 0.09 * u; o.bend = cm * 0.15 * (1 - u); L.out = u * 0.38; A.lam = -1.25 + 2.75 * u
            } else if (style === 5) {          // spin: turning round and round with the arms out
                o.ry = t * 7; o.bend = cm * 0.2 * (0.5 + 0.5 * sn(beat * 2))
                L.th = 0.35 * Math.max(0, sn(beat + ph)); L.kn = 0.6 * Math.max(0, sn(beat + ph)); L.out = 0.1
                A.lam = 0.05 + 0.1 * sn(beat); A.elb = 0.2 * sn(beat)
            } else if (style === 6) {          // flail: arms and legs everywhere
                o.bend = cm * 0.3 * (0.5 + 0.5 * sn(beat * 3)); o.ry = sn(beat * 0.7) * 0.4; o.rz = sn(beat * 0.9) * 0.2; o.hz = sn(beat * 2) * 0.25
                const f = Math.max(0, sn(beat * 1.5 + ph)); L.th = 0.6 * f; L.kn = 0.8 * f; L.out = 0.1 * sn(beat * 1.5 + ph)
                A.lam = 1.0 + 0.9 * sn(beat * 1.9 + side * 2.1); A.elb = 0.6 + 0.6 * sn(beat * 3.1 + side); A.sw = sn(beat * 1.3 + side * 1.7) * 0.8
            } else if (style === 7) {          // hype: both arms up, jumping
                o.hop = 0.1 * Math.abs(sn(beat)); o.bend = cm * 0.1; o.ry = sn(h) * 0.2; o.rz = sn(beat) * 0.05
                L.th = 0.5 * Math.abs(sn(beat)); L.kn = 0.8 * Math.abs(sn(beat)); L.out = 0.1
                A.lam = 1.5 + 0.15 * sn(beat * 2 + side); A.elb = 0.1
            } else {                           // sway: slow and loose
                const b = beat * 0.35
                o.bend = cm * 0.1 * (0.5 + 0.5 * sn(b * 2)); o.ry = sn(b) * 0.3; o.rz = sn(b) * 0.2; o.hz = sn(b) * 0.12
                L.out = i === 0 ? Math.max(0, sn(b)) * 0.25 : Math.max(0, -sn(b)) * 0.25
                A.lam = 0.5 + 0.4 * sn(b + side * 1.2); A.elb = 0.4 * sn(b * 2 + side); A.sw = 0.15 * sn(b + side)
            }
        }
        return o
    }
    const pose = { sit: 0, lay: 0, dance: 0 }          // how far into each pose the figure is (0-1), eased in and out
    // hair bounce: a little spring that the head's ups and downs set going
    const hair = { y: 0, vy: 0, lastY: 0, lastV: 0, sway: 0 }
    const hairDrive = { move: 0, sway: 0, bump: 0, vx: 0, vz: 0, ax: 0, az: 0, ay: 0, yaw: 0 }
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
        phase += dt * (4 + Math.min(speed, 6) * 2.2) * (1 - 0.5 * crouchK)      // crouch-walking: the stride animation is slower too
        // ---- directional walking: which way you travel, compared with the way you face (forwards / backwards / sideways / diagonals) ----
        {
            const uf = speed > 0.2 ? (state.fwd === undefined ? 1 : state.fwd / speed) : 0         // 1 = straight ahead, -1 = backwards
            const ur = speed > 0.2 ? (state.side || 0) / speed : 0                                  // 1 = to your right, -1 = to your left
            dirF += (uf - dirF) * Math.min(1, dt * 9); dirR += (ur - dirR) * Math.min(1, dt * 9)
        }
        const run = Math.max(0, Math.min(1, (speed - 3) / 2))                                       // 0 = walking, 1 = running
        const g = move * (1 - air)
        const sn = Math.sin(phase)
        // legs: each one swings (forwards / backwards, or out to the side when strafing) and its knee bends while it is lifted and carried through
        for (const [leg, off] of [['legR', 0], ['legL', Math.PI]]) {
            const ph = phase + off, sw = Math.sin(ph), cs = Math.cos(ph)
            const swing = sw * (0.5 + 0.3 * run) * dirF * g                                         // thigh forwards / back (backwards when walking backwards)
            const lift = Math.max(0, cs * dirF) * (0.9 + 0.5 * run) + Math.abs(dirR) * Math.max(0, cs) * 0.8   // how far the knee folds
            pivots[leg].rotation.x = swing + 0.4 * air + (pivots[leg + 'Knee'] ? lift * 0.25 * g : 0)
            pivots[leg].rotation.z = sw * 0.42 * dirR * g + (leg === 'legR' ? 1 : -1) * air * 0.18   // thigh out to the side when strafing: a side-step
            if (pivots[leg + 'Knee']) pivots[leg + 'Knee'].rotation.x = -lift * g * 0.9 - 0.8 * air
        }
        // arms swing against the legs; a little extra swing sideways when strafing
        for (const k of ['armR', 'armL']) {
            const a = pivots[k], sgn = k === 'armR' ? -1 : 1
            a.swing.rotation.x = sgn * sn * (0.5 + 0.25 * run) * dirF * g
            a.down.rotation.z = -a.dir * (1.25 * (1 - air) + 0.25 * air) + a.dir * Math.sin(t * 1.7) * 0.03 * (1 - move) + a.dir * (sn * 0.12 * dirR * g)   // hanging down; up in the air
            if (a.elbow) a.elbow.rotation.z = a.dir * (0.1 + 0.3 * run * Math.abs(sn)) * g
        }
        body.position.y = Math.abs(Math.sin(phase)) * (0.03 + 0.02 * run) * move + Math.sin(t * 2) * 0.006 * (1 - move)   // bounce while walking, breathe while standing
        // the little twist: the hips turn against the legs and into a side-step, the body leans into the direction (and forwards when running)
        loc.ry = -sn * 0.12 * dirF * g - dirR * 0.28 * g
        loc.rz = -dirR * 0.09 * g + sn * 0.03 * g
        loc.rx = -Math.max(0, dirF) * (0.04 + 0.1 * run) * g + Math.max(0, -dirF) * 0.05 * g
        pivots.head.rotation.y = -loc.ry * 0.55                                                     // the head keeps looking ahead
        // ---- crouch (Ctrl): knees bend, hips come down (not in the air, not while sitting / lying / dancing) ----
        {
            const want = state.crouch && crouchMax > 0 && !state.emote && !state.airborne ? 1 : 0
            crouchK += (want - crouchK) * Math.min(1, dt * 16)
            if (crouchK < 0.002) crouchK = 0
            pose.crouchDrop = 0
            if (crouchK > 0) {
                const a = crouchMax * crouchK, drop = hipDrop(a)
                for (const side of ['legR', 'legL']) {
                    pivots[side].rotation.x = pivots[side].rotation.x * (1 - 0.5 * crouchK) + a
                    pivots[side + 'Knee'].rotation.x = pivots[side + 'Knee'].rotation.x * (1 - crouchK) - (a + shinBack(a))
                }
                body.position.y -= drop; pose.crouchDrop = drop
            }
        }
        pivots.head.rotation.z = Math.sin(t * 1.3) * 0.02 * (1 - move)
        // ---- poses: Z sit on the floor, X lie down, C dance (the walk / breathing above is blended out as a pose blends in) ----
        {
            const want = state.emote || 0, k = Math.min(1, dt * 7)
            pose.sit += ((want === 1 ? 1 : 0) - pose.sit) * k
            pose.lay += ((want === 2 ? 1 : 0) - pose.lay) * k
            pose.dance += ((want === 3 || (want >= 10 && want < 10 + DANCES.length) ? 1 : 0) - pose.dance) * k
            if (want === 3 || want >= 10) danceStyle = danceIndex(want)
            const any = Math.max(pose.sit, pose.lay, pose.dance)
            if (any > 0.002) { pivots.head.rotation.y = 0; if (pivots.legRKnee) { pivots.legRKnee.rotation.x = 0; pivots.legLKnee.rotation.x = 0 } }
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
                // dancing: the style chosen with the wheel (hold C); every one uses the knees and elbows of THIS character
                const d = pose.dance, D = danceTargets(danceStyle, t), knees = !!pivots.legRKnee
                body.position.y += (knees ? -hipDrop(D.bend) + D.hop : D.hop + 0.02) * d
                body.rotation.y = D.ry * d
                body.rotation.z = D.rz * d
                for (let i = 0; i < 2; i++) {
                    const leg = i === 0 ? 'legR' : 'legL', L = D.legs[i]
                    pivots[leg].rotation.x = mix(pivots[leg].rotation.x, (knees ? D.bend : 0) + L.th, d)
                    pivots[leg].rotation.z = mix(pivots[leg].rotation.z, (i === 0 ? 1 : -1) * L.out, d)
                    if (knees) pivots[leg + 'Knee'].rotation.x = mix(pivots[leg + 'Knee'].rotation.x, -(D.bend + shinBack(D.bend)) - L.kn, d)
                }
                for (let i = 0; i < 2; i++) {
                    const a = pivots[i === 0 ? 'armR' : 'armL'], A = D.arms[i]
                    a.down.rotation.z = mix(a.down.rotation.z, a.dir * A.lam, d)
                    if (a.elbow) a.elbow.rotation.z = mix(a.elbow.rotation.z, a.dir * A.elb, d)
                    a.swing.rotation.x = mix(a.swing.rotation.x, A.sw, d)
                }
                pivots.head.rotation.z += D.hz * d
            } else { body.rotation.x = loc.rx; body.rotation.y = loc.ry; body.rotation.z = loc.rz; body.position.z = 0 }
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
            const drive = hairDrive
            drive.move = move; drive.sway = Math.sin(phase * 0.5) * move + Math.sin(t * 1.1) * 0.12; drive.bump = THREE.MathUtils.clamp(a * 0.02, -1, 1)
            drive.vx = track.v.x; drive.vz = track.v.z; drive.ax = THREE.MathUtils.clamp(track.a.x, -60, 60); drive.az = THREE.MathUtils.clamp(track.a.z, -60, 60); drive.ay = THREE.MathUtils.clamp(track.a.y, -60, 60); drive.yaw = THREE.MathUtils.clamp(track.yawRate, -8, 8)
            const sub = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 120)))), h2 = Math.min(dt, 1 / 30) / sub      // (small steps keep the springs stable)
            for (const c of chains.values()) for (let q = 0; q < sub; q++) stepChain(c, h2, t, drive)
        }
        for (const r of ribbons) r.shape(hair)
    }
    update(0)
    // gives the graphics card's memory back (when somebody changes what they look like, the old figure is thrown away)
    const dispose = () => { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) { if (m.map) m.map.dispose(); m.dispose() } }) }
    return { group, height, eye, update, pose, dispose }
}
