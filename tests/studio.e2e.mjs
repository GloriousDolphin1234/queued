// Browser test for the public studio. Run: node tests/studio.e2e.mjs [part of a name]  (SHOTS=/dir also saves screenshots, JOBS=n sets how many run at once)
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

// Served from a sub-path, the way GitHub Pages does it. Under /rated/ every library title has a rating.
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  const m = /^\/(queued|rated)(\/.*)$/.exec(decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!m) return res.writeHead(404).end();
  const p = m[2] === '/' ? '/index.html' : path.normalize(m[2]);
  try { let b = await readFile(path.join(ROOT, p)); if (m[1] === 'rated' && p.startsWith('/catalog/')) { const j = JSON.parse(b); j.metas.forEach((x, i) => { x.imdbRating = String(6 + (i % 4)); }); b = JSON.stringify(j); } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }).end(b); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`, HOME = `${ORIGIN}/queued/`;

const scene = (id, tall) => {
  let x = 0; for (const c of id) x = Math.imul(x ^ c.charCodeAt(0), 2654435761) >>> 0; x = (x ^ (x >>> 15)) >>> 0;
  const h = x % 360, h2 = (h + 190 + x % 60) % 360, w = tall ? 400 : 1280, H = tall ? 600 : 720, r = (n) => ((x >> n) % 100) / 100;
  const ridge = (y, a, f) => { let d = `M0 ${H}V${y}`; for (let i = 1; i <= 8; i++) d += `Q${w * (i - .5) / 8} ${y - a * r(i)} ${w * i / 8} ${y - a * r(i + 6) * .6}`; return `<path d="${d}V${H}z" fill="${f}"/>`; };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}"><defs><linearGradient id="s" x2=".3" y2="1"><stop stop-color="hsl(${h2} 45% 24%)"/><stop offset=".7" stop-color="hsl(${h} 65% 58%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#s)"/><circle cx="${w * (.55 + r(3) * .3)}" cy="${H * .42}" r="${w * .07}" fill="hsl(${h} 90% 86%)"/>${ridge(H * .66, H * .2, `hsl(${h2} 30% 30%)`)}${ridge(H * .8, H * .16, `hsl(${h2} 38% 14%)`)}</svg>`;
};
const FILMS = [['tt0113277', 'movie', 'Heat', '1995'], ['tt0240772', 'movie', "Ocean's Eleven", '2001'], ['tt0071360', 'movie', 'The Conversation', '1974'], ['tt0306414', 'series', 'The Wire', '2002-2008']].map(([id, type, name, releaseInfo]) => ({ id, imdb_id: id, type, name, releaseInfo, poster: `https://images.metahub.space/poster/small/${id}/img` }));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const GIST = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

const browser = await playwright.chromium.launch();
async function open({ hash = '', width = 1440, height = 900, at = HOME, ...o } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, ...o }), page = await ctx.newPage(); page.setDefaultTimeout(10000);
  // The real clipboard is shared by every page of the browser, so each case gets one of its own.
  await ctx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.clip = t; } } }); });
  page.errors = []; page.calls = []; page.gist = {}; page.ai = null;
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(`${m.text()} ${m.location().url || ''}`); }); page.on('pageerror', (e) => page.errors.push(String(e.stack || e)));
  await ctx.route((u) => u.origin !== ORIGIN && /^https?:$/.test(u.protocol), async (route) => {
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
  await page.goto(at + hash); await page.waitForSelector('body[data-ready]', { timeout: 30000 });
  page.profile = () => page.evaluate(() => JSON.parse(JSON.stringify(Studio.profile())));
  page.state = async () => (await page.profile()).state;
  page.names = async () => (await page.state()).rows.map((r) => r.n);
  page.count = () => page.evaluate(() => Studio.store.profiles.length);
  page.stored = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
  page.clip = () => page.evaluate(() => window.clip);
  page.edges = () => page.evaluate(() => { const w = document.documentElement.clientWidth; return document.documentElement.scrollWidth > w ? [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 5).map((e) => e.className || e.id || e.tagName) : []; });
  return page;
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(900); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
// Cases only line up here; at the end they run side by side, each in its own browser context.
const only = process.argv[2], cases = [], test = (name, fn, o) => { if (!only || name.includes(only)) cases.push([name, fn, o]); };

const saved = async (page, act) => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') }; };
// Put exactly these rows in the build and show them, with More open.
const own = (page, rows, more = {}) => page.evaluate(async ([rows, more]) => { Studio.edit((p) => { p.state = QueuedEngine.cleanState({ ...more, rows }); p.covers = {}; delete p.auto; }); await Studio.load(Studio.neededIds()); Studio.prefs.moreOpen = true; Studio.go('edit'); Studio.refresh(); }, [rows, more]);
const cat = (id, g) => { const c = index.catalogs.find((x) => x.id === id); return { i: id, n: c.name, t: c.type, s: [id], ...(g ? { g } : {}) }; };
const THREE = [cat('trending-movies'), cat('trending-series'), cat('streaming-netflix')], APPS = [cat('streaming-netflix', 'Apps'), cat('streaming-hbo-max', 'Apps'), cat('streaming-hulu', 'Apps')];
const sec = (page, name) => page.locator(`#canvas .sec[aria-label="${name}"]`), tile = (page, id) => page.locator(`#canvas .tile[data-key="r:${id}"]`);
const edit = (page, name) => sec(page, name).locator('.sec-name').click();
const part = (page, text) => page.locator('#panelBody summary', { hasText: text }).click();
const act = (page, text) => page.locator(`#panel button:text-is("${text}")`).click();
const undoToast = (page) => page.locator('.toast >> text=Undo').last().click();
const more = async (page, dlg) => { await page.click('#moreBtn'); await page.click(`#moreMenu [data-dlg=${dlg}]`); };
const app = (page, name) => page.click(`#apps .app:text-is("${name}")`);
const hostBy = async (page, v) => { const o = page.locator('.hosted > button'); if (await o.getAttribute('aria-expanded') !== 'true') await o.click(); await page.check(`input[name=host][value=${v}]`); };
const browse = async (page) => { if (await page.isVisible('#panel')) await page.click('#panelDone'); if (!(await page.isVisible('#shelf'))) await page.click('#shelfBtn'); await page.click('#shelfBody >> text=Browse everything'); await page.waitForSelector('#addDlg[open]'); };
const add = async (page, way) => { await browse(page); if (way) await page.click(`#otherWays >> text=${way}`); };
const view = async (page, v) => { await page.click('#moreBtn'); await page.click(`#moreMenu [data-view=${v}]`); };
const starter = async (page, id) => { await page.click('#moreBtn'); await page.click('#startBtn'); await page.click(`.starter[data-id=${id}]`); };
const plan = async (page) => { await page.click('#moreBtn'); await page.click('#moreMenu [data-plan]'); };
const design = (page) => page.click('#panel >> text=Design this cover');
const noWorker = (page) => page.evaluate(() => { Studio.index.addon.worker = ''; });
const drag = async (page, from, to, dx = 0, dy = 0) => {
  await from.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(80); const a = await from.boundingBox(), b = await to.boundingBox(), x = a.x + Math.min(100, a.width / 2), y = a.y + Math.min(20, a.height / 2);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + Math.sign(dx) * 20, y + Math.sign(dy) * 20, { steps: 4 }); await page.mouse.move(dx ? b.x + b.width / 2 + dx : x, y + dy, { steps: 14 }); await page.waitForTimeout(250); await page.mouse.up(); await page.waitForTimeout(150);
};
const PNG = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };

