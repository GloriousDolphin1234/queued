/* The Add sheet: one box that turns words into rows ("trending movies, anime, 90s horror"), words to tap, and the ready-made rows. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, R = window.QueuedRules, T = window.QueuedTiles, { $, h, icon } = S, box = $('libSearch');
  const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, ''), cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const btn = (text, fn, o = {}) => h('button', { type: 'button', class: `btn ${o.class || ''}`, disabled: !!o.disabled, data: { k: 'q' + text }, onclick: fn }, text);
  let cat = '', words = 'g', changed = {}; // changed: what the visitor picked for a part of the text instead of what it was read as

  S.pictureOf = (c, shape = 'wide') => (c.cover ? `covers/${shape}/${encodeURIComponent(c.id)}.jpg` : S.coverUrl({ ...T.suggest({ name: c.name, sources: [c.id], group: '' }), title: c.name, seed: c.id, shape }));
  S.browse = (spot = {}, way = 'library') => {
    S.spot = { ...spot }; $('addH').textContent = spot.group ? `Add to ${spot.group}` : 'Browse everything'; box.value = ''; cat = ''; changed = {}; S.makeWay(way); draw(); $('addDlg').showModal(); if (matchMedia('(min-width: 900px)').matches) box.focus();
    S.loadTags().then(draw, draw); S.loadAll().then(draw);
  };

  // ---- Reading the box. Each part between commas becomes one row. ----
  const BARE = / ?\b(movies?|films?|shows?|series|tv|the|row|on|from)\b/g;
  // Ready-made rows by their own name win: they have a picture and full descriptions. "Trending" is both kinds, "Trending movies" is one.
  function readyMade(text) {
    const k = R.plain(text), bare = k.replace(BARE, '').trim(), kind = /\b(movies?|films?)\b/.test(k) ? 'movie' : /\b(shows?|series|tv)\b/.test(k) ? 'series' : '';
    const like = bare ? S.index.catalogs.filter((c) => (!kind || c.type === kind) && R.plain(c.name).replace(BARE, '').trim() === bare) : [];
    return kind ? like.slice(0, 1) : ['movie', 'series'].map((t) => like.find((c) => c.type === t)).filter(Boolean);
  }
  S.understand = (text) => {
    if (changed[text]) return { name: cap(text), ...changed[text] };
    const own = readyMade(text), kinds = /\b(movies?|films?|shows?|series|tv)\b/i.test(text), row = own.length && { name: own.length === 1 && kinds ? own[0].name : cap(text), s: own.map((c) => c.id), left: [] };
    if (own.length === 2 || (own.length && kinds) || (own.length && !own[0].source)) return row;
    if (!S.tags) return row || { name: cap(text), wait: true, s: [], left: [] };
    const p = R.parse(text, S.tags); return p.found && !p.left.length ? { name: cap(text), s: R.rules(p), left: [] } : row || (p.found ? { name: cap(text), s: R.rules(p), left: p.left } : { name: cap(text), s: [], left: p.left, none: true });
  };
  const parts = () => [...new Set(box.value.split(/[,;\n]+/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 12);
  S.rowFrom = (x) => ({ n: x.name.slice(0, 80), t: x.s.every((s) => (R.isRule(s) ? R.read(s).kind : (S.cat(s) || {}).type) === 'series') ? 'series' : 'movie', s: x.s, ...(x.s.length > 1 ? { x: 1 } : {}) });
  const titlesOf = (x) => Q.compile({ v: 1, rows: [{ i: 'x', ...S.rowFrom(x) }] }, S.sources)[0].metas;

  // What a rule row looks for, as chips, with movies, series or both. set(rules) gets the changed rules.
  S.ruleChips = (s, set, noKind) => {
    const kinds = s.map((x) => R.read(x).kind), as = kinds.length > 1 ? 'both' : kinds[0], seg = h('div', { class: 'seg small', role: 'group', 'aria-label': 'Movies or series' });
    S.seg(seg, [['movie', 'Movies'], ['series', 'Series'], ['both', 'Both']], as, (v) => { const r = R.read(s[0]); set((v === 'both' ? ['movie', 'series'] : [v]).map((kind) => R.write({ ...r, kind }))); });
    return h('div', { class: 'chips' }, !noKind && seg, R.chips(s[0], S.tags).map((c) => h('button', { type: 'button', class: 'chip on', 'aria-label': `Take out ${c.label}`, data: { k: 'rc' + c.tag }, onclick: () => set(s.map((x) => R.without(x, c.tag))) }, c.label, icon('x'))));
  };

  function part(text) {
    const x = S.understand(text), ids = x.s, waiting = x.wait || ids.some((s) => !S.sources[s] && !S.failed.has(s)), l = waiting ? [] : titlesOf(x), set = (s) => { changed[text] = { s, left: [] }; draw(); };
    if (ids.some((s) => !S.sources[s] && !S.failed.has(s))) S.load(ids).then(draw);
    const swap = (o) => { const all = parts().map((p) => (p === text ? o.label : p)); box.value = all.join(', '); if (o.rule) changed[o.label] = { s: [o.rule], left: [] }; draw(); };
    if (x.none) return h('div', { class: 'made none' }, h('strong', null, `Queued does not know what goes in “${x.name}”.`), h('p', { class: 'hint' }, 'Pick the closest, or add a word such as comedy, Korean or 90s.'), h('div', { class: 'chips' }, R.closest(text, S.tags, S.index.catalogs).map((o) => h('button', { type: 'button', class: 'chip', onclick: () => swap(o) }, o.label))));
    const rule = ids.every(R.isRule), c = !rule && S.cat(ids[0]);
    return h('div', { class: 'made' }, h('div', { class: 'made-top' }, h('strong', null, x.name), h('span', { class: 'hint' }, waiting ? 'Finding titles' : l.length ? `${S.many(x, l.length)}${rule || c && c.source ? ', updates daily' : ''}` : 'No titles fit all of this. Take a word out.')),
      h('div', { class: 'strip', 'aria-hidden': 'true' }, waiting ? Array.from({ length: 8 }, () => h('span', { class: 'ghost' })) : l.slice(0, 12).map((m) => S.art(m, '', 'late'))),
      rule && S.tags && S.ruleChips(ids, set), x.left.length > 0 && h('p', { class: 'hint' }, `Not used: ${x.left.join(', ')}`));
  }
  const ready = () => parts().map((t) => S.understand(t)).filter((x) => x.s.length && (x.s.some((s) => !S.sources[s]) || titlesOf(x).length));
  function add(tiles) {
    const l = ready(); if (!l.length) return; const made = [], many = S.plural(l.length, tiles || S.spot.group ? 'cover' : 'row');
    S.edit((p) => {
      const g = S.spot.group || (tiles ? S.freeHeading('My picks') : '');
      l.forEach((x) => { const i = S.newRowId(g ? `${g} ${x.name}` : x.name); S.place(p, { ...S.rowFrom(x), i, ...(g ? { g } : {}) }); made.push(i); });
      if (tiles && !S.spot.group) S.setShape(p.state, g, S.shapeFor(g));
      S.sel = l.length === 1 ? 'r:' + made[0] : null;
    }, `Added ${many}`);
    S.load(l.flatMap((x) => x.s)).then(S.refresh); $('addDlg').close(); if (l.length === 1) S.open('r:' + made[0]);
    else setTimeout(() => { const e = document.querySelector(`[data-key="r:${made[0]}"]`); if (e) e.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
  }

  // ---- Words to tap, for those who would rather not type ----
  const TABS = [['g', 'Genres'], ['s', 'Services'], ['c', 'Countries'], ['y', 'Years'], ['k', 'Themes'], ['u', 'Studios'], ['p', 'People'], ['o', 'Order']];
  const FIXED = { y: ['2020s', '2010s', '2000s', '90s', '80s', '70s', '60s', 'Classics'], o: ['Trending', 'Best', 'New', 'Hidden gems'] };
  function wordList() {
    if (FIXED[words]) return FIXED[words]; if (!S.tags) return [];
    const l = S.tags.tags.filter((t) => t[1].startsWith(words + '-') && t[3] + t[4] >= 15).sort((a, b) => b[3] + b[4] - a[3] - a[4]); return l.slice(0, words === 'g' ? 30 : 24).map((t) => t[2]);
  }
  function tap(w) {
    const at = box.value.lastIndexOf(','), before = box.value.slice(0, at + 1), now = box.value.slice(at + 1).trim(), has = ` ${now.toLowerCase()} `.includes(` ${w.toLowerCase()} `);
    const next = has ? ` ${now} `.replace(new RegExp(` ${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} `, 'i'), ' ').trim() : `${now} ${w}`.trim(); box.value = (before ? before + ' ' : '') + next; draw();
  }

  function draw() {
    const l = parts(), g = S.spot.group || '', ok = ready().length; $('askHint').hidden = l.length > 0;
    S.fill($('quick'), l.map(part), l.length > 0 && h('div', { class: 'btns' }, btn(g ? (ok > 1 ? `Add ${ok} covers` : 'Add cover') : ok > 1 ? `Add ${ok} rows` : 'Add row', () => add(false), { class: 'btn-primary', disabled: !ok }), !g && btn('Add as covers', () => add(true), { disabled: !ok }), btn('And another', () => { box.value = box.value.replace(/[,\s]*$/, ', '); box.focus(); draw(); }, { class: 'btn-quiet', disabled: !ok })));
    $('wordBox').hidden = !S.tags; S.seg($('wordTabs'), TABS, words, (v) => { words = v; draw(); });
    const now = ` ${box.value.slice(box.value.lastIndexOf(',') + 1).trim().toLowerCase()} `;
    S.fill($('words'), wordList().map((w) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(now.includes(` ${w.toLowerCase()} `)), data: { k: 'w' + w }, onclick: () => tap(w) }, w)));
    gallery(l);
  }

  // ---- Ready-made rows ----
  function gallery(typed) {
    const q = typed.length ? norm(typed[typed.length - 1]) : '', rows = S.profile().state.rows, g = S.spot.group || '';
    S.fill($('libCats'), [['', 'All'], ...S.index.categories.map((c) => [c.id, c.name])].map(([v, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === cat), data: { k: 'c' + v }, onclick: () => { cat = v; draw(); } }, t)));
    const list = S.index.catalogs.filter((c) => !cat || c.category === cat).map((c) => { const hit = q.length > 2 ? (S.sources[c.id] || []).filter((m) => norm(m.name).includes(q)) : []; return q && !hit.length && !norm(`${c.name} ${c.category}`).includes(q) ? null : [c, hit]; }).filter(Boolean);
    $('gallery').hidden = !!q && !list.length; $('galleryH').textContent = q ? 'Ready-made rows that match' : 'Or tap a ready-made row'; $('libCats').hidden = !!q;
    const mine = (c) => rows.find((r) => r.s.length === 1 && r.s[0] === c.id && !r.m && (r.g || '') === g), c0 = S.index.categories.find((c) => c.id === cat);
    S.fill($('libList'), !g && c0 && !q && list.length > 1 && h('button', { type: 'button', class: 'btn', onclick: () => { S.edit((p) => { const n = S.freeHeading(c0.name.slice(0, 36)); list.forEach(([c]) => S.place(p, { ...S.rowFromCatalog(c), i: S.newRowId(`${n} ${c.id}`), g: n })); S.setShape(p.state, n, S.shapeFor(n)); }, `Added ${c0.name} as covers`); $('addDlg').close(); } }, `Add all ${list.length} as covers`),
      h('div', { class: 'lib-grid' }, list.map(([c, hit]) => { const own = mine(c); return h('button', { type: 'button', class: 'lib', 'aria-pressed': String(!!own), 'aria-label': `${own ? 'Remove' : 'Add'} ${c.name}`, data: { k: 'l' + c.id }, onclick: () => { S.edit((p) => { if (own) p.state.rows = p.state.rows.filter((r) => r.i !== own.i); else S.place(p, { ...S.rowFromCatalog(c), i: S.newRowId(c.id) }); }); draw(); } },
        h('span', { class: 'lib-pic' }, h('img', { alt: '', loading: 'lazy', src: S.pictureOf(c) }), h('span', { class: 'lib-mark' }, icon(own ? 'check' : 'plus'))), h('strong', null, c.name), h('span', { class: 'hint' }, hit.length ? `Has ${hit[0].name}` : `${S.many({ s: [c.id] }, (S.sources[c.id] || []).length || c.count || 0)}${c.source ? ', updates daily' : ''}`)); })));
  }
  box.addEventListener('input', S.debounce(draw, 140));
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); draw(); if (ready().length) add(false); } });
})();
