import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { THEMES, svg } = createRequire(import.meta.url)('../assets/covers.js');

const SHAPES = { poster: [600, 900], wide: [1280, 720], square: [800, 800] };
const TITLES = ['Epic', 'Mind-Bending Sci-Fi', '<script>alert("x")</script> & \'co\'', '今夜は眠れない 深夜アニメ特集', 'Ünïcödé 🍿👩‍🚀 night', 'W'.repeat(300), '', 'bad \u0000\u0008 \ud800 end'];
const plain = (s) => s.replace(/(\W)q[0-9a-z]+-(\w+)/g, '$1ID-$2');

// Small well-formedness check: every tag closes in order, no stray < or &.
function wellFormed(xml) {
  const open = [];
  const rest = xml.replace(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g, (_, close, name, attrs, self) => {
    if (close) assert.equal(open.pop(), name); else if (!self) open.push(name);
    const names = [...attrs.matchAll(/\s([\w:-]+)="/g)].map((m) => m[1]);
    assert.equal(new Set(names).size, names.length, `duplicate attribute in <${name}${attrs}>`);
    return '';
  });
  assert.deepEqual(open, []);
  assert.doesNotMatch(rest, /[<>]/);
  assert.doesNotMatch(xml, /&(?!(amp|lt|gt|quot|#39);)/);
}

test('there are at least 12 themes with unique ids and names, including the five promised ones', () => {
  assert.ok(THEMES.length >= 12);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
  const names = THEMES.map((t) => t.name).join('|');
  for (const n of ['Holographic foil', 'Neon noir', 'IMAX letterbox', 'Minimalist Swiss', 'Anime grid']) assert.ok(names.includes(n), n);
});

for (const { id: theme } of THEMES) test(`${theme}: valid, standalone, safe and deterministic`, () => {
  for (const [shape, [w, h]] of Object.entries(SHAPES)) for (const title of TITLES) for (const extra of [{}, { label: 'Label <b> & more', accent: '#3c8' }]) {
    const s = svg({ theme, title, shape, seed: 'a', ...extra });
    assert.match(s, new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"`));
    wellFormed(s);
    assert.doesNotMatch(s, /NaN|undefined|Infinity|null/);
    assert.doesNotMatch(s, /[\u0000-\u0008]|<script|<image|<foreignObject|@import/);
    assert.doesNotMatch(s.replace('http://www.w3.org/2000/svg', ''), /https?:|url\((?!#)/);
    const ids = [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const [, r] of s.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(r), `missing ${r}`);
    assert.ok(s.length < 200000, `${s.length} characters`);
  }
  const a = svg({ theme, title: 'Same', seed: 7 }), b = svg({ theme, title: 'Same', seed: 7 }), other = svg({ theme, title: 'Same', seed: 8 });
  assert.equal(plain(a), plain(b));
  assert.notEqual(plain(a), plain(other));
  const idsOf = (s) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(!idsOf(a).some((x) => idsOf(b).includes(x)), 'two covers on one page must not share ids');
});

test('an unsafe accent, unknown theme and unknown shape fall back quietly', () => {
  const s = svg({ theme: 'constructor', shape: 'toString', title: 'x', accent: '"/><script>' });
  assert.doesNotMatch(s, /script/); assert.match(s, /width="600"/);
  assert.match(svg(), /^<svg/);
});
