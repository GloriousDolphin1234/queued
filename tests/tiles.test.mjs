import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../assets/tiles.js');

const SHAPES = { poster: [600, 900], wide: [1280, 720], square: [800, 800] };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const NASTY = '<script>alert("x")</script> & \'co\' \u0000\ud800';
const EVERY = [
  { theme: 'wall' }, { theme: 'wall', accent: '#3c8' }, { theme: 'photo', photo: PNG }, { theme: 'photo' }, { theme: 'service', service: 'not-a-service' },
  ...T.SERVICES.map((s) => ({ theme: 'service', service: s.id })), ...T.SCENES.map((s) => ({ theme: 'scene', scene: s.id })),
];
const ids = (s) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
const plain = (s) => s.replace(/([#"])t[0-9a-z]+-/g, '$1ID-');

function wellFormed(xml) {
  const open = [];
  const rest = xml.replace(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g, (_, close, name, attrs, self) => {
    if (close) assert.equal(open.pop(), name); else if (!self) open.push(name);
    const names = [...attrs.matchAll(/\s([\w:-]+)="/g)].map((m) => m[1]);
    assert.equal(new Set(names).size, names.length, `duplicate attribute in <${name}${attrs.slice(0, 200)}>`);
    return '';
  });
  assert.deepEqual(open, []);
  assert.doesNotMatch(rest, /[<>]/);
  assert.doesNotMatch(xml, /&(?!(amp|lt|gt|quot|#39);)/);
}

test('the lists cover what the client asked for', () => {
  assert.deepEqual(T.STYLES.map((s) => s.id), ['wall', 'service', 'scene', 'photo']);
  for (const id of ['netflix', 'disney', 'prime', 'hulu', 'peacock', 'hbomax', 'appletv', 'paramount', 'crunchyroll', 'mubi', 'starz', 'youtube']) assert.ok(T.SERVICES.some((s) => s.id === id), id);
  for (const id of ['action', 'comedy', 'mystery', 'fantasy', 'horror', 'romance', 'thriller', 'drama', 'scifi', 'animation', 'crime', 'documentary', 'family', 'adventure', 'western', 'war', 'music', 'history', 'anime']) assert.ok(T.SCENES.some((s) => s.id === id), id);
  assert.equal(T.CREDITS.length, T.SERVICES.length);
  for (const c of T.CREDITS) assert.ok(c.name && c.source && /^https:/.test(c.url) && c.licence);
});

for (const [shape, [w, h]] of Object.entries(SHAPES)) test(`${shape}: every style is valid, standalone, safe and repeatable`, () => {
  const seen = new Set();
  for (const o of EVERY) for (const more of [{}, { title: NASTY, showTitle: true, seed: 7 }]) {
    const s = T.svg({ ...o, shape, ...more }), what = JSON.stringify(o).slice(0, 80);
    assert.ok(s.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"`), what);
    wellFormed(s);
    assert.doesNotMatch(s, /NaN|undefined|Infinity|null|\[object/, what);
    assert.doesNotMatch(s, /[\u0000-\u0008]|<script|<foreignObject|@import| on\w+=/, what);
    assert.doesNotMatch(s.replace('http://www.w3.org/2000/svg', '').replaceAll(PNG, ''), /https?:|data:|url\((?!#)/, what);
    const own = ids(s);
    assert.equal(new Set(own).size, own.length, what);
    for (const id of own) { assert.ok(!seen.has(id), id); seen.add(id); }
    for (const [, ref] of s.matchAll(/url\(#([^)]+)\)/g)) assert.ok(own.includes(ref), `${what} points at ${ref}`);
    assert.equal(plain(T.svg({ ...o, shape, ...more })), plain(s), what);
  }
});

test('seeds change the picture', () => {
  for (const theme of ['wall', 'scene']) assert.notEqual(plain(T.svg({ theme, seed: 1 })), plain(T.svg({ theme, seed: 2 })));
});

test('names show on walls only, unless asked', () => {
  const shown = (o) => T.svg({ title: 'Zebra', ...o }).includes('>Zebra<');
  assert.ok(shown({ theme: 'wall' })); assert.ok(!shown({ theme: 'wall', showTitle: false }));
  assert.ok(!shown({ theme: 'scene', scene: 'war' })); assert.ok(shown({ theme: 'scene', scene: 'war', showTitle: true }));
  assert.ok(!shown({ theme: 'service', service: 'hulu' })); assert.ok(shown({ theme: 'service', service: 'hulu', showTitle: true }));
  assert.ok(shown({ theme: 'service', service: 'unknown' }), 'an unknown service falls back to its name');
});

test('long names wrap, shrink and end inside the tile', () => {
  for (const shape of Object.keys(SHAPES)) for (const title of ['Because you watched something with a very long name', 'W'.repeat(300), '日本映画の名作選と深夜アニメ'.repeat(4)]) {
    const s = T.svg({ theme: 'wall', shape, title });
    for (const [, y] of s.matchAll(/<tspan x="[\d.]+" y="(-?[\d.]+)"/g)) assert.ok(y > 0 && y < SHAPES[shape][1], `${shape} ${y}`);
  }
});

test('photo takes image data only', () => {
  assert.ok(T.svg({ theme: 'photo', photo: PNG }).includes(`href="${PNG}"`));
  for (const photo of ['https://x.test/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA"/><script>', `${PNG}\n`, 'javascript:1', 5, {}]) assert.doesNotMatch(T.svg({ theme: 'photo', photo }), /<image/);
});

test('bad input still draws a tile', () => {
  for (const o of [undefined, null, {}, { theme: 'constructor', shape: 'toString', scene: '__proto__', service: 'valueOf' }, { theme: 'service', service: 'constructor' }, { theme: 'scene', scene: 'toString', tint: ['red', 1], accent: '"/>' }]) wellFormed(T.svg(o));
});

test('suggest picks a fitting tile', () => {
  const pick = (name, sources, group) => { const c = T.suggest({ name, sources, group }); return c.theme === 'scene' ? c.scene : c.theme === 'service' ? c.service : c.theme; };
  const cases = { 'Action movies': 'action', 'Netflix originals': 'netflix', 'Trending movies': 'wall', Watchlist: 'wall', 'Disney+': 'disney', 'Prime Video': 'prime', 'HBO Max': 'hbomax', 'Apple TV+': 'appletv', 'Sci-Fi': 'scifi', 'Rom-coms': 'romance', 'Best westerns': 'western', 'World War II': 'war', 'Star Wars': 'scifi', 'Anime series': 'anime', 'True crime documentaries': 'documentary', 'Family night': 'family', 'Stand-up': 'comedy', 'Something else': 'wall', '': 'wall' };
  for (const [name, want] of Object.entries(cases)) assert.equal(pick(name), want, name);
  assert.equal(pick('Friday picks', ['horror-movies', 'horror-series']), 'horror');
  assert.equal(pick('Friday picks', ['horror-movies', 'comedy-movies']), 'wall');
  assert.notEqual(T.suggest({ name: 'Watchlist' }).accent, T.suggest({ name: 'Trending movies' }).accent);
  for (const name of Object.keys(cases)) wellFormed(T.render(T.suggest({ name })));
  assert.equal(pick(null), 'wall'); T.suggest();
});

test('render hands other themes to QueuedCovers', () => {
  const C = require('../assets/covers.js'), theme = C.THEMES[0].id, bare = (s) => s.replace(/([#"])q[0-9a-z]+-/g, '$1ID-');
  assert.equal(bare(T.render({ theme, title: 'Hi', shape: 'wide' })), bare(C.svg({ theme, title: 'Hi', shape: 'wide' })));
  assert.match(T.render({ theme: 'wall', title: 'Hi' }), />Hi</);
});
