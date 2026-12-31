// Draws every theme of assets/themes.js for every catalog in catalogs_index.json: <out>/<theme>/<shape>/<id>.jpg.
// Only this project's own art and service logos. Themes filled with film stills (stills: true) get our own painted scenes here, because
// Queued publishes no film pictures; --stills fetches the real ones to look at, so never publish what it writes.
// Run: node tools/theme-covers.mjs [--out covers/themes] [--theme neon,gala] [--shape wide,poster,square] [--stills] [--sheets] [--sheets-only] [--check]
//   --sheets also writes <out>/<shape>.jpg: a row of ten covers for every theme. --check measures the drawn lettering against what is behind it.
//   --colour '#2a6fd6' and --font serif draw every theme that way. Needs Playwright with Chromium; no network without --stills.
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
const SHAPES = { wide: [480, 270], poster: [320, 480], square: [360, 360] }, QUALITY = 0.8, HEAVY = 30000;
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? '' : process.argv[i + 1] || ''; }, flag = (k) => process.argv.includes(`--${k}`), listOf = (k) => arg(k).split(',').filter(Boolean);
const OUT = path.resolve(arg('out') || path.join(ROOT, 'covers', 'themes')), STILLS = flag('stills'), ONLY = flag('sheets-only'), SHEETS = ONLY || flag('sheets');
const Y = require('../assets/themes.js');
const themes = Y.LIST.filter((t) => !arg('theme') || listOf('theme').includes(t.id)), shapes = Object.entries(SHAPES).filter(([s]) => !arg('shape') || listOf('shape').includes(s));
const { catalogs, tiles } = JSON.parse(await readFile(path.join(ROOT, 'catalogs_index.json'), 'utf8'));
if (!Array.isArray(catalogs) || !catalogs.length) throw new Error('catalogs_index.json lists no catalogs');
if (!themes.length || !shapes.length) throw new Error('No such theme or shape');

// The order on a home screen: the tile groups first, so the colours run along each group, then everything else.
const byId = new Map(catalogs.map((c) => [c.id, c])), groups = (tiles || []).map((g) => g.rows.map((id) => byId.get(id)).filter(Boolean)), placed = new Set(groups.flat());
groups.push(catalogs.filter((c) => !placed.has(c)));
const SAMPLE = ['trending-movies', 'streaming-netflix', 'streaming-hbo-max', 'streaming-disney-plus', 'genre-action', 'genre-horror', 'genre-comedy', 'best-of-the-90s', 'anime-series'].map((id) => byId.get(id)).filter(Boolean);
SAMPLE.push({ id: 'hidden-gems', name: 'Hidden gems', path: (byId.get('a24') || catalogs[0]).path });

const stillsOf = new Map(), used = new Set();
if (STILLS) for (const c of [...SAMPLE, ...catalogs]) { // the first still of a row is one no other row opened with
  if (stillsOf.has(c.id)) continue;
  const { metas = [] } = JSON.parse(await readFile(path.join(ROOT, c.path), 'utf8')), all = metas.map((m) => m.background || m.poster).filter(Boolean).slice(0, 14), k = Math.max(0, all.findIndex((u) => !used.has(u)));
  used.add(all[k]); stillsOf.set(c.id, [...all.slice(k), ...all.slice(0, k)].slice(0, 9));
}

