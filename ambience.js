// =====================================================================
//  THE CHAT ROOM'S AMBIENCE: a quiet recording (a city heard from a pasture) played as a 3D "sound bubble".
//  The recording is spread over several invisible speakers ringed round the field, each playing a different
//  part of it, so when you walk or turn your head the mix changes (louder and clearer on the side you walk towards).
//  createAmbience({ url, centre: {x, z}, y }) -> { tick(camera), pause() }
//  tick() is called every frame while the grass is showing; the sound starts by itself the first time that happens.
// =====================================================================
export const AMBIENCE = {
    file: './audio/chat-ambience.mp3?v=1',
    volume: 0.14,            // overall loudness (0 - 1): kept low, it is only a background
    speakers: 3,             // how many invisible speakers round the field
    radius: 11,              // how far from the middle of the field they stand
    refDistance: 8,          // inside this distance a speaker is at full strength; further away it fades
    rolloff: 0.9,            // how quickly a speaker fades with distance
    fade: 3,                 // seconds to fade in
}

export function createAmbience({ url = AMBIENCE.file, centre, y = 1.5 }) {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return { tick() {}, pause() {} }
    let ctx = null, master = null, buffer = null, loading = false, started = false, failed = false, userWanted = true
    const pos = { x: centre.x, y, z: centre.z }

    const resumeOnInput = () => { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}) }
    for (const t of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(t, resumeOnInput, { passive: true })
    document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend().catch(() => {}); else if (userWanted) ctx.resume().catch(() => {}) })

    async function load() {
        loading = true
        try {
            ctx = new Ctx()
            master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination)
            const res = await fetch(url)
            const data = await res.arrayBuffer()
            buffer = await new Promise((ok, no) => ctx.decodeAudioData(data, ok, no))
            build()
        } catch (e) { failed = true; console.warn('[ambience] could not start', e) }
    }
    function build() {
        const n = AMBIENCE.speakers
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + 0.6
            const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true
            const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200 - (i % 3) * 1500      // far speakers a little duller
            const g = ctx.createGain(); g.gain.value = 1 / Math.sqrt(n) * 1.3
            const p = ctx.createPanner()
            p.panningModel = 'HRTF'; p.distanceModel = 'inverse'
            p.refDistance = AMBIENCE.refDistance; p.maxDistance = 200; p.rolloffFactor = AMBIENCE.rolloff
            const px = pos.x + Math.sin(a) * AMBIENCE.radius, pz = pos.z + Math.cos(a) * AMBIENCE.radius
            if (p.positionX) { p.positionX.value = px; p.positionY.value = pos.y; p.positionZ.value = pz } else p.setPosition(px, pos.y, pz)
            src.connect(lp); lp.connect(g); g.connect(p); p.connect(master)
            src.start(0, (buffer.duration / n) * i)              // each speaker is at a different place in the recording
        }
        started = true
        master.gain.setTargetAtTime(AMBIENCE.volume, ctx.currentTime, AMBIENCE.fade / 3)
    }

    const fwd = { x: 0, y: 0, z: -1 }, up = { x: 0, y: 1, z: 0 }
    function listen(camera) {
        const L = ctx.listener
        camera.updateMatrixWorld()
        const e = camera.matrixWorld.elements
        fwd.x = -e[8]; fwd.y = -e[9]; fwd.z = -e[10]          // the way the camera looks
        up.x = e[4]; up.y = e[5]; up.z = e[6]
        const p = camera.position
        if (L.positionX) {
            L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z
            L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z
            L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z
        } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z) }
    }
    return {
        tick(camera) {
            userWanted = true
            if (failed) return
            if (!ctx && !loading) load()
            if (!started) return
            if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => {})
            listen(camera)
        },
        pause() { userWanted = false; if (ctx && started && ctx.state === 'running') ctx.suspend().catch(() => {}) },
    }
}
