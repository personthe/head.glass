// =====================================================================
//  THE "CHAT ROOM" SIGN on the door between the room and the grass.
//
//  addDoorSign(door, { toward, away, shade })
//    door   = the door's node from the model (a mesh, or a group holding the wood and the knob)
//    toward = a point in the world: the sign goes on the face of the door that looks at it
//    away   = true: the other face instead (the face that does NOT look at that point)
//    shade  = colour the sign is multiplied by (the grass's glow washes pure white out)
//  It is nailed on with two little nails in its holes, made of the same metal as the door knob,
//  and swings with the door because it is added to the door's node.
// =====================================================================
import * as THREE from 'https://unpkg.com/three@0.127.0/build/three.module.js'

export const SIGN = {
    file: 'imges/chatroom-sign.png',
    aspect: 1292 / 401,         // width / height of the sign picture
    width: 0.7,                 // how wide, compared with the door
    height: 0.7,                // where its middle is, from the bottom of the door (0) to the top (1)
    holes: [[0.5005, 0.1367], [0.5005, 0.8653]],   // the nail holes, as parts of the picture (from its top left)
    holeR: 0.0132,              // a hole's radius, as a part of the picture's width
}

let signTexture = null
function texture() {
    if (!signTexture) {
        signTexture = new THREE.TextureLoader().load(SIGN.file)
        signTexture.encoding = THREE.sRGBEncoding
        signTexture.anisotropy = 4
    }
    return signTexture
}

export function addDoorSign(door, { toward, away = false, shade = 0xffffff } = {}) {
    if (!door) return null
    door.updateWorldMatrix(true, true)
    // the wood (the part with a picture) and the knob (the plain metal part)
    let wood = null, knob = null
    door.traverse((o) => {
        if (!o.isMesh) return
        const m = Array.isArray(o.material) ? o.material[0] : o.material
        if (m && m.map) { if (!wood) wood = o } else if (!knob) knob = o
    })
    if (!wood) door.traverse((o) => { if (!wood && o.isMesh) wood = o })
    if (!wood) return null
    wood.geometry.computeBoundingBox()
    const bb = wood.geometry.boundingBox
    const mw = wood.matrixWorld

    // the door's three directions in the world, and how big it is along each: thinnest = through the door,
    // the most upright = up, the other = across
    const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    mw.extractBasis(axes[0], axes[1], axes[2])
    const keys = ['x', 'y', 'z']
    const size = keys.map((k, i) => (bb.max[k] - bb.min[k]) * axes[i].length())
    const dirs = axes.map((a) => a.clone().normalize())
    const thin = [0, 1, 2].sort((a, b) => size[a] - size[b])[0]
    const rest = [0, 1, 2].filter((i) => i !== thin)
    const up = Math.abs(dirs[rest[0]].y) > Math.abs(dirs[rest[1]].y) ? rest[0] : rest[1]
    const across = rest.find((i) => i !== up)

    // which face: the one looking at `toward` (or the other one with away)
    const centre = bb.getCenter(new THREE.Vector3()).applyMatrix4(mw)
    const normal = dirs[thin].clone()
    if (toward && normal.dot(toward.clone().sub(centre)) < 0) normal.negate()
    if (away) normal.negate()
    const upDir = dirs[up].clone(); if (upDir.y < 0) upDir.negate()
    const right = new THREE.Vector3().crossVectors(upDir, normal)

    const doorW = size[across], doorH = size[up]
    const w = doorW * SIGN.width, h = w / SIGN.aspect
    const pos = centre.clone()
        .addScaledVector(normal, size[thin] / 2 + doorH * 0.003)          // just in front of the face
        .addScaledVector(upDir, (SIGN.height - 0.5) * doorH)

    const sign = new THREE.Group()
    sign.name = 'chatRoomSign'
    sign.position.copy(pos)
    sign.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, upDir, normal))

    // the plate: same kind of material as the door (so the room's lights treat it the same)
    const Wood = (Array.isArray(wood.material) ? wood.material[0] : wood.material).constructor
    const plateMat = new Wood({ map: texture(), color: shade, transparent: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    if ('roughness' in plateMat) { plateMat.roughness = 0.55; plateMat.metalness = 0 }
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h), plateMat)
    sign.add(plate)

    // the nails: a short round head with a little dome, in each hole, of the knob's metal
    const knobMat = knob ? (Array.isArray(knob.material) ? knob.material[0] : knob.material) : null
    const nailMat = knobMat ? knobMat.clone() : new THREE.MeshStandardMaterial({ color: 0x45404d, metalness: 0.7, roughness: 0.25 })
    const r = SIGN.holeR * w * 1.15
    const headGeo = new THREE.CylinderGeometry(r, r * 1.08, r * 0.45, 20).rotateX(Math.PI / 2).translate(0, 0, r * 0.22)
    const domeGeo = new THREE.SphereGeometry(r * 0.92, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.35).translate(0, 0, r * 0.45)
    for (const [fx, fy] of SIGN.holes) {
        const nail = new THREE.Group()
        nail.position.set((fx - 0.5) * w, (0.5 - fy) * h, 0)
        nail.add(new THREE.Mesh(headGeo, nailMat), new THREE.Mesh(domeGeo, nailMat))
        sign.add(nail)
    }

    // hang it on the door. Not as the door's child: the models are scaled unevenly and the door is turned inside them,
    // which would stretch the sign and squash the nails. Instead it sits at the top of the scene and follows the door's
    // movement (where it is and how it is turned, without the stretching) every frame.
    let root = door; while (root.parent) root = root.parent
    sign.updateMatrix()
    const start = sign.matrix.clone()                          // the sign's place in the world now
    const rigid = (m, out) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); return out.compose(p, q, new THREE.Vector3(1, 1, 1)) }
    const door0 = rigid(door.matrixWorld, new THREE.Matrix4()).invert()
    const now = new THREE.Matrix4(), rootInv = new THREE.Matrix4()
    sign.matrixAutoUpdate = false
    sign.updateMatrixWorld = function (force) {
        rigid(door.matrixWorld, now).multiply(door0).multiply(start)             // the door's movement since, applied to the sign
        this.matrix.copy(rootInv.copy(root.matrixWorld).invert().multiply(now))
        THREE.Object3D.prototype.updateMatrixWorld.call(this, true)
    }
    root.add(sign)
    return sign
}
