//import * as CANNON from 'https://unpkg.com/cannon@0.6.2/build/cannon.js';
import * as THREE from 'https://unpkg.com/three@0.127.0/build/three.module.js'
import {GLTFLoader} from 'https://unpkg.com/three@0.127.0/examples/jsm/loaders/GLTFLoader.js'
//import { DAT } from 'https://unpkg.com/dat.gui@0.7.9/build/dat.gui.js'
//import {OrbitControls} from 'https://unpkg.com/three@0.126.1/examples/jsm/controls/OrbitControls.js'
//----------------------------------------------------------------------------------------------------
import GUI from 'https://cdn.jsdelivr.net/npm/lil-gui@0.17/+esm';

let gui = new GUI({ injectStyles: false })





var back = document.createElement("div");

back.className = "popup";
back.style.border = "1px solid black";
back.style.backgroundColor = "white";
back.style.position = "fixed";
back.style.top = "50%";
back.style.left = "50%";
back.style.transform = "translate(-50%, -500%)";
back.style.padding = "0px";
back.style.zIndex = "1000";

var sext  = document.createElement("a");
sext.innerHTML = "back";
sext.style.fontFamily = 'Courier New'
sext.style.display = "block";
sext.style.fontSize = "28px";
sext.style.textAlign = "center";
sext.style.textDecoration = "none";
sext.style.color = "black";

let bCounter = 0


document.addEventListener('mousedown', function(event) {
    if (event.button === 1) {
      event.preventDefault();
    }
  });

$('.tits').css({
    'position': 'fixed',
    'top': '350px'
  });

// ---- loading screen + REAL progress bar ----
// (same system as script.js: every big download registers a task; the bar
//  shows bytes downloaded / bytes expected and the screen goes away when ALL
//  downloads are finished.)
const MIN_LOADING_SCREEN_MS = 1000   // so the bar is seen reaching 100% on a fast connection

const element = document.querySelector('.loader');
const loadingTitle = document.querySelector('.tits h3');   // "loading head.glass!!!!"
const loadingTitleBase = loadingTitle.textContent.trim();
const loadTasks = [];
let barPercent = 0;
let loadingFinished = false;

// estimatedBytes is only used until the server tells us the real size.
function startLoadTask(name, estimatedBytes) {
    const task = { name, loaded: 0, total: estimatedBytes, done: false };
    loadTasks.push(task);

    return {
        onProgress(event) {
            if (event.lengthComputable && event.total > 0) task.total = event.total;
            task.loaded = event.loaded;
            updateLoadingBar();
        },
        finish() {
            task.done = true;
            task.loaded = task.total;
            updateLoadingBar();
        },
        onError(error) {
            console.error('Failed to load "' + name + '"', error);
            this.finish();   // don't leave the loading screen stuck forever
        },
    };
}

function updateLoadingBar() {
    let loaded = 0;
    let total = 0;
    for (const task of loadTasks) {
        total += task.total;
        loaded += Math.min(task.loaded, task.total);
    }
    barPercent = Math.max(barPercent, total ? (loaded / total) * 100 : 0);   // never goes backwards
    element.style.width = barPercent + '%';
    loadingTitle.textContent = loadingTitleBase + ' ' + Math.floor(barPercent) + '%';

    if (!loadingFinished && loadTasks.every((task) => task.done)) {
        loadingFinished = true;
        barPercent = 100;
        element.style.width = '100%';
        loadingTitle.textContent = loadingTitleBase + ' 100%';
        element.classList.add('loader-done');
        setTimeout(hideLoadingScreen, Math.max(0, MIN_LOADING_SCREEN_MS - performance.now()));
    }
}

