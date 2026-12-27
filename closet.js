import GUI from 'https://cdn.jsdelivr.net/npm/lil-gui@0.17/+esm'


  // Preload audio
  const audioFiles = [
    './audio/buy.mp3',
    './audio/refund.mp3',
    './audio/EYES.mp3',
    './audio/on.mp3',
    './audio/trash.mp3',
    './audio/shopday.mp3',
    './audio/shopnight.mp3', 
    './audio/3am.mp3',
    './audio/sel1.mp3',
    './audio/talk1.mp3',
    './audio/talk2.mp3',
    './audio/talk3.mp3',
    './audio/talk4.mp3',
    './audio/talk5.mp3',
    './audio/talk6.mp3',
    './audio/talk7.mp3',
    './audio/talk8.mp3',
    './audio/talk9.mp3',
    './audio/talk10.mp3',
    './audio/talk11.mp3',
    './audio/talk12.mp3',
    './audio/talk13.mp3',
    './audio/talk14.mp3'
  ];
  
  const loadedAudio = {};
  
  function preloadAudio(url) {
    return new Promise(resolve => {
      const audio = new Audio();
      audio.addEventListener('canplaythrough', () => {
        loadedAudio[url] = audio;
        resolve(audio);
      });
      audio.src = url;
      // Load but don't play
      audio.load(); 
    });
  }
  
  // Preload all audios
  audioFiles.forEach(file => {
    preloadAudio(file).then(audio => {
      console.log(audio.src + ' loaded successfully');
    }).catch(error => {
      console.error('Error loading ' + file, error);
    });
  });


const images = [
  './images/manblink.png',
  './images/storemanMAIN.png',
  './images/manmouth.png',
  './images/rnbpre1.png'
];

const loadedImages = {}; 

function preloadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      loadedImages[url] = img;
      console.log(url + ' loaded successfully');
      resolve(img);
    };
    img.onerror = () => {
      console.error('Error loading ' + url);
      reject(new Error('Failed to load image ' + url));
    };
    img.src = url;
  });
}

Promise.all(images.map(preloadImage)).then(() => {
  console.log('All images loaded');
  // Images loaded. You can run your dependent code here.
}).catch(error => {
  console.error('Error in image loading:', error);
});


$(window).on('touchstart', function(e) {
  e.preventDefault();
  $(window).trigger('mousedown'); 
});

$(".manimage").attr("src", "./images/manblink.png").attr("alt", "balls");


$(".manimage").attr("src", "./images/storemanMAIN.png").attr("alt", "balls");



window.addEventListener('dragstart', function(event) {
  // prevent the image from being dropped
  event.preventDefault();
});

window.addEventListener("contextmenu", function(event) {
  // Prevent the default context menu from appearing
  event.preventDefault();
});


//=================vars
let buy = new Audio('/audio/buy.mp3');
let rebuy = new Audio('/audio/refund.mp3');
let eyes = new Audio('/audio/EYES.mp3');
let sel2 = new Audio('/audio/on.mp3');
let trash = new Audio('/audio/trash.mp3');


const $shirtBox = $('.shirtbox');
const $hoodiebox = $('.hoodiebox');  
const $sockbox = $('.sockbox');
const $pantbox = $('.pantbox');
const $underwearbox = $('.underwearbox');
const $stuffbox = $('.stuffbox');
let selected;
//====================================================

//===============CSS===========================

const storeMusicDay = new Audio();
storeMusicDay.loop = true;
storeMusicDay.src = 'audio/shopday.mp3';

const storeMusicNight = new Audio();
storeMusicNight.loop = true;
storeMusicNight.src = 'audio/shopnight.mp3';

const threeAM = new Audio();
threeAM.loop = true;
threeAM.src = 'audio/3am.mp3';
let $MUSIC = $('#music');
let $allbuttons = $('button');
let $img = $('img');
let flip = 0;

let sel1 = new Audio('audio/sel1.mp3');

let musicON = 0;

let allmusic = {storeMusicDay,storeMusicNight,threeAM};


//---------------------------------------------------------------------------

let blinktiming = 14000;
function BLINKTIMING(){
  let smol = 2000;
  let beg = 16000;
  let range = beg - smol;
  blinktiming = Math.floor(Math.random() * range + smol);
}

let blinkNumber = 0;



setInterval(function() {
  BLINKTIMING();
  eyes.play();
  blinkNumber += 1;
  console.log("Store Man blinked", " ", blinkNumber, " ", "times");




  if (flip === 0) {

    $(".manimage").attr("src", "./images/manblink.png").attr("alt", "balls");

    setTimeout(function() {
      if (flip === 1) {
        
      }
      $(".manimage").attr("src", "./images/storemanMAIN.png").attr("alt", "balls");
    }, 400);
  }
}, blinktiming);


