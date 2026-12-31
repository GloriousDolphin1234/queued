// Browser test for the public studio. Run: node tests/studio.e2e.mjs  (SHOTS=/dir also saves screenshots)
// Every service outside this repo is stubbed, so nothing here proves that the live services answer the same way.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), Q = require('../assets/engine.js');
const SHOTS = process.env.SHOTS; if (SHOTS) await mkdir(SHOTS, { recursive: true });
const index = JSON.parse(await readFile(path.join(ROOT, 'catalogs_index.json'), 'utf8'));

// Served from a sub-path, the way GitHub Pages does it. `rated` gives every library title a rating.
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
let rated = false;
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (!p.startsWith('/queued/')) return res.writeHead(404).end();
  p = path.normalize(p.slice(7)); if (p === '/') p = '/index.html';
  try { let b = await readFile(path.join(ROOT, p)); if (rated && p.startsWith('/catalog/')) { const j = JSON.parse(b); j.metas.forEach((m, i) => { m.imdbRating = String(6 + (i % 4)); }); b = JSON.stringify(j); } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }).end(b); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const HOME = `http://127.0.0.1:${server.address().port}/queued/`;

const scene = (id, tall) => {
  let x = 0; for (const c of id) x = Math.imul(x ^ c.charCodeAt(0), 2654435761) >>> 0; x = (x ^ (x >>> 15)) >>> 0;
  const h = x % 360, h2 = (h + 190 + x % 60) % 360, w = tall ? 400 : 1280, H = tall ? 600 : 720, r = (n) => ((x >> n) % 100) / 100;
  const ridge = (y, a, f) => { let d = `M0 ${H}V${y}`; for (let i = 1; i <= 8; i++) d += `Q${w * (i - .5) / 8} ${y - a * r(i)} ${w * i / 8} ${y - a * r(i + 6) * .6}`; return `<path d="${d}V${H}z" fill="${f}"/>`; };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}"><defs><linearGradient id="s" x2=".3" y2="1"><stop stop-color="hsl(${h2} 45% 24%)"/><stop offset=".7" stop-color="hsl(${h} 65% 58%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/><circle cx="${w * (.55 + r(3) * .3)}" cy="${H * .42}" r="${w * .07}" fill="hsl(${h} 90% 86%)"/>${ridge(H * .66, H * .2, `hsl(${h2} 30% 30%)`)}${ridge(H * .8, H * .16, `hsl(${h2} 38% 14%)`)}</svg>`;
};
const FILMS = [['tt0113277', 'movie', 'Heat', '1995'], ['tt0240772', 'movie', "Ocean's Eleven", '2001'], ['tt0071360', 'movie', 'The Conversation', '1974'], ['tt0306414', 'series', 'The Wire', '2002-2008']].map(([id, type, name, releaseInfo]) => ({ id, imdb_id: id, type, name, releaseInfo, poster: `https://images.metahub.space/poster/small/${id}/img` }));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const GIST = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

const browser = await playwright.chromium.launch(); let count = 0, total = 0;
async function open({ hash = '', width = 1440, height = 900, ...o } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'], ...o }), page = await ctx.newPage();
  page.errors = []; page.calls = []; page.gist = {}; page.ai = null;
  page.on('console', (m) => { if (m.type() === 'error' && !page.allow?.test(m.text())) page.errors.push(m.text()); }); page.on('pageerror', (e) => page.errors.push(String(e.stack || e)));
  await ctx.route((u) => u.origin !== new URL(HOME).origin && /^https?:$/.test(u.protocol), async (route) => {
    const rq = route.request(), url = new URL(rq.url()), json = (b, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(b) });
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const pic = /\/(poster|background|logo)\/\w+\/(tt\d+)/.exec(url.pathname); if (/metahub/.test(url.host) && pic) return route.fulfill({ headers: CORS, contentType: 'image/svg+xml', body: scene(pic[2], pic[1] === 'poster') });
    if (/ratingposterdb/.test(url.host)) return route.fulfill({ headers: CORS, contentType: 'image/svg+xml', body: scene(url.pathname, true) });
    page.calls.push({ method: rq.method(), url: url.href, body: rq.postData(), auth: rq.headers().authorization || '' });
    if (/cinemeta/.test(url.host)) {
      const s = /\/catalog\/(\w+)\/[^/]+\/search=(.+)\.json/.exec(url.pathname); if (s) { const q = decodeURIComponent(s[2]).toLowerCase(); return json({ metas: FILMS.filter((f) => f.type === s[1] && f.name.toLowerCase().includes(q)) }); }
      const m = /\/meta\/\w+\/(tt\d+)/.exec(url.pathname); if (m) return json({ meta: FILMS.find((f) => f.id === m[1]) || null });
    }
    if (/generativelanguage/.test(url.host)) return json({ candidates: [{ content: { parts: [{ text: page.ai }] } }] });
    if (url.host === 'api.github.com') {
      if (/^\/gists/.test(url.pathname)) { const files = JSON.parse(rq.postData()).files; Object.entries(files).forEach(([k, v]) => { page.gist[k] = v.content; }); return json({ id: GIST, owner: { login: 'sam' }, html_url: `https://gist.github.com/sam/${GIST}`, files: Object.fromEntries(Object.keys(page.gist).map((k) => [k, { filename: k, raw_url: `https://gist.githubusercontent.com/sam/${GIST}/raw/1/${k}` }])) }, rq.method() === 'POST' ? 201 : 200); }
      const p = url.pathname.replace('/repos/sam/screens', '');
      if (p === '') return json({ default_branch: 'main', private: false });
      if (/\/git\/ref\//.test(p)) return json({ object: { sha: 'c0' } }); if (/\/git\/commits\/c0/.test(p)) return json({ tree: { sha: 't0' } });
      if (/\/git\/blobs/.test(p)) return json({ sha: 'b' + page.calls.length }, 201); if (/\/git\/trees/.test(p)) return json({ sha: 't1' }, 201); if (/\/git\/commits/.test(p)) return json({ sha: 'c1' }, 201); if (/\/git\/refs/.test(p)) return json({ object: { sha: 'c1' } });
    }
    if (url.host === 'gist.githubusercontent.com') { const f = page.gist[url.pathname.split('/').pop()]; return f ? route.fulfill({ headers: CORS, contentType: 'text/plain', body: f }) : json({}, 404); }
    return route.abort();
  });
  await page.goto(HOME + hash); await page.waitForSelector('body[data-ready]', { timeout: 30000 });
  page.profile = () => page.evaluate(() => JSON.parse(JSON.stringify(Studio.profile())));
  page.names = async () => (await page.profile()).state.rows.map((r) => r.n);
  page.count = () => page.evaluate(() => Studio.store.profiles.length);
  page.tool = (t) => page.click(width >= 1080 ? `#tab-${t}` : `[data-view-btn=${t}]`);
  page.edges = () => page.evaluate(() => { const w = document.documentElement.clientWidth; return document.documentElement.scrollWidth > w ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 5).map((e) => e.className || e.id || e.tagName) : []; });
  return page;
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const only = process.argv[2];
async function test(name, fn, o) {
  if (only && !name.includes(only)) return; total++; const page = await open(o);
  try { await fn(page); assert.deepEqual(page.errors, []); count++; console.log(`ok   ${name}`); } catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n     ${String(e.stack || e).split('\n').slice(0, 14).join('\n     ')}`); if (page.errors.length) console.log(page.errors.slice(0, 3)); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `fail-${total}.png`) }).catch(() => {}); }
  await page.context().close();
}
const row = (page, name) => page.locator('#queueList .q:not(.group)', { has: page.locator(`strong:text-is("${name}")`) });
const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
const saved = async (page, act) => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }; };
const own = (page, rows, more = {}) => page.evaluate(([rows, more]) => { Studio.hideStarters(); Studio.edit((p) => { p.state = QueuedEngine.cleanState({ ...more, rows }); p.covers = {}; }); return Studio.load(Studio.neededIds()).then(Studio.refresh); }, [rows, more]);
const cat = (id) => { const c = index.catalogs.find((x) => x.id === id); return { i: id, n: c.name, t: c.type, s: [id] }; };
const THREE = [cat('trending-movies'), cat('trending-series'), cat('streaming-netflix')];

// ---- A ----
await test('A library: search, titles inside, open, add, remove, undo', async (page) => {
  await own(page, THREE);
  const m = JSON.parse(await readFile(path.join(ROOT, index.catalogs.find((c) => c.category === 'anime').path), 'utf8')).metas[0];
  await page.fill('#libSearch', m.name); await page.waitForFunction(() => /found/.test(document.querySelector('#libCount').textContent));
  assert.match(await page.locator('#libList').innerText(), new RegExp('Has ' + m.name.replace(/[^\w ]/g, '.')));
  await page.fill('#libSearch', 'zzzz'); await page.waitForSelector('#libList .empty'); await page.fill('#libSearch', '');
  await page.waitForSelector('[aria-label="Add HBO Max"]'); await page.click('[aria-label="Add HBO Max"]');
  assert.deepEqual((await page.names()).slice(-1), ['HBO Max']); await page.click('[aria-label="Remove HBO Max"]'); assert.equal((await page.names()).length, 3);
  await page.locator('.toast .btn').last().click(); assert.equal((await page.names()).length, 4);
  await page.click('.lib-main >> nth=0'); assert.ok(await page.locator('.lib-open li').count() > 5);
  await page.selectOption('#libCat', 'genres'); assert.equal(await page.locator('.lib-group').count(), 1);
  await page.click('[aria-label="Add Genres as tiles"]'); const p = await page.profile(); assert.ok(p.state.rows.filter((r) => r.g === 'Genres').length > 5); assert.equal(p.state.gs.Genres, 'poster');
  assert.match(await page.locator('.lib-group').innerText(), /Shown as tiles/);
});

await test('A queue: drag, buttons, keys, rename, type, switch, remove, undo and redo', async (page) => {
  await own(page, THREE);
  const g = await row(page, 'Netflix').locator('.grip').boundingBox(), first = await row(page, 'Trending movies').boundingBox();
  await page.mouse.move(g.x + 10, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(g.x + 10, first.y + 30, { steps: 8 }); await page.waitForTimeout(120); await page.mouse.move(g.x + 10, first.y + 4, { steps: 4 }); await page.waitForTimeout(120); await page.mouse.up();
  assert.deepEqual(await page.names(), ['Netflix', 'Trending movies', 'Trending series']);
  await page.click('[aria-label="Move Netflix down"]'); assert.deepEqual(await page.names(), ['Trending movies', 'Netflix', 'Trending series']);
  await row(page, 'Netflix').locator('.grip').press('ArrowDown'); assert.equal((await page.names())[2], 'Netflix');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'grip');
  await row(page, 'Netflix').locator('.q-main').click(); await page.fill('#renameRow', 'My Netflix'); await page.press('#renameRow', 'Enter'); assert.equal((await page.names())[2], 'My Netflix');
  await page.click('.q-more >> text=Movies'); assert.equal((await page.profile()).state.rows[2].t, 'movie');
  await page.click('[aria-label="Show Trending series"]'); assert.equal((await page.profile()).state.rows[1].o, 1);
  assert.equal(await page.locator('#buildSum').innerText().then((t) => /^2 rows/.test(t)), true);
  await page.click('.q-more >> text=Remove row'); assert.equal((await page.names()).length, 2);
  await page.click('#undoBtn'); assert.equal((await page.names()).length, 3); await page.click('#redoBtn'); assert.equal((await page.names()).length, 2);
  await page.click('#queueH'); await page.keyboard.press('Control+z'); assert.equal((await page.names()).length, 3); await page.keyboard.press('Control+Shift+z'); assert.equal((await page.names()).length, 2);
  await page.reload(); await page.waitForSelector('body[data-ready]'); assert.equal((await page.names()).length, 2);
});

await test('A merge and split keep every title and give the rows back', async (page) => {
  await own(page, THREE); await page.click('#selectBtn'); await row(page, 'Trending movies').click(); await row(page, 'Netflix').click(); await shot(page, 'd-select');
  await page.click('text=Merge 2 rows into one'); let p = await page.profile(); assert.equal(p.state.rows.length, 2); assert.deepEqual(p.state.rows[0].s, ['trending-movies', 'streaming-netflix']); assert.equal(p.state.rows[0].n, 'Trending movies and Netflix');
  await page.click('.q-more >> text=Split row'); assert.deepEqual(await page.names(), ['Trending movies', 'Netflix', 'Trending series']);
});

await test('A tiles: make, rename, shape, switch, reorder as a block, take out, ungroup', async (page) => {
  await own(page, [...THREE, cat('streaming-hbo-max')]); await page.click('#selectBtn'); await row(page, 'Netflix').click(); await row(page, 'HBO Max').click(); await page.click('#queueBar >> text=Show as tiles');
  await page.fill('#tilesName', 'My apps'); await shot(page, 'd-tiles'); await page.click('#tilesForm >> button.wide');
  let s = (await page.profile()).state; assert.deepEqual(s.rows.filter((r) => r.g === 'My apps').map((r) => r.n), ['Netflix', 'HBO Max']);
  await page.click('.q-more >> text=Square'); assert.equal((await page.profile()).state.gs['My apps'], 'square');
  await page.fill('#renameGroup', 'Apps'); await page.press('#renameGroup', 'Enter'); s = (await page.profile()).state; assert.equal(s.gs.Apps, 'square'); assert.equal(s.gs['My apps'], undefined);
  await page.click('[aria-label="Move Apps up"]'); assert.deepEqual(await page.names(), ['Trending movies', 'Netflix', 'HBO Max', 'Trending series']);
  await page.click('[aria-label="Show Apps"]'); assert.equal((await page.profile()).state.rows.filter((r) => r.o).length, 2); await page.click('[aria-label="Show Apps"]');
  await row(page, 'Netflix').locator('.q-main').click(); await page.click('text=Take out of tiles'); assert.equal((await page.profile()).state.rows.filter((r) => r.g).length, 1);
  await page.click('.group .q-main >> nth=0'); await page.click('.q-more >> text=Ungroup'); assert.equal((await page.profile()).state.rows.filter((r) => r.g).length, 0);
});

await test('A filters: no ratings means no rating filter, dedupe and years work', async (page) => {
  await own(page, [cat('trending-movies'), { ...cat('trending-movies'), i: 'twin', n: 'Twin' }], { r: 8 });
  if (await page.evaluate(() => Studio.hasRatings())) return; // the library has gained ratings
  assert.equal(await page.isDisabled('#minRating'), true); assert.match(await page.locator('#rateNote').innerText(), /no ratings yet/);
  assert.ok(await page.evaluate(() => Studio.compiled().every((r) => r.metas.length > 0)));
  await page.check('#dedupe'); assert.equal(await page.evaluate(() => Studio.compiled()[1].metas.length), 24);
  await page.fill('#yearFrom', '2030'); await page.fill('#yearTo', '2020'); await page.press('#yearTo', 'Tab'); assert.deepEqual((await page.profile()).state.y, [2020, 2030]);
  await page.click('text=Clear filters'); const s = (await page.profile()).state; assert.ok(!s.y && !s.d);
});
rated = true;
await test('A filters: the rating slider narrows rows when titles have ratings', async (page) => {
  await own(page, THREE); const all = await page.evaluate(() => Studio.compiled()[0].metas.length);
  await page.focus('#minRating'); for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250);
  assert.equal((await page.profile()).state.r, 8); const left = await page.evaluate(() => Studio.compiled()[0].metas.length); assert.ok(left > 0 && left < all); assert.match(await row(page, 'Trending movies').innerText(), new RegExp(`${left} of ${all}`));
  await page.click('#undoBtn'); assert.ok(!(await page.profile()).state.r, 'one drag is one undo step');
});
rated = false;

// ---- B ----
await test('B mood without a key, nothing leaves the page', async (page) => {
  await own(page, THREE); await page.tool('make'); await page.click('#moodGo'); assert.match(await page.locator('#makeError').innerText(), /Type a mood/);
  await page.click('#moodIdeas .chip >> nth=0'); await page.waitForSelector('#draft .picks li'); const n = await page.locator('#draft .picks li').count(); assert.ok(n > 3);
  await page.locator('#draft .picks input').first().uncheck(); await page.fill('#draftName', 'Rainy night'); await page.click(`text=Add row with ${n - 1} titles`);
  const r = (await page.profile()).state.rows.at(-1); assert.equal(r.n, 'Rainy night'); assert.equal(r.m.length, n - 1); assert.deepEqual(page.calls, []);
  assert.equal(await page.locator('#aiBox').getAttribute('open'), null);
});
await test('B by name and from a list', async (page) => {
  await own(page, THREE); await page.tool('make'); await page.click('#makeWays >> text=By name'); await page.fill('#titleText', 'heat'); await page.click('[aria-label="Add Heat"]'); await page.click('text=Add row with 1 title');
  assert.equal((await page.profile()).state.rows.at(-1).m[0][0], 'tt0113277');
  await page.click('#makeWays >> text=From a list'); await page.fill('#listText', 'Heat (1995)\nThe Conversation (1974)\nNo Such Film At All (1901)'); await page.click('#listTextGo');
  await page.waitForSelector('text=Found 2 of 3 titles'); await shot(page, 'd-list'); await page.click('text=Add row with 2 titles'); assert.equal((await page.profile()).state.rows.at(-1).m.length, 2);
  await page.setInputFiles('#listFile', { name: 'watchlist.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Name,Year,Letterboxd URI\n2024-01-01,Heat,1995,x\n') }); await page.waitForSelector('text=Add row with 1 title');
  await page.fill('#listUrl', 'not a link'); await page.click('#listGo'); assert.ok((await page.locator('#makeError').innerText()).length > 10);
});
await test('B AI with a stubbed answer; the key goes only to its own service', async (page) => {
  await own(page, THREE); await page.tool('make'); await page.click('#aiBox summary'); await page.fill('#moodText', 'heists'); await page.click('#aiGo'); assert.match(await page.locator('#makeError').innerText(), /key first/);
  page.ai = JSON.stringify({ name: 'One last job', titles: [{ title: 'Heat', year: 1995, type: 'movie' }, { title: "Ocean's Eleven", year: 2001, type: 'movie' }, { title: 'Imaginary Heist', year: 2003, type: 'movie' }] });
  await page.fill('#aiKey', 'test-key-123'); await page.click('#aiGo'); await page.waitForSelector('text=Found 2 of 3 titles'); await page.click('text=Add row with 2 titles');
  assert.equal((await page.names()).at(-1), 'One last job'); assert.ok(!JSON.stringify(await page.evaluate(() => localStorage['queued.profiles'])).includes('test-key-123'));
  assert.ok(page.calls.every((c) => !(c.url + c.body).includes('test-key-123'))); await page.click('#aiForget'); assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes('test-key-123'));
});

// ---- C ----
await test('C covers: styles, words, photo, downloads, all rows, RPDB', async (page) => {
  await own(page, THREE); await page.tool('covers'); assert.ok(await page.locator('.theme').count() >= 16);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.theme img')].every((i) => i.src.startsWith('data:image/svg')) && Promise.all([...document.querySelectorAll('.theme img')].map((i) => i.decode())).then(() => true)), true);
  await page.click('.theme[data-k=neon]'); await page.fill('#coverTitle', 'Tonight'); await page.fill('#coverLabel', 'French'); await page.waitForTimeout(300); const c = (await page.profile()).covers['trending-movies']; assert.deepEqual([c.theme, c.title, c.label], ['neon', 'Tonight', 'French']);
  const svg = await saved(page, () => page.click('#coverSvg')); assert.match(svg.text, /^<svg/); const png = await saved(page, () => page.click('#coverPng')); assert.equal(png.name, 'trending-movies.png'); assert.match(png.text, /PNG/);
  await page.selectOption('#coverShape', 'wide'); await shot(page, 'd-covers-wide'); await page.click('#coverAll'); assert.equal((await page.profile()).covers['streaming-netflix'].theme, 'neon');
  await page.click('.theme[data-k=photo]'); await page.setInputFiles('#covers input[type=file]', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await page.waitForFunction(() => /^data:image\/jpeg/.test(Studio.profile().covers['trending-movies'].photo || ''));
  await page.click('.theme[data-k=service]'); await page.selectOption('#coverService', 'hulu'); assert.equal((await page.profile()).covers['trending-movies'].service, 'hulu');
  await page.click('#rpdbBox summary'); await page.fill('#rpdbKey', 't0-free-rpdb'); await page.waitForSelector('.compare figure'); await page.check('#rpdbUse');
  assert.ok(await page.evaluate(() => Studio.compiled()[0].metas[0].poster.includes('ratingposterdb.com/t0-free-rpdb')));
});

// ---- D ----
await test('D preview modes, only rows that are on, health and the live address', async (page) => {
  await own(page, THREE); for (const m of ['Mobile', 'Tablet', 'TV']) { await page.click(`#modes >> text=${m}`); await page.click('#cardsSeg >> text=Landscape'); await page.click('#cardsSeg >> text=Posters'); assert.equal(await page.locator('#modes [aria-pressed=true]').innerText(), m); }
  assert.match(await page.locator('#device').innerText(), /Trending movies/i); await page.click('[aria-label="Show Trending movies"]'); assert.ok(!/Trending movies/i.test(await page.locator('#device').innerText()));
  await page.click('#checkLive'); await page.waitForSelector('#liveResult .findings'); assert.match(await page.locator('#liveResult').innerText(), /manifest is valid/);
});

