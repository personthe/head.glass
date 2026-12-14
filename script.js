// =====================================================================
//  GLASSHEAD  -  desktop version
//
//  FILE MAP (search for these headings)
//    1. IMPORTS & SETTINGS
//    2. SOUNDS
//    3. DEBUG GUI
//    4. PAGE EXTRAS      (loading screen, right-click counter)
//    5. SCENE            (camera, renderer, lights, materials)
//    6. HIT-BOXES        (invisible boxes the mouse ray can hit)
//    7. 3D MODELS        (room, head, TV, cabinet)
//    8. CASSETTE PLAYER  (tapes are listed in cassettes.js)
//    9. ROOM ACTIONS     (what each click does: window, door, TV...)
//   10. POINTER & RAYCASTING (ONE ray per frame, ONE click handler)
//   11. HEAD CONTROLS
//   12. ANIMATION LOOP
// =====================================================================


// =====================================================================
// 1. IMPORTS & SETTINGS
// =====================================================================
import * as THREE from 'https://unpkg.com/three@0.127.0/build/three.module.js'
import { GLTFLoader } from 'https://unpkg.com/three@0.127.0/examples/jsm/loaders/GLTFLoader.js'
import GUI from 'https://cdn.jsdelivr.net/npm/lil-gui@0.17/+esm'

import { CASSETTES, DEFAULT_INSERTED_POSE, HOVER_LIFT, LOCAL_Y_OFFSET } from './cassettes.js'
import { CONSOLE_ART } from './consoleArt.js'
import { addDoorSign } from './doorSign.js'
import { startHomePresence } from './homePresence.js'
import { buildCharacter } from './character3d.js'

// DEV MODE = the page is running under `npm run dev` on this computer (vite.config.js answers /__dev/ping).
// In dev mode, cassettes made in the Cassette.exe window and every value changed in the debug window are written
// into the project, so they come with `npm run build`. On the live site this is always false.
let devMode = false
const devModeReady = fetch('/__dev/ping', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => { devMode = !!(data && data.dev === true) })
    .catch(() => {})

const URLS = {
    closet:  './closet',
    discord: 'https://discord.gg/5xTNxucdwG',
    youtube: 'https://www.youtube.com/@GLASSHEAD/videos',
}

const PIXEL_RATIO_CAP = 1          // raise to 2 for sharper (but slower) rendering
const START_VOLUME = 0.65          // starting volume of the cassette player (the knob on the console starts at the matching spot)
const VOLUME_STEP = 0.1
const VOLUME_MAX_BEFORE_STEP = 0.9 // can't step up from here
const VOLUME_MIN_BEFORE_STEP = 0.1 // can't step down from here

const HEAD_REST_Y = 1.175
const HEAD_LIFT_Y = 1.3
const HEAD_SPIN_STEP = 0.1         // mouse wheel
const HEAD_SPIN_SHIFT_BONUS = 0.3  // extra when holding shift

// ---- TALLER CABINET ----
// The cabinet model has 3 compartments. At load the wood is cut once, everything above the cut (console,
// photo, the console's click-boxes) moves up, and the gap is filled with copies of an existing shelf, so
// the model file itself is never changed. 0 = the original cabinet.
const TAPE_LIMIT = 35                    // tapes the cabinet holds in all: 5 shelves of 7 (the ones that come with the site count too)
const USER_ROW_SIZE = 7                  // tapes per shelf
const CABINET_EXTRA_SHELVES = 2          // 3 original compartments + 2 more = 5 shelves
const CABINET_SHELF_PITCH   = 0.606      // one shelf = board top to board top, in cabinet-model units
const CABINET_CUT_Y         = 0.45       // where the wood is cut (empty space above the top compartment's tapes)
const CABINET_SCALE         = 0.3059     // the cabinet's size in the room (from the model)
// The taller cabinet is pulled away from the wall (toward the middle of the room) so it does not run into the
// window blinds. Room units; 0 = right against the wall like the original. (Everything that belongs to the
// cabinet moves by this: the model, click-boxes, tape buttons and the cabinet camera views.)
const CABINET_PULL          = CABINET_EXTRA_SHELVES ? 0.09 : 0
const CABINET_DX            = -CABINET_PULL
const BACK_BUTTON_SIZE      = 3.6   // how much bigger the red "back" text is than in the model, looking at the shelves (its click-box grows with it)
const BACK_BUTTON_SIZE_CLOSEUP = 1.2   // the same, in the console close-up (the camera is much closer there)
const CABINET_RISE_LOCAL    = CABINET_EXTRA_SHELVES * CABINET_SHELF_PITCH
const CABINET_RISE_WORLD    = CABINET_RISE_LOCAL * CABINET_SCALE   // how far everything on top moved up, in room units

// camera for the cabinet view: backs away (up to a point, the pedestal is in the way) and widens its angle to fit the taller cabinet
const CABINET_BACK_AWAY = Math.min(CABINET_RISE_WORLD * 1.9, 0.7)
const CABINET_VIEW_FOV = CABINET_EXTRA_SHELVES ? 2 * Math.atan((1 + CABINET_RISE_WORLD) / 4) * 180 / Math.PI : 35

// Named camera positions. Use setCameraView('name') to jump to one.
const CAMERA_VIEWS = {
    room:             { position: [0, 2.45, 4],      rotation: [-0.4, 0, 0],    fov: 35 },
    picture:          { position: [2, 1.2, 1],       rotation: [0, 1.35, 0],    fov: 20 },
    tv:               { position: [1.26, 0.6, -0.5], rotation: [0, 0, 0],       fov: 35 },
    cabinet:          { position: [1 - 0.95 * CABINET_BACK_AWAY, 0.46 + CABINET_RISE_WORLD * 0.55, -0.15 + 0.31 * CABINET_BACK_AWAY],   rotation: [0, -1.27, 0],   fov: CABINET_VIEW_FOV },   // (backed away along the same line and opened up so the taller cabinet fits)
    cassetteInserted: { position: [1.8 + CABINET_DX, 0.75 + CABINET_RISE_WORLD, -0.4], rotation: [0, -1.27, 0],   fov: 65 },
}

// Everything that changes while you play lives here.
const state = {
    doorOpen: false,
    windowOpen: false,
    tvOn: false,
    cabinetOpen: false,
    lightsOn: true,
    leaving: false,        // walking out to another page (camera is being animated)
    headBusy: false,       // head is mid-bounce
    pictureBusy: false,    // picture camera is mid-shot
    loadedCassette: null,  // tape currently in the player (or null)
    volume: START_VOLUME,
}

// true while the free (first-person) camera is on. In that mode the cabinet's tapes + console work from
// wherever you stand, and nothing moves the camera (setCameraView does nothing).
let fpsMode = false
const cabinetUsable = () => state.cabinetOpen || fpsMode

const randomFrom = (list) => list[Math.floor(Math.random() * list.length)]


// =====================================================================
// 2. SOUNDS
// =====================================================================
const GLASS_BREAK_VOLUME = 0.25
function makeSound(file, { loop = false } = {}) {
    const sound = new Audio('./audio/' + file)
    sound.loop = loop
    return sound
}

const sfx = {
    // room
    windowOpen:  makeSound('windowopen.mp3'),
    windowClose: makeSound('windowclose.mp3'),
    doorOpen:    makeSound('dooropen.mp3'),
    doorClose:   makeSound('doorclose.mp3'),
    doorLocked:  makeSound('doorlocked.mp3'),
    glassTap:    makeSound('glassTap.mp3'),
    glassLand:   makeSound('glassLand.mp3'),
    glassBreak:  makeSound('duncan-glass-break.mp3'),   // the head shattering (volume set below)
    wind:        makeSound('justWind.mp3', { loop: true }),
    lightOn:     makeSound('lightOn.mp3'),
    lightOff:    makeSound('lightOff.mp3'),
    zoom:        makeSound('zoom.mp3'),
    pig:         makeSound('pig.mp3'),
    hoverTick:   makeSound('on.mp3'),
    guiOpen:     makeSound('onOOO.mp3'),
    // shop / TV
    shopMusic:   makeSound('doyouwannabuy.mp3', { loop: true }),
    tvMusic:     makeSound('bgmusic.mp3', { loop: true }),
    tvOn:        makeSound('tvon.mp3'),
    tvOff:       makeSound('tvoff.mp3'),
    // cassette player
    tapeIn:      makeSound('goin.mp3'),
    tapeOut:     makeSound('goout.mp3'),
    buttonUp:    makeSound('UP.mp3'),
    buttonDown:  makeSound('DOWN.mp3'),
}
sfx.glassBreak.volume = GLASS_BREAK_VOLUME
const discordPing = new Audio('https://www.myinstants.com/media/sounds/discord-notification.mp3')

// Random one-shots. (tyler is listed twice on purpose: it is picked twice as often.)
const headSounds = ['danb', 'dyldisb', 'gingerb', 'joeyb', 'tylerb', 'tylerb']
    .map((name) => makeSound(name + '.mp3'))
// beetle 1, 2, 3 and 5 are picked twice as often as 4
const beetleSounds = [1, 2, 3, 4, 5, 1, 2, 3, 5].map((n) => makeSound(`beetle${n}.mp3`))
const beetleSongs = [1, 2, 3].map((n) => makeSound(`bsong${n}.mp3`))

function restart(sound) {
    sound.pause()
    sound.currentTime = 0
    sound.play()
}
function stop(sound) {
    sound.pause()
    sound.currentTime = 0
}


// =====================================================================
// 3. DEBUG GUI  (hidden. in dev mode only: press "," to show it, "." to hide it)
// =====================================================================
const gui = new GUI({ injectStyles: false })
$('.lil-gui').hide()
$('.lil-gui').append('<img src="imges/bf.jpg" class="MIGDE">')
gui.add(document, 'title')

$(document).on('keydown', (event) => {
    if (inChatRoom()) return   // (typing a comma in a chat message must not open it)
    if (!devMode) return   // the debug window only exists while developing (npm run dev), never on the live site
    if (event.key === ',') {
        $('.lil-gui').show()
        sfx.guiOpen.currentTime = 0
        sfx.guiOpen.play()
    }
    if (event.key === '.') {
        sfx.guiOpen.currentTime = 0
        sfx.guiOpen.play()
        $('.lil-gui').hide()
    }
})


// =====================================================================
// 4. PAGE EXTRAS
// =====================================================================

// Middle-click would start browser auto-scroll
document.addEventListener('mousedown', (event) => {
    if (event.button === 1) event.preventDefault()
})

// Reload when coming back with the back/forward button (restarts the scene)
window.addEventListener('pageshow', (event) => {
    const cameFromHistory = event.persisted ||
        (typeof window.performance !== 'undefined' && window.performance.navigation.type === 2)
    if (cameFromHistory) window.location.reload()
})

// ---- loading screen + REAL progress bar ----
// Every big download (models, font, texture) registers a "task" with
// startLoadTask(). The bar shows bytes downloaded / bytes expected, and the
// loading screen goes away when ALL tasks are finished - so fast computers
// get in fast and slow ones wait exactly as long as they need to.
const MIN_LOADING_SCREEN_MS = 1000   // so the bar is seen reaching 100% even on a fast connection

const loaderText = document.querySelector('.loader')
const loadingTitle = document.querySelector('.tits h3')   // "loading head.glass!!!!"
const loadingTitleBase = loadingTitle.textContent.trim()
const loadTasks = []
let barPercent = 0
let loadingFinished = false

// estimatedBytes is only used until the server tells us the real size.
function startLoadTask(name, estimatedBytes) {
    const task = { name, loaded: 0, total: estimatedBytes, done: false }
    loadTasks.push(task)

    return {
        onProgress(event) {
            if (event.lengthComputable && event.total > 0) task.total = event.total
            task.loaded = event.loaded
            updateLoadingBar()
        },
        finish() {
            task.done = true
            task.loaded = task.total
            updateLoadingBar()
        },
        onError(error) {
            console.error(`Failed to load "${name}"`, error)
            this.finish()   // don't leave the loading screen stuck forever
        },
    }
}

function updateLoadingBar() {
    let loaded = 0
    let total = 0
    for (const task of loadTasks) {
        total += task.total
        loaded += Math.min(task.loaded, task.total)
    }
    barPercent = Math.max(barPercent, total ? (loaded / total) * 100 : 0)   // never goes backwards
    loaderText.style.width = barPercent + '%'
    loadingTitle.textContent = `${loadingTitleBase} ${Math.floor(barPercent)}%`

    if (!loadingFinished && loadTasks.every((task) => task.done)) {
        loadingFinished = true
        barPercent = 100
        loaderText.style.width = '100%'
        loadingTitle.textContent = `${loadingTitleBase} 100%`
        loaderText.classList.add('loader-done')
        setTimeout(hideLoadingScreen, Math.max(0, MIN_LOADING_SCREEN_MS - performance.now()))
    }
}

function hideLoadingScreen() {
    // Everything fades out together; the bar stays full width (no shrinking).
    loaderText.style.opacity = 0
    document.querySelector('.yes').style.opacity = 0
    loadingTitle.style.opacity = 0
    document.querySelector('.tits img').style.opacity = 0

    console.log(CONSOLE_ART)

    setTimeout(() => {
        $('.yes').hide()
        loaderText.style.display = 'none'
    }, 1000)
}

// ---- right-click counter ----
let rightClickCount = 0

function rightClickMessage(count) {
    if (count > 300000) return 'you belong in a mental hospital (' + count + ')'
    if (count > 30000)  return 'ok you are clearly a cheater (' + count + ')'
    if (count > 3000)   return 'why are you doing this??? (' + count + ')'
    if (count > 300)    return 'just stop theres nothing to see after this = (' + count + ')'
    if (count > 30)     return 'right-clicks = (' + count + ')'
    return 'right clicking is for loosers'
}

document.addEventListener('contextmenu', (event) => {
    if (grassWorld && grassWorld.active) { event.preventDefault(); return }   // on the grass right-click pauses / resumes walking: no messages there
    rightClickCount++

    const note = document.createElement('nobr')
    note.innerHTML = rightClickMessage(rightClickCount)
    note.style.color = 'white'
    note.style.position = 'absolute'
    note.style.top = event.clientY - 20 + 'px'
    note.style.left = event.clientX + 'px'
    note.style.fontSize = '20px'
    document.body.appendChild(note)

    setTimeout(() => document.body.removeChild(note), 3000)
})


// =====================================================================
// 5. SCENE  (camera, renderer, lights, materials)
// =====================================================================
const canvas = document.querySelector('.webgl')
const scene = new THREE.Scene()
const roomGroup = new THREE.Group()   // all loaded models go in here
scene.add(roomGroup)

const sizes = { width: window.innerWidth, height: window.innerHeight }

const camera = new THREE.PerspectiveCamera(35, sizes.width / sizes.height, 0.01, 45)
scene.add(camera)

// ---- smooth movement ----
// A "smoother" is { value, velocity }. smoothStep() moves it toward a target with a
// gentle start and a gentle stop (a critically damped spring), at any frame rate.
// smoothTime = roughly how many seconds the move takes.
const makeSmoother = (value = 0) => ({ value, velocity: 0 })

function smoothStep(smoother, target, smoothTime, dt) {
    const omega = 2 / Math.max(smoothTime, 0.0001)
    const x = omega * dt
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
    const change = smoother.value - target
    const temp = (smoother.velocity + omega * change) * dt
    smoother.velocity = (smoother.velocity - omega * temp) * decay
    smoother.value = target + (change + temp) * decay

    if (Math.abs(smoother.value - target) < 0.0005 && Math.abs(smoother.velocity) < 0.001) {
        smoother.value = target
        smoother.velocity = 0
    }
    return smoother.value
}

// state of the smooth hover zoom (see "Cassette hover settings" in section 8)
const hoverCamera = {
    zoom: makeSmoother(),       // 0 = normal view, 1 = fully zoomed in
    focus: makeSmoother(),      // 0 = normal view, 1 = camera sits right in front of a photo
    focusPose: null,            // { position, quaternion } of that front-on view
    lastWasFocus: false,        // was the last thing we hovered a "front view" target?
    focusHeld: false,           // true while a front view is active (so leaving it can be detected)
    focusCooldownUntil: 0,      // time before which a new front view may not start
    anchorX: makeSmoother(),    // where the zoomed-on tape is on screen (-1..1), measured from the normal view
    anchorY: makeSmoother(),
    anchorDepth: makeSmoother(1),   // how far in front of the camera it is
    degrees: makeSmoother(0),   // how many degrees of field-of-view the full zoom removes
    degreesTarget: 0,
    time: 0.2,                  // seconds the current zoom takes to move IN
    timeOut: 0.2,               // seconds it takes to move back OUT
    trackTime: 0.2,             // seconds the zoom takes to glide from one target to the next
    pendingTape: null,          // tape the mouse just arrived on (for the hover delay)
    pendingAt: 0,
    applied: false,             // true while the camera is being moved by the zoom
    key: null,                  // what we are zoomed on (a tape, or the picture box)
    lastHoverAt: 0,             // when the mouse last touched something zoomable (for the release delay)
    reset() {
        this.zoom = makeSmoother()
        this.focus = makeSmoother()
        this.applied = false
        this.key = null
    },
}

let currentView = CAMERA_VIEWS.room   // the view the camera is in (hover zoom works relative to it)

let freeCamExit = null   // set by the free camera (section 11c): any scripted camera move ends free-cam first

function setCameraView(viewName) {
    if (fpsMode) return   // first-person: the camera is yours
    const view = CAMERA_VIEWS[viewName]
    currentView = view
    hoverCamera.reset()   // jumping to a view cancels any hover zoom
    camera.position.set(...view.position)
    camera.rotation.set(...view.rotation)
    camera.fov = view.fov
    camera.updateProjectionMatrix()
}
setCameraView('room')

const renderer = new THREE.WebGLRenderer({ canvas })
renderer.setSize(sizes.width, sizes.height)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO_CAP))
renderer.gammaFactor = 1.7
renderer.outputEncoding = THREE.GammaEncoding
renderer.shadowMap.enabled = false

window.addEventListener('resize', () => {
    sizes.width = window.innerWidth
    sizes.height = window.innerHeight
    camera.aspect = sizes.width / sizes.height
    camera.updateProjectionMatrix()
    renderer.setSize(sizes.width, sizes.height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO_CAP))
})

// ---- lights ----
// Main light (the one the wall switch turns off)
const mainLight = new THREE.DirectionalLight(0xffffff, 1.5)
const MAIN_LIGHT_ON_INTENSITY = 1.5
function setMainLightOn() {
    mainLight.position.set(Math.random() - 0.5, 2, 3.5)
    mainLight.intensity = MAIN_LIGHT_ON_INTENSITY
}
setMainLightOn()
scene.add(mainLight)

// Soft top lights. The old code accidentally created three of these; the
// switch only ever moved the last one, so two stayed on. Same look, kept as two:
const topLightAlwaysOn = new THREE.DirectionalLight(0xffffff, 0.6)   // 2 x 0.30
topLightAlwaysOn.position.set(0, 5, 0)
const topLightSwitched = new THREE.DirectionalLight(0xffffff, 0.3)   // 1 x 0.30
topLightSwitched.position.set(0, 5, 0)
scene.add(topLightAlwaysOn, topLightSwitched)

// ---- materials ----
const blackMaterial = new THREE.MeshBasicMaterial({ color: 'black' })     // TV screen off
const textMaterial = new THREE.MeshBasicMaterial({ color: 'white', wireframe: true })

const grassTask = startLoadTask('grass world', 6000000)     // the chat room's grass is loaded and drawn once while the loading screen is up, so the pink door has nothing left to do
const textureTask = startLoadTask('tv picture', 400000)
const tvPictureTexture = new THREE.TextureLoader().load(
    './imges/glasshead-youtube.jpg', textureTask.finish, undefined, (e) => textureTask.onError(e))
tvPictureTexture.encoding = THREE.sRGBEncoding

// TV picture: the screen's own UVs point into an old shared texture, so give the screen fresh UVs that span it edge to edge
// (left->right, bottom->top as seen from the front) and crop the picture to fill it without stretching.
// which part of the picture is trimmed when it is wider than the screen: 0 = trim only the right side, 0.5 = trim both sides evenly.
// Kept near the left so the channel icon stays on screen.
const TV_PICTURE_SLIDE = 0.1
function fitPictureToScreen(screenObj, texture) {
    screenObj.traverse((o) => {
        if (!o.isMesh) return
        const g = o.geometry, pos = g.attributes.position
        g.computeBoundingBox()
        const b = g.boundingBox, w = b.max.x - b.min.x, h = b.max.y - b.min.y
        const uv = new Float32Array(pos.count * 2)
        for (let i = 0; i < pos.count; i++) {
            uv[i * 2] = (pos.getX(i) - b.min.x) / w
            uv[i * 2 + 1] = (pos.getY(i) - b.min.y) / h
        }
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
        const crop = () => {
            const im = texture.image
            if (!im || !im.width) return
            const screenAspect = w / h, picAspect = im.width / im.height
            texture.repeat.set(1, 1); texture.offset.set(0, 0)
            if (picAspect > screenAspect) { texture.repeat.x = screenAspect / picAspect; texture.offset.x = (1 - texture.repeat.x) * TV_PICTURE_SLIDE }
            else { texture.repeat.y = picAspect / screenAspect; texture.offset.y = (1 - texture.repeat.y) / 2 }
        }
        ;(function wait() { if (texture.image && texture.image.width) crop(); else setTimeout(wait, 200) })()   // the picture may still be loading
    })
}
const tvPictureMaterial = new THREE.MeshBasicMaterial({ map: tvPictureTexture, lightMapIntensity: 0 })

// ---- floating title text that follows the mouse ----
let titleText
const titleString = randomFrom(['GLASSHEAD', 'head.glass'])
const fontTask = startLoadTask('title font', 63000)
new THREE.FontLoader().load('/font/helvetiker_regular.typeface.json', (font) => {
    try {
        const geometry = new THREE.TextGeometry(titleString, {
            font, size: 0.7, height: 0.2, curveSegments: 0.1, bevelEnabled: false,
        })
        geometry.center()
        titleText = new THREE.Mesh(geometry, textMaterial)
        titleText.position.set(0, 0.1, 0.6)
        titleText.scale.set(0.15, 0.15, 0.15)
        scene.add(titleText)
    } finally {
        fontTask.finish()
    }
}, fontTask.onProgress, (e) => fontTask.onError(e))


// =====================================================================
// 6. HIT-BOXES  (invisible boxes the mouse ray can hit)
//    red  = things in the world you click
//    blue = small buttons
//    Turn on "Red Debug" in the GUI to see the red ones.
// =====================================================================
const worldBoxMaterial = new THREE.MeshBasicMaterial({ color: 'red', transparent: true, opacity: 0.5, visible: false })
const buttonBoxMaterial = new THREE.MeshBasicMaterial({ color: 'blue', transparent: true, opacity: 0.5, visible: false })
gui.add(worldBoxMaterial, 'visible').name('Red Debug')

function makeHitbox(material, size, position, rotation = [0, 0, 0]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    box.position.set(...position)
    box.rotation.set(...rotation)
    scene.add(box)
    return box
}

// ---- world boxes ----
const headBox    = makeHitbox(worldBoxMaterial, [0.42, 0.48, 0.42], [0, 1.43, 0])
const tvBox      = makeHitbox(worldBoxMaterial, [0.65, 0.6, 0.16],  [1.27, 0.6, -1.5])
const lightSwitchBox = makeHitbox(worldBoxMaterial, [0.1, 0.25, 0.1], [-0.51, 1.015, -1.777])
const windowBox  = makeHitbox(worldBoxMaterial, [0.85, 0.69, 0.1],  [2.3, 1.35, -1], [0, -1.25, 0])
const pictureBox = makeHitbox(worldBoxMaterial, [0.6, 1.02, 0.1],   [-2.64, 1.195, 0.33], [0, -1.8, 0])   // the man's photo on the left wall (re-measured from the new room model)
// the Discord photo on the back wall, above the pedestal (measured from the "discord" node of roomofstuff.gltf)
const discordBox = makeHitbox(worldBoxMaterial, [0.5, 0.46, 0.14], [0.01, 1.602, -1.76])
// The small framed photo on top of the music cabinet (it is part of the cabinet model;
// this box was measured from the model so it sits exactly on the frame)
// the game system (cassette player): hovering it zooms in on the cassette that is playing
// (kept snug around the console and its cassette so it never reaches the "back" button area below it)
const playerZoomBox = makeHitbox(worldBoxMaterial, [0.18, 0.1, 0.27], [2.21 + CABINET_DX, 0.69 + CABINET_RISE_WORLD, -0.555])
const cabinetPhotoBox = makeHitbox(worldBoxMaterial, [0.14, 0.14, 0.1], [2.295 + CABINET_DX, 0.693 + CABINET_RISE_WORLD, -0.376], [0, -1.309, 0])
// A bigger invisible box around the photo, used only WHILE the camera is gliding in
// (the photo moves on screen during the glide, so the mouse needs some slack).
// Once the camera has arrived, leaving the photo itself ends the view.
const cabinetPhotoZoneBox = makeHitbox(worldBoxMaterial, [0.22, 0.22, 0.3], [2.295 + CABINET_DX, 0.693 + CABINET_RISE_WORLD, -0.376], [0, -1.309, 0])
// The cabinet box doubles as the "back" button once the cabinet is open
const CABINET_BOX_CLOSED = [2.327 + CABINET_DX, 0.306 + CABINET_RISE_WORLD / 2, -0.58]   // (taller cabinet = taller click-box)
const CABINET_BACK_BUTTON_AT = [2.04 + CABINET_DX, 0.6 + CABINET_RISE_WORLD, -0.76]
const cabinetBox = makeHitbox(worldBoxMaterial, [0.7, 0.65 + CABINET_RISE_WORLD, 0.13],  CABINET_BOX_CLOSED, [0, -1.3, 0])

// Two door boxes: when the door opens they slide up/down to uncover the shop.
const DOOR_BOX_SIZE = [0.8, 2, 0.16]
const DOOR_CLOSED_Y = 0.9
const doorBoxLow  = makeHitbox(worldBoxMaterial, DOOR_BOX_SIZE, [-1.1, DOOR_CLOSED_Y, -1.8])
const doorBoxHigh = makeHitbox(worldBoxMaterial, DOOR_BOX_SIZE, [-1.1, DOOR_CLOSED_Y, -1.8])
const DOOR_OPEN_Y_LOW = -0.1491
const DOOR_OPEN_Y_HIGH = 2.4834

// ---- button boxes ----
const youtubeButtonBox = makeHitbox(buttonBoxMaterial, [0.5, 0.05, 0.02], [1.26, 0.41, -1.43])
const shirtBox         = makeHitbox(buttonBoxMaterial, [0.5, 0.6, 0.02],  [-1.23769, 1, -2.67527])

// Cassette player console buttons
const ejectButtonBox  = makeHitbox(buttonBoxMaterial, [0.025, 0.012, 0.035], [2.1 + CABINET_DX, 0.656 + CABINET_RISE_WORLD, -0.57],  [0, 0.2639, 0])
const pauseButtonBox  = makeHitbox(buttonBoxMaterial, [0.025, 0.012, 0.035], [2.1 + CABINET_DX, 0.6599 + CABINET_RISE_WORLD, -0.525], [0, 0.2639, 0])
const playButtonBox   = makeHitbox(buttonBoxMaterial, [0.025, 0.012, 0.035], [2.1 + CABINET_DX, 0.663 + CABINET_RISE_WORLD, -0.483],  [0, 0.2639, 0])
const volumeUpBox     = makeHitbox(buttonBoxMaterial, [0.01, 0.02, 0.02],    [2.128 + CABINET_DX, 0.645 + CABINET_RISE_WORLD, -0.444], [0, 0.3, 0])
const volumeDownBox   = makeHitbox(buttonBoxMaterial, [0.01, 0.02, 0.02],    [2.09 + CABINET_DX, 0.645 + CABINET_RISE_WORLD, -0.62],   [0, 0.3, 0])

// Debug sliders for moving boxes around
gui.add(doorBoxLow.position, 'y', -2, Math.PI).name('doory')
gui.add(doorBoxHigh.position, 'y', -2, Math.PI).name('door2y')
gui.add(discordBox.position, 'y', -2, Math.PI).name('DISCORDY')
gui.add(discordBox.position, 'x', -2, Math.PI).name('DISCORDX')
gui.add(discordBox.position, 'z', -5, Math.PI).name('DISCORDZ')
gui.add(camera.position, 'x', -2, Math.PI).name('cameraX')
gui.add(camera.position, 'y', -2, Math.PI).name('cameraY')
gui.add(camera.position, 'z', -2, Math.PI).name('cameraZ')