function hideLoadingScreen() {
    // Everything fades out together; the bar stays full width (no shrinking).
    element.style.opacity = 0;
    document.querySelector('.yes').style.opacity = 0;
    loadingTitle.style.opacity = 0;
    document.querySelector('.tits img').style.opacity = 0;

    console.log('\r\n                                                                           ,\u2584\u2584N\u2592\u2592\u2555\r\n                                                                      ,\u2554\u2566\u2563\u2593\u2563\u2563\u2593\u2592\u2592\u2592\u2592H\r\n                                                                  ,\u2566\u2563\u256C\u256C\u2563\u2563\u2562\u2592\u2592\u2592\u2562\u258C\u2592\u2592\u2591\u2592\u2592\r\n                                                              \u2553\u2584\u256C\u258C\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u256C\u2580\u256C\u2591A\u2592\u2518\r\n    do you want?                                             \u2554\u2584\u2593\u2563\u2563\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2563\u2563\u256C\u2580`\r\n                                                      \u2553\u2584\u2593\u258C\u2563\u256C\u2563\u2563\u2592\u2592\u2592\u2592\u2591\u2592\u2592\u2592\u256C\u255D`\r\n                                                 .\u2554\u2584\u2593\u2593\u258C\u2563\u2563\u2563\u2592\u2563\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u255C`\r\n                          ,\u2553\u2553\u2556\u2565\u2557NH\u2592\u2592\u2592H\u2556     .\u2553\u2584\u2593\u2593\u2593\u258C\u2563\u2563\u256C\u256C\u2592\u2592\u2562\u256C\u2592\u256C\u256C\u255D\u255C`\r\n                  .\u2557\u2563\u256C\u2563\u2563\u2563\u2563\u2563\u2592\u2592\u2563\u2563\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2592\u2562\u2556\u2584\u2593\u2593\u2593\u258C\u2563\u258C\u256C\u256C\u2592\u2592\u2592\u256C\u2592\u2592\u256B\u2593\u2593\u2580\u2320\r\n                 \u00DF\u2592\u2592\u2592\u2592\u2592\u2563\u256B\u2592\u2592\u256B\u2563\u256C\u2592\u2591\u2591\u2591\u2591\u2591\u2592\u2562\u256C\u2593\u258C\u2580\u256C\u2592\u2592\u2592\u2592\u256C\u2563\u2563\u256C\u2563\u256C\u2563\u2593\u2580\u255D\r\n               \u2553\u2551\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2563\u256C\u2592\u2592\u2592\u2592\u2592\u2563\u256C\u2593\u258C\u258C\u2563\u2563\u2563\u2562\u2563\u2563\u2563\u2563\u2563\u2563\u2563\u2593\u2593\u2593\u2580\r\n              @\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u256C\u2593\u258C\u258C\u256C\u2592\u2592\u2592\u2562\u2563\u2563\u2563\u255C\u2592\u2591\u2591\u2591\u2591\u255C\u2562\u2310\r\n            .\u2563\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2563\u2563\u256C\u256C\u2580\u2563\u2563\u256C\u2592\u2563\u2563\u2563\u2563\u256C\u2569\u2592\u2591\u2591`\u2591`   \u2591\u2591\u2551\r\n           ,\u2563\u2592\u2592\u2591\u2591\u2591\u2592\u2592\u256B\u256C\u2563\u2563\u256C\u2592\u2592\u2592\u2592\u2562\u2563\u2563\u2563\u2563\u256C\u2563\u2592\u2591\u2591`` ,    .\u2591\u2591\u256B\r\n          \u2553\u2592\u2592\u2591\u2591\u2592\u256B\u256C\u2563\u256C\u2592\u2592\u2592\u2592\u2592\u2592\u2562\u2563\u2563\u2563\u2563\u2563\u2563\u2592\u2591\u2591`    ,\u2591 .\u2591\u2591\u2591\u2592\u256B\u256CW\r\n         g\u2592\u256C\u2563\u2562\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2562\u2563\u2592\u256C\u2563\u2563\u2563\u2563\u2563\u2568\u2592\u2591\u2591`    .:\u2591\u2591\u2591\u2591\u2591\u2592\u2592\u2592\u2592\u2562\u256C,\r\n        \u2554\u256C\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2563\u2563\u2562\u2562\u2563\u2563\u2563\u2562\u2592\u2591\u2591\"\'\'.\u2500.  ...,\u2591\u2591\u2591\u2591\u2592\u2591\"\u2591\u2591\u2592\u2562\u2563\u256C\u2555\r\n       \u2553\u2592\u2592\u256C\u2563\u2563\u2563\u2563\u2563\u2563\u2563\u2563\u2563\u2563\u2563\u256B\u2592\u2591\u2591``      ```\'\'.,\u2591\u2591\u2591\"`.,,\u2591\u2592\u2592\u2591\u2592\u2563\r\n      ,\u2563\u256C\u2562\u2563\u2563\u2563\u2563\u256C\u2563\u256C\u2563\u2592\u2592\u2592\u2591\u2591\u2591`             ,\u2591\u2591\u2591`  ..,\u2591\u2592\u2591\u2591\u2591\u2591\u2592\u2562\r\n     \u2553\u256C\u256C\u2580\u2580\u2580\u2563\u256C\u2592\u2592\u2592\u2591\u2591\u2591\u2591\u2591\"`             .\u2591\u2518`      .:\u2592\u2591`\':\u2591\u2592\u2563\u2551\r\n    \u250C\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2591:\u2591,           .,\u2591`        .,\u2591\u2591  ..\u2591\u2592\u2592\u2591[\r\n    \u2559\u2592\u2592\u2592\u2592\u2592\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591,\'....  ..,\u2591\u2591`          .\u2591\u2591    .\u2591\u2592\u2591\u2591\u2592\r\n    \u2551\u2592\u2592\u2592\u2591\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591            ,\u2591\u2591   ..,\u2591\u2592`:\u2591`\r\n    ]\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591`          `.,,\u2591\u2591    ,\u2591\u2591\u2592\u2591.,\u2591`\r\n     \u2592\u2592\u2591\u2591\u2591\u2592\u2592\u2592\u2592\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2592\u2591\u2591\u2591\u2591,\'....,......  :\u2591\u2591\"   .,,\u2591\u2591\u2592 .\u2591\u2591,\r\n      \u255C\u2592\u2592\u2592\u2591\u2591\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2591\u2591\u2591\u2591\u2591,,...,::\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2592\u2591.   .,:\u2591\u2591\u2592\u2591 .\u2591\u2591\u255B\r\n        \u2559\u2562\u2563\u2592\u2592\u2591\u2591\u2591,,,,:\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2592\u255C\u2518  .:,:\u2591\u2591\u2591\u2592\u2592\u2591,\u2591\u2591\u2592\u255C\r\n           `\u2559\u2551\u2592\u2592\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2591\u2592\u2592\u2591\u2591\u2591\u2591\u2592\u2592\u2592\u2592\u2592\u2592\u255C\",  ..,,\u2591\u2591\u2592\u2592\u2568\u2591:\u2591\u2591\u2592\u2518\r\n              \u2559\u2592\u2592\u2592\u2592\u2591\u2591\u2591\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2551\u255C\u2591\u2591\u2591\u2591,,\u2591\u2591\u2591\u2591\u2591\u2592\u2592\u2592\u2592\u2591:,\u2591\u2591\u2592\u255C\r\n                \u2514\u255A\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2591\u2591\u2592\u2592\u2592\u2592\u2551\u2551\u2551\u255D\u2568\u2592\u2591\u2591\u2591\u2592\u2592\u2592\u255C`\r\n                   `\u2559\u2559\u255C\u255C\u2559`\u2559\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2592\u2563\u2563\u2562\u2592\u2591\u2591\u2591\u2591\u2592\u2592\u2584\u256C\u2580\r\n                             ``````\u2514\u255D\u2592\u2592\u2592\u2563\u256C\u2569\u255D\'\r\n    \r\n---\r\nhead.glass\r\n');

    setTimeout(() => {
        $('.yes').hide();
        element.style.display = 'none';
    }, 1000);
}


document.addEventListener('contextmenu', function(e) {
    
    bCounter++;
    
    var dontDoThat = document.createElement('nobr');
    
    dontDoThat.innerHTML = 'please dont press and hold';
    dontDoThat.style.color = 'white'

    if(bCounter > 10){
        dontDoThat.innerHTML = 'press and holds = (' + (bCounter) + ')';
    }

    if(bCounter > 100){
        dontDoThat.innerHTML = 'just stop theres nothing to see after this = (' + (bCounter) + ')';
    }
    if(bCounter > 1000){
        dontDoThat.innerHTML = 'why are you doing this??? (' + (bCounter) + ')';
    }
    if(bCounter > 10000){
        dontDoThat.innerHTML = 'ok you are clearly a cheater (' + (bCounter) + ')';
    }
    if(bCounter > 100000){
        dontDoThat.innerHTML = 'you belong in a mental hospital (' + (bCounter) + ')';
    }
    dontDoThat.style.position = 'absolute';
    dontDoThat.style.top = e.clientY - 20 + 'px';
    dontDoThat.style.left = e.clientX + 'px';
    dontDoThat.style.fontSize = '20px';
    console.log(bCounter)

    document.body.appendChild(dontDoThat);
    
    setTimeout(function() {
      document.body.removeChild(dontDoThat);
    }, 1000);

  });



//----------------------------------------------------------------------------------------------------  
var off = new Audio('./audio/off.mp3');
var on = new Audio('./audio/on.mp3');
var pig = new Audio('./audio/pig.mp3');
var windowopen = new Audio('./audio/windowopen.mp3');
var windowclose = new Audio('./audio/windowclose.mp3');
var dooropen = new Audio('./audio/dooropen.mp3');
var doorclose = new Audio('./audio/doorclose.mp3');
var glassTap = new Audio('./audio/glassTap.mp3');
var glassLand = new Audio('./audio/glassLand.mp3');
var glassBreak = new Audio('./audio/duncan-glass-break.mp3');   // the head shattering
glassBreak.volume = 0.25
let headSuppressUntil = 0   // taps are ignored by the room until this time (see head physics)

var justWind = new Audio('./audio/justWind.mp3');
justWind.loop = true

var music = new Audio('./audio/bgmusic.mp3');
music.loop = true

var tvon = new Audio('./audio/tvon.mp3');
var tvoff = new Audio('./audio/tvoff.mp3');

const fontLoader = new THREE.FontLoader()
const canvas = document.querySelector('.webgl')
const scene = new THREE.Scene()
const gltfloader = new GLTFLoader()

// Loads a model, feeds the loading bar, and always marks the task finished
// (even if `setup` throws), so the loading screen can never get stuck.
function loadModel(name, url, estimatedBytes, setup) {
    const task = startLoadTask(name, estimatedBytes);
    gltfloader.load(url, (glb) => {
        try { setup(glb); } finally { task.finish(); }
    }, task.onProgress, (e) => task.onError(e));
}
const colorchange = new THREE.Color(0xff0000)

var danb = new Audio('./audio/danb.mp3');
var dyldisb = new Audio('./audio/dyldisb.mp3');
var gingerb = new Audio('./audio/gingerb.mp3');
var joeyb = new Audio('./audio/joeyb.mp3');
var tylerb = new Audio('./audio/tylerb.mp3');
var toneb = new Audio('./audio/tylerb.mp3');