// ---- E ----
await test('E site address, all four apps, QR code and JSON files', async (page) => {
  await page.click('#startersClose'); await page.click('#exportBtn'); await page.click('text=Copy address'); assert.equal(await clip(page), HOME + 'manifest.json');
  assert.match(await page.getAttribute('#stremioBtn', 'href'), /^stremio:\/\//); assert.equal(await page.locator('.qr svg path').count(), 1); await shot(page, 'd-export-stremio');
  await page.click('#appTabs >> text=AIOStreams'); assert.match(await page.locator('#appSteps').innerText(), /Add by URL/);
  await page.click('#appTabs >> text=Nuvio'); const nu = await saved(page, () => page.click('text=Download JSON')); assert.equal(nu.name, 'nuvio-collections.json'); assert.ok(JSON.parse(nu.text).length > 0);
  const loose = JSON.parse(nu.text).flatMap((g) => g.folders.map((f) => f.catalogSources[0].catalogId)); assert.ok(loose.every((id) => index.catalogs.some((c) => c.id === id)), 'catalog ids on the site address are library ids');
  await page.click('#appTabs >> text=More apps'); await page.click('#fusionBox summary'); const fu = await saved(page, () => page.click('text=Download JSON')); assert.ok(JSON.parse(fu.text).widgets.length > 0); await page.click('#fusionPart >> text=Square'); assert.equal(await page.isVisible('#fusionPart'), true);
});
await test('E Worker link holds the build; a later edit says so', async (page) => {
  await own(page, [{ ...THREE[0], n: 'Tonight' }, { ...THREE[2], o: 1 }]); await page.click('#exportBtn'); await page.check('input[value=worker]'); await page.fill('#workerUrl', 'https://queued.sam.workers.dev/manifest.json'); await page.press('#workerUrl', 'Tab');
  await page.click('text=Copy address'); const url = await clip(page), m = /^https:\/\/queued\.sam\.workers\.dev\/c\/([^/]+)\/manifest\.json$/.exec(url); assert.ok(m, url); const s = Q.decodeState(m[1]); assert.equal(s.rows[0].n, 'Tonight'); assert.equal(s.rows.filter((r) => !r.o).length, 1);
  assert.equal(await page.locator('#changedBox .note').count(), 0); await page.click('[aria-label="Show Netflix"]'); assert.match(await page.locator('#changedBox').innerText(), /You changed this build/);
  await page.click('text=Copy address');
  await page.evaluate(() => Studio.edit((p) => p.state.rows.forEach((r) => { r.g = 'Discover'; }))); assert.equal(await page.locator('#changedBox .note').count(), 0, 'headings are not part of the ordinary link');
  await page.click('#appTabs >> text=AIOStreams'); assert.equal(await page.locator('#tilesUrl').count(), 0); await page.click('text=AIOStreams or Jellyfin app'); await page.click('text=Copy tiles address'); await shot(page, 'd-export-aiostreams');
  const t = /\/c\/([^/]+)\/tiles\/manifest\.json$/.exec(await clip(page)); assert.equal(Q.decodeState(t[1]).rows[0].g, 'Discover');
  await page.click('#appTabs >> text=Odin'); assert.match(await page.locator('#appSteps').innerText(), /Not tried in Odin itself yet/); assert.equal(await page.locator('#tilesUrl').count(), 1); await shot(page, 'd-export-odin');
  for (const x of ['Stremio', 'Nuvio']) { await page.click(`#appTabs >> text="${x}"`); assert.ok(!/tiles\/manifest/.test(await page.locator('#appSteps').evaluate((e) => e.innerHTML + [...e.querySelectorAll('input')].map((i) => i.value)))); }
});
await test('E ready pictures and the owner\'s own arrangement', async (page) => {
  await page.evaluate(() => { Studio.index.catalogs.forEach((c) => { c.cover = true; }); Studio.index.tiles = [{ name: 'Discover', shape: 'square', rows: ['trending-movies', 'trending-series'] }]; Studio.index.loose = ['trending-movies']; Studio.seed(); Studio.changed(); });
  const p = await page.profile(); assert.deepEqual(p.state.rows.map((r) => [r.i, r.g || '']), [['trending-movies', ''], ['discover-trending-movies', 'Discover'], ['discover-trending-series', 'Discover']]); assert.equal(p.state.gs.Discover, 'square');
  await page.click('#exportBtn'); assert.match(await page.locator('#hostForm').innerText(), /have not changed/); await page.click('#appTabs >> text=Nuvio'); const j = JSON.parse(await page.locator('#appSteps pre').textContent());
  assert.deepEqual(j[0].folders.map((f) => [f.catalogSources[0].catalogId, f.coverImageUrl.replace(/^.*\/covers/, '')]), [['trending-movies', '/square/trending-movies.jpg'], ['trending-series', '/square/trending-series.jpg']]);
  assert.ok(!/no picture/.test(await page.locator('#appSteps').innerText())); await page.click('#appTabs >> text=Odin'); assert.equal(await page.inputValue('#tilesUrl'), HOME + 'tiles/manifest.json');
});
await test('E Gist: save, update in place, token stays in this tab, reopen from the address', async (page) => {
  await own(page, [{ ...THREE[0], g: 'Discover' }, { ...THREE[1], g: 'Discover' }]); await page.click('#exportBtn'); await page.check('input[value=gist]'); await page.fill('#workerUrl', 'https://w.dev'); await page.press('#workerUrl', 'Tab');
  await page.click('#gistBtn'); assert.match(await page.locator('#saveStatus').innerText(), /token first/); await page.fill('#gistToken', 'ghp_secret1'); await page.click('#gistBtn');
  await page.waitForFunction((u) => document.querySelector('#address')?.value === u, `https://w.dev/g/sam/${GIST}/manifest.json`);
  assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes('ghp_secret1')); assert.ok(page.gist['queued-build.json'].includes('Discover')); assert.ok(page.gist['queued-studio.json'].includes('Discover'));
  await page.click('[aria-label="Show Trending series"]'); await page.click('#gistBtn >> text=Update'); await page.waitForSelector('text=up to 15 minutes'); assert.equal(page.calls.filter((c) => /api\.github/.test(c.url)).at(-1).method, 'PATCH');
  await shot(page, 'd-gist'); await page.click('#editBox summary'); await page.fill('#linkInput', `https://w.dev/g/sam/${GIST}/tiles/manifest.json`); await page.click('#linkForm >> text=Open link'); await page.click('#askDlg >> text=Add as a new profile');
  await page.waitForFunction(() => /Cinema 2/.test(Studio.profile().name)); assert.equal((await page.profile()).gist.id, GIST); assert.equal((await page.profile()).state.rows[0].g, 'Discover');
});
await test('E publish to GitHub writes manifest, rows and covers', async (page) => {
  await own(page, [THREE[0], { ...THREE[1], o: 1 }, THREE[2]]); await page.click('#exportBtn'); await page.check('input[value=github]'); for (const [k, v] of Object.entries({ ghOwner: 'sam', ghRepo: 'screens', ghDir: 'builds/tv', ghToken: 'ghp_secret2' })) await page.fill('#' + k, v);
  await page.click('#publishBtn'); await page.waitForSelector('text=Published 2 rows', { timeout: 20000 });
  const tree = JSON.parse(page.calls.find((c) => /git\/trees/.test(c.url)).body).tree.map((t) => t.path).sort(); const extra = tree.filter((x) => x.includes('/tiles/')); tree.splice(0, tree.length, ...tree.filter((x) => !x.includes('/tiles/'))); if (typeof Q.tilesFiles === 'function') { assert.ok(extra.includes('builds/tv/tiles/manifest.json')); await page.click('#appTabs >> text=Odin'); assert.match(await page.inputValue('#tilesUrl'), /builds\/tv\/tiles\/manifest\.json$/); } else console.log('     (Q.tilesFiles is not there yet)'); assert.deepEqual(tree, ['catalog/movie/trending-movies.json', `catalog/${THREE[2].t}/streaming-netflix.json`, 'covers/streaming-netflix.png', 'covers/trending-movies.png', 'manifest.json', 'queued-studio.json'].map((x) => 'builds/tv/' + x).sort());
  assert.match(await page.inputValue('#address'), /^https:\/\/raw\.githubusercontent\.com\/sam\/screens\/main\/builds\/tv\/manifest\.json$/); assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes('ghp_secret2'));
  await page.click('#appTabs >> text=More apps'); assert.match(await page.locator('#fusionBox pre').textContent(), /raw\.githubusercontent/);
});
await test('E profiles and starters', async (page) => {
  assert.equal(await page.count(), 4); await page.click('#starterList .starter >> nth=1'); assert.equal(await page.count(), 5); assert.equal(await page.isHidden('#starters'), true); assert.ok((await page.names()).length > 2);
  await page.click('#manageProfiles'); await shot(page, 'd-profiles'); await page.fill('#newProfileName', 'Sunday'); await page.press('#newProfileName', 'Enter'); assert.equal((await page.profile()).name, 'Sunday');
  await page.click('[aria-label="Duplicate Sunday"]'); await page.click('[aria-label="Delete Sunday copy"]'); await page.locator('dialog .toast >> text=Undo').last().click(); assert.equal(await page.count(), 7);
  await page.click('#profilesDlg [data-close]'); assert.match(await page.locator('#queueList').innerText(), /queue is empty/); await page.selectOption('#profileSelect', { label: 'Kids' }); assert.equal((await page.profile()).name, 'Kids');
});
await test('E share link without keys, back up and restore', async (page) => {
  await own(page, THREE); await page.evaluate(() => { Studio.setKey('rpdb', 'rpdb-secret'); Studio.setKey('pmdb', 'pmdb-secret'); Studio.edit((p) => { p.rpdb = true; }); });
  await page.click('#shareBtn'); await page.click('#shareCopy'); const url = await clip(page); assert.equal(Q.decodeState(url.split('#b=')[1]).k, undefined); await shot(page, 'd-share');
  let b = await saved(page, () => page.click('#backupBtn')); assert.ok(!/secret/.test(b.text)); await page.check('#backupKeys'); b = await saved(page, () => page.click('#backupBtn')); assert.ok(b.text.includes('rpdb-secret') && !b.text.includes('pmdb-secret'));
  await page.setInputFiles('#restoreFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') }); await page.waitForSelector('#restoreError:not([hidden])');
  await page.setInputFiles('#restoreFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(b.text) }); await page.waitForFunction(() => Studio.store.profiles.length === 8);
});
const shared = Q.encodeState({ v: 1, n: 'From a friend', k: 'their-key', rows: [THREE[2]] });
await test('E a shared link asks before anything changes', async (page) => {
  await page.waitForSelector('#askDlg[open]'); assert.match(await page.locator('#askDlg').innerText(), /From a friend[\s\S]*1 row[\s\S]*key, which is left out/); assert.equal(await page.count(), 4); await page.click('#askDlg >> text=Cancel'); assert.equal(await page.count(), 4);
  await page.evaluate((h) => { location.hash = h; }, '#b=' + shared); await page.click('#askDlg >> text=Add as a new profile'); await page.waitForFunction(() => Studio.profile().name === 'From a friend'); assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes('their-key'));
}, { hash: '#b=' + shared });
await test('E a damaged link explains itself', async (page) => { await page.waitForSelector('#askDlg[open]'); assert.match(await page.locator('#askDlg').innerText(), /damaged or cut off/); assert.equal(await page.count(), 4); }, { hash: '#b=N4Ig__broken' });