$allbuttons.on('click', ()=>{
  sel1.pause();
  sel1.currentTime = 0;
  sel1.play();
});


var currentBime = new Date();
var currentHour = currentBime.getHours();

// Store the roombox in a jQuery object
var $roombox = $('#roombox');

// Which look the shop has: 'day', 'night' or 'threeam'. Normally from the visitor's own clock
// (3:00-3:59am = threeam, 8am-10pm = day, otherwise night); the dev window (press ",") can force one.
const SHOP_MODE = { override: 'auto' };
function clockMode() {
    const hour = new Date().getHours();
    if (hour === 3) return 'threeam';
    if (hour >= 8 && hour < 22) return 'day';
    return 'night';
}
function shopMode() { return SHOP_MODE.override === 'auto' ? clockMode() : SHOP_MODE.override; }
// The shop's door starts CLOSED and swings open while the mouse is over the doorway.
// (the doorway's box, measured on the 1920 x 1007 room pictures: left, top, right, bottom)
const SHOP_DOORWAY = { x0: 1062, y0: 128, x1: 1316, y1: 603, width: 1920, height: 1007 };   // right edge = the door's own edge (not the wall gap or wood post beside it), bottom = the floor line
let shopDoorOpen = false
const shopDoorSound = new Audio('./audio/dooropen.mp3')
const shopDoorCloseSound = new Audio('./audio/doorcloseshop.mp3')   // (only the shop uses this one)
function roomImageFile() {
    const base = shopMode() === 'day' ? 'room' : 'roomnight';
    return './images/' + base + (shopDoorOpen ? '' : '-closed') + '.png';
}
function applyRoomImage() {
    $roombox.attr({ src: roomImageFile(), alt: 'balls' });
    try { drawDoorSign() } catch (e) { /* the sign is set up a few lines further down, after this first call */ }
}
applyRoomImage();
['room', 'roomnight'].forEach((n) => ['', '-closed'].forEach((c) => { new Image().src = './images/' + n + c + '.png'; }));   // load all four up front so the door swaps instantly

// The sign on the inside of the open door ("buy clothing here!") is the SAME picture the 3D room's door uses (objects/Untitled-1.png),
// squashed onto the door leaf in the room picture, so changing that one file changes both.
const DOOR_SIGN_SRC = './objects/Untitled-1.png';
// where the sign goes on the open door leaf (room picture pixels): top-left, top-right, bottom-left, bottom-right
const DOOR_SIGN_QUAD = { tl: [1259, 331], tr: [1305, 351], bl: [1259, 412], br: [1305, 433] };
const doorSign = { img: new Image(), canvas: document.createElement('canvas'), ready: false };
doorSign.canvas.width = 1920; doorSign.canvas.height = 1007;
doorSign.canvas.style.cssText = 'position:absolute;pointer-events:none;display:none;';
doorSign.img.onload = () => { doorSign.ready = true; drawDoorSign(); };
doorSign.img.src = DOOR_SIGN_SRC;
$roombox.parent().append(doorSign.canvas);
function drawDoorSign() {
    const c = doorSign.canvas, ctx = c.getContext('2d'), Q = DOOR_SIGN_QUAD;
    ctx.clearRect(0, 0, c.width, c.height);
    // keep the canvas exactly on top of the room picture
    const img = $roombox[0];
    c.style.left = img.offsetLeft + 'px'; c.style.top = img.offsetTop + 'px';
    c.style.width = img.offsetWidth + 'px'; c.style.height = img.offsetHeight + 'px';
    c.style.display = shopDoorOpen && doorSign.ready ? 'block' : 'none';
    if (!shopDoorOpen || !doorSign.ready) return;
    ctx.filter = shopMode() === 'day' ? 'none' : 'brightness(0.55) saturate(0.85)';
    const w = Q.tr[0] - Q.tl[0], sw = doorSign.img.naturalWidth, sh = doorSign.img.naturalHeight;
    for (let i = 0; i < w; i++) {   // one thin slice at a time, so the top and bottom edges can slope like the door does
        const t = i / w;
        const top = Q.tl[1] + (Q.tr[1] - Q.tl[1]) * t, bottom = Q.bl[1] + (Q.br[1] - Q.bl[1]) * t;
        ctx.drawImage(doorSign.img, t * sw, 0, Math.max(1, sw / w), sh, Q.tl[0] + i, top, 1.6, bottom - top);
    }
}
window.addEventListener('resize', drawDoorSign);
$roombox.on('load', drawDoorSign);

