// The Worker must answer exactly what assets/engine.js computes. Run: node --test tests/parity.test.mjs
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const engine = require('../assets/engine.js');
const LZString = require('../assets/vendor/lz-string.min.js');
// Imported as text so Node treats it as a module whatever package.json says.
const { default: worker } = await import(`data:text/javascript;base64,${readFileSync(`${root}worker/worker.js`).toString('base64')}`);

const BASE = 'https://someone.github.io/queued';
const plain = (x) => JSON.parse(JSON.stringify(x));
const tt = (n) => `tt${String(n).padStart(7, '0')}`;
const title = (n, over = {}) => ({ id: tt(n), type: 'movie', name: `Title ${n} é 🎬`, poster: `https://img.example/${n}.jpg`,
  releaseInfo: String(1960 + (n % 60)), imdbRating: ((n % 50) / 10 + 5).toFixed(1), genres: ['Drama'], ...over });
const range = (a, b, over) => Array.from({ length: b - a }, (_, i) => title(a + i, over));

const fixtures = {
  alpha: range(1, 30), beta: range(20, 50), gamma: range(40, 60, { type: 'series', releaseInfo: '2008–2013' }),
  gaps: [title(70, { imdbRating: undefined }), title(71, { releaseInfo: undefined }), title(72, { imdbRating: 'N/A' }), title(73), title(73)],
};
for (let i = 0; i < 60; i++) fixtures[`many-${i}`] = [title(1000 + i), title(1001 + i)];
const addon = { id: 'io.github.queued', name: 'Queued', version: '1.2.3', logo: 'https://x.example/logo.png' };
const fixturePool = { addon, catalogs: Object.keys(fixtures).map((id) => ({ id, path: `catalog/test/${id}.json` })) };

const GIST = 'some-user/0123456789abcdef0123456789abcdef', GIST_URL = `https://gist.githubusercontent.com/${GIST}/raw/queued-build.json`;
let index, files, calls, broken, gist, ttls;
beforeEach(() => { gist = () => new Response('404: Not Found', { status: 404 }); ttls = {}; index = structuredClone(fixturePool); files = fixtures; calls = []; broken = new Set(); });
globalThis.fetch = async (url, init) => {
  calls.push(String(url));
  ttls[url] = init.cf.cacheTtlByStatus;
  if (url === GIST_URL) return gist();
  assert.ok(String(url).startsWith(`${BASE}/`), `fetched a foreign host: ${url}`);
  assert.equal(init.redirect, 'manual');
  const path = String(url).slice(BASE.length + 1);
  if (broken.has(path)) return new Response('oops', { status: 503 });
  if (path === 'catalogs_index.json') return Response.json(index);
  const entry = index.catalogs.find((c) => c.path === path);
  return entry && files[entry.id] ? Response.json({ metas: files[entry.id] }) : new Response('no', { status: 404 });
};

const call = (path, init, env = { CATALOG_BASE: `${BASE}/` }) => worker.fetch(new Request(`https://w.example${path}`, init), env);
const pack = (raw) => LZString.compressToEncodedURIComponent(typeof raw === 'string' ? raw : JSON.stringify(raw));
const rowPath = (packed, r) => `/c/${packed}/catalog/${r.type}/${r.id}.json`;

async function assertParity(raw) {
  const packed = pack(raw), state = engine.decodeState(packed);
  const m = await call(`/c/${packed}/manifest.json`);
  assert.equal(m.status, 200);
  assert.deepEqual(await m.json(), plain(engine.manifest(state, index.addon)));
  for (const row of engine.compile(state, files)) {
    const res = await call(rowPath(packed, row));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(await res.json(), plain({ metas: row.metas }), `row ${row.id}`);
  }
  // The same build kept in a Gist gives the same answers.
  gist = () => Response.json(engine.withoutLayout(state));
  const g = await call(`/g/${GIST}/manifest.json`);
  assert.deepEqual(await g.json(), plain(engine.manifest(state, index.addon, { id: engine.fixedId(index.addon, `g${GIST.split('/')[1]}`) })));
  for (const row of engine.compile(state, files).slice(0, 4)) {
    const res = await call(`/g/${GIST}/catalog/${row.type}/${row.id}.json`);
    assert.deepEqual(await res.json(), plain({ metas: row.metas }), `gist row ${row.id}`);
  }
}

