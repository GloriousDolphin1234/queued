import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { manifestProblems, catalogProblems } from './rules.mjs';
const Q = createRequire(import.meta.url)('../assets/engine.js');

const meta = (n, year, rating, type = 'movie') => ({ id: `tt${String(n).padStart(7, '0')}`, type, name: `T${n}`, poster: 'https://x.test/p.jpg', releaseInfo: year, imdbRating: rating });
const A = [meta(1, '1999', '8.7'), meta(2, '2010', '6.0'), meta(3, '2020-', undefined)], B = [meta(2, '2010', '6.0'), meta(4, '2021', '7.5'), meta(5, undefined, '9.0')];
const src = { a: A, b: B }, addon = { id: 'io.test', name: 'Queued', version: '1.2.3' };
const ids = (r) => r.metas.map((m) => +m.id.slice(2)), build = (x, ...rows) => ({ v: 1, n: 'Test', rows, ...x });
const row = (i, s, x) => ({ i, n: i.toUpperCase(), t: 'movie', s, ...x });

test('a merged row lists each title once, in order', () => {
  assert.deepEqual(ids(Q.compile(build({}, row('m', ['a', 'b'])), src)[0]), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids(Q.compile(build({}, row('m', ['b', 'a'])), src)[0]), [2, 4, 5, 1, 3]);
});
test('dedupe removes repeats across rows, first row wins, and is off by default', () => {
  const rows = [row('x', ['a']), row('y', ['b'])];
  assert.deepEqual(Q.compile(build({}, ...rows), src).map(ids), [[1, 2, 3], [2, 4, 5]]);
  assert.deepEqual(Q.compile(build({ d: 1 }, ...rows), src).map(ids), [[1, 2, 3], [4, 5]]);
});
test('a title filtered out of one row can still appear in a later one', () => {
  assert.deepEqual(Q.compile(build({ d: 1, r: 7 }, row('x', ['a']), row('y', ['b'])), src).map(ids), [[1, 3], [4, 5]]);
});
test('no repeats never empties a row that shares its titles with an earlier one', () => {
  assert.deepEqual(Q.compile(build({ d: 1 }, row('x', ['a']), row('twin', ['a']), row('y', ['b'])), src).map(ids), [[1, 2, 3], [1, 2, 3], [4, 5]]);
});
test('the rating filter keeps unrated titles, the year filter drops undated ones', () => {
  assert.deepEqual(ids(Q.compile(build({ r: 6 }, row('m', ['a', 'b'])), src)[0]), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids(Q.compile(build({ y: [2010, 2020] }, row('m', ['a', 'b'])), src)[0]), [2, 3]);
  assert.deepEqual(ids(Q.compile(build({ y: [2010, 0] }, row('m', ['a', 'b'])), src)[0]), [2, 3, 4]);
  assert.deepEqual(ids(Q.compile(build({ y: [0, 2000] }, row('m', ['a', 'b'])), src)[0]), [1]);
});
test('titles inside the link become valid previews', () => {
  const [r] = Q.compile(build({}, row('m', [], { m: [['tt0133093', 'The Matrix', 1999, 'm', 8.7], ['tt0903747', 'Breaking Bad', 0, 's', 0], ['nope', 'x']] })), {});
  assert.equal(r.metas.length, 2);
  assert.deepEqual(r.metas[0], { id: 'tt0133093', type: 'movie', name: 'The Matrix', poster: Q.posterFor('tt0133093'), background: Q.backgroundFor('tt0133093'), releaseInfo: '1999', imdbRating: '8.7' });
  assert.equal(r.metas[1].type, 'series'); assert.ok(!('releaseInfo' in r.metas[1]));
  assert.deepEqual(catalogProblems({ metas: r.metas }), []);
  assert.deepEqual(Q.toInline(r.metas[0]), ['tt0133093', 'The Matrix', 1999, 'm', 8.7]);
});
test('RPDB replaces posters without changing the source', () => {
  const [r] = Q.compile(build({ k: 't1-abc' }, row('m', ['a'])), src);
  assert.equal(r.metas[0].poster, 'https://api.ratingposterdb.com/t1-abc/imdb/poster-default/tt0000001.jpg');
  assert.equal(A[0].poster, 'https://x.test/p.jpg');
  assert.ok(!('k' in Q.cleanState(build({ k: '../evil' }))));
});
test('links survive a round trip, with any script and emoji', () => {
  const s = build({ n: 'Кино 🍿', d: 1, r: 7.5, y: [1990, 9999], k: 'key' }, row('a', ['a', 'b'], { n: '深夜アニメ "x" <b>' }), row('b', [], { m: [['tt0133093', 'Amélie', 2001, 'm', 8.3]] }));
  const link = Q.encodeState(s);
  assert.match(link, /^[A-Za-z0-9+\-$]+$/);
  assert.deepEqual(Q.decodeState(link), Q.cleanState(s));
  assert.equal(Q.encodeState(Q.decodeState(link)), link);
});
test('damaged links and other versions are refused', () => {
  for (const x of ['', 'abc', '!!!!', Q.encodeState(build({})).slice(0, 12)]) assert.throws(() => Q.decodeState(x), undefined, x);
  const LZ = createRequire(import.meta.url)('../assets/vendor/lz-string.min.js');
  assert.throws(() => Q.decodeState(LZ.compressToEncodedURIComponent('{"v":2,"rows":[]}')), /different version/);
});
test('row addresses stay unique', () => {
  const s = Q.cleanState(build({}, row('a', []), row('a', []), row('a-2', []), { n: '今夜', s: [] }, { n: '深夜', s: [] }));
  assert.equal(new Set(s.rows.map((r) => r.i)).size, 5);
});
test('manifests pass the Stremio and AIOStreams rules', () => {
  const m = Q.manifest(build({}, row('a', ['a']), row('b', ['b'], { t: 'series' })), addon);
  assert.deepEqual(manifestProblems(m), []);
  assert.deepEqual(Q.validateManifest(m), []);
  assert.deepEqual(m.types, ['movie', 'series']);
  assert.notEqual(m.id, Q.manifest(build({}, row('b', ['a'])), addon).id);
  assert.equal(Q.manifest(build({}), addon, { id: 'fixed' }).id, 'fixed');
});
test('the validator finds broken manifests and titles', () => {
  const bad = { id: '', name: 'x', version: '1', resources: ['stream'], types: ['movie'], catalogs: [{ id: 'a', type: 'tv', name: 'A' }, { id: 'a', type: 'tv', name: 'A' }] };
  assert.ok(Q.validateManifest(bad).length >= 6); assert.ok(manifestProblems(bad).length >= 2);
  assert.equal(Q.validateManifest(null)[0].level, 'error');
  assert.ok(Q.validateMetas([{ id: 'x' }, A[0], A[0]]).length >= 5);
  assert.ok(Q.validateMetas([A[0]], true).length > 0);
});
test('health explains empty rows, Gists, http and too many sources', () => {
  const s = build({ y: [1950, 1951] }, row('a', ['a'])), texts = (st, url) => Q.health(st, Q.compile(st, src), addon, url).map((x) => x.text).join('\n');
  assert.match(texts(s), /empty after your filters/);
  assert.match(texts(s, 'https://gist.githubusercontent.com/u/1/raw/manifest.json'), /Gist cannot serve rows/);
  assert.match(texts(s, 'http://x.test/manifest.json'), /https/);
  assert.match(texts(build({}, row('a', Array.from({ length: 46 }, (_, i) => `s${i}`)))), /46 library rows/);
  assert.equal(Q.health(build({}, row('a', ['a'])), Q.compile(build({}, row('a', ['a'])), src), addon, 'https://x.test/manifest.json')[0].level, 'ok');
});
test('Fusion export points at the same rows', () => {
  const s = build({}, row('a', ['a']), row('b', ['b'], { t: 'series' })), url = 'https://x.test/manifest.json';
  const rows = Q.fusionExport(s, { manifestUrl: url, aspect: 'wide' });
  assert.equal(rows.exportType, 'fusionWidgets'); assert.deepEqual(rows.requiredAddons, [url]);
  assert.deepEqual(rows.widgets[1].dataSource, { kind: 'addonCatalog', payload: { addonId: url, catalogId: 'series::b', type: 'series' } });
  assert.equal(rows.widgets[0].presentation.aspectRatio, 'wide');
  const col = Q.fusionExport(s, { manifestUrl: url, layout: 'collection', covers: { a: 'https://x.test/a.png' } });
  assert.deepEqual(col.widgets[0].dataSource.payload.items.map((i) => [i.id, i.imageURL, i.hideTitle]), [['a', 'https://x.test/a.png', false], ['b', '', false]]);
});
test('a switched-off row stays in the build but leaves every export', () => {
  const s = build({ d: 1 }, row('a', ['a'], { o: 1 }), row('b', ['b'])), url = 'https://x.test/manifest.json';
  assert.equal(Q.cleanState(s).rows.length, 2);
  assert.deepEqual(Q.compile(s, src).map(ids), [[2, 4, 5]], 'an off row does not use up titles');
  assert.deepEqual(Q.manifest(s, addon).catalogs.map((c) => c.id), ['b']);
  assert.deepEqual(Q.fusionExport(s, { manifestUrl: url }).widgets.map((w) => w.id), ['catalog.b']);
});
test('tile groups become collections in Fusion and Nuvio and never reach addon links', () => {
  const s = build({ gs: { Genres: 'poster', Gone: 'square', Bad: 'round' } }, row('a', ['a'], { g: 'Genres' }), row('b', ['b']), row('c', ['b'], { g: 'Genres' })), url = 'https://x.test/c/abc/manifest.json';
  assert.deepEqual(Q.cleanState(s).gs, { Genres: 'poster' });
  assert.deepEqual(Q.layout(s).map((p) => (p.kind === 'tiles' ? [p.title, p.aspect, p.rows.map((r) => r.i)] : p.row.i)), [['Genres', 'poster', ['a', 'c']], 'b']);
  assert.ok(!('gs' in Q.withoutLayout(s)) && Q.withoutLayout(s).rows.every((r) => !('g' in r)));
  assert.equal(Q.manifest(s, addon).id, Q.manifest(Q.withoutLayout(s), addon).id);
  const f = Q.fusionExport(s, { manifestUrl: url });
  assert.deepEqual(f.widgets.map((w) => w.type), ['collection.row', 'row.classic']);
  const nuvio = Q.nuvioExport(s, addon, { manifestUrl: url, covers: { a: 'https://x.test/a.png' } });
  assert.equal(nuvio.length, 1); assert.deepEqual(nuvio[0].folders.map((x) => [x.id, x.coverImageUrl, x.tileShape]), [['a', 'https://x.test/a.png', 'POSTER'], ['c', null, 'POSTER']]);
  assert.equal(nuvio[0].folders[0].sources[0].addonBaseUrl, 'https://x.test/c/abc');
});
test('broken input never throws while cleaning', () => {
  for (const x of [null, undefined, {}, { rows: 'x' }, { rows: [null, 5, { s: 'a', m: {} }] }]) assert.equal(Q.cleanState(x).v, 1);
});
test('install links use the stremio scheme', () => { assert.equal(Q.installUrl('https://x.test/manifest.json'), 'stremio://x.test/manifest.json'); });