let roomRect = null, roomRectAt = 0      // (the room's box is measured at most twice a second, not on every mouse move: measuring forces the page to lay itself out again)
document.addEventListener('mousemove', (e) => {
    const now = performance.now()
    if (!roomRect || now - roomRectAt > 500) { roomRect = $roombox[0].getBoundingClientRect(); roomRectAt = now }
    const rect = roomRect;
    if (!rect.width) return;
    const D = SHOP_DOORWAY;
    const x = (e.clientX - rect.left) / rect.width * D.width;
    const y = (e.clientY - rect.top) / rect.height * D.height;
    const over = x >= D.x0 && x <= D.x1 && y >= D.y0 && y <= D.y1;
    if (over !== shopDoorOpen) {
        shopDoorOpen = over; applyRoomImage();
        const [play, stop] = over ? [shopDoorSound, shopDoorCloseSound] : [shopDoorCloseSound, shopDoorSound]
        stop.pause()
        play.currentTime = 0; play.play().catch(() => {})   // (a browser may hold the sound back until the page has been clicked once)
    }
});
function transparentAt(img, clientX, clientY) {
    try {
        const r = img.getBoundingClientRect();
        const c = document.createElement('canvas'); c.width = 1; c.height = 1;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        const px = (clientX - r.left) / r.width * img.naturalWidth, py = (clientY - r.top) / r.height * img.naturalHeight;
        ctx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1);
        return ctx.getImageData(0, 0, 1, 1).data[3] < 20;
    } catch (e) { return false; }
}
// Back to the room (the home page of THIS site: localhost while developing, head.glass when it is live), never a fixed address.
function goHome() { window.location.href = '/'; }
// clicking the open doorway goes back home, same as the BACK HOME button (only when the click lands on the bare room, not on the shop window, the man, etc.)
document.addEventListener('click', (e) => {
    if (!shopDoorOpen) return;
    const t = e.target;
    const bare = t === document.body || t === document.documentElement || (t.closest && t.closest('.roombox'));
    // the store man's pictures are big and mostly see-through: a click through the empty part of them counts as a click on the room behind
    const manPixelClear = t.classList && (t.classList.contains('manimage') || t.classList.contains('manmouth')) && transparentAt(t, e.clientX, e.clientY);
    if (bare || manPixelClear) goHome();
});
document.addEventListener('mouseleave', () => { if (shopDoorOpen) { shopDoorOpen = false; applyRoomImage(); } });

const $button = $('#play-button');
const $cum = $('#cum');
const $GUI = $('#mainGUI');
const $BACK = $('#back');

const $MIN = $('#MIN');  

const $cartQ = $('#cart');
let shrinkSwitch = 0;

// Instead of document.getElementById("back").addEventListener

$("#back").click(function() {
  goHome();
});



// Instead of button.addEventListener

// ===== Start: no button any more =====
// The page starts itself: UI slides in and the shop music plays.
// Browsers only allow sound after the visitor has interacted with the site. Coming in through the room's
// door counts in most browsers, so music usually starts straight away. If the browser blocks it,
// the music + voice start on the visitor's very first click / key press / tap instead.
// Browsers keep sound off until the visitor presses something. The clothing window is made of iframes, and a click inside one never
// reaches this page's own listeners, so this listens on the page AND inside every iframe. Returns a function that stops listening.
// includeScroll: also try on wheel / touch-drag (browsers do not unlock sound for those, so it only helps where they do; the real
// unlock still comes from a click, key press or tap).
function onGesture(handler, { includeScroll = false } = {}) {
  const events = ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'touchend', 'click'].concat(includeScroll ? ['wheel', 'touchmove', 'scroll'] : []);
  const docs = new Set();
  let stopped = false, timer = 0;
  const hear = (e) => { if (!stopped) handler(e); };
  const attach = (d) => {
    if (!d || docs.has(d)) return;
    docs.add(d);
    events.forEach((ev) => d.addEventListener(ev, hear, { capture: true, passive: true }));
  };
  const scan = () => {
    attach(document);
    document.querySelectorAll('iframe').forEach((f) => { try { attach(f.contentDocument); } catch (e) { /* another site's frame: cannot listen inside */ } });
  };
  scan();
  timer = setInterval(scan, 500);   // (the shop window's frames appear a moment after the page loads)
  return function stop() {
    if (stopped) return;
    stopped = true; clearInterval(timer);
    docs.forEach((d) => events.forEach((ev) => { try { d.removeEventListener(ev, hear, { capture: true }); } catch (e) {} }));
    docs.clear();
  };
}

