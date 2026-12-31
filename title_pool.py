"""The title pool: a few thousand well known titles with short facts, so a row can fill itself from a rule.

update_catalogs.py runs this once a day when TMDB_API_KEY is set. It writes three files:
  titles/tags.json   every tag a rule may use: [number, slug, label, movies, series, other words for it]
  titles/movie.txt   one title per line: id|name|yyyymmdd|rating x10|votes|popularity|TMDB number|;tag;tag;
  titles/series.txt  the same for series
A rule is one short text: ~movie.g-thriller.c-kr.y-1990-1999.o-top (docs/CONTRACT.md explains it).
assets/rules.js and worker/worker.js read the same files; tests/rules.test.mjs keeps the three equal.
Only facts are kept: no descriptions and no pictures. A title is asked about again every week.
"""
from __future__ import annotations

import json
import math
import re
import unicodedata
import urllib.parse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

KINDS = ("movie", "series")
CAP = {"movie": 8000, "series": 5500}
FORMAT = 2  # one more than the last time tags changed their meaning: every title is then asked again
PAGES_AT_ONCE = 14  # about 30 requests a second; TMDB asks to stay under 40
PEOPLE_MIN, PEOPLE_CAP = 5, 1000
RULE = re.compile(r"~(movie|series)(\.[a-z]{1,2}-[a-z0-9-]+)*")

# slug, label, other words. TMDB's own names follow for the kinds that need them.
GENRES = [
    ("action", "Action", "action packed", {28, 10759}), ("adventure", "Adventure", "adventures", {12, 10759}),
    ("animation", "Animation", "animated|cartoon|cartoons", {16}), ("anime", "Anime", "animes", set()),
    ("comedy", "Comedy", "comedies|funny|laugh|laughs|hilarious", {35}), ("crime", "Crime", "crimes", {80}),
    ("documentary", "Documentary", "documentaries|docs|docuseries|docu series", {99}), ("drama", "Drama", "dramas", {18}),
    ("family", "Family", "families|family friendly|family night", {10751, 10762}), ("fantasy", "Fantasy", "fantasies", {14, 10765}),
    ("history", "History", "historical", {36}), ("horror", "Horror", "horrors|scary|creepy|terrifying|spooky", {27}),
    ("kids", "Kids", "children|childrens|for kids|toddler|toddlers", {10762}), ("music", "Music", "musicians", {10402}),
    ("mystery", "Mystery", "mysteries", {9648}), ("reality", "Reality", "reality tv", {10764}),
    ("romance", "Romance", "romantic|romances|love story|love stories|date night", {10749}),
    ("sci-fi", "Sci-fi", "scifi|sci fi|science fiction|sf", {878, 10765}),
    ("thriller", "Thriller", "thrillers|suspense|suspenseful|tense", {53}), ("war", "War", "wars|military", {10752, 10768}),
    ("western", "Western", "westerns|cowboy|cowboys", {37}),
]
COUNTRIES = [  # label, code, other words
    ("American", "US", "america|usa|hollywood"), ("Argentinian", "AR", "argentina|argentine"), ("Australian", "AU", "australia|aussie"),
    ("Belgian", "BE", "belgium"), ("Brazilian", "BR", "brazil"), ("British", "GB", "britain|uk|england|english made"), ("Canadian", "CA", "canada"),
    ("Chinese", "CN", "china|c drama|cdrama|c dramas"), ("Colombian", "CO", "colombia"), ("Danish", "DK", "denmark"), ("Dutch", "NL", "netherlands|holland"),
    ("Filipino", "PH", "philippines|pinoy"), ("Finnish", "FI", "finland"), ("French", "FR", "france"), ("German", "DE", "germany"),
    ("Hong Kong", "HK", "hongkong|cantonese"), ("Icelandic", "IS", "iceland"), ("Indian", "IN", "india"), ("Indonesian", "ID", "indonesia"),
    ("Iranian", "IR", "iran|persian"), ("Irish", "IE", "ireland"), ("Israeli", "IL", "israel"), ("Italian", "IT", "italy"),
    ("Japanese", "JP", "japan|j drama|jdrama"), ("Korean", "KR", "korea|south korea|south korean|k drama|kdrama|k dramas|kdramas"), ("Mexican", "MX", "mexico"),
    ("New Zealand", "NZ", "kiwi"), ("Nigerian", "NG", "nigeria|nollywood"), ("Norwegian", "NO", "norway"), ("Polish", "PL", "poland"),
    ("Russian", "RU", "russia"), ("South African", "ZA", "south africa"), ("Spanish", "ES", "spain"), ("Swedish", "SE", "sweden"),
    ("Taiwanese", "TW", "taiwan"), ("Thai", "TH", "thailand"), ("Turkish", "TR", "turkey|dizi"), ("Vietnamese", "VN", "vietnam made"),
]
LANGUAGES = [("Hindi", "hi", "bollywood"), ("Tamil", "ta", "kollywood"), ("Telugu", "te", "tollywood"), ("Malayalam", "ml", "mollywood"), ("Arabic", "ar", "arab"),
             ("Spanish language", "es", "in spanish|latin|latino"), ("English language", "en", "in english")]
