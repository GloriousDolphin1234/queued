import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), S = require('../assets/setups.js'), R = require('../assets/rules.js');
const head = JSON.parse(fs.readFileSync(new URL('../titles/tags.json', import.meta.url)));
const copy = (x) => JSON.parse(JSON.stringify(x)), one = (x) => S.read(JSON.stringify(x)).setups[0], pic = (n) => `https://pics.example/${n}.png`;

// Invented setups, one for each format.
const def = (id, type = 'movie', more = {}) => ({ id, type, name: `Name of ${id}`, source: id.split('.')[0], enabled: true, showInHome: false, ...more });
const carry = (d, requires) => ({ aiometadata: { version: 1, catalog: d, ...(requires ? { requires } : {}) } });
const discover = (id, type, params, formState = {}) => def(id, type, { metadata: { discover: { version: 2, source: 'tmdb', mediaType: type === 'movie' ? 'movie' : 'tv', params, formState } } });
const addon = (type, id, more = {}) => ({ kind: 'addonCatalog', payload: { addonId: 'EXAMPLE', catalogId: `${type}::${id}`, type, ...more } });
const item = (id, title, dataSources, more = {}) => ({ id, title, hideTitle: false, imageAspect: 'wide', imageURL: pic(id), dataSources, ...more });
const shared = def('mdblist.1');
const fusion = { exportType: 'fusionWidgets', exportVersion: 1, widgets: [
  { id: 'collection.aa', type: 'collection.row', title: 'Moods', dataSource: { kind: 'collection', payload: { items: [
    item('t1', 'Cosy', [addon('movie', 'mdblist.1', carry(shared)), addon('series', 'mdblist.2')]),
    item('t2', 'Loud', [addon('movie', 'mdblist.1'), addon('movie', 'tmdb.top/genre=Sci%20Fi')], { imageAspect: 'poster', hideTitle: true }),
    item('t3', 'Mine', [{ kind: 'traktList', payload: { listName: 'My list', traktId: 9 } }], { imageAspect: 'square' }),
  ] } } },
  { id: 'catalog.bb', type: 'row.classic.numbered', title: 'Top ten', limit: 10, presentation: { aspectRatio: 'poster' }, dataSource: addon('movie', 'tmdb.top_rated', carry(def('tmdb.top_rated'))) },
] };
const nuvio = [{ id: 'n1', title: 'Rooms', viewMode: 'ROWS', pinToTop: true, folders: [{ id: 'f1', title: 'Attic', tileShape: 'LANDSCAPE', coverImageUrl: pic('attic'), focusGifUrl: pic('gif'), extra: 'kept', sources: [
  { provider: 'addon', addonId: 'my.addon', addonBaseUrl: 'https://addon.example/me', addonName: 'Mine', type: 'movie', catalogId: 'tmdb.top', catalogName: 'Popular', title: 'Shown name', genre: 'Drama', ...carry(def('tmdb.top')) },
  { provider: 'tmdb', tmdbSourceType: 'DISCOVER', mediaType: 'TV', title: 'Own', filters: { withGenres: '18' } }] }] }];
const layout = { exportType: 'aiometadataCollections', exportVersion: 1, entries: [
  { kind: 'collection', id: 'c1', title: 'House', viewMode: 'TABBED_GRID', later: { a: 1 }, folders: [
    { id: 'p', title: 'Parts', shape: 'POSTER', hideTitle: false, mergeMode: 'alternating', sources: [{ catalogId: 'tmdb.a', type: 'movie', name: 'A', ...carry(def('tmdb.a')) }] },
    { id: 'q', title: 'Whole', shape: 'SQUARE', hideTitle: true, sources: [], folders: [{ id: 'r', title: 'Inside', shape: 'LANDSCAPE', hideTitle: false, sources: [{ catalogId: 'merged.x', type: 'movie', name: 'X', ...carry(def('merged.x', 'movie', { metadata: { mergedSources: [{ catalogId: 'tmdb.a', catalogType: 'movie' }, { catalogId: 'tmdb.b', catalogType: 'movie' }] } }), [def('tmdb.b')]) }] }] }] },
  { kind: 'classicRow', id: 'c2', title: 'Line', source: { catalogId: 'tmdb.b', type: 'movie', name: 'B' }, numbered: true }] };