let storeStarted = false;
let musicVolume = 0.5;
// Picked from the visitor's own clock every time it is asked: the "it do be 3am" track plays for the
// whole of 3:00am-3:59am system time (no chance involved), day music 8am-10pm, night music otherwise.
function pickTrack() {
  const mode = shopMode();
  if (mode === 'threeam') return threeAM;
  if (mode === 'day') return storeMusicDay;
  return storeMusicNight;
}
let currentTrack = null;
function playWhenAllowed(track) {
  currentTrack = track;
  const p = track.play();
  if (p && p.catch) p.catch(() => {
    // blocked until the visitor presses something: a click / key / tap anywhere (also inside the clothing window) starts it
    const stop = onGesture(() => {
      currentTrack = pickTrack();
      currentTrack.play().then(() => stop()).catch(() => { /* not allowed yet (e.g. only a scroll so far): keep waiting */ });
    }, { includeScroll: true });
  });
}
function startStore() {
  if (storeStarted) return;
  storeStarted = true;

  $GUI.css("transform", "translateX(0)");
  $BACK.css("transform", "translateX(0)");
  $MUSIC.css("transform", "translateX(0)");
  $cum.remove();
  $button.remove();

  storeMusicDay.volume = musicVolume;
  storeMusicNight.volume = musicVolume;
  threeAM.volume = musicON === 1 ? 0 : musicVolume;
  playWhenAllowed(pickTrack());
  // if the clock rolls into or out of 3am while the shop is open, switch tracks right then
  setInterval(() => {
    const wanted = pickTrack();
    if (currentTrack && wanted !== currentTrack && !currentTrack.paused) {
      currentTrack.pause();
      currentTrack.currentTime = 0;
      playWhenAllowed(wanted);
    }
  }, 5000);
  if (window.startStoreManTalking) window.startStoreManTalking();
}
$button.on('click', startStore);   // (kept in case the button is ever put back)


$MUSIC.on('click', function(event) {
  if(musicON === 0) {
    storeMusicDay.volume = 0;
    storeMusicNight.volume = 0; 
    threeAM.volume = 0;

    sel1.play();
    musicON = 1;
    $MUSIC.css("backgroundColor", "#800c0c");
  }

  else if(musicON === 1){
    storeMusicDay.volume = musicVolume;
    storeMusicNight.volume = musicVolume;
    threeAM.volume = musicVolume;

    $MUSIC.css("backgroundColor", "#34ce1f");
    musicON = 0;
  }
  
});




  // const mouth = document.querySelector('.manmouth');
  
  // const soundFiles = Array.from({length: 14}, (_, i) => `./audio/talk${i + 1}.mp3`);

  // const playRandomSound = () => {
  //   console.log('play random called');
  //   const soundFile = soundFiles[Math.floor(Math.random() * soundFiles.length)];
  //   const audio = new Audio(soundFile);
    
  //   console.log('Store Man speaks')
  //   audio.onplay = () => mouth.style.display = 'block';
  //   audio.onended = () => mouth.style.display = 'none';
    
  //   audio.play();
  //   setTimeout(playRandomSound, 20000);
  // };

  // playRandomSound();






// ===================== STORE MAN RANDOM VOICE LINES =====================
// Plays a random clip from /audio/storeman every few seconds and flaps the mouth
// (images/manMouth.png) continuously for as long as the line plays.
// Clips taken out of the rotation (the files stay in /audio/storeman, so a line can be put back by deleting its number here).
const STOREMAN_REMOVED = [19];           // yl19 = "this is definitely my style right here" (taken out of the random lines; the files are numbered exactly like the dev window's 'line number')
const STOREMAN_DRESS_LINES = [3, 4, 6, 8, 11];   // only played when something is put on store man
const STOREMAN_NIGHT_LINES = [18];       // only part of the random lines between 3:00 and 3:59 am (the shop's 3 AM mode)
const STOREMAN_LINES = Array.from({ length: 19 }, (_, i) => `./audio/storeman/yl${String(i + 1).padStart(2, '0')}.mp3?v=2`);   // line number n = yl0n.mp3 (?v=2: the files were renumbered, so browsers must not use old copies)
function storeManRandomPool() {
  const night = shopMode() === 'threeam';
  const out = [];
  for (let n = 1; n <= STOREMAN_LINES.length; n++) {
    if (STOREMAN_REMOVED.includes(n) || STOREMAN_DRESS_LINES.includes(n)) continue;
    if (STOREMAN_NIGHT_LINES.includes(n) && !night) continue;
    out.push(n - 1);
  }
  return out;
}
const STOREMAN_TALK = {
  minGapMs: 20000,    // quiet time between idle lines (random between min and max; 1000 = 1 second)
  maxGapMs: 50000,
  firstDelayMs: 2500, // wait after PRESS TO CONTINUE
  volume: 0.9,
  flapMinMs: 90,      // mouth open/close beat while talking (random between min and max)
  flapMaxMs: 170
};

