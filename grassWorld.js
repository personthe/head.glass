// =====================================================================
//  THE GRASS WORLD  (behind the pink door)
//
//  createGrassWorld({ renderer, gltfLoader, ... })  loads public/objects/touchgrass.glb and returns
//    update(dt)     draw one frame (call every frame while the grass is showing)
//    startWalk()    walk around on the grass (the "glasshead" cheat). Esc goes back to the fixed view
//    stopWalk()
//    setPeer(name, colour, [x, y, z, turn] | null)   show / move / remove another person walking here (from the chat server)
//    say(name, colour, drawing)   a speech bubble with that drawing over that person for a few seconds
//    onLocalPos     set this to a function: it gets your own [x, y, z, turn] a few times a second while you walk, and null when you stop
//
//  What makes it dreamy:
//    - the sky is a big ball around you that turns very slowly (this three.js version can't turn scene.background)
//    - the grass sways (a shader nudges its picture in rolling waves of wind)
//    - the water ripples and shows the sky in it
//    - soft haze, a glow on bright things, and motion streaks (each frame leaves a fading trail)
//  All the numbers to play with are in DREAM below.
// =====================================================================
import * as THREE from 'https://unpkg.com/three@0.127.0/build/three.module.js'
import { EffectComposer } from 'https://unpkg.com/three@0.127.0/examples/jsm/postprocessing/EffectComposer.js'
import { Pass } from 'https://unpkg.com/three@0.127.0/examples/jsm/postprocessing/Pass.js'
import { ShaderPass } from 'https://unpkg.com/three@0.127.0/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'https://unpkg.com/three@0.127.0/examples/jsm/postprocessing/UnrealBloomPass.js'

export const DREAM = {
    skySpin: 0.006,          // radians per second the sky turns (0.006 = one turn in about 17 minutes)
    // motion smear: how much of the last frame stays (0 = none, 0.95 = very long trails), close by and far away.
    // In between it changes smoothly with distance (smearFrom .. smearTo, in room units); the sky counts as far away.
    smearNear: 0.25, smearFar: 0.88,
    walkSmearNear: 0.03, walkSmearFar: 0.8,   // ... while you walk around (close things stay sharp so you can see where you go)
    smearFrom: 5, smearTo: 55,
    farBlur: 2.5,            // far away things are this many pixels soft
    glow: 0.8,              // glow around bright things (clouds, water highlights)
    glowSize: 0.85,
    glowFrom: 0.5,          // how bright something must be to glow (0-1)
    haze: { color: 0xe4e2ff, near: 10, far: 150 },  // soft lilac haze over the distance (the buildings are 40-60 away)
    tint: 0.75,              // how strong the dreamy colour grading is (0 = normal colours)
    vignette: 0.35,          // dark-soft edges
    drift: 0.025,            // how much the still camera floats (room units)
    grassSway: 1,            // 0 = still grass
    waterSpeed: 1,
}

export const WALK = {
    eye: 1.5,                // eye height above the ground
    speed: 2.6,              // units per second (hold Shift to run)
    run: 5,
    jump: 3.2,
    gravity: 9.8,
    radius: 0.25,
    look: 0.0022,            // mouse sensitivity
    cell: 0.05,              // walk map resolution
    maxSlope: 0.55,          // steeper than this is a hill at the back: not walkable
    maxHeight: 0.45,         // ... and so is anything raised this much above the field
}

// ---------- shader pieces ----------
function swayGrass(material, uniforms) {
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime
        shader.uniforms.uSway = uniforms.uSway
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldG;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldG = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldG;\nuniform float uTime;\nuniform float uSway;')
            .replace('#include <map_fragment>', `
                // wind rolls across the field: the blades lean with it (the picture is nudged along the wind)
                vec2 p = vWorldG.xz;
                vec2 wind = normalize(vec2(0.8, 0.6));
                float along = dot(p, wind);
                float gust = sin(along * 0.9 - uTime * 1.3) * 0.5 + 0.5;
                gust = gust * gust;
                float wave = sin(along * 6.0 - uTime * 3.1 + sin(p.y * 2.3 + uTime * 0.7) * 1.4)
                           + 0.6 * sin(dot(p, vec2(-0.5, 1.2)) * 9.0 - uTime * 4.3);
                vec2 lean = wind * (0.00035 + 0.0008 * gust) * wave * uSway;
                vec4 texelColor = texture2D(map, vUv + vec2(lean.x, -lean.y));
                texelColor = mapTexelToLinear(texelColor);
                texelColor.rgb *= 1.0 + 0.05 * gust * uSway;          // the bent grass catches more light
                diffuseColor *= texelColor;
            `)
    }
}

