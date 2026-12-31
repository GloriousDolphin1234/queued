/* Curator in real Chromium. The folder picker is replaced by a browser-private folder (OPFS), which hands the
 * page genuine file handles. Outside hosts are stubbed.  Run: node tests/editor.e2e.mjs [screenshot folder] */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdtemp, mkdir, writeFile, cp, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require('/opt/node-tools/node_modules/playwright'); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), SHOTS = process.argv[2];
const Q = require(join(ROOT, 'assets/engine.js'));
const json = (x) => JSON.stringify(x, null, 2) + '\n';

// ---------- A small repository ----------
const T = {
  tt0111161: ['The Shawshank Redemption', '1994', '9.3'], tt0068646: ['The Godfather', '1972', '9.2'], tt0468569: ['The Dark Knight', '2008', '9.1'],
  tt1375666: ['Inception', '2010', '8.8'], tt0816692: ['Interstellar', '2014', '8.7'], tt0133093: ['The Matrix', '1999', '8.7'], tt0110912: ['Pulp Fiction', '1994', '8.8'],
  tt0083658: ['Blade Runner', '1982', '8.1'], tt1856101: ['Blade Runner 2049', '2017', '8.0'], tt2543164: ['Arrival', '2016', '7.9'], tt0903747: ['Breaking Bad', '2008-2013', '9.5', 'series'], tt0306414: ['The Wire', '2002-2008', '9.3', 'series'],
};
const meta = (id) => { const [name, releaseInfo, imdbRating, type = 'movie'] = T[id]; return { id, type, name, poster: Q.posterFor(id), background: Q.backgroundFor(id), releaseInfo, genres: ['Drama'], imdbRating, cast: ['First Actor', 'Second Actor'], director: type === 'movie' ? ['Some Director'] : [], description: `${name} in one sentence.` }; };
const broken = (() => { const m = meta('tt2543164'); delete m.description; delete m.director; return m; })();
function fixture() {
  const cat = (id, name, type, category, def, metas, source = null) => ({ entry: { id, name, type, category, path: `catalog/${category}/${id}.json`, count: metas.length, description: `${name}, chosen by hand.`, default: def, source }, metas });
  const rows = [cat('all-time', 'All-time greats', 'movie', 'trending', true, ['tt0111161', 'tt0068646', 'tt0468569', 'tt1375666', 'tt0110912'].map(meta)),
    cat('mind-bending', 'Mind-bending sci-fi', 'movie', 'sci-fi', true, [...['tt0816692', 'tt1375666', 'tt0133093', 'tt0083658'].map(meta), broken]),
    cat('popular-now', 'Popular now', 'movie', 'trending', false, ['tt0133093'].map(meta), { kind: 'cinemeta', type: 'movie', catalog: 'top' }),
    cat('prestige-tv', 'Prestige television', 'series', 'trending', true, ['tt0903747', 'tt0306414'].map(meta))];
  const index = { schema: 1, addon: { id: 'io.github.queued', name: 'Queued', version: '1.0.0', description: 'Hand-picked rows.', support: { kofi: 'someone', githubSponsors: '' }, credits: ['Kept'] }, updated: '2026-01-01T00:00:00Z', categories: [{ id: 'trending', name: 'Trending' }, { id: 'sci-fi', name: 'Sci-fi and mind-bending' }], catalogs: rows.map((r) => r.entry) };
  const files = { 'catalogs_index.json': json(index), 'README.md': 'Do not touch.\n' };
  for (const r of rows) { files[r.entry.path] = json({ metas: r.metas }); if (r.entry.default) files[`catalog/${r.entry.type}/${r.entry.id}.json`] = json({ metas: r.metas }); }
  files['catalog/movie/left-over.json'] = json({ metas: [] });
  return files;
}

