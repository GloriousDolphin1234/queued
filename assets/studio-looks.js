/* "Like Netflix": arranges the whole screen in one step. The person's own rows are put aside in the profile (p.mine), never thrown away. */
(() => {
  'use strict';
  const S = window.Studio, Y = window.QueuedThemes, clone = (x) => JSON.parse(JSON.stringify(x));
  S.sameRow = (r) => JSON.stringify([r.n, r.s, r.m || 0, r.g || '']);

  // What the person made is everything that did not come from the last arrangement as it was.
  function own(p) {
    const made = new Set((p.like || {}).made || []), l = p.state.rows.filter((r) => !made.has(S.sameRow(r))), rows = clone(l), gs = {}, covers = {};
    for (const r of rows) { if (r.g && (p.state.gs || {})[r.g]) gs[r.g] = p.state.gs[r.g]; if (p.covers[r.i]) covers[r.i] = clone(p.covers[r.i]); }
    if (!p.mine) return { rows, gs, covers, look: p.look || '' };
    const m = clone(p.mine), have = new Set(m.rows.map(S.sameRow)), ids = new Set(m.rows.map((r) => r.i));
    for (const r of rows) { if (have.has(S.sameRow(r))) continue; const was = r.i; let n = 2; while (ids.has(r.i)) r.i = `${was}-${n++}`; ids.add(r.i); m.rows.push(r); if (r.g) m.gs = { [r.g]: gs[r.g] || 'wide', ...(m.gs || {}) }; if (covers[was]) (m.covers = m.covers || {})[r.i] = covers[was]; }
    return m;
  }
  const settle = () => { S.load(S.neededIds()).then(S.refresh); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };

  S.arrange = (look) => S.loadTags().then(() => {
    const ids = new Set(), rows = [], gs = {}, slug = window.QueuedEngine.slug;
    const add = (name, words, more) => { const x = S.understand(words); if (!x.s.length || (x.left || []).length) return; let i = slug(more.g ? `${more.g} ${name}` : name), n = 2; const b = i; while (ids.has(i)) i = `${b}-${n++}`; ids.add(i); rows.push({ ...S.rowFrom({ ...x, name }), i, ...more }); };
    for (const x of look.rows) { if (x.g) { gs[x.g] = x.shape; x.of.forEach((o) => { const [name, words] = Array.isArray(o) ? o : [o, o]; add(name, words, { g: x.g }); }); } else add(x[0], x[1], x[2] === 'poster' ? {} : { a: x[2] }); }
    return S.load(rows.flatMap((r) => r.s)).then(() => {
      rows.forEach((r) => { r.t = S.kindFor(r); }); S.sel = null; S.spot = {};
      S.edit((p) => { p.mine = own(p); if (!p.mine.rows.length) delete p.mine; p.state.rows = clone(rows); p.state.gs = { ...gs }; p.covers = {}; p.look = Y.pack(look.wear); p.like = { id: look.id, made: rows.map(S.sameRow) }; for (const g of Object.keys(gs)) { const l = rows.filter((r) => r.g === g).map((r) => r.i); l.forEach((i) => S.matchNew(p, i, l)); }
        // A studio is not its streaming service: "Disney" and "HBO originals" get their name, not a logo.
        for (const r of rows) if (r.g && p.covers[r.i] && p.covers[r.i].service && !r.s.some((s) => /^streaming-|\.s-/.test(s))) Object.assign(p.covers[r.i], { service: 'none', showTitle: true }); }, `Your screen is now arranged like ${look.name}`);
      settle();
    });
  }, () => S.toast('The lists could not be loaded. Check your connection and try again.'));

  S.arrangeBack = () => { if (!S.profile().mine) return; S.sel = null; S.spot = {}; S.edit((p) => { const m = own(p); p.state.rows = m.rows; if (m.gs && Object.keys(m.gs).length) p.state.gs = m.gs; else delete p.state.gs; p.covers = m.covers || {}; if (m.look) p.look = m.look; else delete p.look; delete p.mine; delete p.like; }, 'Your own screen is back'); settle(); };

  // A small drawing of the arrangement: its rows, their shapes and its colours.
  const drawn = new Map();
  S.lookPicture = (look) => {
    const key = look ? look.id : ''; if (key && drawn.has(key)) return drawn.get(key);
    const p = S.profile(), rows = look ? look.rows.map((x) => (x.g ? [x.shape, 1] : [x[2], 0])) : S.blocks(p.mine || p.state).map((b) => (b.kind === 'row' ? [b.rows[0].a || 'poster', 0] : [b.aspect, 1])), ink = look ? Y.swatches(look.wear) : ['#8e8e93', '#636366'];
    let y = 62, out = ''; for (const [shape, cover] of rows) { if (y > 176) break; const w = { wide: 62, poster: 32, square: 42 }[shape], hh = { wide: 35, poster: 48, square: 42 }[shape]; for (let x = 14, i = 0; x < 320; x += w + 7, i++) out += `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="5" fill="${cover ? ink[i % ink.length] : '#fff'}" fill-opacity="${cover ? 1 : .17 + (i % 3) * .05}"/>`; y += hh + 11; }
    const url = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="${look && look.wear.colour ? look.wear.colour : ink[ink.length >> 1]}"/><stop offset="1" stop-color="#0b0b0d"/></linearGradient></defs><rect width="320" height="180" fill="#0b0b0d"/><rect width="320" height="54" fill="url(#a)" opacity=".75"/><rect x="14" y="24" width="86" height="9" rx="4.5" fill="#fff" fill-opacity=".9"/><rect x="14" y="38" width="54" height="6" rx="3" fill="#fff" fill-opacity=".45"/>${out}</svg>`);
    if (key) drawn.set(key, url); return url;
  };
})();
