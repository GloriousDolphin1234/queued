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
  // Row { i:id, n:name, t:'movie'|'series', s:[catalogId or rule], m:[[tt, name, year, 'm'|'s', rating]], a:'wide'|'square' shape of its own cards (posters when absent), x:1 when its sources take turns (one after the other when absent), g:tile group, o:1 when switched off }
  // A switched-off row keeps its settings but is left out of previews, addons and every export.
  // gs: { groupName: 'poster'|'square' } tile shape per group; wide when absent.
  // Rows sharing a `g` appear as cover tiles under one heading (Genres: Action, Comedy...) in Nuvio, AIOStreams' own
  // app, Jellyfin apps (see tilesManifest) and the preview. Stremio has no tiles, so groups are left out of addon links (see withoutLayout).

  // A source is a library row, or a rule that picks its own titles from the daily pool: ~movie.g-thriller.c-kr (assets/rules.js).
  const SOURCE = /^(?:[a-z0-9-]+|~(?:movie|series)(?:\.[a-z]{1,2}-[a-z0-9-]+)*)$/;
  const list = (x) => (Array.isArray(x) ? x : []);
  const PICTURE = /^(?:https:\/\/[^\s"'<>\\]{4,500}|\/covers(?:-community)?\/[a-z0-9-]+\/[\w.-]{1,90})$/i; // a cover: a public link, or a picture of this site
  const cleanRow = (r) => {
    r = r || {};
    const row = { i: slug(r.i || r.n), n: String(r.n || 'Untitled row').slice(0, 80), t: r.t === 'series' ? 'series' : 'movie', s: list(r.s).filter((x) => SOURCE.test(x)) };
    const m = list(r.m).filter((x) => Array.isArray(x) && TT.test(x[0]));
    if (m.length) row.m = m.map((x) => [x[0], String(x[1] || ''), x[2] || 0, x[3] === 's' ? 's' : 'm', x[4] || 0]);
    if (r.o) row.o = 1;
    if (r.a === 'wide' || r.a === 'square') row.a = r.a;
    if (r.x && row.s.length + (row.m ? 1 : 0) > 1) row.x = 1;
    if (r.g) row.g = String(r.g).trim().slice(0, 40);
    if (row.g && typeof r.c === 'string' && PICTURE.test(r.c)) row.c = r.c;
    return row;
  };

  function cleanState(s) {
    const out = { v: 1, n: String((s && s.n) || 'My build').slice(0, 60), rows: list(s && s.rows).map(cleanRow) };
    s = s || {};
    if (s.d) out.d = 1;
    if (+s.r > 0) out.r = +s.r;
    if (Array.isArray(s.y) && (s.y[0] || s.y[1])) out.y = [+s.y[0] || 0, +s.y[1] || 9999];
    if (s.k && /^[\w-]+$/.test(s.k)) out.k = s.k;
    const used = new Set();
    out.rows.forEach((r) => { const stem = r.i.slice(0, 44).replace(/-+$/, ''); let id = r.i, n = 2; while (used.has(id)) id = `${stem}-${n++}`; used.add(r.i = id); });
    out.rows.forEach((r) => { const a = r.g && s.gs && Object.hasOwn(s.gs, r.g) && s.gs[r.g]; if (a === 'poster' || a === 'square') (out.gs = out.gs || {})[r.g] = a; });
    return out;
  }

  function active(state) {
    const s = cleanState(state);
    s.rows = s.rows.filter((r) => !r.o);
    return s;
  }

  // The build as an addon sees it: rows that are on, no tile groups. Use this for Worker links.
  function withoutLayout(state) {
    const s = active(state);
    delete s.gs;
    s.rows.forEach((r) => { delete r.g; delete r.c; });
    return s;
  }

  // Home screen order: [{ kind:'row', row }, { kind:'tiles', title, aspect:'wide'|'poster'|'square', rows }]
  function layout(state) {
    const s = active(state), groups = new Map(), out = [];
    for (const row of s.rows) {
      if (!row.g) { out.push({ kind: 'row', row }); continue; }
      if (!groups.has(row.g)) { const g = { kind: 'tiles', title: row.g, aspect: (s.gs || {})[row.g] || 'wide', rows: [] }; groups.set(row.g, g); out.push(g); }
      groups.get(row.g).rows.push(row);
    }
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
    return String(s || 'row').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 48).replace(/-+$/, '') || 'row';
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
  // Builds at a fixed address keep a fixed addon id, so apps see an edit as the same addon. where: 'g'+gistId or 'p'+owner/repo/dir.
  const fixedId = (addon, where) => `${addon.id}.${where[0]}${hash(where.slice(1))}`;
  const yearOf = (m) => +(/\d{4}/.exec(String(m.releaseInfo || '')) || [0])[0];
  const posterFor = (id) => `${METAHUB}/poster/medium/${id}/img`;
  const backgroundFor = (id) => `${METAHUB}/background/medium/${id}/img`;
  const rpdbPoster = (key, id) => `https://api.ratingposterdb.com/${key}/imdb/poster-default/${id}.jpg`;

  // A row's own card shape travels inside its titles: posterShape is part of the Stremio protocol. Wide cards show the backdrop.
  const shaped = (m, a) => (a === 'wide' ? { ...m, ...(m.background ? { poster: m.background } : {}), posterShape: 'landscape' } : a === 'square' ? { ...m, posterShape: 'square' } : m);

  function inlineMeta([id, name, year, t, rating]) {
    const m = { id, type: t === 's' ? 'series' : 'movie', name: name || id, poster: posterFor(id), background: backgroundFor(id) };
    if (year) m.releaseInfo = String(year);
    if (rating) m.imdbRating = String(rating);
    return m;
  }
  const toInline = (m) => [m.id, m.name, yearOf(m), m.type === 'series' ? 's' : 'm', +m.imdbRating || 0];

  // ---- Compile: state + { catalogId: metas[] } -> rows of metas ----
  // A title without a year fails an active year filter. One without a rating passes the rating filter: nothing is known
  // against it. With dedupe on, a row that would lose more than half its titles to earlier rows keeps them all, so a row
  // is never emptied by its twin.
  // The titles of a merged row: one source after the other, or taking turns (first of each, second of each...).
  const joined = (parts, turns) => (turns ? Array.from({ length: Math.max(0, ...parts.map((p) => p.length)) }, (_, i) => parts.filter((p) => i < p.length).map((p) => p[i])) : parts).flat();
  function compile(state, sources) {
    const s = active(state), seenAll = new Set();
    return s.rows.map((row) => {
      const seen = new Set(), all = [];
      for (const m of joined([...row.s.map((id) => (Object.hasOwn(sources, id) ? sources[id] : null) || []), (row.m || []).map(inlineMeta)], row.x)) {
        if (seen.has(m.id)) continue;
        if (s.r && +m.imdbRating < s.r) continue;
        if (s.y) { const y = yearOf(m); if (!y || y < s.y[0] || y > s.y[1]) continue; }
        seen.add(m.id);
        all.push(shaped(s.k ? { ...m, poster: rpdbPoster(s.k, m.id) } : m, row.a));
      }
      const fresh = s.d ? all.filter((m) => !seenAll.has(m.id)) : all, metas = fresh.length * 2 >= all.length ? fresh : all;
      metas.forEach((m) => seenAll.add(m.id));
      return { id: row.i, type: row.t, name: row.n, ...(row.a ? { shape: row.a } : {}), metas };
    });
  }

  // configurable: true adds a Configure button in Stremio, which opens <base>/configure. The Worker and the Pages
  // site answer it. Files published to raw.githubusercontent.com cannot, so pass { behaviorHints: { configurable: false } }.
  // endless: (source id) => true for sources the Worker can page through. Files on a static site hold one page, so they leave it out.
  const catalogOf = (r, endless) => ({ type: r.t, id: r.i, name: r.n, ...(endless && r.s.some(endless) ? { extra: [{ name: 'skip' }] } : {}) });
  function manifest(state, addon, extra, endless) {
    const s = withoutLayout(state);
    return {
      id: `${addon.id}.${hash(JSON.stringify(s))}`, version: addon.version || '1.0.0',
      name: `${addon.name}: ${s.n}`, description: `${s.rows.length} rows built with ${addon.name}.`,
      ...(addon.logo && /^https:/.test(addon.logo) ? { logo: addon.logo } : {}),
      resources: ['catalog'], types: [...new Set(s.rows.map((r) => r.t))], idPrefixes: ['tt'],
      catalogs: s.rows.map((r) => catalogOf(r, endless)),
      behaviorHints: { configurable: true, configurationRequired: false }, ...extra,
    };
  }

  // ---- Tiles for media servers: AIOStreams' own app, and through it every Jellyfin app (Odin, Infuse, Swiftfin...) ----
  // AIOStreams reads a meta with a `collection` block as a collection with cover art. Each tile group becomes a catalog
  // of such metas, at <address>/tiles/. Stremio and Nuvio would show them as films that do not play, so never give them this address.
  const SHAPES = { wide: 'landscape', poster: 'poster', square: 'square' };
  const tilesId = (title) => `tiles-${slug(title)}-${hash(title)}`;
  // A row that is one untouched library row uses the picture this site ships; any other gets one of six plain ones without words.
  // c: the cover the person chose, when it has a public address.
  function tileCover(row, aspect, index, site) {
    if (row.c && (site || row.c[0] !== '/')) return row.c[0] === '/' ? site + row.c : row.c;
    const c = site && row.s.length === 1 && !row.m && index && list(index.catalogs).find((x) => x && x.id === row.s[0] && x.cover);
    return site ? `${site}/covers/${aspect}/${c ? c.id : `plain-${(parseInt(hash(row.i), 36) % 6) + 1}`}.jpg` : row.m ? posterFor(row.m[0][0]) : '';
  }
  const tileMeta = (row, aspect, cover, items) => ({ id: `queued.${row.i}`, type: 'movie', name: row.n, ...(cover ? { poster: cover } : {}), posterShape: SHAPES[aspect], collection: items ? { items } : {} });
  function tilesManifest(state, addon, extra) {
    const m = manifest(state, addon), parts = layout(state);
    return { ...m, id: `${m.id}.tiles`, resources: ['catalog', { name: 'meta', types: ['movie'], idPrefixes: ['queued.'] }], types: [...new Set([...m.types, 'movie'])], idPrefixes: ['tt', 'queued.'],
      catalogs: parts.map((p) => (p.kind === 'tiles' ? { type: 'movie', id: tilesId(p.title), name: p.title } : { type: p.row.t, id: p.row.i, name: p.row.n })), ...extra };
  }
  // Every file of the tiles address. opts: { covers:{rowId:url}, index, site, manifest: overrides }
  function tilesFiles(state, sources, addon, opts) {
    const o = opts || {}, metas = new Map(compile(state, sources).map((r) => [r.id, r.metas]));
    const files = [{ path: 'tiles/manifest.json', body: tilesManifest(state, addon, o.manifest) }];
    for (const p of layout(state)) {
      if (p.kind === 'row') { files.push({ path: `tiles/catalog/${p.row.t}/${p.row.i}.json`, body: { metas: metas.get(p.row.i) } }); continue; }
      const cover = (r) => (o.covers && o.covers[r.i]) || tileCover(r, p.aspect, o.index, o.site);
      files.push({ path: `tiles/catalog/movie/${tilesId(p.title)}.json`, body: { metas: p.rows.map((r) => tileMeta(r, p.aspect, cover(r))) } });
      for (const r of p.rows) files.push({ path: `tiles/meta/movie/queued.${r.i}.json`, body: { meta: tileMeta(r, p.aspect, cover(r), metas.get(r.i)) } });
    }
    return files;
  }

  // ---- Fusion widgets v1 ----
  // opts: { manifestUrl, layout:'rows'|'collection', aspect:'poster'|'wide'|'square', covers:{rowId:url}, title }
  // Tile groups always become collection rows. 'collection' also gathers the remaining rows into one.
  function fusionExport(state, opts) {
    const s = active(state), url = opts.manifestUrl, aspect = opts.aspect || 'poster', covers = opts.covers || {};
    const source = (r) => ({ kind: 'addonCatalog', payload: { addonId: url, catalogId: `${r.t}::${r.i}`, type: r.t } });
    const tiles = (title, shape, rows) => ({ id: `collection.${slug(title)}-${hash(title)}`, type: 'collection.row', title, hideTitle: false,
      dataSource: { kind: 'collection', payload: { items: rows.map((r) => ({ id: r.i, title: r.n, hideTitle: false, imageAspect: shape, imageURL: covers[r.i] || '', dataSources: [source(r)] })) } } });
    let parts = layout(s);
    if (opts.layout === 'collection') {
      const loose = parts.filter((p) => p.kind === 'row').map((p) => p.row);
      parts = [...parts.filter((p) => p.kind === 'tiles'), ...(loose.length ? [{ kind: 'tiles', title: opts.title || s.n, aspect, rows: loose }] : [])];
    }
    const widgets = parts.map((p) => p.kind === 'tiles' ? tiles(p.title, p.aspect, p.rows)
      : { id: `catalog.${p.row.i}`, type: 'row.classic', title: p.row.n, hideTitle: false, limit: 20, cacheTTL: 3600,
          presentation: { aspectRatio: p.row.a || aspect, cardStyle: 'medium', badges: { providers: false, ratings: true } }, dataSource: source(p.row) });
    return { exportType: 'fusionWidgets', exportVersion: 1, requiredAddons: [url], widgets };
  }

  // opts: { manifestUrl, covers, addonId } addonId only when the live manifest has a fixed id (Gist or published builds).
  // ---- Nuvio collections: a bare list, one per tile group. Loose rows need no entry: Nuvio shows them as rows. ----
  function nuvioExport(state, addon, opts) {
    const s = active(state), m = manifest(s, addon), covers = opts.covers || {};
    const base = opts.manifestUrl.replace(/\/manifest\.json$/, '');
    return layout(s).filter((p) => p.kind === 'tiles').map((p) => ({
      id: `queued-${slug(p.title)}-${hash(p.title)}`, title: p.title, backdropImageUrl: null, pinToTop: false, focusGlowEnabled: true, viewMode: 'TABBED_GRID', showAllTab: true,
      folders: p.rows.map((r) => {
        const src = { addonId: opts.addonId || m.id, addonBaseUrl: base, addonName: m.name, type: r.t, catalogId: r.i, catalogName: r.n, title: r.n, genre: null };
        return { id: r.i, title: r.n, coverImageUrl: covers[r.i] || null, focusGifUrl: null, focusGifEnabled: true, coverEmoji: null,
          tileShape: { wide: 'LANDSCAPE', poster: 'POSTER', square: 'SQUARE' }[p.aspect], hideTitle: false,
          sources: [{ provider: 'addon', ...src }], catalogSources: [src], heroBackdropUrl: null, heroVideoUrl: null, titleLogoUrl: null };
      }),
    }));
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

  // strict: also require the full set of fields the static pool promises. The rating may be absent: it comes
  // from TMDB, once the owner has added a key.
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
        if (m.imdbRating !== undefined && (!isStr(m.imdbRating) || !(+m.imdbRating > 0 && +m.imdbRating <= 10))) f.push(E(`${at}: "imdbRating" must be text such as "8.1".`));
        for (const k of ['genres', 'cast', 'director']) if (!Array.isArray(m[k]) || !m[k].every(isStr)) f.push(E(`${at}: "${k}" must be a list of names.`));
      }
    });
    return f;
  }

  // Health of a whole build. url is the manifest address, when there is one.
  function health(state, compiled, addon, url) {
    const s = active(state), f = [...validateManifest(manifest(s, addon))];
    compiled.forEach((r) => {
      if (!r.metas.length) f.push(W(`"${r.name}" is empty after your filters.`));
      if (r.metas.some((m) => m.type !== r.type)) f.push(W(`"${r.name}" mixes movies and series. Stremio shows it; some apps may hide the ${r.type === 'movie' ? 'series' : 'movies'}.`));
      validateMetas(r.metas).filter((x) => x.level === 'error').slice(0, 3).forEach((x) => f.push(E(`${r.name}: ${x.text}`)));
    });
    // With dedupe on, the Worker reads every earlier row's sources too; otherwise only one row's.
    const n = s.d ? new Set(s.rows.flatMap((r) => r.s)).size : Math.max(0, ...s.rows.map((r) => new Set(r.s).size));
    if (n > MAX_SOURCES) f.push(E(`One request would read ${n} library rows. The free Worker can read ${MAX_SOURCES}.`));
    else if (n > 25) f.push(W(`One request would read ${n} library rows, which can be slow on the free Worker. Under 25 is safer.`));
    if (url) {
      if (!/^https:\/\//.test(url)) f.push(E('AIOStreams needs an https address.'));
      if (!/\/manifest\.json$/.test(url.split(/[?#]/)[0])) f.push(E('The address must end in /manifest.json.'));
      if (url.length > 8000) f.push(W(`The link is ${url.length} characters long. Some apps cut long links; publish to GitHub instead.`));
      if (/gist\.github/.test(url)) f.push(E('A Gist cannot serve rows: Gists have no folders, and Stremio reads /catalog/… addresses.'));
    }
    return f.length ? f : [{ level: 'ok', text: 'Everything checks out.' }];
  }

  const installUrl = (url) => url.replace(/^https?:\/\//, 'stremio://');

  return { TT, SOURCE, MAX_SOURCES, cleanState, active, encodeState, decodeState, withoutLayout, layout, compile, manifest, tileCover, tilesManifest, tilesFiles, fusionExport, nuvioExport, validateManifest, validateMetas, health, slug, hash, fixedId, yearOf, posterFor, backgroundFor, rpdbPoster, inlineMeta, toInline, installUrl };
});