(function () {
  const mouth = document.querySelector('.manmouth');
  if (!mouth) return;
  let last = -1, lastDress = -1, timer = null, started = false, flapTimer = 0, talking = true, current = null;

  function setMouth(open) { mouth.style.display = open ? 'block' : 'none'; }

  // Mouth keeps moving for the whole clip: it flips open/closed on a slightly random
  // beat (so it never looks mechanical) until the line ends.
  function startFlapping() {
    let open = false;
    const beat = () => {
      open = !open; setMouth(open);
      flapTimer = setTimeout(beat, STOREMAN_TALK.flapMinMs + Math.random() * (STOREMAN_TALK.flapMaxMs - STOREMAN_TALK.flapMinMs));
    };
    beat();
  }

  function shutUp() {
    clearTimeout(timer); clearTimeout(flapTimer); setMouth(false);
    if (current) { current.onended = null; current.pause(); current = null; }
  }

  // forced = a specific line index from the dev window; otherwise a random one that is not the last
  function speak(forced) {
    shutUp();
    let i;
    if (typeof forced === 'number') i = forced;
    else { const pool = storeManRandomPool(); do { i = pool[Math.floor(Math.random() * pool.length)]; } while (i === last && pool.length > 1); }
    last = i;
    const audio = new Audio(STOREMAN_LINES[i]);
    audio.volume = STOREMAN_TALK.volume;
    current = audio;
    const done = () => {
      clearTimeout(flapTimer); setMouth(false);
      if (current === audio) current = null;
      if (talking) timer = setTimeout(speak, STOREMAN_TALK.minGapMs + Math.random() * (STOREMAN_TALK.maxGapMs - STOREMAN_TALK.minGapMs));
    };
    audio.addEventListener('ended', done);
    audio.addEventListener('error', done);
    audio.play().then(() => {
      startFlapping();
    }).catch((error) => {
      // the browser refuses sound before the visitor has touched the page: wait for the first click / key / tap and speak then
      if (error && error.name === 'NotAllowedError') { if (current === audio) current = null; waitForTouch(); }
      else done();
    });
  }

  let waitingForTouch = false;
  function waitForTouch() {
    if (waitingForTouch) return;
    waitingForTouch = true;
    const stop = onGesture(() => {
      stop();
      waitingForTouch = false;
      if (talking) timer = setTimeout(speak, 400);
    });
  }

  window.startStoreManTalking = function () {
    if (started) return; started = true;
    if (talking) timer = setTimeout(speak, STOREMAN_TALK.firstDelayMs);
  };

  // used by the dev window
  window.storeMan = {
    lineCount: STOREMAN_LINES.length,
    say: (index) => speak(typeof index === 'number' ? index : undefined),
    sayDress() {                       // a line for when something is put on him (never the same one twice in a row)
      const options = STOREMAN_DRESS_LINES.map((n) => n - 1).filter((i) => i !== lastDress);
      lastDress = options[Math.floor(Math.random() * options.length)];
      speak(lastDress);
    },
    setTalking(on) {
      talking = !!on;
      if (!talking) shutUp();
      else if (started && !current) timer = setTimeout(speak, 600);
    },
    get talking() { return talking; },
    get speaking() { return !!current; }
  };
})();
// ========================================================================

  $(document).ready(function(){
    $('.music').hover(function(e) {
        $('#chat-box').css({'top': e.pageY + 20, 'left': e.pageX + 20}).fadeIn('slow');
    }, function() {
        $('#chat-box').hide();
    });

    $('.music').mousemove(function(e) {
        $('#chat-box').css({'top': e.pageY + 20, 'left': e.pageX + 20});
    });
});




// (an empty 60-times-a-second animation loop was here: it did nothing, so it is gone)



//!=======================================================================PREVIEW==========================================================


$('#rnbshirt').on('mousedown touchstart', function(e) {
  if(e.which === 3 || e.type === 'touchstart') {
    $('.show-image').find('img').attr('src', 'images/rnbpre1.png');
    $('.show-image').show();
  }
});



$(window).on('mouseup touchend', function(e) {
  if(e.which === 3 || e.type === 'touchend') {
    $('.show-image').hide();
  }
});

$(document).on('keydown', event => {
  if (event.code === 'KeyK') {
      $('.show-image').show();
  }
});


// ===================== HIDE / SHOW UI WITH ` (backtick) =====================
// Press ` to hide the clothing window + MUSIC / BACK HOME buttons for a clean view; press again to bring them back.
(function () {
  const st = document.createElement('style');
  st.textContent =
    '#mainGUI,#back,#music,#donate{transition:opacity .25s ease !important}' +
    'body.ui-hidden #mainGUI,body.ui-hidden #back,body.ui-hidden #music,body.ui-hidden #donate{opacity:0 !important;pointer-events:none !important;visibility:hidden;transition:opacity .25s ease,visibility 0s .25s !important}';
  document.head.appendChild(st);

  function toggle(e) {
    if (e.key !== '`' && e.code !== 'Backquote') return;
    const t = e.target;
    if (t && /^(input|textarea|select)$/i.test(t.tagName)) return;   // don't steal typing
    e.preventDefault();
    document.body.classList.toggle('ui-hidden');
  }
  document.addEventListener('keydown', toggle);

  // the shop lives in iframes; keys pressed while one has focus don't reach the page, so listen there too
  function hook() {
    document.querySelectorAll('iframe').forEach(f => {
      try { const d = f.contentDocument; if (d && !d.__tickHook) { d.__tickHook = true; d.addEventListener('keydown', toggle); } } catch (e) {}
    });
  }
  setInterval(hook, 700);
})();


