/* Queued starters: ready-made builds to begin from. Each one names the library rows it would like and takes those that exist,
 * so a renamed or missing row never breaks a starter. Classic script (window.QueuedStarters) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.QueuedStarters = factory(root.QueuedEngine);
})(typeof self !== 'undefined' ? self : this, function (Q) {
  'use strict';

  // coverRow is the library row whose artwork stands for the starter.
  const LIST = [
    { id: 'movies', name: 'Movie night', blurb: 'Films only. Pick a mood, or start with what is popular.', coverRow: 'trending-movies' },
    { id: 'series', name: 'Series binge', blurb: 'Shows only, with your streaming services up top.', coverRow: 'trending-series' },
    { id: 'family', name: 'Family', blurb: 'Bright, friendly and safe for the kids.', coverRow: 'family-movies' },
    { id: 'anime', name: 'Anime fan', blurb: 'Series, films and Studio Ghibli.', coverRow: 'anime-series' },
    { id: 'film-buff', name: 'Film buff', blurb: 'Award winners, great decades and famous studios.', coverRow: 'best-picture-winners' },
    { id: 'everything', name: 'Everything', blurb: 'Discover, services, genres and rows for everyone.', coverRow: '4k-showcase-movies' },
  ];

  // Screens people shared with the community. Only their layout is used here: headings, order, subjects and shapes, filled by Queued's own
  // rules and covers. The rows are in assets/community-setups.json, fetched when one is picked. maker: a name to show, hidden while empty.
  // peek: the covers on the card, [{ group, shape, wear, rows: [[name, ...sources]] }]. How to have one removed: THIRD_PARTY.md.
  const COMMUNITY = [
    { id: 'community-people', name: 'Services, genres and people', blurb: 'Services, directors, actors, studios and lists.', maker: '', peek: [{ group: 'Streaming services', wear: 'glass', rows: [['Netflix', '~series.s-netflix'], ['Disney+', '~series.s-disney-plus'], ['Apple TV', '~series.s-apple-tv']] }, { group: 'Directors', shape: 'poster', rows: [['Christopher Nolan', '~movie.p-christopher-nolan'], ['Steven Spielberg', '~movie.p-steven-spielberg'], ['David Fincher', '~movie.p-david-fincher'], ['Quentin Tarantino', '~movie.p-quentin-tarantino'], ['Ridley Scott', '~movie.p-ridley-scott']] }] },
    { id: 'community-networks', name: 'Services and networks', blurb: 'Services, genres, decades, studios and TV networks.', maker: '', peek: [{ group: 'Networks', wear: 'poster', rows: [['ABC', '~series.u-abc'], ['Adult Swim', '~series.u-adult-swim'], ['BBC', '~series.u-bbc']] }, { group: 'Genres', shape: 'poster', wear: 'daylight', rows: [['Action', '~movie.g-action'], ['Adventure', '~movie.g-adventure'], ['Animation', '~movie.g-animation'], ['Comedy', '~movie.g-comedy'], ['Crime', '~movie.g-crime']] }] },
    { id: 'community-anime', name: 'Anime by genre and studio', blurb: 'Anime sorted by studio, genre and decade.', maker: '', peek: [{ group: 'Anime by genre', wear: 'gradient', rows: [['Action', '~series.g-anime.g-action'], ['Adventure', '~series.g-anime.g-adventure'], ['Comedy', '~series.g-anime.g-comedy']] }, { group: 'Anime studios', wear: 'poster', rows: [['Studio Ghibli', '~movie.u-studio-ghibli'], ['Kyoto Animation', '~series.u-kyoto-animation'], ['Madhouse', '~series.u-madhouse']] }] },
  ];

  // A wish: a row id, { c: category, t: type } for every row that fits, or [name, wish, cover, shape] to name the first match,
  // give it a cover and, on a loose row, its own card shape. A heading: { g: name, of: wishes, shape: tile shape, look: cover all its tiles start from }.
  const cat = (c, t) => ({ c, t });
  const wide = (name, id) => [name, id, null, 'wide'];
  // Short hand-picked rows made of titles that are in the library too: [IMDb id, name, year, m or s].
  const FIRST = { m: [['tt0877057', 'Death Note', 2006, 's'], ['tt0245429', 'Spirited Away', 2001, 'm'], ['tt1355642', 'Fullmetal Alchemist: Brotherhood', 2009, 's'], ['tt5311514', 'Your Name.', 2016, 'm'], ['tt0213338', 'Cowboy Bebop', 1998, 's'], ['tt13706018', 'Spy x Family', 2022, 's'], ['tt2560140', 'Attack on Titan', 2013, 's'], ['tt4508902', 'One Punch Man', 2015, 's'], ['tt0119698', 'Princess Mononoke', 1997, 'm'], ['tt9335498', 'Demon Slayer: Kimetsu no Yaiba', 2019, 's']] };
  const BATTLES = { m: [['tt12343534', 'Jujutsu Kaisen', 2020, 's'], ['tt9335498', 'Demon Slayer: Kimetsu no Yaiba', 2019, 's'], ['tt0388629', 'One Piece', 1999, 's'], ['tt2560140', 'Attack on Titan', 2013, 's'], ['tt13616990', 'Chainsaw Man', 2022, 's'], ['tt21209876', 'Solo Leveling', 2024, 's'], ['tt10233448', 'Vinland Saga', 2019, 's'], ['tt0988824', 'Naruto: Shippuden', 2007, 's'], ['tt2098220', 'Hunter x Hunter', 2011, 's'], ['tt30217403', 'Dandadan', 2024, 's'], ['tt0107692', 'Ninja Scroll', 1993, 'm']] };
  const TISSUES = { m: [['tt5323662', 'A Silent Voice: The Movie', 2016, 'm'], ['tt0095327', 'Grave of the Fireflies', 1988, 'm'], ['tt2140203', 'Wolf Children', 2012, 'm'], ['tt5311514', 'Your Name.', 2016, 'm'], ['tt31711040', 'Look Back', 2024, 'm'], ['tt0983213', '5 Centimeters per Second', 2007, 'm'], ['tt16428256', 'Suzume', 2022, 'm'], ['tt9426210', 'Weathering with You', 2019, 'm']] };
  const PLANS = {
    movies: { d: 1, rows: [
      'trending-movies',
      { g: 'Pick a mood', shape: 'poster', look: { theme: 'duotone' }, of: [
        ['Action', 'genre-action', { accent: '#7a1236', accent2: '#ffc24a' }], ['Comedy', 'genre-comedy', { accent: '#c4472a', accent2: '#ffe08a' }], ['Thriller', 'genre-thriller', { accent: '#0c5a52', accent2: '#f2f0a0' }],
        ['Romance', 'genre-romance', { accent: '#8a1f5c', accent2: '#ffd1e0' }], ['Horror', 'genre-horror', { accent: '#5a1010', accent2: '#ff9a6a' }], ['Fantasy', 'genre-fantasy', { accent: '#4a1a8c', accent2: '#5ff0c0' }], ['Mystery', 'genre-mystery', { accent: '#1b2fb8', accent2: '#ff8f7a' }]] },
      wide('Big screen showcase', '4k-showcase-movies'), 'mind-bending-movies', wide('Back to the 90s', 'best-of-the-90s')] },
    series: { rows: [
      'trending-series',
      { g: 'Streaming services', of: [cat('streaming', 'series')] },
      wide('Award-winning dramas', 'emmy-best-drama'),
      ['Sci-fi worlds', 'sci-fi-series'], wide('Looks amazing in 4K', '4k-showcase-series'), 'anime-series'] },
    family: { rows: [
      ['Movie night', 'family-movies'],
      { g: 'Pick a world', look: { theme: 'shapes' }, of: [
        ['Pixar', 'pixar', { emblem: 'blocks', accent: '#2f7de0' }], ['Studio Ghibli', 'studio-ghibli', { emblem: 'forest', accent: '#2f9a6a' }], ['Cartoons', 'genre-animation', { emblem: 'party', accent: '#d8528a' }],
        ['Adventures', 'genre-adventure', { emblem: 'rocket', accent: '#e07a2a' }], ['Magic and dragons', 'genre-fantasy', { emblem: 'planet', accent: '#7a4fd8' }]] },
      ['Shows for kids', 'kids-series'], cat('kids-family'), wide('Pixar', 'pixar'), ['Big adventures', 'genre-adventure']] },
    anime: { rows: [
      'anime-series',
      { g: 'Explore', look: { theme: 'spotlight' }, of: [
        ['Films', 'anime-movies', { accent: '#e0705a', accent2: '#a86ae0' }], ['Studio Ghibli', 'studio-ghibli', { accent: '#58b58a', accent2: '#2a5a9a' }],
        ['Big battles', BATTLES, { accent: '#d8463c', accent2: '#e0a040' }], ['Have tissues ready', TISSUES, { accent: '#5b8fe8', accent2: '#d04a7a' }]] },
      ['New to anime? Start here', FIRST], wide('Anime films', 'anime-movies'), 'studio-ghibli'] },
    'film-buff': { rows: [
      'best-picture-winners',
      { g: 'Decades and studios', look: { theme: 'bigtype' }, of: [
        ['Best of the 80s', 'best-of-the-80s', { theme: 'decade', era: '80s' }], ['A24', 'a24', { accent: '#e9e2d2' }], ['Best of the 90s', 'best-of-the-90s', { theme: 'decade', era: '90s' }], ['Studio Ghibli', 'studio-ghibli', { accent: '#0f6b4a' }], ['Pixar', 'pixar', { accent: '#1f4fe0' }]] },
      wide('Films that bend your mind', 'mind-bending-movies'),
      { g: 'Deep cuts', shape: 'poster', look: { theme: 'spotlight' }, of: [['Mystery', 'genre-mystery', { accent: '#5b8fe8' }], ['Crime', 'genre-crime', { accent: '#d8463c' }], ['Westerns', 'genre-western', { accent: '#e0a040' }], ['Documentaries', 'genre-documentary', { accent: '#58b58a' }], ['Drama', 'genre-drama', { accent: '#a86ae0' }]] },
      ['Crime classics', 'genre-crime'], wide('True stories', 'genre-documentary')] },
    everything: { rows: [
      { g: 'Discover', of: ['trending-movies', 'trending-series', '4k-showcase-movies', 'best-picture-winners', 'mind-bending-movies', 'anime-series', 'best-of-the-90s', 'family-movies'] },
      { g: 'Streaming services', of: [cat('streaming')] },
      'trending-movies', 'trending-series',
      { g: 'Genres', shape: 'poster', of: [cat('genres')] },
      wide('4K showcase', '4k-showcase-movies'), 'sci-fi-series', 'anime-movies', wide('Award-winning dramas', 'emmy-best-drama')] },
  };
  // Where to look when none of the wishes exist.
  const TYPE = { movies: 'movie', 'film-buff': 'movie', series: 'series' };

  function build(id, index) {
    const about = LIST.find((x) => x.id === id), plan = PLANS[id]; if (!about) throw new Error('There is no starting point by that name.');
    const pool = (index && Array.isArray(index.catalogs) ? index.catalogs : []).filter((c) => c && /^[a-z0-9-]+$/.test(c.id || '') && c.count !== 0);
    const rows = [], gs = {}, covers = {}, used = new Set();
    // Each block (a tile group, or the loose rows) holds a library row once; a tile and a row may share one.
    function add(wishes, group, look) {
      const where = group || '';
      for (const w of wishes) {
        const [name, x, cover, shape] = Array.isArray(w) ? w : ['', w];
        if (x.m) { if (!pool.length) continue; const i = Q.slug(group ? `${group} ${name}` : name); rows.push({ i, n: name, t: x.m.filter((m) => m[3] === 'm').length > x.m.length / 2 ? 'movie' : 'series', s: [], m: x.m, ...(group ? { g: group } : {}) }); if (look || cover) covers[i] = { showTitle: true, ...look, ...cover }; continue; }
        const hits = typeof x === 'string' ? pool.filter((c) => c.id === x) : pool.filter((c) => c.category === x.c && (!x.t || c.type === x.t));
        for (const c of hits) {
          if (used.has(`${where}/${c.id}`)) continue;
          used.add(`${where}/${c.id}`);
          const i = group ? Q.slug(`${group} ${c.id}`) : c.id;
          rows.push({ i, n: name || c.name || c.id, t: c.type === 'series' ? 'series' : 'movie', s: [c.id], ...(shape && !group ? { a: shape } : {}), ...(group ? { g: group } : {}) });
          if (look || cover) covers[i] = { showTitle: true, ...look, ...cover };
        }
      }
    }
    for (const w of plan.rows) { if (w && w.g) { add(w.of, w.g, w.look); if (w.shape && rows.some((r) => r.g === w.g)) gs[w.g] = w.shape; } else add([w]); }
    if (!rows.length) {
      const fit = pool.filter((c) => !TYPE[id] || c.type === TYPE[id]), from = fit.length ? fit : pool, first = from.filter((c) => c.default);
      add((first.length ? first : from).slice(0, 6).map((c) => c.id));
    }
    return { state: Q.cleanState({ v: 1, n: about.name, rows, gs, ...(plan.d ? { d: 1 } : {}) }), covers };
  }

  // One setup of community-setups.json as a build. has(source) says whether the library still knows a source; what it lost is left out.
  // wears: the look of each cover, { row id: [theme, place, how many] }.
  function community(setup, has = () => true) {
    const about = COMMUNITY.find((x) => x.id === setup.id), rows = [], gs = {}, wears = {}; if (!about) throw new Error('There is no starting point by that name.');
    const row = ([n, ...from], g) => { const s = from.filter(has); return s.length ? { i: Q.slug(g ? `${g} ${n}` : n), n, t: s.every((x) => /^~series|-series$|^emmy-|^streaming-/.test(x)) ? 'series' : 'movie', s, ...(s.length > 1 ? { x: 1 } : {}), ...(g ? { g } : {}) } : null; };
    for (const b of setup.blocks) {
      if (b.row) { const r = row(b.row); if (r) rows.push(r); continue; }
      const l = b.rows.map((x) => row(x, b.group)).filter(Boolean); if (!l.length) continue; if (b.shape) gs[b.group] = b.shape;
      l.forEach((r, i) => { rows.push(r); if (b.wear) wears[r.i] = [b.wear, i, l.length]; });
    }
    return { state: Q.cleanState({ v: 1, n: about.name, rows, gs }), wears };
  }

  return { LIST, COMMUNITY, build, community };
});
