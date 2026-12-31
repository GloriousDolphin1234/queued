/* Step 2. The home screen is the editor: tap a row, a heading or a tile and one panel opens with the options of that thing. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, { $, h, icon } = S;
  const T = window.QueuedTiles, AI = window.QueuedAI, desk = matchMedia('(min-width: 900px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = $('canvas'), panel = $('panel');
  const rowById = (id) => S.profile().state.rows.find((r) => r.i === id), gs = () => S.profile().state.gs || {};
  const say = (t) => { $('say').textContent = t; };
  const SHAPES = [['poster', 'Poster'], ['wide', 'Wide'], ['square', 'Square']];
  const setShape = (s, g, v) => { s.gs = { ...s.gs }; if (v === 'wide') delete s.gs[g]; else s.gs[g] = v; };
  const metasOf = (r) => { const { o, a, ...x } = r; return Q.compile({ v: 1, rows: [x] }, S.sources)[0].metas; }; // every title, no filters
  const waiting = (r) => r.s.some((s) => !S.sources[s] && !S.failed.has(s));

  // What is open: 'r:<row>' or 'g:<heading>'. A row that sits under a heading is a tile.
  S.sel = null;
  const keyOf = (b) => (b.kind === 'row' ? 'r:' + b.rows[0].i : 'g:' + b.title);
  let cameFrom = '';
  S.open = (key) => {
    const fresh = S.sel !== key; S.sel = key; if (fresh) { more = ''; cameFrom = key; }
    if (!S.prefs.hinted) { S.prefs.hinted = true; S.savePrefs(); $('tapHint').hidden = true; }
    if (S.step !== 'edit') S.go('edit'); if (S.prefs.view !== 'plain') setView('plain');
    drawPanel(); mark(); if (!fresh) return;
    panel.scrollTop = 0; $('panelScroll').scrollTop = 0; $('panelH').focus({ preventScroll: true });
    requestAnimationFrame(() => { const el = find(key); if (!el) return; const b = el.getBoundingClientRect(), low = desk.matches ? innerHeight - 40 : innerHeight * .3; if (b.top < 80 || b.top > low - 60) scrollTo({ top: scrollY + b.top - 90, behavior: calm.matches ? 'auto' : 'smooth' }); if (el.matches('.tile')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  };
  S.close = () => { if (!S.sel) return; const el = find(S.sel) || find(cameFrom); S.sel = null; drawPanel(); mark(); if (el) (el.matches('button') ? el : el.querySelector('.sec-name')).focus({ preventScroll: true }); };
  const find = (key) => canvas.querySelector(`[data-key="${CSS.escape(key)}"]`);
  const mark = () => { canvas.querySelectorAll('.is-open').forEach((e) => e.classList.remove('is-open')); if (S.sel) { const e = find(S.sel); if (e) e.classList.add('is-open'); } };
  S.scrollToRow = (id) => S.open('r:' + id);

  // ---- Canvas. A section is rebuilt only when what it shows has changed. ----
  const drawn = new Map();
  const coverImg = (r) => h('img', { class: 'cover', alt: '', draggable: 'false', src: S.tileUrl(r) });
  const onSwitch = (name, on, flip, k) => h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': `Show ${name}`, data: { k }, onclick: (e) => { e.stopPropagation(); flip(); } });
  const flipRow = (id) => S.edit(() => { const x = rowById(id); if (x.o) delete x.o; else x.o = 1; });
  const flipGroup = (g, on) => S.edit((p) => p.state.rows.forEach((r) => { if (r.g === g) { if (on) r.o = 1; else delete r.o; } }));

  // Why a row shows nothing, and the one tap that helps.
  function reason(r) {
    const y = S.profile().state.y;
    if (r.s.some((s) => S.failed.has(s))) return ['The titles could not be loaded.', 'Reload', () => { S.failed.clear(); S.load(S.neededIds()).then(S.refresh); }];
    if (!S.rawCount(r)) return ['This row has no titles yet.', 'Add titles', () => { S.open('r:' + r.i); openPart('titles'); $('addTitle').focus(); }];
    return [y ? `No title here is from ${y[0] || 'before'} to ${y[1] === 9999 ? 'now' : y[1]}.` : 'Your filters hide every title here.', 'Clear filters', S.clearFilters];
  }
  function section(b, comp) {
    const key = keyOf(b), tiles = b.kind === 'tiles', r = b.rows[0], off = b.rows.every((x) => x.o), c = !tiles && comp.get(r.i), metas = tiles ? [] : off ? metasOf(r) : c.metas, shape = tiles ? b.aspect : r.a || 'poster', wait = !tiles && waiting(r);
    const covers = tiles ? b.rows.map((x) => S.tileUrl(x)) : [], some = metas.slice(0, shape === 'wide' ? 9 : 14);
    const sig = JSON.stringify([tiles ? b.title : r.n, shape, off, wait, b.rows.map((x) => [x.i, x.n, x.o, tiles && S.carries(x)]), some.length ? some.map((m) => m.id + m.poster) : reason(r)[0]]) + covers.join('');
    const old = drawn.get(key); if (old && old.sig === sig) return old.el;
    const name = tiles ? b.title : r.n, was = old && old.el.querySelector('.rail'), x = was ? was.scrollLeft : 0; // an empty row has no rail
    const grip = h('button', { type: 'button', class: 'grip', 'aria-label': `Move ${name}. Press the up or down arrow key, or drag`, data: { k: 'grip' + key }, onkeydown: (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); moveBlock(key, d); } } }, icon('grip'));
    const rail = h('div', { class: `rail ${shape}` }, tiles
      ? b.rows.map((t, i) => h('button', { type: 'button', class: 'tile' + (t.o ? ' off' : ''), 'aria-label': `Edit ${t.n}${t.o ? ', switched off' : ''}`, data: { key: 'r:' + t.i, k: 'tile' + t.i }, onkeydown: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && e.altKey) { e.preventDefault(); moveTile(t.i, d); } } }, h('img', { class: 'cover', alt: '', draggable: 'false', src: covers[i] }), S.carries(t) ? null : h('span', { class: 'under-name' }, t.n), t.o ? h('span', { class: 'tag' }, 'Off') : null))
      : some.map((m) => (shape === 'wide' ? h('div', null, S.art(m, shape), h('span', { class: 'under-name' }, m.name)) : S.art(m, shape))));
    const why = !tiles && !some.length && (wait ? ['Loading titles'] : reason(r)), empty = why && h('div', { class: 'nothing' }, h('p', null, why[0]), why[1] ? h('button', { type: 'button', class: 'btn', data: { k: 'fix' + key }, onclick: (e) => { e.stopPropagation(); why[2](); } }, why[1]) : null);
    const el = h('section', { class: `sec ${tiles ? 'heading' : 'row'}${off ? ' off' : ''}`, 'aria-label': name, data: { key } },
      h('div', { class: 'sec-head' }, grip, h('h2', null, h('button', { type: 'button', class: 'sec-name', 'aria-label': `Edit ${name}`, data: { k: 'name' + key } }, name, icon('edit'))), off && h('span', { class: 'off-note' }, 'Off'), off && onSwitch(name, false, () => (tiles ? flipGroup(b.title, false) : flipRow(r.i)), 'on' + key)),
      empty || h('div', { class: 'rail-box' }, rail, nudge(rail, -1), nudge(rail, 1)));
    const ends = () => { rail.parentNode.dataset.at = (rail.scrollLeft < 4 ? 'start ' : '') + (rail.scrollLeft + rail.clientWidth > rail.scrollWidth - 4 ? 'end' : ''); };
    if (!empty) { rail.addEventListener('scroll', ends, { passive: true }); rail.addEventListener('pointerenter', ends); }
    if (x) requestAnimationFrame(() => { rail.scrollLeft = x; });
    drawn.set(key, { sig, el }); return el;
  }
  const nudge = (rail, d) => h('button', { type: 'button', class: `nudge ${d < 0 ? 'back' : 'next'}`, tabindex: '-1', 'aria-hidden': 'true', onclick: (e) => { e.stopPropagation(); rail.scrollBy({ left: d * rail.clientWidth * .8, behavior: calm.matches ? 'auto' : 'smooth' }); } }, icon(d < 0 ? 'left' : 'right'));
  const adder = (at) => h('div', { class: 'gap' }, h('button', { type: 'button', class: 'add-here', 'aria-label': 'Add a row here', data: { k: 'add' + at }, onclick: () => S.openAdd({ at }) }, icon('plus'), h('span', null, 'Add')));

  function drawCanvas() {
    if (S.step !== 'edit') return;
    const p = S.profile(), blocks = S.blocks(p.state), comp = new Map(S.compiled().map((c) => [c.id, c])), keys = new Set(blocks.map(keyOf));
    $('buildName').textContent = p.name;
    if (S.prefs.view !== 'plain') return drawScreen();
    const before = calm.matches ? new Map() : new Map([...canvas.querySelectorAll('.sec')].map((e) => [e, e.getBoundingClientRect().top]));
    for (const k of drawn.keys()) if (!keys.has(k)) drawn.delete(k);
    S.fill(canvas, blocks.map((b, i) => [adder(i), section(b, comp)]).flat(), h('button', { type: 'button', class: 'add-end', data: { k: 'addend' }, onclick: () => S.openAdd({}) }, icon('plus'), blocks.length ? 'Add a row' : 'Add your first row'));
    if (!moving) for (const [e, y] of before) { if (!e.isConnected) continue; const d = y - e.getBoundingClientRect().top; if (d && Math.abs(d) < 2500) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    mark();
  }
  canvas.addEventListener('click', (e) => { if (justDragged) return; const t = e.target.closest('.tile, .sec'); if (t && !e.target.closest('.grip, .switch, .nudge')) S.open(t.dataset.key); });

  // ---- Order ----
  const order = (blocks) => S.edit((p) => { p.state.rows = blocks.flatMap((b) => b.rows); });
  function moveBlock(key, d, to) {
    const all = S.blocks(S.profile().state), i = all.findIndex((b) => keyOf(b) === key), j = to != null ? to : i + d; if (i < 0 || j < 0 || j >= all.length || i === j) return;
    const [b] = all.splice(i, 1); all.splice(j, 0, b); order(all); say(`Moved to place ${j + 1} of ${all.length}`);
  }
  function moveTile(id, d, to) {
    const all = S.blocks(S.profile().state), rows = all.find((b) => b.rows.some((r) => r.i === id)).rows, i = rows.findIndex((r) => r.i === id), j = to != null ? to : i + d; if (j < 0 || j >= rows.length || i === j) return;
    rows.splice(j, 0, rows.splice(i, 1)[0]); order(all); say(`Moved to place ${j + 1} of ${rows.length}`);
  }

  // Drag on the canvas: a mouse drags at once, a finger after a short hold. Rows fold up while one of them moves.
  let moving = false, justDragged = false;
  function drag(e, el, axis, done, cls) {
    if (e.button || moving) return;
    const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType !== 'mouse' && !e.target.closest('.grip'), tall = axis === 'y'; let x = x0, y = y0, on = false;
    const begin = () => {
      stop(); on = moving = true; if (navigator.vibrate && touch) navigator.vibrate(12);
      const b0 = el.getBoundingClientRect(), grab = axis === 'x' ? x - b0.left : tall ? Math.min(y - b0.top, 26) : y - b0.top;
      if (tall) { canvas.classList.add('folded'); scrollBy(0, el.getBoundingClientRect().top - (y - grab)); }
      const box = axis === 'yy' ? $('panelScroll') : axis === 'x' ? el.parentNode : null, items = [...el.parentNode.children].filter((n) => !cls || n.classList.contains(cls));
      const over = (to) => { justDragged = true; setTimeout(() => { justDragged = false; }, 0); removeEventListener('touchmove', noScroll); removeEventListener('pointermove', track); canvas.classList.remove('folded'); if (to != null) done(to); else drawCanvas(); if (tall) scrollBy(0, el.getBoundingClientRect().top - (y - grab)); moving = false; };
      addEventListener('pointermove', track);
      window.dragSort({ pointerId: e.pointerId, clientX: x, clientY: y }, { el, items, axis: axis === 'x' ? 'x' : 'y', scroller: box, grab, done: over, cancel: () => over(),
        edges: () => { if (!box) return [120, innerHeight - 110]; const b = box.getBoundingClientRect(); return axis === 'x' ? [b.left + 50, Math.min(b.right, innerWidth) - 50] : [b.top + 30, b.bottom - 40]; } });
    };
    const track = (v) => { if (v.pointerId === e.pointerId) { x = v.clientX; y = v.clientY; } };
    const wait = (v) => { if (v.pointerId !== e.pointerId) return; track(v); if (Math.hypot(x - x0, y - y0) > 7) { if (touch) giveUp(v); else begin(); } };
    const noScroll = (v) => { if (on) v.preventDefault(); };
    const stop = () => { clearTimeout(hold); removeEventListener('pointermove', wait); removeEventListener('pointerup', giveUp); removeEventListener('pointercancel', giveUp); };
    const giveUp = (v) => { if (v.pointerId === e.pointerId) { stop(); removeEventListener('touchmove', noScroll); } };
    const hold = touch ? setTimeout(begin, 380) : 0;
    addEventListener('pointermove', wait); addEventListener('pointerup', giveUp); addEventListener('pointercancel', giveUp); addEventListener('touchmove', noScroll, { passive: false });
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.switch, .nudge')) return;
    const tile = e.target.closest('.tile'), sec = e.target.closest('.sec'); if (!sec) return;
    if (tile) drag(e, tile, 'x', (to) => moveTile(tile.dataset.key.slice(2), 0, to), 'tile'); else if (e.target.closest('.sec-head')) drag(e, sec, 'y', (to) => moveBlock(sec.dataset.key, 0, to), 'sec');
  });
  canvas.addEventListener('contextmenu', (e) => { if (e.pointerType === 'touch') e.preventDefault(); });

  // ---- The panel ----
  let more = ''; // the open part of the panel
  const openPart = (id) => { more = id; drawPanel(); };
  const btn = (text, fn, o = {}) => h('button', { type: 'button', class: `btn ${o.class || ''}`, disabled: !!o.disabled, data: { k: 'b' + text }, onclick: fn }, o.icon ? icon(o.icon) : null, text);
  // Leaving a name field draws the panel again. Not between the press and the release of a button, or that click would be lost.
  let pressed = false; for (const [e, on] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) addEventListener(e, () => { pressed = on; }, true);
  const settled = () => setTimeout(() => { if (pressed) addEventListener('pointerup', () => setTimeout(drawPanel), { once: true }); else drawPanel(); });
  const nameField = (id, label, value, max, set) => h('div', null, h('label', { class: 'label', for: id }, label), h('input', { id, class: 'field big', value, maxlength: max, autocomplete: 'off', data: { k: id, live: '1' }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, oninput: (e) => { const v = e.target.value.trim(); if (v) set(v); }, onblur: settled }));
  const shapes = (label, value, pick) => h('div', null, h('p', { class: 'label' }, label), h('div', { class: 'shapes', role: 'group', 'aria-label': label }, SHAPES.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === value), data: { k: 'sh' + v }, onclick: () => pick(v) }, h('span', { class: `shape ${v}`, 'aria-hidden': 'true' }), t))));
  const part = (id, title, count, body) => h('details', { class: 'part', open: more === id }, h('summary', { data: { k: 'part' + id }, onclick: (e) => { e.preventDefault(); more = more === id ? '' : id; drawPanel(); } }, h('span', null, title), count != null ? h('span', { class: 'count' }, count) : null, icon('down')), more === id ? h('div', { class: 'part-in' }, body().flat().filter(Boolean)) : null);
  const places = (i, n, go, words) => h('div', { class: 'places' }, btn(words[0], () => go(-1), { disabled: i === 0, icon: words[2] }), btn(words[1], () => go(1), { disabled: i === n - 1, icon: words[3] }), btn('First', () => go(-i), { disabled: i === 0 }));
  const onLine = (name, on, flip) => h('div', { class: 'on-line' }, h('span', { class: 'label' }, on ? 'Showing' : 'Switched off'), onSwitch(name, on, flip, 'pon'));

  // Changing which titles a library row holds makes it a list of its own; what it came from is kept for Reset.
  function ownTitles(p, r, list) { if (r.s.length) { p.from = { ...p.from, [r.i]: { s: r.s, ...(r.m ? { m: r.m } : {}) } }; } r.s = []; r.m = list.map(Q.toInline); }
  function editTitles(id, fn, text) { const r = rowById(id), was = r.s.length > 0, l = metasOf(r); fn(l); S.edit((p) => ownTitles(p, rowById(id), l), was ? 'This row is now your own list and stops updating daily' : text); }
  function titleList(r) {
    const all = metasOf(r), shown = all.slice(0, allTitles === r.i ? 200 : 8);
    return [h('div', null, h('label', { class: 'label', for: 'addTitle' }, 'Add a title'), h('input', { id: 'addTitle', class: 'field', type: 'search', placeholder: 'Type a film or series', autocomplete: 'off', value: seek.q, data: { k: 'addTitle' }, oninput: (e) => { seek.q = e.target.value; hunt(r.i); } }), h('div', { id: 'seekHits' }, hits(r.i))),
      h('ul', { class: 'titles' }, shown.map((m, i) => h('li', { data: { id: m.id } },
        h('button', { type: 'button', class: 'grip', 'aria-label': `Move ${m.name}. Press the up or down arrow key, or drag`, data: { k: 'tg' + m.id }, onkeydown: (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d && all[i + d]) { e.preventDefault(); editTitles(r.i, (l) => l.splice(i + d, 0, l.splice(i, 1)[0])); } }, onpointerdown: (e) => dragTitle(e, r.i, i) }, icon('grip')), S.art(m), h('span', { class: 't-name' }, m.name, Q.yearOf(m) ? h('small', null, String(Q.yearOf(m))) : null),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Remove ${m.name}`, data: { k: 'tx' + m.id }, onclick: () => editTitles(r.i, (l) => l.splice(i, 1), `Removed ${m.name}`) }, icon('x'))))),
      all.length > shown.length && btn(`Show all ${all.length}`, () => { allTitles = r.i; drawPanel(); }, { class: 'btn-quiet' })];
  }
  let allTitles = '', seek = { q: '', found: [], note: '' }, seeker = null;
  function dragTitle(e, id, i) { e.stopPropagation(); drag(e, e.currentTarget.closest('li'), 'yy', (to) => editTitles(id, (l) => l.splice(to, 0, l.splice(i, 1)[0])), ''); }
  const hunt = S.debounce(async (id) => {
    const q = seek.q.trim(); if (seeker) seeker.abort(); if (q.length < 2) { seek.found = []; seek.note = ''; return showHits(id); }
    const mine = seeker = new AbortController(); await S.loadAll(); if (mine !== seeker) return; const low = q.toLowerCase(), local = S.pool().filter((m) => m.name.toLowerCase().includes(low)).slice(0, 5);
    seek.found = local; seek.note = 'Searching'; showHits(id);
    try { const net = await AI.search(q, { type: 'any', tmdbKey: S.keys.tmdb, signal: mine.signal }); if (mine !== seeker) return; const ids = new Set(local.map((m) => m.id)); seek.found = [...local, ...net.filter((m) => !ids.has(m.id))].slice(0, 7); seek.note = seek.found.length ? '' : `Nothing found for “${q}”.`; } catch (e) { if (mine !== seeker) return; seek.note = local.length ? '' : e.message; }
    showHits(id);
  }, 260);
  const hits = (id) => { const has = new Set(metasOf(rowById(id)).map((m) => m.id)); return [h('ul', { class: 'titles found' }, seek.found.map((m) => h('li', null, S.art(m), h('span', { class: 't-name' }, m.name, h('small', null, [Q.yearOf(m) || '', S.typeWord(m.type)].filter(Boolean).join(', '))), h('button', { type: 'button', class: 'icon-btn', disabled: has.has(m.id), 'aria-label': has.has(m.id) ? `${m.name} is in this row` : `Add ${m.name}`, onclick: () => S.edit(() => { const r = rowById(id); r.m = [...(r.m || []), Q.toInline(m)]; }, `Added ${m.name}`) }, icon(has.has(m.id) ? 'check' : 'plus'))))), seek.note ? h('p', { class: 'hint' }, seek.note) : null].filter(Boolean); };
  const showHits = (id) => { const e = $('seekHits'); if (e && rowById(id)) e.replaceChildren(...hits(id)); };

  const libOptions = (skip) => S.index.categories.map((c) => { const l = S.index.catalogs.filter((x) => x.category === c.id && !skip.includes(x.id)); return l.length ? h('optgroup', { label: c.name }, l.map((x) => h('option', { value: 'c:' + x.id, selected: pick.from === 'c:' + x.id }, x.name))) : null; });
  // Combining rows. The originals are kept, so splitting gives them back as they were. They only count while they still describe the row.
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const partsOf = (p, r) => { const a = (p.parts || {})[r.i]; return a && a.length > 1 && [...new Set(a.flatMap((x) => x.s))].join() === r.s.join() ? a : null; };
  let pick = { id: '', from: '' }; // the row about to be mixed in: 'r:<row>' or 'c:<library row>'
  const other = () => (pick.from[0] === 'r' ? rowById(pick.from.slice(2)) : pick.from ? S.rowFromCatalog(S.cat(pick.from.slice(2))) : null);
  const both = (r, o) => { const seen = new Set((r.m || []).map((x) => x[0])), m = [...(r.m || []), ...(o.m || []).filter((x) => !seen.has(x[0]))]; return { ...r, s: [...new Set([...r.s, ...o.s])], ...(m.length ? { m } : {}) }; };
  function combine(id) {
    const o = other(), inBuild = pick.from[0] === 'r'; if (!o) return;
    S.edit((p) => {
      const r = rowById(id), parts = [r, inBuild ? o : { ...o, i: S.newRowId(o.i), ...(r.g ? { g: r.g } : {}) }].flatMap((x) => partsOf(p, x) || [clone(x)]);
      Object.assign(r, both(r, o)); p.parts = { ...p.parts, [id]: parts }; if (inBuild) p.state.rows = p.state.rows.filter((x) => x.i !== o.i);
    }, `Combined with ${o.n}`); pick = { id: '', from: '' }; drawPanel();
  }
  function split(id) {
    S.edit((p) => {
      const r = rowById(id), at = p.state.rows.indexOf(r), used = new Set(p.state.rows.map((x) => x.i).filter((x) => x !== id));
      const kept = partsOf(p, r), parts = (kept || [...r.s.map((s) => S.rowFromCatalog(S.cat(s) || { id: s, name: s, type: r.t })), ...(r.m ? [{ n: `${r.n} picks`.slice(0, 80), t: r.t, s: [], m: r.m }] : [])]).map(clone);
      parts.forEach((x, i) => { x.i = i ? (x.i && !used.has(x.i) && x.i !== id ? x.i : S.newRowId(x.i || x.n)) : id; used.add(x.i); if (i && kept) return; if (r.g) x.g = r.g; else delete x.g; }); // a tile goes back under its own heading
      p.state.rows.splice(at, 1, ...parts); if (p.parts) delete p.parts[id];
    }, 'Split back into separate rows');
  }
  function sources(r) {
    const many = r.s.length + (r.m ? 1 : 0) > 1, o = pick.id === r.i && other(), now = o && metasOf(both(r, o)).length, sum = o && metasOf(r).length + metasOf(o).length, mates = S.profile().state.rows.filter((x) => x.i !== r.i);
    const order = many && h('div', { class: 'seg', role: 'group', 'aria-label': 'Order' }); if (many) S.seg(order, [['', 'One after the other'], ['1', 'Mixed together']], r.x ? '1' : '', (v) => S.edit(() => { const x = rowById(r.i); if (v) x.x = 1; else delete x.x; }));
    return [r.s.length + (r.m ? 1 : 0) > 0 && h('ul', { class: 'titles' }, r.s.map((s) => h('li', null, h('span', { class: 't-name' }, (S.cat(s) || { name: s }).name), h('button', { type: 'button', class: 'icon-btn', disabled: r.s.length < 2 && !r.m, 'aria-label': `Take out ${(S.cat(s) || { name: s }).name}`, data: { k: 'sx' + s }, onclick: () => S.edit(() => { const x = rowById(r.i); x.s = x.s.filter((y) => y !== s); }) }, icon('x')))), r.m && h('li', null, h('span', { class: 't-name' }, S.plural(r.m.length, 'title') + ' picked by hand'))),
      many && h('div', null, h('p', { class: 'label' }, 'Order'), order), many && btn('Split back into separate rows', () => split(r.i)),
      h('div', null, h('label', { class: 'label', for: 'mergeRow' }, 'Combine with another row'), h('select', { id: 'mergeRow', class: 'field', data: { k: 'mergeRow' }, onchange: async (e) => { pick = { id: r.i, from: e.target.value }; const x = other(); if (x) { await S.load(x.s); } drawPanel(); } }, h('option', { value: '' }, 'Choose a row'), mates.length ? h('optgroup', { label: 'On your home screen' }, mates.map((x) => h('option', { value: 'r:' + x.i, selected: !!o && pick.from === 'r:' + x.i }, x.g ? `${x.n} (${x.g})` : x.n))) : null, libOptions(r.s))),
      o && h('div', { class: 'stack' }, h('p', { role: 'status' }, `${S.plural(now, 'title')} together, ${sum - now ? S.plural(sum - now, 'repeat') + ' left out' : 'no repeats'}.`), btn('Combine', () => combine(r.i), { class: 'btn-primary' }))];
  }
  const advanced = (r) => [h('div', null, h('label', { class: 'label', for: 'rowKind' }, 'List this row under'), h('select', { id: 'rowKind', class: 'field', data: { k: 'rowKind' }, onchange: (e) => { const v = e.target.value; S.edit((p) => { p.kinds = { ...p.kinds }; if (v) p.kinds[r.i] = 1; else delete p.kinds[r.i]; const x = rowById(r.i); x.t = v || S.kindFor(x); }); } }, [['', 'Automatic'], ['movie', 'Movies'], ['series', 'Series']].map(([v, t]) => h('option', { value: v, selected: v === ((S.profile().kinds || {})[r.i] ? r.t : '') }, t))), h('p', { class: 'hint' }, 'Some apps keep movies and series on separate pages. Every title stays in the row either way.'))];
  const freeHeading = (base) => { const names = new Set(S.profile().state.rows.map((r) => r.g)); let n = base, i = 2; while (names.has(n)) n = `${base} ${i++}`; return n; };
  function toTile(r) {
    const heads = [...new Set(S.profile().state.rows.map((x) => x.g).filter(Boolean))];
    return [h('p', { class: 'hint' }, 'A tile is one picture that opens the whole row. Tiles sit side by side under a heading.'), h('div', { class: 'btns' }, heads.map((g) => btn(g, () => { S.edit(() => { rowById(r.i).g = g; }, `Moved into ${g}`); })), btn('New heading', () => { const g = freeHeading('My heading'); S.sel = 'g:' + g; S.edit((p) => { rowById(r.i).g = g; setShape(p.state, g, 'wide'); }, 'Made a new heading'); $('headName').select(); }, { icon: 'plus' }))];
  }
  function rowActions(r) {
    const c = S.cat(((S.profile().from || {})[r.i] || r).s[0]);
    return h('div', { class: 'btns acts' }, btn('Duplicate', () => { const id = S.newRowId(r.i); S.edit((p) => { const i = p.state.rows.findIndex((x) => x.i === r.i), copy = { ...JSON.parse(JSON.stringify(r)), i: id, n: `${r.n} copy`.slice(0, 80) }; p.state.rows.splice(i + 1, 0, copy); if (p.covers[r.i]) p.covers[id] = { ...p.covers[r.i] }; if ((p.from || {})[r.i]) p.from[id] = p.from[r.i]; S.sel = 'r:' + id; }, `Duplicated ${r.n}`); }),
      btn('Reset row', () => S.edit((p) => { const x = rowById(r.i), f = (p.from || {})[r.i]; if (f) { x.s = f.s; if (f.m) x.m = f.m; else delete x.m; delete p.from[r.i]; } else if (x.s.length) { x.s = x.s.slice(0, 1); delete x.m; } if (c) { x.n = c.name; x.t = c.type; } delete x.a; delete x.o; }, `Reset ${r.n}`)),
      ((S.profile().origins || {})[r.i] || {}).pmdb ? h('button', { type: 'button', class: 'btn', data: { k: 'pm' }, onclick: (e) => S.refreshPmdb(r.i, e.currentTarget) }, 'Refresh from PublicMetaDB') : null,
      btn('Remove', () => { S.sel = null; S.edit((p) => { p.state.rows = p.state.rows.filter((x) => x.i !== r.i); }, `Removed ${r.n}`); }, { class: 'btn-danger' }));
  }

  function rowPanel(r, all) {
    const i = all.findIndex((b) => keyOf(b) === 'r:' + r.i);
    return [nameField('rowName', 'Name', r.n, 80, (v) => S.edit(() => { rowById(r.i).n = v; }, '', 'n' + r.i)), shapes('Shape of this row', r.a || 'poster', (v) => S.edit(() => { const x = rowById(r.i); if (v === 'poster') delete x.a; else x.a = v; })),
      onLine(r.n, !r.o, () => flipRow(r.i)), h('div', null, h('p', { class: 'label' }, 'Place'), places(i, all.length, (d) => moveBlock('r:' + r.i, d), ['Up', 'Down', 'up', 'down'])),
      h('div', { class: 'parts' }, part('titles', S.kindWord(metasOf(r), r.t), metasOf(r).length, () => titleList(r)), part('from', 'Where titles come from', r.s.length + (r.m ? 1 : 0) || null, () => sources(r)), part('tile', 'Show as a tile', null, () => toTile(r)), part('adv', 'Advanced', null, () => advanced(r))), rowActions(r)];
  }
  function headPanel(b, all) {
    const g = b.title, now = () => S.sel.slice(2), i = all.indexOf(b), on = b.rows.some((r) => !r.o);
    return [nameField('headName', 'Heading', g, 40, (v) => { v = v.slice(0, 40).trim(); const cur = S.sel.slice(2); if (v === cur || S.profile().state.rows.some((r) => r.g === v)) return; S.sel = 'g:' + v; S.edit((p) => { setShape(p.state, v, (p.state.gs || {})[cur] || 'wide'); p.state.rows.forEach((r) => { if (r.g === cur) r.g = v; }); }, '', 'head'); }), shapes('Shape of these tiles', b.aspect, (v) => S.edit((p) => setShape(p.state, now(), v))), // now(): the heading may have been renamed since this was drawn
      onLine(g, on, () => flipGroup(now(), on)), h('div', null, h('p', { class: 'label' }, 'Place'), places(i, all.length, (d) => moveBlock('g:' + now(), d), ['Up', 'Down', 'up', 'down'])),
      h('div', null, h('p', { class: 'label' }, S.plural(b.rows.length, 'tile')), h('ul', { class: 'titles tiles' }, b.rows.map((r) => h('li', { class: r.o ? 'off' : '' }, h('button', { type: 'button', class: 'grip', 'aria-label': `Move ${r.n}. Press the up or down arrow key, or drag`, data: { k: 'hg' + r.i }, onkeydown: (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); moveTile(r.i, d); } }, onpointerdown: (e) => { const li = e.currentTarget.closest('li'); drag(e, li, 'yy', (to) => moveTile(r.i, 0, to), ''); } }, icon('grip')), h('button', { type: 'button', class: 't-open', data: { k: 'ho' + r.i }, onclick: () => S.open('r:' + r.i) }, coverImg(r), h('span', { class: 't-name' }, r.n)), onSwitch(r.n, !r.o, () => flipRow(r.i), 'hs' + r.i)))), btn('Add a tile', () => S.openAdd({ group: now() }), { icon: 'plus' })),
      h('div', { class: 'btns acts' }, btn('Turn into rows', () => { const n = now(); S.sel = null; S.edit((p) => p.state.rows.forEach((r) => { if (r.g === n) delete r.g; }), `${n} is now separate rows`); }), btn('Remove', () => { const n = now(); S.sel = null; S.edit((p) => { p.state.rows = p.state.rows.filter((r) => r.g !== n); }, `Removed ${n}`); }, { class: 'btn-danger' }))];
  }
  function tilePanel(r, all) {
    const b = all.find((x) => x.title === r.g && x.kind === 'tiles'), i = b.rows.indexOf(r);
    const spread = (which, text) => S.edit((p) => { const own = ['title', 'label', 'corner', 'service', 'scene', 'photo', 'picture', 'zoom', 'px', 'py'], look = S.coverOf(rowById(r.i)); [...own, 'posters', 'seed', 'shape', 'community'].forEach((k) => delete look[k]); p.state.rows.forEach((x) => { if (x.i === r.i || !x.g || (which && x.g !== which)) return; const was = p.covers[x.i] || {}; p.covers[x.i] = JSON.parse(JSON.stringify({ ...Object.fromEntries(own.map((k) => [k, was[k]])), ...look })); }); }, text);
    return [!(S.profile().covers[r.i] || {}).community && h('div', { class: 'btns' }, btn(`Use this style on every tile in ${r.g}`, () => spread(r.g, `Used this style in ${r.g}`)), btn('Use this style on everything', () => spread('', 'Used this style on every tile'))),
      nameField('rowName', 'Name', r.n, 80, (v) => S.edit(() => { rowById(r.i).n = v; }, '', 'n' + r.i)), onLine(r.n, !r.o, () => flipRow(r.i)), h('div', null, h('p', { class: 'label' }, 'Place'), places(i, b.rows.length, (d) => moveTile(r.i, d), ['Left', 'Right', 'left', 'right'])),
      h('div', { class: 'parts' }, part('titles', S.kindWord(metasOf(r), r.t), metasOf(r).length, () => titleList(r)), part('from', 'Where titles come from', r.s.length + (r.m ? 1 : 0) || null, () => sources(r)), part('adv', 'Advanced', null, () => advanced(r))),
      h('div', { class: 'btns' }, btn(`Edit all of ${r.g}`, () => S.open('g:' + r.g)), btn('Make it a row', () => S.edit(() => { delete rowById(r.i).g; }, `${r.n} is now a row`))), rowActions(r)];
  }
  function drawPanel() {
    const all = S.blocks(S.profile().state), k = S.sel, r = k && k[0] === 'r' && rowById(k.slice(2)), b = k && k[0] === 'g' && all.find((x) => keyOf(x) === k);
    const open = !!(r || b) && S.step === 'edit'; if (k && !r && !b) S.sel = null;
    panel.hidden = !open; document.body.classList.toggle('panel-open', open); if (!open) { S.closeCover(); return; }
    const f = document.activeElement; $('panelH').textContent = b ? 'Heading' : r.g ? `Tile in ${r.g}` : 'Row';
    if (r && r.g) S.mountCover($('panelCover'), r); else S.closeCover();
    if (panel.contains(f) && f.dataset.live) return; // do not rebuild a name while it is being typed
    S.fill($('panelBody'), b ? headPanel(b, all) : r.g ? tilePanel(r, all) : rowPanel(r, all));
  }
  $('panelDone').addEventListener('click', S.close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.sel && !document.querySelector('dialog[open]')) { e.preventDefault(); S.close(); } });
  // The sheet on a phone: pull it down to close, up for more room.
  $('sheetGrab').addEventListener('pointerdown', (e) => {
    const y0 = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); panel.style.transition = 'none';
    const mv = (v) => { panel.style.transform = `translateY(${Math.max(0, v.clientY - y0)}px)`; }, end = (v) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); panel.style.transition = panel.style.transform = ''; const d = v.clientY - y0; if (d > 90) { if (panel.classList.contains('tall')) panel.classList.remove('tall'); else S.close(); } else if (d < -30) panel.classList.add('tall'); };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });

  // ---- TV and phone frames: a look at the same build, not another editor ----
  let screen = null;
  const VIEWS = [['plain', 'Edit'], ['tv', 'TV'], ['mobile', 'Phone']];
  function setView(v) { S.prefs.view = v; S.savePrefs(); if (v !== 'plain') { S.sel = null; drawPanel(); } $('frame').hidden = v === 'plain'; $('frame').className = 'is-' + v; canvas.hidden = v !== 'plain'; if (v === 'plain' && screen) { screen.destroy(); screen = null; } S.seg($('views'), VIEWS, v, setView); drawCanvas(); scrollTo(0, 0); }
  function drawScreen() {
    const p = S.profile(), by = new Map(p.state.rows.map((r) => [r.i, r])); screen = screen || window.QueuedPreview.mount($('frame'), {});
    screen.update({ mode: S.prefs.view, rows: S.compiled().map((r) => { const row = by.get(r.id); return { ...r, empty: r.metas.length ? '' : reason(row)[0], metas: !r.metas.length && waiting(row) ? null : r.metas, group: row.g, aspect: gs()[row.g] || 'wide', sources: row.s, cover: row.g ? S.tileUrl(row) : '', carries: !!row.g && S.carries(row) }; }) });
  }
  S.initEdit = () => { if (!VIEWS.some(([v]) => v === S.prefs.view)) S.prefs.view = 'plain'; $('tapHint').hidden = !!S.prefs.hinted; setView(S.prefs.view); };

  // ---- Add ----
  let cat = ''; const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  S.pictureOf = (c, shape = 'wide') => (c.cover ? `covers/${shape}/${encodeURIComponent(c.id)}.jpg` : S.coverUrl({ ...T.suggest({ name: c.name, sources: [c.id], group: '' }), title: c.name, seed: c.id, shape }));
  S.openAdd = (spot = {}) => { S.spot = { ...spot }; $('addH').textContent = spot.group ? `Add a tile to ${spot.group}` : 'Add a row'; $('libSearch').value = ''; cat = ''; S.makeWay('library'); library(); $('addDlg').showModal(); if (desk.matches) $('libSearch').focus(); S.loadAll().then(library); };
  function library() {
    const q = norm($('libSearch').value.trim()), rows = S.profile().state.rows, g = S.spot.group || '';
    S.fill($('libCats'), [['', 'All'], ...S.index.categories.map((c) => [c.id, c.name])].map(([v, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === cat), data: { k: 'c' + v }, onclick: () => { cat = v; library(); } }, t)));
    const list = S.index.catalogs.filter((c) => !cat || c.category === cat).map((c) => { const hit = q ? (S.sources[c.id] || []).filter((m) => norm(m.name).includes(q)) : []; return q && !hit.length && !norm(`${c.name} ${c.category}`).includes(q) ? null : [c, hit]; }).filter(Boolean);
    const mine = (c) => rows.find((r) => r.s.length === 1 && r.s[0] === c.id && !r.m && (r.g || '') === g), c0 = S.index.categories.find((c) => c.id === cat);
    S.fill($('libList'), !g && c0 && !q && list.length > 1 && h('button', { type: 'button', class: 'btn', onclick: () => { S.edit((p) => { const n = freeHeading(c0.name.slice(0, 36)); list.forEach(([c]) => S.place(p, { ...S.rowFromCatalog(c), i: S.newRowId(`${n} ${c.id}`), g: n })); setShape(p.state, n, S.shapeFor(n)); }, `Added ${c0.name} as tiles`); $('addDlg').close(); } }, `Add all ${list.length} as tiles`),
      h('div', { class: 'lib-grid' }, list.map(([c, hit]) => { const own = mine(c); return h('button', { type: 'button', class: 'lib', 'aria-pressed': String(!!own), 'aria-label': `${own ? 'Remove' : 'Add'} ${c.name}`, data: { k: 'l' + c.id }, onclick: () => { S.edit((p) => { if (own) p.state.rows = p.state.rows.filter((r) => r.i !== own.i); else S.place(p, { ...S.rowFromCatalog(c), i: S.newRowId(c.id) }); }); library(); } },
        h('span', { class: 'lib-pic' }, h('img', { alt: '', loading: 'lazy', src: S.pictureOf(c) }), h('span', { class: 'lib-mark' }, icon(own ? 'check' : 'plus'))), h('strong', null, c.name), h('span', { class: 'hint' }, hit.length ? `Has ${hit[0].name}` : `${S.plural(c.count || 0, 'title')}`)); })),
      !list.length && h('div', { class: 'stack' }, h('p', null, `Nothing in the library matches “${$('libSearch').value.trim()}”.`), h('div', { class: 'btns' }, btn('Find titles by mood', () => S.makeFrom($('libSearch').value.trim())), btn('Search all titles', () => { const v = $('libSearch').value.trim(); S.makeWay('name'); $('titleText').value = v; $('titleText').dispatchEvent(new Event('input')); }))));
  }
  $('libSearch').addEventListener('input', S.debounce(library, 120));

  S.drawEdit = () => { drawCanvas(); drawPanel(); };
  S.onChange(S.drawEdit);
})();