const inline = [[tt(5), 'Inline 映画', 1999, 'm', 8.1], [tt(900), '', 0, 's', 0], ['nm123', 'bad id'], 'junk', [tt(901), 'No rating', 2001, 'm']];
const rows = [
  { i: 'one', n: 'One', t: 'movie', s: ['alpha'] }, { i: 'two', n: 'Merged', t: 'movie', s: ['beta', 'alpha', 'gaps'], m: inline },
  { i: 'three', n: 'Shows', t: 'series', s: ['gamma'] },
];
const states = {
  'plain rows': { v: 1, n: 'Plain', rows },
  'dedupe across rows': { v: 1, n: 'Dedupe', d: 1, rows },
  'minimum rating': { v: 1, n: 'Rated', r: 7.5, rows }, 'rating as text': { v: 1, r: '8', rows },
  'year range': { v: 1, y: [1975, 1999], rows }, 'open year range': { v: 1, y: [2000, 0], rows }, 'years as text': { v: 1, y: ['1980', '1990'], rows },
  'everything at once': { v: 1, n: 'All', d: 1, r: 6, y: [1970, 2010], k: 't0-free_rpdb', rows },
  'RPDB posters': { v: 1, k: 't0-abc', rows }, 'unsafe RPDB key is dropped': { v: 1, k: '../../evil?', rows },
  'unicode and emoji names': { v: 1, n: '🍿 Películas 映画 👩‍🚀', rows: [{ n: '🔥🔥', t: 'movie', s: ['alpha'] }, { n: 'Été à Paris', t: 'movie', s: ['beta'] }, { n: '映画', t: 'series', s: ['gamma'] }, { n: '🎬'.repeat(70), s: ['alpha'] }] },
  'duplicate row names': { v: 1, d: 1, rows: [{ n: 'Same', s: ['alpha'] }, { n: 'Same', s: ['beta'] }, { i: 'same-2', n: 'Same', t: 'series', s: ['gamma'] }] },
  'prototype-like row ids': { v: 1, d: 1, rows: ['constructor', '__proto__', 'toString', 'hasOwnProperty'].map((i) => ({ i, n: i, t: 'movie', s: ['alpha'], m: inline })) },
  'rows switched off': { v: 1, d: 1, rows: [{ n: 'Same', s: ['alpha'], o: 1 }, { n: 'Same', s: ['alpha'] }, { n: 'Same', t: 'series', s: ['gamma'], o: true }] },
  'every row off': { v: 1, rows: rows.map((r) => ({ ...r, o: 1 })) },
  'tile groups': { v: 1, gs: { Genres: 'poster', constructor: 'square' }, rows: [{ ...rows[0], g: 'Genres' }, { ...rows[1], g: ' constructor ' }, { ...rows[2], g: 7 }] },
  'covers with an address': { v: 1, rows: [{ ...rows[0], g: 'Genres', c: '/covers/drawn/1abc.jpg' }, { ...rows[1], g: 'Genres', c: 'https://pics.example/a b.jpg' }, { ...rows[2], c: 'https://pics.example/a.jpg' }, { i: 'x', n: 'X', s: ['alpha'], g: 'Genres', c: 'https://pics.example/a.jpg?w=2' }, { i: 'y', n: 'Y', s: ['alpha'], g: 'Genres', c: 'javascript:alert(1)' }, { i: 'z', n: 'Z', s: ['alpha'], g: 'Genres', c: 7 }] },
  'long names cut at a dash': { v: 1, rows: [{ n: `${'a'.repeat(47)} tail`, s: ['alpha'] }, { n: `${'a'.repeat(47)} tail`, s: ['beta'] }, { n: 'b'.repeat(60), s: ['beta'], o: 1 }, { n: 'b'.repeat(60), s: ['beta'] }] },
  'broken rows': { v: 1, rows: [null, 'text', { i: 'a', s: 'alpha', m: 'x' }, { i: 'b', s: { 0: 'alpha' } }] },
  'source named like a prototype key': { v: 1, rows: [{ i: 'a', s: ['constructor', 'alpha'] }] },
  'empty build': { v: 1, n: 'Empty', rows: [] },
  'missing fields': { v: 1, rows: [{}, { n: 7, t: 'nonsense', s: ['UPPER', '../x', 'alpha'] }, { i: 'x', m: [] }] },
  'unknown source': { v: 1, d: 1, rows: [{ i: 'a', s: ['gone', 'alpha'] }, { i: 'b', s: ['gone'] }] },
  'extra unknown keys': { v: 1, zzz: 'https://evil.example', rows: [{ i: 'a', s: ['alpha'], url: 'https://evil.example' }] },
};
for (const [name, state] of Object.entries(states)) test(`parity: ${name}`, () => assertParity(state));

