/* Install, the AIOMetadata part: open an exported collections file as a screen, and save a complete file to import back.
 * The opened file is only held in memory. What it holds besides names and covers never reaches storage, links, backups or the network. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, Setups = window.QueuedSetups, G = window.QueuedGroups, T = window.QueuedTiles, { $, h } = S;
  const box = $('aioPart'), open = new Map(); let error = '', busy = false, fresh = null; // open: mark of a file -> { setup, base }
  const btn = (text, fn, cls, more) => h('button', { type: 'button', class: `btn ${cls || ''}`, data: { k: 'aio' + text }, onclick: fn, ...more }, text);
  const names = (l) => { const n = [...new Set(l)]; return `${n.slice(0, 6).join(', ')}${n.length > 6 ? ` and ${n.length - 6} more` : ''}`; };
  const note = (level, title, text) => h('p', { class: `note ${level} aio-names` }, title && h('strong', null, title + ' '), text);

  // ---- Bringing a file in ----
  async function read(f) {
    if (!f || busy) return; busy = true; error = ''; render();
    try {
      if (f.size > 40e6) throw new Error('This file is too big. A setup file is at most 20 MB.');
      const text = await f.text(), found = Setups.read(text).setups, setup = found.find((s) => s.entries.length), mark = G.markOf(text);
      if (!setup) throw new Error('This file has no groups in it. In AIOMetadata, open the collection builder and export from there.');
      await S.loadTags().catch(() => { throw new Error('The library could not be loaded. Check your connection and try again.'); });
      const base = G.bring(setup, S.tags), p = S.profile(), again = p.aio && p.aio.mark === mark;
      if (!base.rows.length) throw new Error('The groups in this file have no tiles in them.');
      busy = false;
      if (again) { open.set(mark, { setup, base }); S.toast('Your file is back. Your changes are still here.'); render(); return; }
      if (p.aio && !open.has(p.aio.mark) && !await S.ask('This is another file', 'It is not the file this screen came from. You can open it as a new screen. This one stays as it is.', [['new', 'Open as a new screen', 'btn-primary']])) { render(); return; }
      open.set(mark, { setup, base }); const other = found.filter((s) => s !== setup && s.entries.length).length;
      fresh = { mark, notes: [other && `The file holds ${S.plural(other + 1, 'setup')}. The first one was opened.`, ...setup.notes].filter(Boolean) };
      const old = p.auto || !p.state.rows.length ? '' : p.name; S.start('My AIOMetadata groups', { rows: base.rows, gs: base.gs }, JSON.parse(JSON.stringify(base.covers)));
      S.profile().aio = { mark }; S.changed(); S.toast(`Your groups are here. Change them, then press Install.${old ? ` ${old} is still in Profiles.` : ''}`);
    } catch (e) { error = e.message || 'This file could not be opened.'; busy = false; render(); }
  }
  function picker(text) {
    const file = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', class: 'sr-only', id: 'aioFile', tabindex: '-1', 'aria-label': 'Collections file', onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; read(f); } });
    return h('div', { class: 'aio-drop drop', ondragover: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; e.currentTarget.classList.add('over'); }, ondragleave: (e) => e.currentTarget.classList.remove('over'), ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('over'); read(e.dataTransfer.files[0]); } },
      btn(busy ? 'Opening' : text, () => file.click(), 'btn-primary', { disabled: busy, id: 'aioPick' }), h('p', null, 'or drop the file here'), file);
  }

  // ---- The file to take back ----
  const site = () => (location.protocol === 'https:' ? location.href.split(/[?#]/)[0] : String(S.index.addon.site || '')).replace(/(index\.html)?$/, '').replace(/\/*$/, '/');
  function coverFor(p) {
    return (r) => {
      const own = p.covers[r.i], lib = r.s.length === 1 && !r.m && S.cat(r.s[0]), c = own || {}, shape = (p.state.gs || {})[r.g] || 'wide';
      const lost = !S.finished(own) && /^https:/.test(c.picture || '') && !T.tidy({ picture: c.picture }).picture; // a picture this page cannot draw with is not in the cover on screen either
      const x = S.publicCover(r, lost ? { ...p, covers: { ...p.covers, [r.i]: { ...c, picture: undefined } } } : p), url = !x ? (lib && lib.cover ? `/covers/${shape}/${encodeURIComponent(lib.id)}.jpg` : '') : x.c || '';
      const picture = !!x && x.c === c.picture && !S.finished(own);
      return { url: url[0] === '/' ? new URL(url.slice(1), site()).href : url, simpler: !!x && (x.exact === false || picture), named: S.carries(r, p) };
    };
  }
  // Rows made in Queued need an address AIOMetadata can read them from. Each gets a link with only that row in it, and never a key.
  function sourceFor(p) {
    const a = S.address(p), w = /^https:/.test(S.prefs.worker || S.index.addon.worker || '') && String(S.prefs.worker || S.index.addon.worker).replace(/\/+$/, ''), st = S.state(p, false, true), fixed = a.host === 'github' && a.url;
    const plain = !st.r && !st.y, ready = new Set(S.siteRows().map((r) => r.i));
    return (r) => {
      if (!r.s.length && !r.m) return null; const { g, o, c, ...row } = r;
      if (fixed && p.published.covers.includes(r.i)) return G.sourceAt(fixed.replace(/\/manifest\.json$/, ''), row, r.i, S.index.addon.id);
      if (plain && r.s.length === 1 && !r.m && !r.a && ready.has(r.s[0]) && S.cat(r.s[0]).type === r.t) return G.sourceAt(site().replace(/\/$/, ''), row, r.s[0], S.index.addon.id);
      if (!w) return null; const one = Q.cleanState({ v: 1, n: 'Queued', rows: [row], ...(st.r ? { r: st.r } : {}), ...(st.y ? { y: st.y } : {}) });
      return G.sourceAt(`${w}/c/${Q.encodeState(one)}`, one.rows[0], one.rows[0].i, S.index.addon.id);
    };
  }
  function make(p = S.profile()) {
    const at = p.aio && open.get(p.aio.mark), base = at && at.base, sources = sourceFor(p);
    const parts = (r) => { const a = (p.parts || {})[r.i]; return a && a.length > 1 && [...new Set(a.flatMap((x) => x.s))].join() === r.s.join() ? a : null; };
    return G.take(p.state, { ...(at || {}), parts, cover: coverFor(p), source: (r) => (p.aio && /^aio-e\d/.test(r.i) ? null : sources(r)),
      same: (r) => !!base && base.rows.some((x) => x.i === r.i) && JSON.stringify(p.covers[r.i] || null) === JSON.stringify(base.covers[r.i] || null) });
  }
  S.aioFile = make;

  function download(own) {
    let x; try { x = make(); } catch (e) { return [note('bad', '', e.message)]; } if (!x.file.entries.length) return [note('warn', '', 'There is nothing to put in a file yet. The rows on this screen have no address that AIOMetadata can read.')];
    const save = () => { S.download('aiometadata-collections.json', JSON.stringify(x.file, null, 2), 'application/json'); S.toast('Saved the file. Now import it in AIOMetadata.'); };
    return [h('p', { id: 'aioSum' }, `${S.plural(x.groups, 'group or row').replace('group or rows', 'groups and rows')} with ${S.plural(x.covers, 'cover')}.`),
      x.problems.length > 0 && note('bad', 'AIOMetadata may refuse a part of this file.', x.problems.slice(0, 3).join(' ')),
      x.away.length > 0 && note('warn', 'Not in this file, because you hid or removed them:', `${names(x.away)}.`),
      x.missing.length > 0 && note('warn', 'Left out, because they have no address AIOMetadata can read:', `${names(x.missing)}.`),
      x.kept.length > 0 && note('warn', 'These covers only show in Queued:', `${names(x.kept)}. ${own ? 'The file keeps the original cover there, if there was one.' : 'The file has no cover there.'} Pick another style, or a picture with a link, to take a new one along.`),
      x.simpler.length > 0 && note('', 'These covers go along without their words or effects:', `${names(x.simpler)}.`),
      x.lists.length > 0 && note('', 'You changed what is in these. The file keeps their own lists:', `${names(x.lists)}.`),
      btn('Download the file', save, 'btn-primary', { id: 'aioSave', disabled: x.problems.length > 0 && !x.file.entries.length }),
      h('ol', { class: 'steps' }, h('li', null, 'In AIOMetadata, open the collection builder. Press Export and keep that file as a backup.'), h('li', null, 'Press Import and choose the file you saved here.'),
        h('li', null, own ? 'Choose Overwrite. Merge does not change covers that exist already.' : 'Choose Overwrite to replace all your groups with this screen, or Add as new to keep them too. Merge does not change covers that exist already.')),
      h('p', { class: 'hint' }, 'Use one way, not both: this file or Queued’s own address. With both, every row shows up twice.'),
      own && h('p', { class: 'hint' }, 'The file can hold private addresses or keys from your own file. Do not share it.')];
  }
  function render() {
    if (S.step !== 'install') return; const p = S.profile(), at = p.aio && open.get(p.aio.mark), rows = p.state.rows.some((r) => !r.o), lost = p.aio && !at, bad = error && h('p', { class: 'note bad', role: 'alert', id: 'aioError' }, error);
    const now = at && fresh && fresh.mark === p.aio.mark ? fresh.notes : [], unseen = at ? at.base.unseen : [], held = at ? at.base.held : [];
    const bring = h('section', { class: 'aio-box', id: 'aioBring' }, h('h3', null, lost ? 'Pick your file again' : at ? 'Bring another file' : 'Bring my AIOMetadata groups'),
      h('p', null, lost ? 'Queued does not save your file, because it can hold private addresses. Pick the same file to finish. Your changes are still here.' : 'In AIOMetadata, open the collection builder and press Export. Pick that file here to change its covers, names and order.'),
      bad, picker(lost ? 'Pick the same file' : 'Choose the file'), h('p', { class: 'hint' }, 'The file stays in this browser. Covers load from their own addresses, and Queued forgets the rest when you close or reload this page.'));
    const take = !lost && rows && h('section', { class: 'aio-box', id: 'aioTake' }, h('h3', null, 'Take this screen to AIOMetadata'), download(!!at),
      (now.length > 0 || unseen.length > 0 || held.length > 0) && h('details', { class: 'more' }, h('summary', null, 'About your file'), h('ul', { class: 'plain aio-names' }, now.map((x) => h('li', null, x)), unseen.length > 0 && h('li', null, `Queued cannot look inside these lists, so it shows no titles for them. They are kept: ${names(unseen)}.`), held.length > 0 && h('li', null, `These covers have an address that may be private. Queued does not load or save them, but the file keeps them: ${names(held)}.`))));
    S.fill(box, h('h2', { id: 'aioH' }, 'AIOMetadata'), at ? [take, bring] : [bring, take]);
  }
  const before = S.renderExport; S.renderExport = () => { before(); render(); }; S.onChange(render);
})();
