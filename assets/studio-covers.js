/* Cover art and RPDB posters. Covers stay in the profile; links do not carry them. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, C = window.QueuedCovers, { $, h } = S;
  const T = window.QueuedTiles || { STYLES: [], SERVICES: [], SCENES: [], suggest: () => ({}), render: C.svg };
  const STYLES = [...T.STYLES, ...C.THEMES], known = new Set(STYLES.map((t) => t.id)), special = new Set(T.STYLES.map((t) => t.id));
  const isPhoto = (id) => /photo/.test(id), isService = (id) => /service|logo/.test(id), isScene = (id) => /scene|genre/.test(id);
  const memo = new Map();

  // The full cover of a row: what the visitor chose, over a suggestion that fits the row.
  S.coverOf = (row, p = S.profile()) => {
    const own = p.covers[row.i] || {}, base = row.g ? T.suggest({ name: row.n, sources: row.s, group: row.g }) : {};
    const c = { theme: C.THEMES[parseInt(Q.hash(row.i), 36) % C.THEMES.length].id, ...base, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== '' && v != null)) };
    if (!known.has(c.theme)) c.theme = C.THEMES[0].id;
    c.title = c.title && own.title ? own.title : row.n; c.seed = row.i; c.shape = row.g ? (p.state.gs || {})[row.g] || 'wide' : own.shape || 'poster';
    if (!isPhoto(c.theme)) delete c.photo;
    if (!own.accent && (own.theme || isScene(c.theme))) delete c.accent; // a suggested colour belongs to the suggested look only
    return c;
  };
  S.coverSvg = (c) => T.render(c);
  S.coverUrl = (c) => {
    const k = JSON.stringify({ ...c, photo: c.photo && c.photo.length + c.photo.slice(-60) });
    if (!memo.has(k)) { if (memo.size > 400) memo.clear(); memo.set(k, 'data:image/svg+xml,' + encodeURIComponent(S.coverSvg(c))); }
    return memo.get(k);
  };
  // An untouched tile shows its ready-made picture file, which looks the same in every browser; a changed one is drawn here.
  S.tileUrl = (row, shape) => {
    const site = row.s.length === 1 && !(row.m || []).length && S.cat(row.s[0]);
    return site && site.cover && !S.profile().covers[row.i] && (site.name === row.n || isScene(S.coverOf(row).theme) || isService(S.coverOf(row).theme)) ? `covers/${shape}/${site.id}.jpg` : S.coverUrl({ ...S.coverOf(row), shape });
  };
  S.coverPng = (c) => C.toPng(S.coverSvg(c), c.shape === 'wide' ? 960 : c.shape === 'square' ? 640 : 600);
  S.coverThumb = (row) => { const c = S.coverOf(row); return h('img', { class: `thumb ${row.g ? c.shape : 'square'}`, alt: '', draggable: 'false', src: row.g ? S.tileUrl(row, c.shape) : S.coverUrl({ ...c, shape: 'square' }) }); };

  let shown = null, lastSel = null;
  const row = () => { const r = S.profile().state.rows; return r.find((x) => x.i === shown) || r[0]; };
  const patch = (o, key) => { const r = row(); if (r) S.edit((p) => { p.covers[r.i] = { ...p.covers[r.i], ...o }; }, '', key); };
  const picker = (id, label, items, value, on) => h('div', null, h('label', { class: 'label', for: id }, label), h('select', { id, class: 'field', data: { k: id }, onchange: (e) => on(e.target.value) }, items.map((x) => { const o = h('option', { value: x.id }, x.name); o.selected = x.id === value; return o; })));

  function render() {
    if ($('covers').hidden) return;
    const rows = S.profile().state.rows; if (S.sel !== lastSel) { lastSel = S.sel; if (rows.some((r) => r.i === S.sel)) shown = S.sel; else { const g = rows.find((r) => 'g:' + r.g === S.sel); if (g) shown = g.i; } }
    const r = row(), busy = document.activeElement;
    S.fill($('coverRow'), rows.map((x) => h('option', { value: x.i }, x.g ? `${x.g}: ${x.n}` : x.n)));
    for (const id of ['coverRow', 'coverTitle', 'coverLabel', 'coverShape', 'coverAccent', 'coverAll', 'coverSvg', 'coverPng']) $(id).disabled = !r;
    if (!r) { S.fill($('themes'), h('p', { class: 'hint' }, 'Add a row first, then give it a cover.')); S.fill($('coverBig')); S.fill($('styleOptions')); return; }
    const c = S.coverOf(r); $('coverRow').value = r.i;
    if (busy !== $('coverTitle')) $('coverTitle').value = c.title;
    if (busy !== $('coverLabel')) $('coverLabel').value = c.label || '';
    $('coverShape').value = c.shape; $('coverShape').disabled = !!r.g; $('shapeHint').hidden = !r.g;
    if (busy !== $('coverAccent')) $('coverAccent').value = /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : '#ffcf87';
    $('coverAccentReset').hidden = !(S.profile().covers[r.i] || {}).accent;
    S.fill($('coverBig'), h('img', { class: c.shape, src: S.coverUrl(c), alt: `Cover for ${r.n}` }));
    $('themes').className = `themes ${c.shape}`;
    const own = S.profile().covers[r.i] || {}, guess = T.suggest({ name: r.n, sources: r.s, group: r.g || '' });
    S.fill($('themes'), STYLES.map((t) => h('button', { type: 'button', class: 'theme', 'aria-pressed': String(t.id === c.theme), data: { k: t.id }, onclick: () => patch({ theme: t.id }) }, h('img', { class: c.shape, alt: '', src: S.coverUrl({ ...(special.has(t.id) ? { service: guess.service, scene: guess.scene } : {}), ...c, theme: t.id, ...(!own.accent && t.id !== c.theme ? { accent: undefined } : {}), photo: isPhoto(t.id) ? (S.profile().covers[r.i] || {}).photo : undefined }) }), h('span', null, t.name))));
    options(r, c); rpdb();
  }
  function options(r, c) {
    const t = c.theme, tint = Array.isArray(c.tint) ? c.tint : ['#1b2a5e', '#ff9a62'];
    const colour = (i, label) => h('div', null, h('label', { class: 'label', for: 'tint' + i }, label), h('input', { id: 'tint' + i, type: 'color', class: 'field swatch', value: tint[i], data: { k: 'tint' + i }, onchange: (e) => patch({ tint: tint.map((x, j) => (j === i ? e.target.value : x)) }) }));
    S.fill($('styleOptions'), isService(t) && T.SERVICES.length > 0 && picker('coverService', 'Service', T.SERVICES, c.service, (v) => patch({ service: v })),
      isScene(t) && T.SCENES.length > 0 && picker('coverScene', 'Scene', T.SCENES, c.scene, (v) => patch({ scene: v })),
      isPhoto(t) && [h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn', data: { k: 'up' }, onclick: () => upload.click() }, c.photo ? 'Change your picture' : 'Choose your picture')), h('p', { class: 'hint' }, 'The picture stays in this browser until you publish the build.'), h('div', { class: 'cols' }, colour(0, 'Dark tint'), colour(1, 'Light tint'))],
      special.has(t) && h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: c.showTitle !== false, data: { k: 'st' }, onchange: (e) => patch({ showTitle: e.target.checked }) }), h('span', null, 'Write the title on the cover')));
  }

  // ---- The visitor's own picture: scaled down here, never uploaded by itself ----
  const upload = h('input', { type: 'file', accept: 'image/*', hidden: true, 'aria-label': 'Cover picture' }); $('covers').append(upload);
  upload.addEventListener('change', async () => {
    const f = upload.files[0]; upload.value = ''; if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const x = c.getContext('2d'); x.fillStyle = '#17101f'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', 0.82);
      if (!S.fits(data.length + 4000)) { S.toast('There is no room left in this browser for another picture. Remove one, or use a smaller picture.'); return; }
      patch({ photo: data });
    } catch { S.toast('That file could not be read as a picture. Try a JPEG or PNG.'); } finally { URL.revokeObjectURL(url); }
  });

  $('coverRow').addEventListener('change', (e) => { shown = e.target.value; render(); });
  const typed = (id, fn) => $(id).addEventListener('input', S.debounce(fn, 180));
  typed('coverTitle', () => { const v = $('coverTitle').value.trim(), r = row(); if (r) patch({ title: v === r.n ? '' : v }, 'title' + r.i); });
  typed('coverLabel', () => patch({ label: $('coverLabel').value.trim() }, 'label'));
  typed('coverAccent', () => patch({ accent: $('coverAccent').value }, 'accent'));
  $('coverShape').addEventListener('change', (e) => patch({ shape: e.target.value }));
  $('coverAccentReset').addEventListener('click', () => patch({ accent: '' }));
  $('coverAll').addEventListener('click', () => { const r = row(), c = S.coverOf(r), own = S.profile().covers[r.i] || {}; S.edit((p) => p.state.rows.forEach((x) => { const { photo, ...old } = p.covers[x.i] || {}; p.covers[x.i] = { ...old, ...(x === r && photo ? { photo } : {}), theme: c.theme, label: own.label || '', accent: own.accent || '', shape: c.shape, ...(own.tint ? { tint: own.tint } : {}) }; }), 'Used this style on all rows'); });
  $('coverSvg').addEventListener('click', () => { const r = row(); S.download(`${r.i}.svg`, S.coverSvg(S.coverOf(r)), 'image/svg+xml'); S.toast('Downloaded the SVG'); });
  $('coverPng').addEventListener('click', async () => { const r = row(); try { S.download(`${r.i}.png`, await S.coverPng(S.coverOf(r))); S.toast('Downloaded the PNG'); } catch { S.toast('The PNG could not be made here. Download the SVG instead.'); } });

  // ---- RPDB, optional ----
  let drawn = '';
  function rpdb() {
    const p = S.profile(), k = S.keys.rpdb || '', ok = /^[\w-]+$/.test(k); if (document.activeElement !== $('rpdbKey')) $('rpdbKey').value = k;
    $('rpdbForget').disabled = !k; $('rpdbUse').disabled = !ok; $('rpdbUse').checked = !!(p.rpdb && ok);
    const r = row(), some = Q.compile({ v: 1, rows: [{ ...r, o: 0 }] }, S.sources)[0].metas.slice(0, 3), key = k + some.map((m) => m.id);
    if (key === drawn) return; drawn = key;
    S.fill($('rpdbCompare'), k && (ok ? h('div', { class: 'compare' }, some.map((m) => h('figure', null, S.art(m), S.art({ ...m, poster: Q.rpdbPoster(k, m.id) }))), h('p', { class: 'hint' }, 'Each pair shows the poster now and with RPDB. A lettered card on the right means RPDB did not accept the key.')) : h('p', { class: 'note bad' }, 'An RPDB key has only letters, digits and dashes.')));
  }
  typed('rpdbKey', () => { S.setKey('rpdb', $('rpdbKey').value); S.refresh(); });
  $('rpdbForget').addEventListener('click', () => { S.setKey('rpdb', ''); $('rpdbKey').value = ''; S.store.profiles.forEach((p) => { delete p.rpdb; }); S.changed(); S.toast('Forgot your RPDB key'); });
  $('rpdbUse').addEventListener('change', (e) => S.edit((p) => { if (e.target.checked) p.rpdb = true; else delete p.rpdb; }));
  S.onChange(render); S.renderCovers = render;
})();
