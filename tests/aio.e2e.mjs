// Browser test for the AIOMetadata part of Install. Run: node tests/aio.e2e.mjs [part of a name]  (SHOTS=/dir also saves screenshots, JOBS=n sets how many run at once)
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
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.SHOTS; if (SHOTS) await mkdir(SHOTS, { recursive: true });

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
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const browser = await playwright.chromium.launch();
async function open({ hash = '', width = 1440, height = 900, at = HOME, ...o } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, ...o }), page = await ctx.newPage(); page.setDefaultTimeout(10000);
  // The real clipboard is shared by every page of the browser, so each case gets one of its own.
  await ctx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.clip = t; } } }); });
  page.errors = []; page.calls = []; 
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(`${m.text()} ${m.location().url || ''}`); }); page.on('pageerror', (e) => page.errors.push(String(e.stack || e)));
  await ctx.route((u) => u.origin !== ORIGIN && /^https?:$/.test(u.protocol), async (route) => {
    const rq = route.request(), url = new URL(rq.url()), json = (b, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(b) });
    if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const pic = /\/(poster|background|logo)\/\w+\/(tt\d+)/.exec(url.pathname); if (/metahub/.test(url.host) && pic) return route.fulfill({ headers: CORS, contentType: 'image/svg+xml', body: scene(pic[2], pic[1] === 'poster') });
    if (/ratingposterdb/.test(url.host)) return route.fulfill({ headers: CORS, contentType: 'image/svg+xml', body: scene(url.pathname, true) });
    page.calls.push({ method: rq.method(), url: url.href, body: rq.postData(), auth: rq.headers().authorization || '' });
    if (url.host === 'pics.example') return route.fulfill({ contentType: 'image/svg+xml', body: scene(url.pathname) });
    return route.abort();
  });
  page.all = []; page.on('request', (r) => page.all.push([r.url(), r.postData()]));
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

// An invented export. KEY stands for anything private in it.
const KEY = 'eyJmYWtlIjoiTk9UQVJFQUxLRVkifQ', ADDON = `https://addon.example/stremio/0f0f0f0f-1111-2222-3333-444444444444/${KEY}`, pic = (n) => `https://pics.example/${n}.png`;
const src = (id, more = {}) => ({ catalogId: id, type: 'movie', name: id, genre: null, aiometadata: { version: 1, catalog: { id, type: 'movie', name: `Name of ${id}`, source: 'custom', enabled: true, showInHome: false, sourceUrl: `${ADDON}/${id}.json`, ...more } } });
const tile = (id, title, more = {}) => ({ id, title, shape: 'LANDSCAPE', hideTitle: false, coverImageUrl: pic(id), sources: [src(`custom.${id}`)], ...more });
const FILE = { exportType: 'aiometadataCollections', exportVersion: 1, entries: [
  { kind: 'collection', id: 'g1', title: 'Moods', viewMode: 'ROWS', folders: [tile('a', 'Comedy'), tile('b', 'Horror'), tile('c', '<img src=x onerror=alert(1)>', { coverImageUrl: `${ADDON}/c.png` })] },
  { kind: 'collection', id: 'g2', title: 'Rooms', folders: [tile('d', 'Attic', { shape: 'POSTER' }), tile('e', 'Cellar', { shape: 'POSTER' })] },
  { kind: 'classicRow', id: 'r1', title: 'Thriller', source: src('custom.r') }] };
