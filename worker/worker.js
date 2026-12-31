/* Queued edge compiler: turns a build packed into a link into Stremio v3 JSON.
 * Optional. No database, no dependencies: paste it into the Cloudflare dashboard or run `wrangler deploy`.
 *   GET /c/<state>/manifest.json
 *   GET /c/<state>/catalog/<type>/<rowId>.json   (a trailing /skip=0.json is fine, query strings are ignored)
 *   GET /c/<state>/configure                     opens the build in the studio
 *   GET /g/<user>/<gistId>/...                   the same three, for a build kept in a GitHub Gist, so its address never changes
 *   .../tiles/manifest.json, .../tiles/catalog/..., .../tiles/meta/movie/queued.<rowId>.json
 *                                                for AIOStreams' own app and Jellyfin apps: tile groups as collections with covers
 * It only ever reads env.CATALOG_BASE, your GitHub Pages address, and queued-build.json in the Gist named by a /g/ address.
 * The compile rules are a copy of assets/engine.js; tests/parity.test.mjs keeps the two equal. */
const MAX_SOURCES = 45; // Free plan: 50 subrequests per request. The index and the Gist take one each.
const MAX_LINK = 16384, MAX_JSON = 400000, MAX_ROWS = 300; // guards against hostile links
const TT = /^tt\d{7,10}$/, SOURCE_PATH = /^catalog\/[a-z0-9-]+\/[a-z0-9-]+\.json$/;
const GIST = /^[A-Za-z0-9-]{1,39}\/[0-9a-f]{20,40}$/;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-allow-headers': '*' };

class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }
const json = (body, status, maxAge) => new Response(JSON.stringify(body), { status, headers: { ...CORS,
  'content-type': 'application/json; charset=utf-8', 'cache-control': maxAge ? `public, max-age=${maxAge}` : 'no-store' } });

// ---- LZString.decompressFromEncodedURIComponent, compact ----
const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
function unpack(text) {
  const s = text.replace(/ /g, '+'), dict = [0, 1, 2]; // a "+" often arrives as a space
  let pos = 0, bit = 32, val = KEYS.indexOf(s[0]), width = 3, room = 4, size = 0;
  const read = (n) => { let r = 0; for (let p = 0; p < n; p++) { if (val & bit) r |= 1 << p; if (!(bit >>= 1)) { bit = 32; val = KEYS.indexOf(s[++pos]); } } return r; };
  const grow = () => { if (--room === 0) room = 2 ** width++; };
  const first = read(2);
  if (first > 1) return '';
  let last = dict[3] = String.fromCharCode(read(first ? 16 : 8));
  const out = [last];
  while (pos < s.length) {
    let c = read(width);
    if (c === 2) return out.join('');
    if (c < 2) { dict.push(String.fromCharCode(read(c ? 16 : 8))); c = dict.length - 1; grow(); }
    const word = dict[c] || (c === dict.length ? last + last[0] : null);
    if (!word || (size += word.length) > MAX_JSON) return '';
    out.push(word); dict.push(last + word[0]); grow(); last = word;
  }
  return '';
}