// ---------- Server, browser, stubs ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const p = join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  try { if (!p.startsWith(ROOT)) throw 0; const b = await readFile(p); res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const URL_ = `http://127.0.0.1:${server.address().port}/editor.html`;
const browser = await playwright.chromium.launch();
let passed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}`); throw e; } };

const FOUND = { tt0062622: ['2001: A Space Odyssey', '1968'], tt1375666: ['Inception', '2010'], tt0078748: ['Alien', '1979'], tt0088247: ['The Terminator', '1984'] };
async function openPage(files, { unsupported = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage(), problems = [], net = { fail: false, seen: [] };
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
  await context.route((u) => u.hostname !== '127.0.0.1', async (route) => {
    const u = new URL(route.request().url());
    net.seen.push(u.href);
    const cors = { 'access-control-allow-origin': '*' };
    if (u.hostname === 'images.metahub.space') {
      const id = (/tt\d+/.exec(u.pathname) || [''])[0];
      if (id === 'tt0068646') return route.fulfill({ status: 404 });
      const hue = +id.slice(2) % 360;
      return route.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2=".4" y2="1"><stop stop-color="hsl(${hue} 65% 58%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 60% 14%)"/></linearGradient></defs><rect width="300" height="450" fill="url(#g)"/><circle cx="${90 + hue % 120}" cy="170" r="74" fill="hsl(${(hue + 30) % 360} 80% 74%)"/></svg>` });
    }
    if (net.fail) return route.fulfill({ status: 503, headers: cors, body: '{}' });
    if (u.hostname === 'v3-cinemeta.strem.io') {
      const s = /\/catalog\/(\w+)\/top\/search=(.*)\.json/.exec(u.pathname), m = /\/meta\/(\w+)\/(tt\d+)\.json/.exec(u.pathname);
      if (s) {
        if (decodeURIComponent(s[2]) === 'slow') await new Promise((r) => setTimeout(r, 900));
        const all = Object.entries(FOUND).map(([id, [name, releaseInfo]]) => ({ id, imdb_id: id, type: s[1], name: decodeURIComponent(s[2]) === 'slow' ? 'Stale answer' : name, releaseInfo, poster: `https://images.metahub.space/poster/small/${id}/img` }));
        return route.fulfill({ headers: cors, json: { metas: s[1] === 'movie' && decodeURIComponent(s[2]) !== 'zzzz' ? all : [] } }).catch(() => {});
      }
      if (m) {
        const known = FOUND[m[2]] || T[m[2]];
        if (!known || m[1] !== ((T[m[2]] || [])[3] || 'movie')) return route.fulfill({ headers: cors, json: {} });
        return route.fulfill({ headers: cors, json: { meta: { id: m[2], imdb_id: m[2], type: m[1], name: known[0], releaseInfo: known[1], poster: `https://images.metahub.space/poster/small/${m[2]}/img`, background: `https://images.metahub.space/background/medium/${m[2]}/img`, imdbRating: '8.3', genre: ['Sci-Fi'], cast: ['Lead Person'], director: m[2] === 'tt0062622' ? 'Stanley Kubrick' : null, description: 'From Cinemeta.', trailers: [{ source: 'oR_e9y-bka0', type: 'Trailer' }] } } });
      }
    }
    if (u.hostname === 'api.themoviedb.org') {
      if (u.pathname.endsWith('/search/multi')) return route.fulfill({ headers: cors, json: { results: [{ id: 62, media_type: 'movie' }, { id: 9, media_type: 'person' }, { id: 5, media_type: 'tv' }] } });
      if (u.pathname.endsWith('/movie/62')) return route.fulfill({ headers: cors, json: { id: 62, imdb_id: 'tt0062622', title: '2001 from TMDB', release_date: '1968-04-02', vote_average: 8.068, vote_count: 900, genres: [{ name: 'Science Fiction' }], overview: 'Overview.', poster_path: null, credits: { cast: [], crew: [] }, videos: { results: [] } } });
    }
    return route.fulfill({ status: 404, headers: cors, body: '' });
  });
  await page.addInitScript((off) => {
    if (off) { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; } else window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('queued', { create: true });
  }, unsupported);
  await page.goto(URL_);
  const disk = {
    write: (f) => page.evaluate(async (f) => {
      const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('queued', { create: true });
      for (const [path, text] of Object.entries(f)) {
        const p = path.split('/'), name = p.pop(); let d = top;
        for (const x of p) d = await d.getDirectoryHandle(x, { create: true });
        if (text === null) { await d.removeEntry(name); continue; }
        const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close();
      }
    }, f),
    read: () => page.evaluate(async () => {
      const out = {};
      const walk = async (d, at) => { for await (const [n, x] of d.entries()) if (x.kind === 'directory') await walk(x, `${at}${n}/`); else out[at + n] = await (await x.getFile()).text(); };
      await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle('queued', { create: true }), '');
      return out;
    }),
  };
  if (files) await disk.write(files);
  const by = (role, name, exact = true) => page.getByRole(role, { name, exact });
  const board = () => page.locator('.grid .card').evaluateAll((l) => l.map((c) => c.dataset.key.split('#')[0]));
  return { context, page, problems, net, disk, by, board, rowsIn: () => page.locator('.row-name').allTextContents(),
    shot: async (n) => { if (SHOTS) { await mkdir(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `editor-${n}.png`) }); } },
    toast: (t) => page.locator('.toast-card', { hasText: t }).waitFor({ timeout: 5000 }) };
}
const changedFiles = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();