// =====================================================================
// 7. 3D MODELS
// =====================================================================
const gltfLoader = new GLTFLoader()

// Loads a model, feeds the loading bar, and always marks the task finished
// (even if `setup` throws), so the loading screen can never get stuck.
function loadModel(name, url, estimatedBytes, setup) {
    const task = startLoadTask(name, estimatedBytes)
    gltfLoader.load(url, (gltf) => {
        try { setup(gltf) } finally { task.finish() }
    }, task.onProgress, (e) => task.onError(e))
}

// ---- room ----
let door, windowGlass, blinds, blindsOpen, shirt, sky, sky2
loadModel('room', './objects/roomofstuff.gltf', 24178862, (gltf) => {
    const room = gltf.scene
    room.matrixAutoUpdate = false
    roomGroup.add(room)

    shirt       = room.getObjectByName('shirt')
    door        = room.getObjectByName('Door')
    windowGlass = room.getObjectByName('Window')
    blinds      = room.getObjectByName('blinds')
    blindsOpen  = room.getObjectByName('blindsopen')
    sky         = room.getObjectByName('sky')
    sky2        = room.getObjectByName('sky2')

    setupDoorTwo(room)

    // the new front wall and ceiling only get light from the wrong side, so they came out too dark: give them some light of their own
    room.traverse((o) => {
        if (o.isMesh) for (const m of [].concat(o.material)) if (m.name.startsWith('polyhaven/beige_wall_001')) {
            if (m.name.endsWith('.001') && m.map) { m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = NEW_WALL_GLOW }   // the lights face the other way, so give them a little light of their own
            m.needsUpdate = true
        }
    })

    blindsOpen.visible = false
    room.getObjectByName('london').traverse((o) => { if (o.isMesh) o.material.roughness = 30 })
})

const NEW_WALL_GLOW = 0.9   // how bright the new front wall and ceiling are (0 = lit only by the room lights)

// ---- DOOR TWO (left wall) ----
// A second door that is locked: it rattles with a locked-door sound when clicked. Its picture is the same door image as door one,
// recoloured here in code with the same settings the Hue/Saturation/Value node had in Blender (the glTF file cannot carry that node).
const DOOR2 = {
    hue: 0.4,            // Blender's hue slider: 0.5 = unchanged, 0.4 = turned back by 36 degrees
    saturation: 0.83,    // 1 = unchanged
    value: 1,
}
let door2 = null
let door2Box = null
const door2Closed = new THREE.Quaternion()

// Blender's Hue/Saturation/Value on a picture (worked out in linear colour, like Blender does), returns a new canvas texture.
function recolouredTexture(texture, { hue, saturation, value }) {
    const image = texture.image
    const width = image.width, height = image.height
    const canvas = document.createElement('canvas')
    canvas.width = width; canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    const data = context.getImageData(0, 0, width, height)
    const px = data.data
    const toLinear = new Float32Array(256)
    for (let i = 0; i < 256; i++) { const c = i / 255; toLinear[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
    const toByte = (l) => { l = l < 0 ? 0 : l > 1 ? 1 : l; return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055)) }
    for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] === 0) continue
        const r = toLinear[px[i]], g = toLinear[px[i + 1]], b = toLinear[px[i + 2]]
        const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
        let h = 0
        if (d > 0) {
            if (max === r) h = ((g - b) / d) % 6
            else if (max === g) h = (b - r) / d + 2
            else h = (r - g) / d + 4
            h /= 6; if (h < 0) h += 1
        }
        let s2 = max === 0 ? 0 : d / max
        let v = max
        h = (h + hue - 0.5) % 1; if (h < 0) h += 1
        s2 = Math.min(1, Math.max(0, s2 * saturation))
        v *= value
        const k = h * 6, f = k - Math.floor(k), p = v * (1 - s2), q = v * (1 - s2 * f), t = v * (1 - s2 * (1 - f))
        let nr, ng, nb
        switch (Math.floor(k) % 6) {
            case 0: nr = v; ng = t; nb = p; break
            case 1: nr = q; ng = v; nb = p; break
            case 2: nr = p; ng = v; nb = t; break
            case 3: nr = p; ng = q; nb = v; break
            case 4: nr = t; ng = p; nb = v; break
            default: nr = v; ng = p; nb = q
        }
        px[i] = toByte(nr); px[i + 1] = toByte(ng); px[i + 2] = toByte(nb)
    }
    context.putImageData(data, 0, 0)
    const result = new THREE.CanvasTexture(canvas)
    result.flipY = texture.flipY
    result.encoding = texture.encoding
    result.wrapS = texture.wrapS; result.wrapT = texture.wrapT
    result.minFilter = texture.minFilter; result.magFilter = texture.magFilter
    result.anisotropy = texture.anisotropy
    return result
}

function setupDoorTwo(room) {
    door2 = room.getObjectByName('Door001') || room.getObjectByName('Door.001')   // (three.js drops the dot from node names)
    if (!door2) return   // (an older room model without it)
    door2Closed.copy(door2.quaternion)
    // Recolour the door's picture. (The built site merges identical materials, so door two may share its material with door one and
    // the material's name is not reliable: pick the textured material by what it is, and give door two its OWN copy.)
    door2.traverse((o) => {
        if (!o.isMesh) return
        const recolour = (material) => {
            if (!material.map || !material.map.image) return material
            try {
                const copy = material.clone()
                copy.map = recolouredTexture(material.map, DOOR2)
                copy.needsUpdate = true
                return copy
            } catch (e) { console.warn('[door two] could not recolour', e); return material }
        }
        o.material = Array.isArray(o.material) ? o.material.map(recolour) : recolour(o.material)
    })
    // click-box around the closed door
    roomGroup.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(door2)
    // the CHAT ROOM sign, on the face of the door that looks into the room
    try { addDoorSign(door2, { toward: door2.parent.localToWorld(new THREE.Vector3(0, door2.position.y, 0)) }) } catch (e) { console.warn('[door sign]', e) }
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3())
    door2Box = makeHitbox(worldBoxMaterial, [size.x + 0.06, size.y, size.z + 0.06], centre.toArray())
    worldTargets.push({ box: door2Box, onClick: toggleDoorTwo })
}

// ---- head ----
// Every head model. The first one starts on the pedestal; each time a head breaks, the NEXT one in this list
// drops in (and after the last it starts again from the first). To add a head: put its .gltf in public/objects
// and add a line here.
//   radius / center = the ball that stands in for the head in the physics (centre is relative to the model's origin)
//   box / boxCenter = the click-box around it while it sits on the pedestal
const HEADS = [
    { file: './objects/glasshead.gltf', bytes: 579661, radius: 0.23,  center: [0, 0.27, 0],     box: [0.4, 0.55, 0.48], boxCenter: [0, 1.46, 0] },
    { file: './objects/head.gltf',  bytes: 3499951, radius: 0.235, center: [0, 0.24, 0],     box: [0.42, 0.48, 0.42], boxCenter: [0, 1.43, 0] },
    { file: './objects/head2.gltf', bytes: 68152,   radius: 0.32,  center: [0, 0.32, -0.17], box: [0.55, 0.5, 0.55],  boxCenter: [0, 1.46, -0.1] },
    { file: './objects/memehead.gltf', bytes: 10165, radius: 0.23, center: [0, 0.27, 0],   box: [0.4, 0.55, 0.48], boxCenter: [0, 1.46, 0] },   // (same skull as glasshead; its pictures sit next to the .gltf as separate files)
]
const headModels = []   // the loaded model of each entry in HEADS
let headIndex = 0       // which one is out right now
let head
HEADS.forEach((entry, i) => {
    loadModel(i === 0 ? 'head' : 'head ' + (i + 1), entry.file, entry.bytes, (gltf) => {
        headModels[i] = gltf.scene
        if (i !== 0) return
        head = gltf.scene
        head.position.set(0, HEAD_REST_Y, 0)
        roomGroup.add(head)
        applyHeadConfig(0)
    })
})

// ---- TV ----
// TV "back" button: red letters with a thick black outline so they stand out from the picture
// (black copies of the letters pushed around the real ones in the letters' own plane).
const BACK_TEXT_COLOR = 'red'
function outlineBackText(mesh, outline) {
    mesh.material = mesh.material.clone()
    mesh.material.color.set(BACK_TEXT_COLOR)
    mesh.material.polygonOffset = true
    mesh.material.polygonOffsetFactor = -2
    mesh.material.polygonOffsetUnits = -2
    const black = new THREE.MeshBasicMaterial({ color: 'black' })
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const copy = new THREE.Mesh(mesh.geometry, black)
        copy.position.set(Math.cos(a) * outline, 0, Math.sin(a) * outline)   // letters lie in the local x/z plane
        copy.raycast = () => {}
        mesh.add(copy)
    }
}

let tv, tvScreen, tvBackButton, tvBorder, tvLogo
loadModel('tv', './objects/TV.gltf', 1463863, (gltf) => {
    tv = gltf.scene
    tvScreen     = tv.getObjectByName('TVSCREEN')
    fitPictureToScreen(tvScreen, tvPictureTexture)
    tvBackButton = tv.getObjectByName('back')
    outlineBackText(tvBackButton, 0.04)
    tvBackButton.position.add(new THREE.Vector3(-0.046, 0.062, 0.012))   // top-left corner of the TV: half on the screen, half on the frame
    tvBorder     = tv.getObjectByName('glassheadborder')
    tvLogo       = tv.getObjectByName('glassheadtext')

    tvBackButton.visible = false
    tvBorder.visible = false
    tvLogo.visible = false
    tvLogo.material.emissive.set('white')

    roomGroup.add(tv)
})

// ---- music cabinet ----
// Cuts a (non-indexed) geometry with the planes y >= minY / y <= maxY and returns the vertex data of what stays.
// Triangles that cross a plane are clipped and their position / normal / uv are interpolated.
function clipGeometryY(geo, minY, maxY) {
    // (read through the attributes' getX/getY: the built models store position / normal / uv interleaved in one buffer,
    //  which toNonIndexed() and raw .array reads cannot handle)
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv
    const index = geo.index
    const vertexAt = (n) => (index ? index.getX(n) : n)
    const total = index ? index.count : pos.count
    const out = { position: [], normal: [], uv: [] }
    const vertex = (i) => ({ p: [pos.getX(i), pos.getY(i), pos.getZ(i)], n: nor ? [nor.getX(i), nor.getY(i), nor.getZ(i)] : [0, 1, 0], t: uv ? [uv.getX(i), uv.getY(i)] : [0, 0] })
    const mix = (a, b, f) => ({ p: a.p.map((v, k) => v + (b.p[k] - v) * f), n: a.n.map((v, k) => v + (b.n[k] - v) * f), t: a.t.map((v, k) => v + (b.t[k] - v) * f) })
    // keeps one side of a plane (side = 1: y >= level, -1: y <= level) of a convex polygon
    const clip = (poly, level, side) => {
        const result = []
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length]
            const da = (a.p[1] - level) * side, db = (b.p[1] - level) * side
            if (da >= 0) result.push(a)
            if ((da > 0 && db < 0) || (da < 0 && db > 0)) result.push(mix(a, b, da / (da - db)))
        }
        return result
    }
    for (let i = 0; i < total; i += 3) {
        let poly = [vertex(vertexAt(i)), vertex(vertexAt(i + 1)), vertex(vertexAt(i + 2))]
        if (minY !== null) poly = clip(poly, minY, 1)
        if (maxY !== null && poly.length) poly = clip(poly, maxY, -1)
        for (let k = 1; k + 1 < poly.length; k++) {
            for (const v of [poly[0], poly[k], poly[k + 1]]) { out.position.push(...v.p); out.normal.push(...v.n); out.uv.push(...v.t) }
        }
    }
    return out
}

// Rebuilds the cabinet wood (and the shelf-top covers) with CABINET_EXTRA_SHELVES more shelves and moves the top parts up.
function makeCabinetTaller(root) {
    if (!CABINET_EXTRA_SHELVES) return
    const cut = CABINET_CUT_Y, pitch = CABINET_SHELF_PITCH, rise = CABINET_RISE_LOCAL
    root.traverse((o) => {
        const name = o.isMesh && o.material && o.material.name
        if (name === 'cabnetwood' || name === 'cover') {
            const below = clipGeometryY(o.geometry, null, cut)
            const above = clipGeometryY(o.geometry, cut, null)
            const slice = clipGeometryY(o.geometry, cut - pitch, cut)   // one existing shelf, copied into the gap
            const merged = { position: [...below.position], normal: [...below.normal], uv: [...below.uv] }
            const add = (part, lift) => {
                for (let i = 0; i < part.position.length; i += 3) merged.position.push(part.position[i], part.position[i + 1] + lift, part.position[i + 2])
                merged.normal.push(...part.normal); merged.uv.push(...part.uv)
            }
            for (let k = 1; k <= CABINET_EXTRA_SHELVES; k++) add(slice, k * pitch)
            add(above, rise)
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(merged.position, 3))
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(merged.normal, 3))
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(merged.uv, 2))
            geometry.computeBoundingSphere()
            o.geometry.dispose()
            o.geometry = geometry
        } else if (name === 'pic' || name === 'floorwood.001') {
            o.position.y += rise            // the little photo frame on top
        }
    })
    for (const part of ['Player', 'cartIN']) { const o = root.getObjectByName(part); if (o) o.position.y += rise }   // console + its buttons + speakers
    const back = root.getObjectByName('backCab')
    if (back) back.position.y += CABINET_RISE_WORLD

}

let cabinet, cabinetBackButton, playerSlotMarker, volumeKnob
loadModel('music cabinet', './objects/MusicCabnet.gltf', 7582174, (gltf) => {
    cabinet = gltf.scene
    roomGroup.add(cabinet)

    makeCabinetTaller(cabinet)
    cabinet.position.x += CABINET_DX   // (the whole model, the back button text included)
    setupHoldFrame(cabinet)
    playerSlotMarker  = cabinet.getObjectByName('cartIN')
    volumeKnob        = cabinet.getObjectByName('volumebutton')
    // the knob model is built at the lowest volume (0.05); slide it to where START_VOLUME sits, one 0.15 notch per volume step
    volumeKnob.position.z += Math.round((START_VOLUME - 0.05) / VOLUME_STEP) * 0.15
    cabinetBackButton = cabinet.getObjectByName('backCab')
    playerSlotMarker.visible = false
    cabinetBackButton.visible = false
    backButtonHome.scale = cabinetBackButton.scale.clone()   // the model's own size; placeBackButton() sizes it for the view

    // connect each tape in cassettes.js to its 3D object
    cassettes.forEach(attachCassetteObject)

    setupSpeakers()
})

// ---- console speakers: squash and squish to the music ----
// The two speaker blobs are one mesh (material 'speaker'); split it so each can be squashed on its own.
const SPEAKER_BEAT = {
    restScale: 1,         // size when nothing is playing
    quietScale: 0.85,     // size on the quietest moment of a song
    minLoud: 0.15,        // how tall it gets on the loudest moment with the volume knob at the bottom
    maxLoud: 1.0,         // how tall it gets on the loudest moment with the volume knob all the way up
    attack: 30,           // how fast it jumps up (higher = snappier)
    release: 10,          // how fast it drops back
}
const speakers = []
const speakerAudio = { context: null, analyser: null, data: null, sources: new WeakMap(), bass: 0, treble: 0 }

// smallest-spread direction of a point cloud (the axis a flat disc faces along); Jacobi on the 3x3 covariance
function flattestAxis(points) {
    const n = points.length
    const mean = new THREE.Vector3()
    points.forEach((p) => mean.add(p))
    mean.multiplyScalar(1 / n)
    const c = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    points.forEach((p) => {
        const d = [p.x - mean.x, p.y - mean.y, p.z - mean.z]
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[i][j] += d[i] * d[j] / n
    })
    const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    for (let sweep = 0; sweep < 30; sweep++) {
        for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
            if (Math.abs(c[p][q]) < 1e-12) continue
            const theta = (c[q][q] - c[p][p]) / (2 * c[p][q])
            const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
            const cs = 1 / Math.sqrt(t * t + 1), sn = t * cs
            for (let k = 0; k < 3; k++) { const kp = c[k][p], kq = c[k][q]; c[k][p] = cs * kp - sn * kq; c[k][q] = sn * kp + cs * kq }
            for (let k = 0; k < 3; k++) { const pk = c[p][k], qk = c[q][k]; c[p][k] = cs * pk - sn * qk; c[q][k] = sn * pk + cs * qk }
            for (let k = 0; k < 3; k++) { const kp = v[k][p], kq = v[k][q]; v[k][p] = cs * kp - sn * kq; v[k][q] = sn * kp + cs * kq }
        }
    }
    let low = 0
    for (let i = 1; i < 3; i++) if (c[i][i] < c[low][low]) low = i
    return new THREE.Vector3(v[0][low], v[1][low], v[2][low]).normalize()
}

function setupSpeakers() {
    let source = null
    cabinet.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'speaker') source = o })
    if (!source) return
    const holder = source.parent.parent || source.parent
    // bake the console's own (stretched, rotated) transform into the speaker so it is in true proportions
    source.parent.updateMatrix()
    const bake = source.parent.matrix.clone()
    const flip = bake.determinant() < 0
    const pos = source.geometry.attributes.position
    const index = source.geometry.index.array
    const sides = [(z) => z > 0, (z) => z < 0]
    sides.forEach((test) => {
        const keep = []
        const used = new Set()
        for (let i = 0; i < index.length; i += 3) {
            if (test(pos.getZ(index[i]))) {
                if (flip) keep.push(index[i], index[i + 2], index[i + 1]); else keep.push(index[i], index[i + 1], index[i + 2])
                for (let k = 0; k < 3; k++) used.add(index[i + k])
            }
        }
        const geometry = source.geometry.clone()
        geometry.setIndex(keep)
        geometry.applyMatrix4(bake)
        const pts = [...used].map((v) => new THREE.Vector3(geometry.attributes.position.getX(v), geometry.attributes.position.getY(v), geometry.attributes.position.getZ(v)))
        const centre = pts.reduce((sum, p) => sum.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length)
        const axis = flattestAxis(pts)
        // turn the disc so its facing axis is the mesh's own Y, then tilt the mesh back to match: scaling Y now pulses along the disc's real axis
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis)
        geometry.translate(-centre.x, -centre.y, -centre.z)
        geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q.clone().invert()))
        const mesh = new THREE.Mesh(geometry, source.material)
        mesh.position.copy(centre)
        mesh.quaternion.copy(q)
        holder.add(mesh)
        speakers.push({ mesh })
    })
    source.visible = false
}

function connectSpeakerAnalyser(audio) {
    const sp = speakerAudio
    if (!sp.context) {
        const Ctx = window.AudioContext || window.webkitAudioContext
        if (!Ctx) return false
        sp.context = new Ctx()
        sp.analyser = sp.context.createAnalyser()
        sp.analyser.fftSize = 256
        sp.analyser.smoothingTimeConstant = 0.55
        sp.analyser.connect(sp.context.destination)
        sp.data = new Uint8Array(sp.analyser.frequencyBinCount)
    }
    if (sp.context.state === 'suspended') { sp.context.resume().catch(() => {}); return false }
    if (sp.sources.has(audio)) return true
    try {
        const node = sp.context.createMediaElementSource(audio)
        node.connect(sp.analyser)
        sp.sources.set(audio, node)
        return true
    } catch (e) { sp.sources.set(audio, null); return false }
}

function updateSpeakers(dt) {
    if (!speakers.length) return
    const sp = speakerAudio
    let level = -1   // -1 = nothing playing
    const playing = cassettes.find((tape) => !tape.audio.paused && !tape.audio.ended)
    if (playing && connectSpeakerAnalyser(playing.audio) && sp.sources.get(playing.audio)) {
        sp.analyser.getByteFrequencyData(sp.data)
        // overall loudness, weighted toward the low end where the punch is
        let sum = 0, weight = 0
        for (let i = 0; i < 40; i++) {
            const w = i < 4 ? 3 : 1
            sum += (sp.data[i] / 255) * w
            weight += w
        }
        const raw = sum / weight
        // every song sits at a different loudness, so track its recent loud and quiet as the 0..1 range
        sp.hi = Math.max(raw, (sp.hi || raw) - dt * 0.05)
        sp.lo = Math.min(raw, (sp.lo || raw) + dt * 0.05)
        level = Math.min(1, Math.max(0, (raw - sp.lo) / Math.max(sp.hi - sp.lo, 0.08)))
    }
    // the volume knob decides how extreme the movement is
    const knob = Math.min(1, Math.max(0, state.volume))
    const loud = SPEAKER_BEAT.minLoud + (SPEAKER_BEAT.maxLoud - SPEAKER_BEAT.minLoud) * Math.pow(knob, 0.7)
    const target = level < 0
        ? SPEAKER_BEAT.restScale
        : SPEAKER_BEAT.quietScale + level * (loud + SPEAKER_BEAT.restScale - SPEAKER_BEAT.quietScale)
    sp.height = sp.height || SPEAKER_BEAT.restScale
    sp.height += (target - sp.height) * Math.min(1, dt * (target > sp.height ? SPEAKER_BEAT.attack : SPEAKER_BEAT.release))
    // each speaker grows and shrinks up and down on its own middle; nothing else moves
    speakers.forEach((speaker) => speaker.mesh.scale.set(1, sp.height, 1))
}


// =====================================================================
// 8. CASSETTE PLAYER
//    The list of tapes lives in cassettes.js. Nothing in this section
//    needs to change when you add a tape.
// =====================================================================

// Settings that also come from cassettes.js (kept here so they can be live-updated)
const cassetteSettings = { defaultInsertedPose: DEFAULT_INSERTED_POSE, hoverLift: HOVER_LIFT, localYOffset: LOCAL_Y_OFFSET || 0 }

// One runtime record per tape: its config, audio, hit-box, button and 3D object.
const cassettes = []

// Tapes the visitor added with the + button (saved in THEIR browser, see "CUSTOM CASSETTES" below).
// They sit in the empty top compartment of the cabinet.
const userTapes = { defs: [] }

// ---- shelf SLOTS ----
// A slot is a place on the shelf. Slot number i is described by the i-th entry of
// cassettes.js (its `shelf` and `button`). Tapes can be dragged between slots;
// which tape sits in which slot is remembered in the browser (see "reorder" below).
let slots = []   // { position, rotation, button }

function buildSlots(defs) {
    // every slot is moved by LOCAL_Y_OFFSET (cassettes.js): a quick way to nudge the whole row up or down
    slots = defs.map((def) => ({
        position: [def.shelf.position[0], def.shelf.position[1] + cassetteSettings.localYOffset, def.shelf.position[2]],
        rotation: def.shelf.rotation,
        button: { ...def.button, position: [def.button.position[0] + CABINET_DX, def.button.position[1], def.button.position[2]] },
    }))
}

// The tape keeps its own flip (rotation z, because some models are upside down);
// the slot decides position and turn.
function slotRotation(tape, slotIndex) {
    const slot = slots[slotIndex]
    return [slot.rotation[0], slot.rotation[1], tape.def.shelf.rotation[2]]
}

function moveButtonToSlot(tape) {
    const slot = slots[tape.slot]
    tape.buttonBox.position.set(...slot.button.position)
    tape.buttonBox.rotation.set(...slot.button.rotation)
}

// Jump (no animation) to the tape's slot.
function snapToSlot(tape) {
    const [x, y, z] = slots[tape.slot].position
    tape.pos.x = makeSmoother(x)
    tape.pos.y = makeSmoother(y)
    tape.pos.z = makeSmoother(z)
    tape.pos.rotY = makeSmoother(slotRotation(tape, tape.slot)[1])
    moveButtonToSlot(tape)
}

// ---- remembering the order ----
const ORDER_KEY = 'glasshead.cassetteOrder'

function saveTapeOrder() {
    const names = cassettes.slice().sort((a, b) => a.slot - b.slot).map((tape) => tape.def.name)
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(names)) } catch (e) { /* ignore */ }
}

// Puts tapes in their saved order (tapes not in the save, e.g. new ones, go last).
function assignSlotsFromSavedOrder() {
    let saved = []
    try { saved = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]') } catch (e) { /* ignore */ }

    const ordered = []
    for (const name of saved) {
        const tape = cassettes.find((t) => t.def.name === name && !ordered.includes(t))
        if (tape) ordered.push(tape)
    }
    for (const tape of cassettes) if (!ordered.includes(tape)) ordered.push(tape)
    ordered.forEach((tape, i) => { tape.slot = i })
}

function resetTapeOrder() {
    try { localStorage.removeItem(ORDER_KEY) } catch (e) { /* ignore */ }
    cassettes.forEach((tape, i) => { tape.slot = i })   // original order from cassettes.js
    cassettes.forEach((tape) => placeOnShelf(tape))
}

function createCassette(def) {
    const audio = def.audioUrl ? new Audio(def.audioUrl) : makeSound(def.audio)
    audio.volume = state.volume
    const tape = {
        def,
        audio,
        object: null,    // filled in when the cabinet model loads
        lift: makeSmoother(0),   // 0 = resting on the shelf, 1 = fully lifted (hover)
        slot: 0,                 // which shelf slot it sits in
        pos: { x: makeSmoother(), y: makeSmoother(), z: makeSmoother(), rotY: makeSmoother() },
        buttonBox: makeHitbox(buttonBoxMaterial, [0.1, 0.09, 0.02], def.button.position, def.button.rotation),
    }
    // the clickable button for this tape (ignored while a tape is already in the player)
    tape.button = {
        box: tape.buttonBox,
        isActive: () => cabinetUsable() && !state.loadedCassette,
        onClick: () => insertCassette(tape),
    }
    attachCassetteObject(tape)   // (tape.slot is set by syncCassettes right after)
    return tape
}

// Finds the tape's 3D object in the cabinet model (once the model has loaded).
function attachCassetteObject(tape) {
    if (!cabinet) return
    tape.object = cabinet.getObjectByName(tape.def.model)
    if (!tape.object && tape.def.custom) tape.object = makeCustomTapeObject(tape.def)
    if (!tape.object) {
        console.warn(`Cassette "${tape.def.name}": no object called "${tape.def.model}" in MusicCabnet.gltf`)
        return
    }
    if (slots.length) placeOnShelf(tape)
}

// Makes the player match a list of cassette definitions.
// Used at start-up AND when cassettes.js is edited while the page is open.
// Tapes whose name/audio/model didn't change are kept, so music keeps playing.
function syncCassettes(baseDefs) {
    const defs = [...baseDefs, ...userTapes.defs.map((def, i) => withUserTapeSlot(def, i, baseDefs))]
    const old = cassettes.splice(0)

    for (const def of defs) {
        const index = old.findIndex((tape) =>
            tape.def.name === def.name && tape.def.audio === def.audio && tape.def.model === def.model)

        if (index === -1) {
            cassettes.push(createCassette(def))
            continue
        }
        const tape = old.splice(index, 1)[0]
        tape.def = def
        if (def.custom && tape.object) paintCustomTape(tape.object, def)   // (edited colour / cover)
        if (def.custom && def.audioUrl && state.loadedCassette !== tape && tape.audio.src !== new URL(def.audioUrl, location.href).href) {
            stop(tape.audio)   // (edited song, or the saved copy was re-read)
            tape.audio = new Audio(def.audioUrl)
            tape.audio.volume = state.volume
        }
        cassettes.push(tape)
    }

    // tapes removed from the list
    for (const tape of old) {
        stop(tape.audio)
        if (tape.def.custom && tape.object) tape.object.parent?.remove(tape.object)
        scene.remove(tape.buttonBox)
        tape.buttonBox.geometry.dispose()
        if (state.loadedCassette === tape) state.loadedCassette = null
    }

    // put everything where the (maybe new) config says
    buildSlots(defs)
    assignSlotsFromSavedOrder()
    const loaded = state.loadedCassette
    cassettes.forEach((tape) => placeOnShelf(tape))
    if (loaded) insertCassette(loaded, { restart: false })
}

let baseCassetteDefs = CASSETTES
syncCassettes(baseCassetteDefs)
sfx.buttonUp.volume = START_VOLUME
sfx.buttonDown.volume = START_VOLUME

// Writes the tape's current (animated) position/lift to its 3D object.
function applyTapeTransform(tape) {
    if (!tape.object) return
    tape.object.position.set(
        tape.pos.x.value,
        tape.pos.y.value + cassetteSettings.hoverLift * tape.lift.value,
        tape.pos.z.value)
    const rotation = slotRotation(tape, tape.slot)
    tape.object.rotation.set(rotation[0], tape.pos.rotY.value, rotation[2])
}

// Snap the tape into its slot (liftAmount: 0 = resting, 1 = fully lifted).
function placeOnShelf(tape, liftAmount = 0) {
    tape.lift = makeSmoother(liftAmount)
    snapToSlot(tape)
    applyTapeTransform(tape)
}