# TMDB's names change now and then, so services are found by pattern. Region: the United States.
SERVICES = [
    ("netflix", "Netflix", "", r"netflix( standard with ads| basic with ads)?"), ("prime-video", "Prime Video", "amazon|amazon prime|prime", r"amazon prime video( with ads)?"),
    ("disney-plus", "Disney+", "disney plus", r"disney (plus|\+)"), ("hbo-max", "HBO Max", "max|hbo", r"(hbo )?max|hbo max.*"), ("hulu", "Hulu", "", r"hulu"),
    ("apple-tv", "Apple TV", "apple tv plus|apple", r"apple tv( plus|\+)?"), ("paramount-plus", "Paramount+", "paramount plus", r"paramount(\+| plus)( premium| essential| with showtime| basic with ads)?"),
    ("peacock", "Peacock", "", r"peacock( premium)?( plus)?"), ("crunchyroll", "Crunchyroll", "", r"crunchyroll"), ("shudder", "Shudder", "", r"shudder"),
    ("mubi", "MUBI", "", r"mubi"), ("criterion-channel", "Criterion Channel", "criterion", r"criterion channel"), ("amc-plus", "AMC+", "amc plus", r"amc(\+| plus)"),
    ("starz", "Starz", "", r"starz"), ("mgm-plus", "MGM+", "mgm plus", r"mgm (plus|\+)"), ("tubi", "Tubi", "tubi tv", r"tubi( tv)?"), ("britbox", "BritBox", "", r"britbox"),
]
# Services TMDB (through JustWatch) follows best in one country: slug, label, other words, country, TMDB's numbers for it.
ABROAD = [
    ("netflix-kids", "Netflix Kids", "", "US", {175}), ("curiosity-stream", "Curiosity Stream", "curiositystream", "US", {190}), ("magellan-tv", "MagellanTV", "magellan", "US", {551}),
    ("discovery-plus", "Discovery+", "discovery plus", "US", {520, 584}), ("bet-plus", "BET+", "bet plus|bet", "US", {343, 1759}), ("hidive", "HIDIVE", "", "US", {430, 2390}),
    ("hayu", "Hayu", "", "GB", {223}), ("sky-go", "Sky Go", "sky", "GB", {29}), ("wow", "WOW", "sky ticket", "DE", {30}), ("canal-plus", "Canal+", "canal plus|canal", "FR", {381}), ("crave", "Crave", "", "CA", {230}),
    ("clarovideo", "Claro video", "clarovideo|claro", "BR", {167}), ("globoplay", "Globoplay", "globo", "BR", {307}), ("jiohotstar", "JioHotstar", "hotstar|jio|disney plus hotstar", "IN", {122, 2336}),
    ("sony-liv", "Sony LIV", "sonyliv", "IN", {237}), ("zee5", "ZEE5", "zee 5|zee", "IN", {232}), ("nlziet", "NLZIET", "", "NL", {472}), ("videoland", "Videoland", "", "NL", {72}),
    ("skyshowtime", "SkyShowtime", "", "NL", {1773}), ("blutv", "BluTV", "blu tv", "TR", {341}),
]
STUDIOS = [  # label, other words, the names TMDB uses for companies and channels
    ("20th Century", "20th century fox|fox studios", "20th Century Fox|20th Century Studios"), ("A24", "", "A24"), ("Aardman", "", "Aardman|Aardman Animations"),
    ("ABC", "", "ABC"), ("Adult Swim", "", "Adult Swim"), ("AMC", "", "AMC"), ("Amblin", "", "Amblin Entertainment"), ("BBC", "", "BBC One|BBC Two|BBC Three|BBC Film|BBC iPlayer"),
    ("Blumhouse", "", "Blumhouse Productions"), ("Bones", "studio bones", "BONES|Bones"), ("Cartoon Network", "", "Cartoon Network|Cartoon Network Studios"), ("CBS", "", "CBS"),
    ("Channel 4", "", "Channel 4"), ("Columbia", "columbia pictures", "Columbia Pictures"), ("DC", "dc comics|dc universe|dcu", "DC|DC Films|DC Studios|DC Entertainment|DC Comics"),
    ("Disney", "walt disney", "Walt Disney Pictures|Walt Disney Animation Studios|Walt Disney Productions|Disney Television Animation|Disney Channel|Disney+|Disney Branded Television"),
    ("DreamWorks", "dreamworks animation", "DreamWorks Animation|DreamWorks Pictures|DreamWorks Animation Television"), ("Focus Features", "", "Focus Features"), ("FOX", "fox tv", "FOX"),
    ("FX", "", "FX|FXX"), ("Hallmark", "", "Hallmark Channel|Hallmark Media|Hallmark Entertainment"), ("Hammer", "hammer horror|hammer films", "Hammer Film Productions|Hammer Films"),
    ("HBO originals", "hbo original|hbo shows|hbo series", "HBO|HBO Max|Max|HBO Films"), ("Hulu originals", "hulu original", "Hulu"), ("Illumination", "", "Illumination|Illumination Entertainment"),
    ("ITV", "", "ITV1|ITV"), ("Kyoto Animation", "kyoani", "Kyoto Animation"), ("Laika", "", "LAIKA|Laika Entertainment"), ("Legendary", "", "Legendary Pictures|Legendary Television"),
    ("Lionsgate", "", "Lionsgate|Lionsgate Films"), ("Lucasfilm", "star wars", "Lucasfilm Ltd.|Lucasfilm|Lucasfilm Animation"), ("Madhouse", "", "Madhouse|MADHOUSE"), ("MAPPA", "", "MAPPA"),
    ("Marvel", "mcu|marvel studios", "Marvel Studios|Marvel Entertainment|Marvel Television|Marvel Animation"), ("MGM", "", "Metro-Goldwyn-Mayer"), ("Miramax", "", "Miramax"),
    ("NBC", "", "NBC"), ("Neon", "", "NEON|Neon"), ("Netflix originals", "netflix original", "Netflix|Netflix Animation"), ("New Line", "new line cinema", "New Line Cinema"),
    ("Nickelodeon", "nick", "Nickelodeon|Nickelodeon Movies|Nickelodeon Animation Studio|Nick Jr."), ("Paramount", "paramount pictures", "Paramount Pictures|Paramount"),
    ("PBS", "", "PBS"), ("Pixar", "", "Pixar"), ("Prime Video originals", "amazon original|amazon originals", "Prime Video|Amazon Studios|Amazon MGM Studios"),
    ("Apple TV originals", "apple original|apple originals", "Apple TV+|Apple TV|Apple Studios|Apple Original Films"), ("Searchlight", "fox searchlight", "Fox Searchlight Pictures|Searchlight Pictures"),
    ("Showtime", "", "Showtime|Paramount+ with Showtime"), ("Sony Animation", "sony pictures animation", "Sony Pictures Animation"), ("Studio Ghibli", "ghibli", "Studio Ghibli"),
    ("The CW", "cw", "The CW"), ("Toei Animation", "toei", "Toei Animation"), ("ufotable", "", "ufotable"), ("Universal", "universal pictures", "Universal Pictures"),
    ("Warner Bros.", "warner|warner bros|warner brothers", "Warner Bros. Pictures|Warner Bros. Animation"), ("Wit Studio", "", "Wit Studio|WIT STUDIO"), ("Working Title", "", "Working Title Films"),
]
THEMES = [  # label, other words, TMDB keywords when they differ from the label
    ("Aliens", "alien|extraterrestrial|ufo|ufos", "alien|alien invasion|extraterrestrial|ufo"), ("Ancient Rome", "roman empire|gladiator|gladiators", "ancient rome|gladiator|roman empire"),
    ("Animals", "animal|pets", "animals|talking animal|pets|wildlife|animal"), ("Artificial intelligence", "ai", "artificial intelligence (a.i.)|artificial intelligence|android"),
    ("Assassins", "assassin|hitman|hitmen", "assassin|hitman|contract killer"), ("Based on a book", "book|books|novel|novels|adaptations|book adaptations", "based on novel or book|based on young adult novel"),
    ("Based on a comic", "comic|comics|comic book", "based on comic|based on graphic novel"), ("Based on a game", "video game adaptations|video game movies|gaming|video games|video game", "based on video game|video game"),
    ("Based on a true story", "true story|true stories|real events|real life", "based on true story|based on real events|based on memoir or autobiography"),
    ("Baseball", "", "baseball"), ("Basketball", "nba", "basketball"), ("Beach", "surf|surfing|ocean", "beach|surfing"), ("Biopic", "biopics|biography|biographies|biographical", "biography"),
    ("Body horror", "", "body horror"), ("Boxing", "boxer|boxers", "boxing|boxer|boxing champion"), ("Buddy comedy", "buddy|buddies|buddy cop", "buddy cop|buddy comedy|buddy"),
    ("Cars", "car|racing|street racing|formula 1|f1", "car race|street race|formula 1|car|race car driver|auto racing"), ("Chess", "", "chess"), ("Christmas", "xmas|holiday|holidays|festive", "christmas|santa claus|christmas romance"),
    ("Coming of age", "growing up", "coming of age"), ("Conspiracy", "conspiracies", "conspiracy|government conspiracy"), ("Cooking", "food|chef|chefs|kitchen|foodie|baking", "cooking|chef|restaurant|food|baking"),
    ("Courtroom", "legal|lawyer|lawyers|court|law", "courtroom|lawyer|trial|legal drama|court case"), ("Cyberpunk", "", "cyberpunk"), ("Dance", "dancing|dancer", "dance|dancing|ballet"),
    ("Dark comedy", "black comedy|dark humor|dark comedies", "dark comedy|black comedy"), ("Detectives", "detective|sherlock|sleuth|private eye", "detective|private detective|police detective|sherlock holmes"),
    ("Dinosaurs", "dinosaur", "dinosaur"), ("Disaster", "disasters", "disaster|natural disaster|disaster movie|tsunami|earthquake"), ("Dogs", "dog|puppy|puppies", "dog|human animal relationship"),
    ("Dragons", "dragon", "dragon"), ("Drugs", "drug|cartel|cartels|narco|narcos", "drug cartel|drug dealer|drug trafficking|drugs"), ("Dystopia", "dystopian", "dystopia"),
    ("Espionage", "spy|spies|secret agent|secret agents|undercover", "spy|espionage|secret agent|cia|mi6"), ("Fairy tales", "fairy tale|fairytale|princess|princesses", "fairy tale|princess|based on fairy tale"),
    ("Film noir", "noir", "film noir"), ("Football", "nfl|american football", "american football"), ("Soccer", "football club", "football (soccer)|soccer"), ("Found footage", "", "found footage"),
    ("Friendship", "friends|friend", "friendship|best friend|female friendship|male friendship"), ("Gangsters", "gangster|mafia|mob|mobsters|organized crime|yakuza", "mafia|gangster|organized crime|yakuza|mobster"),
    ("Ghosts", "ghost|haunted|haunting|haunted house|paranormal", "ghost|haunted house|haunting|paranormal"), ("Halloween", "", "halloween"), ("Heist", "heists|robbery|robberies|con artist|con artists", "heist|bank robbery|robbery|con artist|jewel heist"),
    ("High school", "teen|teens|teenage|teenager|teenagers|school", "high school|teen movie|teen drama|teenager|teenage girl"), ("Isekai", "", "isekai"), ("Kaiju", "godzilla|giant monster|giant monsters", "kaiju|giant monster"),
    ("Kung fu", "martial arts|karate", "martial arts|kung fu"), ("LGBTQ+", "lgbt|lgbtq|gay|lesbian|queer|pride", "lgbt|gay theme|lesbian relationship|gay relationship|queer"), ("Magic", "wizard|wizards|magical|wizardry", "magic|wizard"),
    ("Mecha", "giant robot", "mecha|giant robot"), ("Medical", "hospital|hospitals|doctor|doctors|nurse|nurses|nursing|healthcare|medicine", "hospital|medical drama|medical|nurse|surgeon|emergency room"),
    ("Medieval", "knights|knight|middle ages", "medieval|knight|middle ages (476-1453)"), ("Mind-bending", "mind bending|mind bender|mindfuck|trippy|twist|twists|plot twist|plot twists|mindblowing", "plot twist|alternate reality|parallel universe|dream|simulated reality|nonlinear timeline|surrealism"),
    ("Mockumentary", "mockumentaries", "mockumentary"), ("Monsters", "monster|creature|creatures", "monster|creature|creature feature"), ("Musical", "musicals|sing along", "musical|jukebox musical"),
    ("Mythology", "greek mythology|gods|norse", "mythology|greek mythology|norse mythology"), ("Nature", "wildlife|planet earth", "nature|nature documentary|wildlife"), ("Neo-noir", "neo noir", "neo-noir"),
    ("New York", "nyc|new york city", "new york city"), ("Nostalgia", "nostalgic", "nostalgia"), ("Office", "workplace", "workplace comedy|office|workplace"), ("Parody", "spoof|spoofs|parodies", "parody|spoof"),
    ("Period drama", "period dramas|period piece|costume drama|victorian|regency", "period drama|victorian england|regency era|19th century|costume drama"), ("Pirates", "pirate", "pirate"), ("Police", "cop|cops|police procedural", "police|police procedural|cop"),
    ("Politics", "political|president", "politics|political thriller|usa president|political drama"), ("Post-apocalyptic", "post apocalyptic|apocalypse|apocalyptic|end of the world", "post-apocalyptic future|apocalypse|end of the world"),
    ("Prison", "jail|prison break", "prison|prison escape"), ("Psychological", "psychological thriller|psychological horror", "psychological thriller|psychological horror|psychological"), ("Revenge", "vengeance", "revenge|vengeance"),
    ("Road trip", "road trips|travel", "road trip|road movie"), ("Robots", "robot", "robot"), ("Royalty", "royal|king|queen|kings|queens", "royalty|queen|king|royal family|british royal family"), ("Samurai", "", "samurai|ronin|jidaigeki"),
    ("Satire", "satirical", "satire"), ("Serial killers", "serial killer|killers|killer", "serial killer"), ("Sharks", "shark", "shark|shark attack"), ("Shoujo", "shojo", "shoujo"), ("Shounen", "shonen", "shounen"),
    ("Sitcom", "sitcoms", "sitcom"), ("Slasher", "slashers", "slasher"), ("Slice of life", "", "slice of life"), ("Space", "outer space|astronaut|astronauts|nasa|space opera", "space|outer space|space travel|astronaut|space opera|spacecraft"),
    ("Sports", "sport|athletes|athlete", "sports|sport|based on true sports story|sports team|athlete"), ("Stand-up", "stand up|standup|comedian|comedians|comedy special", "stand-up comedy"), ("Steampunk", "", "steampunk"),
    ("Submarines", "submarine", "submarine"), ("Superheroes", "superhero|super hero|super heroes|supervillain|heroes", "superhero|superhero team|super power"), ("Survival", "survivors|survivor", "survival|survival horror|stranded"),
    ("Time travel", "time loop|time machine", "time travel|time loop|time machine"), ("Treasure hunts", "treasure|treasure hunt", "treasure hunt|treasure|archaeologist"), ("True crime", "", "true crime"),
    ("Vampires", "vampire|dracula", "vampire|dracula"), ("Vietnam War", "vietnam", "vietnam war"), ("Wedding", "weddings|bride", "wedding|bride|wedding planner"), ("Werewolves", "werewolf", "werewolf"),
    ("Whodunit", "whodunnit|murder mystery|murder mysteries|agatha christie", "whodunit|murder mystery"), ("Witches", "witch|witchcraft", "witch|witchcraft"), ("World War II", "ww2|wwii|world war 2|second world war|nazi|nazis", "world war ii|nazi"),
    ("World War I", "ww1|wwi|world war 1|first world war", "world war i"), ("Zombies", "zombie|undead|walking dead", "zombie|zombie apocalypse"),
]
LENGTHS = [("under-95-minutes", "Under 95 minutes", "short|quick|short films"), ("over-150-minutes", "Over 2½ hours", "long|epic|epics")]
BLOCKED = {"softcore", "erotic movie", "hentai", "pornography", "sexploitation", "ecchi", "pink film", "erotica"}
SKIP_GENRES = {"movie": "", "series": "10763,10766,10767"}  # news, soap operas and talk shows crowd out everything else


