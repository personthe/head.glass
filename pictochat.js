// =====================================================================
//  PICTOCHAT  -  the chat room on the grass, in the style of the Nintendo DS chat
//
//  startPictoChat({ url })  builds two stacked "screens" on the page:
//    1. a window asking for your name
//    2. the list of chat rooms with the names of who is in each
//    3. the chat: the feed on the top screen, your message (type + draw) on the bottom screen
//
//  Talks to server/pictochat-server.mjs over a WebSocket. Everything that comes from other people is shown as
//  text / an <img> made by this file - never as HTML.
// =====================================================================
const SCREEN_W = 256, SCREEN_H = 192, GAP = 8
const DRAW_W = 230, DRAW_H = 80, LINE = 16, TAB_W = 54          // the message box: 230 x 80 little pixels, 5 lines of 16
const MAX_NAME = 10, MAX_TEXT = 200
const COLORS = ['#f08a00', '#e0405a', '#2fa84f', '#3a6fd8', '#9a4fd0', '#10a3a3', '#b8703a', '#d04fa0']   // one per person
const PALETTE = ['#000000', '#555555', '#999999', '#ffffff', '#e0182d', '#f08a00', '#f5d60a', '#7ad000', '#10a050', '#10b8c8', '#2a64e0', '#7a3fd0', '#e04fb0', '#8a5a2a', '#ffb0a0', '#a0e0ff']
const ROOMS = ['A', 'B', 'C', 'D']

