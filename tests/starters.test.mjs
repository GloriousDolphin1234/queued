import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url), S = require('../assets/starters.js'), Q = require('../assets/engine.js'), T = require('../assets/tiles.js');

const c = (category, id, type = 'movie', x) => ({ id, name: id, type, category, count: 20, ...x });
const FIX = { catalogs: [c('trending', 'trending-movies', 'movie', { default: true }), c('trending', 'trending-series', 'series'), c('streaming', 'streaming-netflix', 'series'), c('streaming', 'streaming-new-thing', 'movie'), c('genres', 'genre-action'), c('genres', 'genre-comedy'),
  c('anime', 'anime-other', 'series'), c('decades', 'best-of-the-90s'), c('awards', 'best-picture-winners'), c('kids-family', 'some-new-kids-row', 'series'), c('studios', 'empty-studio', 'movie', { count: 0 })] };
const url = new URL('../catalogs_index.json', import.meta.url), REAL = existsSync(url) ? JSON.parse(readFileSync(url)) : null;
const strange = { catalogs: [c('odd', 'odd-one'), c('odd', 'odd-two', 'series')] };

for (const [label, index] of [['fixture', FIX], ['strange index', strange], ['real index', REAL]]) test(`every starter builds from the ${label}`, { skip: !index }, () => {
  const known = new Map(index.catalogs.map((x) => [x.id, x]));
  assert.ok(S.LIST.length >= 6);
  for (const s of S.LIST) {
    const { state, covers } = S.build(s.id, index), at = s.id;
    assert.ok(s.name && s.blurb && s.coverRow); assert.ok(state.rows.length, at); assert.deepEqual(state, Q.cleanState(state)); for (const [id, c] of Object.entries(covers)) { assert.ok(state.rows.some((r) => r.i === id)); assert.deepEqual(T.tidy(c), c, `${at}: cover of ${id}`); }
    assert.deepEqual(Q.decodeState(Q.encodeState(state)), state);
    assert.equal(new Set(state.rows.map((r) => r.i)).size, state.rows.length);
    for (const r of state.rows) { assert.ok(r.s.length || r.m); for (const id of r.s) { assert.ok(known.has(id), `${at}: ${id}`); assert.equal(r.t, known.get(id).type); } }
    for (const g of Object.keys(state.gs || {})) assert.ok(state.rows.some((r) => r.g === g));
  }
});
test('groups, shapes and new rows of a category come along', () => {
  const { state } = S.build('everything', FIX);
  assert.deepEqual(state.rows.filter((r) => r.g === 'Streaming services').map((r) => r.s[0]), ['streaming-netflix', 'streaming-new-thing']);
  assert.deepEqual(Q.layout(state).filter((p) => p.kind === 'tiles').map((p) => [p.title, p.aspect]), [['Discover', 'wide'], ['Streaming services', 'wide'], ['Genres', 'poster']]);
  assert.ok(S.build('family', FIX).state.rows.some((r) => r.s[0] === 'some-new-kids-row'));
  assert.ok(!S.build('film-buff', FIX).state.rows.some((r) => r.s[0] === 'empty-studio'));
});
test('movies stays movies, series stays series', () => {
  for (const ix of [FIX, REAL].filter(Boolean)) { assert.ok(S.build('movies', ix).state.rows.every((r) => r.t === 'movie')); assert.ok(S.build('series', ix).state.rows.every((r) => r.t === 'series')); }
});
test('an empty index gives an empty build, an unknown starter an error', () => {
  assert.deepEqual(S.build('family', { catalogs: [] }).state.rows, []); assert.deepEqual(S.build('family', null).state.rows, []);
  assert.throws(() => S.build('nope', FIX), /starting point/);
});
test('with the real pool no starter has an empty row or a health problem', { skip: !REAL }, () => {
  const src = Object.fromEntries(REAL.catalogs.map((x) => [x.id, JSON.parse(readFileSync(new URL(`../${x.path}`, import.meta.url))).metas]));
  for (const s of S.LIST) {
    assert.ok(REAL.catalogs.some((x) => x.id === s.coverRow), `cover row ${s.coverRow}`);
    const { state } = S.build(s.id, REAL), rows = Q.compile(state, src);
    rows.forEach((r) => assert.ok(r.metas.length >= 8, `${s.id}: ${r.name} has ${r.metas.length}`));
    assert.deepEqual(Q.health(state, rows, REAL.addon).filter((f) => f.level === 'error'), []);
  }
});
test('a hand-picked title that is in a ready-made row has the same id and kind there', { skip: !REAL }, () => {
  const all = new Map(REAL.catalogs.flatMap((x) => JSON.parse(readFileSync(new URL(`../${x.path}`, import.meta.url))).metas).map((m) => [m.id, m]));
  for (const s of S.LIST) for (const r of S.build(s.id, REAL).state.rows) for (const [id, name, , kind] of r.m || []) { assert.match(id, /^tt\d+$/); const m = all.get(id); if (!m) continue; /* rows change daily */ assert.equal(m.name, name); assert.equal(m.type, kind === 's' ? 'series' : 'movie'); }
});

test('community screens: only a layout, filled by rules and rows Queued has', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'), text = read('assets/community-setups.json'), all = JSON.parse(text), R = require('../assets/rules.js'), head = JSON.parse(read('titles/tags.json')), pool = { movie: read('titles/movie.txt'), series: read('titles/series.txt') };
  assert.ok(!/https?:|\/\/|@|data:|[0-9a-f]{8}-[0-9a-f]{4}|\b[0-9a-f]{20,}\b/i.test(text), 'no addresses, ids or keys'); assert.deepEqual(all.map((x) => x.id), S.COMMUNITY.map((x) => x.id)); const tags = new Set(head.tags.map((t) => t[1])), lib = new Set((REAL || FIX).catalogs.map((c) => c.id));
  const has = (s) => (R.isRule(s) ? R.read(s).tags.every((t) => tags.has(t.replace(/^n(?=[a-z]-)/, ''))) : !REAL || lib.has(s)); let lost = 0, thin = [];
  for (const x of all) {
    const { state, wears } = S.community(x, has), n = x.blocks.reduce((a, b) => a + (b.row ? 1 : b.rows.length), 0); lost += n - state.rows.length; assert.equal(new Set(state.rows.map((r) => r.i)).size, state.rows.length); assert.deepEqual(Q.decodeState(Q.encodeState(state)), state);
    for (const id of Object.keys(wears)) assert.ok(state.rows.some((r) => r.i === id), id);
    for (const r of state.rows) if (r.s.every(R.isRule) && r.s.reduce((a, s) => a + R.choose(s, head, pool[R.read(s).kind]).length, 0) < 8) thin.push(r.n);
  }
  assert.ok(lost < 12, `${lost} rows lost their rule`); assert.ok(thin.length < 6, `thin: ${thin}`); // people and themes come and go a little with the daily titles
  assert.throws(() => S.community({ id: 'nope', blocks: [] }), /starting point/);
});
