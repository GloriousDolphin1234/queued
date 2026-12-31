// Browser test for assets/preview.js. Run: node tests/preview.e2e.mjs  (SHOTS=/dir also saves screenshots)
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
const SHOTS = process.env.SHOTS;
if (SHOTS) await mkdir(SHOTS, { recursive: true });

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Preview harness</title>
<link rel="stylesheet" href="/assets/theme.css"><link rel="stylesheet" href="/assets/preview.css">
<style>body{padding:24px 20px}#room{margin:0 auto}</style><div id="room"></div><script src="/assets/preview.js"></script></html>`;
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  try { const b = await readFile(path.join(ROOT, path.normalize(p))); res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }).end(b); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((r) => server.once('listening', r));
const URL_ = `http://127.0.0.1:${server.address().port}/`;

const T = (id, name, year, rating, genres, description, trailer) => ({ id, type: 'movie', name, releaseInfo: String(year), imdbRating: String(rating), genres, description,
  poster: `https://images.metahub.space/poster/medium/${id}/img`, background: `https://images.metahub.space/background/medium/${id}/img`, ...(trailer ? { trailers: [{ source: trailer, type: 'Trailer' }] } : {}) });
const films = [
  T('tt1160419', 'Dune', 2021, 8.0, ['Science fiction', 'Adventure'], 'A noble family becomes embroiled in a war for control over the galaxy\u2019s most valuable asset while its heir becomes troubled by visions of a dark future.', '8g18jFHCLXk'),
  T('tt1856101', 'Blade Runner 2049', 2017, 8.0, ['Science fiction', 'Drama'], 'A young blade runner finds a long-buried secret that leads him to track down a former blade runner who has been missing for thirty years.'),
  T('tt0816692', 'Interstellar', 2014, 8.7, ['Adventure', 'Drama', 'Science fiction'], 'When Earth becomes uninhabitable, a farmer and former pilot leads a crew through a wormhole to find humanity a new home.'),
  T('tt0133093', 'The Matrix', 1999, 8.7, ['Action', 'Science fiction'], 'A hacker discovers that the life he knows is the elaborate deception of an evil cyber-intelligence.'),
  T('tt2543164', 'Arrival', 2016, 7.9, ['Drama', 'Mystery'], 'A linguist works with the military to communicate with alien lifeforms after twelve spacecraft land around the world.'),
  T('tt0062622', '2001: A Space Odyssey', 1968, 8.3, ['Adventure', 'Science fiction'], 'A monolith on the Moon sends a crew and their computer toward Jupiter.'),
  T('tt1375666', 'Inception', 2010, 8.8, ['Action', 'Adventure'], 'A thief who steals secrets through dreams is asked to plant an idea instead.'),
  T('tt0338013', 'Eternal Sunshine of the Spotless Mind', 2004, 8.3, ['Drama', 'Romance'], 'After a painful breakup, a couple undergoes a procedure to have each other erased from their memories.'),
  T('tt0245429', 'Spirited Away', 2001, 8.6, ['Animation', 'Family'], 'A sullen girl wanders into a world ruled by gods, witches and spirits.'),
  T('tt0119698', 'Princess Mononoke', 1997, 8.3, ['Animation', 'Adventure'], 'A prince is caught between forest gods and a mining colony.'),
  T('tt2380307', 'Coco', 2017, 8.4, ['Animation', 'Family'], 'An aspiring musician enters the Land of the Dead to find his great-great-grandfather.'),
  T('tt4633694', 'Spider-Man: Into the Spider-Verse', 2018, 8.4, ['Animation', 'Action'], 'A Brooklyn teenager crosses paths with spider heroes from other dimensions.'),
];
const cover = (a, b) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/><circle cx="290" cy="190" r="150" fill="#fff" opacity=".25"/><text x="30" y="560" font-size="64" font-family="sans-serif" font-weight="800" fill="#fff">Cover</text></svg>`);
const rot = (n) => [...films.slice(n), ...films.slice(0, n)];
const ROWS = [
  { id: 'scifi', type: 'movie', name: 'Mind-bending science fiction', metas: films, cover: cover('#ff7a4d', '#4b1a6b') },
  { id: 'night', type: 'movie', name: 'Films for a quiet night', metas: rot(4) },
  { id: 'anime', type: 'movie', name: 'Animated worlds', metas: rot(8), cover: cover('#36c5c0', '#143a7a') },
  { id: 'none', type: 'movie', name: 'Filtered away', metas: [] },
  { id: 'big', type: 'movie', name: 'Sixty titles', metas: Array.from({ length: 60 }, (_, i) => ({ ...films[i % 12], id: 'tt9' + String(i).padStart(6, '0') })) },
];

// Landscapes with the brightness of real stills: lit sky, a sun, hazy ridges, dark ground.
function scene(id, tall) {
  let x = 0; for (const c of id) x = Math.imul(x ^ c.charCodeAt(0), 2654435761) >>> 0; x = (x ^ (x >>> 15)) >>> 0;
  const h = x % 360, h2 = (h + 190 + x % 50) % 360, w = tall ? 400 : 1280, H = tall ? 600 : 720, sx = w * (0.55 + (x % 30) / 100), r = (n) => ((x >> n) % 100) / 100;
  const ridge = (y, amp, fill, o) => { let d = `M0 ${H}V${y}`; for (let i = 1; i <= 10; i++) d += `Q${w * (i - .5) / 10} ${y - amp * r(i) * .6} ${w * i / 10} ${y - amp * r(i + 5) * .5}`; return `<path d="${d}V${H}z" fill="${fill}" opacity="${o}"/>`; };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}"><defs><linearGradient id="s" x2="0" y2="1"><stop stop-color="hsl(${h2} 45% 26%)"/><stop offset=".62" stop-color="hsl(${h} 70% 62%)"/><stop offset="1" stop-color="hsl(${h} 60% 30%)"/></linearGradient><radialGradient id="g"><stop stop-color="hsl(${h} 95% 90%)"/><stop offset=".3" stop-color="hsl(${h} 95% 76%)" stop-opacity=".6"/><stop offset="1" stop-color="hsl(${h} 90% 70%)" stop-opacity="0"/></radialGradient></defs>
  <rect width="${w}" height="${H}" fill="url(#s)"/><circle cx="${sx}" cy="${H * .4}" r="${H * .45}" fill="url(#g)"/><circle cx="${sx}" cy="${H * .4}" r="${H * .1}" fill="hsl(${h} 100% 93%)"/>
  ${ridge(H * .56, H * .2, `hsl(${h2} 35% 42%)`, .7)}${ridge(H * .68, H * .16, `hsl(${h2} 42% 25%)`, .9)}${ridge(H * .84, H * .1, `hsl(${h2} 45% 11%)`, 1)}
  <path d="M${w * .7} ${H * .86}l${H * .012}-${H * .1}h${H * .02}l${H * .012} ${H * .1}z" fill="#08060c"/><circle cx="${w * .7 + H * .022}" cy="${H * .745}" r="${H * .014}" fill="#08060c"/></svg>`;
}
const browser = await playwright.chromium.launch();
async function open(width, images = 'ok') {
  const page = await browser.newPage({ viewport: { width: width + 40, height: 900 } });
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.route(/^https:\/\//, (r) => {
    const m = /(poster|background)\/medium\/(tt\d+)/.exec(r.request().url());
    if (images === 'fail' || !m) return r.abort();
    const headers = images === 'nocors' ? {} : { 'access-control-allow-origin': '*' };
    if (images === 'nocors' && r.request().headers().origin) return r.abort();
    return r.fulfill({ status: 200, headers, contentType: 'image/svg+xml', body: scene(m[2], m[1] === 'poster') });
  });
  await page.goto(URL_);
  await page.evaluate(() => {
    window.lamps = []; window.picked = [];
    window.p = QueuedPreview.mount(document.getElementById('room'), { onLamp: (a, b) => lamps.push([a, b]), onSelect: (m, r) => picked.push([m.id, r]) });
  });
  return page;
}
const settle = (page, ms = 950) => page.waitForTimeout(ms);
const shot = (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, `preview-${name}.png`), fullPage: true });
const heroIs = (page, name) => page.waitForFunction((n) => document.querySelector('.qp-title').textContent === n, name, { timeout: 2500 });
// Cases only line up here; at the end they run side by side, each in its own page.
const only = process.argv[2], cases = [], test = (name, fn) => { if (!only || name.includes(only)) cases.push([name, fn]); };

