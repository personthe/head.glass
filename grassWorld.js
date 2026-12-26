// =====================================================================
//  THE GRASS WORLD  (behind the pink door)
//
//  createGrassWorld({ renderer, gltfLoader, ... })  loads public/objects/touchgrass.glb and returns
//    update(dt)     draw one frame (call every frame while the grass is showing)
//    startWalk()    walk around on the grass (the "glasshead" cheat). Esc goes back to the fixed view
//    stopWalk()
//    setPeer(name, colour, [x, y, z, turn] | null)   show / move / remove another person walking here (from the chat server)
//    setPeerSkin(name, character) / setMySkin(character)   what they / you look like (drawn in the Character window)
//    while walking: middle-click = third person on / off, hold the middle button = look around yourself
//    onLeave        set this to a function: called when somebody went through the door (all white by then)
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
import { buildCharacter, WATER, DANCES, danceEmote, isDanceEmote } from './character3d.js'
import { addDoorSign } from './doorSign.js'
import { createAmbience } from './ambience.js'
import { createWaterSounds } from './waterSounds.js'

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
    exposure: 1,             // overall brightness of everything (1 = as before)
    highlight: 9,            // (whites squeezed from this brightness up over everything: 9 = off)
    // the area you can walk in (the grass, the house, the fence) is darker than the background (sky, city, hills, far trees), which keeps its old brightness
    nearExposure: 0.62,      // brightness of the near area (1 = as before)
    nearHighlight: 0.32,     // whites in the near area are squeezed softly from this brightness up, so nothing blows out to pure white
    nearUntil: 12, farFrom: 38,   // distance (room units) where the dimmed near area ends and the background (full brightness) begins
    drift: 0.025,            // how much the still camera floats (room units)
    grassSway: 1,            // 0 = still grass
    waterSpeed: 1,
}

export const PLAYER_SCALE = 0.6885   // how big the players are (1 = as drawn): 0.9 was 10% smaller, this is 15% smaller again
const sizePlayer = (model) => { model.group.scale.setScalar(PLAYER_SCALE); model.height *= PLAYER_SCALE; model.eye *= PLAYER_SCALE; return model }

// Mouse look with the least delay: raw, unaccelerated movement from the mouse when the browser offers it (falls back to the normal capture)
export const TOUCH_UI = (() => { try { return (window.matchMedia && matchMedia('(pointer: coarse)').matches) || /[?&]touch\b/.test(location.search) } catch (e) { return false } })()
export function lockPointer(el) {
    if (TOUCH_UI) return                      // (a finger cannot capture a mouse: the on-screen stick and look area are used)
    try {
        const r = el.requestPointerLock && el.requestPointerLock({ unadjustedMovement: true })
        if (r && r.catch) r.catch(() => { try { el.requestPointerLock() } catch (e) {} })
    } catch (e) { try { el.requestPointerLock() } catch (e2) {} }
}

// How much the grass moves in the wind (1 = the base wind, DREAM.grassSway): the field you stand on moves only a little,
// the far-off background grass (the BGGRASS hills behind the fence) moves more.
export const WALL_DIM = 0.85      // the white house walls / buildings are shown this much darker (1 = as baked): the dreamy glow washed them out to white
export const SWAY = { field: 0.035, background: 0.35, plants: 0.12, far: 6, farPlants: 5 }   // far = the city, farPlants = how much MORE far-away trees move than the ones near you

export const WALK = {
    eye: 1.5,                // eye height above the ground
    speed: 2.6,              // units per second (hold Shift to run)
    run: 5,
    jump: 3.2,
    gravity: 9.8,
    radius: 0.4,
    look: 0.0022,            // mouse sensitivity
    cell: 0.05,              // walk map resolution
    maxSlope: 0.55,          // steeper than this is a hill at the back: not walkable
    maxHeight: 0.45,         // ... and so is anything raised this much above the field
    // the three little steps up to the door: you walk up an invisible ramp instead (world units: it rises from y0 at x0 to y1 at xTop, then is flat to x1)
    stairs: { x0: 44.97, xTop: 45.55, x1: 45.7, z0: 34.42, z1: 35.41, y0: -0.25, y1: 0.17 },
}

// ---------- shader pieces ----------
// speed / size: how slowly and how broadly the picture drifts (small speed = slow and dreamy, small size = long soft waves)
function swayGrass(material, uniforms, strength = 1, speed = 1, size = 1) {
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
                float gust = sin(along * 0.9 * ${size.toFixed(3)} - uTime * 1.3 * ${speed.toFixed(3)}) * 0.5 + 0.5;
                gust = gust * gust;
                float wave = sin(along * 6.0 * ${size.toFixed(3)} - uTime * 3.1 * ${speed.toFixed(3)} + sin(p.y * 2.3 * ${size.toFixed(3)} + uTime * 0.7 * ${speed.toFixed(3)}) * 1.4)
                           + 0.6 * sin(dot(p, vec2(-0.5, 1.2)) * 9.0 * ${size.toFixed(3)} - uTime * 4.3 * ${speed.toFixed(3)});
                vec2 lean = wind * (0.00035 + 0.0008 * gust) * wave * uSway * ${strength.toFixed(3)};
                vec4 texelColor = texture2D(map, vUv + vec2(lean.x, -lean.y));
                texelColor = mapTexelToLinear(texelColor);
                texelColor.rgb *= 1.0 + ${strength < 1 ? '0.05' : '0.0'} * gust * uSway;          // the bent grass catches more light (not on far away buildings)
                diffuseColor *= texelColor;
            `)
    }
}

// ---------- plants (grass tufts, flowers, trees: flat pictures on crossed planes, from the Blender "Plants" collection) ----------
// Which meshes are plants: by the mesh's name, or its material's / picture's name (e.g. foliage_atlas).
const PLANT_NAME = /(plant|tuft|flower|tree|foliage|bush|leaf|leaves|blade|clover|^grass(?!mesh))/i
const isPlant = (o) => {
    if (o.name === 'grassmesh' || o.name === 'BGGRASS') return false          // (the ground and the background hills use the "grassbaked" picture, but they are not plants)
    const mats = [].concat(o.material || [])
    return PLANT_NAME.test(o.name) || mats.some((m) => m && (PLANT_NAME.test(m.name || '') || (m.map && PLANT_NAME.test(m.map.name || ''))))
}

// This three.js version does not know EXT_mesh_gpu_instancing (Blender's "GPU Instances" export option): such a node would show ONE copy.
// So the copies are made here, as a real InstancedMesh (one draw call, same as the extension intends).
async function realizeInstancing(gltf) {
    const found = []
    gltf.scene.traverse((o) => {
        const e = o.userData && o.userData.gltfExtensions && o.userData.gltfExtensions.EXT_mesh_gpu_instancing
        if (e) found.push([o, e])
    })
    const unit = (a, i, k) => {                                       // one value, un-normalising integer data (rotations may be int8 / int16)
        const v = a.array[i * a.itemSize + k], t = a.array.constructor
        if (!a.normalized) return v
        return t === Int8Array ? Math.max(v / 127, -1) : t === Int16Array ? Math.max(v / 32767, -1) : t === Uint8Array ? v / 255 : t === Uint16Array ? v / 65535 : v
    }
    for (const [node, ext] of found) {
        const at = ext.attributes || {}
        const get = (k) => (at[k] === undefined ? null : gltf.parser.getDependency('accessor', at[k]))
        const [T, R, S] = await Promise.all([get('TRANSLATION'), get('ROTATION'), get('SCALE')])
        const first = T || R || S
        if (!first) continue
        const n = first.count
        const meshes = node.isMesh ? [node] : node.children.filter((c) => c.isMesh)
        for (const mesh of meshes) {
            const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, n)
            const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3()
            for (let i = 0; i < n; i++) {
                p.set(T ? unit(T, i, 0) : 0, T ? unit(T, i, 1) : 0, T ? unit(T, i, 2) : 0)
                q.set(R ? unit(R, i, 0) : 0, R ? unit(R, i, 1) : 0, R ? unit(R, i, 2) : 0, R ? unit(R, i, 3) : 1)
                sc.set(S ? unit(S, i, 0) : 1, S ? unit(S, i, 1) : 1, S ? unit(S, i, 2) : 1)
                m.compose(p, q, sc)
                inst.setMatrixAt(i, m)
            }
            inst.instanceMatrix.needsUpdate = true
            inst.name = mesh.name || node.name
            inst.frustumCulled = false                                    // (the box of all the copies is not known here)
            inst.userData.instanced = true
            if (mesh === node) {
                inst.position.copy(node.position); inst.quaternion.copy(node.quaternion); inst.scale.copy(node.scale)
                node.parent.add(inst); node.parent.remove(node)
            } else { inst.position.copy(mesh.position); inst.quaternion.copy(mesh.quaternion); inst.scale.copy(mesh.scale); node.add(inst); node.remove(mesh) }
        }
    }
    return found.length
}

// How a plant is shown: its picture is cut out (alpha), seen from both sides, and drawn with the depth buffer (no see-through sorting trouble).
function flatPlant(material) {
    const hasCutout = !!(material.map && (material.transparent || material.alphaTest > 0 || /png|webp/i.test(String((material.map.image && material.map.image.src) || material.map.name || 'png'))))
    material.side = THREE.DoubleSide
    if (hasCutout) { material.transparent = false; material.alphaTest = material.alphaTest > 0 ? material.alphaTest : 0.5; material.depthWrite = true; material.opacity = 1 }
    return material
}

// Wind for plants: the tips lean and flutter, the roots stay put. Each vertex gets 'aSway' (0 at the root, 1 at the top):
// merged plants: from the height above the grass under them; instanced plants: from the height inside one copy.
function swayPlant(mesh, uniforms, walkMap) {
    const geo = mesh.geometry
    if (!geo || !geo.attributes.position || geo.attributes.aSway) return
    const pos = geo.attributes.position, sway = new Float32Array(pos.count)
    const v = new THREE.Vector3()
    if (mesh.userData.instanced || !walkMap) {
        geo.computeBoundingBox()
        const lo = geo.boundingBox.min.y, span = Math.max(1e-3, geo.boundingBox.max.y - lo)
        for (let i = 0; i < pos.count; i++) sway[i] = Math.pow(Math.min(1, Math.max(0, (pos.getY(i) - lo) / span)), 1.5)
    } else {
        mesh.updateWorldMatrix(true, false)
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
            const ground = walkMap.heightAt(v.x, v.z)
            const up = Number.isNaN(ground) ? 0 : v.y - ground
            sway[i] = Math.pow(Math.min(1, Math.max(0, up / 1.2)), 1.5)
        }
    }
    geo.setAttribute('aSway', new THREE.BufferAttribute(sway, 1))
    const materials = [].concat(mesh.material)
    for (const material of materials) {
        material.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = uniforms.uTime
            shader.uniforms.uSway = uniforms.uSway
            shader.uniforms.uFieldC = uniforms.uFieldC
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;\nuniform float uSway;\nuniform vec2 uFieldC;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
                    vec4 wp = modelMatrix * vec4(transformed, 1.0);
                    #ifdef USE_INSTANCING
                        wp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
                    #endif
                    vec2 wind = normalize(vec2(0.8, 0.6));
                    float along = dot(wp.xz, wind);
                    float gust = sin(along * 0.5 - uTime * 0.4) * 0.5 + 0.5;          // slow and dreamy
                    float wave = sin(along * 1.6 - uTime * 0.7 + sin(wp.z * 0.9 + uTime * 0.25) * 1.4) + 0.6 * sin(dot(wp.xz, vec2(-0.5, 1.2)) * 2.2 - uTime * 0.9);
                    float farther = 1.0 + ${(SWAY.farPlants).toFixed(2)} * smoothstep(7.0, 24.0, distance(wp.xz, uFieldC));      // trees far away move (flow) more than the plants round you
                    transformed.xz += wind * (0.02 + 0.05 * gust * gust) * wave * aSway * uSway * ${SWAY.plants.toFixed(3)} * farther;`)
        }
        material.needsUpdate = true
    }
}