function putAllTapesBack() {
    state.loadedCassette = null
    cassettes.forEach((tape) => placeOnShelf(tape))
}

function stopAllTapes() {
    cassettes.forEach((tape) => stop(tape.audio))
}

function insertCassette(tape, { restart = true } = {}) {
    const pose = tape.def.inserted || cassetteSettings.defaultInsertedPose
    state.loadedCassette = tape
    if (restart) {   // (restart is false when re-applying the pose after a live config update)
        tape.audio.play()
        sfx.tapeIn.play()
        stop(sfx.tapeOut)
        setCameraView('cassetteInserted')
        placeBackButton()
    }
    tape.object?.position.set(pose.position[0], pose.position[1] + CABINET_RISE_LOCAL, pose.position[2])   // (the console moved up with the taller cabinet)
    tape.object?.rotation.set(...pose.rotation)
}

function ejectCassette() {
    putAllTapesBack()
    stopAllTapes()
    sfx.tapeOut.play()
    setCameraView('cabinet')
    placeBackButton()
}

function pressPlay() {
    sfx.buttonUp.play()
    cassettes.forEach((tape) => { if (tape.audio.currentTime > 0) tape.audio.play() })
}

function pressPause() {
    sfx.buttonUp.play()
    cassettes.forEach((tape) => tape.audio.pause())
}

function applyVolume() {
    cassettes.forEach((tape) => { tape.audio.volume = state.volume })
    sfx.buttonUp.volume = state.volume
    sfx.buttonDown.volume = state.volume
}

function pressVolumeUp() {
    if (volumeKnob && volumeKnob.position.z < 0.6) volumeKnob.position.z += 0.15
    if (state.volume < VOLUME_MAX_BEFORE_STEP) {
        state.volume += VOLUME_STEP
        applyVolume()
        sfx.buttonUp.currentTime = 0
        sfx.buttonUp.play()
    }
}

function pressVolumeDown() {
    if (volumeKnob && volumeKnob.position.z > -0.6) volumeKnob.position.z -= 0.15
    if (state.volume > VOLUME_MIN_BEFORE_STEP) {
        state.volume -= VOLUME_STEP
        applyVolume()
        sfx.buttonDown.currentTime = 0
        sfx.buttonDown.play()
    }
}

function openCabinet() {
    state.cabinetOpen = true
    // A tape is still in the player: don't eject it. Show the close-up of the console first.
    const keepTape = Boolean(state.loadedCassette)
    if (!keepTape) {
        putAllTapesBack()
        stopAllTapes()
        sfx.tapeOut.play()
    }
    if (cabinetBackButton) cabinetBackButton.visible = true
    setCameraView(keepTape ? 'cassetteInserted' : 'cabinet')
    cabinetBox.position.set(...CABINET_BACK_BUTTON_AT)    // now acts as the back button
    // (the click-box is the tall cabinet-sized one, shrunk to the button: see sizeBackButton)
    placeBackButton()
}

// The "back" button (the red text + its click-box). In the console close-up (a tape is in the
// player) it is moved so it sits in the middle of the window; otherwise it stays where the model has it.
const backButtonHome = { mesh: null, scale: null, box: new THREE.Vector3(...CABINET_BACK_BUTTON_AT) }
const BACK_BUTTON_CLOSEUP_X = -0.05   // where the button sits across the window in the console close-up: 0 = exact middle, negative = further left
const backCenterCamera = new THREE.PerspectiveCamera()
const _backPoint = new THREE.Vector3()

const BACK_BOX_CLOSEUP_DOWN = 0.19   // the click-box sat too high over the text in the close-up: moved down by this much of the window (0.19 = ~10% of its height)

function centredInCloseUp(worldPoint, down = 0) {
    const view = CAMERA_VIEWS.cassetteInserted
    backCenterCamera.position.set(...view.position)
    backCenterCamera.rotation.set(...view.rotation)
    backCenterCamera.fov = view.fov
    backCenterCamera.aspect = camera.aspect
    backCenterCamera.updateProjectionMatrix()
    backCenterCamera.updateMatrixWorld(true)
    _backPoint.copy(worldPoint).project(backCenterCamera)
    _backPoint.x = BACK_BUTTON_CLOSEUP_X              // same distance, middle of the window
    _backPoint.y -= down
    return _backPoint.unproject(backCenterCamera).clone()
}

// text + click-box of the back button, sized for the shelf view or the console close-up
function sizeBackButton(closeUp) {
    const size = closeUp ? BACK_BUTTON_SIZE_CLOSEUP : BACK_BUTTON_SIZE
    if (backButtonHome.scale) cabinetBackButton.scale.copy(backButtonHome.scale).multiplyScalar(size)
    cabinetBox.scale.set(0.07 * size / 0.7, 0.07 * size / (0.65 + CABINET_RISE_WORLD), 0.2)
}

function placeBackButton() {
    if (!cabinetBackButton || !state.cabinetOpen) return
    sizeBackButton(Boolean(state.loadedCassette))
    const parent = cabinetBackButton.parent
    if (!backButtonHome.mesh) backButtonHome.mesh = cabinetBackButton.position.clone()
    const closeUp = Boolean(state.loadedCassette)
    cabinetBox.position.copy(closeUp ? centredInCloseUp(backButtonHome.box, BACK_BOX_CLOSEUP_DOWN) : backButtonHome.box)
    if (closeUp) {
        parent.updateWorldMatrix(true, false)
        cabinetBackButton.position.copy(parent.worldToLocal(centredInCloseUp(parent.localToWorld(backButtonHome.mesh.clone()))))
    } else {
        cabinetBackButton.position.copy(backButtonHome.mesh)
    }
}
window.addEventListener('resize', placeBackButton)

function closeCabinet() {
    state.cabinetOpen = false
    closeTapePanel()
    if (cabinetBackButton) {
        cabinetBackButton.visible = false
        if (backButtonHome.mesh) cabinetBackButton.position.copy(backButtonHome.mesh)
    }
    cabinetBox.position.set(...CABINET_BOX_CLOSED)
    cabinetBox.scale.set(1, 1, 1)
    setCameraView('room')
    // (a tape that is playing keeps playing)
}

// =====================================================================
// 8b. CUSTOM CASSETTES  (the 3D "+" button in the cabinet)
//     The visitor picks a song + a cover image; both are stored in the
//     browser's IndexedDB (never uploaded anywhere) and come back as a
//     tape in the top compartment on every visit.
// =====================================================================
const MAX_USER_TAPES = Math.min(TAPE_LIMIT - CASSETTES.length, 1 + (1 + CABINET_EXTRA_SHELVES) * USER_ROW_SIZE)   // custom tapes: whatever is left of the 35 (the shelf spots: 1 bottom right + 7 per shelf from the top compartment up)
const USER_TAPE_MAX_AUDIO_MB = 40
const TOP_ROW_LIFT_LOCAL = 0.61          // how far the top compartment is above the middle shelf (cabinet units)
const TOP_ROW_LIFT_WORLD = 0.183         // the same, for the click-boxes (room units)
const USER_TAPE_TEMPLATE = 'gtagCart'    // existing cabinet tape that custom tapes are copied from
const GRAY_SHELL_COLOR = '#808080'   // every custom tape is a gray tape with the visitor's cover on the front

// Where custom tape number i sits: the middle-shelf positions (cassettes.js entries 2-7)
// moved up one level. Entry 1 is left free for the + button.
// The empty spot at the right end of the bottom shelf (one step past the last tape, same pose): the first custom tape goes here.
const BOTTOM_RIGHT_SPOT = {
    shelf:  { position: [-0.68, -0.705, 0.69], rotation: [0, -1.2, 3.14] },
    button: { position: [2.1, 0.16, -0.325],   rotation: [0, -0.2, 0] },
}

function withUserTapeSlot(def, i, baseDefs) {
    if (i === 0) return { ...def, shelf: BOTTOM_RIGHT_SPOT.shelf, button: BOTTOM_RIGHT_SPOT.button }
    i -= 1   // (the rest fill the top compartment and the new shelves)
    const row = baseDefs.slice(0, USER_ROW_SIZE)
    // custom tapes fill the top compartment first, then each new shelf above it (7 per shelf)
    const shelf = Math.floor(i / USER_ROW_SIZE)      // 0 = top compartment, 1.. = the extra shelves
    const column = i % USER_ROW_SIZE
    const src = row[Math.min(column, row.length - 1)]
    const [sx, sy, sz] = src.shelf.position
    const [bx, by, bz] = src.button.position
    const liftLocal = TOP_ROW_LIFT_LOCAL + shelf * CABINET_SHELF_PITCH
    const liftWorld = TOP_ROW_LIFT_WORLD + shelf * CABINET_SHELF_PITCH * CABINET_SCALE
    return {
        ...def,
        shelf:  { position: [sx, sy + liftLocal, sz], rotation: [src.shelf.rotation[0], src.shelf.rotation[1], 3.14] },
        button: { position: [bx, by + liftWorld, bz], rotation: src.button.rotation },
    }
}

// ---- storage (IndexedDB) ----
const TAPE_DB_NAME = 'glasshead.userTapes'

function openTapeDb() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(TAPE_DB_NAME, 1)
        request.onupgradeneeded = () => request.result.createObjectStore('tapes', { keyPath: 'id' })
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

async function tapeDb(mode, action) {
    const db = await openTapeDb()
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('tapes', mode)
        const request = action(transaction.objectStore('tapes'))
        transaction.oncomplete = () => { db.close(); resolve(request.result) }
        transaction.onerror = () => { db.close(); reject(transaction.error) }
        transaction.onabort = () => { db.close(); reject(transaction.error) }
    })
}

const savedTapes = () => tapeDb('readonly', (store) => store.getAll())
const saveTape   = (record) => tapeDb('readwrite', (store) => store.put(record))
const deleteTape = (id) => tapeDb('readwrite', (store) => store.delete(id))

// ---- cover image -> square 512 jpeg (stored) / 256 texture (shown) ----
async function squareImageBlob(file, size = 512) {
    const bitmap = await createImageBitmap(file)
    const side = Math.min(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
}

async function coverTexture(blob) {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    canvas.getContext('2d').drawImage(bitmap, 0, 0, 256, 256)
    const texture = new THREE.CanvasTexture(canvas)
    texture.flipY = false                   // same as the textures inside the gltf
    texture.encoding = THREE.sRGBEncoding
    return texture
}

// ---- cassettes that ship with the site (made in dev mode, listed in public/userTapes.json) ----
async function loadPublishedTapes() {
    let list = []
    try {
        const response = await fetch('./userTapes.json?v=' + Date.now(), { cache: 'no-store' })
        if (response.ok) list = await response.json()
    } catch (e) { /* no list: no shipped tapes */ }
    const defs = []
    for (const rec of Array.isArray(list) ? list : []) {
        try {
            const version = '?v=' + (rec.updatedAt || rec.createdAt || 0)   // (so an edited song / cover is not served from the browser's cache)
            const cover = await (await fetch('./' + rec.image + version)).blob()
            defs.push({
                name: 'shop:' + rec.id,
                model: 'userTape-shop-' + rec.id,
                title: rec.title,
                audioUrl: './' + rec.audio + version,
                custom: { id: rec.id, texture: await coverTexture(cover), published: true, color: rec.color },
            })
        } catch (e) { console.warn('[custom tapes] skipped a shipped tape that would not load', rec && rec.id, e) }
    }
    return defs
}

// ---- turning saved records into tapes ----
async function recordToDef(record) {
    return {
        name: 'user:' + record.id,
        model: 'userTape-' + record.id,
        title: record.title,
        audioUrl: URL.createObjectURL(record.audio),
        custom: { id: record.id, texture: await coverTexture(record.image), color: record.color },
    }
}

// Paints a custom tape: the shell in its colour (gray unless the visitor picked one) and the front picture = the cover.
function paintCustomTape(object, def) {
    object.traverse((part) => {
        if (!part.isMesh) return
        if (part.material.name.startsWith('coverart')) {
            if (part.material.map !== def.custom.texture) { part.material.map = def.custom.texture; part.material.needsUpdate = true }
        } else {
            part.material.color.set(def.custom.color || GRAY_SHELL_COLOR)
        }
    })
}

// Copies an existing cabinet tape, makes the shell gray and swaps the front picture for the visitor's cover.
function makeCustomTapeObject(def) {
    const template = cabinet.getObjectByName(USER_TAPE_TEMPLATE)
    if (!template) return null
    const copy = template.clone(true)
    copy.name = def.model
    copy.traverse((part) => { if (part.isMesh) part.material = part.material.clone() })   // (the clone shares materials with the original otherwise)
    paintCustomTape(copy, def)
    template.parent.add(copy)   // same parent as the other tapes, so the same coordinates work
    return copy
}

// ---- the "custom" cheat word ----
// Adding your own tapes is off on the live site. Typing  custom  anywhere on the page switches it on (the + appears next to the
// cabinet and the tapes you add stay in YOUR browser only); typing it again switches it off. Dev mode always has it.
const CUSTOM_CHEAT_WORD = 'custom'
const CUSTOM_FLAG_KEY = 'glasshead.customTapesOn'
let customUnlocked = false
try { customUnlocked = localStorage.getItem(CUSTOM_FLAG_KEY) === '1' } catch (e) { /* storage blocked: the cheat lasts until the page is closed */ }
const customAllowed = () => devMode || customUnlocked

async function reloadUserTapes() {
    await devModeReady   // (visitors cannot add tapes: on the live site only the tapes that ship with the site are used)
    let records = []
    try { if (customAllowed()) records = await savedTapes() } catch (e) { console.warn('[custom tapes] could not read saved tapes', e) }
    records.sort((a, b) => a.createdAt - b.createdAt)
    userTapes.defs.forEach((def) => { if (String(def.audioUrl).startsWith('blob:')) URL.revokeObjectURL(def.audioUrl) })
    const defs = await loadPublishedTapes()                 // the ones that come with the site come first
    for (const record of records) {
        if (defs.length >= MAX_USER_TAPES) break
        try { defs.push(await recordToDef(record)) } catch (e) { console.warn('[custom tapes] skipped a broken tape', e) }
    }
    userTapes.defs = defs.slice(0, MAX_USER_TAPES)
    syncCassettes(baseCassetteDefs)
    refreshTapePanelList()
}

// ---- the "add a cassette" window ----
// A real HTML window that is pinned to a point IN the 3D room: it follows the camera
// (and the hover zoom) like an object would. Drag the title bar to move it, drag the
// corner to resize it, click X to close it.
let tapePanel = null                 // the window's root element
const tapeEdit = { def: null }   // the tape being edited (null = the window adds a new one)
const _tapeHsl = { h: 0, s: 0, l: 0 }
const tapeWindow = {
    open: false,
    position: new THREE.Vector3(),   // where it hangs in the room
    refWorldPerPixel: 0.001,         // room units per screen pixel when it opened (so it keeps its size)
    pointerInside: false,
}

const TAPE_WINDOW_START = { x: 0.16, y: 0.64, depth: 1.5 }   // where it first appears: screen position (0-1) in the cabinet view + distance
const TAPE_WINDOW_SIZE = { width: 258, height: 690, minWidth: 210, minHeight: 150 }

// World point that is shown at a screen position when the camera is in the cabinet view.
function tapeWindowStartPoint() {
    const view = CAMERA_VIEWS.cabinet
    const helper = new THREE.PerspectiveCamera(view.fov, window.innerWidth / window.innerHeight, 0.1, 100)
    helper.position.set(...view.position)
    helper.rotation.set(...view.rotation)
    helper.updateMatrixWorld(true)
    const ray = new THREE.Vector3(TAPE_WINDOW_START.x * 2 - 1, -(TAPE_WINDOW_START.y * 2 - 1), 0.5).unproject(helper)
    ray.sub(helper.position).normalize()
    return { point: helper.position.clone().addScaledVector(ray, TAPE_WINDOW_START.depth), camera: helper }
}

const cameraRight = new THREE.Vector3()
const cameraUp = new THREE.Vector3()

// pixels on screen -> distance in the room, at the window's depth
function worldPerPixel() {
    const distance = camera.position.distanceTo(tapeWindow.position)
    return 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / window.innerHeight
}

function startWindowDrag(event, mode) {
    event.preventDefault()
    const startX = event.clientX
    const startY = event.clientY
    const el = tapePanel
    const startWidth = el.offsetWidth
    const startHeight = el.offsetHeight
    const startPosition = tapeWindow.position.clone()
    const screenPerLayout = el.getBoundingClientRect().width / el.offsetWidth   // (the window is shrunk/grown by perspective)
    camera.matrixWorld.extractBasis(cameraRight, cameraUp, new THREE.Vector3())

    const onMove = (move) => {
        move.stopPropagation()   // the room must not react to the mouse while the window is being moved
        const dx = move.clientX - startX
        const dy = move.clientY - startY
        if (mode === 'move') {
            const k = worldPerPixel()
            tapeWindow.position.copy(startPosition).addScaledVector(cameraRight, dx * k).addScaledVector(cameraUp, -dy * k)
        } else {
            el.style.width = Math.max(TAPE_WINDOW_SIZE.minWidth, startWidth + dx / screenPerLayout) + 'px'
            el.style.height = Math.max(TAPE_WINDOW_SIZE.minHeight, startHeight + dy / screenPerLayout) + 'px'
        }
    }
    const onUp = (up) => {
        up.stopPropagation()
        suppressClickUntil = performance.now() + 200   // letting go over the room must not count as a click on it
        window.removeEventListener('mousemove', onMove, true)
        window.removeEventListener('mouseup', onUp, true)
    }
    window.addEventListener('mousemove', onMove, true)
    window.addEventListener('mouseup', onUp, true)
}

// minimise / maximise do nothing but throw an error.
// The sound is decoded ahead of time (Web Audio) so it starts the instant you click.
const CRITICAL_ERROR_VOLUME = 0.5
const criticalError = { context: null, buffer: null, fallback: makeSound('xp-critical-error.mp3') }
criticalError.fallback.volume = CRITICAL_ERROR_VOLUME

setTimeout(async () => {
    try {
        criticalError.context = new (window.AudioContext || window.webkitAudioContext)()
        const response = await fetch('./audio/xp-critical-error.mp3')
        criticalError.buffer = await criticalError.context.decodeAudioData(await response.arrayBuffer())
    } catch (e) { /* the plain audio element below is used instead */ }
}, 1500)

function playCriticalError() {
    const { context, buffer } = criticalError
    if (context && buffer) {
        if (context.state === 'suspended') context.resume()
        const source = context.createBufferSource()
        const gain = context.createGain()
        gain.gain.value = CRITICAL_ERROR_VOLUME
        source.buffer = buffer
        source.connect(gain).connect(context.destination)
        source.start()
        return
    }
    criticalError.fallback.currentTime = 0
    criticalError.fallback.play().catch(() => {})
}

function buildTapePanel() {
    const style = document.createElement('style')
    style.textContent = `
      #tapePanel{position:fixed;left:0;top:0;z-index:60;transform-origin:0 0;display:flex;visibility:hidden;flex-direction:column;align-items:stretch;justify-content:flex-start;
        width:${TAPE_WINDOW_SIZE.width}px;height:${TAPE_WINDOW_SIZE.height}px;box-sizing:border-box;padding:2px;background:#c0c0c0;color:#000;
        font:11px Tahoma,"MS Sans Serif",Arial,sans-serif;text-align:left;cursor:default;overflow:hidden;user-select:none;
        border:2px solid;border-color:#dfdfdf #404040 #404040 #dfdfdf;box-shadow:inset 1px 1px #fff,inset -1px -1px #808080,2px 2px 0 rgba(0,0,0,.5);
        animation:tpTear 7s steps(1) infinite}
      #tapePanel *{all:revert;font:11px Tahoma,"MS Sans Serif",Arial,sans-serif;color:#000;box-sizing:border-box}
      #tapePanel .tpBar{display:flex;align-items:center;justify-content:space-between;flex:none;height:18px;padding:2px 2px 2px 4px;cursor:move;
        background:linear-gradient(90deg,#000080,#1084d0);position:relative;overflow:hidden}
      #tapePanel .tpTitle{display:block;color:#fff;font-weight:bold;pointer-events:none;white-space:nowrap;animation:tpTitle 3.3s steps(1) infinite}
      #tapePanel .tpBtns{display:flex;gap:2px;flex:none}
      #tapePanel .tpBtn{display:block;width:16px;height:14px;padding:0;background:#c0c0c0;font:bold 10px/10px Arial,sans-serif;text-align:center;
        border:1px solid;border-color:#fff #404040 #404040 #fff;box-shadow:inset -1px -1px #808080;cursor:default}
      #tapePanel .tpBtn:active{border-color:#404040 #fff #fff #404040;box-shadow:inset 1px 1px #808080}
      #tapePanel .tpBody{display:block;flex:1;overflow:auto;padding:8px 6px 6px;position:relative}
      #tapePanel .tpRow{display:flex;align-items:center;gap:4px;margin-bottom:5px}
      #tapePanel .tpRow label{display:block;width:38px;flex:none}
      #tapePanel input[type=text],#tapePanel input[type=file]{display:block;flex:1;min-width:0;height:20px;padding:1px 3px;background:#fff;
        border:2px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px #404040}
      #tapePanel input[type=file]{padding:0;background:#c0c0c0;border:none;box-shadow:none;overflow:hidden}
      #tapePanel input[type=file]::file-selector-button{height:20px;margin-right:4px;padding:0 6px;background:#c0c0c0;border:1px solid;border-color:#fff #404040 #404040 #fff;box-shadow:inset -1px -1px #808080;font:11px Tahoma,Arial,sans-serif;color:#000}
      #tapePanel .tpRow input[type=range]{display:block;flex:1;min-width:0;height:14px;margin:0}
      #tapePanel .tpSwatch{display:block;flex:1;height:16px;border:2px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px #404040}
      #tapePanel .tpMini{display:block;flex:none;height:18px;padding:0 6px;background:#c0c0c0;border:1px solid;border-color:#fff #404040 #404040 #fff;box-shadow:inset -1px -1px #808080;cursor:default}
      #tapePanel .tpAdd{display:block;margin:8px auto 0;min-width:84px;height:22px;padding:0 10px;background:#c0c0c0;
        border:1px solid;border-color:#fff #404040 #404040 #fff;box-shadow:inset -1px -1px #808080,0 0 0 1px #000;cursor:default}
      #tapePanel .tpAdd:active{border-color:#404040 #fff #fff #404040;box-shadow:inset 1px 1px #808080,0 0 0 1px #000}
      #tapePanel .tpAdd:disabled{color:#808080;text-shadow:1px 1px #fff}
      #tapePanel .tpMsg{display:block;min-height:13px;margin-top:5px;color:#a00000}
      #tapePanel .tpNote{display:block;margin-top:6px;padding:3px 4px;color:#000080;background:#ffffe1;border:1px solid #808080;font-size:10px;line-height:1.3}
      #tapePanel .tpList{display:block;margin-top:6px;padding:3px;background:#fff;border:2px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px #404040}
      #tapePanel .tpItem{display:flex;align-items:center;gap:6px;margin:1px 0}
      #tapePanel .tpItem span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      #tapePanel .tpItem button{flex:none;height:16px;padding:0 5px;background:#c0c0c0;border:1px solid;border-color:#fff #404040 #404040 #fff;box-shadow:inset -1px -1px #808080;cursor:default}
      #tapePanel .tpGrip{position:absolute;right:1px;bottom:1px;width:14px;height:14px;cursor:nwse-resize;
        background:linear-gradient(135deg,transparent 55%,#808080 55%,#808080 62%,transparent 62%,transparent 72%,#808080 72%,#808080 79%,transparent 79%,transparent 88%,#808080 88%)}
      /* corruption: scanlines, a torn slice, flickering title, dead pixels */
      #tapePanel::after{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(0,0,0,.07) 0 1px,transparent 1px 3px);mix-blend-mode:multiply}
      #tapePanel .tpBody::before{content:"";position:absolute;right:6px;top:3px;width:34px;height:5px;pointer-events:none;
        background:repeating-linear-gradient(90deg,#f0f 0 2px,#0ff 2px 4px,#000 4px 5px,#ff0 5px 8px)}
      @keyframes tpTitle{0%,86%,100%{transform:none;color:#fff}88%{transform:translateX(2px);color:#f0f}90%{transform:translateX(-3px);color:#0ff}92%{transform:none;color:#fff}}
      @keyframes tpTear{0%,93%,100%{clip-path:none;filter:none}94%{clip-path:polygon(0 0,100% 0,100% 38%,96% 38%,96% 46%,100% 46%,100% 100%,0 100%,0 62%,4% 62%,4% 54%,0 54%);filter:hue-rotate(40deg)}
        95%{clip-path:none;filter:invert(1)}96%{clip-path:none;filter:none}}
    `
    document.head.appendChild(style)

    tapePanel = document.createElement('div')
    tapePanel.id = 'tapePanel'
    tapePanel.innerHTML = `
      <div class="tpBar"><span class="tpTitle" id="tapeTitle">Cassette.exe</span>
        <span class="tpBtns"><span class="tpBtn" id="tapeMin">_</span><span class="tpBtn" id="tapeMax">&#9633;</span><button class="tpBtn" id="tapeX" title="Close">x</button></span></div>
      <div class="tpBody">
        <div class="tpRow"><label>Song:</label><input type="file" id="tapeAudio" accept="audio/*"></div>
        <div class="tpRow"><label>Cover:</label><input type="file" id="tapeImage" accept="image/*"></div>
        <div class="tpRow"><label>Name:</label><input type="text" id="tapeName" maxlength="40"></div>
        <div class="tpRow"><label>Color:</label><span class="tpSwatch" id="tapeSwatch"></span><button class="tpMini" id="tapeGray" title="Back to the gray shell">Gray</button></div>
        <div class="tpRow"><label>Hue</label><input type="range" id="tapeHue" min="0" max="360" value="0"></div>
        <div class="tpRow"><label>Sat</label><input type="range" id="tapeSat" min="0" max="100" value="0"></div>
        <div class="tpRow"><label>Light</label><input type="range" id="tapeLight" min="0" max="100" value="50"></div>
        <button class="tpAdd" id="tapeAdd">Add</button>
        <button class="tpAdd" id="tapeCancel" style="display:none;margin-top:4px">Cancel edit</button>
        <div class="tpMsg" id="tapeMsg"></div>
        <div class="tpNote" id="tapeDevNote" style="display:none">DEV MODE: cassettes you add are saved into the build and only dev mode can remove them.</div>
        <div class="tpList" id="tapeList"></div>
      </div>
      <div class="tpGrip" id="tapeGrip"></div>`
    document.body.appendChild(tapePanel)

    // the title now and then glitches into garbage for a moment
    const title = tapePanel.querySelector('#tapeTitle')
    const junk = '#@%&?!*/\\\u2591\u2592\u2593'
    setInterval(() => {
        if (!tapeWindow.open || Math.random() > 0.35) return
        title.textContent = [...'Cassette.exe'].map((ch) => (Math.random() < 0.3 ? junk[Math.floor(Math.random() * junk.length)] : ch)).join('')
        setTimeout(() => { title.textContent = 'Cassette.exe' }, 110)
    }, 1700)

    // nothing done in the window may reach the 3D scene (clicks, keys like "," ...)
    for (const type of ['click', 'mousedown', 'mouseup', 'mousemove', 'wheel', 'keydown', 'keyup', 'contextmenu']) {
        tapePanel.addEventListener(type, (event) => event.stopPropagation())
    }
    tapePanel.addEventListener('mouseenter', () => { tapeWindow.pointerInside = true })
    tapePanel.addEventListener('mouseleave', () => { tapeWindow.pointerInside = false })

    tapePanel.querySelector('.tpBar').addEventListener('mousedown', (event) => { if (!event.target.closest('.tpBtn')) startWindowDrag(event, 'move') })
    for (const id of ['#tapeMin', '#tapeMax']) tapePanel.querySelector(id).addEventListener('click', playCriticalError)
    tapePanel.querySelector('#tapeGrip').addEventListener('mousedown', (event) => startWindowDrag(event, 'resize'))
    tapePanel.querySelector('#tapeX').addEventListener('click', closeTapePanel)
    tapePanel.querySelector('#tapeAdd').addEventListener('click', submitTapePanel)
    tapePanel.querySelector('#tapeCancel').addEventListener('click', stopTapeEdit)
    for (const id of ['#tapeHue', '#tapeSat', '#tapeLight']) tapePanel.querySelector(id).addEventListener('input', onTapeColorInput)
    tapePanel.querySelector('#tapeGray').addEventListener('click', () => { setTapeColorSliders(GRAY_SHELL_COLOR); onTapeColorInput() })
    setTapeColorSliders(GRAY_SHELL_COLOR)
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && tapeWindow.open) closeTapePanel() })
}

