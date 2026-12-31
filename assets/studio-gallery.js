/* Every cover there is, for one cover or for all covers under a heading: best matches, themes, Queued's styles, each creator's covers and your own photo. */
(() => {
  'use strict';
  const S = window.Studio, T = window.QueuedTiles, C = window.QueuedCovers, Y = window.QueuedThemes, { $, h, icon } = S, box = $('coversBody');
  let group = '', target = '', show = '', kind = '', query = '', eye = null; // target: one cover's id, or '' for all under the heading
  const rowsIn = () => S.profile().state.rows.filter((r) => r.g === group), targets = () => rowsIn().filter((r) => !target || r.i === target);
  const words = () => query.toLowerCase().split(/\s+/).filter(Boolean), found = (...text) => { const t = text.join(' ').toLowerCase(); return words().every((w) => t.includes(w)); };
  const hint = (r) => T.suggest({ name: r.n, sources: r.s, group: r.g });

  // ---- Looks. A cover remembers the look it wears (`look`), so its colour or lettering can change later and a new neighbour can match. ----
  const place = (r) => { const l = S.profile().state.rows.filter((x) => x.g === r.g), i = l.findIndex((x) => x.i === r.i); return [i < 0 ? l.length : i, l.length]; };
  S.dressed = (r, look, at = place(r)) => { const { posters, shape, seed, title, ...c } = Y.coverFor(look, { id: r.i, name: r.n, s: r.s, g: r.g }, at[0], at[1], { defaults: hint(r), shape: S.coverOf(r).shape }); return { ...c, look: Y.pack(look) }; };
  S.lookOf = (r) => { const own = S.profile().covers[r.i]; return !own ? null : own.look ? Y.unpack(own.look) : own.community ? null : Y.fromCover(S.coverOf(r)); };
  const dress = (p, r, look) => { const was = p.covers[r.i] || {}; p.covers[r.i] = JSON.parse(JSON.stringify({ ...(was.title ? { title: was.title } : {}), ...(was.label ? { label: was.label } : {}), ...S.dressed(r, look) })); };
  // look null: as they were made. ids null: every cover on the screen, and the ones that come later.
  S.wear = (ids, look, name) => S.edit((p) => { for (const r of p.state.rows) if (r.g && (!ids || ids.includes(r.i))) { if (look) dress(p, r, look); else delete p.covers[r.i]; } if (!ids) { if (look) p.look = Y.pack(look); else delete p.look; } }, ids ? `${name} on ${ids.length === 1 ? (S.profile().state.rows.find((r) => r.i === ids[0]) || {}).n : S.plural(ids.length, 'cover')}` : `${name} on every cover`);
  // A new cover wears what its neighbours wear, or the look of the whole screen.
  S.matchNew = (p, id, fresh = [id]) => { const r = p.state.rows.find((x) => x.i === id); if (!r || !r.g || p.covers[id]) return; const by = p.state.rows.filter((x) => x.g === r.g && !fresh.includes(x.i)).map((x) => (p.covers[x.i] || {}).look), look = by.length && by[0] && by.every((x) => x === by[0]) ? by[0] : by.length ? '' : p.look; if (look) dress(p, r, Y.unpack(look)); };

  // ---- What can be picked: { id, name, cover(row, place, total) } ----
  const themes = () => Y.LIST.map((t) => ({ id: 't-' + t.id, name: t.name, words: `theme ${t.note}`, cover: (r, i, n) => S.dressed(r, { theme: t.id }, [i, n]) }));
  const fits = (id, r) => { const d = hint(r); return id === 'photo' ? false : id === 'service' ? !!d.service : id === 'scene' ? !!d.scene : true; };
  const styles = () => [...T.STYLES, ...C.THEMES].filter((s) => targets().some((r) => fits(s.id, r))).map((s) => ({ id: 's-' + s.id, name: s.name, words: 'style queued', cover: (r) => {
    if (!fits(s.id, r)) return null; const d = hint(r); return { theme: s.id, ...(d.service && s.id !== 'scene' ? { service: d.service, showTitle: false } : { showTitle: true }), ...(s.id === 'scene' ? { scene: d.scene } : {}) };
  } }));
  const community = (pack, i) => ({ id: `${pack.id}/${i[0]}`, name: i[1], words: `${i[2]} ${i[4].join(' ')} ${pack.name}`, shapes: i[3], cover: () => ({ community: `${pack.id}/${i[0]}` }) });
  const asIs = { id: 'none', name: 'Original', words: 'original default', cover: () => null, plain: true };

  function use(o) {
    const l = targets(), all = rowsIn(); if (!l.length) return;
    S.edit((p) => l.forEach((r) => { const c = o.cover(r, all.indexOf(r), all.length), was = p.covers[r.i] || {}; if (!c) { if (o.plain) delete p.covers[r.i]; return; } p.covers[r.i] = JSON.parse(JSON.stringify({ ...(was.title ? { title: was.title } : {}), ...(was.label && !c.community ? { label: was.label } : {}), ...c })); }), `${o.name} on ${target ? l[0].n : S.plural(l.length, 'cover')}`);
    marks();
  }
  const key = (c) => (!c ? 'none' : JSON.stringify([c.community || '', c.community ? '' : c.theme, c.community ? '' : c.accent || c.bg || '']));
  const isOn = (o) => { const l = targets(), all = rowsIn(), own = S.profile().covers; return l.length > 0 && l.every((r) => { const c = o.cover(r, all.indexOf(r), all.length); return (c || o.plain) && key(own[r.i]) === key(c); }); };

  // ---- Pictures are drawn when they come into view ----
  const pics = new WeakMap();
  const card = (o, note) => {
    const r = targets().find((x) => o.plain || o.cover(x, 0, 1)) || targets()[0], p = S.profile(), shape = S.coverOf(r).shape, odd = o.shapes && !o.shapes.includes(shape), img = h('img', { alt: '', draggable: 'false', class: `cg-pic ${shape}` });
    pics.set(img, () => { const c = o.cover(r, rowsIn().indexOf(r), rowsIn().length); img.src = c && c.community && !odd ? T.packUrl({ ...c, shape }) : S.tileUrl(r, { ...p, covers: { ...p.covers, [r.i]: c || undefined } }); }); eye.observe(img);
    const b = h('button', { type: 'button', class: 'cg-card', 'aria-pressed': String(isOn(o)), data: { k: 'cg' + o.id }, onclick: () => use(o) }, img, h('span', { class: 'cg-name' }, note || o.name)); b.option = o; return b;
  };
  const part = (title, list, by) => list.length > 0 && h('section', { class: 'cg-part' }, h('h3', null, title, by && [' ', h('a', { href: by.link, target: '_blank', rel: 'noopener noreferrer' }, `by ${by.name}`)]), h('div', { class: `cg-grid ${shapeNow()}` }, list));
  const shapeNow = () => S.coverOf(targets()[0]).shape;

  // Each creator's set, for all covers under a heading at once.
  const setOf = (pack) => { const m = T.matchSet(pack.id, rowsIn()), n = Object.keys(m).length; return { n, o: { id: 'set-' + pack.id, name: `${pack.name}’s set`, words: `community set ${pack.name}`, cover: (r) => m[r.i] || null } }; };

  function photo() {
    const r = targets()[0]; if (!target) return h('p', { class: 'hint cg-note' }, 'Pick one cover above, then give it your own photo.');
    const file = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: 'cgFile', onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) S.usePhoto(r.i, f); } });
    const link = h('input', { id: 'cgLink', class: 'field', type: 'url', placeholder: 'https://…', autocomplete: 'off' });
    return h('section', { class: 'cg-part' }, h('h3', null, 'Your photo'), h('div', { class: 'cg-drop', ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); }, ondragleave: (e) => e.currentTarget.classList.remove('over'), ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); const f = [...e.dataTransfer.files].find((x) => /^image\//.test(x.type)); if (f) S.usePhoto(r.i, f); else S.toast('Drop a picture file, such as a JPEG or PNG.'); } },
      h('p', null, 'Drop a photo here'), h('label', { class: 'btn', for: 'cgFile' }, 'Choose a photo'), file),
      h('p', { class: 'hint' }, 'It stays in this browser until you save your setup to GitHub under Install. That is how it reaches your apps.'),
      h('form', { onsubmit: (e) => { e.preventDefault(); S.usePhotoLink(r.i, link.value.trim()); } }, h('label', { class: 'label', for: 'cgLink' }, 'Or paste a link to a picture'), h('div', { class: 'with-btn' }, link, h('button', { class: 'btn' }, 'Use it'))));
  }

  // ---- Your own photo: kept in this browser, made small enough to travel ----
  const setPicture = (id, picture, label) => { const r = S.profile().state.rows.find((x) => x.i === id); if (!r) return; S.edit((p) => { const was = p.covers[id] || {}; p.covers[id] = { ...(was.title ? { title: was.title } : {}), theme: 'spotlight', picture, showTitle: true }; }, label); marks(); };
  S.pickPhoto = (id) => { const f = h('input', { type: 'file', accept: 'image/*', onchange: () => { if (f.files[0]) S.usePhoto(id, f.files[0]); } }); f.click(); };
  S.usePhoto = async (id, f) => {
    const url = URL.createObjectURL(f);
    try {
      const img = new Image(); img.src = url; await img.decode(); const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), c = h('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#101012'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); const data = c.toDataURL('image/jpeg', 0.82);
      if (!S.fits(data.length + 4000)) return S.toast('There is no room left in this browser for another photo. Remove one first.');
      setPicture(id, data, 'Used your photo');
    } catch { S.toast('That file could not be read as a picture. Try a JPEG or PNG.'); } finally { URL.revokeObjectURL(url); }
  };
  S.usePhotoLink = async (id, url) => {
    if (!/^https:\/\/[^\s"'<>]{4,}$/i.test(url)) return S.toast('Paste a full link that starts with https://');
    const a = await T.load(url, 'l'); if (!a) return S.toast('That site does not share its pictures with other pages. Save the photo, then drop it here.');
    setPicture(id, url, 'Used the photo from your link');
  };

  // ---- The window ----
  const PACKS = T.PACKS, TABS = [['', 'All'], ['themes', 'Themes'], ['styles', 'Queued styles'], ...PACKS.map((p) => [p.id, p.name]), ['photo', 'Your photo']];
  const total = () => themes().length + styles().length + PACKS.reduce((n, p) => n + p.items.length, 0);
  function marks() {
    if (!$('coversDlg').open) return; box.querySelectorAll('.cg-card').forEach((b) => b.setAttribute('aria-pressed', String(isOn(b.option)))); drawTargets();
  }
  function drawTargets() {
    const l = rowsIn(), pick = (id) => () => { target = id; draw(); };
    S.fill($('coversFor'), l.length > 1 && h('button', { type: 'button', class: 'cg-all', 'aria-pressed': String(!target), data: { k: 'cf' }, onclick: pick('') }, `All ${l.length}`),
      l.map((r) => h('button', { type: 'button', class: `cg-one ${S.coverOf(r).shape}`, 'aria-label': r.n, title: r.n, 'aria-pressed': String(target === r.i), data: { k: 'cf' + r.i }, onclick: pick(r.i) }, S.coverImg(r))));
  }
  function draw() {
    const l = targets(); if (!l.length) return $('coversDlg').close(); if (eye) eye.disconnect();
    eye = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { eye.unobserve(e.target); pics.get(e.target)(); } }), { root: $('coversDlg'), rootMargin: '300px' });
    drawTargets(); $('coversH').textContent = target ? `Covers for ${l[0].n}` : `Covers for ${group}`; $('coversSearch').placeholder = `Search ${total()} covers and styles`;
    S.seg($('coversTabs'), TABS, show, (v) => { show = v; kind = ''; draw(); });
    const pack = PACKS.find((p) => p.id === show), kinds = pack ? [...new Set(pack.items.map((i) => i[2]))] : [];
    $('coversKinds').hidden = !pack; S.fill($('coversKinds'), kinds.map((k) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(k === kind), data: { k: 'ck' + k }, onclick: () => { kind = kind === k ? '' : k; draw(); } }, k)));
    const has = (o) => found(o.name, o.words), every = !show, typed = words().length > 0, out = [];
    const r0 = { id: l[0].i, name: l[0].n, s: l[0].s };
    if (every && !typed) {
      const sets = target ? [] : PACKS.map(setOf).filter((x) => x.n).map((x) => card(x.o, x.n < l.length ? `${x.o.name}, ${x.n} of ${l.length}` : x.o.name));
      const best = !target ? [] : PACKS.flatMap((p) => p.items.map((i) => [T.scoreOf(i, r0), p, i])).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 11).map(([, p, i]) => card(community(p, i), `${i[1]}, ${p.name}`));
      out.push(part(target ? 'Best matches' : 'For the whole heading', [card(asIs), ...sets, ...best]));
    }
    if (show === 'photo' || (every && target && !typed)) out.push(photo());
    if (every || show === 'themes') out.push(part('Themes', themes().filter(has).map((o) => card(o))));
    if (every || show === 'styles') out.push(part('Queued styles', styles().filter(has).map((o) => card(o))));
    for (const p of PACKS) if (every || show === p.id) {
      if (!target && !typed && every) continue;
      if (!target) { const s = setOf(p); if (!typed && s.n) out.push(part('The set', [card(s.o, s.n < l.length ? `Fits ${s.n} of ${l.length}` : 'Fits all')], p)); }
      const items = p.items.filter((i) => (!kind || i[2] === kind) && has(community(p, i)));
      if (kind || typed) out.push(part(kind || 'Covers', items.map((i) => card(community(p, i))), p)); else for (const k of [...new Set(items.map((i) => i[2]))]) out.push(part(k, items.filter((i) => i[2] === k).map((i) => card(community(p, i))), p));
    }
    if (!target && every && !typed) out.push(h('p', { class: 'hint cg-note' }, `Tap one cover above to choose from all ${PACKS.reduce((n, p) => n + p.items.length, 0)} community covers for it.`));
    const list = out.filter(Boolean); S.fill(box, list.length ? list : h('p', { class: 'hint cg-note' }, `No cover for “${query}”. Try a genre, a service or a decade.`));
  }
  S.allCovers = (g, id = '') => { group = g; target = id || (rowsIn().length === 1 ? rowsIn()[0].i : ''); show = kind = query = ''; $('coversSearch').value = ''; $('coversDlg').showModal(); draw(); $('coversDlg').scrollTop = 0; };
  $('coversSearch').addEventListener('input', S.debounce(() => { query = $('coversSearch').value; draw(); }, 140));
  $('coversDlg').addEventListener('close', () => { if (eye) eye.disconnect(); box.replaceChildren(); });
})();
