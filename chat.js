// =====================================================================
//  THE CHAT  -  the drawing chat on the grass
//
//  startChatWindows({ url })  shows:
//    1. a window asking for your name
//    2. then three windows you can drag anywhere (by their orange title bar): Chat (the feed), Who's here, and Message
//       Message: draw with the pen, write with the text tool (click anywhere in the box and type), any colour, any size
//
//    3. while you walk around (glasshead cheat) the windows hide and a see-through live chat sits on the right instead
//  Nothing from other people can ever be a link or a picture from somewhere else: names and text are only ever shown as plain text,
//  and the only pictures shown are drawings made in this chat (checked here and on the server).
//
//  Everything lives in its own sealed-off box (a shadow root), so the page's own styles can't bend it out of shape.
//  Talks to server/chat-server.mjs or the Cloudflare worker. What other people send is shown as text / a picture, never as HTML.
// =====================================================================
import { DEFAULT_CHARACTER, PART_SIZES, HAIR_OFFSET, OLD_HAIR_SIZE } from './characterDefault.js'

const DRAW_W = 230, DRAW_H = 80, LINE = 16                  // smallest message box: 230 x 80 little pixels (it grows with the Message window), lines are 16 tall
const MAX_DRAW = 700                                         // the server takes drawings up to 700 x 700 little pixels
const SAVED_KEY = 'gh-chat-saved', MAX_SAVED = 40
const AUTOSCROLL_KEY = 'gh-chat-autoscroll'
let autoScroll = true, autoResize = false, fitFeed = null
// The date sits right after the name tab. The tab's width is only known once the message is on screen (and changes with the zoom or a window that was hidden),
// so it is watched and the date follows it: measured too early (a window not shown yet) it used to end up on top of the name.
const whenOf = new WeakMap()
const whenWatch = window.ResizeObserver ? new ResizeObserver((entries) => { for (const e of entries) { const w = whenOf.get(e.target); if (w && e.target.offsetWidth) { w.style.left = e.target.offsetWidth + 2 + 'px'; w.style.right = 'auto' } } }) : null
function placeWhen(tab, when) {
    whenOf.set(tab, when)
    if (whenWatch) whenWatch.observe(tab)
    else requestAnimationFrame(() => { when.style.left = tab.offsetWidth + 2 + 'px'; when.style.right = 'auto' })
}
const AUTORESIZE_KEY = 'gh-chat-autoresize'
try { autoResize = localStorage.getItem(AUTORESIZE_KEY) === '1' } catch (e) {}      // off unless you turned it on
try { autoScroll = localStorage.getItem(AUTOSCROLL_KEY) !== '0' } catch (e) {}      // on unless you turned it off
const MAX_NAME = 20, MAX_TEXT = 200
const COLORS = ['#f08a00', '#e0405a', '#2fa84f', '#3a6fd8', '#9a4fd0', '#10a3a3', '#b8703a', '#d04fa0']   // one per person
const PALETTE = ['#000000', '#555555', '#999999', '#ffffff', '#e0182d', '#f08a00', '#f5d60a', '#7ad000', '#10a050', '#10b8c8', '#2a64e0', '#7a3fd0', '#e04fb0', '#8a5a2a', '#ffb0a0', '#a0e0ff']
const ROOMS = ['A', 'B', 'C', 'D']           // (only one chat for now: you join the first room that has space)
const LAYOUT_KEY = 'gh-chat-layout-3'      // (a new name, so everybody gets the new default placement once)
const NAME_KEY = 'gh-chat-name'
// (moves what this browser kept under the old names to the new ones, once)
try { for (const [from, to] of [['pc-saved-drawings', SAVED_KEY], ['pc-name', NAME_KEY]]) { const v = localStorage.getItem(from); if (v !== null) { if (localStorage.getItem(to) === null) localStorage.setItem(to, v); localStorage.removeItem(from) } } } catch (e) {}
const SAFE_DRAWING = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/   // the only kind of picture ever shown: a drawing from this chat

const CSS = `
:host{all:initial}
*{cursor:var(--cur-main)}
button,.bar,.rz,.tab.mine,.saved div,.ctxbtn,.pop .swatches span,.bar .x,.namebtn{cursor:var(--cur-click)!important}
*{box-sizing:border-box;margin:0;padding:0;font-family:Arial,Helvetica,sans-serif}
canvas,img.draw{image-rendering:pixelated;image-rendering:crisp-edges}
.win{position:fixed;display:flex;flex-direction:column;background:#f7f7f4;border:2px solid #1b1b1b;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.45);overflow:hidden;color:#222;font-size:13px;-webkit-user-select:none;user-select:none;touch-action:manipulation}
.bar{display:flex;align-items:center;height:24px;padding:0 8px;background:#f2a623;color:#fff;font-size:13px;font-weight:bold;text-shadow:0 1px 0 rgba(0,0,0,.35);touch-action:none}
.bar .grip{margin-left:auto;opacity:.7;letter-spacing:-2px}
.bar .auto{margin-left:10px;height:16px;padding:0 7px;border:1px solid #6b4a00;border-radius:8px;background:#fff0d0;color:#6b4a00;font-size:10px;font-weight:bold;line-height:14px;text-shadow:none;white-space:nowrap}
.bar .auto.on{background:#fff;color:#222}
.bar .auto.on::before{content:'\\2713 '}
.body{display:block;position:relative;flex:1;min-height:0;background:#f7f7f4}
.feedwin{background:#a9a9a9 repeating-linear-gradient(to bottom,#a0a0a0 0 2px,#b3b3b3 2px 4px)}   /* the Chat window's grey stripes also run under its bottom strip */
.foot{display:flex;align-items:center;flex:none;height:14px}   /* the bottom strip of a resizable window: the grab corner lives here, so it never covers the content */
.rz{position:static;flex:none;width:14px;height:14px;margin-left:auto;touch-action:none;border-top-left-radius:4px;background:linear-gradient(135deg,transparent 0 50%,#f2a623 50% 60%,transparent 60% 70%,#f2a623 70% 80%,transparent 80%)}
.foot .err{flex:1;min-width:0;height:14px;line-height:14px;padding:0 8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.layer{display:block}
button{font:inherit;color:#222}
/* name window */
.name .body{padding:14px 14px 10px}
.name input{display:block;width:100%;height:34px;border:2px solid #f2a623;border-radius:5px;font-size:18px;padding:0 8px;background:#fff;color:#000;outline:none;-webkit-user-select:text;user-select:text}
.name .note{display:block;margin-top:8px;font-size:12px;color:#666;min-height:16px}
.name .note.err{color:#d01020}
.name .row{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}
.btn{display:inline-block;border:1px solid #6b4a00;background:#fff;border-radius:6px;padding:4px 14px;font-size:13px}
.btn:hover{background:#ffe9b0}
.btn:active{background:#f6c860}
/* feed */
.feed{display:block;height:100%;overflow-x:hidden;overflow-y:auto;padding:6px;background:#a9a9a9 repeating-linear-gradient(to bottom,#a0a0a0 0 2px,#b3b3b3 2px 4px)}
.feed::-webkit-scrollbar,.who::-webkit-scrollbar,.savedwin .body::-webkit-scrollbar{width:10px;height:10px}
.feed::-webkit-scrollbar-thumb,.who::-webkit-scrollbar-thumb,.savedwin .body::-webkit-scrollbar-thumb{background:#f2a623;border-radius:5px}
.feed::-webkit-scrollbar-corner,.who::-webkit-scrollbar-corner{background:transparent}
.feed::-webkit-scrollbar-thumb{background:#f2a623;border-radius:5px}
.mini{transition:opacity .6s;opacity:0;position:fixed;right:10px;top:12vh;width:300px;height:62vh;display:none;overflow-y:auto;padding:6px;pointer-events:none;background:rgba(20,18,30,.28);border:1px solid rgba(255,255,255,.35);border-radius:8px;scrollbar-width:none;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 12%)}
.mini::-webkit-scrollbar{display:none}
.mini>:first-child{margin-top:60vh}
.mini .line{font-size:11px;line-height:15px;padding:1px 6px;margin-bottom:4px;background:rgba(5,5,5,.6);border-color:rgba(255,255,255,.4)}
.mini .msg{width:auto;max-width:100%;margin-bottom:4px;background:rgba(255,255,255,.72);border-width:2px}
.mini .msg img.draw{width:auto!important;height:auto!important;max-width:100%!important;max-height:150px!important;display:block;margin-top:14px}
.mini .tab{font-size:11px;height:15px;line-height:13px;padding:0 6px 0 4px}
.ctx{position:fixed;z-index:2147483200;min-width:200px;background:#a9a9a9 repeating-linear-gradient(to bottom,#a0a0a0 0 2px,#b3b3b3 2px 4px);border:2px solid #1b1b1b;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.45);overflow:hidden;color:#222;font-size:13px;-webkit-user-select:none;user-select:none}
.ctx .ctxhead{height:22px;line-height:22px;padding:0 8px;background:#f2a623;color:#fff;font-size:13px;font-weight:bold;text-shadow:0 1px 0 rgba(0,0,0,.35);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ctx .ctxbtn{display:block;width:calc(100% - 12px);margin:6px;padding:6px 10px;text-align:left;background:#fff;border:1px solid #6b4a00;border-radius:6px;font-size:13px}
.ctx .ctxbtn:hover{background:#ffe9b0}
.ctx .ctxbtn:active{background:#f6c860}
.askback{position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483300;background:rgba(0,0,0,.25)}
.ask{left:50%;top:50%;transform:translate(-50%,-50%);width:260px;z-index:2147483301}
.ask .askin{display:block;box-sizing:border-box;width:calc(100% - 12px);margin:8px 6px 2px;padding:6px 8px;border:1px solid #6b4a00;border-radius:6px;background:#fff;font:13px 'Courier New',monospace;color:#222;-webkit-user-select:text;user-select:text}
.ask .askrow{display:flex}.ask .askrow .ctxbtn{flex:1;text-align:center;width:auto}
.saved div i{position:absolute;left:0;right:0;bottom:0;padding:1px 3px;background:rgba(242,166,35,.92);color:#fff;font-size:10px;font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 0 rgba(0,0,0,.35)}
.when{position:absolute;right:4px;top:2px;z-index:3;font-size:10px;line-height:12px;color:#666;background:rgba(255,255,255,.85);padding:0 4px;border-radius:4px;pointer-events:none;white-space:nowrap}
.line .when{position:static;float:right;margin-left:8px;background:none;color:#aaa}
.mini .when{font-size:9px}
.charbtn{flex:0 1 26px!important;min-height:20px;font-size:11px;color:#5a2a9a!important;background:linear-gradient(#f6f0ff,#e4d8f6)!important;border-color:#8a6ab0!important}
.charwin .body{display:flex;gap:6px;padding:6px}
.charmain{position:relative;display:flex;flex-direction:column;flex:1;min-width:0;min-height:0;gap:4px}
.charhead{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.tab2{border:1px solid #6b4a00;background:#fff;border-radius:6px 6px 0 0;padding:2px 12px;font-size:12px}
.tab2.on{background:#f2a623;color:#fff;font-weight:bold}
.chartip{font-size:11px;font-style:italic;color:#7a6a9a;margin-left:6px}
.mini-btn{border:1px solid #aaa;background:#fff;border-radius:5px;font-size:10px;padding:1px 6px;margin-left:auto}
.mirrorgroup{margin-left:auto;display:flex;align-items:center;gap:6px}
.mirrorgroup .mirrortog{margin-left:0}
.copyback{font-size:11px;border:1px solid #aaa;background:#fff;border-radius:10px;padding:1px 9px;color:#555}
.copyback:hover{border-color:#f2a623;color:#000}
.copyback:active{background:#ffe9b0}
.mirrortog{margin-left:auto;display:flex;align-items:center;gap:4px;font-size:11px;border:1px solid #aaa;background:#fff;border-radius:10px;padding:1px 8px 1px 3px;color:#555}
.mirrortog i{width:22px;height:12px;border-radius:6px;background:#ccc;position:relative;display:block;transition:background .15s}
.mirrortog i:after{content:'';position:absolute;left:1px;top:1px;width:10px;height:10px;border-radius:50%;background:#fff;transition:left .15s}
.mirrortog.on{color:#000;border-color:#f2a623}
.mirrortog.on i{background:#f2a623}
.mirrortog.on i:after{left:11px}
.charpeek{position:absolute;right:4px;bottom:4px;display:flex;flex-direction:column;align-items:center;gap:1px;padding:3px 4px 4px;border:1px solid #ddd;border-radius:6px;background:rgba(255,255,255,.85);z-index:3}
.charpeek span{font-size:9px;color:#888}
.charpeek canvas{image-rendering:pixelated;display:block}
.charstage{position:relative;flex:1;min-height:0;overflow:hidden;border:1px solid #ddd;border-radius:6px;background:#fbfbf8}
.charbox{position:absolute;display:block;border:2px solid #8a8ab8;border-radius:3px;box-sizing:content-box;margin:-2px 0 0 -2px;background:#fff repeating-linear-gradient(to right,transparent 0 calc(var(--z)*4 - 1px),#e3e7f2 calc(var(--z)*4 - 1px) calc(var(--z)*4)),repeating-linear-gradient(to bottom,#fff 0 calc(var(--z)*4 - 1px),#e3e7f2 calc(var(--z)*4 - 1px) calc(var(--z)*4));touch-action:none}
.charbox.hairbox{border-style:dashed;border-color:#b8a8d8}
.charbox canvas.hairghost{position:absolute;opacity:.28;image-rendering:pixelated;pointer-events:none;z-index:0}
.charbox .hguide{position:absolute;display:block;pointer-events:none;z-index:3}
.charbox .hguide.hv{background:rgba(214,60,120,.55)}
.charbox .hguide.hh{background:rgba(214,60,120,.28)}
.charbox .hguide.hn{border-top:2px dotted rgba(60,120,200,.6)}
.charbox .hguide.hc{width:10px;height:10px;border:2px solid #d63c78;border-radius:50%;background:rgba(255,255,255,.6)}
.charbox canvas.accover{position:absolute;z-index:4;image-rendering:pixelated;pointer-events:none}
.charbox canvas.accunder{position:absolute;z-index:1;image-rendering:pixelated;pointer-events:none}
.charbox.accdrop{outline:3px solid #2aa84a;outline-offset:1px}
.accbtn{font-size:11px}
.accwin .body,.hairwin .body{display:flex;gap:6px;padding:6px}
.accrow{display:flex;align-items:center;gap:6px;font-size:11px}
.accwin select{font-size:11px;padding:1px 3px}
.accview{position:relative;flex:none;width:288px;height:288px;overflow:hidden;border:1px solid #888;border-radius:4px;touch-action:none;cursor:crosshair;background:#fff repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0 0/16px 16px}
.accview canvas.accdraw{position:absolute;image-rendering:pixelated;display:block}
.accview .zoombadge{position:absolute;left:3px;bottom:3px;z-index:5;padding:0 5px;border-radius:8px;background:rgba(40,40,90,.8);color:#fff;font-size:10px;line-height:15px;pointer-events:none}
.anchorbtn{flex:1;padding:4px 6px;border:1px solid #2aa84a;background:#e6f8ea;border-radius:5px;font-size:11px;touch-action:none;user-select:none}
.anchorbtn:active{background:#bdeec8}
.accghost{position:fixed;z-index:2147483100;pointer-events:none;opacity:.75;image-rendering:pixelated;outline:1px dashed #2aa84a}
.hairh{position:absolute;z-index:6;background:rgba(138,122,184,.28);border-radius:4px;touch-action:none}
.hairh:hover,.hairh.on{background:rgba(138,122,184,.6)}
.hairh.hx{cursor:ew-resize;width:9px}.hairh.hy{cursor:ns-resize;height:9px}
.charbox.zoomed{overflow:hidden}
.charbox.zoomed .charlabel{display:none}
.charbox .zoombadge{position:absolute;left:3px;bottom:3px;z-index:5;padding:0 5px;border-radius:8px;background:rgba(40,40,90,.8);color:#fff;font-size:10px;line-height:15px;pointer-events:none;display:none}
.charbox.zoomed .zoombadge{display:block}
.charbox canvas{position:absolute;left:0;top:0;width:100%;height:100%;image-rendering:pixelated;pointer-events:none}
.charbox canvas.charover{z-index:2}
.charbox.headbox .charlabel{left:calc(100% + 6px);top:auto;bottom:2px;font-size:11px;font-weight:bold;color:#6a6aa8}
.charbox.hairbox .charlabel{font-size:11px;font-weight:bold;color:#8a7ab8}
.charbox canvas.charover{opacity:.95}
.charlabel{position:absolute;left:2px;top:-14px;font-size:9px;color:#8a8ab8;white-space:nowrap;pointer-events:none}
.charfoot{display:flex;align-items:center;gap:6px;justify-content:flex-end;flex-wrap:wrap;padding-right:14px}   /* (room for the resize corner) */
.charnote{margin-right:auto;font-size:11px}
.chartools{grid-template-rows:repeat(6,28px)!important}
.line{display:block;margin:0 0 6px;padding:2px 8px;border-radius:6px;background:#050505;border:1px solid #cfcfcf;color:#fff;font-size:13px;line-height:18px;word-break:break-word}
.line b{color:#e6e63a;font-weight:normal}
.msg{display:block;width:max-content;position:relative;margin:0 0 6px;background:#fff repeating-linear-gradient(to bottom,transparent 0 calc(var(--k)*${LINE}px - 1px),#f6dcb4 calc(var(--k)*${LINE}px - 1px) calc(var(--k)*${LINE}px));border:2px solid var(--c);border-radius:7px;overflow:hidden}
.msg img.draw{display:block;max-width:none;position:static;cursor:zoom-in!important}
.tab{position:absolute;left:-2px;top:-2px;display:block;padding:0 10px 0 6px;height:calc(var(--k)*13px);line-height:calc(var(--k)*13px - 2px);background:#fff;border:2px solid var(--c);border-radius:7px 0 12px 0;color:var(--c);font-size:calc(var(--k)*9px);white-space:nowrap;z-index:2;pointer-events:none}
/* members */
.who{display:block;padding:6px 8px;height:100%;overflow-y:auto}
.who div{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:13px;white-space:nowrap}
.who i{display:inline-block;width:10px;height:10px;border:1px solid #333;background:var(--c)}
.who .me{font-weight:bold}
/* composer */
.compose .body{display:flex;padding:6px;gap:6px}
.compose .tab.mine{pointer-events:auto}
.compose .tab.mine:hover{background:#fff3dc}
.rename{position:absolute;left:0;top:0;z-index:4;height:calc(var(--k)*13px + 2px);width:calc(var(--k)*130px);border:2px solid #f2a623;border-radius:7px 0 12px 0;font-size:calc(var(--k)*9px);padding:0 6px;outline:none;background:#fff;color:#000;-webkit-user-select:text;user-select:text}
.tools{display:grid;grid-auto-flow:column;grid-template-rows:repeat(8,28px);grid-auto-columns:30px;gap:4px;height:100%;flex:none;align-content:start}   /* a short window: the icons go into more columns */
.tool{display:flex;align-items:center;justify-content:center;width:30px;height:28px;flex:none;border:1px solid #aaa;border-radius:4px;background:#fff;font-size:15px;line-height:26px;text-align:center;padding:0}
.tool svg{width:18px;height:18px;display:block}
.tool.word{font-size:10px;font-weight:bold}
.tool:hover{border-color:#f2a623}
.tool.on{background:#f2a623;border-color:#b06a00;color:#fff}
.tool .sw{display:inline-block;width:18px;height:18px;border:1px solid #333;border-radius:50%;vertical-align:middle;background:linear-gradient(to right,transparent 50%,var(--cur,#000) 50%),conic-gradient(#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)}   /* a mini colour wheel: the left half is every colour, the right half is the colour you have */
.sep{display:none}
.paper{position:relative;flex:1;min-width:0;min-height:0;border:2px solid #f2a623;border-radius:7px;overflow:hidden;background:#fff repeating-linear-gradient(to bottom,transparent 0 calc(var(--k)*${LINE}px - 1px),#f6dcb4 calc(var(--k)*${LINE}px - 1px) calc(var(--k)*${LINE}px))}
.paper canvas{position:absolute;left:0;top:0;display:block}
.paper canvas.ink{touch-action:none}
.paper canvas{transform-origin:0 0}
.paper.zoomed{background:#fff}
.paper.zoomed canvas{image-rendering:pixelated}
.paper .zoombadge{position:absolute;right:4px;bottom:3px;z-index:5;padding:0 5px;border-radius:8px;background:rgba(40,40,90,.8);color:#fff;font-size:10px;line-height:15px;pointer-events:none;display:none}
.paper.zoomed .zoombadge{display:block}
.side{display:flex;flex-direction:column;justify-content:space-between;gap:6px;flex:none;width:64px;min-height:0;overflow:hidden}
.big{display:block;width:64px;flex:1;min-height:22px;border:1px solid #9a9a9a;border-radius:6px;background:linear-gradient(#fdfdfd,#e0e0e0);font-size:12px;font-weight:bold;padding:0}
.big:hover{background:#ffe9b0}
.big:active{background:#f6c860}
.big.walkbtn{flex:0 1 34px;min-height:22px;display:flex;align-items:center;justify-content:center;background:linear-gradient(#e6f6e0,#bfe3b4);border-color:#4f8a45}
.big.walkbtn svg{width:26px;height:26px;display:block;color:#1f4a1a}
.big.home{flex:0 1 34px;min-height:22px;background:linear-gradient(#ffd9d9,#f2b0b0);border-color:#a05050}
.err{display:block;color:#d01020;font-size:12px;height:16px;padding:0 8px 4px}
/* pop-ups (colour, size) */
.pop{position:absolute;left:76px;top:6px;z-index:30;background:#fffdf6;border:2px solid #f2a623;border-radius:7px;padding:8px;box-shadow:0 6px 18px rgba(0,0,0,.3);display:block}
.pop .swatches{display:grid;grid-template-columns:repeat(10,20px);gap:4px;margin-top:8px}
.pop .swatches span{display:block;width:20px;height:20px;border:1px solid #444}
.pop .swatches span.on{outline:2px solid #e0182d;outline-offset:1px}
.pop .wheelrow{display:flex;gap:10px;align-items:stretch}
.pop canvas.wheel{display:block;width:140px;height:140px;touch-action:none;image-rendering:auto}
.pop canvas.val{display:block;width:18px;height:140px;touch-action:none;border:1px solid #888;image-rendering:auto}
.pop .now{display:block;width:64px;height:44px;border:1px solid #333}
.pop .nowcol{display:flex;flex-direction:column;gap:4px;width:64px}
.pop .hexin{display:block;width:64px;box-sizing:border-box;font:11px monospace;padding:2px 3px;border:1px solid #888;border-radius:3px;-webkit-user-select:text;user-select:text;background:#fff;color:#222}
.pop .copybtn{display:block;width:64px;font-size:11px;padding:2px 0;border:1px solid #9a9a9a;border-radius:4px;background:linear-gradient(#fdfdfd,#e0e0e0)}
.pop .copybtn:hover{background:#ffe9b0}
.pop .editbar{align-items:center;gap:6px;margin:-2px 0 8px;padding:4px 6px;font-size:11px;color:#555;background:#efe6cf;border-radius:5px;box-shadow:inset 0 2px 4px rgba(0,0,0,.35),inset 0 0 0 1px rgba(0,0,0,.15)}
.pop .editbar i{display:block;flex:none;width:14px;height:14px;border:1px solid #333;border-radius:3px}
.loupe{position:fixed;z-index:2147483647;pointer-events:none;padding:4px;background:#fffdf6;border:2px solid #1b1b1b;border-radius:10px;box-shadow:0 8px 22px rgba(0,0,0,.5);transform-origin:20% 20%;animation:loupein .14s cubic-bezier(.2,1.5,.35,1)}
.loupe canvas{display:block;width:126px;height:126px;image-rendering:pixelated;border-radius:4px}
.loupelabel{display:flex;align-items:center;gap:6px;margin-top:4px;font:11px monospace;color:#222}
.loupelabel i{display:block;width:14px;height:14px;border:1px solid #333;border-radius:3px}
@keyframes loupein{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
.win.popin{will-change:transform}
.pop .swatches span.edit{outline:2px dashed #2a64e0;outline-offset:1px}
.pop input[type=range]{width:180px;display:block}
.pop canvas.demo{display:block;margin-top:8px;border:1px solid #ddd;background:#fff;width:180px;height:70px}
.pop .sizenum{display:inline-block;margin-left:6px;font-size:12px;font-weight:bold}
.pop label{display:block;font-size:12px;margin-bottom:4px}
.saved{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;margin-top:6px}
.savedwin .body{padding:8px;overflow-y:auto}
.bar .x{margin-left:8px;width:18px;height:18px;line-height:15px;border:1px solid #6b4a00;border-radius:4px;background:#fff;color:#222;font-size:13px;font-weight:bold;text-align:center;padding:0;text-shadow:none}
.bar .x:hover{background:#ffd0d0}
@media (pointer:coarse){.bar{height:34px;font-size:14px}.bar .x{width:28px;height:28px;line-height:24px;font-size:17px}.rz{width:30px;height:30px}.btn,.ctxbtn{padding:8px 14px;min-height:34px}.tab{min-height:30px}button{min-height:30px}input[type=checkbox]{width:20px;height:20px}.pop .swatches span{min-width:26px;min-height:26px}}
.big.namebtn{flex:0 1 26px;min-height:20px;font-size:11px;color:#a01010;background:linear-gradient(#fff4f4,#f6dede);border-color:#b07070}
.saved div{position:relative;display:block;border:1px solid #bbb;border-radius:4px;background:#fff;height:70px;overflow:hidden}
.saved div:hover{border-color:#f2a623}
.saved img{display:block;width:100%;height:100%;object-fit:contain;position:static;image-rendering:auto}
.saved b{position:absolute;right:2px;top:2px;width:16px;height:16px;line-height:14px;text-align:center;background:#fff;border:1px solid #666;border-radius:3px;font-size:11px;font-weight:normal}
.saved b:hover{background:#ffd0d0}
.hint{display:block;font-size:11px;color:#777}
/* the admin's name: shimmering colours wherever it shows */
.adm{background:linear-gradient(90deg,#ff2d6f,#ffb300,#29d17a,#2b9bff,#b24dff,#ff2d6f);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent!important;-webkit-text-fill-color:transparent;font-weight:bold;animation:admshine 4s linear infinite}
.tab.adm{background-color:#fff;-webkit-background-clip:text}
.msg.admmsg{border-color:#ffb300;box-shadow:0 0 0 1px #ff2d6f}
@keyframes admshine{to{background-position:300% 0}}
/* muted: a little crossed-out speaker by the name */
.muteic{display:inline-block;width:13px;height:13px;flex:none;vertical-align:-2px;color:#d01020}
.muteic svg{width:100%;height:100%;display:block}
.mutebar{display:none;position:absolute;left:6px;right:6px;bottom:4px;z-index:5;padding:3px 8px;border-radius:5px;background:#3a0a10;color:#ffd6dc;font-size:11px;align-items:center;gap:6px}
.mutebar.on{display:flex}
/* the admin window */
.adminwin .body{display:block;overflow:auto;padding:8px 10px 18px;font-size:12px}
.adminwin h4{margin:10px 0 4px;font-size:12px;display:flex;align-items:center;gap:6px;color:#6b4a00;border-bottom:1px solid #f2d39a;padding-bottom:2px}
.adminwin h4:first-child{margin-top:0}
.adminwin table{width:100%;border-collapse:collapse;display:table}
.adminwin tr{display:table-row}
.adminwin td,.adminwin th{display:table-cell;padding:3px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:middle;white-space:nowrap}
.adminwin th{font-size:10px;color:#888;font-weight:normal}
.adminwin td.ip{font-family:Consolas,monospace;font-size:11px;color:#333}
.adminwin .nm{display:inline-flex;align-items:center;gap:4px}
.adminwin input[type=text],.adminwin input[type=password]{border:1px solid #bbb;border-radius:4px;padding:3px 6px;font-size:12px;min-width:0}
.adminwin select{font-size:11px;border:1px solid #bbb;border-radius:4px}
.adminwin .ab{border:1px solid #999;background:#fff;border-radius:5px;font-size:11px;padding:2px 8px}
.adminwin .ab:hover{background:#fff4dc}
.adminwin .ab.red{border-color:#c03040;color:#b01020}
.adminwin .ab.sure{background:#c01828;color:#fff}
.adminwin .row2{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.adminwin .anote{display:block;min-height:15px;margin-top:6px;font-size:11px}
.adminwin .empty{color:#999;font-style:italic;padding:2px 4px}
.adminwin .small{font-size:10px;color:#888}
.bannedwin .body{display:block;padding:14px;font-size:14px;line-height:1.4;color:#b01020;font-weight:bold;text-align:center}
`