function tapePanelMessage(text) { tapePanel.querySelector('#tapeMsg').textContent = text || '' }

// ---- the tape colour sliders (hue / saturation / lightness) and editing a tape that already exists ----

// the cabinet tape that belongs to the tape being edited (the shelf copies the definition, so match by id)
function tapeEditTape(def = tapeEdit.def) {
    return def && cassettes.find((t) => t.def.custom && t.def.custom.id === def.custom.id)
}

function tapeColorFromSliders() {
    const q = (id) => Number(tapePanel.querySelector(id).value)
    return '#' + new THREE.Color().setHSL(q('#tapeHue') / 360, q('#tapeSat') / 100, q('#tapeLight') / 100).getHexString()
}
function setTapeColorSliders(hex) {
    new THREE.Color(hex || GRAY_SHELL_COLOR).getHSL(_tapeHsl)
    tapePanel.querySelector('#tapeHue').value = Math.round(_tapeHsl.h * 360)
    tapePanel.querySelector('#tapeSat').value = Math.round(_tapeHsl.s * 100)
    tapePanel.querySelector('#tapeLight').value = Math.round(_tapeHsl.l * 100)
    tapePanel.querySelector('#tapeSwatch').style.background = '#' + new THREE.Color(hex || GRAY_SHELL_COLOR).getHexString()
}
function onTapeColorInput() {
    const hex = tapeColorFromSliders()
    tapePanel.querySelector('#tapeSwatch').style.background = hex
    // editing an existing tape: you see the colour change on the tape itself while you drag
    const tape = tapeEdit.def && tapeEditTape()
    if (tape && tape.object) tape.object.traverse((part) => { if (part.isMesh && !part.material.name.startsWith('coverart')) part.material.color.set(hex) })
}
function startTapeEdit(def) {
    tapeEdit.def = def
    tapePanel.querySelector('#tapeName').value = def.title
    tapePanel.querySelector('#tapeAudio').value = ''
    tapePanel.querySelector('#tapeImage').value = ''
    setTapeColorSliders(def.custom.color)
    tapePanel.querySelector('#tapeAdd').textContent = 'Save'
    tapePanel.querySelector('#tapeCancel').style.display = 'block'
    tapePanelMessage('Editing "' + def.title + '". Leave Song / Cover empty to keep them.')
}
function stopTapeEdit() {
    const def = tapeEdit.def
    tapeEdit.def = null
    if (!tapePanel) return
    // undo the live colour preview if it was not saved
    const tape = def && tapeEditTape(def)
    if (tape && tape.object) paintCustomTape(tape.object, tape.def)
    tapePanel.querySelector('#tapeName').value = ''
    tapePanel.querySelector('#tapeAudio').value = ''
    tapePanel.querySelector('#tapeImage').value = ''
    setTapeColorSliders(GRAY_SHELL_COLOR)
    tapePanel.querySelector('#tapeAdd').textContent = 'Add'
    tapePanel.querySelector('#tapeCancel').style.display = 'none'
    tapePanelMessage('')
}

function refreshTapePanelList() {
    if (!tapePanel) return
    const list = tapePanel.querySelector('#tapeList')
    list.innerHTML = ''
    // on the live site the tapes the dev added stay out of this list (they still play in the room)
    const shownDefs = userTapes.defs.filter((d) => devMode || !d.custom.published)
    const shippedCount = userTapes.defs.length - userTapes.defs.filter((d) => !d.custom.published).length
    list.style.display = shownDefs.length ? 'block' : 'none'
    const note = tapePanel.querySelector('#tapeDevNote')
    if (note) note.style.display = devMode ? 'block' : 'none'
    if (!shownDefs.length) return
    const title = document.createElement('div')
    title.textContent = devMode ? `Tapes ${userTapes.defs.length}/${MAX_USER_TAPES}` : `Tapes ${shownDefs.length}/${Math.max(0, MAX_USER_TAPES - shippedCount)}`
    title.style.cssText = 'color:#808080'
    list.appendChild(title)
    for (const def of shownDefs) {
        const item = document.createElement('div')
        item.className = 'tpItem'
        const name = document.createElement('span')
        name.textContent = def.title
        const shipped = !!def.custom.published
        if (shipped && !devMode) {
            // a cassette that comes with the site: it stays (only dev mode can remove it)
            name.textContent = def.title + '  \u2022'
            name.title = 'comes with the site'
            item.append(name)
            list.appendChild(item)
            continue
        }
        const remove = document.createElement('button')
        remove.textContent = 'Del'
        let armed = 0
        remove.addEventListener('click', async () => {
            if (shipped) {
                // removing a shipped cassette deletes it from the project: ask twice
                if (!armed) { armed = setTimeout(() => { armed = 0; remove.textContent = 'Del' }, 3000); remove.textContent = 'Sure?'; return }
                clearTimeout(armed)
            }
            if (state.loadedCassette?.def === def) ejectCassette()
            if (tapeEdit.def === def) stopTapeEdit()
            if (shipped) {
                try { await fetch('/__dev/tape-remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: def.custom.id }) }) }
                catch (e) { return tapePanelMessage('Could not remove it from the project.') }
            } else {
                await deleteTape(def.custom.id)
            }
            await reloadUserTapes()
        })
        const edit = document.createElement('button')
        edit.textContent = 'Edit'
        edit.addEventListener('click', () => startTapeEdit(def))
        item.append(name, edit, remove)
        list.appendChild(item)
    }
}

function openTapePanel() {
    if (!tapePanel) buildTapePanel()
    tapePanelMessage('')
    refreshTapePanelList()
    if (!tapeWindow.open) {
        // appear to the left of the cabinet, facing the camera
        const { point, camera: helper } = tapeWindowStartPoint()
        tapeWindow.position.copy(point)
        tapeWindow.refWorldPerPixel = 2 * TAPE_WINDOW_START.depth * Math.tan(THREE.MathUtils.degToRad(helper.fov / 2)) / window.innerHeight
        tapePanel.style.width = TAPE_WINDOW_SIZE.width + 'px'
        tapePanel.style.height = TAPE_WINDOW_SIZE.height + 'px'
    }
    tapeWindow.open = true
    updateTapeWindow()
    tapePanel.style.visibility = 'visible'
}

// Every frame: put the window on screen where its room point is, sized like an object at that distance.
const tapeWindowScreen = new THREE.Vector3()
function updateTapeWindow() {
    if (!tapeWindow.open) return
    tapeWindowScreen.copy(tapeWindow.position).project(camera)
    const x = (tapeWindowScreen.x * 0.5 + 0.5) * window.innerWidth
    const y = (-tapeWindowScreen.y * 0.5 + 0.5) * window.innerHeight
    const size = tapeWindow.refWorldPerPixel / worldPerPixel()
    tapePanel.style.transform = `translate(${x}px, ${y}px) scale(${size}) translate(-50%, -50%)`
}

function closeTapePanel() {
    if (tapePanel && tapeEdit.def) stopTapeEdit()
    if (tapePanel) tapePanel.style.visibility = 'hidden'
    tapeWindow.open = false
    tapeWindow.pointerInside = false
}

async function saveTapeEdit() {
    const def = tapeEdit.def, id = def.custom.id
    const audioFile = tapePanel.querySelector('#tapeAudio').files[0]
    const imageFile = tapePanel.querySelector('#tapeImage').files[0]
    const addButton = tapePanel.querySelector('#tapeAdd')
    if (audioFile && !audioFile.type.startsWith('audio/')) return tapePanelMessage('That song file is not an audio file.')
    if (audioFile && audioFile.size > USER_TAPE_MAX_AUDIO_MB * 1024 * 1024) return tapePanelMessage(`The song is too big (max ${USER_TAPE_MAX_AUDIO_MB} MB).`)
    addButton.disabled = true
    tapePanelMessage('Saving...')
    try {
        const title = tapePanel.querySelector('#tapeName').value.trim() || def.title
        const color = tapeColorFromSliders()
        const image = imageFile ? await squareImageBlob(imageFile) : null
        if (def.custom.published) {
            // a tape that ships with the site (dev mode): change it inside the project
            const sent = async (url, body) => {
                const response = await fetch(url, { method: 'POST', body })
                if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || response.status)
                return response.json()
            }
            const change = { id, title, color }
            if (audioFile) {
                const ext = ((audioFile.name.match(/\.([a-z0-9]+)$/i) || [])[1] || 'mp3').toLowerCase()
                change.audio = (await sent(`/__dev/upload?kind=audio&ext=${ext}&id=${id}`, audioFile)).path
            }
            if (image) change.image = (await sent(`/__dev/upload?kind=image&ext=jpg&id=${id}`, image)).path
            await sent('/__dev/tape-update', JSON.stringify(change))
        } else {
            const record = await tapeDb('readonly', (store) => store.get(id))
            Object.assign(record, { title, color })
            if (audioFile) record.audio = audioFile
            if (image) record.image = image
            await saveTape(record)
        }
        tapeEdit.def = null   // (saved: keep the new look, do not undo the preview)
        await reloadUserTapes()
        stopTapeEdit()
        closeTapePanel()
    } catch (error) {
        console.warn('[custom tapes] edit failed', error)
        tapePanelMessage('Could not save the changes: ' + (error && error.message || error))
    }
    addButton.disabled = false
}

async function submitTapePanel() {
    if (tapeEdit.def) return saveTapeEdit()
    const audioFile = tapePanel.querySelector('#tapeAudio').files[0]
    const imageFile = tapePanel.querySelector('#tapeImage').files[0]
    const addButton = tapePanel.querySelector('#tapeAdd')
    if (userTapes.defs.length >= MAX_USER_TAPES) return tapePanelMessage(`The shelf is full (${MAX_USER_TAPES} cassettes). Delete one first.`)
    if (!audioFile) return tapePanelMessage('Pick a song first.')
    if (!audioFile.type.startsWith('audio/')) return tapePanelMessage('That song file is not an audio file.')
    if (audioFile.size > USER_TAPE_MAX_AUDIO_MB * 1024 * 1024) return tapePanelMessage(`The song is too big (max ${USER_TAPE_MAX_AUDIO_MB} MB).`)
    if (!imageFile) return tapePanelMessage('Pick a cover image.')

    addButton.disabled = true
    tapePanelMessage('Saving...')
    try {
        const image = await squareImageBlob(imageFile)
        const typedName = tapePanel.querySelector('#tapeName').value.trim()
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
        const title = typedName || audioFile.name.replace(/\.[^.]+$/, '')
        if (devMode) {
            // dev mode: the cassette is written into the project (public/audio/userTapes + public/userTapes.json) so it ships with the build
            const ext = ((audioFile.name.match(/\.([a-z0-9]+)$/i) || [])[1] || 'mp3').toLowerCase()
            const sent = async (url, body) => {
                const response = await fetch(url, { method: 'POST', body })
                if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || response.status)
                return response.json()
            }
            const audioSaved = await sent(`/__dev/upload?kind=audio&ext=${ext}&id=${id}`, audioFile)
            const imageSaved = await sent(`/__dev/upload?kind=image&ext=jpg&id=${id}`, image)
            await sent('/__dev/tape-add', JSON.stringify({ id, title, audio: audioSaved.path, image: imageSaved.path, color: tapeColorFromSliders() }))
        } else {
            await saveTape({ id, title, audio: audioFile, image, color: tapeColorFromSliders(), createdAt: Date.now() })
        }
        await reloadUserTapes()
        tapePanel.querySelector('#tapeName').value = ''
        tapePanel.querySelector('#tapeAudio').value = ''
        tapePanel.querySelector('#tapeImage').value = ''
        setTapeColorSliders(GRAY_SHELL_COLOR)
        tapePanelMessage('')
        closeTapePanel()
    } catch (error) {
        console.warn('[custom tapes] save failed', error)
        tapePanelMessage(devMode ? 'Could not save it into the project: ' + (error && error.message || error) : 'Could not save it in this browser (storage full or blocked?).')
    }
    addButton.disabled = false
}

reloadUserTapes()
devModeReady.then(() => refreshTapePanelList())   // (Del buttons on shipped tapes only show in dev mode)

function showCheatNote(text) {
    const note = document.createElement('div')
    note.textContent = text
    note.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;padding:6px 14px;background:#c0c0c0;border:2px outset #fff;font:13px sans-serif;color:#000;pointer-events:none;transition:opacity .6s'
    document.body.appendChild(note)
    setTimeout(() => { note.style.opacity = '0' }, 1800)
    setTimeout(() => note.remove(), 2500)
}

let customTyped = ''
window.addEventListener('keydown', async (event) => {
    if (inChatRoom()) return
    if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return
    const target = event.target
    if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName || ''))) return   // (typing in the tape window's boxes)
    customTyped = (customTyped + event.key.toLowerCase()).slice(-CUSTOM_CHEAT_WORD.length)
    if (customTyped !== CUSTOM_CHEAT_WORD) return
    customTyped = ''
    await devModeReady
    if (devMode) return showCheatNote('dev mode: custom tapes are always on')
    customUnlocked = !customUnlocked
    try { localStorage.setItem(CUSTOM_FLAG_KEY, customUnlocked ? '1' : '0') } catch (e) { /* see above */ }
    if (!customUnlocked) closeTapePanel()
    await reloadUserTapes()
    showCheatNote(customUnlocked ? 'custom tapes on: use the + next to the cabinet (saved in this browser only)' : 'custom tapes off')
})


// ---- Cassette hover settings (debug GUI: press "," -> "Cassette hover") ----
// They are saved in public/devSettings.json (in dev mode) so they ship with the build.
const hoverSettings = {
    smoothLift: true,    // tapes glide up/down instead of snapping
    zoomEnabled: true,   // camera zooms in on the hovered tape
    zoomAmount: 8,       // how far it zooms (degrees of field-of-view removed)
    followAmount: 1,     // 1 = zoom stays locked on the tape (stable), 0 = zoom into screen centre
    smoothness: 0.22,    // seconds a tape takes to lift/lower on hover
    zoomInTime: 0.22,    // seconds the tape zoom takes to zoom IN
    zoomOutTime: 0.35,   // seconds it takes to zoom back OUT
    trackTime: 0.22,     // seconds the zoom takes to slide from one tape to the next while zoomed in
    enterDelay: 0,       // ms the mouse must rest on a tape before the zoom starts (0 = instant; 150-300 ignores quick sweeps)
    releaseDelay: 220,   // ms the zoom is held after leaving a tape (stops it pumping in/out between tapes)
    focusEnabled: true,         // hovering the cabinet photo moves the camera right in front of it
    focusDistance: 0.45,        // how far in front of the photo the camera lands (room units)
    focusSmoothness: 0.28,      // seconds the move IN takes
    focusOutTime: 0.28,         // seconds the move back OUT takes
    playerZoomAmount: 38,       // scrolling the mouse wheel over the game system zooms in on the playing cassette, up to this many degrees of field-of-view
    playerZoomSensitivity: 1,   // how far one wheel notch zooms (1 = normal)
    playerZoomTime: 0.25,       // seconds the console zoom takes to follow the wheel
    pictureZoomEnabled: true,   // hovering a zoomOnHoverBoxes picture zooms in on it (any camera view)
    pictureZoomAmount: 12,      // degrees of field-of-view removed
    pictureSmoothness: 0.12,    // seconds the picture zoom takes IN: fast but smooth
    pictureOutTime: 0.2,        // seconds it takes back OUT
    dragEnabled: true,   // click-drag a tape to reorder the shelf
    swapOnDrop: false,   // false = other tapes shuffle along, true = the two tapes swap places
}
const hoverSettingsDefaults = { ...hoverSettings }

// (these now live in public/devSettings.json - see "DEBUG WINDOW SETTINGS STICK" near the end - not in the browser)

const hoverFolder = gui.addFolder('Cassettes')

// one-click feels (they only change the timing numbers below)
const ZOOM_PRESETS = {
    'Default':   { zoomInTime: 0.22, zoomOutTime: 0.35, trackTime: 0.22, enterDelay: 0,   releaseDelay: 220, pictureSmoothness: 0.12, pictureOutTime: 0.2,  focusSmoothness: 0.28, focusOutTime: 0.28, playerZoomTime: 0.25 },
    'Snappy':    { zoomInTime: 0.10, zoomOutTime: 0.15, trackTime: 0.10, enterDelay: 0,   releaseDelay: 120, pictureSmoothness: 0.07, pictureOutTime: 0.10, focusSmoothness: 0.15, focusOutTime: 0.15, playerZoomTime: 0.12 },
    'Floaty':    { zoomInTime: 0.45, zoomOutTime: 0.65, trackTime: 0.40, enterDelay: 120, releaseDelay: 320, pictureSmoothness: 0.30, pictureOutTime: 0.40, focusSmoothness: 0.50, focusOutTime: 0.55, playerZoomTime: 0.45 },
    'Cinematic': { zoomInTime: 0.70, zoomOutTime: 0.90, trackTime: 0.60, enterDelay: 250, releaseDelay: 450, pictureSmoothness: 0.45, pictureOutTime: 0.60, focusSmoothness: 0.75, focusOutTime: 0.80, playerZoomTime: 0.65 },
}
const zoomPresetPicker = { feel: 'Default' }
hoverFolder.add(zoomPresetPicker, 'feel', Object.keys(ZOOM_PRESETS)).name('zoom feel (preset)').onChange((name) => {
    Object.assign(hoverSettings, ZOOM_PRESETS[name])
    hoverFolder.controllersRecursive().forEach((c) => c.updateDisplay())
})

const tapeZoomFolder = hoverFolder.addFolder('Tape hover zoom')
tapeZoomFolder.add(hoverSettings, 'zoomEnabled').name('enabled')
tapeZoomFolder.add(hoverSettings, 'zoomAmount', 0, 20, 0.5).name('amount (degrees)')
tapeZoomFolder.add(hoverSettings, 'zoomInTime', 0.03, 1.5, 0.01).name('zoom in time (s)')
tapeZoomFolder.add(hoverSettings, 'zoomOutTime', 0.03, 1.5, 0.01).name('zoom out time (s)')
tapeZoomFolder.add(hoverSettings, 'trackTime', 0.03, 1.5, 0.01).name('glide tape to tape (s)')
tapeZoomFolder.add(hoverSettings, 'enterDelay', 0, 600, 10).name('hover delay (ms)')
tapeZoomFolder.add(hoverSettings, 'releaseDelay', 0, 800, 10).name('release delay (ms)')
tapeZoomFolder.add(hoverSettings, 'followAmount', 0, 1, 0.05).name('anchor on tape')
tapeZoomFolder.add(hoverSettings, 'smoothLift').name('smooth lift')
tapeZoomFolder.add(hoverSettings, 'smoothness', 0.05, 0.8, 0.01).name('tape lift time (s)')

const consoleZoomFolder = hoverFolder.addFolder('Console zoom (mouse wheel)')
consoleZoomFolder.add(hoverSettings, 'playerZoomAmount', 0, 50, 0.5).name('max zoom (degrees)')
consoleZoomFolder.add(hoverSettings, 'playerZoomSensitivity', 0.2, 4, 0.05).name('wheel sensitivity')
consoleZoomFolder.add(hoverSettings, 'playerZoomTime', 0.03, 1.5, 0.01).name('follow time (s)')

const photoZoomFolder = hoverFolder.addFolder('Cabinet photo front view')
photoZoomFolder.add(hoverSettings, 'focusEnabled').name('enabled')
photoZoomFolder.add(hoverSettings, 'focusDistance', 0.2, 1.2, 0.01).name('distance')
photoZoomFolder.add(hoverSettings, 'focusSmoothness', 0.05, 1.5, 0.01).name('move in time (s)')
photoZoomFolder.add(hoverSettings, 'focusOutTime', 0.05, 1.5, 0.01).name('move out time (s)')

const pictureZoomFolder = hoverFolder.addFolder('Picture zoom')
pictureZoomFolder.add(hoverSettings, 'pictureZoomEnabled').name('enabled')
pictureZoomFolder.add(hoverSettings, 'pictureZoomAmount', 0, 25, 0.5).name('amount (degrees)')
pictureZoomFolder.add(hoverSettings, 'pictureSmoothness', 0.03, 1.5, 0.01).name('zoom in time (s)')
pictureZoomFolder.add(hoverSettings, 'pictureOutTime', 0.03, 1.5, 0.01).name('zoom out time (s)')

const tapeDragFolder = hoverFolder.addFolder('Tape dragging')
tapeDragFolder.add(hoverSettings, 'dragEnabled').name('drag to reorder')
tapeDragFolder.add(hoverSettings, 'swapOnDrop').name('swap on drop')
tapeDragFolder.add({ resetOrder: resetTapeOrder }, 'resetOrder').name('reset tape order')

hoverFolder.add({
    copy() {
        const text = JSON.stringify(hoverSettings, null, 2)
        navigator.clipboard?.writeText(text).catch(() => {})
        console.log('[zoom settings]\n' + text)
    },
}, 'copy').name('copy settings (to paste in code)')
hoverFolder.add({
    reset() {
        Object.assign(hoverSettings, hoverSettingsDefaults)
        hoverFolder.controllersRecursive().forEach((c) => c.updateDisplay())
        queueGuiSettingsSave()
    },
}, 'reset').name('reset settings')

// ---- dragging tapes to reorder them ----
// Press on a tape and move the mouse a few pixels -> it comes off the shelf and follows
// the mouse. The other tapes slide to show where it would land. Let go to drop it.
const DRAG_START_PIXELS = 6
const drag = {
    candidate: null,       // pressed on a tape, not dragging yet: { tape, x, y }
    tape: null,            // the tape being dragged
    plane: new THREE.Plane(),   // the shelf front, which the mouse moves the tape across
    parent: null,          // the tape's parent object (positions are in its space)
    planeZ: 0,             // depth of the shelf front (in the tape's parent space)
    outOffset: 0,          // how far the dragged tape is pulled toward the viewer
    target: new THREE.Vector3(),   // where the dragged tape is heading
    hoverSlot: 0,          // slot the dragged tape is over
    assign: new Map(),     // tape -> slot it will end up in if dropped now
}
let suppressClickUntil = 0   // a drag must not also count as a click (which would insert the tape)
const dragPoint = new THREE.Vector3()

function beginDrag(tape) {
    if (!hoverSettings.dragEnabled || !state.cabinetOpen || state.loadedCassette || !tape.object) return
    drag.tape = tape
    drag.parent = tape.object.parent
    drag.hoverSlot = tape.slot
    drag.planeZ = tape.pos.z.value

    // the plane the shelf front lies in (the tape's local z axis)
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(drag.parent.matrixWorld)
    const tapeWorld = tape.object.getWorldPosition(new THREE.Vector3())
    drag.plane.setFromNormalAndCoplanarPoint(normal, tapeWorld)
    drag.outOffset = normal.dot(camera.position.clone().sub(tapeWorld)) > 0 ? 0.05 : -0.05   // toward the camera
    updateDragAssignment()
}

// Works out which tape goes in which slot if the dragged tape were dropped now.
function updateDragAssignment() {
    const order = cassettes.slice().sort((a, b) => a.slot - b.slot)
    let result
    if (hoverSettings.swapOnDrop) {
        result = order.slice()
        ;[result[drag.tape.slot], result[drag.hoverSlot]] = [result[drag.hoverSlot], result[drag.tape.slot]]
    } else {
        result = order.filter((tape) => tape !== drag.tape)
        result.splice(drag.hoverSlot, 0, drag.tape)
    }
    drag.assign = new Map(result.map((tape, i) => [tape, i]))
}

// Every frame while dragging: follow the mouse and find the slot underneath.
function updateDrag() {
    raycaster.setFromCamera(mouse, camera)
    if (!raycaster.ray.intersectPlane(drag.plane, dragPoint)) return
    drag.parent.worldToLocal(dragPoint)
    drag.target.set(dragPoint.x, dragPoint.y, drag.planeZ + drag.outOffset)

    let nearest = 0
    let nearestDistance = Infinity
    slots.forEach((slot, i) => {
        const dx = slot.position[0] - dragPoint.x
        const dy = slot.position[1] - dragPoint.y
        const distance = dx * dx + dy * dy
        if (distance < nearestDistance) { nearestDistance = distance; nearest = i }
    })
    if (nearest !== drag.hoverSlot) {
        drag.hoverSlot = nearest
        updateDragAssignment()
    }
}

function endDrag() {
    drag.candidate = null
    if (!drag.tape) return

    for (const [tape, slotIndex] of drag.assign) {
        tape.slot = slotIndex
        moveButtonToSlot(tape)
    }
    saveTapeOrder()
    drag.tape = null
    suppressClickUntil = performance.now() + 80
}

window.addEventListener('mousedown', (event) => {
    if (inChatRoom()) return
    if (event.button !== 0 || !state.cabinetOpen || state.loadedCassette || !hoverSettings.dragEnabled) return
    const { button } = pickUnderMouse()
    const tape = cassettes.find((t) => t.button === button)
    if (tape) drag.candidate = { tape, x: event.clientX, y: event.clientY }
})

window.addEventListener('mousemove', (event) => {
    const candidate = drag.candidate
    if (!candidate || drag.tape) return
    if (Math.hypot(event.clientX - candidate.x, event.clientY - candidate.y) > DRAG_START_PIXELS) {
        beginDrag(candidate.tape)
    }
})

window.addEventListener('mouseup', endDrag)
window.addEventListener('blur', endDrag)
document.addEventListener('mouseleave', endDrag)

// Runs every frame while in the cabinet: lifts the hovered tape, slides tapes into
// their slots, and zooms toward the hovered tape.
function updateCassetteHover(hoveredButtonBox, dt) {
    const active = cabinetUsable() && !state.loadedCassette
    const hoveredTape = (active && !drag.tape)
        ? cassettes.find((tape) => tape.buttonBox === hoveredButtonBox)
        : null

    if (active) {
        if (drag.tape) updateDrag()

        for (const tape of cassettes) {
            // lift: the hovered / dragged tape rises a little
            const liftTarget = (tape === hoveredTape || tape === drag.tape) ? 1 : 0
            if (hoverSettings.smoothLift) {
                tape.lift.value = Math.min(1, Math.max(0, smoothStep(tape.lift, liftTarget, hoverSettings.smoothness, dt)))
            } else {
                tape.lift = makeSmoother(liftTarget)
            }

            // slide: toward its slot (or toward the mouse, if it is being dragged)
            const slotIndex = drag.tape ? drag.assign.get(tape) : tape.slot
            const slot = slots[slotIndex]
            const dragged = tape === drag.tape
            const time = dragged ? hoverSettings.smoothness * 0.4 : hoverSettings.smoothness   // dragged tape follows the mouse closely
            smoothStep(tape.pos.x, dragged ? drag.target.x : slot.position[0], time, dt)
            smoothStep(tape.pos.y, dragged ? drag.target.y : slot.position[1], time, dt)
            smoothStep(tape.pos.z, dragged ? drag.target.z : slot.position[2], time, dt)
            smoothStep(tape.pos.rotY, slotRotation(tape, slotIndex)[1], time, dt)
            applyTapeTransform(tape)
        }
    }

    if (!freeCam.active) updateHoverCamera(pickZoomTarget(hoveredTape), dt)
}

const hoverHelperCamera = new THREE.PerspectiveCamera()   // the un-zoomed camera, for measuring
const hoverPoint = new THREE.Vector3()
const hoverRight = new THREE.Vector3()
const hoverUp = new THREE.Vector3()

// Measures where a point in the room sits on screen when the camera is NOT zoomed.
function measurePoint(point) {
    hoverHelperCamera.position.set(...currentView.position)
    hoverHelperCamera.rotation.set(...currentView.rotation)
    hoverHelperCamera.fov = currentView.fov
    hoverHelperCamera.aspect = camera.aspect
    hoverHelperCamera.updateProjectionMatrix()
    hoverHelperCamera.updateMatrixWorld(true)

    hoverPoint.set(...point)
    const depth = -hoverPoint.clone().applyMatrix4(hoverHelperCamera.matrixWorldInverse).z
    hoverPoint.project(hoverHelperCamera)
    return { x: hoverPoint.x, y: hoverPoint.y, depth }
}

// What (if anything) should the camera zoom toward right now?
// Returns { key, point, degrees, time } or null.
const FOCUS_MOUSE_MOVE_MS = 120          // "the mouse moved" = within this long ago
const FOCUS_RESTART_COOLDOWN_MS = 250    // after a front view ends, wait before another can start

const frontNormal = new THREE.Vector3()
const frontLookMatrix = new THREE.Matrix4()
const frontUp = new THREE.Vector3(0, 1, 0)