// ---- First sight ----
test('first sight: a finished screen, one box and Install; nothing else asks for attention', async (page) => {
  assert.equal(await page.getAttribute('body', 'data-step'), 'edit'); await page.waitForSelector('#hero .hero-pic'); assert.ok(await page.locator('#canvas .sec').count() > 4); assert.equal(await page.isVisible('#panel'), false);
  const seen = await page.evaluate(() => [...document.querySelectorAll('.top button, .top a, #askBar input, #askBar button')].filter((e) => e.offsetParent && !e.disabled && getComputedStyle(e).visibility !== 'hidden').map((e) => e.id || e.textContent.trim())); assert.ok(seen.length <= 5, seen.join()); await shot(page, 'first');
  await edit(page, 'Trending movies'); const few = await page.locator('#panel button:visible, #panel input:visible, #panel summary:visible').count(); assert.ok(few <= 13, `a tap shows ${few} things`); assert.equal(await page.isVisible('#askBar'), false);
});
test('ready-made screens: picking one opens it, a changed build stays in Profiles', async (page) => {
  await page.click('#moreBtn'); await page.click('#startBtn'); assert.equal(await page.locator('.starter').count(), 6); await shot(page, 'start'); assert.ok(await page.locator('.starter[data-id=anime] .peek.tiles img').count() > 1);
  await page.click('.starter[data-id=anime]'); assert.equal(await page.getAttribute('body', 'data-step'), 'edit'); assert.equal(await page.textContent('#buildName'), 'Anime fan'); assert.equal(await page.count(), 1, 'an untouched build makes way');
  assert.ok(!JSON.stringify((await page.profile()).covers).includes('posters'), 'stills of the row are worked out, not stored');
  const first = await page.evaluate(() => Studio.profile().state.rows.filter((r) => r.g === 'Explore').map((r) => (Studio.coverOf(r).posters || [])[0]).filter(Boolean)); assert.ok(first.length > 1); assert.equal(new Set(first).size, first.length, 'covers side by side open on different stills');
  await starter(page, 'movies'); assert.equal(await page.count(), 2, 'a chosen build stays'); assert.match(await page.locator('#toasts').innerText(), /still in Profiles/);
  await page.reload(); await page.waitForSelector('body[data-ready]'); assert.equal(await page.getAttribute('body', 'data-step'), 'edit'); assert.equal(await page.textContent('#buildName'), 'Movie night');
});
test('start empty, then add the first row', async (page) => {
  await page.click('#moreBtn'); await page.click('#startBtn'); await page.click('#startEmpty'); await page.waitForSelector('.blank'); await page.keyboard.press('Escape'); await page.click('#nextBtn'); await app(page, 'Stremio'); assert.match(await page.locator('#installBody').innerText(), /no rows yet/); await page.click('#backBtn');
  await page.fill('#ask', 'anime'); await page.waitForSelector('#askSug .sug'); await page.keyboard.press('Enter'); await page.waitForSelector('#canvas .sec.row'); assert.deepEqual(await page.names(), ['Anime']);
});
test('the box: several at once, what a row takes, renaming, movies or series, undo', async (page) => {
  await own(page, [THREE[0]]); await page.fill('#ask', 'trending series, 90s horror, Netflix'); await page.waitForFunction(() => document.getElementById('askAdd').textContent === 'Add 3'); await page.click('#askAdd'); await page.waitForFunction(() => Studio.profile().state.rows.length === 4);
  let s = await page.state(); assert.deepEqual(s.rows[2].s.map((x) => x.split('.')[0]).sort(), ['~movie', '~series'], 'no kind in the name means both'); assert.equal(s.rows[2].x, 1); await page.waitForFunction(() => Studio.compiled()[2].metas.length > 40);
  await page.keyboard.press('Escape'); await edit(page, s.rows[2].n); await page.locator('#panel .quick .seg button', { hasText: 'Movies' }).click(); await page.waitForFunction(() => Studio.profile().state.rows[2].s.length === 1); const rule = (await page.state()).rows[2].s;
  await page.fill('#rowName', 'Korean thrillers'); await page.press('#rowName', 'Enter'); await page.waitForSelector('#panel .offer'); assert.deepEqual((await page.state()).rows[2].s, rule, 'a new name alone changes no titles'); await page.click('#panel .offer'); await page.waitForFunction((r) => Studio.profile().state.rows[2].s[0] !== r, rule[0]);
  assert.ok((await page.state()).rows[2].s.every((x) => /c-kr/.test(x) && /g-thriller/.test(x))); await page.click('#undoBtn'); assert.deepEqual((await page.state()).rows[2].s, rule); await page.click('#panelDone');
  await page.fill('#ask', 'qwxzv blorp'); await page.waitForSelector('#askSug >> text=does not know'); assert.ok(await page.locator('#askSug .chip').count() > 0, 'nonsense gets the closest picks'); assert.equal((await page.names()).length, 4);
});
test('a newer version says so', async (page) => {
  await page.route((u) => u.pathname === '/queued/', (route) => route.fulfill({ contentType: 'text/html', body: '<meta name="build" content="ffffffff">' }));
  await page.evaluate(() => { const n = Date.now; Date.now = () => n() + 864e5; dispatchEvent(new Event('focus')); }); await page.waitForSelector('.toast >> text=Queued was updated');
});