var beetle1 = new Audio('./audio/beetle1.mp3');
var beetle2 = new Audio('./audio/beetle2.mp3');
var beetle3 = new Audio('./audio/beetle3.mp3');
var beetle4 = new Audio('./audio/beetle4.mp3');
var beetle5 = new Audio('./audio/beetle5.mp3');

var bsong1 = new Audio('./audio/bsong1.mp3');
var bsong2 = new Audio('./audio/bsong2.mp3');
var bsong3 = new Audio('./audio/bsong3.mp3');

var doyouwannabuy = new Audio('./audio/doyouwannabuy.mp3');
doyouwannabuy.loop = true



let GLASSHEADaudio;
let BEETLEaudio;
let SONGaudio;

let codeEnabled = false;

function disableCode() {
  codeEnabled = false;
}

function enableCode() {
  codeEnabled = true;
}










//MATERICAL


const envTask = startLoadTask('env map', 300000);
const ENV = new THREE.TextureLoader().load( './imges/envmaper.jpg', envTask.finish, undefined, (e) => envTask.onError(e) );
ENV.mapping = THREE.SphericalReflectionMapping;
const glass = new THREE.MeshBasicMaterial({color:'green'})

glass.roughness = 0

glass.envMap = ENV
glass.reflectivity = 1
glass.reflective = true
glass.transparent = true
glass.opacity = .8



const m4 = new THREE.MeshBasicMaterial({color: "black"});

const m3 = new THREE.MeshStandardMaterial()
m3.roughness = 0.7

var video = document.getElementById( 'video' );


const videoTask = startLoadTask('tv picture', 400000);
const videoTex = new THREE.TextureLoader().load( './imges/glasshead-youtube.jpg', videoTask.finish, undefined, (e) => videoTask.onError(e) );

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





const videoMat = new THREE.MeshBasicMaterial({map: videoTex,lightMapIntensity : 0})


const textMat = new THREE.MeshBasicMaterial({color: 'white', wireframe: true})

//OBJECTS
    const headBoxGeometry = new THREE.BoxGeometry(.47,.6,.47)
    const invisibleRed = new THREE.MeshBasicMaterial({color: 'red'});
    invisibleRed.visible = false
    invisibleRed.transparent = true
    invisibleRed.opacity = .5

    const headBox = new THREE.Mesh(headBoxGeometry,invisibleRed)
    headBox.position.set(-.65,1.5,-.5)
    headBox.rotation.set(0,1.28,0)
    scene.add(headBox)

    const invisibleblue = new THREE.MeshBasicMaterial({color: 'blue'});
    invisibleblue.visible = false
    invisibleblue.transparent = true
    invisibleblue.opacity = .5

    const ytbuttonGeometry = new THREE.BoxGeometry(.5,.12,.02)
    const ytbuttonBox = new THREE.Mesh(ytbuttonGeometry,invisibleblue)
    ytbuttonBox.position.set(0.57,0.18,-0.36)
    ytbuttonBox.rotation.set(0,5,0)
    scene.add(ytbuttonBox)

    const shirtGeometry = new THREE.BoxGeometry(.5,.6,.02)
    const shirtBox = new THREE.Mesh(shirtGeometry,invisibleblue)
    shirtBox.position.set(0,1,-2.6752665042877197)
    scene.add(shirtBox)

    const pictureBoxGeometry = new THREE.BoxGeometry(.60,1,.1)
    const pictureBox = new THREE.Mesh(pictureBoxGeometry,invisibleRed)
    pictureBox.position.set(-0.73,2.8,0.0)
    pictureBox.rotation.set(0,-1.8,0)
    scene.add(pictureBox)


    const tvBoxGeometry = new THREE.BoxGeometry(.65,.6,.16)
    const tvBox = new THREE.Mesh(tvBoxGeometry,invisibleRed)
    tvBox.position.set(0.6,0.4,-0.30)
    tvBox.rotation.set(0,2,0)
    scene.add(tvBox)

    const doorBoxGeometry = new THREE.BoxGeometry(.80,2,.16)
    const doorBox = new THREE.Mesh(doorBoxGeometry,invisibleRed)
    doorBox.position.set(0,.9,-1.8)
    scene.add(doorBox)

    const windowBoxGeometry = new THREE.BoxGeometry(.85,.69,.1)
    const windowBox = new THREE.Mesh(windowBoxGeometry,invisibleRed)
    windowBox.position.set(.8,1.35,-1)
    windowBox.rotation.set(0,-1.25,0)
    scene.add(windowBox)

    const discordBoxGeometry = new THREE.BoxGeometry(.23,.23,.16)
    const discordBox = new THREE.Mesh(discordBoxGeometry,invisibleRed)
    discordBox.position.set(0.42,2.18,-1.79)
    gui.add(discordBox.position, 'y', -2, Math.PI).name('DISCORDY')
    gui.add(discordBox.position, 'x', -2, Math.PI).name('DISCORDX')
    gui.add(discordBox.position, 'z', -5, Math.PI).name('DISCORDZ')
    scene.add(discordBox)

    const textArray = ["GLASSHEAD","GLASSHEAD","GLASSHEAD","GLASSHEAD","GLASSHEAD","GLASSHEAD","head.glass","I love GLASSHEAD","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass","head.glass"];
    const textString = textArray[Math.floor(Math.random() * textArray.length)];

   
let text;
const fontTask = startLoadTask('title font', 63000);
fontLoader.load('/font/helvetiker_regular.typeface.json',(font) =>{
    try {
    const textgeo = new THREE.TextGeometry(textString,{
        font: font,
        size: 0.6,
        height: 0.2,
        curveSegments: .1,
        bevelEnabled: false,
        })
            
    text = new THREE.Mesh(textgeo,textMat)
        textgeo.center()
        scene.add(text)
        text.position.set(0,.1,.5)
        const size = .15
        text.scale.set(size,size,size)  

              
    } finally { fontTask.finish(); }
        }, fontTask.onProgress, (e) => fontTask.onError(e))


let room;
let door;
let pillar;
let Room;
let sky;
let sky2;
let outside;
let blinds;
let blindsopen;
let shirt;
let photo;

  
loadModel('room', './objects/mobileroomofstuff.gltf', 25235920, function(glb){

    room = glb.scene;
    
    
    
    groop1.add(room)
    Room = room.getObjectByName("Room");
    room.matrixAutoUpdate = false

    outside = room.getObjectByName("Window");

    shirt = room.getObjectByName("shirt");
    
    blinds = room.getObjectByName("blinds");

    blindsopen = room.getObjectByName("blindsopen");

    photo = room.getObjectByName('beetle');
    console.log(photo.position)
    blindsopen.visible = false

    sky = room.getObjectByName("sky");
    sky2 = room.getObjectByName("sky2");
    //console.log(sky2.position)
    pillar = room.getObjectByName("Pillar");
    

    door = room.getObjectByName("Door");   
    try { setupDoorTwo(room) } catch (e) { console.warn("[door two]", e) }

 

    

});


