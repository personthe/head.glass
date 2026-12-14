/* ===================== STORE MAN TRY-ON =====================
   Reads the product tags set in Shopify (product metafields):
     custom.wear_slot     short | longsleeve | hat | object
     custom.overlay_image (optional) a picture to use instead of the variant's own picture
   and puts the picture on Store Man when TRY ON is pressed in the product popup.
   By default the picture is the one for the colour (variant) picked in the popup.
   Everything is measured in the 1000 x 1000 space of storemanMAIN.png. */
(function () {
  var HAND = "url('" + location.origin + "/mouse/mouse2.png'), pointer";   // the site's own hand cursor
  var SHOP = '429304.myshopify.com';
  var TOKEN = '15398241e154b6070c382b52868c82de';      // the same public storefront token the shop already uses
  var API = 'https://' + SHOP + '/api/2026-07/graphql.json';

  // where each kind of item goes (tune live: dress.slots.hat.w = 320; dress.redraw())
  var SLOTS = {
    short:      { group: 'top',    cx: 500, top: 336,    w: 270 },
    longsleeve: { group: 'top',    cx: 500, top: 336,    w: 330, hideArms: true },
    hat:        { group: 'hat',    cx: 500, bottom: 150, w: 280 },
    object:     { group: 'object', cx: 905, cy: 440,     w: 190 }
  };
  var ARMS = { fromX: 0.425, y0: 0.33, y1: 0.52 };       // longsleeve: his arms outside this x (and between these heights) are hidden
  var PAD = { x: 200, y: 400 };                          // spare room round his picture on every layer, so big hats / held things are never cut off
  // Each ITEM (a product, all its colours together) can have its own fit, saved in devSettings.json ("shop" -> "clothes/fits").
  // Shirts also get a round cut-out at the neck that takes away the inside of the collar / tag so his neck shows instead:
  // its size and place are worked out from each shirt picture, and these only nudge it.
  var CUT_DEFAULTS = { cutBehind: false, cutOn: true, cutShift: 0, cutWiden: 1, cutDeepen: 1, cutLift: 0 };
  var fits = {};                                          // product title (lower case) -> only the values that differ from the defaults
  var GROUPS = { back: -1, top: 5, hat: 6, object: 7 };   // back = behind Store Man himself            // stacking order of the layers

  var products = null, loading = false, tries = 0, cutTmp = null;
  var worn = {};                                          // group -> { key, title, slot, canvas }
  var layers = {};

  fetch('./devSettings.json?v=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : {}; })
    .then(function (all) { var f = all && all.shop && all.shop['clothes/fits']; if (f && typeof f === 'object') { fits = f; redraw(); } })
    .catch(function () {});

  function baseFor(slotName) {
    var o = Object.assign({}, SLOTS[slotName]);
    if (o.group === 'top') Object.assign(o, CUT_DEFAULTS);
    return o;
  }
  function effective(w) { return Object.assign(baseFor(w.slot), fits[w.title] || {}); }
  function notifyWorn() { if (api.onWornChange) { try { api.onWornChange(); } catch (e) { console.warn(e); } } }

  /* ---------- the tags, from Shopify ---------- */
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function load() {
    if (products || loading || tries > 4) return;
    loading = true; tries++;
    var q = '{ products(first:100){ nodes{ title ' +
      'wearSlot: metafield(namespace:"custom", key:"wear_slot"){ value } ' +
      'overlay: metafield(namespace:"custom", key:"overlay_image"){ reference{ ... on MediaImage{ image{ url } } } } ' +
      'variants(first:100){ nodes{ selectedOptions{ name value } image{ url } } } } } }';
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': TOKEN }, body: JSON.stringify({ query: q }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var nodes = j && j.data && j.data.products && j.data.products.nodes;
        if (!nodes) throw new Error(JSON.stringify(j && j.errors || j));
        var map = {};
        nodes.forEach(function (p) {
          map[norm(p.title)] = {
            slot: p.wearSlot && p.wearSlot.value,
            override: p.overlay && p.overlay.reference && p.overlay.reference.image && p.overlay.reference.image.url,
            variants: p.variants.nodes
          };
        });
        products = map; loading = false;
      })
      .catch(function (e) { loading = false; console.warn('[try-on] could not read the product tags', e); });
  }

  /* ---------- the popup: a TRY ON button ---------- */
  function hiRes(src) { return (src || '').replace(/_\d+x\d*(?=\.\w+(\?|$))/, '').replace(/^\/\//, 'https://'); }

  function chosen(d) {                                    // the options picked in the popup
    var o = {};
    d.querySelectorAll('.shopify-buy__option-select').forEach(function (b) {
      var l = b.querySelector('.shopify-buy__option-select__label'), s = b.querySelector('select');
      if (l && s) o[norm(l.textContent)] = norm(s.value);
    });
    return o;
  }
  function pictureFor(d, info) {
    if (info.override) return info.override;                // uploaded overlay wins
    var main = d.querySelector('.shopify-buy__product__variant-img');   // the picture being looked at: follows the colour pictures and the option menus
    if (main && main.getAttribute('src')) return hiRes(main.getAttribute('src'));
    var pick = chosen(d), found = null;
    info.variants.forEach(function (v) {
      if (found || !v.image) return;
      var ok = v.selectedOptions.every(function (so) { return pick[norm(so.name)] === undefined || pick[norm(so.name)] === norm(so.value); });
      if (ok) found = v.image.url;
    });
    return found;
  }
  function popupInfo(d) {
    var t = d.querySelector('.shopify-buy__product__title');
    if (!t || !products) return null;
    var info = products[norm(t.textContent)];
    return info && SLOTS[info.slot] ? { title: norm(t.textContent), info: info } : null;
  }

  function wire(d) {
    if (!d.__tryOnStyle) {
      d.__tryOnStyle = true;
      var st = d.createElement('style');
      st.textContent = '.tryon-btn{display:block;width:100%;box-sizing:border-box;margin:10px 0 0;font:700 18px Arial,Helvetica,sans-serif;letter-spacing:.5px;color:#000;background:#9ff5ff;border:2px solid #111;border-radius:0;min-height:52px;box-shadow:3px 3px 0 #111;transition:transform .08s,box-shadow .08s,background .15s}' +
        '.tryon-btn:hover{background:#6fe9f7}.tryon-btn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 #111}.tryon-btn.on{background:#fe91ff}';
      d.head.appendChild(st);
    }
    var pop = popupInfo(d), btn = d.getElementById('tryon-btn');
    if (!pop) { if (btn) btn.remove(); return; }
    var wrap = d.querySelector('.shopify-buy__btn-wrapper');
    if (!wrap) return;
    if (!btn) {
      btn = d.createElement('button'); btn.id = 'tryon-btn'; btn.type = 'button'; btn.className = 'tryon-btn';
      wrap.insertAdjacentElement('afterend', btn);
      btn.addEventListener('click', function () {
        var p = popupInfo(d); if (!p) return;
        var url = pictureFor(d, p.info);
        if (url) toggle(p.title, p.info.slot, url);
        var close = d.querySelector('.shopify-buy__btn--close');   // close the popup so he can be seen
        if (close) close.click();
      });
    }
    var slot = SLOTS[pop.info.slot], w = worn[slot.group], url = pictureFor(d, pop.info);
    var isOn = !!(w && w.key === pop.title + '|' + url);
    btn.classList.toggle('on', isOn);
    btn.textContent = isOn ? 'TAKE OFF' : 'TRY ON';
  }

  /* ---------- drawing on Store Man ---------- */
  function layer(group) {
    if (layers[group] && layers[group].isConnected) return layers[group];
    var box = document.querySelector('.manbox'); if (!box) return null;
    var c = document.createElement('canvas'); c.width = 1000 + PAD.x * 2; c.height = 1000 + PAD.y * 2; c.className = 'manclothes';
    c.style.cssText = 'position:absolute;left:' + (-PAD.x * 0.7) + 'px;top:' + (-PAD.y * 0.7) + 'px;width:' + (c.width * 0.7) + 'px;height:' + (c.height * 0.7) + 'px;pointer-events:none;z-index:' + GROUPS[group];
    c.getContext('2d', { willReadFrequently: true });         // (we read single pixels from it for the click / hover tests)
    box.appendChild(c); layers[group] = c; return c;
  }

  // trims the empty margin round the picture and takes a plain white/grey backdrop away (if it has one)
  function prepare(img) {
    var s = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    var w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
    var data;
    try { data = g.getImageData(0, 0, w, h); } catch (e) { return img; }          // picture can't be read: use it as it is
    var px = data.data, i;
    var corner = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
    var opaqueCorners = corner.every(function (k) { return px[k + 3] > 250; });
    if (opaqueCorners) {                                                            // a solid backdrop: flood it away from the edges
      var r0 = px[0], g0 = px[1], b0 = px[2], TOL = 30, seen = new Uint8Array(w * h), q = [];
      function near(k) { return Math.abs(px[k] - r0) < TOL && Math.abs(px[k + 1] - g0) < TOL && Math.abs(px[k + 2] - b0) < TOL; }
      for (i = 0; i < w; i++) { q.push(i, (h - 1) * w + i); }
      for (i = 0; i < h; i++) { q.push(i * w, i * w + w - 1); }
      while (q.length) {
        var p = q.pop(); if (seen[p]) continue; seen[p] = 1;
        if (!near(p * 4)) continue;
        px[p * 4 + 3] = 0;
        var x = p % w, y = (p / w) | 0;
        if (x > 0) q.push(p - 1); if (x < w - 1) q.push(p + 1); if (y > 0) q.push(p - w); if (y < h - 1) q.push(p + w);
      }
      g.putImageData(data, 0, 0);
    }
    var x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) if (px[(yy * w + xx) * 4 + 3] > 12) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    if (x1 < x0) return c;
    var t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1;
    t.getContext('2d').drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
    t.cutAuto = findCut(px, w, x0, y0, x1, y1);
    return t;
  }

  // where the neck cut-out goes on a shirt picture (in the trimmed picture's own pixels)
  function findCut(px, w, x0, y0, x1, y1) {
    var bw = x1 - x0 + 1, bh = y1 - y0 + 1, x, y;
    var wx0 = x0 + Math.round(bw * 0.28), wx1 = x0 + Math.round(bw * 0.72), wy1 = y0 + Math.round(bh * 0.35);
    function solid(xx, yy) { return px[(yy * w + xx) * 4 + 3] > 12; }
    var hx0 = 1e9, hx1 = -1, hy1 = -1;
    for (y = y0; y < wy1; y++) {                                           // see-through gaps between the two sides of the collar
      var xl = -1, xr = -1;
      for (x = x0; x <= x1; x++) if (solid(x, y)) { xl = x; break; }
      for (x = x1; x >= x0; x--) if (solid(x, y)) { xr = x; break; }
      if (xl < 0 || xl >= xr) continue;
      for (x = Math.max(wx0, xl); x <= Math.min(wx1, xr); x++) if (!solid(x, y)) { if (x < hx0) hx0 = x; if (x > hx1) hx1 = x; if (y > hy1) hy1 = y; }
    }
    if (hx1 > hx0 && hy1 - y0 > 4) {                                       // found a collar opening: cut an oval that fills it, bottom at the front of the collar
      var ry = (hy1 - y0) * 0.9 + 3;
      return { cx: (hx0 + hx1) / 2 - x0, cy: hy1 - y0 - ry + 3, rx: (hx1 - hx0) / 2 + 4, ry: ry };
    }
    return { cx: bw / 2, cy: bh * 0.02, rx: bw * 0.13, ry: bh * 0.09 };     // nothing to go by: a neckline-sized notch at the top middle
  }

  function draw(group) {
    var c = layer(group); if (!c) return;
    var g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
    if (group === 'back') {                                // the piece cut out of the shirt, put back BEHIND him (the inside of the collar)
      var tw = worn.top; if (!tw) return;
      var ts = effective(tw), tp = tw.canvas;
      if (!ts.cutOn || !ts.cutBehind || !tp.cutAuto) return;
      var bq = cutTmp || (cutTmp = document.createElement('canvas'));
      bq.width = tp.width; bq.height = tp.height;
      var bg = bq.getContext('2d'), ba = tp.cutAuto;
      bg.fillStyle = '#000'; bg.beginPath();
      bg.ellipse(ba.cx + ts.cutShift * tp.width, ba.cy + ts.cutLift * tp.height, Math.max(1, ba.rx * ts.cutWiden), Math.max(1, ba.ry * ts.cutDeepen), 0, 0, Math.PI * 2); bg.fill();
      bg.globalCompositeOperation = 'source-in'; bg.drawImage(tp, 0, 0);
      var tdw = ts.w, tdh = tdw * tp.height / tp.width;
      var ty = ts.top != null ? ts.top : ts.bottom != null ? ts.bottom - tdh : ts.cy - tdh / 2;
      g.drawImage(bq, ts.cx - tdw / 2 + PAD.x, ty + PAD.y, tdw, tdh);
      return;
    }
    var w = worn[group]; if (!w) return;
    var s = effective(w), p = w.canvas, dw = s.w, dh = dw * p.height / p.width;
    var y = s.top != null ? s.top : s.bottom != null ? s.bottom - dh : s.cy - dh / 2;
    g.imageSmoothingQuality = 'high';
    var src = p;
    if (group === 'top' && s.cutOn && p.cutAuto) {
      var q = cutTmp || (cutTmp = document.createElement('canvas'));
      q.width = p.width; q.height = p.height;
      var qg = q.getContext('2d'), a = p.cutAuto;
      qg.drawImage(p, 0, 0);
      qg.globalCompositeOperation = 'destination-out';
      qg.fillStyle = '#000'; qg.beginPath();
      qg.ellipse(a.cx + s.cutShift * p.width, a.cy + s.cutLift * p.height, Math.max(1, a.rx * s.cutWiden), Math.max(1, a.ry * s.cutDeepen), 0, 0, Math.PI * 2); qg.fill();
      src = q;
    }
    g.drawImage(src, s.cx - dw / 2 + PAD.x, y + PAD.y, dw, dh);
  }
  function arms() {                                       // a longsleeve hides his arms
    var man = document.querySelector('.manimage'); if (!man) return;
    var hide = worn.top && SLOTS[worn.top.slot].hideArms;
    if (!hide) { man.style.clipPath = ''; return; }
    var x = ARMS.fromX * 100, y0 = ARMS.y0 * 100, y1 = ARMS.y1 * 100, X = 100 - x;
    man.style.clipPath = 'polygon(0 0,100% 0,100% ' + y0 + '%,' + X + '% ' + y0 + '%,' + X + '% ' + y1 + '%,100% ' + y1 + '%,100% 100%,0 100%,0 ' + y1 + '%,' + x + '% ' + y1 + '%,' + x + '% ' + y0 + '%,0 ' + y0 + '%)';
  }
  function redraw() { Object.keys(GROUPS).forEach(draw); arms(); }

  function toggle(title, slotName, url) {
    var slot = SLOTS[slotName], key = title + '|' + url;
    if (worn[slot.group] && worn[slot.group].key === key) { worn[slot.group] = null; redraw(); notifyWorn(); return; }
    put(title, slotName, url);
  }
  function put(title, slotName, url) {                    // put it on (an item already on stays on)
    var slot = SLOTS[slotName], key = title + '|' + url;
    if (worn[slot.group] && worn[slot.group].key === key) return;
    var img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = function () {
      worn[slot.group] = { key: key, title: title, slot: slotName, canvas: prepare(img) };
      redraw(); notifyWorn();
      if (window.storeMan && window.storeMan.sayDress) window.storeMan.sayDress();   // he comments on it
    };
    img.onerror = function () { console.warn('[try-on] could not load', url); };
    img.src = url;
  }

  /* ---------- click an item on him to take it off ---------- */
  function itemAt(x, y) {                                  // topmost worn item under the pointer (or null)
    var order = Object.keys(GROUPS).sort(function (a, b) { return GROUPS[b] - GROUPS[a]; });
    for (var i = 0; i < order.length; i++) {
      var group = order[i], c = layers[group];
      if (!worn[group] || !c || !c.isConnected) continue;
      var r = c.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      var px = Math.floor((x - r.left) / r.width * c.width), py = Math.floor((y - r.top) / r.height * c.height);
      try { if (c.getContext('2d').getImageData(px, py, 1, 1).data[3] > 20) return group; } catch (e) {}
    }
    return null;
  }
  var eatClickUntil = 0;
  function inDevWindow(e) { return !!(e.target && e.target.closest && e.target.closest('.shop-dev')); }   // the dev window is never part of this
  window.addEventListener('pointerup', function (e) {
    if (inDevWindow(e)) return;
    var group = itemAt(e.clientX, e.clientY);
    if (!group) return;
    worn[group] = null; redraw(); notifyWorn();
    eatClickUntil = Date.now() + 500;                      // the click that follows must not count as a click on the room behind him
  }, true);
  window.addEventListener('click', function (e) {
    if (inDevWindow(e)) return;
    if (Date.now() < eatClickUntil) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  var moveQueued = false, lastMove = null;
  window.addEventListener('pointermove', function (e) {
    if (inDevWindow(e)) return;
    lastMove = e; if (moveQueued) return; moveQueued = true;               // at most once per frame
    requestAnimationFrame(function () {
      moveQueued = false;
      var man = document.querySelector('.manimage'); if (!man || !lastMove) return;
      man.style.cursor = itemAt(lastMove.clientX, lastMove.clientY) ? HAND : '';
    });
  }, true);

  /* ---------- drag a clothing picture from the shop onto Store Man ---------- */
  var drag = null, ghost = null, tickId = 0;
  function zf() { return window.shopZoom || 1; }
  function frameXY(f, e) {                                 // a pointer position inside a shop frame -> the page's own screen position
    var r = f.getBoundingClientRect(), w = f.contentWindow;
    return { x: r.left + e.clientX * r.width / (w.innerWidth || r.width), y: r.top + e.clientY * r.height / (w.innerHeight || r.height) };
  }
  function overMan(x, y) {
    var man = document.querySelector('.manimage'); if (!man) return false;
    var r = man.getBoundingClientRect();
    return x > r.left + r.width * 0.02 && x < r.left + r.width * 0.98 && y > r.top - r.height * 0.1 && y < r.top + r.height * 0.9;
  }
  function manGlow(on) { var m = document.querySelector('.manimage'); if (m) m.style.filter = on ? 'drop-shadow(0 0 10px #fe91ff) drop-shadow(0 0 3px #fff)' : ''; }
  function tick() {                                        // the copy follows the pointer with a little spring and swing
    if (!ghost || !drag) return;
    var k = 0.2, damp = 0.72;
    drag.vx = (drag.vx + (drag.tx - drag.px) * k) * damp; drag.vy = (drag.vy + (drag.ty - drag.py) * k) * damp;
    drag.px += drag.vx; drag.py += drag.vy;
    var want = Math.max(-40, Math.min(40, drag.vx * 2.2));
    drag.ang += (want - drag.ang) * 0.25;
    var z = zf();
    ghost.style.left = (drag.px / z) + 'px'; ghost.style.top = (drag.py / z) + 'px';
    ghost.style.transform = 'translate(-50%,-38%) rotate(' + drag.ang.toFixed(2) + 'deg) scale(' + (drag.over ? 1.12 : 1) + ')';
    tickId = requestAnimationFrame(tick);
  }
  function endGhost(dropped) {
    cancelAnimationFrame(tickId); manGlow(false);
    var g = ghost; ghost = null; drag = null;
    if (!g) return;
    g.style.transition = 'opacity .18s, transform .18s'; g.style.opacity = '0';
    g.style.transform = g.style.transform.replace(/scale\([^)]*\)/, 'scale(' + (dropped ? 0.4 : 0.7) + ')');
    setTimeout(function () { g.remove(); }, 220);
  }
  function wireDrag(f, d) {
    if (d.__dragWired) return; d.__dragWired = true;
    var st = d.createElement('style');
    st.textContent = '.shopify-buy__product img{-webkit-user-drag:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}';
    d.head.appendChild(st);
    d.addEventListener('dragstart', function (e) { e.preventDefault(); });         // no browser drag-and-drop picture
    d.addEventListener('contextmenu', function (e) { if (e.target && e.target.closest && e.target.closest('.shopify-buy__product-img-wrapper')) e.preventDefault(); });   // long-press must not open the image menu
    d.addEventListener('touchmove', function (e) { if (drag) e.preventDefault(); }, { passive: false, capture: true });   // once a finger is carrying a picture, the list must not scroll
    d.addEventListener('click', function (e) { if (Date.now() < (d.__dragEat || 0)) { e.stopPropagation(); e.preventDefault(); } }, true);
    d.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !products) return;
      var img = e.target && e.target.closest && e.target.closest('.shopify-buy__product-img-wrapper');
      var card = img && img.closest('.shopify-buy__product');
      var pic = card && card.querySelector('.shopify-buy__product__variant-img');
      var t = card && card.querySelector('.shopify-buy__product__title');
      var info = t && products[norm(t.textContent)];
      if (!info || !SLOTS[info.slot] || !pic) return;                               // only things that can be worn
      var pid = e.pointerId, p0 = frameXY(f, e), started = false, touch = e.pointerType === 'touch', timer = 0, last = p0;
      try { pic.setPointerCapture(pid); } catch (er) {}
      function begin(p) {
        started = true; d.documentElement.style.cursor = HAND;
        ghost = document.createElement('div');
        ghost.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;width:84px;height:84px;will-change:transform,left,top;filter:drop-shadow(0 4px 6px rgba(0,0,0,.45))';
        var gi = document.createElement('img'); gi.src = pic.getAttribute('src'); gi.draggable = false;
        gi.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none;user-select:none';
        ghost.appendChild(gi); document.body.appendChild(ghost);
        drag = { px: p0.x, py: p0.y, tx: p.x, ty: p.y, vx: 0, vy: 0, ang: 0, over: false };
        tickId = requestAnimationFrame(tick);
      }
      function stop() {
        clearTimeout(timer);
        d.removeEventListener('pointermove', move, true); d.removeEventListener('pointerup', up, true); d.removeEventListener('pointercancel', up, true);
        try { pic.releasePointerCapture(pid); } catch (er) {}
      }
      function move(ev) {
        if (ev.pointerId !== pid) return;
        var p = frameXY(f, ev);
        last = p;
        if (!started) {
          if (touch) { if (Math.hypot(p.x - p0.x, p.y - p0.y) > 10) stop(); return; }   // finger moved before the hold finished: it is a scroll
          if (Math.hypot(p.x - p0.x, p.y - p0.y) < 7) return;
          begin(p);
        }
        if (drag) { drag.tx = p.x; drag.ty = p.y; drag.over = overMan(p.x, p.y); manGlow(drag.over); }
      }
      function up(ev) {
        if (ev.pointerId !== pid) return;
        stop();
        d.documentElement.style.cursor = '';
        if (!started) return;
        d.__dragEat = Date.now() + 400;                                             // the click that follows a drag must not open the popup
        var p = frameXY(f, ev), dropped = ev.type === 'pointerup' && overMan(p.x, p.y);
        if (dropped) put(norm(t.textContent), info.slot, info.override || hiRes(pic.getAttribute('src')));
        endGhost(dropped);
      }
      d.addEventListener('pointermove', move, true); d.addEventListener('pointerup', up, true); d.addEventListener('pointercancel', up, true);
      if (touch) timer = setTimeout(function () { begin(last); if (navigator.vibrate) { try { navigator.vibrate(18); } catch (er) {} } }, 450);   // press and hold = pick the item up
    }, true);
  }

  /* ---------- REMOVE ALL, above him while he is wearing something ---------- */
  var rmBtn = null;
  function updateRemove() {
    var any = Object.keys(worn).some(function (g) { return worn[g]; });
    if (!any) { if (rmBtn) rmBtn.style.display = 'none'; return; }
    var man = document.querySelector('.manimage'); if (!man) return;
    if (!rmBtn || !rmBtn.isConnected) {
      rmBtn = document.createElement('button'); rmBtn.type = 'button'; rmBtn.textContent = 'REMOVE ALL';
      rmBtn.style.cssText = 'position:fixed;z-index:60;font:700 15px Arial,Helvetica,sans-serif;letter-spacing:.5px;color:#000;background:#fe91ff;border:2px solid #111;border-radius:0;padding:6px 14px;box-shadow:3px 3px 0 #111;cursor:' + HAND + ';white-space:nowrap';
      rmBtn.addEventListener('touchstart', function (e) { e.stopPropagation(); });
      rmBtn.addEventListener('click', function (e) { e.stopPropagation(); api.off(); });
      document.body.appendChild(rmBtn);
    }
    var r = man.getBoundingClientRect(), top = 64;                                  // (1000-space) the top of his head
    if (worn.hat) { var hw = worn.hat, hs = effective(hw), hh = hs.w * hw.canvas.height / hw.canvas.width; top = Math.min(top, hs.bottom - hh); }
    var z = zf(), y = r.top + r.height * top / 1000 - 40;
    rmBtn.style.display = 'block';
    rmBtn.style.left = ((r.left + r.width / 2) / z) + 'px';
    rmBtn.style.top = (Math.max(6, y) / z) + 'px';
    rmBtn.style.transform = 'translateX(-50%)';
  }
  setInterval(updateRemove, 120);

  function scan() {
    load();
    if (!products) return;
    document.querySelectorAll('#collection-component-1687254827412 iframe').forEach(function (f) {
      var d; try { d = f.contentDocument; } catch (e) { return; }
      if (d && d.body && d.head) wireDrag(f, d);
    });
    document.querySelectorAll('iframe[name="frame-modal"]').forEach(function (f) {
      var d; try { d = f.contentDocument; } catch (e) { return; }
      if (d && d.body) wire(d);
    });
  }
  setInterval(scan, 500);

  var api = window.dress = {
    slots: SLOTS, arms: ARMS, redraw: redraw,
    wear: toggle,                                         // wear(title, slot, pictureUrl): the same as TRY ON (handy for testing)
    onWornChange: null,                                   // the dev window listens here
    onFitsChange: null,                                   // ...and here, to save
    off: function () { worn = {}; redraw(); notifyWorn(); },
    get worn() { return Object.keys(worn).map(function (k) { return worn[k] && worn[k].key; }); },
    get tags() { return products; },
    get fits() { return fits; },
    // what is on him now, with the numbers the dev window shows for each
    wornItems: function () {
      return Object.keys(worn).filter(function (g) { return worn[g]; }).map(function (g) {
        var w = worn[g], e = effective(w), v = { w: e.w, cx: e.cx };
        if (e.top != null) v.top = e.top; if (e.bottom != null) v.bottom = e.bottom; if (e.cy != null) v.cy = e.cy;
        if (g === 'top') { v.cutBehind = e.cutBehind; v.cutOn = e.cutOn; v.cutShift = e.cutShift; v.cutWiden = e.cutWiden; v.cutDeepen = e.cutDeepen; v.cutLift = e.cutLift; }
        return { title: w.title, slot: w.slot, group: g, values: v };
      });
    },
    // keep only what differs from the defaults, for every colour of that item
    setFit: function (title, values) {
      var slot = null; Object.keys(worn).forEach(function (g) { if (worn[g] && worn[g].title === title) slot = worn[g].slot; });
      if (!slot) return;
      var base = baseFor(slot), diff = {};
      Object.keys(values).forEach(function (k) { if (values[k] !== base[k]) diff[k] = values[k]; });
      if (Object.keys(diff).length) fits[title] = diff; else delete fits[title];
      redraw();
      if (api.onFitsChange) api.onFitsChange();
    },
    resetFit: function (title) { delete fits[title]; redraw(); if (api.onFitsChange) api.onFitsChange(); }
  };
})();