test('no overflow in any mode, card kind or width, with the lamp lit', async () => {
  for (const [label, width] of [['wide', 1100], ['mid', 700], ['narrow', 340]]) {
    const page = await open(width);
    for (const mode of ['tv', 'mobile']) for (const cards of ['poster', 'wide']) {
      await page.evaluate(([rows, mode, cards]) => p.update({ rows, mode }), [ROWS.map((r) => ({ ...r, shape: cards })), mode]);
      await settle(page);
      const o = await page.evaluate(() => {
        const s = document.querySelector('.qp-screen').getBoundingClientRect(), bad = [];
        for (const sel of ['.qp-title', '.qp-title .qp-line', '.qp-facts', '.qp-desc:not([hidden])', '.qp-play:not([hidden])']) for (const n of document.querySelectorAll(sel)) { const r = n.getBoundingClientRect(); if (r.width && (r.left < s.left || r.right > s.right + 1 || r.top < s.top + 4)) bad.push(sel + JSON.stringify(r)); }
        for (const n of document.querySelectorAll('.qp-letter-title .qp-line')) if (n.getBoundingClientRect().right > n.closest('.qp-poster').getBoundingClientRect().right || n.getBoundingClientRect().top < n.closest('.qp-poster').getBoundingClientRect().top) bad.push(n.textContent);
        return { page: document.documentElement.scrollWidth - innerWidth, bad };
      });
      assert.ok(o.page <= 0, `${mode} ${cards} ${width}: page overflows by ${o.page}`);
      assert.deepEqual(o.bad, [], `${mode} ${cards} ${width}`);
      if (label !== 'mid') await shot(page, `${mode}-${cards}-${label}`);
    }
    const [a, b] = await page.evaluate(() => lamps.at(-1));
    for (const c of [a, b]) assert.ok(c.length === 3 && Math.max(...c) > 150 && c.every((n) => n >= 0 && n <= 255), 'lamp is bright');
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test('keyboard, hover, select and the card cap', async () => {
  const page = await open(1100);
  await page.evaluate((rows) => p.update({ rows, mode: 'tv' }), ROWS);
  await heroIs(page, 'Dune');
  assert.equal(await page.locator('.qp-list .qp-row').last().locator('.qp-card').count(), 20);
  assert.equal(await page.locator('.qp-card[tabindex="0"]').count(), 1);
  await page.locator('.qp-card[tabindex="0"]').focus();
  await page.keyboard.press('ArrowRight'); await heroIs(page, 'Blade Runner 2049');
  await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(() => picked), [['tt1856101', 'scifi']]);
  await page.keyboard.press('ArrowDown'); await heroIs(page, 'Arrival'); await settle(page);
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.qp-rows').getBoundingClientRect(), c = document.activeElement.getBoundingClientRect(); return c.top >= r.top && c.bottom <= r.bottom; }), 'focused card is fully visible');
  await shot(page, 'tv-focus-second-row');
  await page.keyboard.press('ArrowUp'); await heroIs(page, 'Blade Runner 2049');
  await page.keyboard.press('End'); await heroIs(page, 'Spider-Man: Into the Spider-Verse'); await settle(page);
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.qp-screen').getBoundingClientRect(), c = document.activeElement.getBoundingClientRect(); return c.right <= r.right; }), 'last card scrolled into view');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Find trailer');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.className.includes('qp-card')), true);
  await page.keyboard.press('Home'); await heroIs(page, 'Dune'); await settle(page);
  const still = () => page.evaluate(() => JSON.stringify([document.querySelector('.qp-title').textContent, document.querySelector('.qp-rows').scrollTop, ...[...document.querySelectorAll('.qp-list .qp-card')].slice(0, 6).map((c) => { const r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })]));
  const before = await still();
  await page.locator('.qp-list .qp-card').nth(3).hover(); await page.waitForTimeout(600);
  assert.equal(await still(), before, 'hovering moves and changes nothing');
  await page.locator('.qp-list .qp-card').nth(3).click(); await heroIs(page, 'The Matrix');
  await page.close();
});