// The camera pose that looks straight at a box from the side facing the current view.
function frontPose(box) {
    frontNormal.set(0, 0, 1).applyQuaternion(box.quaternion)
    const toCamera = new THREE.Vector3(...currentView.position).sub(box.position)
    if (frontNormal.dot(toCamera) < 0) frontNormal.negate()

    const position = box.position.clone().addScaledVector(frontNormal, hoverSettings.focusDistance)
    frontLookMatrix.lookAt(position, box.position, frontUp)
    return { position, quaternion: new THREE.Quaternion().setFromRotationMatrix(frontLookMatrix) }
}

// ---------------------------------------------------------------------
// Photo music: hovering the framed photo (front view) fades a song in.
// Leaving fades it out and pauses; the next hover resumes where it left off.
// ---------------------------------------------------------------------
const PHOTO_MUSIC = {
    file: 'nows-the-time.mp3',   // in public/audio/
    title: "Now's the time",    // shown in the "Now playing" banner
    artist: 'Virtue',
    released: 'May 18, 1999',
    startAt: 14,                 // seconds into the song for the very first play
    volume: 0.6,                 // 0-1, full volume of the fade
    fadeInMs: 1000,
    fadeOutMs: 700,
}
const photoMusic = { audio: makeSound(PHOTO_MUSIC.file, { loop: true }), wantOn: false, started: false, level: 0, timer: null, pausedTapes: new Set(), banner: null }
photoMusic.audio.preload = 'auto'
photoMusic.audio.volume = 0

// ---- credit line: fades in under the picture like the opening credits of a 90s music video ----
function buildNowPlayingBanner() {
    const style = document.createElement('style')
    style.textContent = `
      #nowPlaying{position:fixed;left:5vw;bottom: 13.5vh;z-index:55;display:block;overflow:visible;pointer-events:none;white-space:nowrap;
        font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;font-size:16px;font-weight:700;font-style:italic;letter-spacing:.04em;
        color:#fff;text-shadow:1px 1px 0 #000,0 0 6px rgba(0,0,0,.9);opacity:0;transition:opacity .35s ease-out}
      #nowPlaying.show{opacity:1;transition:opacity 2.6s ease-in}
    `
    document.head.appendChild(style)
    const banner = document.createElement('div')
    banner.id = 'nowPlaying'
    banner.textContent = `Now Playing: ${PHOTO_MUSIC.title}, by ${PHOTO_MUSIC.artist}. Released ${PHOTO_MUSIC.released}.`
    document.body.appendChild(banner)
    photoMusic.banner = banner
}
buildNowPlayingBanner()

function runPhotoMusicFade() {
    if (photoMusic.timer) return
    let last = performance.now()
    photoMusic.timer = setInterval(() => {
        const now = performance.now()
        const dt = now - last
        last = now
        const goal = photoMusic.wantOn ? 1 : 0
        const step = dt / (goal ? PHOTO_MUSIC.fadeInMs : PHOTO_MUSIC.fadeOutMs)
        photoMusic.level = goal > photoMusic.level
            ? Math.min(goal, photoMusic.level + step)
            : Math.max(goal, photoMusic.level - step)
        photoMusic.audio.volume = photoMusic.level * PHOTO_MUSIC.volume
        if (photoMusic.level === goal) {
            if (!goal) {
                photoMusic.audio.pause()   // keeps its position; resumes from here next time
                resumePausedTapes()
            }
            clearInterval(photoMusic.timer)
            photoMusic.timer = null
        }
    }, 30)
}

// The photo song takes over: any cassette that is playing is paused, and picks up again afterwards.
function pausePlayingTapes() {
    for (const tape of cassettes) {
        if (tape.audio.paused) continue
        tape.audio.pause()
        photoMusic.pausedTapes.add(tape)
    }
}

function resumePausedTapes() {
    for (const tape of photoMusic.pausedTapes) {
        if (cassettes.includes(tape) && state.loadedCassette === tape) tape.audio.play().catch(() => {})
    }
    photoMusic.pausedTapes.clear()
}

function setPhotoMusic(on) {
    if (photoMusic.wantOn === on) return
    photoMusic.wantOn = on
    photoMusic.banner.classList.toggle('show', on)
    if (on) {
        pausePlayingTapes()
        if (!photoMusic.started) { photoMusic.audio.currentTime = PHOTO_MUSIC.startAt; photoMusic.started = true }
        photoMusic.audio.play().catch(() => {})
    }
    runPhotoMusicFade()
}

const playerZoom = { level: 0 }   // 0 = no zoom, 1 = full zoom (hoverSettings.playerZoomAmount degrees)
window.addEventListener('wheel', (event) => {
    if (inChatRoom()) return
    if (!state.cabinetOpen || !state.loadedCassette || hoveredWorld?.box !== playerZoomBox) return
    const step = Math.max(-0.2, Math.min(0.2, -event.deltaY * 0.001 * hoverSettings.playerZoomSensitivity))   // one wheel notch is about 0.12
    playerZoom.level = Math.max(0, Math.min(1, playerZoom.level + step))
    event.preventDefault()
}, { passive: false })

function pickZoomTarget(hoveredTape) {
    // photos that bring the camera right in front of them (from ANY view; not during other camera moves)
    const wasHeld = hoverCamera.focusHeld
    if (hoverSettings.focusEnabled && !state.pictureBusy && !state.leaving) {
        const now = performance.now()
        const mouseMovedRecently = now - lastPointerMoveAt < FOCUS_MOUSE_MOVE_MS
        for (const entry of frontViewBoxes) {
            if (entry.isActive && !entry.isActive()) continue
            const hovering = hoveredWorld?.box === entry.box
            if (state.loadedCassette) continue   // console close-up view: the photo does nothing (no camera move, no song, no credits)

            // Once the camera has arrived the view ends as soon as the mouse leaves the photo.
            // While it is still gliding in, the photo moves on screen, so a bigger zone is
            // used until it arrives (otherwise the mouse would "fall off" mid-move).
            const arrived = hoverCamera.focus.value > 0.9
            const keepBox = arrived ? entry.box : entry.zone
            const staying = wasHeld && hoverCamera.key === entry.box && raycaster.intersectObject(keepBox).length > 0

            // A NEW front view only starts when the mouse itself moved onto the photo, and
            // not right after one ended. Otherwise the camera sliding back would carry the
            // photo under a still mouse and start the view again (a ping-pong loop).
            const mayStart = mouseMovedRecently && now >= hoverCamera.focusCooldownUntil
            if (staying || (hovering && (wasHeld || mayStart))) {
                hoverCamera.focusHeld = true
                setPhotoMusic(true)
                return {
                    key: entry.box,
                    point: entry.box.position.toArray(),
                    pose: frontPose(entry.box),
                    degrees: 0,
                    time: hoverSettings.focusSmoothness,
                    timeOut: hoverSettings.focusOutTime,
                }
            }
        }
    }

    // no front view this frame: if one just ended, don't let another start straight away
    if (wasHeld) hoverCamera.focusCooldownUntil = performance.now() + FOCUS_RESTART_COOLDOWN_MS
    hoverCamera.focusHeld = false
    setPhotoMusic(false)

    // game system: scroll the mouse wheel over it to zoom in/out on the cassette that is playing
    // (the zoom is partial - it follows how far you scrolled - and resets when the mouse leaves it)
    const playing = state.loadedCassette
    const overPlayer = Boolean(playing?.object) && hoveredWorld?.box === playerZoomBox
    if (!overPlayer) playerZoom.level = 0
    if (overPlayer && playerZoom.level > 0.001 && hoverSettings.zoomEnabled && hoverCamera.focus.value < 0.02) {
        playing.object.updateWorldMatrix(true, false)
        return {
            key: playerZoomBox,
            point: new THREE.Vector3().setFromMatrixPosition(playing.object.matrixWorld).toArray(),
            degrees: hoverSettings.playerZoomAmount * playerZoom.level,
            time: hoverSettings.playerZoomTime,
            timeOut: hoverSettings.playerZoomTime,
            trackTime: hoverSettings.playerZoomTime,
        }
    }

    // (no tape zoom while the camera is still coming back from a photo: the tapes would slide under a still mouse)
    // hover delay: the mouse has to rest on a tape a moment before the zoom starts (skipped while already zoomed,
    // so gliding from tape to tape stays smooth)
    if (hoveredTape !== hoverCamera.pendingTape) {
        hoverCamera.pendingTape = hoveredTape
        hoverCamera.pendingAt = performance.now()
    }
    const tapeReady = hoverCamera.zoom.value > 0.05 ||
        performance.now() - hoverCamera.pendingAt >= hoverSettings.enterDelay
    if (hoveredTape && tapeReady && hoverSettings.zoomEnabled && hoverCamera.focus.value < 0.02) {
        return {
            key: hoveredTape,
            point: slots[hoveredTape.slot].button.position,
            degrees: hoverSettings.zoomAmount,
            time: hoverSettings.zoomInTime,
            timeOut: hoverSettings.zoomOutTime,
            trackTime: hoverSettings.trackTime,
        }
    }
    // zoom-on-hover pictures (see zoomOnHoverBoxes): works from ANY camera view,
    // but not during the left picture's own camera shot or the closet transition
    const hoveredBox = hoveredWorld?.box
    if (hoveredBox && zoomOnHoverBoxes.includes(hoveredBox) &&
        hoverSettings.pictureZoomEnabled && !state.pictureBusy && !state.leaving) {
        return {
            key: hoveredBox,
            point: hoveredBox.position.toArray(),
            degrees: hoverSettings.pictureZoomAmount,
            time: hoverSettings.pictureSmoothness,
            timeOut: hoverSettings.pictureOutTime,
        }
    }
    return null
}

const hoverViewQuaternion = new THREE.Quaternion()
const hoverViewEuler = new THREE.Euler()
const hoverBlendPosition = new THREE.Vector3()

function updateHoverCamera(target, dt) {
    const now = performance.now()
    if (target) hoverCamera.lastHoverAt = now

    // keep going for a moment after the mouse leaves (e.g. crossing the gap to the next tape)
    const holding = hoverCamera.key && now - hoverCamera.lastHoverAt < hoverSettings.releaseDelay
    const targetIsFocus = target ? Boolean(target.pose) : hoverCamera.lastWasFocus
    const wanted = Boolean(target) || holding
    const wantZoom = wanted && !targetIsFocus
    const wantFocus = wanted && targetIsFocus

    const idle = hoverCamera.zoom.value === 0 && hoverCamera.focus.value === 0 && !hoverCamera.applied
    if (!wanted && idle) return   // nothing to do

    if (target) {
        hoverCamera.lastWasFocus = Boolean(target.pose)
        hoverCamera.focusPose = target.pose || hoverCamera.focusPose

        // a (new) zoom target: aim the zoom at it
        if (target.key !== hoverCamera.key && !target.pose) {
            const wasZoomedOut = hoverCamera.zoom.value < 0.01
            hoverCamera.anchorTarget = measurePoint(target.point)

            // starting from a normal view: aim instantly. Already zoomed: glide to the new target.
            if (wasZoomedOut) {
                hoverCamera.anchorX = makeSmoother(hoverCamera.anchorTarget.x)
                hoverCamera.anchorY = makeSmoother(hoverCamera.anchorTarget.y)
                hoverCamera.anchorDepth = makeSmoother(hoverCamera.anchorTarget.depth)
                hoverCamera.degrees = makeSmoother(target.degrees)
            }
        }
        hoverCamera.key = target.key
        hoverCamera.time = target.time
        hoverCamera.timeOut = target.timeOut ?? target.time
        hoverCamera.trackTime = target.trackTime ?? target.time
        hoverCamera.degreesTarget = target.degrees
    }

    const t = hoverCamera.time          // zooming IN
    const tOut = hoverCamera.timeOut    // zooming back OUT
    const tTrack = hoverCamera.trackTime
    const clamp01 = (v) => Math.min(1, Math.max(0, v))
    const zoom = clamp01(smoothStep(hoverCamera.zoom, wantZoom ? 1 : 0, wantZoom ? t : tOut, dt))
    const focus = clamp01(smoothStep(hoverCamera.focus, wantFocus ? 1 : 0, wantFocus ? t : tOut, dt))
    smoothStep(hoverCamera.degrees, hoverCamera.degreesTarget, tTrack, dt)
    if (hoverCamera.anchorTarget) {
        smoothStep(hoverCamera.anchorX, hoverCamera.anchorTarget.x, tTrack, dt)
        smoothStep(hoverCamera.anchorY, hoverCamera.anchorTarget.y, tTrack, dt)
        smoothStep(hoverCamera.anchorDepth, hoverCamera.anchorTarget.depth, tTrack, dt)
    }

    hoverViewQuaternion.setFromEuler(hoverViewEuler.set(...currentView.rotation))

    // 1. zoom in, sliding the camera sideways just enough that the target stays where it was
    //    on screen (so the cursor never "loses" it)
    const zoomFov = currentView.fov - hoverCamera.degrees.value * zoom
    const halfFov0 = THREE.MathUtils.degToRad(currentView.fov / 2)
    const halfFov = THREE.MathUtils.degToRad(zoomFov / 2)
    const zoomFactor = Math.tan(halfFov0) / Math.tan(halfFov)
    const shift = (zoomFactor - 1) * hoverCamera.anchorDepth.value * Math.tan(halfFov) * hoverSettings.followAmount

    hoverRight.set(1, 0, 0).applyQuaternion(hoverViewQuaternion)
    hoverUp.set(0, 1, 0).applyQuaternion(hoverViewQuaternion)
    hoverBlendPosition.set(...currentView.position)
        .addScaledVector(hoverRight, shift * hoverCamera.anchorX.value * camera.aspect)
        .addScaledVector(hoverUp, shift * hoverCamera.anchorY.value)

    // 2. blend toward the straight-on view in front of a photo
    camera.quaternion.copy(hoverViewQuaternion)
    let fov = zoomFov
    if (focus > 0 && hoverCamera.focusPose) {
        hoverBlendPosition.lerp(hoverCamera.focusPose.position, focus)
        camera.quaternion.slerp(hoverCamera.focusPose.quaternion, focus)
        fov += (currentView.fov - fov) * focus
    }

    camera.position.copy(hoverBlendPosition)
    camera.fov = fov
    camera.updateProjectionMatrix()

    hoverCamera.applied = zoom !== 0 || focus !== 0
}


// =====================================================================
// 9. ROOM ACTIONS  (what each click does)
// =====================================================================
function playPictureShot() {
    if (state.pictureBusy) return
    state.pictureBusy = true

    randomFrom(beetleSounds).play()
    randomFrom(beetleSongs).play()
    setCameraView('picture')
    setTimeout(() => {
        state.pictureBusy = false
        setCameraView('room')
    }, 5000)
}


// =====================================================================
// 9b. THE LITTLE PHOTO ON THE CABINET: hold it to pick it up
//     While music is playing (not in first-person), pressing and holding the photo frame on top of the cabinet
//     lifts it toward you and turns it round: on its back it says "type glasshead". Let go and it goes back.
// =====================================================================
const HOLD_FRAME = {
    liftTime: 0.55,        // seconds to come up and turn round
    dropTime: 0.45,        // seconds to go back down
    fill: 0.62,            // how much of the screen's height the frame fills when held
    hop: 0.035,            // how high it arcs on the way (room units)
    tilt: 0.12,            // a little lean back while held (radians), like holding it in your hand
}
const holdFrame = { pivot: null, meshes: [], rest: null, t: 0, held: false, q: new THREE.Quaternion(), p: new THREE.Vector3(), cabInv: new THREE.Matrix4(), m: new THREE.Matrix4() }
// (hovering the photo plays its own song and pauses the tape - that counts as music playing too, or the hold would fail in the zoomed photo view)
const musicPlaying = () => photoMusic.wantOn || photoMusic.pausedTapes.size > 0 || cassettes.some((tape) => !tape.audio.paused && !tape.audio.ended)
const frameHoldable = () => Boolean(holdFrame.pivot) && musicPlaying() && !fpsMode && !state.leaving && !tapeWindow.pointerInside && !doorScene

// the back: "type" over "glasshead" (bold red, black outline)
function frameBackTexture() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512
    const g = c.getContext('2d')
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
    const word = (text, font, y, fill, outline) => {
        g.font = font
        let size = parseInt(font.match(/(\d+)px/)[1], 10)
        while (g.measureText(text).width > 470 && size > 20) { size -= 4; g.font = font.replace(/\d+px/, size + 'px') }
        g.lineWidth = outline; g.strokeStyle = '#000'; g.strokeText(text, 256, y)
        g.fillStyle = fill; g.fillText(text, 256, y)
    }
    word('type', '600 92px Arial, Helvetica, sans-serif', 190, '#ffffff', 14)
    word('glasshead', '900 120px Arial Black, Arial, Helvetica, sans-serif', 320, '#ff1a1a', 18)
    const texture = new THREE.CanvasTexture(c)
    texture.encoding = THREE.sRGBEncoding
    texture.anisotropy = 4
    return texture
}

function setupHoldFrame(root) {
    const photo = [], wood = []
    root.traverse((o) => {
        if (!o.isMesh || !o.material) return
        if (o.material.name === 'pic') photo.push(o)
        else if (o.material.name === 'floorwood.001') wood.push(o)
    })
    if (!photo.length || !wood.length) { console.warn('[photo frame] not found in the cabinet model'); return }
    const parent = photo[0].parent
    root.updateMatrixWorld(true)

    // the photo's corners in the room: its middle, which way is up, which way the back faces
    const corners = []
    const pos = photo[0].geometry.attributes.position
    for (let i = 0; i < pos.count; i++) corners.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(photo[0].matrixWorld))
    const centre = corners.reduce((a, v) => a.add(v), new THREE.Vector3()).multiplyScalar(1 / corners.length)
    let normal = new THREE.Vector3().subVectors(corners[1], corners[0]).cross(new THREE.Vector3().subVectors(corners[2], corners[0])).normalize()
    // the back is the side the stand sticks out of (the frame's points reach furthest that way)
    const woodPts = []
    for (const w of wood) { const a = w.geometry.attributes.position; for (let i = 0; i < a.count; i++) woodPts.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(w.matrixWorld)) }
    const depth = (v) => v.clone().sub(centre).dot(normal)
    const far = woodPts.reduce((best, v) => (Math.abs(depth(v)) > Math.abs(best) ? depth(v) : best), 0)
    if (far < 0) normal.negate()
    // the back panel: look at the frame from behind at a grid of points and take the usual depth where the wood is hit
    // (the stand sticks out further in a few places)
    // up: the photo edge closest to straight up
    const edges = [0, 1, 2, 3].map((i) => new THREE.Vector3().subVectors(corners[(i + 1) % 4], corners[i]))
    const upEdge = edges.reduce((best, e) => (Math.abs(e.clone().normalize().y) > Math.abs(best.clone().normalize().y) ? e : best))
    const height = upEdge.length(), width = edges.find((e) => e !== upEdge && Math.abs(e.clone().normalize().y) < 0.7)?.length() || height * 0.75
    const up = upEdge.clone().normalize(); if (up.y < 0) up.negate()
    up.addScaledVector(normal, -up.dot(normal)).normalize()
    const side = new THREE.Vector3().crossVectors(up, normal)
    const probe = new THREE.Raycaster(), hits = []
    const far2 = Math.max(0.05, Math.abs(far) * 3)
    for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) {
        const from = centre.clone().addScaledVector(side, i * width * 0.15).addScaledVector(up, k * height * 0.15).addScaledVector(normal, far2)
        probe.set(from, normal.clone().negate())
        const hit = probe.intersectObjects(wood, false)[0]
        if (hit) hits.push(far2 - hit.distance)
    }
    hits.sort((a, b) => a - b)
    const backAt = hits.length ? hits[Math.floor(hits.length / 2)] : 0.005

    // a pivot in the frame's own parent (no moves yet), holding the photo, the frame and the writing on the back
    const pivot = new THREE.Group()
    pivot.name = 'holdFrame'
    pivot.matrixAutoUpdate = false
    parent.add(pivot)
    for (const m of [...photo, ...wood]) pivot.add(m)       // (the pivot is where the parent is, so nothing moves)
    const right = new THREE.Vector3().crossVectors(up, normal)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.95, width * 0.95),
        new THREE.MeshBasicMaterial({ map: frameBackTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    back.position.copy(centre).addScaledVector(normal, backAt + 0.0006).addScaledVector(up, height * 0.08)
    back.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal))   // facing out of the back, reading the right way round
    back.renderOrder = 2
    pivot.updateMatrixWorld(true)
    pivot.attach(back)

    holdFrame.pivot = pivot
    holdFrame.meshes = [...photo, ...wood]
    holdFrame.rest = { centre, normal, up, right, height }
}

// is the mouse on the frame? (the ray from pickUnderMouse)
function frameUnderMouse() {
    if (!holdFrame.pivot) return false
    return raycaster.intersectObjects(holdFrame.meshes, false).length > 0
}

window.addEventListener('mousedown', (event) => {
    if (inChatRoom()) return
    if (event.button !== 0 || !frameHoldable() || holdFrame.held) return
    mouse.x = event.clientX / sizes.width * 2 - 1
    mouse.y = -(event.clientY / sizes.height) * 2 + 1
    raycaster.setFromCamera(mouse, camera)
    if (!frameUnderMouse()) return
    holdFrame.held = true
    suppressClickUntil = performance.now() + 100000   // (cleared on release) - holding it is not a click on the cabinet
})
function releaseFrame() {
    if (!holdFrame.held) return
    holdFrame.held = false
    suppressClickUntil = performance.now() + 250
}
window.addEventListener('mouseup', (event) => { if (event.button === 0) releaseFrame() })
window.addEventListener('blur', releaseFrame)

const _hfBasis = new THREE.Matrix4(), _hfRest = new THREE.Matrix4(), _hfQ = new THREE.Quaternion(), _hfTo = new THREE.Vector3(), _hfUp = new THREE.Vector3(), _hfRight = new THREE.Vector3(), _hfTilt = new THREE.Quaternion()
function updateHoldFrame(dt) {
    const f = holdFrame
    if (!f.pivot) return
    if (f.held && !frameHoldable()) releaseFrame()          // the music stopped, first-person started...
    const goal = f.held ? 1 : 0
    const speed = 1 / (f.held ? HOLD_FRAME.liftTime : HOLD_FRAME.dropTime)
    f.t = goal > f.t ? Math.min(goal, f.t + dt * speed) : Math.max(goal, f.t - dt * speed)
    if (f.t === 0 && f.restApplied) return
    const e = f.t < 0.5 ? 4 * f.t * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 3) / 2   // ease in-out
    const r = f.rest

    // where it goes: toward the camera, big enough to read, with its back to you and standing up straight
    const cam = camera.position
    const dist = cam.distanceTo(r.centre)
    const want = Math.min(dist * 0.85, r.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / HOLD_FRAME.fill)
    _hfTo.subVectors(r.centre, cam).normalize()
    const target = cam.clone().addScaledVector(_hfTo, want)
    const backDir = _hfTo.clone().negate()                    // the back looks at the camera
    _hfUp.set(0, 1, 0).addScaledVector(backDir, -backDir.y).normalize()
    _hfRight.crossVectors(_hfUp, backDir)
    _hfBasis.makeBasis(_hfRight, _hfUp, backDir)
    _hfRest.makeBasis(r.right, r.up, r.normal)
    _hfQ.setFromRotationMatrix(_hfBasis.multiply(_hfRest.transpose()))
    _hfTilt.setFromAxisAngle(_hfRight, -HOLD_FRAME.tilt)
    _hfQ.premultiply(_hfTilt)

    f.q.identity().slerp(_hfQ, e)
    f.p.copy(r.centre).lerp(target, e)
    f.p.y += Math.sin(Math.PI * e) * HOLD_FRAME.hop
    // world move = go to p, turn by q, around the frame's middle. The pivot sits in the cabinet's (mirrored) space.
    const move = new THREE.Matrix4().compose(f.p, f.q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-r.centre.x, -r.centre.y, -r.centre.z))
    const parentWorld = f.pivot.parent.matrixWorld
    f.pivot.matrix.copy(f.cabInv.copy(parentWorld).invert().multiply(move).multiply(parentWorld))
    f.pivot.matrixWorldNeedsUpdate = true
    f.restApplied = f.t === 0
}

// The wind outside plays while the window is open - but not over a playing cassette.
// (checked every frame, so pausing the tape or ejecting it brings the wind back, and loading one hides it)
function updateWind() {
    const tapePlaying = cassettes.some((tape) => !tape.audio.paused && !tape.audio.ended)
    const wanted = state.windowOpen && !tapePlaying
    if (wanted && sfx.wind.paused) sfx.wind.play().catch(() => {})
    else if (!wanted && !sfx.wind.paused) sfx.wind.pause()
}

function toggleWindow() {
    if (!windowGlass) return
    state.windowOpen = !state.windowOpen

    if (state.windowOpen) {
        windowGlass.position.set(-0.502, 0.6, -1.088)
        blinds.visible = false
        blindsOpen.visible = true
        stop(sfx.windowClose)
        sfx.windowOpen.play()
        updateWind()
    } else {
        windowGlass.position.set(-0.502, 0.432, -1.088)
        blindsOpen.visible = false
        blinds.visible = true
        stop(sfx.windowOpen)
        sfx.windowClose.play()
        updateWind()
    }
}

function toggleDoor() {
    if (!door) return
    state.doorOpen = !state.doorOpen

    if (state.doorOpen) {
        doorBoxLow.position.y = DOOR_OPEN_Y_LOW
        doorBoxHigh.position.y = DOOR_OPEN_Y_HIGH
        sfx.shopMusic.play()
        stop(sfx.doorClose)
        sfx.doorOpen.play()
        door.rotation.set(0, 3.3, 0)
    } else {
        doorBoxLow.position.y = DOOR_CLOSED_Y
        doorBoxHigh.position.y = DOOR_CLOSED_Y
        stop(sfx.shopMusic)
        stop(sfx.doorOpen)
        sfx.doorClose.play()
        door.rotation.set(0, 1.55, 0)
    }
}

// Door two is locked: clicking plays the locked-door sound and the door rattles on each hit of the sound (timed from the sound's own playback position, so they stay together).
// RATTLE_HITS = [seconds into the (silence-trimmed) sound, strength 0-1] for each knock/jiggle you can hear.
const RATTLE_HITS = [[0.05, 0.3], [0.13, 0.6], [0.37, 1], [0.61, 0.7], [0.79, 0.6], [0.89, 0.35]]
const RATTLE_ANGLE = 0.07     // radians the door gives at full strength (it can only move a little)
const RATTLE_SETTLE = 12      // how fast each knock dies away (bigger = snappier)
const rattleAxis = new THREE.Vector3(0, 1, 0)
const rattleQuat = new THREE.Quaternion()

function toggleDoorTwo() {
    if (!door2 || doorScene || (grassWorld && grassWorld.active)) return
    startDoorScene()
}

function updateDoorTwo() {
    if (!door2 || doorScene) return
    const sound = sfx.doorLocked
    let offset = 0
    if (!sound.paused && !sound.ended) {
        const t = sound.currentTime
        for (const [at, strength] of RATTLE_HITS) {
            const since = t - at
            if (since < 0) continue
            // quick push out, then spring back (with a small wobble)
            offset += strength * Math.exp(-since * RATTLE_SETTLE) * Math.cos(since * 40) * Math.min(1, since / 0.01)
        }
    }
    door2.quaternion.copy(rattleQuat.setFromAxisAngle(rattleAxis, offset * RATTLE_ANGLE)).multiply(door2Closed)
}

// =====================================================================
// 9b. DOOR TWO CUTSCENE + THE GRASS WORLD
//     Click the pink door: it swings open, the camera walks forward, turns and goes in to the dark room, the screen fades
//     to white, and from the white we arrive in the grass scene (public/objects/touchgrass.glb). Nothing to press there yet.
// =====================================================================
const GRASS = {
    file: './objects/touchgrass.glb',
    sky: './images/sky.jpg',
    // The .glb was saved WITHOUT a camera, so the view is set here: [x, y, z] in the grass file's own coordinates.
    // (worked out from the screenshot you sent: this view matches it)
    camera: { position: [45.591, 0.637, 35.303], lookAt: [42.019, 0.019, 31.859], fov: 61.25 },
}
const DOOR_SCENE = {
    openDegrees: 100,         // how far the door swings (it opens INTO the room, so you always see it)
    swingTime: 1.1,           // seconds it takes
    moveTime: 2.4,            // seconds the camera takes to go from where it is, through the doorway, into the dark
    fovTo: 55,                // the camera widens a little on the way (the room view is a narrow 35)
    through: 0.9,             // how far past the doorway the camera ends (inside the dark corridor)
    whiteStart: 1.85,         // seconds when the fade to white starts (the camera is just going through the door)
    whiteTime: 0.5,           // ... and how long it takes
    whiteOutTime: 2.4,        // seconds the white takes to clear once we are on the grass
}
const easeSine = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x))
const easeInOutCubic = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const easeOutCubic = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3))