test('parity: 300 random builds', async () => {
  let seed = 42;
  const rnd = (n) => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) % n;
  const words = ['Night', 'été', '🎬', '映画', 'constructor', ' ', '--', 'A'.repeat(50), '\u0000', '\ud83d'], pool = ['alpha', 'beta', 'gamma', 'gaps', 'gone'];
  for (let k = 0; k < 300; k++) {
    await assertParity({ v: 1, n: words[rnd(10)] + rnd(99), d: rnd(2), r: rnd(2) && rnd(100) / 10, y: rnd(2) && [1950 + rnd(50), rnd(2) && 1990 + rnd(40)], k: rnd(3) ? '' : 't0-key', gs: [undefined, { Genres: 'poster' }, { '🎬': 'square', Genres: 'bad' }, 'junk'][rnd(4)],
      rows: Array.from({ length: rnd(6) }, () => ({ n: words[rnd(10)] + words[rnd(10)], t: rnd(2) ? 'series' : 'movie', o: [0, 0, 1, true][rnd(4)], g: ['', undefined, 'Genres', '🎬'][rnd(4)], s: Array.from({ length: rnd(4) }, () => pool[rnd(5)]),
        m: rnd(2) ? Array.from({ length: rnd(5) }, () => [tt(rnd(80) + 1), words[rnd(10)], rnd(2) && 1950 + rnd(80), rnd(2) ? 's' : 'm', rnd(100) / 10]) : undefined })) });
  }
});

test('parity: the real catalog files', { skip: !existsSync(`${root}catalogs_index.json`) && 'no catalogs_index.json yet' }, async () => {
  const real = JSON.parse(readFileSync(`${root}catalogs_index.json`, 'utf8'));
  real.catalogs.forEach((c) => { c.source = null; }); index = real; // rows that fill themselves are in tests/rules.test.mjs
  files = Object.fromEntries(real.catalogs.map((c) => [c.id, JSON.parse(readFileSync(`${root}${c.path}`, 'utf8')).metas]));
  const all = real.catalogs.slice(0, engine.MAX_SOURCES).map((c) => ({ i: c.id, n: c.name, t: c.type, s: [c.id] }));
  await assertParity({ v: 1, n: 'Everything', rows: all });
  await assertParity({ v: 1, n: 'Everything', d: 1, r: 7, y: [1980, 2026], k: 't0-x', rows: all });
  await assertParity({ v: 1, n: 'One merged row', rows: [{ n: 'All', t: 'movie', s: all.map((r) => r.i) }] });
});

