/* The shelf beside the screen: rows, covers and styles to drag onto it. Everything here also works with a tap or the keyboard. */
(() => {
  'use strict';
  const S = window.Studio, T = window.QueuedTiles, Y = window.QueuedThemes, R = window.QueuedRules, { $, h, icon } = S, shelf = $('shelf'), bar = $('askBar');
  let tab = 'add', kind = 'Popular', all = false, sheet = false, justCarried = false;

  // ---- What is on it. Words, read the same way as the box, so each fills itself every day. ----
  const LISTS = {
    Popular: ['Trending', 'Anime', 'Hidden gems', 'Korean thrillers', '90s horror', 'Best sci-fi', 'Rom coms', 'True crime', 'Classics', 'Heist', 'Family', 'Mind-bending', 'Superheroes', 'New movies', 'Christmas', 'Based on a true story'],
    Services: () => tags('s', 40), Genres: () => tags('g', 24),
    Decades: ['2020s', '2010s', '2000s', '90s', '80s', '70s', '60s', 'Classics', 'Best of the 90s', 'Best of the 80s'],
    Anime: ['Anime', 'Best anime', 'New anime', 'Anime movies', 'Action anime', 'Romance anime', 'Fantasy anime', 'Comedy anime', '90s anime', '2000s anime', 'Studio Ghibli'],
    People: () => tags('p', 60), Studios: () => tags('u', 48), Themes: () => tags('k', 60), Countries: () => tags('c', 36),
  };
  const tags = (c, n) => (S.tags ? S.tags.tags.filter((t) => t[1].startsWith(c + '-') && t[3] + t[4] >= 12).sort((a, b) => b[3] + b[4] - a[3] - a[4]).slice(0, n).map((t) => t[2]) : null);
  const SETS = [
    ['Discover', 'wide', ['Trending movies', 'Trending series', 'Hidden gems', 'Best picture winners', 'Mind-bending', 'Anime', 'Best of the 90s', 'Family']],
    ['Streaming services', 'wide', ['Netflix', 'HBO Max', 'Disney+', 'Prime Video', 'Apple TV', 'Hulu', 'Paramount+', 'Peacock', 'Crunchyroll']],
    ['More streaming services', 'wide', ['Tubi', 'Shudder', 'MUBI', 'Criterion Channel', 'AMC+', 'Starz', 'MGM+', 'BritBox', 'Discovery+', 'HIDIVE', 'Hayu', 'Crave', 'Sky Go', 'WOW', 'SkyShowtime', 'Canal+', 'Videoland', 'NLZIET', 'JioHotstar', 'Sony LIV', 'ZEE5', 'Globoplay', 'Claro video'], 'glass'],
    ['Networks', 'wide', ['ABC', 'CBS', 'NBC', 'FOX', 'The CW', 'PBS', 'AMC', 'FX', 'Showtime', 'BBC', 'ITV', 'Channel 4', 'Adult Swim', 'Cartoon Network', 'Nickelodeon', 'Hallmark'], 'poster'],
    ['Originals', 'wide', ['Netflix originals', 'HBO originals', 'Prime Video originals', 'Apple TV originals', 'Hulu originals']],
    ['Genres', 'poster', ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Drama', 'Fantasy', 'Horror', 'Mystery', 'Romance', 'Sci-fi', 'Thriller', 'Documentary']],
    ['Decades', 'wide', ['2020s', '2010s', '2000s', '90s', '80s', '70s']],
    ['Runtime', 'wide', ['Under 95 minutes', 'Short comedies', 'Short horror', 'Short thrillers', 'Short family movies', 'Short animation', 'Over 2½ hours', 'Long dramas', 'Long action', 'Long history movies', 'Long war movies'], 'daylight'],
    ['Actors', 'poster', ['Tom Hanks', 'Zendaya', 'Denzel Washington', 'Margot Robbie', 'Leonardo DiCaprio', 'Meryl Streep', 'Pedro Pascal', 'Nicole Kidman', 'Samuel L. Jackson', 'Jackie Chan', 'Robert De Niro', 'Cate Blanchett', 'Morgan Freeman', 'Julia Roberts', 'Tom Cruise', 'Viola Davis', 'Keanu Reeves', 'Scarlett Johansson', 'Brad Pitt', 'Sandra Bullock', 'Will Smith', 'Emma Stone', 'Harrison Ford', 'Michelle Yeoh', 'Shah Rukh Khan', 'Anne Hathaway', 'Robin Williams', 'Sigourney Weaver', 'Idris Elba', 'Penélope Cruz']],
    ['Directors', 'poster', ['Christopher Nolan', 'Martin Scorsese', 'Steven Spielberg', 'Quentin Tarantino', 'Wes Anderson', 'Hayao Miyazaki', 'Alfred Hitchcock', 'Stanley Kubrick', 'Akira Kurosawa', 'Francis Ford Coppola', 'Ridley Scott', 'David Fincher', 'Tim Burton', 'Pedro Almodóvar', 'Joel Coen', 'Robert Zemeckis', 'Guillermo del Toro', 'Peter Jackson', 'John Carpenter', 'David Cronenberg', 'Steven Soderbergh', 'Ingmar Bergman', 'Clint Eastwood', 'Guy Ritchie']],
    ['Studios', 'wide', ['A24', 'Studio Ghibli', 'Pixar', 'Marvel', 'Disney', 'Warner Bros.', 'Universal', 'BBC', 'Paramount', 'Columbia', '20th Century', 'MGM', 'DreamWorks', 'Lucasfilm', 'DC', 'New Line', 'Lionsgate', 'Blumhouse', 'Searchlight', 'Focus Features', 'Miramax', 'Amblin', 'Legendary', 'Illumination', 'Sony Animation', 'Aardman']],
    ['Anime', 'wide', ['Best anime', 'New anime', 'Anime movies', 'Action anime', 'Romance anime', 'Fantasy anime', '90s anime', 'Studio Ghibli'], 'gradient'],
    ['Anime by genre', 'wide', ['Action anime', 'Adventure anime', 'Comedy anime', 'Drama anime', 'Fantasy anime', 'Romance anime', 'Sci-fi anime', 'Mystery anime', 'Horror anime', 'Crime anime', 'Family anime', 'Shounen anime', 'Shoujo anime', 'Slice of life anime', 'Isekai anime', 'Mecha anime', 'Magic anime', 'High school anime', 'Sports anime', 'Martial arts anime', 'Psychological anime', 'Superhero anime', 'Survival anime', 'Samurai anime', 'Time travel anime', 'Vampire anime'], 'gradient'],
    ['Anime by decade', 'wide', ['2020s anime', '2010s anime', '2000s anime', '90s anime', '80s anime', '70s anime'], 'gradient'],
    ['Anime studios', 'wide', ['Studio Ghibli', 'Toei Animation', 'Madhouse', 'Bones', 'MAPPA', 'Kyoto Animation', 'Wit Studio'], 'poster'],
    ['Around the world', 'wide', ['Korean', 'Japanese', 'French', 'Spanish', 'Indian', 'British', 'Italian']],
    ['Moods', 'wide', ['Cozy', 'Feel good', 'Mind-bending', 'Tearjerkers', 'Scary', 'Dark comedy', 'Romantic']],
  ];
  S.shelfSets = () => SETS.map(([group, shape, w, wear]) => ({ group, shape, wear, rows: w.map(itemOf).filter(Boolean) }));
  const memo = new Map();
  const itemOf = (text) => { if (memo.has(text)) return memo.get(text); const x = S.understand(text), ok = x.s.length && !(x.left || []).length ? { name: text, s: x.s } : null; if (S.tags) memo.set(text, ok); return ok; };
  const pictureOf = (x, group = '', shape = 'wide', wear) => { if (wear) return S.coverUrl({ ...S.dressed({ i: x.name, n: x.name, s: x.s, g: group }, { theme: wear }, [Math.max(0, (SETS.find((q) => q[0] === group) || [0, 0, []])[2].indexOf(x.name)), 8]), title: x.name, shape }); const c = x.s.length === 1 ? S.cat(x.s[0]) : S.index.catalogs.find((k) => k.name === x.name); return c && c.cover ? S.pictureOf(c, shape) : S.coverUrl({ ...T.suggest({ name: x.name, sources: x.s, group }), title: x.name, seed: x.name, shape, showTitle: true }); };
  // Rows put aside by "Like Netflix" and the others, unless they are back on the screen.
  const mine = () => { const p = S.profile(), m = p.mine; if (!m) return []; const on = new Set(p.state.rows.map((r) => S.sameRow(r))), piece = (r) => ({ name: r.n, s: r.s, whole: r, cover: (m.covers || {})[r.i] }); return S.blocks(m).filter((b) => !b.rows.every((r) => on.has(S.sameRow(r)))).map((b) => (b.kind === 'row' ? piece(b.rows[0]) : { group: b.title, shape: b.aspect, rows: b.rows.map(piece) })); };
  const pic = (x, group, shape, wear) => h('img', { alt: '', draggable: 'false', class: shape || 'wide', src: pictureOf(x, group, shape, wear) });

  // Where a tap puts things: the "+" that was pressed, the heading that is open, below the open row, or the end.
  function spotNow(asRow) {
    const s = S.spot || {}; if (s.group && !asRow) return { group: s.group }; if (s.at != null) return { at: s.at };
    return {};
  }
  function tapped(item, asRow) {
    if (justCarried) return; const spot = spotNow(asRow), key = S.put(item, spot); if (spot.at != null) S.spot = { at: spot.at + 1 }; S.drawSpot(); sheetOff(); show(key);
  }
  const show = (key) => setTimeout(() => { const e = document.querySelector(`#canvas [data-key="${CSS.escape(key)}"]`); if (!e) return; e.scrollIntoView({ block: 'center', inline: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); e.classList.add('fresh'); setTimeout(() => e.classList.remove('fresh'), 1800); }, 60);
  const lift = (o) => (e) => S.carry(e, { ...o, el: e.currentTarget.querySelector('img, .fan') || e.currentTarget, begin: () => shelf.classList.add('aside'), quiet: () => { shelf.classList.remove('aside'); if (sheet) sheetOff(); justCarried = true; setTimeout(() => { justCarried = false; }, 0); } });

  // ---- Add ----
  function addTab() {
    const l = LISTS[kind], words = typeof l === 'function' ? l() : l, items = (words || []).map(itemOf).filter(Boolean), few = all ? items : items.slice(0, 8), into = (S.spot || {}).group;
    const sets = S.shelfSets().filter((g) => g.rows.length > 2);
    return [
      h('div', { class: 'chips snug', role: 'group', 'aria-label': 'Kind of row' }, Object.keys(LISTS).map((k) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === kind), data: { k: 'sk' + k }, onclick: () => { kind = k; all = false; draw(); } }, k))),
      !S.tags && h('p', { class: 'hint' }, 'Getting the lists'),
      h('div', { class: 'pieces' }, few.map((x) => h('button', { type: 'button', class: 'piece', 'aria-label': `Add ${x.name}`, data: { k: 'sp' + x.name }, onpointerdown: lift({ kind: 'row', item: x, ghost: () => pic(x) }), onclick: () => tapped(x) }, pic(x), h('span', null, x.name)))),
      items.length > few.length && h('button', { type: 'button', class: 'btn wide-btn', data: { k: 'sAll' }, onclick: () => { all = true; draw(); } }, `Show all ${items.length}`),
      !into && mine().length > 0 && h('h3', null, 'Your own rows'),
      !into && h('div', { class: 'pieces' }, mine().map((x) => { const g = x.group != null, name = g ? x.group : x.name, face = () => (g ? pic(x.rows[0], x.group) : pic(x)); return h('button', { type: 'button', class: 'piece', 'aria-label': `Put back ${name}`, data: { k: 'sm' + name }, onpointerdown: lift({ kind: g ? 'group' : 'row', item: x, ghost: face }), onclick: () => tapped(x, true) }, face(), h('span', null, name)); })),
      !into && sets.length > 0 && h('h3', null, 'Rows of covers'),
      !into && h('div', { class: 'sets' }, sets.map((g) => h('button', { type: 'button', class: 'set', 'aria-label': `Add ${g.group}, ${g.rows.length} covers`, data: { k: 'sg' + g.group }, onpointerdown: lift({ kind: 'group', item: g, ghost: () => fan(g) }), onclick: () => tapped(g, true) }, fan(g), h('span', null, h('strong', null, g.group), h('span', { class: 'hint' }, S.plural(g.rows.length, 'cover')))))),
      h('h3', null, 'Fill it yourself'),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', data: { k: 'sE' }, onclick: () => { const key = S.put({ name: into ? 'My cover' : 'My row', s: [] }, spotNow()); sheetOff(); S.spot = {}; S.open(key); if (S.wide()) S.typeOver(key); } }, into ? 'Empty cover' : 'Empty row'),
        !into && h('button', { type: 'button', class: 'btn', data: { k: 'sG' }, onclick: () => { const key = S.put({ group: 'My covers', shape: 'wide', rows: [{ name: 'My cover', s: [] }] }, spotNow(true)); sheetOff(); S.spot = {}; S.open(key); if (S.wide()) S.typeOver(key); } }, 'Empty row of covers')),
      h('p', { class: 'sug-foot' }, h('button', { type: 'button', class: 'linky', data: { k: 'sB' }, onclick: () => { sheetOff(); S.browse(S.spot); } }, 'Browse everything'), h('button', { type: 'button', class: 'linky', data: { k: 'sL' }, onclick: () => { sheetOff(); S.browse(S.spot, 'list'); } }, 'Bring a list')),
    ];
  }
  const fan = (g) => h('span', { class: `fan ${g.shape}` }, g.rows.slice(0, 3).map((x) => pic(x, g.group, g.shape, g.wear)));

  // ---- Style ----
  const arrange = (p) => [h('h3', null, 'Arrange my screen like'), h('div', { class: 'pieces three' },
    p.mine && h('button', { type: 'button', class: 'piece tap', 'aria-label': 'My own screen', data: { k: 'lkMine' }, onclick: () => { sheetOff(); S.arrangeBack(); } }, h('img', { alt: '', class: 'wide', src: S.lookPicture(null) }), h('span', null, 'My own')),
    window.QueuedLooks.LIST.map((l) => h('button', { type: 'button', class: 'piece tap', 'aria-label': `Like ${l.name}. ${l.note}`, title: l.note, 'aria-pressed': String((p.like || {}).id === l.id), data: { k: 'lk' + l.id }, onclick: () => { sheetOff(); S.arrange(l); } }, h('img', { alt: '', class: 'wide', src: S.lookPicture(l) }), h('span', null, l.name)))),
  h('p', { class: 'hint' }, 'Queued’s own covers and names in a familiar order. Not made or approved by these services. Your own rows are kept.')];
  let last = null, seed = Math.floor(Math.random() * 1e6);
  function styleTab() {
    const p = S.profile(), tiles = p.state.rows.filter((r) => r.g), r = tiles.find((x) => /action|trending/i.test(x.n)) || tiles[0]; if (!r) return [...arrange(p), h('h3', null, 'Covers'), h('p', { class: 'hint' }, 'Styles dress covers. Add a row of covers first.'), h('button', { type: 'button', class: 'btn', onclick: () => { tab = 'add'; draw(); } }, 'Add one')];
    const now = p.look ? Y.unpack(p.look) : null, wear = (look, name) => { if (!justCarried) { S.wear(null, look, name); sheetOff(); } };
    const face = (look) => h('img', { alt: '', draggable: 'false', class: 'wide', src: S.tileUrl({ ...r }, { ...p, covers: { ...p.covers, [r.i]: look ? S.dressed(r, look, [0, 6]) : undefined }, state: { ...p.state, gs: {} } }) });
    const card = (name, look, id) => h('button', { type: 'button', class: 'piece', 'aria-label': `${name} on every cover`, 'aria-pressed': String(look ? !!now && now.theme === look.theme : !now && tiles.every((x) => !p.covers[x.i])), data: { k: 'st' + id }, onpointerdown: look ? lift({ kind: 'style', look, name, ghost: () => face(look) }) : null, onclick: () => wear(look, name) }, face(look), h('span', null, name));
    return [
      ...arrange(p), h('h3', null, 'Covers'),
      h('p', { class: 'hint' }, S.wide() ? 'Tap one for your whole screen, or drag it onto a heading or a single cover.' : 'Tap one for your whole screen, or hold and drag it onto a cover.'),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', data: { k: 'sS' }, onclick: () => { last = Y.surprise(seed++, last); S.wear(null, last, 'A surprise'); } }, 'Surprise me'), now && h('button', { type: 'button', class: 'btn btn-quiet', data: { k: 'sO' }, onclick: () => wear(null, 'The original covers') }, 'Back to original')),
      now && h('div', { class: 'q' }, h('p', { class: 'label' }, 'Color'), h('div', { class: 'dots', role: 'group', 'aria-label': 'Color of every cover' }, [{ name: 'As designed', hex: '' }, ...Y.COLOURS].map((c) => { const i = h('i'); if (c.hex) i.style.background = c.hex; return h('button', { type: 'button', class: 'dot' + (c.hex ? '' : ' none'), 'aria-label': c.name, title: c.name, 'aria-pressed': String((now.colour || '') === c.hex), data: { k: 'sc' + c.name }, onclick: () => S.wear(null, { ...now, colour: c.hex }, c.name) }, i); }))),
      h('div', { class: 'pieces' }, card('Original', null, 'none'), Y.LIST.map((t) => card(t.name, { theme: t.id }, t.id))),
      h('p', { class: 'hint' }, 'For covers by grainy and Jeor, or your own photo, tap a cover on your screen.'),
    ];
  }

  // ---- Showing and hiding ----
  const sheetOff = () => { if (!sheet) return; sheet = false; S.drawShelf(); };
  S.drawShelf = () => {
    const wide = S.wide(), here = S.step === 'edit' && S.prefs.view === 'plain', on = here && !S.sel && (wide ? S.prefs.shelf !== false : sheet); if (S.sel) sheet = false;
    document.body.classList.toggle('side', here && wide && (on || !!S.sel)); document.body.classList.toggle('sheet-on', on && !wide); $('shelfBtn').hidden = !here; $('shelfBtn').setAttribute('aria-expanded', String(on));
    const spot = $('shelfAsk'); if (wide && on) { if (bar.parentNode !== spot) spot.append(bar); } else if (bar.parentNode === spot) shelf.after(bar);
    shelf.hidden = !on; if (on) draw(); if (!wide) bar.hidden = bar.hidden || on; if (S.placeTools) S.placeTools();
  };
  function draw() {
    if (shelf.hidden) return; $('shelfAsk').hidden = tab !== 'add'; S.seg($('shelfTabs'), [['add', 'Add'], ['style', 'Style']], tab, (v) => { tab = v; draw(); $('shelfBody').scrollTop = 0; });
    if (!S.tags) S.loadTags().then(draw, () => {}); S.fill($('shelfBody'), (tab === 'add' ? addTab() : styleTab()).filter(Boolean));
  }
  S.openShelf = (which) => { tab = which || tab; if (S.wide()) { S.prefs.shelf = true; S.savePrefs(); } else sheet = true; if (S.sel) S.sel = null; S.drawEdit(); };
  $('shelfBtn').addEventListener('click', () => { if (S.wide() && !S.sel) { S.prefs.shelf = S.prefs.shelf === false; S.savePrefs(); S.drawShelf(); } else if (sheet) sheetOff(); else S.openShelf(); });
  $('shelfHide').addEventListener('click', () => { if (S.wide()) { S.prefs.shelf = false; S.savePrefs(); } sheet = false; S.spot = {}; S.drawEdit(); $('shelfBtn').focus({ preventScroll: true }); });
  shelf.addEventListener('touchmove', (e) => { if (S.carrying && e.cancelable) e.preventDefault(); }, { passive: false });
  shelf.addEventListener('contextmenu', (e) => { if (e.pointerType === 'touch') e.preventDefault(); });
  document.addEventListener('pointerdown', (e) => { if (sheet && !e.target.closest('#shelf, #toasts, .top')) sheetOff(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet && !document.querySelector('dialog[open]')) sheetOff(); });
})();
