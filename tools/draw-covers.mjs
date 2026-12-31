// Draws covers ahead, so apps can show them: covers/drawn/<key>.jpg, with list.json (the keys) and looks.json (their designs).
// A key stands for one exact design (S.coverKey in assets/studio-covers.js). Drawn are the covers of every "Like ..." look, of the
// shelf's rows of covers, of the community screens, of every theme on the site's own layout, and every theme without words, for covers with another name.
// Only this project's own art and service logos: nothing is fetched, so themes made of film stills use painted scenes.
// Run after changing looks.js, themes.js, tiles.js or the shelf: node tools/draw-covers.mjs   Needs Playwright with Chromium.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'covers/drawn'), LANES = 3;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer(async (q, r) => { let p = path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p === '/') p = '/index.html'; try { const b = await readFile(path.join(ROOT, p)); r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'text/plain' }).end(b); } catch { r.writeHead(404).end(); } }).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r)); const HOME = `http://127.0.0.1:${server.address().port}/`;

const browser = await playwright.chromium.launch(), context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.route((u) => !u.href.startsWith(HOME) && /^https?:$/.test(u.protocol), (r) => r.abort());
const open = async () => { const page = await context.newPage(); await page.goto(HOME); await page.waitForSelector('body[data-ready="1"]', { timeout: 60000 }); return page; };
const pages = await Promise.all(Array.from({ length: LANES }, open)), failed = [];

const designs = await pages[0].evaluate(async () => {
  const S = window.Studio, T = window.QueuedTiles, Y = window.QueuedThemes, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)); await S.loadTags();
  const add = (c) => { const { seed, ...t } = { ...T.tidy(c) }; for (const k of ['posters', 'picture', 'photo', 'community']) delete t[k]; const k = S.coverKey(c); if (!out[k]) out[k] = { ...t, seed: c.seed || k }; };
  const all = (words) => { const p = S.profile(); for (const r of p.state.rows) if (r.g && !r.o) { const x = S.publicCover(r, p); if (!x) continue; const c = S.coverOf(r, p); if (c.community || c.photo) continue; if (words) add(c); add(S.wordless(c)); } };
  const fresh = async () => { S.seed(); S.changed(); await S.load(S.neededIds()); };
  for (const l of window.QueuedLooks.LIST) { await fresh(); await S.arrange(l); all(true); }
  for (const g of S.shelfSets()) { await fresh(); S.put(g, {}); await S.load(S.neededIds()); await wait(200); all(true); S.wear(null, null, 'Original'); all(true); } // one at a time: a screen with all of them is slow to draw
  for (const x of window.QueuedStarters.COMMUNITY) { await fresh(); const b = await S.shared(x.id); S.start(x.name, b.state, b.covers); await S.load(S.neededIds()); all(true); }
  for (const t of Y.LIST) { await fresh(); S.wear(null, { theme: t.id }, t.name); all(true); for (const shape of ['wide', 'poster', 'square']) { S.edit((p) => { for (const r of p.state.rows) if (r.g) S.setShape(p.state, r.g, shape); }); all(false); } }
  return out;
});

const draw = async ({ c, size }) => {
  const T = window.QueuedTiles, S = window.Studio, [w, h] = size; await T.prepare(c); const url = URL.createObjectURL(new Blob([S.coverSvg(c)], { type: 'image/svg+xml' })), img = new Image();
  try {
    img.src = url; await img.decode(); await new Promise((ok) => setTimeout(ok, 30));
    const full = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }), out = Object.assign(document.createElement('canvas'), { width: w, height: h }); full.getContext('2d').drawImage(img, 0, 0);
    const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, w, h); let q = .8, data; do { data = out.toDataURL('image/jpeg', q).split(',')[1]; q -= .05; } while (data.length * .75 > 30000 && q > .45); return data;
  } finally { URL.revokeObjectURL(url); }
};
const todo = Object.entries(designs), total = todo.length, SIZE = { wide: [480, 270], poster: [320, 480], square: [360, 360] }, made = {}; let bytes = 0;
await mkdir(OUT, { recursive: true });
await Promise.all(pages.map(async (page) => { for (let t; (t = todo.pop());) { const [k, c] = t; try { const b = Buffer.from(await page.evaluate(draw, { c, size: SIZE[c.shape] }), 'base64'); if (b[0] !== 0xff || b.length < 900) throw new Error('blank'); await writeFile(path.join(OUT, `${k}.jpg`), b); const { seed, shape, ...look } = c; made[k] = look; bytes += b.length; } catch (e) { failed.push(`${k} ${c.theme} ${c.title}: ${String(e.message).split('\n')[0]}`); } } }));
await browser.close(); server.close();
// Covers of earlier runs stay, files and designs both: somebody's installed screen may point at them.
const past = JSON.parse(await readFile(path.join(OUT, 'looks.json'), 'utf8').catch(() => '{}')), files = new Set(await readdir(OUT)); for (const k in past) if (!made[k] && files.has(`${k}.jpg`)) made[k] = past[k];
const keys = Object.keys(made).sort(); await writeFile(path.join(OUT, 'list.json'), JSON.stringify(keys) + '\n'); await writeFile(path.join(OUT, 'looks.json'), JSON.stringify(Object.fromEntries(keys.map((k) => [k, made[k]]))) + '\n');
console.log(`${keys.length} of ${total} covers, ${(bytes / 1e6).toFixed(1)} MB`); if (failed.length) { console.error(failed.join('\n')); process.exitCode = 1; }