const up = (x, name = 'collections.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)) });
const install = (page) => page.click('#nextBtn');
const bring = async (page, x = FILE) => { await install(page); await page.setInputFiles('#aioFile', up(x)); await page.waitForSelector('body[data-step=edit]'); };
const get = async (page) => { await install(page); const d = await saved(page, () => page.click('#aioSave')); assert.equal(d.name, 'aiometadata-collections.json'); return JSON.parse(d.text); };
const nothingPrivate = async (page) => { for (const [what, text] of [['storage', await page.stored()], ['requests', JSON.stringify(page.all)], ['link', await page.evaluate(() => JSON.stringify([Studio.state(), Studio.address()]))], ['page', await page.content()]]) assert.ok(!text.includes(KEY) && !text.includes('addon.example'), what); };

test('groups come in, get a new look and go back whole', async (page) => {
  await bring(page); assert.equal(await page.locator('#canvas .tile').count(), 5); assert.equal(await page.locator('#canvas img[src=x]').count(), 0); assert.equal(await page.locator(`#canvas img[src="${pic('a')}"]`).count(), 1); await shot(page, 'aio-screen'); await nothingPrivate(page);
  const same = await get(page); assert.deepEqual(same.entries.map((e) => e.id), ['g1', 'g2', 'r1']); assert.deepEqual(same.entries[0].folders, FILE.entries[0].folders); assert.deepEqual(same.entries[2].source, FILE.entries[2].source); await shot(page, 'aio-install');
  await page.click('#backBtn'); await page.evaluate(async () => { Studio.edit((p) => { const [a, b] = p.state.rows; a.n = 'Laughs'; b.o = 1; p.covers['aio-e1t0'] = { theme: 'spotlight', picture: 'https://pics.example/new.png', showTitle: false }; p.covers['aio-e1t1'] = { photo: 'data:image/png;base64,iVBORw0KGgo=', theme: 'photo' }; p.state.rows.reverse(); }); });
  const out = await get(page); assert.deepEqual(out.entries.map((e) => e.id), ['r1', 'g2', 'g1']); assert.deepEqual(out.entries[2].folders.map((f) => [f.id, f.title]), [['c', FILE.entries[0].folders[2].title], ['a', 'Laughs']]); assert.deepEqual(out.entries[1].folders.map((f) => f.coverImageUrl), [pic('e'), pic('new')]);
  const t = await page.innerText('#aioTake'); assert.match(t, /hid or removed them: Horror/); assert.match(t, /only show in Queued: Cellar/); assert.match(t, /Choose Overwrite/); assert.match(t, /backup/); assert.match(t, /not both/); await nothingPrivate(page);
});
test('a ready style gives covers with a public address', async (page) => {
  await bring(page); await page.evaluate(() => Studio.wear(null, { theme: QueuedThemes.LIST[0].id }, 'Theme')); const out = await get(page), l = out.entries.flatMap((e) => (e.folders || []).map((f) => f.coverImageUrl)), t = await page.innerText('#aioTake');
  assert.ok(l.every((u) => /^https:/.test(u))); assert.ok(l.some((u) => /\/covers\/drawn\/\w+\.jpg$/.test(u)) || /only show in Queued/.test(t), t); console.log('     ', l.filter((u) => /drawn/.test(u)).length, 'of', l.length, 'drawn'); assert.ok(!l.some((u) => /127\.0\.0\.1/.test(u)));
});
test('after a reload the same file is asked for again, and the changes are still there', async (page) => {
  await bring(page); await page.evaluate(() => Studio.edit((p) => { p.state.rows[0].n = 'Laughs'; })); await page.reload(); await page.waitForSelector('body[data-ready]'); await install(page); assert.equal(await page.locator('#aioSave').count(), 0); assert.match(await page.innerText('#aioBring'), /Pick your file again/);
  await page.setInputFiles('#aioFile', up({ ...FILE, entries: FILE.entries.slice(1) })); await page.waitForSelector('#askDlg[open]'); await page.click('#askBtns >> text=Cancel'); assert.equal(await page.count(), 1);
  await page.setInputFiles('#aioFile', up(FILE)); await page.waitForSelector('#aioSave'); const d = JSON.parse((await saved(page, () => page.click('#aioSave'))).text); assert.equal(d.entries[0].folders[0].title, 'Laughs'); assert.deepEqual(d.entries[0].folders[0].sources, FILE.entries[0].folders[0].sources);
});
test('dropping a file works; a wrong file says so and changes nothing', async (page) => {
  await install(page); const was = await page.stored(); for (const [x, say] of [['hello', /no setup/], ['{"entries":[', /damaged/], [{ version: 1, catalogs: [{ id: 'a', type: 'movie' }] }, /no groups/]]) { await page.setInputFiles('#aioFile', up(x)); await page.waitForFunction((s) => new RegExp(s).test((document.querySelector('#aioError') || {}).textContent || ''), say.source); } assert.equal(await page.stored(), was);
  await page.evaluate((text) => { const d = new DataTransfer(); d.items.add(new File([text], 'c.json', { type: 'application/json' })); document.querySelector('.aio-drop').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); }, JSON.stringify(FILE)); await page.waitForSelector('body[data-step=edit]'); assert.equal(await page.locator('#canvas .tile').count(), 5);
});
test('a screen made in Queued goes into a file too, without a key', async (page) => {
  await page.evaluate(() => { Studio.setKey('rpdb', 't0-MADEUPKEY'); Studio.edit((p) => { p.rpdb = true; p.state.rows.push({ i: 'heists', n: 'Heists', t: 'movie', s: ['~movie.g-thriller'] }); }); }); const out = await get(page), text = JSON.stringify(out); assert.ok(!text.includes('MADEUPKEY'));
  const defs = out.entries.flatMap((e) => (e.source ? [e.source] : e.folders.flatMap((f) => f.sources))).map((s) => s.aiometadata.catalog); assert.ok(defs.length > 10); assert.ok(defs.every((d) => d.source === 'custom' && /^https:\/\/.+\/catalog\/(movie|series)\/[\w-]+\.json$/.test(d.sourceUrl)));
  const heist = defs.find((d) => d.name === 'Heists'), state = require('../assets/engine.js').decodeState(/\/c\/([^/]+)\//.exec(heist.sourceUrl)[1]); assert.deepEqual([state.rows.length, state.rows[0].s, state.k], [1, ['~movie.g-thriller'], undefined]); assert.match(await page.innerText('#aioTake'), /Overwrite to replace all your groups/);
});
test('it fits a phone', async (page) => { await install(page); assert.deepEqual(await page.edges(), []); await shot(page, 'aio-phone-first'); await page.setInputFiles('#aioFile', up(FILE)); await page.waitForSelector('body[data-step=edit]'); await install(page); await page.waitForSelector('#aioSave'); assert.deepEqual(await page.edges(), []); await page.locator('#aioPart').scrollIntoViewIfNeeded(); if (SHOTS) await page.locator('#aioPart').screenshot({ path: path.join(SHOTS, 'aio-phone.png') }); }, { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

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
