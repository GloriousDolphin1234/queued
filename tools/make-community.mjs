// Reads covers-community/<creator>/pack.json, checks that every file is there, and writes the short index the site uses
// into assets/tiles.js between the PACKS marks. Run after changing a pack: node tools/make-community.mjs
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(ROOT, 'covers-community'), packs = []; let bytes = 0;
for (const id of (await readdir(DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
  const p = JSON.parse(await readFile(path.join(DIR, id, 'pack.json'), 'utf8')), items = new Map();
  if (!/^[a-z0-9-]{1,40}$/.test(id) || !p.creator || !/^https:\/\//.test(p.link) || !p.license) throw new Error(`${id}: pack.json needs creator, link and license`);
  for (const i of p.items) {
    if (!/^[\w.-]{1,80}$/.test(i.id) || i.file !== `${i.id}.${i.shape}.webp`) throw new Error(`${id}/${i.id}: the file must be called <id>.<shape>.webp`);
    bytes += (await stat(path.join(DIR, id, i.file))).size;
    const had = items.get(i.id); if (had) had[3].push(i.shape); else items.set(i.id, [i.id, i.name, i.kind, [i.shape], i.match]);
  }
  packs.push({ id, name: p.creator, link: p.link, license: p.license, count: p.items.length, items: [...items.values()] });
}
const file = path.join(ROOT, 'assets/tiles.js'), text = await readFile(file, 'utf8'), mark = /(\/\/ PACKS, written by tools\/make-community\.mjs\n)[\s\S]*?(\n *\/\/ END PACKS)/;
if (!mark.test(text)) throw new Error('no PACKS marks in assets/tiles.js');
const js = packs.map(({ items, ...p }) => `    { ${Object.entries(p).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')}, items: [\n${items.map((i) => `      ${JSON.stringify(i)},`).join('\n')}\n    ] },`).join('\n');
await writeFile(file, text.replace(mark, (_, a, b) => `${a}  const PACKS = [\n${js}\n  ];${b}`));
console.log(packs.map((p) => `${p.name}: ${p.items.length} covers, ${p.count} files`).join('\n'), `\n${(bytes / 1e6).toFixed(1)} MB in all`);