// ---- State rules, as in assets/engine.js ----
const slug = (s) => String(s || 'row').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 48).replace(/-+$/, '') || 'row';
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const yearOf = (m) => +(/\d{4}/.exec(String(m.releaseInfo || '')) || [0])[0];
const list = (x) => (Array.isArray(x) ? x : []);
function cleanRow(r) {
  r = r || {};
  const row = { i: slug(r.i || r.n), n: String(r.n || 'Untitled row').slice(0, 80), t: r.t === 'series' ? 'series' : 'movie', s: list(r.s).filter((x) => /^[a-z0-9-]+$/.test(x)) };
  const m = list(r.m).filter((x) => Array.isArray(x) && TT.test(x[0]));
  if (m.length) row.m = m.map((x) => [x[0], String(x[1] || ''), x[2] || 0, x[3] === 's' ? 's' : 'm', x[4] || 0]);
  if (r.o) row.o = 1; // switched off
  if (r.a === 'wide' || r.a === 'square') row.a = r.a; // shape of the row's own cards
  if (r.x && row.s.length + (row.m ? 1 : 0) > 1) row.x = 1; // a merged row whose sources take turns
  if (r.g) row.g = String(r.g).trim().slice(0, 40); // tile group: layout, only used by /tiles/
  return row;
}
function cleanState(s) {
  const out = { v: 1, n: String(s.n || 'My build').slice(0, 60), rows: s.rows.map(cleanRow) }, used = new Set();
  if (s.d) out.d = 1;
  if (+s.r > 0) out.r = +s.r;
  if (Array.isArray(s.y) && (s.y[0] || s.y[1])) out.y = [+s.y[0] || 0, +s.y[1] || 9999];
  if (s.k && /^[\w-]+$/.test(s.k)) out.k = s.k;
  out.rows.forEach((r) => { const stem = r.i.slice(0, 44).replace(/-+$/, ''); let id = r.i, n = 2; while (used.has(id)) id = `${stem}-${n++}`; used.add(r.i = id); });
  out.rows.forEach((r) => { const a = r.g && s.gs && Object.hasOwn(s.gs, r.g) && s.gs[r.g]; if (a === 'poster' || a === 'square') (out.gs = out.gs || {})[r.g] = a; });
  return out;
}
function parseState(text) { // null when it is not a build this Worker understands
  try {
    const s = JSON.parse(text);
    if (!s || s.v !== 1 || !Array.isArray(s.rows) || s.rows.length > MAX_ROWS) return null;
    const state = cleanState(s);
    state.rows = state.rows.filter((r) => !r.o); // after ids are unique, so the others keep their address
    return state;
  } catch { return null; }
}

// ---- Manifest and rows, as in assets/engine.js ----
const withoutLayout = ({ gs, ...s }) => ({ ...s, rows: s.rows.map(({ g, ...r }) => r) });
const manifest = (s, addon, fixed) => ({ // a build in a Gist keeps one id, so an edit is not seen as a new addon
  id: `${addon.id}.${fixed ? `g${hash(fixed)}` : hash(JSON.stringify(s))}`, version: addon.version || '1.0.0',
  name: `${addon.name}: ${s.n}`, description: `${s.rows.length} rows built with ${addon.name}.`,
  ...(addon.logo && /^https:/.test(addon.logo) ? { logo: addon.logo } : {}),
  resources: ['catalog'], types: [...new Set(s.rows.map((r) => r.t))], idPrefixes: ['tt'],
  catalogs: s.rows.map((r) => ({ type: r.t, id: r.i, name: r.n })),
  behaviorHints: { configurable: true, configurationRequired: false },
});
const SHAPES = { wide: 'landscape', poster: 'poster', square: 'square' };
const tilesId = (title) => `tiles-${slug(title)}-${hash(title)}`;
function layout(s) {
  const groups = new Map(), out = [];
  for (const row of s.rows) {
    if (!row.g) { out.push({ row }); continue; }
    if (!groups.has(row.g)) { const g = { title: row.g, aspect: (s.gs || {})[row.g] || 'wide', rows: [] }; groups.set(row.g, g); out.push(g); }
    groups.get(row.g).rows.push(row);
  }
  return out;
}
function tilesManifest(s, addon, fixed) {
  const m = manifest(withoutLayout(s), addon, fixed);
  return { ...m, id: `${m.id}.tiles`, resources: ['catalog', { name: 'meta', types: ['movie'], idPrefixes: ['queued.'] }], types: [...new Set([...m.types, 'movie'])], idPrefixes: ['tt', 'queued.'],
    catalogs: layout(s).map((p) => (p.rows ? { type: 'movie', id: tilesId(p.title), name: p.title } : { type: p.row.t, id: p.row.i, name: p.row.n })) };
}
function tileMeta(row, aspect, index, base, items) {
  const c = row.s.length === 1 && !row.m && index.catalogs.find((x) => x && x.id === row.s[0] && x.cover);
  const cover = `${base}/covers/${aspect}/${c ? c.id : `plain-${(parseInt(hash(row.i), 36) % 6) + 1}`}.jpg`; // any other row gets one of six plain covers
  return { id: `queued.${row.i}`, type: 'movie', name: row.n, poster: cover, posterShape: SHAPES[aspect], collection: items ? { items } : {} };
}
function inlineMeta([id, name, year, t, rating]) {
  const art = (kind) => `https://images.metahub.space/${kind}/medium/${id}/img`;
  return { id, type: t === 's' ? 'series' : 'movie', name: name || id, poster: art('poster'), background: art('background'),
    ...(year ? { releaseInfo: String(year) } : {}), ...(rating ? { imdbRating: String(rating) } : {}) };
}
const shaped = (m, a) => (a === 'wide' ? { ...m, ...(m.background ? { poster: m.background } : {}), posterShape: 'landscape' } : a === 'square' ? { ...m, posterShape: 'square' } : m);
const joined = (parts, turns) => (turns ? Array.from({ length: Math.max(0, ...parts.map((p) => p.length)) }, (_, i) => parts.filter((p) => i < p.length).map((p) => p[i])) : parts).flat();
function compile(s, rows, sources) { // returns the metas of the last row; earlier rows only feed dedupe
  const seenAll = new Set();
  let metas;
  for (const row of rows) {
    const seen = new Set(), all = [];
    for (const m of joined([...row.s.map((id) => sources.get(id) || []), (row.m || []).map(inlineMeta)], row.x)) {
      if (seen.has(m.id) || (s.r && +m.imdbRating < s.r)) continue;
      if (s.y) { const y = yearOf(m); if (!y || y < s.y[0] || y > s.y[1]) continue; }
      seen.add(m.id);
      all.push(shaped(s.k ? { ...m, poster: `https://api.ratingposterdb.com/${s.k}/imdb/poster-default/${m.id}.jpg` } : m, row.a));
    }
    const fresh = s.d ? all.filter((m) => !seenAll.has(m.id)) : all;
    metas = fresh.length * 2 >= all.length ? fresh : all; // a row is never emptied by its twin
    metas.forEach((m) => seenAll.add(m.id));
  }
  return metas;
}