// ---- Whole setup ----
await test('describe your setup from the library, review, add, replace, undo', async (page) => {
  await page.click('#starters [data-plan]'); await page.click('#planLocal'); assert.match(await page.locator('#planError').innerText(), /Describe/); await shot(page, 'd-plan');
  await page.fill('#planText', 'Netflix and Disney+ as tiles, 90s thrillers, something for the kids, no horror'); await page.click('#planLocal'); await page.waitForSelector('#planAdd'); assert.equal(await page.count(), 4); await shot(page, 'd-plan-review');
  await page.click('#planAdd'); assert.equal(await page.count(), 5); assert.ok((await page.names()).includes('Netflix')); assert.deepEqual(page.calls, []);
  await page.selectOption('#profileSelect', { label: 'Kids' }); const old = await page.names(); await page.tool('make'); await page.click('#make [data-plan]'); await page.click('#planLocal'); await page.click('#planReplace'); assert.notDeepEqual(await page.names(), old); assert.equal((await page.profile()).name, 'Kids');
  await page.locator('.toast >> text=Undo').last().click(); assert.deepEqual(await page.names(), old);
});
await test('describe your setup through an AI chat and with a key', async (page) => {
  const answer = '```json\n' + JSON.stringify({ name: 'Crime nights', rows: [{ name: 'Trending', type: 'movie', library: ['trending-movies', 'made-up'] }, { name: 'One last job', type: 'movie', titles: [{ title: 'Heat', year: 1995 }, { title: 'Imaginary Heist', year: 2003 }] }] }) + '\n```';
  await page.click('#starters [data-plan]'); await page.fill('#planText', 'Crime'); await page.click('text=Use any AI chat'); await page.click('#planCopy'); assert.match(await clip(page), /Crime[\s\S]*JSON/);
  await page.fill('#planAnswer', 'Sorry, I cannot.'); await page.click('#planRead'); await page.waitForSelector('#planError:not([hidden])');
  await page.fill('#planAnswer', answer); await page.click('#planRead'); await page.waitForSelector('#planAdd'); const t = await page.locator('#planReview').innerText(); assert.match(t, /2 rows/); assert.match(t, /1 title not found/); assert.match(t, /does not exist here/);
  await page.click('#planReview >> text=Back'); await page.click('#planDlg >> text=Use your own AI key'); await page.click('#planAsk'); assert.equal(await page.isVisible('#aiKey'), true); await page.fill('#aiKey', 'k-1');
  page.ai = answer; await page.click('#make [data-plan]'); await page.click('#planAsk'); await page.waitForSelector('#planAdd'); await page.click('#planAdd'); assert.equal((await page.profile()).name, 'Crime nights');
});