test('long titles fit above the button', async () => {
  for (const [label, width] of [['wide', 1100], ['narrow', 340]]) {
    const page = await open(width);
    for (const mode of ['tv', 'mobile']) {
      await page.evaluate(([rows, mode]) => p.update({ rows: [{ ...rows[0], metas: rows[0].metas.slice(7) }], mode }), [ROWS, mode]);
      await settle(page); await shot(page, `${mode}-long-title-${label}`);
      const gap = await page.evaluate(() => document.querySelector('.qp-title').getBoundingClientRect().top - document.querySelector('.qp-screen').getBoundingClientRect().top);
      assert.ok(gap >= 3, `${mode} ${width}: title starts ${gap}px from the top`);
    }
    await page.close();
  }
});

test('updates patch, keep place and focus', async () => {
  const page = await open(1100);
  await page.evaluate((rows) => { window.rows = rows; p.update({ rows, mode: 'tv' }); }, ROWS);
  await page.locator('.qp-card[tabindex="0"]').focus();
  await page.keyboard.press('ArrowRight'); await heroIs(page, 'Blade Runner 2049');
  const r = await page.evaluate(async () => {
    const before = [...document.querySelectorAll('.qp-list .qp-card')], focus = document.activeElement;
    let added = 0; const mo = new MutationObserver((l) => l.forEach((x) => { added += x.addedNodes.length; })); mo.observe(document.querySelector('.qp-list'), { childList: true, subtree: true });
    p.update({ rows: JSON.parse(JSON.stringify(rows)) }); await new Promise((r) => setTimeout(r)); const idle = added;
    p.update({ rows: [rows[1], { ...rows[0], name: 'Renamed' }, rows[2]] }); await new Promise((r) => setTimeout(r));
    const after = [...document.querySelectorAll('.qp-list .qp-card')];
    return { idle, kept: after.every((c) => before.includes(c)), focus: document.activeElement === focus, name: document.querySelectorAll('.qp-list .qp-row-name')[1].textContent, hero: document.querySelector('.qp-title').textContent };
  });
  assert.deepEqual(r, { idle: 0, kept: true, focus: true, name: 'Renamed', hero: 'Blade Runner 2049' });
  await page.close();
});