function rippleWater(material, uniforms) {
    material.transparent = true
    material.depthWrite = false
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { uTime: uniforms.uTime, uSky: uniforms.uSky, uSkyTurn: uniforms.uSkyTurn, uWaterSpeed: uniforms.uWaterSpeed })
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldW;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldW;\nuniform float uTime;\nuniform sampler2D uSky;\nuniform float uSkyTurn;\nuniform float uWaterSpeed;')
            .replace('#include <map_fragment>', `
                vec2 p = vWorldW.xz;
                float t = uTime * uWaterSpeed;
                // many small waves crossing each other -> a gently moving surface
                vec2 g = vec2(0.0);
                g += vec2(0.9, 0.4)   * cos(dot(p, vec2(0.9, 0.4)) * 5.0   + t * 1.1) * 0.5;
                g += vec2(-0.3, 1.0)  * cos(dot(p, vec2(-0.3, 1.0)) * 7.3  - t * 1.4) * 0.4;
                g += vec2(0.7, -0.7)  * cos(dot(p, vec2(0.7, -0.7)) * 11.1 + t * 1.9) * 0.25;
                g += vec2(-0.95, 0.3) * cos(dot(p, vec2(-0.95, 0.3)) * 15.7 - t * 2.3) * 0.18;
                g += vec2(0.2, 0.98)  * cos(dot(p, vec2(0.2, 0.98)) * 23.0 + t * 2.9) * 0.1;
                vec3 n = normalize(vec3(-g.x * 0.07, 1.0, -g.y * 0.07));
                vec3 view = normalize(vWorldW - cameraPosition);
                vec3 r = reflect(view, n);
                // look the reflection up in the (turning) sky picture
                float a = atan(r.z, r.x) + uSkyTurn;
                vec2 skyUv = vec2(fract(a / 6.2831853 + 0.5), clamp(asin(clamp(r.y, -1.0, 1.0)) / 3.14159265 + 0.5, 0.0, 1.0));
                vec3 sky = sRGBToLinear(texture2D(uSky, skyUv)).rgb;
                float fres = 0.2 + 0.6 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);
                vec3 deep = vec3(0.03, 0.2, 0.28);
                vec3 col = mix(deep, mix(sky, vec3(0.75, 0.9, 1.0), 0.35), fres);
                col *= 1.0 + 0.35 * (g.x * 0.6 + g.y * 0.4);              // light and shade on the little waves
                float sparkle = pow(max(dot(r, normalize(vec3(0.3, 0.8, -0.5))), 0.0), 120.0);
                col += vec3(1.0, 0.95, 0.85) * sparkle * 1.2;
                diffuseColor.a = 0.7 + 0.25 * fres;
            `)
    }
}