// ---- Changing things ----
test('add from the library: search, titles inside, add, remove, tiles, a place between rows', async (page) => {
  await own(page, THREE); const m = JSON.parse(await readFile(path.join(ROOT, index.catalogs.find((c) => c.category === 'anime').path), 'utf8')).metas[0];
  await add(page); await page.fill('#libSearch', m.name); await page.waitForSelector(`#libList >> text=Has ${m.name}`);
  await page.fill('#libSearch', 'zzzz'); await page.waitForSelector('#quick >> text=does not know'); await page.fill('#libSearch', '');
  await page.click('[aria-label="Add HBO Max"]'); assert.equal((await page.names()).at(-1), 'HBO Max'); await page.click('[aria-label="Remove HBO Max"]'); assert.equal((await page.names()).length, 3);
  await page.click('#libCats >> text=Genres'); await page.click('#libList >> text=/Add all \\d+ as covers/'); const s = await page.state(); assert.ok(s.rows.filter((r) => r.g === 'Genres').length > 5); assert.equal(s.gs.Genres, 'poster');
  await page.locator('#canvas .gap').nth(1).scrollIntoViewIfNeeded(); await page.locator('#canvas .gap').nth(1).hover(); await page.locator('.add-here').nth(1).click(); await page.click('#shelfBody >> text=Browse everything'); await page.click('[aria-label="Add HBO Max"]'); assert.equal((await page.names())[1], 'HBO Max');
});
test('drag rows and tiles with the mouse, move them with keys', async (page) => {
  await own(page, [...THREE.slice(0, 2), ...APPS]);
  await drag(page, sec(page, 'Trending movies').locator('.sec-head'), sec(page, 'Trending series'), 0, 50); assert.deepEqual((await page.names()).slice(0, 2), ['Trending series', 'Trending movies']); assert.equal(await page.isVisible('#panel'), false, 'a drag is not a tap');
  await drag(page, tile(page, 'streaming-netflix'), tile(page, 'streaming-hulu'), 60); assert.deepEqual((await page.names()).slice(2), ['HBO Max', 'Hulu', 'Netflix']);
  await sec(page, 'Trending movies').locator('.grip').press('ArrowUp'); assert.equal((await page.names())[0], 'Trending movies'); assert.equal(await page.evaluate(() => document.activeElement.className), 'grip');
  await tile(page, 'streaming-netflix').press('Alt+ArrowLeft'); assert.deepEqual((await page.names()).slice(2), ['HBO Max', 'Netflix', 'Hulu']);
  await page.click('#undoBtn'); await page.click('#undoBtn'); await page.click('#undoBtn'); assert.deepEqual((await page.names()).slice(0, 3), ['Trending series', 'Trending movies', 'Netflix'], 'one drag is one undo step');
});
// Press, wander off a little, arrive, wait, let go. Places are read when they are needed, after scrolling.
const carry = async (page, from, to, wait = 200) => { const [x, y] = await from(), step = (a, b) => page.mouse.move(a, b); await step(x, y); await page.mouse.down(); await step(x + 12, y + 8); const [u, v] = await to(); await page.mouse.move(u, v, { steps: 12 }); await page.waitForTimeout(wait); await page.mouse.up(); await page.waitForTimeout(320); };
const at = (l, fx = .5, fy = .5) => async () => { const b = await l.boundingBox(); return [b.x + b.width * fx, b.y + b.height * fy]; };
const blocks = (page) => page.evaluate(() => Studio.blocks(Studio.profile().state).map((b) => (b.kind === 'row' ? b.rows[0].n : `${b.title}: ${b.rows.map((r) => r.n).join(', ')}`)));
const centre = (l) => l.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
const HEADS = [THREE[0], ...APPS, cat('genre-horror', 'Mine'), cat('genre-comedy', 'Mine')];
test('carry a cover to another heading, make it a row, put it back with keys', async (page) => {
  await own(page, HEADS); const hulu = tile(page, 'streaming-hulu'); await centre(hulu);
  await carry(page, at(hulu), at(tile(page, 'genre-comedy'), .4)); assert.deepEqual((await blocks(page)).slice(1), ['Apps: Netflix, HBO Max', 'Mine: Horror movies, Hulu, Comedy movies'].map((x) => x).map((x, i) => i ? `Mine: ${[index.catalogs.find((c) => c.id === 'genre-horror').name, 'Hulu', index.catalogs.find((c) => c.id === 'genre-comedy').name].join(', ')}` : x));
  await hulu.press('Alt+ArrowUp'); assert.match((await blocks(page))[1], /Hulu/); assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'r:streaming-hulu');
  await carry(page, at(hulu), async () => { const b = await sec(page, 'Apps').boundingBox(); return [b.x + 300, b.y + 2]; }); assert.equal((await blocks(page))[1], 'Hulu'); await page.click('#undoBtn');
  await page.mouse.move(300, 300); const [x, y] = await at(hulu)(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 90, y + 90, { steps: 5 }); await page.keyboard.press('Escape'); await page.mouse.up(); assert.match((await blocks(page))[1], /Hulu/, 'Escape lets go of it'); await page.waitForFunction(() => !document.querySelector('.ghost-card')); assert.equal(await page.isVisible('#panel'), false);
});
test('hold one over another to combine: covers, rows, and split again', async (page) => {
  await own(page, HEADS); await centre(tile(page, 'streaming-hulu')); await carry(page, at(tile(page, 'streaming-hulu')), at(tile(page, 'streaming-netflix')), 750); assert.match((await blocks(page))[1], /^Apps: Netflix and Hulu, HBO Max$/); let r = (await page.state()).rows.find((x) => x.i === 'streaming-netflix'); assert.deepEqual(r.s, ['streaming-netflix', 'streaming-hulu']); assert.equal(r.x, 1);
  assert.equal(await page.evaluate(() => Studio.daily(Studio.profile().state.rows[1])), true, 'it still fills itself'); await act(page, 'Split'); assert.equal((await blocks(page))[1], 'Apps: Netflix, Hulu, HBO Max'); await page.click('#panelDone');
  await own(page, THREE); const names = await page.names(); await page.evaluate(() => scrollTo(0, 300)); const [x, y] = await at(sec(page, names[1]).locator('.sec-head'), .3)(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 10, { steps: 3 }); await page.waitForTimeout(250); const up = await sec(page, names[0]).boundingBox(), me = await sec(page, names[1]).boundingBox(); await page.mouse.move(x, y + 10 - (me.y - up.y) * .4, { steps: 5 }); await page.waitForTimeout(700); assert.equal(await page.locator('.sec.onto').count(), 1); await page.mouse.up(); assert.equal((await page.names()).length, 2); assert.equal((await page.names())[0], `${names[0]} and ${names[1]}`);
});
test('the shelf: tap or drag a row, a row of covers, a style; empty ones to fill', async (page) => {
  await own(page, HEADS); const piece = (n) => page.locator(`#shelf .piece[aria-label="Add ${n}"]`); await piece('Anime').click(); assert.equal((await blocks(page)).at(-1), 'Anime'); await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.waitForTimeout(700); await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await carry(page, at(piece('Hidden gems')), async () => { const b = await sec(page, 'Trending movies').boundingBox(); return [300, b.y + 12]; }); assert.equal((await blocks(page))[0], 'Hidden gems');
  await sec(page, 'Mine').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await carry(page, at(piece('Trending')), at(tile(page, 'genre-horror'), .1)); assert.match((await blocks(page)).find((x) => /^Mine/.test(x)), /^Mine: Trending, /);
  await page.click('#shelf [aria-label^="Add Decades,"]'); assert.match((await blocks(page)).at(-1), /^Decades: 2020s, 2010s/); await page.click('#shelfBody >> text="Empty row"'); assert.equal((await blocks(page)).at(-1), 'My row'); await page.keyboard.type('Sunday'); await page.keyboard.press('Enter'); assert.equal((await blocks(page)).at(-1), 'Sunday'); await page.click('#panelDone');
  await page.click('#shelfTabs >> text=Style'); await sec(page, 'Mine').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.locator('#shelf .piece[aria-label^="Neon"]').scrollIntoViewIfNeeded(); await carry(page, at(page.locator('#shelf .piece[aria-label^="Neon"]')), at(tile(page, 'genre-horror'))); let c = (await page.profile()).covers; assert.equal(c['genre-horror'].look, 'neon'); assert.ok(!c['genre-comedy']);
  await page.click('#shelf .piece[aria-label^="Pastel"]'); c = (await page.profile()).covers; assert.deepEqual((await page.state()).rows.filter((r) => r.g && (c[r.i] || {}).look !== 'pastel').map((r) => [r.i, c[r.i]]), []); await page.click('#shelfTabs >> text=Add'); await page.click('#shelf [aria-label^="Add Moods,"]'); c = (await page.profile()).covers; assert.ok((await page.state()).rows.filter((r) => r.g === 'Moods').every((r) => c[r.i].look === 'pastel'), 'new covers match the rest');
  await page.fill('#ask', 'anime + horror'); await page.waitForSelector('#askSug >> text=Anime or horror'); await page.waitForSelector('#askSug >> text=Only titles that are both');
});
test('typing "like Netflix" arranges the screen; your own rows are kept and come back', async (page) => {
  await own(page, HEADS); const was = await blocks(page), before = JSON.stringify((await page.state()).rows); await page.fill('#ask', 'netflix home'); await page.waitForSelector('#askSug >> text=Like Netflix'); assert.equal(await page.locator('#askSug .sug').count(), 2);
  await page.fill('#ask', 'make it look like netflix'); await page.waitForFunction(() => document.querySelectorAll('#askSug .sug').length === 1); await page.keyboard.press('Enter'); await page.waitForFunction(() => (window.Studio.profile().like || {}).id === 'netflix'); assert.ok((await blocks(page)).length >= 10);
  await page.click('#shelf [aria-label="Put back Mine"]'); assert.match((await blocks(page)).at(-1), /^Mine: /); await page.click('#shelfTabs >> text=Style'); await page.click('#shelf [aria-label^="Like Disney"]'); await page.waitForFunction(() => window.Studio.profile().like.id === 'disney');
  const c = await page.evaluate(() => { const p = window.Studio.profile(), r = p.state.rows.find((x) => x.n === 'Disney'); return p.covers[r.i].service; }); assert.equal(c, 'none');
  const back = await page.evaluate(async () => { const t = JSON.stringify({ queuedBackup: 1, profiles: window.Studio.store.profiles }); await window.Studio.restore(t); return [window.Studio.profile().like.id, window.Studio.profile().mine.rows.length]; }); assert.deepEqual(back, ['disney', JSON.parse(before).length]);
  await page.click('#shelf [aria-label="My own screen"]'); assert.deepEqual(await blocks(page), was); assert.equal(JSON.stringify((await page.state()).rows), before);
  await page.click('#undoBtn'); assert.match((await blocks(page))[0], /^Choose a world/);
});
test('covers reach the apps: a look has an address for every cover, a link brings the look along, and the rest is named', async (page) => {
  await own(page, HEADS); await page.evaluate(() => window.Studio.arrange(window.QueuedLooks.byId('netflix'))); await page.waitForFunction(() => (window.Studio.profile().like || {}).id === 'netflix');
  const r = await page.evaluate(() => { const S = window.Studio, s = S.state(); return { tiles: s.rows.filter((x) => x.g), gaps: S.coverGaps().length, kept: S.profile().state.rows.some((x) => x.c), url: S.address(), share: window.QueuedEngine.encodeState(S.state(S.profile(), false)) }; });
  assert.ok(r.tiles.length > 5 && r.tiles.every((x) => /^\/covers\/drawn\/\w+\.jpg$/.test(x.c)), JSON.stringify(r.tiles)); assert.equal(r.gaps, 0); assert.equal(r.kept, false); for (const x of r.tiles) assert.equal((await page.request.get(HOME + x.c.slice(1))).status(), 200);
  await page.evaluate((h) => { location.hash = `#b=${h}`; }, r.share); await page.click('#askBtns >> text=Add as a new profile'); await page.waitForFunction(() => window.Studio.store.profiles.length === 2);
  const c = await page.evaluate(() => { const p = window.Studio.profile(), x = p.state.rows.filter((q) => q.g); return x.map((q) => [p.covers[q.i].theme, p.covers[q.i].bg, q.c]); }); assert.ok(c.every((x) => x[0] === 'bigtype' && x[1] && !x[2]), JSON.stringify(c));
  assert.deepEqual(await page.evaluate(() => window.Studio.state().rows.filter((x) => x.g).map((x) => x.c)), r.tiles.map((x) => x.c), 'the same covers again');
  await page.evaluate(() => { const S = window.Studio, x = S.profile().state.rows.find((q) => q.g); S.wear([x.i], { theme: 'neon', colour: '#123456' }, 'Mine'); }); assert.equal(await page.evaluate(() => window.Studio.coverGaps().length), 1);
});
test('empty everything: one step, undo, brought back after a reload, a ready-made screen or a dragged row fills it', async (page) => {
  await own(page, HEADS); await page.evaluate(() => window.Studio.arrange(window.QueuedLooks.byId('netflix'))); const was = await blocks(page), full = await page.evaluate(() => JSON.stringify([Studio.profile().state.rows, Studio.profile().covers, Studio.profile().look, Studio.profile().like])); const now = () => page.evaluate(() => JSON.stringify([Studio.profile().state.rows, Studio.profile().covers, Studio.profile().look, Studio.profile().like]));
  await page.click('.foot >> text=Empty everything'); await page.waitForSelector('.blank'); assert.equal((await blocks(page)).length, 0); await page.click('#toasts >> text=Undo'); assert.deepEqual(await blocks(page), was); assert.equal(await now(), full);
  await page.click('#moreBtn'); await page.click('#emptyBtn'); await page.waitForSelector('.blank'); await page.reload(); await page.waitForSelector('body[data-ready]'); assert.equal(await page.locator('.blank .starter').count(), 6); await shot(page, 'empty');
  await page.click('.blank >> text=Bring back what I had'); assert.equal(await now(), full); await page.click('.foot >> text=Empty everything');
  const p = await page.locator('#shelf .piece').first().boundingBox(), d = await page.locator('.drop-here').boundingBox(); await page.mouse.move(p.x + 50, p.y + 30); await page.mouse.down(); await page.mouse.move(p.x - 40, p.y + 60, { steps: 4 }); await page.mouse.move(d.x + d.width / 2, d.y + 60, { steps: 8 }); await page.mouse.up(); await page.waitForSelector('#canvas .sec'); assert.equal((await blocks(page)).length, 1);
  await page.click('#moreBtn'); await page.click('#lastBtn'); assert.equal(await now(), full); await page.click('#moreBtn'); await page.click('#lastBtn'); assert.equal((await blocks(page)).length, 1, 'the two screens change places');
  await page.click('.foot >> text=Empty everything'); await page.click('.blank .starter[data-id=anime]'); assert.ok((await blocks(page)).length > 2); assert.equal(await page.count(), 1, 'no extra profile');
});
test('a plain mouse reaches everything: no list in the shelf hides sideways, rows have an arrow in sight', async (page) => {
  for (const [w, h] of [[1728, 990], [1280, 560]]) { await page.setViewportSize({ width: w, height: h }); for (const t of ['add', 'style']) { await page.evaluate((x) => window.Studio.openShelf(x), t); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#shelf *')].filter((e) => e.offsetParent && e.clientWidth > 40 && /auto|scroll/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 2).map((e) => e.className)), [], t);
    const box = await page.locator('#shelfBody').boundingBox(); await page.mouse.move(box.x + 60, box.y + 60); for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 400); await page.waitForFunction(() => { const e = document.getElementById('shelfBody'); return e.scrollTop + e.clientHeight >= e.scrollHeight - 2; }); } }
  await page.setViewportSize({ width: 1440, height: 900 }); await page.mouse.move(5, 5); const next = page.locator('#canvas .rail-box .next').first(); await next.scrollIntoViewIfNeeded(); assert.ok(+(await next.evaluate((e) => getComputedStyle(e).opacity)) > .5); await next.click(); await page.waitForFunction(() => document.querySelector('#canvas .rail').scrollLeft > 100);
});
test('say what to change: move, combine, shapes, styles, several at once, one undo; a wrong name gets a suggestion', async (page) => {
  await own(page, HEADS); const was = await blocks(page), say = async (t) => { await page.fill('#ask', t); await page.waitForSelector('#askSug .sug.change'); await page.keyboard.press('Enter'); await page.waitForTimeout(120); };
  await say('move mine to the top'); assert.match((await blocks(page))[0], /^Mine: /); await page.waitForTimeout(1200); assert.ok(await sec(page, 'Mine').evaluate((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.top < innerHeight - 100; }), 'what moved is in view'); await page.click('#undoBtn'); assert.deepEqual(await blocks(page), was);
  await say('combine horror and comedy'); assert.match((await blocks(page)).join(), /Horror and Comedy/i); await say('split horror and comedy'); assert.deepEqual((await blocks(page)).map((x) => x.split(': ')[1]), was.map((x) => x.split(': ')[1]));
  const before = JSON.stringify(await page.profile()); await say('move mine to the top and make mine square'); let st = await page.state(); assert.equal(st.gs.Mine, 'square'); assert.match((await blocks(page))[0], /^Mine: /); await page.click('#toasts >> text=Undo'); assert.equal(JSON.stringify(await page.profile()), before, 'one undo for both');
  await say('neon covers'); const p = await page.profile(); assert.ok((await page.state()).rows.filter((r) => r.g).every((r) => p.covers[r.i].look === 'neon')); await say('add anime above mine'); const b = await blocks(page); assert.equal(b[b.findIndex((x) => /^Mine/.test(x)) - 1], 'Anime');
  await page.fill('#ask', 'move mime to the topp'); await page.fill('#ask', 'move mnie row thing to the top'); await page.waitForSelector('#askSug >> text=/There is no/'); const n = await blocks(page); await page.keyboard.press('Enter'); assert.deepEqual(await blocks(page), n, 'nothing happens');
  await page.fill('#ask', 'horror'); await page.waitForSelector('#askSug .sug:not(.change)'); assert.equal(await page.locator('#askSug .sug.change').count(), 0);
});
test('type over a name on the screen; the tools sit beside it', async (page) => {
  await own(page, HEADS); await edit(page, 'Apps'); await page.keyboard.type('Where to watch'); await page.keyboard.press('Enter'); assert.match((await blocks(page))[1], /^Where to watch: /); await page.waitForSelector('#tools:not([hidden])'); await page.click('#tools [aria-label=Poster]'); assert.equal((await page.state()).gs['Where to watch'], 'poster');
  await sec(page, 'Where to watch').locator('.sec-name').click(); await page.keyboard.type('Nope'); await page.keyboard.press('Escape'); assert.match((await blocks(page))[1], /^Where to watch: /); await page.click('#tools [aria-label=Hide]'); assert.equal((await page.state()).rows.filter((r) => r.o).length, 3);
});
test('drag with a finger after a short hold, swipe without moving anything', async (page) => {
  await own(page, THREE); const cdp = await page.context().newCDPSession(page), b = await sec(page, 'Trending movies').locator('.sec-head').boundingBox(), x = b.x + 150, y = b.y + 14, touch = (type, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: py }] });
  await touch('touchStart', y); await touch('touchMove', y - 30); await touch('touchEnd'); await page.waitForTimeout(700); assert.equal((await page.names())[0], 'Trending movies');
  await sec(page, 'Trending movies').evaluate((e) => scrollBy({ top: e.getBoundingClientRect().top - 200, behavior: 'instant' })); await page.waitForTimeout(200); const c = await sec(page, 'Trending movies').locator('.sec-head').boundingBox(), y2 = c.y + 14; await touch('touchStart', y2); await page.waitForTimeout(500); for (let i = 1; i <= 12; i++) { await touch('touchMove', y2 + i * 7); await page.waitForTimeout(20); } await page.waitForTimeout(250); await touch('touchEnd'); await page.waitForTimeout(250);
  assert.notEqual((await page.names())[0], 'Trending movies');
}, { width: 390, height: 844, hasTouch: true, isMobile: true });
test('one row: name, its own shape, switch, place, duplicate, reset, remove, undo and redo', async (page) => {
  await own(page, THREE); const look = () => page.$$eval('.sec.row .rail', (l) => l.map((e) => e.className)); assert.deepEqual(await look(), Array(3).fill('rail poster'));
  await edit(page, 'Trending series'); await page.fill('#rowName', 'On tonight'); assert.equal((await page.names())[1], 'On tonight');
  await page.locator('#tools [aria-label=Wide]').click(); assert.deepEqual(await look(), ['rail poster', 'rail wide', 'rail poster']); assert.equal((await page.state()).rows[1].a, 'wide');
  await page.locator('#tools [aria-label=Square]').click(); assert.deepEqual(await look(), ['rail poster', 'rail square', 'rail poster']); await shot(page, 'row');
  await page.click('#panel [role=switch]'); assert.equal((await page.state()).rows[1].o, 1); await page.keyboard.press('Escape'); assert.equal(await page.isVisible('#panel'), false); await page.locator('.sec.off .switch').click(); assert.ok(!(await page.state()).rows[1].o);
  await edit(page, 'On tonight'); await page.click('#tools [aria-label="Move up"]'); assert.equal((await page.names())[0], 'On tonight'); await act(page, 'Duplicate'); assert.deepEqual((await page.names()).slice(0, 2), ['On tonight', 'On tonight copy']);
  await act(page, 'Reset row'); assert.equal((await page.names())[1], 'Trending series'); await page.click('#tools [aria-label=Remove]'); assert.equal((await page.names()).length, 3); await undoToast(page); assert.equal((await page.names()).length, 4); await page.click('#redoBtn'); assert.equal((await page.names()).length, 3);
  await page.keyboard.press('Control+z'); assert.equal((await page.names()).length, 4); await page.keyboard.press('Control+Shift+z'); assert.equal((await page.names()).length, 3);
});
test('combine two rows: preview, order, automatic kind, split gives them back', async (page) => {
  await own(page, THREE); const row = async () => (await page.state()).rows[0], before = JSON.stringify(await page.state());
  await edit(page, 'Trending movies'); await part(page, 'Where titles come from'); await page.selectOption('#mergeRow', 'r:trending-series'); await page.waitForSelector('#panel >> text=/\\d+ titles together, (no repeats|\\d+ repeats? left out)/'); assert.equal((await page.names()).length, 3, 'nothing changes before Combine');
  await act(page, 'Combine'); assert.equal((await page.names()).length, 2); assert.deepEqual((await row()).s, ['trending-movies', 'trending-series']); assert.equal((await row()).t, 'series', 'a tie is listed under series');
  assert.match(await page.locator('#panelBody .part summary').first().innerText(), /Movies and series/); const kinds = () => page.evaluate(() => Studio.compiled()[0].metas.slice(0, 4).map((m) => m.type).join()); assert.equal(await kinds(), 'movie,movie,movie,movie');
  await act(page, 'Mixed together'); assert.equal((await row()).x, 1); assert.equal(await kinds(), 'movie,series,movie,series'); await shot(page, 'combined');
  await part(page, 'Advanced'); await page.selectOption('#rowKind', 'movie'); assert.equal((await row()).t, 'movie'); await page.selectOption('#rowKind', ''); assert.equal((await row()).t, 'series');
  await act(page, 'Split'); assert.equal(JSON.stringify(await page.state()), before);
});
test('titles by hand: add, remove, own list, reset', async (page) => {
  await own(page, THREE); await edit(page, 'Trending movies'); await part(page, 'Movies'); const n = +(await page.locator('#panel .count').first().innerText());
  await page.fill('#addTitle', 'conversation'); await page.click('[aria-label="Add The Conversation"]'); assert.equal((await page.state()).rows[0].m[0][0], 'tt0071360'); assert.equal(+(await page.locator('#panel .count').first().innerText()), n + 1);
  await page.locator('#panel .titles:not(.found) .icon-btn').first().click(); const r = (await page.state()).rows[0]; assert.deepEqual(r.s, []); assert.equal(r.m.length, n); assert.match(await page.locator('#toasts').innerText(), /stops updating daily/);
  await act(page, 'Reset row'); assert.deepEqual((await page.state()).rows[0].s, ['trending-movies']);
});
test('headings and tiles: make, rename, shape, switch, take out, turn into rows', async (page) => {
  await own(page, THREE); await edit(page, 'Netflix'); await part(page, 'Show as a cover'); await act(page, 'New heading'); await page.fill('#headName', 'My apps'); let s = await page.state(); assert.deepEqual(s.rows.map((r) => r.g || ''), ['', '', 'My apps']);
  const q = await page.locator('#tools [aria-label=Square]').boundingBox(); await page.mouse.move(q.x + 20, q.y + 20); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); assert.equal((await page.state()).gs?.['My apps'], 'square', 'a slow click straight after typing a name counts, and for the new name'); await page.fill('#headName', 'Apps'); await page.press('#headName', 'Enter'); s = await page.state(); assert.equal(s.gs.Apps, 'square'); assert.equal(s.gs['My apps'], undefined);
  await act(page, 'Add a cover'); await page.click('#shelfBody >> text=Browse everything'); await page.click('[aria-label="Add HBO Max"]'); await page.click('#addDlg [data-close]'); assert.deepEqual((await page.state()).rows.filter((r) => r.g === 'Apps').map((r) => r.n), ['Netflix', 'HBO Max']); await edit(page, 'Apps'); await shot(page, 'heading');
  await page.click('#panel [aria-label="Show Apps"]'); assert.equal((await page.state()).rows.filter((r) => r.o).length, 2); await page.click('#panel [aria-label="Show Apps"]');
  await tile(page, 'streaming-netflix').click(); await act(page, 'Make it a row'); assert.equal((await page.state()).rows.filter((r) => r.g).length, 1);
  await edit(page, 'Apps'); await act(page, 'Turn into rows'); assert.equal((await page.state()).rows.filter((r) => r.g).length, 0);
});
test('a tile shows its name below only when the cover does not', async (page) => {
  await own(page, [cat('genre-action', 'Mixed'), cat('streaming-netflix', 'Mixed'), cat('best-of-the-90s', 'Mixed')]); assert.deepEqual(await page.locator('#canvas .tile .under-name').allTextContents(), ['Action']);
  await page.evaluate(() => Studio.edit((p) => { p.covers['genre-action'] = { theme: 'scene', scene: 'action', showTitle: true }; })); assert.equal(await page.locator('#canvas .tile .under-name').count(), 0);
  await page.evaluate(() => Studio.edit((p) => { p.covers = {}; })); for (const v of ['tv', 'mobile']) { await view(page, v); assert.deepEqual(await page.locator('#frame .qp-tile .qp-under-name').allTextContents(), ['Action'], v); assert.match(await page.locator('#frame .qp-tile img').first().getAttribute('src'), /covers\/poster\/genre-action\.jpg|covers\/wide\/genre-action\.jpg/); }
});
test('filters: no ratings means no rating filter, no repeats, years, clear', async (page) => {
  await own(page, [cat('trending-movies'), { ...cat('trending-movies'), i: 'twin', n: 'Twin' }], { r: 8 }); await more(page, 'filtersDlg');
  if (!(await page.evaluate(() => Studio.hasRatings()))) { assert.equal(await page.isDisabled('#minRating'), true); assert.match(await page.locator('#rateNote').innerText(), /no ratings yet/); }
  await page.check('#dedupe'); assert.equal((await page.state()).d, 1);
  await page.fill('#yearFrom', '2030'); await page.fill('#yearTo', '2020'); await page.press('#yearTo', 'Tab'); assert.deepEqual((await page.state()).y, [2020, 2030]);
  await page.click('#filtersDlg >> text=Clear filters'); const s = await page.state(); assert.ok(!s.y && !s.d);
  await page.fill('#yearTo', '1890'); await page.press('#yearTo', 'Tab'); await page.click('#filtersDlg [data-close]'); assert.match(await sec(page, 'Trending movies').innerText(), /No title here is from/); await sec(page, 'Trending movies').locator('text=Clear filters').click(); assert.ok(!(await page.state()).y);
});
test('filters: the rating slider narrows rows when titles have ratings', async (page) => {
  await own(page, THREE); const n = () => page.evaluate(() => Studio.compiled()[0].metas.length), all = await n(); await more(page, 'filtersDlg');
  await page.focus('#minRating'); for (let i = 0; i < 16; i++) await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250); assert.equal((await page.state()).r, 8); const left = await n(); assert.ok(left > 0 && left < all);
  await page.keyboard.press('Escape'); await page.click('#undoBtn'); assert.ok(!(await page.state()).r, 'one drag is one undo step');
}, { at: `${ORIGIN}/rated/` });