const MIME = { '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  try {
    const p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (p === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>themes</title><script src="/assets/covers.js"></script><script src="/assets/tiles.js"></script><script src="/assets/themes.js"></script>');
    const body = await readFile(path.join(ROOT, p)); res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const HOME = `http://127.0.0.1:${server.address().port}/`;

// Runs in the page. Draws at the cover's own size first and scales down, so fine grain is averaged and not aliased.
async function draw({ look, row, i, total, group, posters, shape, size: [w, h], quality, heavy, check }) {
  const T = window.QueuedTiles, cover = window.QueuedThemes.coverFor(look, row, i, total, { shape, posters, stills: !!posters, defaults: T.suggest({ name: row.name, sources: [row.id], group }) }), c = { ...cover, seed: row.id };
  const r = await T.prepare(c); if (!r.ok && !posters) throw new Error('its picture did not load');
  const paint = async (o) => { const at = URL.createObjectURL(new Blob([T.svg(o)], { type: 'image/svg+xml' })), im = new Image(); im.src = at; await im.decode(); await new Promise((ok) => setTimeout(ok, 30)); const cv = Object.assign(document.createElement('canvas'), { width: im.naturalWidth / 2, height: im.naturalHeight / 2 }), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(at); return g.getImageData(0, 0, cv.width, cv.height).data; };
  if (check) { // where the lettering changed the picture, how far is it from what was there? Echoes and glows are left out; the weakest tenth of the rest counts.
    const on = await paint(c), off = await paint({ ...c, showTitle: false, service: 'none', title: '.' }), lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, lum = (d, k) => 0.2126 * lin(d[k]) + 0.7152 * lin(d[k + 1]) + 0.0722 * lin(d[k + 2]), all = []; let most = 0;
    for (let k = 0; k < on.length; k += 4) { const d = Math.abs(on[k] - off[k]) + Math.abs(on[k + 1] - off[k + 1]) + Math.abs(on[k + 2] - off[k + 2]); if (d > most) most = d; if (d < 90) continue; const x = lum(on, k), y = lum(off, k); all.push([d, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)]); }
    const ink = all.filter((x) => x[0] > most * 0.6).map((x) => x[1]).sort((x, y) => x - y); return { ratio: ink[Math.floor(ink.length * 0.1)] || 0, field: window.QueuedThemes.reads(c).ratio };
  }
  const url = URL.createObjectURL(new Blob([T.svg(c)], { type: 'image/svg+xml' })), img = new Image();
  try {
    img.src = url; await img.decode(); await new Promise((ok) => setTimeout(ok, 30));
    const full = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }), out = Object.assign(document.createElement('canvas'), { width: w, height: h });
    full.getContext('2d').drawImage(img, 0, 0);
    const g = out.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data; const lo = [255, 255, 255], hi = [0, 0, 0];
    for (let k = 0; k < px.length; k += 4) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], px[k + q]); hi[q] = Math.max(hi[q], px[k + q]); }
    if (hi.every((v, q) => v - lo[q] < 40)) throw new Error('the picture came out blank');
    let q = quality, data; do { data = out.toDataURL('image/jpeg', q).split(',')[1]; q -= 0.05; } while (data.length * 0.75 > heavy && q > 0.45);
    return data;
  } finally { URL.revokeObjectURL(url); }
}
// A contact sheet: one line per theme, its name on the left.
async function sheet({ lines, w, h }) {
  const gap = 14, left = 210, c = document.createElement('canvas'); c.width = left + lines[0].pics.length * (w + gap); c.height = gap + lines.length * (h + gap);
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.font = '600 24px sans-serif'; g.imageSmoothingQuality = 'high';
  for (const [y, line] of lines.entries()) { const top = gap + y * (h + gap); g.fillText(line.name, 16, top + h / 2 + 8); for (const [x, pic] of line.pics.entries()) { if (!pic) continue; const img = new Image(); img.src = 'data:image/jpeg;base64,' + pic; await img.decode(); g.save(); g.beginPath(); g.roundRect(left + x * (w + gap), top, w, h, 10); g.clip(); g.drawImage(img, left + x * (w + gap), top, w, h); g.restore(); } }
  return c.toDataURL('image/jpeg', 0.88).split(',')[1];
}

