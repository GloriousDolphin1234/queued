#!/usr/bin/env python3
"""Keeps the static catalog pool fresh. Python 3.11+, standard library only.

  python3 update_catalogs.py             refresh sourced rows and heal every title
  python3 update_catalogs.py --offline   no network: tidy, dedupe, rebuild generated files, validate
  python3 update_catalogs.py --check     change nothing, exit 1 when a file breaks the contract
  python3 update_catalogs.py --only ID   refresh one row

Where things come from (docs/CONTRACT.md has the file formats):
  Cinemeta, no key    popular lists, ids, years, genres, cast, directors, trailers.
                      Its ratings and descriptions are IMDb's, so they are never copied.
  TMDB_API_KEY        ratings (only with 50 votes or more), and a description for titles
                      nobody has written one for. Also rows whose source is "tmdb".
                      It also fills titles/, the pool that rows with a rule choose from (title_pool.py).
  MDBLIST_API_KEY     rows whose source is "mdblist".
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import sys
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import title_pool

ROOT = Path(os.environ.get("QUEUED_ROOT") or Path(__file__).resolve().parent)
CINEMETA = os.environ.get("QUEUED_CINEMETA_URL", "https://v3-cinemeta.strem.io").rstrip("/")
TMDB = os.environ.get("QUEUED_TMDB_URL", "https://api.themoviedb.org/3").rstrip("/")
MDBLIST = os.environ.get("QUEUED_MDBLIST_URL", "https://api.mdblist.com").rstrip("/")
METAHUB = "https://images.metahub.space"
IMAGES = os.environ.get("QUEUED_IMAGES_URL", METAHUB).rstrip("/")
BACKOFF = float(os.environ.get("QUEUED_BACKOFF", "1.5"))

WORKERS, TRIES, TIMEOUT = 6, 3, 20
GIVE_UP_AFTER = 12  # failures in a row before a host is left alone for the rest of the run
DEFAULT_LIMIT, MAX_ENTRIES, MIN_VOTES = 24, 90, 50
TYPES = ("movie", "series")
TT = re.compile(r"tt\d{7,10}")
SLUG = re.compile(r"[a-z0-9-]+")
KEYS = ("id", "type", "name", "poster", "background", "releaseInfo", "genres", "imdbRating", "cast", "director", "description", "trailers")
# The sentence facts_sentence() builds. Anything else was written by a person or comes from TMDB.
GENERATED = re.compile(r"\d{4} (film|series)( directed by .+?)?(,? with .+?)?\.")
CREDITS = {"ratings": "TMDB", "notice": "This product uses the TMDB API but is not endorsed or certified by TMDB."}


def log(text: str) -> None:
    print(text, flush=True)


# ---------------------------------------------------------------- network

class SourceError(Exception):
    """A source could not answer: refused, timed out, broken body, server error."""


class Missing(Exception):
    """The source answered, and it does not have the thing (404)."""


class Skipped(Exception):
    """The source needs a key that is not set."""


class Net:
    """Small polite JSON client. Never puts a URL in a message, because URLs can hold keys."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.bad: dict[str, int] = {}

    def _open(self, url: str, method: str) -> bytes:
        host = urllib.parse.urlsplit(url).netloc
        why = ""
        for attempt in range(TRIES):
            if self.bad.get(host, 0) >= GIVE_UP_AFTER:
                raise SourceError(f"{host} stopped answering")
            if attempt:
                time.sleep(BACKOFF * 2 ** (attempt - 1))
            try:
                request = urllib.request.Request(url, method=method, headers={"User-Agent": "queued-catalog-updater", "Accept": "application/json, */*"})
                with urllib.request.urlopen(request, timeout=TIMEOUT) as reply:
                    body = reply.read()
                self._mark(host, ok=True)
                return body
            except urllib.error.HTTPError as err:
                if err.code in (404, 410):
                    self._mark(host, ok=True)
                    raise Missing(host) from None
                why = f"HTTP {err.code}"
                if err.code in (400, 401, 403):
                    break
            except (OSError, ValueError) as err:  # URLError, timeouts and TLS errors are OSErrors
                why = str(getattr(err, "reason", "") or type(err).__name__)
            except Exception as err:  # http.client errors such as a cut-off body
                why = type(err).__name__
        self._mark(host, ok=False)
        raise SourceError(f"{host} failed ({why})")

    def _mark(self, host: str, ok: bool) -> None:
        with self.lock:
            self.bad[host] = 0 if ok else self.bad.get(host, 0) + 1

    def json(self, url: str) -> dict | list:
        host = urllib.parse.urlsplit(url).netloc
        try:
            body = json.loads(self._open(url, "GET"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise SourceError(f"{host} sent something that is not JSON") from None
        if not isinstance(body, (dict, list)):
            raise SourceError(f"{host} sent an unexpected answer")
        return body

    def object(self, url: str) -> dict:
        body = self.json(url)
        if not isinstance(body, dict):
            raise SourceError(f"{urllib.parse.urlsplit(url).netloc} sent an unexpected answer")
        return body

    def image_missing(self, url: str) -> bool:
        """True only when the image host clearly says 404. Any doubt counts as present."""
        try:
            self._open(url, "HEAD")
        except Missing:
            return True
        except SourceError:
            pass
        return False


# ---------------------------------------------------------------- fields

def text(value) -> str:
    value = re.sub(r"\s+", " ", html.unescape(str(value))).strip() if isinstance(value, (str, int, float)) else ""
    return "" if value.upper() == "N/A" else value


def names(value, limit: int) -> list[str]:
    if isinstance(value, str):
        value = value.split(",")
    out: list[str] = []
    for item in value if isinstance(value, list) else []:
        item = text(item)
        if item and item not in out:
            out.append(item)
    return out[:limit]


def rating(value) -> str:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return ""
    return f"{number:.1f}" if 0 < number <= 10 else ""


def year_of(value) -> int:
    found = re.search(r"\d{4}", str(value or ""))
    return int(found[0]) if found else 0


def key_name(value: str) -> str:
    plain = unicodedata.normalize("NFKD", value.lower().replace("&", "and"))
    return "".join(c for c in plain if c.isalnum())


def poster_for(tt: str) -> str:
    return f"{METAHUB}/poster/medium/{tt}/img"


def background_for(tt: str) -> str:
    return f"{METAHUB}/background/medium/{tt}/img"


def https(value) -> str:
    value = text(value)
    value = "https://" + value[7:] if value.startswith("http://") else value
    return value if value.startswith("https://") else ""


def facts_sentence(meta: dict) -> str:
    """A plain description for a title nobody has written about yet, made only of facts we already list."""
    out = f"{year_of(meta['releaseInfo'])} {'film' if meta['type'] == 'movie' else 'series'}"
    director = meta["director"][:2] if meta["type"] == "movie" else []
    if director:
        out += f" directed by {' and '.join(director)}"
    if meta["cast"]:
        out += f"{',' if director else ''} with {' and '.join(meta['cast'][:2])}"
    return out + "."


def written(meta: dict) -> bool:
    """True when the description is more than the generated sentence."""
    return bool(meta["description"]) and not GENERATED.fullmatch(meta["description"])


def normalise(raw: dict) -> dict:
    """Any near-miss title in the exact shape and key order of the contract."""
    tt = text(raw.get("id") or raw.get("imdb_id"))
    meta = {
        "id": tt,
        "type": text(raw.get("type")),
        "name": text(raw.get("name")),
        "poster": https(raw.get("poster")) or poster_for(tt),
        "background": https(raw.get("background")) or background_for(tt),
        "releaseInfo": re.sub(r"(?<=\d{4})\s*[-–—]\s*", "–", text(raw.get("releaseInfo") or raw.get("year") or "")),
        "genres": names(raw.get("genres") or raw.get("genre"), 5),
        "imdbRating": rating(raw.get("imdbRating")),
        "cast": names(raw.get("cast"), 5),
        "director": names(raw.get("director"), 3),
        "description": text(raw.get("description")),
    }
    if not meta["imdbRating"]:
        del meta["imdbRating"]
    if not written(meta) and year_of(meta["releaseInfo"]) and meta["type"] in TYPES:
        meta["description"] = facts_sentence(meta)
    videos = [t["source"] for t in raw.get("trailers") or [] if isinstance(t, dict)
              and re.fullmatch(r"[\w-]{11}", str(t.get("source") or "")) and t.get("type", "Trailer") == "Trailer"] if isinstance(raw.get("trailers"), list) else []
    if videos:
        meta["trailers"] = [{"source": videos[0], "type": "Trailer"}]
    return meta


def without_imdb(raw: dict) -> dict:
    """Cinemeta passes on IMDb's rating and plot. IMDb does not allow republishing them, so they stop here."""
    return {k: v for k, v in raw.items() if k not in ("imdbRating", "description")}


def heal(old: dict, fresh_raw: dict) -> dict:
    """Fresh facts win, an empty answer never erases what we have, and the title keeps its name and description."""
    fresh, new = normalise(without_imdb(fresh_raw)), dict(old)
    for key in ("releaseInfo", "genres"):
        if fresh[key]:
            new[key] = fresh[key]
    # Cinemeta often gives a film's later release abroad (Spirited Away as 2003). Only a film from this year or
    # later, whose date can still move, takes a new year.
    if old["type"] == "movie" and 0 < year_of(old["releaseInfo"]) < time.gmtime().tm_year:
        new["releaseInfo"] = old["releaseInfo"]
    for key in ("cast", "director"):  # Cinemeta lists the first few names; keep a longer list that has them all
        if fresh[key] and not set(fresh[key]) <= set(old[key]):
            new[key] = fresh[key]
    new["name"] = old["name"] or fresh["name"]
    offered = [t.get("source") for t in fresh_raw.get("trailers") or [] if isinstance(t, dict)]
    if "trailers" in fresh and (old.get("trailers") or [{}])[0].get("source") not in offered:
        new["trailers"] = fresh["trailers"]
    return normalise(new)


def mark(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()[:12]


def apply_tmdb(meta: dict, found: dict | None, texts: dict[str, str]) -> dict:
    """found is TMDB's record, {} when TMDB does not know the title, None when it did not answer."""
    if found is None:
        return meta
    new = {k: v for k, v in meta.items() if k != "imdbRating"}
    if int(found.get("vote_count") or 0) >= MIN_VOTES and rating(found.get("vote_average")):
        new["imdbRating"] = rating(found["vote_average"])
    overview = text(found.get("overview"))
    ours = written(meta) and texts.get(meta["id"]) != mark(meta["description"])  # a person wrote or edited it
    if overview and not ours:
        new["description"] = overview
        texts[meta["id"]] = mark(normalise(new)["description"])
    return normalise(new)


# ---------------------------------------------------------------- rules (same as validateMetas(strict) in assets/engine.js)

def meta_problems(meta, kind: str | None = None) -> list[str]:
    if not isinstance(meta, dict):
        return ["is not an object"]
    out = []
    if not TT.fullmatch(str(meta.get("id", ""))):
        out.append("id must be an IMDb tt id")
    if meta.get("type") not in TYPES or (kind and meta.get("type") != kind):
        out.append(f"type must be {kind or 'movie or series'}")
    for key in ("name", "background", "releaseInfo", "description"):
        if not isinstance(meta.get(key), str) or not meta[key]:
            out.append(f"{key} is missing")
    if not str(meta.get("poster", "")).startswith("https://"):
        out.append("poster must be an https address")
    if "imdbRating" in meta and (not isinstance(meta["imdbRating"], str) or not rating(meta["imdbRating"])):
        out.append("imdbRating must be text such as 8.1, or left out")
    for key in ("genres", "cast", "director"):
        if not isinstance(meta.get(key), list) or not all(isinstance(x, str) and x for x in meta[key]):
            out.append(f"{key} must be a list of names")
    for extra in sorted(set(meta) - set(KEYS)):
        out.append(f"unknown field {extra}")
    return out


def index_problems(index) -> list[str]:
    if not isinstance(index, dict) or not isinstance(index.get("addon"), dict) or not all(
            isinstance(index.get(k), list) and all(isinstance(x, dict) for x in index[k]) for k in ("catalogs", "categories")):
        return ["catalogs_index.json needs an addon object and lists named categories and catalogs"]
    out, seen, addon = [], set(), index["addon"]
    for key in ("id", "name", "version", "description"):
        if not text(addon.get(key)):
            out.append(f"catalogs_index.json: addon.{key} is missing")
    if not re.fullmatch(r"\d+\.\d+\.\d+", str(addon.get("version"))):
        out.append("catalogs_index.json: addon.version must look like 1.0.0")
    categories = {str(c.get("id")) for c in index["categories"]}
    out += [f"no category may be called {name}" for name in sorted(categories & set(TYPES))]
    for row in index["catalogs"]:
        rid = str(row.get("id"))
        if not SLUG.fullmatch(rid):
            out.append(f"{rid}: ids use a-z, 0-9 and dashes")
        if rid in seen:
            out.append(f"{rid}: listed twice")
        seen.add(rid)
        if row.get("type") not in TYPES:
            out.append(f"{rid}: type must be movie or series")
        if str(row.get("category")) not in categories or not SLUG.fullmatch(str(row.get("category"))):
            out.append(f"{rid}: unknown category {row.get('category')}")
        if row.get("path") != f"catalog/{row.get('category')}/{rid}.json":
            out.append(f"{rid}: path must be catalog/<category>/<id>.json")
        out += [f"{rid}: {key} is missing" for key in ("name", "description") if not text(row.get(key))]
        if not isinstance(row.get("default"), bool):
            out.append(f"{rid}: default must be true or false")
        source = row.get("source")
        if source is not None and (not isinstance(source, dict) or source.get("kind") not in SOURCES):
            out.append(f"{rid}: source must be null or use rule, cinemeta, tmdb or mdblist")
        elif source and source["kind"] == "rule" and (not title_pool.RULE.fullmatch(str(source.get("rule"))) or title_pool.read_rule(source["rule"])["kind"] != str(row.get("type"))):
            out.append(f"{rid}: the rule must look like ~{row.get('type')}.g-comedy.y-1990-1999")
    placed = set()
    for group in [{"name": "loose", "rows": index.get("loose") or []}, *(index.get("tiles") or [])]:
        if not isinstance(group, dict) or not text(group.get("name")) or not isinstance(group.get("rows"), list) or group.get("shape", "wide") not in ("wide", "poster", "square"):
            out.append("tiles: each group needs a name, a list of rows, and a shape of wide, poster or square")
            continue
        out += [f"tiles: {group['name']} names {i}, which is not in the index" for i in group["rows"] if i not in seen]
        if group["name"] != "loose":
            out += [f"tiles: {i} is in two groups" for i in group["rows"] if i in placed]
            placed.update(group["rows"])
    return out


def row_problems(row: dict, metas) -> list[str]:
    if not isinstance(metas, list):
        return [f"{row['id']}: metas must be a list"]
    if not metas:
        return [f"{row['id']}: the row is empty"]
    out, seen = [], set()
    for meta in metas:
        label = f"{row['id']}: {(meta.get('name') or meta.get('id')) if isinstance(meta, dict) else meta}"
        out += [f"{label}: {p}" for p in meta_problems(meta, row["type"])]
        tt = str(meta.get("id")) if isinstance(meta, dict) else ""
        if tt in seen:
            out.append(f"{label}: listed twice")
        seen.add(tt)
    return out


# ---------------------------------------------------------------- files

def dump(data) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def load(path: Path, default=None):
    try:
        return json.loads(path.read_text("utf-8"))
    except FileNotFoundError:
        if default is not None:
            return default
        raise SystemExit(f"ERROR: {path.relative_to(ROOT)} is missing.")
    except (json.JSONDecodeError, UnicodeDecodeError) as err:
        raise SystemExit(f"ERROR: {path.relative_to(ROOT)} is not valid JSON: {err}")


def write(path: Path, content: str) -> bool:
    """Atomic, and does nothing when the file already says exactly this."""
    if path.exists() and path.read_text("utf-8") == content:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.tmp")
    temp.write_text(content, "utf-8")
    os.replace(temp, path)
    return True


def build_manifest(index: dict) -> dict:
    """Same shape as manifest() in assets/engine.js, for the rows marked default."""
    addon, rows = index["addon"], [r for r in index["catalogs"] if r["default"]]
    logo = {"logo": addon["logo"]} if str(addon.get("logo", "")).startswith("https:") else {}
    return {
        "id": addon["id"], "version": addon["version"], "name": addon["name"], "description": addon["description"], **logo,
        "resources": ["catalog"], "types": list(dict.fromkeys(r["type"] for r in rows)), "idPrefixes": ["tt"],
        "catalogs": [{"type": r["type"], "id": r["id"], "name": r["name"]} for r in rows],
        "behaviorHints": {"configurable": True, "configurationRequired": False},
    }


def mirrors(index: dict, pool: dict[str, list]) -> dict[Path, str]:
    """Every generated file: the addresses apps ask for, copied from the rows."""
    rows = {ROOT / "catalog" / r["type"] / f"{r['id']}.json": dump({"metas": pool[r["id"]]}) for r in index["catalogs"] if r["default"]}
    return {**rows, **tiles_files(index, pool)}


def stale_mirrors(wanted) -> list[Path]:
    return sorted([p for t in TYPES for p in (ROOT / "catalog" / t).glob("*.json") if p not in wanted]
                  + [p for p in (ROOT / "tiles").rglob("*.json") if p not in wanted])


def tiles_id(name: str) -> str:
    """tilesId() in assets/engine.js: a readable stem and a 32-bit FNV-1a hash of the name."""
    plain = "".join(c for c in unicodedata.normalize("NFKD", name.lower()) if not "\u0300" <= c <= "\u036f")
    stem = re.sub(r"[^a-z0-9]+", "-", plain).lstrip("-")[:48].rstrip("-") or "row"
    value, raw, digits = 2166136261, name.encode("utf-16-le"), ""
    for i in range(0, len(raw), 2):
        value = ((value ^ int.from_bytes(raw[i:i + 2], "little")) * 16777619) & 0xFFFFFFFF
    while value or not digits:
        value, rest = divmod(value, 36)
        digits = "0123456789abcdefghijklmnopqrstuvwxyz"[rest] + digits
    return f"tiles-{stem}-{digits}"


def tiles_files(index: dict, pool: dict[str, list]) -> dict[Path, str]:
    """The site's own build for AIOStreams' app and Jellyfin apps, as tilesFiles() in assets/engine.js makes it."""
    groups, rows, out = index.get("tiles") or [], {r["id"]: r for r in index["catalogs"]}, {}
    if not groups:
        return out
    base, folder, site = build_manifest(index), ROOT / "tiles", str(index["addon"].get("site", "")).rstrip("/")
    catalogs = [{"type": rows[i]["type"], "id": i, "name": rows[i]["name"]} for i in index.get("loose") or []]
    for c in catalogs:
        out[folder / "catalog" / c["type"] / f"{c['id']}.json"] = dump({"metas": pool[c["id"]]})
    for group in groups:
        shape = group.get("shape", "wide")
        tiles = [{"id": f"queued.{i}", "type": "movie", "name": rows[i]["name"],
                  **({"poster": f"{site}/covers/{shape}/{i}.jpg"} if site and rows[i].get("cover") else {}),
                  "posterShape": {"wide": "landscape"}.get(shape, shape), "collection": {}} for i in group["rows"]]
        catalogs.append({"type": "movie", "id": tiles_id(group["name"]), "name": group["name"]})
        out[folder / "catalog" / "movie" / f"{catalogs[-1]['id']}.json"] = dump({"metas": tiles})
        for i, tile in zip(group["rows"], tiles):
            out[folder / "meta" / "movie" / f"queued.{i}.json"] = dump({"meta": {**tile, "collection": {"items": pool[i]}}})
    out[folder / "manifest.json"] = dump({
        **base, "id": f"{base['id']}.tiles", "resources": ["catalog", {"name": "meta", "types": ["movie"], "idPrefixes": ["queued."]}],
        "types": list(dict.fromkeys([*(c["type"] for c in catalogs), "movie"])), "idPrefixes": ["tt", "queued."], "catalogs": catalogs})
    return out


# ---------------------------------------------------------------- lists

def api_key(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise Skipped(f"{name} is not set, so this source was skipped and the row keeps its titles")
    return value


def from_cinemeta(net: Net, row: dict, source: dict, limit: int) -> list:
    path = f"{CINEMETA}/catalog/{row['type']}/{urllib.parse.quote(source.get('catalog') or 'top', safe='')}"
    ids: list = []
    while len(ids) < limit * 2:  # more than needed, because unreleased titles are dropped later
        extra = [f"genre={urllib.parse.quote(source['genre'], safe='')}"] if source.get("genre") else []
        extra += [f"skip={len(ids)}"] if ids else []
        try:
            body = net.object(path + (f"/{'&'.join(extra)}" if extra else "") + ".json")
        except (Missing, SourceError):
            if ids:
                break
            raise
        page = [m.get("id") or m.get("imdb_id") for m in body.get("metas") or [] if isinstance(m, dict)]
        fresh = [i for i in page if i not in ids]
        if not fresh:
            break
        ids += fresh
    return ids


def from_tmdb(net: Net, row: dict, source: dict, limit: int) -> list:
    key, kind = api_key("TMDB_API_KEY"), "tv" if row["type"] == "series" else "movie"
    found: list = []
    for page in range(1, 6):
        query = urllib.parse.urlencode({**(source.get("params") or {}), "page": page, "api_key": key})
        body = net.object(f"{TMDB}/{str(source['path']).strip('/')}?{query}")
        found += [m["id"] for m in body.get("results") or [] if isinstance(m, dict) and m.get("media_type", kind) == kind and m.get("id")]
        if len(found) >= limit * 1.5 or page >= int(body.get("total_pages") or 1):
            break

    def resolve(number):
        try:
            return net.object(f"{TMDB}/{kind}/{int(number)}/external_ids?api_key={urllib.parse.quote(key)}").get("imdb_id")
        except (Missing, SourceError):
            return None
    with ThreadPoolExecutor(WORKERS) as pool:
        return list(pool.map(resolve, dict.fromkeys(found)))


def from_rule(net: Net, row: dict, source: dict, limit: int) -> list:
    """Titles from the pool that match the row's rule. The pool was refreshed just before, when there is a key."""
    pool = title_pool.load(ROOT)
    if not pool["updated"]:
        raise Skipped("the title pool is empty, so the row keeps its titles")
    return [f[0] for f in title_pool.choose(source["rule"], pool["tags"], pool[row["type"]], pool["updated"], limit * 2)]


def from_mdblist(net: Net, row: dict, source: dict, limit: int) -> list:
    query = urllib.parse.urlencode({"apikey": api_key("MDBLIST_API_KEY"), "limit": limit * 2})
    body = net.json(f"{MDBLIST}/lists/{urllib.parse.quote(str(source['list']).strip('/'))}/items?{query}")
    if isinstance(body, dict):
        body = body.get("shows" if row["type"] == "series" else "movies") or []
    want = ("show", "series", "tv") if row["type"] == "series" else ("movie",)
    return [m.get("imdb_id") or (m.get("ids") or {}).get("imdb") for m in body if isinstance(m, dict) and m.get("mediatype", want[0]) in want]


SOURCES = {"cinemeta": from_cinemeta, "tmdb": from_tmdb, "rule": from_rule, "mdblist": from_mdblist}


# ---------------------------------------------------------------- refresh

class Details:
    """What Cinemeta and TMDB say about each title, asked once and shared between rows."""

    def __init__(self, net: Net) -> None:
        self.net, self.lost_images = net, set()
        self.seen: dict[tuple[str, str], dict | str | None] = {}
        self.scores: dict[tuple[str, str], dict | None] = {}

    def load(self, wanted) -> None:
        todo = sorted(set(wanted) - self.seen.keys())
        with ThreadPoolExecutor(WORKERS) as pool:
            self.seen.update(zip(todo, pool.map(self._facts, todo)))

    def _facts(self, item) -> dict | str | None:
        kind, tt = item
        try:
            meta = self.net.object(f"{CINEMETA}/meta/{kind}/{tt}.json").get("meta")
        except Missing:
            return "missing"
        except SourceError:
            return None
        return {**meta, "id": tt, "type": kind} if isinstance(meta, dict) and meta.get("name") else "missing"

    def load_scores(self, wanted, key: str) -> None:
        todo = sorted(set(wanted))

        def ask(item):
            kind, tt = item
            try:
                body = self.net.object(f"{TMDB}/find/{tt}?external_source=imdb_id&api_key={urllib.parse.quote(key)}")
            except Missing:
                return {}
            except SourceError:
                return None
            results = body.get("tv_results" if kind == "series" else "movie_results") or []
            return results[0] if results and isinstance(results[0], dict) else {}
        with ThreadPoolExecutor(WORKERS) as pool:
            self.scores.update(zip(todo, pool.map(ask, todo)))

    def check_posters(self, posters) -> None:
        todo = sorted(posters)
        with ThreadPoolExecutor(WORKERS) as pool:
            self.lost_images = {p for p, lost in zip(todo, pool.map(self.net.image_missing, [p.replace(METAHUB, IMAGES, 1) for p in todo])) if lost}

    def find_again(self, meta: dict) -> str | None:
        """A new id for a title whose id died: same name, same type, year within one. Exactly one match or nothing."""
        try:
            body = self.net.object(f"{CINEMETA}/catalog/{meta['type']}/top/search={urllib.parse.quote(meta['name'], safe='')}.json")
        except (Missing, SourceError):
            return None
        hits = {str(m.get("id") or m.get("imdb_id")) for m in body.get("metas") or [] if isinstance(m, dict)
                and key_name(text(m.get("name"))) == key_name(meta["name"]) and abs(year_of(m.get("releaseInfo") or m.get("year")) - year_of(meta["releaseInfo"])) <= 1}
        hits = {h for h in hits if TT.fullmatch(h) and h != meta["id"]}
        return hits.pop() if len(hits) == 1 else None


def released(raw: dict) -> bool:
    today = datetime.now(timezone.utc).date().isoformat()
    day = str(raw.get("released") or "")[:10]
    return day <= today if re.fullmatch(r"\d{4}-\d\d-\d\d", day) else 0 < year_of(raw.get("releaseInfo") or raw.get("year")) <= int(today[:4])


def answers(net: Net, url: str) -> bool:
    try:
        net.json(url)
    except Missing:
        pass
    except SourceError as err:
        log(f"!! {err}")
        return False
    return True


def fresh_lists(net: Net, rows: list[dict], errors: list[str]) -> dict[str, list[str]]:
    lists = {}
    for row in rows:
        source = row.get("source")
        if not source:
            continue
        limit = int(source.get("limit") or DEFAULT_LIMIT)
        try:
            ids = [i for i in dict.fromkeys(SOURCES[source["kind"]](net, row, source, limit)) if TT.fullmatch(str(i or ""))]
            if not ids:
                raise SourceError("the list came back empty")
            lists[row["id"]] = ids[: limit * 2]
            log(f"   {row['id']}: {len(ids)} titles offered by {source['kind']}")
        except Skipped as why:
            log(f"-- {row['id']}: {why}")
        except (Missing, SourceError, KeyError, TypeError, AttributeError, ValueError) as err:
            why = "the list does not exist" if isinstance(err, Missing) else str(err) or type(err).__name__
            errors.append(f"{row['id']}: {source['kind']} gave no list ({why}); the old titles were kept")
    return lists


def refresh(rows: list[dict], pool: dict[str, list], texts: dict[str, str], errors: list[str], pool_too: bool = True) -> bool:
    """Updates pool in place. False when no source answered at all."""
    net = Net()
    details, key = Details(net), os.environ.get("TMDB_API_KEY", "").strip()
    cinemeta_up = answers(net, f"{CINEMETA}/catalog/movie/top.json")
    tmdb_up = bool(key) and answers(net, f"{TMDB}/configuration?api_key={urllib.parse.quote(key)}")
    if not key:
        log("-- TMDB_API_KEY is not set: ratings are not refreshed.")
    if not cinemeta_up and not tmdb_up:
        return False
    if tmdb_up and pool_too:
        title_pool.collect(ROOT, net, TMDB, key, datetime.now(timezone.utc).date(), log, errors, (Missing, SourceError))

    lists: dict[str, list[str]] = {}
    if cinemeta_up:  # a new title needs Cinemeta for its details, so there is no point in lists without it
        lists = fresh_lists(net, rows, errors)
        details.load({(r["type"], m["id"]) for r in rows for m in pool[r["id"]]} | {(r["type"], i) for r in rows for i in lists.get(r["id"], [])})
    else:
        errors.append("Cinemeta did not answer; lists and details were left as they were")

    # Dead ids: look for the same title under a new one.
    moved: dict[tuple[str, str], str | None] = {}
    for row in rows:
        for meta in pool[row["id"]]:
            item = (row["type"], meta["id"])
            if details.seen.get(item) == "missing" and item not in moved:
                moved[item] = details.find_again(meta)
                errors.append(f"{meta['name']}: {meta['id']} no longer exists, " + (f"replaced by {moved[item]}" if moved[item] else "and no single match was found; please check it"))
    details.load({(kind, new) for (kind, _), new in moved.items() if new})

    # Facts from Cinemeta, then the fresh list on top of the old titles.
    reported: set[str] = set()
    for row in rows:
        rid, kind, healed = row["id"], row["type"], []
        for meta in pool[rid]:
            new_id = moved.get((kind, meta["id"]))
            if new_id:
                meta = {**meta, "id": new_id, "poster": poster_for(new_id), "background": background_for(new_id)}
            fresh = details.seen.get((kind, meta["id"]))
            if isinstance(fresh, dict):
                same_name = key_name(text(fresh["name"])) == key_name(meta["name"])
                gap = abs(year_of(fresh.get("releaseInfo") or fresh.get("year")) - year_of(meta["releaseInfo"]))
                if same_name or gap <= 1 or not meta["name"]:
                    meta = heal(meta, fresh)
                elif meta["id"] not in reported:
                    reported.add(meta["id"])
                    errors.append(f"{meta['name']} ({meta['releaseInfo']}): {meta['id']} belongs to {text(fresh['name'])} ({text(fresh.get('releaseInfo'))}); please check it")
            healed.append(meta)
        if rid in lists:
            known, first = {m["id"]: m for m in healed}, []
            for tt in lists[rid]:
                fresh = details.seen.get((kind, tt))
                meta = known.get(tt)
                if not meta and isinstance(fresh, dict) and released(fresh):
                    meta = normalise({**without_imdb(fresh), "poster": poster_for(tt), "background": background_for(tt)})
                if meta and not meta_problems(meta, kind):
                    first.append(meta)
            if not first:
                errors.append(f"{rid}: none of the offered titles could be used; the old titles were kept")
            taken = {m["id"] for m in first}
            healed = (first + [m for m in healed if m["id"] not in taken])[: int(row["source"].get("limit") or DEFAULT_LIMIT)]
        pool[rid] = healed

    # A title that already has a written description in one row uses it in every row.
    texts_by_id = {m["id"]: m["description"] for r in rows for m in pool[r["id"]] if written(m)}
    for row in rows:
        for meta in pool[row["id"]]:
            if not written(meta) and meta["id"] in texts_by_id:
                meta["description"] = texts_by_id[meta["id"]]

    titles = lambda: {(r["type"], m["id"]) for r in rows for m in pool[r["id"]]}
    if tmdb_up:
        details.load_scores(titles(), key)
        for row in rows:
            pool[row["id"]] = [apply_tmdb(m, details.scores.get((row["type"], m["id"])), texts) for m in pool[row["id"]]]
        silent = sum(details.scores.get(t) is None for t in titles())
        if silent:
            errors.append(f"{silent} titles kept their old rating because TMDB did not answer")

    # Posters that are really gone.
    details.check_posters({m["poster"] for r in rows for m in pool[r["id"]] if m["poster"] == poster_for(m["id"])})
    for row in rows:
        for meta in pool[row["id"]]:
            if meta["poster"] in details.lost_images:
                fresh, score = details.seen.get((row["type"], meta["id"])), details.scores.get((row["type"], meta["id"])) or {}
                other = https(fresh.get("poster")) if isinstance(fresh, dict) else ""
                if "images.metahub.space" in other:
                    other = ""
                if not other and re.fullmatch(r"/[\w.-]+", str(score.get("poster_path") or "")):
                    other = f"https://image.tmdb.org/t/p/w500{score['poster_path']}"
                if other:
                    meta["poster"] = other
                elif meta["id"] not in reported:
                    reported.add(meta["id"])
                    errors.append(f"{meta['name']}: no poster found for {meta['id']}")

    unanswered = sum(details.seen.get(t) is None for t in titles()) if cinemeta_up else 0
    if unanswered:
        errors.append(f"{unanswered} titles could not be checked because Cinemeta did not answer; they were left as they were")
    return True


# ---------------------------------------------------------------- commands

def report(problems: list[str]) -> int:
    for problem in problems:
        log(f"ERROR: {problem}")
    return 1 if problems else 0


def check() -> int:
    index = load(ROOT / "catalogs_index.json")
    problems = index_problems(index)
    if problems:
        return report(problems)
    pool = {}
    for row in index["catalogs"]:
        data = load(ROOT / row["path"])
        metas = pool[row["id"]] = data.get("metas") if isinstance(data, dict) else None
        problems += row_problems(row, metas)
        if isinstance(metas, list) and row.get("count") != len(metas):
            problems.append(f"{row['id']}: count says {row.get('count')}, the file has {len(metas)}")
    wanted = mirrors(index, pool)
    problems += [f"{path.relative_to(ROOT)} is out of date; run update_catalogs.py --offline" for path, content in wanted.items()
                 if not path.exists() or path.read_text("utf-8") != content]
    problems += [f"{path.relative_to(ROOT)} belongs to no default row" for path in stale_mirrors(wanted)]
    if load(ROOT / "manifest.json") != build_manifest(index):
        problems.append("manifest.json is out of date; run update_catalogs.py --offline")
    entries = load(ROOT / "changelog.json")
    if not isinstance(entries, dict) or not isinstance(entries.get("entries"), list) or len(entries["entries"]) > MAX_ENTRIES:
        problems.append(f"changelog.json needs a list named entries with at most {MAX_ENTRIES} items")
    if (index.get("credits") or {}).get("notice") != CREDITS["notice"]:
        problems.append("catalogs_index.json: credits.notice must carry TMDB's notice")
    known = {ROOT / r["path"] for r in index["catalogs"]} | set(wanted)
    for path in sorted((ROOT / "catalog").rglob("*.json")):
        if path not in known and path.parent.name not in TYPES:
            log(f"note: {path.relative_to(ROOT)} is not in the index")
    if not problems:
        log(f"OK: {len(index['catalogs'])} rows, {sum(r['count'] for r in index['catalogs'])} titles, no problems.")
    return report(problems)


def unique_titles(metas: list[dict]) -> list[dict]:
    kept: dict[str, dict] = {}
    for meta in metas:
        kept.setdefault(meta["id"], meta)
    return list(kept.values())


def update(offline: bool, only: str | None) -> int:
    index = load(ROOT / "catalogs_index.json")
    problems = index_problems(index)
    if problems:
        return report(problems)
    rows = [r for r in index["catalogs"] if not only or r["id"] == only]
    if not rows:
        return report([f"no row is called {only}" if only else "the index has no rows"])

    before: dict[str, list] = {}
    for row in index["catalogs"]:
        data = load(ROOT / row["path"])
        if not isinstance(data, dict) or not isinstance(data.get("metas"), list) or not all(isinstance(m, dict) for m in data["metas"]):
            return report([f"{row['path']} must be an object with a list named metas"])
        before[row["id"]] = data["metas"]
    pool = {rid: [normalise(m) for m in metas] for rid, metas in before.items()}
    texts: dict[str, str] = dict(load(ROOT / "tmdb_texts.json", {}))  # descriptions that came from TMDB, so later runs may refresh them
    errors: list[str] = []

    if not offline and not refresh(rows, pool, texts, errors, not only):
        log("!!")
        log("!! NO NETWORK SOURCE IS REACHABLE. Nothing was changed. The site keeps serving the last good files.")
        log("!!")
        return 0

    duplicates = 0
    for row in index["catalogs"]:
        rid = row["id"]
        kept, old = unique_titles(pool[rid]), unique_titles([normalise(m) for m in before[rid]])
        duplicates += len(before[rid]) - len(old) + (len(pool[rid]) - len(kept) if len(before[rid]) == len(old) else 0)
        limit = int((row.get("source") or {}).get("limit") or DEFAULT_LIMIT) if row.get("source") else 0
        if len(kept) * 2 < len(old) and len(kept) != limit:  # a smaller limit chosen by the owner is fine
            errors.append(f"{rid}: would have shrunk from {len(old)} to {len(kept)} titles; the old titles were kept")
            kept = old
        pool[rid] = kept

    problems = [p for row in index["catalogs"] for p in row_problems(row, pool[row["id"]])]
    if problems:
        report(problems)
        log("Nothing was written.")
        return 1

    changes, healed_ids = [], set()
    for row in index["catalogs"]:
        old, new = {m.get("id"): m for m in reversed(before[row["id"]])}, {m["id"]: m for m in pool[row["id"]]}
        added = [m["name"] for i, m in new.items() if i not in old]
        removed = [text(m.get("name")) for m in unique_titles([{"id": "", **m} for m in before[row["id"]]]) if m["id"] not in new]
        healed = [i for i, m in new.items() if i in old and old[i] != m]
        healed_ids.update(healed)
        if added or removed or healed:
            changes.append({"id": row["id"], "added": added, "removed": removed, "healed": len(healed)})
        row["count"] = len(new)

    manifest_path, now = ROOT / "manifest.json", datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    if manifest_path.exists():
        listed = {(c.get("type"), c.get("id")) for c in load(manifest_path).get("catalogs", [])}
        if listed != {(r["type"], r["id"]) for r in index["catalogs"] if r["default"]}:
            major, minor, patch = index["addon"]["version"].split(".")
            index["addon"]["version"] = f"{major}.{minor}.{int(patch) + 1}"
    owner, _, repo = os.environ.get("GITHUB_REPOSITORY", "").partition("/")
    if repo:  # so a copy of this project points at its own pictures. addon.site wins once it names a custom domain.
        site = f"https://{owner.lower()}.github.io" + ("" if repo.lower() == f"{owner.lower()}.github.io" else f"/{repo}")
        if ".github.io" in str(index["addon"].get("site", ".github.io")):
            index["addon"]["site"] = site
    index["credits"] = {**(index.get("credits") or {}), **CREDITS}

    dirty = [write(ROOT / r["path"], dump({"metas": pool[r["id"]]})) for r in index["catalogs"]]
    wanted = mirrors(index, pool)
    dirty += [write(path, content) for path, content in wanted.items()]
    for path in stale_mirrors(wanted):
        path.unlink()
        dirty.append(True)
    dirty.append(write(manifest_path, dump(build_manifest(index))))
    in_use = {m["id"] for metas in pool.values() for m in metas}
    write(ROOT / "tmdb_texts.json", dump({i: h for i, h in sorted(texts.items()) if i in in_use}))
    if any(dirty) or index != load(ROOT / "catalogs_index.json"):
        index["updated"] = now
    write(ROOT / "catalogs_index.json", dump(index))

    changelog = load(ROOT / "changelog.json", {"entries": []})
    if changes or duplicates:
        changelog["entries"] = [{
            "date": now, "added": sum(len(c["added"]) for c in changes), "removed": sum(len(c["removed"]) for c in changes),
            "healed": len(healed_ids), "duplicatesRemoved": duplicates, "rows": changes, "errors": errors,
        }, *changelog.get("entries", [])][:MAX_ENTRIES]
    write(ROOT / "changelog.json", dump(changelog))

    for error in errors:
        log(f"warning: {error}")
    if changes or duplicates or any(dirty):
        log(f"Done: {sum(len(c['added']) for c in changes)} added, {sum(len(c['removed']) for c in changes)} removed, "
            f"{len(healed_ids)} healed, {duplicates} duplicates removed, {len(errors)} warnings.")
    else:
        log("Done: nothing changed.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Refresh, heal and validate the Queued catalog pool.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--offline", action="store_true", help="use no network: tidy, dedupe, rebuild generated files, validate")
    mode.add_argument("--check", action="store_true", help="change nothing, exit 1 when something is wrong")
    parser.add_argument("--only", metavar="ID", help="refresh one row")
    args = parser.parse_args()
    return check() if args.check else update(args.offline, args.only)


if __name__ == "__main__":
    sys.exit(main())
