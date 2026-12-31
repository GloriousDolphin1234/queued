# How the parts fit together

Queued has no build step and no server. Plain HTML, CSS and classic scripts.

## Static pool
`catalogs_index.json` (the single place for the app name and id):
```json
{ "schema": 1,
  "addon": { "id": "io.github.queued", "name": "Queued", "version": "1.0.0", "description": "…" },
  "updated": "2026-12-31T00:00:00Z",
  "categories": [{ "id": "trending", "name": "Trending" }],
  "catalogs": [{ "id": "trending-movies", "name": "Trending movies", "type": "movie", "category": "trending",
    "path": "catalog/trending/trending-movies.json", "count": 24, "description": "One plain sentence.",
    "default": true, "source": null }] }
```
- `type` is `movie` or `series`. `default: true` puts the row in the root `manifest.json`.
- `source` is `null` for a hand-curated row (titles never change, only their details are healed), or one of
  `{"kind":"cinemeta","type":"movie","catalog":"top","genre":"Sci-Fi"}` (no key),
  `{"kind":"tmdb","path":"trending/movie/week","params":{}}` (needs TMDB_API_KEY),
  `{"kind":"mdblist","list":"user/slug"}` (needs MDBLIST_API_KEY). `limit` is optional.
  A list, fresh items first and at most `limit` titles; if the source fails, the old file is kept.
- `catalog/<category>/<id>.json` is `{"metas":[…]}`. Each meta: `id` (tt), `type`, `name`, `poster`, `background`,
  `releaseInfo`, `genres[]`, `imdbRating` (text), `cast[]`, `director[]`, `description`, optional `trailers:[{source:youtubeId,type:"Trailer"}]`.
- **Protocol mirror.** Stremio always reads `/catalog/<type>/<id>.json`, so `update_catalogs.py` also writes every default row to
  `catalog/movie/<id>.json` or `catalog/series/<id>.json`. Mirrors are generated: never edit them. No category may be called `movie` or `series`.

## State
See the comment at the top of `assets/engine.js`. All compile, manifest, Fusion and validation rules are there. Encoding is LZString `compressToEncodedURIComponent`.

## Worker
`GET /c/<state>/manifest.json`, `GET /c/<state>/catalog/<type>/<rowId>.json` (also with a trailing `/<extra>.json`, and query strings are ignored), `GET /` health JSON.
The pool address comes only from the `CATALOG_BASE` variable, never from the link.

## Shared scripts (classic, attach to window)
`assets/vendor/lz-string.min.js` LZString, `assets/vendor/qrcode.js` qrcode, `assets/engine.js` QueuedEngine,
`assets/covers.js` QueuedCovers, `assets/publish.js` QueuedPublish, `assets/theme.css` tokens and `.glass .btn .field .label .hint`.

```js
QueuedCovers.THEMES            // [{id, name}] 12 or more
QueuedCovers.svg({theme, title, label, shape:'poster'|'wide'|'square', seed, accent}) // -> standalone SVG string, no external refs, title XML-escaped and wrapped
QueuedCovers.toPng(svg, width) // -> Promise<Blob>, browser only
QueuedPublish.toRepo({token, owner, repo, branch, dir, files:[{path, content:string|Blob}], onProgress}) // -> Promise<{baseUrl}> one commit through the Git Data API; baseUrl is raw.githubusercontent.com/<owner>/<repo>/<branch>/<dir>
QueuedPublish.toGist({token, description, files:{name:string}, isPublic}) // -> Promise<{htmlUrl, raw:{name:url}}> raw urls without the commit hash
```
Published build folder: `<dir>/manifest.json`, `<dir>/catalog/<type>/<rowId>.json`, `<dir>/covers/<rowId>.png`.
