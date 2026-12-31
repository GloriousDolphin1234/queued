/* The screen and its light, plus the health check. The devices themselves are drawn by preview.js. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, { $, h, icon } = S;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // The picture on screen lights the glass around it.
  let now = [255, 190, 120, 190, 70, 120], raf;
  const paint = () => { const r = document.documentElement.style, f = (a) => a.map(Math.round).join(' '); r.setProperty('--lamp', f(now.slice(0, 3))); r.setProperty('--lamp-2', f(now.slice(3))); };
  function light(a, b) {
    const to = [...a, ...b], from = now, t0 = performance.now(); cancelAnimationFrame(raf);
    if (calm.matches) { now = to; return paint(); }
    const go = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 800)), e = 1 - (1 - k) ** 3; now = from.map((v, i) => v + (to[i] - v) * e); paint(); if (k < 1) raf = requestAnimationFrame(go); };
    raf = requestAnimationFrame(go);
  }

  let screen;
  const MODES = [['tv', 'TV'], ['mobile', 'Mobile'], ['fusion', 'Tablet']], CARDS = [['poster', 'Posters'], ['landscape', 'Landscape']];
  const set = (k) => (v) => { S.prefs[k] = v; S.savePrefs(); renderScreen(); };
  function renderScreen() {
    const p = S.profile(), { mode, cards } = S.prefs, rows = S.compiled();
    S.seg($('modes'), MODES, mode, set('mode')); S.seg($('cardsSeg'), CARDS, cards, set('cards'));
    $('buildName').textContent = p.name;
    $('buildSum').textContent = rows.length ? `${S.plural(rows.length, 'row')}, ${S.plural(rows.reduce((n, r) => n + r.metas.length, 0), 'title')}` : 'No rows yet';
    $('modeHint').textContent = { tv: 'Select a title, then use the arrow keys like a remote.', mobile: 'This is how the rows stack on a phone.', fusion: 'Headings show their rows as picture tiles.' }[mode];
    screen = screen || window.QueuedPreview.mount($('device'), { onLamp: light, onSelect() {} });
    const by = new Map(p.state.rows.map((r) => [r.i, r])), gs = p.state.gs || {};
    screen.update({ profileName: p.name, mode, cards, rows: rows.map((r) => {
      const row = by.get(r.id), wait = !r.metas.length && row.s.some((s) => !S.sources[s] && !S.failed.has(s)), aspect = row.g ? gs[row.g] || 'wide' : cards === 'landscape' ? 'wide' : 'poster';
      const lost = row.s.some((x) => S.failed.has(x)), st = p.state;
      const empty = r.metas.length ? '' : lost ? 'The titles could not be loaded. Check your connection and reload the page.' : !S.rawCount(row) ? 'This row has no titles yet.' : st.y ? `No title here is from ${st.y[0] || 'before'} to ${st.y[1] === 9999 ? 'now' : st.y[1]}. Change the years under Filters.` : 'Your filters hide every title here. Change them under Filters.';
      return { ...r, empty, metas: wait ? null : r.metas, group: row.g, aspect, sources: row.s, cover: row.g ? S.coverUrl({ ...S.coverOf(row), shape: aspect }) : '' };
    }) });
  }
  S.scrollToRow = (id) => { if (screen) screen.show(id); };

  // ---- Health ----
  const finding = (f) => h('li', { class: f.level }, icon(f.level === 'ok' ? 'check' : f.level === 'error' ? 'x' : 'warn'), h('span', null, h('span', { class: 'sr-only' }, { ok: 'Good: ', warn: 'Warning: ', error: 'Problem: ' }[f.level]), f.text));
  function renderHealth() {
    if (!S.neededIds().every((id) => S.sources[id] || S.failed.has(id))) return S.fill($('healthList'), h('li', { class: 'hint' }, 'Loading rows'));
    const a = S.address(), list = Q.health(S.state(), S.compiled(), S.index.addon, a.url);
    S.neededIds().filter((id) => S.failed.has(id)).forEach((id) => list.unshift({ level: 'error', text: `The row file for ${(S.cat(id) || { name: id }).name} could not be loaded.` }));
    const more = list.length - 6;
    S.fill($('healthList'), list.slice(0, 6).map(finding), more > 0 && h('li', { class: 'hint' }, `And ${more} more like these.`));
  }
  S.checkLive = async (out, btn) => {
    const { url, host } = S.address();
    if (!url) { out.replaceChildren(h('p', { class: 'note warn' }, host === 'github' ? 'There is no address yet. Publish to GitHub first.' : 'There is no address yet. Finish step 1 in Export first.')); return; }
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
  S.onChange(renderScreen); S.onChange(renderHealth);
})();
