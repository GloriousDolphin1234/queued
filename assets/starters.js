/* Queued starters: ready-made builds to begin from. Each one names the library rows it would like and takes those that exist,
 * so a renamed or missing row never breaks a starter. Classic script (window.QueuedStarters) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.QueuedStarters = factory(root.QueuedEngine);
})(typeof self !== 'undefined' ? self : this, function (Q) {
  'use strict';

  // coverRow is the library row whose artwork stands for the starter.
  const LIST = [
    { id: 'family', name: 'Family', blurb: 'Films and shows everyone can watch together.', coverRow: 'family-movies' },
    { id: 'anime', name: 'Anime fan', blurb: 'Anime series and films, with Studio Ghibli on its own row.', coverRow: 'anime-series' },
    { id: 'movies', name: 'Just movies', blurb: 'Films only. No title shows up twice.', coverRow: 'trending-movies' },
    { id: 'series', name: 'Series binge', blurb: 'Shows only, with a tile for each streaming service.', coverRow: 'trending-series' },
    { id: 'film-buff', name: 'Film buff', blurb: 'Award winners, the best of each decade and famous studios.', coverRow: 'best-picture-winners' },
    { id: 'everything', name: 'Everything', blurb: 'Tiles for services and genres, then rows of titles.', coverRow: '4k-showcase-movies' },
  ];

  // A wish: a row id, or { c: category, t: type, id: pattern } for every row that fits. [name, ...wishes] renames the first match.
  const cat = (c, t, id) => ({ c, t, id });
  const PLANS = {
    family: { rows: [['Family movie night', 'family-movies'], ['Shows for kids', 'kids-series'], 'pixar', cat('kids-family'), ['Animated films', 'genre-animation'], 'studio-ghibli', ['Adventures', 'genre-adventure'], ['Fantasy worlds', 'genre-fantasy']] },
    anime: { rows: ['anime-series', 'anime-movies', 'studio-ghibli', cat('anime'), ['More animation', 'genre-animation'], 'sci-fi-series', ['Fantasy worlds', 'genre-fantasy']] },
    movies: { d: 1, rows: ['trending-movies', '4k-showcase-movies', 'mind-bending-movies', ['Action', 'genre-action'], ['Comedy', 'genre-comedy'], ['Thrillers', 'genre-thriller'], ['Horror', 'genre-horror'], ['Romance', 'genre-romance'], 'best-of-the-90s'] },
    series: { rows: ['trending-series', { g: 'Streaming services', of: [cat('streaming', 'series')] }, ['Award-winning dramas', 'emmy-best-drama'], 'sci-fi-series', '4k-showcase-series', 'anime-series'] },
    'film-buff': { rows: ['best-picture-winners', { g: 'Decades', shape: 'square', of: [cat('decades', 'movie')] }, { g: 'Studios', shape: 'square', of: [cat('studios', 'movie')] }, 'mind-bending-movies', ['Mysteries', 'genre-mystery'], ['Crime', 'genre-crime'], ['Westerns', 'genre-western'], ['Documentaries', 'genre-documentary']] },
    everything: { rows: [
      { g: 'Discover', of: [['Trending films', 'trending-movies'], ['Trending shows', 'trending-series'], ['4K showcase', '4k-showcase-movies'], ['Anime', 'anime-series'], ['Family', 'family-movies'], ['Award winners', 'best-picture-winners']] },
      { g: 'Streaming services', of: [cat('streaming')] },
      { g: 'Genres', shape: 'poster', of: [cat('genres')] },
      'trending-movies', 'trending-series', 'mind-bending-movies', 'sci-fi-series', 'anime-movies', 'studio-ghibli', 'best-of-the-90s', ['Award-winning dramas', 'emmy-best-drama']] },
  };
  // Where to look when none of the wishes exist.
  const TYPE = { movies: 'movie', 'film-buff': 'movie', series: 'series' };

  function build(id, index) {
    const about = LIST.find((x) => x.id === id), plan = PLANS[id]; if (!about) throw new Error('There is no starting point by that name.');
    const pool = (index && Array.isArray(index.catalogs) ? index.catalogs : []).filter((c) => c && /^[a-z0-9-]+$/.test(c.id || '') && c.count !== 0);
    const rows = [], gs = {}, used = new Set();
    // Each block (a tile group, or the loose rows) holds a library row once; a tile and a row may share one.
    function add(wishes, group) {
      const where = group || '';
      for (const w of wishes) {
        const [name, ...want] = Array.isArray(w) ? w : ['', w];
        const hits = want.flatMap((x) => (typeof x === 'string' ? pool.filter((c) => c.id === x) : pool.filter((c) => c.category === x.c && (!x.t || c.type === x.t) && (!x.id || x.id.test(c.id)))));
        for (const c of hits) {
          if (used.has(`${where}/${c.id}`)) continue;
          used.add(`${where}/${c.id}`);
          rows.push({ i: group ? Q.slug(`${group} ${c.id}`) : c.id, n: name || c.name || c.id, t: c.type === 'series' ? 'series' : 'movie', s: [c.id], ...(group ? { g: group } : {}) });
        }
      }
    }
    for (const w of plan.rows) { if (w && w.g) { add(w.of, w.g); if (w.shape && rows.some((r) => r.g === w.g)) gs[w.g] = w.shape; } else add([w]); }
    if (!rows.length) {
      const fit = pool.filter((c) => !TYPE[id] || c.type === TYPE[id]), from = fit.length ? fit : pool, first = from.filter((c) => c.default);
      add((first.length ? first : from).slice(0, 6).map((c) => c.id));
    }
    return { state: Q.cleanState({ v: 1, n: about.name, rows, gs, ...(plan.d ? { d: 1 } : {}) }), covers: {} };
  }

  return { LIST, build };
});