const failed = [], heavy = []; let browser, count = 0, bytes = 0;
const save = async (file, b) => { await mkdir(path.dirname(file), { recursive: true }); await writeFile(`${file}.tmp`, b); await rename(`${file}.tmp`, file); };
try {
  browser = await playwright.chromium.launch();
  const page = await browser.newPage(), seen = new Map();
  await page.route('**/*', async (r) => { // nothing leaves this machine, except for stills when asked
    const u = r.request().url(); if (u.startsWith(HOME)) return r.continue(); if (!STILLS || !u.startsWith('https://images.metahub.space/')) return r.abort();
    try { if (!seen.has(u)) seen.set(u, fetch(u).then(async (x) => { if (!x.ok) throw new Error(x.status); return Buffer.from(await x.arrayBuffer()); })); await r.fulfill({ body: await seen.get(u), contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }); } catch { await r.abort(); }
  });
  await page.goto(HOME, { waitUntil: 'load' });
  const look = (t) => ({ theme: t.id, colour: arg('colour'), font: arg('font') });
  if (flag('check')) {
    for (const [shape, size] of shapes) for (const t of themes) {
      const all = []; for (const g of groups) for (const [i, row] of g.entries()) all.push({ id: row.id, ...await page.evaluate(draw, { look: look(t), row: { id: row.id, name: row.name }, i, total: g.length, group: '', posters: STILLS ? stillsOf.get(row.id) : null, shape, size, check: true }) });
      all.sort((a, b) => a.ratio - b.ratio); console.log(`${shape.padEnd(7)}${t.id.padEnd(10)}${all.slice(0, 4).map((x) => `${x.id} ${x.ratio.toFixed(1)} (fields ${x.field.toFixed(1)})`).join(', ')}`); if (all[0].ratio < 3) process.exitCode = 1;
    }
    shapes.length = 0;
  }
  const make = async (t, row, i, total, group, shape, size) => {
    try {
      const jpg = Buffer.from(await page.evaluate(draw, { look: look(t), row: { id: row.id, name: row.name }, i, total, group, posters: STILLS ? stillsOf.get(row.id) : null, shape, size, quality: QUALITY, heavy: HEAVY }), 'base64');
      if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('the browser did not return a JPEG');
      return jpg;
    } catch (e) { failed.push(`${t.id}/${shape}/${row.id}: ${String(e.message).split('\n')[0]}`); return null; }
  };
  for (const [shape, size] of shapes) {
    const lines = [];
    for (const t of themes) {
      if (SHEETS) { const pics = []; for (const [i, row] of SAMPLE.entries()) { const jpg = await make(t, row, i, SAMPLE.length, '', shape, size); pics.push(jpg ? jpg.toString('base64') : ''); } lines.push({ name: t.name, pics }); }
      if (ONLY) continue;
      for (const g of groups) for (const [i, row] of g.entries()) {
        if (!/^[\w.-]+$/.test(row.id)) { failed.push(`${row.id}: the id cannot be a file name`); continue; }
        const jpg = await make(t, row, i, g.length, '', shape, size); if (!jpg) continue;
        await save(path.join(OUT, t.id, shape, `${row.id}.jpg`), jpg); count++; bytes += jpg.length; if (jpg.length > HEAVY) heavy.push(`${t.id}/${shape}/${row.id} ${Math.round(jpg.length / 1000)} KB`);
      }
    }
    if (SHEETS) await save(path.join(OUT, `${shape}.jpg`), Buffer.from(await page.evaluate(sheet, { lines, w: Math.round(size[0] * 0.6), h: Math.round(size[1] * 0.6) }), 'base64'));
  }
} finally { if (browser) await browser.close(); server.close(); }

if (count) console.log(`${count} covers, ${(bytes / 1e6).toFixed(1)} MB, ${Math.round(bytes / count / 1000)} KB each on average`);
if (heavy.length) console.log(`Over ${HEAVY / 1000} KB:\n  ${heavy.join('\n  ')}`);
if (failed.length) { console.error(`Failed:\n  ${failed.join('\n  ')}`); process.exitCode = 1; }
