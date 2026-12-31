/* Queued rules: rows that fill themselves. A rule is one short text, such as ~movie.g-thriller.c-kr.y-1990-1999.o-top,
 * and it picks titles from the daily title pool (titles/, made by title_pool.py). This file reads rules, picks the titles and
 * works out a rule from the name somebody gives a row ("Korean thrillers"). Pure functions, no DOM, no network.
 * Classic script (window.QueuedRules) and Node (require). worker/worker.js holds a copy of read and choose. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QueuedRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- Reading and choosing: the same as title_pool.py and worker/worker.js ----
  // g genre, k theme, p person: all of them must fit. c country, s service, u studio or channel, l language: one of each kind is enough.
  // An n in front turns a tag down (ng-horror). y-1990-1999 years, d-90 days, r-70 rating x10, o-pop|top|new|gem order.
  const RULE = /^~(movie|series)(\.[a-z]{1,2}-[a-z0-9-]+)*$/, LIMIT = 100;
  function read(rule) {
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
    const want = read(rule), number = new Map(head.tags.map((t) => [t[1], `;${t[0]};`])), of = (t) => number.get(t) || ';none;';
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
    return found.sort((a, b) => b[0] - a[0] || b[1] - a[1] || (a[2][0] < b[2][0] ? -1 : 1)).slice(0, limit).map((x) => meta(x[2], want.kind, head));
  }
  function meta(f, type, head) {
    const art = (kind) => `https://images.metahub.space/${kind}/medium/${f[0]}/img`, genres = head.genres = head.genres || new Map(head.tags.filter((t) => t[1].startsWith('g-')).map((t) => [String(t[0]), t[2]]));
    return { id: f[0], type, name: f[1], poster: art('poster'), background: art('background'), releaseInfo: f[2].slice(0, 4), genres: f[7].split(';').map((n) => genres.get(n)).filter(Boolean), ...(+f[4] >= 50 && +f[3] ? { imdbRating: (f[3] / 10).toFixed(1) } : {}) };
  }

  // ---- Writing a rule, and saying it in words ----
  const ORDERS = { pop: 'Popular now', top: 'Best rated', new: 'Newest first', gem: 'Hidden gems' };
  const years = (a, b) => (a && b < 9999 ? (a === b ? `${a}` : a % 10 === 0 && b === a + 9 ? (a < 2000 ? `${a % 100}s` : `${a}s`) : `${a} to ${b}`) : a ? `Since ${a}` : `Up to ${b}`);
  function write(r) {
    let tags = [...new Set(r.tags || [])];
    if (r.kind === 'movie') tags = [...new Set(tags.map((t) => (t === 'g-kids' ? 'g-family' : t)))]; // TMDB has no kids genre for films
    return [`~${r.kind}`, ...tags, r.from || (r.to && r.to < 9999) ? `y-${r.from || 0}-${r.to || 9999}` : '', r.days ? `d-${r.days}` : '', r.rating ? `r-${r.rating}` : '', r.order && r.order !== 'pop' ? `o-${r.order}` : ''].filter(Boolean).join('.');
  }
  const isRule = (s) => RULE.test(s);
  const FACETS = [['g', 'Genre'], ['s', 'Service'], ['c', 'Country'], ['u', 'Studio or channel'], ['k', 'Theme'], ['p', 'Person'], ['l', 'Language']];
  // What a rule asks for, one chip each: { tag, label } where tag is what to take out again.
  function chips(rule, head) {
    const r = read(rule), label = (t) => (head.tags.find((x) => x[1] === t) || [])[2] || t.slice(2).replace(/-/g, ' ');
    return [...r.tags.map((t) => ({ tag: t, label: /^n[a-z]-/.test(t) ? `Not ${label(t.slice(1))}` : label(t) })), ...(r.from || r.to < 9999 ? [{ tag: 'y', label: years(r.from, r.to) }] : []),
      ...(r.days ? [{ tag: 'd', label: `Last ${r.days} days` }] : []), ...(r.rating ? [{ tag: 'r', label: `Rated ${r.rating / 10} or more` }] : []), ...(r.order !== 'pop' ? [{ tag: 'o', label: ORDERS[r.order] || r.order }] : [])];
  }
  function without(rule, tag) {
    const r = read(rule); if (tag === 'y') { r.from = 0; r.to = 9999; } else if (tag === 'd') r.days = 0; else if (tag === 'r') r.rating = 0; else if (tag === 'o') r.order = 'pop'; else r.tags = r.tags.filter((t) => t !== tag);
    return write(r);
  }
  const PLURAL = { Comedy: 'comedies', Drama: 'dramas', Thriller: 'thrillers', Western: 'westerns', Mystery: 'mysteries', Documentary: 'documentaries', Romance: 'romances' };
  const low = (s) => (/^(Sci-fi|Anime)$/.test(s) || !/^([A-Z0-9]{2}|.*[a-z][A-Z])/.test(s) ? s.toLowerCase() : s), asWord = (label) => PLURAL[label] || low(label);
  // A name for a rule somebody put together by hand: "Best Korean thrillers of the 90s".
  function nameFor(rule, head) {
    const r = read(rule), of = (k) => r.tags.filter((t) => t[1] === '-' && k.includes(t[0])).map((t) => (head.tags.find((x) => x[1] === t) || [0, 0, t.slice(2)])[2]);
    const g = of('g'), who = of('p');
    const noun = r.kind === 'movie' ? 'movies' : 'series', last = g[g.length - 1], kind = g.length && PLURAL[last] ? [...g.slice(0, -1).map(low), PLURAL[last]].join(' ') : [...g.map(low), noun].join(' ');
    const span = r.from || r.to < 9999 ? years(r.from, r.to) : '', words = [{ top: 'Best', new: 'New', gem: 'Hidden gem' }[r.order] || '', of('cl').join(' and '), of('k').map(low).join(', '), kind];
    const s = words.filter(Boolean).join(' ') + (of('us').length ? ` from ${of('us').join(' and ')}` : '') + (who.length ? ` with ${who.join(' and ')}` : '') + (span ? (/^\d+s$/.test(span) ? ` of the ${span}` : `, ${low(span)}`) : '');
    return s ? s[0].toUpperCase() + s.slice(1) : 'New row';
  }

  // ---- From a name to a rule ----
  const plain = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/\+/g, ' plus ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const FILLER = new Set('a an and or the of for in on at to from by with my our your his her their me us i you is are it this that these those all some any more most very really stuff things thing picks pick list lists collection watch watching watchlist tonight weekend night nights time row rows title titles about starring directed made set style kind type favorite favorites favourite favourites faves based like want feel vibes vibe mood who one ones full great good nice'.split(' '));
  const KIND = { movie: 'movie', movies: 'movie', film: 'movie', films: 'movie', flick: 'movie', flicks: 'movie', cinema: 'movie', show: 'series', shows: 'series', series: 'series', tv: 'series', television: 'series' };
  // Words that say more than one thing, or something no tag says.
  const PHRASES = {
    'k drama': 'c-kr g-drama series', kdrama: 'c-kr g-drama series', 'k dramas': 'c-kr g-drama series', kdramas: 'c-kr g-drama series', 'korean drama': 'c-kr g-drama series', 'korean dramas': 'c-kr g-drama series', 'c drama': 'c-cn g-drama series', 'c dramas': 'c-cn g-drama series', cdramas: 'c-cn g-drama series', 'j drama': 'c-jp g-drama series', 'j dramas': 'c-jp g-drama series',
    'rom com': 'g-romance g-comedy', 'rom coms': 'g-romance g-comedy', romcom: 'g-romance g-comedy', romcoms: 'g-romance g-comedy', 'romantic comedy': 'g-romance g-comedy', 'romantic comedies': 'g-romance g-comedy', dramedy: 'g-drama g-comedy', dramedies: 'g-drama g-comedy',
    'spaghetti western': 'g-western c-it', 'spaghetti westerns': 'g-western c-it', telenovela: 'l-es g-drama series', telenovelas: 'l-es g-drama series', docuseries: 'g-documentary series', cartoon: 'g-animation', cartoons: 'g-animation', sitcom: 'k-sitcom series', sitcoms: 'k-sitcom series', 'reality tv': 'g-reality series', nordic: 'c-dk c-se c-no c-is c-fi', scandinavian: 'c-dk c-se c-no', 'nordic noir': 'c-dk c-se c-no c-is g-crime series', european: 'c-fr c-de c-it c-es c-gb c-dk c-se', asian: 'c-kr c-jp c-cn c-hk c-tw c-th', 'latin american': 'c-mx c-ar c-br c-co',
    cozy: 'g-comedy ng-horror ng-crime', comfort: 'g-comedy ng-horror ng-crime', 'feel good': 'g-comedy ng-horror ng-crime', feelgood: 'g-comedy ng-horror ng-crime', uplifting: 'g-comedy ng-horror ng-crime', wholesome: 'g-family ng-horror', lighthearted: 'g-comedy ng-horror ng-crime', sad: 'g-drama g-romance', tearjerker: 'g-drama g-romance', tearjerkers: 'g-drama g-romance', 'rainy day': 'g-drama ng-horror', bedtime: 'g-family g-animation',
    best: 'o-top', top: 'o-top', greatest: 'o-top', 'highest rated': 'o-top', 'top rated': 'o-top', 'best rated': 'o-top', acclaimed: 'o-top', 'critically acclaimed': 'o-top', 'must see': 'o-top', masterpieces: 'o-top', masterpiece: 'o-top', essential: 'o-top', essentials: 'o-top',
    new: 'o-new', newest: 'o-new', latest: 'o-new', recent: 'o-new', 'new releases': 'o-new', 'just released': 'o-new', 'recently released': 'o-new', 'recently added': 'o-new', releases: 'o-new',
    'hidden gem': 'o-gem', 'hidden gems': 'o-gem', gems: 'o-gem', underrated: 'o-gem', overlooked: 'o-gem', 'under the radar': 'o-gem',
    trending: 'o-pop', popular: 'o-pop', hot: 'o-pop', 'right now': 'o-pop', 'this week': 'o-pop', today: 'o-pop', blockbuster: 'o-pop', blockbusters: 'o-pop', hits: 'o-pop',
    classic: 'y-0-1979 o-top', classics: 'y-0-1979 o-top', old: 'y-0-1979 o-top', oldies: 'y-0-1979 o-top', vintage: 'y-0-1979 o-top', 'golden age': 'y-1930-1959 o-top', 'old hollywood': 'y-1930-1959 c-us o-top', modern: 'y-2010-9999', 'modern classics': 'y-2000-9999 o-top', 'silent film': 'y-0-1929', 'silent films': 'y-0-1929',
  };
  const DECADE = { twenties: 1920, thirties: 1930, forties: 1940, fifties: 1950, sixties: 1960, seventies: 1970, eighties: 1980, nineties: 1990, noughties: 2000 };
  function near(a, b, max) { // edit distance, given up past max
    if (Math.abs(a.length - b.length) > max) return max + 1;
    if (max && a.length === b.length) for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) { if (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) return 1; break; } // two letters swapped
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (Math.min(...next) > max) return max + 1; row = next; }
    return row[b.length];
  }
  function dictionary(head) {
    if (head.words) return head.words;
    const all = new Map(), last = new Map();
    for (const [, tag, label, movies, series, other] of head.tags) for (const w of [label, ...String(other || '').split('|')]) { const k = plain(w); if (k && !all.has(k) && !(tag[0] === 'p' && k.length < 5)) all.set(k, tag); if (tag[0] === 'p' && w === label && k.includes(' ')) { const l = k.split(' ').pop(), n = movies + series; if (l.length > 4 && !(last.get(l) || [0, 0, 0])[2]) last.set(l, last.has(l) && last.get(l)[1] * 2 > n ? [0, 0, 1] : [tag, n, 0]); } }
    last.forEach(([tag], l) => { if (tag && !all.has(l) && !FILLER.has(l) && !KIND[l] && !PHRASES[l]) all.set(l, tag); }); // "Tarantino" is enough when it can only be one of them
    return head.words = all;
  }
  // -> { kinds, tags, from, to, order, left, found }. found is false when nothing in the name could be used; left holds the words that were not.
  function parse(name, head) {
    const out = { kinds: [], tags: [], from: 0, to: 9999, order: 'pop', left: [], found: false }, dict = dictionary(head), hint = new Set();
    let s = ` ${plain(name)} `; const span = (a, b) => { out.from = a; out.to = b; out.found = true; return ' ~ '; }, dec = (d) => (d.length === 4 ? +d : +d < 30 ? 2000 + +d : 1900 + +d), Y = '((?:19|20)\\d\\d)';
    s = s.replace(/ (\w+ties)(?= )/g, (m, w) => (DECADE[w] ? ` ${DECADE[w]}s` : m));
    s = s.replace(/ (?:the )?(early|mid|late)? ?((?:19|20)?\d0)s(?: and ((?:19|20)?\d0)s)?(?= )/g, (_, e, a, b) => { const y = dec(a); return span(y + (e === 'late' ? 5 : e === 'mid' ? 3 : 0), (b ? dec(b) : y) + (e === 'early' ? 4 : e === 'mid' ? 6 : 9)); });
    s = s.replace(new RegExp(` ${Y} (?:to |and |until )?${Y}(?= )`), (_, a, b) => span(Math.min(a, b), Math.max(a, b)));
    s = s.replace(new RegExp(` (?:before|pre|until|up to) ${Y}(?= )`), (m, a) => span(0, +a - (/before|pre/.test(m) ? 1 : 0))).replace(new RegExp(` (?:since|after|post) ${Y}(?= )`), (m, a) => span(+a + (/since/.test(m) ? 0 : 1), 9999)).replace(new RegExp(` ${Y}(?= )`), (_, a) => span(+a, +a));
    const w = s.trim().split(/ +/).filter((x) => x && x !== '~');
    const use = (tag, no) => { out.found = true; if (tag === 'movie' || tag === 'series') hint.add(tag); else if (tag.startsWith('o-')) out.order = tag.slice(2); else if (tag.startsWith('y-')) { if (!out.from && out.to === 9999) [out.from, out.to] = tag.slice(2).split('-').map(Number); } else { const t = no && tag[1] === '-' ? 'n' + tag : tag; if (!out.tags.includes(t)) out.tags.push(t); } };
    const look = (k) => (Object.hasOwn(PHRASES, k) ? PHRASES[k].split(' ') : dict.has(k) ? [dict.get(k)] : null), stem = (k) => [k, k.replace(/ies$/, 'y'), k.replace(/s$/, ''), k.replace(/es$/, ''), k + 's'];
    for (let i = 0, no = false; i < w.length;) {
      let n = Math.min(5, w.length - i), hit = null;
      if (/^(no|not|without|except|minus)$/.test(w[i])) { no = true; i++; continue; }
      for (; n; n--) { const k = w.slice(i, i + n).join(' '); if (n === 1 && KIND[k]) { out.kinds.push(KIND[k]); break; } hit = stem(k).map(look).find(Boolean); if (hit) break; }
      if (hit) { hit.forEach((t) => use(t, no)); no = false; i += n; continue; }
      if (n === 1) { i++; continue; }
      const x = w[i++]; if (FILLER.has(x)) continue;
      const max = x.length > 7 ? 2 : x.length > 4 ? 1 : 0; let best = null, by = max + 1; // a typing mistake
      if (max) for (const k of [...Object.keys(KIND), ...Object.keys(PHRASES), ...dict.keys()]) if (k[0] === x[0] && !k.includes(' ') && k.length > 4) { const d = near(x, k, max); if (d < by) { by = d; best = k; } }
      if (best && KIND[best]) out.kinds.push(KIND[best]); else if (best) { look(best).forEach((t) => use(t, no)); no = false; } else out.left.push(x);
    }
    out.kinds = [...new Set(out.kinds)]; if (!out.kinds.length) out.kinds = hint.size ? [...hint] : ['movie', 'series']; // no kind in the name: both
    return out;
  }
  const rules = (p) => p.kinds.map((kind) => write({ ...p, kind }));
  // The nearest things there are, for a name that says nothing: [{ label, rule | row }].
  function closest(name, head, catalogs = []) {
    const pairs = (s) => { const k = ` ${plain(s)} `, o = new Set(); for (let i = 0; i < k.length - 1; i++) o.add(k.slice(i, i + 2)); return o; }, a = pairs(name);
    const like = (s) => { const b = pairs(s); let n = 0; b.forEach((x) => { if (a.has(x)) n++; }); return 2 * n / (a.size + b.size); };
    const all = [...catalogs.map((c) => ({ label: c.name, row: c.id, n: like(c.name) })), ...head.tags.filter((t) => t[1][0] !== 'p' && t[3] > 9).map((t) => ({ label: t[2], rule: `~movie.${t[1]}`, n: Math.max(like(t[2]), ...String(t[5] || '').split('|').filter(Boolean).map(like)) }))].filter((x) => x.n > .42).sort((x, y) => y.n - x.n);
    const seen = new Set(), out = []; for (const x of [...all.slice(0, 3), ...['trending-movies', 'trending-series', 'genre-comedy', 'genre-action', 'family-movies'].map((id) => catalogs.find((c) => c.id === id)).filter(Boolean).map((c) => ({ label: c.name, row: c.id }))]) if (!seen.has(x.label)) { seen.add(x.label); out.push(x); }
    return out.slice(0, 6);
  }

  return { RULE, LIMIT, ORDERS, FACETS, isRule, read, write, choose, chips, without, nameFor, asWord, parse, rules, closest, plain, years };
});