test('trailer dialog uses the no-cookie player, otherwise links to a search', async () => {
  const page = await open(1100);
  await page.evaluate((rows) => p.update({ rows, mode: 'tv' }), ROWS);
  await page.getByRole('button', { name: 'Play trailer' }).click();
  assert.match(await page.locator('dialog iframe').getAttribute('src'), /^https:\/\/www\.youtube-nocookie\.com\/embed\/8g18jFHCLXk\?/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog iframe'));
  await page.evaluate((rows) => p.update({ rows: [{ ...rows[0], metas: [{ ...rows[0].metas[0], id: 'tt0000009', trailers: [{ source: '"><script>' }] }] }] }), ROWS);
  assert.match(await page.locator('a.qp-play').getAttribute('href'), /^https:\/\/www\.youtube\.com\/results\?search_query=Dune%202021%20trailer$/);
  await page.close();
});

const tile = (id, name, group, aspect, n) => ({ id, type: 'movie', name, group, aspect, metas: rot(n) });
const GROUPED = [
  { ...ROWS[0], cover: '' },
  tile('watch', 'Watchlist', 'Discover', 'wide', 1), tile('trend', 'Trending Movies', 'Discover', 'wide', 2), tile('new', 'New this week', 'Discover', 'wide', 5),
  tile('netflix', 'Netflix', 'Streaming Services', 'wide', 3), { ...tile('own', 'My own cover', 'Streaming Services', 'wide', 4), cover: cover('#36c5c0', '#143a7a') },
  tile('action', 'Action', 'Genres', 'poster', 6), tile('comedy', 'Comedy', 'Genres', 'poster', 7), tile('mystery', 'Mystery', 'Genres', 'poster', 8), tile('fantasy', 'Fantasy', 'Genres', 'poster', 9),
  { ...tile('late', 'Late addition', 'Discover', 'wide', 0) },
  tile('d90', 'The nineties', 'Decades', 'square', 3), tile('d00', 'The noughties', 'Decades', 'square', 4),
  { ...ROWS[2], cover: '' },
];
test('groups become tile rows, a tile opens its catalog, Back returns to it', async () => {
  for (const [label, width] of [['wide', 1100], ['narrow', 340]]) {
    const page = await open(width);
    await page.addScriptTag({ url: '/assets/covers.js' }).catch(() => {}); await page.addScriptTag({ url: '/assets/tiles.js' }).catch(() => {});
    for (const mode of ['tv', 'mobile']) {
      await page.evaluate(([rows, mode]) => p.update({ rows, mode }), [GROUPED, mode]);
      assert.deepEqual(await page.locator('.qp-list .qp-row-name').allTextContents(), ['Mind-bending science fiction', 'Discover', 'Streaming Services', 'Genres', 'Decades', 'Animated worlds']);
      assert.deepEqual(await page.locator('.qp-list .qp-row').nth(1).locator('.qp-under-name').allTextContents(), ['Watchlist', 'Trending Movies', 'New this week', 'Late addition']);
      await page.evaluate(() => p.show('watch')); await heroIs(page, 'Blade Runner 2049'); await settle(page);
      assert.ok(await page.evaluate(() => { const s = document.querySelector('.qp-screen').getBoundingClientRect(), t = [...document.querySelectorAll('.qp-tile')].find((x) => x.getAttribute('aria-label') === 'Open Watchlist').getBoundingClientRect(); return t.top >= s.top && t.bottom <= s.bottom + 1; }), `${mode}: tile and its name fit on screen`);
      await shot(page, `${mode}-groups-${label}`);
      const before = await page.evaluate(() => picked.length);
      await page.getByRole('button', { name: 'Open Trending Movies' }).click(); await settle(page);
      assert.equal(await page.locator('.qp-view-name').innerText(), 'Trending Movies');
      assert.equal(await page.locator('.qp-grid .qp-card').count(), 12);
      assert.equal(await page.evaluate(() => picked.length), before, 'opening a tile selects no title');
      await shot(page, `${mode}-catalog-${label}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.qp-view').scrollWidth <= document.querySelector('.qp-view').clientWidth), 'no overflow');
      await page.keyboard.press('ArrowRight'); await heroIs(page, 'The Matrix');
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp');
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Back');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.qp-view').isHidden(), true);
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Open Trending Movies');
      await page.keyboard.press('Enter'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
      assert.deepEqual(await page.evaluate(() => picked.at(-1)), ['tt0133093', 'trend']);
      await heroIs(page, 'The Matrix'); assert.equal(await page.locator('.qp-view').isHidden(), true);
    }
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test('a tile whose cover carries its name gets no second one below', async () => {
  const page = await open(1100);
  await page.evaluate((rows) => p.update({ rows: rows.map((r, i) => ({ ...r, carries: i === 1 })), mode: 'tv' }), GROUPED);
  assert.deepEqual(await page.locator('.qp-list .qp-row').nth(1).locator('.qp-under-name').allTextContents(), ['Trending Movies', 'New this week', 'Late addition']);
  await page.close();
});

test('cards can wait for their picture instead of showing lettering', async () => {
  for (const images of ['ok', 'fail']) {
    const page = await open(1100, images);
    await page.evaluate((m) => { for (const letters of ['late', 'never']) { const e = QueuedPreview.poster(m, { letters }); e.id = letters; e.style.width = '150px'; document.body.prepend(e); window[letters] = e.querySelector('.qp-letter'); } }, films[0]);
    assert.deepEqual(await page.evaluate(() => [window.late, window.never]), [null, null], 'plain at first');
    await page.waitForFunction((x) => document.querySelector(x === 'ok' ? '#late.qp-has-img' : '#late .qp-letter'), images);
    assert.equal(await page.locator('#never .qp-letter').count(), 0); await page.close();
  }
});

test('tiles without a cover take one from QueuedTiles', async () => {
  const page = await open(1100);
  const src = await page.evaluate((rows) => {
    window.asked = []; window.QueuedTiles = { suggest: (x) => { asked.push(x); return { theme: 't' }; }, render: (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><title>${c.shape}</title></svg>` };
    p.update({ rows, mode: 'mobile' }); p.update({ rows });
    return [...document.querySelectorAll('.qp-tile img')].map((i) => decodeURIComponent(i.src));
  }, GROUPED);
  assert.equal(src.length, 12);
  assert.equal(src.filter((x) => x.includes('<title>poster')).length, 4);
  assert.equal(await page.evaluate(() => asked.length), 11, 'suggested once per row');
  assert.deepEqual(await page.evaluate(() => asked[0]), { name: 'Watchlist', sources: [], group: 'Discover' });
  await page.close();
});

test('see all, library, search and ungrouped collections', async () => {
  const page = await open(1100);
  await page.evaluate((rows) => p.update({ rows, mode: 'mobile' }), GROUPED);
  await page.getByRole('button', { name: 'See all in Genres' }).click();
  assert.equal(await page.locator('.qp-grid .qp-tile').count(), 4);
  await page.locator('.qp-grid .qp-tile').nth(1).click();
  assert.equal(await page.locator('.qp-view-name').innerText(), 'Comedy');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.qp-view-name').innerText(), 'Genres');
  await page.getByRole('button', { name: 'Library', exact: true }).click(); await settle(page);
  assert.equal(await page.locator('.qp-grid .qp-tile').count(), GROUPED.length);
  await shot(page, 'mobile-library');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.keyboard.type('spir');
  assert.deepEqual(await page.locator('.qp-grid .qp-under-name').allTextContents(), ['Spirited Away']);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  assert.equal(await page.locator('.qp-view').isHidden(), true);
  await page.evaluate((rows) => p.update({ rows, mode: 'tv' }), ROWS);
  assert.equal(await page.locator('.qp-row').count() > 0, true); assert.equal(await page.locator('.qp-tile').count(), 0);
  await page.evaluate(() => p.update({ rows: [] }));
  assert.equal(await page.locator('.qp-view').isHidden(), true);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test('every image failing still looks deliberate and lights the room', async () => {
  for (const [label, width] of [['wide', 1100], ['narrow', 340]]) {
    const page = await open(width, 'fail');
    for (const mode of ['tv', 'mobile']) {
      await page.evaluate(([rows, mode]) => p.update({ rows, mode }), [ROWS.map((r) => ({ ...r, cover: undefined })), mode]);
      await settle(page); await shot(page, `${mode}-no-images-${label}`);
    }
    assert.ok(await page.evaluate(() => lamps.length >= 1));
    assert.equal(await page.locator('.qp-img').count() < 100, true);
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test('pictures without CORS still show, with a light derived from the id', async () => {
  const page = await open(1100, 'nocors');
  await page.evaluate((rows) => p.update({ rows, mode: 'tv' }), ROWS);
  await page.waitForSelector('img.qp-backdrop.qp-in');
  assert.equal(await page.evaluate(() => lamps.length), 1);
  await page.close();
});

test('empty builds, hostile text and destroy', async () => {
  const page = await open(1100);
  await shot(page, 'empty-wide');
  assert.match(await page.locator('.qp-empty').innerText(), /Add a row/);
  await page.evaluate(() => p.update({ mode: 'mobile', rows: [{ id: 'a', name: 'A', metas: [] }] }));
  assert.match(await page.locator('.qp-empty').innerText(), /filters hid/);
  await shot(page, 'empty-mobile');
  await page.evaluate(() => p.update({ mode: 'tv', rows: [{ id: 'a', name: '<img src=x onerror=boom()>', metas: [{ id: 'tt1', name: '<b>bold</b>', poster: 'javascript:boom()' }, {}] }] }));
  assert.equal(await page.locator('.qp b, .qp img').count(), 0);
  await page.evaluate(() => { p.destroy(); p.update({ rows: [] }); });
  assert.equal(await page.locator('.qp').count(), 0);
  assert.deepEqual(page.errors, []);
  await page.close();
});

let count = 0; const total = cases.length, started = Date.now();
await Promise.all(Array.from({ length: Number(process.env.JOBS) || 4 }, async () => {
  for (let c; (c = cases.shift());) { try { await c[1](); count++; console.log('ok   ' + c[0]); } catch (e) { console.error('FAIL ' + c[0] + '\n' + e.stack); process.exitCode = 1; } }
}));
await browser.close(); server.close();
console.log(`${count} of ${total} passed in ${Math.round((Date.now() - started) / 1000)} s`);
