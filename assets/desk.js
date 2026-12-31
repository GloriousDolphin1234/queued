/* The editor: three places that never swap roles. Left, the rows of the screen. Middle, the screen itself. Right, the design of what is picked.
 * On a phone the same three open from a bar at the bottom. The work itself is done by the modules this builds on. */
(() => {
  'use strict';
  const S = window.Studio, U = S.ui, T = window.QueuedTiles, Y = window.QueuedThemes, C = window.QueuedCovers, Q = window.QueuedEngine, { $, h, icon } = S, canvas = $('canvas');
  const wide = matchMedia('(min-width: 1080px)'), calm = matchMedia('(prefers-reduced-motion: reduce)'); S.wide = () => wide.matches;
  const rowOf = (id) => S.profile().state.rows.find((r) => r.i === id), btn = (text, ic, fn, cls = '', k = text) => h('button', { type: 'button', class: `btn ${cls}`, data: { k: 'd' + k }, onclick: fn }, ic && icon(ic), h('span', null, text));
  document.body.classList.add('desk'); S.drawShelf = () => {}; S.drawAsk = () => {}; S.drawSpot = () => {};

  // ---- Left: the rows ----
  let ticked = new Set(), sheet = ''; // sheet: what is open on a phone: 'rows' or 'look'
  const face = (b) => (b.kind === 'tiles' ? h('img', { alt: '', class: 'l-pic', src: S.tileUrl(b.rows[0]) }) : (() => { const m = U.metasOf(b.rows[0])[0]; return m ? h('span', { class: 'l-pic' }, S.art(m)) : h('span', { class: 'l-pic none' }); })());
  function sortable(e, li, done) {
    if (e.button) return; const list = li.parentNode, items = [...list.children], y0 = e.clientY, touch = e.pointerType !== 'mouse'; let on = false;
    const go = () => { off(); on = true; li.classList.add('held'); window.dragSort(e, { el: li, items, axis: 'y', scroller: li.closest('.scrolls'), edges: () => { const b = li.closest('.scrolls').getBoundingClientRect(); return [b.top, b.bottom]; }, done: (to) => { li.classList.remove('held'); quiet(); done(to); }, cancel: () => { li.classList.remove('held'); drawRows(); } }); };
    const mv = (v) => { if (Math.abs(v.clientY - y0) > 5) { if (touch && !e.target.closest('.grip')) off(); else go(); } }, off = () => { clearTimeout(t); removeEventListener('pointermove', mv); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); }, t = touch ? setTimeout(() => !on && go(), 320) : 0;
    addEventListener('pointermove', mv); addEventListener('pointerup', off); addEventListener('pointercancel', off);
  }
  let hush = false; const quiet = () => { hush = true; setTimeout(() => { hush = false; }, 0); };
  const eye = (off, name, fn, k) => h('button', { type: 'button', class: 'icon-btn l-eye', 'aria-label': `${off ? 'Show' : 'Hide'} ${name}`, title: off ? 'Show' : 'Hide', data: { k }, onclick: (e) => { e.stopPropagation(); fn(); } }, icon(off ? 'hide' : 'eye'));
  const keys = (e, i, n, go) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d && e.altKey && i + d >= 0 && i + d < n) { e.preventDefault(); go(i + d); } };
  function drawRows() {
    const all = S.blocks(S.profile().state), sel = S.sel && S.sel[0] === 'r' && (rowOf(S.sel.slice(2)) || {}).g; ticked = new Set([...ticked].filter((k) => all.some((b) => U.keyOf(b) === k)));
    S.fill($('layerList'), all.map((b, i) => {
      const key = U.keyOf(b), tiles = b.kind === 'tiles', name = tiles ? b.title : b.rows[0].n, off = b.rows.every((r) => r.o), open = tiles && (S.sel === key || sel === b.title), on = ticked.has(key);
      const li = h('li', { class: `${S.sel === key ? 'on' : ''}${off ? ' off' : ''}${on ? ' ticked' : ''}`, data: { key } }, h('div', { class: 'l-row', onpointerdown: (e) => { if (!e.target.closest('input, .l-eye')) sortable(e, li, (to) => U.moveBlock(key, 0, to)); } },
        h('input', { type: 'checkbox', checked: on, 'aria-label': `Tick ${name} to combine it`, title: 'Tick two to combine them', data: { k: 'lt' + key }, onchange: () => { if (on) ticked.delete(key); else ticked.add(key); drawRows(); } }),
        h('button', { type: 'button', class: 'l-open', 'aria-label': `${name}, ${tiles ? S.plural(b.rows.length, 'cover') : 'titles'}. Alt and the arrow keys move it`, data: { k: 'lo' + key }, onclick: () => { if (!hush) { pick(key); } }, ondblclick: () => rename(key), onkeydown: (e) => keys(e, i, all.length, (to) => U.moveBlock(key, 0, to)) }, face(b), h('span', { class: 'l-name' }, h('strong', null, name), h('small', null, tiles ? S.plural(b.rows.length, 'cover') : S.kindWord(U.metasOf(b.rows[0]), b.rows[0].t)))),
        eye(off, name, () => (tiles ? U.flipGroup(b.title, !off) : U.flipRow(b.rows[0].i)), 'le' + key), h('span', { class: 'grip', 'aria-hidden': 'true' }, icon('grip'))),
      open && h('ul', { class: 'l-covers' }, b.rows.map((r, j) => { const c = h('li', { class: `${S.sel === 'r:' + r.i ? 'on' : ''}${r.o ? ' off' : ''}`, onpointerdown: (e) => { e.stopPropagation(); if (!e.target.closest('.l-eye')) sortable(e, c, (to) => U.moveTile(r.i, 0, to)); } }, h('button', { type: 'button', class: 'l-open', data: { k: 'lc' + r.i }, onclick: () => { if (!hush) pick('r:' + r.i); }, onkeydown: (e) => keys(e, j, b.rows.length, (to) => U.moveTile(r.i, 0, to)) }, h('img', { alt: '', class: `l-pic ${b.aspect}`, src: S.tileUrl(r) }), h('span', { class: 'l-name' }, r.n)), eye(!!r.o, r.n, () => U.flipRow(r.i), 'lce' + r.i)); return c; }), h('li', null, h('button', { type: 'button', class: 'l-more', data: { k: 'la' + b.title }, onclick: () => S.openAdd({ group: b.title }) }, icon('plus'), 'Add a cover'))));
      return li;
    }));
    const n = ticked.size; S.fill($('layerFoot'), n ? [h('p', null, n < 2 ? 'Tick one more to combine them.' : `${n} rows ticked`), h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn btn-primary', disabled: n < 2, data: { k: 'join' }, onclick: join }, 'Combine'), btn('Cancel', '', () => { ticked.clear(); drawRows(); }, 'btn-quiet'))] : all.length ? btn('Empty everything', 'bin', () => { S.empty(); scrollTo(0, 0); }, 'btn-quiet') : null);
  }
  // Covers join covers, titles join titles, and a row of titles becomes a cover among covers. One step, one undo; Split takes a combined row apart.
  function join() {
    const all = S.blocks(S.profile().state).filter((b) => ticked.has(U.keyOf(b))), head = all.find((b) => b.kind === 'tiles') || all[0], to = U.keyOf(head), rest = all.filter((b) => b !== head), names = all.map((b) => (b.kind === 'tiles' ? b.title : b.rows[0].n)); ticked.clear();
    S.together(() => rest.forEach((b) => (b.kind === 'tiles' ? S.combine({ group: b.title }, to) : head.kind === 'tiles' ? S.put({ row: b.rows[0].i }, { group: head.title }) : S.combine({ row: b.rows[0].i }, to))), `Combined ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}`); pick(to);
  }
  const pick = (key) => { S.open(key); inView(key); };
  function inView(key) { const el = U.find(key); if (!el) return; const b = (el.matches('.tile') ? el.closest('.sec') : el).getBoundingClientRect(), low = wide.matches ? innerHeight - 40 : innerHeight * .5; if (b.top < 120 || b.bottom > low) scrollTo({ top: scrollY + b.top - 130, behavior: calm.matches ? 'auto' : 'smooth' }); if (el.matches('.tile')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  const rename = (key) => { pick(key); setTimeout(() => S.typeOver(key), 60); };

  // ---- On the picked thing: four words, not a row of icons ----
  const word = (text, ic, fn, cls) => h('button', { type: 'button', class: `tool ${cls || ''}`, data: { k: 'tool' + text }, onclick: fn }, icon(ic), text);
  S.deskTools = (r, b) => { const off = b ? b.rows.every((x) => x.o) : r.o, tile = r && r.g; return [
    tile ? word('Change photo', 'photo', () => { scope = 'one'; show('photo'); }) : b ? word('Add a cover', 'plus', () => S.openAdd({ group: b.title })) : null, !tile && word('Rename', 'edit', () => S.typeOver(S.sel)), tile && !S.carries(r) && word('Rename', 'edit', () => S.typeOver(S.sel)),
    r && word('Duplicate', 'copy', () => U.copyRow(r)), word(off ? 'Show' : 'Hide', off ? 'eye' : 'hide', () => (b ? U.flipGroup(b.title, !off) : U.flipRow(r.i))), word('Delete', 'bin', () => (b ? U.removeHead(b.title) : U.removeRow(r)), 'danger')].filter(Boolean); };

  // ---- Right: the design of what is picked, under its own name ----
  let scope = 'one', lastSel = null, seek = '', found = null, stills = 9;
  const sec = (id, title, ...x) => h('section', { class: 'd-sec', data: { sec: id } }, h('h3', null, title), ...x);
  function show(id) { sheet = 'look'; S.drawEdit(); requestAnimationFrame(() => { const e = $('designBody').querySelector(`[data-sec="${id}"]`); if (e) { $('designBody').scrollTo({ top: e.offsetTop - 12, behavior: calm.matches ? 'auto' : 'smooth' }); e.classList.add('lit'); setTimeout(() => e.classList.remove('lit'), 1400); } }); }
  const SCOPES = { one: 'This cover', row: 'This row', all: 'Every cover' };
  // Photos come from the films and series of the cover itself; the style stays on.
  const PHOTO = { grain: 1, mesh: 1, photo: 1, spotlight: 1, duotone: 1 };
  const setPhoto = (r, url, name) => S.edit((p) => { const c = p.covers[r.i], cur = c && !c.community ? { ...c } : { ...S.dressed(r, { theme: 'cinema' }) }, now = S.coverOf(rowOf(r.i)); if (!PHOTO[now.theme] || now.community) Object.assign(cur, S.dressed(r, { theme: 'cinema' })); if (url) cur.picture = url; else delete cur.picture; delete cur.posters; delete cur.photo; p.covers[r.i] = JSON.parse(JSON.stringify(cur)); }, name ? `${name} on ${r.n}` : '');
  const hunt = S.debounce(async () => { const q = seek.trim().toLowerCase(); if (q.length < 2) { found = null; return S.drawEdit(); } await S.loadAll(); const local = S.pool().filter((m) => m.name.toLowerCase().includes(q)); found = local.slice(0, 12); S.drawEdit(); try { const net = await window.QueuedAI.search(seek, { type: 'any', tmdbKey: S.keys.tmdb }); const ids = new Set(found.map((m) => m.id)); found = [...found, ...net.filter((m) => !ids.has(m.id))].slice(0, 12); S.drawEdit(); } catch { /* the library's own titles stay */ } }, 260);
  const bad = new Set();
  function photos(r) {
    const c = S.coverOf(r), now = c.picture || ((T.USES || {})[c.theme] ? (c.posters || [])[0] : ''), year = new Date().getFullYear() - 1, list = (found || U.metasOf(r)).filter((m) => T.still(m.background || m.poster || '') && !bad.has(m.id)), order = found ? list : [...list.filter((m) => (Q.yearOf(m) || 0) < year), ...list.filter((m) => (Q.yearOf(m) || 0) >= year)], some = order.slice(0, stills), of = (m) => (m.background && T.still(m.background) ? m.background : m.poster), id = (u) => (/tt\d+/.exec(u || '') || [u])[0];
    const card = (m) => { const u = of(m), img = h('img', { alt: '', crossorigin: 'anonymous', loading: 'lazy', src: T.still(u) }), b = h('button', { type: 'button', class: 'd-photo', 'aria-label': m.name, title: m.name, 'aria-pressed': String(!!now && id(now) === id(u)), data: { k: 'ph' + m.id }, onclick: () => setPhoto(r, u, m.name) }, img, h('span', null, m.name)); img.addEventListener('error', () => { bad.add(m.id); b.remove(); }); return b; };
    return sec('photo', 'Photo', h('input', { class: 'field', type: 'search', placeholder: 'Search any film or series', 'aria-label': 'Search a photo by title', value: seek, data: { k: 'seekPhoto' }, oninput: (e) => { seek = e.target.value; hunt(); } }),
      some.length ? h('div', { class: 'd-photos' }, some.map(card)) : h('p', { class: 'hint' }, found ? 'Nothing found with a photo. Try another title.' : 'These titles have no photos to use.'),
      h('div', { class: 'btns' }, some.length > 1 && btn('Shuffle', 'redo', () => { const l = order.filter((m) => id(of(m)) !== id(now)), m = l[Math.floor(Math.random() * Math.min(l.length, 24))]; if (m) setPhoto(r, of(m), m.name); }), order.length > some.length && btn('More photos', '', () => { stills += 9; S.drawEdit(); }), btn('Your own', 'photo', () => S.pickPhoto(r.i))),
      c.picture && h('p', { class: 'hint' }, 'Your apps show this photo with the name below it. The lettering on top shows only here.'));
  }
  // Every style is shown on the person's own cover, so what is pressed is what comes out.
  function styles(rows, ids) {
    const r = rows[0], p = S.profile(), l = U.looksFor(rows).filter((x) => x.name !== 'Original' || rows.some((q) => p.covers[q.i])), pic = (x) => { const q = x.look ? r : rows.find((y) => x.cover(y)) || r; return S.tileUrl(q, { ...p, covers: { ...p.covers, [q.i]: x.cover(q) || undefined } }); };
    const wear = (x) => (x.look ? S.wear(ids, x.look, x.name) : S.edit((q) => { rows.forEach((y) => { const c = x.cover(y); if (c) q.covers[y.i] = { ...c }; else delete q.covers[y.i]; }); if (!ids) delete q.look; }, `${x.name} covers`));
    return sec('style', 'Style', h('div', { class: `d-looks ${S.coverOf(r).shape}` }, l.map((x) => h('button', { type: 'button', class: 'd-look', 'aria-pressed': String(x.on), data: { k: 'ds' + x.name }, onclick: () => wear(x) }, h('img', { alt: '', src: pic(x) }), h('span', null, x.name)))), h('div', { class: 'btns' }, btn('All covers', 'pic', () => S.allCovers(r.g, rows.length === 1 ? r.i : ''), '', 'allc'), btn('Surprise me', '', () => S.wear(ids, Y.surprise(Math.floor(Math.random() * 1e6), S.lookOf(r)), 'A surprise'))));
  }
  const shapeSec = (now, set) => sec('shape', 'Shape', h('div', { class: 'd-shapes' }, [['wide', 'Wide'], ['poster', 'Tall'], ['square', 'Square']].map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === now), data: { k: 'dsh' + v }, onclick: () => set(v) }, h('i', { class: v }), t))));
  function design({ r, b, all }) {
    const tile = r && r.g, home = tile ? all.find((x) => x.title === r.g && x.kind === 'tiles') : b; if (S.sel !== lastSel) { lastSel = S.sel; $('designBody').scrollTop = 0; if (S.sel && !wide.matches) requestAnimationFrame(() => inView(S.sel)); seek = ''; found = null; stills = 9; if (!tile || scope !== 'all') scope = tile ? 'one' : 'row'; } if (b && scope === 'one') scope = 'row';
    const everyTile = S.profile().state.rows.filter((x) => x.g), who = !r && !b ? 'all' : scope, rows = who === 'all' ? everyTile : who === 'row' && home ? home.rows : r ? [r] : [], ids = who === 'all' ? null : rows.map((x) => x.i);
    const title = !r && !b ? 'Whole screen' : b ? b.title : r.n, sub = !r && !b ? (wide.matches ? 'Click a row or cover to design just that.' : 'Tap a row or cover to design just that.') : tile ? `Cover in ${r.g}` : b ? `Row of ${S.plural(b.rows.length, 'cover')}` : 'Row of titles';
    S.fill($('designHead'), h('div', null, h('h2', null, title), h('p', null, sub)), (r || b || !wide.matches) && h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Done', title: 'Done', data: { k: 'dDone' }, onclick: () => { sheet = ''; if (S.sel) S.close(); else S.drawEdit(); } }, icon(wide.matches ? 'x' : 'check')));
    const seg = $('designScope'); seg.hidden = !(tile || b); if (!seg.hidden) S.seg(seg, Object.entries(SCOPES).filter(([k]) => tile || k !== 'one'), scope, (v) => { scope = v; S.drawEdit(); });
    const setAll = (v) => S.edit((p) => (who === 'all' ? [...new Set(everyTile.map((x) => x.g))] : [home.title]).forEach((g) => U.setShape(p.state, g, v)));
    const body = []; if (tile && who === 'one') { const cb = U.combined(r); if (cb) body.push(sec('made', 'Combined', cb)); body.push(photos(r)); }
    if (rows.length && (tile || b || who === 'all')) { body.push(styles(rows, ids)); const k = U.inks(rows); if (k) body.push(sec('ink', '', ...k)); if (who !== 'one') body.push(shapeSec(rows.every((x) => ((S.profile().state.gs || {})[x.g] || 'wide') === ((S.profile().state.gs || {})[rows[0].g] || 'wide')) ? (S.profile().state.gs || {})[rows[0].g] || 'wide' : '', setAll)); }
    if (r && !tile) { const { f, parts } = U.lines(r), cb = U.combined(r); if (cb) body.push(sec('made', 'Combined', cb)); body.push(shapeSec(r.a || 'poster', (v) => S.edit(() => { const x = rowOf(r.i); if (v === 'poster') delete x.a; else x.a = v; }))); if (f.seg.length) body.push(h('section', { class: 'd-sec' }, ...f.seg)); if (f.offer) body.push(f.offer); body.push(sec('titles', 'Titles', parts)); }
    if (tile && who === 'one') { const { f, parts } = U.lines(r, true); body.push(sec('titles', 'What it opens', ...f.seg, f.offer, parts, btn('Make it a row of titles', '', () => S.edit(() => { delete rowOf(r.i).g; }, `${r.n} is now a row`)))); }
    if (!r && !b) body.unshift(h('div', { class: 'd-start' }, h('p', null, 'Want a different layout?'), btn('See templates', 'pic', openTemplates)));
    if (!r && !b && !everyTile.length) body.push(h('p', { class: 'hint' }, 'Styles dress covers. Add a row of covers first.'));
    S.fill($('designBody'), body);
  }

  // ---- Adding: one window. Rows of covers and rows of titles look like what they become. ----
  const dlg = $('addWin'), LIB = { Popular: ['Trending', 'New movies', 'Hidden gems', 'Korean thrillers', '90s horror', 'Best sci-fi', 'Rom coms', 'True crime', 'Classics', 'Heist', 'Family', 'Mind-bending'], Services: 's', Genres: 'g', Decades: ['2020s', '2010s', '2000s', '90s', '80s', '70s', '60s'], Anime: ['Anime', 'Best anime', 'New anime', 'Anime movies', 'Action anime', 'Romance anime', 'Fantasy anime', 'Comedy anime', '90s anime', 'Studio Ghibli'], People: 'p', Studios: 'u', Themes: 'k', Countries: 'c' };
  let tab = 'covers', kind = 'Popular', many = 12, watch = null;
  const words = () => (Array.isArray(LIB[kind]) ? LIB[kind] : S.tags ? S.tags.tags.filter((t) => t[1].startsWith(LIB[kind] + '-') && t[3] + t[4] >= 12).sort((a, b) => b[3] + b[4] - a[3] - a[4]).slice(0, 60).map((t) => t[2]) : []);
  const item = (name) => { const x = S.understand(name); return x.s.length && !(x.left || []).length ? { name, s: x.s } : null; };
  const into = () => (S.spot || {}).group, done = (key) => { dlg.close(); S.spot = {}; if (!key) return; setTimeout(() => pick(key), 30); const e = U.find(key); if (e) { e.classList.add('fresh'); setTimeout(() => e.classList.remove('fresh'), 1800); } };
  const add = (x) => done(S.put(x, into() ? { group: into() } : S.spot && S.spot.at != null ? { at: S.spot.at } : {}));
  const strip = (x) => { const box = h('span', { class: 'w-posters', data: { s: JSON.stringify(x.s) } }, Array.from({ length: 5 }, () => h('i'))); const fill = () => { const l = Q.compile({ v: 1, rows: [{ i: 'x', ...S.rowFrom(x) }] }, S.sources)[0].metas; if (l.length) box.replaceChildren(...l.slice(0, 5).map((m) => S.art(m, '', 'late'))); }; box.fill = fill; if (x.s.every((s) => S.sources[s])) fill(); else if (watch) watch.observe(box); return box; };
  const cover = (x) => { const c = x.s.length === 1 && S.cat(x.s[0]); return h('img', { alt: '', src: c && c.cover ? S.pictureOf(c, 'wide') : S.coverUrl({ ...T.suggest({ name: x.name, sources: x.s, group: into() || '' }), title: x.name, seed: x.name, shape: 'wide' }) }); };
  function drawWin() {
    if (!dlg.open) return; if (watch) watch.disconnect(); watch = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { watch.unobserve(e.target); S.load(JSON.parse(e.target.dataset.s)).then(() => e.target.fill()); } }), { root: $('winBody'), rootMargin: '200px' });
    const g = into(), text = $('winAsk').value.trim(); $('addWinH').textContent = g ? `Add a cover to ${g}` : 'Add a row'; $('winTabs').hidden = !!g || !!text; if (!g) S.seg($('winTabs'), [['covers', 'Rows of covers'], ['titles', 'Rows of titles']], tab, (v) => { tab = v; many = 12; $('winBody').scrollTop = 0; drawWin(); });
    if (text) return answer(text, g);
    if (g || tab === 'titles') { const l = words().map(item).filter(Boolean); if (!S.tags) S.loadTags().then(drawWin, () => {});
      return S.fill($('winBody'), h('div', { class: 'chips snug', role: 'group', 'aria-label': 'Kind' }, Object.keys(LIB).map((k) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === kind), data: { k: 'wk' + k }, onclick: () => { kind = k; many = 12; drawWin(); } }, k))),
        h('div', { class: g ? 'w-covers' : 'w-rows' }, l.slice(0, many).map((x) => h('button', { type: 'button', class: 'w-card', 'aria-label': `Add ${x.name}`, data: { k: 'wa' + x.name }, onclick: () => add(x) }, h('strong', null, x.name), g ? cover(x) : strip(x)))), l.length > many && btn(`Show all ${l.length}`, '', () => { many = 99; drawWin(); }), more(g)); }
    S.fill($('winBody'), h('p', { class: 'hint' }, 'Each cover is one picture that opens its own list. Pick a set, then change anything.'), h('div', { class: 'w-sets' }, S.shelfSets().filter((s) => s.rows.length > 2).map((s) => h('button', { type: 'button', class: 'w-card', 'aria-label': `Add ${s.group}, ${s.rows.length} covers`, data: { k: 'ws' + s.group }, onclick: () => add({ ...s, group: s.group }) }, h('strong', null, s.group, h('small', null, S.plural(s.rows.length, 'cover'))), h('span', { class: `w-fan ${s.shape}` }, s.rows.slice(0, s.shape === 'poster' ? 5 : 3).map((x, i) => (s.wear ? h('img', { alt: '', src: S.coverUrl({ ...S.dressed({ i: x.name, n: x.name, s: x.s, g: s.group }, { theme: s.wear }, [i, s.rows.length]), title: x.name, shape: s.shape }) }) : (() => { const e = cover(x); if (s.shape === 'poster') { const c = S.cat(x.s[0]); e.src = c && c.cover && x.s.length === 1 ? S.pictureOf(c, 'poster') : S.coverUrl({ ...T.suggest({ name: x.name, sources: x.s, group: s.group }), title: x.name, seed: x.name, shape: 'poster', showTitle: true }); } return e; })())))))), more(g));
  }
  const more = (g) => h('div', { class: 'w-more' }, h('p', null, 'Something else?'), h('div', { class: 'btns' }, btn(g ? 'Empty cover' : 'Empty row of covers', 'plus', () => (g ? add({ name: 'My cover', s: [] }) : add({ group: 'My covers', shape: 'wide', rows: [{ name: 'My cover', s: [] }] }))), !g && btn('Empty row of titles', 'plus', () => add({ name: 'My row', s: [] })), btn('Bring a list', '', () => { const s = S.spot; dlg.close(); S.browse(s, 'list'); })));
  // What was typed, both ways it can come out. A change such as "move genres to the top" is offered as a change.
  function answer(text, g) {
    const w = !g && S.wish ? S.wish(text) : null, x = S.understand(text.replace(/\bas covers?\b/i, '').trim()), ok = x.s.length && !(x.left || []).length, it = { name: x.name, s: x.s }, heads = [...new Set(S.profile().state.rows.map((r) => r.g).filter(Boolean))], set = S.shelfSets().find((s) => s.group.toLowerCase().includes(text.toLowerCase().replace(/ as covers?$/, '')));
    const parts = []; if (w && w.list && w.list.length) parts.push(h('h3', null, 'Change your screen'), ...w.list.slice(0, 3).map((c) => h('button', { type: 'button', class: 'w-do', data: { k: 'wd' + c.label }, onclick: () => { dlg.close(); S.grant(c); } }, icon('check'), c.label))); else if (w && w.miss) parts.push(h('p', { role: 'status' }, w.miss.say), h('div', { class: 'chips' }, w.miss.close.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => { $('winAsk').value = t; drawWin(); } }, t))));
    if (set && !g) parts.push(h('h3', null, 'A whole row of covers'), h('button', { type: 'button', class: 'w-card', onclick: () => add(set) }, h('strong', null, set.group, h('small', null, S.plural(set.rows.length, 'cover'))), h('span', { class: `w-fan ${set.shape}` }, set.rows.slice(0, 3).map(cover))));
    if (ok) parts.push(...(g ? [h('div', { class: 'w-covers' }, h('button', { type: 'button', class: 'w-card', onclick: () => add(it) }, h('strong', null, it.name), cover(it)))] : [h('h3', null, 'As a row of titles'), h('button', { type: 'button', class: 'w-card', data: { k: 'wRow' }, onclick: () => add(it) }, h('strong', null, it.name), strip(it)), heads.length > 0 && h('h3', null, 'Or as one cover in'), heads.length > 0 && h('div', { class: 'chips' }, heads.map((n) => h('button', { type: 'button', class: 'chip', data: { k: 'wc' + n }, onclick: () => done(S.put(it, { group: n })) }, n)))]));
    else if (!(w && w.list && w.list.length) && !set && !(w && w.miss)) parts.push(h('p', { role: 'status' }, S.tags ? `Queued does not know what goes in “${text}”. These come closest:` : 'Getting the lists'), S.tags && h('div', { class: 'chips' }, window.QueuedRules.closest(text, S.tags, S.index.catalogs).map((o) => h('button', { type: 'button', class: 'chip', onclick: () => { $('winAsk').value = o.label; drawWin(); } }, o.label))));
    if (!S.tags) S.loadTags().then(drawWin, () => {}); S.fill($('winBody'), parts.filter(Boolean));
  }
  S.openAdd = (spot = {}) => { S.spot = { ...spot }; sheet = ''; $('winAsk').value = ''; many = 12; if (!dlg.open) dlg.showModal(); drawWin(); if (matchMedia('(hover: hover)').matches) $('winAsk').focus(); else $('addWinH').focus(); }; S.openShelf = () => {};
  $('winAsk').addEventListener('input', S.debounce(drawWin, 120)); $('winForm').addEventListener('submit', (e) => { e.preventDefault(); drawWin(); const b = $('winBody').querySelector('.w-do, .w-card'); if (b && $('winAsk').value.trim()) b.click(); });

  // ---- Templates: a whole screen at once. Your own rows are only replaced when you say so. ----
  const tpl = $('tplWin'); let like = null;
  function openTemplates() { like = null; S.loadAll().then(drawTemplates); drawTemplates(); if (!tpl.open) tpl.showModal(); }
  function drawTemplates() {
    if (!tpl.open && like) return; const p = S.profile();
    if (like) return S.fill($('tplBody'), h('button', { type: 'button', class: 'linky', onclick: () => { like = null; drawTemplates(); } }, 'All templates'), h('div', { class: 't-choice' }, h('img', { alt: '', src: S.lookPicture(like) }), h('div', { class: 'stack' }, h('h3', null, `Like ${like.name}`), h('p', { class: 'hint' }, `${like.note}. Queued’s own covers and names. Not made or approved by ${like.name}.`),
      p.state.rows.some((r) => r.g) && h('button', { type: 'button', class: 'btn btn-primary', onclick: () => { S.wear(null, like.wear, `The ${like.name} style`); tpl.close(); } }, 'Keep my rows, change the style'), h('button', { type: 'button', class: `btn ${p.state.rows.some((r) => r.g) ? '' : 'btn-primary'}`, onclick: () => { S.arrange(like); tpl.close(); scrollTo(0, 0); } }, 'Use its rows too'), h('p', { class: 'hint' }, 'Your rows are kept aside. “My own” in Templates brings them back.'))));
    const close = (e) => { if (e.target.closest('button')) setTimeout(() => tpl.close()); };
    S.fill($('tplBody'), p.mine && h('button', { type: 'button', class: 'w-do', onclick: () => { S.arrangeBack(); tpl.close(); } }, icon('undo'), 'Go back to my own rows'), h('h3', null, 'Ready-made screens'), h('div', { class: 'starters', onclick: close }, S.starterCards()), h('h3', null, 'Like a service you know'), h('div', { class: 't-likes' }, window.QueuedLooks.LIST.map((l) => h('button', { type: 'button', class: 'd-look', 'aria-pressed': String((p.like || {}).id === l.id), onclick: () => { like = l; drawTemplates(); $('tplBody').scrollTop = 0; } }, h('img', { alt: '', src: S.lookPicture(l) }), h('span', null, l.name)))));
  }
  $('tplBtn').addEventListener('click', openTemplates);

  // ---- The frame around it: view switch, the bar on a phone, first words ----
  const VIEWS = [['plain', 'Edit'], ['tv', 'TV'], ['mobile', 'Phone']], setView = S.setView; S.setView = (v) => { setView(v); drawFrame(); };
  const DOCK = [['add', 'Add', 'plus'], ['rows', 'Rows', 'rows'], ['look', 'Look', 'pic'], ['help', 'Help', 'chat'], ['done', 'Install', 'tv']];
  function drawFrame() {
    const on = S.step === 'edit'; $('viewSeg').hidden = !on; S.seg($('viewSeg'), VIEWS, S.prefs.view, S.setView); const plain = on && S.prefs.view === 'plain'; $('layers').hidden = !plain || (!wide.matches && sheet !== 'rows'); $('design').hidden = !plain || (!wide.matches && !(S.sel || sheet === 'look')); $('dock').hidden = !on || wide.matches; $('hello').hidden = !plain || !!S.prefs.met || !S.profile().state.rows.length;
    document.body.classList.toggle('editing', plain); document.body.classList.toggle('sheet-up', !wide.matches && plain && (!$('design').hidden));
    S.fill($('dock'), DOCK.map(([k, t, i]) => h('button', { type: 'button', 'aria-pressed': String(sheet === k), data: { k: 'dk' + k }, onclick: () => { if (k === 'add') return S.openAdd({}); if (k === 'done') return S.go('install'); if (k === 'help') return S.talk(true, $('dock').querySelector('[data-k=dkhelp]')); if (S.sel) S.sel = null; sheet = sheet === k ? '' : k; if (S.prefs.view !== 'plain') S.setView('plain'); S.drawEdit(); } }, icon(i), t)));
  }
  $('helloBtn').addEventListener('click', () => { S.prefs.met = true; S.savePrefs(); drawFrame(); }); $('helloTpl').addEventListener('click', () => { S.prefs.met = true; S.savePrefs(); drawFrame(); openTemplates(); }); $('rowsDone').addEventListener('click', () => { sheet = ''; S.drawEdit(); });
  $('layerAdd').addEventListener('click', () => S.openAdd({}));
  S.sheet = (k) => { S.sel = null; sheet = k; S.drawEdit(); };
  S.design = (now) => { if (now && S.sel && sheet === 'rows') sheet = ''; drawFrame(); if (!now) return; if (!$('layers').hidden) drawRows(); if (!$('design').hidden) { const f = document.activeElement; if (!(f && f.type === 'color')) design(now); } };
  canvas.addEventListener('dblclick', (e) => { const s = e.target.closest('.sec-name'); if (s) S.typeOver(s.closest('[data-key]').dataset.key); });
  wide.addEventListener('change', () => S.drawEdit());
})();