test('a switched-off row has no address, and layout never changes the addon id', async () => {
  const off = { v: 1, rows: [{ ...rows[0], o: 1 }, rows[2]] };
  assert.equal((await call(`/c/${pack(off)}/catalog/movie/one.json`)).status, 404);
  const id = async (s) => (await (await call(`/c/${pack(s)}/manifest.json`)).json()).id;
  const grouped = { ...off, gs: { G: 'poster' }, rows: off.rows.map((r) => ({ ...r, g: 'G' })) };
  assert.equal(await id(grouped), await id(off));
  assert.equal(await id(engine.withoutLayout(grouped)), await id(grouped));
});

test('configure opens the studio without reading anything', async () => {
  const p = pack(states['plain rows']);
  for (const [path, want] of [[`/c/${p}/configure`, `${BASE}/#b=${p}`], [`/c/${p}/configure/`, `${BASE}/#b=${p}`], [`/g/${GIST}/configure`, `${BASE}/#g=${GIST}`]]) {
    const res = await call(path);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), want);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  }
  assert.deepEqual(calls, []);
});

test('Gist builds: short cache times, and edits show up at the same address', async () => {
  gist = () => Response.json(states['plain rows']);
  const first = await call(`/g/${GIST}/manifest.json`), row = await call(`/g/${GIST}/catalog/movie/one/skip=0.json`), next = await call(`/g/${GIST}/catalog/movie/one/skip=9.json`);
  for (const res of [first, row, next]) assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
  assert.equal((await row.json()).metas.length, 29);
  assert.equal(ttls[GIST_URL]['200-299'], 300);
  assert.equal(ttls[GIST_URL]['300-599'], 0);
  gist = () => Response.json({ v: 1, n: 'Edited', rows: [rows[2]] });
  assert.equal((await (await call(`/g/${GIST}/manifest.json`)).json()).name, 'Queued: Edited');
  assert.equal((await call(`/g/${GIST}/catalog/movie/one.json`)).status, 404);
  broken.add('catalog/test/gamma.json');
  assert.equal((await call(`/g/${GIST}/catalog/series/three.json`)).headers.get('cache-control'), 'public, max-age=60');
});

test('Gist problems are clear JSON errors', async () => {
  const cases = [[() => new Response('404', { status: 404 }), 404], [() => new Response('x', { status: 500 }), 502], [() => { throw new TypeError('network'); }, 502],
    [() => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }), 502], [() => new Response('<html>'), 502], [() => Response.json({ v: 2, rows: [] }), 502],
    [() => Response.json({ v: 1 }), 502], [() => Response.json({ v: 1, n: 'a'.repeat(500000), rows: [] }), 502]];
  for (const [answer, status] of cases) {
    gist = answer;
    const res = await call(`/g/${GIST}/manifest.json`);
    assert.equal(res.status, status);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match((await res.json()).error, /Gist/);
  }
});

test('malformed Gist addresses are a 404 and read nothing', async () => {
  const id = GIST.split('/')[1];
  for (const g of [`a_b/${id}`, `${'a'.repeat(40)}/${id}`, 'user/xyz', `user/${id.toUpperCase()}`, 'user/0123', `user/${id}${id}`, `us%2Fer/${id}`, `user/..%2f${id}`, `user@evil/${id}`]) {
    for (const end of ['manifest.json', 'configure']) assert.equal((await call(`/g/${g}/${end}`)).status, 404, g);
  }
  assert.deepEqual(calls, []);
});

test('links survive "+" as space, percent-encoding and query strings', async () => {
  let packed = '', n = 0;
  while (!packed.includes('+')) packed = pack({ v: 1, n: `Plus ${n++}`, rows });
  const want = await (await call(`/c/${packed}/manifest.json`)).json();
  for (const form of [packed.replaceAll('+', '%20'), encodeURIComponent(packed)]) {
    const res = await call(`/c/${form}/manifest.json?x=1`);
    assert.deepEqual(await res.json(), want);
  }
});

test('extras: skip=0 is the row, skip>0 is empty, unknown extras are ignored', async () => {
  const p = `/c/${pack(states['plain rows'])}/catalog/movie/one`;
  const get = async (x) => (await (await call(p + x)).json()).metas.length;
  const full = await get('.json');
  assert.equal(full, 29);
  assert.equal(await get('/skip=0.json'), full);
  assert.equal(await get('/genre=Drama.json'), full);
  assert.equal(await get('.json?skip=100'), full);
  assert.equal(await get('/skip=100.json'), 0);
  assert.equal(await get('/genre=Drama&skip=20.json'), 0);
});