// =====================================================================
//  THE SMALL PINK DOOR (the chat room door): coloured like the one on the desktop site; tap it and it swings open, you go through it
//  into the white, and the chat room (/chat) opens. Same recolouring + same swing as public/script.js.
// =====================================================================
const DOOR2 = { hue: 0.4, saturation: 0.83, value: 1 }      // (the same as the desktop door)
let door2 = null
let door2Box = null
let doorScene = null
const rotateAxisY = new THREE.Vector3(0, 1, 0)
const doorTurn = new THREE.Quaternion(), doorLookHelper = new THREE.PerspectiveCamera()
const DOOR_SCENE = { openDegrees: 100, swingTime: 1.1, moveTime: 2.4, fovTo: 55, through: 0.9, whiteStart: 1.85, whiteTime: 0.5 }
const easeSine = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x))
const easeInOutCubic = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const easeOutCubic = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3))
const whiteFade = document.createElement('div')
whiteFade.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#fff;opacity:0;pointer-events:none;z-index:2147483000'
document.body.appendChild(whiteFade)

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
    if (!door2) return
    door2.traverse((o) => {
        if (!o.isMesh) return
        const recolour = (material) => {
            if (!material.map || !material.map.image) return material
            try {
                const copy = material.clone()           // (its OWN copy: the big door shares the same picture and must stay as it is)
                copy.map = recolouredTexture(material.map, DOOR2)
                copy.needsUpdate = true
                return copy
            } catch (e) { console.warn('[door two] could not recolour', e); return material }
        }
        o.material = Array.isArray(o.material) ? o.material.map(recolour) : recolour(o.material)
    })
    groop1.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(door2)
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3())
    door2Box = new THREE.Mesh(new THREE.BoxGeometry(size.x + 0.08, size.y + 0.04, size.z + 0.08), invisibleRed)   // (a little bigger than the door: easy to hit with a finger)
    door2Box.position.copy(centre)
    scene.add(door2Box)
}

// a dark corridor behind the doorway: the opened door shows darkness, not the wall
function makeDarkDoorway(centre, out, width, height) {
    const group = new THREE.Group()
    const black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const look = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), black)
    panel.position.copy(centre).addScaledVector(out, 0.004); panel.quaternion.copy(look); panel.visible = false
    group.userData.panel = panel
    const depth = 4
    const corridor = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, height + 0.3, depth), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide }))
    corridor.position.copy(centre).addScaledVector(out, depth / 2 + 0.01); corridor.quaternion.copy(look); corridor.visible = false
    group.userData.corridor = corridor
    group.add(panel, corridor)
    scene.add(group)
    return group
}

function startDoorScene() {
    if (doorScene || !door2) return
    groop1.updateMatrixWorld(true)
    const parent = door2.parent
    let doorMesh = null
    door2.traverse((o) => { if (!doorMesh && o.isMesh) doorMesh = o })
    if (!doorMesh) return
    doorMesh.geometry.computeBoundingBox()
    const bb = doorMesh.geometry.boundingBox
    const pos0 = door2.position.clone(), quat0 = door2.quaternion.clone()
    const edge = (x, y) => new THREE.Vector3(x * door2.scale.x, y * door2.scale.y, 0).applyQuaternion(quat0).add(pos0)
    const midY = (bb.min.y + bb.max.y) / 2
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
    const start = camera.position.clone(), forward = camera.getWorldDirection(new THREE.Vector3())
    const eye = centre.clone(), dist = start.distanceTo(eye)
    const path = new THREE.CubicBezierCurve3(start, start.clone().addScaledVector(forward, dist * 0.3), eye.clone().addScaledVector(out, -dist * 0.4), eye.clone().addScaledVector(out, DOOR_SCENE.through))
    const gaze = new THREE.QuadraticBezierCurve3(start.clone().addScaledVector(forward, dist), eye.clone(), eye.clone().addScaledVector(out, 4))
    doorScene = { t0: performance.now(), last: performance.now(), pos0, quat0, hinge, sign, path, gaze, dark, fov0: camera.fov, look: new THREE.Quaternion().copy(camera.quaternion), gone: false }
    try { dooropen.pause(); dooropen.currentTime = 0; dooropen.play().catch(() => {}) } catch (e) {}
}

function updateDoorScene() {
    const d = doorScene
    if (!d) return
    const D = DOOR_SCENE, now = performance.now(), t = (now - d.t0) / 1000
    const dt = Math.min(0.05, (now - d.last) / 1000); d.last = now
    const a = d.sign * THREE.MathUtils.degToRad(D.openDegrees) * easeOutCubic(t / D.swingTime)
    doorTurn.setFromAxisAngle(rotateAxisY, a)
    door2.quaternion.copy(doorTurn).multiply(d.quat0)
    door2.position.copy(d.pos0).sub(d.hinge).applyQuaternion(doorTurn).add(d.hinge)
    d.dark.userData.panel.visible = d.dark.userData.corridor.visible = Math.abs(a) > 0.04
    const u = easeInOutCubic(t / D.moveTime)
    camera.position.copy(d.path.getPoint(u))
    doorLookHelper.position.copy(camera.position)
    doorLookHelper.lookAt(d.gaze.getPoint(Math.min(1, u * 1.1)))
    d.look.slerp(doorLookHelper.quaternion, 1 - Math.exp(-14 * dt))
    camera.quaternion.copy(d.look)
    camera.fov = d.fov0 + (D.fovTo - d.fov0) * u
    camera.updateProjectionMatrix()
    const w = easeSine((t - D.whiteStart) / D.whiteTime)
    whiteFade.style.opacity = String(w)
    if (w >= 1 && !d.gone) { d.gone = true; location.href = '/chat' }       // all white: the chat room
}
// (coming back with the browser's Back button: the page is shown again as it was, so put the room back)
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload() })

// Every head model. The first one starts on the pedestal; each time a head breaks, the NEXT one in this list
// drops in (and after the last it starts again from the first). To add a head: put its .gltf in public/objects
// and add a line here.
//   radius / center = the ball that stands in for the head in the physics (centre is relative to the model's origin)
//   boxScale = size of the tap box compared with the first head's
const HEADS = [
    { file: './objects/glasshead.gltf', bytes: 579661, radius: 0.23,  center: [0, 0.27, 0],     boxScale: [0.95, 1.15, 1.1] },
    { file: './objects/head.gltf',  bytes: 3499951, radius: 0.235, center: [0, 0.24, 0],     boxScale: [1, 1, 1] },
    { file: './objects/head2.gltf', bytes: 68152,   radius: 0.32,  center: [0, 0.32, -0.17], boxScale: [1.15, 0.8, 1.15] },
    { file: './objects/memehead.gltf', bytes: 10165, radius: 0.23, center: [0, 0.27, 0],   boxScale: [0.95, 1.15, 1.1] },
]
const headModels = [];   // the loaded model of each entry in HEADS
let headIndex = 0;       // which one is out right now
let head;
HEADS.forEach(function(entry, i){
    loadModel(i === 0 ? 'head' : 'head ' + (i + 1), entry.file, entry.bytes, function(glb){
        headModels[i] = glb.scene;
        if (i !== 0) return;

        head = glb.scene;

        head.position.copy({ x: -0.60, y: 1.16, z: -.65 })
        head.rotation.set(0,1,0)
        //head.traverse((o) => {if (o.isMesh) o.material.o = glass;});

        groop1.add(head)
        applyHeadConfig(0)
    });
});

let TV;
let screen;
let backTV;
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
let glassheadborder
let glassheadtext

loadModel('tv', './objects/mobileTV.gltf', 634458, function(glb){
    TV = glb.scene;
    screen = TV.getObjectByName("TVSCREEN");
    fitPictureToScreen(screen, videoTex);

    backTV = TV.getObjectByName("back");
    outlineBackText(backTV, 0.18)
    backTV.position.y += 0.023   // top-left corner of the TV: half on the screen, half on the frame
    backTV.visible = false

    glassheadborder = TV.getObjectByName("glassheadborder");
    glassheadborder.visible = false

    glassheadtext = TV.getObjectByName("glassheadtext");
    glassheadtext.material.emissive.set('white')
    glassheadtext.visible = false

    
    groop1.add(TV)

});


