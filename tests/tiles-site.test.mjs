// The site's own tiles address (written by update_catalogs.py) must be what assets/engine.js makes of the same build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const Q = createRequire(import.meta.url)('../assets/engine.js'), read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
test('the tiles the site ships match the engine', () => {
  const index = read('catalogs_index.json'), by = new Map(index.catalogs.map((c) => [c.id, c])), gs = {}, sources = {};
  const rows = index.tiles.flatMap((g) => { gs[g.name] = g.shape; return g.rows.map((id) => { sources[id] = read(by.get(id).path).metas; return { i: id, n: by.get(id).name, t: by.get(id).type, s: [id], g: g.name }; }); });
  const files = Q.tilesFiles({ v: 1, n: 'x', gs, rows }, sources, index.addon, { index, site: index.addon.site });
  for (const f of files.slice(1)) assert.deepEqual(read(f.path), JSON.parse(JSON.stringify(f.body)), f.path);
  const made = files[0].body, shipped = read('tiles/manifest.json');
  assert.deepEqual(shipped.catalogs.slice(index.loose.length), made.catalogs); assert.deepEqual(shipped.resources, made.resources); assert.deepEqual(Q.validateManifest(shipped), []);
});