const whiteFade = document.createElement('div')
whiteFade.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#fff;opacity:0;pointer-events:none;z-index:2147483000'
document.body.appendChild(whiteFade)

let doorScene = null     // the room-side cutscene while it runs
let grassWorld = null    // { scene, camera, active, shownAt } once the grass file has loaded
let grassPromise = null
// true once you are in the chat room (on the grass): the room's own mouse / keyboard actions (door, head, tapes, photo frame...) stop
function inChatRoom() { return !!(grassWorld && grassWorld.active) }
// head.glass/chat is this same page (public path /chat, see vite.config.js): it opens straight on the grass, no door scene
const CHAT_PAGE = !!window.__GH_CHAT_PAGE

// loads the grass world once (public/grassWorld.js: the dreamy look, swaying grass, rippling water, walking).
function loadGrassWorld() {
    if (grassPromise) return grassPromise
    grassPromise = (async () => {
        const { createGrassWorld } = await import('./grassWorld.js')
        const world = await createGrassWorld({ renderer, gltfLoader, file: GRASS.file, skyFile: GRASS.sky, view: GRASS.camera, onProgress: grassTask.onProgress })
        grassWorld = Object.assign(world, { active: false, shownAt: 0 })
        // the door on the grass leads back home (it plays its own opening + fade to white first)
        grassWorld.onLeaveStart = () => { try { sfx.doorOpen.currentTime = 0; sfx.doorOpen.play().catch(() => {}) } catch (e) {} }
        // the door on the grass is pink too: the same recolouring as the pink door at home
        try {
            if (grassWorld.exitDoor) grassWorld.exitDoor.traverse((o) => {
                if (!o.isMesh) return
                const recolour = (material) => {
                    if (!material.map || !material.map.image) return material
                    const copy = material.clone()
                    copy.map = recolouredTexture(material.map, DOOR2)
                    copy.needsUpdate = true
                    return copy
                }
                o.material = Array.isArray(o.material) ? o.material.map(recolour) : recolour(o.material)
            })
        } catch (e) { console.warn('[grass door] could not recolour', e) }
        grassWorld.onLeave = () => { if (walkPref.get() || (grassWorld.walking && grassWorld.walking())) carryWalk.set(); location.href = '/' }
        return grassWorld
    })()
    grassPromise.catch((e) => { console.error('[grass] could not load', e); grassPromise = null })
    return grassPromise
}

// A dark corridor behind a doorway: a black panel in the door frame (so the opened door shows darkness, not the wall)
// and a black box behind it that the camera can fly into without ever seeing the sky outside the room.
// centre = middle of the doorway, out = the way out of the room, width / height of the doorway, quat = how the door sits.
function makeDarkDoorway(centre, out, width, height) {
    const group = new THREE.Group()
    const black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const look = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), black)
    panel.position.copy(centre).addScaledVector(out, 0.004)
    panel.quaternion.copy(look)
    panel.visible = false            // (shown once the door starts to open: before that it would show through the closed door)
    group.userData.panel = panel
    const depth = 4
    const corridor = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, height + 0.3, depth), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }))
    corridor.position.copy(centre).addScaledVector(out, depth / 2 + 0.01)
    corridor.quaternion.copy(look)
    corridor.visible = false
    group.userData.corridor = corridor
    group.add(panel, corridor)
    scene.add(group)
    return group
}

let carryIntoGrass = false     // you went through the pink door while walking: keep walking on the grass
function startDoorScene() {
    carryIntoGrass = fpsMode
    if (fpsMode && freeCamExit) freeCamExit()
    state.leaving = true            // switches off hovering, picking up the head, etc. while this plays
    hoverCamera.reset()
    loadGrassWorld().catch(failDoorScene)   // start fetching it now, it is a big file (if it fails, the room comes back)

    roomGroup.updateMatrixWorld(true)
    const parent = door2.parent
    let doorMesh = null
    door2.traverse((o) => { if (!doorMesh && o.isMesh) doorMesh = o })   // (the door is a mesh, or a group holding one)
    if (!doorMesh) { state.leaving = false; return }
    doorMesh.geometry.computeBoundingBox()
    const bb = doorMesh.geometry.boundingBox

    // the door's own edges, measured from its shape (in this model the door's pivot already sits on its hinge edge)
    const pos0 = door2.position.clone(), quat0 = door2.quaternion.clone()
    const edge = (x, y) => new THREE.Vector3(x * door2.scale.x, y * door2.scale.y, 0).applyQuaternion(quat0).add(pos0)   // (in the parent's space)
    const midY = (bb.min.y + bb.max.y) / 2
    // the knob is on the free edge: the hinge is the other side
    let knobX = bb.max.x
    door2.traverse((o) => { if (o.isMesh && o !== doorMesh) { o.geometry.computeBoundingBox(); knobX = (o.geometry.boundingBox.min.x + o.geometry.boundingBox.max.x) / 2 } })
    const hingeOnMin = Math.abs(knobX - bb.max.x) < Math.abs(knobX - bb.min.x)
    const hinge = edge(hingeOnMin ? bb.min.x : bb.max.x, midY)
    const freeEdge = edge(hingeOnMin ? bb.max.x : bb.min.x, midY)
    const hingeW = parent.localToWorld(hinge.clone()), freeW = parent.localToWorld(freeEdge.clone())
    const topW = parent.localToWorld(edge((bb.min.x + bb.max.x) / 2, bb.max.y)), botW = parent.localToWorld(edge((bb.min.x + bb.max.x) / 2, bb.min.y))
    const centre = hingeW.clone().add(freeW).multiplyScalar(0.5); centre.y = (topW.y + botW.y) / 2
    const width = hingeW.distanceTo(freeW), height = Math.abs(topW.y - botW.y)

    // which way is "out" (away from the room): across the door, pointing away from the middle of the room
    const along = freeW.clone().sub(hingeW).setY(0).normalize()
    const out = new THREE.Vector3(-along.z, 0, along.x)
    if (out.dot(new THREE.Vector3(centre.x, 0, centre.z)) < 0) out.negate()

    // the door swings INTO the room, so it stays in view
    const parentQuat = parent.getWorldQuaternion(new THREE.Quaternion())
    const outLocal = out.clone().applyQuaternion(parentQuat.clone().invert())
    const freeDir = freeEdge.clone().sub(hinge)
    const sign = freeDir.applyAxisAngle(rotateAxisY, Math.PI / 2).dot(outLocal) > 0 ? -1 : 1

    const dark = makeDarkDoorway(centre, out, width, height)

    // camera: one smooth curve from where it is to the middle of the doorway and a little way into the dark.
    // It leaves going the way it already looks, and arrives going straight through the door.
    const start = camera.position.clone()
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const eye = centre.clone()
    const dist = start.distanceTo(eye)
    const path = new THREE.CubicBezierCurve3(
        start,
        start.clone().addScaledVector(forward, dist * 0.3),
        eye.clone().addScaledVector(out, -dist * 0.4),
        eye.clone().addScaledVector(out, DOOR_SCENE.through))
    // where the camera looks: from what it looks at now, over to the door, then on into the dark
    const gaze = new THREE.QuadraticBezierCurve3(start.clone().addScaledVector(forward, dist), eye.clone(), eye.clone().addScaledVector(out, 4))

    doorScene = { t0: performance.now(), last: performance.now(), pos0, quat0, hinge, sign, path, gaze, dark, fov0: camera.fov, look: new THREE.Quaternion().copy(camera.quaternion) }
    sfx.doorOpen.currentTime = 0
    sfx.doorOpen.play().catch(() => {})
}

function failDoorScene(error) {
    console.error('[door two] the grass could not be shown', error)
    const d = doorScene
    if (!d) return
    scene.remove(d.dark)
    door2.position.copy(d.pos0); door2.quaternion.copy(d.quat0)
    doorScene = null
    state.leaving = false
    camera.fov = d.fov0; camera.updateProjectionMatrix()
    setCameraView('room')
    whiteFade.style.opacity = '0'
}

const doorTurn = new THREE.Quaternion()
const doorLookHelper = new THREE.PerspectiveCamera()
function updateDoorScene() {
    const d = doorScene
    if (!d) return
    const D = DOOR_SCENE
    const now = performance.now()
    const t = (now - d.t0) / 1000
    const dt = Math.min(0.05, (now - d.last) / 1000); d.last = now

    // the door swings open around its hinge (quick, then settles)
    const a = d.sign * THREE.MathUtils.degToRad(D.openDegrees) * easeOutCubic(t / D.swingTime)
    doorTurn.setFromAxisAngle(rotateAxisY, a)
    door2.quaternion.copy(doorTurn).multiply(d.quat0)
    door2.position.copy(d.pos0).sub(d.hinge).applyQuaternion(doorTurn).add(d.hinge)
    d.dark.userData.panel.visible = d.dark.userData.corridor.visible = Math.abs(a) > 0.04

    // the camera glides along its curve (gentle start, gentle stop) and turns smoothly toward where it should look
    const u = easeInOutCubic(t / D.moveTime)
    camera.position.copy(d.path.getPoint(u))
    doorLookHelper.position.copy(camera.position)
    doorLookHelper.lookAt(d.gaze.getPoint(Math.min(1, u * 1.1)))
    d.look.slerp(doorLookHelper.quaternion, 1 - Math.exp(-14 * dt))
    camera.quaternion.copy(d.look)
    camera.fov = d.fov0 + (D.fovTo - d.fov0) * u
    camera.updateProjectionMatrix()

    // then white
    const w = easeSine((t - D.whiteStart) / D.whiteTime)
    whiteFade.style.opacity = String(w)
    if (w >= 1) {
        if (grassWorld) enterGrass()   // (if the grass is still loading, the white just waits for it)
    }
}

const rotateAxisY = new THREE.Vector3(0, 1, 0)

// all white: swap to the grass scene and clear the room's page furniture away
function enterGrass() {
    doorScene = null
    if (!CHAT_PAGE) { try { history.pushState({ chat: 1 }, '', '/chat') } catch (e) {} }   // the address bar says head.glass/chat from here on
    stopHome()                                    // the chat room has its own connection; nobody there shows up in the home room
    grassWorld.active = true
    grassWorld.shownAt = performance.now()
    renderer.outputEncoding = THREE.sRGBEncoding   // the grass pictures are shown exactly as painted
    for (const child of [...document.body.children]) {
        if (child === canvas || child === whiteFade || child.tagName === 'SCRIPT') continue
        child.style.display = 'none'
    }
    document.body.style.cursor = 'url("./imges/mousemain.png"), auto'   // the same mouse picture as in the room
    try { for (const sound of Object.values(sfx)) if (sound && sound.pause) sound.pause() } catch (e) {}
    setTimeout(startChat, 1400)   // the chat window comes up once the white has mostly cleared
}

// The chat on the grass (public/chat.js, talks to server/chat-server.mjs or the Cloudflare worker).
// While you test with `npm run dev` the chat server runs on this computer (port 8787) all by itself.
// For the live site: deploy the free Cloudflare Worker (server/README.md, about 10 minutes) and write its address here, like 'wss://glasshead-chat.YOURNAME.workers.dev/ws'.
const CHAT_SERVER_URL = 'wss://glasshead-chat.contactlondonyellow.workers.dev/ws'
const CHAT_DEV_PORT = 8787
function chatServerUrl() {
    const host = location.hostname
    if (host === 'localhost' || host === '127.0.0.1' || /^(192\.168|10)\./.test(host)) return (location.protocol === 'https:' ? 'wss://' : 'ws://') + host + ':' + CHAT_DEV_PORT
    return CHAT_SERVER_URL
}
let chatStarted = false
let chatWindows = null
function startChat() {
    if (chatStarted) return
    chatStarted = true
    import('./chat.js').then((m) => {
        const chat = m.startChatWindows({
            url: chatServerUrl(),
            onHome: () => { walkPref.set(false); location.href = '/' },                       // HOME = back to the room, never walking (only the door carries first person through)
            onPeer: (name, colour, p) => grassWorld && grassWorld.setPeer(name, colour, p),   // other people walking on the grass
            onPeerRename: (from, to) => grassWorld && grassWorld.renamePeer(from, to),
            onPeersReset: () => grassWorld && grassWorld.clearPeers(),
            onSay: (name, colour, drawing) => grassWorld && grassWorld.say(name, colour, drawing),     // speech bubble over them
            onPeerSkin: (name, skin) => grassWorld && grassWorld.setPeerSkin(name, skin),             // what they drew themselves as
            onCharacter: (skin) => grassWorld && grassWorld.setMySkin(skin),                          // what you drew yourself as
            onPeerFlags: (name, flags) => grassWorld && grassWorld.setPeerFlags && grassWorld.setPeerFlags(name, flags),   // admin colours / muted sign over them
            onPickWorld: pickWorldPixels,                                                  // the colour picker reading the 3D picture
            onWalk: () => { if (!grassWorld) return; if (grassWorld.walking && grassWorld.walking()) { const w = grassWorld._walk; if (w && !w.paused) grassWorld.pauseWalk && grassWorld.pauseWalk(); else grassWorld.resumeWalk && grassWorld.resumeWalk() } else grassWorld.startWalk(); walkPref.set(true) },   // the little walker button: straight into first person
            onCharacterView: (open) => grassWorld && grassWorld.showFront && grassWorld.showFront(open),   // Character window open: the camera shows the front of your character
            onBackToWalk: () => grassWorld && grassWorld.resumeWalk && grassWorld.resumeWalk(),      // sent with Enter / SEND after Enter: walk on
        })
        chatWindows = chat
        if (grassWorld) {
            grassWorld.chatBusy = () => chat.isTyping()                                  // (E types a letter while you write a message)
            grassWorld.afterFrame = servePick                                            // (the colour picker reads the grass picture right after it is drawn)
            grassWorld.onUi = (hidden) => chat.setHidden(hidden)                         // walking (glasshead cheat) hides the windows
            grassWorld.onLocalPos = (p) => chat.sendPos(p)                               // ...and shows you to everybody in the chat
            grassWorld.onChatKey = () => chat.startTyping()                              // Enter while walking: type a message
            if (carryIntoGrass) {                                                        // came through the door walking: walk on
                carryIntoGrass = false
                try { localStorage.setItem('gh-chat-character-on', '1') } catch (e) {}
                chat.unlockCharacter()
                grassWorld.startWalk()
                grassWorld.pauseWalk && grassWorld.pauseWalk()                           // arriving: the windows are open and you cannot move until you right-click once (that closes them and lets you walk)
            }
        }
    }).catch((e) => console.error('[chat] could not start', e))
}

function updateGrassWorld(dt) {
    const g = grassWorld
    g.update(dt)
    const clear = easeSine((performance.now() - g.shownAt) / 1000 / DOOR_SCENE.whiteOutTime)
    whiteFade.style.opacity = String(1 - clear)
}

function toggleTV() {
    if (!tvScreen) return
    state.tvOn = !state.tvOn

    if (state.tvOn) {
        tvBox.position.set(1.0299, 0.799, -1.4181)   // now acts as the back button (over the letters)
        tvBox.scale.set(0.2, 0.1, 0.1)
        tvBackButton.visible = true
        tvLogo.visible = true
        tvBorder.visible = true
        stop(sfx.tvOff)
        sfx.tvOn.play()
        sfx.tvMusic.play()
        tvScreen.traverse((o) => { if (o.isMesh) o.material = tvPictureMaterial })
        setCameraView('tv')
    } else {
        tvBox.position.set(1.26, 0.6, -1.5)
        tvBox.scale.set(1, 0.9, 1.16)
        tvBackButton.visible = false
        tvLogo.visible = false
        tvBorder.visible = false
        stop(sfx.tvMusic)
        stop(sfx.tvOn)
        sfx.tvOff.play()
        tvScreen.traverse((o) => { if (o.isMesh) o.material = blackMaterial })
        setCameraView('room')
    }
}

function toggleCabinet() {
    if (fpsMode) return   // first-person: the tapes are already within reach, no close-up
    if (state.cabinetOpen) closeCabinet()
    else openCabinet()
}

function toggleLights() {
    if (state.lightsOn) {
        stop(sfx.lightOn)
        sfx.lightOff.play()
        mainLight.position.set(40, mainLight.position.y, -40)
        mainLight.intensity = 0
        topLightSwitched.position.z = -90
    } else {
        stop(sfx.lightOff)
        sfx.lightOn.play()
        setMainLightOn()
        topLightSwitched.position.set(0, 5, 0)
    }
    state.lightsOn = !state.lightsOn
}

const blackFade = document.createElement('div')
blackFade.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#000;opacity:0;pointer-events:none;z-index:2147483000'
document.body.appendChild(blackFade)
// coming back with the browser's Back button can show the page as it was left (black): clear it
window.addEventListener('pageshow', () => { blackFade.style.transition = 'none'; blackFade.style.opacity = '0' })

function visitCloset() {
    if (freeCamExit) freeCamExit()
    state.leaving = true
    sfx.zoom.play()
    // the camera ends up outside the room (where the night sky is): the screen goes black just before that
    blackFade.style.transition = 'opacity 0.2s ease-in 0.22s'
    blackFade.style.opacity = '1'
    gsap.to(camera.position, { duration: 0.4, delay: 0,   x: -1.5596902001295, y: 1.5, z: 1 })
    gsap.to(camera.position, { duration: 0.4, delay: 0.1, x: -1, y: 1, z: -3 })
    gsap.to(camera.rotation, { duration: 0.4, delay: 0,   x: -0.3, y: 0.5, z: 0 })
    setTimeout(() => window.location.assign(URLS.closet), 500)
}

function visitDiscord() {
    discordPing.volume = 0.5
    discordPing.play()
    setTimeout(() => window.location.assign(URLS.discord), 500)
}


// =====================================================================
// 10. POINTER & RAYCASTING
//
//  How it works now:
//   * Every box you can click is registered ONCE in a list below.
//   * Each frame: ONE ray from the mouse -> find the nearest "world"
//     box and the nearest ACTIVE "button" box.
//   * One click handler runs whatever those two boxes say to do.
//
//  Adding a new clickable thing = add a line to worldTargets or buttons.
// =====================================================================
const raycaster = new THREE.Raycaster()
const mouse = new THREE.Vector2()

let lastPointerMoveAt = 0   // when the mouse last moved (a camera move under a still mouse is not a hover)

window.addEventListener('mousemove', (event) => {
    lastPointerMoveAt = performance.now()
    mouse.x = event.clientX / sizes.width * 2 - 1
    mouse.y = -(event.clientY / sizes.height) * 2 + 1
})

// World boxes: always clickable (unless they have an isActive() that says no).
const inCabinetNow = () => state.cabinetOpen
// the only world boxes that react while the cabinet is open: the back button, the console (hover zoom) and the photo
const cabinetViewBoxes = [cabinetBox, playerZoomBox, cabinetPhotoBox]
const worldTargets = [
    { box: headBox,        isActive: () => headHittable(), onClick: () => {} },   // grabbed with the mouse, see 11b
    { box: tvBox,          onClick: toggleTV },
    { box: windowBox,      onClick: toggleWindow },
    { box: doorBoxLow,     onClick: toggleDoor },
    { box: doorBoxHigh,    onClick: toggleDoor },
    { box: cabinetBox,     onClick: toggleCabinet },
    { box: pictureBox,     onClick: playPictureShot },
    { box: discordBox,     onClick: visitDiscord },
    { box: lightSwitchBox, onClick: toggleLights },
    { box: playerZoomBox,  isActive: () => state.cabinetOpen && Boolean(state.loadedCassette), onClick: () => {} },   // hover only (zoom on the playing cassette)
    { box: cabinetPhotoBox, isActive: inCabinetNow, onClick: () => {} },   // hover only, cabinet view only (camera moves in front of it, see frontViewBoxes)
]

// Boxes that zoom the camera in (anchored, smooth) while you hover them.
// Add more of the world boxes above to this list to give them the same effect,
// e.g. [cabinetPhotoBox, pictureBox]. (cabinetPhotoBox = the small framed photo
// on top of the music cabinet, pictureBox = the big left picture.)
const zoomOnHoverBoxes = []

// Boxes that move the camera to a straight-on view while you hover them.
// `box` = the thing you hover, `zone` = bigger box that keeps the view while the mouse stays in it.
// The camera lands in front of whichever side of the box faces the current camera.
const frontViewBoxes = [
    // the small framed photo on top of the music cabinet (only while the cabinet is open)
    { box: cabinetPhotoBox, zone: cabinetPhotoZoneBox, isActive: inCabinetNow },
]

// Buttons: only react while isActive() is true.
const inCabinet = () => cabinetUsable()
const buttons = [
    { box: shirtBox,         isActive: () => state.doorOpen, onClick: visitCloset },
    { box: youtubeButtonBox, isActive: () => state.tvOn,     onClick: () => window.location.assign(URLS.youtube) },

    { box: ejectButtonBox,   isActive: inCabinet, onClick: ejectCassette },
    { box: playButtonBox,    isActive: inCabinet, onClick: pressPlay },
    { box: pauseButtonBox,   isActive: inCabinet, onClick: pressPause },
    { box: volumeUpBox,      isActive: inCabinet, onClick: pressVolumeUp },
    { box: volumeDownBox,    isActive: inCabinet, onClick: pressVolumeDown },

]

// ---- the 3D "+" button (add your own cassette) ----
// Stands where the first top-compartment tape would be, facing the cabinet camera.
// The + stands outside the cabinet, to the left of it (as seen from the cabinet view), about level with the top compartment.
// (cabinet-model point -> room: the cabinet sits at x 2.38, z -0.5935, turned -1.3 rad, mirrored in x, scaled by CABINET_SCALE)
const PLUS_BESIDE_CABINET = 0.09                 // room units of air between the cabinet's left side and the +
const plusSpot = (() => {
    const yaw = -1.3, cos = Math.cos(yaw), sin = Math.sin(yaw)
    const lx = 0.88, lz = 0.94                   // the cabinet's front-left corner (model units)
    const X = -lx * CABINET_SCALE, Z = lz * CABINET_SCALE
    const out = new THREE.Vector3(2.38 + CABINET_DX + X * cos + Z * sin, 0, -0.5935 - X * sin + Z * cos)
    const left = new THREE.Vector3(-CABINET_SCALE * cos, 0, CABINET_SCALE * sin).normalize()   // the way +x of the model points (= left on screen)
    out.addScaledVector(left, PLUS_BESIDE_CABINET)
    out.y = CASSETTES[0].button.position[1] + TOP_ROW_LIFT_WORLD
    return out
})()
const plusMaterial = new THREE.MeshBasicMaterial({ color: 'red' })   // same colours as the "back" text: red, green when hovered
const plusButton3D = new THREE.Group()
plusButton3D.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, 0.012), plusMaterial),
    new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.05, 0.012), plusMaterial))
plusButton3D.position.copy(plusSpot).y += 0.01   // (stands on the shelf, not in it)
plusButton3D.lookAt(new THREE.Vector3(...CAMERA_VIEWS.cabinet.position).setY(plusSpot.y))
plusButton3D.visible = false
scene.add(plusButton3D)

const plusBox = makeHitbox(buttonBoxMaterial, [0.08, 0.08, 0.03], plusButton3D.position.toArray(), [0, plusButton3D.rotation.y, 0])
const plusAvailable = () => customAllowed() && cabinetUsable() && !state.loadedCassette && userTapes.defs.length < MAX_USER_TAPES
buttons.push({ box: plusBox, isActive: plusAvailable, onClick: () => (tapeWindow.open ? closeTapePanel() : openTapePanel()) })   // + again closes the window

// grows a little and brightens while hovered
let plusGrow = 0
function updatePlusButton(hovered, dt) {
    plusButton3D.visible = plusAvailable()
    plusGrow += ((hovered ? 1 : 0) - plusGrow) * Math.min(1, dt * 14)
    plusButton3D.scale.setScalar(1 + 0.3 * plusGrow)
    plusMaterial.color.set(hovered ? 'green' : 'red')
}

// fixed buttons + one per cassette (the cassette list can change live)
const allButtons = () => [...buttons, ...cassettes.map((tape) => tape.button)]

// Returns the nearest entry from `entries` that the mouse ray touches (or null).
function nearestHit(entries) {
    if (entries.length === 0) return null
    const hits = raycaster.intersectObjects(entries.map((entry) => entry.box))
    if (hits.length === 0) return null
    return entries.find((entry) => entry.box === hits[0].object)
}

// The hover check runs every frame, but when the mouse and the camera have not moved the answer is the same: the last one is reused (looked at again at least 8 times a second,
// in case a door or the cabinet opened in the meantime).
let pickCache = null, pickKey = '', pickAt = 0
function pickUnderMouseCached() {
    raycaster.setFromCamera(mouse, camera)                 // (other code reads this ray after the hover check)
    const now = performance.now(), p = camera.position, q = camera.quaternion
    const key = mouse.x + ',' + mouse.y + ',' + p.x + ',' + p.y + ',' + p.z + ',' + q.x + ',' + q.y + ',' + q.z + ',' + q.w + ',' + camera.fov + ',' + tapeWindow.pointerInside
    if (pickCache && key === pickKey && now - pickAt < 125) return pickCache
    pickKey = key; pickAt = now
    return (pickCache = pickUnderMouse())
}
// One ray -> what is under the mouse right now.
function pickUnderMouse() {
    if (tapeWindow.pointerInside) return { world: null, button: null }   // the mouse is on the add-cassette window
    raycaster.setFromCamera(mouse, camera)
    return {
        // inside the cabinet only the cabinet's own boxes count: the room behind it (window, door, TV...) can't be hit or clicked from there
        world: nearestHit(worldTargets.filter((target) => (!target.isActive || target.isActive()) && (!state.cabinetOpen || cabinetViewBoxes.includes(target.box)))),
        button: nearestHit(allButtons().filter((button) => button.isActive())),
    }
}

window.addEventListener('click', () => {
    if (inChatRoom()) return
    if (performance.now() < suppressClickUntil) return   // that was the end of a drag, not a click
    const { world, button } = pickUnderMouse()
    if (button) button.onClick()
    if (world) world.onClick()
})

// ---- per-frame hover feedback (cursor, colours, tape lift) ----
let hoveredWorld = null
let hoveredButton = null
let currentCursor = ''

// The pointing-hand cursor is only for things you can press. In the cabinet that means the console buttons,
// the tapes and the back button (not the console body, the photo or the empty shelf).
function pressableUnderMouse() {
    if (hoveredButton) return true
    if (frameHoldable() && frameUnderMouse()) return true      // the photo on the cabinet can be picked up
    if (!hoveredWorld) return false
    if (state.cabinetOpen) return hoveredWorld.box === cabinetBox
    return true
}

function updateHover(dt) {
    const previousButton = hoveredButton
    ;({ world: hoveredWorld, button: hoveredButton } = pickUnderMouseCached())

    // little tick sound when the mouse enters a button
    if (hoveredButton && !previousButton) {
        const tick = sfx.hoverTick.cloneNode()
        tick.volume = 0.2
        tick.play()
    }

    // cursor
    const cursor = drag.tape
        ? 'grabbing'
        : pressableUnderMouse()
            ? 'url("./imges/mouse1.png"), auto'
            : 'url("./imges/mousemain.png"), auto'
    if (cursor !== currentCursor) {
        document.body.style.cursor = cursor
        currentCursor = cursor
    }

    // debug box colours (all boxes of one colour share one material)
    worldBoxMaterial.color.set(hoveredWorld ? 'green' : 'red')
    buttonBoxMaterial.color.set(hoveredButton ? 'green' : 'blue')

    // highlight the model parts that act as buttons
    if (state.doorOpen && shirt)    shirt.material.color.set(hoveredButton?.box === shirtBox ? 'yellow' : 'green')
    if (state.tvOn && tvBorder)     tvBorder.material.color.set(hoveredButton?.box === youtubeButtonBox ? 'green' : 'red')
    if (state.tvOn && tvBackButton) tvBackButton.material.color.set(hoveredWorld?.box === tvBox ? '#37e04a' : BACK_TEXT_COLOR)
    if (state.cabinetOpen && cabinetBackButton) {
        cabinetBackButton.material.color.set(hoveredWorld?.box === cabinetBox ? 'green' : 'red')
    }

    updateCassetteHover(hoveredButton?.box, dt)
    updatePlusButton(hoveredButton?.box === plusBox, dt)
}