function headspin(){

    if(sky)sky.rotation.z += .001
    if(sky2)sky2.rotation.z += .001
    
}

const groop1 = new THREE.Group()
scene.add(groop1)
    

//LIGHTS
for(let i = 0; i< 3; i++){
    const light3 = new THREE.DirectionalLight(0xffffff, .45)  
    const lightHelper = new THREE.PointLightHelper(light3);
    
    light3.position.x = (Math.random() - 0.5 * .1)
    light3.position.z = 3.5
    light3.position.y = 2
    //scene.add(lightHelper)
    scene.add(light3)

    const lightPoint = new THREE.DirectionalLight(0xffffff, .30)  
    const pointHelper = new THREE.DirectionalLightHelper(lightPoint);
    lightPoint.rotation.set(.2,0,0)
    lightPoint.position.set(0,5,0)

    //scene.add(pointHelper)

    
    const lightPoint2 = new THREE.PointLight(0xffffff, .15)  
    const pointHelper2 = new THREE.PointLightHelper(lightPoint2);
    lightPoint2.rotation.set(.2,0,0)
    lightPoint2.position.set(7.631196975708008,4.806565761566162,-5.424283027648926)

    //scene.add(pointHelper)
    scene.add(lightPoint2)
}


// Dookie stuff
const sizes = {
    width: window.innerWidth,
    height: window.innerHeight
}

const raycaster = new THREE.Raycaster()

