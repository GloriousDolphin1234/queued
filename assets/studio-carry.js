/* Carrying things with the mouse or a finger: covers to any place, rows, cover rows and styles from the shelf, photos from the desktop.
 * Nothing on the page is rebuilt while something is in the hand: places are measured once, only transforms change, and the drop is one edit. */
(() => {
  'use strict';
  const S = window.Studio, { $, h } = S, canvas = $('canvas'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  S.carrying = false;

  // ---- Putting a thing in its place, by drag, tap or keyboard. spot: { at: place among the blocks } or { group, index } ----
  // item: { row: id } moves one, { name, s } makes a row (whole: a row as it was, cover: its cover), { group, shape, rows } makes a heading with covers.
  S.put = (item, spot = {}) => {
    const st = S.profile().state, moved = item.row && st.rows.find((r) => r.i === item.row), made = []; let sel = '';
    const text = moved ? '' : item.group != null ? `Added ${item.group}` : `Added ${item.name}`;
    const row = (x, g) => { const i = S.newRowId(g ? `${g} ${x.name}` : x.name), r = x.whole ? { ...x.whole } : x.s.length ? S.rowFrom(x) : { n: x.name, t: 'movie', s: [] }; delete r.g; made.push(...x.s); return { ...r, i, ...(g ? { g } : {}) }; };
    S.edit((p) => {
      const all = S.blocks(p.state); let l;
      if (item.group != null) { const g = S.freeHeading(item.group), ids = new Set(p.state.rows.map((r) => r.i)); l = item.rows.map((x) => { const r = row(x, g); let i = r.i, n = 2; while (ids.has(i)) i = `${r.i}-${n++}`; ids.add(i); return { ...r, i }; }); S.setShape(p.state, g, item.shape || 'wide'); sel = 'g:' + g; }
      else { const r = moved ? { ...moved } : row(item, spot.group); if (spot.group) r.g = spot.group; else delete r.g; l = [r]; sel = 'r:' + r.i; }
      if (spot.group) { const b = all.find((x) => x.title === spot.group); let at = spot.index == null ? b.rows.length : spot.index; const was = moved ? b.rows.findIndex((r) => r.i === moved.i) : -1; if (was >= 0) b.rows.splice(was, 1); b.rows.splice(at, 0, ...l); if (moved && was < 0) for (const x of all) if (x !== b) x.rows = x.rows.filter((r) => r.i !== moved.i); }
      else { const at = spot.at == null ? all.length : spot.at; if (moved) for (const x of all) x.rows = x.rows.filter((r) => r.i !== moved.i); all.splice(at, 0, { rows: l }); }
      p.state.rows = all.flatMap((b) => b.rows); (moved ? [] : item.rows || [item]).forEach((x, i) => { if (x.cover) p.covers[l[i].i] = { ...x.cover }; }); if (item.wear && !p.look) l.forEach((r, i) => { p.covers[r.i] = S.dressed(r, { theme: item.wear }, [i, l.length]); }); l.forEach((r) => S.matchNew(p, r.i, l.map((x) => x.i)));
    }, text);
    if (made.length) S.load(made).then(S.refresh); return sel;
  };

  // ---- The hand ----
  // o: { kind: 'cover' | 'row' | 'group' | 'style', el (what is lifted), ghost: () => element, look, item, begin() }
  function carry(e, o) {
    if (e.button || S.carrying) return;
    const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType !== 'mouse'; let x = x0, y = y0, on = false, ghost, raf = 0, spot = null, sig = '', secs = [], line, dx = 0, dy = 0, gw = 0, gh = 0;
    const own = o.kind === 'cover' ? o.el : null, home = own && own.closest('.sec'); let joint = null, rest = 0, rx = 0, ry = 0;
    const track = (v) => { if (v.pointerId === e.pointerId) { x = v.clientX; y = v.clientY; } };
    const wait = (v) => { if (v.pointerId !== e.pointerId) return; track(v); if (Math.hypot(x - x0, y - y0) > 6) { if (touch) quit(v); else begin(); } };
    const quit = (v) => { if (v && v.pointerId !== e.pointerId) return; clearTimeout(hold); removeEventListener('pointermove', wait); removeEventListener('pointerup', quit); removeEventListener('pointercancel', quit); if (!on) removeEventListener('touchmove', still); };
    const still = (v) => { if (on && v.cancelable) v.preventDefault(); };
    const hold = touch ? setTimeout(begin, 340) : 0;
    addEventListener('pointermove', wait); addEventListener('pointerup', quit); addEventListener('pointercancel', quit); addEventListener('touchmove', still, { passive: false });

    function begin() {
      on = S.carrying = true; quit(); if (navigator.vibrate && touch) navigator.vibrate(12); if (S.placeTools) $('tools').hidden = true;
      const pic = own ? own.querySelector('.cover') : o.el, b = pic.getBoundingClientRect(); ghost = h('div', { class: `ghost-card ${o.kind}`, 'aria-hidden': 'true' }, o.ghost()); gw = own ? b.width : Math.min(b.width, 230); gh = b.height * gw / b.width; ghost.style.width = `${gw}px`; dx = (x0 - b.left) * gw / b.width; dy = Math.min((y0 - b.top) * gw / b.width, gh); document.body.append(ghost);
      if (own) own.classList.add('lifted'); document.documentElement.classList.add('sorting'); document.body.classList.add('carrying'); document.body.dataset.carry = o.kind;
      line = h('div', { class: 'land', 'aria-hidden': 'true', hidden: true }, h('span')); canvas.append(line); if (o.begin) o.begin();
      secs = [...canvas.querySelectorAll('.sec')].map((el) => { const r = el.getBoundingClientRect(), rail = el.querySelector('.rail'), q = rail && rail.getBoundingClientRect(); return { el, rail, key: el.dataset.key, head: el.classList.contains('heading'), top: r.top + scrollY, bottom: r.bottom + scrollY, left: q ? q.left : 0, tiles: el.classList.contains('heading') ? [...rail.querySelectorAll('.tile')].map((t) => ({ el: t, x: t.offsetLeft, w: t.offsetWidth, y: 0 })) : [] }; });
      addEventListener('pointermove', track); addEventListener('pointerup', drop); addEventListener('pointercancel', cancel); addEventListener('keydown', esc, true); raf = requestAnimationFrame(tick);
    }
    const esc = (v) => { if (v.key === 'Escape') { v.preventDefault(); v.stopPropagation(); finish(null); } }, cancel = (v) => { if (v.pointerId === e.pointerId) finish(null); };
    const drop = (v) => { if (v.pointerId !== e.pointerId) return; track(v); look(true); finish(spot); };

    // Where it would land from here.
    function find() {
      const area = $('edit').getBoundingClientRect(); if (!S.wide() || x < area.right) { /* over the screen */ } else return null;
      const py = y + scrollY; if (!secs.length) return o.kind === 'style' ? { all: true } : { at: 0 };
      let i = secs.findIndex((s) => py < s.bottom); if (i < 0) i = secs.length - 1; const s = secs[i];
      if (o.kind === 'style') {
        if (!s.head || py < s.top) return py < secs[0].top ? { all: true } : { none: true }; const cx = x - s.left + s.rail.scrollLeft, t = s.rail.getBoundingClientRect().top <= y && s.tiles.find((t) => cx >= t.x && cx <= t.x + t.w); return t ? { tile: t.el, sec: s } : { sec: s };
      }
      if (o.kind !== 'group' && o.kind !== 'move' && s.head && py > s.top + 8 && py < s.bottom - 4) {
        const cx = x - dx + gw / 2 - s.left + s.rail.scrollLeft, l = s.tiles.filter((t) => t.el !== own); let k = l.findIndex((t) => cx < t.x + t.w / 2); if (k < 0) k = l.length; return { sec: s, index: k };
      }
      return { at: py > (s.top + s.bottom) / 2 ? i + 1 : i };
    }
    const gap = () => (own ? own.offsetWidth : 160);
    let shown = [];
    // Room between the covers of s at k. Where the cover came from closes up, wherever it goes.
    function open(s, k) {
      for (const q of secs) {
        if (q !== s && q.el !== home && !q.moved) continue; q.moved = q === s || q.el === home; const from = own ? q.tiles.findIndex((t) => t.el === own) : -1, l = q.tiles.filter((t) => t.el !== own), step = (l[0] ? l[0].w : gap()) + 14;
        l.forEach((t, j) => { const d = (from >= 0 && j >= from ? -step : 0) + (q === s && j >= k ? step : 0); t.el.style.transform = d ? `translateX(${d}px)` : ''; });
      }
    }
    function preview(rows) { // try a style on without changing anything
      shown.forEach(([img, src]) => { img.src = src; }); shown = []; if (!rows) return; const p = S.profile();
      for (const t of rows) { const r = p.state.rows.find((q) => 'r:' + q.i === t.dataset.key), img = t.querySelector('.cover'); if (!r || !img) continue; shown.push([img, img.src]); img.classList.remove('art-wait'); img.src = S.tileUrl(r, { ...p, covers: { ...p.covers, [r.i]: S.dressed(r, o.look) } }); }
    }
    // Held still over a cover or a row for half a second: it lights up in another colour, and letting go combines the two.
    function under() {
      if (S.design) return null; // combining is a choice with a button there, never a pause
      if (o.kind !== 'cover' && o.kind !== 'row') return null; if (S.wide() && x > $('edit').getBoundingClientRect().right) return null; const py = y + scrollY, s = secs.find((q) => py > q.top + 10 && py < q.bottom - 10); if (!s) return null; if (!s.head) return { el: s.el, key: s.key };
      const cx = x - s.left + s.rail.scrollLeft, from = own ? s.tiles.findIndex((t) => t.el === own) : -1, t = s.tiles.find((t, i) => { const left = t.x - (from >= 0 && i > from ? own.offsetWidth + 14 : 0); return t.el !== own && cx > left + 6 && cx < left + t.w - 6; }); return t ? { el: t.el, key: t.el.dataset.key, sec: s } : null;
    }
    function dwell() {
      const t = performance.now(); if (Math.hypot(x - rx, y - ry) > 5) { rx = x; ry = y; rest = t; }
      if (joint) { const u = under(); if (!u || u.el !== joint.el) { joint = null; rest = t; } } else if (t - rest > 480) { joint = under(); if (joint && navigator.vibrate && touch) navigator.vibrate(8); }
    }
    function look(now) {
      const f = joint ? { onto: joint.key, el: joint.el, sec: joint.sec, index: 1e9 } : find(), k = JSON.stringify(f && [f.at, f.index, f.sec && f.sec.key, f.onto, f.tile && f.tile.dataset.key, f.all, f.none]); spot = f; if (k === sig) return; sig = k;
      canvas.querySelectorAll('.landing, .onto').forEach((n) => n.classList.remove('landing', 'onto')); canvas.classList.remove('landing-all'); ghost.classList.toggle('joining', !!(f && f.onto));
      if (o.kind === 'style') { const all = !f || f.none ? null : f.tile ? [f.tile] : f.sec ? f.sec.tiles.map((t) => t.el) : [...canvas.querySelectorAll('.tile')]; preview(all); if (f && (f.tile || f.sec)) (f.tile || f.sec.el).classList.add('landing'); if (f && f.all) canvas.classList.add('landing-all'); return; }
      open(f && f.sec || null, f && f.sec ? f.index : 0);
      if (f && f.onto) { f.el.classList.add('onto'); line.hidden = true; return; }
      if (f && f.sec) f.sec.el.classList.add('landing');
      line.hidden = !f || f.at == null; if (f && f.at != null) { const c = canvas.getBoundingClientRect().top + scrollY, a = secs[f.at - 1], b = secs[f.at], at = a && b ? (a.bottom + b.top) / 2 : a ? a.bottom + 10 : b ? b.top - 8 : 40; line.style.transform = `translateY(${Math.round(at - c)}px)`; line.firstChild.textContent = o.kind === 'cover' ? 'A row of its own' : 'Here'; }
    }
    function tick() {
      raf = requestAnimationFrame(tick); ghost.style.transform = `translate(${x - dx}px, ${y - dy}px) scale(1.04)`; dwell(); look();
      const low = innerHeight - 90, v = y < 130 ? (y - 130) / 7 : y > low ? (y - low) / 6 : 0; if (v && spot && !joint) scrollBy(0, Math.max(-20, Math.min(20, v)));
      if (spot && spot.sec && spot.sec.rail && !joint) { const r = spot.sec.rail, b = r.getBoundingClientRect(), right = Math.min(b.right, S.wide() ? $('edit').getBoundingClientRect().right : innerWidth); if (x > right - 60) r.scrollLeft += 9; else if (x < b.left + 50) r.scrollLeft -= 9; }
    }
    function finish(f) {
      cancelAnimationFrame(raf); removeEventListener('pointermove', track); removeEventListener('pointerup', drop); removeEventListener('pointercancel', cancel); removeEventListener('keydown', esc, true); removeEventListener('touchmove', still);
      const from = ghost.getBoundingClientRect(); S.quiet(); if (o.quiet) o.quiet(); preview(null); secs.forEach((s) => s.tiles.forEach((t) => { t.el.style.transition = 'none'; t.el.style.transform = ''; })); requestAnimationFrame(() => secs.forEach((s) => s.tiles.forEach((t) => { t.el.style.transition = ''; })));
      if (own) own.classList.remove('lifted'); line.remove(); canvas.querySelectorAll('.landing, .onto').forEach((n) => n.classList.remove('landing', 'onto')); canvas.classList.remove('landing-all'); document.documentElement.classList.remove('sorting'); document.body.classList.remove('carrying'); delete document.body.dataset.carry; S.carrying = false;
      const ok = f && !f.none, missed = S.missed; S.missed = false; let key = own ? own.dataset.key : '';
      if (ok && o.kind === 'style') { const ids = f.all ? null : (f.tile ? [f.tile] : f.sec.tiles.map((t) => t.el)).map((t) => t.dataset.key.slice(2)); S.wear(ids, o.look, o.name); key = ''; }
      else if (ok && f.onto) { ghost.remove(); key = S.combine(own ? { row: own.dataset.key.slice(2) } : o.item, f.onto); if (key) S.open(key); }
      else if (ok) { const at = f.at, place = f.sec ? { group: f.sec.key.slice(2), index: f.index } : { at }; if (o.kind === 'move') { const i = secs.findIndex((s) => s.key === o.key); S.ui.moveBlock(o.key, 0, at > i ? at - 1 : at); key = o.key; } const was = own && f.sec && f.sec.el === home && secs.find((s) => s.el === home).tiles.findIndex((t) => t.el === own) === f.index; if (!was && o.kind !== 'move') key = S.put(own ? { row: own.dataset.key.slice(2) } : o.item, place); if (S.sel && own) S.open(key); }
      if (missed) S.refresh(); S.placeTools();
      const end = key && canvas.querySelector(`[data-key="${CSS.escape(key)}"]`), pic = end && (end.matches('.tile') ? end.querySelector('.cover') : end);
      if (!pic || calm.matches || o.kind === 'style' || (f && f.onto)) { ghost.remove(); return; }
      const to = pic.getBoundingClientRect(), k = to.width / from.width; ghost.style.transition = 'none';
      if (end.matches('.tile')) { end.classList.add('landed'); ghost.animate([{ transform: `translate(${from.left}px, ${from.top}px)` }, { transform: `translate(${to.left + (to.width - gw) / 2}px, ${to.top + (to.height - gh) / 2}px) scale(${k})` }], { duration: 190, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.finally(() => { ghost.remove(); end.classList.remove('landed'); }); } else { ghost.remove(); if (ok) { end.classList.add('fresh'); setTimeout(() => end.classList.remove('fresh'), 1800); } }
    }
  }
  S.carry = carry;
  S.carryTile = (e, tile) => carry(e, { kind: 'cover', el: tile, ghost: () => h('img', { alt: '', src: tile.querySelector('.cover').src }) });

  // A whole row, by any part of it. The page keeps its size; a line shows where it lands.
  S.carryRow = (e, sec) => { const pics = [...sec.querySelectorAll('.cover, .art img')].slice(0, 3).map((i) => h('img', { alt: '', src: i.src })); carry(e, { kind: 'move', key: sec.dataset.key, el: sec, ghost: () => h('div', { class: 'row-ghost' }, h('strong', null, sec.getAttribute('aria-label')), h('div', null, pics)), begin: () => sec.classList.add('going'), quiet: () => sec.classList.remove('going') }); };

  // ---- Photos dropped from the desktop ----
  const files = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files'); let lit = null; const light = (t) => { if (lit !== t) { if (lit) lit.classList.remove('landing'); lit = t; if (t) t.classList.add('landing'); } };
  addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); if (e.target.closest && e.target.closest('dialog, .drop')) return; const t = e.target.closest ? e.target.closest('.tile') : null; light(t); e.dataTransfer.dropEffect = t ? 'copy' : 'none'; });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) light(null); });
  addEventListener('drop', (e) => {
    if (!files(e)) return; const t = lit; light(null); if (e.defaultPrevented) return; e.preventDefault(); if (e.target.closest && e.target.closest('dialog')) return; const f = [...e.dataTransfer.files].find((x) => /^image\//.test(x.type));
    if (!t) S.toast('Drop a photo on a cover to use it there.'); else if (f) S.usePhoto(t.dataset.key.slice(2), f); else S.toast('That is not a picture. Use a JPEG or PNG.');
  });
})();
