/* Carries out what was asked for in words. wishes.js reads the words; everything here is an ordinary edit, so one Undo takes it back. */
(() => {
  'use strict';
  const S = window.Studio, W = window.QueuedWishes, Y = window.QueuedThemes, { $ } = S, canvas = $('canvas'), clone = (x) => JSON.parse(JSON.stringify(x));
  const rows = () => S.profile().state.rows, rowOf = (key) => rows().find((r) => r.i === key.slice(2)), blocks = (p = S.profile()) => S.blocks(p.state), keyOf = (b) => (b.kind === 'row' ? 'r:' + b.rows[0].i : 'g:' + b.title);
  const parted = (r) => { const a = (S.profile().parts || {})[r.i]; return !!a && a.length > 1; };

  const things = () => blocks().flatMap((b) => { const hidden = b.rows.every((r) => r.o); return b.kind === 'row' ? [{ key: keyOf(b), name: b.rows[0].n, kind: 'row', in: '', hidden, split: parted(b.rows[0]) }] : [{ key: keyOf(b), name: b.title, kind: 'head', in: '', hidden }, ...b.rows.map((r) => ({ key: 'r:' + r.i, name: r.n, kind: 'cover', in: b.title, hidden: !!r.o, split: parted(r) }))]; });
  const known = (words) => { if (!words || !S.tags) return null; const x = S.understand(words); return x.s.length && !(x.left || []).length ? { name: x.name, s: x.s } : null; };
  S.wish = (text) => W.read(text, { things: things(), themes: Y.LIST, colours: Y.COLOURS, known });
  // Three examples made from what is on this screen.
  S.wishIdeas = () => {
    const l = blocks().filter((b) => b.rows.some((r) => !r.o)), head = l.find((b) => b.kind === 'tiles'), low = l.slice(1).reverse().find((b) => b !== head), out = [];
    if (low) out.push(`Move ${low.kind === 'row' ? low.rows[0].n : low.title} to the top`); if (head) out.push(`Make ${head.title} ${head.aspect === 'wide' ? 'tall' : 'wide'}`, 'Darker covers'); return out;
  };

  const setBlocks = (p, l) => { p.state.rows = l.flatMap((b) => b.rows); };
  const idsOf = (key) => (key[0] === 'g' ? rows().filter((r) => r.g === key.slice(2)).map((r) => r.i) : [key.slice(2)]);
  const move = (key, place) => S.edit((p) => { // place(list without it, where it was) -> its new index
    const r = key[0] === 'r' && p.state.rows.find((x) => x.i === key.slice(2));
    if (r && r.g) { const b = blocks(p), g = b.find((x) => x.title === r.g), was = g.rows.indexOf(r), l = g.rows.filter((x) => x !== r); l.splice(place(l.map((x) => 'r:' + x.i), was), 0, r); g.rows = l; setBlocks(p, b); return; }
    const b = blocks(p), was = b.findIndex((x) => keyOf(x) === key); if (was < 0) return; const [x] = b.splice(was, 1); b.splice(place(b.map(keyOf), was), 0, x); setBlocks(p, b);
  });
  const blockKey = (key) => { const r = key[0] === 'r' && rowOf(key); return r && r.g ? 'g:' + r.g : key; };

  // Each returns the key of what to look at afterwards.
  const DO = {
    move: (c) => { move(c.key, (l) => (c.at === 'first' ? 0 : l.length)); return c.key; },
    step: (c) => { move(c.key, (l, was) => Math.max(0, Math.min(l.length, was + c.by))); return c.key; },
    out: (c) => S.put({ row: c.key.slice(2) }, c.at === 'first' ? { at: 0 } : {}),
    beside: (c) => {
      const q = c.to[0] === 'r' && rowOf(c.to), p = c.key[0] === 'r' && rowOf(c.key);
      if (q && q.g && p) { const l = rows().filter((r) => r.g === q.g && r !== p); return S.put({ row: p.i }, { group: q.g, index: l.indexOf(q) + (c.before ? 0 : 1) }); }
      const to = blockKey(c.to); if (p && p.g) return S.put({ row: p.i }, { at: blocks().findIndex((b) => keyOf(b) === to) + (c.before ? 0 : 1) }); move(c.key, (l) => l.indexOf(to) + (c.before ? 0 : 1)); return c.key;
    },
    into: (c) => S.put({ row: c.key.slice(2) }, { group: c.to.slice(2) }),
    add: (c) => {
      if (c.at) return S.put(c.item, c.at === 'first' ? { at: 0 } : {}); const q = c.to[0] === 'r' && rowOf(c.to); if (c.before === undefined) return S.put(c.item, { group: c.to.slice(2) });
      if (q && q.g) return S.put(c.item, { group: q.g, index: rows().filter((r) => r.g === q.g).indexOf(q) + (c.before ? 0 : 1) }); return S.put(c.item, { at: blocks().findIndex((b) => keyOf(b) === c.to) + (c.before ? 0 : 1) });
    },
    combine: (c) => S.combine(c.item || (c.from[0] === 'g' ? { group: c.from.slice(2) } : { row: c.from.slice(2) }), c.key),
    split: (c) => { S.split(c.key.slice(2)); return c.key; },
    swap: (c) => {
      const a = c.key[0] === 'r' && rowOf(c.key), b = c.to[0] === 'r' && rowOf(c.to);
      if (a && b && a.g && b.g) S.edit((p) => { const l = p.state.rows, i = l.findIndex((r) => r.i === a.i), j = l.findIndex((r) => r.i === b.i), x = l[i], y = l[j], g = x.g; x.g = y.g; y.g = g; l[i] = y; l[j] = x; });
      else S.edit((p) => { const l = blocks(p), i = l.findIndex((x) => keyOf(x) === blockKey(c.key)), j = l.findIndex((x) => keyOf(x) === blockKey(c.to)); if (i < 0 || j < 0) return; [l[i], l[j]] = [l[j], l[i]]; setBlocks(p, l); }); return c.key;
    },
    remove: (c) => { const ids = idsOf(c.key); S.edit((p) => { p.state.rows = p.state.rows.filter((r) => !ids.includes(r.i)); }); },
    hide: (c) => { const ids = idsOf(c.key); S.edit((p) => p.state.rows.forEach((r) => { if (ids.includes(r.i)) r.o = 1; })); return c.key; },
    show: (c) => { const ids = idsOf(c.key); S.edit((p) => p.state.rows.forEach((r) => { if (ids.includes(r.i)) delete r.o; })); return c.key; },
    copy: (c) => { S.copyRow(rowOf(c.key)); const k = S.sel; S.sel = null; S.drawEdit(); return k; },
    rename: (c) => {
      if (c.key[0] === 'r') { S.edit((p) => { p.state.rows.find((r) => r.i === c.key.slice(2)).n = c.name.slice(0, 80); }); return c.key; }
      const g = c.key.slice(2), v = S.freeHeading(c.name.slice(0, 40).trim()); S.edit((p) => { S.setShape(p.state, v, (p.state.gs || {})[g] || 'wide'); p.state.rows.forEach((r) => { if (r.g === g) r.g = v; }); }); return 'g:' + v;
    },
    shape: (c) => { S.edit((p) => { for (const b of blocks(p)) if (!c.key || keyOf(b) === c.key) { if (b.kind === 'tiles') S.setShape(p.state, b.title, c.shape); else if (c.shape === 'poster') delete b.rows[0].a; else b.rows[0].a = c.shape; } }); return c.key; },
    wear: (c) => {
      const ids = c.key ? idsOf(c.key) : null; let look = c.look; if (c.colour) { const now = ids ? S.lookOf(rowOf('r:' + ids[0])) : S.profile().look && Y.unpack(S.profile().look); look = { ...(now || { theme: 'gradient' }), colour: c.colour }; }
      S.wear(ids, look, c.name); return c.key || (blocks().find((b) => b.kind === 'tiles') ? keyOf(blocks().find((b) => b.kind === 'tiles')) : '');
    },
  };
  const PAST = { Move: 'Moved', Make: 'Made', Combine: 'Combined', Remove: 'Removed', Hide: 'Hid', Show: 'Showing', Rename: 'Renamed', Add: 'Added', Swap: 'Swapped', Duplicate: 'Duplicated' };

  // Things glide from where they were to where they are now, so it is clear what changed.
  const places = () => new Map([...canvas.querySelectorAll('[data-key]')].map((e) => { const b = e.getBoundingClientRect(); return [e.dataset.key, [b.left, b.top + scrollY, !!e.closest('.tile')]]; }));
  function glide(was, key) {
    canvas.getAnimations({ subtree: true }).forEach((a) => a.cancel()); // the redraw may still be sliding
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, el = key && canvas.querySelector(`[data-key="${CSS.escape(key)}"]`), spot = el && el.getBoundingClientRect(); // measured before anything glides
    if (!calm) for (const e of canvas.querySelectorAll('.sec, .tile')) { const k = e.dataset.key || (e.querySelector('[data-key]') || { dataset: {} }).dataset.key, a = was.get(k); if (!a) continue; const b = e.getBoundingClientRect(), up = e.matches('.tile') && e.closest('.sec'), dx = a[0] - b.left, dy = up ? 0 : a[1] - b.top - scrollY; if (Math.abs(dx) + Math.abs(dy) > 2 && Math.abs(dx) < 3000) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
    if (!el) return; const b = spot; if (b.top < 90 || b.bottom > innerHeight - 60) scrollTo({ top: Math.max(0, scrollY + b.top - innerHeight * .3), behavior: calm ? 'auto' : 'smooth' }); el.classList.add('fresh'); setTimeout(() => el.classList.remove('fresh'), 1800);
  }

  S.grant = (c) => {
    if (c.do === 'undo' || c.do === 'redo') { if (!S[c.do]()) S.toast(c.do === 'undo' ? 'There is nothing to undo.' : 'There is nothing to redo.'); return; }
    if (c.do === 'empty') { S.empty(); scrollTo(0, 0); return; }
    if (c.do === 'surprise') { S.wear(null, Y.surprise(Math.floor(Math.random() * 1e6), S.profile().look ? Y.unpack(S.profile().look) : null), 'A surprise'); return; }
    S.sel = null; const steps = c.do === 'all' ? c.steps : [c], was = places(); let key = '';
    const text = c.do === 'all' ? `Made ${S.plural(steps.length, 'change')}` : c.label.replace(/^\w+/, (w) => PAST[w] || w);
    const did = S.together(() => { const now = new Map(), at = (k) => (now.has(k) ? now.get(k) : k); for (const s of steps) { const x = { ...clone(s), ...(s.key ? { key: at(s.key) } : {}), ...(s.to ? { to: at(s.to) } : {}), ...(s.from ? { from: at(s.from) } : {}) }, got = DO[x.do](x) || ''; if (x.do === 'rename' && got !== x.key) now.set(s.key, got); key = got || key; } }, text);
    if (!did) return S.toast('It is already like that.'); S.drawEdit(); requestAnimationFrame(() => glide(was, key));
  };
})();
