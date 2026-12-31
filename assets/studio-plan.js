/* Describe your whole setup: one description becomes a complete build, shown for review before anything changes. */
(() => {
  'use strict';
  const S = window.Studio, Q = window.QueuedEngine, Plan = window.QueuedPlan, AI = window.QueuedAI, { $, h } = S;
  const dlg = $('planDlg'), wish = $('planText'); let stop = null, made = null;
  const fail = (t) => { $('planError').hidden = !t; $('planError').textContent = t || ''; if (t) $('planError').scrollIntoView({ block: 'nearest' }); };
  const need = (el, t) => { fail(t); el.focus(); };
  const prov = () => AI.PROVIDERS.find((p) => p.id === S.prefs.provider) || AI.PROVIDERS[0];

  function form() {
    made = null; fail(''); $('planForm').hidden = false; $('planReview').hidden = true; $('planH').textContent = 'Describe your setup';
    const p = prov(), key = S.keys[p.id];
    $('planKeyText').textContent = key ? `Uses the ${p.name} key you saved.` : 'You have not connected one yet. The ways above need no key.';
    $('planAsk').textContent = key ? `Ask ${p.name}` : 'Add a key';
  }
  S.openPlan = () => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); form(); dlg.showModal(); wish.focus(); };
  document.querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', S.openPlan));
  dlg.addEventListener('close', () => { if (stop) stop.abort(); stop = null; });

  // One job at a time. Closing the dialog stops it.
  async function work(btn, busy, fn) {
    if (stop) stop.abort(); const mine = stop = new AbortController(), label = btn.textContent, all = dlg.querySelectorAll('#planForm button');
    fail(''); all.forEach((b) => { b.disabled = true; }); btn.textContent = busy;
    try { const r = await fn(mine.signal); if (!mine.signal.aborted) await review(r); }
    catch (e) { if (!mine.signal.aborted) fail(e.message || 'That did not work. Try again.'); }
    finally { all.forEach((b) => { b.disabled = false; }); btn.textContent = label; $('planStatus').textContent = ''; }
  }
  async function fromAnswer(text, signal) {
    const { plan, notes } = Plan.parse(text, S.index); await S.loadAll();
    const b = await Plan.toBuild(plan, S.index, { signal, ratings: S.pool().some((m) => +m.imdbRating > 0), onProgress: ({ done, total }) => { $('planStatus').textContent = total ? `Looking up titles, ${done} of ${total}` : ''; } });
    return { ...b, notes: [...notes, ...(b.notes || [])] };
  }

  $('planLocal').addEventListener('click', (e) => { const t = wish.value.trim(); if (!t) return need(wish, 'Describe what you like to watch first.'); work(e.currentTarget, 'Building', async () => { await S.loadAll(); return Plan.local(t, S.index, S.pool()); }); });
  $('planCopy').addEventListener('click', () => { const t = wish.value.trim(); if (!t) return need(wish, 'Describe what you like to watch first.'); fail(''); S.copy(Plan.prompt(t, S.index), 'Copied the prompt'); });
  $('planRead').addEventListener('click', (e) => { const t = $('planAnswer').value.trim(); if (!t) return need($('planAnswer'), 'Paste the answer from the AI first.'); work(e.currentTarget, 'Reading the answer', (signal) => fromAnswer(t, signal)); });
  $('planAsk').addEventListener('click', (e) => {
    const p = prov(), key = S.keys[p.id], t = wish.value.trim();
    if (!key) { dlg.close(); S.makeFrom(wish.value); $('aiBox').open = true; $('aiKey').focus(); return; }
    if (!t) return need(wish, 'Describe what you like to watch first.');
    work(e.currentTarget, `Asking ${p.name}`, async (signal) => fromAnswer(await AI.complete({ provider: p.id, key, model: S.prefs.models[p.id] || p.defaultModel, prompt: Plan.prompt(t, S.index), signal }), signal));
  });

  // ---- Review: nothing has changed yet ----
  async function review(b) {
    const state = Q.cleanState(b.state); await S.load([...new Set(state.rows.flatMap((r) => r.s))]);
    made = { ...b, state };
    const count = new Map(Q.compile(state, S.sources).map((r) => [r.id, r.metas])), line = (r) => h('li', null, h('span', null, r.n), h('span', { class: 'hint' }, `${S.kindWord(count.get(r.i) || [], r.t)}, ${S.plural((count.get(r.i) || []).length, 'title')}`));
    const miss = b.missing || [], act = S.profile();
    const filters = [state.d && 'each title only once', state.r && `rated ${state.r} or higher`, state.y && (state.y[1] === 9999 ? `from ${state.y[0]}` : state.y[0] ? `from ${state.y[0]} to ${state.y[1]}` : `up to ${state.y[1]}`)].filter(Boolean);
    $('planH').textContent = 'Review your setup';
    S.fill($('planReview'), h('p', null, `${S.plural(state.rows.length, 'row')} for “${state.n}”. Nothing changes until you choose below.`),
      b.understood && b.understood.length > 0 && h('p', { class: 'hint' }, `Understood: ${b.understood.join(', ')}.`), filters.length > 0 && h('p', { class: 'hint' }, `Filters: ${filters.join(', ')}.`),
      h('ul', { class: 'plan-rows' }, S.blocks(state).map((x) => (x.kind === 'row' ? line(x.rows[0]) : h('li', { class: 'plan-group' }, h('h3', null, x.title), h('p', { class: 'hint' }, 'Shown as tiles'), h('ul', null, x.rows.map(line)))))),
      (b.notes || []).length > 0 && h('div', { class: 'note' }, b.notes.map((n) => h('p', null, n))),
      miss.length > 0 && h('details', { class: 'more' }, h('summary', null, `${S.plural(miss.length, 'title')} not found`), h('ul', { class: 'plain hint' }, miss.map((m) => h('li', null, `${m.title}${m.year ? ` (${m.year})` : ''}, for ${m.row}`)))),
      h('div', { class: 'btns' }, h('button', { type: 'button', class: 'btn btn-primary', id: 'planAdd', onclick: () => use(false) }, 'Use this setup'), !act.auto && h('button', { type: 'button', class: 'btn', id: 'planReplace', onclick: () => use(true) }, `Replace ${act.name}`), h('button', { type: 'button', class: 'btn btn-quiet', onclick: () => { form(); wish.focus(); } }, 'Back')));
    $('planForm').hidden = true; $('planReview').hidden = false; dlg.scrollTop = 0; $('planReview').focus();
  }
  function use(replace) {
    if (S.profile().auto) return S.start(made.state.n, made.state, made.covers, () => dlg.close());
    const { state, covers } = made, before = S.profile();
    if (replace) {
      S.edit((p) => { p.state = { ...Q.cleanState({ ...state, n: p.name }) }; p.covers = { ...covers }; delete p.from; delete p.auto; delete p.origins; S.sel = null; }, `Replaced ${before.name}`);
      S.load(S.neededIds()).then(S.refresh);
    } else { S.addProfile(S.makeProfile(S.uniqueName(state.n), state, covers)); S.toast(`Added ${S.profile().name}`); }
    dlg.close(); S.go('edit');
  }
})();
