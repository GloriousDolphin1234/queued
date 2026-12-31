/* Library, queue and filters. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, { $, h, icon } = S;
  const norm = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const rowById = (id) => S.profile().state.rows.find((r) => r.i === id);
  const say = (t) => { let e = $('say'); if (!e) document.body.append(e = h('p', { id: 'say', class: 'sr-only', 'aria-live': 'polite' })); e.textContent = t; };
  const SHAPES = [['wide', 'Wide'], ['poster', 'Poster'], ['square', 'Square']];
  const shapeOf = (s, g) => (s.gs || {})[g] || 'wide';
  const setShape = (s, g, v) => { s.gs = { ...s.gs }; if (v === 'wide') delete s.gs[g]; else s.gs[g] = v; };
  const plain = (r, id) => r.s.length === 1 && r.s[0] === id && !r.m; // an untouched library row

  // ---- Library ----
  const open = new Set();
  function renderLibrary() {
    const typed = $('libSearch').value.trim(), q = norm(typed), cat = $('libCat').value, rows = S.profile().state.rows;
    let shown = 0;
    const groups = S.index.categories.filter((c) => !cat || c.id === cat).map((c) => {
      const mine = S.index.catalogs.filter((x) => x.category === c.id), items = mine.map((x) => {
        const hits = q ? (S.sources[x.id] || []).filter((m) => norm(m.name).includes(q)).map((m) => m.name) : [];
        if (q && !hits.length && !norm(`${x.name} ${x.description || ''} ${c.name}`).includes(q)) return null;
        shown++;
        return libItem(x, hits, rows);
      }).filter(Boolean);
      if (!items.length) return null;
      const tiled = mine.every((x) => rows.some((r) => plain(r, x.id) && r.g));
      return h('section', { class: 'lib-group' }, h('div', { class: 'lib-head' }, h('h3', null, c.name),
        !q && mine.length > 1 && (tiled ? h('span', { class: 'hint' }, 'Shown as tiles') : h('button', { type: 'button', class: 'btn btn-quiet', 'aria-label': `Add ${c.name} as tiles`, data: { k: 'tiles' + c.id }, onclick: () => addTiles(c, mine) }, 'Add as tiles'))), h('ul', null, items));
    });
    S.fill($('libList'), groups, !shown && h('div', { class: 'empty' }, h('p', null, q ? `No row or title matches “${typed}”.` : 'The library is empty.'),
      q && h('button', { type: 'button', class: 'btn', onclick: () => S.makeFrom(typed) }, 'Make a row from this')));
    $('libCount').textContent = q ? `${S.plural(shown, 'row')} found` : '';
  }
  function addTiles(c, mine) {
    S.edit((p) => {
      const g = c.name.slice(0, 40), fresh = !p.state.rows.some((r) => r.g === g);
      mine.forEach((x) => { const r = p.state.rows.find((y) => plain(y, x.id)); if (r) r.g = g; else p.state.rows.push({ ...S.rowFromCatalog(x), i: S.newRowId(x.id), g }); });
      if (fresh) setShape(p.state, g, S.shapeFor(g));
    }, `Added ${c.name} as tiles`);
  }
  function libItem(c, hits, rows) {
    const own = rows.find((r) => plain(r, c.id)), inside = !own && rows.find((r) => r.s.includes(c.id));
    const metas = S.sources[c.id] || [], isOpen = open.has(c.id);
    const toggle = () => S.edit((p) => {
      if (own) p.state.rows = p.state.rows.filter((r) => r.i !== own.i);
      else p.state.rows.push({ ...S.rowFromCatalog(c), i: S.newRowId(c.id) });
    }, own ? `Removed ${own.n}` : `Added ${c.name}`);
    return h('li', { class: 'lib' + (own || inside ? ' on' : '') },
      h('button', { type: 'button', class: 'lib-main', 'aria-expanded': String(isOpen), data: { k: 'o' + c.id }, onclick: () => { isOpen ? open.delete(c.id) : open.add(c.id); renderLibrary(); } },
        h('span', { class: 'fan' }, metas.slice(0, 3).map((m) => S.art(m))),
        h('span', { class: 'lib-text' }, h('strong', null, c.name),
          h('span', { class: 'hint' }, hits.length ? `Has ${hits.slice(0, 2).join(', ')}` : inside ? `Merged into ${inside.n}` : `${S.typeWord(c.type)}, ${S.plural(metas.length || c.count || 0, 'title')}`))),
      h('button', { type: 'button', class: 'icon-btn lib-add', 'aria-pressed': String(!!own), 'aria-label': own ? `Remove ${c.name}` : `Add ${c.name}`, title: own ? 'Remove from your queue' : 'Add to your queue', data: { k: 'a' + c.id }, onclick: toggle }, icon(own ? 'check' : 'plus')),
      isOpen && h('div', { class: 'lib-open' }, c.description && h('p', { class: 'hint' }, c.description),
        h('ul', null, metas.map((m) => h('li', null, h('span', null, m.name), h('span', { class: 'hint' }, [Q.yearOf(m) || '', +m.imdbRating > 0 && `rated ${m.imdbRating}`].filter(Boolean).join(', ')))))));
  }
  $('libSearch').addEventListener('input', S.debounce(renderLibrary, 120));
  $('libCat').addEventListener('change', renderLibrary);
  S.initLibrary = () => $('libCat').replaceChildren(h('option', { value: '' }, 'All categories'), ...S.index.categories.map((c) => h('option', { value: c.id }, c.name)));

  // ---- Queue. A block is a loose row or a heading with its tiles; both kinds of list reorder the same way. ----
  let picking = false; const picked = new Set();
  const stop = () => { picking = false; picked.clear(); };
  function reorder(g, from, to, name) { // g: the heading whose tiles move, or null for whole blocks
    const all = S.blocks(S.profile().state), list = g == null ? all : all.find((b) => b.kind === 'tiles' && b.title === g).rows;
    if (to < 0 || to >= list.length || to === from) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
    S.edit((p) => { p.state.rows = all.flatMap((b) => b.rows); });
    say(`${name} is now number ${to + 1} of ${list.length}`);
  }
  function removeRows(ids) {
    const name = rowById(ids[0]).n;
    S.edit((p) => { p.state.rows = p.state.rows.filter((r) => !ids.includes(r.i)); }, ids.length === 1 ? `Removed ${name}` : `Removed ${ids.length} rows`);
  }
  // The originals of a merged row, kept so that splitting gives them back. They only count while they still describe the row.
  const partsOf = (p, r) => { const a = (p.parts || {})[r.i]; return a && a.length > 1 && [...new Set(a.flatMap((x) => x.s))].join() === r.s.join() ? a : null; };
  function merge(ids) {
    S.edit((p) => {
      const rows = p.state.rows, from = rows.filter((r) => ids.includes(r.i)), first = from[0], names = from.map((r) => r.n), seen = new Set();
      const m = from.flatMap((r) => r.m || []).filter((x) => !seen.has(x[0]) && seen.add(x[0]));
      const row = { i: first.i, n: (names.length === 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} more`).slice(0, 80), t: first.t, s: [...new Set(from.flatMap((r) => r.s))] };
      if (m.length) row.m = m;
      if (first.g) row.g = first.g;
      p.parts = { ...p.parts, [row.i]: from.flatMap((r) => partsOf(p, r) || [JSON.parse(JSON.stringify(r))]) };
      p.state.rows = rows.filter((r) => r === first || !ids.includes(r.i)).map((r) => (r === first ? row : r));
      S.sel = row.i;
    }, `Merged ${ids.length} rows into one`);
  }
  const canSplit = (r) => r.s.length + (r.m ? 1 : 0) > 1 || !!partsOf(S.profile(), r);
  function split(id) {
    S.edit((p) => {
      const i = p.state.rows.findIndex((r) => r.i === id), row = p.state.rows[i];
      let parts = partsOf(p, row);
      if (!parts) { parts = row.s.map((s) => { const c = S.cat(s); return c ? S.rowFromCatalog(c) : { i: s, n: s, t: row.t, s: [s] }; }); if (row.m) parts.push({ i: `${id}-picks`, n: `${row.n} picks`, t: row.t, s: [], m: row.m }); }
      if (p.parts) delete p.parts[id];
      p.state.rows.splice(i, 1, ...parts.map(({ g, ...x }) => (row.g ? { ...x, g: row.g } : x)));
      p.state.rows = Q.cleanState(p.state).rows; // keeps ids unique
      S.sel = p.state.rows[i].i;
    }, 'Split the row');
  }

  // ---- Tiles dialog ----
  let tileIds = [], tileShape = 'wide', shapeTouched = false;
  function askTiles(ids) {
    tileIds = ids; shapeTouched = false;
    const s = S.profile().state, heads = [...new Set([...s.rows.map((r) => r.g).filter(Boolean), 'Discover', 'Streaming services', 'Genres'])];
    const cats = [...new Set(ids.map((id) => (S.cat(rowById(id).s[0]) || {}).category))], one = cats.length === 1 && S.index.categories.find((c) => c.id === cats[0]);
    const pick = (v) => { $('tilesName').value = v; guess(); };
    S.fill($('tilesIdeas'), heads.map((n) => h('button', { type: 'button', class: 'chip', data: { k: n }, onclick: () => pick(n) }, n)));
    pick(one ? one.name : 'Discover'); $('tilesDlg').showModal(); $('tilesName').select();
  }
  function guess() {
    const n = $('tilesName').value.trim(), s = S.profile().state;
    if (!shapeTouched) tileShape = s.rows.some((r) => r.g === n) ? shapeOf(s, n) : S.shapeFor(n);
    S.seg($('tilesShape'), SHAPES, tileShape, (v) => { tileShape = v; shapeTouched = true; guess(); });
    $('tilesIdeas').querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.k === n)));
  }
  $('tilesName').addEventListener('input', guess);
  $('tilesForm').addEventListener('submit', (e) => {
    e.preventDefault(); const g = $('tilesName').value.trim().slice(0, 40); if (!g) { $('tilesName').focus(); return; }
    $('tilesDlg').close(); stop(); S.sel = 'g:' + g;
    S.edit((p) => { p.state.rows.forEach((r) => { if (tileIds.includes(r.i)) r.g = g; }); setShape(p.state, g, tileShape); }, `Showing ${S.plural(tileIds.length, 'row')} as tiles under ${g}`);
  });

  // ---- Queue drawing ----
  function renderQueue() {
    const s = S.profile().state, rows = s.rows, comp = new Map(S.compiled().map((c) => [c.id, c])), blocks = S.blocks(s);
    [...picked].forEach((id) => { if (!rowById(id)) picked.delete(id); });
    if (S.sel && !rowById(S.sel) && !blocks.some((b) => 'g:' + b.title === S.sel)) S.sel = null;
    S.fill($('queueList'), blocks.map((b, i) => (b.kind === 'row' ? item(b.rows[0], i, blocks.length, comp, null) : group(b, i, blocks.length, comp))),
      !rows.length && h('li', { class: 'empty' }, h('p', null, 'Your queue is empty. Add a row from the library, or make one from a mood.'), h('button', { type: 'button', class: 'btn', onclick: () => S.show('library') }, 'Open library')));
    $('selectBtn').hidden = !rows.length && !picking;
    $('selectBtn').textContent = picking ? 'Done' : 'Select rows';
    $('queueBar').hidden = !picking;
    const ids = rows.filter((r) => picked.has(r.i)).map((r) => r.i), n = ids.length;
    S.fill($('queueBar'), !n ? h('p', { class: 'hint' }, 'Tick the rows you want to change together.') : [
      h('button', { type: 'button', class: 'act', disabled: n < 2, onclick: () => { stop(); merge(ids); } }, h('strong', null, n < 2 ? 'Merge into one row' : `Merge ${n} rows into one`), h('span', { class: 'hint' }, n < 2 ? 'Tick at least two rows' : 'All their titles in a single row')),
      h('button', { type: 'button', class: 'act', onclick: () => askTiles(ids) }, h('strong', null, 'Show as tiles'), h('span', { class: 'hint' }, 'One heading, with a picture for each row')),
      h('button', { type: 'button', class: 'btn btn-danger', onclick: () => { stop(); removeRows(ids); } }, n > 1 ? `Remove ${n} rows` : 'Remove row')]);
  }
  $('selectBtn').addEventListener('click', () => { if (picking) stop(); else picking = true; renderQueue(); });

  const onOff = (key, name, on, flip) => h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': `Show ${name}`, title: on ? 'Turn off' : 'Turn on', data: { k: 's' + key }, onclick: flip });
  const mover = (key, name, i, len, g) => h('span', { class: 'q-move' },
    h('button', { type: 'button', disabled: i === 0, 'aria-label': `Move ${name} up`, data: { k: 'u' + key }, onclick: () => reorder(g, i, i - 1, name) }, icon('up')),
    h('button', { type: 'button', disabled: i === len - 1, 'aria-label': `Move ${name} down`, data: { k: 'd' + key }, onclick: () => reorder(g, i, i + 1, name) }, icon('down')));
  function gripFor(li, key, name, i, g) {
    const b = h('button', { type: 'button', class: 'grip', 'aria-label': `Drag ${name}, or press the up and down arrow keys`, data: { k: 'g' + key }, onkeydown: (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); reorder(g, i, i + d, name); } } }, icon('grip'));
    b.addEventListener('pointerdown', (e) => drag(e, li, b, (to) => reorder(g, i, to, name)));
    return b;
  }
  const seg = (label, items, value, pick) => { const el = h('div', { class: 'seg', role: 'group', 'aria-label': label }); S.seg(el, items, value, pick); return el; };
  const select = (key, first) => () => { S.sel = S.sel === key ? null : key; S.refresh(); if (S.sel) S.scrollToRow(first); };

  function group(b, i, len, comp) {
    const g = b.title, key = 'g:' + g, sel = S.sel === key && !picking, on = b.rows.filter((r) => !r.o).length;
    const li = h('li', { class: 'q group' + (sel ? ' sel' : '') + (on ? '' : ' off') });
    const text = h('span', { class: 'q-text' }, h('strong', null, g), h('span', { class: 'hint' }, !on ? 'Off' : on < b.rows.length ? `${on} of ${S.plural(b.rows.length, 'tile')} on` : `${S.plural(on, 'tile')}`));
    li.append(picking ? h('div', { class: 'q-line' }, h('span', { class: 'q-main' }, text)) : h('div', { class: 'q-line' }, gripFor(li, key, g, i, null),
      h('button', { type: 'button', class: 'q-main', 'aria-expanded': String(sel), data: { k: 'm' + key }, onclick: select(key, b.rows[0].i) }, text),
      onOff(key, g, on > 0, () => S.edit((p) => p.state.rows.forEach((r) => { if (r.g === g) { if (on) r.o = 1; else delete r.o; } }), `Turned ${on ? 'off' : 'on'} ${g}`)),
      mover(key, g, i, len, null)));
    if (sel) li.append(h('div', { class: 'q-more' },
      h('div', null, h('label', { class: 'label', for: 'renameGroup' }, 'Heading'), h('input', { id: 'renameGroup', class: 'field', value: g, maxlength: 40, autocomplete: 'off', data: { k: 'gn' },
        onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
        onchange: (e) => { const v = e.target.value.trim().slice(0, 40); if (!v) { e.target.value = g; return; } if (v === g) return; S.sel = 'g:' + v; S.edit((p) => { if (!p.state.rows.some((r) => r.g === v)) setShape(p.state, v, shapeOf(p.state, g)); p.state.rows.forEach((r) => { if (r.g === g) r.g = v; }); }); } })),
      seg('Tile shape', SHAPES, b.aspect, (v) => S.edit((p) => setShape(p.state, g, v))),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', onclick: () => { S.sel = null; S.edit((p) => p.state.rows.forEach((r) => { if (r.g === g) delete r.g; }), `Ungrouped ${g}`); } }, 'Ungroup'),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: () => S.edit((p) => { p.state.rows = p.state.rows.filter((r) => r.g !== g); }, `Removed ${g}`) }, 'Remove all'))));
    li.append(h('ol', { class: 'q-tiles' }, b.rows.map((r, j) => item(r, j, b.rows.length, comp, g))));
    return li;
  }

  function item(r, i, len, comp, g) {
    const c = comp.get(r.i), raw = S.rawCount(r), n = c ? c.metas.length : 0, sel = S.sel === r.i && !picking, bad = r.s.some((s) => S.failed.has(s)), wait = !bad && r.s.some((s) => !S.sources[s]);
    const count = wait ? 'loading' : bad ? 'part of it did not load' : n === raw ? S.plural(n, 'title') : `${n} of ${S.plural(raw, 'title')}`;
    const li = h('li', { class: 'q' + (sel ? ' sel' : '') + (r.o ? ' off' : n || wait ? '' : ' none') });
    const text = h('span', { class: 'q-text' }, h('strong', null, r.n), h('span', { class: 'hint' }, r.o ? 'Off' : `${c && c.metas.some((m) => m.type !== r.t) ? 'Mixed' : S.typeWord(r.t)}, ${count}`));
    if (picking) {
      li.append(h('label', { class: 'q-pick' }, h('input', { type: 'checkbox', checked: picked.has(r.i), data: { k: 'c' + r.i }, onchange: (e) => { e.target.checked ? picked.add(r.i) : picked.delete(r.i); renderQueue(); } }), S.coverThumb(r), text));
      return li;
    }
    li.append(h('div', { class: 'q-line' }, gripFor(li, r.i, r.n, i, g),
      h('button', { type: 'button', class: 'q-main', 'aria-expanded': String(sel), data: { k: 'm' + r.i }, onclick: select(r.i, r.i) }, S.coverThumb(r), text),
      onOff(r.i, r.n, !r.o, () => S.edit(() => { const x = rowById(r.i); if (x.o) delete x.o; else x.o = 1; })),
      mover(r.i, r.n, i, len, g)));
    if (sel) {
      const from = r.s.map((s) => (S.cat(s) || { name: s }).name).concat(r.m ? [S.plural(r.m.length, 'picked title')] : []), origin = (S.profile().origins || {})[r.i];
      li.append(h('div', { class: 'q-more' },
        h('div', null, h('label', { class: 'label', for: 'renameRow' }, 'Row name'),
          h('input', { id: 'renameRow', class: 'field', value: r.n, maxlength: 80, autocomplete: 'off', data: { k: 'n' + r.i },
            onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
            onchange: (e) => { const v = e.target.value.trim(); if (!v) e.target.value = r.n; else S.edit(() => { rowById(r.i).n = v; }); } })),
        seg('Row type', [['movie', 'Movies'], ['series', 'Series']], r.t, (t) => S.edit(() => { rowById(r.i).t = t; })),
        from.length > 1 && h('p', { class: 'hint' }, `Made from ${from.join(', ')}.`),
        h('div', { class: 'btns' },
          canSplit(r) && h('button', { type: 'button', class: 'btn', onclick: () => split(r.i) }, 'Split row'),
          origin && origin.pmdb && h('button', { type: 'button', class: 'btn', data: { k: 'pm' }, onclick: (e) => S.refreshPmdb(r.i, e.currentTarget) }, 'Refresh from PublicMetaDB'),
          h('button', { type: 'button', class: 'btn', onclick: () => S.show('covers') }, 'Edit cover'),
          g != null && h('button', { type: 'button', class: 'btn', onclick: () => S.edit(() => { delete rowById(r.i).g; }, `Took ${r.n} out of ${g}`) }, 'Take out of tiles'),
          h('button', { type: 'button', class: 'btn btn-danger', onclick: () => removeRows([r.i]) }, 'Remove row'))));
    }
    return li;
  }

  // Pointer drag, the same for mouse, pen and touch. The list reorders under the pointer; the drop saves it.
  function drag(e, li, grip, drop) {
    if (e.button) return;
    e.preventDefault(); grip.focus({ preventScroll: true });
    const list = li.parentNode, box = $('queueList'), start = [...list.children].indexOf(li), grab = e.clientY - li.getBoundingClientRect().top; let y = e.clientY, raf;
    li.classList.add('dragging');
    const mid = (n) => { const b = n.getBoundingClientRect(); return b.top + b.height / 2; };
    const place = () => {
      li.style.transform = '';
      const at = y - grab, tall = li.offsetHeight;
      for (let n; (n = li.nextElementSibling) && at + tall > mid(n);) n.after(li);
      for (let n; (n = li.previousElementSibling) && at < mid(n);) list.insertBefore(li, n);
      li.style.transform = `translateY(${at - li.getBoundingClientRect().top}px)`;
    };
    const step = () => {
      place();
      const inner = getComputedStyle(box).overflowY === 'auto', sc = inner ? box : document.scrollingElement, b = inner ? box.getBoundingClientRect() : { top: 70, bottom: innerHeight - 80 };
      if (y < b.top + 30) sc.scrollTop -= 8; else if (y > b.bottom - 30) sc.scrollTop += 8;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // Listening on the window: moving a node in the page drops its pointer capture.
    const mv = (ev) => { if (ev.pointerId === e.pointerId) y = ev.clientY; };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf); if (ev.type === 'pointerup') { y = ev.clientY; place(); }
      removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      li.style.transform = ''; li.classList.remove('dragging');
      const at = [...list.children].indexOf(li); if (at !== start) drop(at);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  // ---- Filters ----
  const out = h('output', { for: 'minRating' }), range = h('input', { type: 'range', id: 'minRating', min: 0, max: 9.5, step: 0.5, 'aria-describedby': 'rateNote' });
  const rateNote = h('p', { class: 'hint', id: 'rateNote', hidden: true }, 'The titles in this build have no ratings yet, so this filter is off.');
  const year = (id) => h('input', { id, class: 'field', type: 'number', inputmode: 'numeric', min: 1888, max: new Date().getFullYear() + 5, placeholder: 'Any' });
  const from = year('yearFrom'), to = year('yearTo'), dedupe = h('input', { type: 'checkbox', id: 'dedupe' });
  const clear = h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => S.edit((p) => { delete p.state.r; delete p.state.y; delete p.state.d; }, 'Cleared the filters') }, 'Clear filters');
  $('filters').append(
    h('label', { class: 'tick' }, dedupe, h('span', null, 'Show each title only once', h('span', { class: 'hint' }, 'It stays in the first row that has it.'))),
    h('div', { class: 'rate' }, h('label', { class: 'label', for: 'minRating' }, 'Lowest rating'), out, range, rateNote),
    h('div', { class: 'cols' }, h('div', null, h('label', { class: 'label', for: 'yearFrom' }, 'From year'), from), h('div', null, h('label', { class: 'label', for: 'yearTo' }, 'To year'), to)), clear);
  const rateText = () => { const v = +range.value; out.textContent = range.disabled ? '' : v ? v.toFixed(1) : 'Any'; range.setAttribute('aria-valuetext', v ? v.toFixed(1) : 'Any'); range.style.setProperty('--at', `${(v / 9.5) * 100}%`); };
  range.addEventListener('input', rateText);
  range.addEventListener('input', S.debounce(() => { const v = +range.value; if (v !== (+S.profile().state.r || 0)) S.edit((p) => { if (v) p.state.r = v; else delete p.state.r; }, '', 'rate'); }, 90));
  dedupe.addEventListener('change', () => S.edit((p) => { if (dedupe.checked) p.state.d = 1; else delete p.state.d; }));
  const years = () => {
    let a = +from.value || 0, b = +to.value || 0;
    if (a && b && a > b) { [a, b] = [b, a]; from.value = a; to.value = b; }
    S.edit((p) => { if (a || b) p.state.y = [a, b || 9999]; else delete p.state.y; });
  };
  from.addEventListener('change', years); to.addEventListener('change', years);
  function renderFilters() {
    const s = S.profile().state, none = s.rows.length > 0 && S.neededIds().every((id) => S.sources[id] || S.failed.has(id)) && !S.hasRatings();
    range.disabled = none; rateNote.hidden = !none;
    range.value = none ? 0 : s.r || 0; rateText(); dedupe.checked = !!s.d;
    if (document.activeElement !== from) from.value = (s.y && s.y[0]) || '';
    if (document.activeElement !== to) to.value = s.y && s.y[1] !== 9999 ? s.y[1] : '';
    clear.hidden = !(s.r || s.y || s.d);
  }
  S.onChange(renderLibrary); S.onChange(renderQueue); S.onChange(renderFilters);
})();
