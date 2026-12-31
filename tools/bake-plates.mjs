// Bakes the pictures the covers use, once, in Chromium: assets/scenes/<genre>.webp, and the plaster and film grain
// that sit inside assets/tiles.js between the PLATES marks. Run: node tools/bake-plates.mjs [scenes|plates]
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); }
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), art = require('./plate-art.cjs'), only = process.argv[2];

const browser = await playwright.chromium.launch(), page = await browser.newPage();
const bake = (svg, w, h, q, grey) => page.evaluate(async ([svg, w, h, q, grey]) => {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), img = new Image(); img.src = url; await img.decode();
  const full = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight }); full.getContext('2d').drawImage(img, 0, 0);
  const out = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, w, h);
  if (grey) { // stretch to a middle grey of one half, so an overlay neither lightens nor darkens
    const d = g.getImageData(0, 0, w, h), p = d.data; let sum = 0, sq = 0; const c = w * h;
    for (let i = 0; i < p.length; i += 4) { sum += p[i]; sq += p[i] * p[i]; }
    const mean = sum / c, dev = Math.sqrt(sq / c - mean * mean), k = grey / dev;
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = Math.max(0, Math.min(255, 128 + (p[i] - mean) * k));
    g.putImageData(d, 0, 0);
  }
  URL.revokeObjectURL(url); return out.toDataURL('image/webp', q);
}, [svg, w, h, q, grey]);
const kb = (s) => `${Math.round((s.length * 0.75) / 1024)} KB`;

if (only !== 'plates') {
  await mkdir(path.join(ROOT, 'assets/scenes'), { recursive: true });
  for (const s of art.SCENES) { const url = await bake(art.scene(s.id), 1440, 810, 0.7); await writeFile(path.join(ROOT, `assets/scenes/${s.id}.webp`), Buffer.from(url.split(',')[1], 'base64')); console.log(s.id, kb(url)); }
}
if (only !== 'scenes') {
  const walls = []; for (let v = 0; v < 4; v++) { walls.push(await bake(art.plaster(v), 1024, 1024, 0.5, 26)); console.log('plaster', v, kb(walls[v])); }
  const grain = await page.evaluate(() => { // seamless film grain: each speck is random, softened a little across the edges
    const N = 220, c = Object.assign(document.createElement('canvas'), { width: N, height: N }), g = c.getContext('2d'), d = g.createImageData(N, N); let s = 7;
    const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const a = Array.from({ length: N * N }, () => r() + r() + r() - 1.5), at = (x, y) => a[((y + N) % N) * N + ((x + N) % N)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = at(x, y) + 0.45 * (at(x + 1, y) + at(x, y + 1) + at(x - 1, y) + at(x, y - 1)), i = (y * N + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.max(0, Math.min(255, 128 + v * 70)); d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); return c.toDataURL('image/webp', 0.55);
  });
  console.log('grain', kb(grain));
  const file = path.join(ROOT, 'assets/tiles.js'), text = await readFile(file, 'utf8'), mark = /(\/\/ PLATES, written by tools\/bake-plates\.mjs\n)[\s\S]*?(\n *\/\/ END PLATES)/;
  if (!mark.test(text)) throw new Error('no PLATES marks in assets/tiles.js');
  await writeFile(file, text.replace(mark, (_, a, b) => `${a}  const WALL = [\n${walls.map((w) => `    '${w}',`).join('\n')}\n  ];\n  const GRAIN = '${grain}';${b}`));
}
await browser.close();
