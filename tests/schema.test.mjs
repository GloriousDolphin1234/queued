import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { manifestProblems, catalogProblems } from './rules.mjs';
const Q = createRequire(import.meta.url)('../assets/engine.js');

const root = new URL('../', import.meta.url), read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));
const index = read('catalogs_index.json'), manifest = () => read('manifest.json');
const errors = (f) => f.filter((x) => x.level === 'error').map((x) => x.text);

test('the index is consistent', () => {
  assert.equal(index.schema, 1);
  for (const k of ['id', 'name', 'version', 'description']) assert.ok(index.addon[k], `addon.${k}`);
  for (const [k, v] of Object.entries(index.addon.support || {})) assert.ok(['kofi', 'githubSponsors'].includes(k) && /^[\w-]*$/.test(v), `addon.support.${k} must be a name, not an address`);
  if (index.addon.worker) assert.match(index.addon.worker, /^https:\/\//);
  assert.ok(!Number.isNaN(Date.parse(index.updated)));
  const cats = index.categories.map((c) => c.id), ids = index.catalogs.map((c) => c.id);
  assert.equal(new Set(cats).size, cats.length); assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length >= 16, 'at least 16 rows');
  assert.ok(!cats.includes('movie') && !cats.includes('series'), 'these names belong to the mirrors');
  for (const c of index.catalogs) {
    assert.match(c.id, /^[a-z0-9-]+$/); assert.ok(['movie', 'series'].includes(c.type), c.id); assert.ok(cats.includes(c.category), `${c.id}: unknown category`);
    assert.ok(c.name && c.description, `${c.id}: name and description`); assert.equal(typeof c.default, 'boolean');
    assert.equal(c.path, `catalog/${c.category}/${c.id}.json`);
  }
  for (const c of cats) assert.ok(index.catalogs.some((x) => x.category === c), `category ${c} has no rows`);
});

for (const c of index.catalogs) test(`${c.path} is valid`, () => {
  const body = read(c.path);
  assert.deepEqual(Object.keys(body), ['metas']);
  assert.ok(body.metas.length > 0); assert.equal(body.metas.length, c.count, 'count in the index');
  assert.deepEqual(catalogProblems(body), []);
  assert.deepEqual(errors(Q.validateMetas(body.metas, true)), []);
  for (const m of body.metas) { assert.equal(m.type, c.type, `${m.name} has the wrong type`); assert.match(m.releaseInfo, /^\d{4}/, `${m.name}: releaseInfo`); }
});

test('no stray files: every catalog file is a source or a mirror', () => {
  const found = readdirSync(new URL('catalog/', root), { recursive: true }).map((p) => `catalog/${p.replaceAll('\\', '/')}`).filter((p) => p.endsWith('.json')).sort();
  const want = [...index.catalogs.map((c) => c.path), ...index.catalogs.filter((c) => c.default).map((c) => `catalog/${c.type}/${c.id}.json`)].sort();
  assert.deepEqual(found, want);
});

test('mirrors are equal to their sources', () => {
  for (const c of index.catalogs.filter((x) => x.default)) assert.deepEqual(read(`catalog/${c.type}/${c.id}.json`), read(c.path), c.id);
});

test('the root manifest works out of the box', () => {
  const root = manifest();
  assert.deepEqual(manifestProblems(root), []);
  assert.deepEqual(errors(Q.validateManifest(root)), []);
  assert.equal(root.id, index.addon.id); assert.equal(root.name, index.addon.name); assert.equal(root.version, index.addon.version);
  assert.deepEqual(root.catalogs.map(({ id, type, name }) => ({ id, type, name })), index.catalogs.filter((c) => c.default).map(({ id, type, name }) => ({ id, type, name })));
  assert.ok(root.catalogs.length > 0);
});

test('Pages serves the files as they are', () => { assert.equal(readFileSync(new URL('.nojekyll', root), 'utf8').trim(), ''); });
