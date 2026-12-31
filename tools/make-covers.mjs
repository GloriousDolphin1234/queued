// Draws the ready cover of every catalog in catalogs_index.json into covers/wide/<id>.jpg, covers/poster/<id>.jpg and
// covers/square/<id>.jpg. Only this project's own art and service logos, never film posters.
// Also covers/<shape>/plain-1.jpg to plain-6.jpg, which carry no words.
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
// Discover is one set: the same painted plaster and lettering, a colour of its own for every row. Decades and awards have their own looks.
const PAINT = {
  'trending-movies': '#20266c', 'trending-series': '#0c5164', '4k-showcase-movies': '#8a1743', '4k-showcase-series': '#363f50', 'anime-series': '#5b1766', 'anime-movies': '#8a1c20', 'mind-bending-movies': '#0d5a41',
  'sci-fi-series': '#2a4f9e', a24: '#8d4309', pixar: '#156a96', 'studio-ghibli': '#4a6420', 'family-movies': '#8a6414', 'kids-series': '#7a2f8e',
};
const SPARE = ['#20266c', '#0c5164', '#8a1743', '#363f50', '#5b1766', '#8a1c20', '#0d5a41', '#8d4309'];
const plain = (c, i) => ({ theme: 'wall', accent: PAINT[c.id] || SPARE[i % SPARE.length] });
// Covers without words for rows that have no file of their own (a merged row in a link-only build).
const BLANK = [
  { theme: 'wall', accent: '#20266c' }, { theme: 'mesh', accent: '#e0553d', accent2: '#ffc27a' }, { theme: 'shapes', accent: '#0f8f86', accent2: '#f2d9a0', emblem: 'arches' },
  { theme: 'shapes', accent: '#7a3fd0', emblem: 'reel' }, { theme: 'wall', accent: '#8a1743' }, { theme: 'mesh', accent: '#2a6fd6', accent2: '#9be7ff' },
].map((c, i) => ({ id: `plain-${i + 1}`, name: `Plain ${i + 1}`, blank: { ...c, showTitle: false } }));
const LOOKS = { streaming: 'service', genres: 'scene', decades: 'decade', awards: 'laurel' };

const { catalogs } = JSON.parse(await readFile(path.join(ROOT, 'catalogs_index.json'), 'utf8'));
if (!Array.isArray(catalogs) || !catalogs.length) throw new Error('catalogs_index.json lists no catalogs');

const MIME = { '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (p === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>covers</title><script src="/assets/covers.js"></script><script src="/assets/tiles.js"></script>');
    const body = await readFile(path.join(ROOT, p)); res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const HOME = `http://127.0.0.1:${server.address().port}/`;

// Runs in the page. Draws at the cover's own size first and scales down, so the film grain is averaged and not aliased.
async function draw({ cat, look, wall, blank, shape, size: [w, h], quality }) {
  const T = window.QueuedTiles, guess = T.suggest({ name: cat.name, sources: [cat.id], group: look === 'scene' ? 'Genres' : '' });
  if (look && guess.theme !== look) throw new Error(`expected ${look}, the name suggests ${guess.theme}`);
  if (look === 'service' && !T.SERVICES.some((s) => s.id === guess.service)) throw new Error('no logo for this service');
  const c = { ...(blank || (look ? guess : { ...wall, showTitle: true })), title: blank ? '' : cat.name, seed: cat.id, shape }, r = await T.prepare(c);
  if (!r.ok) throw new Error('the scene picture did not load');
  const url = URL.createObjectURL(new Blob([T.svg(c)], { type: 'image/svg+xml' })), img = new Image();
  try {
    img.src = url; await img.decode(); await new Promise((ok) => setTimeout(ok, 30));
    const full = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }), out = Object.assign(document.createElement('canvas'), { width: w, height: h });
    full.getContext('2d').drawImage(img, 0, 0);
    const g = out.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data; let lo = 255, hi = 0;
    for (let i = 0; i < px.length; i += 4) { const v = Math.max(px[i], px[i + 1], px[i + 2]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (hi - lo < 40) throw new Error('the picture came out blank');
    return out.toDataURL('image/jpeg', quality).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

const all = [...catalogs, ...BLANK], failed = [], totals = {}; let browser;
try {
  browser = await playwright.chromium.launch();
  const page = await browser.newPage();
  await page.route('**/*', (r) => (r.request().url().startsWith(HOME) ? r.continue() : r.abort())); // nothing leaves this machine
  await page.goto(HOME, { waitUntil: 'load' });
  for (const [shape, size] of Object.entries(SHAPES)) {
    const dir = path.join(ROOT, 'covers', shape); await mkdir(dir, { recursive: true }); totals[shape] = 0;
    for (const [i, cat] of all.entries()) {
      try {
        if (!/^[\w.-]+$/.test(cat.id)) throw new Error('the id cannot be a file name');
        const jpg = Buffer.from(await page.evaluate(draw, { cat, look: LOOKS[cat.category] || '', wall: plain(cat, i), blank: cat.blank || null, shape, size, quality: QUALITY }), 'base64');
        if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('the browser did not return a JPEG');
        const file = path.join(dir, `${cat.id}.jpg`);
        await writeFile(`${file}.tmp`, jpg); await rename(`${file}.tmp`, file); totals[shape] += jpg.length;
      } catch (e) { failed.push(`${shape}/${cat.id}: ${String(e.message).split('\n')[0]}`); }
    }
  }
} finally { if (browser) await browser.close(); server.close(); }

const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
for (const [shape, n] of Object.entries(totals)) console.log(`${shape.padEnd(6)} ${mb(n)}`);
console.log(`${all.length * 3 - failed.length} of ${all.length * 3} covers, ${mb(Object.values(totals).reduce((a, b) => a + b, 0))} in all`);
if (failed.length) { console.error(`Failed:\n  ${failed.join('\n  ')}`); process.exitCode = 1; }
