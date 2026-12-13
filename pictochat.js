// =====================================================================
//  PICTOCHAT  -  the chat on the grass (inspired by the Nintendo DS chat)
//
//  startPictoChat({ url })  shows:
//    1. a window asking for your name
//    2. then three windows you can drag anywhere (by their orange title bar): Chat (the feed), Who's here, and Message
//       Message: draw with the pen, write with the text tool (click anywhere in the box and type), any colour, any size
//
//  Everything lives in its own sealed-off box (a shadow root), so the page's own styles can't bend it out of shape.
//  Talks to server/pictochat-server.mjs or the Cloudflare worker. What other people send is shown as text / a picture, never as HTML.
// =====================================================================
const DRAW_W = 230, DRAW_H = 80, LINE = 16                  // smallest message box: 230 x 80 little pixels (it grows with the Message window), lines are 16 tall
const MAX_DRAW = 700                                         // the server takes drawings up to 700 x 700 little pixels
const SAVED_KEY = 'pc-saved-drawings', MAX_SAVED = 40
const MAX_NAME = 10, MAX_TEXT = 200
const COLORS = ['#f08a00', '#e0405a', '#2fa84f', '#3a6fd8', '#9a4fd0', '#10a3a3', '#b8703a', '#d04fa0']   // one per person
const PALETTE = ['#000000', '#555555', '#999999', '#ffffff', '#e0182d', '#f08a00', '#f5d60a', '#7ad000', '#10a050', '#10b8c8', '#2a64e0', '#7a3fd0', '#e04fb0', '#8a5a2a', '#ffb0a0', '#a0e0ff']
const ROOMS = ['A', 'B', 'C', 'D']           // (only one chat for now: you join the first room that has space)
const LAYOUT_KEY = 'pc-layout-2'

const CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0;font-family:Arial,Helvetica,sans-serif}
canvas,img.draw{image-rendering:pixelated;image-rendering:crisp-edges}
.win{position:fixed;display:flex;flex-direction:column;background:#f7f7f4;border:2px solid #1b1b1b;border-radius:6px;box-shadow:0 10px 30px rgba(0,0,0,.45);overflow:hidden;color:#222;font-size:13px;-webkit-user-select:none;user-select:none;touch-action:none}
.bar{display:flex;align-items:center;height:24px;padding:0 8px;background:#f2a623;color:#fff;font-size:13px;font-weight:bold;text-shadow:0 1px 0 rgba(0,0,0,.35);cursor:grab;touch-action:none}
.bar:active{cursor:grabbing}
.bar .grip{margin-left:auto;opacity:.7;letter-spacing:-2px}
.body{display:block;position:relative;flex:1;min-height:0}
.rz{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;z-index:6;touch-action:none;background:linear-gradient(135deg,transparent 0 50%,#f2a623 50% 60%,transparent 60% 70%,#f2a623 70% 80%,transparent 80%)}
.layer{display:block}
button{font:inherit;cursor:pointer;color:#222}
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
.feed{display:block;height:100%;overflow-y:auto;padding:6px;background:#a9a9a9 repeating-linear-gradient(to bottom,#a0a0a0 0 2px,#b3b3b3 2px 4px)}
.feed::-webkit-scrollbar{width:10px}
.feed::-webkit-scrollbar-thumb{background:#f2a623;border-radius:5px}
.line{display:block;margin:0 0 6px;padding:2px 8px;border-radius:6px;background:#050505;border:1px solid #cfcfcf;color:#fff;font-size:13px;line-height:18px;word-break:break-word}
.line b{color:#e6e63a;font-weight:normal}
.msg{display:block;position:relative;margin:0 0 6px;background:#fff repeating-linear-gradient(to bottom,transparent 0 calc(var(--k)*${LINE}px - 1px),#f6dcb4 calc(var(--k)*${LINE}px - 1px) calc(var(--k)*${LINE}px));border:2px solid var(--c);border-radius:7px;overflow:hidden}
.msg img.draw{display:block;max-width:100%;height:auto;position:static}
.tab{position:absolute;left:-2px;top:-2px;display:block;padding:0 10px 0 6px;height:calc(var(--k)*13px);line-height:calc(var(--k)*13px - 2px);background:#fff;border:2px solid var(--c);border-radius:7px 0 12px 0;color:var(--c);font-size:calc(var(--k)*9px);white-space:nowrap;z-index:2;pointer-events:none}
/* members */
.who{display:block;padding:6px 8px;height:100%;overflow-y:auto}
.who div{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:13px;white-space:nowrap}
.who i{display:inline-block;width:10px;height:10px;border:1px solid #333;background:var(--c)}
.who .me{font-weight:bold}
/* composer */
.compose .body{display:flex;padding:6px;gap:6px}
.compose .tab.mine{pointer-events:auto;cursor:pointer}
.compose .tab.mine:hover{background:#fff3dc}
.rename{position:absolute;left:0;top:0;z-index:4;height:calc(var(--k)*13px + 2px);width:calc(var(--k)*80px);border:2px solid #f2a623;border-radius:7px 0 12px 0;font-size:calc(var(--k)*9px);padding:0 6px;outline:none;background:#fff;color:#000;-webkit-user-select:text;user-select:text}
.tools{display:grid;grid-template-columns:30px 30px;grid-auto-rows:28px;gap:4px;width:64px;flex:none;align-content:start}
.tool{width:30px;height:28px;border:1px solid #aaa;border-radius:4px;background:#fff;font-size:15px;line-height:26px;text-align:center;padding:0}
.tool:hover{border-color:#f2a623}
.tool.on{background:#f2a623;border-color:#b06a00;color:#fff}
.tool .sw{display:inline-block;width:16px;height:16px;border:1px solid #333;vertical-align:middle}
.sep{display:none}
.paper{position:relative;flex:1;min-width:0;min-height:0;border:2px solid #f2a623;border-radius:7px;overflow:hidden;background:#fff repeating-linear-gradient(to bottom,transparent 0 calc(var(--k)*${LINE}px - 1px),#f6dcb4 calc(var(--k)*${LINE}px - 1px) calc(var(--k)*${LINE}px))}
.paper canvas{position:absolute;left:0;top:0;display:block}
.paper canvas.ink{touch-action:none;cursor:crosshair}
.paper.text canvas.ink{cursor:text}
.side{display:flex;flex-direction:column;justify-content:space-between;gap:6px;flex:none;width:64px}
.big{display:block;width:64px;flex:1;border:1px solid #9a9a9a;border-radius:6px;background:linear-gradient(#fdfdfd,#e0e0e0);font-size:12px;font-weight:bold;padding:0}
.big:hover{background:#ffe9b0}
.big:active{background:#f6c860}
.big.home{flex:none;height:34px;background:linear-gradient(#ffd9d9,#f2b0b0);border-color:#a05050}
.err{display:block;color:#d01020;font-size:12px;height:16px;padding:0 8px 4px}
/* pop-ups (colour, size) */
.pop{position:absolute;left:76px;top:6px;z-index:5;background:#fffdf6;border:2px solid #f2a623;border-radius:7px;padding:8px;box-shadow:0 6px 18px rgba(0,0,0,.3);display:block}
.pop .swatches{display:grid;grid-template-columns:repeat(8,20px);gap:4px;margin-top:8px}
.pop .swatches span{display:block;width:20px;height:20px;border:1px solid #444;cursor:pointer}
.pop .swatches span.on{outline:2px solid #e0182d;outline-offset:1px}
.pop .wheelrow{display:flex;gap:10px;align-items:stretch}
.pop canvas.wheel{display:block;width:140px;height:140px;cursor:crosshair;touch-action:none;image-rendering:auto}
.pop canvas.val{display:block;width:18px;height:140px;cursor:ns-resize;touch-action:none;border:1px solid #888;image-rendering:auto}
.pop .now{display:block;width:44px;height:44px;border:1px solid #333}
.pop .hex{display:block;font-size:11px;margin-top:4px;font-family:monospace}
.pop input[type=range]{width:180px;display:block}
.pop canvas.demo{display:block;margin-top:8px;border:1px solid #ddd;background:#fff;width:180px;height:40px}
.pop label{display:block;font-size:12px;margin-bottom:4px}
.saved{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;margin-top:6px}
.savedwin .body{padding:8px;overflow-y:auto}
.bar .x{margin-left:8px;width:18px;height:18px;line-height:15px;border:1px solid #6b4a00;border-radius:4px;background:#fff;color:#222;font-size:13px;font-weight:bold;text-align:center;padding:0;text-shadow:none;cursor:pointer}
.bar .x:hover{background:#ffd0d0}
.namebtn{grid-column:1 / span 2;height:auto!important;min-height:28px;font-size:11px;line-height:13px;padding:3px 2px;word-break:break-all;color:var(--c);font-weight:bold}
.saved div{position:relative;display:block;border:1px solid #bbb;border-radius:4px;background:#fff;cursor:pointer;height:70px;overflow:hidden}
.saved div:hover{border-color:#f2a623}
.saved img{display:block;width:100%;height:100%;object-fit:contain;position:static;image-rendering:auto}
.saved b{position:absolute;right:2px;top:2px;width:16px;height:16px;line-height:14px;text-align:center;background:#fff;border:1px solid #666;border-radius:3px;font-size:11px;font-weight:normal}
.saved b:hover{background:#ffd0d0}
.hint{display:block;font-size:11px;color:#777}
`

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

export function startPictoChat({ url, onHome, onPeer = () => {}, onPeerRename = () => {}, onPeersReset = () => {} } = {}) {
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

    // ---------- windows ----------
    const layer = h('div', 'layer')                 // every window sits in here (hiding it hides them all)
    shadow.appendChild(layer)
    let layout = {}
    try { layout = JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') } catch (e) {}
    const saveLayout = () => { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)) } catch (err) {} }
    let topZ = 10
    const windows = {}
    // def() = { x, y, w?, h? } where it goes the first time. With `resize`, a grip in the corner changes its size (min = [w, h]).
    function makeWindow(id, title, cls, def, { resize = null, onResize = null, onClose = null } = {}) {
        const body = h('div', 'body')
        const win = h('div', 'win ' + cls, {}, [h('div', 'bar', {}, [document.createTextNode(title), h('span', 'grip', { text: '::::' })]), body])
        layer.appendChild(win)
        windows[id] = win
        const d = def(), saved = layout[id] || {}
        win.style.left = (saved.x ?? d.x) + 'px'; win.style.top = (saved.y ?? d.y) + 'px'
        const w = saved.w ?? d.w, hh = saved.h ?? d.h
        if (w) win.style.width = w + 'px'
        if (hh) win.style.height = hh + 'px'
        const remember = () => { layout[id] = { x: win.offsetLeft, y: win.offsetTop, ...(resize ? { w: win.offsetWidth, h: win.offsetHeight } : {}) }; saveLayout() }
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
            win.appendChild(grip)
            grip.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return
                e.preventDefault(); e.stopPropagation()
                grip.setPointerCapture(e.pointerId)
                const sx = e.clientX, sy = e.clientY, sw = win.offsetWidth, sh = win.offsetHeight
                const move = (ev) => {
                    win.style.width = Math.max(resize[0], Math.min(window.innerWidth - win.offsetLeft - 4, sw + ev.clientX - sx)) + 'px'
                    win.style.height = Math.max(resize[1], Math.min(window.innerHeight - win.offsetTop - 4, sh + ev.clientY - sy)) + 'px'
                    if (onResize) onResize()
                }
                const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (onResize) onResize(); remember() }
                grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up)
            })
        }
        requestAnimationFrame(() => { keepOnScreen(win); if (onResize) onResize() })
        return { win, body }
    }
    function keepOnScreen(win) {
        if (win.offsetHeight > window.innerHeight - 8) win.style.height = window.innerHeight - 8 + 'px'
        if (win.offsetWidth > window.innerWidth - 8) win.style.width = window.innerWidth - 8 + 'px'
        const maxX = window.innerWidth - 60, maxY = window.innerHeight - 30
        win.style.left = Math.max(-win.offsetWidth + 80, Math.min(maxX, win.offsetLeft)) + 'px'
        win.style.top = Math.max(0, Math.min(maxY, win.offsetTop)) + 'px'
    }
    const onResize = () => { for (const w of Object.values(windows)) keepOnScreen(w) }
    window.addEventListener('resize', onResize)
    function closeWindow(id) { if (windows[id]) { windows[id].remove(); delete windows[id] } }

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
        try { input.value = prefill || localStorage.getItem('pc-name') || '' } catch (e) { input.value = prefill || '' }
        const note = h('span', 'note' + (message ? ' err' : ''), { text: message || 'Up to 10 letters or numbers. Everybody sees this name, and it stays yours.' })
        const ok = h('button', 'btn', { text: 'OK', type: 'button' })
        body.append(input, note, h('div', 'row', {}, [ok]))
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

    // =================== connection ===================
    function connect() {
        if (!url) return showName('The chat server is not switched on yet.')
        try { if (ws) { ws.onclose = null; ws.close() } } catch (e) {}
        let opened = false
        try { ws = new WebSocket(url) } catch (e) { return showName('Could not reach the chat server.') }
        ws.onopen = () => { opened = true }
        ws.onclose = () => {
            if (!alive) return
            if (!opened) { showName('Could not reach the chat server. Try again later.', pendingName); return }
            if (me) { me = null; onPeersReset(); showName('The connection was lost.') }
        }
        ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data) } catch (err) { return }; handle(m) }
    }
    let triedRooms = 0
    function handle(m) {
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
        if (m.t === 'named') { try { localStorage.setItem('pc-name', m.name) } catch (e) {} ; return }
        if (m.t === 'rooms' && !me) {   // one chat: go straight into the first room that has space
            triedRooms = Math.max(0, ROOMS.findIndex((id) => (m.rooms[id] || []).length < 16))
            send({ t: 'join', room: ROOMS[triedRooms] })
            return
        }
        if (m.t === 'joined') {
            me = m.you; members = m.members; showChat(m.history)
            for (const x of members) if (x.pos && x.name !== me.name) onPeer(x.name, colorOf(x.color), x.pos)
            return
        }
        if (!me) return
        if (m.t === 'enter') { members.push({ name: m.name, color: m.color }); drawWho(); addLine('Now entering ', m.name) }
        else if (m.t === 'exit') { members = members.filter((x) => x.name !== m.name); drawWho(); addLine('Now leaving ', m.name); onPeer(m.name, null, null) }
        else if (m.t === 'msg') addToFeed(messageNode(m))
        else if (m.t === 'pos') onPeer(m.name, colorOf(m.color), m.p)
        else if (m.t === 'renamed') {
            me.name = m.name
            pendingName = m.name
            try { localStorage.setItem('pc-name', m.name) } catch (e) {}
            if (myTab) { myTab.textContent = m.name; requestAnimationFrame(() => { tabWidth = Math.ceil((myTab.offsetWidth + 2) / k) }) }
            if (nameBtn) nameBtn.textContent = m.name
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

        // --- chat feed (right side) ---
        const fw = makeWindow('feed', 'Chat', 'feedwin', () => ({ x: Math.max(10, W - 497), y: 96, w: Math.min(492, W - 20), h: 446 }), { resize: [220, 140] })
        feed = h('div', 'feed')
        fw.body.appendChild(feed)
        addLine('Now entering ', me.name + ' (you)')
        for (const m of history || []) feed.appendChild(messageNode(m))
        feed.scrollTop = feed.scrollHeight

        // --- who's here (top right corner) ---
        const ww = makeWindow('who', "Who's here", 'whowin', () => ({ x: Math.max(10, W - 162), y: 4, w: 158, h: 84 }), { resize: [110, 60] })
        whoList = h('div', 'who')
        ww.body.appendChild(whoList)
        drawWho()

        // --- message (top left, 624 x 624; drag its corner to change the size of what you draw) ---
        const cw = makeWindow('compose', 'Message', 'compose', () => ({ x: 8, y: 12, w: 624, h: 624 }), { resize: [380, 230], onResize: () => fitPaper() })
        buildComposer(cw.win, cw.body)
    }

    function addLine(label, name) {
        if (!feed) return
        const line = h('div', 'line', {}, [h('b', '', { text: label }), document.createTextNode(name)])
        addToFeed(line)
    }
    function addToFeed(node) {
        const atEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40
        feed.appendChild(node)
        if (atEnd) feed.scrollTop = feed.scrollHeight
    }
    function messageNode(m) {
        const box = h('div', 'msg', { style: { '--c': colorOf(m.color) } })
        box.appendChild(h('span', 'tab', { text: m.name }))
        if (m.img) {
            const img = h('img', 'draw', { alt: m.text || 'drawing' })
            img.addEventListener('load', () => { if (feed && feed.scrollHeight - feed.scrollTop - feed.clientHeight < 200) feed.scrollTop = feed.scrollHeight })
            img.src = m.img
            box.appendChild(img)
        } else {
            box.style.height = `calc(var(--k) * ${LINE}px + 4px)`
        }
        return box
    }
    function drawWho() {
        if (!whoList) return
        whoList.textContent = ''
        for (const m of members) {
            whoList.appendChild(h('div', m.name === me.name ? 'me' : '', { style: { '--c': colorOf(m.color) } }, [h('i'), document.createTextNode(m.name + (m.name === me.name ? ' (you)' : ''))]))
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
    const tool = { mode: 'pen', color: '#000000', size: 2 }       // mode: pen | text | eraser
    let ink = null, inkCtx = null, words = null, wordsCtx = null, paper = null
    let texts = []           // [{ x, y, color, size, text }] written with the text tool
    let current = null       // the text being typed right now
    let undo = []
    let caretOn = true, caretTimer = null
    let focused = false      // keys go to the message only after you click in this window
    let tabWidth = 40
    let pw = DRAW_W, ph = DRAW_H      // size of the drawing (little pixels); follows the size of the Message window
    let myTab = null, nameBtn = null, renamingFrom = null

    function buildComposer(win, body) {
        paper = h('div', 'paper')
        words = h('canvas', '', { width: pw, height: ph })
        ink = h('canvas', 'ink', { width: pw, height: ph })
        inkCtx = ink.getContext('2d', { willReadFrequently: true })
        wordsCtx = words.getContext('2d')
        const tab = h('span', 'tab', { text: me.name, style: { '--c': colorOf(me.color) } })
        paper.append(ink, words, tab)
        words.style.pointerEvents = 'none'
        myTab = tab
        tab.classList.add('mine'); tab.title = 'click to change your name'
        tab.addEventListener('click', startRename)
        requestAnimationFrame(() => { tabWidth = Math.ceil((tab.offsetWidth + 2) / k); fitPaper() })

        // tools
        const tools = h('div', 'tools')
        const tb = (label, title, fn) => { const b = h('button', 'tool', { type: 'button', title, text: label }); b.addEventListener('click', fn); tools.appendChild(b); return b }
        const pen = tb('✎', 'pen', () => setMode('pen'))
        const txt = tb('I', 'text: click anywhere in the box and type', () => setMode('text'))
        txt.style.fontFamily = 'Georgia,serif'; txt.style.fontWeight = 'bold'
        const eraser = tb('⌫', 'eraser', () => setMode('eraser'))
        tools.appendChild(h('div', 'sep'))
        const sizeBtn = tb('●', 'pen / text size', () => togglePop('size'))
        const colorBtn = tb('', 'colour', () => togglePop('color'))
        const swatch = h('span', 'sw'); colorBtn.appendChild(swatch)
        tools.appendChild(h('div', 'sep'))
        tb('✕', 'clear the message', clearAll)
        tb('\uD83D\uDCBE', 'save this drawing for later', saveDrawing)
        tb('\uD83D\uDCC2', 'your saved drawings', toggleSavedWindow)
        nameBtn = tb(me.name, 'change your name', () => startRename())
        nameBtn.classList.add('namebtn'); nameBtn.style.setProperty('--c', colorOf(me.color))
        function setMode(m) { tool.mode = m; if (m !== 'text') current = null; sync(); render() }
        function sync() {
            pen.classList.toggle('on', tool.mode === 'pen'); txt.classList.toggle('on', tool.mode === 'text'); eraser.classList.toggle('on', tool.mode === 'eraser')
            paper.classList.toggle('text', tool.mode === 'text')
            swatch.style.background = tool.color
            sizeBtn.style.fontSize = (9 + Math.min(tool.size, 12)) + 'px'
        }
        sync()

        // send / home
        const side = h('div', 'side')
        const sendBtn = h('button', 'big', { type: 'button', text: 'SEND' })
        const homeBtn = h('button', 'big home', { type: 'button', text: 'HOME', title: 'back to the room' })
        sendBtn.addEventListener('click', sendMessage)
        homeBtn.addEventListener('click', () => { if (onHome) onHome(); else location.href = '/' })
        side.append(sendBtn, homeBtn)

        body.append(tools, paper, side)
        errLine = h('span', 'err')
        win.appendChild(errLine)

        // ---- pop-ups ----
        let pop = null
        function togglePop(kind) {
            const same = pop && pop.dataset.kind === kind
            if (pop) { pop.remove(); pop = null }
            if (same) return
            pop = h('div', 'pop'); pop.dataset.kind = kind
            if (kind === 'color') buildColorPicker(pop, sync)
            else {
                const range = h('input', '', { type: 'range', min: '1', max: '14', value: String(tool.size) })
                const demo = h('canvas', 'demo', { width: 180, height: 40 })
                const paint = () => {
                    const g = demo.getContext('2d'); g.clearRect(0, 0, 180, 40)
                    g.fillStyle = tool.color; stampLine(g, 14, 20, 90, 20, tool.size)
                    g.font = fontFor(tool.size); g.textBaseline = 'middle'; g.fillText('Abc', 110, 21)
                }
                range.addEventListener('input', () => { tool.size = +range.value; sync(); paint(); if (current) { current.size = tool.size; render() } })
                pop.append(h('label', '', { text: 'Pen and text size' }), range, demo)
                paint()
            }
            win.appendChild(pop)
        }
        win.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.composedPath()[0]) && !e.composedPath().includes(colorBtn) && !e.composedPath().includes(sizeBtn)) { pop.remove(); pop = null } })

        wireInk()
        render()
        if (window.ResizeObserver) new ResizeObserver(() => fitPaper()).observe(paper)
        clearInterval(caretTimer)
        caretTimer = setInterval(() => { caretOn = !caretOn; if (current) render() }, 520)
    }

    // ---- colour wheel: hue around, strength from the middle out, brightness on the bar ----
    function buildColorPicker(pop, sync) {
        let hsv = hexToHsv(tool.color)
        const SZ = 140
        const wheel = h('canvas', 'wheel', { width: SZ, height: SZ })
        const val = h('canvas', 'val', { width: 18, height: SZ })
        const now = h('span', 'now'), hex = h('span', 'hex')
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
            tool.color = hsvToHex(hsv.h, hsv.s, hsv.v)
            now.style.background = tool.color; hex.textContent = tool.color
            if (current) { current.color = tool.color; render() }
            sync()
        }
        const dragOn = (el, fn) => {
            el.addEventListener('pointerdown', (e) => {
                e.preventDefault(); el.setPointerCapture(e.pointerId); fn(e)
                const mv = (ev) => fn(ev), up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up) }
                el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up)
            })
        }
        dragOn(wheel, (e) => {
            const r = wheel.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1
            hsv.h = ((Math.atan2(y, x) / (Math.PI * 2)) + 1) % 1; hsv.s = Math.min(1, Math.hypot(x, y))
            if (hsv.v < 0.15) hsv.v = 1          // picking a colour while the brightness is at black: show the colour
            drawWheel()
        })
        dragOn(val, (e) => { const r = val.getBoundingClientRect(); hsv.v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)); drawWheel() })
        const swatches = h('div', 'swatches')
        for (const c of PALETTE) {
            const s = h('span', '', { style: { background: c } })
            s.addEventListener('click', () => { hsv = hexToHsv(c); drawWheel(); for (const x of swatches.children) x.classList.toggle('on', x === s) })
            swatches.appendChild(s)
        }
        pop.append(h('div', 'wheelrow', {}, [wheel, val, h('div', '', {}, [now, hex])]), swatches)
        if (tool.mode === 'eraser') tool.mode = 'pen'
        drawWheel()
    }

    // ---- pen ----
    // the drawing is as big as the paper in the window (in little pixels); what is drawn stays where it is when the size changes
    function fitPaper() {
        if (!paper || !ink) return
        const w = Math.max(40, Math.min(MAX_DRAW, Math.floor((paper.clientWidth) / k)))
        const hh = Math.max(LINE, Math.min(MAX_DRAW, Math.floor((paper.clientHeight) / k)))
        if (w !== pw || hh !== ph) {
            const keep = document.createElement('canvas'); keep.width = pw; keep.height = ph
            keep.getContext('2d').drawImage(ink, 0, 0)
            pw = w; ph = hh
            for (const c of [ink, words]) { c.width = pw; c.height = ph }
            inkCtx.drawImage(keep, 0, 0)
            undo = []
            render()
        }
        for (const c of [ink, words]) { c.style.width = pw * k + 'px'; c.style.height = ph * k + 'px' }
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

    function saveUndo() { undo.push({ ink: inkCtx.getImageData(0, 0, pw, ph), texts: JSON.parse(JSON.stringify(texts)) }); if (undo.length > 30) undo.shift() }
    function wireInk() {
        let down = false, last = null
        const point = (e) => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) * pw / r.width, (e.clientY - r.top) * ph / r.height] }
        ink.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return
            e.preventDefault()
            const p = point(e)
            if (tool.mode === 'text') {
                // a new piece of text starts where you clicked (on the line you clicked)
                saveUndo()
                const fontPx = 8 + tool.size * 1.5
                current = { x: Math.max(1, p[0]), y: Math.max(fontPx, Math.min(ph - 2, p[1] + fontPx * 0.35)), color: tool.color, size: tool.size, text: '' }
                texts.push(current)
                caretOn = true
                render()
                return
            }
            ink.setPointerCapture(e.pointerId)
            saveUndo()
            down = true; last = p
            inkCtx.globalCompositeOperation = tool.mode === 'eraser' ? 'destination-out' : 'source-over'
            inkCtx.fillStyle = tool.color
            stamp(inkCtx, p[0], p[1], tool.mode === 'eraser' ? tool.size * 2 + 2 : tool.size)
            if (tool.mode === 'eraser') eraseText(p)
        })
        ink.addEventListener('pointermove', (e) => {
            if (!down) return
            const p = point(e)
            stampLine(inkCtx, last[0], last[1], p[0], p[1], tool.mode === 'eraser' ? tool.size * 2 + 2 : tool.size)
            if (tool.mode === 'eraser') eraseText(p)
            last = p
        })
        const up = () => { down = false; inkCtx.globalCompositeOperation = 'source-over' }
        ink.addEventListener('pointerup', up)
        ink.addEventListener('pointercancel', up)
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
        inkCtx.globalCompositeOperation = 'source-over'; inkCtx.putImageData(u.ink, 0, 0)
        texts = u.texts; current = null; render()
    }
    function clearAll() { saveUndo(); inkCtx.clearRect(0, 0, pw, ph); texts = []; current = null; render() }

    // typing: goes into the text you clicked, or starts a new line under the name tab
    function typeChar(ch) {
        const total = texts.reduce((n, t) => n + t.text.length, 0)
        if (total >= MAX_TEXT) return
        if (!current) {
            const fontPx = 8 + tool.size * 1.5
            const used = texts.length
            current = { x: used ? 4 : tabWidth + 3, y: Math.min(ph - 2, LINE * (used + 1) - 4), color: tool.color, size: tool.size, text: '' }
            if (fontPx > LINE) current.y = Math.min(ph - 2, fontPx + used * (fontPx + 2))
            texts.push(current)
        }
        current.text += ch
        caretOn = true
        render()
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
        const lines = Math.max(1, Math.ceil((lowest + 2) / LINE))
        const trimmed = document.createElement('canvas'); trimmed.width = pw; trimmed.height = Math.min(ph, lines * LINE)
        trimmed.getContext('2d').drawImage(out, 0, 0)
        return { url: trimmed.toDataURL('image/png'), text: texts.map((t) => t.text).join(' ').replace(/\s+/g, ' ').trim() }
    }
    function sendMessage() {
        if (!me || !inkCtx) return
        const b = bake()
        if (!b) return
        send({ t: 'say', text: b.text.slice(0, MAX_TEXT), img: b.url })
        undo = []; texts = []; current = null
        inkCtx.clearRect(0, 0, pw, ph)
        render()
    }

    // ---- saved drawings (kept in this browser) ----
    const loadSaved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') } catch (e) { return [] } }
    const storeSaved = (list) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); return true } catch (e) { showError('No room left to save drawings: delete some old ones.'); return false } }
    function saveDrawing() {
        const b = bake()
        if (!b) { showError('Draw or write something first.'); return }
        const list = loadSaved()
        list.unshift({ img: b.url, at: Date.now() })
        while (list.length > MAX_SAVED) list.pop()
        if (storeSaved(list)) showError('Saved! Open 📂 to use it again.', true); fillSavedWindow()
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
        body.appendChild(h('span', 'hint', { text: list.length ? 'Click: put it in your message.  Double-click: send it straight away.' : 'Nothing saved yet: draw something and press 💾.' }))
        const grid = h('div', 'saved')
        list.forEach((item) => {
            const del = h('b', '', { text: '×', title: 'delete' })
            const cell = h('div', '', { title: new Date(item.at).toLocaleString() }, [h('img', '', { src: item.img, alt: 'saved drawing' }), del])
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

    // keys: only while the message window is the one you last clicked (and not while walking around with the mouse captured)
    const onPointer = (e) => { focused = !!(windows.compose && e.composedPath().includes(windows.compose)) }
    window.addEventListener('pointerdown', onPointer, true)
    function onKey(e) {
        if (!focused || !me || !windows.compose || document.pointerLockElement) return
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'z' || e.key === 'Z')) {
            const t0 = e.composedPath()[0]
            if (t0 && /^(INPUT|TEXTAREA)$/.test(t0.tagName)) return
            e.preventDefault(); e.stopPropagation(); doUndo(); return
        }
        if (e.ctrlKey || e.metaKey || e.altKey) return
        const t = e.composedPath()[0]
        if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
        if (e.key === 'Enter' && e.shiftKey) { typeChar('\n') }
        else if (e.key === 'Enter') sendMessage()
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

    // hide / show every window (walking around with the glasshead cheat hides them)
    function setHidden(hidden) {
        layer.style.display = hidden ? 'none' : 'block'
        if (hidden) focused = false
    }

    // tell the room where you are on the grass ([x, y, z, turn], or null when you stop walking)
    function sendPos(p) { if (me) send({ t: 'pos', p }) }

    connect()          // the server says hello with your saved name (if any), or the name window comes up
    return { destroy, setHidden, sendPos }
}