const catalogs = { version: 1, exportedAt: '2026-01-01T00:00:00Z', catalogs: [
  { id: 'streaming.nfx', name: 'Red one', type: 'series', source: 'streaming', enabled: false, showInHome: true, order: 1 }, { id: 'tmdb.trending', name: 'Trending', type: 'movie', source: 'tmdb', enabled: true },
  { id: 'mal.80sDecade', name: 'Old anime', type: 'anime', source: 'mal', enabled: false }, { id: 'mdblist.77', name: 'Qwx zzkv', type: 'movie', source: 'mdblist', enabled: false }] };

test('reads Fusion widgets', () => {
  const s = one(fusion), [a, b] = s.entries;
  assert.equal(s.format, 'fusion'); assert.equal(s.catalogs, undefined);
  assert.deepEqual([a.id, a.kind, a.title, a.tiles.map((t) => [t.id, t.title, t.shape, t.hideTitle, t.cover])], ['aa', 'tiles', 'Moods', [['t1', 'Cosy', 'wide', false, pic('t1')], ['t2', 'Loud', 'poster', true, pic('t2')], ['t3', 'Mine', 'square', false, pic('t3')]]]);
  assert.deepEqual([b.id, b.kind, b.shape, b.tiles], ['bb', 'row', 'poster', []]); assert.deepEqual(b.raw, fusion.widgets[1]);
});

test('writes the look, keeps ids, sources and definitions', () => {
  const s = one(fusion), before = copy(s), [a] = s.entries;
  a.title = 'Feelings'; a.tiles.reverse(); a.tiles[2].cover = pic('new'); a.tiles[2].shape = 'square'; a.tiles[2].title = 'Warm'; a.tiles[2].hideTitle = true; s.entries.reverse();
  const w = S.write(s); assert.deepEqual(S.check(w), []);
  assert.deepEqual([w.exportType, w.exportVersion, w.entries.map((e) => [e.kind, e.id, e.title])], ['aiometadataCollections', 1, [['classicRow', 'bb', 'Top ten'], ['collection', 'aa', 'Feelings']]]);
  assert.equal(w.entries[0].numbered, true); assert.equal(w.entries[0].source.catalogId, 'tmdb.top_rated');
  const [mine, loud, warm] = w.entries[1].folders;
  assert.deepEqual([warm.id, warm.title, warm.shape, warm.hideTitle, warm.coverImageUrl], ['t1', 'Warm', 'SQUARE', true, pic('new')]);
  assert.deepEqual(warm.sources, [{ catalogId: 'mdblist.1', type: 'movie', name: 'Name of mdblist.1', genre: null, ...carry(shared) }, { catalogId: 'mdblist.2', type: 'series', name: 'Cosy', genre: null }]);
  assert.deepEqual(loud.sources.map((x) => [x.catalogId, x.genre]), [['mdblist.1', null], ['tmdb.top', 'Sci Fi']]);
  assert.deepEqual(mine.sources[0].native, fusion.widgets[0].dataSource.payload.items[2].dataSources[0]); assert.match(mine.sources[0].catalogId, /^fusion:traktList\./);
  assert.deepEqual(before, one(fusion)); // reading twice is the same
  const again = S.write(one(w)); assert.deepEqual(copy(again), copy(w));
});

