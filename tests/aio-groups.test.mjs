import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), S = require('../assets/setups.js'), G = require('../assets/aio-groups.js'), Q = require('../assets/engine.js');
const head = JSON.parse(fs.readFileSync(new URL('../titles/tags.json', import.meta.url))), copy = (x) => JSON.parse(JSON.stringify(x));

// Invented file. SECRET stands for anything private in it.
const SECRET = 'https://addon.example/stremio/0f0f0f0f-1111-2222-3333-444444444444/eyJmYWtl', pic = (n) => `https://pics.example/${n}.png`;
const def = (id, type = 'movie', more = {}) => ({ id, type, name: `Name of ${id}`, source: id.split('.')[0], enabled: true, showInHome: false, ...more });
const src = (id, d, type = 'movie') => ({ catalogId: id, type, name: id, genre: null, ...(d ? { aiometadata: { version: 1, catalog: d } } : {}) });
const tile = (id, title, sources, more = {}) => ({ id, title, shape: 'LANDSCAPE', hideTitle: false, coverImageUrl: pic(id), sources, ...more });
const file = { exportType: 'aiometadataCollections', exportVersion: 1, entries: [
  { kind: 'collection', id: 'g1', title: 'A heading that is much longer than forty letters can be', viewMode: 'ROWS', later: 1, folders: [
    tile('a', 'Comedy', [src('mdblist.1', def('mdblist.1', 'movie', { sourceUrl: SECRET })), src('mdblist.2')]), tile('b', 'Horror', [src('mdblist.1')], { shape: 'POSTER', mergeMode: 'x' }), tile('c', 'Private', [src('custom.z', def('custom.z'))], { coverImageUrl: `${SECRET}/c.png` })] },
  { kind: 'classicRow', id: 'r1', title: 'Line', source: src('tmdb.top', def('tmdb.top')), numbered: true },
  { kind: 'collection', id: 'g2', title: 'Rooms', folders: [tile('d', 'Attic', [src('mdblist.9')], { folders: [tile('e', 'Inner', [src('mdblist.10', def('mdblist.10'))])] })] },
  { kind: 'collection', id: 'g3', title: 'Empty', folders: [] }] };
const load = () => { const setup = S.read(JSON.stringify(file)).setups[0], base = G.bring(setup, head), made = Q.cleanState({ n: 'x', rows: base.rows, gs: base.gs }); return { setup, base, state: { rows: made.rows, gs: made.gs || {} }, covers: copy(base.covers) }; };
const take = (x, o = {}) => G.take(x.state, { setup: x.setup, base: x.base, same: (r) => JSON.stringify(x.covers[r.i]) === JSON.stringify(x.base.covers[r.i]), cover: (r) => ({ url: (x.covers[r.i] || {}).picture || '' }), ...o });
const sources = (f) => f.entries.flatMap(function deep(e) { return [...(e.sources || []), ...(e.source ? [e.source] : []), ...(e.folders || []).flatMap(deep)]; });

