// Marks every script and style in index.html with a short hash of its content, so a new version is loaded at once and never
// mixed with old files, and open tabs can tell that there is one. Run after changing anything in assets/: node tools/stamp.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), page = new URL('index.html', root), was = readFileSync(page, 'utf8'), all = createHash('sha256');
const hash = (b) => createHash('sha256').update(b).digest('hex').slice(0, 8);
let now = was.replace(/((?:src|href)=")(assets\/[\w./-]+\.(?:js|css))(?:\?v=\w+)?"/g, (_, a, file) => { const b = readFileSync(new URL(file, root)); all.update(b); return `${a}${file}?v=${hash(b)}"`; });
all.update(now.replace(/<meta name="build" content="\w*">/, ''));
now = now.replace(/(<meta name="build" content=")\w*"/, `$1${all.digest('hex').slice(0, 8)}"`);
if (process.argv.includes('--check')) { if (now !== was) { console.error('index.html has old stamps. Run: node tools/stamp.mjs'); process.exit(1); } } else if (now !== was) writeFileSync(page, now);