test('a definition moves on when its tile is taken away', () => {
  const s = copy(one(fusion)); s.entries[0].tiles.shift();
  assert.deepEqual(S.write(s).entries[0].folders[0].sources[0].aiometadata.catalog, shared);
  const l = one(layout); l.entries.splice(0, 1, { ...l.entries[0], tiles: l.entries[0].tiles.slice(1) }); // the merged catalog still needs part a
  const carried = S.write(l).entries[0].folders[0].folders[0].sources[0].aiometadata; assert.deepEqual(carried.requires.map((d) => d.id), ['tmdb.b', 'tmdb.a']);
  const last = one(layout); last.entries.shift(); assert.equal(S.write(last).entries[0].source.aiometadata.catalog.id, 'tmdb.b');
});

test('an AIOMetadata layout comes back whole', () => {
  const s = one(layout), w = S.write(s); assert.deepEqual(S.check(w), []);
  assert.equal(s.entries[0].tiles[1].tiles[0].shape, 'wide');
  assert.deepEqual([w.entries[0].later, w.entries[0].folders[0].mergeMode, w.entries[0].folders[1].folders[0].id, w.entries[1].numbered], [{ a: 1 }, 'alternating', 'r', true]);
  const sources = (x) => x.entries.flatMap(function deep(e) { return [...(e.sources || []), ...(e.source ? [e.source] : []), ...(e.folders || []).flatMap(deep)]; });
  assert.deepEqual(sources(w), sources(layout)); assert.deepEqual(copy(S.write(one(w))), copy(w));
  assert.deepEqual(copy(S.write(one(layout.entries))), copy(w)); // the entries alone work too
});

test('Nuvio in and out', () => {
  const s = one(nuvio), w = S.write(s); assert.deepEqual(copy(S.write(one({ collections: nuvio })).entries), copy(w.entries)); assert.deepEqual(S.check(w), []);
  assert.deepEqual([w.entries[0].viewMode, w.entries[0].pinToTop, w.entries[0].folders[0].focusGifUrl, w.entries[0].folders[0].sources.map((x) => x.name)], ['ROWS', true, pic('gif'), ['Popular', 'Own']]);
  s.entries[0].tiles[0].shape = 'poster'; s.entries[0].tiles[0].cover = ''; const notes = [], n = S.writeNuvio(s, notes), f = n[0].folders[0];
  assert.deepEqual(S.check(n), []); assert.deepEqual([f.id, f.tileShape, f.coverImageUrl, f.extra], ['f1', 'POSTER', null, 'kept']); assert.deepEqual(f.sources, nuvio[0].folders[0].sources); assert.equal(f.catalogSources.length, 1); assert.ok(notes.some((x) => /share/.test(x)));
  assert.deepEqual(copy(S.writeNuvio(one(n))), copy(n));
  const from = [], m = S.writeNuvio(one(fusion), from); assert.deepEqual(S.check(m), []); assert.equal(m.length, 1); assert.equal(from.length, 2); assert.equal(m[0].folders[0].sources[0].aiometadata.catalog.id, 'mdblist.1');
  const nested = []; assert.equal(S.writeNuvio(one(layout), nested)[0].folders[1].sources[0].catalogId, 'merged.x'); assert.equal(nested.length, 2);
});

test('several documents in one text', () => {
  const tricky = copy(fusion); tricky.widgets[0].title = 'A "quoted" } ] { [ \\ name';
  const { setups } = S.read(`here's [the first] one:\n${JSON.stringify(tricky, null, 2)}\n\nLiving room\n${JSON.stringify(nuvio)} and {that} is "it ${JSON.stringify(catalogs)}\n\`\`\`${JSON.stringify(layout)}\`\`\``);
  assert.deepEqual(setups.map((s) => s.format), ['fusion', 'nuvio', 'catalogs', 'aiometadata']); assert.equal(setups[1].name, 'Living room'); assert.equal(setups[0].entries[0].title, tricky.widgets[0].title);
  const cut = S.read(`${JSON.stringify(fusion, null, 1).slice(0, 700)}\n${JSON.stringify(nuvio)}`); assert.deepEqual(cut.setups.map((s) => s.format), ['nuvio']); assert.match(cut.setups[0].notes.join(' '), /damaged/);
});