test('a row from a mood, without a key, and nothing leaves the page', async (page) => {
  await own(page, THREE); await add(page, 'From a mood'); await page.click('#moodGo'); assert.match(await page.locator('#makeError').innerText(), /Type a mood/);
  await page.click('#moodIdeas .chip >> nth=0'); await page.waitForSelector('#draft .picks li'); const n = await page.locator('#draft .picks li').count(); assert.ok(n > 3); assert.equal(await page.locator('#aiBox').getAttribute('open'), null);
  await page.locator('#draft .picks input').first().uncheck(); await page.fill('#draftName', 'Rainy night'); await page.click(`text=Add row with ${n - 1} titles`);
  const r = (await page.state()).rows.at(-1); assert.equal(r.n, 'Rainy night'); assert.equal(r.m.length, n - 1); assert.deepEqual(page.calls, []);
});
test('a row by name, from pasted text and from a file', async (page) => {
  await own(page, THREE); await add(page, 'One title'); await page.fill('#titleText', 'heat'); await page.click('#titleHits [aria-label="Add Heat"]'); await page.click('text=Add row with 1 title'); assert.equal((await page.state()).rows.at(-1).m[0][0], 'tt0113277');
  await add(page, 'From a list'); await page.fill('#listText', 'Heat (1995)\nThe Conversation (1974)\nNo Such Film At All (1901)'); await page.click('#listTextGo'); await page.waitForSelector('text=Found 2 of 3 titles'); await page.click('text=Add row with 2 titles'); assert.equal((await page.state()).rows.at(-1).m.length, 2);
  await add(page, 'From a list'); await page.setInputFiles('#listFile', { name: 'watchlist.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Name,Year,Letterboxd URI\n2024-01-01,Heat,1995,x\n') }); await page.waitForSelector('text=Add row with 1 title');
  await page.fill('#listUrl', 'not a link'); await page.click('#listGo'); await page.waitForSelector('#makeError:not([hidden])');
});
test('a row from an AI service; the key goes only there and is never in the build', async (page) => {
  await own(page, THREE); await add(page, 'From a mood'); await page.click('#aiBox summary'); await page.fill('#moodText', 'heists'); await page.click('#aiGo'); assert.match(await page.locator('#makeError').innerText(), /key first/);
  page.ai = JSON.stringify({ name: 'One last job', titles: [{ title: 'Heat', year: 1995, type: 'movie' }, { title: "Ocean's Eleven", year: 2001, type: 'movie' }, { title: 'Imaginary Heist', year: 2003, type: 'movie' }] });
  await page.fill('#aiKey', 'test-key-123'); await page.click('#aiGo'); await page.waitForSelector('text=Found 2 of 3 titles'); await page.click('text=Add row with 2 titles'); assert.equal((await page.names()).at(-1), 'One last job');
  assert.ok(!(await page.evaluate(() => localStorage['queued.profiles'])).includes('test-key-123')); assert.ok(page.calls.every((c) => !(c.url + c.body).includes('test-key-123')));
  await add(page, 'From a mood'); if (!(await page.isVisible('#aiForget'))) await page.click('#aiBox summary'); await page.click('#aiForget'); assert.ok(!(await page.stored()).includes('test-key-123'));
});

