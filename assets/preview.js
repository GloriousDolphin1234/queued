/* Queued preview: the screen at the centre of the studio.
 * Classic script, no dependencies, needs assets/preview.css next to it.
 *
 *   const p = QueuedPreview.mount(el, { onLamp([r,g,b],[r,g,b]), onSelect(meta,rowId) })
 *   p.update({ rows:[{id,type,name,metas,cover,shape}], mode })   every key is optional; shape is a row's own: 'wide' | 'square', posters when absent; carries: true = the tile's cover shows the name itself
 *   p.setMode('tv' | 'mobile');  p.show(rowId);  p.destroy()
 *   QueuedPreview.poster(meta, { wide, square, letters })  ->  element. letters: 'late' = a plain card until the picture loads, lettered only if it fails; 'never' = always plain
 *
 * Rows with the same `group` become one row of cover tiles (`aspect` 'wide' | 'poster' | 'square'); a tile opens its catalog.
 * Without a `cover`, tiles use window.QueuedTiles when it is loaded, else a lettered tile.
 * A row whose metas are null is shown as loading; an empty array is shown as empty. */
(function (root) {
  'use strict';

  const MAX_CARDS = 20, MAX_GRID = 100;
  const MODES = ['tv', 'mobile'];
  const YT = /^[\w-]{11}$/;

  // ---- DOM helpers. Text always goes in as text nodes. ----
  function h(tag, cls, ...kids) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids.filter((k) => k != null));
    return e;
  }
  function icon(d) {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'qp-icon');
    p.setAttribute('d', d); s.append(p);
    return s;
  }
  const PLAY = 'M7 4.3v15.4c0 .8.9 1.3 1.6.8l11.6-7.7c.6-.4.6-1.2 0-1.6L8.6 3.5C7.9 3 7 3.5 7 4.3z';
  const FIND = 'M10.5 3a7.5 7.5 0 1 0 4.6 13.4l4.7 4.7 1.8-1.8-4.7-4.7A7.5 7.5 0 0 0 10.5 3zm0 2.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10z';
  const STAR = 'M12 2.5l2.9 6.1 6.7.9-4.9 4.6 1.2 6.7L12 17.6l-5.9 3.2 1.2-6.7L2.4 9.5l6.7-.9z';
  const CROSS = 'M5.6 3.8 12 10.2l6.4-6.4 1.8 1.8L13.8 12l6.4 6.4-1.8 1.8L12 13.8l-6.4 6.4-1.8-1.8L10.2 12 3.8 5.6z';
  const NEXT = 'M9 4.6 16.4 12 9 19.4l-1.7-1.7L13 12 7.3 6.3z', BACK = 'M15 4.6 7.6 12l7.4 7.4 1.7-1.7L11 12l5.7-5.7z';
  const HOME = 'M12 3.2 2.8 11l1.4 1.6.8-.7V20h5.2v-5.5h3.6V20H19v-8.1l.8.7 1.4-1.6z', SHELF = 'M7 3h10v1.7H7zM5 6.2h14v1.7H5zM4.5 9.4h15c.8 0 1.5.7 1.5 1.5v8.6c0 .8-.7 1.5-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5v-8.6c0-.8.7-1.5 1.5-1.5z';
  const imageUrl = (u) => (typeof u === 'string' && /^(https?:|data:image\/|blob:)/i.test(u) ? u : '');
  const calm = () => root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const yearText = (m) => String(m.releaseInfo || m.year || '').replace(/[\u2012-\u2015]/g, '-');

  // ---- Colour from an id: a hue that reads as stage light, never as mud ----
  const HUES = [12, 28, 42, 145, 168, 188, 205, 224, 258, 288, 318, 342];
  function hash(s) { let x = 2166136261; for (const c of String(s)) x = Math.imul(x ^ c.codePointAt(0), 16777619); return (x ^ (x >>> 13)) >>> 0; }
  const hueOf = (id) => HUES[hash(id) % HUES.length];
  const hue2Of = (id) => (hueOf(id) + (hash(id + '~') % 2 ? 48 : 312)) % 360;
  function rgb(hue, s, l) {
    const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  }
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
    if (!d) return [0, 0, l];
    const x = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [x * 60, d / (1 - Math.abs(2 * l - 1)), l];
  }
  const idLamp = (id) => [rgb(hueOf(id), 0.85, 0.68), rgb(hue2Of(id), 0.7, 0.58)];

  // Two strongest hues in a picture, lifted until they work as light.
  function sample(img) {
    const w = 48, hgt = 27, c = document.createElement('canvas'); c.width = w; c.height = hgt;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, w, hgt);
    const px = x.getImageData(0, 0, w, hgt).data; // throws when the host does not allow CORS
    const bins = Array.from({ length: 18 }, () => ({ w: 0, x: 0, y: 0, s: 0 }));
    let total = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [hue, s, l] = hsl(px[i], px[i + 1], px[i + 2]), weight = s * (1 - Math.abs(2 * l - 1)) * (0.15 + l);
      if (l < 0.06) continue;
      const b = bins[Math.floor(hue / 20) % 18], t = hue * Math.PI / 180;
      b.w += weight; b.x += Math.cos(t) * weight; b.y += Math.sin(t) * weight; b.s += s * weight; total += weight;
    }
    if (total < 6) return [[232, 222, 240], [150, 142, 178]]; // black and white film: silver light
    const sorted = bins.filter((b) => b.w > 0).map((b) => ({ w: b.w, s: b.s / b.w, hue: (Math.atan2(b.y, b.x) * 180 / Math.PI + 360) % 360 })).sort((p, q) => q.w - p.w);
    const gap = (p, q) => { const d = Math.abs(p - q) % 360; return Math.min(d, 360 - d); };
    const one = sorted[0], two = sorted.find((b) => gap(b.hue, one.hue) > 40 && b.w > one.w * 0.08) || { hue: (one.hue + 325) % 360, s: one.s * 0.8 };
    return [rgb(one.hue, Math.min(0.92, Math.max(0.5, one.s)), 0.7), rgb(two.hue, Math.min(0.85, Math.max(0.55, two.s)), 0.58)];
  }

  // ---- Fitted titles. Anybody's advance widths scale linearly with font-stretch (50 to 150%),
  // so a line can be set to an exact measure from this small table, without touching layout. ----
  function advance(ch) {
    if (/[ilIj|!]/.test(ch)) return 0.33;
    if (/[.,:;]/.test(ch)) return 0.27;
    if (/['\u2019]/.test(ch)) return 0.2;
    if (ch === ' ') return 0.27;
    if (/[tf]/.test(ch)) return 0.55;
    if (/[mwMW]/.test(ch)) return 1.04;
    if (ch === '-') return 0.48;
    if (ch > '\u2e80') return 1.5;
    return /[a-z0-9]/.test(ch) ? 0.69 : 0.75;
  }
  const widthOf = (s) => [...s].reduce((n, ch) => n + advance(ch), 0);
  function breakLines(words, n) { // split into n lines so that the widest line is as narrow as possible
    const memo = new Map();
    const go = (i, left) => {
      const key = i * 10 + left;
      if (memo.has(key)) return memo.get(key);
      let best = null;
      if (left === 1) { const t = words.slice(i).join(' '); best = { max: widthOf(t), lines: [t] }; }
      else for (let j = i + 1; j <= words.length - left + 1; j++) {
        const t = words.slice(i, j).join(' '), rest = go(j, left - 1), max = Math.max(widthOf(t), rest.max);
        if (!best || max < best.max) best = { max, lines: [t, ...rest.lines] };
      }
      memo.set(key, best);
      return best;
    };
    return go(0, n);
  }
  // -> { size, lines:[{ text, stretch }] } where size and width share a unit
  function fit(text, width, maxSize, maxLines, narrowest, maxTall) {
    const words = String(text || 'Untitled').trim().split(/\s+/).slice(0, 14);
    let best = null;
    for (let n = 1; n <= Math.min(maxLines, words.length); n++) {
      const b = breakLines(words, n), size = Math.min(maxSize, width / (b.max * narrowest), (maxTall || 999) / n);
      if (!best || size > best.size * 1.12) best = { size, lines: b.lines };
    }
    return { size: best.size, lines: best.lines.map((t) => ({ text: t, stretch: Math.round(Math.min(1.5, Math.max(0.5, width * 0.97 / (widthOf(t) * best.size))) * 100) })) };
  }
  function setTitle(el, text, width, maxSize, maxLines, narrowest, maxTall) {
    const f = fit(text, width, maxSize, maxLines, narrowest, maxTall);
    el.style.setProperty('--qp-size', f.size.toFixed(2)); el.dataset.lines = f.lines.length;
    el.replaceChildren(...f.lines.flatMap((l, i) => { const s = h('span', 'qp-line', l.text); s.style.fontStretch = l.stretch + '%'; return i ? [' ', s] : [s]; }));
  }

  // ---- The card used everywhere: lettered card first, picture fades in over it ----
  function lettered(id, title, note, wide) {
    const f = h('span', 'qp-letter'), t = h('span', 'qp-letter-title');
    f.style.setProperty('--qp-h', hueOf(id)); f.style.setProperty('--qp-h2', hue2Of(id));
    if (wide) setTitle(t, title, 84, 17, 3, 0.62);
    else if (/^[!-\u024f]{8,}$/.test(String(title || '').trim())) { f.classList.add('qp-upright'); setTitle(t, title, 116, 34, 1, 0.52); } // one long word runs up the poster
    else setTitle(t, title, 82, 30, 5, 0.52);
    f.append(t); if (note) f.append(h('span', 'qp-letter-note', note));
    return f;
  }
  function art(url, onfail) {
    const img = h('img', 'qp-img'), fail = () => { img.remove(); if (onfail) onfail(); };
    img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
    img.addEventListener('load', () => img.parentNode && (img.naturalWidth > 1 ? img.parentNode.classList.add('qp-has-img') : fail()));
    img.addEventListener('error', fail);
    img.src = url;
    return img;
  }
  function poster(meta, opts) {
    const wide = !!(opts && opts.wide), m = meta || {}, e = h('span', wide ? 'qp-poster qp-wide' : opts && opts.square ? 'qp-poster qp-square' : 'qp-poster');
    e.setAttribute('role', 'img'); e.setAttribute('aria-label', String(m.name || 'Untitled'));
    const url = imageUrl(wide ? m.background : m.poster), when = opts && opts.letters, letter = () => e.prepend(lettered(m.id || m.name, m.name, yearText(m), wide));
    if (!when || (when === 'late' && !url)) letter();
    if (url) e.append(art(url, when === 'late' ? letter : null));
    return e;
  }

  // ---- The mounted preview ----
  function mount(host, opts) {
    const cb = opts || {}, lamps = new Map(), sections = new Map(), covers = new Map(), lastCard = new WeakMap();
    let state = { rows: [], mode: 'tv' };
    let hero = null, heroRow = null, heroToken = 0, hoverTimer = 0, active = null, dead = false, stack = [], opener = null;

    const layers = h('div', 'qp-layers'), falloff = h('div', 'qp-falloff');
    const title = h('h2', 'qp-title'), facts = h('div', 'qp-facts'), desc = h('p', 'qp-desc');
    const play = h('button', 'qp-play', icon(PLAY), 'Play trailer'), find = h('a', 'qp-play', icon(FIND), 'Find trailer');
    play.type = 'button'; find.target = '_blank'; find.rel = 'noopener noreferrer';
    const copy = h('div', 'qp-copy', title, facts, desc, h('div', 'qp-actions', play, find));
    const heroEl = h('section', 'qp-hero', h('div', 'qp-art', layers, falloff), copy);
    heroEl.setAttribute('aria-label', 'Featured title');
    const list = h('div', 'qp-list'), rowsEl = h('div', 'qp-rows', list);
    const scroll = h('div', 'qp-scroll', heroEl, rowsEl);
    const emptyText = h('p'), emptyTitle = h('h2', 'qp-empty-title');
    const empty = h('div', 'qp-empty', emptyTitle, emptyText);
    // A catalog, a group, the library or search opens over the home
    const back = h('button', 'qp-back', icon(BACK), 'Back'), viewName = h('h2', 'qp-view-name'), search = h('input', 'qp-search');
    const grid = h('div', 'qp-grid'), viewNote = h('p', 'qp-note');
    back.type = 'button'; search.type = 'search'; search.placeholder = 'Title'; search.setAttribute('aria-label', 'Search the titles in your build');
    const view = h('section', 'qp-view', h('div', 'qp-view-head', back, viewName, search), viewNote, grid);
    const tab = (label, d) => { const b = h('button', 'qp-tab', icon(d), h('span', null, label)); b.type = 'button'; return b; };
    const tabs = { home: tab('Home', HOME), library: tab('Library', SHELF), search: tab('Search', FIND) };
    const bar = h('nav', 'qp-bar', ...Object.values(tabs)); bar.setAttribute('aria-label', 'Preview navigation');
    const screen = h('div', 'qp-screen', scroll, view, bar, empty);
    const device = h('div', 'qp-device', screen), stage = h('div', 'qp-stage', h('div', 'qp-spill'), device);
    const player = h('div', 'qp-player'), dialogName = h('h2', 'qp-dialog-name'), close = h('button', 'qp-close', icon(CROSS));
    close.type = 'button'; close.setAttribute('aria-label', 'Close trailer');
    const dialog = h('dialog', 'qp-dialog', h('div', 'qp-dialog-bar', dialogName, close), player);
    const el = h('div', 'qp', stage, dialog);
    el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Preview of your build');
    host.append(el);

    // ---- Light ----
    function lamp(pair) {
      if (dead) return;
      el.style.setProperty('--qp-a', `rgb(${pair[0].join(' ')})`); el.style.setProperty('--qp-b', `rgb(${pair[1].join(' ')})`);
      el.style.setProperty('--qp-f', [18, 12, 25].map((v, i) => Math.round(v * 0.9 + pair[0][i] * 0.07)).join(' ')); // the page takes a breath of the picture's colour
      if (cb.onLamp) cb.onLamp(pair[0], pair[1]);
    }
    function load(url, cors) {
      return new Promise((ok, no) => {
        const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
        i.decoding = 'async'; i.alt = ''; i.className = 'qp-backdrop'; i.draggable = false;
        i.onload = () => (i.naturalWidth > 1 ? ok(i) : no(new Error('empty image'))); i.onerror = no; i.src = url;
      });
    }
    async function backdrop(m) { // -> { node, pair }
      const wide = imageUrl(m.background), tall = imageUrl(m.poster);
      for (const url of [wide, tall]) {
        if (!url) continue;
        for (const cors of [true, false]) {
          try {
            const node = await load(url, cors);
            if (url !== wide) node.classList.add('qp-backdrop-soft'); // a poster stands in, out of focus
            let pair = lamps.get(url);
            if (!pair) { try { pair = sample(node); } catch (e) { pair = idLamp(m.id); } lamps.set(url, pair); }
            return { node, pair };
          } catch (e) { /* try the next way to get a picture */ }
        }
      }
      const node = h('div', 'qp-backdrop qp-beams');
      node.style.setProperty('--qp-h', hueOf(m.id)); node.style.setProperty('--qp-h2', hue2Of(m.id));
      return { node, pair: idLamp(m.id) };
    }
    async function showArt(m) {
      const token = ++heroToken;
      const slow = setTimeout(() => token === heroToken && lamp(idLamp(m.id)), 1200);
      const { node, pair } = await backdrop(m);
      clearTimeout(slow);
      if (dead || token !== heroToken) return;
      const old = [...layers.children];
      layers.append(node); void node.offsetWidth; node.classList.add('qp-in');
      setTimeout(() => old.forEach((o) => o.remove()), calm() ? 0 : 750);
      lamp(pair);
    }

    // ---- Hero ----
    // The title's own logo when there is one, else its name. The name waits a moment for the logo, so the two never flash.
    let titleOf = '';
    function writeTitle(m) {
      const name = String(m.name || 'Untitled'); if (titleOf === m.id + name) return; titleOf = m.id + name;
      const mine = titleOf, text = () => { if (titleOf === mine) { title.replaceChildren(name); title.classList.remove('qp-wait'); } };
      title.replaceChildren(name); title.classList.remove('qp-wait'); if (!/^tt\d+$/.test(m.id)) return;
      title.classList.add('qp-wait');
      const late = setTimeout(text, 1200);
      const url = `https://images.metahub.space/logo/medium/${m.id}/img`, show = (img) => { clearTimeout(late); if (titleOf !== mine) return; if (tooDark(img)) return text(); img.className = ''; img.alt = name; title.replaceChildren(img); title.classList.remove('qp-wait'); };
      load(url, true).catch(() => load(url)).then(show, () => { clearTimeout(late); text(); }); // some pictures come without the header that lets us look at them
    }
    function tooDark(img) { // a black logo would vanish on the dark page
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 80; c.height = 31; let n = 0, sum = 0;
      try { x.drawImage(img, 0, 0, 80, 31); const d = x.getImageData(0, 0, 80, 31).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 100) { n++; sum += 0.21 * d[i] + 0.72 * d[i + 1] + 0.07 * d[i + 2]; } } catch (e) { return false; }
      return !n || sum / n < 90;
    }
    function writeHero(m) {
      writeTitle(m);
      const rating = parseFloat(m.imdbRating), bits = [];
      if (yearText(m)) bits.push(h('span', 'qp-year', yearText(m)));
      if (rating > 0) { const r = h('span', 'qp-rating', icon(STAR), rating.toFixed(1)); r.setAttribute('aria-label', `Rated ${rating.toFixed(1)} on IMDb`); r.setAttribute('role', 'img'); bits.push(r); }
      if (Array.isArray(m.genres) && m.genres.length) bits.push(h('span', 'qp-genres', m.genres.slice(0, 3).join(', ')));
      facts.replaceChildren(...bits);
      desc.textContent = m.description || ''; desc.hidden = !m.description;
      const yt = trailerId(m), hadFocus = document.activeElement === play || document.activeElement === find;
      play.hidden = !yt; find.hidden = !!yt;
      find.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(`${m.name || ''} ${yearText(m).slice(0, 4)} trailer`);
      find.setAttribute('aria-label', `Find trailer for ${m.name || 'this title'} on YouTube, opens a new tab`);
      if (hadFocus) (yt ? play : find).focus({ preventScroll: true });
    }
    const trailerId = (m) => { const t = m && Array.isArray(m.trailers) && m.trailers[0]; return t && YT.test(t.source || '') ? t.source : ''; };
    function setHero(m, rowId, force) {
      const same = hero && hero.id === m.id && hero.background === m.background && hero.poster === m.poster;
      const changed = !same || JSON.stringify(hero) !== JSON.stringify(m);
      hero = m; heroRow = rowId;
      if (changed || force) writeHero(m);
      if (!same || force) showArt(m);
    }

    // ---- Cards and tiles ----
    function makeCard(m, shape) {
      const under = h('span', 'qp-under', h('span', 'qp-under-name', String(m.name || 'Untitled')), yearText(m) ? h('span', 'qp-under-year', yearText(m)) : null);
      const b = h('button', 'qp-card', poster(m, { wide: shape === 'wide', square: shape === 'square' }), under);
      b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', yearText(m) ? `${m.name}, ${yearText(m)}` : String(m.name || 'Untitled'));
      return b;
    }
    const aspectOf = (r) => (['wide', 'poster', 'square'].includes(r.aspect) ? r.aspect : 'wide');
    const SHAPE = { wide: 'qp-wide', square: 'qp-square', poster: '' };
    function coverFor(r, aspect) { // the row's own cover, else a suggested one, else none and the lettering stays
      const given = imageUrl(r.cover) || (/^covers\/[\w/.%-]+$/.test(r.cover || '') ? r.cover : ''); if (given) return given; // covers/: a ready picture of this site
      const Q = root.QueuedTiles; if (!Q) return '';
      const key = JSON.stringify([r.name, r.sources, r.group, aspect]);
      if (!covers.has(key)) {
        let url = '';
        try { url = 'data:image/svg+xml,' + encodeURIComponent(Q.render({ ...Q.suggest({ name: r.name || '', sources: r.sources || [], group: r.group || '' }), shape: aspect })); } catch (e) { /* lettering stays */ }
        covers.set(key, url);
      }
      return covers.get(key);
    }
    function makeTile(r, aspect) {
      const name = r.name || 'Untitled row', cover = coverFor(r, aspect), pic = h('span', `qp-poster ${SHAPE[aspect]}`, lettered(r.id, name, '', aspect === 'wide'));
      if (cover) pic.append(art(cover));
      const b = h('button', 'qp-card qp-tile', pic, r.carries ? null : h('span', 'qp-under', h('span', 'qp-under-name', name)));
      b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', `Open ${name}`);
      return b;
    }
    const titleItems = (r, limit) => (r.metas || []).slice(0, limit).map((m) => {
      const shape = aspectOf({ aspect: r.shape || 'poster' });
      return { key: ['t', r.id, m.id, m.name, m.releaseInfo, shape === 'wide' ? m.background : m.poster, shape].join('|'), make: () => makeCard(m, shape), data: { meta: m, rowId: r.id } };
    });
    const tileItems = (rows, aspect) => rows.map((r) => {
      const a = aspect || aspectOf(r);
      return { key: ['c', r.id, r.name, r.cover, a, !!root.QueuedTiles, r.group, r.carries].join('|'), make: () => makeTile(r, a), data: { tile: r.id, rowId: r.id } };
    });
    // Fill a box with items, reusing every card that did not change. True when something moved.
    function fill(box, items) {
      const old = box._cards || new Map(), next = new Map();
      for (const it of items) {
        let k = it.key; while (next.has(k)) k += '+';
        const c = old.get(k) || it.make(); c._qp = it.data; next.set(k, c);
      }
      box._cards = next;
      const a = [...old.keys()], b = [...next.keys()];
      if (a.length === b.length && a.every((k, i) => k === b[i])) return false;
      const x = box.scrollLeft; box.replaceChildren(...next.values()); box.scrollLeft = x;
      return true;
    }

    // ---- Home: title rows and tile rows, in build order ----
    function blocks() {
      const out = [], groups = new Map();
      for (const r of state.rows) {
        if (!r.group) out.push({ id: 'r:' + r.id, name: r.name || 'Untitled row', row: r });
        else if (groups.has(r.group)) groups.get(r.group).rows.push(r);
        else { const b = { id: 'g:' + r.group, name: r.group, rows: [r] }; groups.set(r.group, b); out.push(b); }
      }
      return out;
    }
    function makeSection() {
      const name = h('h3', 'qp-row-name'), all = h('button', 'qp-all', icon(NEXT)), rail = h('div', 'qp-rail'), note = h('p', 'qp-note');
      all.type = 'button';
      return { sec: h('section', 'qp-row', h('div', 'qp-row-head', name, all), rail, note), name, all, rail, note };
    }
    function patchSection(v, b) {
      if (v.name.textContent !== b.name) { v.name.textContent = b.name; v.sec.setAttribute('aria-label', b.name); v.all.setAttribute('aria-label', `See all in ${b.name}`); }
      v.all._open = b.row ? { row: b.row.id } : { group: b.rows[0].group };
      v.rail.dataset.shape = b.row ? b.row.shape || 'poster' : '';
      fill(v.rail, b.row ? titleItems(b.row, MAX_CARDS) : tileItems(b.rows, b.aspect));
      const some = v.rail.children.length > 0, text = some ? '' : b.row.metas && b.row.empty ? b.row.empty : b.row.metas ? 'Nothing here yet. Add titles to this row, or loosen the rating and year filters.' : 'Loading titles';
      v.rail.hidden = v.all.hidden = !some; v.note.hidden = some;
      if (v.note.textContent !== text) v.note.textContent = text;
    }
    function draw() {
      const focused = el.contains(document.activeElement) ? document.activeElement : null;
      el.className = `qp qp-${state.mode}`;

      const list_ = blocks(), ids = new Set(list_.map((b) => b.id));
      for (const [id, v] of sections) if (!ids.has(id)) { v.sec.remove(); sections.delete(id); }
      const secs = list_.map((b) => {
        let v = sections.get(b.id); if (!v) sections.set(b.id, v = makeSection());
        patchSection(v, b);
        return v.sec;
      });
      if (secs.length !== list.children.length || secs.some((s, i) => list.children[i] !== s)) {
        const pos = [...sections.values()].map((v) => [v.rail, v.rail.scrollLeft]), y = rowsEl.scrollTop;
        list.replaceChildren(...secs); pos.forEach(([r, x]) => { r.scrollLeft = x; }); rowsEl.scrollTop = y;
      }
      const has = state.rows.some((r) => r.metas && r.metas.length);
      el.classList.toggle('qp-is-empty', !has);
      if (!has) {
        const loading = state.rows.some((r) => !r.metas);
        emptyTitle.textContent = loading ? 'Threading the reel' : state.rows.length ? 'Your filters hid every title' : 'The screen is waiting';
        emptyText.textContent = loading ? 'Your rows are loading.' : state.rows.length ? 'Lower the minimum rating or widen the years to bring them back.' : 'Add a row from the library and it plays here straight away.';
        hero = null; heroToken++; layers.replaceChildren(); stack = [];
      } else {
        const all = state.rows.flatMap((r) => (r.metas || []).map((m) => [m, r.id]));
        const keep = hero && (all.find(([m, r]) => m.id === hero.id && r === heroRow) || all.find(([m]) => m.id === hero.id));
        setHero(...(keep || all[0]));
      }
      stack = stack.filter((s) => s.search || s.library || state.rows.some((r) => (s.row ? r.id === s.row : r.group === s.group)));
      drawView();
      markActive();
      if (focused && !focused.isConnected && active) active.focus({ preventScroll: true });
      else if (focused && focused.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
    }

    // ---- Views over the home: one catalog, one group, the library, search ----
    function drawView() {
      const s = stack[stack.length - 1], open = !!s;
      view.hidden = !open; scroll.inert = open; el.classList.toggle('qp-viewing', open);
      for (const [name, b] of Object.entries(tabs)) {
        const on = name === (!stack[0] ? 'home' : stack[0].library ? 'library' : stack[0].search ? 'search' : 'home');
        if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      }
      if (!open) return;
      const row = s.row && state.rows.find((r) => r.id === s.row);
      const name = row ? row.name || 'Untitled row' : s.group || (s.library ? 'Library' : 'Search');
      viewName.textContent = name; view.setAttribute('aria-label', name);
      back.hidden = !!(s.library || s.search); search.hidden = !s.search;
      let items, none = 'Nothing here yet. Add titles to this row, or loosen the rating and year filters.';
      if (row) { items = titleItems(row, MAX_GRID); if (!row.metas) none = 'Loading titles'; }
      else if (s.group) items = tileItems(state.rows.filter((r) => r.group === s.group));
      else if (s.library) items = tileItems(state.rows, 'wide');
      else {
        const q = search.value.trim().toLowerCase(), seen = new Set();
        items = !q ? [] : state.rows.flatMap((r) => titleItems({ ...r, metas: (r.metas || []).filter((m) => !seen.has(m.id) && String(m.name).toLowerCase().includes(q) && seen.add(m.id)) }, MAX_GRID)).slice(0, MAX_GRID);
        none = q ? 'No title in your build matches that.' : 'Type a title to find it in your build.';
      }
      fill(grid, items);
      const first = grid.querySelector('.qp-poster');
      grid.dataset.shape = !first ? '' : first.classList.contains('qp-wide') ? 'wide' : 'poster';
      viewNote.textContent = none; viewNote.hidden = items.length > 0; grid.hidden = !items.length;
    }
    function show(s, how) { // how: 'push' keeps the way back, 'root' starts over
      if (!stack.length) opener = el.contains(document.activeElement) ? document.activeElement : active;
      stack = how === 'root' ? [s] : [...stack, s];
      search.value = '';
      drawView(); view.scrollTop = 0; markActive(grid.children[0] || null);
      (s.search ? search : grid.children[0] || back).focus({ preventScroll: true });
    }
    function goBack(home) {
      const from = stack[stack.length - 1]; if (!from) return;
      stack = home ? [] : stack.slice(0, -1);
      drawView();
      if (stack.length) {
        const c = [...grid.children].find((x) => x._qp.tile === from.row) || grid.children[0];
        markActive(c || null); if (c) goTo(c);
      } else {
        markActive(opener && opener.isConnected && opener._qp ? opener : null);
        if (home !== 'quiet' && opener && opener.isConnected) opener.focus({ preventScroll: true });
      }
    }
    function feature(card) { // a title picked inside a view goes up on the big screen
      setHero(card._qp.meta, card._qp.rowId); goBack('quiet'); markActive();
      move(scroll, { top: 0 }); if (active) reveal(active); trailer().focus({ preventScroll: true });
    }

    function homeCard() {
      if (!hero) return null;
      const cards = [...list.querySelectorAll('.qp-card')].filter((c) => c._qp.rowId === heroRow);
      return cards.find((c) => c._qp.meta && c._qp.meta.id === hero.id) || cards.find((c) => c._qp.tile) || cards[0] || null;
    }
    function markActive(card) {
      const old = active;
      if (!card) {
        if (stack.length) card = active && grid.contains(active) ? active : grid.children[0];
        else card = active && list.contains(active) && active._qp.rowId === heroRow && (active._qp.tile || active._qp.meta.id === (hero && hero.id)) ? active : homeCard();
      }
      if (old && old !== card) { old.classList.remove('qp-on'); old.tabIndex = -1; }
      active = card || null;
      if (active) { active.classList.add('qp-on'); active.tabIndex = 0; lastCard.set(active.parentNode, active); }
    }

    // ---- Movement. Only the preview's own scrollers move, never the page. ----
    function move(box, to) { box.scrollTo({ ...to, behavior: calm() ? 'auto' : 'smooth' }); }
    function reveal(card) {
      const rail = card.parentNode;
      if (rail === grid) {
        const y = grid.offsetTop + card.offsetTop, room = view.clientHeight;
        if (y - room * 0.2 < view.scrollTop) move(view, { top: y - room * 0.2 });
        else if (y + card.offsetHeight + room * 0.16 > view.scrollTop + room) move(view, { top: y + card.offsetHeight + room * 0.16 - room });
        return;
      }
      const pad = parseFloat(getComputedStyle(rail).paddingLeft) || 0, x = card.offsetLeft, w = card.offsetWidth;
      if (x - pad < rail.scrollLeft) move(rail, { left: x - pad });
      else if (x + w + pad * 1.5 > rail.scrollLeft + rail.clientWidth) move(rail, { left: x + w + pad * 1.5 - rail.clientWidth });
      revealRow(card.closest('.qp-row'), false);
    }
    function revealRow(sec, always) {
      if (state.mode === 'tv') return move(rowsEl, { top: sec.offsetTop });
      const y = rowsEl.offsetTop + sec.offsetTop, b = scroll.scrollTop, room = scroll.clientHeight;
      if (always || y - room * 0.12 < b || y + sec.offsetHeight > b + room * 0.86) move(scroll, { top: always || y - room * 0.12 < b ? y - room * 0.12 : y + sec.offsetHeight - room * 0.86 });
    }
    function preview(card, delay) {
      clearTimeout(hoverTimer);
      markActive(card);
      const row = state.rows.find((r) => r.id === card._qp.rowId), m = card._qp.meta || (row && row.metas && row.metas[0]);
      if (m) hoverTimer = setTimeout(() => !dead && card.isConnected && setHero(m, card._qp.rowId), delay);
    }
    const trailer = () => (play.hidden ? find : play);
    function goTo(card) { if (card) { card.tabIndex = 0; card.focus({ preventScroll: true }); reveal(card); } }

    function inGrid(card, key) {
      const all = [...grid.children], i = all.indexOf(card), cols = Math.max(1, all.filter((c) => c.offsetTop === all[0].offsetTop).length);
      if (key === 'ArrowUp' && i < cols) { (back.hidden ? search.hidden ? card : search : back).focus({ preventScroll: true }); move(view, { top: 0 }); return null; }
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: Math.min(i + cols, all.length - 1), ArrowUp: i - cols, Home: 0, End: all.length - 1 }[key];
      return all[to] || card;
    }
    function onKey(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const card = e.target.closest('.qp-card');
      if (stack.length) {
        if (e.key === 'Escape' || (e.key === 'Backspace' && e.target !== search)) { e.preventDefault(); return goBack(); }
        const known = /^(Arrow(Up|Down|Left|Right)|Home|End)$/.test(e.key);
        const next = card ? known && inGrid(card, e.key) : e.key === 'ArrowDown' && view.contains(e.target) && grid.children[0];
        if (known && (card || next)) e.preventDefault();
        if (next) goTo(next);
        return;
      }
      const rails = [...rowsEl.querySelectorAll('.qp-rail')].filter((r) => r.children.length && r.offsetParent);
      let next = null;
      if (!card) {
        if (e.key !== 'ArrowDown' || !e.target.closest('.qp-play')) return;
        next = state.mode === 'tv' && active && active.isConnected ? active : rails[0] && rails[0].children[0];
      } else {
        const rail = card.parentNode, sibs = [...rail.children], i = sibs.indexOf(card), r = rails.indexOf(rail);
        const inRow = (k) => { const to = rails[k]; if (!to) return null; const mem = lastCard.get(to); return mem && mem.parentNode === to ? mem : to.children[0]; };
        if (e.key === 'ArrowRight') next = sibs[i + 1] || card;
        else if (e.key === 'ArrowLeft') next = sibs[i - 1] || card;
        else if (e.key === 'Home') next = sibs[0];
        else if (e.key === 'End') next = sibs[sibs.length - 1];
        else if (e.key === 'ArrowDown') next = inRow(r + 1) || card;
        else if (e.key === 'ArrowUp') {
          if (r > 0) next = inRow(r - 1);
          else { trailer().focus({ preventScroll: true }); move(state.mode === 'tv' ? rowsEl : scroll, { top: 0 }); e.preventDefault(); return; }
        } else return;
      }
      if (next) { e.preventDefault(); goTo(next); }
    }
    // Hovering changes nothing but an outline (CSS). Focus and click choose the title on the big screen.
    let drag = null, dragged = false;
    function onMove(e) {
      if (drag) {
        const d = e.clientX - drag.x;
        if (!dragged && Math.abs(d) > 6) { dragged = true; drag.rail.classList.add('qp-dragging'); }
        if (dragged) drag.rail.scrollLeft = drag.left - d;
        return;
      }
    }
    function onDown(e) {
      dragged = false;
      const rail = e.pointerType === 'mouse' && e.button === 0 && e.target.closest('.qp-rail');
      if (rail) drag = { rail, x: e.clientX, left: rail.scrollLeft };
    }
    function onUp() { if (drag) { drag.rail.classList.remove('qp-dragging'); drag = null; } }
    function onClick(e) {
      if (dragged) { dragged = false; e.preventDefault(); return; }
      const all = e.target.closest('.qp-all'); if (all) return show(all._open, 'push');
      const card = e.target.closest('.qp-card'); if (!card) return;
      preview(card, 0);
      if (card._qp.tile) return show({ row: card._qp.tile }, 'push');
      const { meta, rowId } = card._qp;
      if (stack.length) feature(card); else reveal(card);
      if (cb.onSelect) cb.onSelect(meta, rowId);
    }
    function openTrailer() {
      const id = trailerId(hero); if (!id) return;
      const f = h('iframe'); f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
      f.title = `Trailer for ${hero.name}`; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
      dialogName.textContent = hero.name || 'Trailer'; dialog.setAttribute('aria-label', f.title);
      player.replaceChildren(f); dialog.showModal();
    }

    screen.addEventListener('keydown', onKey);
    screen.addEventListener('focusin', (e) => {
      const card = e.target.closest('.qp-card');
      if (card && card !== active) preview(card, 120);
    });
    screen.addEventListener('pointermove', onMove);
    screen.addEventListener('pointerdown', onDown);
    screen.addEventListener('dragstart', (e) => e.preventDefault());
    root.addEventListener('pointerup', onUp); root.addEventListener('pointercancel', onUp);
    screen.addEventListener('click', onClick);
    back.addEventListener('click', () => goBack());
    search.addEventListener('input', () => { drawView(); markActive(); });
    tabs.home.addEventListener('click', () => { goBack('quiet'); move(scroll, { top: 0 }); });
    tabs.library.addEventListener('click', () => show({ library: true }, 'root'));
    tabs.search.addEventListener('click', () => show({ search: true }, 'root'));
    play.addEventListener('click', openTrailer);
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => player.replaceChildren());

    function update(next) {
      if (dead) return;
      const n = next || {}, clean = {};
      if (n.rows) clean.rows = n.rows;
      if (MODES.includes(n.mode)) clean.mode = n.mode;
      const moved = clean.mode && clean.mode !== state.mode;
      state = { ...state, ...clean };
      if (moved) stack = [];
      draw();
      if (moved && hero) writeHero(hero);
      if (moved) { scroll.scrollTop = 0; rowsEl.scrollTop = 0; }
    }
    draw();
    return {
      update, setMode: (mode) => update({ mode }),
      show(rowId) { // bring one row, or its tile, on screen
        const row = !dead && state.rows.find((r) => r.id === rowId); if (!row) return;
        goBack('quiet');
        const card = [...list.querySelectorAll('.qp-card')].find((c) => c._qp.rowId === rowId);
        if (card) { preview(card, 0); reveal(card); } else { const v = sections.get('r:' + rowId); if (v) revealRow(v.sec, true); }
      },
      destroy() {
        dead = true; clearTimeout(hoverTimer); heroToken++;
        root.removeEventListener('pointerup', onUp); root.removeEventListener('pointercancel', onUp);
        if (dialog.open) dialog.close();
        el.remove(); sections.clear(); covers.clear();
      },
    };
  }

  root.QueuedPreview = { mount, poster };
})(window);