test('nonsense gets a plain answer, quickly', () => {
  for (const [text, says] of [['', /empty/], [null, /empty/], ['hello there', /no setup/], ['{"a":1}', /not a setup/], ['[1,2]', /not a setup/], [JSON.stringify(fusion).slice(0, -9), /cut off/], ['{"a'.repeat(2e5), /cut off/], ['{"a":1\n'.repeat(1e5), /cut off/], [`{"widgets":${'['.repeat(1e5)}`, /cut off/], [' '.repeat(20e6 + 1) + '{}', /empty|too big/], ['x'.repeat(20e6 + 1), /too big/]]) assert.throws(() => S.read(text), says);
  assert.throws(() => S.read(JSON.stringify({ widgets: Array(1001).fill({ id: 'a', title: 'b' }) })), /too many/);
  assert.throws(() => S.write(null), /no setup/); assert.throws(() => S.write(one(catalogs)), /list of catalogs/);
  for (const odd of [{ widgets: [null, 5, {}, { title: 'x', dataSource: { payload: { items: [null, {}, { title: 'y', dataSources: 'no' }] } } }] }, { entries: [{ kind: 'collection', folders: 7 }, { kind: 'classicRow', source: 'x' }, {}] }, { collections: [{ folders: [{ sources: [null, {}] }] }] }]) { const w = S.write(one(odd)); assert.ok(w.entries.every((e) => e.id && e.title)); }
});

test('untrusted content stays harmless', () => {
  const s = S.read(`{"collections":[{"id":"a","title":"T","__proto__":{"polluted":1},"backdropImageUrl":"http://x.example/a.png","folders":[{"id":"b","title":"<img src=x>\\u0000","tileShape":"LANDSCAPE","coverImageUrl":"javascript:alert(1)","heroVideoUrl":"data:text/html,x","sources":[]},{"id":"b","title":"Same id","coverImageUrl":"https://u:p@x.example/a.png","sources":[]}]}]}`).setups[0];
  assert.equal({}.polluted, undefined); assert.equal(Object.hasOwn(s.entries[0].raw, '__proto__'), false); assert.deepEqual(s.entries[0].tiles.map((t) => t.cover), ['', '']); assert.match(s.notes.join(' '), /4 pictures left out/);
  s.entries[0].tiles[0].cover = 'https://x.example/a b".png'; const w = S.write(s), [a, b] = w.entries[0].folders;
  assert.deepEqual([w.entries[0].backdropImageUrl, a.heroVideoUrl, a.coverImageUrl, a.title, a.id, b.id], ['', '', 'https://x.example/a%20b%22.png', '<img src=x>', 'b', 'b-2']); assert.deepEqual(S.check(w), []);
});

test('check finds what an importer would refuse', () => {
  assert.equal(S.check({}).length, 2); assert.equal(S.check(null).length, 2);
  const w = copy(S.write(one(fusion))), f = w.entries[0].folders; f[0].coverImageUrl = 'http://x.example/a.png'; f[1].shape = 'ROUND'; f[1].id = 't1'; f[2].sources = [{ type: 'movie' }]; w.entries[1].source = null; w.entries.push({ kind: 'other', id: 'z', title: 'Z' });
  assert.equal(S.check(w).length, 6);
});

