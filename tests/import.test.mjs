import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), I = require('../assets/import.js');
const realFetch = globalThis.fetch; let calls = [];
afterEach(() => { globalThis.fetch = realFetch; delete globalThis.QueuedAI; calls = []; });
const reply = (body, status = 200, headers = {}) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const mock = (fn) => { calls = []; globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init }); if (init.signal?.aborted) throw Object.assign(new Error('x'), { name: 'AbortError' }); return fn(String(url), init, calls.length); }; };
const items = (t, f) => I.parse(t, f).items;
const kind = (k, re) => (e) => { assert.equal(e.kind, k, e.message); if (re) assert.match(e.message, re); return true; };

// ---- parse ----
test('MDBList list JSON and API shape', () => {
  const r = I.parse(JSON.stringify([{ id: 949, rank: 1, adult: 0, title: 'Heat', tvdb_id: null, imdb_id: 'tt0113277', mediatype: 'movie', release_year: 1995 }, { id: 1396, rank: 2, title: 'Breaking Bad', imdb_id: 'tt0903747', mediatype: 'show', release_year: 2008 }, { id: 5, title: 'No Id', imdb_id: null, mediatype: 'movie', release_year: 2020 }]), 'crime-night.json');
  assert.equal(r.format, 'mdblist'); assert.equal(r.name, 'Crime night');
  assert.deepEqual(r.items, [{ tt: 'tt0113277', title: 'Heat', year: 1995, type: 'movie' }, { tt: 'tt0903747', title: 'Breaking Bad', year: 2008, type: 'series' }, { title: 'No Id', year: 2020, type: 'movie' }]);
  const api = I.parse(JSON.stringify({ movies: [{ rank: 2, title: 'Heat', imdb_id: 'tt0113277', release_year: 1995 }], shows: [{ rank: 1, title: 'Breaking Bad', imdb_id: 'tt0903747', release_year: 2008 }] }));
  assert.equal(api.format, 'mdblist'); assert.deepEqual(api.items.map((x) => [x.tt, x.type]), [['tt0903747', 'series'], ['tt0113277', 'movie']]);
});
test('Letterboxd list export with its preamble', () => {
  const r = I.parse('\uFEFFLetterboxd list export v7\r\nDate,Name,Tags,URL,Description\r\n2024-01-02,"Rain, mostly",,https://boxd.it/abc,"Two\r\nlines"\r\n\r\nPosition,Name,Year,URL,Description\r\n1,Heat,1995,https://boxd.it/2a,\r\n2,"The Good, the Bad and the Ugly",1966,https://boxd.it/2b,"He said ""wow"",\r\ntwice"\r\n3,1917,2019,https://boxd.it/2c,\r\n');
  assert.equal(r.format, 'letterboxd'); assert.equal(r.name, 'Rain, mostly');
  assert.deepEqual(r.items, [{ title: 'Heat', year: 1995 }, { title: 'The Good, the Bad and the Ugly', year: 1966 }, { title: '1917', year: 2019 }]);
});
test('Letterboxd watchlist and diary, rewatches once', () => {
  assert.deepEqual(I.parse('Date,Name,Year,Letterboxd URI\n2024-01-02,Heat,1995,https://boxd.it/2a\n', 'watchlist.csv'), { name: 'Watchlist', format: 'letterboxd', items: [{ title: 'Heat', year: 1995 }] });
  assert.equal(items('Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2024-01-02,Heat,1995,https://boxd.it/a,5,,,2024-01-01\n2024-02-02,Heat,1995,https://boxd.it/b,5,Yes,,2024-02-01').length, 1);
});
test('IMDb export: types, episodes and games', () => {
  const head = 'Position,Const,Created,Modified,Description,Title,Original Title,URL,Title Type,IMDb Rating,Runtime (mins),Year,Genres,Num Votes,Release Date,Directors\n';
  const line = (n, tt, t, ty, y) => `${n},${tt},2024-01-01,2024-01-01,,"${t}",${t},https://www.imdb.com/title/${tt}/,${ty},8.3,170,${y},"Crime, Drama",700000,1995-12-15,Someone\n`;
  const r = I.parse(head + line(1, 'tt0113277', 'Heat', 'Movie', 1995) + line(2, 'tt7366338', 'Chernobyl', 'TV Mini Series', 2019) + line(3, 'tt2301451', 'Ozymandias', 'TV Episode', 2013) + line(4, 'tt0319262', 'A TV film', 'TV Movie', 2002));
  assert.equal(r.format, 'imdb'); assert.deepEqual(r.items.map((x) => [x.tt, x.year, x.type]), [['tt0113277', 1995, 'movie'], ['tt7366338', 2019, 'series'], ['tt0319262', 2002, 'movie']]);
  assert.match(r.note, /Left out 1 entry/);
  assert.throws(() => I.parse('Position,Const,Name\n1,nm0000134,Robert De Niro'), kind('answer', /episodes, games or people/));
});
test('CSV with tabs, semicolons and a stray quote', () => {
  assert.deepEqual(items('Title\tYear\nHeat\t1995'), [{ title: 'Heat', year: 1995 }]);
  assert.deepEqual(items('Title;Year\n"Heat;x";1995'), [{ title: 'Heat;x', year: 1995 }]);
  assert.deepEqual(items('Title,Year\n"Broken,1995\nRonin,1998'), [{ title: '"Broken', year: 1995 }, { title: 'Ronin', year: 1998 }]);
  assert.deepEqual(I.parseCsv('a,"b ""c""\nd",\r\n'), [['a', 'b "c"\nd', '']]);
});
test('Trakt and Stremio JSON', () => {
  const r = I.parse(JSON.stringify([{ rank: 1, type: 'movie', movie: { title: 'Heat', year: 1995, ids: { trakt: 1, imdb: 'tt0113277' } } }, { type: 'episode', episode: { title: 'Pilot' }, show: { title: 'Lost', year: 2004, ids: { imdb: 'tt0411008' } } }, { type: 'person', person: { name: 'X' } }]));
  assert.equal(r.format, 'trakt'); assert.deepEqual(r.items.map((x) => [x.tt, x.type]), [['tt0113277', 'movie'], ['tt0411008', 'series']]);
  const s = I.parse(JSON.stringify({ metas: [{ id: 'tt0903747', type: 'series', name: 'Breaking Bad', releaseInfo: '2008-2013' }, { id: 'tmdb:949', type: 'movie', name: 'Heat', releaseInfo: '1995' }] }));
  assert.equal(s.format, 'stremio'); assert.deepEqual(s.items, [{ tt: 'tt0903747', title: 'Breaking Bad', year: 2008, type: 'series' }, { title: 'Heat', year: 1995, type: 'movie' }]);
  assert.throws(() => I.parse('{"id":"x","catalogs":[]}'), kind('answer', /manifest/));
});
test('damaged JSON keeps its ids or says so; a copied JSON viewer works', () => {
  assert.deepEqual(items('[{"title":"Heat","imdb_id":"tt0113277"},{"title":"Ro'), [{ tt: 'tt0113277' }]);
  assert.throws(() => I.parse('[{"title":"Heat","release_year":19'), kind('answer', /cut off/));
  assert.deepEqual(items('0\t\nid\t949\ntitle\t"Heat"\nimdb_id\t"tt0113277"\nmediatype\t"movie"\nrelease_year\t1995'), [{ tt: 'tt0113277' }]);
});
test('ids and IMDb links in any text', () => {
  assert.deepEqual(items('Watch https://www.imdb.com/title/tt0113277/?ref_=x first\nthen tt0122690, tt0113277\nthanks'), [{ tt: 'tt0113277' }, { tt: 'tt0122690' }]);
  assert.deepEqual(items('tt0113277,Heat,1995\ntt0122690 Ronin'), [{ tt: 'tt0113277', title: 'Heat', year: 1995 }, { tt: 'tt0122690', title: 'Ronin' }]);
  assert.deepEqual(items('https://www.imdb.com/title/tt0113277/'), [{ tt: 'tt0113277' }]);
});
test('HTML: IMDb links, IMDb JSON-LD, Letterboxd posters, other pages', () => {
  assert.deepEqual(items('<!DOCTYPE html><h1>Crime</h1><a class="x" href="/title/tt0113277/?r=1"><img></a><a href="/title/tt0113277/">1. Heat</a><a href="/title/tt0122690/">2. Ronin &amp; co</a>'), [{ tt: 'tt0113277', title: 'Heat' }, { tt: 'tt0122690', title: 'Ronin & co' }]);
  const ld = I.parse('<html><script type="application/ld+json">{"@type":"ItemList","name":"Best","itemListElement":[{"@type":"ListItem","item":{"@type":"TVSeries","url":"https://www.imdb.com/title/tt0903747/","name":"Breaking Bad"}}]}</script><a href="/title/tt9999999/">More like this</a></html>');
  assert.deepEqual([ld.name, ld.items], ['Best', [{ tt: 'tt0903747', title: 'Breaking Bad', type: 'series' }]]);
  const lb = I.parse('<html><h1 class="t">Night <b>drives</b></h1><div class="react-component" data-item-name="Drive (2011)" data-item-slug="drive-2011"></div><div data-film-name="Heat" data-film-release-year="1995"></div></html>');
  assert.deepEqual([lb.format, lb.name, lb.items], ['letterboxd', 'Night drives', [{ title: 'Drive', year: 2011 }, { title: 'Heat', year: 1995 }]]);
  assert.deepEqual(items('<ul><li>Heat (1995)</li><li>Sign in</li></ul>'), [{ title: 'Heat', year: 1995 }]);
});
test('plain lines', () => {
  const one = (l) => items(l)[0];
  for (const l of ['Heat (1995)', '1. Heat - 1995', 'Heat, 1995', '- Heat [1995]', '12) Heat – 1995', '* **Heat** (1995)', '"Heat" (1995)', 'Heat\t1995', '#3 Heat (1995) dir. Michael Mann', 'Heat (1995) - 8.3', '[Heat](https://x.test/heat) (1995)', '1 - Heat (1995)']) assert.deepEqual(one(l), { title: 'Heat', year: 1995 }, l);
  for (const [l, title, year] of [['12 Angry Men (1957)', '12 Angry Men', 1957], ['2001: A Space Odyssey (1968)', '2001: A Space Odyssey', 1968], ['300: Rise of an Empire (2014)', '300: Rise of an Empire', 2014], ['300 - 2006', '300', 2006], ['(500) Days of Summer (2009)', '(500) Days of Summer', 2009], ['1984 (1956)', '1984', 1956], ['#Alive (2020)', '#Alive', 2020], ['3. 1917 (2019)', '1917', 2019], ['Spider-Man, 2002', 'Spider-Man', 2002], ['"Crouching Tiger, Hidden Dragon",2000', 'Crouching Tiger, Hidden Dragon', 2000]]) assert.deepEqual(one(l), { title, year }, l);
  assert.deepEqual(one('Blade Runner 2049'), { title: 'Blade Runner 2049' }); assert.deepEqual(one('1917'), { title: '1917' });
  assert.deepEqual(one('Lost (TV Series 2004–2010)'), { title: 'Lost', year: 2004, type: 'series' }); assert.deepEqual(one('Dark (2017– )'), { title: 'Dark', year: 2017, type: 'series' });
  assert.deepEqual(items('Heat (1995), Ronin (1998)').length, 2);
  const r = I.parse('# Heist night\nHeat\nRonin\nheat'); assert.deepEqual([r.name, r.items], ['Heist night', [{ title: 'Heat' }, { title: 'Ronin' }]]);
});
test('repeats, the cap and nothing found', () => {
  assert.deepEqual(items('Heat (1995)\ntt0113277 Heat (1995)'), [{ tt: 'tt0113277', title: 'Heat', year: 1995 }]);
  const r = I.parse(Array.from({ length: 300 }, (_, i) => `tt${1000000 + i}`).join('\n')); assert.equal(r.items.length, 250); assert.match(r.note, /first 250 of 300/);
  for (const x of ['', '   ', null, '[]', '{}', '<html><p>Sign in</p></html>', '!!!', 'https://mdblist.com/lists/a/b', 'PK\x03\x04zz']) assert.throws(() => I.parse(x), kind('answer'), String(x));
});

