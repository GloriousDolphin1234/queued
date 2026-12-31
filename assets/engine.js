/* Queued engine: every rule about how a build becomes Stremio v3 JSON lives here.
 * Pure functions, no DOM, no network. Loaded as a classic script (window.QueuedEngine)
 * and by Node tests (require). worker/worker.js carries its own copy of the compile
 * rules because it must stay a single file; tests/parity.test.mjs keeps the two equal. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./vendor/lz-string.min.js'));
  else root.QueuedEngine = factory(root.LZString);
})(typeof self !== 'undefined' ? self : this, function (LZString) {
  'use strict';

  const TT = /^tt\d{7,10}$/;
  const TYPES = ['movie', 'series'];
  const MAX_SOURCES = 45; // Cloudflare's free plan allows 50 subrequests per request.
  const METAHUB = 'https://images.metahub.space';

  // ---- State: the compact object that travels in a URL ----
  // { v:1, n:name, d:0|1 dedupe, r:minRating, y:[from,to], k:rpdbKey, rows:[Row] }
  // Row { i:id, n:name, t:'movie'|'series', s:[catalogId], m:[[tt, name, year, 'm'|'s', rating]] }

  const cleanRow = (r) => {
    const row = { i: slug(r.i || r.n), n: String(r.n || 'Untitled row').slice(0, 80), t: r.t === 'series' ? 'series' : 'movie', s: (r.s || []).filter((x) => /^[a-z0-9-]+$/.test(x)) };
    const m = (r.m || []).filter((x) => Array.isArray(x) && TT.test(x[0]));
    if (m.length) row.m = m.map((x) => [x[0], String(x[1] || ''), x[2] || 0, x[3] === 's' ? 's' : 'm', x[4] || 0]);
    return row;
  };

  function cleanState(s) {
    const out = { v: 1, n: String((s && s.n) || 'My build').slice(0, 60), rows: ((s && s.rows) || []).map(cleanRow) };
    if (s.d) out.d = 1;
    if (+s.r > 0) out.r = +s.r;
    if (Array.isArray(s.y) && (s.y[0] || s.y[1])) out.y = [+s.y[0] || 0, +s.y[1] || 9999];
    if (s.k && /^[\w-]+$/.test(s.k)) out.k = s.k;
    const used = new Set();
    out.rows.forEach((r) => { let id = r.i, n = 2; while (used.has(id)) id = `${r.i}-${n++}`; used.add(r.i = id); });
    return out;
  }

  const encodeState = (s) => LZString.compressToEncodedURIComponent(JSON.stringify(cleanState(s)));
  function decodeState(str) {
    const json = LZString.decompressFromEncodedURIComponent(str);
    if (!json) throw new Error('This link is damaged: the build inside it cannot be read.');
    const s = JSON.parse(json);
    if (!s || s.v !== 1 || !Array.isArray(s.rows)) throw new Error('This link was made by a different version of Queued.');
    return cleanState(s);
  }

  // ---- Helpers ----
  function slug(s) {
    return String(s || 'row').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'row';
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
  const yearOf = (m) => +(/\d{4}/.exec(String(m.releaseInfo || '')) || [0])[0];
  const posterFor = (id) => `${METAHUB}/poster/medium/${id}/img`;
  const backgroundFor = (id) => `${METAHUB}/background/medium/${id}/img`;
  const rpdbPoster = (key, id) => `https://api.ratingposterdb.com/${key}/imdb/poster-default/${id}.jpg`;

  function inlineMeta([id, name, year, t, rating]) {
    const m = { id, type: t === 's' ? 'series' : 'movie', name: name || id, poster: posterFor(id), background: backgroundFor(id) };
    if (year) m.releaseInfo = String(year);
    if (rating) m.imdbRating = String(rating);
    return m;
  }
  const toInline = (m) => [m.id, m.name, yearOf(m), m.type === 'series' ? 's' : 'm', +m.imdbRating || 0];

  // ---- Compile: state + { catalogId: metas[] } -> rows of metas ----
  // A title without a rating (or year) fails an active rating (or year) filter.
  function compile(state, sources) {
    const s = cleanState(state), seenAll = new Set();
    return s.rows.map((row) => {
      const seen = s.d ? seenAll : new Set(), metas = [];
      for (const m of [...row.s.flatMap((id) => sources[id] || []), ...(row.m || []).map(inlineMeta)]) {
        if (seen.has(m.id)) continue;
        if (s.r && !(+m.imdbRating >= s.r)) continue;
        if (s.y) { const y = yearOf(m); if (!y || y < s.y[0] || y > s.y[1]) continue; }
        seen.add(m.id);
        metas.push(s.k ? { ...m, poster: rpdbPoster(s.k, m.id) } : m);
      }
      return { id: row.i, type: row.t, name: row.n, metas };
    });
  }

  function manifest(state, addon, extra) {
    const s = cleanState(state);
    return {
      id: `${addon.id}.${hash(JSON.stringify(s))}`, version: addon.version || '1.0.0',
      name: `${addon.name}: ${s.n}`, description: `${s.rows.length} rows built with ${addon.name}.`,
      ...(addon.logo && /^https:/.test(addon.logo) ? { logo: addon.logo } : {}),
      resources: ['catalog'], types: [...new Set(s.rows.map((r) => r.t))], idPrefixes: ['tt'],
      catalogs: s.rows.map((r) => ({ type: r.t, id: r.i, name: r.n })),
      behaviorHints: { configurable: false, configurationRequired: false }, ...extra,
    };
  }

  // ---- Fusion widgets v1 ----
  // opts: { manifestUrl, layout:'rows'|'collection', aspect:'poster'|'wide'|'square', covers:{rowId:url}, title }
  function fusionExport(state, opts) {
    const s = cleanState(state), url = opts.manifestUrl, aspect = opts.aspect || 'poster';
    const source = (r) => ({ kind: 'addonCatalog', payload: { addonId: url, catalogId: `${r.t}::${r.i}`, type: r.t } });
    const widgets = opts.layout === 'collection'
      ? [{ id: `collection.${slug(s.n)}`, type: 'collection.row', title: opts.title || s.n, hideTitle: false,
          dataSource: { kind: 'collection', payload: { items: s.rows.map((r) => ({ id: r.i, title: r.n, hideTitle: !!(opts.covers || {})[r.i], imageAspect: aspect, imageURL: (opts.covers || {})[r.i] || '', dataSources: [source(r)] })) } } }]
      : s.rows.map((r) => ({ id: `catalog.${r.i}`, type: 'row.classic', title: r.n, hideTitle: false, limit: 20, cacheTTL: 3600,
          presentation: { aspectRatio: aspect, cardStyle: 'medium', badges: { providers: false, ratings: true } }, dataSource: source(r) }));
    return { exportType: 'fusionWidgets', exportVersion: 1, requiredAddons: [url], widgets };
  }

  // ---- Validation. Each finding: { level:'error'|'warn'|'ok', text } ----
  const E = (text) => ({ level: 'error', text }), W = (text) => ({ level: 'warn', text });
  const isStr = (x) => typeof x === 'string' && x.length > 0;

  function validateManifest(m) {
    const f = [];
    if (!m || typeof m !== 'object') return [E('The manifest is not a JSON object.')];
    for (const k of ['id', 'name', 'description']) if (!isStr(m[k])) f.push(E(`Manifest needs a text "${k}".`));
    if (!/^\d+\.\d+\.\d+/.test(m.version || '')) f.push(E('Manifest version must look like 1.0.0.'));
    for (const k of ['resources', 'types', 'catalogs']) if (!Array.isArray(m[k])) f.push(E(`Manifest "${k}" must be a list.`));
    if (Array.isArray(m.resources) && !m.resources.some((r) => (r.name || r) === 'catalog')) f.push(E('Manifest does not offer catalogs.'));
    const seen = new Set();
    (Array.isArray(m.catalogs) ? m.catalogs : []).forEach((c, i) => {
      if (!isStr(c.id) || !isStr(c.type) || !isStr(c.name)) f.push(E(`Row ${i + 1} needs an id, a type and a name.`));
      const key = `${c.type}/${c.id}`;
      if (seen.has(key)) f.push(E(`Two rows share the address ${key}.`));
      seen.add(key);
      if (Array.isArray(m.types) && !m.types.includes(c.type)) f.push(E(`Row "${c.name}" uses type "${c.type}", which the manifest does not list.`));
    });
    if (Array.isArray(m.catalogs) && !m.catalogs.length) f.push(W('This build has no rows yet.'));
    return f;
  }

  // strict: also require the full set of fields the static pool promises.
  function validateMetas(metas, strict) {
    const f = [], seen = new Set();
    if (!Array.isArray(metas)) return [E('"metas" must be a list.')];
    metas.forEach((m, i) => {
      const at = `Title ${i + 1} (${(m && (m.name || m.id)) || 'unnamed'})`;
      if (!m || !TT.test(m.id || '')) f.push(E(`${at}: id must be an IMDb tt id.`));
      if (!m || !TYPES.includes(m.type)) f.push(E(`${at}: type must be movie or series.`));
      if (!m || !isStr(m.name)) f.push(E(`${at}: name is missing.`));
      if (!m || !/^https:\/\//.test(m.poster || '')) f.push(E(`${at}: poster must be an https address.`));
      if (m && seen.has(m.id)) f.push(E(`${at}: listed twice.`));
      if (m) seen.add(m.id);
      if (strict && m) {
        for (const k of ['background', 'releaseInfo', 'description']) if (!isStr(m[k])) f.push(E(`${at}: "${k}" is missing.`));
        if (!isStr(m.imdbRating) || !(+m.imdbRating > 0 && +m.imdbRating <= 10)) f.push(E(`${at}: "imdbRating" must be text such as "8.1".`));
        for (const k of ['genres', 'cast', 'director']) if (!Array.isArray(m[k]) || !m[k].every(isStr)) f.push(E(`${at}: "${k}" must be a list of names.`));
      }
    });
    return f;
  }

  // Health of a whole build. url is the manifest address, when there is one.
  function health(state, compiled, addon, url) {
    const s = cleanState(state), f = [...validateManifest(manifest(s, addon))];
    compiled.forEach((r) => {
      if (!r.metas.length) f.push(W(`"${r.name}" is empty after your filters.`));
      if (r.metas.some((m) => m.type !== r.type)) f.push(W(`"${r.name}" mixes movies and series. Stremio shows it; Fusion may hide the ${r.type === 'movie' ? 'series' : 'movies'}.`));
      validateMetas(r.metas).filter((x) => x.level === 'error').slice(0, 3).forEach((x) => f.push(E(`${r.name}: ${x.text}`)));
    });
    const n = new Set(s.rows.flatMap((r) => r.s)).size;
    if (n > MAX_SOURCES) f.push(E(`This build reads ${n} source rows. The free Worker can read ${MAX_SOURCES} per request.`));
    if (url) {
      if (!/^https:\/\//.test(url)) f.push(E('AIOStreams needs an https address.'));
      if (!/\/manifest\.json$/.test(url.split(/[?#]/)[0])) f.push(E('The address must end in /manifest.json.'));
      if (url.length > 8000) f.push(W(`The link is ${url.length} characters long. Some apps cut long links; publish to GitHub instead.`));
      if (/gist\.github/.test(url)) f.push(E('A Gist cannot serve rows: Gists have no folders, and Stremio reads /catalog/… addresses.'));
    }
    return f.length ? f : [{ level: 'ok', text: 'Everything checks out.' }];
  }

  const installUrl = (url) => url.replace(/^https?:\/\//, 'stremio://');

  return { TT, MAX_SOURCES, cleanState, encodeState, decodeState, compile, manifest, fusionExport, validateManifest, validateMetas, health, slug, hash, yearOf, posterFor, backgroundFor, rpdbPoster, inlineMeta, toInline, installUrl };
});
