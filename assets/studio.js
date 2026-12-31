/* Studio start: panels, profiles, starters and first load. */
(async () => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, Starters = window.QueuedStarters, { $, h, icon, link } = S;
  const TOOLS = ['library', 'make', 'covers', 'export'], desk = matchMedia('(min-width: 1080px)');

  // ---- Panels: tabs beside the screen on a wide window, a dock on a phone ----
  S.show = (view) => {
    if (TOOLS.includes(view)) TOOLS.forEach((t) => { $(t).hidden = t !== view; const b = $(`tab-${t}`); b.setAttribute('aria-selected', String(t === view)); b.tabIndex = t === view ? 0 : -1; });
    const moved = document.body.dataset.view !== view; document.body.dataset.view = view;
    document.querySelectorAll('[data-view-btn]').forEach((b) => { if (b.dataset.viewBtn === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (view === 'covers') S.renderCovers(); if (view === 'export') S.renderExport();
    if (moved && !desk.matches) scrollTo(0, 0); else if (moved && TOOLS.includes(view)) document.querySelector('.tools').scrollTop = 0;
  };
  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => S.show(b.dataset.tool));
    b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const t = TOOLS[(TOOLS.indexOf(b.dataset.tool) + d + TOOLS.length) % TOOLS.length]; S.show(t); $(`tab-${t}`).focus(); });
  });
  document.querySelectorAll('[data-view-btn]').forEach((b) => b.addEventListener('click', () => S.show(b.dataset.viewBtn)));
  $('exportBtn').addEventListener('click', () => S.show('export'));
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
  $('profileSelect').addEventListener('change', (e) => go(e.target.value));
  function renderProfiles() {
    const all = S.store.profiles, act = S.profile();
    S.fill($('profileSelect'), all.map((p) => h('option', { value: p.id }, p.name))); $('profileSelect').value = act.id;
    if (!$('profilesDlg').open) return;
    S.fill($('profileList'), all.map((p) => h('li', { class: p === act ? 'on' : '' },
      h('div', { class: 'p-name' }, h('label', { class: 'sr-only', for: 'pn' + p.id }, 'Profile name'), h('input', { id: 'pn' + p.id, class: 'field', value: p.name, maxlength: 60, autocomplete: 'off', data: { k: 'n' + p.id }, onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); }, onchange: (e) => { const v = e.target.value.trim(); if (v) S.edit(() => { p.name = p.state.n = v; }); else e.target.value = p.name; } }),
        h('span', { class: 'hint' }, `${S.plural(p.state.rows.length, 'row')}${p === act ? ', open now' : ''}`)),
      h('div', { class: 'btns' }, p !== act && h('button', { type: 'button', class: 'btn', 'aria-label': `Open ${p.name}`, data: { k: 'o' + p.id }, onclick: () => go(p.id) }, 'Open'),
        h('button', { type: 'button', class: 'btn', 'aria-label': `Duplicate ${p.name}`, data: { k: 'd' + p.id }, onclick: () => { const c = JSON.parse(JSON.stringify(p)); for (const k of ['published', 'gist', 'exported', 'dir']) delete c[k]; c.id = S.uid(); c.name = c.state.n = S.uniqueName(`${p.name.slice(0, 50)} copy`); S.addProfile(c); S.toast(`Duplicated ${p.name}`); } }, 'Duplicate'),
        h('button', { type: 'button', class: 'icon-btn danger', disabled: all.length < 2, 'aria-label': `Delete ${p.name}`, title: 'Delete profile', data: { k: 'x' + p.id }, onclick: () => { S.edit(() => { S.store.profiles = all.filter((q) => q.id !== p.id); if (p === act) S.store.active = S.store.profiles[0].id; }, `Deleted ${p.name}`); S.load(S.neededIds()).then(S.refresh); } }, icon('x'))))));
  }
  $('manageProfiles').addEventListener('click', () => { $('profilesDlg').showModal(); renderProfiles(); starters($('starterList2')); });
  $('newProfile').addEventListener('submit', (e) => { e.preventDefault(); const f = $('newProfileName'), n = f.value.trim(); if (!n) { f.focus(); return; } S.addProfile(S.makeProfile(S.uniqueName(n), { rows: [] })); f.value = ''; S.toast(`Created ${S.profile().name}`); });
  S.onChange(renderProfiles);

  // ---- Starters ----
  function starters(el) {
    S.fill(el, Starters.LIST.map((x) => { const m = (S.sources[x.coverRow] || [])[0]; return h('button', { type: 'button', class: 'starter', onclick: () => {
      const b = Starters.build(x.id, S.index); S.addProfile(S.makeProfile(S.uniqueName(b.state.n || x.name), b.state, b.covers)); $('profilesDlg').close(); hideStarters(); S.toast(`Created ${S.profile().name}`);
    } }, m && S.art(m, true), h('span', null, h('strong', null, x.name), h('span', { class: 'hint' }, x.blurb))); }));
  }
  const hideStarters = S.hideStarters = () => { S.prefs.seen = true; S.savePrefs(); $('starters').hidden = true; };
  $('startersClose').addEventListener('click', hideStarters);

  // ---- About ----
  $('aboutBtn').addEventListener('click', () => {
    const a = S.index.addon, cr = S.index.credits || {}, sup = a.support || {}, ok = (v) => typeof v === 'string' && /^[\w-]+$/.test(v), tips = [ok(sup.kofi) && link(`https://ko-fi.com/${sup.kofi}`, 'Ko-fi'), ok(sup.githubSponsors) && link(`https://github.com/sponsors/${sup.githubSponsors}`, 'GitHub Sponsors')].filter(Boolean);
    const from = new Map(); ((window.QueuedTiles || {}).CREDITS || []).forEach((x) => { if (/^https:/.test(x.url)) from.set(x.source, x); }); // one entry per collection, not per logo
    const logos = [...from.values()].flatMap((x, i, all) => [i ? (i === all.length - 1 ? ' and ' : ', ') : '', link(x.url, x.source), ` (${x.licence})`]);
    S.fill($('aboutBody'), h('p', null, `${a.name} is free and open source. It has no accounts and no server of its own. Your builds and keys stay in this browser until you export or share them.`),
      h('h3', null, 'Film data and pictures'), cr.notice && h('p', null, cr.notice, ' ', link('https://www.themoviedb.org', 'Visit themoviedb.org')),
      h('p', null, `Title search uses Cinemeta. Many posters and backdrops load from metahub. ${a.name} does not store them.`),
      logos.length > 0 && h('p', null, 'Service logos come from ', logos, '.'),
      h('p', null, `Names and logos of streaming services and studios are trademarks of their owners. ${a.name} is not affiliated with them, or with Stremio, AIOStreams, Odin, Nuvio, Jellyfin or any other app named here.`),
      tips.length > 0 && h('p', null, `Support ${a.name}: `, tips.length > 1 ? [tips[0], ' or ', tips[1]] : tips));
    $('aboutDlg').showModal();
  });

  // ---- Start ----
  let broken = '';
  try { const r = await fetch('catalogs_index.json'); if (!r.ok) throw 0; const j = await r.json(); if (!Array.isArray(j.catalogs)) throw 0; S.index = { ...j, addon: { ...S.index.addon, ...j.addon }, categories: j.categories || [] }; }
  catch { broken = 'The library could not be loaded. Check your connection, then reload this page.'; }
  document.title = $('appName').textContent = S.index.addon.name;
  const usable = S.store && Array.isArray(S.store.profiles) && S.store.profiles.filter((p) => p && p.id && p.state);
  if (usable && usable.length) { S.store.profiles = usable; usable.forEach((p) => { p.covers = p.covers || {}; p.name = String(p.name || 'My build'); p.state = Q.cleanState(p.state); delete p.state.k; }); } else S.seed();
  if (!S.prefs.mode) S.prefs.mode = innerWidth > 700 ? 'tv' : 'mobile';
  S.initLibrary(); S.initMake(); S.show(desk.matches ? 'library' : 'screen');
  desk.addEventListener('change', () => { if (desk.matches && !TOOLS.includes(document.body.dataset.view)) S.show('library'); });
  if (broken) { S.refresh(); S.fill($('libList'), h('p', { class: 'note bad' }, broken)); S.toast(broken); return; }
  S.changed(); await S.load(S.neededIds()); S.refresh();
  const incoming = async () => {
    const at = location.hash; if (!/^#[bg]=/.test(at)) return;
    history.replaceState(null, '', location.pathname + location.search);
    try { await S.openLink(at); } catch (e) { await S.ask('This link could not be opened', `${e.message} Your own builds are not changed.`, []); }
  };
  addEventListener('hashchange', incoming); incoming();
  // The rest of the library loads quietly: search, moods and counts need it.
  await S.loadAll(); S.refresh();
  if (!S.prefs.seen) { starters($('starterList')); $('starters').hidden = false; }
  document.body.dataset.ready = '1';
})();
