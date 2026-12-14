// =====================================================================
//  WATER SOUNDS for the pond in the chat room (public/audio/water-splash.mp3, a person splashing in and out of a pool).
//  One recording, played in different slices with a little random pitch / volume each time, so no two splashes are the same:
//    'splash'  stepping / jumping into the water (big)      'step'  a step while wading (random little piece)
//    'exit'    stepping out of the water                    'drip'  a few drops (also the pond's quiet random plops)
//  Every sound is 3D: it comes from the spot where it happens (your own feet too), quieter the further away, and silent beyond hearRange.
//  createWaterSounds() -> { play(kind, { at: {x,y,z} | null, volume }), listen(camera) }
// =====================================================================
export const WATER_SFX = {
    file: './audio/water-splash.mp3?v=1',
    volume: 0.35,                      // master loudness of every water sound
    splashVolume: 0.55,                // the big splash (stepping in) is quieter still: this times the master
    // slices of the recording, in seconds: [start, length]   (steps pick a random start inside their range)
    splash: [1.58, 1.35],
    step: { from: 0.55, to: 2.55, length: 0.34 },
    exit: [0.5, 1.0],
    drip: { from: 3.02, to: 3.2, length: 0.28 },
    refDistance: 2.5,                   // other people's sounds: full strength inside this many units, fading beyond
    rolloff: 2.2,
    hearRange: 11,                     // nothing is heard from further away than this (it fades out over the last 60%)
}

export function createWaterSounds() {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return { play() {}, listen() {}, warm() {} }
    let ctx = null, master = null, buffer = null, loading = false, failed = false
    const ear = { x: 0, y: 0, z: 0, known: false }          // where the listener is (the camera)
    const resume = () => { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}) }
    for (const t of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(t, resume, { passive: true })

    async function load() {
        loading = true
        try {
            ctx = new Ctx()
            master = ctx.createGain(); master.gain.value = WATER_SFX.volume; master.connect(ctx.destination)
            const data = await (await fetch(WATER_SFX.file)).arrayBuffer()
            buffer = await new Promise((ok, no) => ctx.decodeAudioData(data, ok, no))
        } catch (e) { failed = true; console.warn('[water sounds] could not start', e) }
    }
    const rnd = (a, b) => a + Math.random() * (b - a)

    function play(kind, { at = null, volume = 1 } = {}) {
        if (failed) return
        if (at && ear.known) {                                                // too far from where it happens: silent (only play near the water)
            const d = Math.hypot(at.x - ear.x, at.y - ear.y, at.z - ear.z), R = WATER_SFX.hearRange
            if (d >= R) return
            volume *= Math.min(1, (R - d) / (R * 0.6))
        }
        if (!ctx && !loading) load()
        if (!buffer || ctx.state !== 'running') { resume(); return }
        const W = WATER_SFX
        let start, len
        if (kind === 'splash') [start, len] = W.splash
        else if (kind === 'exit') [start, len] = W.exit
        else { const r = kind === 'drip' ? W.drip : W.step; len = r.length; start = rnd(r.from, r.to - r.length) }
        len = Math.min(len, buffer.duration - start)
        if (kind === 'splash') volume *= W.splashVolume
        if (len <= 0.02) return
        const src = ctx.createBufferSource(); src.buffer = buffer
        src.playbackRate.value = rnd(0.9, 1.12)                            // a little different every time
        const dur = len / src.playbackRate.value
        const g = ctx.createGain(), t0 = ctx.currentTime
        g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(volume, t0 + 0.012)
        g.gain.setValueAtTime(volume, t0 + Math.max(0.013, dur - 0.09)); g.gain.linearRampToValueAtTime(0, t0 + dur)
        src.connect(g)
        if (at) {
            const p = ctx.createPanner()
            p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = W.refDistance; p.rolloffFactor = W.rolloff; p.maxDistance = 100
            if (p.positionX) { p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z } else p.setPosition(at.x, at.y, at.z)
            g.connect(p); p.connect(master)
        } else g.connect(master)
        src.start(t0, start, len)
    }

    function listen(camera) {
        camera.updateMatrixWorld()
        ear.x = camera.position.x; ear.y = camera.position.y; ear.z = camera.position.z; ear.known = true
        if (!ctx) return
        const L = ctx.listener, e = camera.matrixWorld.elements, p = camera.position
        if (L.positionX) {
            L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z
            L.forwardX.value = -e[8]; L.forwardY.value = -e[9]; L.forwardZ.value = -e[10]
            L.upX.value = e[4]; L.upY.value = e[5]; L.upZ.value = e[6]
        } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]) }
    }
    return { play, listen, warm() { if (!ctx && !loading) load() } }
}