// ---- fromUrl ----
test('MDBList page addresses become their JSON form', async () => {
  mock(() => reply([{ title: 'Heat', imdb_id: 'tt0113277', mediatype: 'movie', release_year: 1995 }]));
  for (const [u, want] of [['https://mdblist.com/lists/me/crime-night', 'me/crime-night'], ['mdblist.com/lists/me/crime-night/json/?x=1', 'me/crime-night'], ['https://www.mdblist.com/lists/official/movies/most-watched-week', 'official/movies/most-watched-week']]) {
    const r = await I.fromUrl(u); assert.equal(calls.at(-1).url, `https://mdblist.com/lists/${want}/json`); assert.equal(r.items[0].tt, 'tt0113277');
  }
  assert.equal((await I.fromUrl('https://mdblist.com/lists/me/crime-night')).name, 'Crime night');
  assert.equal(calls[0].init.headers, undefined); // stays a simple request, no preflight
  await assert.rejects(I.fromUrl('https://mdblist.com/lists/me'), kind('answer'));
});
test('a Stremio manifest leads to its first plain catalog', async () => {
  mock((u) => (u.endsWith('/manifest.json') ? reply({ name: 'Add', catalogs: [{ type: 'movie', id: 's', extra: [{ name: 'search', isRequired: true }] }, { type: 'series', id: 'a b', name: 'Top' }] }) : reply({ metas: [{ id: 'tt0903747', type: 'series', name: 'Breaking Bad' }] })));
  const r = await I.fromUrl('stremio://x.test/cfg/manifest.json');
  assert.equal(calls[1].url, 'https://x.test/cfg/catalog/series/a%20b.json'); assert.deepEqual([r.name, r.format, r.items.length], ['Top', 'stremio', 1]);
});
test('raw files, and GitHub pages of files', async () => {
  mock(() => reply('Title,Year\nHeat,1995')); const r = await I.fromUrl('https://github.com/a/b/blob/main/my-list.csv');
  assert.equal(calls[0].url, 'https://raw.githubusercontent.com/a/b/main/my-list.csv'); assert.deepEqual([r.name, r.items.length], ['My list', 1]);
});
test('a refused address explains what to do by hand', async () => {
  mock(() => { throw new TypeError('Failed to fetch'); });
  for (const [u, re] of [['https://mdblist.com/lists/a/b', /lists\/a\/b\/json/], ['https://letterboxd.com/a/list/b/', /CSV/], ['https://www.imdb.com/list/ls1/', /Export/], ['https://x.test/l.json', /new tab/]]) await assert.rejects(I.fromUrl(u), (e) => kind('blocked')(e) && Array.isArray(e.help) && re.test(e.help.join(' ')));
  mock(() => reply('no', 403)); await assert.rejects(I.fromUrl('https://letterboxd.com/a/list/b/'), kind('blocked'));
  mock(() => reply('no', 404)); await assert.rejects(I.fromUrl('https://mdblist.com/lists/a/b'), kind('answer', /public/));
  mock(() => reply('<html>Sign in</html>')); await assert.rejects(I.fromUrl('https://mdblist.com/lists/a/b'), (e) => kind('answer')(e) && e.help.length > 1);
});
test('only https, and stopping stops', async () => {
  mock(() => reply('')); for (const u of ['http://x.test/a', 'ftp://x.test/a', 'file:///etc/passwd', 'javascript:alert(1)', '', 'https://localhost/x']) await assert.rejects(I.fromUrl(u), kind('answer'), u);
  assert.equal(calls.length, 0);
  const c = new AbortController(); c.abort(); await assert.rejects(I.fromUrl('https://x.test/a', { signal: c.signal }), { name: 'AbortError' });
});