window.addEventListener('resize', () =>{
    sizes.width = window.innerWidth
    sizes.height = window.innerHeight

    camera.aspect = sizes.width / sizes.height
    camera.updateProjectionMatrix()

    renderer.setSize(sizes.width, sizes.height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

})



const mouse = new THREE.Vector2()




window.addEventListener('touchend',  (event) => {
    event.preventDefault();

    if (event.changedTouches && event.changedTouches.length > 0) {
      const touch = event.changedTouches[0];
      mouse.x = touch.clientX / sizes.width * 2 - 1;
      mouse.y = - (touch.clientY / sizes.height) * 2 + 1;
    } 
});

window.addEventListener('mousemove', (event) =>{
    mouse.x = event.clientX / sizes.width * 2 - 1
    mouse.y = - (event.clientY / sizes.height) * 2 + 1
    
    })







    let doorRotation = 0;
    let windowPos = 0;
    let tvON = 0;
    let headreset = 0
    let picturereset = 0
    let dis = new Audio('https://www.myinstants.com/media/sounds/discord-notification.mp3')



  

    


 

    const clickEvent = new MouseEvent('mousedown', {
        view: window,
        bubbles: false,
        cancelable: false
      });

    window.addEventListener('touchend', (event) =>

    {        
    event.preventDefault(); // prevent the default touch behavior
    

    setTimeout(function() {
        window.dispatchEvent(clickEvent);
      }, 50)
    })

    window.addEventListener('mousedown', (event) =>{
        if (performance.now() < headSuppressUntil) return   // that tap/click was for picking up or throwing the head
        if (doorScene) return                               // going through the pink door
        
         // prevent the default touch behavior
  
        

        //const tap = event.
   


        //console.log(currentIntersect)

        if(currentIntersect){
            //console.log(currentIntersect)

            if(currentIntersect.object === headBox && false ){   // (the old bounce is replaced by the head physics below)
                
                //constole.log('head clicked')
                
                glassTap.pause()
                glassTap.currentTime = 0
                glassTap.play()
                GLASSHEADaudio.play()
                if(head)head.position.set(0,1.3,0);
                headreset = 1
                if(head)head.rotation.y --
                setTimeout(function() {
                    if(head)head.position.set(-0.6,1.16,-0.65);
                    


                    headreset = 0
                glassLand.play()
                
                    }, 2000);
                   
            }

            else if(currentIntersect.object === discordBox)
        {  
                 
            dis.volume = .5
            dis.play()      

                    setTimeout(function() {
                        window.location.assign('https://discord.gg/5xTNxucdwG');
                      }, 500); // 1000 milliseconds = 1 second							
            
        
        }
            
            else if(currentIntersect.object === pictureBox && picturereset === 0 ){
                
                //constole.log('picture clicked')
                
                BEETLEaudio.play()
                SONGaudio.play()
                picturereset = 1

                camera.position.set(0,2.7,-.35)
                camera.rotation.set(0,1.20,0)
                camera.fov = 80
                camera.updateProjectionMatrix();


                setTimeout(function() {
                    picturereset = 0
                    camera.fov = 40
                    camera.updateProjectionMatrix();
                    camera.position.set(0, 2.8,4)
                    camera.rotation.set(-0.4,0,0)
                    }, 5000);
                    
            }


            else if(currentIntersect.object === windowBox){
                //console.log('window clicked')
                
                if(outside){
                    if (windowPos === 0) {
                        outside.position.set(-0.5039966106414795,0.63288713693618774,-0.39803987741470337);

                        blinds.visible = false
                        blindsopen.visible = true
                        windowclose.pause()
                        windowclose.currentTime = 0
                        windowopen.play()
                        justWind.play()
                        windowPos = 3;
                    } else {
                        outside.position.set(-0.5039966106414795,0.43288713693618774,-0.39803987741470337);
                        blindsopen.visible = false
                        blinds.visible = true
                        windowPos = 0;
                        windowopen.pause()
                        windowopen.currentTime = 0
                        windowclose.play()
                        justWind.pause()
                        
                    }
                }
                
            }
            else if(door2Box && currentIntersect.object === door2Box){
                startDoorScene()
            }
            else if(currentIntersect.object === doorBox){
                //console.log('door clicked')
                enableCode()
                doyouwannabuy.play()
                camera.position.set(0,3.6,4)
                camera.fov = 20
                camera.updateProjectionMatrix();
                window.addEventListener('mousedown', (event) =>{
                    event.preventDefault();

                if(PurrentIntersect.object === shirtBox)
                {                 
                    window.location.assign('./closet');
                    doyouwannabuy.pause()
                    setTimeout(function() {
                        disableCode()
                        dooropen.pause()
                        dooropen.currentTime = 0
                        doorclose.play()
                        door.rotation.set(0, 1.55, 0);
                        doorRotation = 0;
                        camera.fov = 40
                        camera.updateProjectionMatrix();
                        camera.position.set(0, 2.8,4)
                        camera.rotation.set(-0.4,0,0)


                      }, 1000);
                }
            })
                if(door){
                    if (doorRotation === 0) {
                        doorclose.pause()
                        doorclose.currentTime = 0
                        dooropen.play()
                        door.rotation.set(0, 3.5, 0);
                        doorRotation = 3;
                    } else {
                        camera.fov = 40
                        camera.updateProjectionMatrix();
                        camera.position.set(0, 2.8,4)
                        camera.rotation.set(-0.4,0,0)
                        doyouwannabuy.pause()
                        doyouwannabuy.currentTime = 0
                        dooropen.pause()
                        dooropen.currentTime = 0
                        doorclose.play()
                        door.rotation.set(0, 1.55, 0);
                        doorRotation = 0;
                    }
                }
            }
            else if(currentIntersect.object === tvBox){
                //console.log('tv clicked')
                if(screen){
                    if (tvON === 0) {

                        window.addEventListener('mousedown', (event) =>{
                            
                        if(PurrentIntersect.object === ytbuttonBox)
                        {                 
                            window.location.assign('https://www.youtube.com/@GLASSHEAD/videos');
                            //console.log('button clicked')  
                            
                            
                            setTimeout(function() {
                                glassheadtext.visible = false
                                glassheadborder.visible = false
                                if(backTV)backTV.visible = false
                                tvBox.position.set(.6,.49,-.1)
                                tvBox.scale.set(1,1,1)
        
                                music.pause()
                                music.currentTime = 0
                                tvon.pause()
                                tvon.currentTime = 0
                                tvoff.play()
                                screen.traverse((o) => {if (o.isMesh) o.material = m4;});
                                camera.fov = 40
                                camera.updateProjectionMatrix();
                                camera.position.set(0, 2.8,4)
                                camera.rotation.set(-0.4,0,0)
        
                                tvON = 0; 
                              }, 1000);

                        }
                        })
                        enableCode()
                        tvBox.position.set(.5,.513,-.58)
                        tvBox.scale.set(.2,.2,.1)
                        if(backTV)backTV.visible = true
                        glassheadtext.visible = true
                        glassheadborder.visible = true
                        
                        tvoff.pause()
                        tvoff.currentTime = 0
                        tvon.play()
                        music.play()
                        screen.traverse((o) => {if (o.isMesh) o.material = videoMat;});
                        camera.fov = 99
                        camera.updateProjectionMatrix();
                        camera.position.set(0, .24,-.18)
                        camera.rotation.set(0,-1.265,0)
                        tvON = 3;
                    } else {
                       disableCode()
                        glassheadtext.visible = false
                        glassheadborder.visible = false
                        if(backTV)backTV.visible = false
                        tvBox.position.set(.6,.49,-.1)
                        tvBox.scale.set(1,1,1)

                        music.pause()
                        music.currentTime = 0
                        tvon.pause()
                        tvon.currentTime = 0
                        tvoff.play()
                        screen.traverse((o) => {if (o.isMesh) o.material = m4;});
                        camera.fov = 40
                        camera.updateProjectionMatrix();
                        camera.position.set(0, 2.8,4)
                        camera.rotation.set(-0.4,0,0)

                        tvON = 0;
                    }
                }
            }

        }
    }) 


//CAMERAS
const camera = new THREE.PerspectiveCamera (40, sizes.width/sizes.height, .01, 45)
camera.position.set(0,2.8,4)
camera.rotation.x = -.4
scene.add(camera)


const renderer = new THREE.WebGL1Renderer({
    canvas: canvas})
    
    renderer.setSize(sizes.width, sizes.height)
    renderer.setPixelRatio (Math.min (window.devicePixelRatio, 1))
    // renderer.gammaInput + true;
     renderer.gammaOutput = true;
    renderer.gammaFactor = 1.8;

    renderer.shadowMap.enabled = false
    //renderer.shadowMap.type = THREE.PCFSoftShadowMap
//renderer.antialias = true
renderer.stencil = false
renderer.depth = false
renderer.logarithmicDepthBuffer = false


const target = new THREE.Vector3()




//const controls = new OrbitControls(camera, renderer.domElement)

//---------------------------------------------------------------------------
let currentIntersect = 0
let PurrentIntersect = 0
let SurrentIntersect = 0

window.addEventListener("pageshow", function(event) {
    var historyTraversal = event.persisted || 
                           (typeof window.performance != "undefined" && 
                            window.performance.navigation.type === 2);
    if (historyTraversal) {
      // Reset the page
      window.location.reload();
    }
  });

function tvButtons(){
    const buttons = [ytbuttonBox,shirtBox]                  
    const mouseOn = raycaster.intersectObjects(buttons)

    for(const object of buttons)
    {object.material.color.set('blue')
    if(glassheadborder)glassheadborder.material.color.set('red')
    //console.log('not Hovering Tv Buttons')
    }

    for(const intersect of mouseOn)
    {
         
        if(glassheadborder)glassheadborder.material.color.set('green')
        
        intersect.object.material.color.set('green')
      //console.log('Hovering Tv Buttons')
    }

    if(mouseOn.length){
    if(PurrentIntersect === 0){
    //on.play();
    //console.log('mouse enter event')
        }
    PurrentIntersect = mouseOn[0]

}   else {
    
    if(PurrentIntersect){
        //off.play();
        console.log('mouse exit event')
        }
    PurrentIntersect = 0
    }

    //head--------------------------------------------------------------------------------
    document.addEventListener('touchmove', function(event) {
        if (headPhys.mode === 'free' || headPhys.mode === 'broken') return;   // (pinch-spin is off while the head is loose)
        if (event.scale < 1) {     
            if(head)head.rotation.y +=.1
        }
    
        if (event.scale > 1) {
          
            if(head)head.rotation.y -=.1
    
        }
      });
    
//-----------------------------------------------------------------------

window.addEventListener('keydown', function(event) {
    if (event.key === 'Backspace') {
      // Do something when the backspace key is pressed
    }
    camera.fov = 40
    camera.updateProjectionMatrix();
    camera.position.set(0, 2.8,4)
    camera.rotation.set(-0.4,0,0)
})

}

console.log(tvBox.position)


// =====================================================================
// HEAD PHYSICS  (same as the desktop version)
//   Touch (or press) and hold the head to pinch it - that spot follows your finger and the
//   head swings and turns around it. Let go to throw it. It bounces and rolls (gravity, floor,
//   walls, ceiling, the pedestal). Hit something faster than `breakSpeed` and it shatters;
//   a moment later a new head floats down from the ceiling onto the pedestal.
// =====================================================================
const HEAD_PHYSICS = {
    radius: 0.235,            // size of the ball that stands in for the head
    centerLocal: new THREE.Vector3(0, 0.24, 0),   // the ball's centre, relative to the head model's origin (set per head, see HEADS)
    gravity: 9.8,
    bounce: 0.38,
    breakSpeed: 6.2,          // m/s - hit a surface faster than this and the head breaks
    pinchStiffness: 450,
    pinchDamping: 32,
    maxHoldSpeed: 12,
    throwBoost: 1.25,
    maxThrowSpeed: 15,
    floorY: 0.07, wallZMin: -1.62, wallZMax: 1.85, ceilingY: 4.5,
    // the side walls lean outward toward the camera: the room is (base + slope * z) wide on each side of the middle
    wallBase: 1.089, wallSlope: 0.292,
    pillar: { x: -0.6, z: -0.65, radius: 0.3, bottom: 0.03, top: 1.16 },
    rest: { x: -0.6, y: 1.16, z: -0.65 },
    respawnDelayMs: 1700,
    dropFromY: 3.6,
    dropMs: 1700,
    shardCount: 36,
    shardLifeMs: 3400,
}

const headPhys = {
    mode: 'rest',             // 'rest' (on the pedestal), 'free' (physics), 'broken', 'drop' (new head arriving)
    center: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    angVel: new THREE.Vector3(),
    grab: null,
    restQuat: null,
    sleepTimer: 0,
    lastHitSoundAt: 0,
    dropTime: 0,
    shards: [],
    boxHome: null,
}

const _v = new THREE.Vector3()
const _w = new THREE.Vector3()
const _r = new THREE.Vector3()
const _pv = new THREE.Vector3()
const _f = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _axis = new THREE.Vector3()
const _yAxis = new THREE.Vector3(0, 1, 0)
const headTestBoxes = () => [tvBox, windowBox, doorBox, pictureBox, discordBox]
let headLastFrame = performance.now()

function headCenterNow() {
    return _v.copy(HEAD_PHYSICS.centerLocal).applyQuaternion(head.quaternion).add(head.position).clone()
}

function writeHeadTransform() {
    _v.copy(HEAD_PHYSICS.centerLocal).applyQuaternion(head.quaternion)
    head.position.copy(headPhys.center).sub(_v)
    headBox.position.copy(headPhys.center)
    headBox.rotation.set(0, 0, 0)
}

function setPointer(clientX, clientY) {
    mouse.x = clientX / sizes.width * 2 - 1
    mouse.y = -(clientY / sizes.height) * 2 + 1
}

// ---- picking it up ----
function tryGrabHead(clientX, clientY) {
    if (!head || (headPhys.mode !== 'rest' && headPhys.mode !== 'free')) return false
    setPointer(clientX, clientY)
    raycaster.setFromCamera(mouse, camera)
    const headHit = raycaster.intersectObject(headBox)[0]
    if (!headHit) return false
    const otherHit = raycaster.intersectObjects(headTestBoxes())[0]
    if (otherHit && otherHit.distance < headHit.distance) return false

    if (headPhys.mode === 'rest') {
        headPhys.restQuat = head.quaternion.clone()
        headPhys.boxHome = { position: headBox.position.clone(), rotation: headBox.rotation.clone() }
        headPhys.center.copy(headCenterNow())
        headPhys.vel.set(0, 0, 0)
        headPhys.angVel.set(0, 0, 0)
        headPhys.mode = 'free'
    }
    // pinched where you touched: that point (fixed to the head) follows the finger
    const ray = raycaster.ray
    const ball = new THREE.Sphere(headPhys.center.clone(), HEAD_PHYSICS.radius)
    let pinch = ray.intersectSphere(ball, new THREE.Vector3())
    if (!pinch) pinch = ray.closestPointToPoint(ball.center, new THREE.Vector3()).sub(ball.center).setLength(HEAD_PHYSICS.radius).add(ball.center)
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), pinch)
    const hit = ray.intersectPlane(plane, new THREE.Vector3()) || pinch.clone()
    headPhys.grab = {
        plane,
        offset: pinch.clone().sub(hit),
        target: pinch.clone(),
        anchorLocal: pinch.clone().sub(ball.center).applyQuaternion(head.quaternion.clone().invert()),
    }
    headPhys.sleepTimer = 0
    headSuppressUntil = Infinity
    glassTap.pause(); glassTap.currentTime = 0; glassTap.play()
    return true
}

