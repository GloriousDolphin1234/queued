/* The big picture on top, and the one box at the bottom that turns words into rows. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, R = window.QueuedRules, { $, h, icon } = S, box = $('ask'), sug = $('askSug'), bar = $('askBar');

  // ---- The big picture. Every player app makes its own; Queued only shows where it sits. ----
  let shown = '';
  S.drawHero = () => {
    const hero = $('hero'), m = S.compiled().flatMap((r) => r.metas).find((x) => /^tt\d+$/.test(x.id) && x.background), key = m ? m.id : '-'; if (key === shown) return; shown = key;
    if (!m) return S.fill(hero);
    const big = `https://images.metahub.space/background/big/${m.id}/img`, img = h('img', { class: 'hero-pic', alt: '', src: big }), name = h('p', { class: 'hero-name' }, m.name), logo = h('img', { class: 'hero-logo', alt: m.name, src: `https://images.metahub.space/logo/medium/${m.id}/img`, hidden: true });
    img.addEventListener('error', () => { if (img.src !== m.background) img.src = m.background; else img.remove(); }, { once: false }); logo.addEventListener('load', () => { logo.hidden = false; name.hidden = true; }); logo.addEventListener('error', () => logo.remove());
    S.fill(hero, img, h('div', { class: 'hero-in' }, logo, name, h('p', { class: 'hero-note' }, 'Your app picks this picture by itself.')));
  };
  const bg = () => $('top').classList.toggle('solid', scrollY > 40); addEventListener('scroll', bg, { passive: true });

  // ---- The box ----
  const parts = () => [...new Set(box.value.split(/[,;\n]+/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 12);
  const IDEAS = ['Trending', 'Anime', '90s horror', 'Korean thrillers', 'Hidden gems', 'Netflix', 'Christmas', 'True crime', 'Best sci-fi', 'Tom Hanks', 'Studio Ghibli', 'Rom coms', 'Classics', 'Heist'];
  let open = false;
  S.drawSpot = () => { const s = $('askSpot'), spot = S.spot || {}, into = spot.group ? `Into ${spot.group}` : spot.at != null ? 'Here' : ''; s.hidden = !into; S.fill(s, into && h('button', { type: 'button', 'aria-label': `${into}. Add at the end instead`, onclick: () => { S.openAdd({}); } }, into, icon('x'))); document.querySelectorAll('#canvas .gap').forEach((g, i) => g.classList.toggle('here', spot.at === i)); };
  S.drawAsk = () => { bar.hidden = !!S.sel || S.step !== 'edit' || S.prefs.view !== 'plain'; };
  S.openAdd = (spot = {}) => { S.sel = null; S.spot = { ...spot }; if (S.wide()) S.openShelf('add'); else S.drawEdit(); S.drawSpot(); if (S.wide() || matchMedia('(hover: hover)').matches) box.focus({ preventScroll: true }); else S.openShelf('add'); show(); };

  // Other ways to end what is being typed: "korean thr" can become "korean thriller" or a ready-made row.
  function endings(text) {
    const k = R.plain(text), last = k.split(' ').pop(), head = text.trim().replace(/\S+$/, ''), out = []; if (last.length < 2) return out;
    for (const c of S.index.catalogs) if (R.plain(c.name).startsWith(k) && R.plain(c.name) !== k) out.push({ name: c.name, s: [c.id], left: [], n: 9 });
    if (S.tags) for (const t of S.tags.tags) { const w = [t[2], ...(t[1][0] === 'p' ? [] : String(t[5] || '').split('|'))].map(R.plain), hit = t[1][0] === 'p' ? w[0].startsWith(k) || (last.length > 2 && w[0].split(' ').some((x) => x.startsWith(last))) : w.some((x) => x.startsWith(last)); if (hit && !w.includes(last)) out.push({ text: `${t[1][0] === 'p' && R.plain(t[2]).startsWith(k) ? '' : head}${head && t[1][0] === 'g' ? R.asWord(t[2]) : t[2]}`, n: Math.log10(1 + t[3] + t[4]) + (w[0].startsWith(last) ? 2 : 0) }); }
    return out.sort((a, b) => b.n - a.n).slice(0, 6).map((o) => (o.s ? o : S.understand(o.text))).filter((x) => x.s.length && !(x.left || []).length);
  }
  const titlesOf = (x) => Q.compile({ v: 1, rows: [{ i: 'x', ...S.rowFrom(x) }] }, S.sources)[0].metas, waits = (x) => x.s.some((s) => !S.sources[s] && !S.failed.has(s));
  const keyOf = (x) => x.s.map((s) => S.ruleOf(s) || s).sort().join();
  let list = [];
  function read() {
    const all = parts(), text = all[all.length - 1] || ''; list = [];
    if (!text) return { all, text };
    const change = S.wish(box.value); if (change) { list = change.list.map((x) => ({ name: x.label, change: x, s: [], left: [] })); return { all: [text], text, miss: change.miss }; }
    const wish = window.QueuedLooks.read(text), like = wish && { name: `Like ${wish.look.name}`, look: wish.look, s: [], left: [] };
    if (like && all.length === 1) { const own = S.understand(wish.look.name); list = wish.sure || !own.s.length ? [like] : [like, { ...own, note: 'Just a row' }]; return { all, text }; }
    if (all.length > 1) { list = all.map((t) => S.understand(t)); return { all, text }; }
    // "anime + horror" can mean either: titles from both lists, or only titles that are both.
    const two = text.split(/\s*\+\s*|\s+or\s+/i).filter(Boolean).map((t) => S.understand(t)); if (two.length > 1 && two.every((x) => x.s.length && !(x.left || []).length)) {
      const low = (n, i) => (i && !/[A-Z].*[A-Z]|^\d/.test(n) && S.tags && S.tags.tags.some((t) => /^[gk]-/.test(t[1]) && R.plain(t[2]) === R.plain(n)) ? n.toLowerCase() : n), names = two.map((x, i) => low(x.name, i)), meet = S.understand(two.map((x) => x.name).join(' '));
      list = [{ name: names.join(' or '), s: [...new Set(two.flatMap((x) => x.s))], left: [], note: 'Everything from both' }]; if (meet.s.length && !(meet.left || []).length) list.push({ name: names.join(' that is also '), s: meet.s, left: [], note: 'Only titles that are both' }); return { all, text }; }
    const me = S.understand(text), sure = me.s.length && !(me.left || []).length, more = endings(text), seen = new Set();
    for (const x of [...(sure ? [me] : []), ...more, ...(!sure && !more.length && me.s.length ? [me] : [])]) { const k = keyOf(x); if (!seen.has(k)) { seen.add(k); list.push(x); } }
    list = list.slice(0, 5); return { all, text, me };
  }
  const line = (x) => {
    if (x.change) return h('button', { type: 'button', class: 'sug change', data: { k: 's' + x.name }, onclick: () => carryOut(x.change) }, h('span', { class: 'sug-t' }, h('strong', null, x.name)), icon('check'));
    if (x.look) return h('button', { type: 'button', class: 'sug', data: { k: 's' + x.name }, onclick: () => { box.value = ''; close(); S.arrange(x.look); } }, h('img', { class: 'sug-look', alt: '', src: S.lookPicture(x.look) }), h('span', { class: 'sug-t' }, h('strong', null, x.name), h('span', { class: 'hint' }, 'Arranges your whole screen. Your own rows are kept.')), icon('plus'));
    const wait = waits(x); if (wait) S.load(x.s).then(later); const l = wait ? [] : titlesOf(x), n = l.length;
    return h('button', { type: 'button', class: 'sug', disabled: !x.s.length || (!wait && !n), data: { k: 's' + x.name }, onclick: () => add([x]) }, h('span', { class: 'minis', 'aria-hidden': 'true' }, (wait || !n ? [0, 1, 2, 3].map(() => h('span', { class: 'ghost' })) : l.slice(0, 4).map((m) => S.art(m, '', 'late')))),
      h('span', { class: 'sug-t' }, h('strong', null, x.name), h('span', { class: 'hint' }, !x.s.length ? 'Queued does not know this one' : wait ? 'Finding titles' : n ? `${x.note ? x.note + ', ' : ''}${S.many(x, n)}${S.daily(S.rowFrom(x)) ? ', updates daily' : ''}` : 'Nothing fits all of this')), icon('plus'));
  };
  const carryOut = (c) => { box.value = ''; if (matchMedia('(hover: none)').matches) close(); else { show(); sug.hidden = true; } S.grant(c); };
  const say = (text) => { box.value = text; box.focus(); show(); };
  S.many = (x, n) => (x.s.some(S.ruleOf) && n >= R.LIMIT ? `${n}+ titles` : S.plural(n, 'title'));
  let raf = 0; const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(show); };
  function show() {
    if (!open && document.activeElement !== box) return; open = true;
    const { all, text, miss } = read(), have = new Set(S.profile().state.rows.map((r) => R.plain(r.n))); sug.hidden = false; $('askAdd').hidden = !list.some((x) => x.s.length || x.look || x.change); $('askAdd').textContent = list.some((x) => x.change) ? 'Do it' : all.length > 1 ? `Add ${list.filter((x) => x.s.length).length}` : 'Add';
    if (miss) return S.fill(sug, h('p', { role: 'status' }, miss.say), miss.close.length > 0 && [h('p', { class: 'hint' }, 'Try one of these'), h('div', { class: 'chips' }, miss.close.map((t) => h('button', { type: 'button', class: 'chip', data: { k: 'w' + t }, onclick: () => say(t) }, t[0].toUpperCase() + t.slice(1))))]);
    const browse = h('div', { class: 'sug-foot' }, h('button', { type: 'button', class: 'linky', data: { k: 'browse' }, onclick: () => { close(); S.browse(S.spot); } }, 'Browse everything'), h('button', { type: 'button', class: 'linky', data: { k: 'aList' }, onclick: () => { close(); S.browse(S.spot, 'list'); } }, 'Bring a list'));
    const chips = (l, t) => [t && h('p', { class: 'hint' }, t), h('div', { class: 'chips' }, l.map((w) => h('button', { type: 'button', class: 'chip', data: { k: 'i' + w }, onclick: () => { const x = S.understand(w); if (x.s.length) add([x]); } }, w)))];
    const tries = S.wishIdeas(), how = tries.length > 0 && [h('p', { class: 'hint' }, 'Or say what to change'), h('div', { class: 'chips' }, tries.map((t) => h('button', { type: 'button', class: 'chip', data: { k: 'w' + t }, onclick: () => say(t) }, t)))];
    if (!text && bar.closest('#shelf')) { sug.hidden = !tries.length; return S.fill(sug, how); }
    if (!text) return S.fill(sug, chips(IDEAS.filter((w) => !have.has(R.plain(w))).slice(0, 9)), how, browse);
    const wait = !S.tags && !list.length; if (wait) return S.fill(sug, h('p', { class: 'hint' }, 'Looking'));
    if (list.some((x) => x.s.length || x.look || x.change)) return S.fill(sug, list.map(line), all.length === 1 && !list.some((x) => x.change) && browse);
    S.fill(sug, h('p', null, `Queued does not know what goes in “${text}”. These come closest:`), h('div', { class: 'chips' }, R.closest(text, S.tags, S.index.catalogs).map((o) => h('button', { type: 'button', class: 'chip', data: { k: 'c' + o.label }, onclick: () => add([o.rule ? { name: o.label, s: [o.rule] } : { name: o.label, s: [o.row] }]) }, o.label))), browse);
  }
  const close = () => { open = false; sug.hidden = true; $('askAdd').hidden = true; box.blur(); };
  function add(xs) {
    xs = xs.filter((x) => x.s.length); if (!xs.length) return; const made = [], g = S.spot.group || '';
    S.load(xs.flatMap((x) => x.s)).then(() => {
      xs = xs.filter((x) => titlesOf(x).length); if (!xs.length) return S.toast('Nothing fits all of this. Take a word out.');
      S.edit((p) => xs.forEach((x) => { const i = S.newRowId(g ? `${g} ${x.name}` : x.name); S.place(p, { ...S.rowFrom(x), i, ...(g ? { g } : {}) }); made.push(i); }), `Added ${xs.length > 1 ? S.plural(xs.length, g ? 'cover' : 'row') : xs[0].name}`);
      box.value = ''; if (matchMedia('(hover: none)').matches) close(); else { box.focus(); show(); sug.hidden = true; }
      setTimeout(() => { const e = document.querySelector(`[data-key="r:${CSS.escape(made[0])}"]`); if (!e) return; e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }); e.classList.add('fresh'); setTimeout(() => e.classList.remove('fresh'), 1800); }, 60);
    });
  }
  bar.addEventListener('submit', (e) => { e.preventDefault(); const { all, miss } = read(); if (miss) return show(); if (list.length && list[0].change) return carryOut(list[0].change); if (list.length && list[0].look) { const l = list[0].look; box.value = ''; close(); S.arrange(l); } else if (list.length) add(all.length > 1 ? list : list.slice(0, 1)); else show(); });
  box.addEventListener('focus', () => { S.loadTags().then(later, later); show(); });
  box.addEventListener('input', S.debounce(show, 110));
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); box.value = ''; close(); } if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { const b = sug.querySelectorAll('button:not(:disabled)'); if (b.length) { e.preventDefault(); b[e.key === 'ArrowUp' ? b.length - 1 : 0].focus(); } } });
  sug.addEventListener('keydown', (e) => { const l = [...sug.querySelectorAll('button:not(:disabled)')], i = l.indexOf(document.activeElement); if (e.key === 'Escape') { box.focus(); } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = i + (e.key === 'ArrowDown' ? 1 : -1); if (l[n]) l[n].focus(); else box.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (open && !e.target.closest('#askBar, #toasts')) { open = false; sug.hidden = true; $('askAdd').hidden = !box.value; } });
})();