def slug(name: str) -> str:
    plain = "".join(c for c in unicodedata.normalize("NFKD", name.lower()) if not "\u0300" <= c <= "\u036f")
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


def split(words: str) -> list[str]:
    return [w for w in words.split("|") if w]


def vocabulary() -> list[tuple[str, str, str]]:
    """Every fixed tag: slug, label, other words. People are added from the titles themselves."""
    return ([(f"g-{s}", label, words) for s, label, words, _ in GENRES] + [(f"c-{code.lower()}", label, words) for label, code, words in COUNTRIES]
            + [(f"l-{code}", label, words) for label, code, words in LANGUAGES] + [(f"s-{s}", label, words) for s, label, words, *_ in [*SERVICES, *ABROAD]]
            + [(f"u-{slug(label)}", label, words) for label, words, _ in STUDIOS] + [(f"k-{slug(label)}", label, words) for label, words, _ in THEMES]
            + [(f"k-{s}", label, words) for s, label, words in LENGTHS])


STUDIO_NAMES = {name.lower(): f"u-{slug(label)}" for label, _, found in STUDIOS for name in found.split("|")}
THEME_WORDS: dict[str, set[str]] = {}
for _label, _, _found in THEMES:
    for _word in _found.split("|"):
        THEME_WORDS.setdefault(_word, set()).add(f"k-{slug(_label)}")