// ---- Covers, in the real editor ----
test('covers: a style, words, the same style everywhere, reset', async (page) => {
  await own(page, APPS); const covers = async () => (await page.profile()).covers; await tile(page, 'streaming-hbo-max').click(); await design(page); await page.waitForSelector('#panelCover .ce-strip .ce-tile'); await shot(page, 'cover-editor');
  assert.equal(await page.locator('#panelCover .ce-strip').first().locator('[aria-pressed=true]').count(), 1, 'the style in use is marked');
  await page.click('#panelCover [data-style=mesh]'); assert.equal((await covers())['streaming-hbo-max'].theme, 'mesh'); assert.match(await tile(page, 'streaming-hbo-max').locator('img').getAttribute('src'), /^(blob|data):/);
  await page.evaluate(() => Studio.edit((p) => { p.covers['streaming-hulu'] = { theme: 'grain', title: 'My Hulu' }; })); await act(page, 'Use this style on every cover in Apps');
  let c = await covers(); assert.deepEqual(APPS.map((r) => c[r.i].theme), ['mesh', 'mesh', 'mesh']); assert.equal(c['streaming-hulu'].title, 'My Hulu', 'words stay with their own tile');
  await page.click('#panelCover >> text=Reset cover'); c = await covers(); assert.equal(c['streaming-hbo-max'], undefined); await undoToast(page); assert.equal((await covers())['streaming-hbo-max'].theme, 'mesh');
});
test('covers: a community cover, and a whole set at once', async (page) => {
  await own(page, APPS); const covers = async () => (await page.profile()).covers; await tile(page, 'streaming-netflix').click(); await design(page); await page.click('#panelCover .ce-seg >> text=Community'); await page.waitForSelector('#panelCover [data-ref]'); await shot(page, 'cover-community');
  const pick = page.locator('#panelCover [data-ref]').first(), ref = await pick.getAttribute('data-ref'); await pick.click(); assert.equal((await covers())['streaming-netflix'].community, ref); assert.equal(await page.locator('#panel >> text=Use this style on').count(), 0, 'one picture is not a style for every tile');
  await page.waitForFunction(() => /covers-community|^blob:|^data:/.test(document.querySelector('.tile[data-key="r:streaming-netflix"] img').src));
  await page.locator('#panelCover .ce-by button').first().click(); const c = await covers(); assert.ok(Object.keys(c).length >= 2, 'the set covers more than one tile'); assert.ok(Object.values(c).every((x) => x.community)); await undoToast(page); assert.equal(Object.keys(await covers()).length, 1);
});
test('covers: your own picture stays on its own tile and is refused when there is no room', async (page) => {
  await own(page, APPS); await tile(page, 'streaming-netflix').click(); await design(page); await page.click('#panelCover [data-style=photo]').catch(() => {}); if (!(await page.locator('#panelCover input[type=file]').count())) { await page.click('#panelCover [data-style=mesh]'); await page.click('#panelCover .ce-fine summary'); }
  await page.setInputFiles('#panelCover input[type=file]', PNG); const held = () => page.evaluate(() => { const c = Studio.profile().covers['streaming-netflix'] || {}; return c.picture || c.photo || ''; }); await page.waitForFunction(() => { const c = Studio.profile().covers['streaming-netflix'] || {}; return /^data:image/.test(c.picture || c.photo || ''); });
  await act(page, 'Use this style on everything'); const c = (await page.profile()).covers; assert.ok(!c['streaming-hulu'].picture && !c['streaming-hulu'].photo); const was = await held();
  await page.evaluate(() => { Studio.fits = () => false; }); await page.setInputFiles('#panelCover input[type=file]', { ...PNG, buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }); await page.waitForSelector('.toast >> text=no room left'); assert.equal(await held(), was);
});
test('covers: See all reaches every cover, for one tile or the whole heading', async (page) => {
  await own(page, APPS); const covers = async () => (await page.profile()).covers, n = APPS.length; await tile(page, 'streaming-netflix').click(); await page.click('.see-all'); await page.waitForSelector('#coversDlg[open] .cg-card');
  const all = await page.evaluate(() => [...document.querySelectorAll('.cg-card')].map((b) => b.dataset.k)), want = await page.evaluate(() => [...QueuedTiles.PACKS.flatMap((p) => p.items.map((i) => `cg${p.id}/${i[0]}`)), ...QueuedThemes.LIST.map((t) => 'cgt-' + t.id)]);
  assert.deepEqual(want.filter((x) => !all.includes(x)), [], 'every community cover and theme can be reached'); await shot(page, 'covers-all');
  await page.fill('#coversSearch', 'ghibli'); await page.waitForFunction(() => { const l = document.querySelectorAll('.cg-card'); return l.length > 0 && l.length < 20; }); await page.locator('.cg-card').first().click(); assert.ok((await covers())['streaming-netflix'].community);
  await page.click('#coversTabs >> text=Your photo'); await page.setInputFiles('#cgFile', PNG); await page.waitForFunction(() => /^data:image/.test((Studio.profile().covers['streaming-netflix'] || {}).picture || ''));
  await page.fill('#coversSearch', ''); await page.click('.cg-all'); await page.click('#coversTabs >> text=Themes'); await page.click('.cg-card[data-k=cgt-neon]'); const c = await covers(); assert.equal(Object.keys(c).length, n); assert.ok(Object.values(c).every((x) => x.theme === 'tube' && !x.picture && !x.title), 'a renamed cover keeps its name in step'); assert.equal(await page.getAttribute('.cg-card[data-k=cgt-neon]', 'aria-pressed'), 'true');
  await undoToast(page); assert.ok((await covers())['streaming-netflix'].picture);
});
test('RPDB posters are optional and the key can be forgotten', async (page) => {
  await own(page, THREE); await more(page, 'filtersDlg'); await page.click('#rpdbBox summary'); await page.fill('#rpdbKey', 't0-free-rpdb'); await page.waitForSelector('.compare figure'); await page.check('#rpdbUse');
  assert.ok(await page.evaluate(() => Studio.compiled()[0].metas[0].poster.includes('ratingposterdb.com/t0-free-rpdb'))); await page.click('#rpdbForget'); assert.ok(!(await page.stored()).includes('t0-free-rpdb'));
});

