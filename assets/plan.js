/* Queued planner: one description in, a whole build out.
 * Three ways, same result: paste prompt() into any AI chat and its answer into parse(); send
 * prompt() with your own key through QueuedAI.complete(); or local(), with no AI, key or network.
 * An AI answer is untrusted text: parse() checks everything and toBuild() looks every title up itself.
 * Classic script (window.QueuedPlan) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), () => require('./ai.js'), () => require('./mood.js'), () => [require('./covers.js'), root.QueuedTiles]);
  else root.QueuedPlan = factory(root.QueuedEngine, () => root.QueuedAI, () => root.QueuedMood, () => [root.QueuedCovers, root.QueuedTiles]);
})(typeof self !== 'undefined' ? self : globalThis, function (Engine, AI, Mood, art) {
  'use strict';

  const MAX_ROWS = 20, MAX_TITLES = 20, SHAPES = ['wide', 'poster', 'square'];
  const rowsOf = (index) => (index && Array.isArray(index.catalogs) ? index.catalogs : []);
  const themes = () => { const [covers, tiles] = art(); return [...((covers && covers.THEMES) || []), ...((tiles && tiles.STYLES) || [])]; };
  const suggestCover = (row, group) => { const tiles = art()[1]; try { return (tiles && tiles.suggest && tiles.suggest({ name: row.n, sources: row.s, group })) || null; } catch { return null; } };
  const fail = (message) => Object.assign(new Error(message), { kind: 'answer' });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;

  // ---- The prompt ----
  function prompt(description, index) {
    const wish = String(description || '').replace(/\s+/g, ' ').trim().slice(0, 1500) || 'A good all-round setup.';
    const cats = (index && index.categories) || [], lib = rowsOf(index);
    const lines = cats.map((c) => { const l = lib.filter((r) => r.category === c.id); return l.length ? `${c.name}: ${l.map((r) => `${r.id} (${r.name}, ${r.type})`).join('; ')}` : ''; }).filter(Boolean);
    return `Plan the home screen of a streaming app: a list of rows, each holding movies or series.

What I want:
"""
${wish.replace(/"""/g, '"')}
"""

Ready-made rows you can use, as id (name, type):
${lines.join('\n')}

Rules:
- At most ${MAX_ROWS} rows, in the order I should see them. 8 to 14 is usually right.
- Use a ready-made row when one fits: put its id in "library". Use only ids from the list above.
- For anything else make your own row: 10 to ${MAX_TITLES} real, released titles in "titles", with the English name as listed on IMDb and the first release year. Do not write IMDb ids.
- A row holds one type, "movie" or "series". Every ready-made row in "library" must have that type.
- Give rows that belong together the same "group" (such as "Genres" or "Streaming services"). They are shown as picture tiles under that heading. Leave "group" out for ordinary rows.
- Row names are short and in sentence case.
- Leave out "minRating", "years" and "dedupe" unless I asked for something like that. "dedupe" true shows each title once across all rows.
- "shape" is wide, poster or square. "cover" is one of: ${themes().map((t) => t.id).join(', ')}. Both are optional.

Answer with JSON only, no other text, in exactly this form:
{"name":"Movie nights","minRating":7,"years":[1990,2026],"dedupe":true,"rows":[{"name":"Comedy","type":"movie","library":["${(lib.find((r) => r.type === 'movie') || { id: 'row-id' }).id}"],"group":"Genres","shape":"wide","cover":"neon"},{"name":"One last job","type":"movie","titles":[{"title":"Heat","year":1995,"type":"movie"}]}]}`;
  }

  // ---- Reading the answer ----
  const text = (x, max) => (typeof x === 'string' || typeof x === 'number' ? Array.from(String(x).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff<>]/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim() : '');
  const typeOf = (x) => (/series|show|tv/i.test(x) ? 'series' : /movie|film/i.test(x) ? 'movie' : '');
  const yearIn = (x) => { const y = +((/\b(?:18|19|20)\d\d\b/.exec(String(x == null ? '' : x)) || [0])[0]); return y >= 1880 && y <= 2100 ? y : 0; };
  const arr = (x) => (Array.isArray(x) ? x : typeof x === 'string' && x ? [x] : []);

  function parse(answer, index) {
    const found = AI().jsonIn(String(answer || '').replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, ''));
    const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), isRow = (x) => isObj(x) && (Array.isArray(x.titles) || x.library !== undefined);
    const notes = [];
    let src = found.filter((x) => isObj(x) && Array.isArray(x.rows)).sort((a, b) => b.rows.length - a.rows.length)[0];
    if (!src) {
      const lists = found.filter((x) => Array.isArray(x) && x.some(isRow)), loose = found.filter(isRow);
      if (lists.length) src = { rows: lists[0] };
      else if (loose.length) { src = { rows: loose }; notes.push('The answer was cut off, so only its complete rows were used.'); }
    }
    if (!src) throw fail('No plan was found in that text. Copy the whole answer from the AI, from the first { to the last }, and paste it again.');

    const lib = new Map(rowsOf(index).map((r) => [r.id, r])), known = new Set(themes().map((t) => t.id));
    const plan = { name: text(src.name, 60) || 'My plan', rows: [] };
    const min = Math.round(Math.min(10, Math.max(0, +src.minRating || 0)) * 10) / 10; if (min) plan.minRating = min >= 10 ? 9 : min;
    const ys = (Array.isArray(src.years) ? src.years : String(src.years || '').split(/\s*(?:-|–|to|,)\s*/)).slice(0, 2).map(yearIn);
    if (ys[0] || ys[1]) plan.years = ys[0] && ys[1] ? [Math.min(...ys), Math.max(...ys)] : [ys[0] || 0, ys[1] || 9999];
    if (src.dedupe === true || src.dedupe === 'true') plan.dedupe = true;

    let ids = 0, mixed = 0, looks = 0, empty = 0, over = 0;
    for (const raw of src.rows.slice(0, 200)) {
      if (!isObj(raw)) { empty++; continue; }
      let type = typeOf(raw.type || '');
      const asked = [...new Set(arr(raw.library).map((x) => text(isObj(x) ? x.id : x, 80)).filter(Boolean))], real = asked.filter((x) => lib.has(x));
      ids += asked.length - real.length;
      if (!type || (real.length && !real.some((x) => lib.get(x).type === type))) type = real.length ? lib.get(real[0]).type : type || 'movie';
      const library = real.filter((x) => lib.get(x).type === type).slice(0, 10); mixed += real.filter((x) => lib.get(x).type !== type).length;
      const seen = new Set(), titles = [];
      for (const x of arr(raw.titles).slice(0, 200)) {
        let title = text(isObj(x) ? x.title || x.name : x, 150), year = isObj(x) ? yearIn(x.year) : 0;
        const end = /\s*\(((?:18|19|20)\d\d)\)$/.exec(title); if (end) { title = title.slice(0, end.index); year = year || +end[1]; }
        const key = `${title.toLowerCase()}|${year}`; if (!title || seen.has(key)) continue; seen.add(key);
        titles.push({ title, year, type: (isObj(x) && typeOf(x.type || '')) || type });
      }
      if (titles.length > MAX_TITLES) over++;
      if (!library.length && !titles.length) { empty++; continue; }
      const row = { name: text(raw.name, 60) || (library.length ? lib.get(library[0]).name : 'Untitled row'), type };
      if (library.length) row.library = library;
      if (titles.length) row.titles = titles.slice(0, MAX_TITLES);
      const group = text(raw.group, 40); if (group) row.group = group;
      if (SHAPES.includes(raw.shape)) row.shape = raw.shape; else if (raw.shape) looks++;
      if (known.has(raw.cover)) row.cover = raw.cover; else if (raw.cover) looks++;
      plan.rows.push(row);
    }
    if (ids) notes.push(`Left out ${plural(ids, 'library row')} that ${ids === 1 ? 'does' : 'do'} not exist here.`);
    if (mixed) notes.push(`Left out ${plural(mixed, 'library row')} of the other type, because a row holds either movies or series.`);
    if (over) notes.push(`Kept the first ${MAX_TITLES} titles in ${plural(over, 'long row')}.`);
    if (looks) notes.push(`Ignored ${plural(looks, 'cover setting')} that ${looks === 1 ? 'is' : 'are'} not available.`);
    if (empty) notes.push(`Left out ${plural(empty, 'row')} with nothing in ${empty === 1 ? 'it' : 'them'}.`);
    if (plan.rows.length > MAX_ROWS) { notes.push(`Kept the first ${MAX_ROWS} of ${plan.rows.length} rows.`); plan.rows.length = MAX_ROWS; }
    if (!plan.rows.length) throw fail('The answer has no rows that can be used. Ask the AI again, or describe it another way.');
    return { plan, notes };
  }

  // ---- Plan to build ----
  // opts.ratings: true when the library carries ratings. Without them a minimum rating would empty every row, so it is left off.
  async function toBuild(plan, index, { signal, onProgress, ratings = false } = {}) {
    const lib = new Set(rowsOf(index).map((r) => r.id)), missing = [], notes = [], rows = [], looks = [], cache = new Map();
    const src = (plan && Array.isArray(plan.rows) ? plan.rows : []).slice(0, MAX_ROWS), total = src.reduce((a, r) => a + (r.titles || []).length, 0);
    let done = 0, down = null, answered = false;
    const step = (row) => { if (onProgress) onProgress({ done, total, row }); };
    const keyOf = (t) => `${t.title.toLowerCase()}|${t.year}|${t.type}`;
    step('');
    for (const r of src) {
      const titles = r.titles || [], fresh = titles.filter((t) => !cache.has(keyOf(t)));
      done += titles.length - fresh.length;
      if (fresh.length) {
        const before = done;
        try {
          // Only the name, year and type go in: an id written by the AI is never used.
          const out = await AI().resolve(fresh.map(({ title, year, type }) => ({ title, year, type })), { signal, onItem: () => { done++; step(r.name); } });
          out.forEach((x, i) => { if (x.meta || x.reason !== 'Already in this row') cache.set(keyOf(fresh[i]), x.meta); else cache.set(keyOf(fresh[i]), 'twice'); });
          answered = true;
        } catch (e) { if (e.kind !== 'network') throw e; down = e; done = before + fresh.length; }
      }
      const metas = [], ids = new Set();
      titles.forEach((t) => { const m = cache.get(keyOf(t)); if (m === 'twice') return; if (!m) missing.push({ row: r.name, title: t.title, year: t.year }); else if (!ids.has(m.id)) { ids.add(m.id); metas.push(m); } });
      const s = (r.library || []).filter((x) => lib.has(x));
      if (!s.length && !metas.length) { notes.push(`Left out "${r.name}": none of its titles could be found.`); continue; }
      // A row takes the type most of its titles have, unless a library row decides it.
      const shows = metas.filter((m) => m.type === 'series').length, t = s.length || !metas.length || shows * 2 === metas.length ? r.type : shows * 2 > metas.length ? 'series' : 'movie';
      rows.push({ i: Engine.slug(r.name), n: r.name, t, s, ...(metas.length ? { m: metas.map(Engine.toInline) } : {}), ...(r.group ? { g: r.group } : {}) }); looks.push(r);
      step(r.name);
    }
    if (down && !answered && (!rows.length || total)) { if (!rows.length) throw down; notes.push('The title search could not be reached, so only library rows were added.'); }
    if (!rows.length) throw fail('None of the titles in this plan could be found. Try again, or describe it another way.');
    if (plan.minRating && !ratings) notes.push(`The minimum rating of ${plan.minRating} was left off, because the library has no ratings yet.`);
    const state = finish({ n: plan.name, rows, ...(plan.dedupe ? { d: 1 } : {}), ...(plan.minRating && ratings ? { r: plan.minRating } : {}), ...(plan.years ? { y: plan.years } : {}) }, looks);
    return { state, covers: coversFor(state, looks), missing, notes };
  }

  // Lone "groups" become ordinary rows, tiles of a group sit together, and a group takes the first shape asked for.
  function finish(state, looks) {
    const count = {}; state.rows.forEach((r) => { if (r.g) count[`g:${r.g}`] = (count[`g:${r.g}`] || 0) + 1; });
    const gs = {}, order = [], groups = new Map();
    state.rows.forEach((r, i) => {
      if (r.g && count[`g:${r.g}`] < 2) delete r.g;
      if (!r.g) { order.push([i]); return; }
      if (!groups.has(r.g)) { groups.set(r.g, []); order.push(groups.get(r.g)); }
      groups.get(r.g).push(i);
      const shape = looks[i] && looks[i].shape; if (shape && !Object.hasOwn(gs, r.g)) Object.defineProperty(gs, r.g, { value: shape, enumerable: true });
    });
    const at = order.flat(), look = at.map((i) => looks[i]);
    looks.splice(0, looks.length, ...look);
    return Engine.cleanState({ v: 1, ...state, rows: at.map((i) => state.rows[i]), gs });
  }
  function coversFor(state, looks) {
    const covers = {};
    state.rows.forEach((r, i) => {
      const l = looks[i] || {}, c = { ...(r.g && !l.cover ? suggestCover(r, r.g) : null), ...(l.cover ? { theme: l.cover } : {}) };
      const shape = r.g ? (state.gs || {})[r.g] || 'wide' : l.shape; if (shape && (r.g || l.shape)) c.shape = shape;
      if (Object.keys(c).length) covers[r.i] = c;
    });
    return covers;
  }

  // ---- No AI, no key, no network ----
  const flat = (s) => ` ${String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const ALIAS = { netflix: 'netflix', 'hbo max': 'hbo|hbo max|max originals', 'disney plus': 'disney plus|disneyplus', 'prime video': 'prime|prime video|amazon|amazon prime', 'apple tv': 'apple|apple tv|apple tv plus|appletv', hulu: 'hulu', 'paramount plus': 'paramount|paramount plus', peacock: 'peacock',
    'studio ghibli': 'ghibli|studio ghibli', 'best picture winners': 'oscar|oscars|academy award|academy awards|best picture', 'emmy winners best drama': 'emmy|emmys|emmy winners' };
  const CATEGORY = { trending: 'trending|popular|whats hot|whats new|new releases|new stuff|latest', '4k-showcase': '4k|uhd|hdr|home cinema|home theater|home theatre|big tv|oled', streaming: 'streaming|streaming services|streamers|all my services', genres: 'genres|every genre|all genres|by genre|each genre', awards: 'awards|award winning|award winners|prestige', studios: 'studios|by studio', decades: 'decades|by decade|every decade' };
  const FOR_KIDS = 'kids|kid|children|toddler|toddlers|my son|my daughter';
  const GENERIC = /\b(?:movies?|films?|series|shows?|tv|best|of|the|winners?)\b/g;
  const GROUP = { streaming: 'Streaming services', genres: 'Genres', decades: 'Decades', studios: 'Studios' };
  const LEAD = /^(?:and |also |plus |then |with |some |a few |a |an |the |my |i |we |want |need |like |love |really |lots of |tons of |mostly |mainly |maybe |for |rows? (?:of|for|with) |section (?:of|for|with) )+/;

  function local(description, index, pool) {
    const M = Mood(), lib = rowsOf(index), said = String(description || '').slice(0, 1500), titles = Array.isArray(pool) ? pool : [], known = [], notes = [];
    const clauses = split(said).map((c) => ({ text: c, read: M.read(c, titles) }));
    const empty = (q) => !q.yes.length && !q.people && !q.titles && !q.words;
    const nots = clauses.filter((c) => c.read.no.length && empty(c.read)), refuse = new Set(clauses.flatMap((c) => c.read.no.map((x) => x.id)));
    const without = nots.map((c) => `, ${c.text}`).join('').slice(0, 200);
    const whole = M.read(said, titles), kidsOnly = whole.yes.some((x) => x.id === 'kids') && !clauses.some((c) => c.read.yes.some((x) => !['kids', 'family', 'animation', 'funny', 'comedy', 'cozy', 'disney', 'animals', 'magic', 'adventure', 'ghibli', 'superhero', 'robots', 'christmas', 'musical', 'fantasy'].includes(x.id)) || c.read.people);
    const only = /\b(?:only|just) (?:the )?(?:tv )?(movies?|films?|series|shows?)\b|\b(movies|films|series|shows) only\b|\bno (?:tv )?(series|shows|tv)\b|\bno (movies|films)\b/i.exec(said);
    const kind = only ? (/movie|film/i.test(only[1] || only[2] || '') || only[3] ? 'movie' : 'series') : '';
    const allowed = (r) => (!kind || r.type === kind) && !(refuse.has(conceptOf(r))) && !(kidsOnly && !['kids-family'].includes(r.category) && !['genre-animation', 'pixar', 'studio-ghibli', 'streaming-disney-plus'].includes(r.id));

    const rows = [], used = new Set(), names = new Map(); let picks = titles, minAsk = 0; const few = [];
    const addLib = (r) => { if (used.has(r.id) || !allowed(r)) return; used.add(r.id); names.set(r.name.toLowerCase(), r.type); rows.push({ i: r.id, n: r.name, t: r.type, s: [r.id], ...(GROUP[r.category] ? { g: GROUP[r.category] } : {}) }); };
    const addMood = (ask, type) => {
      const r = M.match(`${ask}${without}`, picks, { type, limit: MAX_TITLES }), items = r.items.filter((x) => x.meta.type === type); let n = r.name;
      if (items.length < 4) return false;
      if (names.get(n.toLowerCase()) === type) return true;
      if (names.has(n.toLowerCase())) n = `${n} (${type === 'movie' ? 'movies' : 'series'})`;
      if (names.has(n.toLowerCase())) return true;
      names.set(n.toLowerCase(), type); rows.push({ i: Engine.slug(n), n, t: type, s: [], m: items.map((x) => Engine.toInline(x.meta)) }); return true;
    };
    const filters = { d: /\b(?:no|without|avoid|hide|remove) (?:any )?(?:duplicates?|repeats?|doubles)\b|\b(?:dont|don't|do not) repeat\b|\bonce only\b/i.test(said) ? 1 : 0, y: null, r: 0 };

    // "Nothing before 2000" and "only since 2010" are limits for the whole build, not rows.
    const limitOf = ({ text: c, read }) => {
      const span = empty(read) && !read.no.length && (read.notRanges[0] || read.ranges[0]); if (!span) return null;
      const [lo, hi] = span;
      if (read.notRanges.length) return lo === 0 ? [hi + 1, 9999] : hi === 9999 ? [0, lo - 1] : null;
      return (hi === 9999 || lo === 0) && !/\b(?:new|recent|latest|modern|classics?|old|oldies)\b/.test(c) ? [lo, hi] : null;
    };
    clauses.forEach((c) => { const y = limitOf(c); if (y) { c.limit = true; filters.y = y; known.push(y[1] === 9999 ? `Nothing before ${y[0]}` : `Nothing after ${y[1]}`); } });
    if (filters.y) picks = titles.filter((m) => { const y = Engine.yearOf(m); return y >= filters.y[0] && y <= filters.y[1]; });

    for (const { text: c, read, limit } of clauses) {
      if (limit) continue;
      const f = flat(c), at = rows.length, has = (list) => list.split('|').some((w) => f.includes(` ${w} `));
      if (/^ (?:no|not|without|nothing|never|avoid|hide|except) /.test(f) && empty(read) && !read.notRanges.length) { if (read.no.length) known.push(...read.understood); continue; }
      const many = read.ranges.length + read.people + read.titles + read.words;
      const plainAsk = !many && read.yes.length <= 1 && !read.no.length;
      // 1. Whole categories and services by name.
      let hit = lib.filter((r) => { const n = flat(r.name).trim(), core = flat(n.replace(GENERIC, ' ')).trim(); return has(ALIAS[n] || (r.category === 'studios' && core ? core : n)) && (r.category !== 'genres' || plainAsk); });
      const service = hit.some((r) => r.category === 'streaming');
      for (const id of Object.keys(CATEGORY)) if (has(CATEGORY[id]) && !(id === 'streaming' && service) && !(id === 'awards' && hit.length) && (id !== 'trending' || empty(read))) hit = hit.concat(lib.filter((r) => r.category === id));
      if (has(FOR_KIDS) || read.yes.some((x) => x.id === 'family')) { if (plainAsk) hit = hit.concat(lib.filter((r) => r.category === 'kids-family')); }
      // 2. A single genre, decade or theme the library already has.
      if (plainAsk && read.yes.length) hit = hit.concat(lib.filter((r) => conceptOf(r) === read.yes[0].id));
      if (!read.yes.length && read.ranges.length === 1) hit = hit.concat(lib.filter((r) => { const d = /(\d0)s/.exec(r.id); return r.category === 'decades' && d && read.ranges[0][0] === (+d[1] < 30 ? 2000 : 1900) + +d[1] && read.ranges[0][1] === read.ranges[0][0] + 9; }));
      if (read.types.length === 1 && hit.some((r) => r.type === read.types[0])) hit = hit.filter((r) => r.type === read.types[0]);
      hit = [...new Set(hit)].filter(allowed); hit.forEach(addLib);
      if (read.min && !hit.length) minAsk = read.min;
      // 3. Everything else becomes a row of its own, one per type that has enough titles.
      const rest = read.yes.filter((x) => !hit.some((r) => conceptOf(r) === x.id || (r.category === 'kids-family' && ['kids', 'family'].includes(x.id)) || (r.id === 'pixar' && x.id === 'disney' && !/disney/.test(c))));
      if ((!hit.length || (rest.length && !service) || (many && !hit.some((r) => r.category === 'decades'))) && (read.yes.length || many)) {
        const types = kind ? [kind] : read.types.length === 1 ? read.types : ['movie', 'series'];
        const made = types.map((t) => addMood(c, t)); if (!made.some(Boolean)) few.push(c);
      } else if (plainAsk && hit.length && !read.types.length && kind !== 'series' && hit.every((r) => r.type === 'series' && r.category !== 'streaming')) addMood(c, 'movie');
      if (rows.length > at) known.push(...(read.understood.length ? read.understood.filter((x) => !/^(?:No ratings|Rated )/.test(x)) : [])), hit.forEach((r) => { if (!read.understood.length) known.push(GROUP[r.category] && hit.length > 3 ? GROUP[r.category] : r.name); });
      else if (read.no.length) known.push(...read.understood);
    }

    const asked = rows.length;
    const starter = (max) => { const want = lib.filter((r) => r.default || kidsOnly), tops = ['trending', 'streaming', 'genres']; want.sort((a, b) => (tops.indexOf(a.category) + 9) % 9 - (tops.indexOf(b.category) + 9) % 9); for (const r of want) { if (rows.length >= max) break; addLib(r); } };
    if (kidsOnly && rows.length < 5) { ['animated adventures for kids', 'funny movies for kids', 'magic for kids', 'animals for kids'].forEach((x) => { if (rows.length < 6) addMood(x, 'movie'); }); addMood('cartoons for kids', 'series'); }
    if (!asked && !kidsOnly) { starter(12); notes.push(known.length || few.length ? 'Little of the description led to a row, so this starts from a balanced setup.' : 'Nothing in the description was recognised, so this is a balanced starter setup. Try naming genres, moods, people, decades or services.'); }
    else if (asked < 4 && !kidsOnly) { const before = rows.length; lib.filter((r) => r.category === 'trending').forEach(addLib); starter(before + 5); if (rows.length > before) notes.push('Added a few popular rows to fill the screen.'); }
    if (rows.length > MAX_ROWS) rows.sort((a, b) => /^trending/.test(b.i) - /^trending/.test(a.i));
    if (rows.length > MAX_ROWS) { notes.push(`Kept the first ${MAX_ROWS} rows.`); rows.length = MAX_ROWS; }

    if (few.length) notes.push(`The library has too few titles for a row of: ${few.map((x) => x.slice(0, 40)).slice(0, 5).join(', ')}.`);
    const rated = titles.filter((m) => +m.imdbRating > 0).length > titles.length * .3;
    if (minAsk) { if (rated) { filters.r = minAsk; known.push(`Rated ${minAsk} or higher`); } else notes.push('There are no ratings here yet, so the minimum rating was left off.'); }
    const first = rows.find((r) => r.m) || rows[0];
    const name = kidsOnly ? 'Kids' : asked === 1 && first ? first.n : asked && clauses.some((c) => c.read.yes.length) ? `${cap(clauses.find((c) => c.read.yes.length).read.yes[0].say)} and more` : asked ? 'My setup' : 'Starter setup';
    const state = finish({ n: name, rows, ...(filters.d ? { d: 1 } : {}), ...(filters.r ? { r: filters.r } : {}), ...(filters.y ? { y: filters.y } : {}) }, []);
    return { state, covers: coversFor(state, []), understood: [...new Set(known)], notes };
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // The mood word a library row stands for: genre-comedy is "comedy", anime-series is "anime".
  function conceptOf(r) {
    if (r.category === 'genres') return r.id.replace(/^genre-/, '');
    if (r.category === 'anime') return 'anime';
    if (/^sci-fi/.test(r.id)) return 'scifi';
    if (/^mind-bending/.test(r.id)) return 'mindbending';
    if (r.id === 'studio-ghibli') return 'ghibli';
    return r.id;
  }

  // One wish per piece. "and" splits too, except where it joins numbers or a fixed pair.
  function split(s) {
    return s.replace(/\b(?:movies?|films?) (?:and|&|or) (?:tv )?(?:shows?|series)\b|\b(?:tv )?(?:shows?|series) (?:and|&|or) (?:movies|films)\b/gi, ' ').replace(/\b(between\s+\S+)\s+and\s+/gi, '$1 to ').replace(/(\d)\.(\d)/g, '$1\u0001$2').replace(/\b(rock|black|true crime|sword|cops)\s+(?:and|&)\s+(roll|white|sorcery|robbers)\b/gi, '$1 $2').replace(/\bdisney\s*(?:and|&|,)\s*pixar\b/gi, 'disney pixar')
      .split(/[.,;:\n!?]+|\s+(?:and|plus|also|as well as|along with)\s+|\s+&\s+/i).map((x) => x.replace(/\u0001/g, '.').trim().toLowerCase().replace(/^.*\b(?:who|that) (?:\w+ )?(?:loves?|likes?|enjoys?|wants?) /, '').replace(LEAD, '').trim()).filter((x) => x.length > 1).slice(0, 30);
  }

  return { MAX_ROWS, MAX_TITLES, prompt, parse, toBuild, local };
});