SERVICE_NAMES = [(f"s-{s}", re.compile(pattern, re.I)) for s, _, _, pattern in SERVICES]


def facts(kind: str, found: dict) -> tuple[list[str], list[str]] | None:
    """The tags of one title and the people in it. None when it should not be in the pool."""
    words = {str(k.get("name", "")).lower() for k in ((found.get("keywords") or {}).get("keywords") or (found.get("keywords") or {}).get("results") or [])}
    if found.get("adult") or words & BLOCKED:
        return None
    ids, lang, tags = {g.get("id") for g in found.get("genres") or []}, found.get("original_language"), []
    tags += [f"g-{s}" for s, _, _, numbers in GENRES if numbers & ids]
    # TMDB has no horror, romance, thriller, history or music genre for series, so its keywords say it.
    tags += [f"g-{g}" for g in ("horror", "romance", "thriller", "history", "music") if kind == "series" and g in words]
    if 16 in ids and lang == "ja" or "anime" in words and 16 in ids:
        tags.append("g-anime")
    codes = {str(c).upper() for c in found.get("origin_country") or []}
    tags += [f"c-{code.lower()}" for _, code, _ in COUNTRIES if code in codes] + [f"l-{code}" for _, code, _ in LANGUAGES if code == lang]
    everywhere = (found.get("watch/providers") or {}).get("results") or {}

    def offers(country: str) -> list[dict]:
        here = everywhere.get(country) or {}
        return [p for way in ("flatrate", "ads", "free") for p in here.get(way) or []]
    offered = [str(p.get("provider_name", "")) for p in offers("US")]
    tags += [s for s, pattern in SERVICE_NAMES if any(pattern.fullmatch(name) for name in offered)]
    tags += [f"s-{s}" for s, _, _, country, numbers in ABROAD if any(p.get("provider_id") in numbers for p in offers(country))]
    makers = [str(c.get("name", "")).lower() for c in (found.get("production_companies") or []) + (found.get("networks") or [])]
    tags += [STUDIO_NAMES[m] for m in makers if m in STUDIO_NAMES] + [t for w in sorted(words) for t in sorted(THEME_WORDS.get(w, ()))]
    if kind == "movie" and 40 <= int(found.get("runtime") or 0) < 95:
        tags.append("k-under-95-minutes")
    if kind == "movie" and int(found.get("runtime") or 0) > 150:
        tags.append("k-over-150-minutes")
    credits = found.get("credits") or {}
    people = [c.get("name") for c in sorted(credits.get("cast") or [], key=lambda c: c.get("order", 99))[:6]]
    people += [c.get("name") for c in credits.get("crew") or [] if c.get("job") == "Director"][:3] + [c.get("name") for c in found.get("created_by") or []][:3]
    return list(dict.fromkeys(tags)), [p for p in dict.fromkeys(people) if p]


