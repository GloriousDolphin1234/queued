// Draws the default cover of every catalog in catalogs_index.json, with the studio's own code, into
// covers/wide/<id>.jpg, covers/poster/<id>.jpg and covers/square/<id>.jpg.
// Run: node tools/make-covers.mjs   (needs Playwright with Chromium, no network). Every run draws everything again.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHAPES = { wide: [640, 360], poster: [400, 600], square: [480, 480] }, QUALITY = 0.86;
// The groups the studio's starters use for these categories, and the look each one must have. Everything else is a wall with the name.
const LOOKS = { streaming: ['Streaming services', 'service'], genres: ['Genres', 'scene'] };

const { catalogs } = JSON.parse(await readFile(path.join(ROOT, 'catalogs_index.json'), 'utf8'));
if (!Array.isArray(catalogs) || !catalogs.length) throw new Error('catalogs_index.json lists no catalogs');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    let p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (p === '/') p = '/index.html';
    const body = await readFile(path.join(ROOT, p)); res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const HOME = `http://127.0.0.1:${server.address().port}/`;

// Runs in the page. Draws at the cover's own size first and scales down, so the film grain is averaged and not aliased.
async function draw({ cat, group, look, shape, size: [w, h], quality }) {
  const row = { i: cat.id, n: cat.name, t: cat.type, s: [cat.id], g: group };
  let c = window.Studio.coverOf(row, { covers: {}, state: { rows: [row], gs: { [group]: shape } } });
  // A few names outside the genres ("Pixar", "Kids series") get an unnamed scene in the studio. As files they carry their name instead.
  if (look === 'wall' && c.theme !== 'wall') c = { theme: 'wall', title: c.title, seed: c.seed, shape: c.shape, showTitle: true };
  if (c.theme !== look || c.shape !== shape) throw new Error(`expected ${look}/${shape}, the studio chose ${c.theme}/${c.shape}`);
  if (look === 'service' && !window.QueuedTiles.SERVICES.some((s) => s.id === c.service)) throw new Error('no logo for this service');
  if (look === 'scene' && !window.QueuedTiles.SCENES.some((s) => s.id === c.scene)) throw new Error('no scene for this genre');
  const url = URL.createObjectURL(new Blob([window.Studio.coverSvg(c)], { type: 'image/svg+xml' })), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('the SVG did not load')); img.src = url; });
    const full = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }), out = Object.assign(document.createElement('canvas'), { width: w, height: h });
    full.getContext('2d').drawImage(img, 0, 0);
    const g = out.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data; let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 4) { const v = Math.max(px[i], px[i + 1], px[i + 2]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (hi - lo < 40) throw new Error('the picture came out blank');
    return out.toDataURL('image/jpeg', quality).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

const failed = [], totals = {}; let browser;
try {
  browser = await playwright.chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', (r) => (r.request().url().startsWith(HOME) ? r.continue() : r.abort())); // nothing leaves this machine
  await page.goto(HOME, { waitUntil: 'load' });
  await page.waitForFunction(() => window.QueuedTiles && window.Studio && window.Studio.coverOf && window.Studio.coverSvg, null, { timeout: 15000 });
  for (const [shape, size] of Object.entries(SHAPES)) {
    const dir = path.join(ROOT, 'covers', shape); await mkdir(dir, { recursive: true }); totals[shape] = 0;
    for (const cat of catalogs) {
      const [group, look] = LOOKS[cat.category] || ['Discover', 'wall'];
      try {
        if (!/^[\w.-]+$/.test(cat.id)) throw new Error('the id cannot be a file name');
        const jpg = Buffer.from(await page.evaluate(draw, { cat, group, look, shape, size, quality: QUALITY }), 'base64');
        if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('the browser did not return a JPEG');
        const file = path.join(dir, `${cat.id}.jpg`);
        await writeFile(`${file}.tmp`, jpg); await rename(`${file}.tmp`, file); totals[shape] += jpg.length;
      } catch (e) { failed.push(`${shape}/${cat.id}: ${String(e.message).split('\n')[0]}`); }
    }
  }
} finally { if (browser) await browser.close(); server.close(); }

const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
for (const [shape, n] of Object.entries(totals)) console.log(`${shape.padEnd(6)} ${mb(n)}`);
console.log(`${catalogs.length * 3 - failed.length} of ${catalogs.length * 3} covers, ${mb(Object.values(totals).reduce((a, b) => a + b, 0))} in all`);
if (failed.length) { console.error(`Failed:\n  ${failed.join('\n  ')}`); process.exitCode = 1; }