const ICON = {
    walker: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12,1C10.89,1 10,1.9 10,3C10,4.11 10.89,5 12,5C13.11,5 14,4.11 14,3A2,2 0 0,0 12,1M10,6C9.73,6 9.5,6.11 9.31,6.28H9.3L4,11.59L5.42,13L9,9.41V22H11V15H13V22H15V9.41L18.58,13L20,11.59L14.7,6.28C14.5,6.11 14.27,6 14,6"/></svg>',  // (Material Design Icons "human-handsdown", Apache 2.0)
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 20l1.2-4.6L16.5 4.1a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M14.5 6l3.5 3.5"/></svg>',
    eraser: '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3.5 14.5l9-9a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L13 19H8z" fill="#f4a6b8"/><path d="M3.5 14.5L8 19h5l3.5-3.5-6.7-6.7z" fill="#fff"/><path d="M8 19h12" fill="none"/></svg>',
    fill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M10 3.5l8 8-6.5 6.5a2 2 0 0 1-2.8 0L3.5 12.8a2 2 0 0 1 0-2.8z" fill="#fff"/><path d="M4.2 11.5h13" /><path d="M5 12.3l4.7 4.7a1.4 1.4 0 0 0 2 0l5-5z" fill="var(--fill,#3a6fd8)" stroke="none"/><path d="M7.5 6L5 3.5"/><path d="M20 14.5c1.2 1.8 1.8 3 1.8 3.8a1.8 1.8 0 0 1-3.6 0c0-.8.6-2 1.8-3.8z" fill="var(--fill,#3a6fd8)"/></svg>',
    size: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M3 12h18" stroke-width="2"/><circle cx="14" cy="12" r="3.6" fill="#fff" stroke-width="1.8"/><circle cx="4" cy="18.5" r="1" fill="currentColor" stroke="none"/><circle cx="19.5" cy="18.5" r="2.4" fill="currentColor" stroke="none"/></svg>',
    // save = a picture with a green plus (add this drawing to your collection)
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="2.5" y="4" width="15" height="13" rx="1.5" fill="#fff"/><path d="M4.5 15l3.8-4.5 2.7 3 2-2.2 3 3.7" fill="#bfe3ff"/><circle cx="7" cy="8" r="1.3" fill="#ffd34d"/><circle cx="18" cy="17" r="5" fill="#2fa84f" stroke="#fff" stroke-width="1.2"/><path d="M18 14.3v5.4M15.3 17h5.4" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>',
    // load = a stack of your saved pictures (open your collection)
    load: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="8" y="2.5" width="13" height="11" rx="1.5" fill="#e8e8e8"/><rect x="5" y="5.5" width="13" height="11" rx="1.5" fill="#f4f4f4"/><rect x="2" y="8.5" width="13" height="11" rx="1.5" fill="#fff"/><path d="M3.8 17.5l3.2-3.8 2.3 2.5 1.7-1.8 2.4 3.1" fill="#bfe3ff"/><circle cx="6" cy="12" r="1.2" fill="#ffd34d"/></svg>',
    // picker = an eyedropper (take a colour from anything on the screen)
    picker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12"/><path d="m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z"/><path d="m2 22 .414-.414"/></svg>',  // (Lucide, ISC licence)
    // mute = a speaker with a line through it
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M3.5 9.5h3.5l5-4v13l-5-4H3.5z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6"/></svg>',
}
const icon = (name) => { const t = document.createElement('template'); t.innerHTML = ICON[name]; return t.content.firstChild }

const h = (tag, cls, props = {}, kids = []) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    for (const [k, v] of Object.entries(props)) {
        if (k === 'style') { for (const [name, value] of Object.entries(v)) { if (name.startsWith('--')) node.style.setProperty(name, value); else node.style[name] = value } }
        else if (k === 'text') node.textContent = v
        else node[k] = v
    }
    for (const kid of [].concat(kids)) if (kid) node.appendChild(kid)
    return node
}

// ---------- colour helpers ----------
function hsvToHex(hh, s, v) {
    const f = (n) => { const k = (n + hh * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)) }
    return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')
}
function hexToHsv(hex) {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
    let hh = 0
    if (d) hh = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return { h: ((hh / 6) + 1) % 1, s: max ? d / max : 0, v: max }
}

