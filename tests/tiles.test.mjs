import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../assets/tiles.js');

const SHAPES = { poster: [600, 900], wide: [1280, 720], square: [800, 800] };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const NASTY = '<script>alert("x")</script> & \'co\' \u0000\ud800';
const EVERY = [
  ...T.STYLES.flatMap((s) => [{ theme: s.id }, { theme: s.id, service: 'netflix', label: 'Label', corner: 'New', accent: '#123456', accent2: '#fedcba', size: 170, letters: 'upper', texture: 100, dark: 100 }, { theme: s.id, picture: PNG, zoom: 200, px: 0, py: 100 }]),
  ...T.ERAS.map((e) => ({ theme: 'decade', era: e.id })), ...T.EMBLEMS.map((e) => ({ theme: 'shapes', emblem: e.id })), ...T.FONTS.map((f) => ({ theme: 'bigtype', font: f.id })),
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
  assert.deepEqual(T.STYLES.map((s) => s.id), ['collage', 'shapes', 'grain', 'spotlight', 'bigtype', 'duotone', 'tube', 'ticket', 'mesh', 'marquee', 'decade', 'laurel', 'wall', 'scene', 'service', 'photo']);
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
    assert.doesNotMatch(s.replace('http://www.w3.org/2000/svg', '').replace(/data:(image\/(png|webp|jpeg)|font\/woff2);base64,[A-Za-z0-9+/=]+/g, ''), /https?:|data:|url\((?!#|"?\)|'?\))/, what);
    assert.doesNotMatch(s, /feTurbulence|feDisplacementMap|fe\w*Lighting/, `${what} uses a filter that Safari draws differently`);
    const own = ids(s);
    assert.equal(new Set(own).size, own.length, what);
    for (const id of own) { assert.ok(!seen.has(id), id); seen.add(id); }
    for (const [, ref] of s.matchAll(/url\(#([^)]+)\)/g)) assert.ok(own.includes(ref), `${what} points at ${ref}`);
    assert.equal(plain(T.svg({ ...o, shape, ...more })), plain(s), what);
  }
});

test('seeds change the picture', () => {
  for (const theme of ['wall', 'grain', 'mesh']) assert.notEqual(plain(T.svg({ theme, seed: 1 })), plain(T.svg({ theme, seed: 2 })), theme);
  for (const theme of ['shapes', 'grain', 'mesh', 'wall']) assert.notEqual(plain(T.svg({ theme, title: 'Hi' })), plain(T.svg({ theme, title: 'Hi', shuffle: 3 })), theme);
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
  T.putArt('https://image.tmdb.org/t/p/w500/a.jpg', { src: PNG, w: 300, h: 200 }); assert.ok(T.svg({ theme: 'spotlight', picture: 'https://image.tmdb.org/t/p/w500/a.jpg' }).includes(PNG));
  for (const photo of ['https://x.test/a.png', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA"/><script>', `${PNG}\n`, 'javascript:1', 5, {}]) assert.ok(!T.svg({ theme: 'photo', photo }).includes(String(photo)) || photo === 5);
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

test('a genre scene without a genre becomes another style', () => {
  const drawn = (o) => plain(T.svg({ shape: 'wide', ...o }));
  assert.equal(drawn({ theme: 'scene', title: 'Horror nights' }), drawn({ theme: 'scene', title: 'Horror nights', scene: 'horror' }));
  for (const title of ['Trending movies', 'Friday picks', 'Zebra']) assert.match(drawn({ theme: 'scene', title }), new RegExp(title.split(' ')[0]));
  assert.notEqual(T.suggest({ name: 'Zebra', group: 'Genres' }).theme, 'scene');
});

test('fields clean what they are given', () => {
  const names = T.FIELDS.map(([k]) => k); assert.equal(new Set(names).size, names.length);
  const good = { theme: 'grain', title: 'Hi', showTitle: false, font: 'serif', size: 120, align: 'left', place: 'top', letters: 'upper', accent: '#abcdef', picture: PNG, zoom: 150, community: 'grainy/netflix', shuffle: 4 };
  assert.deepEqual(T.tidy(good), good);
  assert.deepEqual(T.tidy({ theme: 'constructor', font: 'x', align: 'up', accent: 'red', picture: 'https://evil.test/a.png', community: '../../x', service: 'toString', other: 1, showTitle: 'no' }), {});
});

test('community packs: files exist, makers are named, sets fit the rows', () => {
  let bytes = 0;
  for (const p of T.PACKS) {
    assert.ok(p.name && /^https:/.test(p.link)); const pack = JSON.parse(readFileSync(new URL(`../covers-community/${p.id}/pack.json`, import.meta.url))); assert.ok(pack.creator && pack.link && pack.license);
    for (const i of p.items) for (const shape of i[3]) bytes += statSync(new URL(`../covers-community/${p.id}/${i[0]}.${shape}.webp`, import.meta.url)).size;
  }
  assert.ok(bytes < 12e6);
  const kinds = (id) => { const n = {}; T.PACKS.find((p) => p.id === id).items.forEach((i) => { n[i[2]] = (n[i[2]] || 0) + 1; }); return n; };
  assert.deepEqual(kinds('grainy'), { Services: 15, 'Studios and channels': 11, Discover: 10, Anime: 6, 'Service movies and shows': 30, Genres: 19, Decades: 18, 'Anime decades': 9, 'Letterboxd lists': 10 });
  assert.deepEqual(T.PACKS.map((p) => [p.id, p.items.length, p.count]), [['grainy', 128, 188], ['jeor', 122, 122]]);
  for (const p of T.PACKS) assert.equal(new Set(p.items.map((i) => i[0])).size, p.items.length);
  assert.ok(!T.PACKS[1].items.some((i) => /ecchi|erotica|hentai/i.test(i[0])));
  const best = (name) => ((T.matchSet('grainy', [{ id: 'x', name, s: [] }]).x || {}).community || '').split('/')[1];
  for (const [name, id] of Object.entries({ 'Best of the 80s': '1980s', '80s anime': 'anime-1980s', Horror: 'horror', 'Under 90 minutes': 'under-90-minutes', 'Netflix movies': 'netflix-movies' })) assert.equal(best(name), id, name);
  const set = T.matchSet('grainy', [{ id: 'a', name: 'Netflix', s: ['streaming-netflix'] }, { id: 'b', name: 'Zebra', s: [] }]);
  assert.match(set.a.community, /^grainy\/netflix/); assert.equal(set.b, undefined);
});

test('the 2020s belong to the decades, and covers under an anime heading are told apart', () => {
  for (const [name, era] of [['2020s', '20s'], ['Best of the 20s', '20s'], ['2010s', '10s'], ['90s', '90s']]) { const c = T.suggest({ name, group: 'Decades' }); assert.equal(c.theme, 'decade'); assert.equal(c.era, era); }
  assert.notEqual(T.suggest({ name: '1920s' }).theme, 'decade');
  const set = ['Best anime', 'New anime', 'Anime movies', 'Action anime', 'Romance anime', 'Fantasy anime', '90s anime', 'Studio Ghibli'].map((name) => T.suggest({ name, group: 'Anime' }));
  assert.ok(set.every((c) => c.scene === 'anime' && c.showTitle)); assert.equal(new Set(set.map((c) => String(c.tint))).size, set.length);
  assert.equal(T.suggest({ name: 'Crunchyroll', group: 'Anime' }).service, 'crunchyroll');
});
test('long and short names of a set share a size, and gold logos are shaded across the logo', () => {
  const size = (title) => +/font-size="([\d.]+)"/.exec(T.svg({ theme: 'duotone', title, size: 66, font: 'serif', letters: 'none', shape: 'wide' }))[1]; assert.equal(size('Drama'), size('Fantasy anime'));
  assert.match(T.svg({ theme: 'laurel', service: 'hulu', title: 'Hulu', showTitle: false, shape: 'wide' }), /<linearGradient id="[^"]+" href="#[^"]+" gradientTransform=/);
});