test('TV and phone: only rows that are on, hovering changes nothing', async (page) => {
  await own(page, [THREE[0], { ...THREE[1], o: 1 }, THREE[2]]);
  for (const v of ['tv', 'mobile']) {
    await view(page, v); await page.waitForTimeout(700); const t = await page.locator('#frame').innerText(); assert.match(t, /Trending movies/); assert.ok(!/Trending series/.test(t)); await shot(page, `view-${v}`);
    const still = () => page.evaluate(() => JSON.stringify([document.querySelector('#frame .qp-title').innerHTML, ...[...document.querySelectorAll('#frame .qp-card')].slice(0, 6).map((c) => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })])), before = await still(); await page.locator('#frame .qp-card').nth(2).hover(); await page.waitForTimeout(500); assert.equal(await still(), before);
  }
  await page.click('#views >> text=Back to editing'); const box = () => sec(page, 'Trending movies').locator('.rail').boundingBox(), a = await box(); await sec(page, 'Trending movies').locator('.art').nth(1).hover(); await page.waitForTimeout(300); assert.deepEqual(await box(), a);
});

// ---- Install ----
const steps = (page) => page.locator('#appSteps');
const noTiles = async (page) => { for (const x of ['Stremio', 'Nuvio']) { await app(page, x); assert.ok(!/tiles\/manifest/.test(await steps(page).evaluate((e) => e.innerHTML + [...e.querySelectorAll('input')].map((i) => i.value))), `${x} never gets the tiles address`); } };
test('install the ready-made rows: every app gets the right address', async (page) => {
  await starter(page, 'everything'); await page.click('#nextBtn'); assert.equal(await page.locator('#apps .app').count(), 5); assert.equal(await page.locator('#installBody *').count(), 0, 'one question first');
  await app(page, 'Stremio'); assert.match(await page.getAttribute('#stremioBtn', 'href'), /^stremio:\/\/.*\/queued\/manifest\.json$/); assert.equal(await page.locator('.qr svg path').count(), 1); await page.click('text=Stremio did not open?'); await act2(page, 'Copy address'); assert.equal(await page.clip(), HOME + 'manifest.json'); await shot(page, 'install-stremio');
  await app(page, 'AIOStreams'); await page.click('text=AIOStreams or a Jellyfin app'); assert.equal(await page.inputValue('#tilesUrl'), HOME + 'tiles/manifest.json'); assert.match(await steps(page).innerText(), /Keep AIOMetadata installed/);
  await app(page, 'Odin'); assert.equal(await page.inputValue('#tilesUrl'), HOME + 'tiles/manifest.json'); assert.match(await steps(page).innerText(), /Not tried in Odin itself yet/); await shot(page, 'install-odin');
  await app(page, 'Nuvio'); const nu = await saved(page, () => page.click('text=Download tiles file')); assert.equal(nu.name, 'nuvio-collections.json'); const folders = JSON.parse(nu.text).flatMap((g) => g.folders); assert.ok(folders.length > 0); assert.ok(folders.every((f) => index.catalogs.some((c) => c.id === f.catalogSources[0].catalogId)), 'catalog ids on the site address are library ids');
  await app(page, 'Another app'); assert.equal(await page.inputValue('#address'), HOME + 'manifest.json'); await page.click('#fusionBox summary'); assert.ok(JSON.parse((await saved(page, () => page.click('text=Download JSON'))).text).widgets.length > 0); await noTiles(page);
  await page.click('text=Not working?'); await page.click('#appSteps >> text=Check the live address'); await page.waitForSelector('#appSteps .findings'); assert.match(await page.locator('#appSteps .findings').innerText(), /manifest is valid/);
});
const act2 = (page, text) => page.locator(`#installBody button:text-is("${text}")`).click();
test('install your own build through a Worker link; a later edit says so', async (page) => {
  await own(page, [{ ...THREE[0], n: 'Tonight' }, { ...THREE[2], o: 1 }]); await noWorker(page); await page.click('#nextBtn'); await app(page, 'Another app'); assert.match(await page.locator('#installBody').innerText(), /needs a home/); await page.click('text=Use a Cloudflare Worker'); await page.fill('#workerUrl', 'https://queued.sam.workers.dev/manifest.json'); await page.press('#workerUrl', 'Tab');
  await act2(page, 'Copy address'); const url = await page.clip(), m = /^https:\/\/queued\.sam\.workers\.dev\/c\/([^/]+)\/manifest\.json$/.exec(url); assert.ok(m, url); const s = Q.decodeState(m[1]); assert.equal(s.rows[0].n, 'Tonight'); assert.equal(s.rows.filter((r) => !r.o).length, 1);
  const warned = async () => /You changed this build/.test(await page.locator('#installBody').innerText()); assert.equal(await warned(), false);
  const change = (g) => page.evaluate((g) => Studio.edit((p) => p.state.rows.forEach((r) => { if (g) r.g = g; else delete r.o; })), g); await change('Discover'); assert.equal(await warned(), false, 'headings are not part of the ordinary link'); await change(''); assert.equal(await warned(), true); await act2(page, 'Copy address'); assert.equal(await warned(), false);
  await app(page, 'Odin'); await act2(page, 'Copy tiles address'); const t = /\/c\/([^/]+)\/tiles\/manifest\.json$/.exec(await page.clip()); assert.equal(Q.decodeState(t[1]).rows[0].g, 'Discover'); await noTiles(page);
});
test('install through a Gist: save, update in place, token stays in this tab, open it again', async (page) => {
  await own(page, [cat('trending-movies', 'Discover'), cat('trending-series', 'Discover')]); await noWorker(page); await page.click('#nextBtn'); await app(page, 'Another app'); await page.click('text=Use a Cloudflare Worker'); await page.fill('#workerUrl', 'https://w.dev'); await page.press('#workerUrl', 'Tab'); await hostBy(page, 'gist');
  await page.click('#gistBtn'); assert.match(await page.locator('#saveStatus').innerText(), /token first/); await page.fill('#gistToken', 'ghp_secret1'); await page.click('#gistBtn'); await page.waitForFunction((u) => document.querySelector('#address')?.value === u, `https://w.dev/g/sam/${GIST}/manifest.json`);
  assert.ok(!(await page.stored()).includes('ghp_secret1')); assert.ok(page.gist['queued-build.json'].includes('Discover')); assert.ok(page.gist['queued-studio.json'].includes('Discover'));
  await page.evaluate(() => Studio.edit((p) => { p.state.rows[1].o = 1; })); await page.click('#gistBtn >> text=Update'); await page.waitForFunction(() => /Updated/.test(document.querySelector('#toasts').textContent)); assert.equal(page.calls.filter((c) => /api\.github/.test(c.url)).at(-1).method, 'PATCH');
  await more(page, 'linkDlg'); await page.fill('#linkInput', `https://w.dev/g/sam/${GIST}/tiles/manifest.json`); await page.click('#linkForm >> text=Open link'); await page.click('#askDlg >> text=Add as a new profile'); await page.waitForFunction(() => Studio.store.profiles.length === 2); const p = await page.profile(); assert.equal(p.gist.id, GIST); assert.equal(p.state.rows[0].g, 'Discover');
});
test('install from GitHub: writes manifest, rows, tiles and covers', async (page) => {
  await own(page, [THREE[0], { ...THREE[1], o: 1 }, THREE[2]]); await noWorker(page); await page.click('#nextBtn'); await app(page, 'Another app'); await page.click('.way >> text=Save it on GitHub'); for (const [k, v] of Object.entries({ ghOwner: 'sam', ghRepo: 'screens', ghDir: 'builds/tv', ghToken: 'ghp_secret2' })) { await page.fill('#' + k, v); await page.press('#' + k, 'Tab'); }
  await page.click('#publishBtn'); await page.waitForFunction(() => document.querySelector('#address')?.value.startsWith('https://raw.')); const tree = JSON.parse(page.calls.find((c) => /git\/trees/.test(c.url)).body).tree.map((t) => t.path);
  assert.deepEqual(tree.filter((x) => !x.includes('/tiles/')).sort(), ['catalog/movie/trending-movies.json', `catalog/${THREE[2].t}/streaming-netflix.json`, 'covers/streaming-netflix.png', 'covers/trending-movies.png', 'manifest.json', 'queued-studio.json'].map((x) => 'builds/tv/' + x).sort()); assert.ok(tree.includes('builds/tv/tiles/manifest.json'));
  assert.equal(await page.inputValue('#address'), 'https://raw.githubusercontent.com/sam/screens/main/builds/tv/manifest.json'); assert.match(await page.inputValue('#tilesUrl'), /builds\/tv\/tiles\/manifest\.json$/); assert.ok(!(await page.stored()).includes('ghp_secret2')); assert.ok(page.calls.every((c) => !(c.url + c.body).includes('ghp_secret2')));
  await noTiles(page);
});

