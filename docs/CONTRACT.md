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

## Title pool and rules
`titles/movie.txt` and `titles/series.txt` hold one title per line: `tt|name|yyyymmdd|rating x 10|votes|heat|tmdbId|;tag;tag;`. `titles/tags.json` names the tags.
`title_pool.py` writes them in the daily update (needs TMDB_API_KEY). `format` in tags.json: a new number makes the next run ask for every title again.
Heat is what "trending" and "popular" sort by: the place in this week's trending list first, then views and votes.
- A **rule** is a source id such as `~movie.g-thriller.c-kr.y-1990-1999.o-top`. Letters: g genre, k theme, p person (all must match), c country, s service,
  u studio, l language (one of each kind is enough), n in front means not, y years, d days, r rating x 10, o order (pop, top, new, gem).
- Rows with movies and series hold two rules and `x:1`. A library row may have `source: {"kind":"rule","rule":"~movie…","limit":60}`.
- `assets/rules.js` reads names into rules and picks titles. `worker/worker.js` and `title_pool.py` pick the same titles; `tests/rules.test.mjs` compares the three.
- Static files hold 100 titles for each rule. The Worker answers `skip` in pages of 100, up to 500.

## Page version
Files in `index.html` carry `?v=<hash>`, and `<meta name="build">` lets an open page notice a newer one. Run `node tools/stamp.mjs` after changing anything in `assets/`. A test checks it.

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
QueuedPublish.toGist({token, description, files:{name:string}, isPublic, gistId}) // -> Promise<{id, owner, htmlUrl, raw:{name:url}}> raw urls without the commit hash; gistId updates that Gist in place
```
Published build folder: `<dir>/manifest.json`, `<dir>/catalog/<type>/<rowId>.json`, `<dir>/covers/<rowId>.png`.

## Tile groups
Rows with the same `g` show as cover tiles under one heading (engine: `layout`, `withoutLayout`, `nuvioExport`, `fusionExport`).
Worker links use `encodeState(withoutLayout(state))`; share links and backups keep the groups.
```js
QueuedTiles.STYLES   // [{id, name}] extra cover styles: textured wall, service logo, genre scene, photo tint
QueuedTiles.SERVICES // [{id, name}]   QueuedTiles.SCENES // [{id, name}]
QueuedTiles.svg({theme, title, label, shape, seed, accent, service, scene, photo /* data URL */, tint:[c1,c2], showTitle}) // -> standalone SVG string
QueuedTiles.suggest({name, sources:[catalogId], group}) // -> cover object fitting that row
QueuedTiles.render(cover) // -> SVG string for any cover object, whether its theme is from QueuedTiles or QueuedCovers
```

## Editing an installed build later
- `behaviorHints.configurable` is true. Stremio then opens `<addon base>/configure`.
- Worker `GET /c/<state>/configure` redirects (302) to `<CATALOG_BASE>/#b=<state>`.
- Pages site: `configure/index.html` sends people to the studio.
- **Gist-backed address that never changes:** Worker `GET /g/<user>/<gistId>/manifest.json`, `/g/<user>/<gistId>/catalog/<type>/<rowId>.json`,
  `/g/<user>/<gistId>/configure` (→ `<CATALOG_BASE>/#g=<user>/<gistId>`). The Worker reads the build as plain JSON (withoutLayout(state)) from
  `https://gist.githubusercontent.com/<user>/<gistId>/raw/queued-build.json` (short cache). `user` matches `^[A-Za-z0-9-]{1,39}$`, `gistId` `^[0-9a-f]{20,40}$`.
  These two hosts, the pool and that one Gist file, are the only things the Worker ever fetches.
- `QueuedPublish.toGist({..., gistId})` updates an existing Gist in place.
- Studio hashes: `#b=<state>` and `#g=<user>/<gistId>` open that build for editing.

## Where the data comes from
The repository is public, so it holds no IMDb ratings or text: IMDb does not allow republishing them. Ids, names, years and credits are facts,
descriptions are written for this project or come from TMDB, posters are links. `imdbRating` is the field name Stremio defines; here it holds the
TMDB score and is absent until the owner adds `TMDB_API_KEY`. The studio calls it "Rating", credits TMDB, and when no title has a rating it explains the filter instead of showing empty rows.

## Fixed addon ids and tips
Builds at a fixed address use `manifest(state, addon, { id: QueuedEngine.fixedId(addon, 'g' + gistId) })` (Worker `/g`) or `'p' + owner/repo/dir` (Publish to GitHub), so edits do not look like a new addon.
Tip links live in `catalogs_index.json > addon.support`: `{ "kofi": "", "githubSponsors": "" }` (names, not addresses). Empty means hidden. They never unlock anything.

`tmdb_texts.json` holds hashes of descriptions that came from TMDB, so later runs can refresh those and never touch text a person wrote. Keep it committed.
