/* The cover editor for one row. Pick a look, then a colour, then lettering; everything else waits under Fine tune.
 *   const api = QueuedCoverEditor.mount(el, { cover, row: { name, id }, shape, posters: [url], defaults, onChange(cover), onReset(), onUseSet(creator) });
 *   api.update(props); api.destroy();
 * It draws no large preview: the page around it does. onChange gives the whole cover (fields: QueuedTiles.FIELDS), at most
 * every 110 ms while a slider moves. Small pictures are drawn when they scroll into view. Classic script. */
(() => {
  'use strict';
  const here = document.currentScript && document.currentScript.src;
  if (here && !document.querySelector('link[href*="cover-editor.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = here.replace(/\.js(\?|$)/, '.css$1'); document.head.append(l); }
  const T = () => window.QueuedTiles, C = () => window.QueuedCovers;
  const ICON = { shuffle: 'M4 7h3.5c2 0 3.2 1 4.3 2.700l1.4 2.600C14.3 14 15.500 15 17.5 15H20M4 17h3.5c1.500 0 2.600-.6 3.5-1.600M13.5 8.600C14.400 7.600 15.500 7 17 7h3M17.5 4.5L20 7l-2.5 2.5M17.5 12.5L20 15l-2.5 2.5', plus: 'M12 5v14M5 12h14', reset: 'M4.5 9.500A8 8 0 1 1 4 13M4 4.5v5h5', more: 'M6 12h.01M12 12h.01M18 12h.01', none: 'M5 19L19 5' };
  const h = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k in e && k !== 'list' && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
    e.append(...kids.flat(3).filter((x) => x != null && x !== false)); return e;
  };
  const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[id]); for (const [k, v] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': id === 'more' ? 3 : 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v); s.append(p); return s; };
  let fonts = false;
  const useFonts = () => { if (fonts || !C().type) return; fonts = true; /* studio-covers.js loads the faces; a page with a strict policy refuses an inline style */; };

  // Small pictures are drawn a few at a time, when they are near the screen and the page is idle.
  const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 400 }) : (fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 30);
  function painter() {
    const jobs = new Map(), queue = new Set(); let busy = false, dead = false;
    const run = (left) => { busy = false; for (const img of queue) { queue.delete(img); const c = jobs.get(img); if (c && !dead) { try { const src = T().url(c()); if (img.src !== src) img.src = src; } catch (e) { console.error(e); } } if (left.timeRemaining() < 6) break; } if (queue.size) kick(); };
    const kick = () => { if (!busy && !dead) { busy = true; idle(run); } };
    const eye = 'IntersectionObserver' in window ? new IntersectionObserver((list) => { for (const x of list) { x.target.ceSeen = x.isIntersecting; if (x.isIntersecting) queue.add(x.target); } kick(); }, { rootMargin: '120px 240px' }) : null;
    return { add(img, make) { jobs.set(img, make); if (eye) eye.observe(img); else { queue.add(img); kick(); } }, again(img) { if (!eye || img.ceSeen) { queue.add(img); kick(); } }, clear() { jobs.clear(); queue.clear(); if (eye) eye.disconnect(); }, stop() { dead = true; this.clear(); } };
  }
  // Arrow keys move inside a group, Tab leaves it.
  function rove(box) {
    const all = () => [...box.querySelectorAll('button, .ce-dot input')], set = (b) => all().forEach((x) => { x.tabIndex = x === b ? 0 : -1; }), pick = () => { const l = all(); set(l.find((x) => x.getAttribute('aria-pressed') === 'true') || l[0]); };
    box.addEventListener('keydown', (e) => { const l = all(), i = l.indexOf(document.activeElement), to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: l.length - 1 }[e.key]; if (to == null || i < 0) return; e.preventDefault(); const b = l[Math.max(0, Math.min(l.length - 1, to))]; set(b); b.focus(); });
    pick(); return pick;
  }

  // What each look can do. Everything not named here applies to all of them.
  const NO = { ticket: ['place', 'align2'], marquee: ['place'], decade: [], scene: ['bg', 'shuffle'], service: ['shuffle', 'accent2'], photo: ['bg', 'shuffle'], tube: [], wall: ['bg'], laurel: [] };
  const OLD_NO = ['align', 'place', 'accent2', 'bg', 'texture', 'dark', 'corner', 'showTitle', 'logoSize'];
  const WORDS = ['title', 'label', 'corner', 'service', 'picture', 'posters'];
  const HIDES = { scene: 1, photo: 1, service: 1 };

  function mount(el, props) {
    const tiles = T(), root = h('div', { class: 'ce' }), paint = painter(), kept = new Map(); let p, cover, view = 'styles', more = false, fineOpen = false, query = '', timer = 0, last = '', styleImgs = new Map(), waitNote = 0, alive = true;
    useFonts(); el.append(root);
    const special = new Set(tiles.STYLES.map((s) => s.id)), can = (f) => !cover.community && (special.has(cover.theme) ? !(NO[cover.theme] || []).includes(f) : !OLD_NO.includes(f));
    const logoOn = (c) => (c.service ? c.service !== 'none' : !!tiles.serviceOnly(c.title || p.row.name));
    const strip = (c) => { const o = {}; for (const [k, v] of Object.entries(c)) if (v !== undefined && v !== '' && v !== null) o[k] = v; return o; };
    const full = (c = cover, quick) => ({ title: p.row.name, ...strip(c), shape: p.shape, seed: p.row.id, ...(quick ? { quick: true } : {}) });
    function take(next) {
      p = { posters: [], defaults: {}, ...p, ...next }; const { seed, shape, ...c } = p.cover || {}; cover = { ...c };
      if (!cover.theme) cover.theme = p.defaults.theme || 'wall'; if (cover.title === p.row.name) delete cover.title;
      p.posters = (p.posters || []).filter((u) => tiles.still(u)); last = JSON.stringify(strip(cover));
    }
    function send() { clearTimeout(timer); timer = 0; if (!alive) return; if (!cover.community && tiles.USES[cover.theme] && p.posters.length && !cover.posters) cover.posters = p.posters.slice(0, 9); const out = strip(cover); last = JSON.stringify(out); if (p.onChange) p.onChange({ ...out }); refresh(); note(); }
    const later = () => { if (!timer) timer = setTimeout(send, 110); };
    const set = (o, soon) => { for (const [k, v] of Object.entries(o)) { if (v === undefined || v === '' || v === null) delete cover[k]; else cover[k] = v; } if (soon) later(); else send(); };
    const refresh = () => { const i = styleImgs.get(cover.theme); if (i && !cover.community) paint.again(i); };

    // ---- Looks ----
    // A look as designed, with this row's own words and pictures. What was changed on a look comes back when you return to it.
    function as(theme) {
      const had = !cover.community && theme === cover.theme ? cover : kept.get(theme); if (had) return had;
      const c = { theme }; for (const k of WORDS) if (cover[k] !== undefined) c[k] = cover[k];
      const d = p.defaults || {}; if (d.service && !c.service) c.service = d.service; if (d.scene && theme === 'scene') c.scene = cover.scene || d.scene; if (theme === d.theme) for (const k of ['accent', 'accent2', 'era']) if (d[k]) c[k] = d[k];
      if (special.has(theme)) c.showTitle = logoOn(c) ? false : HIDES[theme] ? theme === 'photo' : true; if (!tiles.USES[theme]) delete c.posters; else if (p.posters.length) c.posters = p.posters.slice(0, 9);
      if (theme !== 'photo' && cover.photo && !c.picture) c.picture = cover.photo; return c;
    }
    function choose(theme) { if (!cover.community) kept.set(cover.theme, { ...cover }); cover = { ...as(theme) }; delete cover.community; send(); draw(); }
    function styles() {
      const d = p.defaults || {}, own = tiles.STYLES.filter((s) => (s.id === 'photo' ? cover.theme === 'photo' : s.id === 'service' ? cover.service || d.service || cover.theme === 'service' : s.id === 'scene' ? d.scene || cover.theme === 'scene' : true)), first = own.find((s) => s.id === d.theme), old = C().THEMES || [], isOld = old.some((t) => t.id === cover.theme);
      const list = [...(first ? [first] : []), ...own.filter((s) => s !== first), ...(more || isOld ? old : [])]; styleImgs = new Map();
      const box = h('div', { class: 'ce-strip', role: 'group', 'aria-label': 'Look' },
        list.map((s) => { const img = h('img', { alt: '', draggable: 'false' }); styleImgs.set(s.id, img); paint.add(img, () => full(as(s.id), true)); return h('button', { type: 'button', class: 'ce-tile', 'aria-pressed': String(!cover.community && s.id === cover.theme), 'data-style': s.id, onclick: () => choose(s.id) }, h('span', { class: 'ce-pic' }, img), h('span', null, s.name)); }),
        !(more || isOld) && old.length ? h('button', { type: 'button', class: 'ce-tile', onclick: () => { more = true; draw(); const b = root.querySelector(`[data-style="${old[0].id}"]`); if (b) b.focus(); } }, h('span', { class: 'ce-pic' }, icon('more')), h('span', null, `${old.length} more`)) : null);
      rove(box); return box;
    }

    // ---- Colour ----
    const hexed = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '');
    function anyColour(label, key, value) {
      const i = h('i'), input = h('input', { type: 'color', value: hexed(value) || '#888888', 'aria-label': label, oninput: (e) => { box.style.setProperty('--c', e.target.value); box.classList.add('ce-set'); set({ [key]: e.target.value }, true); }, onchange: () => { if (timer) send(); marks(); } }), box = h('span', { class: `ce-dot ce-any${hexed(value) ? ' ce-set' : ''}`, title: label, style: hexed(value) ? `--c:${value}` : '' }, i, input); return box;
    }
    let marks = () => {};
    function colours() {
      const list = tiles.PALETTES[cover.theme] || [['#e4486f'], ['#ffcf87'], ['#3cc8b4'], ['#5c8dff'], ['#b07cff'], ['#f4eefb']];
      const real = list.filter((c) => c[0]), pick = real.length ? real : ['#ff2f92', '#d9541e', '#00a59a', '#1277e8', '#7b2fd0', '#ffb400'].map((c) => [c]), same = (c) => (cover.accent || '').toLowerCase() === c[0] && (!c[1] || (cover.accent2 || c[1]).toLowerCase() === c[1]);
      const dots = pick.map((c) => h('button', { type: 'button', class: 'ce-dot', 'aria-label': `Colour ${c.join(' and ')}`, style: `--c:${c[1] ? `linear-gradient(135deg, ${c[0]} 50%, ${c[1]} 50%)` : c[0]}`, onclick: () => { set({ accent: c[0], accent2: c[1], tint: undefined }); marks(); } }, h('i')));
      const box = h('div', { class: 'ce-dots', role: 'group', 'aria-label': 'Colour' }, dots, anyColour('Any colour', 'accent', cover.accent));
      let pickTab = () => {}; marks = () => { dots.forEach((b, i) => b.setAttribute('aria-pressed', String(same(pick[i])))); pickTab(); }; marks(); pickTab = rove(box); return h('div', { class: 'ce-block' }, h('p', { class: 'ce-h' }, 'Colour'), box);
    }

    // ---- Lettering ----
    function lettering() {
      let text = ''; for (const w of (cover.title || p.row.name || 'Films').split(' ')) { if (text && (text + ' ' + w).length > 12) break; text += (text ? ' ' : '') + w; } text = Array.from(text).slice(0, 14).join(''); const logo = special.has(cover.theme) && logoOn(cover) && cover.showTitle !== true && !cover.label && !cover.corner; if (logo) return null; // a logo brings its own letters
      const make = (id, name, css) => h('button', { type: 'button', class: 'ce-font', 'aria-pressed': String((cover.font || '') === id), onclick: (e) => { set({ font: id, ...(HIDES[cover.theme] && !logoOn(cover) ? { showTitle: true } : {}) }); [...box.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } }, h('b', { style: css }, text), h('small', null, name));
      const box = h('div', { class: 'ce-strip', role: 'group', 'aria-label': 'Lettering' }, make('', 'As designed', ''), tiles.FONTS.map((f) => make(f.id, f.name, `font-family:${C().type.family(f.id)}`))); rove(box);
      return h('div', { class: 'ce-block' }, h('p', { class: 'ce-h' }, 'Lettering'), box);
    }
    const shuffle = () => { set({ shuffle: 1 + Math.floor(Math.random() * 99998) }); };

    // ---- Fine tune ----
    let uid = 0; const id = () => `ce${Math.random().toString(36).slice(2, 7)}${uid++}`;
    const range = (label, key, min, max, mid) => { const i = id(), v = cover[key] == null ? mid : cover[key], pos = (x) => `${((x - min) / (max - min)) * 100}%`; return h('div', { class: 'ce-line' }, h('label', { for: i }, label), h('input', { id: i, class: 'ce-range', type: 'range', min: String(min), max: String(max), value: String(v), style: `--p:${pos(v)}`, 'data-key': key, oninput: (e) => { const n = +e.target.value; e.target.style.setProperty('--p', pos(n)); set({ [key]: n }, true); }, onchange: () => { if (timer) send(); }, ondblclick: (e) => { e.target.value = String(mid); e.target.style.setProperty('--p', pos(mid)); set({ [key]: undefined }); } })); };
    const text = (label, key, max, ghost) => { const i = id(); return h('div', { class: 'ce-line' }, h('label', { for: i }, label), h('input', { id: i, class: 'ce-field', type: 'text', maxlength: String(max), value: String(cover[key] || ''), placeholder: ghost || '', autocomplete: 'off', 'data-key': key, oninput: (e) => set({ [key]: e.target.value.trim() || undefined }, true), onchange: () => { if (timer) send(); } })); };
    const seg = (label, key, opts) => { const box = h('div', { class: 'ce-seg', role: 'group', 'aria-label': label }, opts.map(([v, name]) => h('button', { type: 'button', 'aria-pressed': String((cover[key] || '') === v), onclick: (e) => { const on = e.currentTarget.getAttribute('aria-pressed') === 'true'; set({ [key]: on ? undefined : v }); [...box.children].forEach((b) => b.setAttribute('aria-pressed', String(!on && b === e.currentTarget))); } }, name))); rove(box); return h('div', { class: 'ce-line' }, h('span', { 'aria-hidden': 'true' }, label), box); };
    const choice = (label, key, items, blank, value) => { const i = id(), now = value === undefined ? cover[key] || '' : value; return h('div', { class: 'ce-line' }, h('label', { for: i }, label), h('select', { id: i, class: 'ce-field', 'data-key': key, onchange: (e) => { const v = e.target.value || undefined; set({ [key]: v, ...(key === 'service' ? { showTitle: v === 'none' } : {}) }); draw(); } }, blank && h('option', { value: '' }, blank), items.map((x) => { const o = h('option', { value: x.id }, x.name); o.selected = x.id === now; return o; }))); };
    const tick = (label, on, fn) => h('label', { class: 'ce-tick' }, h('span', null, label), h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: (e) => fn(e.target.checked) }));

    const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'Your picture' }); let told = '';
    picker.addEventListener('change', async () => {
      const f = picker.files[0]; picker.value = ''; if (!f) return; const url = URL.createObjectURL(f);
      try {
        const img = new Image(); img.src = url; await img.decode(); const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), c = h('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext('2d'); g.fillStyle = '#17101f'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); told = '';
        const data = c.toDataURL('image/jpeg', 0.82); if (cover.community || !tiles.TAKES[cover.theme] || cover.theme === 'collage') { kept.set(cover.theme, { ...cover }); cover = { ...as('spotlight') }; } delete cover.photo; set({ picture: data, zoom: undefined, px: undefined, py: undefined }); draw();
      } catch (e) { told = 'That file could not be read as a picture. Try a JPEG or PNG.'; draw(); } finally { URL.revokeObjectURL(url); }
    });
    const uploadTile = (name) => h('button', { type: 'button', class: 'ce-tile', onclick: () => picker.click() }, h('span', { class: 'ce-pic' }, icon('plus')), h('span', null, name));
    function pictures() {
      const mine = /^data:/.test(cover.picture || ''), stills = p.posters.slice(0, 12), fills = tiles.USES[cover.theme], now = cover.picture || (fills ? '' : 'none');
      const tile = (v, name, inner) => h('button', { type: 'button', class: 'ce-tile', 'aria-label': name, 'aria-pressed': String(now === v), onclick: () => { set({ picture: v || undefined, zoom: undefined, px: undefined, py: undefined }); draw(); } }, h('span', { class: 'ce-pic' }, inner), v === 'none' && h('span', null, 'None'), v === '' && h('span', null, 'As designed'));
      const box = h('div', { class: 'ce-strip ce-still', role: 'group', 'aria-label': 'Picture' }, uploadTile(mine ? 'Change' : 'Upload'), mine && tile(cover.picture, 'Your picture', h('img', { alt: '', src: cover.picture })), cover.theme !== 'collage' && stills.map((u, i) => tile(u, `Picture ${i + 1} from this row`, h('img', { alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', src: tiles.still(u), onerror: (e) => e.target.closest('button').remove() }))), tile('none', 'No picture', icon('none')), fills && now ? tile('', 'As designed', icon('reset')) : null); rove(box); return box;
    }
    function fine() {
      const t = cover.theme, logo = special.has(t) && !['scene', 'photo'].includes(t) && logoOn(cover), service = (special.has(t) && !['scene', 'photo'].includes(t)) && (logo || cover.service === 'none' || (p.defaults || {}).service), pic = !cover.community && tiles.TAKES[t];
      const body = cover.community ? [range('Zoom', 'zoom', 100, 300, 100), range('Left, right', 'px', 0, 100, 50), range('Up, down', 'py', 0, 100, 50)] : [
        text('Name', 'title', 200, p.row.name), can('showTitle') && tick(logo ? 'Write the name too' : 'Show the name', logo || HIDES[t] ? cover.showTitle === true : cover.showTitle !== false, (on) => set({ showTitle: on })),
        text('Small line', 'label', 60), can('corner') && text('Corner', 'corner', 40),
        t === 'scene' && choice('Scene', 'scene', tiles.SCENES), t === 'shapes' && choice('Object', 'emblem', tiles.EMBLEMS, 'Fits the name'), t === 'decade' && choice('Decade', 'era', tiles.ERAS, 'Fits the name'),
        service && choice('Logo', 'service', [{ id: 'none', name: 'No logo, the name' }, ...tiles.SERVICES], logo ? '' : 'Fits the name'),
        h('h4', null, 'Lettering'), (!logo || cover.showTitle === true) && range('Size', 'size', 50, 170, 100), logo && can('logoSize') && range('Logo size', 'logoSize', 40, 170, 100), can('align') && seg('Side', 'align', [['left', 'Left'], ['center', 'Middle'], ['right', 'Right']]), can('place') && seg('Height', 'place', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]), seg('Letters', 'letters', [['none', 'Aa'], ['upper', 'AA'], ['lower', 'aa'], ['title', 'Aa Aa']]),
        pic && [h('h4', null, 'Picture'), pictures(), told && h('p', { class: 'ce-note', role: 'status' }, told), (cover.picture !== 'none' && (cover.picture || tiles.USES[t])) && [range('Zoom', 'zoom', t === 'collage' ? 50 : 100, t === 'collage' ? 200 : 300, 100), t !== 'collage' && range('Left, right', 'px', 0, 100, 50), t !== 'collage' && range('Up, down', 'py', 0, 100, 40)]],
        t === 'shapes' && range('Object size', 'zoom', 50, 160, 100),
        (can('dark') || can('texture')) && [h('h4', null, 'Surface'), range('Darkness', 'dark', 0, 100, 50), range('Texture', 'texture', 0, 100, 50)],
        can('accent2') && h('div', { class: 'ce-line' }, h('span', { 'aria-hidden': 'true' }, 'Second colour'), h('div', { class: 'ce-row' }, anyColour('Second colour', 'accent2', cover.accent2))),
        can('bg') && h('div', { class: 'ce-line' }, h('span', { 'aria-hidden': 'true' }, 'Background'), h('div', { class: 'ce-row' }, anyColour('Background colour', 'bg', cover.bg), cover.bg && h('button', { type: 'button', class: 'ce-btn ce-plain', onclick: () => { set({ bg: undefined }); draw(); } }, 'Clear'))),
      ];
      return h('details', { class: 'ce-fine', open: fineOpen, ontoggle: (e) => { fineOpen = e.target.open; } }, h('summary', null, 'Fine tune'), h('div', { class: 'ce-body' }, body));
    }

    // ---- Community: matches first, then everything, always next to the maker's name ----
    const pickOf = (pack, i) => { const ref = `${pack.id}/${i[0]}`, on = cover.community === ref; return h('button', { type: 'button', class: 'ce-tile', 'aria-pressed': String(on), 'data-ref': ref, onclick: () => { if (!cover.community) kept.set(cover.theme, { ...cover }); cover = { theme: cover.theme, ...(cover.title ? { title: cover.title } : {}), ...(cover.service ? { service: cover.service } : {}), community: ref }; send(); root.querySelectorAll('[data-ref]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ref === ref))); drawFine(); } }, h('span', { class: `ce-pic${i[3].includes(p.shape) ? '' : ' ce-odd'}` }, h('img', { alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', src: tiles.packUrl({ community: ref, shape: p.shape }) })), h('span', null, i[1])); };
    function community() {
      const row = { id: p.row.id, name: cover.title || p.row.name, s: p.row.s || [] }, list = h('div', { class: 'ce-block', style: 'gap:18px' }), words = () => query.toLowerCase().split(/\s+/).filter(Boolean);
      const fill = () => {
        const q = words(); const top = (k) => { const b = tiles.matchesOf(k, row); return b ? tiles.scoreOf(b, row) : 0; };
        list.replaceChildren(...[...tiles.PACKS].sort((a, b) => top(b) - top(a)).map((pack) => {
          const best = tiles.matchesOf(pack, row), hit = (i) => q.every((w) => `${i[1]} ${i[2]} ${i[4].join(' ')} ${pack.name}`.toLowerCase().includes(w)), items = pack.items.filter(hit); if (!items.length) return null;
          const fits = q.length ? [] : pack.items.map((i) => [i, i === best ? 1000 : tiles.scoreOf(i, row)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]), kinds = [...new Set(items.map((i) => i[2]))].sort((a, b) => (fits[0] ? (b === fits[0][2]) - (a === fits[0][2]) : 0));
          const grid = (l) => { const g = h('div', { class: 'ce-grid', role: 'group' }, l.map((i) => pickOf(pack, i))); rove(g); return g; };
          return h('section', { class: 'ce-maker', 'aria-label': `Covers by ${pack.name}` }, h('div', { class: 'ce-by' }, h('a', { href: pack.link, target: '_blank', rel: 'noopener' }, pack.name), p.onUseSet && h('button', { type: 'button', class: 'ce-btn', onclick: () => p.onUseSet(pack.id) }, `Use ${pack.name}’s set`)),
            fits.length > 0 && [h('p', { class: 'ce-kind' }, 'Fits this row'), grid(fits)], kinds.map((k) => { const l = items.filter((i) => i[2] === k); return q.length || l.length <= 3 ? [h('p', { class: 'ce-kind' }, k), grid(l)] : lazyKind(k, l, grid); }));
        }).filter(Boolean)); if (!list.childElementCount) list.append(h('p', { class: 'ce-note', role: 'status' }, `No community cover for “${query}”.`));
      };
      // Long kinds show their first three until asked for the rest.
      const lazyKind = (k, l, grid) => { const box = h('div', { class: 'ce-block' }, h('p', { class: 'ce-kind' }, k), grid(l.slice(0, 3)), h('button', { type: 'button', class: 'ce-btn', 'aria-label': `All ${l.length} covers in ${k}`, onclick: () => { const g = grid(l); box.replaceChildren(box.firstChild, g); const b = g.children[3]; if (b) b.focus(); } }, `All ${l.length}`)); return box; };
      fill(); return [h('input', { class: 'ce-field', type: 'search', value: query, placeholder: 'Search community covers', 'aria-label': 'Search community covers', oninput: (e) => { query = e.target.value; clearTimeout(waitNote); waitNote = setTimeout(fill, 140); } }), list];
    }

    // ---- Together ----
    const noteBox = h('p', { class: 'ce-note', role: 'status', hidden: true });
    async function note() {
      const c = full(), uses = !c.community && tiles.TAKES[c.theme] && c.picture !== 'none' && (tiles.USES[c.theme] || /^https/.test(c.picture || '')), at = last; let say = '';
      if (uses && !/^data:/.test(c.picture || '')) { if (!p.posters.length && !c.posters && !c.picture) say = 'This row has no pictures yet, so the look draws its own.'; else { const r = await tiles.prepare(c); if (!alive || at !== last) return; if (!r.ok && tiles.artKey(c).indexOf('1') < 0) say = 'The pictures of these titles may not be used here, so the look draws its own. Your own picture works.'; } }
      if (alive) { noteBox.textContent = say; noteBox.hidden = !say; }
    }
    let fineBox = null; const drawFine = () => { if (fineBox) { const n = fine(); fineBox.replaceWith(n); fineBox = n; } };
    function draw() {
      const at = root.querySelector('.ce-strip'), x = at ? at.scrollLeft : null, focus = root.contains(document.activeElement) ? document.activeElement : null, key = focus && (focus.dataset.style || focus.dataset.key); paint.clear(); root.className = `ce ce-${p.shape || 'wide'}`;
      const tab = (v, name) => h('button', { type: 'button', 'aria-pressed': String(view === v), onclick: () => { if (view !== v) { view = v; draw(); root.querySelector('.ce-seg button[aria-pressed="true"]').focus({ preventScroll: true }); } } }, name);
      const head = tiles.PACKS.length ? h('div', { class: 'ce-seg', role: 'group', 'aria-label': 'Covers' }, tab('styles', 'Styles'), tab('community', 'Community')) : null; if (head) rove(head);
      fineBox = fine();
      const acts = h('div', { class: 'ce-acts' }, !cover.community && can('shuffle') && h('button', { type: 'button', class: 'ce-btn', onclick: shuffle }, icon('shuffle'), 'Shuffle'), h('button', { type: 'button', class: 'ce-btn', onclick: () => picker.click() }, icon('plus'), 'Your picture'));
      const reset = h('button', { type: 'button', class: 'ce-btn ce-plain', onclick: () => { kept.clear(); clearTimeout(timer); timer = 0; if (p.onReset) p.onReset(); } }, icon('reset'), 'Reset cover');
      root.replaceChildren(...[head, view === 'styles' ? [styles(), noteBox, !cover.community && colours(), !cover.community && lettering(), acts] : community(), fineBox, reset, picker].flat().filter(Boolean));
      const now = root.querySelector('.ce-strip'); if (now) { if (x != null) now.scrollLeft = x; const on = now.querySelector('[aria-pressed="true"]'); if (on && (on.offsetLeft < now.scrollLeft || on.offsetLeft + on.offsetWidth > now.scrollLeft + now.clientWidth)) now.scrollLeft = on.offsetLeft - 40; }
      if (key) { const b = root.querySelector(`[data-style="${key}"], [data-key="${key}"]`); if (b) b.focus({ preventScroll: true }); }
      note();
    }
    take(props); if (cover.community) view = 'community'; draw();
    return {
      update(next) { const was = [p.shape, p.row.name, p.row.id, JSON.stringify(p.posters)].join('|'), before = last; if (timer) return; take(next); if (last !== before || was !== [p.shape, p.row.name, p.row.id, JSON.stringify(p.posters)].join('|')) { if (before !== last) kept.delete(cover.theme); draw(); } },
      destroy() { alive = false; clearTimeout(timer); clearTimeout(waitNote); paint.stop(); root.remove(); },
    };
  }
  window.QueuedCoverEditor = { mount };
})();