// ---- More menu ----
test('profiles: create, rename, duplicate, delete, undo, switch', async (page) => {
  await own(page, THREE); await more(page, 'profilesDlg'); await page.fill('#newProfileName', 'Sunday'); await page.press('#newProfileName', 'Enter'); assert.equal((await page.profile()).name, 'Sunday'); await shot(page, 'profiles');
  await page.click('[aria-label="Duplicate Sunday"]'); await page.click('[aria-label="Delete Sunday copy"]'); await page.locator('dialog .toast >> text=Undo').last().click(); assert.equal(await page.count(), 3);
  await page.click('[aria-label="Open My build"]'); assert.equal(await page.textContent('#buildName'), 'My build'); assert.equal(await page.locator('#canvas .sec').count(), 3);
});
test('share link holds no keys; back up and restore bring covers along', async (page) => {
  await own(page, APPS); await page.evaluate(() => { Studio.setKey('rpdb', 'rpdb-secret'); Studio.setKey('pmdb', 'pmdb-secret'); Studio.edit((p) => { p.rpdb = true; p.covers['streaming-hulu'] = { theme: 'mesh', title: 'My Hulu', size: 120 }; }); });
  await more(page, 'shareDlg'); await page.click('#shareCopy'); assert.equal(Q.decodeState((await page.clip()).split('#b=')[1]).k, undefined);
  let b = await saved(page, () => page.click('#backupBtn')); assert.ok(!/secret/.test(b.text)); await page.check('#backupKeys'); b = await saved(page, () => page.click('#backupBtn')); assert.ok(b.text.includes('rpdb-secret') && !b.text.includes('pmdb-secret'));
  await page.setInputFiles('#restoreFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') }); await page.waitForSelector('#restoreError:not([hidden])');
  await page.setInputFiles('#restoreFile', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(b.text) }); await page.waitForFunction(() => Studio.store.profiles.length === 2); const c = (await page.profile()).covers['streaming-hulu']; assert.deepEqual([c.theme, c.title, c.size], ['mesh', 'My Hulu', 120]);
});
const shared = Q.encodeState({ v: 1, n: 'From a friend', k: 'their-key', rows: [THREE[2]] });
test('a shared link asks before anything changes', async (page) => {
  await page.waitForSelector('#askDlg[open]'); assert.match(await page.locator('#askDlg').innerText(), /From a friend[\s\S]*1 row[\s\S]*key, which is left out/); await page.click('#askDlg >> text=Cancel'); assert.equal(await page.count(), 1); assert.equal((await page.profile()).name, 'My build');
  await page.evaluate((h) => { location.hash = h; }, '#b=' + shared); await page.click('#askDlg >> text=Add as a new profile'); await page.waitForFunction(() => Studio.profile().name === 'From a friend'); assert.equal(await page.count(), 2); assert.ok(!(await page.stored()).includes('their-key'));
}, { hash: '#b=' + shared });
test('a damaged link explains itself', async (page) => { await page.waitForSelector('#askDlg[open]'); assert.match(await page.locator('#askDlg').innerText(), /damaged or cut off/); assert.equal(await page.count(), 1); }, { hash: '#b=N4Ig__broken' });