// the final look: soft dreamy colour, soft edges, then the colours are made ready for the screen
const DreamShader = {
    uniforms: { tDiffuse: { value: null }, uTint: { value: DREAM.tint }, uVignette: { value: DREAM.vignette }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uTint; uniform float uVignette; uniform float uTime;
        varying vec2 vUv;
        vec3 toScreen(vec3 c) { return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
        void main() {
            vec2 d = vUv - 0.5;
            // a slight colour fringe toward the edges, like an old dream lens
            float fringe = dot(d, d) * 0.012;
            vec3 c;
            c.r = texture2D(tDiffuse, vUv - d * fringe).r;
            c.g = texture2D(tDiffuse, vUv).g;
            c.b = texture2D(tDiffuse, vUv + d * fringe).b;
            // dream grading: lift the darks toward lilac, warm the lights, a touch softer and brighter overall
            float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
            vec3 graded = c * 0.9 + vec3(0.05, 0.035, 0.09) * (1.0 - lum) + vec3(0.06, 0.03, 0.0) * lum;
            graded = mix(vec3(lum), graded, 1.08);
            c = mix(c, graded, uTint);
            float v = smoothstep(0.85, 0.25, length(d * vec2(1.1, 1.0)));
            c *= mix(1.0 - uVignette, 1.0, v);
            gl_FragColor = vec4(toScreen(max(c, 0.0)), 1.0);
        }`,
}

// motion smear that gets stronger with distance: near things stay crisp, far things (and the sky) trail and soften.
// It draws the scene itself (with its depth), then blends each pixel with the last frame by an amount set by how far away it is.
function SmearPass(scene, camera) {
    Pass.call(this)
    this.scene = scene; this.camera = camera
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat })
    this.sceneRT = rt()
    this.sceneRT.depthTexture = new THREE.DepthTexture(1, 1)
    this.comp = rt(); this.old = rt()
    this.uniforms = {
        tScene: { value: null }, tDepth: { value: null }, tOld: { value: null },
        near: { value: camera.near }, far: { value: camera.far },
        dampNear: { value: 0.2 }, dampFar: { value: 0.85 }, from: { value: 6 }, to: { value: 60 },
        blur: { value: 2.5 }, texel: { value: new THREE.Vector2(1, 1) },
    }
    this.quad = new Pass.FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
            uniform sampler2D tScene, tDepth, tOld; uniform float near, far, dampNear, dampFar, from, to, blur; uniform vec2 texel;
            varying vec2 vUv;
            float distanceAt(vec2 uv) { float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
            void main() {
                float f = smoothstep(from, to, distanceAt(vUv));          // 0 = close, 1 = far away / sky
                vec4 c = texture2D(tScene, vUv);
                if (f > 0.01) {                                           // far away is a little soft too
                    vec2 o = texel * blur * f;
                    c = c * 0.4 + 0.15 * (texture2D(tScene, vUv + vec2(o.x, 0.0)) + texture2D(tScene, vUv - vec2(o.x, 0.0))
                                        + texture2D(tScene, vUv + vec2(0.0, o.y)) + texture2D(tScene, vUv - vec2(0.0, o.y)));
                }
                gl_FragColor = mix(c, texture2D(tOld, vUv), mix(dampNear, dampFar, f));
            }`,
        depthTest: false, depthWrite: false,
    }))
    this.copy = new Pass.FullScreenQuad(new THREE.MeshBasicMaterial())
}
SmearPass.prototype = Object.assign(Object.create(Pass.prototype), {
    constructor: SmearPass,
    render(renderer, writeBuffer) {
        renderer.setRenderTarget(this.sceneRT)
        renderer.clear()
        renderer.render(this.scene, this.camera)
        const u = this.uniforms
        u.tScene.value = this.sceneRT.texture; u.tDepth.value = this.sceneRT.depthTexture; u.tOld.value = this.old.texture
        u.near.value = this.camera.near; u.far.value = this.camera.far
        renderer.setRenderTarget(this.comp)
        this.quad.render(renderer)
        this.copy.material.map = this.comp.texture
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer)
        this.copy.render(renderer)
        const t = this.old; this.old = this.comp; this.comp = t
    },
    setSize(w, h) {
        for (const r of [this.sceneRT, this.comp, this.old]) r.setSize(w, h)
        this.uniforms.texel.value.set(1 / w, 1 / h)
    },
})

// ---------- a map of where you can stand ----------
// height of the grass at every little square, and which squares are blocked (walls, buildings, the edge of the world)
function buildWalkMap(ground, solids) {
    const cell = WALK.cell
    const box = new THREE.Box3().setFromObject(ground)
    const nx = Math.ceil((box.max.x - box.min.x) / cell) + 1, nz = Math.ceil((box.max.z - box.min.z) / cell) + 1
    const height = new Float32Array(nx * nz).fill(NaN)
    const blocked = new Uint8Array(nx * nz)
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()

    const eachTriangle = (mesh, fn) => {
        const g = mesh.geometry, pos = g.attributes.position, idx = g.index
        const count = idx ? idx.count : pos.count
        for (let i = 0; i < count; i += 3) {
            a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld)
            b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld)
            c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld)
            fn(a, b, c)
        }
    }
    // ground: rasterise each triangle from above
    ground.traverse((m) => {
        if (!m.isMesh) return
        eachTriangle(m, (a, b, c) => {
            const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - box.min.x) / cell)), x1 = Math.min(nx - 1, Math.ceil((Math.max(a.x, b.x, c.x) - box.min.x) / cell))
            const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - box.min.z) / cell)), z1 = Math.min(nz - 1, Math.ceil((Math.max(a.z, b.z, c.z) - box.min.z) / cell))
            const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
            if (Math.abs(det) < 1e-12) return
            for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
                const px = box.min.x + ix * cell, pz = box.min.z + iz * cell
                const l1 = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / det
                const l2 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / det
                const l3 = 1 - l1 - l2
                if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue
                const y = l1 * a.y + l2 * b.y + l3 * c.y
                const k = iz * nx + ix
                if (!(height[k] >= y)) height[k] = y
            }
        })
    })
    // solid things: sample points over each triangle; a point at body height above the ground blocks that square
    const p = new THREE.Vector3()
    for (const solid of solids) solid.traverse((m) => {
        if (!m.isMesh) return
        eachTriangle(m, (a, b, c) => {
            if (Math.max(a.x, b.x, c.x) < box.min.x || Math.min(a.x, b.x, c.x) > box.max.x || Math.max(a.z, b.z, c.z) < box.min.z || Math.min(a.z, b.z, c.z) > box.max.z) return
            const n = Math.min(400, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (cell * 0.7)))
            for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
                const u = i / n, v = j / n
                p.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v)
                const ix = Math.round((p.x - box.min.x) / cell), iz = Math.round((p.z - box.min.z) / cell)
                if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue
                const k = iz * nx + ix, gy = height[k]
                if (Number.isNaN(gy) || (p.y > gy + 0.2 && p.y < gy + 1.9)) blocked[k] = 1
            }
        })
    })
    for (let k = 0; k < height.length; k++) if (Number.isNaN(height[k])) blocked[k] = 1   // off the edge of the grass
    // the hills at the back are scenery: you walk on the field, not up them (steep, or raised above the field)
    for (let iz = 1; iz < nz - 1; iz++) for (let ix = 1; ix < nx - 1; ix++) {
        const k = iz * nx + ix, hk = height[k]
        if (Number.isNaN(hk)) continue
        const sx = (height[k + 1] - height[k - 1]) / (2 * cell), sz = (height[k + nx] - height[k - nx]) / (2 * cell)
        if (hk > WALK.maxHeight || Math.hypot(sx, sz) > WALK.maxSlope) blocked[k] = 1
    }

    const at = (x, z) => {
        const fx = (x - box.min.x) / cell, fz = (z - box.min.z) / cell
        const ix = Math.floor(fx), iz = Math.floor(fz)
        if (ix < 0 || iz < 0 || ix >= nx - 1 || iz >= nz - 1) return NaN
        const tx = fx - ix, tz = fz - iz, k = iz * nx + ix
        const h00 = height[k], h10 = height[k + 1], h01 = height[k + nx], h11 = height[k + nx + 1]
        const hs = [h00, h10, h01, h11].filter((h) => !Number.isNaN(h))
        if (hs.length < 4) return hs.length ? Math.max(...hs) : NaN
        return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz
    }
    // how many blocked squares the body (a circle) overlaps at x, z. 0 = free
    const overlap = (x, z) => {
        const r = WALK.radius / cell
        const cx = (x - box.min.x) / cell, cz = (z - box.min.z) / cell
        let n = 0
        for (let iz = Math.floor(cz - r); iz <= Math.ceil(cz + r); iz++) for (let ix = Math.floor(cx - r); ix <= Math.ceil(cx + r); ix++) {
            if ((ix - cx) ** 2 + (iz - cz) ** 2 > r * r) continue
            if (ix < 0 || iz < 0 || ix >= nx || iz >= nz || blocked[iz * nx + ix]) n++
        }
        return n
    }
    return { heightAt: at, overlap }
}