# ---------------------------------------------------------------- reading and choosing (the same as assets/rules.js)

def read_rule(rule: str) -> dict:
    kind, *parts = rule[1:].split(".")
    out: dict = {"kind": kind, "tags": [], "order": "pop", "from": 0, "to": 9999, "days": 0, "rating": 0}
    for part in parts:
        key, _, value = part.partition("-")
        if key == "o":
            out["order"] = value
        elif key == "y":
            first, _, last = value.partition("-")
            out["from"], out["to"] = int(first or 0), int(last or 9999)
        elif key == "d":
            out["days"] = int(value)
        elif key == "r":
            out["rating"] = int(value)
        else:
            out["tags"].append(part)
    return out


def score(rating: int, votes: int) -> int:
    """A rating that a few votes cannot push up. Whole numbers only, so every language gets the same order."""
    return (rating * votes + 65 * 500) * 100 // (votes + 500)


def choose(rule: str, tags: list, lines: list[str], updated: str, limit: int) -> list[list[str]]:
    want, numbers = read_rule(rule), {t[1]: f";{t[0]};" for t in tags}
    every, some, never = [], {}, []
    for tag in want["tags"]:
        key = tag.split("-", 1)[0]
        if len(key) == 2:
            never.append(numbers.get(tag[1:], ";none;"))
        elif key in "csul":
            some.setdefault(key, []).append(numbers.get(tag, ";none;"))
        else:
            every.append(numbers.get(tag, ";none;"))
    since = int((date.fromisoformat(updated) - timedelta(days=want["days"])).strftime("%Y%m%d")) if want["days"] else 0
    found = []
    for line in lines:
        if any(n not in line for n in every) or any(all(n not in line for n in group) for group in some.values()) or any(n in line for n in never):
            continue
        f = line.split("|")
        day, rating, votes, pop = int(f[2]), int(f[3]), int(f[4]), int(f[5])
        if not want["from"] <= day // 10000 <= want["to"] or day < since or rating < want["rating"]:
            continue
        if want["order"] == "gem" and not (rating >= 70 and 40 <= votes <= 1500):
            continue
        if want["order"] == "new" and pop < 16:
            continue
        rank = {"top": score(rating, votes), "gem": score(rating, votes * 10), "new": day}.get(want["order"], pop)
        found.append((-rank, -votes, f[0], f))
    return [f for *_, f in sorted(found, key=lambda x: x[:3])[:limit]]