test('describe what you like: review first, then use, replace and undo', async (page) => {
  await plan(page); await page.click('#planLocal'); assert.match(await page.locator('#planError').innerText(), /Describe/);
  await page.fill('#planText', 'Netflix and Disney+ as tiles, 90s thrillers, something for the kids, no horror'); await page.click('#planLocal'); await page.waitForSelector('#planAdd'); assert.equal((await page.profile()).name, 'My build', 'nothing changes during the review'); await shot(page, 'plan');
  await page.click('#planAdd'); const old = await page.names(); assert.ok(old.includes('Netflix')); assert.deepEqual(page.calls, []);
  await plan(page); await page.fill('#planText', 'Anime'); await page.click('#planLocal'); await page.click('#planReplace'); assert.notDeepEqual(await page.names(), old); await undoToast(page); assert.deepEqual(await page.names(), old);
});
test('describe what you like through an AI chat and with a key', async (page) => {
  const answer = '```json\n' + JSON.stringify({ name: 'Crime nights', rows: [{ name: 'Trending', type: 'movie', library: ['trending-movies', 'made-up'] }, { name: 'One last job', type: 'movie', titles: [{ title: 'Heat', year: 1995 }, { title: 'Imaginary Heist', year: 2003 }] }] }) + '\n```';
  await plan(page); await page.fill('#planText', 'Crime'); await page.click('text=Use any AI chat'); await page.click('#planCopy'); assert.match(await page.clip(), /Crime[\s\S]*JSON/);
  await page.fill('#planAnswer', 'Sorry, I cannot.'); await page.click('#planRead'); await page.waitForSelector('#planError:not([hidden])');
  await page.fill('#planAnswer', answer); await page.click('#planRead'); await page.waitForSelector('#planAdd'); const t = await page.locator('#planReview').innerText(); assert.match(t, /2 rows/); assert.match(t, /1 title not found/); assert.match(t, /does not exist here/);
  await page.evaluate(() => Studio.setKey('gemini', 'k-1')); page.ai = answer; await page.click('#planDlg [data-close]'); await plan(page); await page.click('#planDlg >> text=Connect an AI service'); await page.click('#planAsk'); await page.waitForSelector('#planAdd'); await page.click('#planAdd'); assert.equal((await page.profile()).name, 'Crime nights');
});

// ---- Whole page ----
test('about, menu keys, hostile text, labels', async (page) => {
  await page.focus('#moreBtn'); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); assert.equal(await page.evaluate(() => document.activeElement.dataset.dlg), 'aboutDlg'); await page.keyboard.press('Enter');
  const t = await page.locator('#aboutDlg').innerText(); assert.ok(t.includes(index.credits.notice)); assert.match(t, /not affiliated/); for (const c of await page.evaluate(() => QueuedTiles.CREATORS.map((x) => x.name))) assert.ok(t.includes(c), c); await page.keyboard.press('Escape');
  await own(page, [{ ...THREE[0], n: '<img src=x onerror=alert(1)>' }, ...APPS]); assert.equal(await page.locator('#canvas img[src=x]').count(), 0);
  const unlabelled = async (where) => assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('button, input:not([hidden]), select, textarea')].filter((e) => e.offsetParent && !e.closest('[aria-hidden=true]') && e.getAttribute('aria-hidden') !== 'true' && !(e.textContent.trim() || e.getAttribute('aria-label') || (e.labels && e.labels.length))).map((e) => e.outerHTML.slice(0, 90))), [], where);
  await unlabelled('canvas'); await tile(page, 'streaming-hulu').click(); await design(page); await page.waitForSelector('#panelCover .ce-tile'); await unlabelled('tile'); await edit(page, 'Apps'); await unlabelled('heading'); await page.click('#panelDone'); await page.click('#nextBtn'); await app(page, 'Another app'); await unlabelled('install');
  assert.equal(await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); return ids.length - new Set(ids).size; }), 0);
});
for (const [name, width, height] of [['computer', 1440, 900], ['laptop', 1100, 720], ['tablet', 820, 1100], ['phone', 390, 844]]) test(`nothing runs off the side at ${width} wide`, async (page) => {
  const fits = async (what) => { assert.deepEqual(await page.edges(), [], what); await shot(page, `${name}-${what}`); }; await fits('first'); await page.click('#moreBtn'); await page.click('#startBtn'); await fits('start'); await page.click('.starter[data-id=everything]'); await fits('edit'); await page.evaluate(() => { Studio.prefs.moreOpen = true; });
  await edit(page, 'Trending movies'); await part(page, 'Where titles come from'); await fits('row'); await page.click('#panelDone'); await page.locator('#canvas .tile').first().click(); await design(page); await page.waitForSelector('#panelCover .ce-tile'); await fits('tile'); await page.click('#panelDone');
  for (const v of ['tv', 'mobile']) { await view(page, v); await fits(v); } await page.click('#views >> text=Back to editing');
  await page.fill('#ask', 'korean thr'); await page.waitForSelector('#askSug .sug'); await fits('typing'); await page.fill('#ask', '');
  const inside = async (dlg) => { assert.deepEqual(await page.evaluate((d) => { const e = document.querySelector(d); return e.scrollWidth > e.clientWidth + 1 ? [...e.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > e.getBoundingClientRect().right).slice(0, 4).map((x) => x.className || x.id) : []; }, dlg), [], dlg); await shot(page, `${name}-${dlg.slice(1)}`); };
  await add(page); await inside('#addDlg'); await page.click('#otherWays >> text=From a mood'); await page.click('#moodIdeas .chip >> nth=1'); await page.waitForSelector('#draft li'); await inside('#addDlg'); await page.click('#addDlg [data-close]');
  for (const d of ['profilesDlg', 'shareDlg', 'linkDlg', 'filtersDlg', 'healthDlg', 'aboutDlg']) { await more(page, d); await inside('#' + d); await page.click(`#${d} [data-close]`); }
  await page.click('#nextBtn'); for (const a of ['Stremio', 'Nuvio', 'AIOStreams', 'Odin', 'Another app']) { await app(page, a); await fits(a); }
}, { width, height, ...(width < 900 ? { deviceScaleFactor: 2, hasTouch: true, isMobile: true } : {}) });
test('calm: with reduced motion nothing drifts', async (page) => { assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0); }, { reducedMotion: 'reduce' });

test('film stills: no film twice on the screen, and a new cover changes no other', async (page) => {
  const got = await page.evaluate(async () => {
    const S = window.Studio; await S.loadTags(); const pics = () => Object.fromEntries(S.profile().state.rows.filter((r) => r.g).map((r) => [r.i, (S.coverOf(r).posters || [])[0]])), names = ['Genres', 'Streaming services', 'Studios', 'Decades', 'Anime'];
    S.empty(); for (const g of S.shelfSets().filter((x) => names.includes(x.group))) S.put({ group: g.group, shape: 'wide', rows: g.rows }, {}); await S.load(S.neededIds()); S.wear(null, { theme: 'cinema' }, 'x'); const one = pics();
    S.put({ name: 'Action', s: S.understand('Action').s }, { group: 'Anime', index: 0 }); await S.load(S.neededIds()); const two = pics(); S.store = JSON.parse(JSON.stringify(S.store)); return { one, two, three: pics() };
  });
  const l = Object.values(got.two); assert.ok(l.length > 35); assert.ok(l.every(Boolean)); assert.equal(new Set(l).size, l.length); for (const [k, v] of Object.entries(got.one)) assert.equal(got.two[k], v, k); assert.deepEqual(got.three, got.two);
});

let count = 0; const total = cases.length, started = Date.now();
await Promise.all(Array.from({ length: Number(process.env.JOBS) || 6 }, async () => {
  for (let c; (c = cases.shift());) {
    const [name, fn, o] = c; let page;
    try { page = await open(o); await fn(page); assert.deepEqual(page.errors, []); count++; console.log(`ok   ${name}`); }
    catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n     ${String(e.stack || e).split('\n').slice(0, 14).join('\n     ')}`); if (page && page.errors.length) console.log(page.errors.slice(0, 3)); if (SHOTS && page) await page.screenshot({ path: path.join(SHOTS, `fail-${name.replace(/\W+/g, '-').slice(0, 50)}.png`) }).catch(() => {}); }
    if (page) await page.context().close();
  }
}));
await browser.close(); server.close(); console.log(`${count} of ${total} passed in ${Math.round((Date.now() - started) / 1000)} s`);