async function main() {
  // ---------- Browser without the API ----------
  await step('explains an unsupported browser', async () => {
    const { page, context, problems, shot } = await openPage(null, { unsupported: true });
    await page.getByText('Open this page in Chrome or Edge').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Open folder' }).count(), 0);
    await shot('unsupported');
    assert.deepEqual(problems, []); await context.close();
  });
  await step('explains a folder that is not the repository, and a damaged file', async () => {
    const { page, by, disk, context, problems } = await openPage({ 'notes.txt': 'hello' });
    await by('button', 'Open folder').click();
    await page.getByText('has no catalogs_index.json file').waitFor();
    const f = fixture(), ix = JSON.parse(f['catalogs_index.json']); ix.catalogs[0].path = '../outside.json';
    await disk.write({ 'catalogs_index.json': json(ix) });
    await by('button', 'Open folder').click();
    await page.getByText('has an id or path that cannot be used').waitFor();
    await disk.write({ ...f, 'catalog/trending/all-time.json': '{ nope' });
    await by('button', 'Open folder').click();
    await page.getByText('catalog/trending/all-time.json is not valid JSON').waitFor();
    assert.deepEqual(problems, []); await context.close();
  });

  // ---------- The main session ----------
  const start = fixture(), s = await openPage(start), { page, by, disk, board, shot, toast, net } = s;
  const card = (name) => page.locator('.card').filter({ has: page.locator('.card-name', { hasText: new RegExp(`^${name}$`) }) });
  const openRow = (name) => page.locator('.row-open', { hasText: name }).first().click();
  const status = () => page.locator('#save-state').textContent();
  const finder = page.getByLabel('Add a title by name');

  await step('opens the folder without writing to it', async () => {
    await shot('start');
    await by('button', 'Open folder').click();
    await page.locator('.card').first().waitFor();
    assert.deepEqual(await s.rowsIn(), ['All-time greats', 'Popular now', 'Prestige television', 'Mind-bending sci-fi']);
    assert.equal(await status(), 'All changes saved');
    assert.deepEqual(await disk.read(), start);
    assert.equal(await page.locator('.card').nth(1).locator('.has-image').count(), 0, 'a failed poster shows its title');
    await page.waitForTimeout(300); await shot('board');
  });
  await step('searches, drops stale answers, adds with Enter', async () => {
    await finder.fill('slow'); await page.waitForTimeout(450);
    await finder.fill('space'); await page.locator('.result').first().waitFor();
    await page.waitForTimeout(900);
    assert.equal(await page.getByText('Stale answer').count(), 0);
    assert.equal(await page.locator('.result', { hasText: 'Inception' }).getByText('In this row').count(), 1);
    await shot('search');
    await finder.press('Enter');
    await toast('Added 2001: A Space Odyssey to All-time greats.');
    assert.deepEqual((await board()).at(-1), 'tt0062622');
    assert.equal(await page.locator('#title-director').inputValue(), 'Stanley Kubrick');
    assert.equal(await page.locator('#title-trailer').inputValue(), 'oR_e9y-bka0');
    assert.equal(await page.locator('#title-description').inputValue(), '1968 film directed by Stanley Kubrick, with Lead Person.');
    assert.equal(await page.locator('#title-imdbRating').inputValue(), '', 'an IMDb rating is never taken over');
    assert.equal(await page.locator('.result', { hasText: '2001' }).getByText('In this row').count(), 1);
    assert.equal(await status(), 'Unsaved changes in 1 row');
  });
  await step('Enter pressed before results arrive still adds the right title', async () => {
    await finder.fill('https://www.imdb.com/title/tt0078748/?ref_=x'); await finder.press('Enter');
    await toast('Added Alien to All-time greats.');
    await finder.fill('tt0903747');
    await page.getByText('This is a series. This row holds movies.').waitFor();
    await finder.fill('zzzz'); await page.getByText('No movies found for "zzzz"').waitFor();
    net.fail = true; await finder.fill('alien'); await page.getByText('Search did not answer').waitFor(); net.fail = false;
    await finder.press('Escape'); assert.equal(await page.locator('.results > *').count(), 0);
  });
  await step('takes rating and description from TMDB when a key is set', async () => {
    await by('button', 'TMDB key').click();
    await page.getByLabel('Key', { exact: true }).fill('short'); await by('button', 'Keep key').click(); await page.getByText('is 32 letters and digits').waitFor();
    await page.getByLabel('Key', { exact: true }).fill('0123456789abcdef0123456789abcdef'); await by('button', 'Keep key').click();
    await openRow('Mind-bending');
    await finder.fill('odyssey'); await page.locator('.result', { hasText: '2001 from TMDB' }).waitFor();
    await finder.press('Enter'); await toast('Added 2001');
    assert.equal(await page.locator('#title-imdbRating').inputValue(), '8.1');
    assert.equal(await page.locator('#title-description').inputValue(), 'Overview.');
    assert.equal(await page.locator('#title-name').inputValue(), '2001: A Space Odyssey');
    await finder.press('Escape'); await by('button', 'Undo').click();
    await by('button', 'TMDB key').click(); await by('button', 'Forget key').click(); await toast('Key forgotten.');
    assert.equal(await page.evaluate(() => localStorage.length), 0);
  });
  await step('reorders by drag and by keyboard, and undoes', async () => {
    await openRow('All-time');
    const before = await board(), a = await card('Inception').boundingBox(), b = await card('The Shawshank Redemption').boundingBox();
    await page.mouse.move(a.x + 60, a.y + 80); await page.mouse.down(); await page.mouse.move(a.x + 40, a.y + 80, { steps: 3 }); await page.mouse.move(b.x + 20, b.y + 80, { steps: 12 });
    await shot('drag'); await page.mouse.up();
    assert.deepEqual((await board()).slice(0, 3), ['tt1375666', 'tt0111161', 'tt0068646']);
    await page.keyboard.press('Meta+z'); assert.deepEqual(await board(), before);
    await page.keyboard.press('Meta+Shift+z'); assert.equal((await board())[0], 'tt1375666');
    await card('Inception').locator('.card-face').focus(); await page.keyboard.press('Alt+ArrowRight');
    assert.equal((await board())[1], 'tt1375666');
    assert.ok(await card('Inception').locator('.card-face').evaluate((e) => e === document.activeElement), 'focus stays on the moved title');
    await card('Inception').hover(); await by('button', 'Move Inception earlier').click();
    assert.equal((await board())[0], 'tt1375666');
    const c = await card('Pulp Fiction').boundingBox();
    await page.mouse.move(c.x + 60, c.y + 80); await page.mouse.down(); await page.mouse.move(b.x + 10, b.y + 80, { steps: 8 }); await page.keyboard.press('Escape'); await page.mouse.up();
    assert.equal((await board())[0], 'tt1375666', 'Escape cancels a drag');
  });
  await step('edits details as one undo step per field', async () => {
    await card('Pulp Fiction').locator('.card-face').click();
    await page.locator('#title-name').click(); await page.keyboard.press('End'); await page.keyboard.type(' (uncut)');
    assert.equal(await card('Pulp Fiction \\(uncut\\)').count(), 1);
    await page.keyboard.press('Meta+z'); assert.equal(await page.locator('#title-name').inputValue(), 'Pulp Fiction');
    await page.keyboard.press('Meta+Shift+z');
    await page.locator('#title-imdbRating').fill('great'); await page.locator('.problems', { hasText: 'Rating must be a number' }).waitFor();
    await page.locator('#title-imdbRating').fill('8.9');
    await page.locator('#title-cast').fill('Uma Thurman\nJohn Travolta\n');
    await page.locator('#title-trailer').fill('https://youtu.be/s7EdQ4FqbhY');
    assert.equal(await page.locator('.problems li').count(), 0);
    await shot('title');
  });
  await step('selects several, copies and removes', async () => {
    await page.getByLabel('Select Alien').check({ force: true });
    await card('2001: A Space Odyssey').locator('.card-face').click({ modifiers: ['Meta'] });
    await page.getByText('2 titles selected').waitFor(); await shot('selection');
    await page.locator('.pick-bar').getByRole('button', { name: 'Copy' }).click();
    await page.getByLabel('To row').selectOption('mind-bending');
    assert.equal(await page.getByLabel('To row').locator('option', { hasText: 'Prestige' }).count(), 0);
    await page.locator('dialog').getByRole('button', { name: 'Copy' }).click(); await toast('Copied 2 titles to Mind-bending sci-fi.');
    await card('Alien').getByText('Also in Mind-bending sci-fi').waitFor();
    await card('Alien').locator('.card-face').focus(); await page.keyboard.press('Delete'); await toast('Removed Alien.');
    assert.ok(!(await board()).includes('tt0078748'));
  });
  await step('sorts and heals', async () => {
    await openRow('Mind-bending');
    await page.getByLabel('Sort titles').selectOption('year'); assert.equal((await board())[0], 'tt2543164');
    await page.getByText('1 title to check.').waitFor(); await shot('health');
    await by('button', 'Heal this row').click(); await toast('Filled 3 fields in 1 title.');
    await page.getByText('Every title has all its details.').waitFor();
  });
  await step('creates a row in a new category, moves one, renames, deletes', async () => {
    await by('button', 'New row').click(); await by('button', 'Create row').click(); await page.getByText('Give the row a name.').waitFor();
    await page.locator('dialog').getByLabel('Name', { exact: true }).fill('Heist "night" $(rm)');
    await page.locator('dialog').getByLabel('Category', { exact: true }).selectOption('+new');
    await page.getByLabel('Name of the new category').fill('Movie'); await shot('new-row');
    await by('button', 'Create row').click();
    await page.getByText('This row is empty').waitFor(); await shot('empty-row');
    await finder.fill('alien'); await page.getByRole('button', { name: 'Add Alien, 1979' }).click(); await toast('Added Alien'); await finder.press('Escape');
    await openRow('Heist'); await page.locator('.check input').check();
    await page.getByText('This row has no description.').waitFor(); await page.locator('#row-description').fill('One last job.'); await page.locator('.check input').focus();
    await openRow('All-time'); await page.locator('#row-category').selectOption('sci-fi');
    await page.locator('#row-name').fill('Greatest films'); assert.equal((await s.rowsIn()).includes('Greatest films'), true);
    await openRow('Popular now'); await by('button', 'Delete row').click(); await toast('Deleted Popular now.');
    await page.locator('.toast-card').getByRole('button', { name: 'Undo' }).click(); assert.ok((await s.rowsIn()).includes('Popular now'));
    await openRow('Popular now'); await page.getByText('The daily update replaces the titles').waitFor(); await shot('source'); await by('button', 'Delete row').click();
    assert.deepEqual(await disk.read(), start, 'nothing reaches the disk before saving');
  });
  await step('reorders rows by drag inside a category', async () => {
    const order = await s.rowsIn(), rows = page.locator('.row-item'), a = await rows.filter({ hasText: 'Greatest films' }).boundingBox(), b = await rows.filter({ hasText: 'Mind-bending' }).boundingBox();
    await page.mouse.move(a.x + 40, a.y + 15); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y + (b.y > a.y ? 28 : 4), { steps: 10 }); await page.mouse.up();
    assert.notDeepEqual(await s.rowsIn(), order);
  });
  await step('warns before leaving with unsaved changes', async () => {
    const warned = await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    assert.ok(warned);
  });

  let after;
  await step('reviews, then writes exactly the changed files', async () => {
    await page.keyboard.press('Meta+s');
    await page.locator('dialog h2', { hasText: 'Review changes' }).waitFor();
    await page.locator('dialog summary').click(); await shot('review');
    assert.deepEqual(await disk.read(), start);
    await page.locator('#save-now').click();
    await page.locator('dialog h2', { hasText: /^Saved \d+ files$/ }).waitFor(); await shot('saved');
    after = await disk.read();
    assert.deepEqual(changedFiles(start, after), ['catalog/movie-2/heist-night-rm.json', 'catalog/movie/all-time.json', 'catalog/movie/heist-night-rm.json', 'catalog/movie/left-over.json', 'catalog/movie/mind-bending.json',
      'catalog/sci-fi/all-time.json', 'catalog/sci-fi/mind-bending.json', 'catalog/trending/all-time.json', 'catalog/trending/popular-now.json', 'catalogs_index.json', 'manifest.json']);
    for (const gone of ['catalog/trending/all-time.json', 'catalog/trending/popular-now.json', 'catalog/movie/left-over.json']) assert.equal(after[gone], undefined, gone);
    const command = await page.locator('.command code').textContent();
    assert.match(command, /^git add -A && git commit -m "[^"$`\\!]+" && git pull --rebase && git push$/);
    await by('button', 'Copy').last().click(); await by('button', 'Copied').waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), command);
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    assert.equal(await status(), 'All changes saved');
  });
  await step('saved files are valid, complete and consistent', async () => {
    const ix = JSON.parse(after['catalogs_index.json']), manifest = JSON.parse(after['manifest.json']);
    assert.notEqual(ix.updated, '2026-01-01T00:00:00Z');
    assert.deepEqual([ix.addon.support.kofi, ix.addon.credits], ['someone', ['Kept']]);
    assert.deepEqual(ix.categories.map((c) => c.id), ['trending', 'sci-fi', 'movie-2']);
    for (const c of ix.catalogs) {
      assert.equal(c.path, `catalog/${c.category}/${c.id}.json`);
      const body = JSON.parse(after[c.path]); assert.equal(c.count, body.metas.length);
      assert.deepEqual(Q.validateMetas(body.metas, true), [], c.id);
      assert.equal(after[`catalog/${c.type}/${c.id}.json`], c.default ? after[c.path] : undefined);
    }
    assert.ok(!JSON.stringify(after).includes('From Cinemeta.'));
    assert.deepEqual(Q.validateManifest(manifest), []);
    assert.deepEqual(manifest.catalogs, ix.catalogs.filter((c) => c.default).map((c) => ({ type: c.type, id: c.id, name: c.name })));
    const pulp = JSON.parse(after['catalog/sci-fi/all-time.json']).metas.find((m) => m.id === 'tt0110912');
    assert.deepEqual([pulp.name, pulp.imdbRating, pulp.cast, pulp.trailers], ['Pulp Fiction (uncut)', '8.9', ['Uma Thurman', 'John Travolta'], [{ source: 's7EdQ4FqbhY', type: 'Trailer' }]]);
    for (const [k, v] of Object.entries(after)) if (k.endsWith('.json')) assert.equal(v, json(JSON.parse(v)), `${k} formatting`);
  });
  await step('asks before overwriting a file that changed on disk', async () => {
    const path = 'catalog/sci-fi/mind-bending.json', theirs = JSON.parse(after[path]); theirs.metas[0].name = 'Changed elsewhere';
    await openRow('Mind-bending'); await page.locator('#row-description').fill('Edited here.');
    await card('Interstellar').hover(); await by('button', 'Remove Interstellar').click();
    await disk.write({ [path]: json(theirs) });
    await page.keyboard.press('Control+s');
    await page.getByText('These files changed on disk').waitFor(); await shot('conflict');
    await page.locator('dialog').getByRole('button', { name: 'Cancel' }).click();
    assert.equal((await disk.read())[path], json(theirs), 'cancel writes nothing');
    await page.keyboard.press('Control+s'); await by('button', 'Keep my version').click();
    await page.locator('#save-now').click(); await page.locator('dialog h2', { hasText: /^Saved/ }).waitFor();
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    const now = JSON.parse((await disk.read())[path]).metas;
    assert.ok(!now.some((m) => m.id === 'tt0816692' || m.name === 'Changed elsewhere'));
  });
  await step('keeps an outside change to a file you did not edit', async () => {
    const path = 'catalog/trending/prestige-tv.json', all = await disk.read(), theirs = JSON.parse(all[path]); theirs.metas.reverse();
    await openRow('Mind-bending'); await page.locator('#row-description').fill('Edited again.');
    await disk.write({ [path]: json(theirs) });
    await page.keyboard.press('Control+s'); await page.locator('#save-now').click(); await page.locator('dialog h2', { hasText: /^Saved/ }).waitFor();
    await page.locator('dialog').getByRole('button', { name: 'Close' }).click();
    const now = await disk.read(); assert.equal(now[path], json(theirs)); assert.equal(now['catalog/series/prestige-tv.json'], json(theirs));
  });
  await step('loads outside changes again when nothing is unsaved', async () => {
    const all = await disk.read(), ix = JSON.parse(all['catalogs_index.json']); ix.catalogs.find((c) => c.id === 'prestige-tv').name = 'Pulled from git';
    await disk.write({ 'catalogs_index.json': json(ix) });
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await toast('Files changed on disk'); assert.ok((await s.rowsIn()).includes('Pulled from git'));
  });
  await step('remembers the folder', async () => {
    await page.reload(); await by('button', 'Reopen queued').waitFor(); await shot('reopen'); await by('button', 'Reopen queued').click(); await page.locator('.card').first().waitFor();
  });
  await step('fits a narrow window', async () => {
    await page.setViewportSize({ width: 420, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot('narrow');
  });
  assert.deepEqual(s.problems, [], 'no console errors'); await s.context.close();

  // ---------- The real pool, when it is there ----------
  if (existsSync(join(ROOT, 'catalogs_index.json')) && existsSync(join(ROOT, 'manifest.json'))) await step('opens and saves the real pool', async () => {
    const real = {}, ix = JSON.parse(await readFile(join(ROOT, 'catalogs_index.json'), 'utf8'));
    for (const p of ['catalogs_index.json', 'manifest.json', 'changelog.json', ...ix.catalogs.map((c) => c.path)]) real[p] = await readFile(join(ROOT, p), 'utf8');
    for (const t of ['movie', 'series']) for (const n of await readdir(join(ROOT, 'catalog', t)).catch(() => [])) real[`catalog/${t}/${n}`] = await readFile(join(ROOT, 'catalog', t, n), 'utf8');
    const r = await openPage(real);
    await r.by('button', 'Open folder').click(); await r.page.locator('.card').first().waitFor(); await r.page.waitForTimeout(500); await r.shot('real');
    await r.page.keyboard.press('Meta+s'); await r.toast('Nothing to save'); // generated files match what update_catalogs.py wrote
    const row = ix.catalogs.find((c) => c.default && c.count > 1);
    await r.page.locator(`[data-fk="row-${row.id}"]`).click();
    await r.page.locator('.card-face').first().focus(); await r.page.keyboard.press('Alt+ArrowRight');
    await r.page.getByLabel('Add a title by name').fill('tt0062622'); await r.page.getByLabel('Add a title by name').press('Enter'); await r.toast('2001: A Space Odyssey');
    await r.page.keyboard.press('Meta+s'); await r.page.locator('#save-now').click(); await r.page.locator('dialog h2', { hasText: /^Saved/ }).waitFor();
    const out = await r.disk.read();
    assert.deepEqual(changedFiles(real, out), [row.path, `catalog/${row.type}/${row.id}.json`, 'catalogs_index.json'].sort());
    for (const p of changedFiles(real, out)) {
      const had = new Set(real[p].split('\n')); assert.ok(out[p].split('\n').filter((l) => !had.has(l)).length < 25, `${p} keeps its formatting`);
    }
    if (existsSync(join(ROOT, 'update_catalogs.py'))) {
      const tmp = await mkdtemp(join(tmpdir(), 'queued-'));
      for (const f of ['update_catalogs.py', 'title_pool.py']) await cp(join(ROOT, f), join(tmp, f));
      for (const [p, t] of Object.entries(out)) { await mkdir(dirname(join(tmp, p)), { recursive: true }); await writeFile(join(tmp, p), t); }
      spawnSync('python3', ['update_catalogs.py', '--offline'], { cwd: tmp }); // the daily update writes the tiles
      const run = spawnSync('python3', ['update_catalogs.py', '--check'], { cwd: tmp, encoding: 'utf8' });
      await rm(tmp, { recursive: true });
      assert.equal(run.status, 0, run.stdout + run.stderr); console.log('     update_catalogs.py --check passed');
    }
    assert.deepEqual(r.problems, []); await r.context.close();
  });
}
let failed = false;
try { await main(); } catch (e) { failed = true; console.error(e); }
await browser.close(); server.close();
console.log(failed ? 'Failed.' : `${passed} checks passed.`);
process.exit(failed ? 1 : 0);
