/* Whole screens arranged the way well-known services arrange theirs: which rows, in what order, in which shape, and a cover style to go with it.
 * Only the arrangement and the feel are borrowed. Names, covers and lists are Queued's own; no service made, approved or supplied any of this.
 * Classic script (window.QueuedLooks) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QueuedLooks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // rows: [name, the words that fill it, shape] or { g: heading, shape, of: [words or [name, words]] }. The words are read like anything typed in the box.
  // other: more names people type. wear: the style of the covers (see themes.js).
  const LIST = [
    { id: 'appletv', name: 'Apple TV', other: ['apple tv plus', 'apple', 'appletv', 'atv'], note: 'Big wide pictures, few rows', wear: { theme: 'gradient' }, rows: [
      ['Everyone is watching', 'Trending', 'wide'], ['Fresh this month', 'New movies', 'poster'],
      { g: 'Find your genre', shape: 'wide', of: ['Drama', 'Comedy', 'Sci-fi', 'Thriller', 'Action', 'Documentary', 'Family', 'Romance'] },
      ['Series to start tonight', 'Best drama series', 'wide'], ['Prize winners', 'Best picture winners', 'poster'], ['Future worlds', 'Sci-fi series', 'wide'], ['For the whole family', 'Family movies', 'poster'], ['True stories, well told', 'Documentaries', 'wide']] },
    { id: 'netflix', name: 'Netflix', other: ['net flix', 'netflicks'], note: 'Many wide rows, each with a mood', wear: { theme: 'poster', colour: '#d8342c' }, rows: [
      ['Everyone is talking about', 'Trending', 'wide'], ['One more episode', 'Trending series', 'wide'], ['Big this week', 'Trending movies', 'poster'], ['Twists you will not see coming', 'Mind-bending', 'wide'], ['Laugh out loud', 'Comedy series', 'wide'], ['From Korea with love', 'Korean series', 'wide'], ['Real crimes', 'True crime', 'wide'], ['Lights off', 'Horror movies', 'wide'],
      { g: 'What are you in the mood for?', shape: 'wide', of: ['Feel good', 'Scary', 'Romantic', 'Dark comedy', 'Mind-bending', 'Tearjerkers', 'Cozy'] },
      ['Anime nights', 'Anime series', 'wide'], ['Date night', 'Rom coms', 'wide'], ['Loved by few, great for many', 'Hidden gems', 'wide']] },
    { id: 'disney', name: 'Disney+', other: ['disney plus', 'disney', 'disneyplus'], note: 'Studio worlds first, then stories', wear: { theme: 'glass', colour: '#2a6fd6' }, rows: [
      { g: 'Choose a world', shape: 'wide', of: ['Disney', 'Pixar', 'Marvel', ['Lucasfilm', 'Lucasfilm'], 'Studio Ghibli', 'DreamWorks'] },
      ['Popular with everyone', 'Family movies', 'wide'], ['Heroes and villains', 'Superhero movies', 'wide'], ['Drawn to life', 'Animation movies', 'poster'], ['Sing along', 'Musicals', 'wide'], ['Once upon a time', 'Fairy tale movies', 'wide'], ['Out in nature', 'Nature documentaries', 'wide'], ['Movies you grew up with', 'Family movies 90s', 'poster'], ['Shows for small people', 'Kids series', 'wide']] },
    { id: 'max', name: 'HBO Max', other: ['hbomax', 'max', 'hbo'], note: 'Tall posters, films and prestige drama', wear: { theme: 'blackout' }, rows: [
      ['On everyone’s list', 'Trending', 'poster'], ['Series worth your evening', 'Best drama series', 'poster'],
      { g: 'Explore', shape: 'square', of: ['HBO originals', 'DC', 'Warner Bros.', 'A24', 'Studio Ghibli', 'Adult Swim'] },
      ['Great films', 'Best movies', 'poster'], ['Crime runs deep', 'Best crime series', 'poster'], ['Comedy with an edge', 'Dark comedy', 'poster'], ['Fantasy and dragons', 'Fantasy series', 'poster'], ['Films that lasted', 'Classics', 'poster'], ['Real lives', 'Documentaries', 'wide']] },
    { id: 'prime', name: 'Prime Video', other: ['amazon prime', 'amazon prime video', 'prime', 'amazon', 'primevideo'], note: 'Wide rows by kind, services in the middle', wear: { theme: 'cinema', colour: '#2a6fd6' }, rows: [
      ['Popular movies', 'Trending movies', 'wide'], ['Popular series', 'Trending series', 'wide'],
      { g: 'Your services', shape: 'wide', of: ['Netflix', 'HBO Max', 'Disney+', 'Prime Video', 'Apple TV', 'Hulu', 'Paramount+'] },
      ['Action and adventure', 'Action adventure movies', 'wide'], ['Just in', 'New movies', 'poster'],
      { g: 'Browse by kind', shape: 'wide', of: ['Action', 'Comedy', 'Drama', 'Thriller', 'Sci-fi', 'Horror', 'Family', 'Romance'] },
      ['Edge of your seat', 'Thrillers', 'wide'], ['Laughs', 'Comedy movies', 'wide'], ['Highly rated series', 'Best series', 'wide']] },
    { id: 'hulu', name: 'Hulu', other: [], note: 'Series first, tall and wide by turns', wear: { theme: 'gradient', colour: '#2f9a5c' }, rows: [
      ['Series people love', 'Trending series', 'poster'], ['Funny half hours', 'Sitcoms', 'wide'], ['Case files', 'Crime series', 'wide'], { g: 'Channels', shape: 'square', of: ['ABC', 'FX', 'NBC', 'FOX', 'Adult Swim', 'BBC'] },
      ['Movie night', 'Trending movies', 'poster'], ['Reality check', 'Reality series', 'wide'], ['Animated favourites', 'Animation series', 'wide'], ['Something scary', 'Horror movies', 'poster'], ['True stories', 'Based on a true story', 'wide']] },
    { id: 'crunchyroll', name: 'Crunchyroll', other: ['crunchy roll'], note: 'Anime from top to bottom', wear: { theme: 'twoinks', colour: '#e8702a' }, rows: [
      ['Popular anime', 'Anime', 'poster'], ['New to watch', 'New anime', 'wide'], { g: 'Pick your kind', shape: 'wide', of: ['Action anime', 'Romance anime', 'Fantasy anime', 'Comedy anime', 'Isekai', 'Mecha', 'Sports anime'] },
      ['Fans rate these highest', 'Best anime', 'poster'], ['Anime films', 'Anime movies', 'poster'], ['Quiet days', 'Slice of life anime', 'wide'], { g: 'By studio', shape: 'square', of: ['Studio Ghibli', 'MAPPA', 'Madhouse', 'Bones', 'Kyoto Animation', 'ufotable'] }, ['Where it began', '90s anime', 'poster']] },
  ];

  const plain = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, ' ').trim();
  const NAMES = LIST.flatMap((l) => [l.name, ...l.other].map((n) => [plain(n), l])).sort((a, b) => b[0].length - a[0].length);
  // Around the name of the service: words that ask for its look, words that could mean the look or a row, and words that say nothing.
  const ASKS = /\b(like|style|styled|copy|copies|copied|imitate|similar|resemble|resembles|clone|look|looks|looking|lookalike|layout|theme|themed|vibe|vibes|arrange|arranged|design|feel|feels|inspired)\b/, MAYBE = /\b(home|homepage|homescreen|screen|app|page|interface|ui|setup)\b/;
  const EMPTY = new Set('a an and the it its my me i we you your this that everything all whole screen home homescreen homepage page app make made turn into want wanna would should could can please just to be do does in of on as if is was were same way exactly kind kinda sort something more very really from with for how arranged setup thing interface ui one'.split(' '));
  /* What somebody typed -> null, or { look, sure }. sure: they asked for the look ("like Netflix"). Not sure: it could also mean a row ("Netflix home").
   * "Netflix" alone, "Netflix comedies" and "movies like Heat" are rows, so they give null. */
  function read(text) {
    const s = plain(text); if (!s) return null;
    for (const [n, look] of NAMES) {
      if (!` ${s} `.includes(` ${n} `)) continue;
      const rest = ` ${s} `.replace(` ${n} `, ' '), left = rest.replace(new RegExp(ASKS, 'g'), ' ').trim().split(/ +/).filter((w) => w && !EMPTY.has(w));
      if (ASKS.test(rest)) return { look, sure: !left.length }; return !left.length && MAYBE.test(rest) ? { look, sure: false } : null;
    }
    return null;
  }
  return { LIST, read, byId: (id) => LIST.find((l) => l.id === id) };
});