test('bad links are a 400 with CORS and read nothing', async () => {
  const good = pack(states['plain rows']);
  const bad = ['x', '%E0%A4%A', '%00', 'AAAA', '....', good.slice(0, 40), pack('null'), pack('[]'), pack('{"v":2,"rows":[]}'), pack('{"v":1}'),
    pack('{"v":1,"rows":{}}'), 'A'.repeat(20000),
    pack({ v: 1, n: 'a'.repeat(3e6), rows: [] }), pack({ v: 1, rows: Array(5000).fill({}) })];
  for (const b of bad) {
    const res = await call(`/c/${b}/manifest.json`);
    assert.equal(res.status, 400, b.slice(0, 60));
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(typeof (await res.json()).error, 'string');
  }
  assert.deepEqual(calls, []);
});

test('unknown rows, wrong types and unknown addresses are a JSON 404', async () => {
  const p = pack(states['plain rows']);
  for (const path of [`/c/${p}/catalog/movie/nope.json`, `/c/${p}/catalog/series/one.json`, `/c/${p}/catalog/movie/constructor.json`, `/c/${p}/stream/movie/tt1.json`, `/c/${p}`, '/c//manifest.json', '/favicon.ico']) {
    const res = await call(path);
    assert.equal(res.status, 404, path);
    assert.ok((await res.json()).error);
  }
});

test('only needed sources are read', async () => {
  const names = () => calls.map((u) => u.split('/').pop()).sort();
  await call(`/c/${pack({ v: 1, rows })}/catalog/series/three.json`);
  assert.deepEqual(names(), ['catalogs_index.json', 'gamma.json']);
  calls = [];
  await call(`/c/${pack({ v: 1, d: 1, rows })}/catalog/movie/one.json`);
  assert.deepEqual(names(), ['alpha.json', 'catalogs_index.json']);
  calls = [];
  await call(`/c/${pack({ v: 1, d: 1, rows })}/manifest.json`);
  assert.deepEqual(names(), ['catalogs_index.json']);
});

test('over the source limit: capped, and the requested row keeps its own titles', async () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ i: `r${i}`, s: [`many-${i}`] }));
  const res = await call(`/c/${pack({ v: 1, d: 1, rows: many })}/catalog/movie/r59.json`);
  assert.equal(calls.length, engine.MAX_SOURCES + 1);
  assert.equal((await res.json()).metas.length, 2);
});

test('a failing source is an empty source with a short cache time', async () => {
  broken.add('catalog/test/beta.json');
  const packed = pack(states['dedupe across rows']);
  const want = engine.compile(engine.decodeState(packed), { ...files, beta: [] })[1];
  const res = await call(rowPath(packed, want));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
  assert.deepEqual(await res.json(), plain({ metas: want.metas }));
  const fine = await call(`/c/${packed}/catalog/movie/one.json`);
  assert.equal(fine.headers.get('cache-control'), 'public, max-age=3600');
});

test('index failure is 502, missing CATALOG_BASE is 500', async () => {
  const path = `/c/${pack(states['plain rows'])}/manifest.json`;
  broken.add('catalogs_index.json');
  assert.equal((await call(path)).status, 502);
  broken.clear(); index = { catalogs: [] };
  assert.equal((await call(path)).status, 502);
  for (const env of [{}, undefined, { CATALOG_BASE: 'https://<user>.github.io/queued' }]) {
    const res = await worker.fetch(new Request(`https://w.example${path}`), env);
    assert.equal(res.status, 500);
    assert.match((await res.json()).error, /CATALOG_BASE/);
  }
});