def load(root: Path) -> dict:
    folder = root / "titles"
    try:
        head = json.loads((folder / "tags.json").read_text("utf-8"))
        return {"updated": head["updated"], "format": head.get("format", 1), "tags": head["tags"], **{k: (folder / f"{k}.txt").read_text("utf-8").splitlines() for k in KINDS}}
    except (OSError, ValueError, KeyError):
        return {"updated": "", "format": FORMAT, "tags": [], "movie": [], "series": []}


# ---------------------------------------------------------------- collecting from TMDB

def questions(kind: str, today: date, companies: dict[str, list[int]], services: dict[str, int], words: dict[str, list[int]], people: list[int]) -> list[tuple[str, dict, int]]:
    """Which lists to ask for: (path, parameters, pages). Broad ones, then one per tag, so every tag has titles behind it."""
    path, day, decades = f"discover/{'movie' if kind == 'movie' else 'tv'}", "primary_release_date" if kind == "movie" else "first_air_date", range(1920, today.year + 1, 10)
    genres = sorted({n for _, _, _, numbers in GENRES for n in numbers if n in (MOVIE_GENRES if kind == "movie" else TV_GENRES)})
    out: list[tuple[str, dict, int]] = [(f"trending/{path[9:]}/{span}", {}, 5) for span in ("day", "week")]

    def ask(pages: int, votes: int, sort: str = "popularity.desc", **more) -> None:
        params = {"sort_by": sort, "vote_count.gte": votes, "include_adult": "false", f"{day}.lte": today.isoformat(), **more}
        if SKIP_GENRES[kind]:
            params["without_genres"] = SKIP_GENRES[kind]
        out.append((path, params, pages))
    ask(15, 100), ask(15, 500, "vote_average.desc"), ask(15, 1000, "vote_count.desc")
    ask(8, 5, **{f"{day}.gte": (today - timedelta(days=120)).isoformat()})
    for year in range(today.year - 12, today.year + 1):
        ask(4, 30, **{f"{day}.gte": f"{year}-01-01", f"{day}.lte": min(today.isoformat(), f"{year}-12-31")})
    for d in decades:
        span = {f"{day}.gte": f"{d}-01-01", f"{day}.lte": min(today.isoformat(), f"{d + 9}-12-31")}
        ask(6, 60, "vote_count.desc", **span)
        for g in genres:
            ask(2 if d >= 1970 else 1, 40, "vote_count.desc", with_genres=g, **span)
    for g in genres:
        ask(4, 40, with_genres=g), ask(3, 200, "vote_average.desc", with_genres=g)
    for _, code, _ in COUNTRIES:
        if code != "US":
            ask(5, 30, "vote_count.desc", with_origin_country=code)
            ask(2, 10, with_origin_country=code)
            for g in genres if code in {"KR", "JP", "GB", "FR", "ES", "IN", "DE", "IT", "CN", "HK"} else ():
                ask(2 if code in {"KR", "JP", "GB"} else 1, 20, "vote_count.desc", with_origin_country=code, with_genres=g)
    for _, code, _ in LANGUAGES[:5]:
        ask(4, 20, "vote_count.desc", with_original_language=code)
    for number in services.values():
        ask(8, 20, with_watch_providers=number, watch_region="US")
        for g in genres:
            ask(1, 20, with_watch_providers=number, watch_region="US", with_genres=g)
    for _, _, _, country, numbers in ABROAD:
        ask(4, 5, "vote_count.desc", with_watch_providers="|".join(map(str, sorted(numbers))), watch_region=country)
        ask(4, 5, with_watch_providers="|".join(map(str, sorted(numbers))), watch_region=country)
    for name, numbers in companies.items():
        if numbers:
            ask(5, 20, "vote_count.desc", with_companies="|".join(map(str, numbers)))
    for name, number in (NETWORKS.items() if kind == "series" else ()):
        ask(5, 15, "vote_count.desc", with_networks=number)
    for numbers in words.values():
        if numbers:
            ask(4, 20, "vote_count.desc", with_keywords="|".join(map(str, numbers)))
    for number in people if kind == "movie" else ():
        ask(1, 40, "vote_count.desc", with_people=number)
    return out


