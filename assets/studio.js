/* Studio start: the screens, the More menu and its dialogs, starters and first load. */
(async () => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, Starters = window.QueuedStarters, T = window.QueuedTiles, Y = window.QueuedThemes, R = window.QueuedRules, { $, h, icon, link } = S;

  // ---- Steps ----
  const STEPS = ['start', 'edit', 'install'], where = {};
  S.go = (step) => {
    if (S.step) where[S.step] = scrollY;
    if (step !== 'edit' && S.sel) { S.sel = null; }
    const moved = S.step !== step; S.step = step; document.body.dataset.step = step; STEPS.forEach((s) => { $(s).hidden = s !== step; });
    $('nextBtn').hidden = step !== 'edit'; $('backBtn').hidden = step === 'edit';
    if (step === 'start') drawStart(); if (step !== 'edit' && S.prefs.view !== 'plain') S.setView('plain');
    S.drawEdit(); S.renderExport(); if (moved) scrollTo(0, step === 'edit' ? where.edit || 0 : 0);
  };
  $('nextBtn').addEventListener('click', () => S.go('install')); $('backBtn').addEventListener('click', () => S.go('edit')); $('emptyBtn').addEventListener('click', () => { open(false); S.go('edit'); S.empty(); scrollTo(0, 0); }); $('lastBtn').addEventListener('click', () => { open(false); S.go('edit'); S.bringBack(); scrollTo(0, 0); }); S.onChange(() => { $('emptyBtn').hidden = !S.profile().state.rows.length; $('lastBtn').hidden = !S.profile().last; });
  $('startBtn').addEventListener('click', () => { open(false); S.loadAll().then(() => S.go('start')); });
  document.querySelector('.brand').addEventListener('click', (e) => { e.preventDefault(); S.close(); S.go('edit'); scrollTo({ top: 0, behavior: 'smooth' }); });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { open(false); if (S.step !== 'edit') S.go('edit'); S.setView(b.dataset.view); }));

  // ---- More menu and dialogs ----
  const menu = $('moreMenu'), open = (on) => { menu.hidden = !on; $('moreBtn').setAttribute('aria-expanded', String(on)); if (on) menu.querySelector('button').focus(); };
  $('moreBtn').addEventListener('click', () => open(menu.hidden));
  document.addEventListener('click', (e) => { if (!menu.hidden && !e.target.closest('.tools')) open(false); });
  menu.addEventListener('keydown', (e) => { const l = [...menu.children], d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (e.key === 'Escape') { e.stopPropagation(); open(false); $('moreBtn').focus(); } if (d) { e.preventDefault(); l[(l.indexOf(document.activeElement) + d + l.length) % l.length].focus(); } });
  const FIRST = { profilesDlg: () => renderProfiles(), shareDlg: () => S.renderShare(), filtersDlg: () => { renderFilters(); S.renderRpdb(); }, healthDlg: () => renderHealth(), aboutDlg: () => about() };
  document.querySelectorAll('[data-dlg]').forEach((b) => b.addEventListener('click', () => { open(false); const d = $(b.dataset.dlg); d.showModal(); if (FIRST[d.id]) FIRST[d.id](); }));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  document.querySelectorAll('body > dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
  // Toasts must sit in the top layer with an open dialog, or their Undo cannot be reached.
  const box = $('toasts'); new MutationObserver(() => { const home = [...document.querySelectorAll('dialog[open]')].pop() || document.body; if (box.parentNode !== home) home.append(box); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });

  // ---- Undo and redo ----
  $('undoBtn').addEventListener('click', () => S.undo()); $('redoBtn').addEventListener('click', () => S.redo());
  S.onChange(() => { $('undoBtn').disabled = !S.canUndo(); $('redoBtn').disabled = !S.canRedo(); });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || !/^[zy]$/i.test(e.key) || document.querySelector('dialog[open]')) return;
    if (/^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && !/checkbox|radio|range|color/.test(e.target.type))) return; // text fields keep their own undo
    const again = e.shiftKey || e.key.toLowerCase() === 'y'; e.preventDefault(); if (again ? S.redo() : S.undo()) S.toast(again ? 'Redid the change' : 'Undid the change');
  });

  // ---- Profiles ----
  const go = (id) => { S.store.active = id; S.sel = null; S.changed(); S.load(S.neededIds()).then(S.refresh); };
  function renderProfiles() {
    const all = S.store.profiles, act = S.profile();
    if (!$('profilesDlg').open) return;
    S.fill($('profileList'), all.map((p) => h('li', { class: p === act ? 'on' : '' },
      h('div', { class: 'p-name' }, h('label', { class: 'sr-only', for: 'pn' + p.id }, 'Profile name'), h('input', { id: 'pn' + p.id, class: 'field', value: p.name, maxlength: 60, autocomplete: 'off', data: { k: 'n' + p.id }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: (e) => { const v = e.target.value.trim(); if (v) S.edit(() => { p.name = p.state.n = v; }); else e.target.value = p.name; } }),
        h('span', { class: 'hint' }, `${S.plural(p.state.rows.length, 'row')}${p === act ? ', open now' : ''}`)),
      h('div', { class: 'btns' }, p !== act && h('button', { type: 'button', class: 'btn', 'aria-label': `Open ${p.name}`, data: { k: 'o' + p.id }, onclick: () => { go(p.id); $('profilesDlg').close(); S.go('edit'); } }, 'Open'),
        h('button', { type: 'button', class: 'btn', 'aria-label': `Duplicate ${p.name}`, data: { k: 'd' + p.id }, onclick: () => { const c = JSON.parse(JSON.stringify(p)); for (const k of ['published', 'gist', 'exported', 'dir', 'host', 'auto']) delete c[k]; c.id = S.uid(); c.name = c.state.n = S.uniqueName(`${p.name.slice(0, 50)} copy`); S.addProfile(c); S.toast(`Duplicated ${p.name}`); } }, 'Duplicate'),
        h('button', { type: 'button', class: 'icon-btn danger', disabled: all.length < 2, 'aria-label': `Delete ${p.name}`, title: 'Delete profile', data: { k: 'x' + p.id }, onclick: () => { S.edit(() => { S.store.profiles = all.filter((q) => q.id !== p.id); if (p === act) S.store.active = S.store.profiles[0].id; }, `Deleted ${p.name}`); S.load(S.neededIds()).then(S.refresh); } }, icon('x'))))));
  }
  $('newProfile').addEventListener('submit', (e) => { e.preventDefault(); const f = $('newProfileName'), n = f.value.trim(); if (!n) { f.focus(); return; } S.addProfile(S.makeProfile(S.uniqueName(n), { rows: [] })); f.value = ''; S.toast(`Created ${S.profile().name}`); });
  S.onChange(renderProfiles);

  // ---- Filters ----
  const out = h('output', { for: 'minRating' }), range = h('input', { type: 'range', id: 'minRating', min: 0, max: 9.5, step: 0.5, 'aria-describedby': 'rateNote' });
  const rateNote = h('p', { class: 'hint', id: 'rateNote', hidden: true }, 'The titles in this build have no ratings yet, so this filter is off.');
  const year = (id) => h('input', { id, class: 'field', type: 'number', inputmode: 'numeric', min: 1888, max: new Date().getFullYear() + 5, placeholder: 'Any' });
  const from = year('yearFrom'), to = year('yearTo'), dedupe = h('input', { type: 'checkbox', id: 'dedupe' });
  S.clearFilters = () => S.edit((p) => { delete p.state.r; delete p.state.y; delete p.state.d; }, 'Cleared the filters');
  const clear = h('button', { type: 'button', class: 'btn btn-quiet', onclick: S.clearFilters }, 'Clear filters');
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
  // ---- Health ----
  const finding = (f) => h('li', { class: f.level }, icon(f.level === 'ok' ? 'check' : f.level === 'error' ? 'x' : 'warn'), h('span', null, h('span', { class: 'sr-only' }, { ok: 'Good: ', warn: 'Warning: ', error: 'Problem: ' }[f.level]), f.text));
  function renderHealth() {
    if (!$('healthDlg').open) return;
    if (!S.neededIds().every((id) => S.sources[id] || S.failed.has(id))) return S.fill($('healthList'), h('li', { class: 'hint' }, 'Loading rows'));
    const a = S.address(), list = Q.health(S.state(), S.compiled(), S.index.addon, a.url);
    S.neededIds().filter((id) => S.failed.has(id)).forEach((id) => list.unshift({ level: 'error', text: `The row file for ${S.sourceName(id)} could not be loaded.` }));
    const more = list.length - 6;
    S.fill($('healthList'), list.slice(0, 6).map(finding), more > 0 && h('li', { class: 'hint' }, `And ${more} more like these.`));
  }
  S.checkLive = async (out, btn) => {
    const { url, host } = S.address();
    if (!url) { out.replaceChildren(h('p', { class: 'note warn' }, host === 'github' ? 'There is no address yet. Save your build on GitHub first.' : 'There is no address yet. Choose where it lives in Install first.')); return; }
    btn.disabled = true; out.replaceChildren(h('p', { class: 'hint' }, 'Checking the address'));
    const list = [], get = async (u, what) => {
      let r; try { r = await fetch(u, { cache: 'no-store', credentials: 'omit' }); } catch { list.push({ level: 'error', text: `${what} cannot be read from a browser. The address may be wrong, offline or missing its CORS header.` }); return null; }
      if (!r.ok) { list.push({ level: 'error', text: `${what} answered with status ${r.status}.` }); return null; }
      list.push({ level: 'ok', text: new URL(u).origin === location.origin ? `${what} answered with status 200.` : `${what} answered with status 200 and other sites may read it.` });
      try { return await r.json(); } catch { list.push({ level: 'error', text: `${what} is not valid JSON.` }); return null; }
    };
    const m = await get(url, 'The manifest');
    if (m) {
      const f = Q.validateManifest(m); list.push(...(f.length ? f : [{ level: 'ok', text: `The manifest is valid and lists ${S.plural(m.catalogs.length, 'row')}.` }]));
      const c = Array.isArray(m.catalogs) && m.catalogs[0];
      const j = c && await get(url.replace(/manifest\.json([?#].*)?$/, `catalog/${encodeURIComponent(c.type)}/${encodeURIComponent(c.id)}.json`), `The row “${c.name}”`);
      if (j) { const v = Q.validateMetas(j.metas); list.push(...(v.length ? v.slice(0, 4) : [{ level: 'ok', text: `“${c.name}” is valid and has ${S.plural(j.metas.length, 'title')}.` }])); }
    }
    out.replaceChildren(h('ul', { class: 'findings' }, list.map(finding))); btn.disabled = false;
  };
  $('checkLive').addEventListener('click', () => S.checkLive($('liveResult'), $('checkLive')));
  S.onChange(renderFilters); S.onChange(renderHealth);

  // ---- Start ----
  // A build nobody touched makes way for the new one. Anything else stays, as its own profile.
  S.start = (name, state, covers, done) => {
    if (!S.profile().state.rows.length && state.rows.length) { S.edit((p) => { const c = S.makeProfile(p.name, state, covers); p.state = c.state; p.covers = c.covers; for (const k of ['look', 'mine', 'like', 'kinds']) delete p[k]; }, `Started with ${name}`); S.go('edit'); scrollTo(0, 0); S.load(S.neededIds()).then(S.refresh); return; }
    const old = S.profile(), take = old.auto && S.store.profiles.length > 0, p = S.makeProfile(name, state, covers);
    S.edit(() => { if (take) S.store.profiles = S.store.profiles.filter((x) => x.id !== old.id); p.name = p.state.n = S.uniqueName(name); S.store.profiles.push(p); S.store.active = p.id; S.sel = null; });
    if (done) done(); S.go('edit'); scrollTo(0, 0); S.load(S.neededIds()).then(S.refresh);
    if (!take) S.toast(`Made ${p.name}. ${old.name} is still in Profiles.`);
  };
  // Everything starts as the site's own layout when there is one, so it installs at once. Its rows have other ids, so covers move over by source and heading.
  const buildOf = (id) => {
    const b = Starters.build(id, S.index), site = id === 'everything' && S.siteLayout(); if (!site) return { ...b, covers: b.covers || {} };
    const at = (r) => `${r.g || ''}/${r.s.join()}`, by = new Map(b.state.rows.map((r) => [at(r), (b.covers || {})[r.i]])), covers = {};
    site.rows.forEach((r) => { const c = by.get(at(r)); if (c) covers[r.i] = c; }); return { ...b, state: site, covers };
  };
  let started = false;
  function drawStart() { if (started) return; started = true; S.fill($('starters'), S.starterCards()); }
  S.starterCards = () => {
    const cards = Starters.LIST.map((x) => {
      const b = buildOf(x.id), p = { state: Q.cleanState(b.state), covers: b.covers }, rows = p.state.rows.filter((r) => !r.o), tiles = rows.filter((r) => r.g), loose = rows.filter((r) => !r.g), accent = x.accent || b.accent, hero = x.hero || b.hero;
      // The card shows the covers the build gets. Two starters with the same first heading would look alike, so services go first where they are the point.
      const first = tiles.length && (tiles.find((r) => Object.keys(p.covers).length ? p.covers[r.i] : (x.id === 'series' || x.id === 'everything') && /streaming/.test(r.s[0])) || tiles[0]).g, spent = new Set();
      const take = (r) => { const out = [], l = (r && S.sources[r.s[0]]) || [], lead = l.find((m) => m.id === hero || m.name === hero); for (const m of lead ? [lead, ...l] : l) { if (out.length === 5) break; if (!m.poster || spent.has(m.id)) continue; spent.add(m.id); out.push(m); } return h('span', { class: 'peek posters' }, out.map((m) => S.art(m, '', 'late'))); };
      const top = first ? h('span', { class: `peek tiles ${(p.state.gs || {})[first] || 'wide'}` }, tiles.filter((r) => r.g === first).slice(0, 5).map((r) => S.coverImg(r, p))) : take(loose[0]);
      return h('button', { type: 'button', class: 'starter', data: { id: x.id }, onclick: () => S.start(x.name, b.state, JSON.parse(JSON.stringify(b.covers))) }, h('span', { class: 'peeks', 'aria-hidden': 'true', ...(/^#[0-9a-f]{6}$/i.test(accent || '') ? { data: { accent } } : {}) }, top, take(loose[first ? 0 : 1] || rows[1])), h('strong', null, x.name), h('span', { class: 'hint' }, x.blurb));
    });
    cards.forEach((c) => c.querySelectorAll('[data-accent]').forEach((e) => { e.style.backgroundImage = `linear-gradient(${e.dataset.accent}66, ${e.dataset.accent}26)`; }));
    return [...cards, ...Starters.COMMUNITY.map(sharedCard)];
  };
  // Screens shared by the community. The card needs only a few covers; the rows are fetched when it is picked.
  // A logo stands for the service alone, so "Netflix Kids" keeps its words.
  const plainly = (r) => { const d = T.suggest({ name: r.n, sources: r.s, group: r.g }); return d.service && !T.serviceOnly(r.n) ? { ...d, theme: 'wall', service: 'none', showTitle: true } : d; };
  const worn = (r, shape, [theme, i, n]) => { const { posters, shape: _, seed, title, ...c } = Y.coverFor({ theme }, { id: r.i, name: r.n, s: r.s, g: r.g }, i, n, { defaults: plainly(r), shape }); return { ...c, look: Y.pack({ theme }) }; };
  const sharedCard = (x) => {
    const face = ({ group, shape = 'wide', wear, rows }) => h('span', { class: `peek tiles ${shape}` }, rows.map(([n, ...s], i) => { const r = { i: n, n, s, g: group }; return h('img', { alt: '', draggable: 'false', src: S.coverUrl({ ...(wear ? worn(r, shape, [wear, i, rows.length]) : T.suggest({ name: n, sources: s, group })), title: n, shape, seed: n }) }); }));
    return h('button', { type: 'button', class: 'starter', data: { id: x.id }, onclick: () => S.shared(x.id).then((b) => S.start(x.name, b.state, b.covers), () => S.toast('This screen could not be loaded. Check your connection and try again.')) },
      h('span', { class: 'peeks', 'aria-hidden': 'true' }, x.peek.map(face)), h('strong', null, x.name), h('span', { class: 'hint' }, x.blurb), h('span', { class: 'hint' }, `Shared by the community${x.maker ? `, made by ${x.maker}` : ''}`));
  };
  S.shared = async (id) => {
    const [all] = await Promise.all([fetch('assets/community-setups.json').then((r) => { if (!r.ok) throw 0; return r.json(); }), S.loadTags()]), known = new Set(S.tags.tags.map((t) => t[1]));
    const { state, wears } = Starters.community(all.find((x) => x.id === id), (s) => (R.isRule(s) ? R.read(s).tags.every((t) => known.has(t.replace(/^n(?=[a-z]-)/, ''))) : !!S.cat(s)));
    return { state, covers: Object.fromEntries(state.rows.filter((r) => wears[r.i]).map((r) => [r.i, worn(r, (state.gs || {})[r.g] || 'wide', wears[r.i])])) };
  };
  $('startEmpty').addEventListener('click', () => { S.start('My build', { rows: [] }, {}); S.openAdd({}); });

  // ---- About ----
  function about() {
    const a = S.index.addon, cr = S.index.credits || {}, sup = a.support || {}, ok = (v) => typeof v === 'string' && /^[\w-]+$/.test(v), tips = [ok(sup.kofi) && link(`https://ko-fi.com/${sup.kofi}`, 'Ko-fi'), ok(sup.githubSponsors) && link(`https://github.com/sponsors/${sup.githubSponsors}`, 'GitHub Sponsors')].filter(Boolean);
    const from = new Map(); ((window.QueuedTiles || {}).CREDITS || []).forEach((x) => { if (/^https:/.test(x.url)) from.set(x.source, x); }); // one entry per collection, not per logo
    const logos = [...from.values()].flatMap((x, i, all) => [i ? (i === all.length - 1 ? ' and ' : ', ') : '', link(x.url, x.source), ` (${x.licence})`]);
    S.fill($('aboutBody'), h('p', null, `${a.name} is free and open source. It has no accounts and no server of its own. Your builds and keys stay in this browser until you export or share them.`),
      h('h3', null, 'Film data and pictures'), cr.notice && h('p', null, cr.notice, ' ', link('https://www.themoviedb.org', 'Visit themoviedb.org')),
      h('p', null, 'Which streaming service has a title comes from ', link('https://www.justwatch.com', 'JustWatch'), ', through TMDB.'),
      h('p', null, `Title search uses Cinemeta. Many posters and backdrops load from metahub. ${a.name} does not store them.`),
      logos.length > 0 && h('p', null, 'Service logos come from ', logos, '.'),
      ((window.QueuedTiles || {}).CREATORS || []).length > 0 && [h('h3', null, 'Community covers'), h('p', null, 'Made by these people and shared with their permission. Thank you.'), h('ul', { class: 'plain' }, window.QueuedTiles.CREATORS.map((c) => h('li', null, /^https:/.test(c.link || '') ? link(c.link, c.name) : c.name)))],
      h('h3', null, 'Community screens'), h('p', null, 'Some ready-made screens follow layouts people shared with the community, filled with Queued’s own rows and covers. If one is yours and you want it removed or your name on it, ', link('https://github.com/GloriousDolphin1234/queued/issues', 'open an issue'), '.'),
      h('p', null, `Names and logos of streaming services and studios are trademarks of their owners. ${a.name} is not affiliated with them, or with Stremio, AIOStreams, Odin, Nuvio, Jellyfin or any other app named here.`),
      tips.length > 0 && h('p', null, `Support ${a.name}: `, tips.length > 1 ? [tips[0], ' or ', tips[1]] : tips));
  }

  // ---- Load ----
  let broken = '';
  try { const r = await fetch('catalogs_index.json'); if (!r.ok) throw 0; const j = await r.json(); if (!Array.isArray(j.catalogs)) throw 0; S.index = { ...j, addon: { ...S.index.addon, ...j.addon }, categories: j.categories || [] }; }
  catch { broken = 'The library could not be loaded. Check your connection, then reload this page.'; }
  document.title = $('appName').textContent = S.index.addon.name;
  const usable = S.store && Array.isArray(S.store.profiles) && S.store.profiles.filter((p) => p && p.id && p.state);
  if (usable && usable.length) { S.store.profiles = usable; usable.forEach((p) => { p.covers = p.covers || {}; p.name = String(p.name || 'My build'); p.state = Q.cleanState(p.state); delete p.state.k; }); } else S.seed();
  if (broken) { S.go('start'); S.fill($('starters'), h('p', { class: 'note bad' }, broken)); return; }
  S.initMake(); S.save(); await Promise.all([S.load(S.neededIds()), S.loadDrawn()]); S.initEdit(); S.refresh();
  if (!S.step) S.go('edit');
  const incoming = async () => {
    const at = location.hash; if (!/^#[bg]=/.test(at)) return;
    history.replaceState(null, '', location.pathname + location.search);
    try { await S.openLink(at); } catch (e) { await S.ask('This link could not be opened', `${e.message} Your own builds are not changed.`, []); }
  };
  addEventListener('hashchange', incoming); incoming();
  await S.loadAll(); S.refresh(); document.body.dataset.ready = '1';

  // A tab left open keeps the old Queued. When the site has a newer one, say so; everything is saved already.
  const mine = (document.querySelector('meta[name=build]') || {}).content; let asked = 0, told = false;
  const look = async () => {
    if (told || !mine || document.hidden || Date.now() - asked < 6e5) return; asked = Date.now();
    try { const t = await (await fetch(location.pathname, { cache: 'no-cache' })).text(), now = /<meta name="build" content="(\w+)">/.exec(t); if (now && now[1] !== mine) { told = true; S.toast('Queued was updated. Your screen is saved.', 'Reload', () => location.reload()); } } catch { /* offline */ }
  };
  document.addEventListener('visibilitychange', look); addEventListener('focus', look); setInterval(look, 18e5); asked = Date.now();
})();