export function startChatWindows({ url, onHome, onPeer = () => {}, onPeerRename = () => {}, onPeersReset = () => {}, onSay = () => {}, onPeerSkin = () => {}, onCharacter = () => {}, onBackToWalk = () => {}, onPeerFlags = () => {}, onCharacterView = () => {}, onWalk = () => {}, onPickWorld = null } = {}) {
    // onCharacterView(open): the Character window opened / closed (the camera turns to show the front of your character)
    // onPeerFlags(name, { admin, mute }): somebody became the admin / was muted or unmuted (for their name over them on the grass)
    // onPeerSkin(name, character): what somebody drew themselves as.  onCharacter(character): you saved your own
    // onSay(name, colour, drawing): somebody just sent a message (for the speech bubble over them on the grass)
    // onPeer(name, colour, [x, y, z, turn] or null): somebody is walking on the grass / stopped (see sendPos below)
    // ---------- the sealed box ----------
    const host = document.createElement('div')
    host.setAttribute('style', 'position:fixed!important;left:0!important;top:0!important;width:0!important;height:0!important;overflow:visible!important;display:block!important;z-index:2147482000!important;margin:0!important;padding:0!important;border:0!important;opacity:1!important;transform:none!important')
    document.body.appendChild(host)
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.appendChild(h('style', '', { textContent: CSS }))
    // keys typed into our own boxes are ours: the page (cheat words, walking) never sees them
    for (const type of ['keydown', 'keyup', 'keypress']) shadow.addEventListener(type, (e) => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.stopPropagation() })

    // how big the drawings are shown (2 = each little pixel is 2x2 screen pixels)
    const k = Math.max(1, Math.min(2, (window.innerWidth - 150) / DRAW_W / 1.1))
    host.style.setProperty('--k', String(k))
    // the same mouse pictures as the room page
    host.style.setProperty('--cur-main', `url("${new URL('imges/mousemain.png', document.baseURI).href}"), auto`)
    host.style.setProperty('--cur-click', `url("${new URL('imges/mouse1.png', document.baseURI).href}"), pointer`)

    // ---------- windows ----------
    const layer = h('div', 'layer')                 // every window sits in here (hiding it hides them all)
    shadow.appendChild(layer)
    let layout = {}
    const defs = {}                          // every window's default place and size, so 'reset windows' can put them back
    try { layout = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') } catch (e) {}
    const saveLayout = () => { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)) } catch (err) {} }
    // the Character window's place changed (top left): forget the older saved place once
    if (layout.charPlace !== 2) { delete layout.character; layout.charPlace = 2; saveLayout() }
    let topZ = 10
    const windows = {}
    // def() = { x, y, w?, h? } where it goes the first time. With `resize`, a grip in the corner changes its size (min = [w, h]).
    function makeWindow(id, title, cls, def, { resize = null, onResize = null, onClose = null, minSize = null } = {}) {
        const body = h('div', 'body')
        const win = h('div', 'win ' + cls, {}, [h('div', 'bar', {}, [document.createTextNode(title), h('span', 'grip', { text: '::::' })]), body])
        layer.appendChild(win)
        windows[id] = win
        defs[id] = { def, resize, onResize }
        const d = def(), saved = layout[id] || {}
        win.style.left = (saved.x ?? d.x) + 'px'; win.style.top = (saved.y ?? d.y) + 'px'
        const w = saved.w ?? d.w, hh = saved.h ?? d.h
        if (w) win.style.width = w + 'px'
        if (hh) win.style.height = Math.max(hh, resize ? resize[1] : 0) + 'px'      // (never smaller than the least it can be dragged to)
        const remember = () => { layout[id] = { x: win.offsetLeft, y: win.offsetTop, ...(resize ? { w: win.offsetWidth, h: win.offsetHeight } : {}) }; saveLayout() }
        win.style.zIndex = String(++topZ)                          // a window opens on top of the others, then goes up and down like the rest when clicked
        win.addEventListener('pointerdown', () => { win.style.zIndex = String(++topZ) })
        // drag by the title bar
        const bar = win.firstChild
        if (onClose) {
            const x = h('button', 'x', { type: 'button', text: '\u00D7', title: 'close' })
            x.addEventListener('pointerdown', (e) => e.stopPropagation())
            x.addEventListener('click', onClose)
            bar.appendChild(x)
        }
        bar.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return
            e.preventDefault()
            bar.setPointerCapture(e.pointerId)
            const sx = e.clientX - win.offsetLeft, sy = e.clientY - win.offsetTop
            const move = (ev) => { win.style.left = ev.clientX - sx + 'px'; win.style.top = ev.clientY - sy + 'px'; keepOnScreen(win) }
            const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); remember() }
            bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up)
        })
        // resize from the bottom-right corner
        if (resize) {
            const grip = h('div', 'rz', { title: 'drag to resize' })
            const foot = h('div', 'foot', {}, [grip])
            win.appendChild(foot)
            grip.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return
                e.preventDefault(); e.stopPropagation()
                grip.setPointerCapture(e.pointerId)
                const sx = e.clientX, sy = e.clientY, sw = win.offsetWidth, sh = win.offsetHeight
                const move = (ev) => {
                    const mn = minSize ? minSize() : null                  // (a window can have a smallest size that keeps all its content in view)
                    win.style.width = Math.max(resize[0], mn ? mn[0] : 0, Math.min(window.innerWidth - win.offsetLeft - 4, sw + ev.clientX - sx)) + 'px'
                    win.style.height = Math.max(resize[1], mn ? mn[1] : 0, Math.min(window.innerHeight - win.offsetTop - 4, sh + ev.clientY - sy)) + 'px'
                    if (onResize) onResize()
                }
                const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (onResize) onResize(); remember() }
                grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up)
            })
        }
        requestAnimationFrame(() => { keepOnScreen(win); if (onResize) onResize(); popIn(win, 0) })
        return { win, body }
    }
    // a window slides in from the nearest edge of the screen and settles with a bounce
    function popIn(win, delay) {
        if (!win.animate || !win.offsetWidth || !win.isConnected) return
        const cx = win.offsetLeft + win.offsetWidth / 2, cy = win.offsetTop + win.offsetHeight / 2, W = window.innerWidth, H = window.innerHeight
        const d = [cx, W - cx, cy, H - cy], m = Math.min(...d), side = d.indexOf(m), far = 90
        const from = side === 0 ? `translateX(${-far}px)` : side === 1 ? `translateX(${far}px)` : side === 2 ? `translateY(${-far}px)` : `translateY(${far}px)`
        win.animate([{ transform: from + ' scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: delay || 0, easing: 'cubic-bezier(.3,1.75,.45,1)', fill: 'backwards' })
    }
    function keepOnScreen(win) {
        if (!win.offsetWidth && !win.offsetHeight) return      // hidden (walking): a hidden window measures 0 x 0 and would be pushed to the corner
        if (win.offsetHeight > window.innerHeight - 8) win.style.height = window.innerHeight - 8 + 'px'
        if (win.offsetWidth > window.innerWidth - 8) win.style.width = window.innerWidth - 8 + 'px'
        const maxX = window.innerWidth - 60, maxY = window.innerHeight - 30
        win.style.left = Math.max(-win.offsetWidth + 80, Math.min(maxX, win.offsetLeft)) + 'px'
        win.style.top = Math.max(0, Math.min(maxY, win.offsetTop)) + 'px'
    }
    const onResize = () => { for (const w of Object.values(windows)) keepOnScreen(w) }
    window.addEventListener('resize', onResize)
    function closeWindow(id) { if (windows[id]) { windows[id].remove(); delete windows[id]; if (id === 'character') onCharacterView(false); if (id === 'accessory') accRefresh = null; if (id === 'hair') { delete charBoxes.hair; hairStage = null; hairMirTog = null } } }

    // ---------- state ----------
    let ws = null, alive = true
    let me = null, members = []
    let feed = null, whoList = null, errLine = null
    let pendingName = null, nameFail = null
    const send = (obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)) }
    const colorOf = (i) => COLORS[(i | 0) % COLORS.length]

    // =================== 1. NAME ===================
    // Only shown when this visitor has no name yet (the server remembers your name by your connection), or when a name can't be used.
    function showName(message, prefill) {
        for (const id of Object.keys(windows)) closeWindow(id)
        const { body } = makeWindow('name', 'Enter your name', 'name', () => ({ x: Math.round(window.innerWidth / 2 - 150), y: Math.round(window.innerHeight * 0.3), w: 300 }))
        const input = h('input', '', { type: 'text', maxLength: MAX_NAME, placeholder: 'your name', spellcheck: false, autocomplete: 'off' })
        try { input.value = prefill || localStorage.getItem(NAME_KEY) || '' } catch (e) { input.value = prefill || '' }
        const note = h('span', 'note' + (message ? ' err' : ''), { text: message || 'Up to 20 letters or numbers. Everybody sees this name, and it stays yours.' })
        const ok = h('button', 'btn', { text: 'OK', type: 'button' })
        // a name that is yours but the chat does not know it is you any more (another browser, cleared storage): the account key brings it back
        const keyLink = h('button', 'btn', { text: 'account key', type: 'button', title: 'this name is mine: use my account key' })
        keyLink.addEventListener('click', () => accountKeyDialog())
        const belongs = typeof message === 'string' && /belongs to somebody else/i.test(message)
        if (belongs) note.textContent = message + ' If it is yours, press "account key" and paste the key from the browser you made it in.'
        body.append(input, note, h('div', 'row', {}, belongs ? [keyLink, ok] : [keyLink, ok]))
        const go = () => {
            const name = input.value.trim().replace(/\s+/g, ' ')
            if (!name) { note.className = 'note err'; note.textContent = 'Type a name first.'; return }
            note.className = 'note'; note.textContent = 'Connecting...'
            pendingName = name
            if (ws && ws.readyState === 1) send({ t: 'name', name })
            else connect()
        }
        ok.addEventListener('click', go)
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go() })
        setTimeout(() => input.focus(), 50)
    }

    // your account key: this browser's own secret number. Keep it somewhere safe: pasted into any other browser it gives you your name (and its account) back.
    async function accountKeyDialog() {
        let key = ''
        try { key = localStorage.getItem('gh-chat-device') || '' } catch (e) {}
        const typed = await askName('Account key: copy it somewhere safe. To get a name back, paste your old key here and press Save.', key)
        if (typed === null) return
        const next = String(typed).trim().toLowerCase()
        if (next === key) return
        if (!/^[a-z0-9]{8,32}$/.test(next)) { showName('That is not an account key (8 to 32 letters and numbers).'); return }
        try { localStorage.setItem('gh-chat-device', next) } catch (e) {}
        location.reload()
    }
    // =================== connection ===================
    function connect() {
        if (!url) return showName('The chat server is not switched on yet.')
        try { if (ws) { ws.onclose = null; ws.close() } } catch (e) {}
        let opened = false
        // this browser's own number (made up once): a phone and a computer on the same wifi count as two different people
        let device = null
        try { device = localStorage.getItem('gh-chat-device'); if (!device) { device = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join(''); localStorage.setItem('gh-chat-device', device) } } catch (e) { device = null }
        try { ws = new WebSocket(device ? url + (url.includes('?') ? '&' : '?') + 'd=' + device : url) } catch (e) { return showName('Could not reach the chat server.') }
        ws.onopen = () => { opened = true; isAdmin = false }
        ws.onclose = () => {
            if (!alive || banned) return
            if (!opened) { showName('Could not reach the chat server. Try again later.', pendingName); return }
            if (me) { me = null; onPeersReset(); showName('The connection was lost.') }
        }
        ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data) } catch (err) { return }; handle(m) }
    }
    let triedRooms = 0
    // ---- admin / banned / muted ----
    const ADMIN_KEY = 'gh-chat-admin'            // the saved admin login (a long random token the server made: it is not the password)
    let banned = false, isAdmin = false, adminPass = null, aState = null
    const muteText = (mute) => mute === -1 ? 'until an admin unmutes them' : mute > 0 ? 'until ' + new Date(mute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (new Date(mute).toDateString() === new Date().toDateString() ? '' : ' on ' + new Date(mute).toLocaleDateString()) : ''
    function showBanned(text) {
        banned = true
        for (const id of Object.keys(windows)) closeWindow(id)
        const { body } = makeWindow('banned', 'Chat', 'bannedwin', () => ({ x: Math.round(window.innerWidth / 2 - 170), y: Math.round(window.innerHeight * 0.3), w: 340 }))
        body.textContent = text || 'You are banned and can not participate.'
        try { ws && ws.close() } catch (e) {}
        onPeersReset()
    }
    function setFlags(x, m) {
        const before = x.mute || 0
        x.admin = !!m.admin; x.mute = m.mute || 0
        return before
    }
    function handle(m) {
        if (m.t === 'banned' || m.t === 'replaced') { showBanned(m.msg); return }
        if (m.t === 'a-ok') { if (m.token) { try { localStorage.setItem(ADMIN_KEY, m.token) } catch (e) {} } isAdmin = true; if (myTab) myTab.classList.add('adm'); renderAdmin(); return }
        if (m.t === 'a-bad') { try { localStorage.removeItem(ADMIN_KEY) } catch (e) {} return }
        if (m.t === 'a-out') { try { localStorage.removeItem(ADMIN_KEY) } catch (e) {} isAdmin = false; adminPass = null; aState = null; if (myTab) myTab.classList.remove('adm'); renderAdmin(); return }
        if (m.t === 'a-state') { aState = m; renderAdmin(); return }
        if (m.t === 'a-note') { adminNote(m.msg, true); return }
        if (m.t === 'a-log') { gotLog(m); return }
        if (m.t === 'cleared') { if (feed) feed.textContent = ''; mini.textContent = ''; addLine('', 'The chat history was cleared'); return }
        if (m.t === 'error' && m.field === 'admin') { if (!isAdmin) adminPass = null; adminNote(m.msg); return }
        if (m.t === 'error' && m.field === 'mute') { showError('You are muted ' + muteText(m.until === -1 ? -1 : m.until).replace('them', 'you') + '.'); return }
        if (m.t === 'hello') {
            // you had a name here before: you get it back straight away
            if (!pendingName && m.saved) pendingName = m.saved
            if (pendingName) send({ t: 'name', name: pendingName })
            else showName()
            return
        }
        if (m.t === 'error') {
            if (m.field === 'name') { const tried = pendingName; pendingName = null; showName(m.msg, tried) }
            else if (m.field === 'room') { triedRooms++; if (triedRooms < ROOMS.length) send({ t: 'join', room: ROOMS[triedRooms] }) }
            else showError(m.msg)
            return
        }
        if (m.t === 'named') { try { localStorage.setItem(NAME_KEY, m.name) } catch (e) {} ; return }
        if (m.t === 'rooms' && !me) {   // one chat: go straight into the first room that has space
            triedRooms = Math.max(0, ROOMS.findIndex((id) => (m.rooms[id] || []).length < 16))
            send({ t: 'join', room: ROOMS[triedRooms] })
            return
        }
        if (m.t === 'skin') { if (me && m.name !== me.name) onPeerSkin(m.name, m.skin); return }
        if (m.t === 'joined') {
            charReady.then(() => send({ t: 'skin', skin: packCharacter() }))   // tell the room what you look like
            me = m.you; members = m.members; mini.textContent = ''; showChat()
            for (const x of members) if (x.name !== me.name) onPeerFlags(x.name, { admin: !!x.admin, mute: x.mute || 0 })
            for (const x of members) if (x.pos && x.name !== me.name) onPeer(x.name, colorOf(x.color), x.pos)
            if (adminPass && !isAdmin) send({ t: 'admin', pass: adminPass })     // (logged in before the connection dropped)
            else if (!isAdmin) { let token = null; try { token = localStorage.getItem(ADMIN_KEY) } catch (e) {} if (token) send({ t: 'a-resume', token }) }   // (logged in on an earlier visit)
            updateMuteBar()
            return
        }
        if (!me) return
        if (m.t === 'enter') { members.push({ name: m.name, color: m.color, admin: !!m.admin, mute: m.mute || 0 }); onPeerFlags(m.name, { admin: !!m.admin, mute: m.mute || 0 }); drawWho(); addLine('Now entering ', m.name) }
        else if (m.t === 'flags') {
            const x = members.find((y) => y.name === m.name)
            const before = x ? setFlags(x, m) : 0
            if (m.name === me.name) { const b2 = setFlags(me, m); updateMuteBar(); if (!x) { if (!b2 && m.mute) addLine('', 'You were muted ' + muteText(m.mute).replace('them', 'you')); else if (b2 && !m.mute) addLine('', 'You can talk again') } }
            if (x) {
                if (!before && m.mute) addLine('', `"${m.name}" was muted ${muteText(m.mute)}`)
                else if (before && !m.mute) addLine('', `"${m.name}" can talk again`)
            }
            if (m.name !== me.name) onPeerFlags(m.name, { admin: !!m.admin, mute: m.mute || 0 })
            drawWho()
            if (isAdmin) send({ t: 'a-state' })
        }
        else if (m.t === 'exit') { members = members.filter((x) => x.name !== m.name); drawWho(); addLine('Now leaving ', m.name); onPeer(m.name, null, null) }
        else if (m.t === 'msg') {
            addToFeed(messageNode(m))
            addToMini(messageNode(m, true), m.old)        // (old messages from before you came don't make it pop up)
            if (!m.old && m.name !== me.name && m.img && SAFE_DRAWING.test(m.img)) {
                const im = new Image()
                im.onload = () => onSay(m.name, colorOf(m.color), cropDrawing(im) || m.img)
                im.src = m.img
            }
        }
        else if (m.t === 'pos') onPeer(m.name, colorOf(m.color), m.p)
        else if (m.t === 'renamed') {
            me.name = m.name
            pendingName = m.name
            try { localStorage.setItem(NAME_KEY, m.name) } catch (e) {}
            if (myTab) { myTab.textContent = m.name; requestAnimationFrame(() => { tabWidth = Math.ceil((myTab.offsetWidth + 2) / k) }) }
            const from = m.from || renamingFrom
            for (const x of members) if (x.name === from) x.name = m.name
            if (from) addLine('', `"${from}" changed their name to "${m.name}"`)
            renamingFrom = null
            drawWho()
        } else if (m.t === 'rename') {
            for (const x of members) if (x.name === m.from) x.name = m.to
            drawWho()
            addLine('', `"${m.from}" changed their name to "${m.to}"`)
            onPeerRename(m.from, m.to)
        }
    }

    // =================== 2. THE CHAT WINDOWS ===================
    function showChat(history) {
        for (const id of Object.keys(windows)) closeWindow(id)
        const W = window.innerWidth
        // a phone (or a small window): chat + who's here on top, the message under it; sideways (landscape): chat | message | who
        const mini = () => {
            const w = window.innerWidth, hh = window.innerHeight
            if (w >= 700 && hh >= 500) return null
            if (w > hh) { const fw0 = Math.round(w * 0.34), cw0 = w - fw0 - 104 - 12; return { feed: { x: 4, y: 4, w: fw0, h: hh - 8 }, compose: { x: fw0 + 8, y: 4, w: cw0, h: hh - 8 }, who: { x: w - 96, y: 4, w: 92, h: hh - 8 } } }
            const fh = Math.round(hh * 0.4)
            return { feed: { x: 4, y: 4, w: w - 104, h: fh }, who: { x: w - 96, y: 4, w: 92, h: fh }, compose: { x: 4, y: fh + 8, w: w - 8, h: hh - fh - 12 } }
        }

        // --- chat feed (right side) ---
        const fw = makeWindow('feed', 'Chat', 'feedwin', () => { const m = mini(); return m ? m.feed : { x: 5, y: 4, w: Math.min(472, W - 160), h: 408 } }, { resize: [220, 140] })
        feed = h('div', 'feed')
        fw.body.appendChild(feed)
        // auto-scroll toggle in the orange bar: on (the default) = the Chat window always jumps to the newest message
        {
            const btn = h('button', 'auto', { type: 'button', text: 'auto-scroll', title: 'on: the chat follows the newest message.  off: it stays where you scrolled to.' })
            const paint = () => btn.classList.toggle('on', autoScroll)
            btn.addEventListener('pointerdown', (e) => e.stopPropagation())
            btn.addEventListener('click', () => {
                autoScroll = !autoScroll
                try { localStorage.setItem(AUTOSCROLL_KEY, autoScroll ? '1' : '0') } catch (err) {}
                paint(); if (autoScroll) feed.scrollTop = feed.scrollHeight
            })
            paint()
            fw.win.firstChild.insertBefore(btn, fw.win.firstChild.querySelector('.grip'))
            // auto-resize: off by default. On = the Chat window grows / shrinks to fit every new message (the same as clicking a message)
            const rb = h('button', 'auto', { type: 'button', text: 'auto-resize', title: 'on: the window fits itself to every new message.  off: it keeps the size you gave it.' })
            const paintR = () => rb.classList.toggle('on', autoResize)
            rb.addEventListener('pointerdown', (e) => e.stopPropagation())
            rb.addEventListener('click', () => {
                autoResize = !autoResize
                try { localStorage.setItem(AUTORESIZE_KEY, autoResize ? '1' : '0') } catch (err) {}
                paintR()
                if (autoResize) fitFeed(null)
            })
            paintR()
            fw.win.firstChild.insertBefore(rb, fw.win.firstChild.querySelector('.grip'))
            // reset windows: one click, every open window goes back to its default place and size (and the saved places are forgotten)
            const reset = h('button', 'auto', { type: 'button', text: 'reset windows', title: 'put every window back where it started' })
            reset.addEventListener('pointerdown', (e) => e.stopPropagation())
            reset.addEventListener('click', () => {
                layout = {}; saveLayout()
                for (const id of Object.keys(windows)) {
                    const win = windows[id], g = defs[id]
                    if (!win || !g) continue
                    const d = g.def()
                    win.style.transition = 'left .18s ease, top .18s ease, width .18s ease, height .18s ease'
                    win.style.left = d.x + 'px'; win.style.top = d.y + 'px'
                    if (d.w) win.style.width = d.w + 'px'
                    if (d.h) win.style.height = Math.max(d.h, g.resize ? g.resize[1] : 0) + 'px'
                    setTimeout(() => { win.style.transition = ''; keepOnScreen(win); if (g.onResize) g.onResize() }, 220)
                }
            })
            fw.win.firstChild.insertBefore(reset, fw.win.firstChild.querySelector('.grip'))
        }
        // clicking a message in the Chat window: the window grows or shrinks (a quick, sharp slide) to fit that message
        feed.addEventListener('click', (e) => {
            const box = e.target.closest && e.target.closest('.msg')
            if (!box || !feed.contains(box) || String(window.getSelection && window.getSelection()).length) return
            fitFeedTo(box)
        })
        // the Chat window fits the message it is asked to (a click), or the BIGGEST message in view (auto-resize: also while you scroll back).
        // The change is a fluid slide that overshoots a little at the end and settles back (a slight bounce).
        let sizeAnim = 0, quietUntil = 0, fitTimer = 0
        const easeBounce = (t) => { const c1 = 1.15, c3 = c1 + 1, u = t - 1; return 1 + c3 * u * u * u + c1 * u * u }
        function fitFeedTo(box, follow = true) {
            const win = fw.win
            const extraW = win.offsetWidth - feed.clientWidth, extraH = win.offsetHeight - feed.clientHeight
            const wantW = box.offsetWidth + 12 + extraW + 2, wantH = box.offsetHeight + 12 + extraH + 2
            const maxW = window.innerWidth - win.offsetLeft - 4, maxH = window.innerHeight - win.offsetTop - 4
            const w = Math.round(Math.max(220, Math.min(maxW, wantW)))
            const hh = Math.round(Math.max(140, Math.min(maxH, wantH)))
            const w0 = win.offsetWidth, h0 = win.offsetHeight
            if (Math.abs(w - w0) < 6 && Math.abs(hh - h0) < 6) return
            const id = ++sizeAnim, MS = 440, t0 = performance.now()
            quietUntil = t0 + MS + 250
            const step = (now) => {
                if (id !== sizeAnim) return                                          // a newer change took over
                const t = Math.min(1, (now - t0) / MS), e = easeBounce(t)
                win.style.width = Math.max(220, Math.min(maxW, Math.round(w0 + (w - w0) * e))) + 'px'
                win.style.height = Math.max(140, Math.min(maxH, Math.round(h0 + (hh - h0) * e))) + 'px'
                if (follow) feed.scrollTop += box.getBoundingClientRect().top - feed.getBoundingClientRect().top - 6      // keeps the clicked message at the top
                if (t < 1) requestAnimationFrame(step)
                else { win.style.width = w + 'px'; win.style.height = hh + 'px'; layout.feed = { x: win.offsetLeft, y: win.offsetTop, w: win.offsetWidth, h: win.offsetHeight }; saveLayout() }
            }
            requestAnimationFrame(step)
        }
        // the biggest message that is (even partly) in view right now
        function biggestInView() {
            const fr = feed.getBoundingClientRect()
            let best = null, area = 0
            for (const m of feed.querySelectorAll('.msg')) {
                const r = m.getBoundingClientRect()
                if (r.bottom <= fr.top + 4 || r.top >= fr.bottom - 4) continue
                const a = m.offsetWidth * m.offsetHeight
                if (a > area) { area = a; best = m }
            }
            return best
        }
        function fitVisible() {
            if (!autoResize) return
            clearTimeout(fitTimer)
            fitTimer = setTimeout(() => { const box = biggestInView(); if (box && autoResize) fitFeedTo(box, false) }, 140)
        }
        fitFeed = (box) => (box ? fitFeedTo(box) : fitVisible())
        feed.addEventListener('scroll', () => { if (autoResize && performance.now() > quietUntil) fitVisible() }, { passive: true })
        addLine('Now entering ', me.name + ' (you)')
        for (const m of history || []) feed.appendChild(messageNode(m))
        feed.scrollTop = feed.scrollHeight

        // --- who's here (top right corner) ---
        const ww = makeWindow('who', "Who's here", 'whowin', () => { const m = mini(); return m ? m.who : { x: Math.max(10, W - 145), y: 9, w: 138, h: Math.max(120, window.innerHeight - 61) } }, { resize: [80, 60] })
        whoList = h('div', 'who')
        ww.body.appendChild(whoList)
        drawWho()

        // --- message (top left, 624 x 624; drag its corner to change the size of what you draw) ---
        const cw = makeWindow('compose', 'Message', 'compose', () => { const m = mini(); return m ? m.compose : { x: 6, y: 415, w: Math.min(469, W - 160), h: 262 } }, { resize: [200, 200], onResize: () => fitPaper() })
        buildComposer(cw.win, cw.body)
    }

    // "Dec 13, 7:09 AM" in the visitor's own time zone
    const timeText = (at) => { const d = new Date(at || Date.now()); return d.toLocaleString([], { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: 'numeric', minute: '2-digit' }) }
    function addLine(label, name) {
        if (!feed) return
        const when = timeText()
        const make = () => h('div', 'line', {}, [h('span', 'when', { text: when }), h('b', '', { text: label }), document.createTextNode(name)])
        addToFeed(make())
        addToMini(make())
    }
    // the see-through live chat on the right (shown while walking): newest at the bottom, keeps the last 120
    const mini = h('div', 'mini')
    shadow.appendChild(mini)
    const MINI_SECONDS = 6        // the walking chat shows for this long after somebody says something, then fades away
    let miniTimer = null
    function addToMini(node, quiet) {
        mini.appendChild(node)
        while (mini.children.length > 120) mini.firstChild.remove()
        mini.scrollTop = mini.scrollHeight
        if (quiet) return
        mini.style.opacity = '1'
        clearTimeout(miniTimer)
        miniTimer = setTimeout(() => { mini.style.opacity = '0' }, MINI_SECONDS * 1000)
    }
    function addToFeed(node) {
        feed.appendChild(node)
        if (autoResize && fitFeed) setTimeout(() => fitFeed(null), 60)
        if (autoScroll) { feed.scrollTop = feed.scrollHeight; requestAnimationFrame(() => { if (autoScroll) feed.scrollTop = feed.scrollHeight }) }
    }
    // the same drawing without the empty space around it (for the compact feed and the speech bubbles)
    function cropDrawing(img) {
        try {
            const w = img.naturalWidth, hh = img.naturalHeight
            const c = document.createElement('canvas'); c.width = w; c.height = hh
            const g = c.getContext('2d'); g.drawImage(img, 0, 0)
            const d = g.getImageData(0, 0, w, hh).data
            let x0 = w, y0 = hh, x1 = -1, y1 = -1
            for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
            if (x1 < 0) return null
            x0 = Math.max(0, x0 - 3); y0 = Math.max(0, y0 - 3); x1 = Math.min(w - 1, x1 + 3); y1 = Math.min(hh - 1, y1 + 3)
            const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1
            out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
            return out.toDataURL('image/png')
        } catch (e) { return null }
    }
    // ---- every save asks for a name first (Enter = save, Esc / Cancel = don't) ----
    function askName(title, def) {
        return new Promise((resolve) => {
            const back = h('div', 'askback'), box = h('div', 'ctx ask')
            const input = h('input', 'askin', { type: 'text', maxLength: 40, value: def || '', spellcheck: false, autocomplete: 'off' })
            const ok = h('button', 'ctxbtn', { type: 'button', text: 'Save' }), no = h('button', 'ctxbtn', { type: 'button', text: 'Cancel' })
            box.append(h('div', 'ctxhead', { text: title }), input, h('div', 'askrow', {}, [ok, no]))
            let done = false
            const end = (v) => { if (done) return; done = true; back.remove(); box.remove(); resolve(v) }
            ok.addEventListener('click', (e) => { e.stopPropagation(); end(input.value.trim() || (def || 'drawing')) })
            no.addEventListener('click', (e) => { e.stopPropagation(); end(null) })
            back.addEventListener('mousedown', (e) => { e.stopPropagation(); end(null) })
            for (const t of ['pointerdown', 'mousedown', 'contextmenu', 'click']) box.addEventListener(t, (ev) => { ev.stopPropagation(); if (t === 'contextmenu') ev.preventDefault() })
            input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(input.value.trim() || (def || 'drawing')) } else if (e.key === 'Escape') { e.preventDefault(); end(null) } })
            input.addEventListener('keyup', (e) => e.stopPropagation())
            shadow.append(back, box)
            input.focus(); input.select()
        })
    }
    const fileSafe = (name, fallback) => String(name || '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 40) || fallback
    // ---- right-click a message (anybody's): save it to your saved drawings, or to your computer ----
    let ctxMenu = null
    function closeCtx() { if (ctxMenu) { ctxMenu.remove(); ctxMenu = null } }
    async function saveMessageToChat(m) {
        const name = await askName('Name this drawing', m.name ? m.name + ' drawing' : 'drawing')
        if (name === null) return
        const list = loadSaved()
        list.unshift({ img: m.img, at: Date.now(), name })
        while (list.length > MAX_SAVED) list.pop()
        if (storeSaved(list)) { showError('Saved to your saved drawings.', true); fillSavedWindow() }
    }
    async function saveMessageToComputer(m) {
        const chosen = await askName('Name the file', m.name ? m.name + ' drawing' : 'drawing')
        if (chosen === null) return
        const im = new Image()
        im.onload = () => {
            const sc = Math.max(1, Math.min(6, Math.round(600 / Math.max(im.naturalWidth, im.naturalHeight))))   // little pixels, so it is saved bigger (still crisp)
            const c = document.createElement('canvas'); c.width = im.naturalWidth * sc; c.height = im.naturalHeight * sc
            const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.imageSmoothingEnabled = false
            cx.drawImage(im, 0, 0, c.width, c.height)
            c.toBlob((b) => {
                if (!b) return
                const a = document.createElement('a'); a.href = URL.createObjectURL(b)
                a.download = fileSafe(chosen, 'drawing') + '.png'
                shadow.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
                showError('Saved to your computer.', true)
            }, 'image/png')
        }
        im.src = m.img
    }
    function openCtx(e, m) {
        closeCtx()
        const menu = h('div', 'ctx')
        menu.append(h('div', 'ctxhead', { text: m.name ? 'Message from ' + m.name : 'Message' }))
        const item = (label, fn) => { const b = h('button', 'ctxbtn', { text: label, type: 'button' }); b.addEventListener('click', (ev) => { ev.stopPropagation(); closeCtx(); fn() }); menu.appendChild(b) }
        item('Save to my saved drawings', () => saveMessageToChat(m))
        item('Save to my computer', () => saveMessageToComputer(m))
        for (const t of ['pointerdown', 'mousedown', 'contextmenu', 'click']) menu.addEventListener(t, (ev) => { ev.stopPropagation(); if (t === 'contextmenu') ev.preventDefault() })
        shadow.appendChild(menu); ctxMenu = menu
        const W = menu.offsetWidth, H = menu.offsetHeight
        menu.style.left = Math.max(4, Math.min(e.clientX, window.innerWidth - W - 4)) + 'px'
        menu.style.top = Math.max(4, Math.min(e.clientY, window.innerHeight - H - 4)) + 'px'
    }
    window.addEventListener('pointerdown', (e) => { if (ctxMenu && !e.composedPath().includes(ctxMenu)) closeCtx() }, true)
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCtx() }, true)
    window.addEventListener('blur', closeCtx)
    window.addEventListener('scroll', closeCtx, true)
    // ---------- a picture from the chat in its own window: mouse wheel / pinch to zoom, drag to move, double-click to fit, x to close ----------
    const IMG_MAX_W = 440, IMG_MAX_H = 320            // the biggest a drawing is shown in the chat (bigger ones are scaled down to fit)
    let viewerN = 0
    function openImageViewer(src, who) {
        const id = 'view' + (++viewerN), im = new Image()
        im.onload = () => {
            const nw = im.naturalWidth || 100, nh = im.naturalHeight || 100, W = window.innerWidth, H = window.innerHeight
            const fitScale = Math.min(1, (W - 24) / nw, (H - 70) / nh), n = viewerN
            const { win, body } = makeWindow(id, who ? who + "'s drawing" : 'Drawing', 'viewwin',
                () => ({ x: Math.max(4, Math.round((W - nw * fitScale) / 2) + ((n % 6) - 3) * 18), y: Math.max(4, Math.round((H - nh * fitScale) / 2) - 20 + ((n % 6) - 3) * 18), w: Math.round(nw * fitScale) + 4, h: Math.round(nh * fitScale) + 24 + 14 + 4 }),
                { resize: [160, 120], onClose: () => closeWindow(id), onResize: () => fit(false) })
            const stage = h('div', '', { style: { position: 'absolute', left: '0', top: '0', right: '0', bottom: '0', overflow: 'hidden', background: '#fff repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 0 0 / 16px 16px', touchAction: 'none' } })
            const pic = h('img', '', { src, alt: 'drawing', draggable: false })
            pic.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;image-rendering:auto;pointer-events:none;-webkit-user-drag:none'
            const badge = h('span', 'zoombadge'); badge.style.cssText = 'position:absolute;left:4px;bottom:4px;padding:0 5px;border-radius:8px;background:rgba(40,40,90,.8);color:#fff;font-size:10px;line-height:15px;pointer-events:none'
            stage.append(pic, badge); body.appendChild(stage)
            const v = { k: 1, x: 0, y: 0 }
            let bw = nw, bh = nh
            const apply = () => {
                const sw = stage.clientWidth, sh = stage.clientHeight
                v.k = Math.max(1, Math.min(32, v.k))
                const w = bw * v.k, hh = bh * v.k
                v.x = w <= sw ? (sw - w) / 2 : Math.min(0, Math.max(sw - w, v.x))
                v.y = hh <= sh ? (sh - hh) / 2 : Math.min(0, Math.max(sh - hh, v.y))
                pic.style.width = bw + 'px'; pic.style.height = bh + 'px'
                pic.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`
                badge.textContent = '\u00D7' + (Math.round(v.k * 10) / 10); badge.style.display = v.k > 1.001 ? '' : 'none'
            }
            const fit = (reset = true) => {
                const sw = stage.clientWidth || 1, sh = stage.clientHeight || 1, f = Math.min(sw / nw, sh / nh)
                bw = nw * f; bh = nh * f                                           // (everything fits at first, however big the picture is)
                if (reset) { v.k = 1; v.x = v.y = 0 }
                apply()
            }
            requestAnimationFrame(() => fit())
            stage.addEventListener('wheel', (e) => {
                e.preventDefault(); e.stopPropagation()
                const r = stage.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top
                const k = Math.min(32, Math.max(1, v.k * (e.deltaY < 0 ? 1.25 : 0.8))), u = (cx - v.x) / v.k, w2 = (cy - v.y) / v.k
                v.k = Math.abs(k - 1) < 0.06 ? 1 : k; v.x = cx - u * v.k; v.y = cy - w2 * v.k
                apply()
            }, { passive: false })
            wirePinch(stage, { view: () => v, origin: () => { const r = stage.getBoundingClientRect(); return { x: r.left, y: r.top } }, apply, min: 1, max: 32 })
            // drag (mouse, or one finger) moves it
            let drag = null
            stage.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button > 1) return; e.preventDefault(); stage.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y } })
            stage.addEventListener('pointermove', (e) => { if (!drag) return; v.x = drag.vx + e.clientX - drag.x; v.y = drag.vy + e.clientY - drag.y; apply() })
            const endDrag = () => { drag = null }
            stage.addEventListener('pointerup', endDrag); stage.addEventListener('pointercancel', endDrag)
            stage.addEventListener('dblclick', () => fit())
            stage.addEventListener('contextmenu', (e) => e.preventDefault())
        }
        im.src = src
    }
    function messageNode(m, small) {
        const box = h('div', 'msg', { style: { '--c': colorOf(m.color) } })
        const tab = h('span', 'tab' + (m.admin ? ' adm' : ''), { text: m.name })
        if (m.admin) box.classList.add('admmsg')
        const when = h('span', 'when', { text: timeText(m.at), title: new Date(m.at || Date.now()).toString() })
        box.append(tab, when)
        placeWhen(tab, when)          // right after the name (a wide drawing could hide it on the right)
        if (m.img && SAFE_DRAWING.test(m.img)) {
            const img = h('img', 'draw', { alt: m.text || 'drawing' })
            img.addEventListener('load', () => {
                if (small) { if (!img.dataset.cropped) { img.dataset.cropped = '1'; const c = cropDrawing(img); if (c) { img.src = c; return } } mini.scrollTop = mini.scrollHeight; return }
                const fit = Math.min(1, IMG_MAX_W / (img.naturalWidth * k), IMG_MAX_H / (img.naturalHeight * k))      // as drawn, but never bigger than the biggest allowed: then it is scaled down
                img.style.width = Math.round(img.naturalWidth * k * fit) + 'px'; img.style.height = Math.round(img.naturalHeight * k * fit) + 'px'
                img.title = 'click to open bigger'
                if (feed && autoResize && fitFeed && feed.contains(box)) fitFeed(null)
                if (feed && autoScroll) feed.scrollTop = feed.scrollHeight      // (a drawing grows the feed once it has loaded)
            })
            img.src = m.img
            box.appendChild(img)
            if (!small) box.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); openCtx(e, m) })
            if (!small) img.addEventListener('click', () => openImageViewer(m.img, m.name))
        } else {
            box.style.height = `calc(var(--k) * ${LINE}px + 4px)`
        }
        return box
    }
    function drawWho() {
        if (!whoList) return
        whoList.textContent = ''
        for (const m of members) {
            const kids = [h('i'), h('span', m.admin ? 'adm' : '', { text: m.name, title: m.admin ? 'the admin' : '' })]
            if (m.mute) { const ic = h('span', 'muteic', { title: 'muted ' + muteText(m.mute) }); ic.appendChild(icon('mute')); kids.push(ic) }
            if (m.name === me.name) kids.push(document.createTextNode(' (you)'))
            whoList.appendChild(h('div', m.name === me.name ? 'me' : '', { style: { '--c': colorOf(m.color) } }, kids))
        }
    }
    function showError(text, good) {
        if (!errLine) return
        errLine.textContent = text
        errLine.style.color = good ? '#1a8a3a' : '#d01020'
        clearTimeout(showError.t)
        showError.t = setTimeout(() => { if (errLine) errLine.textContent = '' }, 3000)
    }

    // =================== 3. THE MESSAGE WINDOW ===================
    const tool = { mode: 'pen', color: '#000000', size: 2 }
    // the pen size ring: wherever you can draw, a circle at the pointer shows how big the pen is before you draw (Shift + mouse wheel changes the size)
    const penBus = new EventTarget()
    const penRing = document.createElement('div')
    penRing.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:2147483000;display:none;border-radius:50%;border:1px solid #000;box-shadow:0 0 0 1px #fff,inset 0 0 0 1px #fff;box-sizing:border-box;transform:translate(-50%,-50%)'
    shadow.appendChild(penRing)
    function showRing(x, y, diameter) { const d = Math.max(5, Math.round(diameter) + 2); penRing.style.width = penRing.style.height = d + 'px'; penRing.style.left = x + 'px'; penRing.style.top = y + 'px'; penRing.style.display = 'block' }
    function hideRing() { penRing.style.display = 'none' }
    window.addEventListener('pointermove', (e) => {         // safety: the ring never stays behind when the pointer is somewhere else (or a window closed under it)
        if (penRing.style.display === 'none') return
        if (!e.composedPath().some((n) => n.tagName === 'CANVAS' || (n.classList && n.classList.contains('charbox')))) hideRing()
    }, true)
    const wheelAmount = (e) => e.deltaY || e.deltaX       // (browsers turn Shift + wheel sideways)
    // the colour picker (eyedropper): Chrome / Edge let you take the colour of any pixel on the screen, the 3D grass
    // and the windows included. Other browsers: the next click on a drawing in a window takes its colour.
    const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
    // the palette under the colour wheel: starts as the 16 stock colours; every colour you pick is added (new ones go on the end, the rows wrap)
    const PAL_KEY = 'gh-chat-palette', PAL_MAX = 64
    let palette = (() => { try { const a = JSON.parse(localStorage.getItem(PAL_KEY)); if (Array.isArray(a) && a.length && a.every((c) => /^#[0-9a-f]{6}$/.test(c))) return a.slice(0, PAL_MAX) } catch (e) {} return PALETTE.slice() })()
    const savePalette = () => { try { localStorage.setItem(PAL_KEY, JSON.stringify(palette)) } catch (e) {} }
    const palViews = new Set()                    // open colour pickers (they redraw their swatches when the palette changes)
    function addToPalette(c) {
        c = String(c).toLowerCase()
        if (!/^#[0-9a-f]{6}$/.test(c) || palette.includes(c)) return
        palette.push(c)
        if (palette.length > PAL_MAX) palette.splice(PALETTE.length, 1)      // full: the oldest added colour goes
        savePalette(); for (const f of [...palViews]) f()
    }
    // a pop-up that has grown taller than its window: the window grows with it (so nothing needs scrolling)
    function growFor(pop) {
        const win = pop.isConnected && pop.closest && pop.closest('.win'); if (!win) return
        const needH = pop.offsetTop + pop.offsetHeight + 8, needW = pop.offsetLeft + pop.offsetWidth + 8
        const frameH = win.offsetHeight - win.clientHeight, frameW = win.offsetWidth - win.clientWidth
        let changed = false
        if (win.clientHeight < needH) { win.style.height = Math.min(window.innerHeight - win.offsetTop - 4, needH + frameH) + 'px'; changed = true }
        if (win.clientWidth < needW) { win.style.width = Math.min(window.innerWidth - win.offsetLeft - 4, needW + frameW) + 'px'; changed = true }
        if (changed) { try { fitPaper() } catch (e) {} }
    }
    // The colour picker. The browser's own eyedropper films the whole screen (it was slow, and froze other programs), so this one
    // reads the pixel itself: from a drawing / picture in a window, or from the 3D world on the very next frame (no screen capture).
    function pickColour(done, T = tool) { clickPick(done, T) }
    // Press and HOLD (after clicking the picker button): a close-up pixel grid pops up next to the pointer; let go to take the middle pixel.
    const LOUPE_N = 9, LOUPE_CELL = 14
    function clickPick(done, T = tool) {
        const css = '*{cursor:crosshair!important}'
        const st1 = document.createElement('style'); st1.textContent = css; document.head.appendChild(st1)
        const st2 = document.createElement('style'); st2.textContent = css; shadow.appendChild(st2)
        const swallow = (e) => { e.stopPropagation(); e.preventDefault() }
        const SWALLOW = ['mousedown', 'mouseup', 'click', 'pointerup', 'contextmenu']
        let finished = false, holding = false, loupe = null, grid = null, label = null, chip = null, lastHex = null, good = null, px = 0, py = 0, token = 0
        const SIZE = LOUPE_N * LOUPE_CELL
        function finish(colour) {
            if (finished) return; finished = true; holding = false; token++
            for (const [t, f, c] of LISTEN) window.removeEventListener(t, f, c)
            st1.remove(); st2.remove(); if (loupe) loupe.remove()
            setTimeout(() => { for (const t of SWALLOW) window.removeEventListener(t, swallow, true) }, 60)   // (the click that picked must not also press something)
            if (colour) { T.color = colour; addToPalette(colour); done() }
        }
        function showLoupe() {
            loupe = h('div', 'loupe'); grid = h('canvas', '', { width: SIZE, height: SIZE })
            chip = h('i'); label = h('span', '', { text: '' })
            loupe.append(grid, h('div', 'loupelabel', {}, [chip, label]))
            shadow.appendChild(loupe)                                   // (the quick zoom-in is the CSS animation on .loupe)
            moveLoupe()
        }
        function moveLoupe() {
            if (!loupe) return
            const w = SIZE + 8, hh = SIZE + 34
            let x = px + 22, y = py + 22
            if (x + w > window.innerWidth - 4) x = px - 22 - w
            if (y + hh > window.innerHeight - 4) y = py - 22 - hh
            loupe.style.left = Math.max(4, x) + 'px'; loupe.style.top = Math.max(4, y) + 'px'
        }
        // draws the n x n pixels (RGBA) as a zoomed grid, the middle one boxed
        function drawGrid(data) {
            if (!grid) return
            const g = grid.getContext('2d'), n = LOUPE_N, c = LOUPE_CELL, mid = n >> 1
            g.clearRect(0, 0, SIZE, SIZE)
            for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
                const i = (y * n + x) * 4, a = data ? data[i + 3] : 0
                if (a > 0) { g.fillStyle = `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`; g.fillRect(x * c, y * c, c, c) }
                else { g.fillStyle = (x + y) % 2 ? '#d8d8d8' : '#f2f2f2'; g.fillRect(x * c, y * c, c, c) }
            }
            g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1; g.beginPath()
            for (let i = 0; i <= n; i++) { g.moveTo(i * c + .5, 0); g.lineTo(i * c + .5, SIZE); g.moveTo(0, i * c + .5); g.lineTo(SIZE, i * c + .5) }
            g.stroke()
            g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(mid * c + 1, mid * c + 1, c - 2, c - 2)
            g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(mid * c + 2.5, mid * c + 2.5, c - 5, c - 5)
            const j = (mid * n + mid) * 4
            lastHex = data && data[j + 3] > 0 ? toHex(data[j], data[j + 1], data[j + 2]) : null
            label.textContent = lastHex || 'nothing here'; chip.style.background = lastHex || 'transparent'
        }
        // the pixels around the pointer: from the 3D world (next drawn frame), or from the picture / drawing under it
        function sample() {
            if (!holding || finished) return
            const mine = ++token
            const all = shadow.elementsFromPoint ? shadow.elementsFromPoint(px, py) : []
            const overWindow = all.some((t) => t.classList && (t.classList.contains('win') || t.classList.contains('mini')))
            if (!overWindow) {
                if (!onPickWorld) { drawGrid(null); return }
                onPickWorld(px, py, LOUPE_N, (data) => { if (mine !== token || !holding) return; if (data) { good = data; drawGrid(data) }; requestAnimationFrame(sample) })   // (a missed reading keeps the last good picture instead of flashing)
                return
            }
            let data = null
            // the pictures inside the top window under the pointer (found by where they are: the drawing canvases ignore the mouse, so
            // elementsFromPoint never lists them, and the 3D canvas under the windows must never be mistaken for one of them)
            const topWin = all.find((t) => t.classList && (t.classList.contains('win') || t.classList.contains('mini')))
            const inWin = [...topWin.querySelectorAll('canvas, img')].reverse().filter((t) => {
                if (t === grid || (t.closest && t.closest('.loupe')) || (t.tagName === 'IMG' && !t.complete)) return false
                const r = t.getBoundingClientRect(); return px >= r.left && px < r.right && py >= r.top && py < r.bottom
            })
            for (const src of inWin) {
                const r = src.getBoundingClientRect(), w = src.width || src.naturalWidth, hh = src.height || src.naturalHeight
                const x = Math.floor((px - r.left) * w / r.width), y = Math.floor((py - r.top) * hh / r.height), half = LOUPE_N >> 1
                try {
                    const c = document.createElement('canvas'); c.width = c.height = LOUPE_N
                    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, x - half, y - half, LOUPE_N, LOUPE_N, 0, 0, LOUPE_N, LOUPE_N)
                    const d = g.getImageData(0, 0, LOUPE_N, LOUPE_N).data
                    if (d[((half * LOUPE_N) + half) * 4 + 3] > 0 || !data) data = d
                    if (d[((half * LOUPE_N) + half) * 4 + 3] > 0) break
                } catch (err) { /* a picture we may not read */ }
            }
            if (!data || data[(((LOUPE_N >> 1) * LOUPE_N) + (LOUPE_N >> 1)) * 4 + 3] === 0) {      // plain parts of a window (its background, bars, buttons): the colour it is painted with
                for (const t of all) {
                    if (t.closest && t.closest('.loupe')) continue
                    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(getComputedStyle(t).backgroundColor || '')
                    if (m && (m[4] === undefined || +m[4] > 0.5)) {
                        const flat = new Uint8ClampedArray(LOUPE_N * LOUPE_N * 4)
                        for (let i = 0; i < LOUPE_N * LOUPE_N; i++) { flat[i * 4] = +m[1]; flat[i * 4 + 1] = +m[2]; flat[i * 4 + 2] = +m[3]; flat[i * 4 + 3] = 255 }
                        data = flat; break
                    }
                    if (t === topWin) break
                }
            }
            drawGrid(data)
            requestAnimationFrame(sample)
        }
        const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(null) } }
        const down = (e) => {
            if (e.button !== 0) { finish(null); return }
            e.preventDefault(); e.stopPropagation()
            for (const t of SWALLOW) window.addEventListener(t, swallow, true)
            holding = true; px = e.clientX; py = e.clientY
            showLoupe(); sample()
        }
        const move = (e) => { if (!holding || released) return; px = e.clientX; py = e.clientY; moveLoupe() }
        let released = false
        const up = () => {                                  // let go: take the boxed pixel (a very quick click waits a moment for the first reading)
            if (!holding || released) return; released = true
            const t0 = performance.now()
            const wait = () => { if (lastHex || performance.now() - t0 > 500) finish(lastHex); else requestAnimationFrame(wait) }
            wait()
        }
        const LISTEN = [['pointerdown', down, true], ['pointermove', move, true], ['pointerup', up, true], ['pointercancel', () => finish(null), true], ['keydown', esc, true]]
        setTimeout(() => { if (!finished) for (const [t, f, c] of LISTEN) window.addEventListener(t, f, c) }, 0)
    }       // mode: pen | text | eraser
    let ink = null, inkCtx = null, words = null, wordsCtx = null, paper = null
    let texts = []           // [{ x, y, color, size, text }] written with the text tool
    let current = null       // the text being typed right now
    let undo = [], redo = []
    let caretOn = true, caretTimer = null
    let focused = false      // keys go to the message only after you click in this window
    let tabWidth = 40
    const msgView = { k: 1, x: 0, y: 0 }          // the Message window's zoom (mouse wheel) and where the picture is moved to (right / middle drag)
    let zoomBadge = null
    let pw = DRAW_W, ph = DRAW_H      // size of the drawing (little pixels); follows the size of the Message window
    let myTab = null, nameBtn = null, renamingFrom = null, toolsEl = null

    let composerSetMode = null, composerSync = null, muteBar = null
    // while you are muted, the Message window says so (and until when)
    function updateMuteBar() {
        if (!muteBar || !me) return
        muteBar.textContent = ''
        muteBar.classList.toggle('on', !!me.mute)
        if (!me.mute) return
        const ic = h('span', 'muteic'); ic.style.color = '#ff8090'; ic.appendChild(icon('mute'))
        muteBar.append(ic, document.createTextNode('You are muted ' + muteText(me.mute).replace('them', 'you') + '. Your messages are not sent.'))
    }
    setInterval(() => { if (me && me.mute > 0 && me.mute <= Date.now()) { me.mute = 0; updateMuteBar() } }, 15000)
    function buildComposer(win, body) {
        paper = h('div', 'paper')
        words = h('canvas', '', { width: pw, height: ph })
        ink = h('canvas', 'ink', { width: pw, height: ph })
        inkCtx = ink.getContext('2d', { willReadFrequently: true })
        wordsCtx = words.getContext('2d')
        const tab = h('span', 'tab', { text: me.name, style: { '--c': colorOf(me.color) } })
        zoomBadge = h('span', 'zoombadge')
        paper.append(ink, words, tab, zoomBadge)
        ink.title = 'mouse wheel zooms, right-drag moves the picture (Shift + wheel: pen size)'
        words.style.pointerEvents = 'none'
        myTab = tab
        tab.classList.add('mine'); tab.title = 'click to change your name'
        if (isAdmin) tab.classList.add('adm')
        tab.addEventListener('click', startRename)
        requestAnimationFrame(() => { tabWidth = Math.ceil((tab.offsetWidth + 2) / k); fitPaper() })

        // tools
        const tools = h('div', 'tools')
        toolsEl = tools
        const tb = (label, title, fn) => { const b = h('button', 'tool', { type: 'button', title, text: label }); b.addEventListener('click', fn); tools.appendChild(b); return b }
        const pen = tb('', 'pen', () => setMode('pen')); pen.appendChild(icon('pen'))
        const txt = tb('I', 'text: click anywhere in the box and type', () => setMode('text'))
        txt.style.fontFamily = 'Georgia,serif'; txt.style.fontWeight = 'bold'
        const eraser = tb('', 'eraser', () => setMode('eraser')); eraser.appendChild(icon('eraser'))
        tools.appendChild(h('div', 'sep'))
        const fillBtn = tb('', 'fill: click an area to pour colour into it', () => setMode('fill')); fillBtn.appendChild(icon('fill'))
        const sizeBtn = tb('\u25CF', 'pen / text size', () => togglePop('size'))
        const colorBtn = tb('', 'colour', () => togglePop('color'))
        const swatch = h('span', 'sw'); colorBtn.appendChild(swatch)
        const pickBtn = tb('', 'colour picker: take the colour of anything on the screen (the windows or the 3D world)', () => pickColour(sync)); pickBtn.appendChild(icon('picker'))
        tools.appendChild(h('div', 'sep'))
        { const u = tb('\u21B6', 'undo (Ctrl+Z)', doUndo); u.style.fontSize = '17px'; const r = tb('\u21B7', 'redo (Ctrl+Y)', doRedo); r.style.fontSize = '17px' }
        tb('clear', 'clear the message', clearAll).classList.add('word')
        tb('', 'save this drawing (add it to your saved drawings)', saveDrawing).appendChild(icon('save'))
        tb('', 'open your saved drawings', toggleSavedWindow).appendChild(icon('load'))
        function setMode(m) { tool.mode = m; if (m !== 'text') current = null; sync(); render() }
        composerSetMode = setMode
        composerSync = () => sync()
        function sync() {
            pen.classList.toggle('on', tool.mode === 'pen'); txt.classList.toggle('on', tool.mode === 'text'); eraser.classList.toggle('on', tool.mode === 'eraser'); fillBtn.classList.toggle('on', tool.mode === 'fill')
            fillBtn.style.setProperty('--fill', tool.color); pickBtn.style.setProperty('--pick', tool.color)
            paper.classList.toggle('text', tool.mode === 'text')
            swatch.style.setProperty('--cur', tool.color)
            sizeBtn.style.fontSize = Math.round(7 + Math.min(tool.size, 56) * 0.3) + 'px'   // the dot grows with the pen size
        }
        sync()

        // send / home
        const side = h('div', 'side')
        const sendBtn = h('button', 'big', { type: 'button', text: 'SEND' })
        const homeBtn = h('button', 'big home', { type: 'button', text: 'HOME', title: 'back to the room' })
        sendBtn.addEventListener('click', sendAndMaybeWalk)
        homeBtn.addEventListener('click', () => { if (onHome) onHome(); else location.href = '/' })
        nameBtn = h('button', 'big namebtn', { type: 'button', text: 'username', title: 'change your name' })
        nameBtn.addEventListener('click', () => startRename())
        side.append(sendBtn, homeBtn, nameBtn)
        sideEl = side; homeEl = homeBtn
        addWalkButton()
        addCharButton()

        body.append(tools, paper, side)
        errLine = h('span', 'err')
        const foot = win.querySelector('.foot')
        if (foot) foot.insertBefore(errLine, foot.firstChild); else win.appendChild(errLine)
        muteBar = h('div', 'mutebar')
        win.appendChild(muteBar)
        updateMuteBar()

        // ---- pop-ups ----
        let pop = null
        function togglePop(kind) {
            const same = pop && pop.dataset.kind === kind
            if (pop) { pop.remove(); pop = null }
            if (same) return
            pop = h('div', 'pop'); pop.dataset.kind = kind
            if (kind === 'color') buildColorPicker(pop, sync)
            else {
                const range = h('input', '', { type: 'range', min: '1', max: '56', value: String(tool.size) })
                const demo = h('canvas', 'demo', { width: 180, height: 70 })
                const paint = () => {
                    // shown at the real size of the little pixels, shrunk to fit when it is very big
                    const g = demo.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 180, 70)
                    const fit = Math.min(1, 60 / Math.max(tool.size, 8 + tool.size * 1.5))
                    g.setTransform(fit, 0, 0, fit, 0, 35 * (1 - fit))
                    g.fillStyle = tool.color; stampLine(g, 14, 35, 70 / fit, 35, tool.size)
                    g.font = fontFor(tool.size); g.textBaseline = 'middle'; g.fillText('Abc', 80 / fit, 36)
                    num.textContent = String(tool.size)
                }
                range.addEventListener('input', () => { tool.size = +range.value; sync(); paint(); if (current) { current.size = tool.size; render() } })
                penBus.addEventListener('compose', () => { if (range.isConnected) { range.value = String(tool.size); paint() } })
                const num = h('span', 'sizenum')
                pop.append(h('label', '', {}, [document.createTextNode('Pen and text size'), num]), range, demo)
                paint()
            }
            win.appendChild(pop); requestAnimationFrame(() => growFor(pop))
        }
        win.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.composedPath()[0]) && !e.composedPath().includes(colorBtn) && !e.composedPath().includes(sizeBtn)) { pop.remove(); pop = null } })

        wireInk()
        render()
        if (window.ResizeObserver) new ResizeObserver(() => fitPaper()).observe(paper)
        clearInterval(caretTimer)
        caretTimer = setInterval(() => { caretOn = !caretOn; if (current) render() }, 520)
    }

    // ---- colour wheel: hue around, strength from the middle out, brightness on the bar ----
    function buildColorPicker(pop, sync, T = tool) {
        let hsv = hexToHsv(T.color)
        const SZ = 140
        const wheel = h('canvas', 'wheel', { width: SZ, height: SZ })
        const val = h('canvas', 'val', { width: 18, height: SZ })
        const now = h('span', 'now')
        const hex = h('input', 'hexin', { type: 'text', maxlength: '7', spellcheck: 'false', title: 'type or paste a colour like #7ad000' })
        const copyBtn = h('button', 'copybtn', { type: 'button', text: 'copy', title: 'copy this colour number' })
        let edit = null                                              // the palette colour being changed (right-click one), or null
        const edBar = h('div', 'editbar'), edChip = h('i'), edText = h('span', '', { text: 'Changing this colour: right-click it again to stop' })
        edBar.append(edChip, edText); edBar.style.display = 'none'
        const wg = wheel.getContext('2d'), vg = val.getContext('2d')
        const img = wg.createImageData(SZ, SZ)
        function drawWheel() {
            const r = SZ / 2
            for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
                const dx = x - r + 0.5, dy = y - r + 0.5, d = Math.hypot(dx, dy) / r, i = (y * SZ + x) * 4
                if (d > 1) { img.data[i + 3] = 0; continue }
                const c = hsvToHex(((Math.atan2(dy, dx) / (Math.PI * 2)) + 1) % 1, d, hsv.v)
                const n = parseInt(c.slice(1), 16)
                img.data[i] = n >> 16 & 255; img.data[i + 1] = n >> 8 & 255; img.data[i + 2] = n & 255
                img.data[i + 3] = d > 0.985 ? 255 * (1 - d) / 0.015 : 255
            }
            wg.putImageData(img, 0, 0)
            const a = hsv.h * Math.PI * 2, px = r + Math.cos(a) * hsv.s * r, py = r + Math.sin(a) * hsv.s * r
            wg.lineWidth = 2; wg.strokeStyle = hsv.v > 0.5 ? '#000' : '#fff'; wg.beginPath(); wg.arc(px, py, 6, 0, Math.PI * 2); wg.stroke()
            const grad = vg.createLinearGradient(0, 0, 0, SZ)
            grad.addColorStop(0, hsvToHex(hsv.h, hsv.s, 1)); grad.addColorStop(1, '#000')
            vg.fillStyle = grad; vg.fillRect(0, 0, 18, SZ)
            vg.fillStyle = '#fff'; vg.strokeStyle = '#000'; vg.lineWidth = 1
            const vy = (1 - hsv.v) * (SZ - 4) + 2
            vg.fillRect(0, vy - 2, 18, 4); vg.strokeRect(0.5, vy - 2.5, 17, 5)
            T.color = hsvToHex(hsv.h, hsv.s, hsv.v)
            now.style.background = T.color
            if (shadow.activeElement !== hex) hex.value = T.color
            if (edit !== null) { palette[edit] = T.color; savePalette(); edChip.style.background = T.color }
            renderSwatches()
            if (T === tool && current) { current.color = T.color; render() }
            sync()
        }
        const dragOn = (el, fn, end) => {
            el.addEventListener('pointerdown', (e) => {
                e.preventDefault(); el.setPointerCapture(e.pointerId); fn(e)
                const mv = (ev) => fn(ev), up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); if (end) end() }
                el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up)
            })
        }
        dragOn(wheel, (e) => {
            const r = wheel.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1
            hsv.h = ((Math.atan2(y, x) / (Math.PI * 2)) + 1) % 1; hsv.s = Math.min(1, Math.hypot(x, y))
            if (hsv.v < 0.15) hsv.v = 1          // picking a colour while the brightness is at black: show the colour
            drawWheel()
        }, () => { if (edit === null) addToPalette(T.color) })
        dragOn(val, (e) => { const r = val.getBoundingClientRect(); hsv.v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)); drawWheel() }, () => { if (edit === null) addToPalette(T.color) })
        const swatches = h('div', 'swatches')
        let ready = false
        function renderSwatches() {
            if (pop.isConnected) ready = true
            else if (ready) { palViews.delete(renderSwatches); return }
            swatches.textContent = ''
            palette.forEach((c, i) => {
                const sp = h('span', (c === T.color ? 'on ' : '') + (i === edit ? 'edit' : ''), { style: { background: c } })
                sp.addEventListener('click', () => { edit = null; showEdit(); hsv = hexToHsv(c); drawWheel() })
                sp.addEventListener('contextmenu', (e) => {                 // right-click: change THIS colour with the wheel (again: stop)
                    e.preventDefault()
                    edit = edit === i ? null : i
                    if (edit !== null) hsv = hexToHsv(palette[i])
                    showEdit(); drawWheel()
                })
                swatches.appendChild(sp)
            })
            if (pop.isConnected) requestAnimationFrame(() => growFor(pop))
        }
        function showEdit() { edBar.style.display = edit === null ? 'none' : 'flex'; if (edit !== null) edChip.style.background = palette[edit]; renderSwatches() }
        palViews.add(renderSwatches)
        hex.addEventListener('input', () => { const m = /^#?([0-9a-f]{6})$/i.exec(hex.value.trim()); if (m) { hsv = hexToHsv('#' + m[1].toLowerCase()); drawWheel() } })
        hex.addEventListener('keydown', (e) => { if (e.key === 'Enter') hex.blur() })
        hex.addEventListener('change', () => { if (edit === null && /^#?[0-9a-f]{6}$/i.test(hex.value.trim())) addToPalette(T.color); hex.value = T.color })
        copyBtn.addEventListener('click', () => {
            const done = () => { copyBtn.textContent = 'copied!'; setTimeout(() => { copyBtn.textContent = 'copy' }, 1200) }
            const fallback = () => { hex.focus(); hex.select(); try { document.execCommand('copy'); done() } catch (e) {} }
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(T.color).then(done, fallback); else fallback()
        })
        pop.append(edBar, h('div', 'wheelrow', {}, [wheel, val, h('div', 'nowcol', {}, [now, hex, copyBtn])]), swatches)
        if (T.mode === 'eraser') T.mode = 'pen'
        drawWheel()
    }

    // ---- pen ----
    // the drawing is as big as the paper in the window (in little pixels); what is drawn stays where it is when the size changes
    function fitPaper() {
        if (!paper || !ink || !paper.clientHeight) return          // (hidden: it measures 0, which would squash the drawing area to one line)
        // as many icons in a column as fit the window's height; the rest go into the next column
        if (toolsEl) {
            const room = toolsEl.parentElement.clientHeight - 12
            const rows = Math.max(1, Math.min(toolsEl.children.length, Math.floor((room + 4) / 32)))
            toolsEl.style.gridTemplateRows = `repeat(${rows}, 28px)`
        }
        const w = Math.max(40, Math.min(MAX_DRAW, Math.floor((paper.clientWidth) / k)))
        const hh = Math.max(LINE, Math.min(MAX_DRAW, Math.floor((paper.clientHeight) / k)))
        if (w !== pw || hh !== ph) {
            const keep = document.createElement('canvas'); keep.width = pw; keep.height = ph
            keep.getContext('2d').drawImage(ink, 0, 0)
            pw = w; ph = hh
            for (const c of [ink, words]) { c.width = pw; c.height = ph }
            inkCtx.drawImage(keep, 0, 0)
            undo = []; redo = []
            render()
        }
        for (const c of [ink, words]) { c.style.width = pw * k + 'px'; c.style.height = ph * k + 'px' }
        applyMsgZoom()
    }
    // zoom for the Message window, like the Character boxes: wheel = zoom round the pointer, right / middle drag = move the picture
    function applyMsgZoom() {
        if (!paper || !ink) return
        const v = msgView, w = pw * k, hh = ph * k
        v.x = Math.min(0, Math.max(v.x, w * (1 - v.k))); v.y = Math.min(0, Math.max(v.y, hh * (1 - v.k)))      // (never show empty space beside the picture)
        const on = v.k > 1.001
        paper.classList.toggle('zoomed', on)
        for (const c of [ink, words]) c.style.transform = on ? `translate(${v.x}px, ${v.y}px) scale(${v.k})` : ''
        if (zoomBadge) zoomBadge.textContent = '\u00D7' + (Math.round(v.k * 10) / 10)
    }

    function stamp(g, x, y, size) {
        if (size <= 1) { g.fillRect(Math.round(x), Math.round(y), 1, 1); return }
        const r = size / 2, cx = Math.round(x), cy = Math.round(y)
        for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
            const span = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) + 0.5)
            g.fillRect(cx - span, cy + dy, span * 2 + 1, 1)
        }
    }
    function stampLine(g, x0, y0, x1, y1, size) {
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)))
        for (let i = 0; i <= steps; i++) stamp(g, x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, size)
    }
    const fontFor = (size) => Math.round(8 + size * 1.5) + 'px "Trebuchet MS", Verdana, Arial, sans-serif'

    function saveUndo() { redo = []; undo.push({ ink: inkCtx.getImageData(0, 0, pw, ph), texts: JSON.parse(JSON.stringify(texts)) }); if (undo.length > 30) undo.shift() }
    // which piece of typed text is under p (the last one drawn wins), or null
    function textAt(p) {
        for (let i = texts.length - 1; i >= 0; i--) {
            const t = texts[i]
            wordsCtx.font = fontFor(t.size)
            const lh = 8 + t.size * 1.5 + 2
            const lines = t.text.split('\n')
            const w = Math.max(6, ...lines.map((ln) => wordsCtx.measureText(ln).width))
            if (p[0] >= t.x - 3 && p[0] <= t.x + w + 3 && p[1] >= t.y - lh + 1 && p[1] <= t.y + (lines.length - 1) * lh + 4) return t
        }
        return null
    }

    // paint bucket: fills the area of one colour you click on (stops at lines of another colour)
    function floodFill(x0, y0, hex) { floodFillOn(inkCtx, pw, ph, x0, y0, hex) }
    function floodFillOn(ctx, pw, ph, x0, y0, hex) {
        x0 = Math.floor(x0); y0 = Math.floor(y0)
        if (x0 < 0 || y0 < 0 || x0 >= pw || y0 >= ph) return
        const img = ctx.getImageData(0, 0, pw, ph), d = img.data
        const n = parseInt(hex.slice(1), 16), fr = n >> 16 & 255, fg = n >> 8 & 255, fb = n & 255
        const k0 = (y0 * pw + x0) * 4
        const tr = d[k0], tg = d[k0 + 1], tb = d[k0 + 2], ta = d[k0 + 3]
        if (ta === 255 && tr === fr && tg === fg && tb === fb) return
        const same = (k) => Math.abs(d[k + 3] - ta) < 40 && (ta < 40 || (Math.abs(d[k] - tr) < 40 && Math.abs(d[k + 1] - tg) < 40 && Math.abs(d[k + 2] - tb) < 40))
        const seen = new Uint8Array(pw * ph)
        const stack = [[x0, y0]]
        while (stack.length) {
            let [x, y] = stack.pop()
            while (x > 0 && !seen[y * pw + x - 1] && same((y * pw + x - 1) * 4)) x--
            let up = false, down = false
            for (; x < pw; x++) {
                const i = y * pw + x, k = i * 4
                if (seen[i] || !same(k)) break
                seen[i] = 1
                d[k] = fr; d[k + 1] = fg; d[k + 2] = fb; d[k + 3] = 255
                if (y > 0) { const u = (y - 1) * pw + x; if (!seen[u] && same(u * 4)) { if (!up) { stack.push([x, y - 1]); up = true } } else up = false }
                if (y < ph - 1) { const v = (y + 1) * pw + x; if (!seen[v] && same(v * 4)) { if (!down) { stack.push([x, y + 1]); down = true } } else down = false }
            }
        }
        ctx.putImageData(img, 0, 0)
    }

    // two fingers on a drawing: pinch = zoom, drag = move the picture (what the mouse wheel and right-drag do). The first finger's stroke is dropped.
    function wirePinch(el, { view, origin, apply, min = 1, max = 16 }) {
        el.style.touchAction = 'none'
        const pts = new Map(), swallow = new Set()
        let g = null
        const two = () => { const a = [...pts.values()].slice(0, 2); return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1 } }
        el.addEventListener('pointerdown', (e) => {
            if (e.pointerType !== 'touch') return
            pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
            if (pts.size < 2) return
            e.stopImmediatePropagation(); e.preventDefault()
            for (const id of pts.keys()) { swallow.add(id); if (id !== e.pointerId) { try { el.dispatchEvent(new PointerEvent('pointerup', { pointerId: id, pointerType: 'touch', bubbles: false })) } catch (er) {} } }
            const v = view(); g = { k: v.k, x: v.x, y: v.y, m: two() }
        }, true)
        el.addEventListener('pointermove', (e) => {
            if (!pts.has(e.pointerId)) return
            pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
            if (swallow.has(e.pointerId)) e.stopImmediatePropagation()
            if (!g || pts.size < 2) return
            const m = two(), o = origin(), v = view()
            const k = Math.min(max, Math.max(min, g.k * m.d / g.m.d))
            const u = (g.m.x - o.x - g.x) / g.k, w = (g.m.y - o.y - g.y) / g.k          // the spot between your fingers stays between your fingers
            v.k = Math.abs(k - 1) < 0.06 ? 1 : k
            v.x = (m.x - o.x) - u * v.k; v.y = (m.y - o.y) - w * v.k
            if (v.k === 1) { v.x = 0; v.y = 0 }
            apply()
        }, true)
        const end = (e) => { pts.delete(e.pointerId); swallow.delete(e.pointerId); if (pts.size < 2) g = null }
        el.addEventListener('pointerup', end, true); el.addEventListener('pointercancel', end, true)
    }

    function wireInk() {
        let down = false, last = null
        let drag = null            // moving a piece of text: { t, dx, dy, moved }
        let holdTimer = null       // pen / eraser: holding still on a piece of text picks it up
        const point = (e) => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * pw / r.width, (e.clientY - r.top) * ph / r.height] }
        const size = () => (tool.mode === 'eraser' ? tool.size * 2 + 2 : tool.size)
        const pickUp = (t, p) => { drag = { t, dx: t.x - p[0], dy: t.y - p[1], moved: false }; paper.style.setProperty('--grab', '1') }

        // right / middle button drag moves the zoomed picture about
        let pan = null
        ink.addEventListener('contextmenu', (e) => e.preventDefault())
        wirePinch(ink, { view: () => msgView, origin: () => { const r = paper.getBoundingClientRect(); return { x: r.left + 2, y: r.top + 2 } }, apply: () => applyMsgZoom() })
        ink.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
                e.preventDefault(); ink.setPointerCapture(e.pointerId)
                pan = { x: e.clientX, y: e.clientY, vx: msgView.x, vy: msgView.y }
            }
        })
        ink.addEventListener('pointermove', (e) => { if (!pan) return; msgView.x = pan.vx + e.clientX - pan.x; msgView.y = pan.vy + e.clientY - pan.y; applyMsgZoom() })
        const endPan = () => { pan = null }
        ink.addEventListener('pointerup', endPan); ink.addEventListener('pointercancel', endPan)
        ink.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return
            e.preventDefault()
            ink.setPointerCapture(e.pointerId)
            const p = point(e)
            const hit = textAt(p)
            if (tool.mode === 'text') {
                saveUndo()
                if (hit) { pickUp(hit, p); return }       // press on text: drag it (or, without moving, carry on typing in it)
                // a new piece of text starts where you clicked
                const fontPx = 8 + tool.size * 1.5
                current = { x: Math.max(1, p[0]), y: Math.max(fontPx, Math.min(ph - 2, p[1] + fontPx * 0.35)), color: tool.color, size: tool.size, text: '' }
                texts.push(current)
                caretOn = true
                render()
                return
            }
            if (tool.mode === 'fill') { saveUndo(); floodFill(p[0], p[1], tool.color); return }
            saveUndo()
            down = true; last = p
            inkCtx.globalCompositeOperation = tool.mode === 'eraser' ? 'destination-out' : 'source-over'
            inkCtx.fillStyle = tool.color
            stamp(inkCtx, p[0], p[1], size())
            if (tool.mode === 'eraser') eraseText(p)
            // holding still on some text for a moment picks it up instead (the dot just made is taken back)
            if (hit) holdTimer = setTimeout(() => {
                holdTimer = null
                if (!down) return
                const u = undo.pop(); if (u) { inkCtx.globalCompositeOperation = 'source-over'; inkCtx.putImageData(u.ink, 0, 0); texts = u.texts }
                down = false
                saveUndo()
                const again = textAt(last)
                if (again) pickUp(again, last)
                render()
            }, 350)
        })
        ink.addEventListener('pointermove', (e) => {
            const p = point(e)
            if (drag) {
                drag.t.x = Math.round(p[0] + drag.dx); drag.t.y = Math.round(p[1] + drag.dy)
                drag.moved = true
                render()
                return
            }
            if (!down) return
            if (holdTimer && Math.hypot(p[0] - last[0], p[1] - last[1]) > 2) { clearTimeout(holdTimer); holdTimer = null }
            stampLine(inkCtx, last[0], last[1], p[0], p[1], size())
            if (tool.mode === 'eraser') eraseText(p)
            last = p
        })
        const up = () => {
            clearTimeout(holdTimer); holdTimer = null
            if (drag) {
                if (!drag.moved && tool.mode === 'text') { current = drag.t; caretOn = true; undo.pop() }   // just a click: type more in it
                drag = null
                paper.style.removeProperty('--grab')
                render()
            }
            down = false; inkCtx.globalCompositeOperation = 'source-over'
        }
        ink.addEventListener('pointerup', up)
        ink.addEventListener('pointercancel', up)
        // the pen ring (pen and eraser) and Shift + wheel = pen size
        const ringAt = (e) => {
            if (e.pointerType === 'touch' || (tool.mode !== 'pen' && tool.mode !== 'eraser')) { hideRing(); return }
            showRing(e.clientX, e.clientY, size() * ink.getBoundingClientRect().width / pw)
        }
        ink.addEventListener('pointermove', ringAt); ink.addEventListener('pointerenter', ringAt); ink.addEventListener('pointerleave', hideRing)
        ink.addEventListener('wheel', (e) => {
            if (!e.shiftKey) {                          // plain wheel: zoom in / out around the pointer
                e.preventDefault()
                const v = msgView, r = paper.getBoundingClientRect()
                const cx = e.clientX - r.left - 2, cy = e.clientY - r.top - 2         // (2 = the border)
                const kk = Math.min(16, Math.max(1, v.k * (e.deltaY < 0 ? 1.25 : 0.8)))
                const u = (cx - v.x) / v.k, w2 = (cy - v.y) / v.k                      // the spot under the pointer stays under the pointer
                v.x = cx - u * kk; v.y = cy - w2 * kk; v.k = Math.abs(kk - 1) < 0.06 ? 1 : kk
                if (v.k === 1) { v.x = 0; v.y = 0 }
                applyMsgZoom(); ringAt(e)
                return
            }
            e.preventDefault()
            const d = wheelAmount(e); if (!d) return
            const step = Math.max(1, Math.round(tool.size * 0.15))                      // bigger pens change faster
            tool.size = Math.max(1, Math.min(56, tool.size + (d < 0 ? step : -step)))
            if (composerSync) composerSync()
            if (current) { current.size = tool.size; render() }
            penBus.dispatchEvent(new Event('compose'))
            ringAt(e)
        }, { passive: false })
    }
    // the eraser rubs out typed letters it touches too
    function eraseText(p) {
        let changed = false
        for (const t of texts) {
            wordsCtx.font = fontFor(t.size)
            const lines = t.text.split('\n'), lh = 8 + t.size * 1.5 + 2
            lines.forEach((ln, li) => {
                let x = t.x
                const chars = [...ln]
                for (let i = 0; i < chars.length; i++) {
                    const w = wordsCtx.measureText(chars[i]).width, y = t.y + li * lh
                    if (chars[i] !== ' ' && p[0] > x - 2 && p[0] < x + w + 2 && p[1] > y - lh + 2 && p[1] < y + 2) { chars[i] = ' '; changed = true }
                    x += w
                }
                lines[li] = chars.join('')
            })
            t.text = lines.join('\n')
        }
        if (changed) render()
    }

    // draws the typed text (and the blinking cursor) on its own layer
    function paintTexts(g, withCaret) {
        g.textBaseline = 'alphabetic'
        for (const t of texts) {
            g.font = fontFor(t.size); g.fillStyle = t.color
            const lh = 8 + t.size * 1.5 + 2
            const lines = t.text.split('\n')
            lines.forEach((ln, i) => g.fillText(ln, t.x, t.y + i * lh))
            if (withCaret && t === current && caretOn) {
                const lastLine = lines[lines.length - 1]
                const cx = t.x + g.measureText(lastLine).width + 1, cy = t.y + (lines.length - 1) * lh
                g.fillRect(Math.round(cx), Math.round(cy - lh + 3), 1, Math.round(lh - 2))
            }
        }
    }
    function render() { if (wordsCtx) { wordsCtx.clearRect(0, 0, pw, ph); paintTexts(wordsCtx, true) } }
    function doUndo() {
        const u = undo.pop(); if (!u) return
        redo.push({ ink: inkCtx.getImageData(0, 0, pw, ph), texts: JSON.parse(JSON.stringify(texts)) })
        inkCtx.globalCompositeOperation = 'source-over'; inkCtx.putImageData(u.ink, 0, 0)
        texts = u.texts; current = null; render()
    }
    function doRedo() {
        const u = redo.pop(); if (!u) return
        undo.push({ ink: inkCtx.getImageData(0, 0, pw, ph), texts: JSON.parse(JSON.stringify(texts)) })
        inkCtx.globalCompositeOperation = 'source-over'; inkCtx.putImageData(u.ink, 0, 0)
        texts = u.texts; current = null; render()
    }
    function clearAll() { saveUndo(); inkCtx.clearRect(0, 0, pw, ph); texts = []; current = null; render() }

    // typing: goes into the text you clicked, or starts a new line under the name tab
    function typeChar(ch) {
        const total = texts.reduce((n, t) => n + t.text.length, 0)
        if (total >= MAX_TEXT) return
        if (!current) newLine()
        current.text += ch
        caretOn = true
        render()
    }
    // a new line of text under the ones already there (the first one next to the name tab)
    function newLine(underHeader) {
        const fontPx = 8 + tool.size * 1.5
        const used = texts.length
        const row = used + (underHeader ? 2 : 1)                                   // underHeader: start on the row below the name tab and the date
        current = { x: used || underHeader ? 4 : tabWidth + 3, y: Math.min(ph - 2, LINE * row - 4), color: tool.color, size: tool.size, text: '' }
        if (fontPx > LINE) current.y = Math.min(ph - 2, (underHeader ? 14 : 0) + fontPx + used * (fontPx + 2))
        texts.push(current)
    }
    function backspace() {
        if (!current) current = texts[texts.length - 1] || null
        if (!current) return
        if (current.text.length) current.text = current.text.slice(0, -1)
        else { texts = texts.filter((t) => t !== current); current = texts[texts.length - 1] || null }
        render()
    }

    // ---- the text and the drawing become one picture (empty lines at the bottom are left off) ----
    function bake() {
        const out = document.createElement('canvas'); out.width = pw; out.height = ph
        const g = out.getContext('2d')
        g.drawImage(ink, 0, 0)
        paintTexts(g, false)
        const px = g.getImageData(0, 0, pw, ph).data
        let lowest = -1
        for (let y = ph - 1; y >= 0 && lowest < 0; y--) for (let x = 0; x < pw; x++) if (px[(y * pw + x) * 4 + 3] > 0) { lowest = y; break }
        if (lowest < 0) return null                                    // nothing written or drawn
        // the whole box goes, so it looks in the chat exactly as big as your Message window's drawing area
        return { url: out.toDataURL('image/png'), text: texts.map((t) => t.text).join(' ').replace(/\s+/g, ' ').trim() }
    }
    // the chat was opened with Enter while walking: sending (Enter or SEND) also puts you back to walking
    let walkChat = false
    function startTyping() {
        if (!me || !windows.compose) return
        walkChat = true
        focused = true
        if (composerSetMode) composerSetMode('text')
        fitPaper()                                                  // the paper must have its real size before the first line is placed
        if (!texts.some((t) => t.text)) { texts = []; current = null }   // an empty leftover line would push the new one to the wrong row
        if (!current) newLine(true)
        caretOn = true
        render()
    }
    function sendAndMaybeWalk() {
        sendMessage()
        if (walkChat) { walkChat = false; texts = texts.filter((t) => t.text); current = null; render(); onBackToWalk() }
    }
    function sendMessage() {
        if (!me || !inkCtx) return
        const b = bake()
        if (!b) return
        send({ t: 'say', text: b.text.slice(0, MAX_TEXT), img: b.url })
        undo = []; redo = []; texts = []; current = null
        inkCtx.clearRect(0, 0, pw, ph)
        render()
    }

    // ---- saved drawings (kept in this browser) ----
    const loadSaved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') } catch (e) { return [] } }
    const storeSaved = (list) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); return true } catch (e) { showError('No room left to save drawings: delete some old ones.'); return false } }
    async function saveDrawing() {
        const b = bake()
        if (!b) { showError('Draw or write something first.'); return }
        const name = await askName('Name this drawing', 'drawing')
        if (name === null) return
        const list = loadSaved()
        list.unshift({ img: b.url, at: Date.now(), name })
        while (list.length > MAX_SAVED) list.pop()
        if (storeSaved(list)) showError('Saved! Open your saved drawings to use it again.', true); fillSavedWindow()
    }
    function pasteDrawing(url, thenSend) {
        const im = new Image()
        im.onload = () => {
            saveUndo()
            inkCtx.globalCompositeOperation = 'source-over'
            inkCtx.drawImage(im, 0, 0)
            if (thenSend) sendMessage()
        }
        im.src = url
    }
    // the saved drawings have their own window (drag it anywhere, close it with the X)
    function toggleSavedWindow() {
        if (windows.saved) { closeWindow('saved'); return }
        const c = windows.compose
        makeWindow('saved', 'Saved drawings', 'savedwin', () => ({ x: (c ? c.offsetLeft + c.offsetWidth + 8 : 40), y: (c ? c.offsetTop : 40), w: 400, h: 300 }),
            { resize: [200, 140], onClose: () => closeWindow('saved') })
        fillSavedWindow()
    }
    function fillSavedWindow() {
        const win = windows.saved
        if (!win) return
        const body = win.querySelector('.body')
        body.textContent = ''
        const list = loadSaved()
        body.appendChild(h('span', 'hint', { text: list.length ? 'Click: put it in your message.  Double-click: send it straight away.' : 'Nothing saved yet: draw something and press the save button.' }))
        const grid = h('div', 'saved')
        list.forEach((item) => {
            const del = h('b', '', { text: '×', title: 'delete' })
            const cell = h('div', '', { title: (item.name ? item.name + ' - ' : '') + new Date(item.at).toLocaleString() }, [h('img', '', { src: item.img, alt: item.name || 'saved drawing' }), ...(item.name ? [h('i', '', { text: item.name })] : []), del])
            let clickTimer = null
            cell.addEventListener('click', (e) => {
                if (e.composedPath().includes(del)) return
                clearTimeout(clickTimer)
                clickTimer = setTimeout(() => pasteDrawing(item.img, false), 230)
            })
            cell.addEventListener('dblclick', (e) => { if (e.composedPath().includes(del)) return; clearTimeout(clickTimer); pasteDrawing(item.img, true) })
            del.addEventListener('click', () => { storeSaved(loadSaved().filter((x) => x.at !== item.at)); cell.remove() })
            grid.appendChild(cell)
        })
        body.appendChild(grid)
    }

    // ---- change your name: click your name tab ----
    function startRename() {
        if (!paper || paper.querySelector('.rename')) return
        const input = h('input', 'rename', { type: 'text', maxLength: MAX_NAME, value: me.name, spellcheck: false, autocomplete: 'off' })
        paper.appendChild(input)
        input.focus(); input.select()
        let finished = false
        const done = (apply) => {
            if (finished) return
            finished = true
            const name = input.value.trim().replace(/\s+/g, ' ')
            input.remove()
            if (apply && name && name !== me.name) { renamingFrom = me.name; send({ t: 'rename', name }) }
        }
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false) })
        input.addEventListener('blur', () => done(true))
    }

    // =================== 4. THE CHARACTER WINDOW ===================
    // Draw what you look like on the grass, part by part (with the same pen / eraser / fill / size / colour as the Message window).
    // Front and back: the back starts as the front turned round, and follows it until you draw on the back yourself.
    // Unlocked once you have used the glasshead cheat.
    const CHAR_KEY = 'gh-chat-character', CHAR_ON_KEY = 'gh-chat-character-on'
    const PARTS = Object.keys(PART_SIZES)
    // where each box sits in the window (in little pixels). From the front the character's right arm / leg is on the left of the screen.
    const CHAR_LAYOUT = {
        front: { hair: [0, 8], head: [52, 31], armR: [16, 70], torso: [52, 68], armL: [92, 70], legR: [52, 108], legL: [71, 108] },
        back:  { hair: [0, 8], head: [52, 31], armL: [16, 70], torso: [52, 68], armR: [92, 70], legL: [52, 108], legR: [71, 108] },
    }
    // The hair box can be made bigger (drag its edges): hairBox = [how much wider on each side, taller on top, longer at the bottom] in little pixels.
    // The usual size sits over the right arm; a bigger one gets a column of its own beside the body (lined up so the hair box's head is the body's head).
    let hairBox = [0, 0, 0], ghostOn = false          // ghostOn: the faint copy of the head in the hair box (off until you turn it on)
    const HAIR_LIMITS = [20, 20, 70]                 // the most the hair box can grow: each side, on top, at the bottom (width 88 and height 130 at most)
    const hairW = () => PART_SIZES.hair[0] + 2 * hairBox[0], hairH = () => PART_SIZES.hair[1] + hairBox[1] + hairBox[2]
    const hairOff = () => [HAIR_OFFSET[0] + hairBox[0], HAIR_OFFSET[1] + hairBox[1]]           // where the head's top left corner is, in the hair box
    const hairKey = () => hairBox.join(',')
    // ---- accessories: up to 3 little drawings (24 x 24), each anchored to a body part (hold the anchor button and drag it over the body) ----
    const ACC_N = 3, ACC_W = 24, ACC_H = 24, ACC_PARTS = ['head', 'torso', 'armR', 'armL', 'legR', 'legL']
    const ACC_M = 64, ACC_SMIN = 0.5, ACC_SMAX = 2.5            // an accessory can be scaled from half to two and a half times (ACC_M: how far it may hang over a part's edge)
    const accCanvas = [], accBack = [], accDef = []   // accCanvas = what it looks like from the front, accBack = from behind; accDef[i] = { part, x, y, both, scale, mirror } (x, y: top left on the part's FRONT picture; both: also seen from behind; mirror: the back follows the front)
    for (let i = 0; i < ACC_N; i++) {
        const c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = b.width = ACC_W; c.height = b.height = ACC_H
        accCanvas.push(c); accBack.push(b); accDef.push({ part: null, x: 0, y: 0, both: true, scale: 1, mirror: true, over: true })
    }
    function accMirrorFront(i) { const b = accBack[i], g = b.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, ACC_W, ACC_H); g.setTransform(-1, 0, 0, 1, ACC_W, 0); g.drawImage(accCanvas[i], 0, 0); g.setTransform(1, 0, 0, 1, 0, 0) }
    const accEmpty = (i) => !hasInk(accCanvas[i]) && !hasInk(accBack[i])
    const accPicOf = (i, side) => (side === 'front' ? accCanvas[i] : accBack[i])
    // where the parts sit (little pixels), counted from the body's top left corner (the right arm's left edge, the head's top)
    const BODY_X0 = 16, HEAD_Y0 = 31, BODY_W = 108, BODY_H = 113
    const PAD = { l: 6, t: 6, r: 6, b: 6 }          // pixels kept free round the boxes (the hair box's drag handles and labels live there)
    function charLayoutFor(side) {                       // the body parts only (the hair has its own window)
        const base = CHAR_LAYOUT[side], out = {}
        for (const p in base) out[p] = [base[p][0] - BODY_X0, base[p][1] - HEAD_Y0]
        return out
    }
    const charUnits = () => ({ w: BODY_W, h: BODY_H, padW: PAD.l + PAD.r, padH: PAD.t + PAD.b })
    const CHAR_ZOOM_CAP = 8, CHAR_ZOOM_BASE = 4.5                    // the pictures are never drawn smaller than the base zoom (the window cannot be made smaller than that needs) or bigger than the cap
    const charContentPx = (z) => { const u = charUnits(); return [Math.ceil(u.w * z + u.padW), Math.ceil(u.h * z + u.padH)] }
    // the smallest / biggest the Character window may be: all the boxes in view at the base zoom, and no more room than the cap zoom needs
    function charWinLimits(z) {
        const win = windows.character
        if (!win || !charStage || !charStage.clientWidth) return null
        const c = charContentPx(z), chromeW = win.offsetWidth - charStage.clientWidth + 2, chromeH = win.offsetHeight - charStage.clientHeight + 2
        return [c[0] + chromeW, c[1] + chromeH]
    }
    const charWinMin = () => charWinLimits(CHAR_ZOOM_BASE)
    const sizeOfPart = (p) => (p === 'hair' ? [hairW(), hairH()] : PART_SIZES[p])
    const charCanvas = { front: {}, back: {} }
    for (const side of ['front', 'back']) for (const p of PARTS) { const c = document.createElement('canvas'); [c.width, c.height] = PART_SIZES[p]; charCanvas[side][p] = c }
    // make the hair pictures a new size, keeping every drawn pixel where it is on the head
    function setHairBox(next, keepMirror = true) {
        const old = hairBox.slice(), dx = next[0] - old[0], dy = next[1] - old[1]
        hairBox = next.slice()
        for (const side of ['front', 'back']) {
            const c = charCanvas[side].hair, tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height
            tmp.getContext('2d').drawImage(c, 0, 0)
            c.width = hairW(); c.height = hairH()                      // (this clears it)
            c.getContext('2d').drawImage(tmp, dx, dy)
        }
        if (keepMirror && mirrorBack) mirrorPart('hair')
    }
    // mirrorBack: the back is the front turned round, kept up to date as you draw the front (the toggle top right).
    // Drawing on the back yourself turns it off. backEdited is only kept so older saves / files still load.
    let mirrorBack = true, mirrorTog = null, hairMirTog = null, charPeek = null, accRefresh = null, accSel = 0
    let backEdited = {}, charSide = 'front', charZoom = 4, charFocused = '', charBtn = null
    const charUnlocked = () => true          // (the walking and Character buttons are always there: the cheat word is not needed any more)
    const drawUrl = (canvas, url) => new Promise((resolve) => {
        const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height)
        if (!url || !SAFE_DRAWING.test(url)) return resolve()
        const im = new Image()
        im.onload = () => {
            // hair drawn before was the head's size: move it to where it was on the head, in the bigger hair box
            const old = im.width === OLD_HAIR_SIZE[0] && im.height === OLD_HAIR_SIZE[1] && canvas === charCanvas.front.hair || im.width === OLD_HAIR_SIZE[0] && im.height === OLD_HAIR_SIZE[1] && canvas === charCanvas.back.hair
            g.drawImage(im, old ? hairOff()[0] : 0, old ? hairOff()[1] : 0); resolve()
        }
        im.onerror = () => resolve(); im.src = url
    })
    const hasInk = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false }
    function mirrorAll() { for (const p of PARTS) mirrorPart(p) }
    function setMirror(on, note) {
        mirrorBack = on
        if (mirrorTog) mirrorTog.classList.toggle('on', on)
        if (hairMirTog) hairMirTog.classList.toggle('on', on)
        if (note) showCharNote(note, on)
    }
    function mirrorPart(p) {
        const b = charCanvas.back[p], g = b.getContext('2d')
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, b.width, b.height)
        g.setTransform(-1, 0, 0, 1, b.width, 0); g.drawImage(charCanvas.front[p], 0, 0); g.setTransform(1, 0, 0, 1, 0, 0)
    }
    // the character as it is sent / kept: only the parts that have something drawn
    function packCharacter() {
        const out = { front: {}, back: {} }
        for (const side of ['front', 'back']) for (const p of PARTS) if (hasInk(charCanvas[side][p])) out[side][p] = charCanvas[side][p].toDataURL('image/png')
        if (hairBox.some((n) => n > 0)) out.hairBox = hairBox.slice()
        const acc = []
        for (let i = 0; i < ACC_N; i++) if (!accEmpty(i)) acc.push(packAcc(i))
        if (acc.length) out.acc = acc
        return out
    }
    const packAcc = (i) => { const d = accDef[i]; const o = { i, part: d.part, x: d.x, y: d.y, both: d.both, scale: d.scale, mirror: d.mirror, over: d.over }; if (hasInk(accCanvas[i])) o.img = accCanvas[i].toDataURL('image/png'); if (hasInk(accBack[i])) o.imgBack = accBack[i].toDataURL('image/png'); return o }
    // puts a saved accessory (from a character or an accessory file) into slot i
    async function loadAcc(i, a) {
        const ok = a && typeof a === 'object'
        const part = ok && ACC_PARTS.includes(a.part) ? a.part : null
        const scale = Math.max(ACC_SMIN, Math.min(ACC_SMAX, Math.round((Number(ok && a.scale) || 1) * 4) / 4))
        accDef[i] = { part, scale, both: !ok || a.both !== false, mirror: !ok || a.mirror !== false, over: !ok || a.over !== false, x: 0, y: 0 }
        if (part) { accDef[i].x = Math.max(-ACC_W * scale + 4, Math.min(PART_SIZES[part][0] - 4, Math.round(Number(a.x)) || 0)); accDef[i].y = Math.max(-ACC_H * scale + 4, Math.min(PART_SIZES[part][1] - 4, Math.round(Number(a.y)) || 0)) }
        await Promise.all([drawUrl(accCanvas[i], ok && a.img), drawUrl(accBack[i], ok && a.imgBack)])
        if (ok && !a.imgBack && a.img && accDef[i].mirror) accMirrorFront(i)         // (older ones only had a front)
    }
    // puts saved hair (from a hair file) in: the hair box size and both pictures
    async function loadHair(data) {
        const hb = Array.isArray(data.hairBox) && data.hairBox.length === 3 ? data.hairBox.map((n) => Math.max(0, Math.round(Number(n)) || 0)) : [0, 0, 0]
        hairBox = [Math.min(HAIR_LIMITS[0], hb[0]), Math.min(HAIR_LIMITS[1], hb[1]), Math.min(HAIR_LIMITS[2], hb[2])]
        for (const side of ['front', 'back']) { const c = charCanvas[side].hair; c.width = hairW(); c.height = hairH() }
        await Promise.all(['front', 'back'].map((side) => drawUrl(charCanvas[side].hair, data[side] && data[side].hair)))
        if (typeof data.mirrorBack === 'boolean') setMirror(data.mirrorBack)
        refreshCharWindow()
    }
    async function loadCharacter(data) {
        data = data || DEFAULT_CHARACTER
        {   // the hair box size that goes with these pictures
            const hb = Array.isArray(data.hairBox) && data.hairBox.length === 3 ? data.hairBox.map((n) => Math.max(0, Math.round(Number(n)) || 0)) : [0, 0, 0]
            const next = [Math.min(HAIR_LIMITS[0], hb[0]), Math.min(HAIR_LIMITS[1], hb[1]), Math.min(HAIR_LIMITS[2], hb[2])]
            hairBox = next
            for (const side of ['front', 'back']) { const c = charCanvas[side].hair; c.width = hairW(); c.height = hairH() }
        }
        await Promise.all(['front', 'back'].flatMap((side) => PARTS.map((p) => drawUrl(charCanvas[side][p], data[side] && data[side][p]))))
        {   // the accessories
            const list = Array.isArray(data.acc) ? data.acc : []
            await Promise.all(accCanvas.map((c, i) => loadAcc(i, list.find((q) => q && q.i === i))))
        }
        // which backs are your own: as saved; for the default man every part's back is his own, except the hair (there is none)
        backEdited = typeof data.backEdited === 'object' && data.backEdited ? { ...data.backEdited } : {}
        // mirror is on unless you turned it off: the default man keeps his own back until you draw on his front
        setMirror(typeof data.mirrorBack === 'boolean' ? data.mirrorBack : true)
        refreshCharWindow()
    }
    let savedCharacter = null
    try { savedCharacter = JSON.parse(localStorage.getItem(CHAR_KEY) || 'null') } catch (e) {}
    const charReady = loadCharacter(savedCharacter)
    function saveCharacter() {
        const packed = packCharacter()
        try { localStorage.setItem(CHAR_KEY, JSON.stringify({ ...packed, mirrorBack })) } catch (e) { showCharNote('Could not save in this browser (no room left).'); return }
        onCharacter(packed)
        if (me) send({ t: 'skin', skin: packed })
        showCharNote('Saved! This is you now (body, hair and accessories).', true)
    }

    function unlockCharacter() {
        try { localStorage.setItem(CHAR_ON_KEY, '1') } catch (e) {}
        addWalkButton()
        addCharButton()
    }
    // after the glasshead cheat has been used once: a little bald figure between SEND and HOME that starts walking straight away
    let sideEl = null, homeEl = null, walkBtn = null
    function addWalkButton() {
        if (!charUnlocked() || !sideEl || !homeEl || (walkBtn && walkBtn.isConnected)) return
        walkBtn = h('button', 'big walkbtn', { type: 'button', title: 'walk around (first person)' })
        walkBtn.appendChild(icon('walker'))
        walkBtn.addEventListener('click', () => onWalk())
        sideEl.insertBefore(walkBtn, homeEl)
    }
    function addCharButton() {
        if (!charUnlocked() || !nameBtn || !nameBtn.parentNode || charBtn && charBtn.isConnected) return
        charBtn = h('button', 'big charbtn', { type: 'button', text: 'character', title: 'draw what you look like on the grass' })
        charBtn.addEventListener('click', toggleCharWindow)
        nameBtn.parentNode.appendChild(charBtn)
        const keyBtn = h('button', 'big charbtn', { type: 'button', text: 'key', title: 'your account key: keep it safe, it gets your name back on any browser' })
        keyBtn.addEventListener('click', accountKeyDialog)
        nameBtn.parentNode.appendChild(keyBtn)
    }

    let charStage = null, charNoteEl = null, charSideBtns = null, charExtra = null, charTip = null
    function showCharNote(text, good) {
        if (!charNoteEl) return
        charNoteEl.textContent = text; charNoteEl.style.color = good ? '#1a8a3a' : '#d01020'
        clearTimeout(showCharNote.t); showCharNote.t = setTimeout(() => { if (charNoteEl) charNoteEl.textContent = '' }, 3000)
    }
    function toggleCharWindow() {
        if (windows.character) { closeWindow('character'); return }
        const W = window.innerWidth, H = window.innerHeight
        const { win, body } = makeWindow('character', 'Character', 'charwin', () => ({ x: 10, y: 10, w: Math.min(670, W - 20), h: Math.min(770, H - 20) }),   // top left, so your character (in the middle) stays clear
            { resize: [330, 360], minSize: () => charWinMin(), onResize: () => layoutChar(), onClose: () => closeWindow('character') })
        onCharacterView(!layerHidden)           // (the camera only turns to your front while the windows are showing)
        // tools (shared with the Message window: same colour and size)
        const tools = h('div', 'tools chartools')
        const tb = (label, title, fn) => { const b = h('button', 'tool', { type: 'button', title, text: label }); b.addEventListener('click', fn); tools.appendChild(b); return b }
        const pen = tb('', 'pen', () => setCharMode('pen')); pen.appendChild(icon('pen'))
        const eraser = tb('', 'eraser', () => setCharMode('eraser')); eraser.appendChild(icon('eraser'))
        const fill = tb('', 'fill', () => setCharMode('fill')); fill.appendChild(icon('fill'))
        const size = tb('\u25CF', 'pen size', () => charPop('size'))
        const colour = tb('', 'colour', () => charPop('color')); const sw = h('span', 'sw'); colour.appendChild(sw)
        const pickBtn = tb('', 'colour picker: take the colour of anything on the screen (the windows or the 3D world)', () => pickColour(syncTools, toolChar)); pickBtn.appendChild(icon('picker'))
        { const u = tb('\u21B6', 'undo (Ctrl+Z)', () => stepChar(charHist.undo, charHist.redo)); u.style.fontSize = '17px'; const r = tb('\u21B7', 'redo (Ctrl+Y)', () => stepChar(charHist.redo, charHist.undo)); r.style.fontSize = '17px' }
        tb('clear', 'clear every part on this side (Ctrl+Z brings it back)', () => {
            pushCharUndoAll()
            for (const p of PARTS) { const c = charCanvas[charSide][p]; c.getContext('2d').clearRect(0, 0, c.width, c.height); if (charSide === 'front' && mirrorBack) mirrorPart(p) }
            if (charSide === 'back' && mirrorBack) setMirror(false, 'Mirror is off: the back is your own now.')
            refreshCharWindow()
        }).classList.add('word')
        const syncTools = () => {
            pen.classList.toggle('on', toolChar.mode === 'pen'); eraser.classList.toggle('on', toolChar.mode === 'eraser'); fill.classList.toggle('on', toolChar.mode === 'fill')
            fill.style.setProperty('--fill', toolChar.color); pickBtn.style.setProperty('--pick', toolChar.color); sw.style.setProperty('--cur', toolChar.color)
            size.style.fontSize = Math.round(7 + toolChar.size * 1.4) + 'px'   // the dot grows with the pen size
        }
        function setCharMode(m) { toolChar.mode = m; syncTools() }
        penBus.addEventListener(toolChar.evt, () => { if (win.isConnected) syncTools() })
        let pop = null
        function charPop(kind) {
            const same = pop && pop.dataset.kind === kind
            if (pop) { pop.remove(); pop = null }
            if (same) return
            pop = h('div', 'pop'); pop.dataset.kind = kind
            if (kind === 'color') buildColorPicker(pop, syncTools, toolChar)
            else {
                const range = h('input', '', { type: 'range', min: '1', max: '12', value: String(Math.min(12, toolChar.size)) })
                const num = h('span', 'sizenum', { text: String(toolChar.size) })
                range.addEventListener('input', () => { toolChar.size = +range.value; num.textContent = range.value; syncTools() })
                penBus.addEventListener(toolChar.evt, () => { if (range.isConnected) { range.value = String(Math.min(12, toolChar.size)); num.textContent = String(toolChar.size) } })
                pop.append(h('label', '', {}, [document.createTextNode('Pen size (little pixels)'), num]), range)
            }
            win.appendChild(pop); requestAnimationFrame(() => growFor(pop))
        }
        win.addEventListener('pointerdown', (e) => { const path = e.composedPath(); if (pop && !path.includes(pop) && !path.includes(colour) && !path.includes(size)) { pop.remove(); pop = null } })
        // front / back + the note on the back
        const front = h('button', 'tab2', { type: 'button', text: 'Front' }), back = h('button', 'tab2', { type: 'button', text: 'Back' })
        front.addEventListener('click', () => { charSide = 'front'; refreshCharWindow() })
        back.addEventListener('click', () => { charSide = 'back'; refreshCharWindow() })
        charSideBtns = { front, back }
        charTip = h('span', 'chartip', { text: "this is the back, remove the face. or don't, do you." })
        mirrorTog = h('button', 'mirrortog' + (mirrorBack ? ' on' : ''), { type: 'button', title: 'on: whatever you draw on the front is mirrored onto the back as you draw it. off: draw the back yourself' }, [h('i'), document.createTextNode('mirror back')])
        mirrorTog.addEventListener('click', () => {
            if (mirrorBack) { setMirror(false, 'Mirror off: the back stays as it is.'); return }
            setMirror(true, 'Mirror on: what you draw on the front is mirrored onto the back as you draw.')      // (it only follows new strokes: "copy back" copies everything at once)
        })
        const copyBack = h('button', 'copyback', { type: 'button', text: 'copy back', title: 'copy the whole front onto the back at once (mirrored). Undo with Ctrl+Z' })
        copyBack.addEventListener('click', () => {
            pushCharUndoAll(); mirrorAll(); refreshCharWindow()
            showCharNote('Copied the whole front onto the back.', true)
        })
        charExtra = h('span')
        const head = h('div', 'charhead', {}, [front, back, charTip, h('span', 'mirrorgroup', {}, [copyBack, mirrorTog])])
        charStage = h('div', 'charstage')
        const save = h('button', 'btn', { type: 'button', text: 'Save' }), def = h('button', 'btn', { type: 'button', text: 'Default man' })
        save.addEventListener('click', saveCharacter)
        def.addEventListener('click', () => { pushCharUndoAll(); loadCharacter(DEFAULT_CHARACTER) })
        charNoteEl = h('span', 'charnote')
        const saveFile = h('button', 'btn', { type: 'button', text: 'Save file', title: 'download this character to keep or share' })
        const loadFile = h('button', 'btn', { type: 'button', text: 'Load file', title: 'open a character file' })
        saveFile.addEventListener('click', async () => {
            const chosen = await askName('Name this character file', (me && me.name) || 'character')
            if (chosen === null) return
            const blob = new Blob([JSON.stringify({ kind: 'glasshead-character', version: 1, ...packCharacter(), mirrorBack })], { type: 'application/json' })
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileSafe(chosen, 'character') + '.character.json'
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
        })
        loadFile.addEventListener('click', () => {
            const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'
            input.addEventListener('change', async () => {
                const f = input.files && input.files[0]
                if (!f || f.size > 400000) return showCharNote('That file is too big to be a character.')
                try {
                    const data = JSON.parse(await f.text())
                    if (!data || data.kind !== 'glasshead-character') throw new Error('not a character')
                    for (const side of ['front', 'back']) for (const [p, url] of Object.entries(data[side] || {})) if (!PARTS.includes(p) || !SAFE_DRAWING.test(url)) throw new Error('bad part')
                    pushCharUndoAll()
                    await loadCharacter(data)
                    showCharNote('Loaded! Press Save to use it.', true)
                } catch (e) { showCharNote('That is not a character file.') }
            })
            input.click()
        })
        const accBtn = h('button', 'btn accbtn', { type: 'button', text: 'accessories', title: 'draw accessories and pin them anywhere on your body' })
        accBtn.addEventListener('click', toggleAccWindow)
        const hairBtn = h('button', 'btn accbtn', { type: 'button', text: 'hair', title: 'draw your hair in its own window' })
        hairBtn.addEventListener('click', toggleHairWindow)
        const foot = h('div', 'charfoot', {}, [charNoteEl, hairBtn, accBtn, loadFile, saveFile, def, save])
        const main = h('div', 'charmain', {}, [head, charStage, foot])
        body.append(tools, main)
        syncTools()
        charReady.then(() => { buildStage(); layoutChar() })
    }
    // every drawing window has its own pen, eraser, fill, colour and size: choosing something in one never changes another
    const mkTool = (evt) => ({ mode: 'pen', color: '#000000', size: 1, evt })
    const toolChar = mkTool('char-body'), toolHair = mkTool('char-hair'), toolAcc = mkTool('char-acc')
    // ---- undo / redo: one history for each window (the body, the hair, the accessories, and the message has its own) ----
    const charHist = { undo: [], redo: [] }, hairHist = { undo: [], redo: [] }, accHist = { undo: [], redo: [] }
    // every part's box, with the part's picture (the head also shows the hair over it)
    let charBoxes = {}, hairHandles = {}
    // each drawing box can be zoomed with the mouse wheel (up to CHAR_ZOOM_MAX times) for fine details; right / middle drag moves the picture
    const CHAR_ZOOM_MIN = 1, CHAR_ZOOM_MAX = 16
    const charView = {}                      // part -> { k: zoom, x, y: where the picture's top left is inside the box (px, 0 or negative) }
    const viewOf = (p) => charView[p] || (charView[p] = { k: 1, x: 0, y: 0 })
    function buildStage() {
        if (!charStage) return
        charStage.textContent = ''
        { const keep = charBoxes.hair; charBoxes = {}; if (keep) charBoxes.hair = keep }
        for (const p of PARTS) {
            if (p === 'hair') continue
            const label = p === 'hair' ? 'hair (optional, shows over the head)' : p === 'head' ? 'head' : { head: 'head', torso: 'body', armR: 'right arm', armL: 'left arm', legR: 'right leg', legL: 'left leg' }[p]
            const box = h('div', 'charbox' + (p === 'hair' ? ' hairbox' : p === 'head' ? ' headbox' : ''), { title: label + ' (mouse wheel zooms, right-drag moves)' }, [h('span', 'charlabel', { text: label }), h('span', 'zoombadge')])
            const overlay = p === 'head' ? h('canvas', 'charover', { width: PART_SIZES.hair[0], height: PART_SIZES.hair[1] }) : null   // the hair, shown over the head
            charBoxes[p] = { box, overlay }
            wireCharBox(p, box)
            charStage.appendChild(box)
        }
        refreshCharWindow()
    }
    // ---- the Hair window (the same way of working as the Accessories window: its own window, front / back, zoom with the wheel) ----
    let hairStage = null, hairZoom = 4, hairSideBtns = null
    const HAIR_PAD = 20                           // room round the hair box for its drag handles
    function buildHairStage(stage) {
        stage.textContent = ''
        const box = h('div', 'charbox hairbox', { title: 'hair (mouse wheel zooms, right-drag moves)' }, [h('span', 'charlabel', { text: 'hair (shows over the head)' }), h('span', 'zoombadge')])
        charBoxes.hair = { box, overlay: null }
        wireCharBox('hair', box)
        stage.appendChild(box)
        // drag the edges of the hair box: the sides make it wider (both sides together), the top taller, the bottom longer (hanging hair)
        // drag the edges of the hair box: the sides make it wider (both sides together), the top taller, the bottom longer (hanging hair)
        hairHandles = {}
        for (const edge of ['left', 'right', 'top', 'bottom']) {
            const hd = h('div', 'hairh ' + (edge === 'left' || edge === 'right' ? 'hx' : 'hy'), { title: 'drag to make the hair box ' + (edge === 'top' ? 'taller' : edge === 'bottom' ? 'longer (for hanging hair)' : 'wider') })
            hairHandles[edge] = hd
            hd.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return
                e.preventDefault(); e.stopPropagation()
                hd.setPointerCapture(e.pointerId); hd.classList.add('on')
                const idx = edge === 'top' ? 1 : edge === 'bottom' ? 2 : 0
                let lastX = e.clientX, lastY = e.clientY, acc = 0
                const move = (ev) => {
                    const d = edge === 'left' ? lastX - ev.clientX : edge === 'right' ? ev.clientX - lastX : edge === 'top' ? lastY - ev.clientY : ev.clientY - lastY
                    lastX = ev.clientX; lastY = ev.clientY
                    acc += d
                    const steps = Math.trunc(acc / hairZoom)
                    if (!steps) return
                    acc -= steps * hairZoom
                    const next = hairBox.slice(); next[idx] = Math.max(0, Math.min(Math.max(HAIR_LIMITS[idx], hairBox[idx]), next[idx] + steps))      // (a bigger box saved before the limits were set keeps its size, it can only be made smaller)
                    if (next[idx] === hairBox[idx]) return
                    setHairBox(next)
                    refreshHairWindow(); refreshCharWindow()
                }
                const up = () => {
                    hd.classList.remove('on'); hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up)
                    refreshHairWindow(); refreshCharWindow()
                }
                hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up)
            })
            stage.appendChild(hd)
        }
    }
    function refreshHairWindow() {
        const win = windows.hair, entry = charBoxes.hair
        if (!win || !hairStage || !entry) return
        hairSideBtns.front.classList.toggle('on', charSide === 'front'); hairSideBtns.back.classList.toggle('on', charSide === 'back')
        const w2 = hairStage.clientWidth, h2 = hairStage.clientHeight
        hairZoom = Math.max(1.5, Math.min(10, Math.floor(Math.min((w2 - 2 * HAIR_PAD) / hairW(), (h2 - 2 * HAIR_PAD) / hairH()) * 4) / 4))
        const z = hairZoom, w = hairW(), hh = hairH(), left = Math.max(HAIR_PAD, Math.round((w2 - w * z) / 2)), top = HAIR_PAD
        const c = charCanvas[charSide].hair, view = viewOf('hair'), k = view.k
        entry.box.style.left = left + 'px'; entry.box.style.top = top + 'px'; entry.box.style.width = w * z + 'px'; entry.box.style.height = hh * z + 'px'
        view.x = Math.min(0, Math.max(view.x, w * z * (1 - k))); view.y = Math.min(0, Math.max(view.y, hh * z * (1 - k)))
        entry.box.style.setProperty('--z', z * k + 'px')
        entry.box.classList.toggle('zoomed', k > 1.001)
        entry.box.style.backgroundPosition = k > 1.001 ? `${view.x}px ${view.y}px, ${view.x}px ${view.y}px` : ''
        entry.box.querySelector('.zoombadge').textContent = '\u00D7' + (Math.round(k * 10) / 10)
        positionHairHandles(left, top, w * z, hh * z)
        if (c.parentNode !== entry.box) { entry.box.querySelectorAll('canvas.part').forEach((n) => n.remove()); c.className = 'part'; entry.box.insertBefore(c, entry.box.firstChild) }
        if (k > 1.001) { c.style.width = w * z * k + 'px'; c.style.height = hh * z * k + 'px'; c.style.left = view.x + 'px'; c.style.top = view.y + 'px' }
        else { c.style.width = c.style.height = c.style.left = c.style.top = '' }
        drawHairGuides(entry, z, k, view)
    }
    function toggleHairWindow() {
        if (windows.hair) { closeWindow('hair'); return }
        const W = window.innerWidth, H = window.innerHeight
        const { win, body } = makeWindow('hair', 'Hair', 'hairwin', () => ({ x: Math.max(10, W - 920), y: 10, w: 440, h: Math.min(660, H - 20) }),
            { resize: [330, 400], onResize: () => refreshHairWindow(), onClose: () => closeWindow('hair') })
        const tools = h('div', 'tools chartools')
        const tb = (label, title, fn) => { const b = h('button', 'tool', { type: 'button', title, text: label }); b.addEventListener('click', fn); tools.appendChild(b); return b }
        const pen = tb('', 'pen', () => { toolHair.mode = 'pen'; syncTools() }); pen.appendChild(icon('pen'))
        const eraser = tb('', 'eraser', () => { toolHair.mode = 'eraser'; syncTools() }); eraser.appendChild(icon('eraser'))
        const fill = tb('', 'fill', () => { toolHair.mode = 'fill'; syncTools() }); fill.appendChild(icon('fill'))
        const size = tb('\u25CF', 'pen size', () => hairPop('size'))
        const colour = tb('', 'colour', () => hairPop('color')); const sw = h('span', 'sw'); colour.appendChild(sw)
        const pickBtn = tb('', 'colour picker: take the colour of anything on the screen (the windows or the 3D world)', () => pickColour(syncTools, toolHair)); pickBtn.appendChild(icon('picker'))
        { const u = tb('\u21B6', 'undo (Ctrl+Z)', () => stepChar(hairHist.undo, hairHist.redo)); u.style.fontSize = '17px'; const r = tb('\u21B7', 'redo (Ctrl+Y)', () => stepChar(hairHist.redo, hairHist.undo)); r.style.fontSize = '17px' }
        const syncTools = () => {
            pen.classList.toggle('on', toolHair.mode === 'pen'); eraser.classList.toggle('on', toolHair.mode === 'eraser'); fill.classList.toggle('on', toolHair.mode === 'fill')
            fill.style.setProperty('--fill', toolHair.color); pickBtn.style.setProperty('--pick', toolHair.color); sw.style.setProperty('--cur', toolHair.color)
            size.style.fontSize = Math.round(7 + toolHair.size * 1.4) + 'px'
        }
        let pop = null
        function hairPop(kind) {
            const same = pop && pop.dataset.kind === kind
            if (pop) { pop.remove(); pop = null }
            if (same) return
            pop = h('div', 'pop'); pop.dataset.kind = kind
            if (kind === 'color') buildColorPicker(pop, syncTools, toolHair)
            else {
                const range = h('input', '', { type: 'range', min: '1', max: '12', value: String(Math.min(12, toolHair.size)) }), num = h('span', 'sizenum', { text: String(toolHair.size) })
                range.addEventListener('input', () => { toolHair.size = +range.value; num.textContent = range.value; syncTools(); penBus.dispatchEvent(new Event(toolHair.evt)) })
                pop.append(h('label', '', {}, [document.createTextNode('Pen size (little pixels)'), num]), range)
            }
            win.appendChild(pop); requestAnimationFrame(() => growFor(pop))
        }
        win.addEventListener('pointerdown', (e) => { const path = e.composedPath(); if (pop && !path.includes(pop) && !path.includes(colour) && !path.includes(size)) { pop.remove(); pop = null } })
        penBus.addEventListener(toolHair.evt, () => { if (win.isConnected) syncTools() })
        // front / back, head ghost, copy back, mirror
        const front = h('button', 'tab2', { type: 'button', text: 'Front' }), back = h('button', 'tab2', { type: 'button', text: 'Back' })
        front.addEventListener('click', () => { charSide = 'front'; refreshCharWindow() }); back.addEventListener('click', () => { charSide = 'back'; refreshCharWindow() })
        hairSideBtns = { front, back }
        const ghostTog = h('button', 'mirrortog' + (ghostOn ? ' on' : ''), { type: 'button', title: 'show a faint copy of your head drawing in the hair box, to line the hair up' }, [h('i'), document.createTextNode('head ghost')])
        ghostTog.style.marginLeft = '0'
        ghostTog.addEventListener('click', () => { ghostOn = !ghostOn; ghostTog.classList.toggle('on', ghostOn); refreshCharWindow() })
        const copyBack = h('button', 'copyback', { type: 'button', text: 'copy back', title: 'copy the front hair onto the back, mirrored' })
        copyBack.addEventListener('click', () => { pushCharUndo('back', 'hair'); mirrorPart('hair'); refreshCharWindow() })
        hairMirTog = h('button', 'mirrortog' + (mirrorBack ? ' on' : ''), { type: 'button', title: 'on: whatever you draw on the front is mirrored onto the back as you draw it. off: draw the back yourself (shared with the Character window)' }, [h('i'), document.createTextNode('mirror back')])
        hairMirTog.addEventListener('click', () => { if (mirrorBack) setMirror(false); else setMirror(true) })
        hairStage = h('div', 'charstage')
        const tip = h('div', 'chartip', { text: 'drag the dashed box edges to make the hair bigger; wheel zooms, right-drag moves' })
        // save / load the hair on its own as a file
        const noteEl = h('span', 'charnote')
        const note = (t, good) => { noteEl.textContent = t; noteEl.style.color = good ? '#1a8a3a' : '#d01020'; clearTimeout(note.t); note.t = setTimeout(() => { noteEl.textContent = '' }, 3000) }
        const saveFile = h('button', 'btn', { type: 'button', text: 'Save file', title: 'download this hair to keep or share' })
        const loadFile = h('button', 'btn', { type: 'button', text: 'Load file', title: 'open a hair file (it replaces your hair, front and back)' })
        saveFile.addEventListener('click', async () => {
            const out = { kind: 'glasshead-hair', version: 1, front: {}, back: {}, hairBox: hairBox.slice(), mirrorBack }
            for (const side of ['front', 'back']) if (hasInk(charCanvas[side].hair)) out[side].hair = charCanvas[side].hair.toDataURL('image/png')
            if (!out.front.hair && !out.back.hair) return note('No hair drawn yet.')
            const chosen = await askName('Name this hair file', 'hair')
            if (chosen === null) return
            const blob = new Blob([JSON.stringify(out)], { type: 'application/json' })
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileSafe(chosen, 'hair') + '.hair.json'
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
        })
        loadFile.addEventListener('click', () => {
            const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'
            input.addEventListener('change', async () => {
                const f = input.files && input.files[0]
                if (!f || f.size > 200000) return note('That file is too big to be hair.')
                try {
                    const data = JSON.parse(await f.text())
                    if (!data || data.kind !== 'glasshead-hair') throw new Error('not hair')
                    for (const side of ['front', 'back']) { const u = data[side] && data[side].hair; if (u && !SAFE_DRAWING.test(u)) throw new Error('bad picture') }
                    pushCharUndoPart('hair')
                    await loadHair(data)
                    note('Loaded! Press Save in the Character window to use it.', true)
                } catch (e) { note('That is not a hair file.') }
            })
            input.click()
        })
        body.append(tools, h('div', 'charmain', {}, [h('div', 'charhead', {}, [front, back, ghostTog, h('span', 'mirrorgroup', {}, [copyBack, hairMirTog])]), hairStage, h('div', 'charfoot', {}, [noteEl, loadFile, saveFile]), tip]))
        syncTools()
        charReady.then(() => { buildHairStage(hairStage); refreshHairWindow() })
    }
    // the window is exactly as big as the boxes need at zoom z (no empty space round them)
    function fitCharWindow(z = charZoom) {
        const win = windows.character, lim = charWinLimits(z)
        if (!win || !lim) return
        win.style.width = Math.min(lim[0], window.innerWidth - win.offsetLeft - 4) + 'px'
        win.style.height = Math.min(lim[1], window.innerHeight - win.offsetTop - 4) + 'px'
        layoutChar()
    }
    function layoutChar() {
        if (!charStage || !windows.character) return
        const win = windows.character
        {   // a window that is too small for the boxes (e.g. after the hair box got bigger) grows until everything is in view; one that is bigger than the biggest zoom needs shrinks back
            const mn = charWinMin(), mx = charWinLimits(CHAR_ZOOM_CAP)
            if (mn) {
                if (win.offsetWidth < mn[0]) win.style.width = Math.min(mn[0], window.innerWidth - win.offsetLeft - 4) + 'px'
                if (win.offsetHeight < mn[1]) win.style.height = Math.min(mn[1], window.innerHeight - win.offsetTop - 4) + 'px'
            }
            if (mx && mn) {
                if (win.offsetWidth > mx[0]) win.style.width = Math.max(mn[0], mx[0]) + 'px'
                if (win.offsetHeight > mx[1]) win.style.height = Math.max(mn[1], mx[1]) + 'px'
            }
        }
        const w2 = charStage.clientWidth, h2 = charStage.clientHeight, u = charUnits()
        charZoom = Math.max(CHAR_ZOOM_BASE, Math.min(CHAR_ZOOM_CAP, Math.floor(Math.min((w2 - u.padW) / u.w, (h2 - u.padH) / u.h) * 4) / 4))
        refreshCharWindow()
    }
    // ---- accessories on the pictures ----
    // where an accessory is on the side being shown (the back is the front turned round, so its x runs the other way)
    function accRect(i, side) {
        const d = accDef[i]; if (!d.part) return null
        const W = PART_SIZES[d.part][0], w = ACC_W * d.scale, hh = ACC_H * d.scale
        return { x: side === 'front' ? d.x : W - d.x - w, y: d.y, w, h: hh }
    }
    const accShown = (i, side) => accDef[i].part && hasInk(accPicOf(i, side)) && (side === 'front' || accDef[i].both)
    // draws every accessory anchored on `part` as seen from `side`, the part's top left corner being at (ox, oy) on g
    function drawAccessories(g, side, part, ox, oy, over) {          // over: true = only the ones over the hair, false = only the ones under it, left out = all
        for (let i = 0; i < ACC_N; i++) {
            if (accDef[i].part !== part || !accShown(i, side) || (over !== undefined && !!accDef[i].over !== over)) continue
            const r = accRect(i, side)
            g.drawImage(accPicOf(i, side), ox + r.x, oy + r.y, r.w, r.h)
        }
    }
    // a small picture of the other side, put together, in the bottom right corner of the body area (click it to switch sides).
    // Exactly as wide as the figure (arm to arm) and as tall as it is: nothing more.
    function drawPeek() {
        if (!charStage) return
        if (!charPeek || !charPeek.wrap.isConnected) {
            const c = h('canvas', '', { width: BODY_W, height: BODY_H }), label = h('span')
            const wrap = h('div', 'charpeek', { title: 'the other side: click to draw on it' }, [label, c])
            wrap.addEventListener('click', () => { charSide = charSide === 'front' ? 'back' : 'front'; refreshCharWindow() })
            charStage.appendChild(wrap)
            charPeek = { wrap, c, label }
        }
        const other = charSide === 'front' ? 'back' : 'front'
        const bl = CHAR_LAYOUT[other], ho = hairOff()
        const at = {}; for (const p in bl) if (p !== 'hair') at[p] = [bl[p][0] - BODY_X0, bl[p][1] - HEAD_Y0]
        const hx = at.head[0] - ho[0], hy = at.head[1] - ho[1]                   // where the hair picture goes
        let x0 = Math.min(0, hx), y0 = Math.min(0, hy), x1 = Math.max(BODY_W, hx + hairW()), y1 = Math.max(BODY_H, hy + hairH())
        for (let i = 0; i < ACC_N; i++) if (accShown(i, other)) {          // (an accessory hanging off the figure widens the picture)
            const r = accRect(i, other), o = at[accDef[i].part]
            x0 = Math.min(x0, o[0] + r.x); y0 = Math.min(y0, o[1] + r.y); x1 = Math.max(x1, o[0] + r.x + r.w); y1 = Math.max(y1, o[1] + r.y + r.h)
        }
        const pw = Math.ceil(x1 - x0), ph = Math.ceil(y1 - y0)
        charPeek.c.width = pw; charPeek.c.height = ph
        const g = charPeek.c.getContext('2d')
        g.imageSmoothingEnabled = false
        g.clearRect(0, 0, pw, ph)
        for (const p of ['legR', 'legL', 'torso', 'armR', 'armL', 'head']) { g.drawImage(charCanvas[other][p], at[p][0] - x0, at[p][1] - y0); drawAccessories(g, other, p, at[p][0] - x0, at[p][1] - y0, p === 'head' || p === 'torso' ? false : undefined) }
        g.drawImage(charCanvas[other].hair, hx - x0, hy - y0)
        for (const p of ['torso', 'head']) drawAccessories(g, other, p, at[p][0] - x0, at[p][1] - y0, true)          // (the ones that go over the hair)
        const s = Math.max(0.5, charZoom / 4)
        charPeek.c.style.width = Math.round(pw * s) + 'px'; charPeek.c.style.height = Math.round(ph * s) + 'px'
        charPeek.label.textContent = other + (other === 'back' && mirrorBack ? ' (mirrored)' : '')
        // bottom right of the body area (there is room there: right of the legs, under the left arm)
        const z = charZoom, bodyRight = PAD.l + BODY_W * z, bodyBottom = PAD.t + BODY_H * z
        const pw2 = charPeek.wrap.offsetWidth, ph2 = charPeek.wrap.offsetHeight
        // (always fully inside the stage: moved up / left when the body area reaches past the window's edge)
        const left = Math.max(2, Math.min(bodyRight - pw2, charStage.clientWidth - pw2 - 4)), top = Math.max(2, Math.min(bodyBottom - ph2 - 6, charStage.clientHeight - ph2 - 6))
        charPeek.wrap.style.left = Math.round(left) + 'px'; charPeek.wrap.style.top = Math.round(top) + 'px'
        charPeek.wrap.style.right = charPeek.wrap.style.bottom = 'auto'
    }
    // the head's ink box (where the drawing is, in the head's picture): the hair hangs from the middle of this, so the guides use it too
    function headInk() {
        const c = charCanvas[charSide].head, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
        return x1 < 0 ? { x0: 0, y0: 0, x1: c.width - 1, y1: c.height - 1 } : { x0, y0, x1, y1 }
    }
    // in the hair box: a faint copy of the head, and guides that follow the head and the box as they change (centre line, middle of the head, neck)
    function drawHairGuides(entry, z, k, view) {
        const box = entry.box, ho = hairOff(), hb = headInk(), K = z * k
        if (!entry.ghost) {
            entry.ghost = h('canvas', 'hairghost', { width: PART_SIZES.head[0], height: PART_SIZES.head[1] })
            entry.gv = h('i', 'hguide hv'); entry.gh = h('i', 'hguide hh'); entry.gn = h('i', 'hguide hn'); entry.gc = h('i', 'hguide hc')
            box.append(entry.gv, entry.gh, entry.gn, entry.gc)
        }
        if (entry.ghost.parentNode !== box) box.insertBefore(entry.ghost, box.firstChild)
        else if (box.firstChild !== entry.ghost) box.insertBefore(entry.ghost, box.firstChild)
        const g = entry.ghost.getContext('2d')
        g.clearRect(0, 0, entry.ghost.width, entry.ghost.height); g.drawImage(charCanvas[charSide].head, 0, 0)
        const gs = entry.ghost.style
        gs.display = ghostOn ? '' : 'none'
        gs.left = view.x + ho[0] * K + 'px'; gs.top = view.y + ho[1] * K + 'px'; gs.width = PART_SIZES.head[0] * K + 'px'; gs.height = PART_SIZES.head[1] * K + 'px'
        const cx = view.x + (ho[0] + (hb.x0 + hb.x1 + 1) / 2) * K, cy = view.y + (ho[1] + (hb.y0 + hb.y1 + 1) / 2) * K, ny = view.y + (ho[1] + hb.y1 + 1) * K
        const W = hairW() * K, H = hairH() * K
        Object.assign(entry.gv.style, { left: cx - 1 + 'px', top: view.y + 'px', width: '2px', height: H + 'px' })           // centre line of the head
        Object.assign(entry.gh.style, { left: view.x + 'px', top: cy - 1 + 'px', width: W + 'px', height: '2px' })            // middle of the head (where the hair starts to swing)
        Object.assign(entry.gn.style, { left: view.x + 'px', top: ny - 1 + 'px', width: W + 'px', height: '0px' })            // neck (where the head ends)
        Object.assign(entry.gc.style, { left: cx - 5 + 'px', top: cy - 5 + 'px' })                                           // the head's centre
        for (const el of [entry.gv, entry.gh, entry.gn, entry.gc]) if (el.parentNode !== box) box.appendChild(el)
    }
    // drawing on a picture asks for a refresh on every mouse move; they are put together into one per frame
    let refreshQueued = false
    function refreshCharWindow() {
        if (refreshQueued) return
        refreshQueued = true
        requestAnimationFrame(() => { refreshQueued = false; refreshCharWindowNow() })
    }
    function refreshCharWindowNow() {
        if (!charStage || !charSideBtns || !windows.character) { refreshHairWindow(); if (accRefresh) accRefresh(); return }
        drawPeek()
        charSideBtns.front.classList.toggle('on', charSide === 'front'); charSideBtns.back.classList.toggle('on', charSide === 'back')
        charTip.style.display = charExtra.style.display = charSide === 'back' ? '' : 'none'
        refreshHairWindow()
        const z = charZoom, layout = charLayoutFor(charSide)
        for (const p of PARTS) {
            const entry = charBoxes[p]
            if (!entry || p === 'hair') continue
            const [w, hh] = sizeOfPart(p), [x, y] = layout[p]
            const c = charCanvas[charSide][p]
            const left = PAD.l + x * z, top = PAD.t + y * z
            entry.box.style.left = left + 'px'; entry.box.style.top = top + 'px'
            entry.box.style.width = w * z + 'px'; entry.box.style.height = hh * z + 'px'
            const view = viewOf(p), k = view.k
            view.x = Math.min(0, Math.max(view.x, w * z * (1 - k))); view.y = Math.min(0, Math.max(view.y, hh * z * (1 - k)))      // (never show empty space beside the picture)
            entry.box.style.setProperty('--z', z * k + 'px')
            entry.box.classList.toggle('zoomed', k > 1.001)
            entry.box.style.backgroundPosition = k > 1.001 ? `${view.x}px ${view.y}px, ${view.x}px ${view.y}px` : ''
            entry.box.querySelector('.zoombadge').textContent = '\u00D7' + (Math.round(k * 10) / 10)
            if (c.parentNode !== entry.box) { entry.box.querySelectorAll('canvas.part').forEach((n) => n.remove()); c.className = 'part'; entry.box.insertBefore(c, entry.box.firstChild) }
            if (k > 1.001) { c.style.width = w * z * k + 'px'; c.style.height = hh * z * k + 'px'; c.style.left = view.x + 'px'; c.style.top = view.y + 'px' }
            else { c.style.width = c.style.height = c.style.left = c.style.top = '' }
            if (entry.overlay) {
                const o = entry.overlay, g = o.getContext('2d')
                if (o.width !== hairW() || o.height !== hairH()) { o.width = hairW(); o.height = hairH() }
                g.clearRect(0, 0, o.width, o.height); g.drawImage(charCanvas[charSide].hair, 0, 0)
                o.style.left = view.x - hairOff()[0] * z * k + 'px'; o.style.top = view.y - hairOff()[1] * z * k + 'px'
                o.style.width = hairW() * z * k + 'px'; o.style.height = hairH() * z * k + 'px'
                if (o.parentNode !== entry.box) entry.box.appendChild(o)
            }
            if (ACC_PARTS.includes(p)) {         // the accessories anchored here (they may hang over the edge: a hat above the head); those under the hair go on a layer below it
                const M = ACC_M
                const layer = (key, cls, over) => {
                    if (!entry[key]) { entry[key] = h('canvas', cls) }
                    const o = entry[key], g = o.getContext('2d')
                    if (o.width !== w + 2 * M || o.height !== hh + 2 * M) { o.width = w + 2 * M; o.height = hh + 2 * M }
                    g.clearRect(0, 0, o.width, o.height); g.imageSmoothingEnabled = false; drawAccessories(g, charSide, p, M, M, over)
                    o.style.left = view.x - M * z * k + 'px'; o.style.top = view.y - M * z * k + 'px'; o.style.width = (w + 2 * M) * z * k + 'px'; o.style.height = (hh + 2 * M) * z * k + 'px'
                    if (o.parentNode !== entry.box) entry.box.appendChild(o)
                }
                if (p === 'head') { layer('acc', 'accover', true); layer('accUnder', 'accunder', false) } else layer('acc', 'accover', undefined)
            }
        }
        if (accRefresh) accRefresh()
    }
    function positionHairHandles(x, y, w, hh) {
        const set = (el, l, t, ww, hhh) => { if (el) { el.style.left = l + 'px'; el.style.top = t + 'px'; el.style.width = ww + 'px'; el.style.height = hhh + 'px' } }
        const g = 3, th = 9
        set(hairHandles.left, x - th - g - 2, y - 2, th, hh + 2)
        set(hairHandles.right, x + w + g - 2, y - 2, th, hh + 2)
        set(hairHandles.top, x - 2, y - th - g - 2, w + 2, th)
        set(hairHandles.bottom, x - 2, y + hh + g - 2, w + 2, th)
    }
    const histOf = (p) => (p === 'hair' ? hairHist : charHist)
    const charSnap = (side, p) => { const c = charCanvas[side][p]; return { side, p, data: c.getContext('2d').getImageData(0, 0, c.width, c.height), hb: hairKey(), edited: !!backEdited[p] } }
    function pushHist(H, entry) { H.undo.push(entry); H.redo.length = 0; if (H.undo.length > 300) H.undo.shift() }
    function pushCharUndo(side, p) { pushHist(histOf(p), charSnap(side, p)) }
    function pushCharUndoPart(p) { const H = histOf(p); pushHist(H, charSnap('front', p)); H.undo.push(charSnap('back', p)); H.undo.push({ group: 2 }) }       // (a stroke on the front also changes the mirrored back)
    function pushCharUndoAll() {                       // everything: the body parts go in the Character window's history, the hair in the Hair window's
        for (const side of ['front', 'back']) for (const p of PARTS) if (p !== 'hair') pushHist(charHist, charSnap(side, p))
        charHist.undo.push({ group: (PARTS.length - 1) * 2 })
        for (const side of ['front', 'back']) pushHist(hairHist, charSnap(side, 'hair'))
        hairHist.undo.push({ group: 2 })
    }
    // takes the newest step off `from`, puts the picture back as it was and keeps what it looked like in `to` (so undo and redo are the same thing the other way round)
    function stepChar(from, to) {
        let u = from.pop()
        if (!u) return
        let n = 1, group = false
        if (u.group) { n = u.group; group = true; u = from.pop() }
        const inv = []
        for (let i = 0; i < n && u; i++) {
            if (!(u.p === 'hair' && u.hb !== hairKey())) {      // (hair from before the box was resized is skipped)
                inv.push(charSnap(u.side, u.p))
                charCanvas[u.side][u.p].getContext('2d').putImageData(u.data, 0, 0)
            }
            backEdited[u.p] = u.edited
            if (i < n - 1) u = from.pop()
        }
        for (const e of inv) to.push(e)
        if (group && inv.length) to.push({ group: inv.length })
        refreshCharWindow()
    }
    // accessories: a step remembers the whole slot (front, back and where / how it is pinned)
    const accSnap = (i) => ({ i, front: accCanvas[i].getContext('2d').getImageData(0, 0, ACC_W, ACC_H), back: accBack[i].getContext('2d').getImageData(0, 0, ACC_W, ACC_H), def: { ...accDef[i] } })
    function accPushUndo(i) { pushHist(accHist, accSnap(i)) }
    function accStep(from, to) {
        const u = from.pop()
        if (!u) return
        to.push(accSnap(u.i))
        accCanvas[u.i].getContext('2d').putImageData(u.front, 0, 0); accBack[u.i].getContext('2d').putImageData(u.back, 0, 0)
        accDef[u.i] = { ...u.def }
        refreshCharWindow()
    }
    // ---- the Accessories window: pick a slot, draw it (front and back, zoomable), then hold the anchor button and drag it over the body ----
    let accSide = 'front'
    const ACC_VIEW = 288                         // the drawing area, in pixels (twice what it was)
    function toggleAccWindow() {
        if (windows.accessory) { closeWindow('accessory'); return }
        const W = window.innerWidth, H = window.innerHeight
        const { win, body } = makeWindow('accessory', 'Accessories', 'accwin', () => ({ x: Math.max(10, W - 460), y: 10, w: 440, h: Math.min(640, H - 20) }),    // (the right side: out of the way of the Character window and of your character in the middle)
            { resize: [420, 560], onClose: () => closeWindow('accessory') })
        // tools (same pen, colour and size as the Character window)
        const tools = h('div', 'tools chartools')
        const tb = (label, title, fn) => { const b = h('button', 'tool', { type: 'button', title, text: label }); b.addEventListener('click', fn); tools.appendChild(b); return b }
        const pen = tb('', 'pen', () => { toolAcc.mode = 'pen'; syncTools() }); pen.appendChild(icon('pen'))
        const eraser = tb('', 'eraser', () => { toolAcc.mode = 'eraser'; syncTools() }); eraser.appendChild(icon('eraser'))
        const fill = tb('', 'fill', () => { toolAcc.mode = 'fill'; syncTools() }); fill.appendChild(icon('fill'))
        const size = tb('●', 'pen size', () => accPop('size'))
        const colour = tb('', 'colour', () => accPop('color')); const sw = h('span', 'sw'); colour.appendChild(sw)
        const pickBtn = tb('', 'colour picker: take the colour of anything on the screen (the windows or the 3D world)', () => pickColour(syncTools, toolAcc)); pickBtn.appendChild(icon('picker'))
        { const u = tb('\u21B6', 'undo (Ctrl+Z)', () => accStep(accHist.undo, accHist.redo)); u.style.fontSize = '17px'; const r = tb('\u21B7', 'redo (Ctrl+Y)', () => accStep(accHist.redo, accHist.undo)); r.style.fontSize = '17px' }
        const syncTools = () => {
            pen.classList.toggle('on', toolAcc.mode === 'pen'); eraser.classList.toggle('on', toolAcc.mode === 'eraser'); fill.classList.toggle('on', toolAcc.mode === 'fill')
            fill.style.setProperty('--fill', toolAcc.color); pickBtn.style.setProperty('--pick', toolAcc.color); sw.style.setProperty('--cur', toolAcc.color)
            size.style.fontSize = Math.round(7 + toolAcc.size * 1.4) + 'px'
        }
        let pop = null
        function accPop(kind) {
            const same = pop && pop.dataset.kind === kind
            if (pop) { pop.remove(); pop = null }
            if (same) return
            pop = h('div', 'pop'); pop.dataset.kind = kind
            if (kind === 'color') buildColorPicker(pop, syncTools, toolAcc)
            else {
                const range = h('input', '', { type: 'range', min: '1', max: '12', value: String(Math.min(12, toolAcc.size)) }), num = h('span', 'sizenum', { text: String(toolAcc.size) })
                range.addEventListener('input', () => { toolAcc.size = +range.value; num.textContent = range.value; syncTools(); penBus.dispatchEvent(new Event(toolAcc.evt)) })
                pop.append(h('label', '', {}, [document.createTextNode('Pen size (little pixels)'), num]), range)
            }
            win.appendChild(pop); requestAnimationFrame(() => growFor(pop))
        }
        win.addEventListener('pointerdown', (e) => { const path = e.composedPath(); if (pop && !path.includes(pop) && !path.includes(colour) && !path.includes(size)) { pop.remove(); pop = null } })
        penBus.addEventListener(toolAcc.evt, () => { if (win.isConnected) syncTools() })

        // slot, front / back, mirror
        const sel = h('select'); for (let i = 0; i < ACC_N; i++) sel.appendChild(h('option', '', { value: String(i), text: 'Accessory ' + (i + 1) }))
        sel.value = String(accSel)
        const info = h('span', 'chartip', { text: '' })
        const front = h('button', 'tab2', { type: 'button', text: 'Front' }), back = h('button', 'tab2', { type: 'button', text: 'Back' })
        front.addEventListener('click', () => { accSide = 'front'; paint() }); back.addEventListener('click', () => { accSide = 'back'; paint() })
        const mir = h('button', 'mirrortog', { type: 'button', title: 'on: whatever you draw on the front is mirrored onto the back as you draw it. off: draw the back yourself' }, [h('i'), document.createTextNode('mirror back')])
        const copyBack = h('button', 'copyback', { type: 'button', text: 'copy back', title: 'copy the front onto the back, mirrored' })
        const behind = h('input', '', { type: 'checkbox' })
        const lab = h('label', 'accrow'); lab.append(behind, document.createTextNode(' also seen from behind'))
        const overBox = h('input', '', { type: 'checkbox' })
        const labOver = h('label', 'accrow', { title: 'on: an accessory on the head or body is drawn over the hair. off: the hair covers it' }); labOver.append(overBox, document.createTextNode(' over the hair'))
        overBox.addEventListener('change', () => { accPushUndo(accSel); accDef[accSel].over = overBox.checked; refreshCharWindow() })
        // the drawing area: wheel zooms for precision, right / middle drag moves the picture
        const view = h('div', 'accview'), draw = h('canvas', 'accdraw', { width: ACC_W, height: ACC_H }), dg = draw.getContext('2d')
        view.appendChild(draw)
        const zoom = { k: 1, x: 0, y: 0 }
        const place = () => {
            const D = ACC_VIEW * zoom.k
            zoom.x = Math.min(0, Math.max(zoom.x, ACC_VIEW - D)); zoom.y = Math.min(0, Math.max(zoom.y, ACC_VIEW - D))
            draw.style.width = draw.style.height = D + 'px'; draw.style.left = zoom.x + 'px'; draw.style.top = zoom.y + 'px'
            badge.textContent = '×' + (Math.round(zoom.k * 10) / 10); badge.style.display = zoom.k > 1.001 ? '' : 'none'
        }
        const badge = h('span', 'zoombadge'); view.appendChild(badge)
        // the pen ring over the drawing (pen and eraser), as in the other drawing boxes
        const ringAt = (e) => {
            if (e.pointerType === 'touch' || toolAcc.mode === 'fill' || pan) { hideRing(); return }
            const r = draw.getBoundingClientRect()
            showRing(e.clientX, e.clientY, toolAcc.size * r.width / ACC_W)
        }
        view.addEventListener('pointermove', ringAt); view.addEventListener('pointerenter', ringAt); view.addEventListener('pointerleave', hideRing)
        view.addEventListener('wheel', (e) => {
            e.preventDefault(); e.stopPropagation()
            if (e.shiftKey) {                          // Shift + wheel: the pen size (plain wheel zooms)
                const d = wheelAmount(e)
                if (d) { toolAcc.size = Math.max(1, Math.min(12, toolAcc.size + (d < 0 ? 1 : -1))); penBus.dispatchEvent(new Event(toolAcc.evt)); ringAt(e) }
                return
            }
            const r = view.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top
            const k = Math.min(CHAR_ZOOM_MAX, Math.max(1, zoom.k * (e.deltaY < 0 ? 1.25 : 0.8))), u = (cx - zoom.x) / zoom.k, v = (cy - zoom.y) / zoom.k
            zoom.k = Math.abs(k - 1) < 0.06 ? 1 : k; zoom.x = cx - u * zoom.k; zoom.y = cy - v * zoom.k
            if (zoom.k === 1) { zoom.x = 0; zoom.y = 0 }
            place(); ringAt(e)
        }, { passive: false })
        view.addEventListener('contextmenu', (e) => e.preventDefault())
        wirePinch(view, { view: () => zoom, origin: () => { const r = view.getBoundingClientRect(); return { x: r.left, y: r.top } }, apply: () => place(), max: CHAR_ZOOM_MAX })
        const picOf = () => accPicOf(accSel, accSide)
        const paint = () => {
            dg.clearRect(0, 0, ACC_W, ACC_H); dg.drawImage(picOf(), 0, 0)
            const d = accDef[accSel]
            front.classList.toggle('on', accSide === 'front'); back.classList.toggle('on', accSide === 'back')
            mir.classList.toggle('on', d.mirror); behind.checked = d.both; overBox.checked = d.over
            info.textContent = (d.part ? 'on: ' + ({ head: 'head', torso: 'body', armR: 'right arm', armL: 'left arm', legR: 'right leg', legL: 'left leg' }[d.part]) : 'not pinned yet') + (d.scale !== 1 ? '  ·  size ×' + d.scale : '')
        }
        accRefresh = () => { if (win.isConnected) paint() }
        sel.addEventListener('change', () => { accSel = +sel.value; paint() })
        behind.addEventListener('change', () => { accPushUndo(accSel); accDef[accSel].both = behind.checked; refreshCharWindow() })
        mir.addEventListener('click', () => { accPushUndo(accSel); accDef[accSel].mirror = !accDef[accSel].mirror; if (accDef[accSel].mirror) accMirrorFront(accSel); refreshCharWindow() })
        copyBack.addEventListener('click', () => { accPushUndo(accSel); accMirrorFront(accSel); refreshCharWindow() })
        // drawing
        let down = false, last = null, pan = null
        const pt = (e) => { const r = draw.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) * ACC_W / r.width), Math.floor((e.clientY - r.top) * ACC_H / r.height)] }
        const changed = () => { if (accSide === 'front' && accDef[accSel].mirror) accMirrorFront(accSel); refreshCharWindow() }
        view.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) { e.preventDefault(); view.setPointerCapture(e.pointerId); pan = { x: e.clientX, y: e.clientY, vx: zoom.x, vy: zoom.y }; return }
            if (e.button !== 0 && e.pointerType === 'mouse') return
            e.preventDefault(); view.setPointerCapture(e.pointerId)
            const c = picOf(), g = c.getContext('2d'), q = pt(e)
            accPushUndo(accSel)
            if (accSide === 'back' && accDef[accSel].mirror) accDef[accSel].mirror = false         // drawing on the back makes it your own
            if (toolAcc.mode === 'fill') { floodFillOn(g, ACC_W, ACC_H, q[0], q[1], toolAcc.color); changed(); return }
            down = true; last = q
            g.globalCompositeOperation = toolAcc.mode === 'eraser' ? 'destination-out' : 'source-over'; g.fillStyle = toolAcc.color
            stamp(g, q[0], q[1], toolAcc.size); changed()
        })
        view.addEventListener('pointermove', (e) => {
            if (pan) { zoom.x = pan.vx + e.clientX - pan.x; zoom.y = pan.vy + e.clientY - pan.y; place(); return }
            if (!down) return
            const g = picOf().getContext('2d'), q = pt(e); stampLine(g, last[0], last[1], q[0], q[1], toolAcc.size); last = q; changed()
        })
        const up = () => { pan = null; if (!down) return; down = false; picOf().getContext('2d').globalCompositeOperation = 'source-over' }
        view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up)

        // anchoring: hold the button, drag a projection over the body, scroll the wheel to make it bigger or smaller, let go over the part it belongs on
        const anchor = h('button', 'anchorbtn', { type: 'button', text: 'hold + drag onto body', title: 'press and hold, drag the projection over the part it belongs on (mouse wheel: bigger / smaller), let go' })
        const unpin = h('button', 'btn', { type: 'button', text: 'unpin' }), clear = h('button', 'btn', { type: 'button', text: 'clear' })
        unpin.addEventListener('click', () => { accPushUndo(accSel); accDef[accSel].part = null; refreshCharWindow() })
        clear.addEventListener('click', () => { accPushUndo(accSel); for (const c of [accCanvas[accSel], accBack[accSel]]) c.getContext('2d').clearRect(0, 0, ACC_W, ACC_H); refreshCharWindow() })
        anchor.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return
            e.preventDefault()
            if (!windows.character) { info.textContent = 'open the Character window first'; return }
            if (accEmpty(accSel)) { info.textContent = 'draw something first'; return }
            anchor.setPointerCapture(e.pointerId)
            const i = accSel, d0 = accDef[i], side = charSide
            let scale = d0.scale
            const ghost = h('canvas', 'accghost', { width: ACC_W, height: ACC_H })
            ghost.getContext('2d').drawImage(accPicOf(i, side), 0, 0)
            const sizeGhost = () => { ghost.style.width = ACC_W * scale * charZoom + 'px'; ghost.style.height = ACC_H * scale * charZoom + 'px' }
            sizeGhost(); shadow.appendChild(ghost)
            let target = null, mx = e.clientX, my = e.clientY
            const find = () => {
                for (const q of ACC_PARTS) {
                    const en = charBoxes[q]; if (!en) continue
                    const r = en.box.getBoundingClientRect()
                    if (mx >= r.left - 14 && mx <= r.right + 14 && my >= r.top - 14 && my <= r.bottom + 14) return q
                }
                return null
            }
            const upd = () => {
                ghost.style.left = mx - parseFloat(ghost.style.width) / 2 + 'px'; ghost.style.top = my - parseFloat(ghost.style.height) / 2 + 'px'
                const t = find()
                if (t !== target) { if (target && charBoxes[target]) charBoxes[target].box.classList.remove('accdrop'); target = t; if (t) charBoxes[t].box.classList.add('accdrop') }
            }
            const mv = (e2) => { mx = e2.clientX; my = e2.clientY; upd() }
            // the wheel makes it bigger / smaller, and nothing else (no zooming of the boxes under it, no camera) while the button is held
            const wheel = (e2) => {
                e2.preventDefault(); e2.stopPropagation(); e2.stopImmediatePropagation()
                scale = Math.max(ACC_SMIN, Math.min(ACC_SMAX, scale + (e2.deltaY < 0 ? 0.25 : -0.25)))
                sizeGhost(); upd()
            }
            window.addEventListener('wheel', wheel, { capture: true, passive: false })
            upd()
            const end = (ok) => {
                window.removeEventListener('wheel', wheel, true)
                anchor.removeEventListener('pointermove', mv); anchor.removeEventListener('pointerup', onUp); anchor.removeEventListener('pointercancel', onCancel)
                ghost.remove()
                if (target && charBoxes[target]) charBoxes[target].box.classList.remove('accdrop')
                if (ok && target) {
                    accPushUndo(i)
                    const en = charBoxes[target], r = en.box.getBoundingClientRect(), v = viewOf(target), K = charZoom * v.k
                    const u = (mx - r.left - 2 - v.x) / K, w = (my - r.top - 2 - v.y) / K          // where on the part's picture (as shown) the pointer is
                    const PW = PART_SIZES[target][0], PH = PART_SIZES[target][1], aw = ACC_W * scale, ah = ACC_H * scale
                    let ax = Math.round(u - aw / 2), ay = Math.round(w - ah / 2)
                    if (side === 'back') ax = PW - ax - aw                  // (kept as seen from the front)
                    accDef[i] = { ...accDef[i], scale, part: target, x: Math.round(Math.max(-aw + 4, Math.min(PW - 4, ax))), y: Math.round(Math.max(-ah + 4, Math.min(PH - 4, ay))) }
                    refreshCharWindow()
                } else if (ok) { accDef[i].scale = scale; refreshCharWindow() }
            }
            const onUp = () => end(true), onCancel = () => end(false)
            anchor.addEventListener('pointermove', mv); anchor.addEventListener('pointerup', onUp); anchor.addEventListener('pointercancel', onCancel)
        })

        // save / load this accessory as a file
        const noteEl = h('span', 'charnote')
        const note = (t, good) => { noteEl.textContent = t; noteEl.style.color = good ? '#1a8a3a' : '#d01020'; clearTimeout(note.t); note.t = setTimeout(() => { noteEl.textContent = '' }, 3000) }
        const saveFile = h('button', 'btn', { type: 'button', text: 'Save file', title: 'download this accessory to keep or share' })
        const loadFile = h('button', 'btn', { type: 'button', text: 'Load file', title: 'open an accessory file into this slot' })
        saveFile.addEventListener('click', async () => {
            if (accEmpty(accSel)) return note('Nothing drawn in this slot yet.')
            const chosen = await askName('Name this accessory file', 'accessory')
            if (chosen === null) return
            const blob = new Blob([JSON.stringify({ kind: 'glasshead-accessory', version: 1, ...packAcc(accSel) })], { type: 'application/json' })
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileSafe(chosen, 'accessory') + '.accessory.json'
            document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
        })
        loadFile.addEventListener('click', () => {
            const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json'
            input.addEventListener('change', async () => {
                const f = input.files && input.files[0]
                if (!f || f.size > 60000) return note('That file is too big to be an accessory.')
                try {
                    const data = JSON.parse(await f.text())
                    if (!data || data.kind !== 'glasshead-accessory') throw new Error('not an accessory')
                    for (const u of [data.img, data.imgBack]) if (u && !SAFE_DRAWING.test(u)) throw new Error('bad picture')
                    accPushUndo(accSel)
                    await loadAcc(accSel, data)
                    refreshCharWindow(); note('Loaded into accessory ' + (accSel + 1) + '. Save the character to keep it.', true)
                } catch (e) { note('That is not an accessory file.') }
            })
            input.click()
        })
        const row1 = h('div', 'charhead', {}, [sel, info])
        const row2 = h('div', 'charhead', {}, [front, back, h('span', 'mirrorgroup', {}, [copyBack, mir])])
        const row3 = h('div', 'charhead', {}, [lab, labOver])
        // size buttons (for a touch screen, where there is no wheel to turn while holding the anchor)
        const sizeStep = (dir) => { const d = accDef[accSel]; const n = Math.max(0.5, Math.min(2.5, Math.round((d.scale + dir * 0.25) * 4) / 4)); if (n === d.scale) return; accPushUndo(accSel); d.scale = n; refreshCharWindow(); paint() }
        const smaller = h('button', 'btn', { type: 'button', text: '\u2212', title: 'make it smaller on the body' }), bigger = h('button', 'btn', { type: 'button', text: '+', title: 'make it bigger on the body' })
        smaller.addEventListener('click', () => sizeStep(-1)); bigger.addEventListener('click', () => sizeStep(1))
        const row4 = h('div', 'accrow', {}, [anchor, smaller, bigger, unpin, clear])
        const foot = h('div', 'charfoot', {}, [noteEl, loadFile, saveFile])
        body.append(tools, h('div', 'charmain', {}, [row1, row2, view, row3, row4, foot]))
        syncTools(); place(); paint()
    }
    function wireCharBox(p, box) {
        const T = () => (p === 'hair' ? toolHair : toolChar)
        let down = false, last = null
        const point = (e) => { const c = charCanvas[charSide][p], r = c.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) * c.width / r.width), Math.floor((e.clientY - r.top) * c.height / r.height)] }
        const changed = () => {
            if (charSide === 'front' && mirrorBack) mirrorPart(p)          // the back follows the front (mirror on)
            refreshCharWindow()
        }
        // the pen ring over the drawing (pen and eraser)
        const ringAtChar = (e) => {
            if (e.pointerType === 'touch' || T().mode === 'fill') { hideRing(); return }
            const c = charCanvas[charSide][p], r = c.getBoundingClientRect()
            showRing(e.clientX, e.clientY, T().size * r.width / c.width)
        }
        box.addEventListener('pointermove', ringAtChar); box.addEventListener('pointerenter', ringAtChar); box.addEventListener('pointerleave', hideRing)
        // mouse wheel: zoom in / out around the pointer; right or middle button drag: move the picture about
        box.addEventListener('wheel', (e) => {
            e.preventDefault()
            if (e.shiftKey) {                          // Shift + wheel: the pen size (plain wheel zooms)
                const d = wheelAmount(e)
                if (d) { T().size = Math.max(1, Math.min(12, T().size + (d < 0 ? 1 : -1))); penBus.dispatchEvent(new Event(T().evt)); ringAtChar(e) }
                return
            }
            const view = viewOf(p), r = box.getBoundingClientRect(), z = charZoom
            const cx = e.clientX - r.left - 2, cy = e.clientY - r.top - 2                  // (2 = the border)
            const k = Math.min(CHAR_ZOOM_MAX, Math.max(CHAR_ZOOM_MIN, view.k * (e.deltaY < 0 ? 1.25 : 0.8)))
            const u = (cx - view.x) / view.k, v = (cy - view.y) / view.k                   // the spot under the pointer stays under the pointer
            view.x = cx - u * k; view.y = cy - v * k; view.k = Math.abs(k - 1) < 0.06 ? 1 : k
            if (view.k === 1) { view.x = 0; view.y = 0 }
            refreshCharWindow()
        }, { passive: false })
        box.addEventListener('contextmenu', (e) => e.preventDefault())
        wirePinch(box, { view: () => viewOf(p), origin: () => { const r = box.getBoundingClientRect(); return { x: r.left + 2, y: r.top + 2 } }, apply: () => refreshCharWindow(), min: CHAR_ZOOM_MIN, max: CHAR_ZOOM_MAX })
        let pan = null
        box.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
                e.preventDefault(); box.setPointerCapture(e.pointerId)
                const view = viewOf(p); pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }
            }
        })
        box.addEventListener('pointermove', (e) => { if (!pan) return; const view = viewOf(p); view.x = pan.vx + e.clientX - pan.x; view.y = pan.vy + e.clientY - pan.y; refreshCharWindow() })
        const endPan = () => { pan = null }
        box.addEventListener('pointerup', endPan); box.addEventListener('pointercancel', endPan)
        box.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return
            e.preventDefault()
            box.setPointerCapture(e.pointerId)
            const c = charCanvas[charSide][p], g = c.getContext('2d'), q = point(e)
            if (charSide === 'front' && mirrorBack) pushCharUndoPart(p)          // (the back part is mirrored from the front as you draw, so undo restores both)
            else pushCharUndo(charSide, p)
            if (charSide === 'back' && mirrorBack) setMirror(false, 'Mirror is off: the back is your own now.')
            if (T().mode === 'fill') { floodFillOn(g, c.width, c.height, q[0], q[1], T().color); changed(); return }
            down = true; last = q
            g.globalCompositeOperation = T().mode === 'eraser' ? 'destination-out' : 'source-over'
            g.fillStyle = T().color
            stamp(g, q[0], q[1], T().size); changed()
        })
        box.addEventListener('pointermove', (e) => {
            if (!down) return
            const c = charCanvas[charSide][p], g = c.getContext('2d'), q = point(e)
            stampLine(g, last[0], last[1], q[0], q[1], T().size); last = q; changed()
        })
        const up = () => { if (!down) return; down = false; charCanvas[charSide][p].getContext('2d').globalCompositeOperation = 'source-over' }
        box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up)
    }
    window.addEventListener('pointerdown', (e) => { { const path = e.composedPath(); charFocused = windows.character && path.includes(windows.character) ? 'character' : windows.hair && path.includes(windows.hair) ? 'hair' : windows.accessory && path.includes(windows.accessory) ? 'accessory' : '' } }, true)
    window.addEventListener('keydown', (e) => {
        if (!charFocused || document.pointerLockElement) return
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return
        const k = e.key.toLowerCase()
        const redo = k === 'y' || (k === 'z' && e.shiftKey)
        if (k !== 'z' && k !== 'y') return
        const t0 = e.composedPath()[0]
        if (t0 && /^(INPUT|TEXTAREA)$/.test(t0.tagName)) return
        e.preventDefault(); e.stopPropagation()
        if (charFocused === 'accessory') redo ? accStep(accHist.redo, accHist.undo) : accStep(accHist.undo, accHist.redo)
        else { const H = charFocused === 'hair' ? hairHist : charHist; redo ? stepChar(H.redo, H.undo) : stepChar(H.undo, H.redo) }
    }, true)

    // keys: only while the message window is the one you last clicked (and not while walking around with the mouse captured)
    const onPointer = (e) => { focused = !!(windows.compose && e.composedPath().includes(windows.compose)) }
    window.addEventListener('pointerdown', onPointer, true)
    function onKey(e) {
        if (!focused || !me || !windows.compose || document.pointerLockElement) return
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
            const t0 = e.composedPath()[0]
            if (t0 && /^(INPUT|TEXTAREA)$/.test(t0.tagName)) return
            e.preventDefault(); e.stopPropagation()
            if (e.key === 'y' || e.key === 'Y' || e.shiftKey) doRedo(); else doUndo()
            return
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const t = e.composedPath()[0]
        if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
        if (e.key === 'Enter' && e.shiftKey) { typeChar('\n') }
        else if (e.key === 'Enter') sendAndMaybeWalk()
        else if (e.key === 'Backspace') backspace()
        else if (e.key === 'Escape') { current = null; render() }
        else if (e.key.length === 1) typeChar(e.key)
        else return
        e.preventDefault(); e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)

    function destroy() {
        alive = false
        clearInterval(caretTimer)
        window.removeEventListener('keydown', onKey, true)
        window.removeEventListener('pointerdown', onPointer, true)
        window.removeEventListener('resize', onResize)
        try { ws && ws.close() } catch (e) {}
        host.remove()
    }

    // =================== 5. ADMIN ===================
    // Ctrl+Shift+` opens it. Log in with the admin password (server/data/admin-token.txt, the ADMIN_TOKEN you gave Cloudflare).
    // IP addresses stay locked on the server: they only show here after you load your private key (server/data/log-private.pem).
    // The key is read in this page only, kept in memory, and never sent anywhere.
    let privKey = null, adminNoteEl = null, logParts = null, logBusy = false
    const ipCache = new Map()
    const looksPlain = (v) => typeof v === 'string' && v.length <= 45 && /^[0-9a-f:.]+$/i.test(v) && /[.:]/.test(v)
    async function ipText(v) {
        if (!v) return '-'
        if (looksPlain(v) || v === 'unknown') return v
        if (!privKey) return 'locked'
        if (ipCache.has(v)) return ipCache.get(v)
        let out = '(cannot unlock)'
        try {
            const bytes = Uint8Array.from(atob(v), (c) => c.charCodeAt(0))
            out = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privKey, bytes))
        } catch (e) {}
        ipCache.set(v, out)
        return out
    }
    async function loadKeyFile(file) {
        const pem = await file.text()
        if (!/BEGIN PRIVATE KEY/.test(pem)) throw new Error('not a private key (log-private.pem)')
        const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
        const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        privKey = await crypto.subtle.importKey('pkcs8', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
        ipCache.clear()
    }
    let lastNote = null           // (kept so a refresh of the window doesn't wipe it)
    function adminNote(text, good) {
        lastNote = { text, good, until: Date.now() + 5000 }
        if (!adminNoteEl) { if (!good) showError(text); return }
        adminNoteEl.textContent = text
        adminNoteEl.style.color = good ? '#1a8a3a' : '#d01020'
        clearTimeout(adminNote.t); adminNote.t = setTimeout(() => { if (adminNoteEl) adminNoteEl.textContent = '' }, 5000)
    }
    function openAdmin() {
        if (!me || banned) return
        if (windows.admin) { closeWindow('admin'); adminNoteEl = null; return }
        makeWindow('admin', 'Admin', 'adminwin', () => ({ x: Math.max(10, Math.round(window.innerWidth / 2 - 280)), y: 50, w: Math.min(560, window.innerWidth - 20), h: Math.min(600, window.innerHeight - 70) }),
            { resize: [340, 200], onClose: () => { closeWindow('admin'); adminNoteEl = null } })
        renderAdmin()
        if (isAdmin) send({ t: 'a-state' })
    }
    const ab = (text, fn, cls = '') => { const b = h('button', 'ab ' + cls, { type: 'button', text }); b.addEventListener('click', fn); return b }
    // a button that has to be clicked twice (for bans)
    const sureButton = (text, fn) => {
        const b = ab(text, () => {
            if (b.classList.contains('sure')) { clearTimeout(b.t); fn(); return }
            b.classList.add('sure'); b.textContent = 'Sure? ' + text
            b.t = setTimeout(() => { b.classList.remove('sure'); b.textContent = text }, 3000)
        }, 'red')
        return b
    }
    const nameCell = (p) => {
        const span = h('span', 'nm', {}, [h('span', p.admin ? 'adm' : '', { text: p.name || '(no name)' })])
        if (p.mute) { const ic = h('span', 'muteic', { title: 'muted ' + muteText(p.mute) }); ic.appendChild(icon('mute')); span.appendChild(ic) }
        return span
    }
    const ipCell = (v) => { const td = h('td', 'ip', { text: '...' }); ipText(v).then((t) => { td.textContent = t; if (t === 'locked') td.title = 'load your private key below to see addresses' }); return td }
    const dateText = (at) => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    function renderAdmin() {
        const win = windows.admin
        if (!win) return
        const body = win.querySelector('.body')
        const keepScroll = body.scrollTop
        body.textContent = ''
        adminNoteEl = h('span', 'anote')
        if (!isAdmin) {
            const pass = h('input', '', { type: 'password', placeholder: 'admin password', autocomplete: 'current-password', spellcheck: false })
            const go = () => { if (!pass.value) return; adminPass = pass.value; send({ t: 'admin', pass: pass.value }); pass.value = ''; adminNote('Checking...', true) }
            pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') go() })
            body.append(h('h4', '', { text: 'Log in as the admin' }), h('div', 'row2', {}, [pass, ab('Log in', go)]),
                h('span', 'small', { text: 'The password is in server/data/admin-token.txt on your computer. 5 wrong tries locks this address out for 15 minutes.' }), adminNoteEl)
            setTimeout(() => pass.focus(), 30)
            return
        }
        const st = aState || { online: [], bans: [], mutes: [] }
        // --- people here now ---
        body.appendChild(h('h4', '', {}, [document.createTextNode('People here now (' + st.online.length + ')'), ab('refresh', () => send({ t: 'a-state' })), ab('log out', () => send({ t: 'a-logout' }))]))
        const people = h('table')
        people.appendChild(h('tr', '', {}, ['Name', 'Room', 'IP', 'Mute', ''].map((t) => h('th', '', { text: t }))))
        for (const p of st.online) {
            const you = p.name === me.name
            const muteTd = h('td')
            if (you) muteTd.appendChild(h('span', 'small', { text: 'you' }))
            else if (p.mute) muteTd.append(ab('Unmute', () => send({ t: 'a-unmute', key: p.key })), h('span', 'small', { text: ' ' + muteText(p.mute).replace('until an admin unmutes them', 'until you unmute') }))
            else {
                const sel = h('select')
                for (const [label, v] of [['5 min', 5], ['15 min', 15], ['1 hour', 60], ['1 day', 1440], ['1 week', 10080], ['until unmuted', '']]) sel.appendChild(h('option', '', { text: label, value: String(v) }))
                sel.value = '15'
                muteTd.append(sel, document.createTextNode(' '), ab('Mute', () => send({ t: 'a-mute', name: p.name, minutes: sel.value ? Number(sel.value) : null })))
            }
            people.appendChild(h('tr', '', {}, [h('td', '', {}, [nameCell(p)]), h('td', '', { text: p.room || 'lobby' }), ipCell(p.ip), muteTd, h('td', '', {}, you ? [] : [sureButton('Ban', () => send({ t: 'a-ban', name: p.name }))])]))
        }
        body.appendChild(people)
        // --- ban by name or address ---
        const who = h('input', '', { type: 'text', placeholder: 'name or IP address', spellcheck: false })
        const doBan = () => { const v = who.value.trim(); if (!v) return; send(looksPlain(v) ? { t: 'a-ban', ip: v } : { t: 'a-ban', name: v }); who.value = '' }
        body.append(h('h4', '', { text: 'Ban somebody who is not here (by name or IP address)' }), h('div', 'row2', {}, [who, sureButton('Ban', doBan)]))
        // --- free a name (somebody is locked out of their own name) ---
        const freeName = h('input', '', { type: 'text', placeholder: 'name to free', spellcheck: false })
        body.append(h('h4', '', { text: 'Free a name (for somebody who is locked out of it)' }), h('div', 'row2', {}, [freeName, sureButton('Free name', () => { const v = freeName.value.trim(); if (!v) return; send({ t: 'a-release', name: v }); freeName.value = '' })]),
            h('div', 'small', { text: 'The name belongs to nobody afterwards: its owner (or anybody) can type it in again.' }))
        // --- banned ---
        body.appendChild(h('h4', '', { text: 'Banned (' + st.bans.length + ')' }))
        if (!st.bans.length) body.appendChild(h('div', 'empty', { text: 'nobody' }))
        else {
            const t = h('table'); t.appendChild(h('tr', '', {}, ['Name', 'IP', 'When', 'By', ''].map((x) => h('th', '', { text: x }))))
            for (const b of st.bans) t.appendChild(h('tr', '', {}, [h('td', '', { text: b.name || '(unknown)' }), ipCell(b.ip), h('td', '', { text: dateText(b.at) }), h('td', '', { text: b.by || '' }), h('td', '', {}, [ab('Unban', () => send({ t: 'a-unban', key: b.key }))])]))
            body.appendChild(t)
        }
        // --- muted ---
        body.appendChild(h('h4', '', { text: 'Muted (' + st.mutes.length + ')' }))
        if (!st.mutes.length) body.appendChild(h('div', 'empty', { text: 'nobody' }))
        else {
            const t = h('table'); t.appendChild(h('tr', '', {}, ['Name', 'Until', 'By', ''].map((x) => h('th', '', { text: x }))))
            for (const r of st.mutes) t.appendChild(h('tr', '', {}, [h('td', '', { text: r.name || '' }), h('td', '', { text: r.until == null ? 'until you unmute' : dateText(r.until) }), h('td', '', { text: r.by || '' }), h('td', '', {}, [ab('Unmute', () => send({ t: 'a-unmute', key: r.key }))])]))
            body.appendChild(t)
        }
        // --- the chat history ---
        body.append(h('h4', '', { text: 'Chat history' }), h('div', 'row2', {}, [sureButton('Clear chat history', () => send({ t: 'a-clear' })),
            h('span', 'small', { text: 'Empties the chat for everybody, now and for people who join later. The log (below) keeps everything.' })]))
        // --- addresses + log ---
        const keyBtn = ab(privKey ? 'Private key loaded' : 'Load private key...', () => {
            const input = document.createElement('input'); input.type = 'file'; input.accept = '.pem'
            input.addEventListener('change', async () => {
                const f = input.files && input.files[0]
                if (!f) return
                try { await loadKeyFile(f); renderAdmin(); adminNote('Key loaded: IP addresses are shown (only in this page).', true) } catch (e) { adminNote('Could not use that file: ' + e.message) }
            })
            input.click()
        })
        const howMany = h('select')
        for (const [label, v] of [['last 1,000', 1000], ['last 5,000', 5000], ['last 20,000', 20000]]) howMany.appendChild(h('option', '', { text: label, value: String(v) }))
        howMany.value = '5000'
        const dl = ab(logBusy ? 'Working...' : 'Download chat log (.md)', () => {
            if (logBusy) return
            logBusy = true; logParts = []; dl.textContent = 'Downloading...'
            send({ t: 'a-log', limit: Number(howMany.value) })
        })
        body.append(h('h4', '', { text: 'IP addresses and the chat log' }),
            h('div', 'row2', {}, [keyBtn, howMany, dl]),
            h('span', 'small', { text: privKey ? 'Addresses are unlocked in this page only. Closing the page forgets the key.' : 'Without the key the log still downloads, with addresses shown as locked. The key is server/data/log-private.pem on your computer: it is only read here and never sent anywhere.' }),
            adminNoteEl)
        if (lastNote && lastNote.until > Date.now()) { adminNoteEl.textContent = lastNote.text; adminNoteEl.style.color = lastNote.good ? '#1a8a3a' : '#d01020' }
        body.scrollTop = keepScroll
    }

    // ---- the log as a neat Markdown file ----
    async function gotLog(m) {
        if (!logParts) return
        logParts.push(...(m.rows || []))
        adminNote('Downloading the log: ' + logParts.length + ' / ' + m.total, true)
        if (!m.done) return
        const rows = logParts; logParts = null
        try {
            for (let i = 0; i < rows.length; i++) {
                rows[i].ipShown = await ipText(rows[i].ip)
                if (i % 200 === 199) adminNote('Unlocking addresses: ' + (i + 1) + ' / ' + rows.length, true)
            }
            const banIps = await Promise.all((aState ? aState.bans : []).map((b) => ipText(b.ip)))
            downloadText(logMarkdown(rows, banIps), 'glasshead-chat-log-' + new Date().toISOString().slice(0, 10) + '.md')
            adminNote('Saved the log (' + rows.length + ' entries).', true)
        } catch (e) { adminNote('Could not make the log: ' + e.message) }
        logBusy = false
        renderAdmin()
    }
    function downloadText(text, filename) {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
        a.download = filename
        document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 3000)
    }
    const EVENT_WORDS = {
        connect: 'connected', name: 'picked a name', join: 'joined room', leave: 'left room', say: 'said', rename: 'changed name',
        disconnect: 'disconnected', refused: 'turned away (banned)', admin: 'ADMIN logged in', 'admin-out': 'admin logged out',
        'admin-fail': 'WRONG ADMIN PASSWORD', clear: 'CLEARED THE CHAT', 'admin-log': 'downloaded the log', ban: 'BAN', unban: 'unban', mute: 'mute', unmute: 'unmute',
    }
    function logMarkdown(rows, banIps) {
        const cell = (v) => String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' / ').replace(/</g, '&lt;').trim()
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        const day = (t) => new Date(t).toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
        const full = (t) => new Date(t).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
        const out = []
        out.push('# Glasshead chat log', '')
        out.push(`- **Downloaded:** ${full(Date.now())} (${zone})`)
        out.push(`- **Entries:** ${rows.length}` + (rows.length ? ` (${full(rows[0].t)} to ${full(rows[rows.length - 1].t)})` : ''))
        out.push(`- **Messages:** ${rows.filter((r) => r.ev === 'say').length}`)
        out.push(`- **IP addresses:** ${privKey || rows.every((r) => looksPlain(r.ip) || !r.ip) ? 'shown' : 'locked (load your private key in the Admin window to show them)'}`)
        out.push('', '> Private: this file has visitors\' IP addresses in it. Do not share or publish it.', '')
        // people
        const people = new Map()
        for (const r of rows) {
            if (!r.user) continue
            const k = r.user
            if (!people.has(k)) people.set(k, { ips: new Set(), first: r.t, last: r.t, said: 0 })
            const p = people.get(k)
            if (r.ipShown && r.ipShown !== '-') p.ips.add(r.ipShown)
            p.last = r.t
            if (r.ev === 'say') p.said++
        }
        out.push('## People', '', '| Name | IP addresses | First seen | Last seen | Messages |', '|---|---|---|---|---:|')
        for (const [name, p] of [...people].sort((a, b) => (a[1].last < b[1].last ? 1 : -1))) out.push(`| ${cell(name)} | ${cell([...p.ips].join(', '))} | ${cell(full(p.first))} | ${cell(full(p.last))} | ${p.said} |`)
        if (!people.size) out.push('| (nobody) | | | | |')
        // addresses: who used each one
        const byIp = new Map()
        for (const r of rows) if (r.ipShown && r.ipShown !== '-' && r.ipShown !== 'locked') { if (!byIp.has(r.ipShown)) byIp.set(r.ipShown, new Set()); if (r.user) byIp.get(r.ipShown).add(r.user) }
        if (byIp.size) {
            out.push('', '## IP addresses', '', '| IP address | Names used |', '|---|---|')
            for (const [ip, ns] of byIp) out.push(`| ${cell(ip)} | ${cell([...ns].join(', ') || '(no name)')} |`)
        }
        // bans and mutes right now
        const st = aState || { bans: [], mutes: [] }
        out.push('', '## Banned now', '')
        if (!st.bans.length) out.push('Nobody.')
        else { out.push('| Name | IP address | Since | By |', '|---|---|---|---|'); st.bans.forEach((b, i) => out.push(`| ${cell(b.name || '(unknown)')} | ${cell(banIps[i])} | ${cell(full(b.at))} | ${cell(b.by)} |`)) }
        out.push('', '## Muted now', '')
        if (!st.mutes.length) out.push('Nobody.')
        else { out.push('| Name | Until | By |', '|---|---|---|'); for (const r of st.mutes) out.push(`| ${cell(r.name)} | ${cell(r.until == null ? 'until unmuted' : full(r.until))} | ${cell(r.by)} |`) }
        // everything, day by day
        out.push('', '## Log, day by day', '')
        let lastDay = ''
        for (const r of rows) {
            const d = day(r.t)
            if (d !== lastDay) { out.push('', '### ' + d, '', '| Time | What | Name | Room | IP address | Message |', '|---|---|---|---|---|---|'); lastDay = d }
            let what = EVENT_WORDS[r.ev] || r.ev
            if (/^[A-Z]/.test(what) && what === what.toUpperCase()) what = '**' + what + '**'
            let text = r.text || ''
            if (r.ev === 'say' && r.imgBytes) text = (text ? text + ' ' : '') + `[drawing, ${Math.max(1, Math.round(r.imgBytes * 0.75 / 1024))} KB]`
            out.push(`| ${cell(time(r.t))} | ${what} | ${cell(r.user)} | ${cell(r.room)} | ${cell(r.ipShown)} | ${cell(text)} |`)
        }
        out.push('')
        return out.join('\n')
    }
    // Ctrl+Shift+` (the key left of 1): the admin window
    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'Backquote' && me && !document.pointerLockElement) { e.preventDefault(); e.stopPropagation(); openAdmin() }
    }, true)

    // hide / show every window (walking around with the glasshead cheat hides them)
    let layerHidden = false
    function setHidden(hidden) {
        layerHidden = hidden
        layer.style.display = hidden ? 'none' : 'block'
        if (windows.character) onCharacterView(!hidden)      // windows away (walking): the camera goes back behind you
        if (!hidden) { onResize(); fitPaper(); Object.values(windows).forEach((w, i) => popIn(w, i * 45)) }                                  // (the screen may have changed size while they were away)
        mini.style.display = hidden && me ? 'block' : 'none'      // walking: the see-through live chat instead
        if (hidden) mini.scrollTop = mini.scrollHeight
        if (hidden) { focused = false; walkChat = false }
    }

    // tell the room where you are on the grass ([x, y, z, turn], or null when you stop walking)
    function sendPos(p) { if (me) send({ t: 'pos', p }) }

    connect()          // the server says hello with your saved name (if any), or the name window comes up
    charReady.then(() => onCharacter(packCharacter()))
    return { destroy, setHidden, sendPos, unlockCharacter, startTyping, openAdmin, isTyping: () => !!focused }   // (the Message window is the one you last clicked: letters go into it)
}
