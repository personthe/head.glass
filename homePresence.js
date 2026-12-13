// The home room, with other people in it.
// Everybody who is looking at the room can see the visitors who are walking about in it (first-person mode), as see-through figures with no names.
// Nothing from the chat room is ever sent here - only where people are standing. (server/chat-core.mjs: home-join / home)
export function startHomePresence({ url, onAll = () => {}, onMove = () => {}, onGone = () => {} } = {}) {
    let ws = null, alive = true, retry = null, tries = 0, last = null, lastSent = 0
    function open() {
        if (!alive) return
        try { ws = new WebSocket(url) } catch (e) { return }
        ws.onopen = () => { tries = 0; ws.send(JSON.stringify({ t: 'home-join' })); if (last !== undefined && last !== null) ws.send(JSON.stringify({ t: 'home', p: last })) }
        ws.onmessage = (ev) => {
            let m; try { m = JSON.parse(ev.data) } catch (e) { return }
            if (m.t === 'home-all') onAll(m.list || [])
            else if (m.t === 'home') onMove(m.id, m.p)
            else if (m.t === 'home-gone') onGone(m.id)
            else if (m.t === 'banned') stop()
        }
        ws.onclose = (ev) => {
            onAll([])
            if (!alive || ev.code === 4003) return
            retry = setTimeout(open, Math.min(30000, 2000 * 2 ** Math.min(tries++, 4)))
        }
        ws.onerror = () => {}
    }
    function stop() {
        alive = false
        clearTimeout(retry)
        try { ws && ws.close() } catch (e) {}
        onAll([])
    }
    // p = [x, y, z, yaw] while walking, null when not
    function sendPos(p) {
        last = p
        const now = performance.now()
        if (p && now - lastSent < 70) return
        lastSent = now
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'home', p }))
    }
    open()
    return { stop, sendPos }
}