// The background hills must not rise up through / over the fence: right at the fence they are kept low (a little below its top),
// and they are allowed to climb back up to their real height over a few units further out.
function lowerHillsAtFence(hills, fence) {
    const box = new THREE.Box3().setFromObject(fence)
    const LOW = box.max.y - 0.2, FADE = 1.6, SLOPE = (3.2 - LOW) / FADE
    hills.updateWorldMatrix(true, false)
    const inverse = new THREE.Matrix4().copy(hills.matrixWorld).invert()
    const pos = hills.geometry.attributes.position, v = new THREE.Vector3()
    let lowered = 0
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(hills.matrixWorld)
        const d = Math.max(box.min.x - v.x, v.x - box.max.x, box.min.z - v.z, v.z - box.max.z)    // how far outside the fence's footprint (negative: inside it)
        if (d > FADE) continue
        const cap = LOW + Math.max(0, d) * SLOPE
        if (v.y > cap) { v.y = cap; v.applyMatrix4(inverse); pos.setXYZ(i, v.x, v.y, v.z); lowered++ }
    }
    if (lowered) { pos.needsUpdate = true; hills.geometry.computeBoundingBox(); hills.geometry.computeBoundingSphere(); hills.geometry.computeVertexNormals() }
}

// Little plants right at the fence would poke through its planks: the triangles of the plants in a narrow strip along the fence are left out.
function cullPlantsAtFence(plant, fence) {
    const geo = plant.geometry
    if (!geo || !geo.index || plant.userData.instanced) return
    const box = new THREE.Box3().setFromObject(fence)
    plant.updateWorldMatrix(true, false)
    const pos = geo.attributes.position, index = geo.index.array
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), keep = []
    for (let i = 0; i < index.length; i += 3) {
        a.fromBufferAttribute(pos, index[i]).applyMatrix4(plant.matrixWorld)
        b.fromBufferAttribute(pos, index[i + 1]).applyMatrix4(plant.matrixWorld)
        c.fromBufferAttribute(pos, index[i + 2]).applyMatrix4(plant.matrixWorld)
        const x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3
        const d = Math.max(box.min.x - x, x - box.max.x, box.min.z - z, z - box.max.z)             // outside the fence's footprint (negative: inside)
        const tall = Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y) < 1.0                      // (trees are big: they stay)
        if (tall && d > -0.25 && d < 0.9) continue
        keep.push(index[i], index[i + 1], index[i + 2])
    }
    if (keep.length !== index.length) geo.setIndex(keep)
}

