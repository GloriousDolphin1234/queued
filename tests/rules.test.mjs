// Rows that fill themselves: names become rules, and the browser, the Worker and title_pool.py pick the same titles. Run: node --test tests/rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), require = createRequire(import.meta.url);
const R = require('../assets/rules.js'), Q = require('../assets/engine.js'), LZ = require('../assets/vendor/lz-string.min.js');
const { default: worker } = await import(`data:text/javascript;base64,${readFileSync(`${root}worker/worker.js`).toString('base64')}`);
const file = (f) => readFileSync(`${root}${f}`, 'utf8'), head = () => JSON.parse(file('titles/tags.json')), text = { movie: file('titles/movie.txt'), series: file('titles/series.txt') };
const pick = (rule, n) => R.choose(rule, head(), text[R.read(rule).kind], n), rulesOf = (name) => R.rules(R.parse(name, head()));

test('a name becomes a rule', () => {
  const want = {
    'Korean thrillers': ['~movie.c-kr.g-thriller', '~series.c-kr.g-thriller'], '90s horror movies': ['~movie.g-horror.y-1990-1999'], 'horror films from the nineties': ['~movie.g-horror.y-1990-1999'],
    Netflix: ['~movie.s-netflix', '~series.s-netflix'], 'Trending movies': ['~movie'], 'Trending shows': ['~series'], 'K-dramas': ['~series.c-kr.g-drama'], 'Best sci-fi series': ['~series.g-sci-fi.o-top'],
    'Tom Hanks movies': ['~movie.p-tom-hanks'], 'romcoms without christmas': ['~movie.g-romance.g-comedy.nk-christmas', '~series.g-romance.g-comedy.nk-christmas'], 'movies before 1980': ['~movie.y-0-1979'], 'hidden gems': ['~movie.o-gem', '~series.o-gem'],
  };
  for (const [name, rules] of Object.entries(want)) assert.deepEqual(rulesOf(name), rules, name);
});
test('small typing mistakes still work, nonsense says so', () => {
  assert.deepEqual(rulesOf('horor movies'), ['~movie.g-horror']); assert.deepEqual(rulesOf('horror movei'), ['~movie.g-horror']);
  const p = R.parse('blorptastic', head()); assert.equal(p.found, false); assert.deepEqual(p.left, ['blorptastic']); assert.ok(R.closest('blorptastic', head()).length >= 0);
});
test('no kind in the name means movies and series', () => { assert.deepEqual(R.parse('horror', head()).kinds, ['movie', 'series']); });
test('rules survive reading and writing, and are safe as source ids', () => {
  for (const r of ['~movie', '~series.c-kr.g-drama', '~movie.g-horror.y-1990-1999.o-top', '~movie.ng-horror.d-90.r-70']) { assert.equal(R.write(R.read(r)), r); assert.deepEqual(Q.cleanState({ v: 1, rows: [{ s: [r] }] }).rows[0].s, [r]); }
  for (const r of ['~film', '~movie/../x', '~movie.g-Horror', '~movie.<b>']) assert.deepEqual(Q.cleanState({ v: 1, rows: [{ s: [r] }] }).rows[0].s, []);
});
test('chips say what a rule asks for, and can be taken out', () => {
  const r = '~movie.c-kr.g-thriller.y-1990-1999.o-top'; assert.deepEqual(R.chips(r, head()).map((c) => c.label), ['Korean', 'Thriller', '90s', 'Best rated']);
  assert.equal(R.without(r, 'c-kr'), '~movie.g-thriller.y-1990-1999.o-top'); assert.equal(R.without(R.without(r, 'y'), 'o'), '~movie.c-kr.g-thriller');
  assert.equal(R.nameFor(r, head()), 'Best Korean thrillers of the 90s'); assert.equal(R.nameFor('~series.g-anime.o-top', head()), 'Best anime series');
});

const RULES = ['~movie', '~series', '~movie.g-horror.y-1990-1999', '~series.g-anime.o-top', '~movie.c-kr.c-jp.g-thriller', '~movie.o-gem', '~series.d-400.o-new', '~movie.s-netflix.ng-comedy.r-70', '~movie.p-tom-hanks', '~movie.g-nothing', '~series.g-comedy.y-2000-9999'];
test('Python picks the same titles in the same order', () => {
  const py = `import json,sys\nfrom pathlib import Path\nimport title_pool as t\np=t.load(Path('.'))\nprint(json.dumps([[f[0] for f in t.choose(r,p['tags'],p[t.read_rule(r)['kind']],p['updated'],500)] for r in json.loads(sys.argv[1])]))`;
  const got = JSON.parse(execFileSync('python3', ['-c', py, JSON.stringify(RULES)], { cwd: root, encoding: 'utf8' }));
  RULES.forEach((r, i) => assert.deepEqual(got[i], pick(r, 500).map((m) => m.id), r));
});

const BASE = 'https://someone.github.io/queued', index = JSON.parse(file('catalogs_index.json')); let reads = [];
globalThis.fetch = async (url) => { const p = String(url).slice(BASE.length + 1); reads.push(p); return new Response(file(p)); };
const call = async (state, path) => (await worker.fetch(new Request(`https://w.example/c/${LZ.compressToEncodedURIComponent(JSON.stringify(state))}/${path}`), { CATALOG_BASE: BASE })).json();
const state = { v: 1, n: 'Rules', rows: [{ i: 'both', n: 'Horror', t: 'movie', s: ['~movie.g-horror', '~series.g-horror'], x: 1 }, { i: 'own', n: 'Picked', t: 'movie', s: [], m: [['tt0111161', 'The Shawshank Redemption', 1994, 'm', 8.7]] }, { i: 'lib', n: 'Comedy', t: 'movie', s: ['genre-comedy'] }, { i: 'gem', n: 'Gems', t: 'movie', s: ['~movie.p-tom-hanks'], a: 'wide', g: 'Mine' }] };
test('the Worker pages through a rule and agrees with the preview', async () => {
  const deep = { ...Object.fromEntries(['~movie.g-horror', '~series.g-horror', '~movie.p-tom-hanks'].map((r) => [r, pick(r, 500)])), 'genre-comedy': pick(index.catalogs.find((c) => c.id === 'genre-comedy').source.rule, 500) };
  for (const row of Q.compile(state, deep)) {
    const all = []; for (let skip = 0; ; skip += 100) { const { metas } = await call(state, `catalog/${row.type}/${row.id}${skip ? `/skip=${skip}` : ''}.json`); all.push(...metas); if (metas.length < 100) break; }
    assert.deepEqual(JSON.parse(JSON.stringify(all)), JSON.parse(JSON.stringify(row.metas)), row.id); assert.equal(new Set(all.map((m) => m.id)).size, all.length);
  }
  const m = await call(state, 'manifest.json'); assert.deepEqual(m.catalogs.map((c) => !!c.extra), [true, false, true, true]);
  assert.deepEqual(m, JSON.parse(JSON.stringify(Q.manifest(state, index.addon, {}, (s) => s[0] === '~' || s === 'genre-comedy'))));
});
test('one request reads each file once', async () => { reads = []; await call(state, 'catalog/movie/both.json'); assert.deepEqual(reads.sort(), ['catalogs_index.json', 'titles/movie.txt', 'titles/series.txt', 'titles/tags.json']); });
test('a cover on the tiles address carries up to 200 titles', async () => { const { meta } = await call({ ...state, rows: [{ ...state.rows[0], g: 'G' }] }, 'tiles/meta/movie/queued.both.json'); assert.equal(meta.collection.items.length, 200); });
