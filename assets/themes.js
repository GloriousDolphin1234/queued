/* Queued themes: one look for every cover on the screen, so a whole home screen reads as one designed set.
 * A theme is a style from tiles.js, a run of hand-picked colours and one way to set the name. A look is what the visitor picked:
 * { theme, colour, font } (colour '' as designed), or { theme: 'match', cover } made from one of their own covers.
 *   coverFor(theme or look, row, i, total, { defaults, posters, colour, font, shape }) -> a cover (fields: QueuedTiles.FIELDS)
 * Colours walk along the run and back again, so neighbours are related, never the same, and adding a row moves no other row's colour.
 * Pure functions, no DOM, no network. Classic script (window.QueuedThemes) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./tiles.js'), () => require('./covers.js'));
  else root.QueuedThemes = factory(() => root.QueuedTiles, () => root.QueuedCovers);
})(typeof self !== 'undefined' ? self : this, function (tiles, covers) {
  'use strict';

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), D = Math.PI / 180;
  const HEX = /^#[0-9a-f]{6}$/;
  const isHex = (v) => typeof v === 'string' && HEX.test(v.toLowerCase());

  // ---- Colour, in OKLCH: lightness 0 to 1, strength, hue in degrees ----
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const gam = (v) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
  function lch(hex) {
    const [r, g, b] = rgb(hex).map(lin), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A) / D];
  }
  function hexOf(L, C, h) {
    for (;; C *= 0.92) {
      const a = C * Math.cos(h * D), b = C * Math.sin(h * D), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      if (C < 0.004 || c.every((v) => v > -0.002 && v < 1.002)) return '#' + c.map((v) => gam(v).toString(16).padStart(2, '0')).join('');
    }
  }
  const tone = (hex, L, k = 1) => { const [, C, h] = lch(hex); return hexOf(L, C * k, h); };
  const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
  const light = (hex) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // The same ink, moved away from the ground until it reads.
  function inkOn(ground, ink, least = 4.5) {
    if (contrast(ground, ink) >= least) return ink;
    const [L, C, h] = lch(ink), up = contrast(ground, '#ffffff') > contrast(ground, '#000000');
    for (let l = L; l >= 0 && l <= 1; l += up ? 0.02 : -0.02) { const c = hexOf(l, C, h); if (contrast(ground, c) >= least) return c; }
    return up ? '#ffffff' : '#000000';
  }

  /* ---- The themes ----
   * run: the colours, one entry per tile, walked there and back. main: the field that carries the colour. keep: fields a chosen colour leaves alone.
   * set: the layout. logo: what changes on a cover that shows a service's logo. font: as designed; fonts: lettering that also suits it.
   * stills: filled with pictures from the row's own titles. plain: a theme without colour, which Surprise me leaves that way. */
  const A = (list) => list.map(([accent, accent2, bg]) => ({ accent, ...(accent2 ? { accent2 } : {}), ...(bg ? { bg } : {}) }));
  const INKS = (list) => list.map(([bg, accent2]) => ({ bg, accent2 })); // a flat ground and the ink printed on it
  const LIST = [
    { id: 'poster', name: 'Big poster', note: 'Huge type on flat color', style: 'bigtype', main: 'bg', font: 'condensed', fonts: ['condensed', 'wide', 'groovy'], set: { letters: 'upper', place: 'bottom', texture: 40 }, logo: { logoSize: 60 },
      run: INKS([['#d8341c', '#fff3e2'], ['#f4b71e', '#2a1406'], ['#f3e9d6', '#c02c1a'], ['#123c8c', '#ffd9a0'], ['#0e6e5c', '#f6ecd0'], ['#f08fa8', '#4a0b22'], ['#17141a', '#f7c948']]) },
    { id: 'gradient', name: 'Gradient', note: 'Smooth color that drifts along the row', style: 'mesh', main: 'accent', font: 'grotesk', fonts: ['grotesk', 'serif', 'wide'], set: { size: 90, align: 'left', place: 'bottom', texture: 0 }, logo: {},
      run: A([['#d8324e', '#ff9d5c'], ['#c42a86', '#ff9ab0'], ['#7440d0', '#ff9ac8'], ['#4350dc', '#a0b8ff'], ['#1f6ad8', '#86d8ff'], ['#0c86a0', '#86f0d8'], ['#128a66', '#a0f0c0']]) },
    { id: 'neon', name: 'Neon', note: 'Glass tubes on a brick wall', style: 'tube', main: 'accent', font: 'tube', fonts: ['tube', 'script', 'groovy'], set: {}, logo: {},
      run: A([['#ff3d7f', '#35d9ff', '#2a1020'], ['#ff7a2a', '#ff3d8b', '#2a1410'], ['#ffc53d', '#ff5a3a', '#2a1c10'], ['#3dffb0', '#3aa0ff', '#0c2420'], ['#35c8ff', '#ff4fa0', '#0e1c30'], ['#8f7bff', '#35e0e0', '#1a1434']]) },
    { id: 'silver', name: 'Silver screen', note: 'Film stills in black and white', stills: true, plain: true, style: 'duotone', main: 'accent', font: 'serif', fonts: ['serif', 'condensed', 'script'], set: { letters: 'none', size: 66, align: 'left', place: 'bottom', texture: 20 }, logo: { size: 80 },
      run: A([['#26241f', '#f3eee2'], ['#1e2226', '#e9edf0'], ['#2a2420', '#efe6d8']]) },
    { id: 'twoinks', name: 'Two inks', note: 'Film stills printed in two colors', stills: true, style: 'duotone', main: 'accent', font: 'condensed', fonts: ['condensed', 'wide', 'groovy'], set: { letters: 'upper', size: 70, align: 'left', place: 'bottom' }, logo: { size: 100 },
      run: A([['#1b2fb8', '#ff9a84'], ['#0a3f7a', '#ffd1c0'], ['#0c5a52', '#f2f0a0'], ['#6a3a08', '#ffd884'], ['#7a1236', '#ffc24a'], ['#5a1450', '#ffb0a0']]) },
    { id: 'cinema', name: 'Evening show', note: 'Film stills in warm light', stills: true, style: 'spotlight', main: 'accent', font: 'serif', fonts: ['serif', 'condensed', 'grotesk'], set: { align: 'left', place: 'bottom' }, logo: {},
      run: A([['#e8a23c', '#b0442a', '#0d0705'], ['#e0803c', '#8a2f3a', '#0d0606'], ['#d9604a', '#a8702a', '#0d0506'], ['#e0803c', '#6a3a5a', '#0c0608']]) },
    { id: 'daylight', name: 'Daylight', note: 'A lit shape for every row, on cream', style: 'shapes', main: 'accent', keep: ['bg'], font: 'serif', fonts: ['serif', 'grotesk', 'groovy'], set: { align: 'left', place: 'bottom', texture: 25 }, logo: { logoSize: 88 },
      run: A([['#d8573a', '#f2b04a', '#f3eadb'], ['#c9862a', '#e8604a', '#f5ecd8'], ['#5c8a4a', '#e8b84a', '#eff0dd'], ['#2f7f8f', '#f0906a', '#e9efe8'], ['#4a62b0', '#f2a8a0', '#ecebf0'], ['#a8487a', '#f0b060', '#f4e8e6']]) },
    { id: 'pastel', name: 'Pastel', note: 'Soft flat color, quiet type', style: 'service', main: 'bg', font: 'grotesk', fonts: ['grotesk', 'groovy', 'serif'], set: { align: 'left', place: 'bottom', dark: 100, texture: 40 }, logo: {},
      run: ['#f5c4cb', '#f8d2b2', '#f6e5ab', '#cbe4bf', '#b9e0e0', '#c4d3f5', '#dccbf1'].map((bg) => ({ bg })) },
    { id: 'glass', name: 'Ribbed glass', note: 'Cool color behind fluted glass', style: 'mesh', main: 'accent', font: 'grotesk', fonts: ['grotesk', 'wide', 'serif'], set: { size: 90, align: 'center', place: 'middle', texture: 62, dark: 60 }, logo: {},
      run: A([['#0a7f88', '#a8f4ec'], ['#0f6f9c', '#a8ecf4'], ['#1a5fa8', '#9fe0ff'], ['#2c4cae', '#b8ccff'], ['#4a44b0', '#c8c4ff']]) },
    { id: 'mono', name: 'Black and white', note: 'Print ink and paper, no color', plain: true, style: 'bigtype', main: 'bg', font: 'wide', fonts: ['condensed', 'wide', 'serif'], set: { letters: 'upper', place: 'bottom', texture: 60 }, logo: { logoSize: 60 },
      run: INKS([['#f2efe8', '#121212'], ['#141414', '#f2efe8'], ['#cfcbc2', '#141414'], ['#2b2b2c', '#f2efe8']]) },
    { id: 'tickets', name: 'Tickets', note: 'A cinema stub for every row', style: 'ticket', main: 'accent', font: 'condensed', fonts: ['condensed', 'serif', 'mono'], set: { letters: 'upper' }, logo: {},
      run: A([['#b8352c'], ['#c9691f'], ['#c9952a'], ['#4a7a44'], ['#1f6f7b'], ['#2f4f8b'], ['#7a3a6a']]) },
    { id: 'gala', name: 'Gala', note: 'Gold laurels on velvet', style: 'laurel', main: 'accent', keep: ['accent2'], font: 'serif', fonts: ['serif', 'script', 'condensed'], set: {}, logo: {},
      run: A([['#143c30', '#e2c372'], ['#143a4a', '#e6c98a'], ['#1a2a55', '#e6c98a'], ['#3a1a4a', '#e8c88a'], ['#6a1626', '#e6bd5c'], ['#4a2414', '#e6c07a']]) },
    { id: 'blackout', name: 'Blackout', note: 'Small white type on black', plain: true, style: 'grain', main: 'accent', font: 'grotesk', fonts: ['grotesk', 'mono', 'serif', 'wide'], set: { size: 74, align: 'left', place: 'bottom', texture: 35 }, logo: { size: 85, align: 'left', place: 'bottom' },
      run: A([['#ffffff', '', '#0e0e10'], ['#a3abba', '', '#15171b'], ['#dcdfe6', '', '#111113']]) },
  ];
  const byId = new Map(LIST.map((t) => [t.id, t]));
  const fontIds = () => Object.keys(covers().type.FONTS), isFont = (id) => typeof id === 'string' && fontIds().includes(id);

  // There and back again: 0 1 2 3 2 1 0 1 ...
  const walk = (i, n) => { if (n < 2) return 0; const p = 2 * (n - 1), k = ((i % p) + p) % p; return k < n ? k : p - k; };

  // A theme's run in another colour: every entry keeps its lightness and its place, the hue becomes the chosen one, fanned out a little.
  // A theme without colour takes some on first.
  function recolour(t, hex) {
    const [, C, h] = lch(hex.toLowerCase()), n = t.run.length, k = Math.min(1.15, C / 0.15), keep = t.keep || [], hue = ((h % 360) + 360) % 360, spread = t.plain ? 16 : hue > 20 && hue < 130 ? 22 : 40; // warm colours turn to mud sooner
    return t.run.map((e, j) => {
      const own = lch(e[t.main])[2], fan = n > 1 ? (j / (n - 1) - 0.5) * spread : 0, out = {};
      for (const f of Object.keys(e)) {
        if (keep.includes(f)) { out[f] = e[f]; continue; }
        let [l, c, a] = lch(e[f]); const apart = f === t.main || c < 0.05 ? 0 : Math.max(-28, Math.min(28, (((a - own + 540) % 360) - 180) * 0.3));
        if (t.plain) { if (t.style === 'grain' && f === 'accent') l = 0.74 + j * 0.03; else if (l < 0.35 && t.style !== 'grain') l += 0.12; c = Math.max(c, l > 0.8 ? 0.035 : t.style === 'grain' && f === 'bg' ? 0.02 : 0.12); }
        out[f] = hexOf(l, c * k, h + fan + apart);
      }
      return out;
    });
  }

  // A genre picture for rows without a genre: by words, then a quiet one that no neighbour has.
  const SCENE_WORDS = [['anime', /anime/], ['scifi', /sci ?fi|space|future|4k|showcase/], ['mystery', /mind|hidden|gem|a24/], ['animation', /pixar|kids|cartoon/], ['fantasy', /ghibli/], ['family', /famil/], ['drama', /best picture|emmy|award|oscar/], ['music', /[0-9]0s/], ['adventure', /trending.*movie|popular/], ['crime', /trending/]];
  const QUIET = ['drama', 'mystery', 'romance', 'history', 'music', 'documentary'];

  const read = (row, d) => {
    const name = String((row && (row.name || row.n)) || d.title || '').trim(), s = (row && row.s) || (row && row.id ? [row.id] : []), T = tiles();
    const got = d.theme || d.service || d.scene ? d : T && T.suggest ? T.suggest({ name, sources: s, group: (row && (row.group || row.g)) || '' }) : {};
    return { name, plain: got.service === 'none', service: got.service === 'none' ? '' : got.service ? got.service : (T && T.serviceOnly && T.serviceOnly(name)) || '', scene: got.scene || '' };
  };
  const STILLS = { collage: 1, spotlight: 1, duotone: 1 };
  const CASELESS = { script: 1, groovy: 1 }; // capitals of these are not made to stand side by side

  /* theme: an id, a theme of LIST or a look. opt: { defaults: QueuedTiles.suggest(row), posters, shape, colour, font, stills }.
   * stills: false says that no film stills may be used (ready-made files): this project's own scenes stand in for them. */
  function coverFor(theme, row, i, total, opt = {}) {
    const look = theme && typeof theme === 'object' && !theme.run ? theme : { theme: theme && theme.id ? theme.id : theme };
    const me = read(row, opt.defaults || {}), at = Number.isInteger(i) ? i : 0, colour = opt.colour || look.colour, font = opt.font || look.font;
    if (look.theme === 'match' && look.cover) return match(look.cover, me, at, { ...opt, colour, font });
    const t = byId.get(look.theme) || LIST[0], run = isHex(colour) ? recolour(t, colour) : t.run;
    let c = { theme: t.style, font: t.font, ...t.set, ...run[walk(at, run.length)], ...(me.service ? { ...t.logo, service: me.service } : me.plain ? { service: 'none' } : {}), showTitle: !me.service };
    if (isFont(font)) c.font = font;
    if (CASELESS[c.font]) c.letters = 'none';
    if (t.style === 'bigtype' && c.letters === 'none' && !me.service) Object.assign(c, { size: 86, align: 'center', place: 'middle' }); // slanted letters need air at the edges
    if (t.style === 'bigtype') c.accent2 = inkOn(c.bg, c.accent2, 3.2);
    if (t.style === 'shapes') c.emblem = emblem(me, at);
    if (t.stills && opt.stills === false) c = drawn(c, me, at);
    return tidy(c, me, opt);
  }
  function sceneOf(me, i) {
    const text = me.name.toLowerCase().replace(/[-_]/g, ' '), hit = me.service ? null : SCENE_WORDS.find(([, re]) => re.test(text));
    return me.scene || (hit ? hit[0] : QUIET[((i % QUIET.length) + QUIET.length) % QUIET.length]);
  }
  // Our own scene in a still's place, in the same two inks. A logo stands alone on it only when the cover carries no name.
  function drawn(c, me, i) {
    const { bg, accent, accent2, texture, size, ...x } = c;
    return { ...x, theme: 'scene', scene: sceneOf(me, i), tint: c.theme === 'spotlight' ? [accent2, accent] : [accent, accent2], showTitle: true, bare: !!me.service };
  }
  // A drawing for every row: by words, or the next one of a set that names nothing.
  const EMBLEM_WORDS = [['pulse', /trending.*(series|show|tv)/], ['rise', /trending|popular|top \d|\bnew\b|latest/], ['screen', /4k|uhd|hdr/], ['bloom', /anime.*(movie|film)|ghibli|roman/], ['bands', /anime/], ['rays', /emmy/], ['laurel', /award|oscar|best picture|winner|globe/], ['arches', /mind|dream|surreal|psycholog|thriller/], ['planet', /sci ?fi|space|future/],
    ['blocks', /pixar|toy|cartoon|animat/], ['rocket', /kids|adventure/], ['house', /famil|home/], ['prism', /gem|hidden/], ['reel', /[0-9]0s|classic|cinema|a24|documentar/], ['stack', /fantas|fairy/], ['door', /horror/], ['party', /comed|party/], ['eye', /myster|crime|detective|\bsp(y|ies)\b/], ['flame', /action|\bwar\b/], ['heart', /love|favou?rit|watch ?list|my list/]];
  const ANY = ['orbs', 'planet', 'reel', 'prism', 'stack', 'bands', 'screen'];
  function emblem(me, i) {
    const text = me.name.toLowerCase().replace(/[-_]/g, ' '), hit = me.service ? null : EMBLEM_WORDS.find(([, re]) => re.test(text));
    return hit ? hit[0] : ANY[((i % ANY.length) + ANY.length) % ANY.length];
  }
  // Clean values only, in the order of FIELDS.
  function tidy(c, me, opt) {
    const { bare, ...x } = c, posters = STILLS[c.theme] && Array.isArray(opt.posters) ? opt.posters.slice(0, 9) : undefined, all = { ...x, title: bare ? undefined : me.name, posters, shape: opt.shape }, T = tiles();
    return T && T.tidy ? T.tidy(all) : Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined && v !== ''));
  }

  // ---- Make the others match this one ----
  const LAYOUT = ['font', 'size', 'align', 'place', 'letters', 'accent', 'accent2', 'bg', 'tint', 'texture', 'dark', 'logoSize', 'era'];
  // What tiles.js starts from when a cover names no colour: the service's own, or one of the style's palettes, drawn by the cover's seed.
  const BRAND = { netflix: '#c4101c', disney: '#1f62c8', prime: '#1478d8', hulu: '#10995a', peacock: '#5a4aa8', hbomax: '#5236c8', hbo: '#4a4f5e', appletv: '#6b7180', paramount: '#0b5cff', crunchyroll: '#ec6410', mubi: '#1c40d8', starz: '#0f7a80', youtube: '#d8152a', tubi: '#7a1cf0', plex: '#c98a08', itvx: '#0f8790' };
  function draws(seed) { // the random numbers of tiles.js
    let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const known = (id) => { const T = tiles(), C = covers(); return T.STYLES.some((s) => s.id === id) || (C.THEMES || []).some((s) => s.id === id); };
  /* A look that carries this cover's style, colours, lettering and layout, but not its words or picture. seed: the cover's own (cover.seed or its
   * title), needed when it names no colour. Null for a community cover: those belong to their makers and are not taken apart. */
  function fromCover(cover) {
    if (!cover || typeof cover !== 'object' || cover.community || !known(cover.theme)) return null;
    const T = tiles(), all = T.tidy(cover), out = { theme: all.theme }; for (const k of LAYOUT) if (all[k] !== undefined) out[k] = all[k];
    const full = (v) => (/^#[0-9a-f]{3}$/.test(v) ? v.replace(/[0-9a-f]/g, '$&$&') : v); for (const k of ['accent', 'accent2', 'bg']) if (out[k]) out[k] = full(out[k]);
    if (out.tint) out.tint = out.tint.map((v) => full(v.toLowerCase()));
    const service = all.service && all.service !== 'none' ? all.service : all.service ? '' : T.serviceOnly(all.title || ''), style = all.theme, logo = service && !['wall', 'scene', 'photo', 'laurel', 'decade', 'service'].includes(style);
    if (style === 'decade' && !out.era) { const m = /\b(?:19|20)?([0-9])0'?s\b/i.exec(all.title || ''); if (m && T.ERAS.some((e) => e.id === `${m[1]}0s`)) out.era = `${m[1]}0s`; }
    if (!out.accent && !out.tint && T.PALETTES[style] && !['scene', 'service', 'photo', 'decade'].includes(style) && !(style === 'bigtype' && out.bg)) {
      const seed = cover.seed == null || cover.seed === '' ? all.title || '' : cover.seed, r = draws(`${seed}|${style}${all.shuffle ? `|${all.shuffle}` : ''}`), first = r(), list = T.PALETTES[style], [a, b] = list[Math.floor((style === 'wall' ? r() : first) * list.length)] || [];
      if (logo && BRAND[service]) out.accent = BRAND[service]; else if (a) { out.accent = a; if (b && !out.accent2) out.accent2 = b; }
    }
    return { theme: 'match', cover: out };
  }
  function match(cover, me, i, opt) {
    let c = {}; const T = tiles(), id = known(cover.theme) ? cover.theme : LIST[0].style; for (const k of LAYOUT) if (cover[k] !== undefined) c[k] = cover[k];
    if (isHex(opt.colour)) {
      const e = {}; for (const f of ['accent', 'accent2', 'bg']) if (isHex(c[f])) e[f] = c[f]; const main = id === 'bigtype' && e.bg ? 'bg' : 'accent'; if (!e[main]) e[main] = '#c2571a';
      delete c.tint; Object.assign(c, recolour({ run: [e], main, keep: id === 'laurel' ? ['accent2'] : [] }, opt.colour)[0]);
    }
    if (isFont(opt.font)) { c.font = opt.font; if (CASELESS[c.font]) c.letters = 'none'; }
    if (id === 'bigtype' && c.accent2) c.accent2 = inkOn(c.bg || c.accent || '#ff5a2a', c.accent2, 3);
    if (me.service) { // styles that have no place for a logo hand it to the plain one
      const own = T.STYLES.some((s) => s.id === id) && !['scene', 'photo'].includes(id), accent = c.accent || (c.tint && c.tint[0]);
      return tidy(own ? { ...c, theme: id, service: me.service, showTitle: false } : { theme: 'service', service: me.service, showTitle: false, ...(accent ? { accent } : {}), ...(c.logoSize ? { logoSize: c.logoSize } : {}) }, me, opt);
    }
    c = { ...c, theme: id, showTitle: true }; if (id === 'scene') c.scene = sceneOf(me, i); if (id === 'shapes') c.emblem = emblem(me, i);
    return tidy(c, me, opt);
  }

  // ---- Surprise me ----
  const COLOURS = [['Red', '#d8342c'], ['Orange', '#e8702a'], ['Gold', '#d9a02a'], ['Green', '#2f9a5c'], ['Teal', '#12908e'], ['Blue', '#2a6fd6'], ['Indigo', '#4a48c8'], ['Plum', '#93388f'], ['Rose', '#dc3f78']].map(([name, hex]) => ({ name, hex }));
  // seed: anything. last: the look on screen now, whose theme never comes up again right away. Half the time the theme's own colours stay.
  function surprise(seed, last) {
    const r = draws(`${seed}|surprise`), pick = (l) => l[Math.floor(r() * l.length)]; r();
    const t = pick(LIST.filter((x) => x.id !== (last && last.theme))), colour = t.plain || r() < 0.5 ? '' : pick(COLOURS).hex, font = r() < 0.5 ? t.font : pick(t.fonts);
    return { theme: t.id, colour, font };
  }

  // ---- A look as a short code: neon, neon.d8342c, neon..script, or match.tube.aff3d7f.b35d9ff.s90 ----
  const CODE = { a: 'accent', b: 'accent2', g: 'bg', t: 'tint', f: 'font', s: 'size', l: 'align', p: 'place', c: 'letters', x: 'texture', d: 'dark', o: 'logoSize', e: 'era' }, NUM = ['size', 'texture', 'dark', 'logoSize'];
  function pack(look) {
    if (!look || typeof look !== 'object') return '';
    const colour = isHex(look.colour) ? look.colour.slice(1).toLowerCase() : '', font = isFont(look.font) ? look.font : '';
    if (look.theme === 'match') {
      const c = look.cover && known(look.cover.theme) ? tiles().tidy(look.cover) : null; if (!c) return '';
      if (font) c.font = font;
      return ['match', c.theme, ...Object.entries(CODE).filter(([, f]) => c[f] !== undefined).map(([k, f]) => k + (f === 'tint' ? c.tint.map((v) => v.slice(1).toLowerCase()).join('') : String(c[f]).replace('#', '')))].join('.');
    }
    const t = byId.get(look.theme); if (!t) return '';
    return [t.id, colour, font === t.font ? '' : font].join('.').replace(/\.+$/, '');
  }
  // The look, or null when any part of the code is not exactly what pack writes.
  function unpack(text) {
    if (typeof text !== 'string' || text.length > 200 || !/^[a-z0-9.-]+$/.test(text)) return null;
    const [id, ...rest] = text.split('.'); let look;
    if (id === 'match') {
      const c = { theme: rest.shift() }; if (!known(c.theme)) return null;
      for (const part of rest) {
        const f = has(CODE, part[0]) ? CODE[part[0]] : '', v = part.slice(1); if (!f || has(c, f)) return null;
        if (f === 'tint') { if (!/^[0-9a-f]{12}$/.test(v)) return null; c.tint = [`#${v.slice(0, 6)}`, `#${v.slice(6)}`]; }
        else if (['accent', 'accent2', 'bg'].includes(f)) { if (!/^[0-9a-f]{6}$/.test(v)) return null; c[f] = `#${v}`; }
        else if (NUM.includes(f)) { if (!/^\d{1,3}$/.test(v)) return null; c[f] = Number(v); } else c[f] = v;
      }
      look = { theme: 'match', cover: c };
    } else {
      if (!byId.has(id) || rest.length > 2 || (rest[0] && !/^[0-9a-f]{6}$/.test(rest[0])) || (rest[1] && !isFont(rest[1]))) return null;
      look = { theme: id, colour: rest[0] ? `#${rest[0]}` : '', font: rest[1] || byId.get(id).font };
    }
    return pack(look) === text ? look : null;
  }

  // ---- Does it read? Works out ink and ground from the fields, the way tiles.js draws them, at the hardest place under the name. ----
  function reads(c) {
    const a = c.accent || '#5a45d6', b = c.accent2 || tone(a, 0.86, 0.75), v = (c.dark == null ? 50 : c.dark) / 50, L = (h) => lch(h)[0], on = (bg, dark, pale) => (L(bg) > 0.66 ? dark : pale), out = (ink, ground) => ({ ink, ground, ratio: contrast(ink, ground) });
    const S = {
      grain: () => { const bg = c.bg || '#0b0d0e'; return out(on(bg, '#141210', '#f1eee7'), mix(bg, a, 0.2 * (2 - v))); },
      bigtype: () => { const bg = c.bg || a; return out(c.accent2 || on(bg, tone(bg, 0.17, 0.8), tone(bg, 0.96, 0.4)), bg); },
      service: () => { const bg = c.bg || (c.accent ? mix(a, '#000000', 0.88) : '#06070c'); return out(on(bg, '#17131c', '#ffffff'), mix(bg, a, Math.min(1, 0.4 * (2 - v)))); },
      mesh: () => out('#ffffff', c.place === 'middle' ? mix(tone(a, 0.66, 1.1), tone(a, 0.12), Math.min(1, 0.16 * v + 0.04)) : mix(tone(a, 0.6, 1.1), tone(a, 0.12), Math.min(1, 0.42 * v))),
      tube: () => out(tone(a, 0.97, 0.32), mix(tone(c.bg || a, 0.29), a, 0.45)),
      duotone: () => { const dark = c.bg || tone(a, 0.26); return out(Math.abs(L(dark) - L(b)) < 0.33 ? on(dark, tone(a, 0.3, 1.1), '#fffaf2') : b, mix(b, dark, Math.min(1, 0.76 * v))); },
      spotlight: () => out('#fff8ee', mix('#ffffff', c.bg || '#07060a', Math.min(1, 0.6 * v))),
      collage: () => { const bg = c.bg || tone(a, 0.35, 0.9); return out(on(bg, '#15110f', '#fffaf2'), mix(bg, a, 0.4)); },
      ticket: () => out(tone(a, 0.27), c.accent2 || '#f6ead2'),
      marquee: () => out('#17120f', '#e6c88e'),
      laurel: () => { const bg = c.bg || tone(a, 0.2, 0.9), pale = L(bg) > 0.62; return out(tone(c.accent2 || '#e6bd5c', pale ? 0.5 : 0.64), pale ? bg : mix(bg, tone(a, 0.42, 1.1), 0.6)); },
      shapes: () => { const bg = c.bg || tone(a, 0.24, 0.8); return out(L(bg) > 0.62 ? tone(bg, 0.2, 1.2) : tone(b, 0.965, 0.35), mix(bg, a, 0.35)); },
      wall: () => { const l = light(a); return out('#ffffff', l > 0.1 ? mix(a, '#000000', 0.5) : mix(a, '#ffffff', 0.15)); },
      scene: () => out('#ffffff', mix('#ffffff', '#000000', Math.min(1, 0.62 * v))),
    };
    return (has(S, c.theme) ? S[c.theme] : S.scene)();
  }
  // The colours of a look, for a small preview.
  const swatches = (look) => { const t = byId.get(look && look.theme); return t ? (isHex(look.colour) ? recolour(t, look.colour) : t.run).map((e) => e[t.main]) : look && look.cover ? [look.cover.bg || look.cover.accent].filter(Boolean) : []; };

  return { LIST, COLOURS, coverFor, surprise, fromCover, pack, unpack, reads, contrast, swatches };
});