// ===================== STORE MAN FITS THE WINDOW (desktop) =====================
// Scales him down on short windows so his whole body (head to feet) is always on screen.
(function () {
  const BODY_TOP = 64, BODY_BOTTOM = 862, IMG = 1000, SHOWN = 700;   // measured from storemanMAIN.png
  const k = SHOWN / IMG;
  const bodyH = (BODY_BOTTOM - BODY_TOP) * k;      // head-to-feet height at full size (~559px)
  const feetGap = (IMG - BODY_BOTTOM) * k;         // empty space under his feet in the image (~97px)
  const MARGIN_TOP = 20, MARGIN_BOTTOM = 14;
  function fit() {
    const s = Math.min(1, (window.innerHeight / (window.shopZoom || 1) - MARGIN_TOP - MARGIN_BOTTOM) / bodyH);   // (in the zoomed page's own pixels on big screens)
    const root = document.documentElement.style;
    root.setProperty('--ms', s.toFixed(3));
    root.setProperty('--manBottom', (MARGIN_BOTTOM - feetGap * s).toFixed(1) + 'px');
  }
  window.addEventListener('resize', fit);
  fit();
})();



// ===================== DEV WINDOW (press "," to show, "." to hide) =====================
// The shop's own debug panel. Everything here changes the live page and nothing is saved.
(function () {
  const gui = new GUI({ title: 'SHOP DEV  ( . to close )' });
  const el = gui.domElement;
  el.classList.add('shop-dev');
  // the page cancels every touch (touchstart -> preventDefault) so the shop does not scroll / zoom; that must not reach this window, or touch and pen taps do nothing here
  ['touchstart', 'touchend', 'touchmove'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));
  el.classList.add('dev-hidden');
  ['--font-size:15px', '--input-font-size:15px', '--width:400px', '--name-width:46%', '--widget-height:30px', '--padding:6px', '--spacing:6px'].forEach(v => {
    const [k, val] = v.split(':'); el.style.setProperty(k, val);
  });
  const openSound = new Audio('./audio/onOOO.mp3');
  const ping = () => { try { openSound.currentTime = 0; openSound.play().catch(() => {}); } catch (e) {} };

  function typing(e) { const t = e.target; return t && /^(input|textarea|select)$/i.test(t.tagName); }
  // the dev window only works while developing (npm run dev): never on the live site
  let devOnly = false;
  fetch('/__dev/ping', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { devOnly = !!(d && d.dev === true); }).catch(() => {});
  function keys(e) {
    if (!devOnly || typing(e)) return;
    if (e.key === ',') { el.classList.remove('dev-hidden'); ping(); }
    else if (e.key === '.') { el.classList.add('dev-hidden'); ping(); }
  }
  document.addEventListener('keydown', keys);
  // the shop is in iframes; keys pressed while one has focus never reach the page, so listen there too
  setInterval(() => {
    document.querySelectorAll('iframe').forEach(f => {
      try { const d = f.contentDocument; if (d && !d.__devHook) { d.__devHook = true; d.addEventListener('keydown', keys); } } catch (e) {}
    });
  }, 700);

  // ---- time of day ----
  function swapTrackNow() {
    const wanted = pickTrack();
    if (currentTrack && wanted !== currentTrack && !currentTrack.paused) {
      currentTrack.pause(); currentTrack.currentTime = 0;
      playWhenAllowed(wanted);
    }
  }
  const time = gui.addFolder('Time of day');
  const timeState = {
    mode: 'auto',
    get nowPlaying() { return { day: 'DAY', night: 'NIGHT', threeam: '3 AM' }[shopMode()] + (SHOP_MODE.override === 'auto' ? '  (from clock)' : '  (forced)'); },
    get systemTime() { return new Date().toLocaleTimeString(); }
  };
  time.add(timeState, 'mode', { 'Auto (system clock)': 'auto', 'Day': 'day', 'Night': 'night', '3 AM  (it do be 3am)': 'threeam' })
    .name('mode').onChange((m) => { SHOP_MODE.override = m; applyRoomImage(); swapTrackNow(); });
  time.add(timeState, 'nowPlaying').name('showing now').disable().listen();
  time.add(timeState, 'systemTime').name('system time').disable().listen();

  // ---- music ----
  const music = gui.addFolder('Music');
  const musicState = {
    get muted() { return musicON === 1; },
    set muted(v) { if (v !== (musicON === 1)) $MUSIC.trigger('click'); },
    volume: musicVolume,
    restart() { if (currentTrack) { currentTrack.currentTime = 0; currentTrack.play().catch(() => {}); } else playWhenAllowed(pickTrack()); },
    pauseResume() { if (!currentTrack) return playWhenAllowed(pickTrack()); if (currentTrack.paused) currentTrack.play().catch(() => {}); else currentTrack.pause(); }
  };
  music.add(musicState, 'muted').name('muted (MUSIC button)').listen();
  music.add(musicState, 'volume', 0, 1, 0.01).onChange((v) => {
    musicVolume = v;
    if (musicON === 0) { storeMusicDay.volume = v; storeMusicNight.volume = v; threeAM.volume = v; }
  });
  music.add(musicState, 'restart').name('restart track');
  music.add(musicState, 'pauseResume').name('pause / play track');

  // ---- store man ----
  const man = gui.addFolder('Store man');
  const manState = {
    get talking() { return window.storeMan ? window.storeMan.talking : true; },
    set talking(v) { if (window.storeMan) window.storeMan.setTalking(v); },
    line: 1,
    sayRandom() { if (window.storeMan) window.storeMan.say(); },
    sayLine() { if (window.storeMan) window.storeMan.say(Math.round(manState.line) - 1); },
    blink() {
      eyes.currentTime = 0; eyes.play().catch(() => {});
      $('.manimage').attr('src', './images/manblink.png');
      setTimeout(() => $('.manimage').attr('src', './images/storemanMAIN.png'), 400);
    }
  };
  man.add(manState, 'talking').name('talks on his own').listen();
  man.add(manState, 'sayRandom').name('say a random line now');
  man.add(manState, 'line', 1, STOREMAN_LINES.length, 1).name('line number');
  man.add(manState, 'sayLine').name('play that line');
  man.add(manState, 'blink').name('blink now');
  man.add(STOREMAN_TALK, 'minGapMs', 0, 300000, 500).name('idle pause min (ms, 1000 = 1s)');
  man.add(STOREMAN_TALK, 'maxGapMs', 0, 300000, 500).name('idle pause max (ms, 1000 = 1s)');
  man.add(STOREMAN_TALK, 'volume', 0, 1, 0.01).name('voice volume');
  man.add(STOREMAN_TALK, 'flapMinMs', 30, 400, 5).name('mouth beat min (ms)');
  man.add(STOREMAN_TALK, 'flapMaxMs', 30, 400, 5).name('mouth beat max (ms)');

  // ---- clothes on him: a fit for each ITEM (all its colours share it). Put an item on and its numbers show up here. ----
  // Sizes are in the 1000 x 1000 space of his picture. Every slider has - and + buttons for one step at a time.
  if (window.dress) {
    const D = window.dress, redo = () => D.redraw();
    const stepper = (c) => {                       // - / + buttons on a slider
      const box = c.$widget;
      box.style.display = 'flex'; box.style.alignItems = 'center';
      const mk = (txt, dir) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = txt; b.title = (dir > 0 ? '+' : '-') + (c._step || 1);
        b.style.cssText = 'flex:0 0 26px;height:24px;margin-left:3px;padding:0;cursor:pointer;background:#3a3a3a;color:#fff;border:1px solid #666;border-radius:3px;font:700 15px/1 Arial';
        b.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          const step = c._step || 1, v = Number((c.getValue() + dir * step).toFixed(5));
          c.setValue(v);                           // (it keeps to the slider's limits)
        });
        box.appendChild(b);
      };
      mk('−', -1); mk('+', +1);
      return c;
    };
    const items = gui.addFolder('Clothes on him (fit per item)');
    const sub = [];
    const LIMITS = { w: [40, 800, 1], cx: [0, 1000, 1], top: [0, 700, 1], bottom: [0, 700, 1], cy: [0, 900, 1], cutShift: [-0.3, 0.3, 0.002], cutWiden: [0.2, 6, 0.01], cutDeepen: [0.2, 8, 0.01], cutLift: [-0.2, 0.2, 0.002] };
    const NAMES = { w: 'width', cx: 'centre left / right', top: 'top (up / down)', bottom: 'bottom (up / down)', cy: 'centre up / down', cutOn: 'cut the neck hole', cutBehind: 'put the cut piece back behind him', cutShift: 'neck cut: left / right', cutWiden: 'neck cut: wider / narrower', cutDeepen: 'neck cut: deeper / shallower', cutLift: 'neck cut: up / down' };
    function rebuild() {
      while (sub.length) sub.pop().destroy();
      const list = D.wornItems();
      items.title(list.length ? 'Clothes on him (fit per item)' : 'Clothes on him (put something on to fit it)');
      list.forEach((it) => {
        const f = items.addFolder(it.title + '  [' + it.slot + ']');
        sub.push(f);
        const o = Object.assign({}, it.values);
        const changed = () => D.setFit(it.title, o);
        Object.keys(o).forEach((k) => {
          if (k === 'cutOn' || k === 'cutBehind') { f.add(o, k).name(NAMES[k]).onChange(changed); return; }
          const [lo, hi, st] = LIMITS[k];
          stepper(f.add(o, k, lo, hi, st).name(NAMES[k]).onChange(changed));
        });
        f.add({ reset() { D.resetFit(it.title); rebuild(); } }, 'reset').name('back to automatic');
      });
    }
    D.onWornChange = rebuild;
    rebuild();
    const af = gui.addFolder('Longsleeve: hide his arms (all)');
    stepper(af.add(D.arms, 'fromX', 0.1, 0.45, 0.005).name('hide outside (x)').onChange(redo));
    stepper(af.add(D.arms, 'y0', 0.2, 0.5, 0.005).name('from height').onChange(redo));
    stepper(af.add(D.arms, 'y1', 0.3, 0.7, 0.005).name('to height').onChange(redo));
    gui.add({ off() { D.off(); } }, 'off').name('take everything off');
  }

  // ---- window / page ----
  const page = gui.addFolder('Page');
  const pageState = {
    get hideUI() { return document.body.classList.contains('ui-hidden'); },
    set hideUI(v) { document.body.classList.toggle('ui-hidden', !!v); },
    get clothingWindow() { return $GUI.css('transform') === 'none' || $GUI.css('transform') === 'matrix(1, 0, 0, 1, 0, 0)'; },
    set clothingWindow(v) { $GUI.css('transform', v ? 'translateX(0)' : ''); },
    get hideRoomImage() { return $roombox.css('visibility') === 'hidden'; },
    set hideRoomImage(v) { $roombox.css('visibility', v ? 'hidden' : ''); },
    get hideStoreMan() { return $('.manbox').css('visibility') === 'hidden'; },
    set hideStoreMan(v) { $('.manbox').css('visibility', v ? 'hidden' : ''); }
  };
  page.add(pageState, 'hideUI').name('hide buttons + window ( ` )').listen();
  page.add(pageState, 'clothingWindow').name('clothing window slid in').listen();
  page.add(pageState, 'hideStoreMan').name('hide store man');
  page.add(pageState, 'hideRoomImage').name('hide room background');

  // ---- settings stick, and ship ----
  // The tuning values above are kept in public/devSettings.json ("shop" part). In dev mode (`npm run dev`) a change is written
  // there a moment after you make it, so it comes with `npm run build`; every visitor loads that file at start-up.
  // Not saved on purpose: time-of-day mode, mute, and the "hide ..." switches (they would change what visitors see).
  const SAVED = new Set(['Music/volume', 'Store man/talking', 'Store man/minGapMs', 'Store man/maxGapMs', 'Store man/volume', 'Store man/flapMinMs', 'Store man/flapMaxMs']);
  const savedControllers = () => gui.controllersRecursive()
    .map((c) => ({ key: (c.parent && c.parent !== gui ? c.parent._title : '') + '/' + c.property, c }))
    .filter(({ key }) => SAVED.has(key));
  const defaults = {};
  savedControllers().forEach(({ key, c }) => { defaults[key] = c.getValue(); });

  let devMode = false, applying = false, saveTimer = 0;
  fetch('/__dev/ping', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { devMode = !!(d && d.dev === true); }).catch(() => {});
  function queueSave() {
    if (applying || !devMode) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const values = {};
      savedControllers().forEach(({ key, c }) => { if (c.getValue() !== defaults[key]) values[key] = c.getValue(); });
      if (window.dress && Object.keys(window.dress.fits).length) values['clothes/fits'] = window.dress.fits;   // each item's fit
      fetch('/__dev/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scope: 'shop', values }) })
        .catch((e) => console.warn('[dev settings] could not save', e));
    }, 500);
  }
  gui.onChange(queueSave);
  if (window.dress) window.dress.onFitsChange = queueSave;     // item fits are saved with the rest
  fetch('./devSettings.json?v=' + Date.now(), { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((all) => {
      const values = (all && all.shop) || {};
      applying = true;
      try { savedControllers().forEach(({ key, c }) => { if (key in values && values[key] !== c.getValue()) c.setValue(values[key]); }); }
      finally { applying = false; }
    })
    .catch(() => {});

  gui.close();
  gui.open();
  window.shopDev = gui;
})();


// go!
$(function () { setTimeout(startStore, 300); });