// =====================================================================
// 10b. DISCORD HOVER TEXT
//      Hovering the Discord photo types "Join our Discord?" next to the mouse
//      (with a blinking cursor). The text follows the mouse while the photo is
//      hovered and breaks up into particles when the mouse leaves it.
//      The text is made of three.js points drawn in a flat 2D scene on top of the room.
// =====================================================================
const DISCORD_TEXT = {
    text: 'Join our Discord?',
    font: '500 19px Arial, Helvetica, sans-serif',
    color: [1, 1, 1],       // text colour (rgb 0-1)
    glow: [0.9, 0.92, 1],       // soft blurple halo behind it
    offset: [14, 16],               // pixels from the mouse
    followSpeed: 16,                // higher = sticks to the mouse harder
    typeDelay: [8, 22],           // ms between letters (random in this range)
    dissolveMs: 900,               // how long the particles take to blow away
    pointSize: 2.3,
    sampleStep: 1,                  // pixels between particles (smaller = denser)
}

const discordFx = { scene: new THREE.Scene(), camera: new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10), sample: null, active: null, dissolving: [], width: 0, height: 0 }

// Draws the text once onto a canvas and turns every solid pixel into a particle.
function sampleDiscordText() {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    ctx.font = DISCORD_TEXT.font
    const pad = 6
    const letters = [...DISCORD_TEXT.text]
    const prefix = letters.map((_, i) => ctx.measureText(DISCORD_TEXT.text.slice(0, i)).width)   // x where each letter starts
    const width = Math.ceil(ctx.measureText(DISCORD_TEXT.text).width) + pad * 2
    const height = 30
    canvas.width = width
    canvas.height = height
    ctx.font = DISCORD_TEXT.font
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff'
    ctx.fillText(DISCORD_TEXT.text, pad, height / 2 + 1)
    const pixels = ctx.getImageData(0, 0, width, height).data

    const position = [], letter = [], random = []
    const step = DISCORD_TEXT.sampleStep
    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            if (pixels[(y * width + x) * 4 + 3] < 110) continue
            let index = 0
            while (index + 1 < letters.length && prefix[index + 1] + pad <= x) index++
            position.push(x, y, 0)
            letter.push(index)
            random.push(Math.random(), Math.random(), Math.random())
        }
    }
    return {
        width, height, pad, prefix, total: letters.length, textWidth: width - pad * 2,
        position: new Float32Array(position), letter: new Float32Array(letter), random: new Float32Array(random),
    }
}

const discordParticleShader = {
    vertexShader: `
        attribute float aLetter;
        attribute vec3 aRandom;
        uniform float uTyped;       // letters typed so far (fractional = the newest one popping in)
        uniform float uDissolve;    // 0 = intact, 1 = gone
        uniform float uSize;
        uniform float uTime;
        varying float vAlpha;
        void main() {
            float born = clamp(uTyped - aLetter, 0.0, 1.0);
            vec3 p = position;
            vec2 dir = normalize(aRandom.xy * 2.0 - 1.0 + 0.001);
            float d = uDissolve;
            // blow away: outward, drifting up, with a little swirl
            p.xy += dir * vec2(1.0, 0.35) * (d * 10.0 + d * d * 38.0) * (0.35 + aRandom.z);
            p.y -= d * d * 10.0 * (0.3 + aRandom.x);
            p.x += sin(uTime * 3.0 + aRandom.y * 6.28) * d * 4.0;
            // newest letter pops in from slightly above
            p.y -= (1.0 - born) * 3.0;
            vAlpha = (d > 0.0 && aRandom.z > 0.55 ? 0.0 : 1.0) * step(0.0001, born) * (0.35 + 0.65 * born) * (1.0 - smoothstep(0.15, 1.0, d));
            gl_PointSize = uSize * (1.0 - 0.55 * d) * (0.7 + 0.3 * born) * (1.0 + d * aRandom.z);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
    fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uGlow;
        uniform float uAlpha;
        varying float vAlpha;
        void main() {
            float dist = length(gl_PointCoord - 0.5);
            if (dist > 0.5) discard;
            float core = smoothstep(0.5, 0.2, dist);
            vec3 color = mix(uGlow, uColor, core);
            gl_FragColor = vec4(color, vAlpha * uAlpha * (0.25 + 0.75 * core));
        }`,
}

function startDiscordText() {
    if (!discordFx.sample) discordFx.sample = sampleDiscordText()
    const sample = discordFx.sample

    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(sample.position, 3))
    geometry.setAttribute('aLetter', new THREE.BufferAttribute(sample.letter, 1))
    geometry.setAttribute('aRandom', new THREE.BufferAttribute(sample.random, 3))
    // two layers of the same particles: a larger dark one underneath (so the text reads on any
    // background) and the light text on top
    const makeMaterial = (size, color, glow, alpha) => new THREE.ShaderMaterial({
        vertexShader: discordParticleShader.vertexShader,
        fragmentShader: discordParticleShader.fragmentShader,
        uniforms: {
            uTyped: { value: 0 }, uDissolve: { value: 0 }, uTime: { value: 0 }, uSize: { value: size }, uAlpha: { value: alpha },
            uColor: { value: new THREE.Vector3(...color) }, uGlow: { value: new THREE.Vector3(...glow) },
        },
        transparent: true, depthTest: false, depthWrite: false,
    })
    const shadowMaterial = makeMaterial(DISCORD_TEXT.pointSize * 2.0, [0, 0, 0], [0, 0, 0], 0.85)
    const material = makeMaterial(DISCORD_TEXT.pointSize, DISCORD_TEXT.color, DISCORD_TEXT.glow, 1)
    const shadowPoints = new THREE.Points(geometry, shadowMaterial)
    const points = new THREE.Points(geometry, material)
    shadowPoints.frustumCulled = points.frustumCulled = false

    // the blinking text cursor
    const cursor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 21), new THREE.MeshBasicMaterial({ color: new THREE.Color(...DISCORD_TEXT.color), depthTest: false, transparent: true }))
    cursor.position.z = 0.1

    const group = new THREE.Group()
    group.add(shadowPoints, points, cursor)
    discordFx.scene.add(group)

    const instance = {
        group, points, cursor, material, shadowMaterial, geometry,
        typed: 0, nextTypeAt: performance.now() + 30, lastTypedAt: performance.now(),
        x: null, y: null, leftAt: 0,
    }
    discordFx.active = instance
    return instance
}

function disposeDiscordText(instance) {
    discordFx.scene.remove(instance.group)
    instance.geometry.dispose()
    instance.material.dispose()
    instance.shadowMaterial.dispose()
    instance.cursor.geometry.dispose()
    instance.cursor.material.dispose()
}

// Types one letter now and then, like a person: uneven speed, pauses after spaces and before the "?".
function typeNextLetter(instance, now) {
    const sample = discordFx.sample
    if (instance.typed >= sample.total || now < instance.nextTypeAt) return
    const letter = DISCORD_TEXT.text[instance.typed]
    instance.typed++
    instance.lastTypedAt = now
    const [min, max] = DISCORD_TEXT.typeDelay
    let delay = min + Math.random() * (max - min)
    if (letter === ' ') delay += 6 + Math.random() * 14
    if (DISCORD_TEXT.text[instance.typed] === '?') delay += 15
    if (Math.random() < 0.08) delay += 25 + Math.random() * 25   // a little hesitation
    instance.nextTypeAt = now + delay
}

// Called every frame (after the room is drawn). `hovering` = the mouse is on the Discord photo.
function updateDiscordText(dt, hovering) {
    const now = performance.now()
    const width = window.innerWidth
    const height = window.innerHeight

    if (hovering && !discordFx.active) startDiscordText()
    if (!hovering && discordFx.active) {
        // the mouse left the photo: this text stays where it is and blows apart
        const instance = discordFx.active
        discordFx.active = null
        if (instance.typed === 0) disposeDiscordText(instance)
        else {
            instance.leftAt = now
            instance.cursor.visible = false
            discordFx.dissolving.push(instance)
        }
    }
    if (!discordFx.active && discordFx.dissolving.length === 0) return

    // flat pixel-sized camera (y points down)
    if (discordFx.width !== width || discordFx.height !== height) {
        Object.assign(discordFx.camera, { left: 0, right: width, top: 0, bottom: height })
        discordFx.camera.updateProjectionMatrix()
        discordFx.width = width
        discordFx.height = height
    }

    const sample = discordFx.sample
    const mouseX = (mouse.x * 0.5 + 0.5) * width
    const mouseY = (-mouse.y * 0.5 + 0.5) * height

    const instance = discordFx.active
    if (instance) {
        typeNextLetter(instance, now)

        // follow the mouse (smoothly), but stay inside the window
        const targetX = Math.min(mouseX + DISCORD_TEXT.offset[0], width - sample.width - 8)
        const targetY = Math.min(mouseY + DISCORD_TEXT.offset[1], height - sample.height - 8)
        if (instance.x === null) { instance.x = targetX; instance.y = targetY }
        const follow = 1 - Math.exp(-dt * DISCORD_TEXT.followSpeed)
        instance.x += (targetX - instance.x) * follow
        instance.y += (targetY - instance.y) * follow
        instance.group.position.set(instance.x, instance.y, 0)

        const popIn = Math.min(1, (now - instance.lastTypedAt) / 40)
        for (const m of [instance.material, instance.shadowMaterial]) {
            m.uniforms.uTyped.value = instance.typed - 1 + popIn
            m.uniforms.uTime.value = now / 1000
        }
        // cursor: stays solid while typing, then blinks
        const typing = instance.typed < sample.total || now - instance.lastTypedAt < 450
        instance.cursor.visible = typing || Math.floor(now / 520) % 2 === 0
        const typedWidth = instance.typed < sample.total ? sample.prefix[instance.typed] : sample.textWidth
        instance.cursor.position.set(sample.pad + typedWidth + 3, sample.height / 2, 0.1)
    }

    for (let i = discordFx.dissolving.length - 1; i >= 0; i--) {
        const ghost = discordFx.dissolving[i]
        const progress = (now - ghost.leftAt) / DISCORD_TEXT.dissolveMs
        if (progress >= 1) {
            disposeDiscordText(ghost)
            discordFx.dissolving.splice(i, 1)
            continue
        }
        for (const m of [ghost.material, ghost.shadowMaterial]) {
            m.uniforms.uDissolve.value = progress
            m.uniforms.uTime.value = now / 1000
        }
    }

    // draw on top of the room (the room's depth buffer must not hide it)
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(discordFx.scene, discordFx.camera)
    renderer.autoClear = true
}


// =====================================================================
// 11. HEAD CONTROLS
// =====================================================================
document.addEventListener('wheel', (event) => {
    if (inChatRoom()) return
    if (!head || headPhys.mode === 'free' || headPhys.mode === 'broken') return
    const step = HEAD_SPIN_STEP + (event.shiftKey ? HEAD_SPIN_SHIFT_BONUS : 0)
    head.rotation.y += event.deltaY < 0 ? step : -step
})

// hold middle mouse to lift the head
document.addEventListener('mousedown', (event) => {
    if (inChatRoom()) return
    if (event.button === 1 && head && headPhys.mode === 'rest') head.position.y = HEAD_LIFT_Y
})
document.addEventListener('mouseup', (event) => {
    if (event.button === 1 && head && headPhys.mode === 'rest') head.position.y = HEAD_REST_Y
})


// =====================================================================
// 11b. HEAD PHYSICS
//      Press and hold the head to pick it up, move the mouse to carry it, let go to throw it.
//      It is a bouncing, rolling ball (gravity, floor, walls, ceiling, the pedestal).
//      Hit anything faster than `breakSpeed` and it shatters; after a moment a new head
//      floats down from the ceiling onto the pedestal.
//      (Furniture other than the pedestal is not solid.)
// =====================================================================
const HEAD_PHYSICS = {
    radius: 0.235,            // size of the ball that stands in for the head
    centerLocal: new THREE.Vector3(0, 0.24, 0),   // the ball's centre, relative to the head model's origin (set per head, see HEADS)
    gravity: 9.8,
    bounce: 0.38,             // 0 = thud, 1 = perfect bounce
    breakSpeed: 6.2,          // m/s - hit a surface faster than this and the head breaks
    holdGain: 16,             // how hard the head chases the mouse while held
    maxHoldSpeed: 12,
    throwBoost: 1.25,         // multiplies its speed when you let go
    pinchStiffness: 450,      // how hard the pinched point is pulled to the mouse
    pinchDamping: 32,         // calms the swinging (higher = less wobble)
    maxThrowSpeed: 15,
    floorY: 0.07, wallX: 2.0, wallZMin: -1.78, wallZMax: 2.4, ceilingY: 2.3,
    pillar: { radius: 0.3, bottom: 0.05, top: 1.18 },
    respawnDelayMs: 1700,     // pause after it breaks
    dropFromY: 3.6,           // where the new head starts (above the visible room)
    dropMs: 1700,             // how long the new head takes to float down
    shardCount: 36,
    shardLifeMs: 3400,
}

const headPhys = {
    mode: 'rest',             // 'rest' (on the pedestal), 'free' (physics), 'broken', 'drop' (new head arriving)
    center: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    angVel: new THREE.Vector3(),
    grab: null,               // { plane, offset, target, history }
    restQuat: null,
    sleepTimer: 0,
    lastHitSoundAt: 0,
    dropTime: 0,
    shards: [],
}
const headHittable = () => headPhys.mode !== 'broken'

const _v = new THREE.Vector3()
const _w = new THREE.Vector3()
const _n = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _axis = new THREE.Vector3()
const _yAxis = new THREE.Vector3(0, 1, 0)
const _r = new THREE.Vector3()
const _pv = new THREE.Vector3()
const _f = new THREE.Vector3()

function headCenterNow() {
    return _v.copy(HEAD_PHYSICS.centerLocal).applyQuaternion(head.quaternion).add(head.position).clone()
}

function writeHeadTransform() {
    _v.copy(HEAD_PHYSICS.centerLocal).applyQuaternion(head.quaternion)
    head.position.copy(headPhys.center).sub(_v)
    headBox.position.copy(headPhys.center)
}

// ---- picking it up ----
window.addEventListener('mousedown', (event) => {
    if (inChatRoom()) return
    if (event.button !== 0 || !head || state.leaving || state.cabinetOpen || tapeWindow.pointerInside) return
    if (headPhys.mode !== 'rest' && headPhys.mode !== 'free') return
    mouse.x = event.clientX / sizes.width * 2 - 1
    mouse.y = -(event.clientY / sizes.height) * 2 + 1
    if (pickUnderMouse().world?.box !== headBox) return

    if (headPhys.mode === 'rest') {
        headPhys.restQuat = head.quaternion.clone()
        headPhys.center.copy(headCenterNow())
        headPhys.vel.set(0, 0, 0)
        headPhys.angVel.set(0, 0, 0)
        headPhys.mode = 'free'
    }
    // the head is pinched where you clicked: that point (fixed to the head) follows the mouse
    // and the rest of the head swings and turns around it
    raycaster.setFromCamera(mouse, camera)
    const ray = raycaster.ray
    const ball = new THREE.Sphere(headPhys.center.clone(), HEAD_PHYSICS.radius)
    let pinch = ray.intersectSphere(ball, new THREE.Vector3())
    if (!pinch) pinch = ray.closestPointToPoint(ball.center, new THREE.Vector3()).sub(ball.center).setLength(HEAD_PHYSICS.radius).add(ball.center)
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), pinch)
    const hit = ray.intersectPlane(plane, new THREE.Vector3()) || pinch.clone()
    headPhys.grab = {
        plane, history: [],
        offset: pinch.clone().sub(hit),
        target: pinch.clone(),
        anchorLocal: pinch.clone().sub(ball.center).applyQuaternion(head.quaternion.clone().invert()),   // pinch point, from the head's centre, in the head's own axes
    }
    headPhys.sleepTimer = 0
    suppressClickUntil = performance.now() + 100000   // (cleared on release) - this press is not a click on anything else
    restart(sfx.glassTap)   // (the voice clips play when it breaks, see breakHead)
})

function releaseHead() {
    const grab = headPhys.grab
    if (!grab) return
    headPhys.grab = null
    suppressClickUntil = performance.now() + 250
    // it keeps the speed and spin it had (a flick throws it)
    headPhys.vel.multiplyScalar(HEAD_PHYSICS.throwBoost)
    if (headPhys.vel.length() > HEAD_PHYSICS.maxThrowSpeed) headPhys.vel.setLength(HEAD_PHYSICS.maxThrowSpeed)
}
window.addEventListener('mouseup', (event) => { if (event.button === 0) releaseHead() })
window.addEventListener('blur', releaseHead)

// ---- impacts ----
function headHitSound(speed) {
    const now = performance.now()
    if (speed < 1.2 || now - headPhys.lastHitSoundAt < 140) return
    headPhys.lastHitSoundAt = now
    sfx.glassLand.volume = Math.min(1, 0.3 + speed / 8)   // (the glass tap is only for picking the head up)
    restart(sfx.glassLand)
}

// One surface touching the ball: push it out, bounce it, roll it.
// Returns true if that hit broke the head.
function headContact(normal, penetration) {
    const P = HEAD_PHYSICS
    headPhys.center.addScaledVector(normal, penetration)
    const into = headPhys.vel.dot(normal)
    if (into < 0) {
        const impact = -into
        if (impact > P.breakSpeed) { breakHead(impact); return true }
        const bounce = impact > 1.0 ? P.bounce : 0
        headPhys.vel.addScaledVector(normal, -(1 + bounce) * into)
        headHitSound(impact)
    }
    return false
}

function stepHeadPhysics(h) {
    const P = HEAD_PHYSICS
    const phys = headPhys
    const grab = phys.grab

    phys.vel.y -= P.gravity * h
    if (grab) {
        // a spring between the pinched point and the mouse: it pulls the head along AND turns it around that point
        _r.copy(grab.anchorLocal).applyQuaternion(head.quaternion)                       // centre -> pinched point (world)
        _pv.copy(phys.angVel).cross(_r).add(phys.vel)                                    // how fast the pinched point is moving
        _f.copy(grab.target).sub(_w.copy(phys.center).add(_r))
        if (_f.length() > 1.5) _f.setLength(1.5)
        _f.multiplyScalar(P.pinchStiffness).addScaledVector(_pv, -P.pinchDamping)
        phys.vel.addScaledVector(_f, h)
        phys.angVel.addScaledVector(_v.crossVectors(_r, _f), h / (0.4 * P.radius * P.radius))
        phys.angVel.multiplyScalar(Math.max(0, 1 - 1.2 * h))
        if (phys.vel.length() > P.maxHoldSpeed) phys.vel.setLength(P.maxHoldSpeed)
    }
    phys.center.addScaledVector(phys.vel, h)

    const spin = phys.angVel.length()
    if (spin > 1e-4) {
        _q.setFromAxisAngle(_axis.copy(phys.angVel).divideScalar(spin), spin * h)
        head.quaternion.premultiply(_q).normalize()
    }

    // collect everything the ball is touching this step
    const touching = []
    const c = phys.center
    const R = P.radius
    const add = (nx, ny, nz, pen) => { if (pen > 0) touching.push({ n: new THREE.Vector3(nx, ny, nz), pen }) }
    add(0, 1, 0, P.floorY + R - c.y)
    add(0, -1, 0, c.y + R - P.ceilingY)
    add(1, 0, 0, -P.wallX + R - c.x)
    add(-1, 0, 0, c.x + R - P.wallX)
    add(0, 0, 1, P.wallZMin + R - c.z)
    add(0, 0, -1, c.z + R - P.wallZMax)

    // the pedestal: a vertical cylinder
    const pillar = P.pillar
    const horizontal = Math.hypot(c.x, c.z)
    const nearX = horizontal > pillar.radius ? c.x * pillar.radius / horizontal : c.x
    const nearZ = horizontal > pillar.radius ? c.z * pillar.radius / horizontal : c.z
    const nearY = Math.min(pillar.top, Math.max(pillar.bottom, c.y))
    _w.set(c.x - nearX, c.y - nearY, c.z - nearZ)
    const dist = _w.length()
    if (dist < R) {
        if (dist > 1e-5) touching.push({ n: _w.clone().divideScalar(dist), pen: R - dist })
        else touching.push({ n: new THREE.Vector3(0, 1, 0), pen: pillar.top - c.y + R })
    }

    for (const touch of touching) {
        if (headContact(touch.n, touch.pen)) return
    }

    // friction + rolling on whatever it touches
    for (const touch of touching) {
        _v.copy(phys.vel).addScaledVector(touch.n, -phys.vel.dot(touch.n))            // sliding part
        _w.crossVectors(touch.n, _v).divideScalar(R)                                    // spin of a ball rolling at that speed
        phys.angVel.lerp(_w, Math.min(1, 10 * h))
        phys.vel.addScaledVector(_v, -Math.min(1, 1.6 * h))
    }
    phys.angVel.multiplyScalar(Math.max(0, 1 - 0.5 * h))

    // fall asleep when it has stopped
    if (!grab && touching.length && phys.vel.length() < 0.12 && phys.angVel.length() < 0.4) {
        phys.sleepTimer += h
        if (phys.sleepTimer > 0.4) { phys.vel.set(0, 0, 0); phys.angVel.set(0, 0, 0) }
    } else {
        phys.sleepTimer = 0
    }
}

// ---- breaking ----
function headShardMaterial() {
    let found = null
    head.traverse((o) => { if (!found && o.isMesh) found = Array.isArray(o.material) ? o.material[0] : o.material })
    return found || new THREE.MeshBasicMaterial({ color: 0xcfe8ff })
}
const shardGeometry = new THREE.TetrahedronGeometry(1, 0)

function breakHead(impact) {
    const P = HEAD_PHYSICS
    const phys = headPhys
    phys.grab = null
    phys.mode = 'broken'
    head.visible = false
    suppressClickUntil = performance.now() + 250

    const material = headShardMaterial()
    for (let i = 0; i < P.shardCount; i++) {
        const mesh = new THREE.Mesh(shardGeometry, material)
        const size = 0.018 + Math.random() * 0.04
        mesh.scale.setScalar(size)
        mesh.position.copy(phys.center).add(_v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3))
        mesh.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28)
        roomGroup.add(mesh)
        phys.shards.push({
            mesh, size, age: 0,
            vel: phys.vel.clone().multiplyScalar(0.3).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(2 + Math.random() * 4)),
            spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18),
        })
    }
    phys.vel.set(0, 0, 0)
    phys.angVel.set(0, 0, 0)
    restart(sfx.glassBreak)
    randomFrom(headSounds).play()   // the clips that used to play on every click now play when it breaks
    setTimeout(respawnHead, P.respawnDelayMs)
}

// Use the settings of HEADS[i] for the physics ball and the click-box.
function applyHeadConfig(i) {
    const entry = HEADS[i]
    HEAD_PHYSICS.radius = entry.radius
    HEAD_PHYSICS.centerLocal.set(...entry.center)
    headBox.scale.set(entry.box[0] / 0.42, entry.box[1] / 0.48, entry.box[2] / 0.42)   // (the box is built 0.42 x 0.48 x 0.42)
    headBox.position.set(...entry.boxCenter)
}

// The head that just broke is replaced by the next loaded one in HEADS (looping).
function pickNextHead() {
    for (let step = 1; step <= HEADS.length; step++) {
        const i = (headIndex + step) % HEADS.length
        if (headModels[i]) return i
    }
    return headIndex
}

function respawnHead() {
    const phys = headPhys
    const next = pickNextHead()
    if (headModels[next] !== head) {
        roomGroup.remove(head)
        head = headModels[next]
        roomGroup.add(head)
    }
    headIndex = next
    applyHeadConfig(next)
    head.visible = true
    head.quaternion.copy(phys.restQuat || head.quaternion)
    head.position.set(0, HEAD_PHYSICS.dropFromY, 0)
    phys.dropTime = 0
    phys.mode = 'drop'
}

function updateHeadDrop(dt) {
    const P = HEAD_PHYSICS
    const phys = headPhys
    phys.dropTime += dt * 1000
    const k = Math.min(1, phys.dropTime / P.dropMs)
    const eased = 1 - Math.pow(1 - k, 3)                      // floats down, slowing to a gentle stop
    head.position.set(0, P.dropFromY + (HEAD_REST_Y - P.dropFromY) * eased, 0)
    _q.setFromAxisAngle(_yAxis, (1 - eased) * Math.PI * 2)   // turning slowly as it arrives
    head.quaternion.copy(phys.restQuat).premultiply(_q)
    headBox.position.copy(P.centerLocal).applyQuaternion(head.quaternion).add(head.position)
    if (k >= 1) {
        phys.mode = 'rest'
        head.quaternion.copy(phys.restQuat)
        head.position.set(0, HEAD_REST_Y, 0)
        headBox.position.set(...HEADS[headIndex].boxCenter)
    }
}

function updateShards(dt) {
    const P = HEAD_PHYSICS
    const shards = headPhys.shards
    for (let i = shards.length - 1; i >= 0; i--) {
        const shard = shards[i]
        shard.age += dt * 1000
        shard.vel.y -= P.gravity * dt
        const before = shard.mesh.position.y
        shard.mesh.position.addScaledVector(shard.vel, dt)
        const p = shard.mesh.position
        const onPillar = Math.hypot(p.x, p.z) < P.pillar.radius && before > P.pillar.top - 0.1
        const ground = (onPillar ? P.pillar.top : P.floorY) + shard.size * 0.5
        if (p.y < ground) {
            p.y = ground
            shard.vel.y = Math.abs(shard.vel.y) > 0.8 ? -shard.vel.y * 0.35 : 0
            shard.vel.x *= 0.72
            shard.vel.z *= 0.72
            shard.spin.multiplyScalar(0.6)
        }
        p.x = Math.max(-P.wallX, Math.min(P.wallX, p.x))
        p.z = Math.max(P.wallZMin, Math.min(P.wallZMax, p.z))
        const spin = shard.spin.length()
        if (spin > 1e-3) shard.mesh.quaternion.premultiply(_q.setFromAxisAngle(_axis.copy(shard.spin).divideScalar(spin), spin * dt))

        const fade = (shard.age - P.shardLifeMs) / 700
        if (fade > 0) shard.mesh.scale.setScalar(shard.size * Math.max(0, 1 - fade))
        if (fade >= 1) {
            roomGroup.remove(shard.mesh)
            shards.splice(i, 1)
        }
    }
}

function updateHeadPhysics(dt) {
    updateShards(dt)
    if (!head) return
    if (headPhys.mode === 'drop') return updateHeadDrop(dt)
    if (headPhys.mode !== 'free') return

    const P = HEAD_PHYSICS
    const grab = headPhys.grab
    if (grab) {
        // where the mouse is, on the plane the head was picked up from
        raycaster.setFromCamera(mouse, camera)
        const hit = raycaster.ray.intersectPlane(grab.plane, _w)
        if (hit) {
            grab.target.copy(hit).add(grab.offset)
            grab.target.x = Math.max(-P.wallX + 0.05, Math.min(P.wallX - 0.05, grab.target.x))
            grab.target.y = Math.max(P.floorY + 0.03, Math.min(P.ceilingY - 0.03, grab.target.y))
            grab.target.z = Math.max(P.wallZMin + 0.05, Math.min(P.wallZMax - 0.05, grab.target.z))
            grab.history.push({ t: performance.now(), p: grab.target.clone() })
            if (grab.history.length > 12) grab.history.shift()
        }
    }

    const steps = Math.max(1, Math.ceil(dt / (1 / 120)))
    for (let i = 0; i < steps && headPhys.mode === 'free'; i++) stepHeadPhysics(dt / steps)
    if (headPhys.mode === 'free') writeHeadTransform()
}


