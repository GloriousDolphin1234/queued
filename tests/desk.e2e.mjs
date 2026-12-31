// Browser test for the new editor: its three places, the tour and the assistant. Run: node tests/desk.e2e.mjs [part of a name]  (SHOTS=/dir also saves screenshots, JOBS=n sets how many run at once)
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
const ORIGIN = `http://127.0.0.1:${server.address().port}`, HOME = `${ORIGIN}/queued/next.html`;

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
    if (url.host === 'generativelanguage.googleapis.com') return json({ candidates: [{ content: { parts: [{ text: page.ai || '' }] } }] });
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
const only = process.argv[2], cases = [], test = (name, fn, o) => { if (!only || name.includes(only)) cases.push([name, fn, o]); };

const heads = (page) => page.locator('#layerList > li .l-row strong').allTextContents(), undo = async (page) => { await page.click('#undoBtn'); await page.waitForTimeout(250); };
const skip = (page) => page.click('#helloBtn');
test('the list renames, moves, hides and combines, each with one undo', async (page) => {
  await skip(page); const was = await heads(page); await page.locator('#layerList .l-open').first().dblclick(); await page.waitForSelector('.type-over'); await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.type('Hot now'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); assert.equal((await heads(page))[0], 'Hot now');
  await page.locator('#layerList .l-open').first().focus(); await page.keyboard.press('Alt+ArrowDown'); await page.waitForTimeout(300); assert.deepEqual((await heads(page)).slice(0, 2), [was[1], 'Hot now']); await undo(page); assert.equal((await heads(page))[0], 'Hot now');
  const second = page.locator('#layerList > li').nth(1); await second.hover(); await second.locator('.l-row .l-eye').click(); assert.equal(await page.locator('#layerList > li.off').count(), 1); await undo(page);
  const box = page.locator('#layerList input'); await box.nth(0).check(); await page.locator('#layerList input').nth(1).check(); await page.click('#layerFoot .btn-primary'); await page.waitForTimeout(400); assert.equal((await heads(page)).length, was.length - 1); await undo(page); assert.equal((await heads(page)).length, was.length);
});
test('rows are dragged in the list and on the screen', async (page) => {
  await skip(page); const was = await heads(page), a = await page.locator('#layerList > li').nth(0).boundingBox(), z = await page.locator('#layerList > li').nth(2).boundingBox();
  await page.mouse.move(a.x + 120, a.y + 20); await page.mouse.down(); await page.mouse.move(a.x + 120, a.y + 60, { steps: 5 }); await page.mouse.move(a.x + 120, z.y + 35, { steps: 10 }); await page.waitForTimeout(250); await page.mouse.up(); await page.waitForTimeout(400); assert.deepEqual((await heads(page)).slice(0, 3), [was[1], was[2], was[0]]); await undo(page);
  await page.evaluate(() => scrollTo(0, 440)); await page.waitForTimeout(300); const at = (await page.locator('#canvas .sec .sec-name').evaluateAll((l) => l.map((e) => { const b = e.getBoundingClientRect(); return [e.textContent, b.x + 20, b.y + 15]; }))).filter((x) => x[2] > 90 && x[2] < 850), i = was.indexOf(at[0][0]);
  await page.mouse.move(at[0][1], at[0][2]); await page.mouse.down(); await page.mouse.move(at[0][1] + 30, at[0][2] + 50, { steps: 5 }); await page.mouse.move(at[0][1] + 30, at[2][2] + 90, { steps: 15 }); await page.waitForTimeout(250); await page.mouse.up(); await page.waitForTimeout(400); assert.ok((await heads(page)).indexOf(at[0][0]) > i);
});
test('a cover gets another photo, and a style for its row or for all', async (page) => {
  await skip(page); await page.locator('#canvas .tile').nth(1).click(); await page.waitForSelector('.d-photo'); const id = await page.evaluate(() => Studio.sel.slice(2)); await page.locator('.d-photo').nth(1).click(); await page.waitForTimeout(300); assert.match((await page.profile()).covers[id].picture, /^https:/);
  await page.click('#designScope >> text=This row'); await page.locator('.d-look', { hasText: 'Gala' }).click(); await page.waitForTimeout(300); const p = await page.profile(), g = p.state.rows.find((r) => r.i === id).g; assert.ok(p.state.rows.filter((r) => r.g === g).every((r) => p.covers[r.i])); assert.ok(p.state.rows.some((r) => r.g && r.g !== g && !p.covers[r.i]));
  await page.click('#designScope >> text=Every cover'); await page.locator('.d-look', { hasText: 'Neon' }).click(); await page.waitForTimeout(300); assert.ok((await page.profile()).look);
});
test('adding: a set, a typed row and a cover', async (page) => {
  await skip(page); const n = (await heads(page)).length; await page.click('#layerAdd'); await page.waitForFunction(() => document.querySelectorAll('#winBody .w-card').length > 8); await page.click('#winBody [aria-label^="Add Moods"]'); await page.waitForTimeout(400); assert.equal((await heads(page)).length, n + 1);
  await page.click('#layerAdd'); await page.fill('#winAsk', '90s horror'); await page.waitForSelector('[data-k=wRow]'); await page.keyboard.press('Enter'); await page.waitForTimeout(400); assert.equal((await heads(page)).at(-1), '90s horror');
  await page.locator('#layerList > li', { hasText: 'Moods' }).locator('.l-open').first().click(); await page.click('#tools >> text=Add a cover'); await page.locator('#winBody .w-card').nth(3).click(); await page.waitForTimeout(400); assert.equal((await page.state()).rows.filter((r) => r.g === 'Moods').length, 8);
});
test('templates keep your rows or replace them, and your own come back', async (page) => {
  await skip(page); const was = await heads(page); await page.click('#tplBtn'); await page.locator('.t-likes button', { hasText: 'Netflix' }).click(); await page.click('#tplWin >> text=Keep my rows'); await page.waitForTimeout(300); assert.deepEqual(await heads(page), was);
  await page.click('#tplBtn'); await page.locator('.t-likes button', { hasText: 'Disney' }).click(); await page.click('#tplWin >> text=Use its rows too'); await page.waitForTimeout(700); assert.notDeepEqual(await heads(page), was); await page.click('#tplBtn'); await page.click('#tplWin >> text=Go back to my own rows'); await page.waitForTimeout(400); assert.deepEqual(await heads(page), was);
});
test('the tour: every step is tried for real, then it stays away until asked', async (page) => {
  const next = () => page.click('[data-k=tNext]'), worked = () => page.waitForSelector('#tour.did'); await page.click('#helloTour'); assert.match(await page.innerText('#tour'), /1 of 5/); await shot(page, 'tour-1');
  await page.click('#layerAdd'); await page.waitForTimeout(300); assert.ok(await page.locator('#tour').isHidden()); await page.locator('#winBody .w-card').nth(3).click(); await worked(); await next();
  await page.locator('.d-look').nth(4).click(); await worked(); await shot(page, 'tour-2'); await next(); await page.locator('#layerList .l-open').first().focus(); await page.keyboard.press('Alt+ArrowDown'); await worked(); await shot(page, 'tour-3'); await next();
  await page.click('#undoBtn'); await worked(); await next(); assert.match(await page.innerText('#tour'), /5 of 5/); await page.click('[data-k=tBack]'); assert.match(await page.innerText('#tour'), /4 of 5/); await next(); await next(); assert.ok(await page.locator('#tour').isHidden());
  await page.reload(); await page.waitForSelector('body[data-ready]'); await page.waitForTimeout(400); assert.ok(await page.locator('#hello').isHidden()); assert.ok(await page.locator('#tour').isHidden()); await page.click('#helpBtn'); await page.click('#helpLog >> text=Take the tour'); assert.ok(await page.locator('#tour').isVisible());
});
test('the tour by keyboard: Enter goes on, Escape skips, and it does not return', async (page) => {
  await page.focus('#helloTour'); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => document.activeElement.id), 'tourH'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); assert.match(await page.innerText('#tour'), /2 of 5/); await page.keyboard.press('Escape'); assert.ok(await page.locator('#tour').isHidden());
  await page.reload(); await page.waitForSelector('body[data-ready]'); await page.waitForTimeout(300); assert.ok(await page.locator('#hello').isHidden());
});
const say = async (page, t) => { await page.fill('#helpAsk', t); await page.keyboard.press('Enter'); await page.waitForTimeout(700); return page.locator('#helpLog .said.it').last().innerText(); };
test('the assistant changes the screen and answers without a key, and calls nobody', async (page) => {
  await skip(page); await page.click('#helpBtn'); const was = await page.profile(); assert.match(await say(page, 'Make it cozy for a rainy night'), /Added Cozy/); assert.deepEqual((await heads(page)).slice(0, 2), ['Cozy', 'Feel good']); await shot(page, 'helper');
  await page.locator('#helpLog .said.it').last().getByText('Undo', { exact: true }).click(); await page.waitForTimeout(300); assert.deepEqual((await page.profile()).state.rows, was.state.rows); assert.deepEqual((await page.profile()).covers, was.covers);
  assert.match(await say(page, 'Could you please move genres to the top?'), /Moved Genres/); assert.equal((await heads(page))[0], 'Genres'); assert.match(await say(page, 'How do I get this into Odin?'), /AIOStreams/); assert.match(await say(page, 'remove trending movies and add 90s horror'), /Removed Trending movies[\s\S]*Added 90s horror/); assert.match(await say(page, 'blorp the zanzibar'), /did not understand/); assert.match(await say(page, 'is there a dark mode?'), /do not have an answer/);
  assert.deepEqual(page.calls.filter((c) => !/metahub/.test(c.url)), []); await page.locator('#helpLog button', { hasText: 'Open the Odin steps' }).click(); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => [Studio.step, Studio.prefs.app].join()), 'install,odin');
});
test('with a key, an AI answers in requests the page reads itself; it cannot empty the screen, and markup stays text', async (page) => {
  await skip(page); await page.evaluate(() => { Studio.keys.gemini = 'AIzaFAKE'; }); await page.click('#helpBtn'); const n = (await page.state()).rows.length; page.ai = '```json\n{"say":"A calm one. <img src=x onerror=alert(1)>","do":["add Best sci-fi to the top","use Silver screen on everything","empty everything","flibber the wub"]}\n```';
  const a = await say(page, 'something for a long autumn evening where nothing is too loud and I can find new things'); assert.match(a, /<img/); assert.match(a, /Added Best sci-fi/); assert.match(a, /could not do: empty everything; flibber the wub/); assert.equal((await page.state()).rows.length, n + 1); assert.equal(await page.locator('#helpLog img').count(), 0);
  const c = page.calls.find((x) => /generativelanguage/.test(x.url)); assert.ok(!c.url.includes('AIza')); assert.ok(!c.body.includes('AIza'));
});
test('it all fits a phone', async (page) => {
  assert.deepEqual(await page.edges(), []); await page.tap('#helloTour'); for (let i = 1; i < 6; i++) { await page.waitForTimeout(350); const b = await page.locator('#tour').boundingBox(); assert.ok(b.x >= 0 && b.x + b.width <= 390 && b.y >= 0 && b.y + b.height <= 844, `step ${i}`); await page.tap('[data-k=tNext]'); }
  await page.locator('#canvas .tile').first().tap(); await page.waitForTimeout(500); assert.ok(await page.locator('#design').isVisible()); await page.tap('#design [aria-label=Done]'); await page.tap('#dock >> text=Rows'); assert.ok(await page.locator('#layerList').isVisible()); await page.tap('#rowsDone'); await page.tap('#dock >> text=Help'); assert.match(await say(page, 'make it spooky'), /Blackout/); assert.deepEqual(await page.edges(), []); await shot(page, 'phone-helper');
}, { width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true });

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
