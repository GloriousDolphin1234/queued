/* Studio core: storage, profiles, pool loading, DOM helpers, toasts and undo. All build rules are in engine.js. */
window.Studio = (() => {
  'use strict';
  const Q = window.QueuedEngine, R = window.QueuedRules, S = { step: '' };
  const $ = S.$ = (id) => document.getElementById(id);

  // ---- DOM. Text always goes in as text nodes; nothing here parses HTML. ----
  const SVG = 'http://www.w3.org/2000/svg';
  S.h = function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'data') Object.assign(el.dataset, v);
      else if (['value', 'checked', 'disabled', 'hidden'].includes(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat().filter((x) => x != null && x !== false));
    return el;
  };
  S.icon = (name) => {
    const s = document.createElementNS(SVG, 'svg'), u = document.createElementNS(SVG, 'use');
    s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${name}`); s.append(u); return s;
  };
  // Rebuild a container without losing keyboard focus or scroll: focusable parts carry data-k.
  S.fill = (el, ...kids) => {
    const a = document.activeElement, k = a && el.contains(a) && a.dataset.k, top = el.scrollTop, caret = k && a.tagName === 'INPUT' && a.type === 'text' ? a.selectionStart : null;
    el.replaceChildren(...kids.flat(2).filter((x) => x != null && x !== false));
    el.scrollTop = top;
    if (k) { const n = el.querySelector(`[data-k="${CSS.escape(k)}"]`); if (n && !n.disabled) { n.focus({ preventScroll: true }); if (caret != null) n.setSelectionRange(caret, caret); } }
  };
  S.seg = (el, items, value, pick) => S.fill(el, items.map(([v, label]) =>
    S.h('button', { type: 'button', 'aria-pressed': String(v === value), data: { k: v }, onclick: () => pick(v) }, label)));
  S.link = (href, text) => S.h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  S.plural = (n, one) => `${n} ${n === 1 ? one : one + 's'}`;
  S.kindWord = (metas, t) => { const k = new Set(metas.map((m) => m.type)); return k.size > 1 ? 'Movies and series' : S.typeWord([...k][0] || t); };
  S.typeWord = (t) => (t === 'series' ? 'Series' : 'Movies');
  S.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  // Posters come from the preview module, which letters the title when an image host fails. Here they sit beside their name.
  S.art = (meta, shape, letters) => S.h('span', { class: 'art', 'aria-hidden': 'true' }, window.QueuedPreview.poster(meta, { wide: shape === 'wide', square: shape === 'square', letters }));

  // ---- Storage ----
  const own = document.documentElement.dataset.store || ''; // a try-out page reads what is there but keeps its changes to itself
  const read = (k, d) => { try { return JSON.parse((own && localStorage.getItem(own + k)) || localStorage.getItem(k)) || d; } catch { return d; } };
  let warned = false;
  const write = (k, v) => { try { localStorage.setItem(own + k, JSON.stringify(v)); return true; } catch { if (!warned) { warned = true; S.toast('This browser is not saving changes. Make a backup under Share before you leave.'); } return false; } };
  S.prefs = Object.assign({ view: 'plain', hinted: false, provider: 'gemini', models: {}, worker: '', gh: {}, seen: false, app: '', way: 'mood' }, read('queued.prefs', {}));
  S.savePrefs = () => write('queued.prefs', S.prefs);
  S.keys = read('queued.keys', {});
  S.setKey = (name, v) => { v = v.trim(); if (v) S.keys[name] = v; else delete S.keys[name]; write('queued.keys', S.keys); };
  S.store = read('queued.profiles', null);
  S.save = () => write('queued.profiles', S.store);
  // True when this browser still has room for `extra` more characters (photos are large).
  S.fits = (extra) => { let ok = true; try { localStorage.setItem('queued.probe', 'x'.repeat(extra)); } catch { ok = false; } try { localStorage.removeItem('queued.probe'); } catch { /* storage is off */ } return ok; };

  // ---- Change events ----
  const subs = []; let cache = null;
  S.onChange = (fn) => subs.push(fn);
  S.refresh = () => { cache = null; subs.forEach((fn) => fn()); };
  S.changed = () => { S.save(); S.refresh(); };

  // ---- Profiles ----
  S.profile = () => S.store.profiles.find((p) => p.id === S.store.active) || S.store.profiles[0];
  S.uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  S.uniqueName = (name) => { const has = (n) => S.store.profiles.some((p) => p.name === n); let n = name, i = 2; while (has(n)) n = `${name} ${i++}`; return n; };
  S.makeProfile = (name, state, covers) => { const c = Q.cleanState({ ...state, n: name }); delete c.k; S.tidy(c); c.rows.forEach((r) => { delete r.c; }); return { id: S.uid(), name: c.n, state: c, covers: covers || {} }; };
  S.addProfile = (p) => { S.edit(() => { S.store.profiles.push(p); S.store.active = p.id; S.sel = null; }); return S.load(S.neededIds()).then(S.refresh); };

  // Queue order as blocks: a loose row, or a heading with its tiles. Unlike the engine's layout this keeps switched-off rows.
  S.blocks = (state) => {
    const by = new Map(), out = [];
    for (const r of state.rows) {
      if (!r.g) { out.push({ kind: 'row', rows: [r] }); continue; }
      if (!by.has(r.g)) { const b = { kind: 'tiles', title: r.g, aspect: (state.gs || {})[r.g] || 'wide', rows: [] }; by.set(r.g, b); out.push(b); }
      by.get(r.g).rows.push(r);
    }
    return out;
  };
  // Keep the tiles of a heading next to each other, so the saved order is the order on screen.
  S.tidy = (state) => { state.rows = S.blocks(state).flatMap((b) => b.rows); if (state.gs) { for (const g of Object.keys(state.gs)) if (!state.rows.some((r) => r.g === g)) delete state.gs[g]; if (!Object.keys(state.gs).length) delete state.gs; } };

  // Library titles may have no rating yet. Then a rating filter would empty every row, so it is left out.
  S.hasRatings = (p = S.profile()) => p.state.rows.some((r) => (r.m || []).some((m) => m[4] > 0) || r.s.some((id) => (S.sources[id] || []).some((m) => +m.imdbRating > 0)));
  // The state that travels in a link. The RPDB key is only in it when this build uses RPDB.
  // bare: without the public addresses of the covers, which take a moment to look up.
  S.state = (p = S.profile(), withKey = true, bare = false) => {
    const s = { ...p.state, n: p.name }; if (!bare && S.publicCover) s.rows = s.rows.map((r) => { const x = r.g && !r.o && S.publicCover(r, p); return x && x.c ? { ...r, c: x.c } : r; }); delete s.k;
    if (s.r && S.neededIds(p).every((id) => S.sources[id]) && !S.hasRatings(p)) delete s.r;
    if (withKey && p.rpdb && S.keys.rpdb) s.k = S.keys.rpdb;
    return Q.cleanState(s);
  };

  // ---- Undo and redo: snapshots of all profiles. Steps with the same key close together count as one. ----
  let past = [], future = [], lastKey = '', lastAt = 0;
  const snap = () => JSON.stringify(S.store);
  // Apps list a row as movies or series. Unless it was set by hand, that is the kind most of its titles have.
  S.kindFor = (r) => { const { o, a, g, ...x } = r, l = Q.compile({ v: 1, rows: [x] }, S.sources)[0].metas; return !l.length ? r.t : l.filter((m) => m.type === 'series').length * 2 >= l.length ? 'series' : 'movie'; }; // a tie goes to series: AIOStreams can take series for films in a movies row
  function retype(p, prev) { for (const r of p.state.rows) if (prev.has(r.i) && prev.get(r.i) !== JSON.stringify([r.s, r.m]) && !(p.kinds || {})[r.i] && r.s.every((s) => S.sources[s])) r.t = S.kindFor(r); }
  // The order in which covers came to the screen. Older ones keep their film still when one is added (studio-covers.js).
  function arrive(p, was) { const had = new Set(p.seen || was), fresh = p.state.rows.filter((r) => r.g && !had.has(r.i)).map((r) => r.i).sort(); if (fresh.length && (was.length || p.seen)) p.seen = [...(p.seen || was.sort()), ...fresh].slice(-600); }
  S.edit = (fn, undoText, key) => {
    const before = snap(), was = JSON.stringify(S.profile().state); const prev = new Map(S.profile().state.rows.map((r) => [r.i, JSON.stringify([r.s, r.m])])); const old = S.profile(), had = old.state.rows.length ? S.shot(old) : null; fn(S.profile()); if (had && S.profile().id === old.id && !S.profile().state.rows.length) S.profile().last = had; if (S.profile().id === old.id) arrive(old, [...prev.keys()]); retype(S.profile(), prev); S.store.profiles.forEach((p) => S.tidy(p.state));
    S.store.profiles.forEach((p) => { if (p.auto && p.id === S.store.active && JSON.stringify(p.state) !== was) delete p.auto; });
    if (snap() === before) { S.refresh(); return; }
    const joined = key && key === lastKey && Date.now() - lastAt < 1500; lastKey = key || ''; lastAt = Date.now();
    if (!joined) past.push(before);
    if (past.length > 40) past.shift();
    future = []; S.changed();
    if (undoText) S.toast(undoText, 'Undo', () => { const i = past.indexOf(before); if (i >= 0) { past.length = i + 1; S.undo(); } });
  };
  // Emptying a screen puts it aside, on this device, until something else is put aside.
  S.shot = (p) => JSON.parse(JSON.stringify({ rows: p.state.rows, gs: p.state.gs || {}, covers: p.covers, look: p.look, mine: p.mine, like: p.like }));
  const onto = (p, l) => { p.state.rows = l.rows; p.state.gs = l.gs; p.covers = l.covers; for (const k of ['look', 'mine', 'like']) if (l[k]) p[k] = l[k]; else delete p[k]; };
  S.empty = () => { S.sel = null; S.edit((p) => onto(p, { rows: [], gs: {}, covers: {} }), 'Emptied your screen'); if (S.wide()) S.openShelf('add'); };
  S.bringBack = () => { S.sel = null; S.edit((p) => { const l = p.last; if (!l) return; delete p.last; if (p.state.rows.length) p.last = S.shot(p); onto(p, l); }, 'Your screen is back'); S.load(S.neededIds()).then(S.refresh); };
  function travel(from, to) {
    const b = from.pop(); if (!b) return false;
    to.push(snap()); lastKey = '';
    const now = S.store.profiles; S.store = JSON.parse(b);
    // Where a build was exported to is a fact, not an edit: undo never forgets it.
    S.store.profiles.forEach((p) => { const c = now.find((x) => x.id === p.id); if (c) for (const k of ['published', 'gist', 'exported', 'dir', 'host']) if (c[k]) p[k] = c[k]; else delete p[k]; });
    S.changed(); S.load(S.neededIds()).then(S.refresh); return true;
  }
  // Several edits as one step: one Undo takes all of them back.
  S.together = (fn, text) => {
    const before = snap(), was = past.slice(); fn(); lastKey = ''; if (snap() === before) return false; past = [...was, before].slice(-40);
    S.toast(text, 'Undo', () => { const i = past.indexOf(before); if (i >= 0) { past.length = i + 1; S.undo(); } }); return true;
  };
  S.undo = () => travel(past, future);
  S.redo = () => travel(future, past);
  S.canUndo = () => past.length > 0; S.canRedo = () => future.length > 0;

  // ---- Toasts and questions ----
  S.toast = (text, action, fn) => {
    const box = $('toasts');
    box.replaceChildren(); // one at a time: a second card would cover what was just changed
    const t = S.h('div', { class: 'toast' }, S.h('span', null, text));
    if (action) t.append(S.h('button', { type: 'button', class: 'btn', onclick: () => { t.remove(); fn(); } }, action));
    box.append(t);
    let timer; const arm = () => { clearTimeout(timer); timer = setTimeout(() => t.remove(), action ? 8000 : 4500); };
    for (const e of ['pointerenter', 'focusin']) t.addEventListener(e, () => clearTimeout(timer));
    for (const e of ['pointerleave', 'focusout']) t.addEventListener(e, arm);
    arm();
  };
  // choices: [[value, label, className]]; resolves to the value, or null when dismissed.
  S.ask = (title, text, choices) => new Promise((done) => {
    const d = $('askDlg'); $('askH').textContent = title; $('askText').textContent = text;
    let val = null;
    S.fill($('askBtns'), S.h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => d.close() }, 'Cancel'),
      choices.map(([v, label, c]) => S.h('button', { type: 'button', class: `btn ${c || ''}`, onclick: () => { val = v; d.close(); } }, label)));
    const end = () => { if (d.open) return; d.removeEventListener('close', end); done(val); }; // the close event comes late: a question asked meanwhile must not take it as its answer
    d.addEventListener('close', end);
    d.showModal();
  });
  S.copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = S.h('textarea', { class: 'sr-only' }); t.value = text; (document.querySelector('dialog[open]') || document.body).append(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      if (!ok) { S.toast('Copying is blocked here. Select the text and copy it yourself.'); return false; }
    }
    S.toast(done); return true;
  };
  S.download = (name, data, type) => {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
    S.h('a', { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  // ---- Pool ----
  S.index = { addon: { id: 'io.github.queued', name: 'Queued', version: '1.0.0' }, categories: [], catalogs: [] };
  S.sources = {}; S.failed = new Set();
  S.cat = (id) => S.index.catalogs.find((c) => c.id === id);
  const loading = {}, files = {};
  // The daily title pool: S.tags is titles/tags.json once it is here, the titles come only when a rule needs them.
  const file = (name, kind) => files[name] = files[name] || fetch(`titles/${name}`).then((r) => { if (!r.ok) throw 0; return r[kind](); }).catch((e) => { delete files[name]; throw e; });
  S.tags = null; S.loadTags = () => file('tags.json', 'json').then((t) => (S.tags = t));
  S.titles = {}; S.loadTitles = (kind) => Promise.all([S.loadTags(), file(`${kind}.txt`, 'text')]).then(([, t]) => (S.titles[kind] = t));
  S.fromRule = (rule, limit) => { const { kind } = R.read(rule); return S.tags && S.titles[kind] ? R.choose(rule, S.tags, S.titles[kind], limit) : null; };
  S.sourceName = (id) => (R.isRule(id) ? (S.tags ? R.nameFor(id, S.tags) : 'Titles that fit a rule') : (S.cat(id) || { name: id }).name);
  // The rule behind a source: the rule itself, or that of a ready-made row that fills itself.
  S.ruleOf = (id) => (R.isRule(id) ? id : (((S.cat(id) || {}).source || {}).kind === 'rule' ? S.cat(id).source.rule : ''));
  S.daily = (r) => !r.m && r.s.length > 0 && r.s.every((s) => R.isRule(s) || (S.cat(s) || {}).source);
  S.load = (ids) => Promise.all(ids.filter((id) => !S.sources[id]).map((id) => loading[id] = loading[id] || (async () => {
    const c = S.cat(id);
    try {
      const rule = S.ruleOf(id); if (rule) { await S.loadTitles(R.read(rule).kind); S.sources[id] = S.fromRule(rule); S.failed.delete(id); return; }
      if (!c) throw 0;
      const r = await fetch(c.path); if (!r.ok) throw 0;
      const j = await r.json(); if (!Array.isArray(j.metas)) throw 0;
      S.sources[id] = j.metas; S.failed.delete(id);
    } catch { S.failed.add(id); delete loading[id]; }
  })()));
  S.loadAll = () => S.load(S.index.catalogs.map((c) => c.id));
  S.neededIds = (p = S.profile()) => [...new Set(p.state.rows.flatMap((r) => r.s))];
  S.pool = () => { const seen = new Set(); return S.index.catalogs.flatMap((c) => S.sources[c.id] || []).filter((m) => !seen.has(m.id) && seen.add(m.id)); };
  // Only rows that are switched on; look results up by id.
  S.compiled = () => cache || (cache = Q.compile(S.state(S.profile(), true, true), S.sources));
  S.rawCount = (row) => new Set([...row.s.flatMap((id) => (S.sources[id] || []).map((m) => m.id)), ...(row.m || []).map((m) => m[0])]).size;

  S.newRowId = (name) => { const ids = new Set(S.profile().state.rows.map((r) => r.i)), b = Q.slug(name); let id = b, n = 2; while (ids.has(id)) id = `${b}-${n++}`; return id; };
  S.rowFromCatalog = (c) => ({ i: c.id, n: c.name, t: c.type, s: [c.id] });
  // Where the next row goes: { at: index of a block, group: heading }. The Add sheet sets it.
  S.spot = {};
  S.place = (p, row) => {
    const { at, group } = S.spot, all = S.blocks(p.state);
    if (group && !row.g) row.g = group;
    if (at == null || row.g && all.some((b) => b.title === row.g)) { p.state.rows.push(row); return; }
    all.splice(at, 0, { rows: [row] }); S.spot.at++; p.state.rows = all.flatMap((b) => b.rows);
  };
  S.siteRows = () => S.index.catalogs.filter((c) => c.default).map(S.rowFromCatalog);
  // The owner's own arrangement: loose rows first, then the headings with tiles. A library row may be in both.
  S.siteLayout = () => {
    const tiles = Array.isArray(S.index.tiles) ? S.index.tiles : []; if (!tiles.length) return null;
    const rows = (S.index.loose || []).map(S.cat).filter(Boolean).map(S.rowFromCatalog), gs = {};
    for (const t of tiles) for (const c of (t.rows || []).map(S.cat).filter(Boolean)) { rows.push({ ...S.rowFromCatalog(c), i: Q.slug(`${t.name} ${c.id}`), g: t.name }); gs[t.name] = t.shape || 'wide'; }
    return { rows, gs };
  };
  S.shapeFor = (heading) => (/genre|mood/i.test(heading) ? 'poster' : 'wide');

  // First visit: the site's own arrangement waits behind the start screen. `auto` marks a build nobody has touched.
  S.seed = () => { const p = S.makeProfile('My build', S.siteLayout() || { rows: S.siteRows().length ? S.siteRows() : S.index.catalogs.slice(0, 6).map(S.rowFromCatalog) }); p.auto = true; S.store = { active: p.id, profiles: [p] }; };
  return S;
})();