// ---- Reading files. Good answers stay in Cloudflare's cache for `ttl` seconds, errors do not. ----
async function read(url, ttl) {
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000),
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '300-599': 0 } } });
  if (res.status >= 300 && res.status < 400) throw new Error(`it redirects to ${res.headers.get('location')}, and redirects are not followed`);
  if (!res.ok) throw Object.assign(new Error(`it answered ${res.status}`), { missing: res.status === 404 });
  return res.text();
}
async function readIndex(base) {
  try {
    const index = JSON.parse(await read(`${base}/catalogs_index.json`, 900));
    if (index.addon.id && index.addon.name && Array.isArray(index.catalogs)) return index;
    throw new Error('it is not a Queued index');
  } catch (e) { throw new Problem(502, `Could not read ${base}/catalogs_index.json. Check CATALOG_BASE: ${e.message}`); }
}

// ---- Where a build comes from: the link itself, or a Gist ----
function linkBuild(packed) {
  let text = '';
  try { if (packed.length <= MAX_LINK) text = unpack(decodeURIComponent(packed)); } catch { /* bad percent-encoding */ }
  const state = parseState(text);
  if (!state) throw new Problem(400, 'This link is damaged, too large or was made by a different version of Queued. Copy it again from the studio.');
  return state;
}
async function gistBuild(gist) {
  let text;
  try { text = await read(`https://gist.githubusercontent.com/${gist}/raw/queued-build.json`, 300); } catch (e) {
    if (e.missing) throw new Problem(404, 'This Gist does not exist or has no queued-build.json. Save the build to a Gist again from the studio.');
    throw new Problem(502, `Could not read the Gist: ${e.message}`);
  }
  const state = text.length <= MAX_JSON ? parseState(text) : null;
  if (!state) throw new Problem(502, 'The queued-build.json in this Gist is not a valid Queued build. Save it again from the studio.');
  return state;
}