function rippleWater(material, uniforms) {
    material.transparent = true
    material.depthWrite = false
    material.defines = { RIPPLES: uniforms.uRipples.value.length }
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { uTime: uniforms.uTime, uSky: uniforms.uSky, uSkyTurn: uniforms.uSkyTurn, uWaterSpeed: uniforms.uWaterSpeed, uRipples: uniforms.uRipples })
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldW;')
            .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWorldW;\nuniform float uTime;\nuniform sampler2D uSky;\nuniform float uSkyTurn;\nuniform float uWaterSpeed;\nuniform vec4 uRipples[RIPPLES];')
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
                // rings spreading from where people walk in the water (x, z, start time, strength)
                float foam = 0.0;
                for (int i = 0; i < RIPPLES; i++) {
                    vec4 rp = uRipples[i];
                    float age = uTime - rp.z;
                    if (rp.w <= 0.0 || age < 0.0 || age > 3.0) continue;
                    vec2 dv = p - rp.xy;
                    float d = length(dv) + 1e-4;
                    float front = age * 0.9;                                 // how far the ring has travelled
                    float env = exp(-abs(d - front) * 9.0) * exp(-age * 1.4) * rp.w;
                    float wave = sin((d - front) * 40.0);
                    g += (dv / d) * wave * env * 6.0;
                    foam += max(wave, 0.0) * env;
                }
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
                col = mix(col, vec3(0.92, 0.97, 1.0), clamp(foam * 0.8, 0.0, 0.7));   // white crests on the rings
                diffuseColor.a = 0.7 + 0.25 * fres + 0.2 * clamp(foam, 0.0, 1.0);
            `)
    }
}

// the final look: soft dreamy colour, soft edges, then the colours are made ready for the screen
const DreamShader = {
    uniforms: { tDiffuse: { value: null }, uTint: { value: DREAM.tint }, uVignette: { value: DREAM.vignette }, uTime: { value: 0 }, uExpo: { value: DREAM.exposure }, uKnee: { value: DREAM.highlight } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uTint; uniform float uVignette; uniform float uTime; uniform float uExpo; uniform float uKnee;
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
            // brightness: a little darker overall, and whites are rolled off softly instead of burning out
            c *= uExpo;
            float peak = max(c.r, max(c.g, c.b));
            if (peak > uKnee) c *= (uKnee + (peak - uKnee) / (1.0 + (peak - uKnee) * 2.5)) / peak;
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
        nearExpo: { value: 1 }, nearKnee: { value: 9 }, nearUntil: { value: 12 }, farFrom: { value: 38 },
    }
    this.quad = new Pass.FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
            uniform sampler2D tScene, tDepth, tOld; uniform float near, far, dampNear, dampFar, from, to, blur, nearExpo, nearKnee, nearUntil, farFrom; uniform vec2 texel;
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
                {   // the area you walk in is dimmer (and its whites are squeezed softly); the background keeps its brightness
                    float g = smoothstep(nearUntil, farFrom, distanceAt(vUv));
                    vec3 d = c.rgb * nearExpo;
                    float peak = max(d.r, max(d.g, d.b));
                    if (peak > nearKnee) d *= (nearKnee + (peak - nearKnee) / (1.0 + (peak - nearKnee) * 2.5)) / peak;
                    c.rgb = mix(d, c.rgb, g);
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
function buildWalkMap(ground, solids, waterBox) {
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
    // the stairs by the door are drawn as solid steps: clear them so the ramp (in `at` below) takes their place
    const st = WALK.stairs
    if (st) for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
        const px = box.min.x + ix * cell, pz = box.min.z + iz * cell
        if (px >= st.x0 - 0.01 && px <= st.x1 && pz >= st.z0 - 0.01 && pz <= st.z1 + 0.01) blocked[iz * nx + ix] = 0
    }
    for (let k = 0; k < height.length; k++) if (Number.isNaN(height[k])) blocked[k] = 1   // off the edge of the grass
    // the hills at the back are scenery: you walk on the field, not up them (steep, or raised above the field)
    for (let iz = 1; iz < nz - 1; iz++) for (let ix = 1; ix < nx - 1; ix++) {
        const k = iz * nx + ix, hk = height[k]
        if (Number.isNaN(hk)) continue
        const sx = (height[k + 1] - height[k - 1]) / (2 * cell), sz = (height[k + nx] - height[k - nx]) / (2 * cell)
        const px = box.min.x + ix * cell, pz = box.min.z + iz * cell
        const inPond = waterBox && px > waterBox.min.x - 0.6 && px < waterBox.max.x + 0.6 && pz > waterBox.min.z - 0.6 && pz < waterBox.max.z + 0.6
        if (inPond) continue                                            // the pond and its banks are fine to walk into
        if (hk > WALK.maxHeight || Math.hypot(sx, sz) > WALK.maxSlope) blocked[k] = 1
    }

    const groundAt = (x, z) => {
        const fx = (x - box.min.x) / cell, fz = (z - box.min.z) / cell
        const ix = Math.floor(fx), iz = Math.floor(fz)
        if (ix < 0 || iz < 0 || ix >= nx - 1 || iz >= nz - 1) return NaN
        const tx = fx - ix, tz = fz - iz, k = iz * nx + ix
        const h00 = height[k], h10 = height[k + 1], h01 = height[k + nx], h11 = height[k + nx + 1]
        const hs = [h00, h10, h01, h11].filter((h) => !Number.isNaN(h))
        if (hs.length < 4) return hs.length ? Math.max(...hs) : NaN
        return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz
    }
    // ground height, with the invisible ramp over the stairs
    const at = (x, z) => {
        const h = groundAt(x, z)
        if (st && x >= st.x0 && x <= st.x1 && z >= st.z0 && z <= st.z1) {
            const r = st.y0 + (st.y1 - st.y0) * Math.min(1, (x - st.x0) / (st.xTop - st.x0))
            return Number.isNaN(h) ? r : Math.max(h, r)
        }
        return h
    }
    // how many blocked squares the body (a circle) overlaps at x, z. 0 = free
    const overlap = (x, z) => {
        // on the stairs the body is slimmer (the steps are only 0.8 wide), so you climb them in the middle instead of floating beside them
        const onSteps = st && x > st.x0 - 0.45 && x < st.x1 + 0.1 && z >= st.z0 && z <= st.z1
        const r = (onSteps ? Math.min(WALK.radius, 0.22) : WALK.radius) / cell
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
export async function createGrassWorld({ renderer, gltfLoader, file, skyFile, view, onProgress }) {
    const gltf = await gltfLoader.loadAsync(file, onProgress)
    try { await realizeInstancing(gltf) } catch (e) { console.warn('[grass] could not build the instanced plants', e) }
    // The export may hold the single joined mesh "plants" AND the hundreds of original plants it was made from (hidden in Blender
    // but exported anyway): the originals are dropped, so nothing is drawn twice and there are not 1000 extra draw calls.
    const joinedPlants = gltf.scene.getObjectByName('plants')
    if (joinedPlants && joinedPlants.isMesh) {
        const drop = []
        gltf.scene.traverse((o) => { if (o !== joinedPlants && o.isMesh && isPlant(o)) drop.push(o) })
        for (const o of drop) if (o.parent) o.parent.remove(o)
        if (drop.length) console.log('[grass] dropped ' + drop.length + ' loose plants (the joined "plants" mesh is used)')
    }

    // (your sky script, as asked)
    const sky = await new THREE.TextureLoader().loadAsync(skyFile)
    sky.mapping = THREE.EquirectangularReflectionMapping
    sky.encoding = THREE.sRGBEncoding      // (this three.js version calls `colorSpace` `encoding`)

    const scene = new THREE.Scene()
    scene.background = sky
    scene.fog = new THREE.Fog(DREAM.haze.color, DREAM.haze.near, DREAM.haze.far)

    const uniforms = {
        uTime: { value: 0 }, uSway: { value: DREAM.grassSway }, uFieldC: { value: new THREE.Vector2(41.4, 31) }, uSky: { value: sky }, uSkyTurn: { value: 0 }, uWaterSpeed: { value: DREAM.waterSpeed },
        uRipples: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -99, 0)) },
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
    let ground = null, water = null, backdrop = null, fence = null
    const solids = [], plants = []
    gltf.scene.traverse((o) => {
        if (o.name === 'skybox') { o.visible = false; return }
        if (!o.isMesh) return
        const flat = (m) => new THREE.MeshBasicMaterial({
            name: m.name, map: m.map || null, color: m.color ? m.color.clone() : 0xffffff,
            transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest || 0, side: m.side,
        })
        o.material = Array.isArray(o.material) ? o.material.map(flat) : flat(o.material)
        if (o.name === 'grassmesh') { ground = o; swayGrass(o.material, uniforms, SWAY.field, 0.3, 0.6) }
        else if (o.name === 'BGGRASS') { backdrop = o; swayGrass(o.material, uniforms, SWAY.background, 0.3, 0.3) }
        else if (o.name === 'water') { water = o; rippleWater(o.material, uniforms); o.renderOrder = -2 }      // (the water is always drawn before the characters)
        else if (/^Far(Mountains|City|Clouds|Haze)$/.test(o.name)) {
            // the far away rings (scripts/far_backdrop/blender_far_backdrop.py): flat pictures, no collision. Mountains / city are cut out (hard alpha),
            // the clouds are soft; none of them is fogged (their pictures are already hazy)
            const cloud = o.name === 'FarClouds' || o.name === 'FarHaze'
            for (const m of [].concat(o.material)) {
                m.side = THREE.DoubleSide; m.fog = false
                m.transparent = cloud; m.depthWrite = !cloud; m.alphaTest = cloud ? 0.02 : 0.35
                m.needsUpdate = true
            }
            if (o.name === 'FarHaze') o.renderOrder = -5
            o.frustumCulled = false
        }
        else if (isPlant(o)) { plants.push(o); for (const m of [].concat(o.material)) flatPlant(m) }
        else if (/^(wall|buildings|Door|fen[cs]e)/i.test(o.name) || (o.parent && /^(wall|buildings|Door)/i.test(o.parent.name))) { solids.push(o);      // (a model with several pictures comes in as a group: its parts are called Cube003..., the group is called wall)
            if (/^(wall|buildings|Door|fen[cs]e)/i.test(o.name)) for (const m of [].concat(o.material)) if (m.color) { if (m.name === 'wall') m.color.multiplyScalar(WALL_DIM) }   // (looks stay as they are: only collision is new)      // (only the wall's own picture is dimmed, not the door)
            if (/^buildings/i.test(o.name)) swayGrass(o.material, uniforms, SWAY.far, 0.25, 0.2)
            if (/^fen[cs]e/i.test(o.name)) fence = o }   // (the fence is spelled "fense" in the model)
    })
    scene.add(gltf.scene)
    scene.updateMatrixWorld(true)
    if (fence && backdrop) { try { lowerHillsAtFence(backdrop, fence) } catch (e) { console.warn('[grass] hills at the fence', e) } }
    if (fence) for (const plant of plants) { try { cullPlantsAtFence(plant, fence) } catch (e) { console.warn('[grass] plants at the fence', e) } }
    const waterBox = water ? new THREE.Box3().setFromObject(water) : null      // the pond (you can wade into it)
    if (waterBox) { WATER.top.value = waterBox.max.y; WATER.box.value.set(waterBox.min.x, waterBox.min.z, waterBox.max.x, waterBox.max.z) }
    if (ground) { const gb = new THREE.Box3().setFromObject(ground); uniforms.uFieldC.value.set((gb.min.x + gb.max.x) / 2, (gb.min.z + gb.max.z) / 2) }
    const walkMap = ground ? buildWalkMap(ground, solids, waterBox) : null
    for (const plant of plants) swayPlant(plant, uniforms, walkMap)      // (plants never block walking: they are not in `solids`)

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
    // the glow is soft anyway: it is worked out at half the size (a quarter of the pixels), which costs far less and looks the same
    const bloom = new UnrealBloomPass(new THREE.Vector2(Math.max(2, size.x >> 1), Math.max(2, size.y >> 1)), DREAM.glow, DREAM.glowSize, DREAM.glowFrom)
    bloom.setSize = function (w, h) { UnrealBloomPass.prototype.setSize.call(this, Math.max(2, w >> 1), Math.max(2, h >> 1)) }
    composer.addPass(bloom)
    const dream = new ShaderPass(DreamShader)
    composer.addPass(dream)

    const lastLook = { yaw: 0, pitch: 0, ghostCut: 0 }
    const api = { onUi: null, onLocalPos: null, onLeave: null, onLeaveStart: null }   // onLeave: the door was used (go home)        // onUi(hidden): hide / show the chat windows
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
    // the name over somebody: in their chat colour (the admin's in rainbow colours), with a crossed-out speaker when muted
    const peerFlags = new Map()                  // name -> { admin, mute }
    function nameLabel(name, colour, flags = peerFlags.get(name) || {}) {
        const c = document.createElement('canvas'); c.width = 512; c.height = 96
        const g = c.getContext('2d')
        const icon = flags.mute ? 64 : 0          // room on the left for the mute sign
        let px = 56
        g.font = `bold ${px}px Arial, Helvetica, sans-serif`
        while (px > 22 && g.measureText(name).width > 480 - icon) { px -= 2; g.font = `bold ${px}px Arial, Helvetica, sans-serif` }   // long names get a smaller letter
        g.textAlign = 'center'; g.textBaseline = 'middle'
        const tw = g.measureText(name).width, cx = 256 + icon / 2
        g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(name, cx, 50)
        if (flags.admin) {
            const grad = g.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0)
            ;['#ff2d6f', '#ffb300', '#29d17a', '#2b9bff', '#b24dff'].forEach((col, i, all) => grad.addColorStop(i / (all.length - 1), col))
            g.fillStyle = grad
        } else g.fillStyle = colour
        g.fillText(name, cx, 50)
        if (icon) {                               // a speaker with a red line through it, just left of the name
            const x = cx - tw / 2 - 58, y = 50
            g.save(); g.lineJoin = 'round'; g.lineCap = 'round'
            const speaker = () => { g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 10, y - 9); g.lineTo(x + 24, y - 21); g.lineTo(x + 24, y + 21); g.lineTo(x + 10, y + 9); g.lineTo(x, y + 9); g.closePath() }
            speaker(); g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.stroke(); g.fillStyle = '#ffffff'; g.fill()
            g.beginPath(); g.moveTo(x + 32, y - 13); g.lineTo(x + 50, y + 13); g.moveTo(x + 50, y - 13); g.lineTo(x + 32, y + 13)
            g.lineWidth = 13; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.stroke(); g.lineWidth = 7; g.strokeStyle = '#ff2030'; g.stroke()
            g.restore()
        }
        const tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false, transparent: true }))
        sprite.scale.set(1.6, 0.3, 1); sprite.position.y = 1.95; sprite.renderOrder = 999
        return sprite
    }
    function makePeer(name, colour) {
        const group = new THREE.Group()
        const label = nameLabel(name, colour)
        group.add(label)
        scene.add(group)
        const peer = { group, label, colour, target: new THREE.Vector3(), yaw: 0, targetYaw: 0, fresh: true, model: null, height: 1.7 }
        dressPeer(peer, null)                     // the default man until their own drawing arrives
        return peer
    }
    // put a (new) drawn character on somebody
    let dressCount = 0
    function dressPeer(peer, skin) {
        const key = skin ? JSON.stringify(skin) : ''
        if (peer.skinKey === key && (peer.model || peer.dressing)) return          // (the same drawing again: nothing to build)
        peer.skinKey = key; peer.dressing = true
        const ticket = ++dressCount
        peer.ticket = ticket
        buildCharacter(skin).then((model) => {
            if (peer.ticket !== ticket || !peer.group.parent) { if (model.dispose) model.dispose(); return }
            peer.dressing = false
            if (peer.model) { peer.group.remove(peer.model.group); if (peer.model.dispose) peer.model.dispose() }
            sizePlayer(model)
            peer.model = model; peer.height = model.height
            peer.group.add(model.group)
            peer.label.position.y = model.height + 0.22
        }).catch((e) => { peer.dressing = false; peer.skinKey = null; console.warn('[grass] character', e) })
    }
    const peerSkins = new Map()
    function setPeerSkin(name, skin) {
        peerSkins.set(name, skin)
        const peer = peers.get(name)
        if (peer) dressPeer(peer, skin)
    }
    function setPeer(name, colour, p) {
        let peer = peers.get(name)
        if (!p) { if (peer) { dropBubble(peer); scene.remove(peer.group); if (peer.model && peer.model.dispose) peer.model.dispose(); if (peer.label) { peer.label.material.map.dispose(); peer.label.material.dispose() }; peers.delete(name); lastPeerPos.delete(name) } return }
        if (!peer) { peer = makePeer(name, colour || '#f08a00'); peers.set(name, peer); if (peerSkins.has(name)) dressPeer(peer, peerSkins.get(name)) }
        peer.target.set(p[0], p[1], p[2]); peer.targetYaw = p[3]; peer.emote = p[4] | 0
        if (peer.fresh) { peer.group.position.copy(peer.target); peer.yaw = p[3]; peer.fresh = false }
    }
    function renamePeer(from, to) {
        const peer = peers.get(from)
        if (!peer) return
        peers.delete(from)
        if (peerFlags.has(from)) { peerFlags.set(to, peerFlags.get(from)); peerFlags.delete(from) }
        const y = peer.label.position.y
        peer.group.remove(peer.label); peer.label = nameLabel(to, peer.colour); peer.label.position.y = y; peer.group.add(peer.label)
        peers.set(to, peer)
        if (peerSkins.has(from)) { peerSkins.set(to, peerSkins.get(from)); peerSkins.delete(from) }
    }
    function setPeerFlags(name, flags) {
        const before = peerFlags.get(name) || {}
        const now = { admin: !!flags.admin, mute: flags.mute || 0 }
        peerFlags.set(name, now)
        const peer = peers.get(name)
        if (!peer || (!!before.admin === now.admin && !!before.mute === !!now.mute)) return
        const y = peer.label.position.y
        peer.group.remove(peer.label); peer.label.material.map.dispose(); peer.label.material.dispose(); peer.label = nameLabel(name, peer.colour); peer.label.position.y = y; peer.group.add(peer.label)
    }
    function clearPeers() { for (const name of [...peers.keys()]) setPeer(name, null, null) }
    const peerFrustum = new THREE.Frustum(), peerProj = new THREE.Matrix4(), peerSphere = new THREE.Sphere()
    function movePeers(dt) {
        const f = 1 - Math.exp(-10 * dt)
        peerProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); peerFrustum.setFromProjectionMatrix(peerProj)
        for (const peer of peers.values()) {
            const pos = peer.group.position, bx = pos.x, by = pos.y, bz = pos.z
            pos.lerp(peer.target, f)
            let d = peer.targetYaw - peer.yaw
            d = Math.atan2(Math.sin(d), Math.cos(d))
            peer.yaw += d * f
            peer.group.rotation.y = peer.yaw
            if (!peer.model) continue
            // far away or off screen: the figure's walking and hair are worked out less often (nobody can see the difference), with the time that went by added up
            peerSphere.center.set(pos.x, pos.y + 1, pos.z); peerSphere.radius = 2.2
            const dist = camera.position.distanceTo(pos), onScreen = peerFrustum.intersectsSphere(peerSphere)
            const every = !onScreen ? 1 / 8 : dist > 45 ? 1 / 30 : dist > 22 ? 1 / 45 : 0
            peer.accDt = (peer.accDt || 0) + dt
            if (peer.accDt < every) continue
            const udt = peer.accDt; peer.accDt = 0
            const dtp = Math.max(dt, 1e-3), pvx = (pos.x - bx) / dtp, pvz = (pos.z - bz) / dtp
            const speed = Math.hypot(pos.x - bx, pos.y - by, pos.z - bz) / dtp
            const psy = Math.sin(peer.yaw), pcy = Math.cos(peer.yaw)
            const floor = walkMap ? walkMap.heightAt(pos.x, pos.z) : pos.y
            if (peer.model) peer.model.update(udt, { speed, fwd: -(pvx * psy + pvz * pcy), side: pvx * pcy - pvz * psy, airborne: peer.group.position.y > floor + 0.08, emote: peer.emote === 4 ? 0 : peer.emote || 0, crouch: peer.emote === 4 })
        }
    }
    // ---------- speech bubbles over people (their drawing, in a bubble that takes the place of their name for a few seconds) ----------
    // The bubble is a picture standing in the 3D world just over the head (the same way the name is), so nothing about the page can hide it.
    const bubbleScene = new THREE.Scene()            // bubbles are drawn on their own, after the glow / colour effects, so nothing washes them out
    const BUBBLE = { seconds: 5, maxWidth: 240, pxPerMetre: 120 }
    const SAFE_DRAWING = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/
    function bubbleTexture(img, name, colour, flags) {
        const S = 2                                                          // drawn twice as sharp as it is shown
        const k = Math.min(1, BUBBLE.maxWidth / img.naturalWidth)
        const iw = Math.max(1, Math.round(img.naturalWidth * k)), ih = Math.max(1, Math.round(img.naturalHeight * k))
        const measure = document.createElement('canvas').getContext('2d')
        let font = Math.max(12, Math.min(18, Math.floor(iw / (name.length * 0.62))))        // the name: as big as fits across the drawing
        measure.font = `bold ${font}px Arial, Helvetica, sans-serif`
        const nameW = Math.ceil(measure.measureText(name).width)
        const PAD = 6, BORDER = 2, HEAD = font + 5, TAIL = 11
        const innerW = Math.max(iw, nameW), w = innerW + PAD * 2 + BORDER * 2, bodyH = HEAD + ih + PAD * 2 + BORDER * 2
        const c = document.createElement('canvas'); c.width = w * S; c.height = (bodyH + TAIL) * S
        const g = c.getContext('2d'); g.scale(S, S)
        const r = 10, x0 = BORDER / 2, y0 = BORDER / 2, x1 = w - BORDER / 2, y1 = bodyH - BORDER / 2
        g.beginPath()
        g.moveTo(x0 + r, y0); g.lineTo(x1 - r, y0); g.arcTo(x1, y0, x1, y0 + r, r); g.lineTo(x1, y1 - r); g.arcTo(x1, y1, x1 - r, y1, r)
        g.lineTo(w / 2 + 8, y1); g.lineTo(w / 2, bodyH + TAIL - 1); g.lineTo(w / 2 - 8, y1)         // the tail points down at the head
        g.lineTo(x0 + r, y1); g.arcTo(x0, y1, x0, y1 - r, r); g.lineTo(x0, y0 + r); g.arcTo(x0, y0, x0 + r, y0, r); g.closePath()
        // pick a background that the ink shows up on: light ink gets a dark bubble, dark ink gets a white one
        let lum = 0, n = 0
        try {
            const t = document.createElement('canvas'); t.width = Math.min(96, img.naturalWidth); t.height = Math.min(96, img.naturalHeight)
            const tg = t.getContext('2d'); tg.drawImage(img, 0, 0, t.width, t.height)
            const d = tg.getImageData(0, 0, t.width, t.height).data
            for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) { lum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255; n++ }
        } catch (e) {}
        const darkBg = n > 0 && lum / n > 0.55
        const bg = darkBg ? '#15151f' : '#ffffff'
        g.fillStyle = bg; g.fill(); g.lineJoin = 'round'; g.lineWidth = BORDER + 1; g.strokeStyle = colour || '#888'; g.stroke()
        g.font = `bold ${font}px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
        if (flags && flags.admin) { const gr = g.createLinearGradient(w / 2 - nameW / 2, 0, w / 2 + nameW / 2, 0); ['#ff2d6f', '#ffb300', '#29d17a', '#2b9bff', '#b24dff'].forEach((col, i, all) => gr.addColorStop(i / (all.length - 1), col)); g.fillStyle = gr }
        else g.fillStyle = colour || '#888'
        const ty = BORDER + PAD / 2 + font / 2 + 1
        g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = darkBg ? '#000' : '#fff'; g.strokeText(name, w / 2, ty)   // outline so any colour name stays readable
        g.fillText(name, w / 2, ty)
        g.imageSmoothingEnabled = false
        g.drawImage(img, (w - iw) / 2, BORDER + PAD / 2 + HEAD, iw, ih)
        const tex = new THREE.CanvasTexture(c); tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter
        return { tex, width: w, height: bodyH + TAIL }
    }
    function say(name, colour, drawing) {
        let peer = peers.get(name)
        if (!peer) { const low = String(name).trim().toLowerCase(); for (const [n, pr] of peers) if (n.trim().toLowerCase() === low) { peer = pr; break } }
        if (!peer) { console.warn('[grass] speech bubble: nobody called "' + name + '" is on the grass (they have to be walking to be seen)'); return }
        if (!SAFE_DRAWING.test(drawing)) return
        const img = new Image()
        img.onload = () => {
            if (!peers.has(name) && ![...peers.values()].includes(peer)) return
            try {
                dropBubble(peer)
                const { tex, width, height } = bubbleTexture(img, name, peer.colour, peerFlags.get(name))
                const material = new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false, transparent: true, toneMapped: false, alphaTest: 0.5, color: 0xffffff, opacity: 1 })   // (a little dimmer: the glow would turn pure white into a blur)
                const sprite = new THREE.Sprite(material)
                sprite.center.set(0.5, 0)                                  // the tail's tip is at the bottom middle
                sprite.renderOrder = 1000; sprite.frustumCulled = false
                sprite.userData = { w: width / BUBBLE.pxPerMetre, h: height / BUBBLE.pxPerMetre }
                sprite.position.y = peer.height + 0.05
                bubbleScene.add(sprite)
                peer.bubble = { sprite, tex, material, born: performance.now(), until: performance.now() + BUBBLE.seconds * 1000 }
            } catch (e) { console.warn('[grass] speech bubble', e) }
        }
        img.src = drawing
    }
    function dropBubble(peer) {
        const b = peer.bubble
        if (!b) return
        bubbleScene.remove(b.sprite); b.tex.dispose(); b.material.dispose()
        peer.bubble = null
        if (peer.label) peer.label.visible = true                      // the big name comes back
    }
    function placeBubbles() {
        const now = performance.now()
        for (const peer of peers.values()) {
            const b = peer.bubble
            if (!b) continue
            if (now > b.until) { dropBubble(peer); continue }
            if (peer.label) peer.label.visible = false          // the bubble stands in for the big name while it is up
            const dist = camera.position.distanceTo(peer.group.position)
            const k = THREE.MathUtils.clamp(dist / 4, 1, 3)           // further away = bigger in the world, so it stays readable
            b.sprite.scale.set(b.sprite.userData.w * k, b.sprite.userData.h * k, 1)
            b.sprite.position.set(peer.group.position.x, peer.group.position.y + peer.height + 0.05, peer.group.position.z)
            b.material.opacity = 1
        }
        if (bubbleScene.children.length) {
            const ac = renderer.autoClear; renderer.autoClear = false; renderer.clearDepth()
            renderer.render(bubbleScene, camera)
            renderer.autoClear = ac
        }
    }

    // ---------- splashing in the water ----------
    // walking in the pond starts rings in the water shader and throws up a few drops (for you and for everybody else too)
    const waterTop = waterBox ? waterBox.max.y : -Infinity
    let rippleSlot = 0
    function ripple(x, z, strength) {
        const r = uniforms.uRipples.value[rippleSlot]
        rippleSlot = (rippleSlot + 1) % uniforms.uRipples.value.length
        r.set(x, z, time, strength)
    }
    const DROPS = 240
    const dropPos = new Float32Array(DROPS * 3).fill(-999), dropVel = new Float32Array(DROPS * 3), dropLife = new Float32Array(DROPS)
    const dropGeo = new THREE.BufferGeometry(); dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPos, 3))
    const dropDot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(235,248,255,0.9)'); r.addColorStop(1, 'rgba(235,248,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c) })()
    const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({ color: 0xeef8ff, map: dropDot, size: 0.05, transparent: true, opacity: 0.95, depthWrite: false }))   // round drops
    drops.frustumCulled = false
    scene.add(drops)
    let dropNext = 0
    function splash(x, z, amount, speed) {
        for (let i = 0; i < amount; i++) {
            const k = dropNext; dropNext = (dropNext + 1) % DROPS
            const a = Math.random() * Math.PI * 2, out = (0.3 + Math.random() * 0.9) * speed
            dropPos[k * 3] = x + Math.cos(a) * 0.12; dropPos[k * 3 + 1] = waterTop + 0.02; dropPos[k * 3 + 2] = z + Math.sin(a) * 0.12
            dropVel[k * 3] = Math.cos(a) * out; dropVel[k * 3 + 1] = 1.2 + Math.random() * 1.6 * speed; dropVel[k * 3 + 2] = Math.sin(a) * out
            dropLife[k] = 1
        }
    }
    function moveDrops(dt) {
        for (let k = 0; k < DROPS; k++) {
            if (dropLife[k] <= 0) continue
            dropVel[k * 3 + 1] -= 9.8 * dt
            dropPos[k * 3] += dropVel[k * 3] * dt; dropPos[k * 3 + 1] += dropVel[k * 3 + 1] * dt; dropPos[k * 3 + 2] += dropVel[k * 3 + 2] * dt
            if (dropPos[k * 3 + 1] < waterTop) { dropLife[k] = 0; dropPos[k * 3 + 1] = -999 }
        }
        dropGeo.attributes.position.needsUpdate = true
    }
    // somebody (you or another walker) at feet position p, moving at `speed`: ripples and drops while they are in the water
    const wading = new Map()
    const waterSfx = createWaterSounds()
    function wade(id, p, speed, dt, vy = 0) {
        const inWater = waterBox && p.y < waterTop - 0.02 && p.x > waterBox.min.x && p.x < waterBox.max.x && p.z > waterBox.min.z && p.z < waterBox.max.z
        const w = wading.get(id) || { inside: false, next: 0 }
        const at = { x: p.x, y: p.y + 0.1, z: p.z }       // every water sound is 3D: it comes from the feet that made it (yours too)
        const power = Math.min(1.5, speed / 3 + Math.max(0, -vy) / 4)                 // how hard they hit the water: running / jumping in = big
        if (inWater && !w.inside) {                                                      // stepping in: a splash that grows with speed and fall
            ripple(p.x, p.z, 1.4 + power * 0.9); splash(p.x, p.z, Math.round(22 + power * 26), 1.0 + power * 0.7)
            waterSfx.play('splash', { at, volume: Math.min(1, 0.45 + power * 0.4) })
        }
        if (!inWater && w.inside) {                                                      // stepping out: water runs off, a few drops
            ripple(p.x, p.z, 0.9); waterSfx.play('exit', { at, volume: 0.6 }); setTimeout(() => waterSfx.play('drip', { at, volume: 0.35 }), 450 + Math.random() * 300)
        }
        if (inWater && speed > 0.25) {
            w.next -= dt
            if (w.next <= 0) {
                w.next = speed > 3.5 ? 0.2 : 0.32
                ripple(p.x, p.z, 0.8 + Math.min(speed, 5) * 0.12); splash(p.x, p.z, Math.round(4 + speed * 2), 0.5 + speed * 0.15)
                waterSfx.play('step', { at, volume: Math.min(0.9, 0.25 + speed * 0.12) })        // wading: a step in the water each time
            }
        }
        w.inside = inWater
        wading.set(id, w)
    }
    const lastPeerPos = new Map()
    let ambientDrop = 3
    function splashPeople(dt) {
        if (!waterBox) return
        if (walk.on) wade('me', walk.pos, Math.hypot(walk.vx, walk.vz), dt, walk.vy)
        if (api.active) {                                                       // the pond is alive: now and then a drop falls in somewhere (a ring and a quiet plop)
            ambientDrop -= dt
            if (ambientDrop <= 0) {
                ambientDrop = 2.5 + Math.random() * 5.5
                const x = waterBox.min.x + 0.3 + Math.random() * (waterBox.max.x - waterBox.min.x - 0.6), z = waterBox.min.z + 0.3 + Math.random() * (waterBox.max.z - waterBox.min.z - 0.6)
                ripple(x, z, 0.45 + Math.random() * 0.3); splash(x, z, 3, 0.4)
                waterSfx.play('drip', { at: { x, y: waterTop, z }, volume: 0.3 })
            }
            waterSfx.warm(); waterSfx.listen(camera)
        }
        for (const [name, peer] of peers) {
            const p = peer.group.position, before = lastPeerPos.get(name)
            const speed = before ? before.distanceTo(p) / Math.max(dt, 1e-3) : 0
            wade(name, p, speed, dt)
            if (before) before.copy(p); else lastPeerPos.set(name, p.clone())
        }
        moveDrops(dt)
    }

    // your own position for the others (a few times a second, only while you walk)
    let lastSent = 0, lastSentPos = null
    function shareMyPosition(force) {
        if (!api.onLocalPos) return
        if (!walk.on) { if (lastSentPos) { lastSentPos = null; api.onLocalPos(null) } return }
        const now = performance.now()
        const p = [walk.pos.x, walk.pos.y, walk.pos.z, walk.yaw]
        if (walk.emote) p.push(walk.emote)                                  // (sitting / lying / dancing, so the others see it too)
        else if (walk.crouch) p.push(4)                                     // 4 = crouching
        const moved = !lastSentPos || p.length !== lastSentPos.length || p.some((v, i) => Math.abs(v - lastSentPos[i]) > 0.004)
        if (force || (now - lastSent > 90 && moved) || now - lastSent > 2000) { lastSent = now; lastSentPos = p; api.onLocalPos(p) }
    }

    // ---------- your own character (seen in third person) ----------
    let myModel = null, mySkinTicket = 0
    function setMySkin(skin) {
        const ticket = ++mySkinTicket
        buildCharacter(skin).then((model) => {
            if (ticket !== mySkinTicket) { if (model.dispose) model.dispose(); return }
            if (myModel) { scene.remove(myModel.group); if (myModel.dispose) myModel.dispose() }
            myModel = sizePlayer(model)
            myModel.group.visible = false
            scene.add(myModel.group)
        }).catch((e) => console.warn('[grass] my character', e))
    }
    setMySkin(null)

    // ---------- walking (the glasshead cheat) ----------
    const ui = (hidden) => { if (api.onUi) api.onUi(hidden) }
    const walk = { emote: 0, front: false, frontK: 0, third: false, orbiting: false, orbitYaw: 0, orbitPitch: 0, view: 0, on: false, yaw: 0, pitch: 0, pos: new THREE.Vector3(), vy: 0, vx: 0, vz: 0, onGround: true, keys: new Set(), back: 0, eye: WALK.eye }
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
        lockPointer(canvas)                           // (if that fails: drag to look instead)
    }
    function stopWalk() {
        if (!walk.on) return
        closeWheel(false)
        walk.on = false
        walk.emote = 0
        walk.orbiting = false
        if (myModel) myModel.group.visible = false
        walk.paused = false
        ui(false)
        walk.keys.clear()
        walk.back = 1                                 // glide back to the photo view
        walk.backFrom = { pos: camera.position.clone(), quat: camera.quaternion.clone() }
        if (document.pointerLockElement === canvas) document.exitPointerLock()
    }
    // right-click while walking: stop and show the windows. Right-click on empty space (not a window): walk again, windows away.
    function pauseWalk() {
        closeWheel(false)
        walk.paused = true
        walk.keys.clear(); walk.vx = walk.vz = 0; walk.dragging = false
        walk.pausing = true
        if (document.pointerLockElement === canvas) document.exitPointerLock()
        ui(false)
    }
    function resumeWalk() {
        walk.paused = false
        walk.ignoreUntil = performance.now() + 80
        lockPointer(canvas)
        ui(true)
    }
    // ---------- the dance wheel: hold C, move the mouse towards a dance, let go of C ----------
    const wheel = { open: false, el: null, svg: null, label: null, dot: null, wedges: [], vx: 0, vy: 0, sel: -1, timer: 0 }
    function buildWheel() {
        const NS = 'http://www.w3.org/2000/svg', N = DANCES.length, C = 170, R0 = 56, R1 = 156, GAP = 0.025
        const el = document.createElement('div')
        el.style.cssText = 'position:fixed;left:50%;top:50%;width:340px;height:340px;margin:-170px 0 0 -170px;z-index:2147482000;pointer-events:none;display:none;user-select:none'
        const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 340 340'); svg.setAttribute('width', '340'); svg.setAttribute('height', '340'); el.appendChild(svg)
        const bg = document.createElementNS(NS, 'circle'); bg.setAttribute('cx', C); bg.setAttribute('cy', C); bg.setAttribute('r', R1 + 8); bg.setAttribute('fill', 'rgba(0,0,0,0.35)'); svg.appendChild(bg)
        const pt = (r, a) => [C + r * Math.sin(a), C - r * Math.cos(a)]
        for (let i = 0; i < N; i++) {
            const a0 = (i / N) * Math.PI * 2 + GAP - Math.PI / N, a1 = ((i + 1) / N) * Math.PI * 2 - GAP - Math.PI / N
            const [x0, y0] = pt(R1, a0), [x1, y1] = pt(R1, a1), [x2, y2] = pt(R0, a1), [x3, y3] = pt(R0, a0)
            const path = document.createElementNS(NS, 'path')
            path.setAttribute('d', `M${x0} ${y0} A${R1} ${R1} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${R0} ${R0} 0 0 0 ${x3} ${y3} Z`)
            path.setAttribute('stroke', '#000'); path.setAttribute('stroke-width', '3'); svg.appendChild(path)
            const [tx, ty] = pt((R0 + R1) / 2, (i / N) * Math.PI * 2)
            const t = document.createElementNS(NS, 'text'); t.setAttribute('x', tx); t.setAttribute('y', ty + 5); t.setAttribute('text-anchor', 'middle')
            t.setAttribute('font-family', 'Courier New, monospace'); t.setAttribute('font-weight', '700'); t.setAttribute('font-size', '15'); t.textContent = DANCES[i].toUpperCase(); svg.appendChild(t)
            wheel.wedges.push({ path, t })
        }
        const label = document.createElementNS(NS, 'text'); label.setAttribute('x', C); label.setAttribute('y', C + 5); label.setAttribute('text-anchor', 'middle')
        label.setAttribute('font-family', 'Courier New, monospace'); label.setAttribute('font-weight', '700'); label.setAttribute('font-size', '13'); label.setAttribute('fill', '#fff'); svg.appendChild(label)
        const dot = document.createElementNS(NS, 'circle'); dot.setAttribute('r', '6'); dot.setAttribute('fill', '#fe91ff'); dot.setAttribute('stroke', '#000'); dot.setAttribute('stroke-width', '2'); svg.appendChild(dot)
        document.body.appendChild(el)
        Object.assign(wheel, { el, svg, label, dot })
    }
    function paintWheel() {
        wheel.wedges.forEach((w, i) => { const on = i === wheel.sel; w.path.setAttribute('fill', on ? '#fe91ff' : 'rgba(25,12,30,0.82)'); w.t.setAttribute('fill', on ? '#000' : '#fe91ff') })
        wheel.label.textContent = wheel.sel >= 0 ? '' : (TOUCH_UI ? 'DRAG' : 'MOVE THE MOUSE')
        wheel.dot.setAttribute('cx', 170 + wheel.vx); wheel.dot.setAttribute('cy', 170 + wheel.vy)
    }
    function openWheel() {
        if (wheel.open || !walk.on || walk.paused) return
        if (!wheel.el) buildWheel()
        wheel.open = true; wheel.vx = wheel.vy = 0; wheel.sel = -1
        wheel.el.style.display = 'block'; paintWheel()
    }
    function closeWheel(pick) {
        clearTimeout(wheel.timer); wheel.timer = 0
        if (!wheel.open) return
        wheel.open = false; wheel.el.style.display = 'none'
        if (pick && wheel.sel >= 0) { walk.emote = danceEmote(wheel.sel); walk.keys.clear(); walk.vx = walk.vz = 0 }
    }
    function wheelMove(e) {
        wheel.vx += e.movementX || 0; wheel.vy += e.movementY || 0
        const m = Math.hypot(wheel.vx, wheel.vy), max = 100
        if (m > max) { wheel.vx *= max / m; wheel.vy *= max / m }
        if (m < 34) wheel.sel = -1
        else { const N = DANCES.length, a = (Math.atan2(wheel.vx, -wheel.vy) + Math.PI * 2 + Math.PI / N) % (Math.PI * 2); wheel.sel = Math.floor(a / (Math.PI * 2) * N) % N }
        paintWheel()
    }
    const onMove = (e) => {
        if (wheel.open) { wheelMove(e); return }
        if (!walk.on || walk.paused) return
        if (walk.orbiting) {                     // holding the middle button: the camera circles round you
            walk.orbitYaw -= e.movementX * WALK.look
            walk.orbitPitch = THREE.MathUtils.clamp(walk.orbitPitch + e.movementY * WALK.look, -0.6, 1.1)
            return
        }
        if (document.pointerLockElement === canvas || walk.dragging) {
            walk.yaw -= e.movementX * WALK.look
            walk.pitch = THREE.MathUtils.clamp(walk.pitch - e.movementY * WALK.look, -1.5, 1.5)
        }
    }
    const WALK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight']
    const onKeyDown = (e) => {
        if (!walk.on || typing(e)) return
        if (e.key === 'Escape') { if (wheel.open) { closeWheel(false); return } stopWalk(); return }
        // Ctrl crouches: Ctrl + W / A / S / D must not do the browser's own things (save page, select all, bookmark...)
        if (e.ctrlKey && !walk.paused) e.preventDefault()      // while walking, every Ctrl combo is ours: none of the browser's shortcuts fire (Ctrl+W / T / N are browser-reserved and can't be blocked by any page)
        const plain = !e.ctrlKey && !e.metaKey && !e.altKey
        // Tab or E = the same as a right-click: stop and show the windows / walk on again (E keeps its letter while you are typing a message)
        if (plain && !e.repeat && (e.code === 'Tab' || e.code === 'KeyE')) {
            if (!walk.paused) { if (performance.now() >= walk.ignoreUntil) { e.preventDefault(); pauseWalk() } }
            else if (e.code === 'Tab' || !(api.chatBusy && api.chatBusy())) { e.preventDefault(); resumeWalk() }
            return
        }
        if (walk.paused || performance.now() < walk.ignoreUntil) return
        // C: a tap = dance (the same key again stops it); HOLD C = the dance wheel (move the mouse to a dance, let go of C)
        if (plain && e.code === 'KeyC') {
            e.preventDefault()
            if (!e.repeat && !wheel.timer && !wheel.open) wheel.timer = setTimeout(() => { wheel.timer = 0; openWheel() }, 220)
            return
        }
        // Z = sit on the floor, X = lie down (the same key again, or any movement key, stops it)
        if (plain && !e.repeat && (e.code === 'KeyZ' || e.code === 'KeyX')) {
            const n = e.code === 'KeyZ' ? 1 : 2
            walk.emote = walk.emote === n ? 0 : n
            walk.keys.clear(); walk.vx = walk.vz = 0
            e.preventDefault(); return
        }
        // T or / = open the chat, the same as Enter (they only open it: sending is still Enter / SEND)
        if ((e.key === 'Enter' || (plain && (e.code === 'KeyT' || e.code === 'Slash'))) && api.onChatKey) {          // Enter: stop, show the windows and start typing (Enter again sends and walks on)
            e.preventDefault()
            pauseWalk()
            api.onChatKey()
            return
        }
        if (WALK_KEYS.includes(e.code)) { walk.keys.add(e.code); e.preventDefault() }
    }
    const onKeyUp = (e) => {
        walk.keys.delete(e.code)
        if (e.code === 'KeyC' && walk.on) {
            if (wheel.open) closeWheel(true)
            else if (wheel.timer) { clearTimeout(wheel.timer); wheel.timer = 0; if (!walk.paused && performance.now() >= walk.ignoreUntil) { walk.emote = isDanceEmote(walk.emote) ? 0 : 3; walk.keys.clear(); walk.vx = walk.vz = 0 } }
        }
    }
    let blurAt = -1e9
    window.addEventListener('blur', () => { blurAt = performance.now() })
    const onLock = () => {
        const locked = document.pointerLockElement === canvas
        // the Windows key (or alt-tab, a popup...) also lets go of the mouse, but only Esc should leave: when the window lost focus we stay in
        const focusLost = !document.hasFocus() || performance.now() - blurAt < 800
        if (walk.on && !locked && walk.hadLock && !walk.pausing && !walk.paused && !focusLost) stopWalk()   // Esc releases the mouse = back to the still view
        if (!locked) walk.pausing = false
        walk.hadLock = locked
    }
    let middleTimer = null, middleAt = 0
    const onDown = (e) => {
        if (!walk.on) return
        if (e.button === 1 && !walk.paused) {        // middle button: a click switches third person, holding it looks around you
            e.preventDefault()
            middleAt = performance.now()
            clearTimeout(middleTimer)
            middleTimer = setTimeout(() => { walk.orbiting = true }, 200)
            return
        }
        if (e.button === 2) {
            if (!walk.paused) pauseWalk()
            else if (e.target === canvas) resumeWalk()
            return
        }
        if (!walk.paused && e.target === canvas && document.pointerLockElement !== canvas) { walk.dragging = true; if (e.button === 0 && document.hasFocus()) lockPointer(canvas) }      // (a click takes the mouse back after the Windows key let it go)
    }
    canvas.addEventListener('contextmenu', (e) => { if (walk.on) e.preventDefault() })
    const onUp = (e) => {
        walk.dragging = false
        if (e && e.button === 1 && walk.on) {
            clearTimeout(middleTimer)
            if (!walk.orbiting && performance.now() - middleAt < 400) walk.third = !walk.third
            walk.orbiting = false
        }
    }
    window.addEventListener('auxclick', (e) => { if (walk.on && e.button === 1) e.preventDefault() })
    // 'pointerrawupdate' arrives as soon as the mouse moves (not once per drawn frame): less delay. mousemove stays as the fallback.
    let rawAt = 0
    window.addEventListener('pointerrawupdate', (e) => { rawAt = performance.now(); onMove(e) })
    window.addEventListener('mousemove', (e) => { if (performance.now() - rawAt > 150) onMove(e) })
    window.addEventListener('keydown', onKeyDown)
    // closing the tab by accident while walking (Ctrl+W can't be blocked by a page) asks "Leave site?" first
    window.addEventListener('beforeunload', (e) => { if (walk.on && !walk.paused) { e.preventDefault(); e.returnValue = '' } })
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', () => { walk.keys.clear(); closeWheel(false) })
    document.addEventListener('pointerlockchange', onLock)

    // ---------- touch screens: an on-screen stick (move), a look area (drag anywhere else) and buttons ----------
    walk.stick = { x: 0, y: 0, m: 0 }; walk.tJump = false; walk.tCrouch = false; walk.tRun = false
    const touchUI = { el: null, state: -1, btn: {} }
    function buildTouchUI() {
        const st = document.createElement('style')
        st.textContent = `
#ghtouch{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147481500;pointer-events:none;display:none;font-family:'Courier New',monospace;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none;-webkit-tap-highlight-color:transparent}
#ghtouch *{box-sizing:border-box;touch-action:none;-webkit-user-select:none;user-select:none}
#ghtouch .look{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:auto}
#ghtouch .pad{position:absolute;left:calc(18px + env(safe-area-inset-left));bottom:calc(30px + env(safe-area-inset-bottom));width:150px;height:150px;pointer-events:auto}
#ghtouch .ring{position:absolute;left:11px;top:11px;width:128px;height:128px;border-radius:50%;border:3px solid #fe91ff;background:radial-gradient(circle,rgba(254,145,255,.10) 0 40%,rgba(25,12,30,.38) 41% 100%);box-shadow:0 0 0 2px #000 inset}
#ghtouch .ring:before,#ghtouch .ring:after{content:'';position:absolute;background:rgba(254,145,255,.35)}
#ghtouch .ring:before{left:50%;top:10px;bottom:10px;width:2px;margin-left:-1px}
#ghtouch .ring:after{top:50%;left:10px;right:10px;height:2px;margin-top:-1px}
#ghtouch .knob{position:absolute;left:47px;top:47px;width:56px;height:56px;border-radius:50%;background:#fe91ff;border:3px solid #000;box-shadow:0 3px 8px rgba(0,0,0,.5)}
#ghtouch .b{position:absolute;pointer-events:auto;display:flex;align-items:center;justify-content:center;border-radius:50%;border:3px solid #fe91ff;background:rgba(25,12,30,.58);color:#fe91ff;font-weight:700;font-size:11px;letter-spacing:.5px;text-align:center;line-height:1.05;box-shadow:0 0 0 2px #000 inset}
#ghtouch .b.on,#ghtouch .b:active{background:#fe91ff;color:#000}
#ghtouch .top{position:absolute;top:calc(8px + env(safe-area-inset-top));right:calc(8px + env(safe-area-inset-right));display:flex;gap:6px;pointer-events:none}
#ghtouch .top .b{position:static;width:48px;height:40px;border-radius:10px;font-size:10px}
#ghtouch .exit{position:absolute;pointer-events:auto;top:calc(8px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left));width:44px;height:40px;border-radius:10px;font-size:16px}
#ghtouch .resume{position:absolute;pointer-events:auto;left:50%;top:calc(8px + env(safe-area-inset-top));transform:translateX(-50%);padding:0 18px;height:42px;width:auto;border-radius:21px;font-size:13px}
#ghtouch.paused .full{display:none}
#ghtouch:not(.paused) .resume{display:none}
#ghtouch.paused .look{display:none}
@media (max-height:420px){#ghtouch .pad{width:124px;height:124px;bottom:calc(12px + env(safe-area-inset-bottom))}#ghtouch .ring{left:6px;top:6px;width:112px;height:112px}#ghtouch .knob{left:39px;top:39px;width:46px;height:46px}}`
        document.head.appendChild(st)
        const el = document.createElement('div'); el.id = 'ghtouch'
        const mk = (cls, label, css, parent, title) => { const b = document.createElement('div'); b.className = cls; b.innerHTML = label; if (css) b.style.cssText = css; if (title) b.title = title; (parent || el).appendChild(b); return b }
        const full = document.createElement('div'); full.className = 'full'; full.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none'; el.appendChild(full)
        const look = mk('look', '', '', full)
        const pad = mk('pad', '<div class="ring"></div><div class="knob"></div>', '', full), knob = pad.querySelector('.knob')
        const R = (v) => `right:calc(${v}px + env(safe-area-inset-right))`, B = (v) => `bottom:calc(${v}px + env(safe-area-inset-bottom))`
        const jump = mk('b', 'JUMP', `${R(18)};${B(34)};width:84px;height:84px;font-size:13px`, full)
        const crouch = mk('b', 'CROUCH', `${R(112)};${B(30)};width:60px;height:60px`, full)
        const run = mk('b', 'RUN', `${R(26)};${B(130)};width:60px;height:60px`, full)
        const dance = mk('b', 'DANCE', `${R(102)};${B(104)};width:60px;height:60px`, full)
        const top = mk('top', '', '', full)
        const view = mk('b', 'VIEW', '', top, 'first / third person'), sit = mk('b', 'SIT', '', top), lie = mk('b', 'LIE', '', top), chat = mk('b', 'CHAT', '', top), menu = mk('b', 'MENU', '', top, 'show the windows')
        const exit = mk('b exit', '\u2715', '', full, 'leave walking')
        const resume = mk('b resume', 'WALK', '', el)
        document.body.appendChild(el)
        Object.assign(touchUI, { el, btn: { jump, crouch, run, dance, view, sit, lie } })

        // the stick
        let padId = null, cx = 0, cy = 0
        const setStick = (e) => {
            const ringEl = pad.querySelector('.ring'), R0 = Math.max(20, ringEl.offsetWidth / 2 - knob.offsetWidth / 2 - 3)   // (the knob stays inside the ring)
            let dx = e.clientX - cx, dy = e.clientY - cy; const m = Math.hypot(dx, dy)
            if (m > R0) { dx *= R0 / m; dy *= R0 / m }
            walk.stick.x = dx / R0; walk.stick.y = dy / R0; walk.stick.m = Math.min(1, m / R0)
            knob.style.transform = `translate(${dx}px,${dy}px)`
        }
        const endStick = (e) => { if (e.pointerId !== padId) return; padId = null; walk.stick.x = walk.stick.y = walk.stick.m = 0; knob.style.transform = '' }
        pad.addEventListener('pointerdown', (e) => { e.preventDefault(); padId = e.pointerId; pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; setStick(e) })
        pad.addEventListener('pointermove', (e) => { if (e.pointerId === padId) setStick(e) })
        pad.addEventListener('pointerup', endStick); pad.addEventListener('pointercancel', endStick)

        // look: drag anywhere that is not a control; a quick tap on the pink door opens it
        let lookId = null, lx = 0, ly = 0, downAt = 0, moved = 0
        look.addEventListener('pointerdown', (e) => { if (lookId !== null) return; e.preventDefault(); lookId = e.pointerId; look.setPointerCapture(e.pointerId); lx = e.clientX; ly = e.clientY; downAt = performance.now(); moved = 0 })
        look.addEventListener('pointermove', (e) => {
            if (e.pointerId !== lookId) return
            const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy)
            const k = WALK.look * 1.7
            walk.yaw -= dx * k; walk.pitch = THREE.MathUtils.clamp(walk.pitch - dy * k, -1.5, 1.5)
        })
        const endLook = (e) => {
            if (e.pointerId !== lookId) return
            lookId = null
            if (e.type === 'pointerup' && moved < 12 && performance.now() - downAt < 350 && !leaving && doorUnder(e.clientX, e.clientY)) leaveThroughDoor()
        }
        look.addEventListener('pointerup', endLook); look.addEventListener('pointercancel', endLook)

        // buttons
        const hold = (b, on, off) => {
            b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); on(e) })
            const end = (e) => { if (off) off(e) }
            b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end)
        }
        const tap = (b, fn) => hold(b, () => fn(), null)
        hold(jump, () => { walk.tJump = true }, () => { walk.tJump = false })
        tap(crouch, () => { walk.tCrouch = !walk.tCrouch })
        tap(run, () => { walk.tRun = !walk.tRun })
        tap(view, () => { walk.third = !walk.third })
        const emote = (n) => { walk.emote = walk.emote === n ? 0 : n; walk.keys.clear(); walk.vx = walk.vz = 0 }
        tap(sit, () => emote(1)); tap(lie, () => emote(2))
        tap(chat, () => { pauseWalk(); if (api.onChatKey) api.onChatKey() })
        tap(menu, () => pauseWalk())
        tap(exit, () => stopWalk())
        tap(resume, () => resumeWalk())
        // dance: a tap dances (again = stop); hold = the wheel, drag a finger towards a dance, let go
        let dTimer = 0, dx0 = 0, dy0 = 0, dId = null
        dance.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); dance.setPointerCapture(e.pointerId); dId = e.pointerId; dx0 = e.clientX; dy0 = e.clientY; clearTimeout(dTimer); dTimer = setTimeout(() => { dTimer = 0; openWheel() }, 320) })
        dance.addEventListener('pointermove', (e) => { if (e.pointerId !== dId || !wheel.open) return; wheelMove({ movementX: e.clientX - dx0, movementY: e.clientY - dy0 }); dx0 = e.clientX; dy0 = e.clientY })
        const dEnd = (e) => {
            if (e.pointerId !== dId) return; dId = null
            if (wheel.open) closeWheel(e.type === 'pointerup')
            else if (dTimer) { clearTimeout(dTimer); dTimer = 0; if (e.type === 'pointerup') { walk.emote = isDanceEmote(walk.emote) ? 0 : 3; walk.keys.clear(); walk.vx = walk.vz = 0 } }
        }
        dance.addEventListener('pointerup', dEnd); dance.addEventListener('pointercancel', dEnd)
        el.addEventListener('contextmenu', (e) => e.preventDefault())
    }
    function syncTouchUI() {
        if (!TOUCH_UI) return
        const want = !walk.on || leaving ? 0 : walk.paused ? 1 : 2
        if (want && !touchUI.el) buildTouchUI()
        if (!touchUI.el) return
        if (want !== touchUI.state) {
            touchUI.state = want
            touchUI.el.style.display = want ? 'block' : 'none'
            touchUI.el.classList.toggle('paused', want === 1)
            if (want !== 2) { walk.stick.x = walk.stick.y = walk.stick.m = 0; walk.tJump = false; const k = touchUI.el.querySelector('.knob'); if (k) k.style.transform = '' }
            if (!want) { walk.tCrouch = false; walk.tRun = false }
        }
        if (want === 2) {
            const b = touchUI.btn
            b.crouch.classList.toggle('on', walk.tCrouch); b.run.classList.toggle('on', walk.tRun); b.view.classList.toggle('on', !!walk.third)
            b.sit.classList.toggle('on', walk.emote === 1); b.lie.classList.toggle('on', walk.emote === 2); b.dance.classList.toggle('on', isDanceEmote(walk.emote))
        }
    }

    function stepWalk(dt) {
        let k = walk.keys
        if (walk.emote) {      // sitting / lying / dancing lasts until you move (or jump)
            if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].some((c) => k.has(c)) || (walk.stick && (walk.stick.m > 0.15 || walk.tJump))) walk.emote = 0
            else k = new Set()
        }
        let fwd = 0, side = 0
        if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1
        if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1
        if (k.has('KeyD') || k.has('ArrowRight')) side += 1
        if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1
        let len = Math.hypot(fwd, side) || 1, analog = 1
        if (walk.stick && walk.stick.m > 0.12 && !walk.emote) { fwd = -walk.stick.y; side = walk.stick.x; len = 1; analog = Math.min(1, walk.stick.m) }       // the on-screen stick: how far you push = how fast you go
        walk.crouch = (k.has('ControlLeft') || k.has('ControlRight') || walk.tCrouch) && !walk.emote
        const speed = (walk.crouch ? WALK.speed * 0.6 : (k.has('ShiftLeft') || k.has('ShiftRight') || walk.tRun) ? WALK.run : WALK.speed) * analog       // crouched = slow
        const sin = Math.sin(walk.yaw), cos = Math.cos(walk.yaw)
        const wantX = (side * cos - fwd * sin) / len * speed, wantZ = (-side * sin - fwd * cos) / len * speed
        const accel = Math.min(1, (walk.onGround ? 12 : 3) * dt)
        walk.vx += (wantX - walk.vx) * accel
        walk.vz += (wantZ - walk.vz) * accel
        if ((k.has('Space') || walk.tJump) && walk.onGround) { walk.vy = WALK.jump; walk.onGround = false }
        walk.vy -= WALK.gravity * dt

        // move one direction at a time so you slide along walls
        const p = walk.pos
        // a step is fine when it touches nothing solid, or at least gets you further out of something (so you can never get stuck),
        // and the ground there is not a cliff (small steps up are fine)
        const here = walkMap.overlap(p.x, p.z)
        const ok = (x, z) => { const n = walkMap.overlap(x, z), h = walkMap.heightAt(x, z); return (n === 0 || n < here) && !Number.isNaN(h) && h <= p.y + 0.45 }
        // move in small steps; when something is in the way, slide along it instead of stopping (walls at an angle, corners, doorposts)
        const dist = Math.hypot(walk.vx, walk.vz) * dt
        const steps = Math.max(1, Math.ceil(dist / 0.05))
        let mx = (walk.vx * dt) / steps, mz = (walk.vz * dt) / steps
        let hitWall = false
        for (let i = 0; i < steps; i++) {
            if (ok(p.x + mx, p.z + mz)) { p.x += mx; p.z += mz; continue }
            hitWall = true
            // which way is "out of the wall": the direction the blocked squares thin out
            const cur = walkMap.overlap(p.x, p.z)
            let gx = 0, gz = 0
            for (let k = 0; k < 16; k++) {
                const a = (k / 16) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a)
                const o = walkMap.overlap(p.x + dx * 0.06, p.z + dz * 0.06) - cur
                gx += dx * o; gz += dz * o
            }
            const gl = Math.hypot(gx, gz)
            let moved = false
            if (gl > 1e-6) {
                const ox = -gx / gl, oz = -gz / gl                    // (unit vector pointing away from the wall)
                const into = mx * ox + mz * oz                         // (negative = heading into it)
                const tx = mx - Math.min(0, into) * ox, tz = mz - Math.min(0, into) * oz       // (what is left of the move once the part into the wall is removed)
                if (ok(p.x + tx, p.z + tz)) { p.x += tx; p.z += tz; moved = true }
            }
            if (!moved) {                                              // (fall back to one axis at a time)
                if (ok(p.x + mx, p.z)) { p.x += mx; moved = true }
                else if (ok(p.x, p.z + mz)) { p.z += mz; moved = true }
            }
            if (!moved) break
        }
        if (hitWall) {      // your speed follows the sliding (so you do not build up speed into the wall)
            const sp = Math.hypot(walk.vx, walk.vz)
            if (sp > 0 && dt > 0) { walk.vx *= 0.9; walk.vz *= 0.9 }
        }
        p.y += walk.vy * dt
        const floor = walkMap.heightAt(p.x, p.z)
        if (!Number.isNaN(floor) && p.y <= floor) { p.y = floor; walk.vy = 0; walk.onGround = true } else walk.onGround = false

        // your eyes are as high as your drawn character's eyes (longer legs / body = taller)
        const pose = myModel && myModel.pose ? myModel.pose : { sit: 0, lay: 0 }
        walk.eye += ((myModel ? myModel.eye : WALK.eye) * (1 - 0.5 * pose.sit - 0.72 * pose.lay) - (pose.crouchDrop || 0) * PLAYER_SCALE - walk.eye) * Math.min(1, 8 * dt)         // your eyes come down when you sit / lie
        placeWalkCamera(dt)
    }

    // first person, or third person (behind you, or circling round you while the middle button is held)
    const fpQuat = new THREE.Quaternion(), tpQuat = new THREE.Quaternion(), tpPos = new THREE.Vector3(), aimAt = new THREE.Vector3(), aimHelper = new THREE.PerspectiveCamera()
    // how far you can go from `from` along `dir` before hitting a wall, building or door (both sides of their faces count)
    const camRay = new THREE.Raycaster(), tpDir = new THREE.Vector3(), DOUBLE = THREE.DoubleSide
    function wallDistance(from, dir, max) {
        camRay.set(from, dir); camRay.near = 0; camRay.far = max
        const sides = []
        for (const s of solids) s.traverse((m) => { if (m.isMesh) for (const mat of [].concat(m.material)) { sides.push([mat, mat.side]); mat.side = DOUBLE } })
        const hit = camRay.intersectObjects(solids, true)[0]
        for (const [mat, side] of sides) mat.side = side
        return hit ? hit.distance : max
    }
    // the camera never ends up inside a wall, the fence, the stairs or the hills: it is pushed out of anything closer than CAM_CLEAR,
    // and never below the grass (a rising hill ahead would otherwise cut into the picture)
    const CAM_CLEAR = 0.4
    const solidBoxes = solids.map((o) => new THREE.Box3().setFromObject(o).expandByScalar(CAM_CLEAR + 0.3))
    const ringDirs = []
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ringDirs.push(new THREE.Vector3(Math.sin(a), 0, Math.cos(a))) }
    ringDirs.push(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0))
    const pushTmp = new THREE.Vector3()
    function keepCameraOut() {
        const c = camera.position
        if (walkMap) {                                                // not below the grass (the highest ground within a step of the camera)
            let top = -Infinity
            for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) { const g = walkMap.heightAt(c.x + dx, c.z + dz); if (!Number.isNaN(g)) top = Math.max(top, g) }
            if (top > -Infinity && c.y < top + 0.2) c.y = top + 0.2
        }
        let near = false
        for (let i = 0; i < solidBoxes.length; i++) if (solidBoxes[i].containsPoint(c)) { near = true; break }
        if (!near) return
        const sides = []
        for (const sld of solids) sld.traverse((m) => { if (m.isMesh) for (const mat of [].concat(m.material)) { sides.push([mat, mat.side]); mat.side = DOUBLE } })
        for (let pass = 0; pass < 2; pass++) for (const d of ringDirs) {
            camRay.set(c, d); camRay.near = 0; camRay.far = CAM_CLEAR
            const hit = camRay.intersectObjects(solids, true)[0]
            if (hit && hit.distance < CAM_CLEAR) c.addScaledVector(pushTmp.copy(d), -(CAM_CLEAR - hit.distance))      // (too close: step back from it)
        }
        for (const [mat, side] of sides) mat.side = side
    }
    const camSide = new THREE.Vector3(), camFrom = new THREE.Vector3(), CAM_SIDES = [-0.4, -0.3, -0.2, -0.1, 0.1, 0.2, 0.3, 0.4], CAM_ROWS = [-0.55, -0.25, 0, 0.3, 0.5]
    const camBoxes = solids.map((o) => new THREE.Box3().setFromObject(o).expandByScalar(3.8))
    function placeWalkCamera(dt) {
        const p = walk.pos
        const third = walk.third || walk.orbiting || walk.front     // (front = the Character window is open: show the front of your character)
        walk.frontK += ((walk.front ? 1 : 0) - walk.frontK) * Math.min(1, dt * 5)
        walk.view += ((third ? 1 : 0) - walk.view) * Math.min(1, dt * 7)
        if (!walk.orbiting) { const k = Math.min(1, dt * 3); walk.orbitYaw -= walk.orbitYaw * k; walk.orbitPitch -= walk.orbitPitch * k }
        camera.position.set(p.x, p.y + walk.eye, p.z)
        camera.rotation.set(walk.pitch, walk.yaw, 0, 'YXZ')
        if (walk.view > 0.002) {
            fpQuat.copy(camera.quaternion)
            const height = myModel ? myModel.height : 1.7
            const lowered = myModel && myModel.pose ? 1 - 0.5 * myModel.pose.sit - 0.7 * myModel.pose.lay : 1
            aimAt.set(p.x, p.y + height * 0.8 * lowered - ((myModel && myModel.pose && myModel.pose.crouchDrop) || 0) * PLAYER_SCALE, p.z)
            const yaw = walk.yaw + walk.orbitYaw + Math.PI * walk.frontK
            const pitch = THREE.MathUtils.clamp(-walk.pitch * 0.5 + 0.22 + walk.orbitPitch, -0.4, 1.3)
            // the camera comes in closer when a wall / building / door is between you and it (so it never ends up inside one)
            const want = 1.4 + height * 0.9
            tpDir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
            // (a fan of rays from across your whole body, not just one from the middle: a thin post or wall edge beside the line
            //  no longer hides half of you; only checked near walls)
            const centre = wallDistance(aimAt, tpDir, want + 0.45)
            let fan = want + 0.45
            let nearSolid = false
            if (centre < want + 0.45) nearSolid = true                       // (the fan of rays is only worth its cost when a wall is within reach of the camera)
            else for (let i = 0; i < camBoxes.length; i++) if (camBoxes[i].containsPoint(aimAt)) { nearSolid = true; break }
            if (nearSolid) {
                camSide.set(tpDir.z, 0, -tpDir.x).normalize()
                const sides = []
                for (const sld of solids) sld.traverse((m) => { if (m.isMesh) for (const mat of [].concat(m.material)) { sides.push([mat, mat.side]); mat.side = DOUBLE } })
                for (const sx of CAM_SIDES) for (const sy of CAM_ROWS) {
                    camFrom.copy(aimAt).addScaledVector(camSide, sx).y += sy
                    camRay.set(camFrom, tpDir); camRay.near = 0.12; camRay.far = want + 0.45      // (near 0.12: a shoulder touching the wall does not count)
                    const hit = camRay.intersectObjects(solids, true)[0]
                    if (hit && hit.distance < fan) fan = hit.distance
                }
                for (const [mat, side] of sides) mat.side = side
            }
            const freeC = Math.max(0.08, centre - 0.4)              // (can come right in against a wall, never through it)
            const freeF = Math.max(1.1, fan - 0.4)                  // (the body-wide rays only pull the camera in as far as 1.1: it never ends up inside your head)
            const goal = Math.min(want, freeC, freeF)
            let cd = walk.camDist == null ? goal : walk.camDist
            cd += (goal - cd) * Math.min(1, dt * (goal < cd ? 10 : 3))     // glides in and out (no jumps when a wall edge slides past)
            walk.camDist = Math.min(cd, freeC)                          // (but never through the wall itself)
            tpPos.copy(tpDir).multiplyScalar(walk.camDist).add(aimAt)
            const ground = walkMap.heightAt(tpPos.x, tpPos.z)
            if (!Number.isNaN(ground) && tpPos.y < ground + 0.25) tpPos.y = ground + 0.25      // never under the grass
            aimHelper.position.copy(tpPos); aimHelper.lookAt(aimAt); tpQuat.copy(aimHelper.quaternion)
            camera.position.lerp(tpPos, walk.view)
            camera.quaternion.copy(fpQuat).slerp(tpQuat, walk.view)
        }
        keepCameraOut()
        if (myModel) {
            myModel.group.visible = walk.view > 0.35
            myModel.group.position.copy(p)
            myModel.group.rotation.y = walk.yaw
            {
                const sy = Math.sin(walk.yaw), cy = Math.cos(walk.yaw)
                myModel.update(dt, { speed: Math.hypot(walk.vx, walk.vz), fwd: -(walk.vx * sy + walk.vz * cy), side: walk.vx * cy - walk.vz * sy, airborne: !walk.onGround, emote: walk.emote, crouch: !!walk.crouch })
            }
        }
    }

    // ---------- the door on the grass: click it to go back home (it opens, you go through into the dark, then white) ----------
    const EXIT = { openDegrees: 100, swingTime: 1.1, moveTime: 2.4, through: 0.9, fovTo: 70, whiteStart: 1.85, whiteTime: 0.5 }
    const exitDoor = gltf.scene.getObjectByName('Door001') || gltf.scene.getObjectByName('Door.001')
    // the CHAT ROOM sign is on the door's other face (the home side): you only see it once the door swings open
    try { addDoorSign(exitDoor, { toward: camera.position.clone(), away: true, shade: 0xc8c8c8 }) } catch (e) { console.warn('[door sign]', e) }
    const exitWhite = document.createElement('div')
    exitWhite.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#fff;opacity:0;pointer-events:none;z-index:2147483000'
    document.body.appendChild(exitWhite)
    let leaving = null
    const easeIO = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
    const easeOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3))
    const easeSin = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x))
    const yAxis = new THREE.Vector3(0, 1, 0)
    const doorRay = new THREE.Raycaster()
    const doorMeshes = []
    if (exitDoor) exitDoor.traverse((o) => { if (o.isMesh) doorMeshes.push(o) })
    function doorUnder(clientX, clientY) {
        if (!doorMeshes.length) return false
        const r = canvas.getBoundingClientRect()
        const locked = document.pointerLockElement === canvas
        const ndc = locked ? new THREE.Vector2(0, 0) : new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
        doorRay.setFromCamera(ndc, camera)
        const hit = doorRay.intersectObjects(doorMeshes, false)[0]
        return !!hit && hit.distance < 25
    }
    function leaveThroughDoor() {
        if (leaving || !exitDoor) return
        const doorMesh = doorMeshes[0]
        doorMesh.geometry.computeBoundingBox()
        const bb = doorMesh.geometry.boundingBox
        let knobX = bb.max.x
        for (const o of doorMeshes) if (o !== doorMesh) { o.geometry.computeBoundingBox(); knobX = (o.geometry.boundingBox.min.x + o.geometry.boundingBox.max.x) / 2 }
        const hingeOnMin = Math.abs(knobX - bb.max.x) < Math.abs(knobX - bb.min.x)
        const parent = exitDoor.parent
        parent.updateMatrixWorld(true)
        const pos0 = exitDoor.position.clone(), quat0 = exitDoor.quaternion.clone()
        const edge = (x, y) => new THREE.Vector3(x * exitDoor.scale.x, y * exitDoor.scale.y, 0).applyQuaternion(quat0).add(pos0)
        const midY = (bb.min.y + bb.max.y) / 2
        const hinge = edge(hingeOnMin ? bb.min.x : bb.max.x, midY), free = edge(hingeOnMin ? bb.max.x : bb.min.x, midY)
        const hingeW = parent.localToWorld(hinge.clone()), freeW = parent.localToWorld(free.clone())
        const topW = parent.localToWorld(edge((bb.min.x + bb.max.x) / 2, bb.max.y)), botW = parent.localToWorld(edge((bb.min.x + bb.max.x) / 2, bb.min.y))
        const centre = hingeW.clone().add(freeW).multiplyScalar(0.5); centre.y = (topW.y + botW.y) / 2
        const width = hingeW.distanceTo(freeW), height = Math.abs(topW.y - botW.y)
        // "out" = through the door, away from the middle of the grass
        const along = freeW.clone().sub(hingeW).setY(0).normalize()
        const out = new THREE.Vector3(-along.z, 0, along.x)
        const middle = ground ? new THREE.Box3().setFromObject(ground).getCenter(new THREE.Vector3()) : new THREE.Vector3()
        if (out.dot(centre.clone().sub(middle).setY(0)) < 0) out.negate()
        // it swings toward you (into the grass), so you see it open
        const outLocal = out.clone().applyQuaternion(parent.getWorldQuaternion(new THREE.Quaternion()).invert())
        const sign = free.clone().sub(hinge).applyAxisAngle(yAxis, Math.PI / 2).dot(outLocal) > 0 ? -1 : 1
        // darkness behind the doorway (a black panel in the frame + a black corridor), so the sky outside never shows
        const look = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out)
        const dark = new THREE.Group()
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
        panel.position.copy(centre).addScaledVector(out, 0.004); panel.quaternion.copy(look)
        const corridor = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, height + 0.3, 4), new THREE.MeshBasicMaterial({ color: 0, side: THREE.BackSide, fog: false }))
        corridor.position.copy(centre).addScaledVector(out, 2.04); corridor.quaternion.copy(look)
        panel.visible = corridor.visible = false
        dark.add(panel, corridor); scene.add(dark)
        // the camera: from where it is, round to the door, straight through
        if (walk.on) { walk.on = false; walk.paused = false; walk.keys.clear() }
        walk.back = 0
        if (document.pointerLockElement === canvas) document.exitPointerLock()
        ui(true)                                                     // the windows go away for the trip
        const start = camera.position.clone(), forward = camera.getWorldDirection(new THREE.Vector3())
        const dist = Math.max(0.5, start.distanceTo(centre))
        const path = new THREE.CubicBezierCurve3(start, start.clone().addScaledVector(forward, dist * 0.3), centre.clone().addScaledVector(out, -dist * 0.4), centre.clone().addScaledVector(out, EXIT.through))
        const gaze = new THREE.QuadraticBezierCurve3(start.clone().addScaledVector(forward, dist), centre.clone(), centre.clone().addScaledVector(out, 4))
        leaving = { t0: performance.now(), pos0, quat0, hinge, sign, path, gaze, panel, corridor, fov0: camera.fov, look: camera.quaternion.clone(), done: false }
        if (api.onLeaveStart) api.onLeaveStart()
    }
    const leaveTurn = new THREE.Quaternion(), leaveHelper = new THREE.PerspectiveCamera()
    function stepLeaving(dt) {
        const L = leaving
        const t = (performance.now() - L.t0) / 1000
        const a = L.sign * THREE.MathUtils.degToRad(EXIT.openDegrees) * easeOut(t / EXIT.swingTime)
        leaveTurn.setFromAxisAngle(yAxis, a)
        exitDoor.quaternion.copy(leaveTurn).multiply(L.quat0)
        exitDoor.position.copy(L.pos0).sub(L.hinge).applyQuaternion(leaveTurn).add(L.hinge)
        L.panel.visible = L.corridor.visible = Math.abs(a) > 0.04
        const u = easeIO(t / EXIT.moveTime)
        camera.position.copy(L.path.getPoint(u))
        leaveHelper.position.copy(camera.position)
        leaveHelper.lookAt(L.gaze.getPoint(Math.min(1, u * 1.1)))
        L.look.slerp(leaveHelper.quaternion, 1 - Math.exp(-14 * dt))
        camera.quaternion.copy(L.look)
        camera.fov = L.fov0 + (EXIT.fovTo - L.fov0) * u
        camera.updateProjectionMatrix()
        const w = easeSin((t - EXIT.whiteStart) / EXIT.whiteTime)
        exitWhite.style.opacity = String(w)
        if (w >= 1 && !L.done) { L.done = true; if (api.onLeave) api.onLeave() }
    }
    // click the door (or aim at it with the crosshair while walking and click)
    canvas.addEventListener('click', (e) => { if (e.button === 0 && !leaving && doorUnder(e.clientX, e.clientY)) leaveThroughDoor() })
    canvas.addEventListener('mousemove', (e) => {
        if (leaving || document.pointerLockElement === canvas) return
        canvas.style.cursor = doorUnder(e.clientX, e.clientY) ? 'url("./imges/mouse1.png"), pointer' : ''
    })

    // ---------- every frame ----------
    const sizeTmp = new THREE.Vector2()
    const lookTmp = new THREE.Vector3(), quatTmp = new THREE.Quaternion(), objTmp = new THREE.PerspectiveCamera()   // (a camera, so lookAt points it the camera way)
    const fieldC = uniforms.uFieldC.value
    const ambience = createAmbience({ centre: { x: fieldC.x, z: fieldC.y }, y: 1.5 })
    function update(dt) {
        time += dt
        uniforms.uTime.value = time
        skyBall.rotation.y += DREAM.skySpin * dt
        uniforms.uSkyTurn.value = -skyBall.rotation.y
        skyBall.position.copy(camera.position)

        const aspect = window.innerWidth / window.innerHeight
        if (Math.abs(camera.aspect - aspect) > 1e-4) { camera.aspect = aspect; camera.updateProjectionMatrix() }
        const s = renderer.getSize(sizeTmp)
        if (s.x !== composer._w || s.y !== composer._h) { composer.setSize(s.x, s.y); composer._w = s.x; composer._h = s.y }

        movePeers(dt)
        splashPeople(dt)
        if (api.active) ambience.tick(camera); else ambience.pause()      // the quiet 3D background sound, only while you are in the chat room
        shareMyPosition(false)
        syncTouchUI()
        if (leaving) stepLeaving(Math.min(dt, 0.05))
        else if (walk.on) stepWalk(Math.min(dt, 0.05))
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
        // the dreamy afterimage must not feel like mouse lag: while you turn the view it fades out at once, and comes back when you stop
        const turning = dt > 0 && walking ? (Math.abs(walk.yaw - lastLook.yaw) + Math.abs(walk.pitch - lastLook.pitch)) / dt : 0
        lastLook.yaw = walk.yaw; lastLook.pitch = walk.pitch
        const want = Math.min(1, turning / 0.8)
        lastLook.ghostCut += (want - lastLook.ghostCut) * Math.min(1, dt * (want > lastLook.ghostCut ? 60 : 4))
        const keep = 1 - 0.95 * lastLook.ghostCut
        smear.uniforms.dampNear.value = (walking ? DREAM.walkSmearNear : DREAM.smearNear) * keep
        smear.uniforms.dampFar.value = (walking ? DREAM.walkSmearFar : DREAM.smearFar) * keep
        smear.uniforms.nearExpo.value = DREAM.nearExposure; smear.uniforms.nearKnee.value = DREAM.nearHighlight; smear.uniforms.nearUntil.value = DREAM.nearUntil; smear.uniforms.farFrom.value = DREAM.farFrom
        smear.uniforms.from.value = DREAM.smearFrom; smear.uniforms.to.value = DREAM.smearTo; smear.uniforms.blur.value = DREAM.farBlur
        bloom.strength = DREAM.glow; bloom.radius = DREAM.glowSize; bloom.threshold = DREAM.glowFrom
        dream.uniforms.uTint.value = DREAM.tint; dream.uniforms.uVignette.value = DREAM.vignette; dream.uniforms.uTime.value = time; dream.uniforms.uExpo.value = DREAM.exposure; dream.uniforms.uKnee.value = DREAM.highlight
        uniforms.uSway.value = DREAM.grassSway; uniforms.uWaterSpeed.value = DREAM.waterSpeed
        composer.render(dt)
        if (api.afterFrame) api.afterFrame()
        placeBubbles()
    }

    api.say = say
    api.setPeerSkin = setPeerSkin; api.setMySkin = setMySkin
    api.setPeer = setPeer; api.renamePeer = renamePeer; api.clearPeers = clearPeers; api.setPeerFlags = setPeerFlags
    api.walking = () => walk.on       // (true while you walk about, also while the windows are up)
    api.showFront = (on) => { walk.front = !!on }
    api.resumeWalk = () => { if (walk.on && walk.paused) resumeWalk() }
    api.pauseWalk = () => { if (walk.on && !walk.paused) pauseWalk() }
    api.update = update; api.startWalk = startWalk; api.stopWalk = stopWalk; api.scene = scene; api.camera = camera; api.walkMap = walkMap; api._walk = walk; api.exitDoor = exitDoor
    return api
}