// =====================================================================
export async function createGrassWorld({ renderer, gltfLoader, file, skyFile, view }) {
    const gltf = await gltfLoader.loadAsync(file)

    // (your sky script, as asked)
    const sky = await new THREE.TextureLoader().loadAsync(skyFile)
    sky.mapping = THREE.EquirectangularReflectionMapping
    sky.encoding = THREE.sRGBEncoding      // (this three.js version calls `colorSpace` `encoding`)

    const scene = new THREE.Scene()
    scene.background = sky
    scene.fog = new THREE.Fog(DREAM.haze.color, DREAM.haze.near, DREAM.haze.far)

    const uniforms = {
        uTime: { value: 0 }, uSway: { value: DREAM.grassSway }, uSky: { value: sky }, uSkyTurn: { value: 0 }, uWaterSpeed: { value: DREAM.waterSpeed },
    }

    // the sky as a big ball that can turn (the plain background can't be turned in this three.js version)
    const skyTexture = sky.clone(); skyTexture.mapping = THREE.UVMapping; skyTexture.needsUpdate = true
    const skyBall = new THREE.Mesh(
        new THREE.SphereGeometry(150, 64, 32),
        new THREE.MeshBasicMaterial({ map: skyTexture, side: THREE.BackSide, fog: false, depthWrite: false }))
    skyBall.renderOrder = -10
    skyBall.scale.x = -1                     // seen from inside, so un-mirror it
    scene.add(skyBall)

    // baked models: show their pictures as they are (no lights)
    let ground = null
    const solids = []
    gltf.scene.traverse((o) => {
        if (o.name === 'skybox') { o.visible = false; return }
        if (!o.isMesh) return
        const flat = (m) => new THREE.MeshBasicMaterial({
            name: m.name, map: m.map || null, color: m.color ? m.color.clone() : 0xffffff,
            transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest || 0, side: m.side,
        })
        o.material = Array.isArray(o.material) ? o.material.map(flat) : flat(o.material)
        if (o.name === 'grassmesh') { ground = o; swayGrass(o.material, uniforms) }
        else if (o.name === 'water') rippleWater(o.material, uniforms)
        else if (/^(wall|buildings|Door)/.test(o.name)) solids.push(o)
    })
    scene.add(gltf.scene)
    scene.updateMatrixWorld(true)
    const walkMap = ground ? buildWalkMap(ground, solids) : null

    // camera
    const camera = new THREE.PerspectiveCamera(view.fov, window.innerWidth / window.innerHeight, 0.05, 400)
    const home = { position: new THREE.Vector3(...view.position), look: new THREE.Vector3(...view.lookAt) }
    camera.position.copy(home.position)
    camera.lookAt(home.look)

    // post effects: streaks -> glow -> dream colours
    const composer = new EffectComposer(renderer)
    const smear = new SmearPass(scene, camera)
    composer.addPass(smear)
    const size = renderer.getSize(new THREE.Vector2())
    const bloom = new UnrealBloomPass(size, DREAM.glow, DREAM.glowSize, DREAM.glowFrom)
    composer.addPass(bloom)
    const dream = new ShaderPass(DreamShader)
    composer.addPass(dream)

    const api = { onUi: null, onLocalPos: null }        // onUi(hidden): hide / show the chat windows
    let time = 0

    // ---------- other people walking here ----------
    // a simple figure: a body in their chat colour, a glassy head with two eyes (so you see which way they face), their name above
    scene.add(new THREE.HemisphereLight(0xffffff, 0x6a6a90, 0.6))
    const sun = new THREE.DirectionalLight(0xfff4e0, 0.45); sun.position.set(3, 6, 2); scene.add(sun)
    const peers = new Map()                      // name -> { group, target, yaw, targetYaw, label }
    const bodyGeo = new THREE.CylinderGeometry(0.17, 0.23, 1.1, 18)
    const headGeo = new THREE.SphereGeometry(0.22, 24, 16)
    const eyeGeo = new THREE.SphereGeometry(0.035, 10, 8)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 })
    function nameLabel(name, colour) {
        const c = document.createElement('canvas'); c.width = 512; c.height = 96
        const g = c.getContext('2d')
        g.font = 'bold 56px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
        g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(name, 256, 50)
        g.fillStyle = colour; g.fillText(name, 256, 50)
        const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false, transparent: true }))
        sprite.scale.set(1.6, 0.3, 1); sprite.position.y = 1.95; sprite.renderOrder = 999
        return sprite
    }
    function makePeer(name, colour) {
        const group = new THREE.Group()
        const body = new THREE.Mesh(bodyGeo, new THREE.MeshLambertMaterial({ color: colour }))
        body.position.y = 0.55
        const head = new THREE.Mesh(headGeo, new THREE.MeshLambertMaterial({ color: 0x8e5fd0, emissive: 0x140828, transparent: true, opacity: 0.88 }))
        head.position.y = 1.36
        for (const side of [-1, 1]) { const eye = new THREE.Mesh(eyeGeo, eyeMat); eye.position.set(side * 0.08, 1.4, -0.2); group.add(eye) }
        const label = nameLabel(name, colour)
        group.add(body, head, label)
        scene.add(group)
        return { group, label, colour, target: new THREE.Vector3(), yaw: 0, targetYaw: 0, fresh: true }
    }
    function setPeer(name, colour, p) {
        let peer = peers.get(name)
        if (!p) { if (peer) { dropBubble(peer); scene.remove(peer.group); peers.delete(name) } return }
        if (!peer) { peer = makePeer(name, colour || '#f08a00'); peers.set(name, peer) }
        peer.target.set(p[0], p[1], p[2]); peer.targetYaw = p[3]
        if (peer.fresh) { peer.group.position.copy(peer.target); peer.yaw = p[3]; peer.fresh = false }
    }
    function renamePeer(from, to) {
        const peer = peers.get(from)
        if (!peer) return
        peers.delete(from)
        peer.group.remove(peer.label); peer.label = nameLabel(to, peer.colour); peer.group.add(peer.label)
        peers.set(to, peer)
    }
    function clearPeers() { for (const name of [...peers.keys()]) setPeer(name, null, null) }
    function movePeers(dt) {
        const f = 1 - Math.exp(-10 * dt)
        for (const peer of peers.values()) {
            const before = peer.group.position.clone()
            peer.group.position.lerp(peer.target, f)
            let d = peer.targetYaw - peer.yaw
            d = Math.atan2(Math.sin(d), Math.cos(d))
            peer.yaw += d * f
            peer.group.rotation.y = peer.yaw
            const speed = before.distanceTo(peer.group.position) / Math.max(dt, 1e-3)
            peer.group.children[0].position.y = 0.55 + Math.abs(Math.sin(time * 9)) * Math.min(0.06, speed * 0.02)   // a little bounce while walking
        }
    }
    // ---------- speech bubbles over people (their drawing, with a tail that always points at them) ----------
    const BUBBLE = { seconds: 7, maxWidth: 220, gap: 26 }
    const bubbleLayer = document.createElement('div')
    bubbleLayer.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147481000;overflow:hidden'
    const tails = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    tails.setAttribute('style', 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible')
    bubbleLayer.appendChild(tails)
    document.body.appendChild(bubbleLayer)
    const SAFE_DRAWING = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/
    function say(name, colour, drawing) {
        const peer = peers.get(name)
        if (!peer || !SAFE_DRAWING.test(drawing)) return
        if (!peer.bubble) {
            const el = document.createElement('div')
            el.style.cssText = `position:absolute;left:0;top:0;padding:4px;background:#fff;border:2px solid ${peer.colour};border-radius:10px;box-shadow:0 4px 12px rgba(0,0,0,.35);transform-origin:50% 100%;transition:opacity .35s;opacity:0`
            const img = document.createElement('img')
            img.style.cssText = 'display:block;image-rendering:pixelated;position:static;margin:0;width:auto;height:auto'
            el.appendChild(img)
            const tail = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
            tail.setAttribute('fill', '#fff'); tail.setAttribute('stroke', peer.colour); tail.setAttribute('stroke-width', '2'); tail.setAttribute('stroke-linejoin', 'round')
            bubbleLayer.appendChild(el); tails.appendChild(tail)
            peer.bubble = { el, img, tail }
        }
        const b = peer.bubble
        b.img.onload = () => {
            const s = Math.min(1, BUBBLE.maxWidth / b.img.naturalWidth)
            b.img.style.width = Math.round(b.img.naturalWidth * s) + 'px'
            b.img.style.height = Math.round(b.img.naturalHeight * s) + 'px'
        }
        b.img.src = drawing
        b.until = performance.now() + BUBBLE.seconds * 1000
        requestAnimationFrame(() => { b.el.style.opacity = '1' })
    }
    function dropBubble(peer) {
        if (!peer.bubble) return
        peer.bubble.el.remove(); peer.bubble.tail.remove(); peer.bubble = null
    }
    const headPoint = new THREE.Vector3()
    function placeBubbles() {
        const W = window.innerWidth, H = window.innerHeight, now = performance.now()
        for (const peer of peers.values()) {
            const b = peer.bubble
            if (!b) continue
            if (now > b.until) {                                   // fade, then go
                b.el.style.opacity = '0'; b.tail.style.opacity = '0'
                if (now > b.until + 400) dropBubble(peer)
                continue
            }
            headPoint.copy(peer.group.position).y += 2.15             // just above the name
            const dist = headPoint.distanceTo(camera.position)
            headPoint.project(camera)
            const visible = headPoint.z < 1 && dist < 60
            b.el.style.display = visible ? 'block' : 'none'
            b.tail.style.display = visible ? '' : 'none'
            if (!visible) continue
            const tx = (headPoint.x + 1) / 2 * W, ty = (1 - headPoint.y) / 2 * H
            const s = THREE.MathUtils.clamp(4 / dist, 0.45, 1)       // further away = a smaller bubble
            const w = b.el.offsetWidth * s, h = b.el.offsetHeight * s
            let left = tx - w / 2, top = ty - h - BUBBLE.gap * s
            left = THREE.MathUtils.clamp(left, 8, W - w - 8)
            top = THREE.MathUtils.clamp(top, 8, H - h - 8)
            b.el.style.transform = `translate(${left}px, ${top}px) scale(${s})`
            b.el.style.transformOrigin = '0 0'
            // the tail: from the bubble's nearest edge to the person (it swings round when the bubble is pushed to the side)
            const below = ty > top + h / 2
            const edgeY = below ? top + h - 1 : top + 1
            const half = Math.min(9 * s + 3, w / 4)
            const bx = THREE.MathUtils.clamp(tx, left + half + 8, left + w - half - 8)
            const tipX = tx, tipY = below ? Math.max(ty - 4, edgeY + 4) : Math.min(ty + 4, edgeY - 4)
            b.tail.setAttribute('points', `${bx - half},${edgeY} ${bx + half},${edgeY} ${tipX},${tipY}`)
            b.tail.style.opacity = b.el.style.opacity
        }
    }

    // your own position for the others (a few times a second, only while you walk)
    let lastSent = 0, lastSentPos = null
    function shareMyPosition(force) {
        if (!api.onLocalPos) return
        if (!walk.on) { if (lastSentPos) { lastSentPos = null; api.onLocalPos(null) } return }
        const now = performance.now()
        const p = [walk.pos.x, walk.pos.y, walk.pos.z, walk.yaw]
        const moved = !lastSentPos || p.some((v, i) => Math.abs(v - lastSentPos[i]) > 0.004)
        if (force || (now - lastSent > 90 && moved) || now - lastSent > 2000) { lastSent = now; lastSentPos = p; api.onLocalPos(p) }
    }

    // ---------- walking (the glasshead cheat) ----------
    const ui = (hidden) => { if (api.onUi) api.onUi(hidden) }
    const walk = { on: false, yaw: 0, pitch: 0, pos: new THREE.Vector3(), vy: 0, vx: 0, vz: 0, onGround: true, keys: new Set(), back: 0, eye: WALK.eye }
    const canvas = renderer.domElement
    const typing = (e) => { const t = e.composedPath ? e.composedPath()[0] : e.target; return t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || '')) }

    function startWalk() {
        if (walk.on || !walkMap) return
        walk.on = true
        walk.paused = false
        ui(true)
        const dir = camera.getWorldDirection(new THREE.Vector3())
        walk.yaw = Math.atan2(-dir.x, -dir.z)
        walk.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1))
        // start where the camera is, moved forward a little if that spot is right against a wall or the edge
        const start = camera.position.clone()
        const flat = new THREE.Vector3(dir.x, 0, dir.z).normalize()
        for (let i = 0; i < 40 && walkMap.overlap(start.x, start.z) > 0; i++) start.addScaledVector(flat, 0.05)
        walk.pos.set(start.x, walkMap.heightAt(start.x, start.z), start.z)
        if (Number.isNaN(walk.pos.y)) walk.pos.y = camera.position.y - WALK.eye
        walk.eye = camera.position.y - walk.pos.y      // start at the photo's height, then stand up
        walk.vx = walk.vz = walk.vy = 0
        walk.keys.clear()
        walk.ignoreUntil = performance.now() + 80
        try { canvas.requestPointerLock && canvas.requestPointerLock() } catch (e) { /* drag to look instead */ }
    }
    function stopWalk() {
        if (!walk.on) return
        walk.on = false
        walk.paused = false
        ui(false)
        walk.keys.clear()
        walk.back = 1                                 // glide back to the photo view
        walk.backFrom = { pos: camera.position.clone(), quat: camera.quaternion.clone() }
        if (document.pointerLockElement === canvas) document.exitPointerLock()
    }
    // right-click while walking: stop and show the windows. Right-click on empty space (not a window): walk again, windows away.
    function pauseWalk() {
        walk.paused = true
        walk.keys.clear(); walk.vx = walk.vz = 0; walk.dragging = false
        walk.pausing = true
        if (document.pointerLockElement === canvas) document.exitPointerLock()
        ui(false)
    }
    function resumeWalk() {
        walk.paused = false
        walk.ignoreUntil = performance.now() + 80
        try { canvas.requestPointerLock && canvas.requestPointerLock() } catch (e) {}
        ui(true)
    }
    const onMove = (e) => {
        if (!walk.on || walk.paused) return
        if (document.pointerLockElement === canvas || walk.dragging) {
            walk.yaw -= e.movementX * WALK.look
            walk.pitch = THREE.MathUtils.clamp(walk.pitch - e.movementY * WALK.look, -1.5, 1.5)
        }
    }
    const WALK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']
    const onKeyDown = (e) => {
        if (!walk.on || typing(e)) return
        if (e.key === 'Escape') { stopWalk(); return }
        if (walk.paused || performance.now() < walk.ignoreUntil) return
        if (WALK_KEYS.includes(e.code)) { walk.keys.add(e.code); e.preventDefault() }
    }
    const onKeyUp = (e) => walk.keys.delete(e.code)
    const onLock = () => {
        const locked = document.pointerLockElement === canvas
        if (walk.on && !locked && walk.hadLock && !walk.pausing && !walk.paused) stopWalk()   // Esc releases the mouse = back to the still view
        if (!locked) walk.pausing = false
        walk.hadLock = locked
    }
    const onDown = (e) => {
        if (!walk.on) return
        if (e.button === 2) {
            if (!walk.paused) pauseWalk()
            else if (e.target === canvas) resumeWalk()
            return
        }
        if (!walk.paused && e.target === canvas && document.pointerLockElement !== canvas) walk.dragging = true
    }
    canvas.addEventListener('contextmenu', (e) => { if (walk.on) e.preventDefault() })
    const onUp = () => { walk.dragging = false }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', () => walk.keys.clear())
    document.addEventListener('pointerlockchange', onLock)

    function stepWalk(dt) {
        const k = walk.keys
        let fwd = 0, side = 0
        if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1
        if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1
        if (k.has('KeyD') || k.has('ArrowRight')) side += 1
        if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1
        const len = Math.hypot(fwd, side) || 1
        const speed = (k.has('ShiftLeft') || k.has('ShiftRight')) ? WALK.run : WALK.speed
        const sin = Math.sin(walk.yaw), cos = Math.cos(walk.yaw)
        const wantX = (side * cos - fwd * sin) / len * speed, wantZ = (-side * sin - fwd * cos) / len * speed
        const accel = Math.min(1, (walk.onGround ? 12 : 3) * dt)
        walk.vx += (wantX - walk.vx) * accel
        walk.vz += (wantZ - walk.vz) * accel
        if (k.has('Space') && walk.onGround) { walk.vy = WALK.jump; walk.onGround = false }
        walk.vy -= WALK.gravity * dt

        // move one direction at a time so you slide along walls
        const p = walk.pos
        // a step is fine when it touches nothing solid, or at least gets you further out of something (so you can never get stuck),
        // and the ground there is not a cliff (small steps up are fine)
        const here = walkMap.overlap(p.x, p.z)
        const ok = (x, z) => { const n = walkMap.overlap(x, z), h = walkMap.heightAt(x, z); return (n === 0 || n < here) && !Number.isNaN(h) && h <= p.y + 0.45 }
        const nx = p.x + walk.vx * dt
        if (ok(nx, p.z)) p.x = nx; else walk.vx = 0
        const nz = p.z + walk.vz * dt
        if (ok(p.x, nz)) p.z = nz; else walk.vz = 0
        p.y += walk.vy * dt
        const floor = walkMap.heightAt(p.x, p.z)
        if (!Number.isNaN(floor) && p.y <= floor) { p.y = floor; walk.vy = 0; walk.onGround = true } else walk.onGround = false

        walk.eye += (WALK.eye - walk.eye) * Math.min(1, 2.5 * dt)
        camera.position.set(p.x, p.y + walk.eye, p.z)
        camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ')
    }

    // ---------- every frame ----------
    const lookTmp = new THREE.Vector3(), quatTmp = new THREE.Quaternion(), objTmp = new THREE.PerspectiveCamera()   // (a camera, so lookAt points it the camera way)
    function update(dt) {
        time += dt
        uniforms.uTime.value = time
        skyBall.rotation.y += DREAM.skySpin * dt
        uniforms.uSkyTurn.value = -skyBall.rotation.y
        skyBall.position.copy(camera.position)

        const aspect = window.innerWidth / window.innerHeight
        if (Math.abs(camera.aspect - aspect) > 1e-4) { camera.aspect = aspect; camera.updateProjectionMatrix() }
        const s = renderer.getSize(new THREE.Vector2())
        if (s.x !== composer._w || s.y !== composer._h) { composer.setSize(s.x, s.y); composer._w = s.x; composer._h = s.y }

        movePeers(dt)
        shareMyPosition(false)
        if (walk.on) stepWalk(Math.min(dt, 0.05))
        else {
            // the still view floats a little, like a dream
            const d = DREAM.drift
            objTmp.position.set(home.position.x + Math.sin(time * 0.31) * d, home.position.y + Math.sin(time * 0.43) * d * 0.6, home.position.z + Math.cos(time * 0.27) * d)
            lookTmp.set(home.look.x + Math.sin(time * 0.19) * d * 4, home.look.y + Math.sin(time * 0.23) * d * 2, home.look.z)
            objTmp.lookAt(lookTmp)
            if (walk.back > 0) {
                walk.back = Math.max(0, walk.back - dt / 1.2)
                const e = walk.back * walk.back * (3 - 2 * walk.back)
                camera.position.lerpVectors(objTmp.position, walk.backFrom.pos, e)
                quatTmp.copy(objTmp.quaternion).slerp(walk.backFrom.quat, e)
                camera.quaternion.copy(quatTmp)
            } else {
                camera.position.copy(objTmp.position)
                camera.quaternion.copy(objTmp.quaternion)
            }
        }
        const walking = walk.on && !walk.paused
        smear.uniforms.dampNear.value = walking ? DREAM.walkSmearNear : DREAM.smearNear
        smear.uniforms.dampFar.value = walking ? DREAM.walkSmearFar : DREAM.smearFar
        smear.uniforms.from.value = DREAM.smearFrom; smear.uniforms.to.value = DREAM.smearTo; smear.uniforms.blur.value = DREAM.farBlur
        bloom.strength = DREAM.glow; bloom.radius = DREAM.glowSize; bloom.threshold = DREAM.glowFrom
        dream.uniforms.uTint.value = DREAM.tint; dream.uniforms.uVignette.value = DREAM.vignette; dream.uniforms.uTime.value = time
        uniforms.uSway.value = DREAM.grassSway; uniforms.uWaterSpeed.value = DREAM.waterSpeed
        composer.render(dt)
        placeBubbles()
    }

    api.say = say
    api.setPeer = setPeer; api.renamePeer = renamePeer; api.clearPeers = clearPeers
    api.update = update; api.startWalk = startWalk; api.stopWalk = stopWalk; api.scene = scene; api.camera = camera; api.walkMap = walkMap; api._walk = walk
    Object.defineProperty(api, 'walking', { get: () => walk.on })
    return api
}