// ---- toMetas ----
const cine = (db) => (u) => { const [, type, tt] = /\/meta\/(\w+)\/(tt\d+)\.json/.exec(u); const m = db[`${type}/${tt}`]; return m === 'down' ? reply('x', 500) : m ? reply({ meta: { id: tt, type, name: m, releaseInfo: '1995', genres: ['Crime'], poster: 'https://p.test/a.jpg' } }) : reply({}); };
test('ids and names together, in the order given', async () => {
  mock(cine({ 'movie/tt0113277': 'Heat', 'series/tt0903747': 'Breaking Bad', 'movie/tt0122690': 'down', 'series/tt0122690': 'down' }));
  let asked; globalThis.QueuedAI = { resolve: async (t, o) => { asked = [t, o.tmdbKey]; const r = t.map((x) => (x.title === 'Heat' ? { asked: x, meta: { id: 'tt0113277', name: 'Heat' }, reason: 'Found' } : x.title === 'Seven' ? { asked: x, meta: { id: 'tt0114369', name: 'Seven' }, reason: 'Found' } : { asked: x, meta: null, reason: 'No match on IMDb' })); r.forEach((x, i) => o.onItem(i, x)); return r; } };
  const list = [{ title: 'Seven', year: 1995 }, { tt: 'tt0903747' }, { tt: 'tt0122690', title: 'Ronin', year: 1998, type: 'movie' }, { title: 'Nope' }, { tt: 'tt0113277' }, { title: 'Heat' }, { tt: 'tt5555555' }], seen = [];
  const out = await I.toMetas(list, { tmdbKey: 'k', onItem: (i) => seen.push(i) });
  assert.deepEqual(out.map((r) => r.meta && r.meta.id), ['tt0114369', 'tt0903747', 'tt0122690', null, 'tt0113277', null, null]);
  assert.deepEqual(out.map((r) => r.asked), list); assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5, 6]); assert.equal(asked[1], 'k');
  assert.equal(out[1].meta.type, 'series'); assert.deepEqual(out[2].meta, { id: 'tt0122690', type: 'movie', name: 'Ronin', poster: 'https://images.metahub.space/poster/medium/tt0122690/img', background: 'https://images.metahub.space/background/medium/tt0122690/img', releaseInfo: '1998' });
  assert.equal(out[5].reason, 'Already in this row'); assert.equal(out[6].reason, 'No details found for this id');
});
test('four at a time, nothing lost when offline, stops when asked', async () => {
  let now = 0, most = 0; globalThis.fetch = async (u) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 2)); now--; const tt = /tt\d+/.exec(u)[0]; return reply({ meta: { id: tt, name: tt } }); };
  const many = Array.from({ length: 20 }, (_, i) => ({ tt: `tt${1000000 + i}` })); assert.equal((await I.toMetas(many)).filter((r) => r.meta).length, 20); assert.equal(most, 4);
  mock(() => { throw new TypeError('offline'); }); globalThis.QueuedAI = { resolve: async () => { throw Object.assign(new Error('x'), { kind: 'network' }); } };
  assert.deepEqual((await I.toMetas([{ tt: 'tt0113277', title: 'Heat' }, { tt: 'tt0122690' }, { title: 'Seven' }])).map((r) => !!r.meta), [true, false, false]);
  const c = new AbortController(); globalThis.fetch = async () => { c.abort(); throw Object.assign(new Error('x'), { name: 'AbortError' }); };
  await assert.rejects(I.toMetas(many, { signal: c.signal }), { name: 'AbortError' });
});
test('the real title search plugs in', async () => {
  mock((u) => (u.includes('/catalog/movie/') ? reply({ metas: [{ id: 'tt0113277', type: 'movie', name: 'Heat', releaseInfo: '1995' }] }) : u.includes('/meta/movie/tt0113277') ? reply({ meta: { id: 'tt0113277', type: 'movie', name: 'Heat', releaseInfo: '1995' } }) : reply({ metas: [] })));
  assert.equal((await I.toMetas([{ title: 'Heat', year: 1995 }]))[0].meta.id, 'tt0113277');
});

