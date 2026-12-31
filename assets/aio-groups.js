/* AIOMetadata groups in Queued: bring() turns an opened setup (assets/setups.js) into a screen to restyle, take() puts the restyled
 * look back on the untouched original and writes one complete file for AIOMetadata's collection builder. The original never goes into
 * the screen: a row only knows its place in the file (aio-e0t3 is the fourth tile of the first group), so nothing private is saved or
 * shared with it. No DOM, no network. Classic script (window.QueuedGroups) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./setups.js'));
  else root.QueuedGroups = factory(root.QueuedSetups);
})(typeof self !== 'undefined' ? self : globalThis, function (Setups) {
  'use strict';
  const ID = /^aio-e(\d+)(?:t(\d+))?(?:-\d+)?$/; // a copy of a row ends in -2 and has the same lists
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), list = (x) => (Array.isArray(x) ? x : []);
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
  // Two passes over the text, so two files are not taken for the same one by accident.
  const markOf = (text) => `${hash(text)}${hash(`${text.length}:${text}`)}`;

  // ---- Private addresses ----
  // An addon address often has an account or a key in it. A picture that may carry one is kept in the file but never shown, saved or shared.
  const hostOf = (u) => { try { return new URL(u).host.toLowerCase(); } catch { return ''; } };
  const addonHosts = (value) => new Set((JSON.stringify(value).match(/https?:\/\/[^\s"\\]+/gi) || []).filter((u) => /\/manifest\.json|\/stremio\//i.test(u)).map(hostOf).filter(Boolean));
  const opaque = (part) => /^eyJ/.test(part) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{20,}$/i.test(part) || (/^[\w-]{20,}$/.test(part) && /\d/.test(part) && /[a-z]/i.test(part) && !/^[0-9a-f]{40}$/.test(part));
  function isPrivate(address, hosts) {
    let u; try { u = new URL(address); } catch { return true; }
    if (u.username || u.password || (hosts && hosts.has(u.host.toLowerCase()))) return true;
    if (/ratingposterdb|top-?posters/i.test(u.host) || /\/(stremio|configure)\/|manifest\.json/i.test(u.pathname)) return true;
    if ([...u.searchParams].some(([k, v]) => /key|token|auth|sig|pass|secret|user|account|session|cred/i.test(k) || opaque(v) || /^https?:/i.test(v))) return true;
    return u.pathname.split('/').some((x) => opaque(x) || /%3a%2f%2f/i.test(x));
  }
  const SHOWN = /^https:\/\/[^\s"'<>\\]{4,500}$/i;
  const nameOf = (title, n) => (/:\/\//.test(title) ? 'Untitled' : title).slice(0, n).trim() || 'Untitled';
  const plain = (url) => ({ theme: 'spotlight', picture: url, showTitle: false });

  // -> { rows, gs, covers, unseen, held }: a screen. unseen: names of tiles whose lists Queued cannot look into. held: names whose cover stays in the file.
  function bring(setup, head) {
    const hosts = addonHosts(setup.entries.map((e) => e.raw)), rows = [], gs = {}, covers = {}, unseen = [], held = [], used = new Set();
    const heading = (title) => { let n = nameOf(title, 40), i = 2; while (used.has(n)) n = `${nameOf(title, 36)} ${i++}`; used.add(n); return n; };
    const row = (id, x, g) => {
      const { rules } = Setups.rulesFor(x, head, setup), n = nameOf(x.title, 80), series = rules.filter((r) => /^~series/.test(r)).length; if (!rules.length) unseen.push(n);
      rows.push({ i: id, n, t: rules.length && series * 2 >= rules.length ? 'series' : 'movie', s: rules, ...(rules.length > 1 ? { x: 1 } : {}), ...(g ? { g } : {}) });
      if (g && x.cover) { if (SHOWN.test(x.cover) && !isPrivate(x.cover, hosts)) covers[id] = plain(x.cover); else held.push(n); }
    };
    setup.entries.forEach((e, k) => {
      if (e.kind === 'row') { row(`aio-e${k}`, e); return; }
      if (!e.tiles.length) return;
      const g = heading(e.title), many = {}; e.tiles.forEach((t) => { many[t.shape] = (many[t.shape] || 0) + 1; }); const shape = Object.keys(many).sort((a, b) => many[b] - many[a])[0];
      if (shape !== 'wide') gs[g] = shape;
      e.tiles.forEach((t, j) => row(`aio-e${k}t${j}`, t, g));
    });
    return { rows, gs, covers, unseen, held };
  }

  // The part of a file a row came from: { e, t } or null.
  function find(setup, id) {
    const m = ID.exec(id), e = m && setup && setup.entries[+m[1]]; if (!e) return null;
    if (m[2] == null) return e.kind === 'row' ? { k: +m[1], e } : null;
    const t = list(e.tiles)[+m[2]]; return t ? { k: +m[1], e, t } : null;
  }

  /* state: { rows, gs } as they are on screen. o: {
   *   setup, base    the original and what bring() made of it; leave both out for a screen built in Queued
   *   cover(row)     -> { url, simpler, named } the public address of the cover on screen, url '' when only the page can show it.
   *                simpler: without its words or effects. named: the name is in the picture
   *   same(row)      -> true when the cover is still the one bring() gave
   *   source(row)    -> an AIOMetadata source for a row made in Queued, or null when it has no address
   *   parts(row)     -> the rows a combined row was made of, or null }
   * -> { file, problems, groups, covers, kept, simpler, away, missing, lists } where the last five are lists of names. */
  function take(state, o) {
    const setup = o.setup || null, base = o.base || { rows: [], gs: {} }, was = new Map(base.rows.map((r) => [r.i, r])), rows = list(state.rows).filter((r) => !r.o), gs = state.gs || {};
    const kept = [], simpler = [], missing = [], lists = [], seen = new Set(), extra = new Map(), single = new Set(); let covers = 0;
    // One tile of the file, from a row on screen. A combined row brings its other parts along; they are folded in after writing.
    function rawOf(r) { const at = find(setup, r.i); if (at) { seen.add(r.i.replace(/^(aio-e\d+(?:t\d+)?)-\d+$/, '$1')); return at.t || { raw: obj(at.e.raw).kind === 'classicRow' ? { sources: [at.e.raw.source] } : at.e.raw }; } const s = o.source ? o.source(r) : null; return s ? { raw: { sources: [s] } } : null; }
    function tile(r, g) {
      const parts = (o.parts && o.parts(r)) || null, all = parts ? parts.map((x, i) => [i ? x : { ...x, i: r.i }, rawOf(i ? x : { ...x, i: r.i })]) : [[r, rawOf(r)]], good = all.filter(([, x]) => x);
      if (parts) all.filter(([, x]) => !x).forEach(([x]) => missing.push(x.n)); else if (!good.length) { missing.push(r.n); return null; }
      if (!good.length) return null;
      const first = good[0][1], from = find(setup, r.i), old = was.get(r.i), mine = from && from.t;
      if (old && !parts && (r.m || r.s.join() !== old.s.join())) lists.push(r.n);
      const shape = mine && old && old.g && (base.gs[old.g] || 'wide') === (gs[g] || 'wide') ? mine.shape : g ? gs[g] || 'wide' : (mine && mine.shape) || 'wide';
      let cover = (mine && mine.cover) || '', hide = Boolean(mine && mine.hideTitle); const emoji = mine && obj(mine.raw).coverEmoji;
      if (g && !(o.same && o.same(r) && (cover || emoji))) {
        const c = o.cover ? o.cover(r) : null;
        if (c && c.url) { cover = c.url; hide = Boolean(c.named) && !c.simpler; if (c.simpler) simpler.push(r.n); } else kept.push(r.n);
      }
      covers++;
      const out = { id: (mine && mine.id) || `queued-${r.i}`, title: old && old.n === r.n && from ? (from.t || from.e).title : r.n, shape, hideTitle: hide, cover, ...(first.tiles ? { tiles: first.tiles } : {}), raw: first.raw };
      if (good.length > 1) extra.set(out, good.slice(1).map(([x, y]) => ({ id: `queued-part-${x.i}`, title: x.n, shape, hideTitle: false, cover: '', ...(y.tiles ? { tiles: y.tiles } : {}), raw: y.raw })));
      return out;
    }

    // Blocks in the order of the screen: a heading with its covers, or a loose row.
    const blocks = [], by = new Map();
    for (const r of rows) { if (!r.g) { blocks.push({ rows: [r] }); continue; } if (!by.has(r.g)) { const b = { g: r.g, rows: [] }; by.set(r.g, b); blocks.push(b); } by.get(r.g).rows.push(r); }
    // Which group of the file a heading is: the one with its name, else the one most of its covers came from.
    const names = new Map(); base.rows.forEach((r) => { if (r.g && !names.has(r.g)) names.set(r.g, find(setup, r.i).k); }); const taken = new Set(), home = new Map();
    blocks.filter((b) => b.g && names.has(b.g)).forEach((b) => { home.set(b, names.get(b.g)); taken.add(names.get(b.g)); });
    blocks.filter((b) => b.g && !home.has(b)).forEach((b) => { const n = new Map(); b.rows.forEach((r) => { const f = find(setup, r.i); if (f && f.t && !taken.has(f.k)) n.set(f.k, (n.get(f.k) || 0) + 1); }); const top = [...n].sort((x, y) => y[1] - x[1])[0]; if (top) { home.set(b, top[0]); taken.add(top[0]); } });
    const NEW = { kind: 'collection', backdropImageUrl: '', pinToTop: false, focusGlowEnabled: true, viewMode: 'TABBED_GRID', showAllTab: true };
    const entries = blocks.map((b) => {
      if (b.g) {
        const tiles = b.rows.map((r) => tile(r, b.g)).filter(Boolean); if (!tiles.length) return null;
        const e = home.has(b) ? setup.entries[home.get(b)] : null, same = e && names.get(b.g) === home.get(b);
        return e ? { ...e, title: same ? e.title : b.g, tiles } : { id: `queued-${hash(b.g)}`, kind: 'tiles', title: b.g, hideTitle: false, tiles, raw: NEW };
      }
      const r = b.rows[0], at = find(setup, r.i), old = was.get(r.i), parts = o.parts && o.parts(r);
      if (at && !at.t && !parts) { seen.add(r.i.replace(/^(aio-e\d+)-\d+$/, '$1')); if (old && (r.m || r.s.join() !== old.s.join())) lists.push(r.n); return { ...at.e, title: old && old.n === r.n ? at.e.title : r.n }; }
      const t = tile(r, ''); if (!t) return null;
      const e = { id: `queued-row-${r.i}`, kind: 'tiles', title: t.title, hideTitle: false, tiles: [t], raw: NEW }; single.add(e); return e;
    }).filter(Boolean);
    // A group without tiles has nothing to show on screen, so it stays where it was.
    if (setup) setup.entries.forEach((e, k) => { if (e.kind !== 'row' && !list(e.tiles).length) entries.splice(Math.min(k, entries.length), 0, e); });

    const flat = entries.map((e) => (e.tiles && e.tiles.some((t) => extra.has(t)) ? { ...e, tiles: e.tiles.flatMap((t) => [t, ...(extra.get(t) || [])]) } : e));
    const file = Setups.write({ format: 'aiometadata', name: '', definitions: (setup && setup.definitions) || [], entries: flat });
    file.entries.forEach((e, i) => {
      const mine = entries[i]; if (!e.folders) return; let at = 0;
      e.folders = mine.tiles.map((t) => { const f = e.folders[at++], more = extra.get(t) || []; if (!more.length) return f; const l = e.folders.slice(at, at += more.length), key = (s) => JSON.stringify(s.native || [s.catalogId, s.type, s.genre || null]), have = new Map(f.sources.map((s) => [key(s), s]));
        for (const s of l.flatMap((x) => x.sources)) { const k = key(s), first = have.get(k); if (!first) have.set(k, s); else if (s.aiometadata) { const a = first.aiometadata; have.set(k, { ...first, aiometadata: a ? { ...a, requires: [...list(a.requires), s.aiometadata.catalog, ...list(s.aiometadata.requires)] } : s.aiometadata }); } }
        const nested = l.flatMap((x) => list(x.folders)); return { ...f, sources: [...have.values()], ...(nested.length ? { folders: [...list(f.folders), ...nested] } : {}) }; });
      if (single.has(mine) && e.folders[0].sources.length === 1 && !list(e.folders[0].folders).length) file.entries[i] = { kind: 'classicRow', id: e.id, title: e.title, hideTitle: false, source: e.folders[0].sources[0] }; // one list is a row; more need a tile to hold them
    });
    const away = base.rows.filter((r) => !seen.has(r.i)).map((r) => r.n);
    return { file, problems: Setups.check(file), groups: file.entries.length, covers, kept, simpler, away, missing, lists };
  }

  // A row of a Queued address as AIOMetadata keeps a catalog that comes from another addon. base: the address without /manifest.json.
  // The id holds a mark of the address, so a row that changed is a new catalog there and not the old one again.
  function sourceAt(base, row, id = row.i, addon = 'io.github.queued') {
    if (!/^https:\/\//i.test(base)) return null; const url = `${base}/catalog/${row.t}/${encodeURIComponent(id)}.json`, safe = (s) => String(s).replace(/[^a-zA-Z0-9]/g, '_'), catalogId = `custom.${safe(addon)}_${hash(url)}.${row.t}.${safe(id)}`;
    return { catalogId, type: row.t, name: row.n, genre: null, aiometadata: { version: 1, catalog: { id: catalogId, type: row.t, name: row.n, source: 'custom', sourceUrl: url, enabled: true, showInHome: false, genres: [], manifestData: { id, type: row.t, name: row.n, extra: [{ name: 'skip' }], idPrefixes: ['tt'] } } } };
  }

  return { bring, take, find, sourceAt, isPrivate, addonHosts, markOf, plain };
});