const CSS = `
.pc-root{position:fixed;left:50%;top:50%;width:${SCREEN_W}px;height:${SCREEN_H * 2 + GAP}px;margin-left:-${SCREEN_W / 2}px;margin-top:-${SCREEN_H + GAP / 2}px;transform:scale(var(--pcs,2));transform-origin:50% 50%;z-index:1000;font-family:Arial,Helvetica,sans-serif;font-size:9px;color:#222;-webkit-user-select:none;user-select:none;touch-action:manipulation;cursor:default}
.pc-root *{box-sizing:border-box}
.pc-root canvas,.pc-root img{image-rendering:pixelated}
.pc-screen{position:absolute;left:0;width:${SCREEN_W}px;height:${SCREEN_H}px;overflow:hidden;box-shadow:0 0 0 2px #1b1b1b,0 12px 40px rgba(0,0,0,.55)}
.pc-top{top:0;background:#a9a9a9 repeating-linear-gradient(to bottom,#a0a0a0 0 1px,#b3b3b3 1px 2px)}
.pc-bot{top:${SCREEN_H + GAP}px;background:#f7f7f4}
.pc-side{position:absolute;left:0;top:0;bottom:0;width:17px;background:#fff;border-right:1px solid #8a8a8a}
.pc-side i{position:absolute;left:2px;width:12px;height:12px;border:1px solid #333;background:#fff}
.pc-side .sig{top:2px;background:#1c6;border-color:#063}
.pc-side .bars{bottom:22px;border:0;background:repeating-linear-gradient(to bottom,#555 0 2px,#fff 2px 4px)}
.pc-side .cc{bottom:3px;border-radius:3px}
.pc-feed{position:absolute;left:19px;right:2px;top:2px;bottom:2px;overflow-y:auto;display:flex;flex-direction:column;justify-content:flex-start;scrollbar-width:none}
.pc-feed::-webkit-scrollbar{display:none}
.pc-feed>:first-child{margin-top:auto}
.pc-feed>*{flex:none;margin-bottom:3px}
.pc-banner{height:15px;border-radius:3px;background:#7d7d7d;border:1px solid #3d3d3d;color:#c9c9c9;font:bold 10px/13px "Courier New",monospace;letter-spacing:1px;padding-left:4px}
.pc-bar{min-height:15px;border-radius:4px;background:#050505;border:1px solid #cfcfcf;color:#fff;font-size:10px;line-height:13px;padding:0 4px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pc-bar b{color:#e6e63a;font-weight:normal}
.pc-bar .dot{display:inline-block;width:6px;height:6px;margin:0 2px 0 3px;border:1px solid #fff;vertical-align:0}
.pc-msg{position:relative;background:#fff repeating-linear-gradient(to bottom,transparent 0 ${LINE - 1}px,#f6dcb4 ${LINE - 1}px ${LINE}px);border:1px solid var(--c);border-radius:4px;min-height:${LINE + 2}px}
.pc-msg img{display:block;width:${DRAW_W}px}
.pc-tab{position:absolute;left:-1px;top:-1px;height:13px;max-width:52px;padding:0 6px 0 3px;background:#fff;border:1px solid var(--c);border-radius:4px 0 7px 0;color:var(--c);font-size:10px;line-height:11px;white-space:nowrap;overflow:hidden}
.pc-members{position:absolute;right:3px;bottom:2px;display:flex;gap:4px;max-width:150px;overflow:hidden;font-size:8px;line-height:9px;background:#fff;border:1px solid #777;padding:0 2px;border-radius:2px}
.pc-members span{white-space:nowrap}
.pc-members i{display:inline-block;width:5px;height:5px;margin-right:1px;background:var(--c)}
.pc-title{position:absolute;left:0;right:0;top:0;height:15px;background:#f2a623;color:#fff;font-size:10px;line-height:15px;padding-left:6px;text-shadow:0 1px 0 rgba(0,0,0,.35)}
.pc-win{position:absolute;left:0;top:0;right:0;bottom:0}
.pc-win .body{position:absolute;left:0;right:0;top:15px;bottom:17px;overflow:hidden;background:#f7f7f4}
.pc-foot{position:absolute;left:0;right:0;bottom:0;height:17px;background:#f2a623;display:flex;justify-content:space-around;align-items:center}
.pc-btn{cursor:pointer;border-radius:5px;background:#fff;border:1px solid #6b4a00;color:#222;font-size:9px;line-height:11px;padding:0 8px;height:13px}
.pc-btn:hover{background:#ffe9b0}
.pc-btn:active{background:#f6c860}
.pc-row{position:relative;height:25px;margin:2px 8px 0;border:1px solid #888;border-radius:4px;background:#fff;display:flex;align-items:center;padding:0 6px;cursor:pointer;font-size:10px}
.pc-row .who{margin-left:auto;font-size:9px}
.pc-row.sel{box-shadow:0 0 0 2px #fff,0 0 0 3px #e0182d}
.pc-input{position:absolute;left:14px;right:14px;top:46px;height:22px;border:2px solid #f2a623;border-radius:4px;font:13px Arial,sans-serif;padding:0 5px;background:#fff;color:#000;outline:none;-webkit-user-select:text;user-select:text}
.pc-note{position:absolute;left:14px;right:14px;top:74px;font-size:9px;color:#666}
.pc-err{color:#d01020}
.pc-tools{position:absolute;left:0;top:0;bottom:0;width:17px;background:#fff;border-right:1px solid #aaa}
.pc-tool{position:absolute;left:2px;width:13px;height:13px;border:1px solid #bbb;background:#f4f4f4;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:9px;line-height:9px;padding:0}
.pc-tool.on{background:#f2a623;border-color:#b06a00;color:#fff}
.pc-tool:hover{border-color:#f2a623}
.pc-box{position:absolute;left:19px;top:15px;width:${DRAW_W + 2}px;height:${DRAW_H + 2}px;border:1px solid #f2a623;border-radius:5px;background:#fff repeating-linear-gradient(to bottom,transparent 0 ${LINE - 1}px,#f6dcb4 ${LINE - 1}px ${LINE}px)}
.pc-box canvas{position:absolute;left:0;top:0;width:${DRAW_W}px;height:${DRAW_H}px}
.pc-box .draw{touch-action:none;cursor:crosshair}
.pc-kb{position:absolute;left:19px;top:104px;width:${DRAW_W + 2}px;height:85px}
.pc-key{position:absolute;height:14px;min-width:13px;border:1px solid #9a9a9a;border-radius:3px;background:linear-gradient(#fdfdfd,#e4e4e4);font-size:9px;line-height:12px;text-align:center;cursor:pointer;padding:0}
.pc-key:hover{background:#ffe9b0}
.pc-key:active,.pc-key.on{background:#f6c860}
.pc-side-keys{position:absolute;right:0;top:0;width:31px;height:85px}
.pc-big{position:absolute;right:0;width:31px;height:27px;border:1px solid #9a9a9a;border-radius:4px;background:linear-gradient(#fdfdfd,#e0e0e0);font-size:6px;line-height:8px;cursor:pointer;padding:0}
.pc-big:hover{background:#ffe9b0}
.pc-x{position:absolute;right:2px;top:2px;width:11px;height:11px;border:1px solid #666;background:#fff;font-size:9px;line-height:9px;text-align:center;cursor:pointer;z-index:3;padding:0}
.pc-pop{position:absolute;left:19px;top:104px;width:${DRAW_W + 2}px;height:85px;background:#fffdf6;border:1px solid #f2a623;border-radius:5px;z-index:4;padding:6px}
.pc-sw{display:inline-block;width:20px;height:16px;margin:0 3px 4px 0;border:1px solid #444;cursor:pointer;vertical-align:top}
.pc-sw.on{outline:2px solid #e0182d}
.pc-pop label{font-size:9px}
.pc-pop input[type=range]{width:150px;vertical-align:middle}
.pc-dim{position:absolute;inset:0;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;padding:18px;font-size:11px;z-index:9}
`

