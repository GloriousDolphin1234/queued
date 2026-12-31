import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url));

test('every catalog marked "cover" has its three JPEGs', () => {
  for (const c of JSON.parse(read('catalogs_index.json')).catalogs.filter((x) => x.cover === true).concat([1, 2, 3, 4, 5, 6].map((n) => ({ id: `plain-${n}` })))) {
    for (const shape of ['wide', 'poster', 'square']) {
      const file = `covers/${shape}/${c.id}.jpg`, b = read(file);
      assert.ok(b.length > 1000, `${file} is empty`);
      assert.equal(b.subarray(0, 3).toString('hex'), 'ffd8ff', `${file} is not a JPEG`);
      assert.equal(b.subarray(-2).toString('hex'), 'ffd9', `${file} is cut off`);
    }
  }
});

test('covers drawn ahead: every key has its picture and its design, and nothing is left over', () => {
  const at = new URL('../covers/drawn/', import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, at), 'utf8')), keys = json('list.json'), looks = json('looks.json');
  assert.ok(keys.length > 300); assert.deepEqual(Object.keys(looks).sort(), keys); assert.deepEqual(readdirSync(at).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)).sort(), keys);
  for (const k of keys) { assert.match(k, /^[a-z0-9]+$/); assert.ok(!/https?:|data:/.test(JSON.stringify(looks[k])), k); }
});