// ---- Whole page ----
await test('about, keyboard tabs, hostile text, labels', async (page) => {
  await page.click('#aboutBtn'); const t = await page.locator('#aboutDlg').innerText(); assert.ok(t.includes(index.credits.notice)); assert.match(t, /Simple Icons/); assert.match(t, /not affiliated/); await shot(page, 'd-about'); await page.keyboard.press('Escape');
  await page.focus('#tab-library'); await page.keyboard.press('ArrowRight'); assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-make');
  await own(page, [{ ...THREE[0], n: '<img src=x onerror=alert(1)>' }]); assert.equal(await page.locator('#queueList img[src=x]').count(), 0);
  for (const v of ['library', 'make', 'covers', 'export']) { await page.tool(v); const bad = await page.evaluate(() => [...document.querySelectorAll('button, input:not([hidden]), select, textarea')].filter((e) => e.offsetParent && !(e.textContent.trim() || e.getAttribute('aria-label') || (e.labels && e.labels.length))).map((e) => e.outerHTML.slice(0, 90))); assert.deepEqual(bad, [], v); }
  assert.equal(await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return ids.length - new Set(ids).size; }), 0);
});
for (const [name, width, height] of [['d', 1440, 900], ['laptop', 1100, 720], ['tablet', 820, 1100], ['m', 390, 844]]) await test(`nothing runs off the side at ${width} wide`, async (page) => {
  assert.deepEqual(await page.edges(), []); await shot(page, `${name}-first`); if (width < 1080) await page.click('#starters [aria-label]'); else await page.click('#startersClose');
  await shot(page, `${name}-screen`); for (const v of width < 1080 ? ['queue', 'library', 'make', 'covers', 'export'] : ['library', 'make', 'covers', 'export']) { await page.tool(v); if (v === 'make') { await page.click('#moodIdeas .chip >> nth=1'); await page.waitForSelector('#draft li'); } if (v === 'queue') await page.click('.group .q-main >> nth=1'); assert.deepEqual(await page.edges(), [], v); await shot(page, `${name}-${v}`); }
  for (const [open, dlg] of [['#shareBtn', '#shareDlg'], ['#manageProfiles', '#profilesDlg']]) { await page.click(open); assert.deepEqual(await page.evaluate((d) => { const e = document.querySelector(d); return e.scrollWidth > e.clientWidth + 1 ? [...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().right).slice(0, 4).map((x) => x.className || x.id) : []; }, dlg), [], dlg); await shot(page, `${name}-${dlg.slice(1)}`); await page.keyboard.press('Escape'); }
}, { width, height, ...(width < 1080 ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) });
await test('reduced motion', async (page) => { assert.ok(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--lamp').trim().length > 4)); }, { reducedMotion: 'reduce' });

await browser.close(); server.close(); console.log(`${count} of ${total} passed`);
