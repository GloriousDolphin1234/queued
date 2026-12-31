/* Plain checks that a manifest and a catalog answer are acceptable to:
 *  - stremio-addon-linter 1.7.0 (lib/linter.js, lintManifest)
 *  - AIOStreams (packages/core/src/db/schemas.ts: ManifestSchema, MetaPreviewSchema, CatalogResponseSchema)
 * Each function returns a list of problems; an empty list means valid. */
const str = (x) => typeof x === 'string', full = (x) => str(x) && x.length > 0, list = Array.isArray;
const obj = (x) => !!x && typeof x === 'object' && !list(x);
const opt = (x, ok) => x === undefined || ok(x), nul = (x, ok) => x == null || ok(x);
const strings = (x) => list(x) && x.every(str);
const SEMVER = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

export function manifestProblems(m) {
  if (!obj(m)) return ['manifest must be an object'];
  const p = [], need = (ok, text) => { if (!ok) p.push(text); };
  need(full(m.id), 'id'); need(str(m.name), 'name'); need(str(m.version) && SEMVER.test(m.version), 'version must be semver'); need(opt(m.description, str), 'description');
  need(strings(m.types), 'types'); need(nul(m.idPrefixes, strings), 'idPrefixes');
  need(list(m.resources) && m.resources.every((r) => str(r) || (obj(r) && str(r.name) && strings(r.types) && nul(r.idPrefixes, strings))), 'resources');
  for (const r of list(m.resources) ? m.resources : []) need(['catalog', 'meta', 'stream', 'subtitles'].includes((r && r.name) || r), `unknown resource ${JSON.stringify(r)}`);
  need(list(m.catalogs), 'catalogs');
  for (const c of list(m.catalogs) ? m.catalogs : []) {
    need(obj(c) && str(c.type) && full(c.id) && full(c.name), `catalog ${JSON.stringify(c)}`);
    if (!obj(c)) continue;
    need(opt(c.extra, (x) => list(x) && x.every((e) => obj(e) && full(e.name) && opt(e.isRequired, (b) => typeof b === 'boolean') && nul(e.options, list) && opt(e.optionsLimit, (n) => n >= 1))), `extra of ${c.id}`);
    for (const k of ['extraSupported', 'extraRequired']) need(opt(c[k], list), `${k} of ${c.id}`);
    need(nul(c.poster, str) && nul(c.background, str) && nul(c.idPrefixes, strings), `optional fields of ${c.id}`);
  }
  for (const k of ['background', 'logo', 'contactEmail']) need(nul(m[k], str), k);
  need(opt(m.behaviorHints, (h) => obj(h) && ['adult', 'p2p', 'configurable', 'configurationRequired', 'epgProvider'].every((k) => opt(h[k], (b) => typeof b === 'boolean'))), 'behaviorHints');
  return p;
}

export function catalogProblems(body) {
  if (!obj(body) || !list(body.metas)) return ['the answer must be {"metas": [...]}'];
  return body.metas.flatMap((m, i) => {
    if (!obj(m)) return [`metas[${i}] is not an object`];
    const p = [], need = (ok, k) => { if (!ok) p.push(`metas[${i}] ${m.id}: ${k}`); };
    need(full(m.id), 'id'); need(full(m.type), 'type');
    for (const k of ['name', 'poster', 'description', 'background', 'logo']) need(nul(m[k], str), k);
    need(opt(m.posterShape, (x) => ['square', 'poster', 'landscape', 'regular'].includes(x)), 'posterShape');
    for (const k of ['genres', 'cast']) need(nul(m[k], strings), k);
    for (const k of ['imdbRating', 'releaseInfo']) need(nul(m[k], (x) => str(x) || typeof x === 'number'), k);
    need(nul(m.director, (x) => str(x) || (list(x) && x.every((y) => y === null || str(y)))), 'director');
    need(nul(m.trailers, (x) => list(x) && x.every((t) => obj(t) && full(t.source) && str(t.type))), 'trailers');
    need(nul(m.links, (x) => list(x) && x.every((l) => obj(l) && str(l.name) && str(l.category) && str(l.url))), 'links');
    return p;
  });
}
