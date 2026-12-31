/* Queued curator: edits the static pool of a local clone through the File System Access API.
 * Nothing is written until the owner confirms in the "Review changes" dialog.
 *
 * doc   what is on screen: { index, metas:{rowId:[meta]}, extra:{rowId:{}} }. Treated as immutable;
 *       every edit goes through change(), which swaps in a new doc and keeps the old one for undo.
 * base  the same shape as last read from disk, plus files:{path:text}. */
(function () {
  'use strict';
  const Q = window.QueuedEngine;
  const $ = (id) => document.getElementById(id);
  const INDEX = 'catalogs_index.json', MANIFEST = 'manifest.json';
  const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/, SAFE_PATH = /^catalog\/[a-z0-9-]+\/[a-z0-9-]+\.json$/;
  const RESERVED = ['movie', 'series'];
  const CINEMETA = 'https://v3-cinemeta.strem.io', TMDB = 'https://api.themoviedb.org/3';
  const FIELD_ORDER = ['id', 'type', 'name', 'poster', 'background', 'releaseInfo', 'genres', 'imdbRating', 'cast', 'director', 'description', 'trailers'];
  const TYPE_NAME = { movie: 'Movies', series: 'Series' };

  let root = null, doc = null, base = null;
  let past = [], future = [], coalesce = null;
  const ui = { row: null, title: null, picked: new Set(), anchor: null, panel: 'row', filter: '', busy: false, closed: new Set() };

  // ---------- Small DOM helpers. Text only ever goes in through textContent. ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'fk') el.dataset.fk = v;
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected' || k === 'draggable') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat(3).filter((k) => k != null && k !== false));
    return el;
  }
  const ICONS = {
    left: 'M10 3 5 8l5 5', right: 'm6 3 5 5-5 5', up: 'm3 10 5-5 5 5', down: 'm3 6 5 5 5-5',
    close: 'M4 4l8 8M12 4l-8 8', check: 'm3 8.5 3.2 3.2L13 5', plus: 'M8 3v10M3 8h10',
  };
  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'icon');
    p.setAttribute('d', ICONS[name]); s.append(p);
    return s;
  }
  const btn = (text, onclick, cls = '', props = {}) => h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick, ...props }, text);
  const iconBtn = (name, label, onclick, props = {}) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick, ...props }, icon(name));
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const isHttps = (u) => /^https:\/\/[^\s]+$/.test(u || '');

  /* Rebuild part of the page without losing the keyboard position. */
  function repaint(host, kids) {
    const a = document.activeElement, fk = host.contains(a) ? a.dataset.fk : null;
    const sel = fk && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
    host.replaceChildren(...kids.flat().filter(Boolean));
    if (!fk) return;
    const next = [...host.querySelectorAll('[data-fk]')].find((e) => e.dataset.fk === fk);
    if (!next) return;
    next.focus({ preventScroll: true });
    if (sel && sel[0] != null) try { next.setSelectionRange(...sel); } catch { /* selects and checkboxes */ }
  }

  let toastTimer;
  function toast(text, action, onAction) {
    clearTimeout(toastTimer);
    $('toast').replaceChildren(h('div', { class: 'toast-card' }, h('span', {}, text),
      action && btn(action, () => { $('toast').replaceChildren(); onAction(); }, 'btn-quiet')));
    toastTimer = setTimeout(() => $('toast').replaceChildren(), action ? 9000 : 6000);
  }

  /* One real <dialog> at a time. build(close) returns {title, body, actions}. Resolves with the value passed to close(). */
  function ask(build, cls = '') {
    return new Promise((resolve) => {
      const back = document.activeElement, d = h('dialog', { class: `glass dialog ${cls}`, 'aria-labelledby': 'dialog-title' });
      let value;
      const close = (v) => { value = v; d.close(); };
      const { title, body, actions } = build(close, d);
      d.append(h('h2', { id: 'dialog-title', tabindex: '-1' }, title), h('div', { class: 'dialog-body' }, body), h('div', { class: 'dialog-actions' }, actions));
      d.addEventListener('close', () => { d.remove(); if (back && back.isConnected) back.focus(); resolve(value); });
      document.body.append(d);
      d.showModal();
      (d.querySelector('[data-first]') || d.querySelector('input, select, .btn-primary') || d).focus();
    });
  }
  function onEnter(fn) { return (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); fn(); } }; }
  function labelled(label, input, hint) {
    const id = input.id || (input.id = `f${Math.random().toString(36).slice(2, 9)}`);
    if (hint) input.setAttribute('aria-describedby', `${id}-hint`);
    return h('div', { class: 'form-row' }, h('label', { class: 'label', for: id }, label), input, hint && h('p', { class: 'hint', id: `${id}-hint` }, hint));
  }
  const select = (options, value, onchange, props = {}) => h('select', { class: 'field', onchange: (e) => onchange(e.target.value), ...props },
    options.map(([v, t, disabled]) => h('option', { value: v, selected: v === value, disabled }, t)));

  // ---------- Remembered folder ----------
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('queued-curator', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', mode), req = fn(tx.objectStore('kv'));
        tx.oncomplete = () => { open.result.close(); resolve(req.result); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }
  const rememberFolder = (handle) => idb('readwrite', (s) => s.put(handle, 'folder')).catch(() => {});
  const rememberedFolder = () => idb('readonly', (s) => s.get('folder')).catch(() => null);

  // ---------- Files. Every path is checked before it is used. ----------
  function parts(path) {
    if (path !== INDEX && path !== MANIFEST && !SAFE_PATH.test(path)) throw new Error(`Refused to use the path "${path}".`);
    return path.split('/');
  }
  async function dirOf(path, create) {
    let dir = root;
    for (const p of parts(path).slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create });
    return dir;
  }
  const missing = (e) => { if (e && e.name === 'NotFoundError') return null; throw e; };
  async function read(path) {
    try { return await (await (await (await dirOf(path)).getFileHandle(parts(path).pop())).getFile()).text(); } catch (e) { return missing(e); }
  }
  async function write(path, text) {
    const file = await (await dirOf(path, true)).getFileHandle(parts(path).pop(), { create: true });
    const out = await file.createWritable();
    try { await out.write(text); await out.close(); } catch (e) { await out.abort().catch(() => {}); throw e; }
  }
  async function erase(path) {
    try { await (await dirOf(path)).removeEntry(parts(path).pop()); } catch (e) { missing(e); }
  }
  async function listMirrors() {
    const out = [];
    for (const type of RESERVED) {
      try {
        const dir = await (await root.getDirectoryHandle('catalog')).getDirectoryHandle(type);
        for await (const [name, handle] of dir.entries()) if (handle.kind === 'file' && SAFE_PATH.test(`catalog/${type}/${name}`)) out.push(`catalog/${type}/${name}`);
      } catch (e) { missing(e); }
    }
    return out;
  }
  function parse(text, path) {
    try { return JSON.parse(text); } catch (e) { throw new Error(`${path} is not valid JSON, so nothing was opened. Fix it in a text editor, then open the folder again. (${e.message})`); }
  }
  const format = (x) => JSON.stringify(x, null, 2) + '\n';

  async function load() {
    const text = await read(INDEX);
    if (text == null) throw new Error(`"${root.name}" has no ${INDEX} file, so it is not your Queued repository. Choose the folder you cloned from GitHub, the one that contains index.html and ${INDEX}.`);
    const index = parse(text, INDEX);
    if (!index || !Array.isArray(index.catalogs) || !Array.isArray(index.categories) || !index.addon) throw new Error(`${INDEX} needs "addon", "categories" and "catalogs". Restore it from git, then open the folder again.`);
    const seen = new Set();
    for (const c of index.categories) if (!ID.test(c.id || '') || RESERVED.includes(c.id)) throw new Error(`The category id "${c.id}" in ${INDEX} cannot be used as a folder name. Use small letters, digits and hyphens.`);
    for (const c of index.catalogs) {
      if (!ID.test(c.id || '') || !SAFE_PATH.test(c.path || '') || RESERVED.includes(c.path.split('/')[1])) throw new Error(`The row "${c.id}" in ${INDEX} has an id or path that cannot be used. Fix it in a text editor, then open the folder again.`);
      if (seen.has(c.id)) throw new Error(`Two rows in ${INDEX} share the id "${c.id}". Give one of them another id, then open the folder again.`);
      seen.add(c.id);
    }
    const out = { index, metas: {}, extra: {}, files: { [INDEX]: text } }, gone = [];
    await Promise.all(index.catalogs.map(async (c) => {
      const t = await read(c.path);
      if (t == null) { out.metas[c.id] = []; gone.push(c.name); return; }
      const { metas, ...extra } = parse(t, c.path);
      if (!Array.isArray(metas)) throw new Error(`${c.path} has no "metas" list. Restore it from git, then open the folder again.`);
      out.files[c.path] = t; out.metas[c.id] = metas; out.extra[c.id] = extra;
    }));
    out.gone = gone;
    return out;
  }
  const asDoc = (b) => ({ index: b.index, metas: { ...b.metas }, extra: { ...b.extra } });

  // ---------- Edits, undo and redo ----------
  /* fn gets a draft: index is a deep copy, metas a shallow one (replace a row's list, do not mutate it).
   * Edits with the same key in a run become one undo step, so typing a name is one step. */
  function change(fn, key) {
    const draft = { index: clone(doc.index), metas: { ...doc.metas }, extra: { ...doc.extra } };
    if (fn(draft) === false || same(draft, doc)) return false;
    if (!key || key !== coalesce) past.push({ doc, row: ui.row });
    if (past.length > 200) past.shift();
    coalesce = key || null; future = []; doc = draft;
    return true;
  }
  function travel(from, to) {
    const step = from.pop();
    if (!step) return;
    to.push({ doc, row: ui.row });
    doc = step.doc; coalesce = null;
    if (step.row && rowOf(step.row)) ui.row = step.row;
    tidySelection();
    render();
  }
  const undo = () => travel(past, future), redo = () => travel(future, past);

  const rowOf = (id, d = doc) => d.index.catalogs.find((c) => c.id === id);
  const metasOf = (id) => doc.metas[id] || [];
  /* A row can hold the same id twice by mistake, so cards are keyed by id plus occurrence. */
  function keysOf(metas) {
    const n = {};
    return metas.map((m) => { const id = String((m && m.id) || 'none'); n[id] = (n[id] || 0) + 1; return `${id}#${n[id]}`; });
  }
  function tidySelection() {
    if (!rowOf(ui.row)) ui.row = (doc.index.catalogs[0] || {}).id || null;
    const keys = new Set(keysOf(metasOf(ui.row)));
    if (!keys.has(ui.title)) ui.title = null;
    ui.picked = new Set([...ui.picked].filter((k) => keys.has(k)));
    if (!ui.title && ui.panel === 'title') ui.panel = 'row';
  }
  const shapeOf = (d) => ({ ...d.index, updated: 0, catalogs: d.index.catalogs.map((c) => ({ ...c, count: 0 })) });
  function rowDirty(id) {
    const a = rowOf(id, base), b = rowOf(id);
    return !a || !same({ ...a, count: 0 }, { ...b, count: 0 }) || (doc.metas[id] !== base.metas[id] && !same(doc.metas[id], base.metas[id]));
  }
  const isDirty = () => !!doc && (!same(shapeOf(doc), shapeOf(base)) || doc.index.catalogs.some((c) => rowDirty(c.id)));

  function setMetas(rowId, fn, key) { return change((d) => { const next = fn([...(d.metas[rowId] || [])]); if (!next) return false; d.metas[rowId] = next; }, key); }
  const editRow = (id, patch, key) => change((d) => { Object.assign(rowOf(id, d), patch); }, key);
  function ordered(m) {
    const out = {};
    for (const k of FIELD_ORDER) if (m[k] !== undefined) out[k] = m[k];
    return { ...out, ...m };
  }

  // ---------- Health ----------
  const issueCache = new WeakMap();
  function issuesOf(m) {
    if (!m || typeof m !== 'object') return ['This entry is not a title.'];
    if (!issueCache.has(m)) {
      const prefix = `Title 1 (${m.name || m.id || 'unnamed'}): `;
      issueCache.set(m, Q.validateMetas([m], true).filter((f) => f.level === 'error').map((f) => plain(f.text.startsWith(prefix) ? f.text.slice(prefix.length) : f.text)));
    }
    return issueCache.get(m);
  }
  const FIELD_WORDS = { background: 'Background', releaseInfo: 'Year', description: 'Description', imdbRating: 'Rating', genres: 'Genres', cast: 'Cast', director: 'Director' };
  function plain(text) {
    const k = (/^"(\w+)"/.exec(text) || [])[1];
    if (!k) return text[0].toUpperCase() + text.slice(1);
    return k === 'imdbRating' ? 'Rating must be a number such as 8.1.' : text.replace(`"${k}"`, FIELD_WORDS[k] || k);
  }
  function rowHealth(row) {
    const metas = metasOf(row.id), keys = keysOf(metas), out = [];
    metas.forEach((m, i) => {
      const texts = [...issuesOf(m)];
      if (!keys[i].endsWith('#1')) texts.push('Listed twice in this row.');
      if (m && RESERVED.includes(m.type) && m.type !== row.type) texts.push(m.type === 'series' ? 'This is a series in a row of movies.' : 'This is a movie in a row of series.');
      if (texts.length) out.push({ key: keys[i], name: (m && (m.name || m.id)) || 'Unnamed title', texts });
    });
    return out;
  }
  /* Problems of the row itself. update_catalogs.py refuses to run while any of these, or any title problem, is left. */
  const rowNotes = (row) => [!metasOf(row.id).length && !row.source && 'This row has no titles. Add one or delete the row.', !text(row.description) && 'This row has no description. Write one sentence.'].filter(Boolean);
  const toCheck = (row) => rowHealth(row).length + rowNotes(row).length;
  function whereElse(id) {
    return doc.index.catalogs.filter((c) => c.id !== ui.row && metasOf(c.id).some((m) => m && m.id === id));
  }

  // ---------- Looking titles up ----------
  async function getJson(url, signal) {
    const r = await fetch(url, { signal, credentials: 'omit' });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return r.json();
  }
  const list = (x) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split(/,\s*/) : []).filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim());
  const text = (x) => (x == null ? '' : String(x).trim());
  function youtube(x) {
    const s = text(x), m = /(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(s) || /^([\w-]{11})$/.exec(s);
    return m ? m[1] : '';
  }
  /* The repository is public, so Cinemeta's rating and description (IMDb's) are never taken over: only facts and image links. */
  function fromCinemeta(m, type) {
    const id = Q.TT.test(m.imdb_id || '') ? m.imdb_id : m.id, out = { id, type, name: text(m.name) };
    out.poster = isHttps(m.poster) ? m.poster : Q.posterFor(id);
    out.background = isHttps(m.background) ? m.background : Q.backgroundFor(id);
    out.releaseInfo = text(m.releaseInfo || m.year).replace(/(\d{4})\s*[-–—]\s*/, '$1–');
    out.genres = list(m.genres || m.genre).slice(0, 5);
    out.cast = list(m.cast).slice(0, 5); out.director = list(m.director).slice(0, 3);
    const t = (m.trailers || []).map((x) => youtube(x && x.source)).find(Boolean) || (m.trailerStreams || []).map((x) => youtube(x && x.ytId)).find(Boolean);
    if (t) out.trailers = [{ source: t, type: 'Trailer' }];
    if (!out.releaseInfo) delete out.releaseInfo;
    return out;
  }
  /* A plain description made only of facts, word for word what facts_sentence() in update_catalogs.py writes,
   * so the daily update can tell it from a description a person wrote. */
  function sentence(m) {
    const two = (a) => (Array.isArray(a) ? a : []).slice(0, 2).join(' and '), film = m.type !== 'series', by = film ? two(m.director) : '', cast = two(m.cast);
    return Q.yearOf(m) ? `${Q.yearOf(m)} ${film ? 'film' : 'series'}${by ? ` directed by ${by}` : ''}${cast ? `${by ? ',' : ''} with ${cast}` : ''}.` : '';
  }
  async function cinemeta(id, type, signal) {
    if (!Q.TT.test(id)) throw new Error('Not an IMDb id.');
    const { meta } = await getJson(`${CINEMETA}/meta/${type}/${id}.json`, signal);
    if (!meta || !meta.name) return null;
    return fromCinemeta({ ...meta, id }, type);
  }
  const KEY = 'queued.tmdbKey';
  const tmdbKey = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
  const tmdbUrl = (path, params = {}) => `${TMDB}/${path}?${new URLSearchParams({ api_key: tmdbKey(), ...params })}`;
  /* The rating field holds TMDB's score, once enough people have voted. */
  async function tmdbTitle(tmdbId, type, signal) {
    const d = await getJson(tmdbUrl(`${type === 'series' ? 'tv' : 'movie'}/${+tmdbId}`, { append_to_response: 'external_ids,credits,videos' }), signal);
    const id = d.imdb_id || (d.external_ids || {}).imdb_id;
    if (!Q.TT.test(id || '')) return null;
    const img = (p, size) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : ''), year = (s) => (s || '').slice(0, 4);
    const first = year(d.release_date || d.first_air_date), last = d.in_production ? '' : year(d.last_air_date);
    const out = { id, type, name: text(d.title || d.name), poster: img(d.poster_path, 'w500') || Q.posterFor(id), background: img(d.backdrop_path, 'w1280') || Q.backgroundFor(id) };
    if (first) out.releaseInfo = type === 'series' && last !== first ? `${first}–${last}` : first;
    out.genres = (d.genres || []).map((g) => g.name).slice(0, 5);
    out.cast = ((d.credits || {}).cast || []).slice(0, 5).map((c) => c.name);
    out.director = type === 'series' ? (d.created_by || []).map((c) => c.name).slice(0, 3) : ((d.credits || {}).crew || []).filter((c) => c.job === 'Director').map((c) => c.name).slice(0, 3);
    if (d.overview) out.description = d.overview;
    if (d.vote_count >= 50 && d.vote_average > 0) out.imdbRating = (+d.vote_average).toFixed(1);
    const v = ((d.videos || {}).results || []).find((x) => x.site === 'YouTube' && x.type === 'Trailer' && youtube(x.key));
    if (v) out.trailers = [{ source: v.key, type: 'Trailer' }];
    return out;
  }
  async function tmdbById(id, type, signal) {
    const d = await getJson(tmdbUrl(`find/${id}`, { external_source: 'imdb_id' }), signal), hit = (d[type === 'series' ? 'tv_results' : 'movie_results'] || [])[0];
    return hit ? tmdbTitle(hit.id, type, signal) : null;
  }
  /* Everything known about one title: facts from Cinemeta, then rating and description from TMDB when there is a key.
   * seed is a search result, kept when Cinemeta does not know the title. Throws only when neither source answered. */
  async function details(id, type, { seed = null, signal, describe = true } = {}) {
    let failure = null;
    const no = (e) => { if (e.name === 'AbortError') throw e; if (e.status !== 404) failure = e; return null; };
    const [facts, tmdb] = await Promise.all([cinemeta(id, type, signal).catch(no),
      seed && seed.tmdb ? seed.meta : tmdbKey() ? tmdbById(id, type, signal).catch((e) => { if (e.name === 'AbortError') throw e; return null; }) : null]);
    let meta = facts || tmdb;
    if (!meta) { if (failure) throw failure; return null; }
    if (facts && tmdb) meta = fill(facts, tmdb).meta;
    return describe && blank('description', meta) ? ordered({ ...meta, description: sentence(meta) }) : ordered(meta);
  }
  const blank = (k, m) => (k === 'imdbRating' ? !(+m[k] > 0 && +m[k] <= 10) || typeof m[k] !== 'string'
    : ['genres', 'cast', 'director'].includes(k) ? !Array.isArray(m[k]) : ['poster', 'background'].includes(k) ? !isHttps(m[k]) : !text(m[k]));
  function fill(m, from) {
    const out = { ...m }; let n = 0;
    for (const k of FIELD_ORDER.slice(2, -1)) if (blank(k, out) && from[k] !== undefined && !blank(k, from)) { out[k] = from[k]; n++; }
    if (!m.trailers && from.trailers) { out.trailers = from.trailers; n++; }
    return { meta: n ? ordered(out) : m, n };
  }

  const find = { q: '', results: null, message: '', ctl: null, timer: null, adding: new Set(), stale: false };
  function onSearch(q) {
    find.q = q; clearTimeout(find.timer); if (find.ctl) find.ctl.abort();
    if (q.trim().length < 2) { find.results = null; find.message = ''; find.stale = false; return renderResults(); }
    find.stale = true;
    find.timer = setTimeout(search, 280);
    renderResults();
  }
  async function search() {
    clearTimeout(find.timer);
    const q = find.q.trim(), row = rowOf(ui.row), ctl = (find.ctl = new AbortController());
    if (!row || q.length < 2) return;
    const pasted = /\btt\d{7,10}\b/.exec(q);
    let results = [], message = '';
    try {
      if (pasted) {
        for (const type of row.type === 'movie' ? ['movie', 'series'] : ['series', 'movie']) {
          const meta = await details(pasted[0], type, { signal: ctl.signal });
          if (meta) { results = [{ meta, full: true }]; break; }
        }
      } else {
        if (tmdbKey()) try {
          const kind = row.type === 'series' ? 'tv' : 'movie';
          const { results: hits = [] } = await getJson(tmdbUrl('search/multi', { query: q, include_adult: 'false' }), ctl.signal);
          const found = await Promise.all(hits.filter((x) => x.media_type === kind).slice(0, 10).map((x) => tmdbTitle(x.id, row.type, ctl.signal).catch(() => null)));
          results = found.filter(Boolean).map((meta) => ({ meta, tmdb: true }));
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          message = e.status === 401 ? 'TMDB did not accept your key, so these results come from Cinemeta.' : 'TMDB did not answer, so these results come from Cinemeta.';
        }
        if (!results.length) {
          const { metas = [] } = await getJson(`${CINEMETA}/catalog/${row.type}/top/search=${encodeURIComponent(q)}.json`, ctl.signal);
          results = (metas || []).map((m) => fromCinemeta(m, row.type)).filter((m) => Q.TT.test(m.id || '') && m.name).slice(0, 14).map((meta) => ({ meta }));
        }
      }
      const seen = new Set();
      results = results.filter((r) => !seen.has(r.meta.id) && seen.add(r.meta.id));
      if (!results.length) message = pasted ? `Nothing found for ${pasted[0]}. Check the id on imdb.com.` : `No ${row.type === 'series' ? 'series' : 'movies'} found for "${q}". Try fewer words, or paste an IMDb address.`;
    } catch (e) {
      if (e.name === 'AbortError') return;
      results = []; message = 'Search did not answer. Check your connection, then press Enter to try again.';
    }
    if (ctl !== find.ctl || ctl.signal.aborted) return;
    Object.assign(find, { results, message, stale: false });
    renderResults();
    if (find.addFirst) { find.addFirst = false; addFirst(); }
  }
  function addFirst() {
    if (find.stale) { find.addFirst = true; return search(); }
    if (!find.results || !find.results.length) return search();
    const row = rowOf(ui.row), have = new Set(metasOf(ui.row).map((m) => m.id));
    const hit = find.results.find((r) => !have.has(r.meta.id) && r.meta.type === row.type);
    if (hit) add(hit); else toast('Every result is already in this row.');
  }
  async function add(result) {
    const rowId = ui.row, id = result.meta.id, tag = `${rowId}/${id}`;
    if (find.adding.has(tag)) return;
    find.adding.add(tag); renderResults();
    let meta = result.meta, failed = false;
    if (!result.full) {
      const full = await details(id, meta.type, { seed: result }).catch(() => { failed = true; return null; });
      meta = full ? fill(full, meta).meta : ordered({ ...meta, description: meta.description || sentence(meta) });
      if (result.tmdb) meta = { ...meta, poster: result.meta.poster, background: result.meta.background };
    }
    find.adding.delete(tag);
    if (!doc || !rowOf(rowId)) return;
    const name = rowOf(rowId).name;
    const added = setMetas(rowId, (ms) => (ms.some((m) => m.id === id) ? null : [...ms, ordered(meta)]));
    if (added && ui.row === rowId) { ui.title = `${id}#1`; ui.panel = 'title'; ui.flash = ui.title; }
    render();
    toast(!added ? `${meta.name} is already in ${name}.` : failed ? `Added ${meta.name} to ${name}, but its details did not load. Use Heal this row to try again.` : `Added ${meta.name} to ${name}.`);
  }
  const unrated = (m) => !!tmdbKey() && blank('imdbRating', m);
  async function healRow() {
    const rowId = ui.row, row = rowOf(rowId), needs = (m) => m && Q.TT.test(m.id || '') && (issuesOf(m).length || unrated(m)), todo = metasOf(rowId).filter(needs);
    if (!todo.length) return toast('No missing details to fetch.');
    ui.busy = true; renderInspector();
    const got = {}, queue = [...new Set(todo.map((m) => m.id))]; let failed = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const id = queue.shift(), m = todo.find((x) => x.id === id);
        try { got[id] = await details(id, RESERVED.includes(m.type) ? m.type : row.type); } catch { failed++; }
      }
    }));
    ui.busy = false;
    let fields = 0, titles = 0;
    if (rowOf(rowId)) setMetas(rowId, (ms) => ms.map((m) => {
      if (!needs(m) || !got[m.id]) return m;
      const r = fill(RESERVED.includes(m.type) ? m : { ...m, type: row.type }, got[m.id]);
      if (r.n) { fields += r.n; titles++; }
      return r.meta;
    }));
    render();
    toast(failed && !fields ? 'Cinemeta did not answer. Check your connection, then try again.'
      : fields ? `Filled ${plural(fields, 'field')} in ${plural(titles, 'title')}.${failed ? ` ${plural(failed, 'title')} did not load.` : ''}` : 'Nothing more was found for these titles. Fill the rest in by hand.');
  }
  async function refreshTitle(key) {
    const rowId = ui.row, i = keysOf(metasOf(rowId)).indexOf(key), m = metasOf(rowId)[i];
    ui.busy = true; renderInspector();
    let fresh = null, failed = false;
    try { fresh = await details(m.id, m.type === 'series' ? 'series' : 'movie', { describe: false }); } catch { failed = true; }
    ui.busy = false;
    let changed = false;
    if (fresh) changed = setMetas(rowId, (ms) => { const at = keysOf(ms).indexOf(key); if (at < 0) return null; ms[at] = ordered({ ...ms[at], ...fresh, description: ms[at].description || fresh.description || sentence(fresh) }); return ms; });
    render();
    toast(failed ? 'Cinemeta did not answer. Check your connection, then try again.' : !fresh ? 'Cinemeta does not know this id.' : changed ? `Refreshed ${fresh.name}.` : `${fresh.name} is already up to date.`);
  }

  // ---------- Dragging. Pointer events, so it works with a mouse, pen and touch (after a short hold). ----------
  let justDragged = false;
  function sortable(host, itemSel, { axis, onDrop }) {
    host.addEventListener('dragstart', (e) => e.preventDefault());
    host.addEventListener('click', (e) => { if (justDragged) { e.preventDefault(); e.stopPropagation(); } }, true);
    host.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('[data-grip]'), item = handle && handle.closest(itemSel);
      if (!item || !host.contains(item) || e.button) return;
      const start = { x: e.clientX, y: e.clientY }, touch = e.pointerType === 'touch', scroller = host.closest('[data-scroll]') || host, mates = item.parentElement;
      let ghost = null, last = start, raf = 0, home = null;
      const hold = touch && setTimeout(begin, 260);
      function begin() {
        const r = item.getBoundingClientRect();
        home = item.nextElementSibling;
        ghost = item.cloneNode(true);
        ghost.className += ' is-ghost'; ghost.setAttribute('aria-hidden', 'true'); ghost.removeAttribute('id');
        Object.assign(ghost.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.left}px`, top: `${r.top}px` });
        document.body.append(ghost);
        item.classList.add('is-lifted'); document.documentElement.classList.add('is-dragging');
        raf = requestAnimationFrame(tick);
      }
      function place() {
        ghost.style.transform = `translate(${last.x - start.x}px, ${last.y - start.y}px)`;
        const all = [...mates.children].filter((c) => c.matches(itemSel) && c !== item);
        for (const c of all) {
          const r = c.getBoundingClientRect();
          if (last.x < r.left || last.x > r.right || last.y < r.top || last.y > r.bottom) continue;
          const after = axis === 'y' ? last.y > r.top + r.height / 2 : last.x > r.left + r.width / 2;
          const ref = after ? c.nextElementSibling : c;
          if (ref !== item && item.nextElementSibling !== ref) mates.insertBefore(item, ref);
          return;
        }
      }
      function tick() {
        const r = scroller.getBoundingClientRect(), edge = 60;
        if (last.y < r.top + edge) scroller.scrollTop -= 12; else if (last.y > r.bottom - edge) scroller.scrollTop += 12;
        raf = requestAnimationFrame(tick);
      }
      function move(ev) {
        if (ev.pointerId !== e.pointerId) return;
        last = { x: ev.clientX, y: ev.clientY };
        const far = Math.hypot(last.x - start.x, last.y - start.y) > 6;
        if (!ghost && far) { if (touch) return end(null); begin(); }
        if (ghost) place();
      }
      function block(ev) { if (ghost) ev.preventDefault(); }
      function esc(ev) { if (ev.key === 'Escape' && ghost) { ev.stopPropagation(); end(null); } }
      function up(ev) { if (ev.pointerId === e.pointerId) end(ev); }
      function cancel(ev) { if (ev.pointerId === e.pointerId) end(null); }
      function end(ev) {
        clearTimeout(hold); cancelAnimationFrame(raf);
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('touchmove', block); window.removeEventListener('keydown', esc, true);
        if (!ghost) return;
        ghost.remove(); ghost = null;
        item.classList.remove('is-lifted'); document.documentElement.classList.remove('is-dragging');
        justDragged = true; setTimeout(() => { justDragged = false; }, 0);
        if (ev) onDrop(item, [...mates.children].filter((c) => c.matches(itemSel)));
        else mates.insertBefore(item, home);
      }
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel);
      window.addEventListener('touchmove', block, { passive: false }); window.addEventListener('keydown', esc, true);
    });
    host.addEventListener('contextmenu', (e) => { if (document.documentElement.classList.contains('is-dragging')) e.preventDefault(); });
  }

  // ---------- Rows sidebar ----------
  function openRow(id) {
    if (id !== ui.row) { ui.row = id; ui.title = null; ui.picked.clear(); ui.anchor = null; $('board').scrollTop = 0; Object.assign(find, { q: '', results: null, message: '', stale: false }); if (find.ctl) find.ctl.abort(); clearTimeout(find.timer); }
    ui.panel = 'row'; coalesce = null;
    render();
  }
  function moveRow(id, step) {
    const row = rowOf(id), peers = doc.index.catalogs.filter((c) => c.category === row.category), i = peers.indexOf(row), other = peers[i + step];
    if (other) placeRow(id, other.id, step > 0);
  }
  function placeRow(id, otherId, after) {
    change((d) => {
      const c = d.index.catalogs, [row] = c.splice(c.findIndex((x) => x.id === id), 1);
      c.splice(c.findIndex((x) => x.id === otherId) + (after ? 1 : 0), 0, row);
    });
    render();
  }
  function renderRows() {
    const f = ui.filter.trim().toLowerCase(), host = $('rows');
    const groups = doc.index.categories.map((cat) => ({ cat, rows: doc.index.catalogs.filter((c) => c.category === cat.id) }));
    const known = new Set(doc.index.categories.map((c) => c.id)), lost = doc.index.catalogs.filter((c) => !known.has(c.category));
    if (lost.length) groups.push({ cat: { id: '', name: 'No category' }, rows: lost });
    const hit = (r) => !f || r.name.toLowerCase().includes(f) || r.id.includes(f);
    const shown = groups.map((g) => ({ ...g, rows: g.rows.filter(hit) })).filter((g) => !f || g.rows.length);
    if (!host.firstChild) {
      host.append(h('div', { class: 'rows-head' },
        h('input', { class: 'field', type: 'search', 'aria-label': 'Find a row', placeholder: 'Find a row', 'data-own-undo': true, oninput: (e) => { ui.filter = e.target.value; renderRows(); } }),
        btn('New row', newRow)), h('div', { class: 'rows-list', 'data-scroll': true }), h('div', { class: 'rows-foot' }, btn('New category', () => editCategory(), 'btn-quiet')));
      sortable(host.querySelector('.rows-list'), '.row-item', { axis: 'y', onDrop: (item, all) => {
        const i = all.indexOf(item), prev = all[i - 1], next = all[i + 1];
        if (prev || next) placeRow(item.dataset.id, (prev || next).dataset.id, !!prev);
      } });
    }
    repaint(host.querySelector('.rows-list'), shown.length ? shown.map(({ cat, rows }) => h('section', { class: 'group' },
      h('div', { class: 'group-head' }, h('h2', {}, cat.name),
        cat.id && h('button', { type: 'button', class: 'text-btn', 'aria-label': `Edit category ${cat.name}`, fk: `cat-${cat.id}`, onclick: () => editCategory(cat) }, 'Edit')),
      rows.length ? h('ul', {}, rows.map((r) => {
        const bad = toCheck(r), dirty = rowDirty(r.id), on = r.id === ui.row;
        return h('li', { class: `row-item${on ? ' is-on' : ''}`, 'data-id': r.id },
          h('button', { type: 'button', class: 'row-open', 'data-grip': true, fk: `row-${r.id}`, 'aria-current': on ? 'true' : null, onclick: () => openRow(r.id),
            onkeydown: (e) => { if (e.altKey && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); moveRow(r.id, e.key === 'ArrowUp' ? -1 : 1); } } },
          h('span', { class: 'row-name' }, r.name),
          dirty && h('span', { class: 'mark-dirty', title: 'Unsaved changes' }, h('span', { class: 'sr-only' }, 'Unsaved changes')),
          bad > 0 && h('span', { class: 'mark-bad', title: `${plural(bad, 'problem')} to check` }, String(bad), h('span', { class: 'sr-only' }, ' to check')),
          h('span', { class: 'row-count' }, String(metasOf(r.id).length), h('span', { class: 'sr-only' }, ' titles'))));
      })) : h('p', { class: 'hint group-empty' }, 'No rows yet.')))
      : [h('p', { class: 'hint group-empty' }, f ? `No row matches "${ui.filter.trim()}".` : 'No rows yet. Create one with New row.')]);
  }

  function freeId(name, taken, max = 48) {
    let stem = Q.slug(name).slice(0, max).replace(/-+$/, ''), id = stem, n = 2;
    while (taken(id) || RESERVED.includes(id)) id = `${stem}-${n++}`;
    return id;
  }
  const rowId = (name) => freeId(name, (id) => rowOf(id) || rowOf(id, base));
  function addCategory(d, name) {
    const id = freeId(name, (x) => d.index.categories.some((c) => c.id === x));
    d.index.categories.push({ id, name });
    return id;
  }
  const NEW = '+new';
  async function newRow() {
    const current = rowOf(ui.row);
    const v = await ask((close) => {
      const name = h('input', { class: 'field', maxlength: '80', 'data-first': true }), about = h('input', { class: 'field', maxlength: '200' }), error = h('p', { class: 'form-error', role: 'alert' });
      const type = select([['movie', 'Movies'], ['series', 'Series']], current ? current.type : 'movie', () => {});
      const catName = h('input', { class: 'field', maxlength: '60' }), catRow = labelled('Name of the new category', catName);
      const cat = select([...doc.index.categories.map((c) => [c.id, c.name]), [NEW, 'New category']], current ? current.category : (doc.index.categories[0] || { id: NEW }).id, (x) => { catRow.hidden = x !== NEW; if (x === NEW) catName.focus(); });
      catRow.hidden = cat.value !== NEW;
      const go = () => {
        if (!name.value.trim()) { error.textContent = 'Give the row a name.'; return name.focus(); }
        if (cat.value === NEW && !catName.value.trim()) { error.textContent = 'Give the new category a name.'; return catName.focus(); }
        close({ name: name.value.trim(), about: about.value.trim(), type: type.value, cat: cat.value, catName: catName.value.trim() });
      };
      const body = h('div', { onkeydown: onEnter(go) }, labelled('Name', name), labelled('Holds', type), labelled('Category', cat), catRow, labelled('Description', about, 'One plain sentence. Every row needs one before the daily update runs.'), error);
      return { title: 'New row', body, actions: [btn('Cancel', () => close(), 'btn-quiet'), btn('Create row', go, 'btn-primary')] };
    });
    if (!v) return;
    const id = rowId(v.name);
    change((d) => {
      const category = v.cat === NEW ? addCategory(d, v.catName) : v.cat;
      d.index.catalogs.push({ id, name: v.name, type: v.type, category, path: `catalog/${category}/${id}.json`, count: 0, description: v.about, default: false, source: null });
      d.metas[id] = []; d.extra[id] = {};
    });
    ui.filter = ''; $('rows').querySelector('input').value = '';
    openRow(id);
    const s = $('board').querySelector('.finder input'); if (s) s.focus();
  }
  function duplicateRow() {
    const from = rowOf(ui.row), name = `${from.name} copy`, id = rowId(name);
    change((d) => {
      const c = d.index.catalogs;
      c.splice(c.findIndex((x) => x.id === from.id) + 1, 0, { ...clone(from), id, name, path: `catalog/${from.category}/${id}.json`, default: false });
      d.metas[id] = [...metasOf(from.id)]; d.extra[id] = clone(d.extra[from.id] || {});
    });
    openRow(id); toast(`Created ${name}.`);
  }
  function deleteRow() {
    const row = rowOf(ui.row), peers = doc.index.catalogs, i = peers.indexOf(row), next = (peers[i + 1] || peers[i - 1] || {}).id;
    change((d) => { d.index.catalogs.splice(i, 1); delete d.metas[row.id]; delete d.extra[row.id]; });
    const step = doc;
    ui.row = next || null; ui.title = null; ui.picked.clear(); ui.panel = 'row';
    render();
    toast(`Deleted ${row.name}.`, 'Undo', () => { if (doc === step) undo(); else toast('You have made other changes since. Use Undo at the top.'); });
  }
  async function editCategory(cat) {
    const used = cat && doc.index.catalogs.some((c) => c.category === cat.id);
    const v = await ask((close) => {
      const name = h('input', { class: 'field', maxlength: '60', value: cat ? cat.name : '', 'data-first': true }), error = h('p', { class: 'form-error', role: 'alert' });
      const go = () => { if (!name.value.trim()) { error.textContent = 'Give the category a name.'; return name.focus(); } close({ name: name.value.trim() }); };
      return { title: cat ? 'Edit category' : 'New category',
        body: h('div', { onkeydown: onEnter(go) }, labelled('Name', name, cat ? `Its folder stays catalog/${cat.id}, so links keep working.` : 'It gets its own folder inside catalog.'), error,
          cat && used && h('p', { class: 'hint' }, 'To delete this category, move or delete its rows first.')),
        actions: [cat && btn('Delete category', () => close({ remove: true }), 'btn-quiet btn-danger push', { disabled: used }), btn('Cancel', () => close(), 'btn-quiet'), btn(cat ? 'Rename category' : 'Create category', go, 'btn-primary')] };
    });
    if (!v) return;
    change((d) => {
      if (v.remove) d.index.categories = d.index.categories.filter((c) => c.id !== cat.id);
      else if (cat) d.index.categories.find((c) => c.id === cat.id).name = v.name;
      else addCategory(d, v.name);
    });
    render();
  }

  // ---------- Board ----------
  const cards = new Map(), dead = new Set();
  let boardParts = null;
  function buildBoard() {
    const input = h('input', { class: 'field', type: 'search', placeholder: 'Add a title by name, IMDb id or IMDb address', 'aria-label': 'Add a title by name, IMDb id or IMDb address', 'data-own-undo': true, autocomplete: 'off', spellcheck: 'false',
      oninput: (e) => onSearch(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addFirst(); } else if (e.key === 'Escape' && find.q) { e.preventDefault(); e.stopPropagation(); closeResults(); } } });
    boardParts = { head: h('div', { class: 'board-head' }), input, finder: h('div', { class: 'finder' }, h('div', { class: 'finder-bar' }, input, btn('TMDB key', editKey, 'btn-quiet')), h('div', { class: 'results' })), bar: h('div', { class: 'pick-bar' }), grid: h('ol', { class: 'grid' }), empty: h('div', { class: 'empty' }) };
    $('board').dataset.scroll = '';
    $('board').replaceChildren(boardParts.head, h('div', { class: 'sticky' }, boardParts.finder, boardParts.bar), boardParts.grid, boardParts.empty);
    sortable(boardParts.grid, '.card', { axis: 'x', onDrop: (item, all) => dropCards(item.dataset.key, all.map((c) => c.dataset.key)) });
  }
  function closeResults() { onSearch(''); boardParts.input.value = ''; }
  async function editKey() {
    const v = await ask((close) => {
      const key = h('input', { class: 'field', value: tmdbKey(), autocomplete: 'off', spellcheck: 'false', 'data-first': true }), error = h('p', { class: 'form-error', role: 'alert' });
      const go = () => { const k = key.value.trim(); if (k && !/^[a-f0-9]{32}$/i.test(k)) { error.textContent = 'A TMDB v3 key is 32 letters and digits. The longer read access token will not work here.'; return key.focus(); } close({ key: k }); };
      return { title: 'TMDB key', body: h('div', { onkeydown: onEnter(go) }, h('p', { class: 'hint' }, 'Search works without a key. A free TMDB v3 key also brings ratings, descriptions and less known titles.'), labelled('Key', key, 'Kept in this browser and sent only to TMDB. It is never written to your repository.'), error, h('p', { class: 'hint' }, 'This product uses the TMDB API but is not endorsed or certified by TMDB.')),
        actions: [tmdbKey() && btn('Forget key', () => close({ key: '' }), 'btn-quiet btn-danger push'), btn('Cancel', () => close(), 'btn-quiet'), btn('Keep key', go, 'btn-primary')] };
    });
    if (!v) return;
    setTimeout(renderInspector);
    try { if (v.key) localStorage.setItem(KEY, v.key); else localStorage.removeItem(KEY); toast(v.key ? 'Key kept in this browser.' : 'Key forgotten.'); } catch { toast('This browser does not allow saving the key.'); }
  }
  function poster(url, name, props = {}) {
    const frame = h('span', { class: 'poster', ...props }, h('span', { class: 'poster-name' }, name || 'No name'));
    if (isHttps(url) && !dead.has(url)) {
      const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', draggable: false });
      img.addEventListener('error', () => { dead.add(url); img.remove(); });
      img.addEventListener('load', () => frame.classList.add('has-image'));
      img.src = url;
      frame.append(img);
    }
    return frame;
  }
  function renderResults() {
    if (!boardParts || !rowOf(ui.row)) return;
    const host = boardParts.finder.querySelector('.results'), row = rowOf(ui.row), have = new Set(metasOf(ui.row).map((m) => m && m.id));
    if (boardParts.input.value !== find.q) boardParts.input.value = find.q;
    host.setAttribute('aria-busy', String(find.stale));
    if (find.results === null && !find.stale) return host.replaceChildren();
    repaint(host, [
      h('div', { class: 'results-head' }, h('p', { class: 'hint', role: 'status' }, find.stale ? 'Searching' : find.message || (find.results.length > 1 ? 'Press Enter to add the first result that is not in this row.' : '')),
        btn('Close results', () => { closeResults(); boardParts.input.focus(); }, 'btn-quiet')),
      find.results && find.results.length > 0 && h('ul', { class: 'result-list' }, find.results.map((r) => {
        const m = r.meta, inRow = have.has(m.id), wrong = m.type !== row.type, busy = find.adding.has(`${ui.row}/${m.id}`);
        return h('li', { class: 'result' }, poster(m.poster, m.name), h('p', { class: 'card-name', title: m.name }, m.name), h('p', { class: 'card-meta' }, h('span', {}, m.releaseInfo || ''), m.imdbRating && h('span', { class: 'rating' }, m.imdbRating)),
          wrong ? h('p', { class: 'hint' }, m.type === 'series' ? 'This is a series. This row holds movies.' : 'This is a movie. This row holds series.')
            : inRow ? h('p', { class: 'in-row' }, icon('check'), 'In this row')
              : btn(busy ? 'Adding' : 'Add', () => add(r), '', { fk: `add-${m.id}`, 'aria-label': `Add ${m.name}${m.releaseInfo ? `, ${m.releaseInfo}` : ''}`, 'aria-disabled': busy ? 'true' : null }));
      }))]);
  }

  function pickTitle(key, e) {
    const keys = keysOf(metasOf(ui.row));
    if (e && e.shiftKey && ui.anchor && keys.includes(ui.anchor)) {
      const [a, b] = [keys.indexOf(ui.anchor), keys.indexOf(key)].sort((x, y) => x - y);
      keys.slice(a, b + 1).forEach((k) => ui.picked.add(k));
    } else if (e && (e.metaKey || e.ctrlKey)) toggle(key);
    else { ui.title = key; ui.panel = 'title'; ui.anchor = key; }
    coalesce = null;
    renderRows(); renderBoard(); renderInspector();
  }
  function toggle(key) { if (!ui.picked.delete(key)) ui.picked.add(key); ui.anchor = key; }
  /* New order after a change that keeps the same titles: selections follow the objects, since keys may renumber. */
  function reorder(fn) {
    const before = metasOf(ui.row), bk = keysOf(before), keep = (k) => bk.indexOf(k);
    const order = fn(before.map((_, i) => i), bk);
    if (!order || !setMetas(ui.row, () => order.map((i) => before[i]))) return false;
    const nk = keysOf(metasOf(ui.row)), now = (k) => nk[order.indexOf(keep(k))];
    if (ui.title) ui.title = now(ui.title);
    if (ui.anchor && keep(ui.anchor) >= 0) ui.anchor = now(ui.anchor);
    ui.picked = new Set([...ui.picked].map(now));
    return true;
  }
  function moveCard(key, step) {
    reorder((ix, keys) => { const i = keys.indexOf(key), j = i + step; if (j < 0 || j >= ix.length) return null; ix.splice(j, 0, ...ix.splice(i, 1)); return ix; });
    render();
    const el = cards.get(key); if (el) el.scrollIntoView({ block: 'nearest' });
  }
  function dropCards(key, seq) {
    reorder((_, keys) => {
      const group = ui.picked.has(key) ? keys.filter((k) => ui.picked.has(k)) : [key];
      return seq.flatMap((k) => (k === key ? group : group.includes(k) ? [] : [k])).map((k) => keys.indexOf(k));
    });
    render();
  }
  function sortTitles(by) {
    const val = { rating: (m) => -(+m.imdbRating || 0), year: (m) => -Q.yearOf(m), name: (m) => (m.name || '').replace(/^(the|a|an)\s+/i, '') }[by], ms = metasOf(ui.row);
    const changed = reorder((ix) => ix.sort((a, b) => { const x = val(ms[a]), y = val(ms[b]); return typeof x === 'string' ? x.localeCompare(y) : x - y; }));
    render(); toast(changed ? `Sorted by ${by}.` : `Already sorted by ${by}.`);
  }
  function removeTitles(keys) {
    const all = keysOf(metasOf(ui.row)), gone = new Set(keys), first = all.findIndex((k) => gone.has(k)), names = metasOf(ui.row).filter((_, i) => gone.has(all[i])).map((m) => (m && m.name) || 'title');
    if (!names.length) return;
    setMetas(ui.row, (ms) => ms.filter((_, i) => !gone.has(all[i])));
    ui.picked.clear(); tidySelection(); if (gone.has(ui.title)) { ui.title = null; ui.panel = 'row'; }
    const hadFocus = $('board').contains(document.activeElement), step = doc;
    render();
    if (hadFocus) { const left = [...boardParts.grid.querySelectorAll('.card-face')]; (left[Math.min(first, left.length - 1)] || boardParts.input).focus(); }
    toast(`Removed ${names.length === 1 ? names[0] : plural(names.length, 'title')}.`, 'Undo', () => { if (doc === step) undo(); else toast('You have made other changes since. Use Undo at the top.'); });
  }
  async function sendTitles(keys, move) {
    const from = rowOf(ui.row), all = keysOf(metasOf(ui.row)), chosen = metasOf(ui.row).filter((_, i) => keys.includes(all[i]));
    const targets = doc.index.catalogs.filter((c) => c.id !== from.id && c.type === from.type);
    if (!targets.length) return toast(`There is no other row of ${from.type === 'series' ? 'series' : 'movies'}. Create one first.`);
    const what = chosen.length === 1 ? chosen[0].name : plural(chosen.length, 'title'), verb = move ? 'Move' : 'Copy';
    const to = await ask((close) => {
      const s = select(targets.map((c) => [c.id, c.name]), targets[0].id, () => {}, { 'data-first': true });
      return { title: `${verb} ${what}`, body: labelled('To row', s, 'Titles already in that row are not added again.'), actions: [btn('Cancel', () => close(), 'btn-quiet'), btn(verb, () => close(s.value), 'btn-primary')] };
    });
    if (!to) return;
    let added = 0;
    change((d) => {
      const have = new Set(d.metas[to].map((m) => m.id)), fresh = chosen.filter((m) => !have.has(m.id) && have.add(m.id));
      added = fresh.length;
      d.metas[to] = [...d.metas[to], ...fresh];
      if (move) d.metas[from.id] = d.metas[from.id].filter((m) => !chosen.includes(m));
    });
    ui.picked.clear(); tidySelection(); render();
    const n = chosen.length - added;
    toast(`${move ? 'Moved' : 'Copied'} ${what} to ${rowOf(to).name}.${n ? ` ${n === 1 ? 'One was' : `${n} were`} already there.` : ''}`);
  }

  /* Cards are reused while they stand for the same title, so posters do not flash on every edit. */
  function card(key, m, i, n, bad) {
    let el = cards.get(key);
    if (!el || el.meta !== m) {
      const name = (m && m.name) || (m && m.id) || 'Unnamed title';
      const box = h('input', { type: 'checkbox', fk: `box-${key}`, 'aria-label': `Select ${name}`, onclick: (e) => { if (e.shiftKey) pickTitle(key, e); else { toggle(key); renderBoard(); } } });
      const next = h('li', { class: 'card', 'data-key': key },
        h('button', { type: 'button', class: 'card-face', 'data-grip': true, fk: `face-${key}`, onclick: (e) => pickTitle(key, e),
          onkeydown: (e) => {
            if (e.altKey && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); moveCard(key, e.key === 'ArrowLeft' ? -1 : 1); }
            else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeTitles(ui.picked.has(key) ? [...ui.picked] : [key]); }
            else if (e.key === 'x') { toggle(key); renderBoard(); }
          } }, poster(m && m.poster, name), h('span', { class: 'sr-only' }, name)),
        h('label', { class: 'card-pick' }, box),
        h('span', { class: 'card-place', 'aria-hidden': 'true' }), h('span', { class: 'card-bad' }),
        h('div', { class: 'card-tools' }, iconBtn('left', `Move ${name} earlier`, () => moveCard(key, -1), { fk: `left-${key}` }), iconBtn('right', `Move ${name} later`, () => moveCard(key, 1), { fk: `right-${key}` }), iconBtn('close', `Remove ${name}`, () => removeTitles([key]), { fk: `del-${key}` })),
        h('p', { class: 'card-name', title: name }, name),
        h('p', { class: 'card-meta' }, h('span', {}, (m && m.releaseInfo) || 'No year'), h('span', { class: 'rating' }, (m && m.imdbRating) || '')),
        h('p', { class: 'card-also' }));
      next.meta = m; el = next; cards.set(key, el);
    }
    const also = m ? whereElse(m.id) : [], q = (s) => el.querySelector(s);
    el.classList.toggle('is-on', key === ui.title); el.classList.toggle('is-picked', ui.picked.has(key));
    q('.card-face').setAttribute('aria-current', key === ui.title ? 'true' : 'false');
    q('input').checked = ui.picked.has(key);
    q('.card-place').textContent = i + 1;
    q('.card-bad').textContent = bad ? (bad.texts.includes('Listed twice in this row.') ? 'Twice' : 'Check') : '';
    q('.card-bad').title = bad ? bad.texts.join(' ') : '';
    q('.card-also').textContent = also.length ? `Also in ${also.length === 1 ? also[0].name : `${also.length} other rows`}` : '';
    q('.card-also').title = also.map((c) => c.name).join(', ');
    const [left, right] = el.querySelectorAll('.card-tools .icon-btn');
    left.disabled = i === 0; right.disabled = i === n - 1;
    return el;
  }
  function renderBoard() {
    if (!boardParts) buildBoard();
    const row = rowOf(ui.row), b = boardParts;
    b.finder.hidden = b.grid.hidden = !row;
    if (!row) {
      b.head.replaceChildren(); b.bar.replaceChildren(); b.grid.replaceChildren();
      return b.empty.replaceChildren(h('h2', {}, 'No rows yet'), h('p', { class: 'hint' }, 'A row is one shelf of posters in Stremio.'), btn('New row', newRow, 'btn-primary'));
    }
    const metas = metasOf(row.id), keys = keysOf(metas), health = rowHealth(row), bad = new Map(health.map((x) => [x.key, x]));
    repaint(b.head, [h('div', {}, h('h2', { class: 'board-title' }, row.name), h('p', { class: 'hint' }, `${row.type === 'series' ? plural(metas.length, 'series', 'series') : plural(metas.length, 'movie')}${row.source ? ', replaced each day from its source' : ''}`)),
      h('div', { class: 'board-tools' },
        health.length > 0 && btn(`${plural(health.length, 'title')} to check`, () => { ui.panel = 'row'; renderInspector(); const el = $('inspector').querySelector('.health'); if (el) { el.scrollIntoView({ block: 'start' }); el.focus(); } }, 'btn-warn', { fk: 'to-check' }),
        h('select', { class: 'field sort', 'aria-label': 'Sort titles', fk: 'sort', disabled: metas.length < 2, onchange: (e) => { const v = e.target.value; e.target.value = ''; if (v) sortTitles(v); } }, h('option', { value: '' }, 'Sort by'), h('option', { value: 'rating' }, 'Rating, highest first'), h('option', { value: 'year' }, 'Year, newest first'), h('option', { value: 'name' }, 'Name, A to Z')))]);
    const n = ui.picked.size;
    repaint(b.bar, n ? [h('span', { role: 'status' }, `${plural(n, 'title')} selected`), btn('Move', () => sendTitles([...ui.picked], true), '', { fk: 'b-move' }), btn('Copy', () => sendTitles([...ui.picked], false), '', { fk: 'b-copy' }), btn('Remove', () => removeTitles([...ui.picked]), 'btn-danger', { fk: 'b-del' }),
      btn('Select all', () => { ui.picked = new Set(keys); renderBoard(); }, 'btn-quiet push', { fk: 'b-all' }), btn('Clear selection', () => { ui.picked.clear(); renderBoard(); }, 'btn-quiet', { fk: 'b-clear' })] : []);
    b.grid.classList.toggle('is-picking', n > 0);
    for (const k of cards.keys()) if (!keys.includes(k)) cards.delete(k);
    repaint(b.grid, metas.map((m, i) => card(keys[i], m, i, metas.length, bad.get(keys[i]))));
    b.empty.replaceChildren(...(metas.length ? [] : [h('h2', {}, 'This row is empty'), h('p', { class: 'hint' }, 'Type a name in the box above, then press Enter to add the first match. You can also paste an address from imdb.com.')]));
    renderResults();
    if (ui.flash && cards.has(ui.flash)) { const el = cards.get(ui.flash); el.scrollIntoView({ block: 'nearest' }); el.classList.add('is-new'); setTimeout(() => el.classList.remove('is-new'), 900); }
    ui.flash = null;
  }

  // ---------- Inspector ----------
  function renderInspector() {
    const row = rowOf(ui.row), host = $('inspector');
    if (!row) return host.replaceChildren();
    const i = keysOf(metasOf(row.id)).indexOf(ui.title), panel = ui.panel === 'title' && i >= 0 ? 'title' : 'row';
    const tab = (id, label, disabled) => h('button', { type: 'button', class: 'tab', fk: `tab-${id}`, 'aria-pressed': String(panel === id), disabled, onclick: () => { ui.panel = id; coalesce = null; renderInspector(); } }, label);
    const top = host.dataset.at === `${panel}/${row.id}/${panel === 'title' ? ui.title : ''}` ? host.scrollTop : 0;
    host.dataset.at = `${panel}/${row.id}/${panel === 'title' ? ui.title : ''}`;
    repaint(host, [h('div', { class: 'tabs', role: 'group', 'aria-label': 'Show details of' }, tab('row', 'Row'), tab('title', 'Title', i < 0)), panel === 'title' ? titlePanel(metasOf(row.id)[i], ui.title, i) : rowPanel(row)]);
    host.scrollTop = top;
  }
  /* Typing updates everything but the form being typed in. */
  const afterTyping = () => { renderTop(); renderRows(); renderBoard(); };

  function rowPanel(row) {
    const health = rowHealth(row), notes = rowNotes(row), noRating = metasOf(row.id).filter((m) => m && unrated(m)).length, here = doc.index.catalogs.filter((c) => c.category === row.category), at = here.indexOf(row);
    const box = h('input', { type: 'checkbox', checked: !!row.default, fk: 'r-default', onchange: (e) => { editRow(row.id, { default: e.target.checked }); render(); } });
    const typed = (key, field) => (e) => { editRow(row.id, { [field]: field === 'name' ? e.target.value.trim() || row.name : e.target.value.trim() }, `${key}/${row.id}`); afterTyping(); };
    const end = () => { coalesce = null; };
    return h('div', { class: 'panel' },
      labelled('Name', h('input', { class: 'field', id: 'row-name', maxlength: '80', value: row.name, fk: 'r-name', oninput: typed('name', 'name'), onblur: end }), `Its address stays ${row.id}, so links people already use keep working.`),
      labelled('Description', h('textarea', { class: 'field', id: 'row-description', rows: '2', value: row.description || '', fk: 'r-desc', oninput: typed('description', 'description'), onblur: end })),
      h('div', { class: 'pair' },
        labelled('Category', select([...(doc.index.categories.some((c) => c.id === row.category) ? [] : [[row.category, 'No category']]), ...doc.index.categories.map((c) => [c.id, c.name]), [NEW, 'New category']], row.category, (v) => moveToCategory(row, v), { id: 'row-category', fk: 'r-cat' })),
        labelled('Holds', select([['movie', 'Movies'], ['series', 'Series']], row.type, (v) => { editRow(row.id, { type: v }); render(); }, { id: 'row-type', fk: 'r-type' }))),
      h('label', { class: 'check' }, box, h('span', {}, 'Show in the default addon', h('span', { class: 'hint' }, 'People who install the plain address see this row.'))),
      sourceForm(row),
      h('section', { class: 'health', tabindex: '-1', 'aria-label': 'Health' }, h('h3', {}, 'Health'),
        notes.length > 0 && h('ul', { class: 'problems' }, notes.map((n) => h('li', {}, n))),
        health.length ? [h('p', { class: 'hint' }, `${plural(health.length, 'title')} to check.`),
          h('ul', { class: 'findings' }, health.slice(0, 40).map((f) => h('li', {}, h('button', { type: 'button', class: 'finding', fk: `find-${f.key}`, onclick: () => { ui.title = f.key; ui.panel = 'title'; ui.flash = f.key; renderBoard(); renderInspector(); } }, h('strong', {}, f.name), h('span', {}, f.texts.join(' ')))))),
          h('div', { class: 'panel-actions' }, btn(ui.busy ? 'Fetching details' : 'Heal this row', healRow, '', { disabled: ui.busy, fk: 'heal' }),
            health.some((f) => !f.key.endsWith('#1')) && btn('Remove repeats', () => removeTitles(health.filter((f) => !f.key.endsWith('#1')).map((f) => f.key)), '', { fk: 'dedupe' })),
          h('p', { class: 'hint' }, 'Heal this row fetches what is missing and leaves your own text alone.')]
          : metasOf(row.id).length > 0 && h('p', { class: 'all-good' }, icon('check'), 'Every title has all its details.'),
        !health.length && noRating > 0 && [h('p', { class: 'hint' }, `${plural(noRating, 'title')} without a rating. TMDB may have ${noRating === 1 ? 'it' : 'them'}.`), h('div', { class: 'panel-actions' }, btn(ui.busy ? 'Fetching details' : 'Heal this row', healRow, '', { disabled: ui.busy, fk: 'heal' }))]),
      h('section', { class: 'row-actions' }, h('h3', {}, 'This row'),
        h('div', { class: 'panel-actions' }, btn('Move up', () => moveRow(row.id, -1), '', { disabled: at <= 0, fk: 'r-up' }), btn('Move down', () => moveRow(row.id, 1), '', { disabled: at === here.length - 1, fk: 'r-down' }), btn('Duplicate', duplicateRow, '', { fk: 'r-dup' }), btn('Delete row', deleteRow, 'btn-danger', { fk: 'r-del' }))));
  }
  async function moveToCategory(row, to) {
    let name;
    if (to === NEW) {
      name = await ask((close) => {
        const f = h('input', { class: 'field', maxlength: '60', 'data-first': true }), go = () => { if (f.value.trim()) close(f.value.trim()); else f.focus(); };
        return { title: 'New category', body: h('div', { onkeydown: onEnter(go) }, labelled('Name', f, `${row.name} moves into it.`)), actions: [btn('Cancel', () => close(), 'btn-quiet'), btn('Create category', go, 'btn-primary')] };
      });
      if (!name) return renderInspector();
    }
    change((d) => { const r = rowOf(row.id, d); r.category = name ? addCategory(d, name) : to; r.path = `catalog/${r.category}/${r.id}.json`; });
    render();
  }

  const SOURCES = { none: 'None, I choose the titles', cinemeta: 'Cinemeta', tmdb: 'TMDB', mdblist: 'MDBList' };
  function sourceForm(row) {
    const all = row.source == null ? [] : Array.isArray(row.source) ? row.source : [row.source];
    const put = (list, key) => { editRow(row.id, { source: list.length > 1 ? list : list[0] || null }, key); };
    const start = { cinemeta: () => ({ kind: 'cinemeta', type: row.type, catalog: 'top' }), tmdb: () => ({ kind: 'tmdb', path: row.type === 'series' ? 'trending/tv/week' : 'trending/movie/week', params: {} }), mdblist: () => ({ kind: 'mdblist', list: '' }) };
    const block = (src, i) => {
      const kind = src ? src.kind : 'none', key = `source/${row.id}/${i}`, fk = (k) => ({ id: `source-${i}-${k}`, fk: `src-${i}-${k}` });
      const patch = (p, typing) => {
        const now = rowOf(row.id).source, list = Array.isArray(now) ? [...now] : [now], next = { ...list[i], ...p };
        for (const k of Object.keys(next)) if (next[k] === '' && k !== 'list' && k !== 'path') delete next[k];
        list[i] = next; put(list, typing && `${key}/${Object.keys(p)[0]}`);
        if (typing) afterTyping(); else render();
      };
      const inp = (k, label, value, toPatch, hint) => labelled(label, h('input', { class: 'field', value, ...fk(k), spellcheck: 'false', oninput: (e) => patch(toPatch(e.target.value.trim()), true), onblur: () => { coalesce = null; } }), hint);
      return h('div', { class: 'source' },
        labelled(i ? `Source ${i + 1}` : 'Daily source', select(Object.entries(SOURCES).filter(([k]) => k !== 'none' || !i).concat(i ? [['none', 'Remove this source']] : []), kind, (v) => { const l = [...all]; if (v === 'none') l.splice(i, 1); else l[i] = start[v](); if (v === 'none' && !i) l.length = 0; put(l); render(); }, fk('kind'))),
        kind === 'cinemeta' && h('div', { class: 'pair' }, labelled('List', select([['top', 'Popular'], ['imdbRating', 'Top rated'], ['year', 'By year'], ...(['top', 'imdbRating', 'year'].includes(src.catalog) ? [] : [[src.catalog, src.catalog || 'Not set']])], src.catalog, (v) => patch({ catalog: v }), fk('catalog'))), inp('genre', src.catalog === 'year' ? 'Year' : 'Genre', src.genre || '', (v) => ({ genre: v }))),
        kind === 'tmdb' && [inp('path', 'TMDB path', src.path || '', (v) => ({ path: v.replace(/^\/+/, '') }), 'For example trending/movie/week or discover/movie.'), inp('params', 'Options', new URLSearchParams(src.params || {}).toString(), (v) => ({ params: Object.fromEntries(new URLSearchParams(v)) }), 'For example with_genres=878&sort_by=popularity.desc. The daily update needs the TMDB_API_KEY secret on GitHub.')],
        kind === 'mdblist' && inp('list', 'MDBList list', src.list || '', (v) => ({ list: v.replace(/^https:\/\/mdblist\.com\/lists\//, '').replace(/^\/+|\/+$/g, '') }), 'The part after mdblist.com/lists/, such as user/list-name. The daily update needs the MDBLIST_API_KEY secret on GitHub.'),
        kind !== 'none' && inp('limit', 'Most titles to keep', src.limit || '', (v) => ({ limit: +v > 0 ? Math.min(200, Math.floor(+v)) : '' })));
    };
    return h('section', { class: 'sources' }, (all.length ? all : [null]).map(block),
      all.length ? h('p', { class: 'notice' }, 'The daily update replaces the titles in this row with what the source lists, so titles you add or remove here will not last. Set the source to none to keep your own list.')
        : h('p', { class: 'hint' }, 'The daily update keeps your titles and only repairs missing details.'));
  }

  function titlePanel(m, key, i) {
    const rowId = ui.row, probs = issuesOf(m), also = whereElse(m.id), row = rowOf(rowId);
    const patch = (field, value) => {
      setMetas(rowId, (ms) => {
        const next = { ...ms[i] };
        if (value === '' || value == null) delete next[field]; else next[field] = value;
        ms[i] = ordered(next);
        return ms;
      }, `${field}/${rowId}/${i}`);
      if (field === 'id') ui.title = keysOf(metasOf(rowId))[i];
      $('inspector').dataset.at = `title/${rowId}/${ui.title}`;
      const box = $('inspector').querySelector('.problems'); if (box) box.replaceWith(problems(metasOf(rowId)[i]));
      afterTyping();
    };
    const end = () => { coalesce = null; };
    const field = (k, label, props = {}, hint, read = (v) => v.trim()) => labelled(label, h(props.rows ? 'textarea' : 'input', { class: 'field', id: `title-${k}`, fk: `t-${k}`, value: Array.isArray(m[k]) ? m[k].join('\n') : m[k] || '', oninput: (e) => patch(k, read(e.target.value)), onblur: end, ...props }), hint);
    const problems = (x) => { const p = issuesOf(x); return h('ul', { class: 'problems' }, p.map((t) => h('li', {}, t))); };
    const trailer = m.trailers && m.trailers[0] && m.trailers[0].source, tid = h('input', { class: 'field', id: 'title-trailer', fk: 't-trailer', value: trailer || '', spellcheck: 'false', onblur: end,
      oninput: (e) => { const v = youtube(e.target.value), empty = !e.target.value.trim(); e.target.setAttribute('aria-invalid', String(!v && !empty)); if (v || empty) patch('trailers', v ? [{ source: v, type: 'Trailer' }, ...(m.trailers || []).slice(1)] : null); } });
    const art = h('div', { class: 'art' }, poster(m.background, '', { class: 'poster wide' }), poster(m.poster, m.name));
    const redraw = () => art.replaceChildren(...((x) => [poster(x.background, '', { class: 'poster wide' }), poster(x.poster, x.name)])(metasOf(rowId)[i]));
    return h('div', { class: 'panel' }, art,
      h('div', { class: 'panel-actions' }, btn(ui.busy ? 'Fetching details' : 'Refresh details', () => refreshTitle(key), '', { disabled: ui.busy || !Q.TT.test(m.id || ''), title: 'Fetch these details again. Your description stays.', fk: 't-refresh' }), btn('Move', () => sendTitles([key], true), '', { fk: 't-move' }), btn('Copy', () => sendTitles([key], false), '', { fk: 't-copy' }), btn('Remove', () => removeTitles([key]), 'btn-danger', { fk: 't-remove' })),
      problems(m),
      m.type !== row.type && h('p', { class: 'notice' }, row.type === 'movie' ? 'This is a series in a row of movies. Move it to a row of series.' : 'This is a movie in a row of series. Move it to a row of movies.'),
      also.length > 0 && h('p', { class: 'also hint' }, 'Also in ', also.map((c, n) => [n ? ', ' : '', h('button', { type: 'button', class: 'text-btn', onclick: () => { openRow(c.id); ui.title = `${m.id}#1`; ui.panel = 'title'; ui.flash = ui.title; render(); } }, c.name)])),
      field('name', 'Name'),
      h('div', { class: 'pair' }, field('releaseInfo', 'Year', { placeholder: '1999 or 2008–2013' }), field('imdbRating', 'Rating', { inputmode: 'decimal', placeholder: 'None' }, 'From TMDB. It can stay empty.')),
      h('div', {}, field('description', 'Description', { rows: '4' }, 'Write your own, or use one built from the facts below.'),
        h('button', { type: 'button', class: 'text-btn', fk: 't-sentence', onclick: () => { const x = metasOf(rowId)[i]; coalesce = null; patch('description', sentence(x)); coalesce = null; renderInspector(); } }, 'Use the facts')),
      field('genres', 'Genres', { rows: '3' }, 'One on each line.', lines),
      h('div', { class: 'pair' }, field('director', 'Director', { rows: '3' }, 'One on each line.', lines), field('cast', 'Cast', { rows: '3' }, 'One on each line.', lines)),
      labelled('Trailer', tid, 'A YouTube address or its 11-character id.'),
      field('poster', 'Poster address', { type: 'url', spellcheck: 'false', onchange: redraw }), field('background', 'Background address', { type: 'url', spellcheck: 'false', onchange: redraw }),
      h('div', { class: 'pair' }, field('id', 'IMDb id', { spellcheck: 'false' }), labelled('Type', select([['movie', 'Movie'], ['series', 'Series']], m.type, (v) => { patch('type', v); renderInspector(); }, { id: 'title-type', fk: 't-type' }))));
  }

  // ---------- What a save writes ----------
  function manifestOf(index) {
    const a = index.addon, rows = index.catalogs.filter((c) => c.default);
    return { id: a.id, version: a.version, name: a.name, description: a.description, ...(isHttps(a.logo) ? { logo: a.logo } : {}), resources: ['catalog'], types: [...new Set(rows.map((r) => r.type))], idPrefixes: ['tt'],
      catalogs: rows.map((r) => ({ type: r.type, id: r.id, name: r.name })), behaviorHints: { configurable: true, configurationRequired: false } };
  }
  const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  /* Compares the document with the folder and returns only what differs: [{path, text|null, was, kind}] */
  async function plan() {
    const want = new Map(), out = [], index = clone(doc.index);
    for (const c of index.catalogs) {
      if (c.path !== `catalog/${c.category}/${c.id}.json` && !SAFE_PATH.test(c.path)) throw new Error(`The row "${c.name}" has a path that cannot be used.`);
      const body = { ...(doc.extra[c.id] || {}), metas: doc.metas[c.id] || [] };
      c.count = body.metas.length;
      want.set(c.path, { body, kind: 'row' });
      if (c.default) want.set(`catalog/${c.type}/${c.id}.json`, { body, kind: 'mirror' });
    }
    want.set(MANIFEST, { body: manifestOf(index), kind: 'manifest' });
    for (const [path, w] of want) {
      const was = await read(path);
      let old; try { old = was == null ? null : JSON.parse(was); } catch { old = null; }
      if (was == null || !same(old, w.body)) out.push({ path, text: format(w.body), was, kind: w.kind });
    }
    const gone = new Set([...base.index.catalogs.map((c) => c.path), ...(await listMirrors())]);
    for (const path of gone) if (!want.has(path)) { const was = await read(path); if (was != null) out.push({ path, text: null, was, kind: RESERVED.includes(path.split('/')[1]) ? 'mirror' : 'row' }); }
    if (out.length || !same({ ...index, updated: 0 }, { ...base.index, updated: 0 })) {
      index.updated = stamp();
      out.push({ path: INDEX, text: format(index), was: base.files[INDEX], kind: 'index' });
    }
    // New and changed files first, the index and manifest next, removals last: an interrupted save never points at a missing file.
    const rank = (f) => (f.text === null ? 3 : f.kind === 'manifest' ? 2 : f.kind === 'index' ? 1 : 0);
    return out.sort((a, b) => rank(a) - rank(b));
  }

  /* Takes in edits made on disk since the last read. Returns the files both sides changed. */
  async function mergeFromDisk() {
    const fresh = await load(), clash = [], b = shapeOf(base), f = shapeOf(fresh), m = shapeOf(doc);
    const next = { index: doc.index, metas: { ...doc.metas }, extra: { ...doc.extra } };
    if (!same(b, f)) { if (same(b, m)) next.index = fresh.index; else if (!same(f, m)) clash.push(INDEX); }
    for (const id of new Set([...Object.keys(base.metas), ...Object.keys(fresh.metas), ...Object.keys(doc.metas)])) {
      const was = base.metas[id], now = fresh.metas[id], mine = doc.metas[id];
      if (same(was, now) || same(mine, now)) continue;
      if (same(was, mine)) { if (now) { next.metas[id] = now; next.extra[id] = fresh.extra[id]; } else delete next.metas[id]; }
      else clash.push((rowOf(id, fresh) || rowOf(id) || rowOf(id, base)).path);
    }
    for (const c of doc.index.catalogs) if (!rowOf(c.id, base) && !fresh.files[c.path] && (await read(c.path)) != null) clash.push(c.path);
    const absorbed = !same(next, { index: doc.index, metas: doc.metas, extra: doc.extra });
    return { fresh, next, clash: [...new Set(clash)], absorbed };
  }
  function takeFresh(fresh, next) {
    base = fresh; doc = next || asDoc(fresh);
    past = []; future = []; coalesce = null;
    tidySelection(); render();
  }

  // ---------- Review and save ----------
  const names = (ms, n = 3) => { const x = ms.map((m) => (m && m.name) || 'a title'); return x.length > n ? `${x.slice(0, n).join(', ')} and ${x.length - n} more` : x.join(', '); };
  function describe() {
    const out = [], done = [];
    for (const c of base.index.catalogs) if (!rowOf(c.id)) { out.push({ name: c.name, notes: [`Deleted. Anyone using it on its own will find ${c.id} gone.`] }); done.push(`delete ${c.name}`); }
    for (const c of doc.index.catalogs) {
      const old = rowOf(c.id, base), now = metasOf(c.id), notes = [];
      if (!old) { out.push({ name: c.name, notes: [`New row with ${plural(now.length, 'title')}.`] }); done.push(`add row ${c.name}`); continue; }
      const was = base.metas[c.id] || [], ids = (l) => l.map((m) => m && m.id), wi = ids(was), ni = ids(now);
      const added = now.filter((m) => !wi.includes(m.id)), gone = was.filter((m) => !ni.includes(m.id)), kept = (l, o) => l.filter((x) => o.includes(x));
      const edited = now.filter((m) => { const o = was.find((x) => x.id === m.id); return o && !same(o, m); });
      if (added.length) { notes.push(`Added ${names(added)}.`); done.push(`add ${added.length === 1 ? added[0].name : plural(added.length, 'title')} to ${c.name}`); }
      if (gone.length) { notes.push(`Removed ${names(gone)}.`); done.push(`remove ${gone.length === 1 ? gone[0].name : plural(gone.length, 'title')} from ${c.name}`); }
      if (edited.length) { notes.push(`Edited ${names(edited)}.`); done.push(`edit ${edited.length === 1 ? edited[0].name : plural(edited.length, 'title')} in ${c.name}`); }
      if (was.length !== now.length && !added.length && !gone.length) { notes.push('Removed repeats.'); done.push(`remove repeats from ${c.name}`); }
      else if (!same(kept(wi, ni), kept(ni, wi))) { notes.push('Changed the order of titles.'); done.push(`reorder ${c.name}`); }
      if (old.name !== c.name) { notes.push(`Renamed from ${old.name}.`); done.push(`rename ${old.name} to ${c.name}`); }
      if (old.category !== c.category) { const to = (doc.index.categories.find((x) => x.id === c.category) || {}).name || c.category; notes.push(`Moved to ${to}.`); done.push(`move ${c.name} to ${to}`); }
      if (!!old.default !== !!c.default) { notes.push(c.default ? 'Now in the default addon.' : 'No longer in the default addon.'); done.push(`${c.default ? 'show' : 'hide'} ${c.name} in the default addon`); }
      const other = [['type', 'what it holds'], ['description', 'description'], ['source', 'daily source']].filter(([k]) => !same(old[k] ?? null, c[k] ?? null)).map(([, t]) => t);
      if (other.length) { notes.push(`Changed its ${other.join(' and ')}.`); done.push(`update ${c.name}`); }
      if (notes.length) out.push({ name: c.name, notes });
    }
    const order = (d, o) => d.index.catalogs.map((c) => c.id).filter((id) => rowOf(id, o));
    if (!same(order(base, doc), order(doc, base))) { out.push({ name: 'Rows', notes: ['Changed the order of rows.'] }); done.push('reorder rows'); }
    if (!same(base.index.categories, doc.index.categories)) { out.push({ name: 'Categories', notes: ['Changed the list of categories.'] }); if (!done.length) done.push('update categories'); }
    const all = [...new Set(done)];
    let message = all.slice(0, 3).join(', ') + (all.length > 3 ? ` and ${all.length - 3} more` : '') || 'rebuild generated files';
    message = message[0].toUpperCase() + message.slice(1);
    return { changes: out, message };
  }
  /* The message goes inside double quotes in a shell, so nothing the shell would act on may stay in it. */
  const shellSafe = (s) => s.replace(/["`$\\!\r\n\u0000-\u001f]/g, '').slice(0, 160);
  const gitCommand = (message) => `git add -A && git commit -m "${shellSafe(message)}" && git pull --rebase && git push`;

  let saving = false;
  async function review() {
    if (saving || !doc || document.querySelector('dialog')) return;
    saving = true;
    try {
      if (document.activeElement && document.activeElement.blur && document.activeElement.matches('input, textarea')) coalesce = null;
      if (!(await allowed(root))) return toast('The browser needs your permission to change files. Press Review changes again and choose Allow.');
      const disk = await mergeFromDisk();
      if (disk.clash.length) {
        const pick = await ask((close) => ({ title: 'These files changed on disk',
          body: h('div', {}, h('p', {}, 'You edited them here, and something else changed them in the folder since you opened it, such as git pull or a text editor.'), h('ul', { class: 'file-list' }, disk.clash.map((p) => h('li', {}, p)))),
          actions: [btn('Cancel', () => close(), 'btn-quiet push', { 'data-first': true }), btn('Use the files on disk', () => close('disk')), btn('Keep my version', () => close('mine'), 'btn-danger')] }));
        if (!pick) return;
        if (pick === 'disk') { takeFresh(disk.fresh); return toast('Loaded the files from disk. Your changes here were dropped.'); }
      }
      if (disk.absorbed) { takeFresh(disk.fresh, disk.next); toast('Took in changes made on disk since you opened the folder.'); } else base = disk.fresh;
      const files = await plan();
      if (!files.length) { render(); return toast('Nothing to save. The files already match.'); }
      await reviewDialog(files, describe());
    } catch (e) { fail(e); } finally { saving = false; }
  }
  function reviewDialog(files, { changes, message }) {
    const bad = doc.index.catalogs.filter(toCheck);
    return ask((close, d) => {
      const verb = (f) => (f.text === null ? 'Delete' : f.was == null ? 'Create' : 'Change');
      const own = files.filter((f) => f.kind === 'row' || f.kind === 'index'), made = files.filter((f) => f.kind === 'mirror' || f.kind === 'manifest');
      const fileList = (l) => h('ul', { class: 'file-list' }, l.map((f) => h('li', {}, h('span', { class: `verb verb-${verb(f).toLowerCase()}` }, verb(f)), h('span', { class: 'path' }, f.path))));
      const error = h('p', { class: 'form-error', role: 'alert' });
      const save = btn(`Save ${plural(files.length, 'file')}`, async () => {
        save.disabled = true; error.textContent = '';
        try {
          for (const f of files) if (f.text === null) await erase(f.path); else await write(f.path, f.text);
          base = await load(); doc = asDoc(base); past = []; future = []; coalesce = null;
          tidySelection(); render(); $('toast').replaceChildren();
          saved(d, close, files.length, gitCommand(message));
        } catch (e) { save.disabled = false; error.textContent = `Saving stopped: ${e.message || e.name} Some files may be written already. Try again to finish.`; }
      }, 'btn-primary', { 'data-first': true, id: 'save-now' });
      return { title: 'Review changes',
        body: h('div', { class: 'review' },
          changes.length ? h('ul', { class: 'changes' }, changes.map((c) => h('li', {}, h('strong', {}, c.name), c.notes.map((n) => h('span', {}, n))))) : h('p', {}, 'Your rows are unchanged. Some generated files are missing or out of date and will be rebuilt.'),
          bad.length > 0 && h('p', { class: 'notice' }, `${bad.length > 3 ? plural(bad.length, 'row') : bad.map((c) => c.name).join(', ')} still ${bad.length === 1 ? 'has' : 'have'} problems listed under Health. You can save now, but the daily update stops until they are fixed.`),
          h('h3', {}, 'Files'), fileList(own),
          made.length > 0 && h('details', {}, h('summary', {}, `${plural(made.length, 'generated file')} for Stremio`), fileList(made)), error),
        actions: [btn('Keep editing', () => close(), 'btn-quiet'), save] };
    }, 'dialog-wide');
  }
  function saved(d, close, n, command) {
    const code = h('code', { tabindex: '0' }, command);
    const copy = btn('Copy', async () => {
      try { await navigator.clipboard.writeText(command); copy.textContent = 'Copied'; } catch { const r = document.createRange(); r.selectNodeContents(code); getSelection().removeAllRanges(); getSelection().addRange(r); copy.textContent = 'Selected, press Cmd+C'; }
    }, 'btn-primary');
    d.querySelector('h2').textContent = `Saved ${plural(n, 'file')}`;
    d.querySelector('.dialog-body').replaceChildren(h('div', {}, h('p', {}, `The files are on your disk. A browser cannot run git, so publish them from Terminal, inside your ${root.name || 'repository'} folder:`), h('div', { class: 'command' }, code)));
    d.querySelector('.dialog-actions').replaceChildren(btn('Close', () => close(), 'btn-quiet'), copy);
    d.querySelector('h2').focus();
  }

  // ---------- Opening ----------
  async function allowed(handle) {
    if (!handle.queryPermission) return true;
    const mode = { mode: 'readwrite' };
    return (await handle.queryPermission(mode)) === 'granted' || (await handle.requestPermission(mode)) === 'granted';
  }
  function fail(e) {
    if (e && e.name === 'AbortError') return;
    const text = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'The browser was not allowed to use this folder. Try again and choose Allow.' : e && e.name === 'NotFoundError' ? 'The folder is no longer there. Open it again from its new place.' : (e && e.message) || String(e);
    if (doc) toast(text); else renderStart(text);
  }
  async function open(handle) {
    try {
      if (!(await allowed(handle))) return renderStart('The browser needs your permission to read and change this folder. Try again and choose Allow.');
      root = handle;
      const b = await load();
      past = []; future = []; cards.clear(); base = b; doc = asDoc(b); ui.row = null; ui.title = null;
      tidySelection();
      $('start').hidden = true; $('bench').hidden = false; $('top-actions').hidden = false;
      const change = btn('Open another folder', async () => { if (isDirty() && !(await confirmDrop())) return; pick(); }, 'btn-quiet');
      $('folder').replaceChildren(h('span', {}, handle.name || 'Repository'), change);
      render();
      rememberFolder(handle);
      if (b.gone.length) toast(`${plural(b.gone.length, 'row')} had no file yet: ${b.gone.slice(0, 3).join(', ')}. Saving creates ${b.gone.length === 1 ? 'it' : 'them'}.`);
    } catch (e) { fail(e); }
  }
  const confirmDrop = () => ask((close) => ({ title: 'Leave unsaved changes?', body: h('p', {}, 'Opening another folder drops the changes you have not saved.'), actions: [btn('Keep editing', () => close(false), 'btn-quiet', { 'data-first': true }), btn('Drop changes', () => close(true), 'btn-danger')] }));
  async function pick() {
    let handle; try { handle = await window.showDirectoryPicker({ id: 'queued-repo', mode: 'readwrite' }); } catch (e) { return fail(e); }
    await open(handle);
  }
  async function renderStart(error) {
    const can = 'showDirectoryPicker' in window, before = can ? await rememberedFolder() : null;
    $('start').hidden = false;
    $('start').replaceChildren(h('section', { class: 'glass start-card' }, can ? [
      h('h2', {}, 'Open your copy of the repository'),
      h('p', {}, 'Choose the folder you cloned from GitHub. You can then arrange rows, add titles and fix details here, and save them straight to the files on your Mac.'),
      h('p', { class: 'hint' }, 'Nothing is written until you review your changes and save. Nothing is uploaded.'),
      error && h('p', { class: 'form-error', role: 'alert' }, error),
      h('div', { class: 'panel-actions' }, before && btn(`Reopen ${before.name || 'the last folder'}`, () => open(before), 'btn-primary'), btn('Open folder', pick, before ? '' : 'btn-primary')),
      h('details', {}, h('summary', {}, 'I do not have a copy yet'), h('p', { class: 'hint' }, 'In Terminal, run git clone with the address from the green Code button on your GitHub repository. Then open the new folder here.')),
    ] : [
      h('h2', {}, window.isSecureContext ? 'Open this page in Chrome or Edge' : 'Open this page over https'),
      h('p', {}, window.isSecureContext ? 'This browser cannot edit files in a folder on your computer. Safari and Firefox do not offer it yet. Chrome and Edge on a Mac do.' : 'Browsers only allow editing local files on a secure page. Use your GitHub Pages address, or http://localhost while testing.'),
      h('p', { class: 'hint' }, 'To choose rows for yourself without editing the repository, use the studio, which works in every browser.'),
      h('div', { class: 'panel-actions' }, h('a', { class: 'btn btn-primary', href: 'index.html' }, 'Open the studio')),
    ]));
  }

  // ---------- Page ----------
  function renderTop() {
    const dirty = isDirty(), n = doc.index.catalogs.filter((c) => rowDirty(c.id)).length;
    $('save-state').textContent = !dirty ? 'All changes saved' : n ? `Unsaved changes in ${plural(n, 'row')}` : 'Unsaved changes';
    $('save').classList.toggle('btn-primary', dirty);
    $('undo').disabled = !past.length; $('redo').disabled = !future.length;
    document.title = `${dirty ? 'Unsaved: ' : ''}${doc.index.addon.name || 'Queued'} curator`;
    $('app-name').textContent = `${doc.index.addon.name || 'Queued'} curator`;
  }
  function render() { tidySelection(); renderTop(); renderRows(); renderBoard(); renderInspector(); }

  $('undo').addEventListener('click', undo); $('redo').addEventListener('click', redo); $('save').addEventListener('click', review);
  window.addEventListener('keydown', (e) => {
    if (!doc) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), dialog = document.querySelector('dialog');
    if (mod && k === 's') { e.preventDefault(); if (dialog) { const b = $('save-now'); if (b && !b.disabled) b.click(); } else review(); return; }
    if (dialog) return;
    if (mod && (k === 'z' || k === 'y') && !(e.target.closest && e.target.closest('[data-own-undo]'))) { e.preventDefault(); if (k === 'y' || e.shiftKey) redo(); else undo(); }
    if (e.key === 'Escape' && ui.picked.size) { ui.picked.clear(); renderBoard(); }
  });
  window.addEventListener('beforeunload', (e) => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });
  /* Coming back from Terminal after git pull: with nothing unsaved, show what is on disk now. */
  window.addEventListener('focus', async () => {
    if (!doc || saving || ui.busy || isDirty() || document.querySelector('dialog')) return;
    try {
      const fresh = await load();
      if (isDirty() || saving || same(fresh.files, base.files)) return;
      takeFresh(fresh); toast('Files changed on disk, so they were loaded again.');
    } catch { /* The next save reports what is wrong. */ }
  });

  renderStart();
})();