function releaseHead() {
    if (!headPhys.grab) return
    headPhys.grab = null
    headSuppressUntil = performance.now() + 400
    headPhys.vel.multiplyScalar(HEAD_PHYSICS.throwBoost)
    if (headPhys.vel.length() > HEAD_PHYSICS.maxThrowSpeed) headPhys.vel.setLength(HEAD_PHYSICS.maxThrowSpeed)
}

window.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return
    if (tryGrabHead(event.touches[0].clientX, event.touches[0].clientY)) event.preventDefault()
}, { passive: false })
window.addEventListener('touchmove', (event) => {
    if (!headPhys.grab) return
    setPointer(event.touches[0].clientX, event.touches[0].clientY)
    event.preventDefault()
}, { passive: false })
window.addEventListener('touchend', releaseHead)
window.addEventListener('touchcancel', releaseHead)
window.addEventListener('mousedown', (event) => { if (event.isTrusted && event.button === 0) tryGrabHead(event.clientX, event.clientY) })
window.addEventListener('mouseup', (event) => { if (event.button === 0) releaseHead() })
window.addEventListener('blur', releaseHead)

// ---- impacts ----
function headHitSound(speed) {
    const now = performance.now()
    if (speed < 1.2 || now - headPhys.lastHitSoundAt < 140) return
    headPhys.lastHitSoundAt = now
    glassLand.volume = Math.min(1, 0.3 + speed / 8)   // (the glass tap is only for picking the head up)
    glassLand.pause(); glassLand.currentTime = 0; glassLand.play()
}

// One surface touching the ball: push it out and bounce it. Returns true if that hit broke the head.
function headContact(normal, penetration) {
    const P = HEAD_PHYSICS
    headPhys.center.addScaledVector(normal, penetration)
    const into = headPhys.vel.dot(normal)
    if (into < 0) {
        const impact = -into
        if (impact > P.breakSpeed) { breakHead(); return true }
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
        // a spring between the pinched point and the finger: pulls the head along AND turns it around that point
        _r.copy(grab.anchorLocal).applyQuaternion(head.quaternion)
        _pv.copy(phys.angVel).cross(_r).add(phys.vel)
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

    const touching = []
    const c = phys.center
    const R = P.radius
    const add = (nx, ny, nz, pen) => { if (pen > 0) touching.push({ n: new THREE.Vector3(nx, ny, nz), pen }) }
    add(0, 1, 0, P.floorY + R - c.y)
    add(0, -1, 0, c.y + R - P.ceilingY)
    const wallNorm = Math.hypot(1, P.wallSlope)
    const halfWidth = P.wallBase + P.wallSlope * c.z
    add(-1 / wallNorm, 0, P.wallSlope / wallNorm, R - (halfWidth - c.x) / wallNorm)   // right wall
    add(1 / wallNorm, 0, P.wallSlope / wallNorm, R - (c.x + halfWidth) / wallNorm)    // left wall
    add(0, 0, 1, P.wallZMin + R - c.z)
    add(0, 0, -1, c.z + R - P.wallZMax)

    // the pedestal: a vertical cylinder
    const pillar = P.pillar
    const dx = c.x - pillar.x, dz = c.z - pillar.z
    const horizontal = Math.hypot(dx, dz)
    const nearX = horizontal > pillar.radius ? dx * pillar.radius / horizontal : dx
    const nearZ = horizontal > pillar.radius ? dz * pillar.radius / horizontal : dz
    const nearY = Math.min(pillar.top, Math.max(pillar.bottom, c.y))
    _w.set(dx - nearX, c.y - nearY, dz - nearZ)
    const dist = _w.length()
    if (dist < R) {
        if (dist > 1e-5) touching.push({ n: _w.clone().divideScalar(dist), pen: R - dist })
        else touching.push({ n: new THREE.Vector3(0, 1, 0), pen: pillar.top - c.y + R })
    }

    for (const touch of touching) {
        if (headContact(touch.n, touch.pen)) return
    }

    // friction + rolling
    for (const touch of touching) {
        _v.copy(phys.vel).addScaledVector(touch.n, -phys.vel.dot(touch.n))
        _w.crossVectors(touch.n, _v).divideScalar(R)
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

function breakHead() {
    const P = HEAD_PHYSICS
    const phys = headPhys
    phys.grab = null
    phys.mode = 'broken'
    head.visible = false
    headBox.position.set(0, -100, 0)   // nothing to touch while it is broken
    headSuppressUntil = performance.now() + 400

    const material = headShardMaterial()
    for (let i = 0; i < P.shardCount; i++) {
        const mesh = new THREE.Mesh(shardGeometry, material)
        const size = 0.018 + Math.random() * 0.04
        mesh.scale.setScalar(size)
        mesh.position.copy(phys.center).add(_v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.3))
        mesh.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28)
        groop1.add(mesh)
        phys.shards.push({
            mesh, size, age: 0,
            vel: phys.vel.clone().multiplyScalar(0.3).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(2 + Math.random() * 4)),
            spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18),
        })
    }
    phys.vel.set(0, 0, 0)
    phys.angVel.set(0, 0, 0)
    glassBreak.pause(); glassBreak.currentTime = 0; glassBreak.play()
    if (GLASSHEADaudio) GLASSHEADaudio.play()   // the voice clips that used to play on every tap
    setTimeout(respawnHead, P.respawnDelayMs)
}