MOVIE_GENRES = {28, 12, 16, 35, 80, 99, 18, 10751, 14, 36, 27, 10402, 9648, 10749, 878, 53, 10752, 37}
TV_GENRES = {10759, 16, 35, 80, 99, 18, 10751, 10762, 9648, 10764, 10765, 10768, 37}
NETWORKS = {"Netflix": 213, "HBO": 49, "Apple TV+": 2552, "Disney+": 2739, "Prime Video": 1024, "Hulu": 453, "HBO Max": 3186, "FX": 88, "AMC": 174, "BBC One": 4, "BBC Two": 332,
            "Channel 4": 26, "Showtime": 67, "Adult Swim": 80, "Cartoon Network": 56, "Nickelodeon": 13, "Disney Channel": 54, "NBC": 6, "ABC": 2, "CBS": 16, "FOX": 19, "The CW": 71, "PBS": 14, "ITV1": 9}


def heat(popularity: float, votes: int, place: int | None) -> int:
    """What "popular" goes by. First what is trending this week, in TMDB's order (place), then titles that many people look at
    and have seen. Popularity alone puts daily children's series on top of everything. Coarse, so most lines stay as they are."""
    if place is not None and place < 200:
        return 400 - place
    return round(4 * math.log2(1 + max(0.0, popularity)) + 3 * math.log2(1 + max(0, votes)))


