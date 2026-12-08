// =====================================================================
//  CASSETTES  -  the only file you need to edit to add / remove a tape
// =====================================================================
//
//  HOW TO ADD A NEW CASSETTE
//  1. Put the song in  public/audio/   (e.g. mysong.mp3)
//  2. In Blender, add the cassette mesh to MusicCabnet.gltf, give it a
//     unique object name (e.g. "mySongCart") and re-export the gltf.
//  3. Copy any entry below, paste it at the end of the CASSETTES list and
//     change the fields:
//
//       name    – any label (only used in console warnings)
//       audio   – file name inside public/audio
//       model   – the object name from step 2
//       shelf   – where the tape rests in the cabinet (position + rotation)
//       button  – the invisible click-box you hover/click to pick the tape
//                 (position + rotation, in room coordinates)
//       inserted – (optional) override how the tape looks once it is in
//                 the player. Most tapes use the default pose below.
//
//  TIP: turn on "Red Debug" in the debug GUI (press "," in the page) to
//  see the hit-boxes, and use the camera/box sliders to find positions.
//
//  REORDERING: in the page you can click-drag tapes to rearrange them. A tape
//  moves between "slots": slot 1 = the `shelf` + `button` of the FIRST entry
//  below, slot 2 = the second entry, and so on. (A tape keeps its own z
//  rotation, so upside-down models stay correct.) The order is remembered in
//  the browser; use "reset tape order" in the debug GUI to go back to the order
//  of this list.
//
//  LOCAL_Y_OFFSET (below) shifts all tapes up/down on the shelf at once.
//
//  Positions are [x, y, z]. Rotations are [x, y, z] in radians.
//  Missing model names are reported in the browser console as a warning
//  instead of crashing the page.
// =====================================================================

// Pose every tape gets when it is pushed into the player.
// (Tapes that are modelled the other way up override this with `inserted`.)
export const DEFAULT_INSERTED_POSE = {
    position: [0.0281, 1.1, 0.4893],
    rotation: [0, 0, 3.14],
};

// Moves EVERY tape up (+) or down (-) on its shelf. This is added to the local y of each
// tape's `shelf` position (the tapes you add with the + button too), so you can nudge the whole
// row at once instead of editing every entry. 0 = exactly the positions written below.
// (The hover click-boxes and the pose inside the player are not moved.)
export const LOCAL_Y_OFFSET = 0.01;

// How far a tape slides up when you hover its button.
export const HOVER_LIFT = 0.05;

// The same pose, used by several tapes that are modelled upside down.
const FLIPPED_POSE = {
    position: [0.0281, 1.0788, 0.4893],
    rotation: [0, 0, 0],
};

export const CASSETTES = [
    // ------------------------- top shelf --------------------------
    {
        name: 'hello',
        audio: 'hello.mp3',
        model: 'helloCart',
        shelf:  { position: [0.6845, -0.2, 0.5382], rotation: [0, -1.1, 0] },
        button: { position: [2.15, 0.3, -0.75],  rotation: [0, -0.1, 0] },
        inserted: FLIPPED_POSE,
    },
    {
        name: 'nothing to say',
        audio: 'nothingtosay.mp3',
        model: 'ntsCart',
        shelf:  { position: [0.4, -0.2, 0.6], rotation: [0, -1.1, 0] },
        button: { position: [2.15, 0.3, -0.66], rotation: [0, -0.1, 0] },
        inserted: FLIPPED_POSE,
    },
    {
        name: 'gtag',
        audio: 'gtag.mp3',
        model: 'gtagCart',
        shelf:  { position: [0.15, -0.2, 0.6], rotation: [0, -1.1, 3.14] },
        button: { position: [2.18, 0.3, -0.592], rotation: [0, -0.1, 0] },
    },
    {
        name: 'thicc like mewtwo',
        audio: 'thiccLikeMewTwo.mp3',
        model: 'thiccLikeMew',
        shelf:  { position: [-0.0854, -0.1883, 0.5931], rotation: [0, -1.1, 3.14] },
        button: { position: [2.22, 0.3, -0.525], rotation: [0, -0.1, 0] },
    },
    {
        name: 'wii fit',
        audio: 'WiiFit.mp3',
        model: 'wiiFit',
        shelf:  { position: [-0.3143, -0.1912, 0.5666], rotation: [0, -1.1, 3.14] },
        button: { position: [2.22, 0.3, -0.455], rotation: [0, -0.1, 0] },
    },
    {
        name: 'family game night',
        audio: 'familygamenight.mp3',
        model: 'familygamenight',
        shelf:  { position: [-0.5208, -0.1916, 0.5429], rotation: [0, -1.1, 3.14] },
        button: { position: [2.22, 0.3, -0.39], rotation: [0, -0.1, 0] },
    },
    {
        name: 'creative mode',
        audio: 'creativemode.mp3',
        model: 'creativeModeCart',
        shelf:  { position: [-0.7085, -0.1912, 0.5211], rotation: [0, -1.2, 3.14] },
        button: { position: [2.22, 0.3, -0.335], rotation: [0, -0.1, 0] },
    },

    // ------------------------ bottom shelf ------------------------
    {
        name: 'cotton mouth',
        audio: 'cottonmouth.mp3',
        model: 'cottonMouth',
        shelf:  { position: [0.6572, -0.7027, 0.7186], rotation: [0, -1.25, 3.14] },
        button: { position: [2.1, 0.15, -0.73], rotation: [0, 0, 0] },
    },
    {
        name: 'liverpool',
        audio: 'liverpool.mp3',
        model: 'liverpool',
        shelf:  { position: [0.4149, -0.7073, 0.7095], rotation: [0, -1.2, 3.14] },
        button: { position: [2.1, 0.15, -0.645], rotation: [0, 0, 0] },
    },
    {
        name: 'flip flops in the rain',
        audio: 'flipflopsintherain.mp3',
        model: 'flipflopsintherain',
        shelf:  { position: [0.1865, -0.7092, 0.7088], rotation: [0, -1.1, 3.14] },
        button: { position: [2.1, 0.155, -0.575], rotation: [0, 0, 0] },
    },
    {
        name: 'hater say',
        audio: 'hatersay.mp3',
        model: 'hatersayCart',
        shelf:  { position: [-0.0257, -0.7035, 0.7075], rotation: [0, -1.2, 3.14] },
        button: { position: [2.1, 0.16, -0.51], rotation: [0, 0, 0] },
    },
    {
        name: 'philip hoffman',
        audio: 'Philiphoffmin.mp3',
        model: 'piliphoffmanCart',
        shelf:  { position: [-0.2254, -0.7094, 0.665], rotation: [0, -1.2, 3.14] },
        button: { position: [2.1, 0.16, -0.45], rotation: [0, 0, 0] },
    },
    {
        name: 'bars',
        audio: 'bars.mp3',
        model: 'barsCart',
        shelf:  { position: [-0.453, -0.7069, 0.6878], rotation: [0, -1.2, 3.14] },
        button: { position: [2.1, 0.16, -0.385], rotation: [0, -0.2, 0] },
    },
];