function route(path) { // -> { load, hash, maxAge, rest }, or null
  const [, packed, linkRest] = /^\/c\/([^/]+)\/(.+)$/.exec(path) || [];
  if (packed) return { load: () => linkBuild(packed), hash: `b=${packed}`, maxAge: 3600, rest: linkRest };
  const [, gist, gistRest] = /^\/g\/([^/]+\/[^/]+)\/(.+)$/.exec(path) || [];
  if (gist && GIST.test(gist)) return { load: () => gistBuild(gist), hash: `g=${gist}`, fixed: gist.split('/')[1], maxAge: 300, rest: gistRest }; // short, so edits show up
  return null;
}

async function handle(request, env) {
  const base = String((env && env.CATALOG_BASE) || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s<>?#]+$/.test(base)) throw new Problem(500, 'Set the CATALOG_BASE variable of this Worker to your GitHub Pages address, for example https://your-name.github.io/queued');
  const path = new URL(request.url).pathname;
  if (path === '/') return json({ ok: true, service: 'Queued edge compiler', catalogBase: base }, 200);
  const build = route(path), tiles = !!build && build.rest.startsWith('tiles/'), rest = build ? build.rest.slice(tiles ? 6 : 0) : '';
  if (/^configure\/?$/.test(rest)) return new Response(null, { status: 302, headers: { ...CORS, location: `${base}/#${build.hash}`, 'cache-control': 'no-store' } });
  const [, type, id, extra] = /^catalog\/([^/]+)\/([^/]+?)(?:\/([^/]*))?\.json$/.exec(rest) || [];
  const [, tile] = (tiles && /^meta\/movie\/queued\.([a-z0-9-]+)\.json$/.exec(rest)) || [];
  if (rest !== 'manifest.json' && !type && !tile) throw new Problem(404, 'Nothing here. Addresses look like /c/<build>/manifest.json or /g/<user>/<gist>/manifest.json');
  const state = await build.load();
  if (!type && !tile) { const { addon } = await readIndex(base); return json(tiles ? tilesManifest(state, addon, build.fixed) : manifest(withoutLayout(state), addon, build.fixed), 200, build.maxAge); }

  const last = +new URLSearchParams(extra).get('skip') > 0; // rows have one page
  const group = tiles && type === 'movie' && layout(state).find((p) => p.rows && tilesId(p.title) === id);
  if (group) { const index = last || await readIndex(base); return json({ metas: last ? [] : group.rows.map((r) => tileMeta(r, group.aspect, index, base)) }, 200, build.maxAge); }
  const at = state.rows.findIndex((r) => (tile ? r.g && r.i === tile : r.i === id && r.t === type && !(tiles && r.g)));
  if (at < 0) throw new Problem(404, 'This build has no such row.');
  if (last) return json({ metas: [] }, 200, build.maxAge);
  const rows = state.rows.slice(state.d ? 0 : at, at + 1), row = rows.at(-1);
  const index = await readIndex(base);
  const paths = new Map(index.catalogs.filter((c) => c && SOURCE_PATH.test(c.path)).map((c) => [c.id, c.path]));
  // The row's own sources come first, so a build over the limit loses some dedupe, not the row itself.
  const wanted = [...new Set([row, ...rows].flatMap((r) => r.s))].filter((x) => paths.has(x)).slice(0, MAX_SOURCES);
  let whole = true;
  const sources = new Map(await Promise.all(wanted.map(async (x) => {
    try { return [x, JSON.parse(await read(`${base}/${paths.get(x)}`, 900)).metas.filter((m) => m && m.id)]; } catch { whole = false; return [x, []]; }
  })));
  const metas = compile(state, rows, sources);
  return json(tile ? { meta: tileMeta(row, (state.gs || {})[row.g] || 'wide', index, base, metas) } : { metas }, 200, whole ? build.maxAge : 60);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'access-control-max-age': '86400' } });
    let res;
    try {
      if (request.method !== 'GET' && request.method !== 'HEAD') throw new Problem(405, 'Only GET, HEAD and OPTIONS work here.');
      res = await handle(request, env);
    } catch (e) { res = json({ error: e instanceof Problem ? e.message : 'Something went wrong inside the Worker.' }, e.status || 500); }
    return request.method === 'HEAD' ? new Response(null, res) : res;
  },
};
