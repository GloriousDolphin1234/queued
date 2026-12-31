/* Queued setups: open a setup file somebody already uses (Fusion widgets, an AIOMetadata layout, Nuvio collections or an
 * AIOMetadata catalog list), let them change only the look, and write a complete file that AIOMetadata's collection builder
 * imports. Every entry and tile keeps its untouched original in raw, so sources and embedded catalog definitions survive.
 * rulesFor() says what a tile shows as Queued rules, for a preview. A file is untrusted: names are plain text (never HTML) and
 * pictures are https only. No DOM, no network. Classic script (window.QueuedSetups) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./rules.js'));
  else root.QueuedSetups = factory(() => root.QueuedRules);
})(typeof self !== 'undefined' ? self : globalThis, function (rulesOf) {
  'use strict';

  const MAX_CHARS = 20e6, MAX_ENTRIES = 1000, MAX_TILES = 20000, MAX_NEST = 8, MAX_DEPTH = 100, MAX_RULES = 8, MAX_NAME = 300, MAX_URL = 4000;
  const KEY = 'aiometadata', LAYOUT = 'aiometadataCollections', ADDON = 'aio-metadata';
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), obj = (x) => (isObj(x) ? x : {}), list = (x) => (Array.isArray(x) ? x : []);
  const str = (x) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim() : ''), low = (x) => str(x).toLowerCase();
  const label = (x) => str(x).replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, MAX_NAME).trim();
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const SHAPE = { wide: 'LANDSCAPE', poster: 'POSTER', square: 'SQUARE' };
  const shapeOf = (x) => ({ wide: 'wide', landscape: 'wide', square: 'square' }[low(x)] || 'poster');
  function https(x) {
    const s = str(x); if (!/^https:\/\//i.test(s) || s.length > MAX_URL) return '';
    try { const u = new URL(s); return u.username || u.password ? '' : /[\s"'<>\\`]/.test(s) ? u.href.replace(/'/g, '%27') : s; } catch { return ''; }
  }
  // The same content always gets the same short id (FNV-1a over JSON with sorted keys), so a file read twice matches itself.
  const sorted = (x) => (Array.isArray(x) ? `[${x.map(sorted)}]` : isObj(x) ? `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${sorted(x[k])}`)}}` : JSON.stringify(x) || 'null');
  const hash = (x) => { let h = 0x811c9dc5; for (const s = sorted(x), n = { i: 0 }; n.i < s.length; n.i++) h = Math.imul(h ^ s.charCodeAt(n.i), 0x01000193) >>> 0; return h.toString(36); };

  // ---- Finding the JSON in a text ----
  // Where the document starting at i ends, or -1 when it never closes. Brackets inside strings do not count.
  function endOf(text, i) {
    const token = /["{}[\]]/g, inside = /["\\]/g; token.lastIndex = i;
    for (let depth = 0, m; (m = token.exec(text));) {
      if (m[0] === '"') {
        inside.lastIndex = token.lastIndex; let q;
        while ((q = inside.exec(text)) && q[0] === '\\') inside.lastIndex++;
        if (!q) return -1;
        token.lastIndex = inside.lastIndex;
      } else if (m[0] === '{' || m[0] === '[') { if (++depth > MAX_DEPTH) return -1; } else if (!--depth) return token.lastIndex;
    }
    return -1;
  }
  // -> { docs: [{ value, before }], broken }. before is the text in front of a document, which may name it.
  function split(text) {
    const start = /[{[](?=\s*["{}[\]\d])/g, docs = [], safe = /__proto__|\\u/i.test(text) ? (k, v) => (k === '__proto__' ? undefined : v) : undefined;
    let from = 0, broken = 0;
    for (let m; broken < 100 && (m = start.exec(text));) {
      const end = endOf(text, m.index); let value;
      if (end > 0) try { value = JSON.parse(text.slice(m.index, end), safe); } catch { /* not JSON: look further on */ }
      if (value) { docs.push({ value, before: text.slice(from, m.index) }); from = start.lastIndex = end; continue; }
      broken++; // go on after it, or at the next bracket that opens a line: never inside a damaged document
      const next = /\n[{[]/g; next.lastIndex = m.index; const line = next.exec(text), at = Math.min(end > 0 ? end : Infinity, line ? line.index + 1 : Infinity);
      if (at === Infinity) break;
      start.lastIndex = at;
    }
    return { docs, broken };
  }

  // ---- One view on the three ways to write a tile, an entry and a source ----
  const FUSION = ['dataSources', 'dataSource', 'imageAspect', 'imageURL', 'backgroundImageURL', 'layout'];
  const tileKind = (raw) => (FUSION.some((k) => k in raw) ? 'fusion' : 'tileShape' in raw || 'catalogSources' in raw || list(raw.sources).some((s) => isObj(s) && ('provider' in s || 'addonId' in s)) ? 'nuvio' : 'draft');
  const entryKind = (raw) => (raw.kind === 'collection' || raw.kind === 'classicRow' ? 'draft' : 'dataSource' in raw ? 'fusion' : 'folders' in raw ? 'nuvio' : 'draft');
  const rawSources = (raw) => (raw.kind === 'classicRow' ? [raw.source] : Array.isArray(raw.dataSources) ? raw.dataSources : isObj(raw.dataSource) ? [raw.dataSource] : list(raw.sources).length ? raw.sources : list(raw.catalogSources)).filter(isObj);
  const carrierOf = (s) => (isObj(s[KEY]) ? s[KEY] : isObj(s.payload) && isObj(s.payload[KEY]) ? s.payload[KEY] : null);
  const okDefinition = (c) => isObj(c) && !!str(c.id) && !!str(c.type) && !!str(c.source);
  // Any source -> the way AIOMetadata's builder keeps it, with its definition as it was. null when it names no catalog.
  function toSource(s, title, tile) {
    const carrier = carrierOf(s), more = carrier ? { [KEY]: carrier } : {};
    if (isObj(s.payload) || str(s.kind)) {
      if (str(s.kind) && s.kind !== 'addonCatalog') return { catalogId: `fusion:${str(s.kind)}.${hash(s)}`, type: 'all', name: label(obj(s.payload).listName || obj(s.payload).title || obj(s.payload).name) || str(s.kind).replace(/([a-z])([A-Z])/g, '$1 $2'), genre: null, native: s };
      const p = obj(s.payload), whole = str(p.catalogId), at = whole.indexOf('::'), type = (at > 0 && whole.slice(0, at).trim()) || str(p.type) || str(p.catalogType), rest = at < 0 ? whole : whole.slice(at + 2).trim(), g = rest.indexOf('/genre=');
      const catalogId = g < 0 ? rest : rest.slice(0, g).trim(); let genre = g < 0 ? '' : rest.slice(g + 7).trim();
      try { genre = decodeURIComponent(genre); } catch { /* keep it as written */ }
      if (!catalogId || !type) return null;
      const own = carrier && [carrier.catalog, ...list(carrier.requires)].find((c) => okDefinition(c) && str(c.id) === catalogId && low(c.type) === low(type));
      return { catalogId, type, name: (own && str(own.name) !== catalogId && str(own.name)) || title || catalogId, genre: str(p.genre) || genre || null, ...more };
    }
    if (isObj(s.native)) return s;
    const provider = low(s.provider);
    if (provider && provider !== 'addon') return { catalogId: `nuvio:${provider}.${low(s.tmdbSourceType) || 'list'}.${hash(s)}`, type: /^(tv|series|show)$/i.test(str(s.mediaType)) ? 'series' : 'movie', name: label(s.title) || provider.toUpperCase(), genre: null, native: s };
    const catalogId = str(s.catalogId || s.catalog_id), type = str(s.type || s.apiType);
    if (!catalogId || !type) return null;
    return tile === 'draft' ? s : { catalogId, type, name: label(s.catalogName || s.title || s.name) || title || catalogId, genre: str(s.genre) || null, ...more };
  }
  const sourceKey = (s) => (s.native ? sorted(s.native) : `${s.catalogId}:${low(s.type)}:${str(s.genre)}`);
  const from = new WeakMap(); // what a written source or tile was made of, for writeNuvio
  function sourcesOf(raw, title) {
    const seen = new Map(), kind = tileKind(raw);
    for (const one of rawSources(raw)) {
      const s = toSource(one, title, kind); if (!s) continue; from.set(s, one);
      const key = sourceKey(s), first = seen.get(key);
      if (!first) seen.set(key, s); else if (!first[KEY] && s[KEY]) { const both = { ...first, [KEY]: s[KEY] }; from.set(both, from.get(first)); seen.set(key, both); } // the same catalog twice: one is enough, its definition stays
    }
    return [...seen.values()];
  }
  const titleOf = (raw) => label(raw.title) || label(raw.name);

  // ---- Definitions: a file holds each catalog's filters once, on the first tile that uses it ----
  const definitionsIn = (sources) => sources.flatMap((s) => { const c = carrierOf(s); return c ? [c.catalog, ...list(c.requires)].filter(okDefinition) : []; });
  function finder(definitions) {
    const by = new Map(), add = (k, d) => by.has(k) || by.set(k, d);
    for (const d of definitions) { const id = str(d.id), type = low(d.type); add(`${id}\n${type}`, d); add(`${id}_${type}\n`, d); add(`${id}\n`, d); }
    return (id, type) => by.get(`${str(id)}\n${low(type)}`) || by.get(`${str(id)}\n`) || null; // a source may say another type than its catalog, or <id>_<type>
  }
  const partsOf = (d) => list(obj(d.metadata).mergedSources).filter(isObj);
  const allSources = (tiles) => tiles.flatMap((t) => [...rawSources(obj(t.raw)), ...allSources(list(t.tiles))]);
  // When the tile that held a definition is gone, the next tile that uses the catalog gets it.
  function restore(sources, definitions) {
    if (!list(definitions).length) return sources;
    const key = (d) => `${str(d.id)}\n${low(d.type)}`, held = definitionsIn(sources), find = finder([...held, ...definitions.filter(okDefinition)]), have = new Set(held.map(key));
    return sources.map((s) => {
      if (s.native) return s;
      const own = find(s.catalogId, s.type), missing = [], walk = (d) => { if (!d || missing.includes(d)) return; if (!have.has(key(d))) missing.push(d); if (missing.length < 500) partsOf(d).forEach((p) => { const part = find(p.catalogId, p.catalogType); if (part && part !== d && !have.has(key(part))) walk(part); }); };
      walk(own); if (!missing.length) return s;
      missing.forEach((d) => have.add(key(d)));
      const carrier = carrierOf(s) || { version: 1, catalog: own }, requires = [...list(carrier.requires), ...missing.filter((d) => d !== carrier.catalog)];
      const out = { ...s, [KEY]: { ...carrier, ...(requires.length ? { requires } : {}) } }; from.set(out, from.get(s)); return out;
    });
  }

  // ---- Reading ----
  function formatOf(v) {
    if (Array.isArray(v)) { const x = v.find(isObj); return !x ? '' : x.kind === 'collection' || x.kind === 'classicRow' ? 'aiometadata' : 'folders' in x ? 'nuvio' : 'dataSource' in x && 'type' in x ? 'fusion' : titleOf(x) && FUSION.some((k) => k in x) && !('type' in x) ? 'tiles' : ''; }
    return v.exportType === 'fusionWidgets' || Array.isArray(v.widgets) ? 'fusion' : Array.isArray(v.collections) ? 'nuvio' : Array.isArray(v.entries) ? 'aiometadata' : Array.isArray(v.catalogs) ? 'catalogs' : '';
  }
  const FORMATS = { fusion: 'Fusion widgets', aiometadata: 'AIOMetadata layout', nuvio: 'Nuvio collections', catalogs: 'AIOMetadata catalogs' };
  const PICTURES = ['coverImageUrl', 'focusGifUrl', 'heroBackdropUrl', 'heroVideoUrl', 'titleLogoUrl'];
  function readSetup(value, before, n) {
    const found = formatOf(value), format = found === 'tiles' ? 'fusion' : found, notes = [], count = { tiles: 0, plain: 0, nameless: 0, lost: 0 };
    const said = label(before.trim().split('\n').pop().replace(/[`#*:]+/g, ' ')), name = said.length > 2 && said.length <= 60 && /\p{L}/u.test(said) ? said : `${FORMATS[format]}${n ? ` ${n + 1}` : ''}`;
    if (found === 'catalogs') {
      const catalogs = value.catalogs.filter((c) => isObj(c) && str(c.id)), off = catalogs.filter((c) => c.enabled === false).length;
      if (catalogs.length > MAX_TILES) throw new Error('This file holds too many catalogs to open.');
      notes.push(`This is a list of ${plural(catalogs.length, 'catalog')}, not a home screen${off ? `. ${off === catalogs.length ? 'All of them are' : `${off} ${off === 1 ? 'is' : 'are'}`} turned off in it` : ''}.`);
      return { format, name, entries: [], notes, catalogs };
    }
    const bad = (x) => { if (str(x) && !https(x)) count.plain++; };
    const id = (raw, prefix) => { const s = str(raw.id); return (prefix && s.startsWith(prefix) ? s.slice(prefix.length) : s) || `queued-${hash(raw)}`; };
    const name2 = (raw) => titleOf(raw) || (count.nameless++, 'Untitled');
    function tile(raw, depth) {
      if (++count.tiles > MAX_TILES) throw new Error('This file holds too many tiles to open.');
      const picture = raw.imageURL || raw.backgroundImageURL || raw.coverImageUrl; bad(picture); PICTURES.slice(1).forEach((k) => bad(raw[k]));
      count.lost += rawSources(raw).filter((s) => !toSource(s, 'x', tileKind(raw))).length;
      const nested = list(raw.folders).filter(isObj); if (nested.length && depth >= MAX_NEST) throw new Error('This file has tiles inside tiles, too many levels deep.');
      return { id: id(raw), title: name2(raw), shape: shapeOf(raw.imageAspect || raw.layout || raw.tileShape || raw.shape), hideTitle: Boolean(raw.hideTitle), cover: https(picture), ...(nested.length ? { tiles: nested.map((x) => tile(x, depth + 1)) } : {}), raw };
    }
    function entry(raw) {
      const payload = obj(obj(raw.dataSource).payload), row = raw.kind === 'classicRow' || (entryKind(raw) === 'fusion' && (str(raw.type).startsWith('row.classic') || (!Array.isArray(payload.items) && obj(raw.dataSource).kind !== 'collection')));
      const tiles = row ? [] : (entryKind(raw) === 'fusion' ? list(payload.items) : list(raw.folders)).filter(isObj).map((x) => tile(x, 1)); bad(raw.backdropImageUrl);
      if (row) count.lost += rawSources(raw).filter((s) => !toSource(s, 'x', 'draft')).length;
      const ratio = row && obj(raw.presentation).aspectRatio;
      return { id: id(raw, row ? 'catalog.' : 'collection.'), kind: row ? 'row' : 'tiles', title: name2(raw), hideTitle: Boolean(raw.hideTitle), ...(ratio ? { shape: shapeOf(ratio) } : {}), tiles, raw };
    }
    const items = found === 'tiles' ? [{ id: `queued-${hash(value)}`, kind: 'collection', title: 'Imported collection', folders: value }] : (Array.isArray(value) ? value : value.widgets || value.collections || value.entries).filter(isObj);
    if (items.length > MAX_ENTRIES) throw new Error('This file holds too many rows to open.');
    const entries = items.map(entry), sources = entries.flatMap((e) => [...rawSources(e.kind === 'row' ? obj(e.raw) : {}), ...allSources(e.tiles)]), all = definitionsIn(sources), find = finder(all), uses = new Map();
    const use = (d) => d && uses.set(d, (uses.get(d) || 0) + 1);
    const plain = sources.map((s) => toSource(s, 'x', 'nuvio')).filter(Boolean); let without = 0;
    plain.forEach((s) => { if (s.native) return; const d = find(s.catalogId, s.type); if (d) use(d); else without++; });
    new Set(all).forEach((d) => partsOf(d).forEach((p) => use(find(p.catalogId, p.catalogType))));
    const own = plain.filter((s) => s.native).length, rows = entries.filter((e) => e.kind === 'row' && isObj(e.raw.presentation)).length;
    if (count.nameless) notes.push(`${plural(count.nameless, 'item')} had no name and ${count.nameless === 1 ? 'is' : 'are'} called Untitled.`);
    if (count.plain) notes.push(`${plural(count.plain, 'picture')} left out: only https addresses are used.`);
    if (count.lost) notes.push(`${plural(count.lost, 'source')} left out: no catalog is named there.`);
    if (without) notes.push(`${plural(without, 'source')} without filters in this file. ${without === 1 ? 'It works' : 'They work'} when your AIOMetadata already has the catalog.`);
    if (own) notes.push(`${plural(own, 'source')} loaded by the app itself, not by AIOMetadata. Kept as they are.`);
    if (rows) notes.push(`${plural(rows, 'row')} with Fusion settings for card size, badges and number of titles. AIOMetadata has no place for those.`);
    return { format, name, entries, notes, definitions: [...uses].filter(([, times]) => times > 1).map(([d]) => d) };
  }
  // -> { setups: [{ format, name, entries, notes, catalogs?, definitions? }] }. Keep the whole setup object for write().
  function read(text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('This file is empty.');
    if (text.length > MAX_CHARS) throw new Error('This file is too big. A setup file is at most 20 MB.');
    const { docs, broken } = split(text), known = docs.filter((d) => formatOf(d.value)), setups = known.map((d, i) => readSetup(d.value, d.before, i));
    if (!setups.length) throw new Error(docs.length ? 'This is not a setup Queued knows. Use an export from Fusion, Nuvio or AIOMetadata.' : broken ? 'This file is damaged or cut off. Export it again and use the whole file.' : 'There is no setup in this text. Use the exported file, or paste all of it.');
    if (broken) setups[0].notes.push('A part of this file is damaged and was skipped.');
    return { setups };
  }

  // ---- Writing ----
  const unique = (seen, id, make) => { const base = str(id) || `queued-${hash(make())}`; let s = base; for (let n = 2; seen.has(s); n++) s = `${base}-${n}`; seen.add(s); return s; };
  const cleanPictures = (x, keys) => { for (const k of keys) if (str(x[k])) x[k] = https(x[k]); return x; };
  const need = (setup) => { if (!isObj(setup) || !Array.isArray(setup.entries)) throw new Error('There is no setup to save.'); if (setup.format === 'catalogs' && !setup.entries.length) throw new Error('This file is a list of catalogs, not a home screen. There is nothing to restyle in it.'); };
  // The original, still in its own words, is under raw; look and order come from the entries and tiles themselves.
  function drafts(setup) {
    const ids = new Set(), tileIds = new Set(), every = [];
    const hold = (sources) => { const at = every.length; every.push(...sources); return () => every.slice(at, at + sources.length); };
    function tile(t, depth) {
      const raw = obj(t.raw), old = titleOf(raw) || label(t.title), nested = list(t.tiles).filter(isObj); if (depth > MAX_NEST) throw new Error('This setup has tiles inside tiles, too many levels deep.');
      const base = tileKind(raw) === 'draft' ? { ...raw } : { coverEmoji: str(raw.coverEmoji), focusGifUrl: str(raw.focusGifUrl), focusGifEnabled: raw.focusGifEnabled !== false, heroBackdropUrl: str(raw.heroBackdropUrl), heroVideoUrl: str(raw.heroVideoUrl), titleLogoUrl: str(raw.titleLogoUrl) };
      const sources = hold(sourcesOf(raw, old)), id = unique(tileIds, t.id, () => [t.title, raw]), folders = nested.map((x) => tile(x, depth + 1));
      const out = cleanPictures({ ...base, id, title: label(t.title) || old || 'Untitled', shape: SHAPE[t.shape] || 'POSTER', hideTitle: Boolean(t.hideTitle), coverImageUrl: https(t.cover) }, PICTURES);
      return () => { const { folders: _, ...rest } = out; const made = { ...rest, sources: sources(), ...(folders.length || 'folders' in out ? { folders: folders.map((f) => f()) } : {}) }; from.set(made, raw); return made; };
    }
    const later = setup.entries.filter(isObj).map((e) => {
      const raw = obj(e.raw), kind = entryKind(raw), id = unique(ids, e.id, () => [e.title, raw]), title = label(e.title) || titleOf(raw) || 'Untitled', hideTitle = Boolean(e.hideTitle);
      if (e.kind === 'row') { const source = hold(sourcesOf(raw, titleOf(raw)).slice(0, 1)); return () => ({ ...(kind === 'draft' ? raw : { numbered: raw.type === 'row.classic.numbered' }), kind: 'classicRow', id, title, hideTitle, source: source()[0] || null }); }
      const base = kind === 'draft' ? { ...raw } : { backdropImageUrl: str(raw.backdropImageUrl), pinToTop: Boolean(raw.pinToTop), focusGlowEnabled: raw.focusGlowEnabled !== false, viewMode: { ROWS: 'ROWS', FOLLOW_LAYOUT: 'FOLLOW_LAYOUT' }[str(raw.viewMode).toUpperCase()] || 'TABBED_GRID', showAllTab: raw.showAllTab !== false };
      const folders = list(e.tiles).filter(isObj).map((t) => tile(t, 1)); cleanPictures(base, ['backdropImageUrl']);
      return () => ({ ...base, kind: 'collection', id, title, hideTitle, folders: folders.map((f) => f()) });
    });
    every.splice(0, every.length, ...restore(every, setup.definitions));
    return later.map((f) => f());
  }
  // -> a layout file for AIOMetadata: Collections, Import. Ids stay the same, so Overwrite replaces like for like.
  function write(setup) { need(setup); return { exportType: LAYOUT, exportVersion: 1, entries: drafts(setup) }; }
  // -> an array for Nuvio's own import. Give an array as notes to hear, in plain words, what Nuvio cannot hold.
  function writeNuvio(setup, notes = []) {
    need(setup);
    const none = (x) => str(x) || null, lost = { rows: 0, nested: 0, sources: 0 }; let address = false;
    function source(s) {
      if (s.native) { if (str(s.native.provider)) return [s.native]; lost.sources++; return []; }
      const old = obj(from.get(s)), name = label(s.name) || s.catalogId, link = https(old.addonBaseUrl || obj(old.payload).addonId).replace(/\/manifest\.json$/, ''); if (link) address = true;
      return [{ ...('provider' in old || 'addonId' in old ? old : {}), provider: 'addon', addonId: str(old.addonId) || ADDON, addonBaseUrl: link || null, addonName: str(old.addonName) || (str(old.addonId) ? null : 'AIOMetadata'), type: low(s.type), catalogId: s.catalogId, catalogName: name, title: label(old.title) || name, genre: none(s.genre), ...(s[KEY] ? { [KEY]: s[KEY] } : {}) }];
    }
    const deep = (f) => [...list(f.sources), ...list(f.folders).flatMap(deep)];
    const out = drafts(setup).filter((e) => e.kind === 'collection' || !++lost.rows).map((e) => {
      const { kind: _, hideTitle: __, tags: ___, after: ____, ...rest } = e;
      return { ...rest, backdropImageUrl: none(e.backdropImageUrl), pinToTop: Boolean(e.pinToTop), focusGlowEnabled: e.focusGlowEnabled !== false, viewMode: e.viewMode || 'TABBED_GRID', showAllTab: e.showAllTab !== false, folders: e.folders.map((f) => {
        if (list(f.folders).length) lost.nested++;
        const sources = deep(f).flatMap(source), plain = sources.filter((s) => s.provider === 'addon').map(({ provider: _p, [KEY]: _d, ...s }) => s);
        return { ...(tileKind(obj(from.get(f))) === 'nuvio' ? from.get(f) : {}), id: f.id, title: f.title, coverImageUrl: none(f.coverImageUrl), focusGifUrl: none(f.focusGifUrl), focusGifEnabled: f.focusGifEnabled !== false, coverEmoji: none(f.coverEmoji), tileShape: f.shape, hideTitle: f.hideTitle, sources, catalogSources: plain, heroBackdropUrl: none(f.heroBackdropUrl), heroVideoUrl: none(f.heroVideoUrl), titleLogoUrl: none(f.titleLogoUrl) };
      }) };
    });
    if (lost.rows) notes.push(`${plural(lost.rows, 'row')} left out: Nuvio's file only holds tiles.`);
    if (lost.nested) notes.push(`${plural(lost.nested, 'tile')} had tiles inside. Nuvio shows all of that as one tile.`);
    if (lost.sources) notes.push(`${plural(lost.sources, 'source')} left out: only Fusion can load ${lost.sources === 1 ? 'it' : 'them'}.`);
    if (address) notes.push('This file holds the address of your own addon. Do not share it.');
    return out;
  }

  // Everything in a written file that an importer would refuse or drop, in plain words. Reads both kinds of output.
  function check(output) {
    const p = [], ids = new Set(), tileIds = new Set(), nuvio = Array.isArray(output), entries = nuvio ? output : obj(output).entries;
    if (!nuvio && (!isObj(output) || output.exportType !== LAYOUT || output.exportVersion !== 1)) p.push('This is not an AIOMetadata layout file.');
    if (!Array.isArray(entries)) return [...p, 'The file has no list of rows.'];
    if (!entries.length) p.push('There are no rows in this setup.');
    const once = (seen, id, where) => { if (!str(id) || typeof id !== 'string') p.push(`${where} has no id.`); else if (seen.has(id)) p.push(`${where} has the same id as another one.`); else seen.add(id); };
    const picture = (x, where) => { if (x != null && x !== '' && !https(x)) p.push(`${where} has a picture that is not an https address.`); };
    const source = (s, where) => {
      if (!isObj(s) || (nuvio && s.provider !== 'addon' ? !str(s.provider) : typeof s.catalogId !== 'string' || !str(s.catalogId) || typeof s.type !== 'string' || !str(s.type) || (nuvio && !str(s.addonId)))) return p.push(`${where} has a source without a catalog.`);
      if ('native' in s && !isObj(s.native)) p.push(`${where} has a source that cannot be read.`);
      if (KEY in s && (!isObj(s[KEY]) || ![s[KEY].catalog, ...list(s[KEY].requires)].every(okDefinition))) p.push(`${where} has a catalog definition that is not complete.`);
    };
    const tile = (t, where, depth) => {
      if (!isObj(t)) return p.push(`${where} has a tile that cannot be read.`);
      const at = `The tile ${str(t.title) || 'without a name'} in ${where}`; once(tileIds, t.id, at);
      if (!str(t.title)) p.push(`${at} needs a name.`);
      if (!Object.values(SHAPE).includes(nuvio ? t.tileShape : t.shape)) p.push(`${at} has an unknown shape.`);
      [...PICTURES].forEach((k) => picture(t[k], at));
      if (!Array.isArray(t.sources)) p.push(`${at} has no list of sources.`); else t.sources.forEach((s) => source(s, at));
      if (t.folders !== undefined && !Array.isArray(t.folders)) p.push(`${at} has tiles inside that cannot be read.`); else if (depth > MAX_NEST) p.push(`${at} is too many levels deep.`); else list(t.folders).forEach((x) => tile(x, str(t.title), depth + 1));
    };
    entries.forEach((e, i) => {
      if (!isObj(e)) return p.push(`Row ${i + 1} cannot be read.`);
      const where = str(e.title) || `row ${i + 1}`; once(ids, e.id, where); if (!str(e.title)) p.push(`Row ${i + 1} needs a name.`);
      if (!nuvio && e.kind === 'classicRow') return e.source ? source(e.source, where) : p.push(`${where} has no catalog.`);
      if (!nuvio && e.kind !== 'collection') return p.push(`${where} is of an unknown kind.`);
      picture(e.backdropImageUrl, where); if (!Array.isArray(e.folders)) p.push(`${where} has no list of tiles.`); else e.folders.forEach((t) => tile(t, where, 1));
    });
    return p;
  }

  // ---- What a catalog shows, as Queued rules ----
  const BY_NUMBER = (pairs) => new Map(pairs.split(' ').flatMap((x) => { const [slug, n] = x.split(':'); return n.split(',').map((i) => [i, slug]); }));
  const GENRE = BY_NUMBER('action:28,10759 adventure:12 animation:16 comedy:35 crime:80 documentary:99 drama:18 family:10751 kids:10762 fantasy:14 history:36 horror:27 music:10402 mystery:9648 reality:10764 romance:10749 sci-fi:878,10765 thriller:53 war:10752,10768 western:37');
  // TMDB's numbers for a service, with the ones it has for the same service with ads or inside another shop.
  const PROVIDER = BY_NUMBER('netflix:8,1796 netflix-kids:175 prime-video:9,119,613,2100 disney-plus:337 hbo-max:384,1899,1825 hulu:15 apple-tv:350,2243 paramount-plus:531,582,633,1770,1853,2303,2616 peacock:386,387,2553 crunchyroll:283,1968 shudder:99,204 mubi:11,201 criterion-channel:258 amc-plus:526,528 starz:43,1794,1855 mgm-plus:34,583,636 tubi:73 britbox:151,197,1852 curiosity-stream:190 magellan-tv:551 discovery-plus:520,584 bet-plus:343,1759 hidive:430,2390 hayu:223 sky-go:29 wow:30 canal-plus:381 crave:230 clarovideo:167 globoplay:307 jiohotstar:122,2336 sony-liv:237 zee5:232 nlziet:472 videoland:72 skyshowtime:1773 blutv:341');
  const STREAMING = BY_NUMBER('netflix:nfx netflix-kids:nfk hbo-max:hbm disney-plus:dnp prime-video:amp apple-tv:atp paramount-plus:pmp peacock:pcp hulu:hlu curiosity-stream:cts magellan-tv:mgl crunchyroll:cru hayu:hay clarovideo:clv globoplay:gop jiohotstar:hst sony-liv:slv zee5:zee nlziet:nlz videoland:vil skyshowtime:sst sky-go:sky wow:wow blutv:blv canal-plus:cpd crave:crv discovery-plus:dpe bet-plus:bet mubi:mub starz:sta criterion-channel:crc hidive:hid');
  const TWICE = { 10759: ['g-action', 'g-adventure'], 10765: ['g-sci-fi', 'g-fantasy'] }; // one number on TMDB, two genres here
  const LANGUAGE = BY_NUMBER('kr:ko jp:ja cn:zh,cn fr:fr de:de it:it dk:da se:sv no:no,nb fi:fi is:is nl:nl pl:pl ru:ru tr:tr th:th br:pt id:id il:he ir:fa ph:tl vn:vi');
  const ORIGINAL = { 's-netflix': 'u-netflix-originals', 's-hbo-max': 'u-hbo-originals', 's-prime-video': 'u-prime-video-originals', 's-apple-tv': 'u-apple-tv-originals', 's-hulu': 'u-hulu-originals', 's-disney-plus': 'u-disney' };
  const NOISE = new Set(['10763', '10764', '10766', '10767']); // news, reality, soap and talk: the title pool hardly has them
  const HARMLESS = /^(include_adult|include_video|include_null_first_air_dates|vote_count\.gte|region|with_release_type|with_type|with_status|with_watch_monetization_types|watch_region|page|language|timezone|sort_by|sfw|isAdult)$/;
  const words = new WeakMap();
  function vocabulary(head, R) { // slug set, and name -> slug per kind of tag
    if (words.has(head)) return words.get(head);
    const slugs = new Set(), names = new Map();
    for (const [, slug, name, , , other] of head.tags) { slugs.add(slug); for (const w of [name, ...String(other || '').split('|')]) { const k = `${slug[0]} ${R.plain(w)}`; if (w && !names.has(k)) names.set(k, slug); } }
    const v = { slugs, find: (name, letters) => { const w = R.plain(name || '').split(' ').filter(Boolean); for (let n = w.length; n; n--) for (const l of letters) { const slug = names.get(`${l} ${w.slice(0, n).join(' ')}`); if (slug && (n === w.length || l === 'u')) return slug; } return ''; } };
    words.set(head, v); return v;
  }
  const kindsOf = (type) => (/^(movie|movies|film)$/i.test(str(type)) ? ['movie'] : /^(series|tv|show|shows)$/i.test(str(type)) ? ['series'] : ['movie', 'series']);
  const blank = (more) => ({ tags: [], either: [], from: 0, to: 9999, days: 0, rating: 0, order: 'pop', miss: [], broad: '', ...more });
  const DAYS = { today: 7, this_week: 7, this_month: 31, last_month: 62, this_year: 365, last_year: 365, last_5_years: 1826, last_10_years: 3652 };

  // TMDB's discover filters. miss collects, in plain words, what a rule cannot say; broad names one that is the whole point of the tile.
  function fromDiscover(params, form, v, title) {
    const w = blank(), value = (k) => str(params[k]), ids = (k) => value(k).split(/[,|]/).map((x) => x.trim()).filter(Boolean), miss = (t) => w.miss.includes(t) || w.miss.push(t), has = (t) => v.slugs.has(t), done = new Set();
    const labels = (field, k) => ids(k).map((id) => str((list(form[field]).find((x) => isObj(x) && str(x.id) === id) || {}).label));
    const choice = (tags, k) => { const t = [...new Set(tags)]; if (t.length > 1 && value(k).includes('|')) w.either.push(t); else w.tags.push(...t); };
    const take = (k, field, letters, what, any) => {
      done.add(k); if (!ids(k).length) return;
      const found = labels(field, k).map((l) => v.find(l, letters)).map((t) => ORIGINAL[t] || t), known = found.filter((t) => t && has(t)); if (known.length < found.length) miss(what);
      if (!known.length) { const guess = v.find(title, letters), t = ORIGINAL[guess] || guess; if (t && has(t)) known.push(t); else { miss(what); w.broad = what; } }
      if (any) { w.tags.push(...known); if (known.length > 1 && value(k).includes(',')) miss(what); } else choice(known, k);
    };
    done.add('with_genres'); const named = v.find(title, 'g'), genres = ids('with_genres').map((id) => ((TWICE[id] || []).includes(named) ? named : `g-${GENRE.get(id)}`)); if (genres.some((t) => !has(t))) { miss('a genre'); if (!genres.some(has)) w.broad = 'a genre'; } choice(genres.filter(has), 'with_genres');
    done.add('without_genres'); for (const id of ids('without_genres')) { const t = `g-${GENRE.get(id)}`; if (has(t)) w.tags.push(`n${t}`); else if (!NOISE.has(id)) miss('a genre to leave out'); }
    done.add('with_original_language'); for (const id of ids('with_original_language')) { if (has(`l-${id}`)) w.tags.push(`l-${id}`); else { miss('the language'); if (has(`c-${LANGUAGE.get(id)}`)) w.tags.push(`c-${LANGUAGE.get(id)}`); else w.broad = 'the language'; } }
    done.add('with_origin_country'); for (const id of ids('with_origin_country')) { if (has(`c-${id.toLowerCase()}`)) w.tags.push(`c-${id.toLowerCase()}`); else miss('the country'); }
    if (ids('with_origin_country').length && !w.tags.some((t) => t.startsWith('c-'))) w.broad = 'the country';
    done.add('with_watch_providers'); if (ids('with_watch_providers').length) {
      const s = ids('with_watch_providers').map((id) => `s-${PROVIDER.get(id)}`).filter(has); if (!s.length) { miss('the service'); const t = v.find(title, 's'); if (t) s.push(t); else w.broad = 'the service'; }
      w.tags.push(...s); if (value('watch_region') && value('watch_region') !== 'US') miss('the country of the service');
    }
    take('with_companies', 'withCompanies', 'u', 'a studio', true); take('with_networks', 'withNetworks', 'us', 'a channel', true); take('with_people', 'selectedPeople', 'p', 'a person'); take('with_keywords', 'withKeywords', 'kg', 'a theme');
    done.add('without_keywords'); labels('withoutKeywords', 'without_keywords').forEach((l) => { const t = v.find(l, 'gk'); if (t) w.tags.push(`n${t}`); else miss('a theme to leave out'); });
    for (const k of ['primary_release_date', 'release_date', 'first_air_date', 'air_date']) for (const side of ['gte', 'lte']) {
      const key = `${k}.${side}`, d = value(key); done.add(key); if (!d) continue;
      const token = /^__tmdb_date__:(\w+):(from|to)$/.exec(d), rolling = token && /^(last|next)_(\d+)_days$/.exec(token[1]), day = /^(\d{4})-(\d\d)-(\d\d)/.exec(d);
      if (k === 'air_date') { miss('when new episodes air'); continue; }
      if (token && side === 'gte') { const n = rolling ? (rolling[1] === 'last' ? +rolling[2] : 0) : DAYS[token[1]] || 0; if (n) w.days = w.days ? Math.min(w.days, n) : n; else { miss('dates to come'); w.broad = 'dates to come'; } if (/^(this|today)/.test(token[1])) miss('the exact dates'); } else if (token) { if (rolling && rolling[1] === 'next') miss('dates to come'); else if (token[1] === 'last_month') miss('the exact dates'); } else if (day) {
        if (side === 'gte') w.from = Math.max(w.from, +day[1]); else w.to = Math.min(w.to, +day[1]);
        if (`${day[2]}${day[3]}` !== (side === 'gte' ? '0101' : '1231')) miss('the exact dates');
      } else miss('the exact dates');
    }
    for (const k of ['year', 'primary_release_year', 'first_air_date_year']) { done.add(k); if (/^\d{4}$/.test(value(k))) w.from = w.to = +value(k); }
    done.add('vote_average.gte'); w.rating = Math.min(99, Math.max(0, Math.round(+value('vote_average.gte') * 10) || 0));
    done.add('vote_average.lte'); if (value('vote_average.lte') && +value('vote_average.lte') < 10) miss('the highest rating');
    done.add('with_runtime.gte'); done.add('with_runtime.lte'); const least = +value('with_runtime.gte') || 0, most = +value('with_runtime.lte') || 999;
    if (least > 1 || most < 360) { const t = least > 150 && most >= 360 ? 'k-over-150-minutes' : least < 2 && most < 95 ? 'k-under-95-minutes' : ''; if (t && has(t)) w.tags.push(t); if (!t || most < 94 || least > 151) miss('the length'); if (!t) w.broad = 'the length'; }
    const sort = low(params.sort_by); w.order = sort.startsWith('vote_average.desc') ? 'top' : /date\.desc$/.test(sort) ? 'new' : 'pop'; if (sort && !/^(popularity|vote_average|(primary_)?release_date|first_air_date)\.desc$/.test(sort)) miss('the order');
    for (const k of Object.keys(params)) if (!done.has(k) && !HARMLESS.test(k) && str(params[k])) miss('a filter');
    return w;
  }
  const MAL = { airing: { days: 120 }, schedule: { days: 120 }, seasons: {}, season_top: { days: 120, order: 'top' }, season_top_new: { days: 120, order: 'new' }, top_anime: { order: 'top' }, top_movies: { order: 'top', kinds: ['movie'] }, top_series: { order: 'top', kinds: ['series'] }, most_popular: {}, most_favorites: { order: 'top' }, genres: {}, studios: {} };
  // One catalog -> { kinds, ...what it asks for } or null when its id and filters say nothing a rule can say.
  function understand(s, definition, v, title) {
    const id = str(definition ? definition.id : s.catalogId).replace(/_(movie|series|anime|all)$/, ''), dot = id.indexOf('.'), from = id.slice(0, dot), what = id.slice(dot + 1), kinds = kindsOf(definition ? definition.type : s.type), discover = obj(obj(obj(definition).metadata).discover), genre = /^(none|all|default)$/i.test(str(s.genre)) ? '' : str(s.genre);
    let w = null;
    if (isObj(discover.params) && (discover.source || 'tmdb') === 'tmdb') w = { kinds: kindsOf(discover.mediaType || s.type), ...fromDiscover(discover.params, obj(discover.formState), v, title) };
    else if (isObj(discover.params) && /^(mal|anilist|kitsu)$/.test(discover.source)) {
      const sort = `${str(discover.params.sort)} ${str(discover.params.order_by)}`, found = Object.values(obj(discover.formState)).flatMap((x) => list(x)).map((x) => v.find(str(isObj(x) ? x.label : ''), 'ugk')).filter(Boolean), named = v.find(title, 'u');
      if (!found.length && named) found.push(named); const chosen = ['producers', 'genres', 'studios', 'tags'].some((k) => str(discover.params[k]) || list(discover.params[k]).length);
      w = { kinds, ...blank({ tags: ['g-anime', ...found], order: /score/i.test(sort) ? 'top' : /start_date/i.test(sort) ? 'new' : 'pop', miss: ['the anime site this list comes from'], broad: chosen && !found.length ? 'this studio or genre' : '' }) };
    } else if (from === 'tmdb' && /^(top|trending|top_rated|year|language|airing_today)$/.test(what)) {
      w = { kinds, ...blank({ order: what === 'top_rated' ? 'top' : 'pop', miss: what === 'airing_today' ? ['what airs today'] : [] }) }; if (/^(year|language)$/.test(what) && !genre) w.miss.push(`the ${what}`);
    } else if (from === 'streaming' && v.slugs.has(`s-${STREAMING.get(what)}`)) w = { kinds, ...blank({ tags: [`s-${STREAMING.get(what)}`] }) };
    else if (from === 'mal') { const decade = /^(\d)0sDecade$/.exec(what), more = Object.hasOwn(MAL, what) ? MAL[what] : decade ? { from: (+decade[1] > 5 ? 1900 : 2000) + decade[1] * 10, to: (+decade[1] > 5 ? 1909 : 2009) + decade[1] * 10, order: 'top' } : null; if (more) w = { kinds, ...blank({ tags: ['g-anime'], miss: ['the anime site this list comes from'], ...more }) }; } else if (/^(tvdb|trakt|anilist|simkl|kitsu)$/.test(from) && /^(trending|popular|genres)\b/.test(what)) w = { kinds, ...blank({ tags: kinds.length > 1 && from !== 'trakt' ? ['g-anime'] : [], miss: [`the order of ${from}`] }) };
    if (!w) return null;
    if (genre) { const year = /^(\d{4})(s?)$/.exec(genre), t = v.find(genre, 'glcuk') || (v.slugs.has(`l-${genre.toLowerCase()}`) ? `l-${genre.toLowerCase()}` : ''); if (year) { w.from = +year[1]; w.to = +year[1] + (year[2] ? 9 : 0); } else if (t) { w.tags.push(t); if (what === 'language' && t[0] === 'c') w.miss.push('the language'); } else w.broad = genre.slice(0, 40); }
    if (w.broad) return w;
    const tells = w.tags.length || w.either.length || w.from || w.to < 9999 || w.days || /^(top|trending|top_rated|popular)/.test(what) || !w.miss.length;
    return tells || /^(new|top)$/.test(w.order) ? w : null; // a rule that only says "popular" would show something else
  }
  function spell(w, R) { // "one or the other" of two genres is two rules
    let sets = [w.tags]; for (const group of w.either) sets = sets.flatMap((s) => group.map((t) => [...s, t]));
    return w.kinds.flatMap((kind) => sets.map((tags) => R.write({ ...w, kind, tags }))).filter(R.isRule);
  }
  const and = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);
  function rulesFrom(sources, titles, head, find = () => null) {
    const R = rulesOf(); if (!R || !isObj(head) || !Array.isArray(head.tags)) return { rules: [], exact: false, why: 'The title pool is not loaded yet.' };
    const v = vocabulary(head, R), own = finder(definitionsIn(sources)), out = [], miss = [], cannot = []; let dark = 0, fixed = false;
    const one = (s, depth) => {
      const definition = s.native ? null : own(s.catalogId, s.type) || find(s.catalogId, s.type), parts = definition && depth < 3 ? partsOf(definition) : [];
      if (parts.length) return parts.forEach((p) => one({ catalogId: str(p.catalogId), type: str(p.catalogType) }, depth + 1));
      const w = s.native ? null : understand(s, definition, v, titles[0] || ''); if (!w || w.broad) { dark++; if (w) cannot.push(w.broad); else if (/^(tmdb\.collection|tvdb\.(list|collections?))\b/.test(s.catalogId)) fixed = true; return; }
      out.push(...spell(w, R)); miss.push(...w.miss);
    };
    sources.forEach((s) => one(s, 0));
    const every = [...new Set(out)], rules = every.slice(0, MAX_RULES); if (every.length > MAX_RULES) miss.push('some of its many choices'); if (dark && rules.length) miss.push(`${plural(dark, 'more list')} it takes titles from`);
    if (rules.length) return miss.length ? { rules, exact: false, why: `Close, but a rule cannot say ${and([...new Set(miss)].slice(0, 4))}.` } : { rules, exact: true, why: 'The same filters, on the titles Queued knows.' };
    const kinds = sources.length ? [...new Set(sources.flatMap((s) => kindsOf(s.type)))] : null;
    if (!fixed) for (const t of titles) { const p = t && !/\b(universe|saga|trilogy|franchise)\b/i.test(t) ? R.parse(t, head) : null; if (p && p.found && !p.left.length) return { rules: R.rules({ ...p, kinds: kinds ? (p.kinds.some((k) => kinds.includes(k)) ? p.kinds.filter((k) => kinds.includes(k)) : kinds) : p.kinds }), exact: false, why: `Worked out from the name "${t}".` }; }
    return { rules: [], exact: false, why: cannot.length ? `A rule cannot say ${and([...new Set(cannot)].slice(0, 4))}.` : fixed ? 'This is a fixed set of titles, such as the parts of one film series.' : sources.length ? 'Queued cannot see what is on this list. It comes from another site or from an account.' : 'This tile has no catalog.' };
  }
  // A tile, or an entry of kind row. Give the setup too: then a definition that sits on another tile is found as well.
  function rulesFor(tile, head, setup) {
    const raw = obj(obj(tile).raw), deep = (t) => [...sourcesOf(obj(t.raw), ''), ...list(t.tiles).filter(isObj).flatMap(deep)], sources = tile ? deep(tile) : [];
    return rulesFrom(sources, [...new Set([label(obj(tile).title), titleOf(raw), ...(sources.length === 1 ? [label(sources[0].name)] : [])])].filter(Boolean), head, setup ? finder(list(setup.definitions)) : undefined);
  }
  function catalogRows(setup, head) {
    const catalogs = list(obj(setup).catalogs).filter(isObj), find = finder(catalogs.filter(okDefinition));
    return catalogs.map((c) => ({ name: label(c.name) || str(c.id), type: str(c.type), enabled: c.enabled !== false, ...rulesFrom([{ catalogId: str(c.id), type: str(c.type), genre: null, ...(okDefinition(c) ? { [KEY]: { version: 1, catalog: c } } : {}) }], [label(c.name)], head, find) }));
  }

  return { FORMATS, read, write, writeNuvio, rulesFor, catalogRows, check };
});
