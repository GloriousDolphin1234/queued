/* Cover art and RPDB posters. Covers stay in the profile; links do not carry them. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, C = window.QueuedCovers, { $, h } = S;
  const T = window.QueuedTiles;
  const STYLES = [...T.STYLES, ...C.THEMES], known = new Set(STYLES.map((t) => t.id));
  const isPhoto = (id) => /photo/.test(id), isScene = (id) => /scene|genre/.test(id);
  const memo = new Map();

  const libraryRow = (r) => (r.s.length === 1 && !r.m && S.cat(r.s[0]) ? r.s[0] : '');
  // Wide stills of the row's own titles, for the looks that are filled with pictures.
  const stillsOf = (r, most = 12) => { const out = new Set(), year = new Date().getFullYear() - 1, all = [...r.s.flatMap((s) => S.sources[s] || []), ...(r.m || []).map(Q.inlineMeta || (() => ({})))], late = (m) => +(Q.yearOf(m) || 0) >= year; // the picture host often keeps back what is brand new
    for (const m of [...all.filter((m) => !late(m)), ...all.filter(late)]) { const u = [m.background, m.poster].find((x) => x && T.still(x)); if (u) out.add(u); if (out.size === most) break; } return [...out]; };
  /* No two covers on the screen show the same film while there is another to show. Each cover takes its first free title and two spares, for
   * pictures the host keeps back. Older covers choose first (p.seen, kept by S.edit; before that by id), so a new or moved one changes no other. */
  let settled = { key: '', by: new Map() };
  const stillsFor = (rows, p) => {
    const seen = new Map((p.seen || []).map((id, i) => [id, i])), at = (r) => (seen.has(r.i) ? seen.get(r.i) : seen.size), first = new Set(), spare = new Set(), by = new Map();
    for (const r of [...rows].sort((a, b) => at(a) - at(b) || (a.i < b.i ? -1 : 1))) {
      const l = stillsOf(r, 60), free = l.filter((u) => !first.has(u) && !spare.has(u)), lent = l.filter((u) => spare.has(u) && !first.has(u)), out = [...new Set([...free, ...lent, ...l])].slice(0, 12);
      out.slice(0, 3).forEach((u, i) => (i ? spare : first).add(u)); by.set(r.i, out);
    }
    return by;
  };
  const freshStills = (row, p) => {
    const rows = p.state.rows.filter((x) => x.g); if (!row.g) return stillsOf(row); if (!rows.some((x) => x.i === row.i)) return stillsFor([...rows, row], { seen: [...(p.seen || rows.map((x) => x.i).sort()), row.i] }).get(row.i);
    const key = JSON.stringify([p.seen, rows.map((r) => [r.i, r.s.map((s) => [s, (S.sources[s] || []).length]), r.m])]); if (settled.key !== key) settled = { key, by: stillsFor(rows, p) };
    return settled.by.get(row.i);
  };
  // The full cover of a row: what the visitor chose, over a suggestion that fits the row.
  S.coverOf = (row, p = S.profile()) => {
    const own = p.covers[row.i] || {}, base = row.g ? T.suggest({ name: row.n, sources: row.s, group: row.g }) : {};
    const c = { theme: C.THEMES[parseInt(Q.hash(row.i), 36) % C.THEMES.length].id, ...base, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== '' && v != null)) };
    if (!known.has(c.theme)) c.theme = C.THEMES[0].id;
    delete c.look; c.title = c.title && own.title ? own.title : row.n; c.seed = libraryRow(row) || row.i; c.shape = row.g ? (p.state.gs || {})[row.g] || 'wide' : own.shape || 'poster';
    if (!isPhoto(c.theme)) delete c.photo;
    delete c.posters; if ((T.USES || {})[c.theme] && !c.community) { const l = freshStills(row, p); if (l.length) c.posters = l.slice(0, 9); }
    if (own.theme && !own.tint) delete c.tint; if (!own.accent && (own.theme || (isScene(c.theme) && !c.tint))) delete c.accent; // a suggested colour belongs to the suggested look only
    return c;
  };
  // Whether the picture already says what the tile is: its name in type, a service's logo, or a community cover. Otherwise the name goes under it.
  const HIDES = { scene: 1, photo: 1, service: 1 }; // styles that leave the name off unless asked, as in tiles.js
  S.carries = (row, p = S.profile()) => { const c = S.coverOf(row, p); return !!c.community || (c.theme === 'service' && !!c.service && c.service !== 'none') || (c.showTitle == null ? !HIDES[c.theme] : !!c.showTitle); };
  // An untouched tile shows its ready-made picture file, which looks the same in every browser; a changed one is drawn here.
  // A cover from an opened file is a finished picture: shown as it is, from its own address.
  S.finished = (c) => !!c && c.theme === 'spotlight' && c.showTitle === false && Object.keys(c).length === 3 && /^https:\/\/[^\s"'<>\\]{4,500}$/i.test(c.picture || '');
  S.tileUrl = (row, p = S.profile()) => {
    if (S.finished(p.covers[row.i])) return p.covers[row.i].picture;
    const c = S.coverOf(row, p), site = !p.covers[row.i] && S.cat(libraryRow(row));
    return site && site.cover && !c.tint && (site.name === row.n || /scene|service/.test(c.theme)) ? S.pictureOf(site, c.shape) : S.coverUrl(c);
  };
  // The picture of a tile. One that still waits for its art stays a plain card, then fades in, instead of flashing an empty design.
  S.coverImg = (row, p, src = S.tileUrl(row, p)) => {
    const img = h('img', { class: 'cover', alt: '', draggable: 'false', src }); if (!/^blob:/.test(src) || !T.artKey) return img;
    const c = S.coverOf(row, p); if (!T.artKey(c).includes('0')) return img;
    img.classList.add('art-wait'); T.prepare(c).then(() => setTimeout(() => img.classList.remove('art-wait'), 140)); return img; // tiles.js swaps the picture a moment after its art is in
  };
  S.coverSvg = (c) => T.render(c);
  // Community covers are pictures with an address of their own; tiles.js knows where they live.
  S.coverUrl = (c) => {
    if (typeof T.url === 'function') { const u = T.url(c); if (u) return u; }
    const k = JSON.stringify({ ...c, photo: c.photo && c.photo.length + c.photo.slice(-60) });
    if (!memo.has(k)) { if (memo.size > 400) memo.clear(); memo.set(k, 'data:image/svg+xml,' + encodeURIComponent(S.coverSvg(c))); }
    return memo.get(k);
  };
  // ---- Covers an app can fetch. Apps cannot draw, so a cover reaches them only as a picture with a public address: a community
  // cover, a photo link, or one of the covers drawn ahead (covers/drawn/, made by tools/draw-covers.mjs), found by its exact design. ----
  S.drawn = new Set();
  S.loadDrawn = () => fetch('covers/drawn/list.json').then((r) => (r.ok ? r.json() : [])).then((l) => { S.drawn = new Set(l); }).catch(() => {});
  const NOT = new Set(['posters', 'picture', 'photo', 'community']);
  S.coverKey = (c) => { const t = T.tidy(c); if (t.service && t.service !== 'none' && !t.showTitle) delete t.title; return Q.hash(JSON.stringify(T.FIELDS.filter(([k]) => !NOT.has(k) && t[k] !== undefined).map(([k]) => [k, t[k]]))); };
  const QUIET = { service: 'bigtype', tube: 'spotlight' }; // styles that are nothing but their words become a plain ground or a light in the same colour
  S.wordless = (c) => ({ ...c, theme: QUIET[c.theme] || c.theme, title: '', label: '', corner: '', showTitle: false, service: 'none' });
  // -> null: nothing chosen, the ready-made picture is right. { c, exact }: its address; not exact means the same design without the name on it. { gap }: only this page can show it.
  S.publicCover = (row, p = S.profile()) => {
    const own = p.covers[row.i], lib = S.cat(libraryRow(row)); if (!own && lib && lib.cover && !S.coverOf(row, p).tint && (lib.name === row.n || /scene|service/.test(S.coverOf(row, p).theme))) return null;
    const c = S.coverOf(row, p); if (c.community) { const m = /covers-community\/.+$/.exec(T.packUrl(c)); return m ? { c: '/' + m[0], exact: true } : { gap: true }; }
    if (c.photo || (c.picture && c.picture !== 'none')) return /^https:\/\/[^\s"'<>\\]{4,500}$/i.test(c.picture || '') ? { c: c.picture, exact: true } : { gap: true };
    for (const [k, exact] of [[S.coverKey(c), true], [S.coverKey(S.wordless(c)), false]]) if (S.drawn.has(k)) return { c: `/covers/drawn/${k}.jpg`, exact }; return { gap: true };
  };
  S.coverGaps = (p = S.profile()) => p.state.rows.filter((r) => r.g && !r.o && p.covers[r.i]).map((r) => [r, S.publicCover(r, p)]).filter(([, x]) => x && x.gap).map(([r]) => r);
  // The other way round: a link that carries covers gives them back as something to edit.
  S.coversFrom = async (state) => {
    const covers = {}, rows = state.rows.filter((r) => r.c); if (!rows.length) return covers; const looks = rows.some((r) => /^\/covers\/drawn\//.test(r.c)) ? await fetch('covers/drawn/looks.json').then((r) => r.json()).catch(() => ({})) : {};
    for (const r of rows) { const pack = /^\/covers-community\/([\w-]+\/[\w.-]+)\.(?:wide|poster|square)\.webp$/.exec(r.c), mine = /^\/covers\/drawn\/(\w+)\.jpg$/.exec(r.c), look = mine && looks[mine[1]]; if (pack) covers[r.i] = { community: pack[1] }; else if (/^https:/.test(r.c)) covers[r.i] = { theme: 'spotlight', picture: r.c, showTitle: true }; else if (look) covers[r.i] = { ...look }; }
    return covers;
  };
  S.coverPng = (c) => typeof T.toPng === 'function' ? T.toPng(c) : C.toPng(S.coverSvg(c), c.shape === 'wide' ? 960 : c.shape === 'square' ? 640 : 600);

  // ---- The cover editor of one tile. It keeps its place while the panel around it is drawn again. ----
  let edit = null; // { id, box, api, last }
  function props(r) {
    const { seed, ...cover } = S.coverOf(r);
    return { cover, row: { name: r.n, id: r.i, s: r.s }, shape: cover.shape, posters: freshStills(r, S.profile()), defaults: T.suggest({ name: r.n, sources: r.s, group: r.g }) };
  }
  // The title only counts as chosen when it differs from the row's name, so a renamed row keeps a matching cover.
  const keep = (r, c) => { const { seed, shape, posters, ...x } = c; if (x.title === r.n) delete x.title; return JSON.parse(JSON.stringify(x)); };
  const sameAs = (r) => JSON.stringify([S.profile().covers[r.i] || 0, r.n, (S.profile().state.gs || {})[r.g], r.s, r.m]);
  // The covers' own typefaces, for the lettering choices. Loaded from bytes: the page's security policy allows no inline styles or data fonts.
  let lettered = false;
  const lettering = S.lettering = () => { if (lettered || !C.type) return; lettered = true; for (const id of Object.keys(C.type.FONTS)) { const f = C.type.face(id); if (f && f.data) document.fonts.add(new FontFace(`Queued ${f.name}`, Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)).buffer)); } };
  S.closeCover = () => { if (edit) { edit.api.destroy(); edit.box.replaceChildren(); edit = null; } };
  S.mountCover = (box, r) => {
    if (edit && edit.id !== r.i) S.closeCover();
    if (edit) { edit.big.src = S.tileUrl(r); edit.big.className = `cover-big ${S.coverOf(r).shape}`; if (edit.last !== sameAs(r)) { edit.last = sameAs(r); edit.api.update(props(r)); } return; }
    lettering(); const row = () => S.profile().state.rows.find((x) => x.i === r.i), el = h('div'), big = h('img', { class: `cover-big ${S.coverOf(r).shape}`, alt: '', src: S.tileUrl(r) }); box.replaceChildren(big, el);
    const onChange = (cover) => { const x = row(); if (!x) return; const had = S.profile().covers[x.i] || {}, big = ['photo', 'picture'].reduce((n, k) => n + (cover[k] && cover[k] !== had[k] && /^data:/.test(cover[k]) ? cover[k].length : 0), 0); if (big && !S.fits(big + 4000)) { S.toast('There is no room left in this browser for another picture. Remove one, or use a smaller picture.'); return; }
      const next = keep(x, cover); if (edit) edit.last = JSON.stringify([next, x.n, (S.profile().state.gs || {})[x.g], x.s, x.m]); S.edit((p) => { p.covers[x.i] = next; }, '', 'cover' + x.i); };
    const onReset = () => { const x = row(); if (x) S.edit((p) => { delete p.covers[x.i]; }, 'Reset the cover'); };
    const onUseSet = (creator) => {
      const set = T.matchSet(creator, S.profile().state.rows.filter((x) => x.g)), ids = Object.keys(set); if (!ids.length) return S.toast(`${creator} has no covers that fit your tiles.`);
      S.edit((p) => ids.forEach((id) => { const x = p.state.rows.find((y) => y.i === id); if (x) p.covers[id] = keep(x, set[id]); }), `Used ${((T.CREATORS || []).find((c) => c.id === creator) || { name: creator }).name}'s covers on ${S.plural(ids.length, 'tile')}`);
    };
    edit = { id: r.i, box, big, last: sameAs(r), api: window.QueuedCoverEditor.mount(el, { ...props(r), onChange, onReset, onUseSet }) };
  };

  // ---- RPDB, optional ----
  let drawn = '';
  const typed = (id, fn) => $(id).addEventListener('input', S.debounce(fn, 180));
  function rpdb() {
    if (!$('filtersDlg').open) return;
    const p = S.profile(), k = S.keys.rpdb || '', ok = /^[\w-]+$/.test(k); if (document.activeElement !== $('rpdbKey')) $('rpdbKey').value = k;
    $('rpdbForget').disabled = !k; $('rpdbUse').disabled = !ok; $('rpdbUse').checked = !!(p.rpdb && ok);
    const some = S.pool().slice(0, 3), key = k + some.map((m) => m.id);
    if (key === drawn) return; drawn = key;
    S.fill($('rpdbCompare'), k && (ok ? h('div', { class: 'compare' }, some.map((m) => h('figure', null, S.art(m), S.art({ ...m, poster: Q.rpdbPoster(k, m.id) }))), h('p', { class: 'hint' }, 'Each pair shows the poster now and with RPDB. A lettered card on the right means RPDB did not accept the key.')) : h('p', { class: 'note bad' }, 'An RPDB key has only letters, digits and dashes.')));
  }
  typed('rpdbKey', () => { S.setKey('rpdb', $('rpdbKey').value); S.refresh(); });
  $('rpdbForget').addEventListener('click', () => { S.setKey('rpdb', ''); $('rpdbKey').value = ''; S.store.profiles.forEach((p) => { delete p.rpdb; }); S.changed(); S.toast('Forgot your RPDB key'); });
  $('rpdbUse').addEventListener('change', (e) => S.edit((p) => { if (e.target.checked) p.rpdb = true; else delete p.rpdb; }));
  S.onChange(rpdb); S.renderRpdb = rpdb;
})();