test('a file nobody touched comes back whole', () => {
  const x = load(), out = take(x); assert.deepEqual(copy(out.file), copy(S.write(x.setup))); assert.deepEqual(sources(out.file), sources(file));
  assert.deepEqual([out.problems, out.kept, out.away, out.missing, out.lists], [[], [], [], [], []]); assert.equal(out.file.entries[0].later, 1); assert.equal(out.file.entries[0].title, file.entries[0].title);
});
test('nothing private reaches the screen', () => {
  const x = load(), text = JSON.stringify([x.state, x.covers]); assert.ok(!/addon\.example|eyJ|mdblist|0f0f/.test(text)); assert.deepEqual(x.base.held, ['Private']);
  assert.ok(x.state.rows.every((r) => /^aio-e\d+(t\d+)?$/.test(r.i))); assert.equal(take(x).file.entries[0].folders[2].coverImageUrl, `${SECRET}/c.png`);
  const hosts = new Set(['addon.example']); for (const u of [`${SECRET}/x.png`, 'https://addon.example/p.png', 'https://p.example/a.png?api_key=1', 'https://api.ratingposterdb.com/k/x.jpg', 'https://u:p@p.example/a.png']) assert.ok(G.isPrivate(u, hosts), u);
  for (const u of [pic('a'), 'https://image.tmdb.org/t/p/w500/abcDEF123456789012345.jpg', `https://raw.githubusercontent.com/o/r/${'a1'.repeat(20)}/b.png`]) assert.ok(!G.isPrivate(u, hosts), u);
});
test('names, order, covers and shapes go into the file; hidden and removed tiles stay out and are named', () => {
  const x = load(), [a, b, c, line, d] = x.state.rows; a.n = 'Laughs'; b.o = 1; x.covers[c.i] = { picture: pic('new') }; x.state.rows = [line, c, a, b, d]; for (const r of [a, b, c]) r.g = 'Moods';
  const out = take(x), g = out.file.entries.find((e) => e.id === 'g1'); assert.deepEqual(out.file.entries.map((e) => e.id), ['r1', 'g1', 'g2', 'g3']);
  assert.deepEqual([g.title, g.viewMode, g.folders.map((f) => [f.id, f.title, f.coverImageUrl])], ['Moods', 'ROWS', [['c', 'Private', pic('new')], ['a', 'Laughs', pic('a')]]]); assert.deepEqual(out.away, ['Horror']); assert.deepEqual(out.problems, []);
  a.o = 1; delete b.o; const later = take(x).file.entries.find((e) => e.id === 'g1').folders[1]; assert.equal(later.sources[0].aiometadata.catalog.sourceUrl, SECRET, 'the definition moves on'); assert.equal(later.shape, 'POSTER');
  x.state.gs = { Moods: 'square' }; assert.ok(take(x).file.entries.find((e) => e.id === 'g1').folders.every((f) => f.shape === 'SQUARE'));
});
test('a cover only the page can show keeps the original and is named', () => {
  const x = load(); x.covers[x.state.rows[0].i] = { theme: 'grain' }; const out = take(x); assert.deepEqual(out.kept, ['Comedy']); assert.equal(out.file.entries[0].folders[0].coverImageUrl, pic('a'));
});
test('tiles moved, copied, combined or on their own keep every list', () => {
  const x = load(), [a, b, c, line, d] = x.state.rows; delete a.g; line.g = d.g; x.state.rows = [a, b, c, { ...c, i: c.i + '-2', n: 'Copy' }, d, line]; const out = take(x), by = (id) => out.file.entries.find((e) => e.id === id); assert.deepEqual(out.problems, []); assert.deepEqual(out.away, []);
  const own = out.file.entries[0]; assert.deepEqual([own.kind, own.title, own.folders[0].sources.length], ['collection', 'Comedy', 2], 'two lists need a tile');
  assert.deepEqual(by('g1').folders.map((f) => f.sources[0].catalogId), ['mdblist.1', 'custom.z', 'custom.z']); assert.deepEqual(by('g2').folders.map((f) => f.title), ['Attic', 'Line']); assert.equal(by('g2').folders[1].sources[0].catalogId, 'tmdb.top'); assert.equal(by('g2').folders[0].folders[0].id, 'e'); assert.ok(!('source' in by('g2').folders[1]));
  const y = load(), [p, q] = y.state.rows; y.state.rows = y.state.rows.filter((r) => r !== q && r.g !== 'Rooms'); const part = y.base.rows.find((r) => r.g === 'Rooms'), one = take(y, { parts: (r) => (r === p ? [p, q, part] : null) }).file.entries[0].folders;
  assert.equal(one.length, 2); assert.deepEqual(one[0].sources.map((s) => s.catalogId), ['mdblist.1', 'mdblist.2', 'mdblist.9']); assert.equal(one[0].folders[0].id, 'e');
});
test('a screen made in Queued: each row is a catalog with an https address, or it is left out and named', () => {
  const rows = [{ i: 'x', n: 'Heist films', t: 'movie', s: ['trending-movies'], g: 'Mine' }, { i: 'y', n: 'Loose', t: 'series', s: ['trending-series'] }, { i: 'z', n: 'No home', t: 'movie', s: [], g: 'Mine' }];
  const out = G.take({ rows, gs: { Mine: 'poster' } }, { cover: () => ({ url: pic('x'), named: true }), source: (r) => (r.s.length ? G.sourceAt('https://site.example/q', r) : null) });
  assert.deepEqual(out.problems, []); assert.deepEqual(out.missing, ['No home']); const [mine, loose] = out.file.entries; assert.deepEqual([mine.kind, mine.title, mine.folders.length, mine.folders[0].shape, mine.folders[0].hideTitle], ['collection', 'Mine', 1, 'POSTER', true]);
  const d = mine.folders[0].sources[0].aiometadata.catalog; assert.equal(d.sourceUrl, 'https://site.example/q/catalog/movie/x.json'); assert.equal(d.source, 'custom'); assert.match(d.id, /^custom\.io_github_queued_\w+\.movie\.x$/); assert.equal(d.id, mine.folders[0].sources[0].catalogId);
  assert.deepEqual([loose.kind, loose.source.type], ['classicRow', 'series']); assert.equal(G.sourceAt('http://localhost', rows[0]), null); assert.notEqual(G.sourceAt('https://a.example', rows[0]).catalogId, G.sourceAt('https://b.example', rows[0]).catalogId);
});