test('index paths that leave the pool are never read', async () => {
  index.catalogs = ['https://evil.example/a.json', '//evil.example/a.json', '../secret.json', 'catalog/../x/a.json', '/catalog/a/b.json', null].map((path, i) => ({ id: `p${i}`, path }));
  const res = await call(`/c/${pack({ v: 1, rows: [{ i: 'a', s: ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'] }] })}/catalog/movie/a.json`);
  assert.deepEqual(await res.json(), { metas: [] });
  assert.equal(calls.length, 1);
});

test('OPTIONS, HEAD, other methods and health', async () => {
  const path = `/c/${pack(states['plain rows'])}/manifest.json`;
  const pre = await call(path, { method: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  const head = await call(path, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.match(head.headers.get('content-type'), /application\/json/);
  assert.equal((await call(path, { method: 'POST' })).status, 405);
  assert.equal((await (await call('/')).json()).ok, true);
});

test('the tiles address answers every file the engine makes, with covers', async () => {
  index.catalogs[0].cover = true;
  const raw = { v: 1, n: 'Tiles', d: 1, gs: { Genres: 'poster' }, rows: [
    { i: 'loose', n: 'Loose', t: 'movie', s: ['alpha'], a: 'wide' }, { i: 'a', n: 'Alpha', t: 'movie', s: ['alpha'], g: 'Discover' }, { i: 'off', n: 'Off', t: 'movie', s: ['beta'], g: 'Discover', o: 1 },
    { i: 'b', n: 'Both', t: 'movie', s: ['alpha', 'beta'], g: 'Genres' }, { i: 'c', n: 'Mine', t: 'series', s: [], m: [[tt(5), 'Five', 2001, 's', 0]], g: 'Genres' }, { i: 'g', n: 'Gamma', t: 'series', s: ['gamma'], a: 'square', g: 'Discover', c: '/covers/drawn/1abc.jpg' }, { i: 'h', n: 'Photo', t: 'movie', s: ['alpha'], g: 'Discover', c: 'https://pics.example/a.jpg' }] };
  const packed = pack(raw), state = engine.decodeState(packed), all = engine.tilesFiles(state, files, index.addon, { index, site: BASE });
  assert.equal(all.length, 1 + 1 + 2 + 5);
  for (const f of all) { const res = await call(`/c/${packed}/${f.path}`); assert.equal(res.status, 200, f.path); assert.deepEqual(await res.json(), plain(f.body), f.path); }
  assert.equal(all.find((f) => f.path.endsWith('queued.a.json')).body.meta.poster, `${BASE}/covers/wide/alpha.jpg`);
  const pic = (id) => all.find((f) => f.path.endsWith(`queued.${id}.json`)).body.meta.poster; assert.equal(pic('g'), `${BASE}/covers/drawn/1abc.jpg`); assert.equal(pic('h'), 'https://pics.example/a.jpg');
  // A tile is not also a row there, and the ordinary address knows nothing about tiles.
  assert.equal((await call(`/c/${packed}/tiles/catalog/movie/a.json`)).status, 404);
  assert.equal((await call(`/c/${packed}/meta/movie/queued.a.json`)).status, 404);
  assert.equal((await call(`/c/${packed}/tiles/meta/movie/queued.off.json`)).status, 404);
  await assertParity(raw);
  gist = () => Response.json(raw);
  const m = await (await call(`/g/${GIST}/tiles/manifest.json`)).json();
  assert.equal(m.id, `${engine.fixedId(index.addon, 'g' + GIST.split('/')[1])}.tiles`);
  assert.deepEqual(m.catalogs.map((c) => c.name), ['Loose', 'Discover', 'Genres']);
});

test('both Wrangler files deploy the same Worker', async () => {
  const { readFileSync } = await import('node:fs');
  const [top, own] = ['../wrangler.toml', '../worker/wrangler.toml'].map((p) => { const s = readFileSync(new URL(p, import.meta.url), 'utf8'); return s.slice(s.indexOf('name = ')); });
  assert.equal(top.replace('"worker/worker.js"', '"worker.js"'), own);
});