def collect(root: Path, net, base: str, key: str, today: date, log, errors: list[str], oops) -> bool:
    """Rebuilds the pool. False, and nothing written, when TMDB answered too little of it."""
    def ask(path: str, **params) -> dict:
        return net.object(f"{base}/{path}?{urllib.parse.urlencode({**params, 'api_key': key})}")

    def quiet(path: str, **params) -> dict | None:
        try:
            return ask(path, **params)
        except oops:
            return None

    old = load(root)
    with ThreadPoolExecutor(PAGES_AT_ONCE) as pool:
        def numbers(where: str, names: list[str]) -> list[int]:
            found = []
            for name in names:
                hits = (quiet(f"search/{where}", query=name) or {}).get("results") or []
                found += [h["id"] for h in hits if str(h.get("name", "")).lower() == name.lower()][:2]
            return found
        labels = [f"u-{slug(label)}" for label, _, _ in STUDIOS]
        companies = dict(zip(labels, pool.map(lambda s: numbers("company", split(s[2])), STUDIOS)))
        themes = dict(zip((slug(t[0]) for t in THEMES), pool.map(lambda t: numbers("keyword", split(t[2])), THEMES)))
        faces = [t[2] for t in sorted((t for t in old["tags"] if t[1].startswith("p-")), key=lambda t: -t[3])[:300]]
        people = [n for n in pool.map(lambda name: next(iter([h["id"] for h in (quiet("search/person", query=name) or {}).get("results") or [] if h.get("name") == name]), 0), faces) if n]
        log(f"   title pool: {sum(map(bool, companies.values()))} of {len(STUDIOS)} studios, {sum(map(bool, themes.values()))} of {len(THEMES)} themes, {len(people)} people")

        titles: dict[str, dict[int, tuple]] = {}
        for kind in KINDS:
            tv = "movie" if kind == "movie" else "tv"
            offered = (quiet(f"watch/providers/{tv}", watch_region="US") or {}).get("results") or []
            services = {}
            for tag, pattern in SERVICE_NAMES:
                hits = [p for p in offered if pattern.fullmatch(str(p.get("provider_name", "")))]
                if hits:
                    services[tag] = "|".join(str(p["provider_id"]) for p in hits)
            words = {**themes, **({f"g-{g}": numbers("keyword", [g]) for g in ("horror", "romance", "thriller")} if kind == "series" else {})}
            asked = [(path, {**params, "page": page}) for path, params, pages in questions(kind, today, companies, services, words, people) for page in range(1, pages + 1)]
            answers = list(pool.map(lambda q: quiet(q[0], **q[1]), asked))
            failed, found = sum(a is None for a in answers), {}
            trend = [m.get("id") for q, a in zip(asked, answers) if q[0].endswith("/week") for m in (a or {}).get("results") or [] if isinstance(m, dict)]
            place = {number: i for i, number in enumerate(dict.fromkeys(trend))}
            for a in answers:
                for m in (a or {}).get("results") or []:
                    if isinstance(m, dict) and m.get("id") and not m.get("adult"):
                        found[m["id"]] = m
            log(f"   title pool: {len(found)} {kind} titles from {len(asked)} lists, {len(services)} services, {failed} lists failed")
            if failed * 20 > len(asked) or not found:
                errors.append("the title pool was not refreshed because TMDB did not answer enough; the old one was kept")
                return False
            # Known and liked titles first. Fresh ones get in with fewer votes.
            weight = lambda m: float(m.get("popularity") or 0) + 12 * math.log2(1 + int(m.get("vote_count") or 0))
            keep = sorted(found.values(), key=lambda m: (-weight(m), m["id"]))[: CAP[kind]]
            known, names = {}, {t[0]: t[1] for t in old["tags"]}
            for line in old[kind]:
                f = line.split("|")
                known[int(f[6])] = (f[0], [names[int(n)] for n in f[7].split(";") if n and int(n) in names])
            due = [m for m in keep if old["format"] != FORMAT or m["id"] not in known or m["id"] % 7 == today.toordinal() % 7]
            asked_again = dict(zip((m["id"] for m in due), pool.map(lambda m: quiet(f"{tv}/{m['id']}", append_to_response="external_ids,keywords,credits,watch/providers"), due)))
            log(f"   title pool: {len(due)} {kind} titles asked in detail")
            out, spent = {}, set()
            for m in keep:
                detail, before = asked_again.get(m["id"]), known.get(m["id"])
                if detail:
                    told, tt = facts(kind, detail), str(detail.get("imdb_id") or (detail.get("external_ids") or {}).get("imdb_id") or "")
                    if not told:
                        continue
                    tags, cast = told
                    tags = tags + [f"p-{slug(p)}" for p in cast if slug(p)]
                    faces_seen = {f"p-{slug(p)}": p for p in cast if slug(p)}
                elif before:
                    (tt, tags), faces_seen = before, {}
                else:
                    continue
                day = str(m.get("release_date") or m.get("first_air_date") or "").replace("-", "")
                name = re.sub(r"[|\s]+", " ", str(m.get("title") or m.get("name") or "")).strip()
                if not re.fullmatch(r"tt\d{7,10}", tt) or tt in spent or not re.fullmatch(r"\d{8}", day) or day > today.strftime("%Y%m%d") or not name:
                    continue
                spent.add(tt)
                out[m["id"]] = (tt, name, day, round(10 * float(m.get("vote_average") or 0)), int(m.get("vote_count") or 0), heat(float(m.get("popularity") or 0), int(m.get("vote_count") or 0), place.get(m["id"])), m["id"], tags, faces_seen)
            titles[kind] = out

    # People get a tag once enough titles have them. Numbers never change, so the files stay calm.
    labels, counts = {t[1]: t[2] for t in old["tags"] if t[1].startswith("p-")}, {k: Counter(tag for t in titles[k].values() for tag in t[7]) for k in KINDS}
    for k in KINDS:
        for t in titles[k].values():
            labels.update(t[8])
    total = counts["movie"] + counts["series"]
    faces = sorted((p for p in labels if total[p] >= PEOPLE_MIN), key=lambda p: (-total[p], p))[:PEOPLE_CAP]
    had, free = {t[1]: t[0] for t in old["tags"]}, max([t[0] for t in old["tags"]], default=0) + 1
    tags = []
    for tag, label, words in [*vocabulary(), *((p, labels[p], "") for p in faces)]:
        if tag not in had:
            had[tag], free = free, free + 1
        tags.append([had[tag], tag, label, counts["movie"][tag], counts["series"][tag], words])
    use = {t[1]: t[0] for t in tags}
    folder = root / "titles"
    folder.mkdir(exist_ok=True)
    for kind in KINDS:
        rows = sorted(titles[kind].values(), key=lambda t: t[0])
        text = "".join("|".join(map(str, t[:7])) + "|;" + "".join(f"{n};" for n in sorted({use[x] for x in t[7] if x in use})) + "\n" for t in rows)
        (folder / f"{kind}.txt").write_text(text, "utf-8")
        log(f"   title pool: {len(rows)} {kind} titles kept, {len(text) // 1024} KB")
    head = {"updated": today.isoformat(), "format": FORMAT, "movie": len(titles["movie"]), "series": len(titles["series"]), "tags": tags}
    (folder / "tags.json").write_text('{"updated":"%s","format":%d,"movie":%d,"series":%d,"tags":[\n%s\n]}\n' % (head["updated"], head["format"], head["movie"], head["series"], ",\n".join(json.dumps(t, ensure_ascii=False, separators=(",", ":")) for t in tags)), "utf-8")
    return True