test('filters become rules', () => {
  const rules = (sources, title = 'Qwx zzkv', more) => S.rulesFor({ title, raw: item('x', title, sources), ...more }, head);
  const seen = (d, title) => rules([addon(d.type, d.id, carry(d))], title);
  assert.deepEqual(rules([addon('movie', 'tmdb.top'), addon('series', 'tmdb.top_rated')]).rules, ['~movie', '~series.o-top']); assert.equal(rules([addon('movie', 'tmdb.top')]).exact, true);
  assert.deepEqual(rules([addon('movie', 'streaming.nfx_movie')]).rules, ['~movie.s-netflix']); assert.deepEqual(rules([addon('movie', 'tmdb.top/genre=Horror')]).rules, ['~movie.g-horror']);
  let r = seen(discover('tmdb.discover.1', 'movie', { with_genres: '53', with_origin_country: 'KR', 'primary_release_date.gte': '1990-01-01', 'primary_release_date.lte': '1999-12-31', sort_by: 'vote_average.desc', 'vote_count.gte': 50, include_adult: false }));
  assert.deepEqual([r.rules, r.exact], [['~movie.g-thriller.c-kr.y-1990-1999.o-top'], true]);
  r = seen(discover('tmdb.discover.2', 'series', { with_genres: '35|80', without_genres: '16', with_watch_providers: '8|1796', 'vote_average.gte': 7, sort_by: 'name.asc' })); assert.equal(r.exact, false); assert.equal(r.rules.length, 2); assert.ok(r.rules.every((x) => /ng-animation/.test(x) && /s-netflix/.test(x) && /r-70/.test(x))); assert.match(r.why, /order/);
  r = seen(discover('tmdb.discover.3', 'movie', { with_companies: '1|2' }, { withCompanies: [{ id: 1, label: 'A24' }, { id: 2, label: 'Pixar' }] })); assert.deepEqual([r.rules, r.exact], [['~movie.u-a24.u-pixar'], true]);
  r = seen(discover('tmdb.discover.4', 'movie', { with_companies: '1' }), 'Pixar'); assert.deepEqual([r.rules, r.exact], [['~movie.u-pixar'], false]);
  r = seen(discover('tmdb.discover.5', 'movie', { with_companies: '1' })); assert.deepEqual(r.rules, []); assert.match(r.why, /studio/); // never a rule for just anything
  r = seen(discover('tmdb.discover.6', 'movie', { 'release_date.gte': '__tmdb_date__:last_30_days:from', 'release_date.lte': '__tmdb_date__:today:to', sort_by: 'primary_release_date.desc' })); assert.deepEqual([r.rules, r.exact], [['~movie.d-30.o-new'], true]);
  r = rules([addon('anime', 'mal.airing')]); assert.ok(r.rules.length === 2 && r.rules.every((x) => x.includes('g-anime'))); assert.equal(r.exact, false);
  r = rules([addon('movie', 'mdblist.5')], 'Korean thrillers'); assert.deepEqual([r.rules, r.exact], [['~movie.c-kr.g-thriller'], false]);
  r = rules([addon('movie', 'tmdb.collection.5')], 'Alien'); assert.deepEqual(r.rules, []); assert.ok(r.why);
  assert.deepEqual(rules([]).rules, []); assert.deepEqual(S.rulesFor(null, null).rules, []);
  const s = one(fusion); assert.deepEqual(S.rulesFor(s.entries[1], head, s).rules, ['~movie.o-top']); // a row works like a tile
  const known = new Set(head.tags.map((t) => t[1])); s.entries[0].tiles.forEach((t) => S.rulesFor(t, head, s).rules.forEach((x) => { assert.ok(R.isRule(x)); R.read(x).tags.forEach((g) => assert.ok(known.has(g.replace(/^n(?=[a-z]-)/, '')))); }));
});

test('a catalog list keeps every catalog and its switch', () => {
  const s = one(catalogs); assert.equal(s.format, 'catalogs'); assert.deepEqual(s.entries, []); assert.deepEqual(s.catalogs, catalogs.catalogs);
  const rows = S.catalogRows(s, head); assert.deepEqual(rows.map((r) => [r.name, r.type, r.enabled, r.rules, r.exact]), [
    ['Red one', 'series', false, ['~series.s-netflix'], true], ['Trending', 'movie', true, ['~movie'], true], ['Old anime', 'anime', false, ['~movie.g-anime.y-1980-1989.o-top', '~series.g-anime.y-1980-1989.o-top'], false], ['Qwx zzkv', 'movie', false, [], false]]);
  assert.ok(rows.every((r) => r.why));
});