// =====================================================================
// 11c. FREE CAMERA  (type "glasshead" anywhere to fly around like in an FPS; Esc goes back)
//   - mouse: look (the cursor is captured; if the browser refuses that, hold left mouse and drag)
//   - W A S D / arrow keys: move,  Space: up,  C: down,  Shift: fast,  mouse wheel: change speed
// =====================================================================
const FREE_CAM = {
    code: 'glasshead',
    fov: 70,              // wide, normal FPS field of view (the room camera is a tight 35)
    // where you appear: in front of the pedestal, looking at the head
    spawn: { x: 0, z: 1.15, yaw: 0, pitch: 0.18 },
    // where you appear when you walk through the grass door in first person: left of the pedestal, looking along the room at the cassette shelf
    doorSpawn: { x: -1.6, z: 0, yaw: -Math.PI / 2, pitch: 0.05 },
    eyeHeight: 1.15,      // standing eye height above the floor (room units; the pedestal is 1.2 tall)
    crouchEyeHeight: 0.62,
    radius: 0.17,         // width of the pill-shaped body
    walkSpeed: 1.5,       // room units per second
    runSpeed: 2.7,        // hold Shift
    crouchSpeed: 0.7,     // hold Ctrl
    jumpHeight: 0.35,     // Space
    gravity: 9.8,
    groundAccel: 14,      // how fast you reach full speed on the ground
    airAccel: 3,          // ...and in the air (little steering while jumping)
    lookSpeed: 0.0022,    // radians per pixel of mouse movement
}
// the room (measured from the 3D model): side walls lean outwards toward the viewer
const FREE_ROOM = {
    floorY: 0.05,
    ceilingY: 2.3,
    backZ: -1.7,
    frontZ: 1.88,          // the new wall behind the camera (measured from the room model)
    wallBase: 2.45, wallSlope: 0.29,        // wall x = +-(wallBase + wallSlope * z)
    pedestal: { x: 0, z: 0, radius: 0.42, top: 1.8 },   // pedestal + head
    boxes: [                                 // solid furniture: [minX, maxX, minY, maxY, minZ, maxZ]
        [2.0 + CABINET_DX, 3.2, -1, 0.7 + CABINET_RISE_WORLD, -1.05, -0.12],    // cassette cabinet (right wall; it is taller now and pulled out a little)
        [2.05, 3.2, 0.95, 1.9, -1.5, -0.5],   // pictures above it
        [0.8, 1.7, -1, 1.0, -1.8, -1.0],      // TV + drawers (back wall)
    ],
}
const freeCam = {
    active: false,
    yaw: 0,
    pitch: 0,
    keys: new Set(),
    pos: new THREE.Vector3(),   // feet position
    vy: 0,
    vx: 0,
    vz: 0,
    onGround: false,
    eye: 1.15,                  // current eye height (smooth crouch)
    jumpHeld: false,
    saved: null,
    typed: '',
    dragging: false,
}
const freeCamForward = new THREE.Vector3()
const freeCamRight = new THREE.Vector3()

function freeCamTyping(target) {
    return target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName || ''))
}

function enterFreeCam(spawn = FREE_CAM.spawn) {
    if (freeCam.active) return
    walkPref.set(true)
    if (state.cabinetOpen) closeCabinet()   // leave the cabinet close-up first
    freeCam.active = true
    fpsMode = true
    freeCam.keys.clear()

    // remember the room camera (the un-zoomed one if a hover zoom is running)
    const useView = hoverCamera.applied
    freeCam.saved = {
        position: useView ? new THREE.Vector3(...currentView.position) : camera.position.clone(),
        quaternion: useView ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...currentView.rotation)) : camera.quaternion.clone(),
        fov: useView ? currentView.fov : camera.fov,
        order: camera.rotation.order,
    }
    hoverCamera.reset()

    // appear in front of the pedestal, looking at the head
    freeCam.pos.set(spawn.x, FREE_ROOM.floorY, spawn.z)
    freeCam.vx = freeCam.vy = freeCam.vz = 0
    freeCam.onGround = true
    freeCam.eye = FREE_CAM.eyeHeight
    freeCam.jumpHeld = false
    freeCam.ignoreKeysUntil = performance.now() + 80   // the last letter of the code word must not start you walking
    freeCam.yaw = spawn.yaw
    freeCam.pitch = spawn.pitch
    camera.rotation.order = 'YXZ'
    camera.position.set(freeCam.pos.x, freeCam.pos.y + freeCam.eye, freeCam.pos.z)
    camera.fov = FREE_CAM.fov
    camera.updateProjectionMatrix()

    document.body.classList.add('freecam')
    showCrosshair(true)
    lockLookPointer()                            // (raw mouse when possible; if it fails: drag to look)
}

function exitFreeCam() {
    if (!freeCam.active) return
    freeCam.active = false
    fpsMode = false
    freeCam.keys.clear()
    freeCam.dragging = false
    if (document.pointerLockElement) document.exitPointerLock()

    camera.rotation.order = freeCam.saved.order
    camera.position.copy(freeCam.saved.position)
    camera.quaternion.copy(freeCam.saved.quaternion)
    camera.fov = freeCam.saved.fov
    camera.updateProjectionMatrix()
    hoverCamera.reset()

    document.body.classList.remove('freecam')
    showCrosshair(false)
}

let crosshairEl = null
function showCrosshair(on) {
    if (!crosshairEl) {
        crosshairEl = document.createElement('div')
        crosshairEl.style.cssText = 'position:fixed;left:50%;top:50%;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;' +
            'background:#fff;border:2px solid #000;box-sizing:border-box;z-index:200;pointer-events:none;box-shadow:0 0 0 1px #fff'
        document.body.appendChild(crosshairEl)
    }
    crosshairEl.style.display = on ? 'block' : 'none'
}

// typing the code word (outside text boxes)
window.addEventListener('keydown', (event) => {
    if (freeCam.active || event.ctrlKey || event.metaKey || event.altKey || freeCamTyping(event.target)) return
    if (event.key.length !== 1) return
    freeCam.typed = (freeCam.typed + event.key.toLowerCase()).slice(-FREE_CAM.code.length)
    if (freeCam.typed === FREE_CAM.code) {
        freeCam.typed = ''
        if (grassWorld && grassWorld.active) {   // on the grass: walk around there instead (and from now on the Character window is unlocked)
            grassWorld.startWalk()
            walkPref.set(true)
            try { localStorage.setItem('gh-chat-character-on', '1') } catch (e) {}
            if (chatWindows) chatWindows.unlockCharacter()
            return
        }
        enterFreeCam()
    }
})

// While flying the mouse is captured and the usual clicks / hovers aim from the CROSSHAIR (screen centre),
// like an FPS. We do that by reporting the centre of the screen as the pointer position to every other handler.
function centreEvent(event) {
    if (!freeCam.active || !document.pointerLockElement) return
    Object.defineProperty(event, 'clientX', { value: sizes.width / 2 })
    Object.defineProperty(event, 'clientY', { value: sizes.height / 2 })
    Object.defineProperty(event, 'pageX', { value: sizes.width / 2 })
    Object.defineProperty(event, 'pageY', { value: sizes.height / 2 })
}
function lockLookPointer() {
    try {
        const r = canvas.requestPointerLock({ unadjustedMovement: true })
        if (r && r.catch) r.catch(() => { try { canvas.requestPointerLock() } catch (e) {} })
    } catch (e) { try { canvas.requestPointerLock() } catch (e2) {} }
}
let rawLookAt = 0      // 'pointerrawupdate' = the mouse moved, right now (not once per drawn frame): less delay; mousemove is the fallback
for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'mousemove', 'pointerrawupdate', 'pointerdown', 'pointerup', 'pointermove']) {
    window.addEventListener(type, (event) => {
        if (!freeCam.active) return
        if (type === 'pointerrawupdate') rawLookAt = performance.now()
        if ((type === 'pointerrawupdate' || (type === 'mousemove' && performance.now() - rawLookAt > 150)) && (document.pointerLockElement || freeCam.dragging)) {
            freeCam.yaw -= event.movementX * FREE_CAM.lookSpeed
            freeCam.pitch -= event.movementY * FREE_CAM.lookSpeed
            freeCam.pitch = Math.max(-1.55, Math.min(1.55, freeCam.pitch))
        }
        if (type === 'mousedown' && event.button === 2 && !document.pointerLockElement) freeCam.dragging = true   // no mouse capture: hold right button to look
        if (type === 'mouseup' && event.button === 2) freeCam.dragging = false
        centreEvent(event)
    }, { capture: true })
}
window.addEventListener('keydown', (event) => {
    if (!freeCam.active) return
    if (event.key === 'Escape') { walkPref.set(false); exitFreeCam(); event.preventDefault(); event.stopPropagation(); return }
    const key = event.code
    if (performance.now() < freeCam.ignoreKeysUntil) return
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].includes(key)) {
        freeCam.keys.add(key)
        event.preventDefault()
        event.stopPropagation()
    }
}, { capture: true })
window.addEventListener('keyup', (event) => { freeCam.keys.delete(event.code) }, { capture: true })
window.addEventListener('blur', () => freeCam.keys.clear())

// pressing Esc releases the mouse capture (the browser eats that key), which also means "go back"
let freeBlurAt = -1e9
window.addEventListener('blur', () => { freeBlurAt = performance.now() })
// a click on the picture takes the mouse back (the Windows key / alt-tab lets go of it without leaving)
window.addEventListener('mousedown', (event) => {
    if (freeCam.active && !document.pointerLockElement && event.button === 0 && event.target === canvas && document.hasFocus()) lockLookPointer()
})
document.addEventListener('pointerlockchange', () => {
    const focusLost = !document.hasFocus() || performance.now() - freeBlurAt < 800      // Windows key, alt-tab...: stay in; only Esc leaves
    if (freeCam.active && !document.pointerLockElement && freeCam.lockWasOn && !focusLost) { walkPref.set(false); exitFreeCam() }
    freeCam.lockWasOn = Boolean(document.pointerLockElement)
})

freeCamExit = exitFreeCam

// push the body (a vertical pill: radius r, from the feet up `height`) out of everything solid
function freeCamCollide(pos, height) {
    const r = FREE_CAM.radius
    const R = FREE_ROOM
    let hitCeiling = false

    // walls (they lean outwards toward the viewer) and the back / front limits
    const halfWidth = R.wallBase + R.wallSlope * pos.z - r
    pos.x = Math.max(-halfWidth, Math.min(halfWidth, pos.x))
    pos.z = Math.max(R.backZ + r, Math.min(R.frontZ - r, pos.z))

    // pedestal (round)
    if (pos.y < R.pedestal.top && pos.y + height > R.floorY) {
        const dx = pos.x - R.pedestal.x, dz = pos.z - R.pedestal.z
        const d = Math.hypot(dx, dz), min = R.pedestal.radius + r
        if (d < min) {
            const nx = d > 1e-5 ? dx / d : 0, nz = d > 1e-5 ? dz / d : 1
            pos.x = R.pedestal.x + nx * min
            pos.z = R.pedestal.z + nz * min
        }
    }

    // furniture boxes
    for (const [x0, x1, y0, y1, z0, z1] of R.boxes) {
        if (pos.y >= y1 - 0.001 || pos.y + height <= y0) continue        // above or below it
        const cx = Math.max(x0, Math.min(x1, pos.x))
        const cz = Math.max(z0, Math.min(z1, pos.z))
        let dx = pos.x - cx, dz = pos.z - cz
        const d = Math.hypot(dx, dz)
        if (d < r) {
            if (d > 1e-5) { pos.x = cx + dx / d * r; pos.z = cz + dz / d * r }
            else {   // centre is inside the box: leave by the nearest side
                const out = [[pos.x - x0, -1, 0], [x1 - pos.x, 1, 0], [pos.z - z0, 0, -1], [z1 - pos.z, 0, 1]].sort((a, b) => a[0] - b[0])[0]
                pos.x += out[1] * (out[0] + r); pos.z += out[2] * (out[0] + r)
            }
        }
    }

    // ceiling
    if (pos.y + height > R.ceilingY) { pos.y = R.ceilingY - height; hitCeiling = true }
    return hitCeiling
}

// =====================================================================
// 11d. OTHER PEOPLE IN THE HOME ROOM
//   Visitors who are walking about in the room (first-person mode, "glasshead") show up to everybody who is looking at the room
//   as see-through figures (40%) with no name. Nothing from the chat room reaches here.
//   Walking mode also carries over: going through the pink door while walking = you walk on the grass; HOME / the grass door = you walk in the room again.
// =====================================================================
const HOME_FIGURE = { opacity: 0.4, height: 0.86 }      // how see-through, and how tall in room units (your eyes are at 1.15)
const homeFigures = new Map()                            // id -> { group, model, target, yaw, targetYaw }
let homePresence = null, homeLastSent = ''

function homeFigureSet(id, p) {
    let f = homeFigures.get(id)
    if (!p) { if (f) { scene.remove(f.group); homeFigures.delete(id) } return }
    if (!f) {
        f = { group: new THREE.Group(), model: null, target: new THREE.Vector3(), yaw: p[3], targetYaw: p[3], fresh: true }
        f.group.visible = false
        scene.add(f.group)
        homeFigures.set(id, f)
        buildCharacter(null).then((model) => {
            if (!homeFigures.has(id) || homeFigures.get(id) !== f) return
            model.group.traverse((o) => {
                if (!o.isMesh) return
                for (const m of [].concat(o.material)) { m.transparent = true; m.opacity = HOME_FIGURE.opacity; m.needsUpdate = true }
            })
            const k = HOME_FIGURE.height / model.height
            model.group.scale.setScalar(k)
            f.model = model; f.group.add(model.group)
        }).catch((e) => console.warn('[home] figure', e))
    }
    f.target.set(p[0], p[1], p[2]); f.targetYaw = p[3]
    if (f.fresh) { f.group.position.copy(f.target); f.yaw = p[3]; f.fresh = false; f.group.visible = true }
}
function updateHomeFigures(dt) {
    for (const f of homeFigures.values()) {
        const bx = f.group.position.x, bz = f.group.position.z
        f.group.position.lerp(f.target, Math.min(1, dt * 10))
        let d = f.targetYaw - f.yaw; d = Math.atan2(Math.sin(d), Math.cos(d))
        f.yaw += d * Math.min(1, dt * 10)
        f.group.rotation.y = f.yaw
        const speed = dt > 0 ? Math.hypot(f.group.position.x - bx, f.group.position.z - bz) / dt : 0
        if (f.model) f.model.update(dt, { speed: speed / (HOME_FIGURE.height / 1.7), airborne: false })
    }
}
// touch-only screens (a tablet, or a phone asking for the desktop site) never fetch the grass / chat in the background: it is a big download and a live connection for something you need a mouse and keyboard for
const TOUCH_ONLY = !!(window.matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches)
function startHome() {
    if (TOUCH_ONLY || CHAT_PAGE || homePresence || (grassWorld && grassWorld.active)) return
    homePresence = startHomePresence({
        url: chatServerUrl(),
        onAll: (list) => { for (const id of [...homeFigures.keys()]) homeFigureSet(id, null); for (const e of list) homeFigureSet(e.id, e.p) },
        onMove: (id, p) => homeFigureSet(id, p),
        onGone: (id) => homeFigureSet(id, null),
    })
}
function stopHome() {
    if (homePresence) { homePresence.stop(); homePresence = null }
    for (const id of [...homeFigures.keys()]) homeFigureSet(id, null)
}
// tell the others where you are (only while you are walking about; null = you stopped)
function sendHomePos() {
    if (!homePresence) return
    const text = freeCam.active ? [freeCam.pos.x, freeCam.pos.y, freeCam.pos.z, freeCam.yaw].map((v) => v.toFixed(3)).join() : ''
    if (text === homeLastSent) return
    homeLastSent = text
    homePresence.sendPos(freeCam.active ? [freeCam.pos.x, freeCam.pos.y, freeCam.pos.z, freeCam.yaw] : null)
}
// show up in the room a few seconds after it has loaded (a page that fails to reach the chat server just has no visitors)
setTimeout(startHome, 3000)

// A page can only capture the mouse right after you press something. After the room reloads (HOME / the grass door) the first key you press
// (W A S D, a letter, Space...) or the first click does it - so you can just start walking. (Esc does not count: it is what lets go of the mouse.)
function grabMouseOnFirstInput(stillWanted) {
    const go = (event) => {
        if (event.type === 'keydown' && event.key === 'Escape') return
        window.removeEventListener('keydown', go, true); window.removeEventListener('pointerdown', go, true)
        if (stillWanted() && !document.pointerLockElement) lockLookPointer()
    }
    window.addEventListener('keydown', go, true)
    window.addEventListener('pointerdown', go, true)
}

// walking carried over from the other side (set by HOME / the grass door, or by the pink door below)
const PREF_KEY = 'gh-walk-pref'      // "I walk about" - set when you start walking anywhere, cleared when you press Esc to stop in the room
const walkPref = {
    get() { try { return sessionStorage.getItem(PREF_KEY) === '1' } catch (e) { return false } },
    set(on) { try { if (on) sessionStorage.setItem(PREF_KEY, '1'); else sessionStorage.removeItem(PREF_KEY) } catch (e) {} },
}
const CARRY_KEY = 'gh-carry-walk'
const carryWalk = {
    set() { try { sessionStorage.setItem(CARRY_KEY, '1') } catch (e) {} },
    take() { try { const v = sessionStorage.getItem(CARRY_KEY); sessionStorage.removeItem(CARRY_KEY); return v === '1' } catch (e) { return false } },
}
window.addEventListener('popstate', () => location.reload())     // Back from /chat: the room again
const carriedWalk = carryWalk.take()
if (carriedWalk && CHAT_PAGE) carryIntoGrass = true
else if (carriedWalk) {
    // back home from the grass: the first person camera is in place from the very first frame (so the room's ordinary camera never flashes by),
    // the mouse is captured by the first click
    try { enterFreeCam(FREE_CAM.doorSpawn) } catch (e) { console.warn('[room] could not start first person right away', e) }
    grabMouseOnFirstInput(() => freeCam.active)
    const wait = setInterval(() => {       // (if that did not work yet, once everything has loaded)
        if (freeCam.active) return clearInterval(wait)
        if (!loadingFinished) return
        clearInterval(wait)
        enterFreeCam(FREE_CAM.doorSpawn)
    }, 200)
}

// /chat: straight onto the grass as soon as the page has loaded (white first, so the room never shows)
if (CHAT_PAGE) {
    whiteFade.style.opacity = '1'
    if (walkPref.get()) carryIntoGrass = true
    const waitChat = setInterval(() => {
        if (!loadingFinished) return
        clearInterval(waitChat)
        loadGrassWorld().then(() => enterGrass()).catch((e) => { console.error('[chat page] the grass could not be shown', e); location.href = '/' })
    }, 150)
}
{
    // Zero lag at the pink door: the grass is loaded and built while the loading screen is up (it is one of the loading bar's tasks).
    // It is also drawn once right here, hidden behind the loading screen, so every shader is compiled and every picture is on the
    // graphics card before anybody clicks anything. The chat code is fetched too.
    ;(TOUCH_ONLY && !CHAT_PAGE ? Promise.reject('touch-only') : loadGrassWorld())
        .then((world) => {
            try {
                const enc = renderer.outputEncoding
                renderer.outputEncoding = THREE.sRGBEncoding        // (the grass is shown like this)
                world.update(0.016)
                renderer.outputEncoding = enc
            } catch (e) { console.warn('[grass] warm-up skipped', e) }
            return import('./chat.js')
        })
        .catch(() => {})
        .finally(() => grassTask.finish())
}

function updateFreeCam(dt) {
    if (!freeCam.active) return
    const C = FREE_CAM, R = FREE_ROOM, k = freeCam.keys
    camera.rotation.set(freeCam.pitch, freeCam.yaw, 0)   // (order is YXZ while flying)
    if (document.pointerLockElement) mouse.set(0, 0)    // aim from the crosshair
    crosshairEl.style.display = document.pointerLockElement ? 'block' : 'none'

    const crouching = k.has('ControlLeft') || k.has('ControlRight')
    const running = (k.has('ShiftLeft') || k.has('ShiftRight')) && !crouching

    // smooth crouch / stand
    const eyeGoal = crouching ? C.crouchEyeHeight : C.eyeHeight
    freeCam.eye += (eyeGoal - freeCam.eye) * Math.min(1, 14 * dt)
    const height = freeCam.eye + 0.1

    // walking: wanted velocity on the floor plane, from the keys and where you look
    let fwd = 0, side = 0
    if (k.has('KeyW') || k.has('ArrowUp')) fwd += 1
    if (k.has('KeyS') || k.has('ArrowDown')) fwd -= 1
    if (k.has('KeyD') || k.has('ArrowRight')) side += 1
    if (k.has('KeyA') || k.has('ArrowLeft')) side -= 1
    const len = Math.hypot(fwd, side) || 1
    const speed = crouching ? C.crouchSpeed : running ? C.runSpeed : C.walkSpeed
    const sin = Math.sin(freeCam.yaw), cos = Math.cos(freeCam.yaw)
    const wantX = ((side * cos) - (fwd * sin)) / len * speed
    const wantZ = ((-side * sin) - (fwd * cos)) / len * speed

    // jump (Space): only from the ground, no flying
    const jump = k.has('Space')
    if (jump && !freeCam.jumpHeld && freeCam.onGround && !crouching) {
        freeCam.vy = Math.sqrt(2 * C.gravity * C.jumpHeight)
        freeCam.onGround = false
    }
    freeCam.jumpHeld = jump

    // step the body in small slices so it never skips through a wall
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)))
    const h = dt / steps
    const pos = freeCam.pos
    for (let i = 0; i < steps; i++) {
        const accel = Math.min(1, (freeCam.onGround ? C.groundAccel : C.airAccel) * h)
        freeCam.vx += (wantX - freeCam.vx) * accel
        freeCam.vz += (wantZ - freeCam.vz) * accel
        freeCam.vy -= C.gravity * h

        const before = pos.y
        pos.x += freeCam.vx * h
        pos.z += freeCam.vz * h
        pos.y += freeCam.vy * h

        // floor, or the top of a piece of furniture
        let floor = R.floorY
        for (const [x0, x1, , y1, z0, z1] of R.boxes) {
            const overX = pos.x > x0 - C.radius * 0.5 && pos.x < x1 + C.radius * 0.5
            const overZ = pos.z > z0 - C.radius * 0.5 && pos.z < z1 + C.radius * 0.5
            if (overX && overZ && before >= y1 - 0.02 && y1 > floor) floor = y1
        }
        if (pos.y <= floor) {
            pos.y = floor
            if (freeCam.vy < 0) freeCam.vy = 0
            freeCam.onGround = true
        } else if (pos.y > floor + 0.002) {
            freeCam.onGround = false
        }

        if (freeCamCollide(pos, height) && freeCam.vy > 0) freeCam.vy = 0
    }

    // fell out of the world (should not happen): back to the normal room view
    if (!Number.isFinite(pos.y) || pos.y < R.floorY - 3) { exitFreeCam(); return }

    camera.position.set(pos.x, pos.y + freeCam.eye, pos.z)
}

// =====================================================================
// 12. ANIMATION LOOP
// =====================================================================
const titleLookTarget = new THREE.Vector3()

const clock = new THREE.Clock()

// The chat's colour picker asks for one pixel of the 3D picture: it is read right after the next frame is drawn (that is the only moment the
// browser lets a page read a WebGL canvas), so there is no screen capture and no lag.
let worldPick = null
// asks for the n x n pixels around a point of the screen: done(Uint8ClampedArray of n*n RGBA) comes right after the next drawn frame
let pickId = 0
const pickWorldPixels = (cx, cy, n, done) => {
    const id = ++pickId
    worldPick = { cx, cy, n, done, id }
    setTimeout(() => { if (worldPick && worldPick.id === id) servePick() }, 250)   // (only for THIS request, and only if no frame came: an old timer must never read the picture at a random moment, that gave black flicker)
}
const pickScratch = document.createElement('canvas')
function servePick() {
    if (!worldPick) return
    const p = worldPick; worldPick = null
    let data = null
    try {
        const n = p.n, r = canvas.getBoundingClientRect()
        const sx = Math.floor((p.cx - r.left) / r.width * canvas.width), sy = Math.floor((p.cy - r.top) / r.height * canvas.height)
        pickScratch.width = pickScratch.height = n
        const g = pickScratch.getContext('2d', { willReadFrequently: true })
        g.clearRect(0, 0, n, n); g.drawImage(canvas, sx - (n >> 1), sy - (n >> 1), n, n, 0, 0, n, n)
        data = g.getImageData(0, 0, n, n).data
        let any = false; for (let i = 3; i < data.length; i += 4) if (data[i]) { any = true; break }
        if (!any) data = null                           // all see-through = the picture was already cleared: not a real reading
    } catch (e) { /* the picture could not be read */ }
    p.done(data)
}
function animate() {
    window.requestAnimationFrame(animate)
    const dt = Math.min(clock.getDelta(), 0.1)   // seconds since last frame

    if (sky)  sky.rotation.z += 0.001
    if (sky2) sky2.rotation.y -= 0.001
    if (shirt) shirt.rotation.y += 0.005

    // title text turns toward the mouse, smoothly
    titleLookTarget.x += (mouse.x - titleLookTarget.x) * 0.1
    titleLookTarget.y += (mouse.y + 2 - titleLookTarget.y) * 0.1
    titleLookTarget.z = camera.position.z
    if (titleText) titleText.lookAt(titleLookTarget)

    if (grassWorld && grassWorld.active) { updateGrassWorld(dt); return }   // we have left the room: only the grass is drawn

    updateHeadPhysics(dt)
    if (!doorScene) updateHover(dt)
    updateHoldFrame(dt)
    updateWind()
    updateSpeakers(dt)
    updateDoorTwo()
    if (!doorScene) updateFreeCam(dt)
    updateHomeFigures(dt)
    sendHomePos()
    updateDoorScene()
    renderer.render(scene, camera)
    servePick()
    updateTapeWindow()
    updateDiscordText(dt, hoveredWorld?.box === discordBox && !state.leaving)
}
animate()


// =====================================================================
// 12b. DEBUG WINDOW SETTINGS STICK - AND SHIP
//     Every number / switch in the debug window (press ",") is remembered in public/devSettings.json.
//     In dev mode a change is written there a moment after you make it, so it comes with `npm run build`;
//     everybody (and the live site) loads that file at start-up. Not saved on purpose: the camera sliders,
//     the red debug boxes and the title box, because those would change what visitors see or how the page is laid out.
// =====================================================================
const GUI_SETTINGS_SKIP = new Set(['title', 'Red Debug', 'cameraX', 'cameraY', 'cameraZ', 'zoom feel (preset)'])

function guiSettingControllers() {
    const counts = {}
    const found = []
    for (const controller of gui.controllersRecursive()) {
        if (!['number', 'boolean', 'string'].includes(typeof controller.getValue())) continue   // buttons are not settings
        if (GUI_SETTINGS_SKIP.has(controller._name) || GUI_SETTINGS_SKIP.has(controller.property)) continue
        const folders = []
        for (let folder = controller.parent; folder && folder !== gui; folder = folder.parent) folders.unshift(folder._title)
        let key = [...folders, controller._name].join('/')
        counts[key] = (counts[key] || 0) + 1
        if (counts[key] > 1) key += '#' + counts[key]
        found.push({ key, controller })
    }
    return found
}

// the values the window has when nothing is saved: only changes from these are written to the file
const guiDefaults = {}
for (const { key, controller } of guiSettingControllers()) guiDefaults[key] = controller.getValue()

let applyingGuiSettings = false
function applyGuiSettings(values) {
    applyingGuiSettings = true
    try {
        for (const { key, controller } of guiSettingControllers()) {
            if (key in values && values[key] !== controller.getValue()) controller.setValue(values[key])
        }
    } finally { applyingGuiSettings = false }
}

let guiSaveTimer = 0
function queueGuiSettingsSave() {
    if (applyingGuiSettings || !devMode) return
    clearTimeout(guiSaveTimer)
    guiSaveTimer = setTimeout(() => {
        const values = {}
        for (const { key, controller } of guiSettingControllers()) {
            if (controller.getValue() !== guiDefaults[key]) values[key] = controller.getValue()
        }
        fetch('/__dev/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scope: 'room', values }) })
            .catch((error) => console.warn('[dev settings] could not save', error))
    }, 500)
}
gui.onChange(queueGuiSettingsSave)

fetch('./devSettings.json?v=' + Date.now(), { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : {}))
    .then((all) => { if (all && all.room) applyGuiSettings(all.room) })
    .catch(() => { /* no saved settings: defaults */ })


// =====================================================================
// 13. LIVE UPDATE OF cassettes.js  (development only)
//     Save cassettes.js while `npm run dev` is running and the tapes
//     update in place - no page reload. (see vite.config.js)
// =====================================================================
const isDevServer = ['localhost', '127.0.0.1'].includes(window.location.hostname)

if (isDevServer) {
    import('/@vite/client')
        .then(({ createHotContext }) => {
            createHotContext('/script.js').on('cassettes-changed', async () => {
                try {
                    const fresh = await import('./cassettes.js?t=' + Date.now())
                    cassetteSettings.defaultInsertedPose = fresh.DEFAULT_INSERTED_POSE
                    cassetteSettings.hoverLift = fresh.HOVER_LIFT
                    cassetteSettings.localYOffset = fresh.LOCAL_Y_OFFSET || 0
                    baseCassetteDefs = fresh.CASSETTES
                    syncCassettes(baseCassetteDefs)
                    console.log('[cassettes] updated live (' + fresh.CASSETTES.length + ' tapes)')
                } catch (error) {
                    console.error('[cassettes] live update failed - fix cassettes.js and save again', error)
                }
            })
        })
        .catch(() => { /* not running under Vite: nothing to do */ })
}
