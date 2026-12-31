"""Runs update_catalogs.py against a small fake Cinemeta/TMDB. python3 -m unittest discover -s tests"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import title_pool  # noqa: E402

SCRIPT = Path(__file__).resolve().parent.parent / "update_catalogs.py"
OLD, MID, DEAD, REBORN, NEW, FUTURE = "tt0000001", "tt0000002", "tt0000003", "tt0000033", "tt0000004", "tt0000005"


def title(tt, name, year="2000", kind="movie", **more):
    return {"id": tt, "type": kind, "name": name, "poster": f"https://images.metahub.space/poster/medium/{tt}/img",
            "background": f"https://images.metahub.space/background/medium/{tt}/img", "releaseInfo": year, "genres": ["Drama"],
            "cast": ["A One", "B Two"], "director": ["D Rector"], "description": f"Our own words about {name}.", **more}


def upstream(tt, name, year="2000", **more):
    return {"id": tt, "type": "movie", "name": name, "releaseInfo": year, "released": f"{year[:4]}-01-01T00:00:00.000Z", "genres": ["Drama", "Crime"],
            "cast": ["A One"], "director": "D Rector", "imdbRating": "9.9", "description": "IMDB PLOT", **more}


class Fake(BaseHTTPRequestHandler):
    world: dict = {}

    def log_message(self, *args):
        pass

    def send(self, code, body=None):
        self.send_response(code)
        self.end_headers()
        if self.command == "GET":
            self.wfile.write(body if isinstance(body, bytes) else json.dumps(body or {}).encode())

    def do_HEAD(self):
        self.send(404 if any(tt in self.path for tt in self.world.get("no_poster", [])) else 200)

    def do_GET(self):
        w, url = self.world, urlsplit(self.path)
        path, query = unquote(url.path), parse_qs(url.query)
        w.setdefault("hits", []).append(path)
        if path.startswith("/tmdb/"):
            if query.get("api_key") != ["KEY"]:
                return self.send(401)
            if path == "/tmdb/configuration":
                return self.send(200, {"images": {}})
            if path.startswith("/tmdb/find/"):
                found = w.get("tmdb", {}).get(path.split("/")[-1])
                return self.send(200, {"movie_results": [found] if found else [], "tv_results": []})
            if path.startswith("/tmdb/discover/") and "pool" in w:
                tv = path.endswith("tv")
                rows = [{"id": n, "title": m["title"], "name": m["title"], "release_date": m["day"], "first_air_date": m["day"], "vote_average": m["rating"], "vote_count": m["votes"], "popularity": m["pop"]} for n, m in w["pool"].items() if m.get("tv", False) == tv]
                return self.send(200, {"results": rows if query.get("page") == ["1"] else [], "total_pages": 1})
            if path.startswith(("/tmdb/search/", "/tmdb/watch/", "/tmdb/trending/")) and "pool" in w:
                return self.send(200, {"results": []})
            if path.split("/")[2] in ("movie", "tv") and path.split("/")[-1].isdigit() and int(path.split("/")[-1]) in w.get("pool", {}):
                return self.send(200, w["pool"][int(path.split("/")[-1])]["detail"])
            if path == "/tmdb/trending/movie/week":
                return self.send(200, {"results": [{"id": 4}], "total_pages": 1})
            if path == "/tmdb/movie/4/external_ids":
                return self.send(200, {"imdb_id": NEW})
        if path.startswith("/catalog/movie/top/search="):
            return self.send(200, {"metas": w.get("search", [])})
        if path == "/catalog/movie/top.json":
            return self.send(200, {"metas": w.get("top", [])})
        if path.startswith("/catalog/"):
            return self.send(w.get("list_status", 404), w.get("list_body"))
        if path.startswith("/meta/"):
            tt = path.split("/")[-1][:-5]
            return self.send(200, {"meta": w["meta"][tt]}) if tt in w["meta"] else self.send(404)
        self.send(404)


class Updater(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}"
        Fake.world = {"meta": {OLD: upstream(OLD, "Old"), MID: upstream(MID, "Mid")}}

    def site(self, metas, source=None, **addon):
        row = {"id": "row", "name": "Row", "type": "movie", "category": "genres", "path": "catalog/genres/row.json", "count": 0, "description": "A row.", "default": True, "source": source}
        index = {"schema": 1, "addon": {"id": "io.test", "name": "Test", "version": "1.0.0", "description": "Test.", **addon}, "updated": "2026-01-01T00:00:00Z",
                 "categories": [{"id": "genres", "name": "Genres"}], "catalogs": [row]}
        (self.dir / "catalog/genres").mkdir(parents=True, exist_ok=True)
        self.put("catalogs_index.json", index)
        self.put("catalog/genres/row.json", {"metas": metas})

    def put(self, name, data):
        (self.dir / name).write_text(json.dumps(data), "utf-8")

    def get(self, name):
        return json.loads((self.dir / name).read_text("utf-8"))

    def metas(self):
        return {m["id"]: m for m in self.get("catalog/genres/row.json")["metas"]}

    def files(self):
        return {str(p.relative_to(self.dir)): p.read_bytes() for p in self.dir.rglob("*") if p.is_file()}

    def run_it(self, *args, code=0, **env):
        base = {k: v for k, v in os.environ.items() if k not in ("TMDB_API_KEY", "MDBLIST_API_KEY")}
        base.update({k: "127.0.0.1" for k in ("no_proxy", "NO_PROXY")})
        base.update(QUEUED_ROOT=str(self.dir), QUEUED_CINEMETA_URL=self.base, QUEUED_TMDB_URL=self.base + "/tmdb", QUEUED_MDBLIST_URL=self.base + "/mdb",
                    QUEUED_IMAGES_URL=self.base + "/img", QUEUED_BACKOFF="0", **env)
        done = subprocess.run([sys.executable, str(SCRIPT), *args], env=base, capture_output=True, text=True, timeout=60)
        self.assertEqual(done.returncode, code, done.stdout + done.stderr)
        self.assertNotIn("KEY", done.stdout + done.stderr.replace("TMDB_API_KEY", "")) if env.get("TMDB_API_KEY") else None
        return done.stdout

    def test_heals_facts_but_never_copies_imdb_text_or_rating(self):
        self.site([title(OLD, "Old")])
        self.run_it()
        meta = self.metas()[OLD]
        self.assertEqual(meta["genres"], ["Drama", "Crime"])
        self.assertEqual(meta["cast"], ["A One", "B Two"])  # the longer list stays
        self.assertEqual(meta["description"], "Our own words about Old.")
        self.assertNotIn("imdbRating", meta)
        self.assertNotIn(b"IMDB PLOT", b"".join(self.files().values()))
        self.assertEqual(self.get("changelog.json")["entries"][0]["healed"], 1)
        self.run_it("--check")

    def test_second_run_changes_nothing(self):
        self.site([title(OLD, "Old")], {"kind": "cinemeta", "type": "movie", "catalog": "top"})
        Fake.world["top"] = [{"id": MID}]
        Fake.world["tmdb"] = {OLD: {"vote_average": 7.26, "vote_count": 60, "overview": "x"}, MID: {"vote_average": 5, "vote_count": 60, "overview": "TMDB words."}}
        self.run_it(TMDB_API_KEY="KEY")
        first = self.files()
        self.assertIn("nothing changed", self.run_it(TMDB_API_KEY="KEY"))
        self.assertEqual(self.files(), first)
        self.assertIn("nothing changed", self.run_it("--offline"))
        self.assertEqual(self.files(), first)

    def test_new_title_gets_a_sentence_of_facts_and_future_titles_wait(self):
        self.site([title(OLD, "Old")], {"kind": "cinemeta", "type": "movie", "catalog": "top", "limit": 5})
        Fake.world["top"] = [{"id": NEW}, {"id": FUTURE}, {"id": "kitsu:1"}]
        Fake.world["meta"] |= {NEW: upstream(NEW, "New", "2024", cast=["A One", "B Two", "C"]), FUTURE: upstream(FUTURE, "Future", "2999")}
        self.run_it()
        self.assertEqual(list(self.metas()), [NEW, OLD])
        self.assertEqual(self.metas()[NEW]["description"], "2024 film directed by D Rector, with A One and B Two.")
        entry = self.get("changelog.json")["entries"][0]
        self.assertEqual((entry["added"], entry["rows"][0]["added"]), (1, ["New"]))

    def test_tmdb_rating_and_description_rules(self):
        few = title(MID, "Mid", imdbRating="8.8", description="")
        self.site([title(OLD, "Old"), few])
        Fake.world["tmdb"] = {OLD: {"vote_average": 7.26, "vote_count": 50, "overview": "TMDB on Old."}, MID: {"vote_average": 9, "vote_count": 49, "overview": "TMDB on Mid."}}
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual(self.metas()[OLD]["imdbRating"], "7.3")
        self.assertEqual(self.metas()[OLD]["description"], "Our own words about Old.")
        self.assertNotIn("imdbRating", self.metas()[MID])  # 49 votes are too few
        self.assertEqual(self.metas()[MID]["description"], "TMDB on Mid.")
        # TMDB's own text is refreshed, a text somebody edited is not.
        Fake.world["tmdb"][MID]["overview"] = "TMDB on Mid, revised."
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual(self.metas()[MID]["description"], "TMDB on Mid, revised.")
        data = self.get("catalog/genres/row.json")
        data["metas"][1]["description"] = "Edited by the owner."
        self.put("catalog/genres/row.json", data)
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual(self.metas()[MID]["description"], "Edited by the owner.")

    def test_tmdb_list(self):
        self.site([title(OLD, "Old")], {"kind": "tmdb", "path": "trending/movie/week", "params": {}})
        Fake.world["meta"][NEW] = upstream(NEW, "New")
        self.assertIn("TMDB_API_KEY is not set", self.run_it())
        self.assertEqual(list(self.metas()), [OLD])
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual(list(self.metas()), [NEW, OLD])

    def test_title_pool_and_a_row_with_a_rule(self):
        def pooled(tt, name, genres, country, lang, tv=False, words=(), **more):
            kws = [{"name": k} for k in words]
            return {"title": name, "day": "1999-05-01", "rating": 7.6, "votes": 900, "pop": 30.0, "tv": tv, "detail": {"genres": [{"id": g} for g in genres], "original_language": lang, "origin_country": [country],
                    "keywords": {"results" if tv else "keywords": kws}, "credits": {"cast": [{"name": "Song Kang-ho", "order": 0}], "crew": []}, "external_ids": {"imdb_id": tt},
                    "watch/providers": {"results": {"US": {"flatrate": [{"provider_name": "Netflix Standard with Ads"}]}}}, **more}}
        self.site([title(OLD, "Old")], {"kind": "rule", "rule": "~movie.g-thriller.c-kr.y-1990-1999", "limit": 5})
        Fake.world["meta"].update({f"tt000010{n}": upstream(f"tt000010{n}", f"Pool {n}", "1999") for n in range(6)})
        Fake.world["pool"] = {**{n: pooled(f"tt000010{n}", f"Pool | {n}", [53], "KR", "ko", words=["heist"]) for n in range(1, 6)}, 9: pooled("tt0000109", "French", [53], "FR", "fr"),
                              10: pooled("tt0000110", "Blocked", [53], "KR", "ko", words=["softcore"]), 20: pooled("tt0000120", "Show", [16, 10765], "JP", "ja", tv=True, words=["horror"])}
        self.assertIn("the title pool is empty", self.run_it())
        self.assertEqual(list(self.metas()), [OLD])
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual(list(self.metas()), ["tt0000101", "tt0000102", "tt0000103", "tt0000104", "tt0000105"])
        head, movies, shows = self.get("titles/tags.json"), (self.dir / "titles/movie.txt").read_text("utf-8"), (self.dir / "titles/series.txt").read_text("utf-8")
        tags = {t[1]: t for t in head["tags"]}
        names = lambda line: {t[1] for t in head["tags"] if f";{t[0]};" in line}
        self.assertNotIn("tt0000110", movies)
        self.assertTrue(movies.startswith("tt0000101|Pool 1|19990501|76|900|49|1|;"), movies)
        self.assertEqual((title_pool.heat(30.0, 900, None), title_pool.heat(30.0, 900, 3), title_pool.heat(30.0, 900, 250)), (49, 397, 49))
        self.assertEqual(names(movies.splitlines()[0]), {"g-thriller", "c-kr", "s-netflix", "k-heist", "p-song-kang-ho"})
        self.assertLessEqual({"g-anime", "g-sci-fi", "g-fantasy", "g-horror", "l-en"} - {"l-en"}, names(shows))
        self.assertEqual(tags["p-song-kang-ho"][2:5], ["Song Kang-ho", 6, 1])
        self.run_it("--check")
        before = self.files()
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual({k: v for k, v in self.files().items() if k.startswith("titles")}, {k: v for k, v in before.items() if k.startswith("titles")})

    def test_failing_source_keeps_the_row(self):
        for status, body in ((500, None), (200, b"<html>"), (200, {"metas": []})):
            with self.subTest(status=status, body=body):
                self.site([title(OLD, "Old"), title(MID, "Mid")], {"kind": "cinemeta", "type": "movie", "catalog": "year", "genre": "2026"})
                Fake.world.update(list_status=status, list_body=body)
                self.assertIn("the old titles were kept", self.run_it())
                self.assertEqual(list(self.metas()), [OLD, MID])

    def test_dead_id_is_replaced_only_by_a_single_match(self):
        self.site([title(DEAD, "Lost Film"), title(OLD, "Old")])
        Fake.world["search"] = [{"id": REBORN, "name": "Lost film", "releaseInfo": "2001"}, {"id": MID, "name": "Lost Film 2", "releaseInfo": "2000"}]
        Fake.world["meta"][REBORN] = upstream(REBORN, "Lost Film", "2001")
        self.run_it()
        self.assertEqual(list(self.metas()), [REBORN, OLD])
        self.assertIn(REBORN, self.metas()[REBORN]["poster"])
        self.site([title(DEAD, "Lost Film")])
        Fake.world["search"].append({"id": MID, "name": "Lost Film", "releaseInfo": "1999"})
        self.assertIn("please check it", self.run_it())
        self.assertEqual(list(self.metas()), [DEAD])

    def test_wrong_id_is_reported_not_overwritten(self):
        self.site([title(OLD, "Something else", "1950")])
        self.assertIn("belongs to Old", self.run_it())
        self.assertEqual(self.metas()[OLD]["name"], "Something else")

    def test_duplicates_go(self):
        self.site([title(OLD, "Old"), title(MID, "Mid"), title(OLD, "Old")])
        self.run_it()
        self.assertEqual(list(self.metas()), [OLD, MID])
        self.assertEqual(self.get("changelog.json")["entries"][0]["duplicatesRemoved"], 1)
        self.assertEqual(self.get("catalogs_index.json")["catalogs"][0]["count"], 2)

    def test_missing_poster_falls_back_to_tmdb(self):
        self.site([title(OLD, "Old")])
        Fake.world.update(no_poster=[OLD], tmdb={OLD: {"poster_path": "/abc.jpg"}})
        self.assertIn("no poster found", self.run_it())
        self.run_it(TMDB_API_KEY="KEY")
        self.assertEqual(self.metas()[OLD]["poster"], "https://image.tmdb.org/t/p/w500/abc.jpg")

    def test_no_network_changes_nothing(self):
        self.site([title(OLD, "Old"), title(OLD, "Old")])
        before = self.files()
        self.server.shutdown()
        self.server.server_close()
        self.assertIn("NO NETWORK SOURCE IS REACHABLE", self.run_it())
        self.assertEqual(self.files(), before)

    def test_invalid_output_is_refused(self):
        self.site([title("nonsense", "Bad")])
        before = self.files()
        self.assertIn("Nothing was written", self.run_it("--offline", code=1))
        self.assertEqual(self.files(), before)
        self.run_it("--check", code=1)

    def test_owner_fields_survive_and_version_follows_default_rows(self):
        self.site([title(OLD, "Old")], support={"kofi": "me", "githubSponsors": ""}, extra=1)
        index = self.get("catalogs_index.json")
        index["credits"] = {"more": "kept"}
        self.put("catalogs_index.json", index)
        self.run_it("--offline")
        index = self.get("catalogs_index.json")
        self.assertEqual((index["addon"]["support"]["kofi"], index["addon"]["extra"], index["credits"]["more"], index["credits"]["ratings"]), ("me", 1, "kept", "TMDB"))
        self.assertEqual(index["addon"]["version"], "1.0.0")
        self.assertTrue(self.get("manifest.json")["behaviorHints"]["configurable"])
        self.assertTrue((self.dir / "catalog/movie/row.json").exists())
        index["catalogs"][0]["default"] = False
        self.put("catalogs_index.json", index)
        self.run_it("--offline")
        self.assertEqual(self.get("manifest.json")["version"], "1.0.1")
        self.assertFalse((self.dir / "catalog/movie/row.json").exists())
        self.run_it("--check")


if __name__ == "__main__":
    unittest.main()