// Use the settings of HEADS[i] for the physics ball and the tap box.
function applyHeadConfig(i) {
    const entry = HEADS[i]
    HEAD_PHYSICS.radius = entry.radius
    HEAD_PHYSICS.centerLocal.set(...entry.center)
    headBox.scale.set(...entry.boxScale)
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
    const P = HEAD_PHYSICS
    const phys = headPhys
    const next = pickNextHead()
    if (headModels[next] !== head) {
        groop1.remove(head)
        head = headModels[next]
        groop1.add(head)
    }
    headIndex = next
    applyHeadConfig(next)
    head.visible = true
    head.quaternion.copy(phys.restQuat || head.quaternion)
    head.position.set(P.rest.x, P.dropFromY, P.rest.z)
    phys.dropTime = 0
    phys.mode = 'drop'
}

function updateHeadDrop(dt) {
    const P = HEAD_PHYSICS
    const phys = headPhys
    phys.dropTime += dt * 1000
    const k = Math.min(1, phys.dropTime / P.dropMs)
    const eased = 1 - Math.pow(1 - k, 3)
    head.position.set(P.rest.x, P.dropFromY + (P.rest.y - P.dropFromY) * eased, P.rest.z)
    _q.setFromAxisAngle(_yAxis, (1 - eased) * Math.PI * 2)
    head.quaternion.copy(phys.restQuat).premultiply(_q)
    headBox.position.copy(P.centerLocal).applyQuaternion(head.quaternion).add(head.position)
    headBox.rotation.set(0, 0, 0)
    if (k >= 1) {
        phys.mode = 'rest'
        head.quaternion.copy(phys.restQuat)
        head.position.set(P.rest.x, P.rest.y, P.rest.z)
        if (phys.boxHome) {
            headBox.position.copy(phys.boxHome.position)
            headBox.rotation.copy(phys.boxHome.rotation)
        }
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
        const onPillar = Math.hypot(p.x - P.pillar.x, p.z - P.pillar.z) < P.pillar.radius && before > P.pillar.top - 0.1
        const ground = (onPillar ? P.pillar.top : P.floorY) + shard.size * 0.5
        if (p.y < ground) {
            p.y = ground
            shard.vel.y = Math.abs(shard.vel.y) > 0.8 ? -shard.vel.y * 0.35 : 0
            shard.vel.x *= 0.72
            shard.vel.z *= 0.72
            shard.spin.multiplyScalar(0.6)
        }
        p.z = Math.max(P.wallZMin, Math.min(P.wallZMax, p.z))
        const shardHalfWidth = P.wallBase + P.wallSlope * p.z
        p.x = Math.max(-shardHalfWidth, Math.min(shardHalfWidth, p.x))
        const spin = shard.spin.length()
        if (spin > 1e-3) shard.mesh.quaternion.premultiply(_q.setFromAxisAngle(_axis.copy(shard.spin).divideScalar(spin), spin * dt))

        const fade = (shard.age - P.shardLifeMs) / 700
        if (fade > 0) shard.mesh.scale.setScalar(shard.size * Math.max(0, 1 - fade))
        if (fade >= 1) {
            groop1.remove(shard.mesh)
            shards.splice(i, 1)
        }
    }
}

function updateHeadPhysics() {
    const now = performance.now()
    const dt = Math.min((now - headLastFrame) / 1000, 0.1)
    headLastFrame = now
    updateShards(dt)
    if (!head) return
    if (headPhys.mode === 'drop') return updateHeadDrop(dt)
    if (headPhys.mode !== 'free') return

    const P = HEAD_PHYSICS
    const grab = headPhys.grab
    if (grab) {
        raycaster.setFromCamera(mouse, camera)
        const hit = raycaster.ray.intersectPlane(grab.plane, _w)
        if (hit) {
            grab.target.copy(hit).add(grab.offset)
            grab.target.y = Math.max(P.floorY + 0.03, Math.min(P.ceilingY - 0.03, grab.target.y))
            grab.target.z = Math.max(P.wallZMin + 0.05, Math.min(P.wallZMax - 0.05, grab.target.z))
            const targetHalfWidth = P.wallBase + P.wallSlope * grab.target.z - 0.08
            grab.target.x = Math.max(-targetHalfWidth, Math.min(targetHalfWidth, grab.target.x))
        }
    }
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)))
    for (let i = 0; i < steps && headPhys.mode === 'free'; i++) stepHeadPhysics(dt / steps)
    if (headPhys.mode === 'free') writeHeadTransform()
}


function animate(){

    if(codeEnabled)
    {
        tvButtons()
    }

    const BEETLEArray = [beetle1,beetle2,beetle3,beetle4,beetle5,beetle1,beetle2,beetle3,beetle5,];
    BEETLEaudio = BEETLEArray[Math.floor(Math.random() * BEETLEArray.length)];

    const SONGArray = [bsong1,bsong2,bsong3];
    SONGaudio = SONGArray[Math.floor(Math.random() * SONGArray.length)];
    

const GLASSHEADArray = [danb,dyldisb,gingerb,joeyb,tylerb,toneb];
GLASSHEADaudio = GLASSHEADArray[Math.floor(Math.random() * GLASSHEADArray.length)];

    var timer = Date.now() * 0.0001;
    headspin()
    updateHeadPhysics()

//console.log(mouse)





target.x += ( mouse.x  - target.x ) * .1;
target.y += (  mouse.y + 2 - target.y ) * .1;
target.z = camera.position.z


if (text)text.lookAt( target );
if (shirt)shirt.rotation.y += .005;




    raycaster.setFromCamera(mouse,camera)

    const objectToTests = [headBox, tvBox, windowBox,doorBox,pictureBox,discordBox]
    if (door2Box && !doorScene) objectToTests.push(door2Box)
    const intersects = raycaster.intersectObjects(objectToTests)

    for(const object of objectToTests){
        object.material.color.set('red')
    }

    for(const intersect of intersects){
      intersect.object.material.color.set('green')
      //console.log('INTERSECTING')
    }

    if(intersects.length){
        if(currentIntersect === null){
            //on.play();
            //console.log('mouse enter event')
            
        }

        currentIntersect = intersects[0]
        
    } else {
        
        if(currentIntersect){
        //off.play();
        //console.log('mouse exit event')
    }
    currentIntersect = null
    }
   
    updateDoorScene()
    requestAnimationFrame(animate)
    renderer.render(scene, camera)
}
animate()

//!+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++GUI+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++//

// gui.add(invisibleRed,'visible',0,1,1).name('Red Debug')
// //==============================================================

// let OOO = new Audio('audio/onOOO.mp3')
// gui.add( document, 'title' );
// $('.lil-gui').append('<img src="imges/bf.jpg" class="MIGDE">');






// $(document).on('keydown', function(event) {
//     if (event.key == ',') { // 191 is the code for the '?' key
//         $('.lil-gui').show();
//         OOO.currentTime = 0
//         OOO.play()
//     }
//   });
  
// $(document).on('keydown', function(event) {
//     if (event.key == '.') { // 191 is the code for the '?' key
//         OOO.currentTime = 0
//         OOO.play()
         $('.lil-gui').hide();
//     }
//   });

//!+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++GUI+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++//




