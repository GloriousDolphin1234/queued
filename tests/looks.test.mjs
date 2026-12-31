import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const L = require('../assets/looks.js'), R = require('../assets/rules.js'), Y = require('../assets/themes.js');
const head = JSON.parse(file('titles/tags.json')), text = { movie: file('titles/movie.txt'), series: file('titles/series.txt') }, { catalogs } = JSON.parse(file('catalogs_index.json'));

test('every row and cover of every look fills itself', () => {
  for (const l of L.LIST) for (const x of l.rows.flatMap((r) => (r.g ? r.of.map((o) => (Array.isArray(o) ? o : [o, o])) : [r]))) {
    if (catalogs.some((c) => R.plain(c.name) === R.plain(x[1]))) continue;
    const p = R.parse(x[1], head); assert.deepEqual(p.left, [], `${l.name}: ${x[1]}`); assert.ok(R.rules(p).reduce((n, q) => n + R.choose(q, head, text[R.read(q).kind], 20).length, 0) >= 8, `${l.name}: ${x[1]}`);
  }
});
test('looks are complete and differ from each other', () => {
  for (const l of L.LIST) { assert.ok(Y.unpack(Y.pack(l.wear)), l.id); assert.ok(l.rows.some((r) => r.g) && l.rows.length >= 7 && l.rows.length <= 12, l.id); for (const r of l.rows) assert.ok(['wide', 'poster', 'square'].includes(r.g ? r.shape : r[2])); }
  assert.equal(new Set(L.LIST.map((l) => JSON.stringify(l.wear))).size, L.LIST.length);
  assert.ok(!/continue watching|trending now|top 10|new on |because you/i.test(JSON.stringify(L.LIST)), 'names are our own');
});
test('"like Netflix" is a look, "Netflix" is a row, and an unclear one is both', () => {
  const sure = { 'like netflix': 'netflix', 'Make it like Apple TV': 'appletv', 'copy how disney+ looks': 'disney', 'netflix style': 'netflix', 'i want it to look like HBO Max': 'max', 'prime video vibes': 'prime', 'same layout as Disney Plus': 'disney' };
  for (const [t, id] of Object.entries(sure)) { const x = L.read(t); assert.ok(x && x.sure && x.look.id === id, t); }
  for (const t of ['netflix home screen', 'shows like netflix']) { const x = L.read(t); assert.ok(x && !x.sure, t); }
  for (const t of ['Netflix', 'netflix comedies', 'apple tv', 'movies like heat', 'mad max', '', 'disney movies', 'anime']) assert.equal(L.read(t), null, t);
});
