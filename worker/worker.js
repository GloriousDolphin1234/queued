/* Queued edge compiler: turns a build packed into a link into Stremio v3 JSON.
 * Optional. No database, no dependencies: paste it into the Cloudflare dashboard or run `wrangler deploy`.
 *   GET /c/<state>/manifest.json
 *   GET /c/<state>/catalog/<type>/<rowId>.json   (/skip=100.json for the next page of a row that fills itself)
 *   GET /c/<state>/configure                     opens the build in the studio
 *   GET /g/<user>/<gistId>/...                   the same three, for a build kept in a GitHub Gist, so its address never changes
 *   .../tiles/manifest.json, .../tiles/catalog/..., .../tiles/meta/movie/queued.<rowId>.json
 *                                                for AIOStreams' own app and Jellyfin apps: tile groups as collections with covers
 * A row may also be a rule, such as ~movie.g-thriller.c-kr: its titles come from the daily pool in titles/, so it stays up to date.
 * It only ever reads env.CATALOG_BASE, your GitHub Pages address, and queued-build.json in the Gist named by a /g/ address.
 * The compile rules are a copy of assets/engine.js; tests/parity.test.mjs keeps the two equal. */
const MAX_SOURCES = 45; // Free plan: 50 subrequests per request. The index and the Gist take one each.
const MAX_LINK = 16384, MAX_JSON = 400000, MAX_ROWS = 300; // guards against hostile links
const TT = /^tt\d{7,10}$/, SOURCE_PATH = /^catalog\/[a-z0-9-]+\/[a-z0-9-]+\.json$/;
const SOURCE = /^(?:[a-z0-9-]+|~(?:movie|series)(?:\.[a-z]{1,2}-[a-z0-9-]+)*)$/; // a library row, or a rule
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
const PICTURE = /^(?:https:\/\/[^\s"'<>\\]{4,500}|\/covers(?:-community)?\/[a-z0-9-]+\/[\w.-]{1,90})$/i; // a cover: a public link, or a picture of this site
function cleanRow(r) {
  r = r || {};
  const row = { i: slug(r.i || r.n), n: String(r.n || 'Untitled row').slice(0, 80), t: r.t === 'series' ? 'series' : 'movie', s: list(r.s).filter((x) => SOURCE.test(x)) };
  const m = list(r.m).filter((x) => Array.isArray(x) && TT.test(x[0]));
  if (m.length) row.m = m.map((x) => [x[0], String(x[1] || ''), x[2] || 0, x[3] === 's' ? 's' : 'm', x[4] || 0]);
  if (r.o) row.o = 1; // switched off
  if (r.a === 'wide' || r.a === 'square') row.a = r.a; // shape of the row's own cards
  if (r.x && row.s.length + (row.m ? 1 : 0) > 1) row.x = 1; // a merged row whose sources take turns
  if (r.g) row.g = String(r.g).trim().slice(0, 40); // tile group: layout, only used by /tiles/
  if (row.g && typeof r.c === 'string' && PICTURE.test(r.c)) row.c = r.c; // the cover of a tile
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
const withoutLayout = ({ gs, ...s }) => ({ ...s, rows: s.rows.map(({ g, c, ...r }) => r) });
const catalogOf = (r, endless) => ({ type: r.t, id: r.i, name: r.n, ...(r.s.some(endless) ? { extra: [{ name: 'skip' }] } : {}) });
const manifest = (s, addon, fixed, endless) => ({ // a build in a Gist keeps one id, so an edit is not seen as a new addon
  id: `${addon.id}.${fixed ? `g${hash(fixed)}` : hash(JSON.stringify(s))}`, version: addon.version || '1.0.0',
  name: `${addon.name}: ${s.n}`, description: `${s.rows.length} rows built with ${addon.name}.`,
  ...(addon.logo && /^https:/.test(addon.logo) ? { logo: addon.logo } : {}),
  resources: ['catalog'], types: [...new Set(s.rows.map((r) => r.t))], idPrefixes: ['tt'],
  catalogs: s.rows.map((r) => catalogOf(r, endless)),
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
function tilesManifest(s, addon, fixed, endless) {
  const m = manifest(withoutLayout(s), addon, fixed, endless);
  return { ...m, id: `${m.id}.tiles`, resources: ['catalog', { name: 'meta', types: ['movie'], idPrefixes: ['queued.'] }], types: [...new Set([...m.types, 'movie'])], idPrefixes: ['tt', 'queued.'],
    catalogs: layout(s).map((p) => (p.rows ? { type: 'movie', id: tilesId(p.title), name: p.title } : catalogOf(p.row, endless))) };
}
function tileMeta(row, aspect, index, base, items) {
  const c = row.s.length === 1 && !row.m && index.catalogs.find((x) => x && x.id === row.s[0] && x.cover);
  const cover = row.c ? (row.c[0] === '/' ? base + row.c : row.c) : `${base}/covers/${aspect}/${c ? c.id : `plain-${(parseInt(hash(row.i), 36) % 6) + 1}`}.jpg`; // any other row gets one of six plain covers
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

// ---- Rules: rows that pick their own titles from the daily pool, as in assets/rules.js ----
const LIMIT = 100, DEEP = 500; // titles on one page, and in all from one rule
const ruleOf = (index, id) => { if (id[0] === '~') return id; const c = index.catalogs.find((x) => x && x.id === id); return c && c.source && c.source.kind === 'rule' && SOURCE.test(c.source.rule) ? c.source.rule : ''; };
function readRule(rule) {
  const [kind, ...parts] = rule.slice(1).split('.'), out = { kind, tags: [], order: 'pop', from: 0, to: 9999, days: 0, rating: 0 };
  for (const part of parts) {
    const at = part.indexOf('-'), key = part.slice(0, at), value = part.slice(at + 1);
    if (key === 'o') out.order = value;
    else if (key === 'y') { const [a, b] = value.split('-'); out.from = +a || 0; out.to = +b || 9999; } else if (key === 'd') out.days = +value || 0;
    else if (key === 'r') out.rating = +value || 0;
    else out.tags.push(part);
  }
  return out;
}
const score = (rating, votes) => Math.floor((rating * votes + 65 * 500) * 100 / (votes + 500));
// head is titles/tags.json, text is titles/<kind>.txt.
function choose(rule, head, text, limit = LIMIT) {
  const want = readRule(rule), number = new Map(head.tags.map((t) => [t[1], `;${t[0]};`])), of = (t) => number.get(t) || ';none;';
  const every = [], some = {}, never = [], found = [];
  for (const t of want.tags) { const key = t.split('-')[0]; if (key.length === 2) never.push(of(t.slice(1))); else if ('csul'.includes(key)) (some[key] = some[key] || []).push(of(t)); else every.push(of(t)); }
  const groups = Object.values(some), since = want.days ? +new Date(Date.parse(head.updated) - want.days * 864e5).toISOString().slice(0, 10).replace(/-/g, '') : 0;
  for (const line of (head.lines = head.lines || {})[want.kind] = head.lines[want.kind] || text.split('\n')) {
    if (!line || every.some((n) => !line.includes(n)) || groups.some((g) => !g.some((n) => line.includes(n))) || never.some((n) => line.includes(n))) continue;
    const f = line.split('|'), day = +f[2], rating = +f[3], votes = +f[4], pop = +f[5], year = Math.floor(day / 1e4);
    if (year < want.from || year > want.to || day < since || rating < want.rating) continue;
    if (want.order === 'gem' && !(rating >= 70 && votes >= 40 && votes <= 1500)) continue;
    if (want.order === 'new' && pop < 16) continue;
    found.push([want.order === 'top' ? score(rating, votes) : want.order === 'gem' ? score(rating, votes * 10) : want.order === 'new' ? day : pop, votes, f]);
  }
  return found.sort((a, b) => b[0] - a[0] || b[1] - a[1] || (a[2][0] < b[2][0] ? -1 : 1)).slice(0, limit).map((x) => pooled(x[2], want.kind, head));
}
function pooled(f, type, head) {
  const art = (kind) => `https://images.metahub.space/${kind}/medium/${f[0]}/img`, genres = head.genres = head.genres || new Map(head.tags.filter((t) => t[1].startsWith('g-')).map((t) => [String(t[0]), t[2]]));
  return { id: f[0], type, name: f[1], poster: art('poster'), background: art('background'), releaseInfo: f[2].slice(0, 4), genres: f[7].split(';').map((n) => genres.get(n)).filter(Boolean), ...(+f[4] >= 50 && +f[3] ? { imdbRating: (f[3] / 10).toFixed(1) } : {}) };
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
  if (!type && !tile) { const index = await readIndex(base), endless = (id) => !!ruleOf(index, id); return json(tiles ? tilesManifest(state, index.addon, build.fixed, endless) : manifest(withoutLayout(state), index.addon, build.fixed, endless), 200, build.maxAge); }

  const skip = Math.max(0, Math.floor(+new URLSearchParams(extra).get('skip')) || 0);
  const group = tiles && type === 'movie' && layout(state).find((p) => p.rows && tilesId(p.title) === id);
  if (group) { const index = skip || await readIndex(base); return json({ metas: skip ? [] : group.rows.map((r) => tileMeta(r, group.aspect, index, base)) }, 200, build.maxAge); }
  const at = state.rows.findIndex((r) => (tile ? r.g && r.i === tile : r.i === id && r.t === type && !(tiles && r.g)));
  if (at < 0) throw new Problem(404, 'This build has no such row.');
  const rows = state.rows.slice(state.d ? 0 : at, at + 1), row = rows.at(-1);
  const index = await readIndex(base);
  if (skip && !row.s.some((x) => ruleOf(index, x))) return json({ metas: [] }, 200, build.maxAge); // a picked row has one page
  const paths = new Map(index.catalogs.filter((c) => c && SOURCE_PATH.test(c.path)).map((c) => [c.id, c.path]));
  // The row's own sources come first, so a build over the limit loses some dedupe, not the row itself.
  const wanted = [...new Set([row, ...rows].flatMap((r) => r.s))].filter((x) => x[0] === '~' || paths.has(x)).slice(0, MAX_SOURCES);
  let whole = true;
  const once = new Map(), pool = (file) => { if (!once.has(file)) once.set(file, read(`${base}/titles/${file}`, 3600)); return once.get(file); };
  let parsed; const tags = () => parsed = parsed || pool('tags.json').then(JSON.parse);
  const sources = new Map(await Promise.all(wanted.map(async (x) => {
    const rule = ruleOf(index, x);
    if (rule) try { const [head, text] = await Promise.all([tags(), pool(`${readRule(rule).kind}.txt`)]); return [x, choose(rule, head, text, DEEP)]; } catch { whole = false; return [x, []]; }
    try { return [x, JSON.parse(await read(`${base}/${paths.get(x)}`, 900)).metas.filter((m) => m && m.id)]; } catch { whole = false; return [x, []]; }
  })));
  const metas = compile(state, rows, sources), paged = row.s.some((x) => ruleOf(index, x));
  return json(tile ? { meta: tileMeta(row, (state.gs || {})[row.g] || 'wide', index, base, metas.slice(0, 2 * LIMIT)) } : { metas: paged ? metas.slice(skip, skip + LIMIT) : metas }, 200, whole ? build.maxAge : 60);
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