// ---- PublicMetaDB (mocks only) ----
const KEY = 'pm-abcdef123456';
test('PublicMetaDB lists, both envelopes, all pages', async () => {
  mock((u) => { const p = +new URL(u).searchParams.get('page'); return reply(p === 1 ? { lists: [{ id: 'w1', name: 'Watchlist', type: 'watchlist', item_count: 3 }], totalPages: 2 } : { items: [{ id: 7, name: 'Crime', type: 'custom', item_count: 1 }], totalPages: 2 }); });
  assert.deepEqual(await I.pmdb.lists({ key: ` ${KEY} ` }), [{ id: 'w1', name: 'Watchlist', type: 'watchlist', count: 3 }, { id: '7', name: 'Crime', type: 'custom', count: 1 }]);
  assert.equal(calls[0].url, 'https://publicmetadb.com/api/external/lists?page=1&perPage=500'); assert.equal(calls[0].init.headers.Authorization, `Bearer ${KEY}`);
});
test('PublicMetaDB items: ids, details, a wait when told to slow down, and the key stays home', async () => {
  const c = cine({ 'movie/tt0113277': 'Heat', 'series/tt0903747': 'Breaking Bad' }); let limited = 0;
  mock((u, init) => {
    if (!u.startsWith('https://publicmetadb.com')) { assert.equal(init.headers, undefined); return c(u); }
    if (u.includes('/items?')) return reply({ items: [{ tmdb_id: 949, media_type: 'movie' }, { tmdb_id: 1396, media_type: 'tv' }, { tmdb_id: 949, media_type: 'movie' }, { tmdb_id: 5, media_type: 'movie' }, { tmdb_id: 6, media_type: 'movie' }, { tmdb_id: 'x', media_type: 'movie' }] });
    const q = new URL(u).searchParams, id = q.get('tmdb_id'); assert.equal(q.get('id_type'), 'imdb');
    if (id === '949') return limited++ ? reply({ mappings: [{ id_type: 'tvdb', id_value: 'tt9999999' }, { id_type: 'imdb', id_value: 'tt0113277' }] }) : reply('slow', 429, { 'Retry-After': '0' });
    if (id === '1396') { assert.equal(q.get('media_type'), 'tv'); return reply([{ id_type: 'imdb', id_value: 'tt0903747' }]); }
    return id === '5' ? reply({ items: [] }) : reply('x', 500);
  });
  const seen = [], out = await I.pmdb.items({ key: KEY, listId: 'a/b?c', onItem: (i) => seen.push(i) });
  assert.match(calls[0].url, /\/lists\/a%2Fb%3Fc\/items\?/); assert.equal(limited, 2); assert.equal(seen.length, 4);
  assert.deepEqual(out.map((r) => [r.asked.tmdb, r.meta && r.meta.name, r.meta && r.meta.type]), [[949, 'Heat', 'movie'], [1396, 'Breaking Bad', 'series'], [5, null, null], [6, null, null]]);
  assert.deepEqual(out.slice(2).map((r) => r.reason), ['No IMDb id known for this title', 'PublicMetaDB could not be reached']);
});
test('PublicMetaDB failures: key, browser refusal, limits, stop, cap', async () => {
  mock(() => reply({})); for (const k of ['', 'abc', 'pm-', 'pm-abc def ghi', 'pm-abcdef\nX: y']) await assert.rejects(I.pmdb.lists({ key: k }), kind('key')); assert.equal(calls.length, 0);
  await assert.rejects(I.pmdb.items({ key: KEY, listId: '..' }), kind('answer'));
  mock(() => reply('no', 401)); await assert.rejects(I.pmdb.lists({ key: KEY }), kind('key'));
  mock(() => { throw new TypeError('Failed to fetch'); }); await assert.rejects(I.pmdb.items({ key: KEY, listId: '1' }), (e) => kind('blocked')(e) && /browser/.test(e.help[0]) && /tt/.test(e.help[1]) && !e.message.includes(KEY));
  mock(() => reply('slow', 429, { 'Retry-After': '0' })); await assert.rejects(I.pmdb.lists({ key: KEY }), kind('quota')); assert.equal(calls.length, 4);
  mock(() => reply('slow', 429, { 'Retry-After': '1' })); const c = new AbortController(); setTimeout(() => c.abort(), 60); await assert.rejects(I.pmdb.lists({ key: KEY, signal: c.signal }), { name: 'AbortError' });
});
test('PublicMetaDB lists stop at 250 titles', async () => {
  mock((u) => (u.includes('/items?') ? reply({ items: Array.from({ length: 400 }, (_, i) => ({ tmdb_id: i + 1, media_type: 'movie' })) }) : reply({ mappings: [] })));
  const out = await I.pmdb.items({ key: KEY, listId: '1' }); assert.equal(out.length, 250); assert.match(out.note, /250/); assert.equal(calls.length, 251);
});
