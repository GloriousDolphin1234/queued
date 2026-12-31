import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Y = require('../assets/themes.js'), T = require('../assets/tiles.js');
const { catalogs } = JSON.parse(readFileSync(new URL('../catalogs_index.json', import.meta.url), 'utf8'));
const ROWS = [...catalogs.map((c) => ({ id: c.id, name: c.name })), ...['Hidden gems', 'Tom Hanks', 'Greta Gerwig', 'Best of the 50s', 'MUBI', 'A very long name for a row that somebody typed', 'Å', ''].map((name, i) => ({ id: `own-${i}`, name }))];
const SHAPES = ['wide', 'poster', 'square'], STILL = ['https://images.metahub.space/background/medium/tt0111161/img'], ids = Y.LIST.map((t) => t.id);
const defaults = (r) => T.suggest({ name: r.name, sources: [r.id] }), cover = (look, r, i = 0, more = {}) => Y.coverFor(look, r, i, ROWS.length, { defaults: defaults(r), ...more });
const layout = ({ title, service, scene, emblem, showTitle, posters, logoSize, size, align, place, ...x }) => JSON.stringify(x);

test('the list is short, named and complete', () => {
  assert.ok(ids.length >= 10 && ids.length <= 13); assert.equal(new Set(ids).size, ids.length); assert.equal(new Set(Y.LIST.map((t) => t.name)).size, ids.length);
  for (const t of Y.LIST) { assert.match(t.id, /^[a-z]+$/); assert.ok(t.note && t.run.length > 1 && t.fonts.includes(t.font), t.id); for (const f of t.fonts) assert.ok(T.FONTS.some((x) => x.id === f), f); assert.ok(Y.swatches({ theme: t.id }).every((h) => /^#[0-9a-f]{6}$/.test(h))); }
});

test('covers hold clean fields only and repeat exactly', () => {
  for (const id of ids) for (const [i, r] of ROWS.entries()) for (const shape of SHAPES) {
    const c = cover(id, r, i, { shape, posters: STILL }); assert.deepEqual(c, T.tidy(c)); assert.deepEqual(c, cover(id, r, i, { shape, posters: STILL }));
    assert.equal(c.shape, shape); assert.equal(typeof c.showTitle, 'boolean'); assert.ok(!c.community && !c.photo && !c.picture);
  }
});

test('neighbours never share their colours', () => {
  for (const id of ids) for (const colour of ['', '#2a6fd6', '#d9a02a']) for (let i = 0; i < 40; i++) assert.notEqual(layout(cover({ theme: id, colour }, ROWS[0], i)), layout(cover({ theme: id, colour }, ROWS[0], i + 1)), `${id} ${colour} ${i}`);
});

test('services show their logo, never a typed name; other rows show their name', () => {
  for (const id of ids) for (const [i, r] of ROWS.entries()) for (const stills of [true, false]) {
    const c = cover(id, r, i, { shape: 'wide', stills }), svg = T.svg(c), text = [...svg.matchAll(/<t(?:span|ext)[^>]*>([^<]+)</g)].map((m) => m[1]).join(' ').toLowerCase();
    if (/^streaming-/.test(r.id) || r.name === 'MUBI') { assert.ok(c.service, r.id); assert.match(svg, /<g transform="translate\([^"]+scale/); assert.ok(!text.includes(r.name.toLowerCase()), `${id} types ${r.name}`); }
    else if (r.name) { assert.ok(!c.service); assert.ok(c.showTitle); assert.ok(id === 'mono' || text.includes(r.name.split(' ')[0].toLowerCase().replace('&', '&amp;')), `${id} leaves out ${r.name}`); }
    assert.doesNotMatch(svg.replace(/base64,[A-Za-z0-9+/=]+/g, ''), /NaN|undefined/);
  }
});

test('names read: 3 to 1 or better in every theme, row and shape, in any colour', () => {
  for (const id of ids) for (const [i, r] of ROWS.entries()) for (const shape of SHAPES) for (const colour of ['', ...(shape === 'wide' ? [...Y.COLOURS.map((c) => c.hex), '#ffff00', '#000000', '#ffffff', '#808080', '#00ff00'] : [])]) {
    const c = cover({ theme: id, colour }, r, i, { shape }), q = Y.reads(c); assert.ok(q.ratio >= 3, `${id} ${colour} ${r.id} ${shape}: ${q.ink} on ${q.ground} is ${q.ratio.toFixed(2)}`);
  }
});

test('colour and lettering are respected', () => {
  for (const id of ids) {
    const r = ROWS[0], plain = cover(id, r), c = cover({ theme: id, colour: '#1f6ad8', font: 'mono' }, r); assert.equal(c.font, 'mono'); assert.notEqual(layout({ ...c, font: '' }), layout({ ...plain, font: '' }), id);
    assert.deepEqual(cover(id, r, 0, { colour: '#1f6ad8', font: 'mono' }), c); assert.deepEqual(cover({ theme: id, colour: 'red', font: 'nope' }, r), plain);
    assert.notEqual(cover({ theme: id, font: 'script' }, r).letters, 'upper');
  }
});

test('surprise is repeatable, coherent and never the theme before', () => {
  let last = null; const seen = new Set();
  for (let i = 0; i < 400; i++) { const x = Y.surprise(i, last); assert.deepEqual(x, Y.surprise(i, last)); if (last) assert.notEqual(x.theme, last.theme); const t = Y.LIST.find((y) => y.id === x.theme); assert.ok(t.fonts.includes(x.font)); assert.deepEqual(Y.unpack(Y.pack(x)), x); seen.add(x.theme); last = x; }
  assert.equal(seen.size, ids.length);
});

test('matching a cover keeps its look and drops its words and picture', () => {
  const src = { theme: 'tube', title: 'Mine', label: 'New', accent: '#ff8a2a', font: 'script', size: 80, picture: 'none', posters: STILL }, look = Y.fromCover(src);
  assert.deepEqual(look, { theme: 'match', cover: { theme: 'tube', font: 'script', size: 80, accent: '#ff8a2a' } });
  const c = cover(look, ROWS[1]); assert.equal(c.theme, 'tube'); assert.equal(c.accent, '#ff8a2a'); assert.equal(c.title, ROWS[1].name); assert.ok(!c.label && !c.picture);
  assert.equal(cover(look, { id: 'streaming-netflix', name: 'Netflix' }).service, 'netflix');
  assert.equal(Y.fromCover({ community: 'jeor/action' }), null); assert.equal(Y.fromCover(null), null); assert.equal(Y.fromCover({ theme: 'nope' }), null);
  const bare = (s) => s.replace(/\bt[0-9a-z]+-/g, 'k-'); // a cover that names no colour: the colours tiles.js picked for it are found again
  for (const theme of ['collage', 'grain', 'bigtype', 'tube', 'ticket', 'mesh', 'marquee', 'laurel', 'wall', 'shapes', 'spotlight', 'duotone']) for (const seed of ['a', 'b', 'c', 'trending-movies', 'x1']) for (const title of ['Zebra', 'Netflix']) {
    const { cover: k } = Y.fromCover({ theme, title, seed }); assert.ok(k.accent, theme); assert.equal(bare(T.svg({ ...k, title, seed, shape: 'wide' })), bare(T.svg({ theme, title, seed, shape: 'wide' })), `${theme} ${seed} ${title}`);
  }
  for (const s of T.STYLES) for (const [i, r] of ROWS.entries()) { const y = Y.fromCover({ theme: s.id, title: 'Best of the 80s', seed: 'q' }), c2 = cover(y, r, i); assert.deepEqual(c2, T.tidy(c2)); assert.doesNotMatch(T.svg(c2).replace(/base64,[A-Za-z0-9+/=]+/g, ''), /NaN|undefined/); assert.deepEqual(Y.unpack(Y.pack(y)), y, s.id); }
});

test('codes are short, exact and safe on garbage', () => {
  assert.equal(Y.pack({ theme: 'neon', colour: '', font: 'tube' }), 'neon'); assert.equal(Y.pack({ theme: 'neon', colour: '#D8342C' }), 'neon.d8342c'); assert.equal(Y.pack({ theme: 'neon', font: 'script' }), 'neon..script');
  const look = { theme: 'match', cover: { theme: 'photo', font: 'serif', size: 90, align: 'left', place: 'top', letters: 'upper', accent: '#112233', accent2: '#445566', bg: '#000000', tint: ['#010203', '#aabbcc'], texture: 0, dark: 100, logoSize: 40, era: '80s' } };
  assert.ok(Y.pack(look).length < 120); assert.deepEqual(Y.unpack(Y.pack(look)), look);
  for (const x of [null, undefined, 7, {}, [], '', '.', 'nope', 'neon.', 'neon..', 'neon.zzz', 'neon.d8342C', 'neon.d8342c.nope', 'neon.d8342c.tube', 'neon..script.x', ' neon', 'neon\n', '__proto__', 'constructor', 'match', 'match.', 'match.nope', 'match.tube.', 'match.tube.zz', 'match.tube.s999', 'match.tube.s090', 'match.tube.s90.s80', 'match.tube.s90.aff0000', 'match.tube.fnope', 'match.constructor', '<script>', 'neon.'.repeat(99), '\ud800']) assert.equal(Y.unpack(x), null, JSON.stringify(x));
  for (const x of [null, 'neon', {}, { theme: 'nope' }, { theme: 'match' }, { theme: 'match', cover: { theme: 'x' } }]) assert.equal(Y.pack(x), '');
  for (const x of [null, undefined, 'nope', {}, { theme: 'match' }]) assert.ok(Y.coverFor(x, null, NaN, 0).theme);
});
test('a studio keeps its own name and its neighbours\' look; the streaming service keeps its logo', () => {
  const T = require('../assets/tiles.js'), r = { id: 'x', name: 'Disney', s: ['~movie.u-disney'], g: 'Studios' }, d = T.suggest({ name: r.name, sources: r.s, group: r.g }); assert.equal(d.service, 'none'); assert.equal(d.theme, T.suggest({ name: 'A24', sources: ['~movie.u-a24'], group: 'Studios' }).theme);
  for (const id of ids) { const c = Y.coverFor(id, r, 0, 4, { defaults: d }); assert.equal(c.service, 'none', id); assert.equal(c.showTitle, true, id); } assert.equal(T.suggest({ name: 'Disney', sources: ['streaming-disney-plus'], group: 'Streaming services' }).service, 'disney');
});
