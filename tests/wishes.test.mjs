import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), W = require('../assets/wishes.js'), Y = require('../assets/themes.js');
const things = [['r:tm', 'Trending movies', 'row'], ['r:4k', '4K showcase movies', 'row'], ['g:Discover', 'Discover', 'head'], ['r:an', 'Anime', 'cover', 'Discover'], ['r:tm2', 'Trending movies', 'cover', 'Discover'], ['g:Streaming services', 'Streaming services', 'head'], ['r:n', 'Netflix', 'cover', 'Streaming services'], ['r:h', 'Hulu', 'cover', 'Streaming services'], ['r:dp', 'Disney+', 'cover', 'Streaming services'], ['g:Genres', 'Genres', 'head'], ['r:ho', 'Horror', 'cover', 'Genres'], ['r:rc', 'Romance and comedy', 'row'], ['r:x', 'Christmas', 'row']].map(([key, name, kind, i = '']) => ({ key, name, kind, in: i, hidden: name === 'Christmas', split: key === 'r:rc' }));
const ctx = { things, themes: Y.LIST, colours: Y.COLOURS, known: (t) => (/^(heist|hbo|korean thrillers)$/i.test(t) ? { name: t, s: ['x'] } : null) }, ask = (t) => W.read(t, ctx), labels = (t) => { const r = ask(t); return r && r.list.map((x) => x.label); };

test('what people ask for becomes the right change', () => {
  const want = {
    'move genres to the top': 'Move Genres to the top', 'Can you move genres to the bottom please': 'Move Genres to the bottom', 'put genres above discover': 'Move Genres above Discover', 'move gernes up': 'Move Genres up', 'move horror up': 'Move Horror in Genres left', 'move anime to the top': 'Move Anime to the front of Discover',
    'combine Netflix and Hulu': 'Combine Netflix and Hulu', 'merge netflix with disney plus': 'Combine Netflix and Disney+', 'merge romance and comedy with trending movies': 'Combine Romance and comedy and Trending movies', 'combine netflix and hbo': 'Combine Netflix with hbo', 'split romance and comedy': 'Split Romance and comedy',
    'make genres wide': 'Make Genres wide', 'make genres taller': 'Make Genres tall posters', 'wide genres': 'Make Genres wide', 'make everything square': 'Make everything square', 'darker covers': 'Blackout on every cover', 'make genres more colorful': 'Gradient on Genres', 'make genres neon': 'Neon on Genres', 'neon covers': 'Neon on every cover', 'make the covers blue': 'Blue on every cover', 'blue neon covers': 'Blue Neon on every cover', 'original covers': 'Put the original covers back',
    'hide disney plus': 'Hide Disney+ in Streaming services', 'show christmas': 'Show Christmas again', 'delete the genres row': 'Remove Genres', 'rename genres to what mood?': 'Rename Genres to What mood?', 'swap discover and genres': 'Swap Discover and Genres', 'move horror into discover': 'Move Horror into Discover',
    'add korean thrillers above genres': 'Add korean thrillers above Genres', 'add heist to genres': 'Add heist to Genres', 'move heist to the top': 'Add heist at the top', undo: 'Undo the last change', 'empty everything': 'Empty everything', 'start over': 'Empty everything', 'clear my screen': 'Empty everything', 'remove all rows': 'Empty everything', 'move genres to the top and make discover wide': 'Move Genres to the top, then make Discover wide',
  };
  for (const [t, l] of Object.entries(want)) assert.equal((labels(t) || [])[0], l, t);
});
test('one name for two things offers both', () => { assert.deepEqual(labels('remove trending movies'), ['Remove Trending movies', 'Remove Trending movies in Discover']); });
test('not understood: it says so and suggests something close, and does nothing', () => {
  for (const [t, close] of [['move strming servces to the top', /Streaming services/], ['make discvr store wide', /Discover/], ['split genres', /split Romance and comedy/], ['change genres', /make Genres wide/], ['move genres', /to the top/]]) { const r = ask(t); assert.equal(r.list.length, 0, t); assert.ok(r.miss.say); assert.match(r.miss.close.join(), close, t); }
  assert.equal(ask('move zebra to the top').list.length, 0); const r = ask('move genres to the top and make zebra wide'); assert.equal(r.list.length, 0, 'all or nothing'); assert.match(r.miss.say, /zebra/);
});
test('rows and titles are not taken for changes', () => {
  for (const t of ['netflix', 'horror and comedy', 'romance and comedy', 'home alone', 'call of duty', 'drop dead gorgeous', 'hide and seek', 'make me laugh', 'the switch', 'split', 'take shelter', 'bring it on', 'show horror movies', 'add heist', 'add more anime', 'get out', 'move', 'darker', '90s horror', '']) { const r = ask(t); assert.ok(r === null || (t === 'darker' && r.list.length), t); }
});