const el = (tag, cls, props = {}, kids = []) => {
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

export function startPictoChat({ url, parent = document.body } = {}) {
    if (!document.getElementById('pc-style')) document.head.appendChild(el('style', '', { id: 'pc-style', textContent: CSS }))

    const root = el('div', 'pc-root')
    const top = el('div', 'pc-screen pc-top')
    const bottom = el('div', 'pc-screen pc-bot')
    root.append(top, bottom)
    parent.appendChild(root)

    // scale the two screens to fit the window
    const fit = () => {
        let s = Math.min((window.innerHeight - 24) / (SCREEN_H * 2 + GAP), (window.innerWidth - 16) / SCREEN_W)
        s = s >= 1 ? Math.floor(s * 2) / 2 : s
        root.style.setProperty('--pcs', String(Math.min(s, 4)))
    }
    fit()
    window.addEventListener('resize', fit)

    // ---------- state ----------
    let ws = null
    let mode = 'name'                 // name | lobby | chat
    let me = null                     // { name, color }
    let rooms = {}                    // room -> [{name,color}]
    let room = null
    let members = []
    let selectedRoom = 'A'
    let feed = null, membersBar = null, scrollDown = null
    let alive = true
    let typed = ''                    // the text of the message being written
    const tool = { eraser: false, color: '#000000', size: 2 }
    let undo = []

    const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild) }
    const send = (obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)) }
    const colorOf = (i) => COLORS[(i | 0) % COLORS.length]

    // =================== top screen ===================
    function buildTop(withFeed) {
        clear(top)
        const side = el('div', 'pc-side', {}, [el('i', 'sig'), el('i', 'bars'), el('i', 'cc')])
        top.appendChild(side)
        feed = el('div', 'pc-feed')
        top.appendChild(feed)
        feed.appendChild(el('div', 'pc-banner', { text: 'PICTOCHAT' }))
        membersBar = null
        if (withFeed) {
            feed.style.bottom = '14px'
            membersBar = el('div', 'pc-members')
            top.appendChild(membersBar)
            drawMembers()
        }
    }
    function bar(parts) {   // a black line with yellow label + white name: [['Now entering', true], [name]]
        const line = el('div', 'pc-bar')
        for (const [text, yellow] of parts) line.appendChild(yellow ? el('b', '', { text }) : document.createTextNode(text))
        return line
    }
    function addToFeed(node) {
        const atEnd = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 24
        feed.appendChild(node)
        if (atEnd) feed.scrollTop = feed.scrollHeight
    }
    function drawMembers() {
        if (!membersBar) return
        clear(membersBar)
        for (const m of members) {
            const s = el('span', '', { style: { '--c': colorOf(m.color) } }, [el('i'), document.createTextNode(m.name)])
            membersBar.appendChild(s)
        }
    }
    function messageNode(m) {
        const box = el('div', 'pc-msg', { style: { '--c': colorOf(m.color) } })
        box.appendChild(el('div', 'pc-tab', { text: m.name }))
        if (m.img) {
            const img = el('img')
            img.alt = m.text || 'drawing'
            img.src = m.img
            img.addEventListener('load', () => { if (feed && feed.isConnected) feed.scrollTop = feed.scrollHeight })
            box.appendChild(img)
        } else {
            box.style.height = LINE + 2 + 'px'
        }
        return box
    }

    // =================== 1. NAME WINDOW ===================
    function showName(message, prefill) {
        mode = 'name'
        buildTop(false)
        feed.appendChild(bar([['Welcome! Pick a name.', true]]))
        clear(bottom)
        const input = el('input', 'pc-input', { type: 'text', maxLength: MAX_NAME, placeholder: 'your name', spellcheck: false, autocomplete: 'off' })
        try { input.value = prefill || localStorage.getItem('pc-name') || '' } catch (e) { input.value = prefill || '' }
        const note = el('div', 'pc-note' + (message ? ' pc-err' : ''), { text: message || 'Up to 10 letters or numbers. This is the name everybody sees.' })
        const ok = el('button', 'pc-btn', { text: 'OK', type: 'button' })
        const quit = el('button', 'pc-btn', { text: 'Quit', type: 'button' })
        const win = el('div', 'pc-win', {}, [
            el('div', 'pc-title', { text: 'Enter your name.' }),
            el('div', 'body', {}, [input, note]),
            el('div', 'pc-foot', {}, [quit, ok]),
        ])
        bottom.appendChild(win)
        const go = () => {
            const name = input.value.trim().replace(/\s+/g, ' ')
            if (!name) { note.className = 'pc-note pc-err'; note.textContent = 'Type a name first.'; return }
            note.className = 'pc-note'; note.textContent = 'Connecting...'
            connect(name, (err) => showName(err, name))
        }
        ok.addEventListener('click', go)
        quit.addEventListener('click', () => destroy())
        input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go() })
        setTimeout(() => input.focus(), 50)
    }

    // =================== connection ===================
    let pendingName = null, onFail = null
    function connect(name, fail) {
        pendingName = name; onFail = fail
        try { if (ws) ws.close() } catch (e) {}
        if (!url) return fail('The chat server is not switched on yet.')
        let opened = false
        try { ws = new WebSocket(url) } catch (e) { return fail('Could not reach the chat server.') }
        ws.onopen = () => { opened = true }
        ws.onclose = () => {
            if (!alive) return
            if (!opened) { if (onFail) fail('Could not reach the chat server. Try again later.'); return }
            if (mode !== 'name') { try { feed && addToFeed(bar([['Connection lost.', true]])) } catch (e) {} showName('The connection was lost.') }
        }
        ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data) } catch (err) { return }; handle(m) }
    }

    function handle(m) {
        if (m.t === 'hello') { send({ t: 'name', name: pendingName }); return }
        if (m.t === 'error') {
            if (m.field === 'name') { onFail && onFail(m.msg); try { ws.close() } catch (e) {} }
            else if (mode === 'chat' && feed) addToFeed(bar([[m.msg, true]]))
            else if (mode === 'lobby') showLobby(m.msg)
            return
        }
        if (m.t === 'named') { me = { name: m.name, color: 0 }; try { localStorage.setItem('pc-name', m.name) } catch (e) {} ; return }
        if (m.t === 'rooms') { rooms = m.rooms; if (mode === 'name' || mode === 'connecting') { onFail = null; showLobby() } else if (mode === 'lobby') showLobby(); return }
        if (m.t === 'joined') { room = m.room; me = m.you; members = m.members; showChat(m.history); return }
        if (mode !== 'chat' || !feed) return
        if (m.t === 'enter') { members.push({ name: m.name, color: m.color }); drawMembers(); addToFeed(bar([['Now entering ', true], [m.name]])) }
        else if (m.t === 'exit') { members = members.filter((x) => x.name !== m.name); drawMembers(); addToFeed(bar([['Now leaving ', true], [m.name]])) }
        else if (m.t === 'msg') addToFeed(messageNode(m))
    }

    // =================== 2. LOBBY ===================
    function showLobby(message) {
        mode = 'lobby'
        buildTop(false)
        for (const id of ROOMS) {
            const names = (rooms[id] || []).map((u) => u.name)
            const line = bar([['Chat Room ' + id + ': ', true], [names.length ? names.join(', ') : '(nobody yet)']])
            line.style.whiteSpace = 'normal'; line.style.maxHeight = '28px'
            feed.appendChild(line)
        }
        clear(bottom)
        const rows = ROOMS.map((id) => {
            const n = (rooms[id] || []).length
            const row = el('div', 'pc-row' + (id === selectedRoom ? ' sel' : ''), {}, [
                document.createTextNode('Chat Room ' + id),
                el('span', 'who', { text: n + '/16' }),
            ])
            row.addEventListener('click', () => { selectedRoom = id; showLobby(message) })
            row.addEventListener('dblclick', () => send({ t: 'join', room: id }))
            return row
        })
        const join = el('button', 'pc-btn', { text: 'Join', type: 'button' })
        const quit = el('button', 'pc-btn', { text: 'Quit', type: 'button' })
        join.addEventListener('click', () => send({ t: 'join', room: selectedRoom }))
        quit.addEventListener('click', () => { try { ws.close() } catch (e) {} showName() })
        bottom.appendChild(el('div', 'pc-win', {}, [
            el('div', 'pc-title', { text: message || 'Choose a Chat Room to join.' }),
            el('div', 'body', {}, rows),
            el('div', 'pc-foot', {}, [quit, join]),
        ]))
    }

    // =================== 3. CHAT ===================
    let drawCanvas = null, dctx = null, textCanvas = null, tctx = null, cursorOn = true
    function showChat(history) {
        mode = 'chat'
        buildTop(true)
        feed.appendChild(bar([['Now entering ', true], [me.name + ' (you)']]))
        for (const m of history || []) feed.appendChild(messageNode(m))
        for (const m of members) if (m.name !== me.name) { /* people already here are in the member bar */ }
        feed.scrollTop = feed.scrollHeight
        typed = ''; undo = []
        buildComposer()
    }

    function buildComposer() {
        clear(bottom)
        const box = el('div', 'pc-box')
        textCanvas = el('canvas', '', { width: DRAW_W, height: DRAW_H })
        drawCanvas = el('canvas', 'draw', { width: DRAW_W, height: DRAW_H })
        tctx = textCanvas.getContext('2d')
        dctx = drawCanvas.getContext('2d', { willReadFrequently: true })
        box.append(textCanvas, drawCanvas)
        const tab = el('div', 'pc-tab', { text: me.name, style: { '--c': colorOf(me.color), zIndex: 2, pointerEvents: 'none' } })
        box.appendChild(tab)
        bottom.appendChild(box)

        // ---- left tool bar ----
        const tools = el('div', 'pc-tools')
        const mk = (label, top, title, fn) => { const b = el('button', 'pc-tool', { text: label, title, type: 'button', style: { top: top + 'px' } }); b.addEventListener('click', fn); tools.appendChild(b); return b }
        mk('▲', 2, 'scroll up', () => feed.scrollBy({ top: -40, behavior: 'smooth' }))
        mk('▼', 17, 'scroll down', () => feed.scrollBy({ top: 40, behavior: 'smooth' }))
        const pen = mk('✎', 36, 'pen', () => { tool.eraser = false; sync() })
        const eraser = mk('⎕', 51, 'eraser', () => { tool.eraser = true; sync() })
        const sizeBtn = mk('●', 70, 'pen size', () => togglePop('size'))
        const colorBtn = mk('', 85, 'colour', () => togglePop('color')); colorBtn.style.background = tool.color
        mk('↶', 104, 'undo', doUndo)
        mk('✕', 119, 'clear drawing', clearDrawing)
        bottom.appendChild(tools)
        const sync = () => { pen.classList.toggle('on', !tool.eraser); eraser.classList.toggle('on', tool.eraser); colorBtn.style.background = tool.color; sizeBtn.style.fontSize = (6 + Math.min(tool.size, 10)) + 'px' }
        sync()

        const x = el('button', 'pc-x', { text: '×', title: 'leave this room', type: 'button' })
        x.addEventListener('click', () => { send({ t: 'leave' }) })
        bottom.appendChild(x)

        // ---- pop-ups for colour and size ----
        let pop = null
        function togglePop(kind) {
            const same = pop && pop.dataset.kind === kind
            if (pop) { pop.remove(); pop = null }
            if (same) return
            pop = el('div', 'pc-pop'); pop.dataset.kind = kind
            if (kind === 'color') {
                for (const c of PALETTE) {
                    const sw = el('span', 'pc-sw' + (c === tool.color ? ' on' : ''), { style: { background: c } })
                    sw.addEventListener('click', () => { tool.color = c; tool.eraser = false; sync(); togglePop('color') })
                    pop.appendChild(sw)
                }
                const custom = el('input', '', { type: 'color', value: tool.color, style: { width: '40px', height: '18px', border: '0', padding: '0', background: 'none' } })
                custom.addEventListener('input', () => { tool.color = custom.value; tool.eraser = false; sync() })
                pop.append(el('label', '', { text: ' any colour: ' }), custom)
            } else {
                const range = el('input', '', { type: 'range', min: '1', max: '14', value: String(tool.size) })
                const demo = el('canvas', '', { width: 120, height: 30, style: { display: 'block', marginTop: '8px', border: '1px solid #ddd', background: '#fff' } })
                const paintDemo = () => { const g = demo.getContext('2d'); g.clearRect(0, 0, 120, 30); g.fillStyle = tool.eraser ? '#999' : tool.color; stampLine(g, 12, 15, 108, 15, tool.size) }
                range.addEventListener('input', () => { tool.size = +range.value; sync(); paintDemo() })
                pop.append(el('label', '', { text: 'Pen size: ' }), range, demo)
                paintDemo()
            }
            bottom.appendChild(pop)
        }

        // ---- keyboard ----
        buildKeyboard(bottom, togglePop)
        // ---- drawing ----
        wireDrawing()
        renderText()
        if (!cursorTimer) cursorTimer = setInterval(() => { cursorOn = !cursorOn; if (mode === 'chat') renderText() }, 520)
    }
    let cursorTimer = null

    // ---- the pen: stamps little discs along the line, so lines are crisp and any size works ----
    function stamp(g, x, y, size) {
        if (size <= 1) { g.fillRect(Math.round(x), Math.round(y), 1, 1); return }
        const r = size / 2, cx = Math.round(x), cy = Math.round(y)
        for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
            const span = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) + 0.5)
            if (span >= 0) g.fillRect(cx - span, cy + dy, span * 2 + (size % 2 ? 1 : 0) || 1, 1)
        }
    }
    function stampLine(g, x0, y0, x1, y1, size) {
        const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)))
        for (let i = 0; i <= steps; i++) stamp(g, x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, size)
    }
    function wireDrawing() {
        let down = false, last = null
        const point = (e) => { const r = drawCanvas.getBoundingClientRect(); return [(e.clientX - r.left) * DRAW_W / r.width, (e.clientY - r.top) * DRAW_H / r.height] }
        const style = () => {
            dctx.globalCompositeOperation = tool.eraser ? 'destination-out' : 'source-over'
            dctx.fillStyle = tool.eraser ? '#000' : tool.color
        }
        drawCanvas.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return
            e.preventDefault()
            drawCanvas.setPointerCapture(e.pointerId)
            undo.push(dctx.getImageData(0, 0, DRAW_W, DRAW_H)); if (undo.length > 25) undo.shift()
            down = true; last = point(e); style()
            stamp(dctx, last[0], last[1], tool.eraser ? tool.size * 2 : tool.size)
        })
        drawCanvas.addEventListener('pointermove', (e) => {
            if (!down) return
            const p = point(e); style()
            stampLine(dctx, last[0], last[1], p[0], p[1], tool.eraser ? tool.size * 2 : tool.size)
            last = p
        })
        const up = () => { down = false }
        drawCanvas.addEventListener('pointerup', up)
        drawCanvas.addEventListener('pointercancel', up)
    }
    function doUndo() { const img = undo.pop(); if (img) { dctx.globalCompositeOperation = 'source-over'; dctx.putImageData(img, 0, 0) } }
    function clearDrawing() { undo.push(dctx.getImageData(0, 0, DRAW_W, DRAW_H)); dctx.clearRect(0, 0, DRAW_W, DRAW_H) }

    // ---- the typed text (drawn on its own layer: first line starts after the name tab) ----
    function layout(g, text) {
        g.font = '11px "Trebuchet MS", Verdana, Arial, sans-serif'
        const lines = []
        const room = () => DRAW_W - 6 - (lines.length === 0 ? TAB_W : 0)
        for (const para of text.split('\n')) {
            let line = ''
            for (const word of para.split(/(?<= )/)) {
                if (g.measureText(line + word).width <= room()) { line += word; continue }
                if (line) { lines.push(line); line = '' }
                let rest = word                                   // a word wider than the box is cut into pieces
                while (g.measureText(rest).width > room()) {
                    let cut = rest.length - 1
                    while (cut > 1 && g.measureText(rest.slice(0, cut)).width > room()) cut--
                    lines.push(rest.slice(0, cut)); rest = rest.slice(cut)
                }
                line = rest
            }
            lines.push(line)
        }
        return lines
    }
    function paintText(g, text, withCursor) {
        g.clearRect(0, 0, DRAW_W, DRAW_H)
        g.fillStyle = '#000'; g.textBaseline = 'middle'
        const lines = layout(g, text + (withCursor ? '_' : ''))
        lines.slice(0, DRAW_H / LINE).forEach((ln, i) => g.fillText(ln, 3 + (i === 0 ? TAB_W : 0), i * LINE + LINE / 2 + 1))
        return Math.min(lines.length, DRAW_H / LINE)
    }
    function renderText() { if (tctx) paintText(tctx, typed, cursorOn) }

    // ---- the on-screen keyboard (as on the DS) ----
    let shift = false, caps = false
    function buildKeyboard(host, togglePop) {
        const kb = el('div', 'pc-kb')
        const rowsDef = [
            { y: 0, x: 0, keys: '1234567890-='.split('') },
            { y: 14, x: 9, keys: 'qwertyuiop'.split(''), tail: ['⌫', 'back'] },
            { y: 28, x: 0, head: ['CAPS', 'caps'], keys: 'asdfghjkl'.split(''), tail: ['↵', 'enter'] },
            { y: 42, x: 0, head: ['SHIFT', 'shift'], keys: 'zxcvbnm,./'.split('') },
            { y: 56, x: 30, keys: [';', "'"] },
        ]
        const keyEls = []
        const addKey = (label, x, y, w, action) => {
            const k = el('button', 'pc-key', { text: label, type: 'button', style: { left: x + 'px', top: y + 'px', width: w + 'px' } })
            k.addEventListener('pointerdown', (e) => e.preventDefault())
            k.addEventListener('click', action)
            kb.appendChild(k); return k
        }
        const press = (ch) => {
            if (typed.length >= MAX_TEXT) return
            typed += (shift || caps) ? ch.toUpperCase() : ch
            if (shift) { shift = false; refresh() }
            renderText()
        }
        let capsKey, shiftKey
        const refresh = () => { capsKey.classList.toggle('on', caps); shiftKey.classList.toggle('on', shift); for (const [k, ch] of keyEls) k.textContent = (shift || caps) ? ch.toUpperCase() : ch }
        for (const r of rowsDef) {
            let x = r.x
            if (r.head) {
                const k = addKey(r.head[0], x, r.y, r.head[1] === 'caps' ? 22 : 24, () => { if (r.head[1] === 'caps') caps = !caps; else shift = !shift; refresh() })
                if (r.head[1] === 'caps') capsKey = k; else shiftKey = k
                k.style.fontSize = '6px'
                x += r.head[1] === 'caps' ? 23 : 25
            }
            for (const ch of r.keys) { const k = addKey(ch, x, r.y, 14, () => press(ch)); keyEls.push([k, ch]); x += 15 }
            if (r.tail) addKey(r.tail[0], x, r.y, 24, r.tail[1] === 'back' ? () => { typed = typed.slice(0, -1); renderText() } : () => { if (typed.length < MAX_TEXT) { typed += '\n'; renderText() } })
        }
        addKey('SPACE', 62, 56, 70, () => press(' ')).style.fontSize = '6px'
        addKey('[', 135, 56, 14, () => press('[')); addKey(']', 150, 56, 14, () => press(']'))
        host.appendChild(kb)

        const side = el('div', 'pc-side-keys')
        const sendBtn = el('button', 'pc-big', { type: 'button', style: { top: '0' }, innerHTML: '' })
        sendBtn.appendChild(document.createTextNode('⬆ SEND'))
        const clearBtn = el('button', 'pc-big', { type: 'button', style: { top: '29px' }, text: '⬇ CLEAR' })
        const colorBtn = el('button', 'pc-big', { type: 'button', style: { top: '58px' }, text: 'COLOUR' })
        sendBtn.addEventListener('click', sendMessage)
        clearBtn.addEventListener('click', () => { typed = ''; clearDrawing(); renderText() })
        colorBtn.addEventListener('click', () => togglePop('color'))
        side.append(sendBtn, clearBtn, colorBtn)
        kb.appendChild(side)
        kb.style.width = DRAW_W + 2 + 'px'
        side.style.right = '0'
    }

    // ---- sending: bake the text + the drawing into one small PNG ----
    function sendMessage() {
        if (mode !== 'chat') return
        const out = document.createElement('canvas'); out.width = DRAW_W; out.height = DRAW_H
        const g = out.getContext('2d')
        const textLines = typed.trim() ? paintText(g, typed, false) : 0
        g.globalCompositeOperation = 'source-over'
        g.drawImage(drawCanvas, 0, 0)
        // how tall is the ink? (a whole number of lines, at least one)
        const px = g.getImageData(0, 0, DRAW_W, DRAW_H).data
        let lowest = -1
        for (let y = DRAW_H - 1; y >= 0 && lowest < 0; y--) for (let x = 0; x < DRAW_W; x++) if (px[(y * DRAW_W + x) * 4 + 3] > 0) { lowest = y; break }
        if (lowest < 0 && !textLines) return                         // nothing written
        const lines = Math.max(1, textLines, Math.ceil((lowest + 1) / LINE))
        const trimmed = document.createElement('canvas'); trimmed.width = DRAW_W; trimmed.height = lines * LINE
        trimmed.getContext('2d').drawImage(out, 0, 0)
        send({ t: 'say', text: typed.slice(0, MAX_TEXT), img: trimmed.toDataURL('image/png') })
        typed = ''; undo = []
        dctx.globalCompositeOperation = 'source-over'; dctx.clearRect(0, 0, DRAW_W, DRAW_H)
        renderText()
    }

    // keyboard: type with your own keys too
    function onKey(e) {
        if (mode !== 'chat' || e.ctrlKey || e.metaKey || e.altKey) return
        const tag = (e.target && e.target.tagName) || ''
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return
        e.stopPropagation()   // what you type here is for the chat only: the rest of the page does not see it
        if (e.key === 'Enter') { e.preventDefault(); sendMessage() }
        else if (e.key === 'Backspace') { e.preventDefault(); typed = typed.slice(0, -1); renderText() }
        else if (e.key.length === 1 && typed.length < MAX_TEXT) { e.preventDefault(); typed += e.key; renderText() }
    }
    window.addEventListener('keydown', onKey, true)

    // =================== end ===================
    function destroy() {
        alive = false
        clearInterval(cursorTimer)
        window.removeEventListener('keydown', onKey, true)
        window.removeEventListener('resize', fit)
        try { ws && ws.close() } catch (e) {}
        root.remove()
    }

    showName()
    return { destroy }
}
