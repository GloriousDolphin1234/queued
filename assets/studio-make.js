/* Make a row: a mood matched against the library, titles added by name, a list from elsewhere and, for those who want it,
 * the visitor's own AI key. All of them fill one draft, which becomes a row of picked titles. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, Mood = window.QueuedMood, AI = window.QueuedAI, Import = window.QueuedImport, { $, h, icon } = S;
  let draft = null, stop = null; // { name, note, origin, items:[{ meta, title, why, on, state:'ok'|'wait'|'no', reason }] }
  const fail = (t, help) => { const e = $('makeError'); e.hidden = !t; S.fill(e, t && h('p', null, t), help && h('ol', { class: 'steps' }, help.map((x) => h('li', null, x)))); if (t) e.scrollIntoView({ block: 'nearest' }); };
  const facts = (m) => [Q.yearOf(m) || '', S.typeWord(m.type), +m.imdbRating > 0 && `rated ${m.imdbRating}`].filter(Boolean).join(', ');
  const fresh = () => { if (stop) stop.abort(); stop = new AbortController(); fail(''); return stop.signal; };

  // ---- The draft ----
  function render() {
    const box = $('draft'); box.hidden = !draft; if (!draft) return;
    const ok = draft.items.filter((x) => x.state === 'ok'), good = ok.filter((x) => x.on), wait = draft.busy || draft.items.some((x) => x.state === 'wait'), lost = draft.items.length - ok.length;
    S.fill(box,
      h('div', { class: 'draft-head' }, h('h3', null, wait ? `Looking up ${draft.items.length || ''} titles`.replace('  ', ' ') : lost ? `Found ${ok.length} of ${draft.items.length} titles` : `Your new row has ${S.plural(good.length, 'title')}`),
        h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => { const old = draft; if (stop) stop.abort(); draft = null; render(); hits(lastHits, ''); S.toast('Cleared the new row', !wait && 'Undo', () => { draft = old; render(); }); } }, 'Clear')),
      draft.note && h('p', { class: 'hint' }, draft.note),
      h('div', null, h('label', { class: 'label', for: 'draftName' }, 'Row name'), h('input', { id: 'draftName', class: 'field', maxlength: 80, value: draft.name, autocomplete: 'off', data: { k: 'nm' }, oninput: (e) => { draft.name = e.target.value; } })),
      h('ul', { class: 'picks' }, draft.items.map((x, i) => h('li', { class: x.state }, x.state === 'ok'
        ? h('label', null, h('input', { type: 'checkbox', checked: x.on, data: { k: 'x' + i }, onchange: (e) => { x.on = e.target.checked; render(); } }), S.art(x.meta), h('span', null, h('strong', null, x.meta.name), h('span', { class: 'hint' }, facts(x.meta)), x.why && h('span', { class: 'hint why' }, x.why)))
        : h('div', null, h('span', null, h('strong', null, x.title), h('span', { class: 'hint' }, x.state === 'wait' ? 'Looking it up' : `Not added. ${x.reason || 'It was not found'}.`.replace('..', '.'))))))),
      h('button', { type: 'button', class: 'btn btn-primary wide', disabled: !!wait || !good.length, data: { k: 'add' }, onclick: add }, good.length ? `Add row with ${S.plural(good.length, 'title')}` : 'Add row'));
  }
  function add() {
    const good = draft.items.filter((x) => x.state === 'ok' && x.on).map((x) => x.meta), n = draft.name.trim() || 'My picks', id = S.newRowId(n), { origin } = draft;
    S.edit((p) => {
      S.place(p, { i: id, n, t: good.filter((m) => m.type === 'series').length > good.length / 2 ? 'series' : 'movie', s: [], m: good.map(Q.toInline) });
      if (origin) p.origins = { ...p.origins, [id]: origin };
    }, `Added ${n}`);
    draft = null; render(); $('moodText').value = $('listText').value = $('listUrl').value = ''; hits(lastHits, ''); chips(); $('addDlg').close(); S.open('r:' + id);
  }
  const showDraft = () => { render(); $('draft').hidden = false; $('draft').scrollIntoView({ block: 'nearest' }); };
  const titleOf = (x) => (x.title ? (x.year ? `${x.title} (${x.year})` : x.title) : x.tt || `Title ${x.tmdb || ''}`);
  // Fill the draft as answers come in. `start(onItem)` runs the lookup and resolves to the full result list.
  async function lookUp(d, start, signal) {
    draft = d; showDraft();
    const put = (i, r) => { if (!r) return; const x = d.items[i] = d.items[i] || { on: true }; if (r.meta) Object.assign(x, { meta: r.meta, state: 'ok' }); else Object.assign(x, { title: x.title || titleOf(r.asked || {}), state: 'no', reason: r.reason }); };
    let later = 0; const draw = () => { cancelAnimationFrame(later); later = requestAnimationFrame(() => { if (draft === d) render(); }); };
    try {
      const all = await start((i, r) => { for (let k = d.items.length; k < i; k++) d.items[k] = { title: 'Title', on: true, state: 'wait' }; put(i, r); draw(); });
      all.forEach((r, i) => put(i, r)); d.busy = false; if (all.note) d.note = [d.note, all.note].filter(Boolean).join(' ');
      if (draft === d) render();
    } catch (e) { if (signal.aborted) return; if (draft === d) { draft = null; render(); } throw e; }
  }

  // ---- Ways ----
  const WAYS = [['library', 'Back'], ['name', 'One title'], ['list', 'From a list'], ['mood', 'From a mood, or ask AI']];
  function way(v) {
    $('makeWays').hidden = v === 'library'; S.seg($('makeWays'), WAYS, v, way); $('wayLibrary').hidden = v !== 'library'; $('draft').hidden = !draft || v === 'library';
    $('wayMood').hidden = v !== 'mood'; $('wayName').hidden = v !== 'name'; $('wayList').hidden = v !== 'list'; $('aiBox').hidden = v !== 'mood'; fail('');
  }

  // ---- Mood, no key ----
  async function match() {
    const text = $('moodText').value.trim(); fresh();
    if (!text) { fail('Type a mood first, or pick one of the examples.'); $('moodText').focus(); return; }
    await S.loadAll();
    const r = Mood.match(text, S.pool(), { type: $('moodType').value, limit: 24 });
    if (!r.items.length) { draft = null; render(); fail('Nothing in the library fits that. Try other words, or add titles by name.'); return; }
    draft = { name: r.name || text.slice(0, 50), note: r.understood && r.understood.length ? `Looked for ${r.understood.join(', ')}.` : '', items: r.items.map((x) => ({ meta: x.meta, why: x.why, on: true, state: 'ok' })) };
    showDraft();
  }
  $('moodForm').addEventListener('submit', (e) => { e.preventDefault(); match(); });
  $('moodText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); match(); } });
  $('moodText').addEventListener('input', () => chips());
  function chips() { const v = $('moodText').value.trim(); S.fill($('moodIdeas'), Mood.IDEAS.slice(0, 10).map((x) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(v === x.text), data: { k: x.label }, onclick: () => { $('moodText').value = x.text; chips(); match(); } }, x.label))); }

  // ---- By name, no key. The library answers at once, the public database fills in the rest. ----
  let find = null, lastHits = [];
  const low = (s) => String(s).toLowerCase(), has = (id) => !!draft && draft.items.some((x) => x.meta && x.meta.id === id);
  $('titleText').addEventListener('input', S.debounce(async () => {
    if (find) find.abort(); const q = $('titleText').value.trim();
    if (q.length < 2) { lastHits = []; $('titleHits').replaceChildren(); return; }
    const mine = find = new AbortController(); await S.loadAll(); if (mine !== find) return;
    const local = S.pool().filter((m) => low(m.name).includes(low(q))).slice(0, 4);
    hits(local, 'Searching');
    try {
      const more = await AI.search(q, { type: 'any', tmdbKey: S.keys.tmdb, signal: mine.signal }); if (mine !== find) return;
      const ids = new Set(local.map((m) => m.id)), all = [...local, ...more.filter((m) => !ids.has(m.id))].slice(0, 8);
      hits(all, all.length ? '' : `Nothing found for “${q}”. Check the spelling.`);
    } catch (e) { if (mine === find && !mine.signal.aborted) hits(local, e.message); }
  }, 280));
  function hits(list, note) {
    lastHits = list;
    S.fill($('titleHits'), list.length > 0 && h('ul', { class: 'picks' }, list.map((m) => { const on = has(m.id); return h('li', { class: 'ok' }, h('div', null, S.art(m), h('span', null, h('strong', null, m.name), h('span', { class: 'hint' }, facts(m))),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': on ? `${m.name} is in your new row` : `Add ${m.name}`, disabled: on, data: { k: m.id }, onclick: () => pick(m) }, icon(on ? 'check' : 'plus')))); })), note && h('p', { class: 'hint' }, note));
  }
  function pick(m) { if (!draft) draft = { name: 'My picks', items: [] }; draft.items.push({ meta: m, on: true, state: 'ok' }); render(); hits(lastHits, ''); }

  // ---- From a list ----
  async function bring(get, btn) {
    const signal = fresh(), label = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Reading the list'; }
    try {
      const l = await get(signal); if (signal.aborted) return;
      await lookUp({ name: l.name || 'Imported list', note: l.note || '', items: l.items.map((x) => ({ title: titleOf(x), on: true, state: 'wait' })) }, (onItem) => Import.toMetas(l.items, { tmdbKey: S.keys.tmdb, signal, onItem }), signal);
    } catch (e) { if (!signal.aborted) fail(e.message, e.help); }
    finally { if (btn) { btn.disabled = false; btn.textContent = label; } }
  }
  $('listGo').addEventListener('click', (e) => { const u = $('listUrl').value.trim(); bring((signal) => Import.fromUrl(u, { signal }), e.currentTarget); });
  $('listUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('listGo').click(); });
  $('listTextGo').addEventListener('click', (e) => bring(async () => Import.parse($('listText').value), e.currentTarget));
  $('listFileBtn').addEventListener('click', () => $('listFile').click());
  const file = (f) => f && bring(async () => { let t; try { t = await f.text(); } catch { throw new Error('That file could not be read.'); } return Import.parse(t, f.name); });
  $('listFile').addEventListener('change', (e) => { file(e.target.files[0]); e.target.value = ''; });
  const drop = $('listDrop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) { e.preventDefault(); file(f); } });

  // ---- PublicMetaDB, optional ----
  $('pmdbKey').addEventListener('input', (e) => { S.setKey('pmdb', e.target.value); $('pmdbForget').disabled = !S.keys.pmdb; });
  $('pmdbForget').addEventListener('click', () => { S.setKey('pmdb', ''); $('pmdbKey').value = ''; $('pmdbForget').disabled = true; $('pmdbLists').replaceChildren(); S.toast('Forgot your PublicMetaDB key'); });
  const pmdbItems = (listId, signal, onItem) => Import.pmdb.items({ key: S.keys.pmdb, listId, signal, onItem });
  $('pmdbGo').addEventListener('click', async (e) => {
    const b = e.currentTarget, signal = fresh(); b.disabled = true; b.textContent = 'Loading your lists';
    try {
      const lists = await Import.pmdb.lists({ key: S.keys.pmdb, signal });
      S.fill($('pmdbLists'), lists.length ? [h('p', { class: 'hint' }, 'A row is a copy of the list as it is today. You can refresh it later by tapping the row.'), h('ul', { class: 'plain' }, lists.map((l) => h('li', null, h('button', { type: 'button', class: 'btn', onclick: async () => {
        const sig = fresh(); try { await lookUp({ name: l.name, note: '', busy: true, origin: { pmdb: l.id }, items: [] }, (onItem) => pmdbItems(l.id, sig, onItem), sig); } catch (err) { fail(err.message, err.help); }
      } }, l.count != null ? `${l.name} (${l.count})` : l.name))))] : h('p', { class: 'hint' }, 'You have no lists there yet.'));
    } catch (err) { if (!signal.aborted) fail(err.message, err.help); }
    finally { b.disabled = false; b.textContent = 'Show my lists'; }
  });
  S.refreshPmdb = async (id, btn) => {
    const o = (S.profile().origins || {})[id], p = S.profile().id; if (!S.keys.pmdb) { S.browse({}, 'list'); $('pmdbBox').open = true; fail('Enter your PublicMetaDB key to refresh this row.'); $('pmdbKey').focus(); return; }
    btn.disabled = true; btn.textContent = 'Refreshing';
    try {
      const got = (await pmdbItems(o.pmdb, undefined)).filter((r) => r.meta).map((r) => Q.toInline(r.meta)); if (!got.length) throw new Error('That list came back empty, so the row was left as it is.');
      if (S.profile().id !== p) return;
      S.edit((q) => { const r = q.state.rows.find((x) => x.i === id); if (r) r.m = got; }, 'Refreshed from PublicMetaDB');
    } catch (err) { S.toast(err.message); } finally { S.refresh(); }
  };

  // ---- AI, optional ----
  const prov = () => AI.PROVIDERS.find((p) => p.id === S.prefs.provider) || AI.PROVIDERS[0];
  function renderProvider() {
    const p = prov(); S.prefs.provider = p.id;
    S.seg($('aiProviders'), AI.PROVIDERS.map((x) => [x.id, x.name.replace('Google ', '')]), p.id, (v) => { S.prefs.provider = v; S.savePrefs(); $('aiModels').replaceChildren(); $('aiModelHint').textContent = ''; renderProvider(); });
    $('aiKeyLabel').textContent = `Your ${p.name} key`; $('aiKey').value = S.keys[p.id] || ''; $('aiForget').disabled = !S.keys[p.id];
    $('aiModel').value = S.prefs.models[p.id] || p.defaultModel; $('aiLoad').hidden = p.canListModels === false;
    $('aiKeyHint').replaceChildren(`Sign in, create a key and paste it here. It is kept only in this browser and sent only to ${p.name}.${p.id === 'gemini' ? ' On the free tier, Google may use what you type to improve its products.' : ''} `, S.link(p.keyUrl, `Get a ${p.name} key`));
    $('tmdbKey').value = S.keys.tmdb || ''; $('tmdbForget').disabled = !S.keys.tmdb;
    $('pmdbKey').value = S.keys.pmdb || ''; $('pmdbForget').disabled = !S.keys.pmdb;
  }
  $('aiKey').addEventListener('input', (e) => { S.setKey(prov().id, e.target.value); $('aiForget').disabled = !S.keys[prov().id]; });
  $('tmdbKey').addEventListener('input', (e) => { S.setKey('tmdb', e.target.value); $('tmdbForget').disabled = !S.keys.tmdb; });
  $('aiModel').addEventListener('change', (e) => { const v = e.target.value.trim(); if (v) S.prefs.models[prov().id] = v; else { delete S.prefs.models[prov().id]; e.target.value = prov().defaultModel; } S.savePrefs(); });
  $('aiForget').addEventListener('click', () => { const p = prov(); S.setKey(p.id, ''); renderProvider(); S.toast(`Forgot your ${p.name} key`); });
  $('tmdbForget').addEventListener('click', () => { S.setKey('tmdb', ''); renderProvider(); S.toast('Forgot your TMDB key'); });
  $('aiLoad').addEventListener('click', async (e) => {
    const p = prov(), hint = $('aiModelHint'), b = e.currentTarget;
    if (!S.keys[p.id]) { hint.textContent = `Enter your ${p.name} key first.`; $('aiKey').focus(); return; }
    b.disabled = true; hint.textContent = 'Loading models';
    try { const l = await AI.listModels({ provider: p.id, key: S.keys[p.id] }); if (prov() !== p) return; $('aiModels').replaceChildren(...l.map((m) => h('option', { value: m.id }, m.name || m.id))); hint.textContent = l.length ? `${S.plural(l.length, 'model')} loaded. Clear the field to see them all.` : 'This key has no text models.'; }
    catch (err) { hint.textContent = err.message; } finally { b.disabled = false; }
  });
  $('aiGo').addEventListener('click', async () => {
    const p = prov(), key = S.keys[p.id], text = $('moodText').value.trim(), go = $('aiGo'), signal = fresh();
    if (!text) { fail('Type what you feel like watching at the top first.'); $('moodText').focus(); return; }
    if (!key) { fail(`Enter your ${p.name} key first.`); $('aiKey').focus(); return; }
    go.disabled = true; go.textContent = `Asking ${p.name}`;
    try {
      const a = await AI.suggest({ provider: p.id, key, model: $('aiModel').value.trim() || p.defaultModel, prompt: text, type: $('moodType').value, count: 20, signal });
      if (signal.aborted) return; go.textContent = 'Looking up titles';
      await lookUp({ name: a.name || text.slice(0, 50), note: `Suggested by ${p.name}.`, items: a.titles.map((x) => ({ title: titleOf(x), on: true, state: 'wait' })) }, (onItem) => AI.resolve(a.titles, { tmdbKey: S.keys.tmdb, signal, onItem }), signal);
    } catch (err) { if (!signal.aborted) fail(err.message || 'The answer could not be read. Try again.'); }
    finally { go.disabled = false; go.textContent = 'Ask AI'; }
  });
  S.fill($('otherWays'), h('span', { class: 'hint' }, 'More ways to add'), WAYS.slice(1).map(([v, t]) => h('button', { type: 'button', class: 'linky', onclick: () => way(v) }, t)));
  S.makeWay = way;
  S.makeFrom = (text) => { if (!$('addDlg').open) S.browse({}); way('mood'); $('moodText').value = text; chips(); $('moodText').focus(); };
  S.initMake = () => { renderProvider(); chips(); way('library'); };
})();
