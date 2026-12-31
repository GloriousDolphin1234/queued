/* Help: a tour that points at the real thing, and an assistant to talk to. Both work without a key. */
(() => {
  'use strict';
  const S = window.Studio, H = window.QueuedHelper, AI = window.QueuedAI, Y = window.QueuedThemes, L = window.QueuedLooks, { $, h, icon } = S, wide = () => S.wide(), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const met = () => { if (!S.prefs.met) { S.prefs.met = true; S.savePrefs(); S.drawEdit(); } };

  // ---- The tour ----
  const order = () => S.blocks(S.profile().state).map((b) => (b.kind === 'tiles' ? 'g:' + b.title : 'r:' + b.rows[0].i)), count = () => S.profile().state.rows.length, dress = () => JSON.stringify([S.profile().covers, S.profile().look || '']);
  const sameSet = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');
  const dock = (k) => $('dock').querySelector(`[data-k="dk${k}"]`);
  const STEPS = [
    { title: 'Add a row', text: () => 'Press Add, then pick any row. It fills itself with titles.', at: () => (wide() ? $('layerAdd') : dock('add')), ready: () => S.sheet(''), keep: count, ok: (was) => count() > was },
    { title: 'Change the look', text: () => 'Pick a style here. It goes on every cover, and you see it at once.', at: () => $('designBody').querySelector('[data-sec=style]') || $('designBody'), ready: () => S.sheet('look'), keep: dress, ok: (was) => dress() !== was },
    { title: 'Move things', text: () => (wide() ? 'Drag a row up or down in this list. Dragging on the screen works too.' : 'Drag a row by its dots, up or down.'), at: () => $('layerList').querySelector('li'), ready: () => S.sheet('rows'), keep: order, ok: (was) => { const now = order(); return sameSet(was, now) && was.join('\n') !== now.join('\n'); } },
    { title: 'Undo anything', text: () => (S.canUndo() ? 'This arrow takes back your last change. Try it.' : 'This arrow takes back your last change, whatever it was.'), at: () => $('undoBtn'), ready: () => S.sheet(''), keep: () => S.canRedo(), ok: (was) => !was && S.canRedo() },
    { title: 'Put it on your TV', text: () => 'When you like it, press Install and choose your app. You can come back and change it any time.', at: () => $('nextBtn'), ready: () => S.sheet('') },
  ];
  const box = $('tour'), ring = $('tourRing'); let n = -1, was = null, done = false, timer = 0, from = null;
  function show(i, focus = true) {
    n = i; done = false; const s = STEPS[i]; s.ready(); was = s.keep ? s.keep() : null;
    S.fill(box, h('p', { class: 'tour-n' }, `${i + 1} of ${STEPS.length}`), h('h2', { id: 'tourH', tabindex: '-1' }, s.title), h('p', { id: 'tourText', 'aria-live': 'polite' }, s.text()), h('div', { class: 'btns' },
      i < STEPS.length - 1 && h('button', { type: 'button', class: 'btn btn-quiet', data: { k: 'tSkip' }, onclick: end }, 'Skip'), h('span', { class: 'push' }), i > 0 && h('button', { type: 'button', class: 'btn', data: { k: 'tBack' }, onclick: () => show(i - 1) }, 'Back'),
      h('button', { type: 'button', class: 'btn btn-primary', data: { k: 'tNext' }, onclick: () => (i < STEPS.length - 1 ? show(i + 1) : end()) }, i < STEPS.length - 1 ? 'Next' : 'Finish')));
    box.hidden = ring.hidden = false; const el = s.at(); if (el && el.closest('#layers, #designBody')) el.scrollIntoView({ block: 'nearest' }); place(); if (focus) $('tourH').focus({ preventScroll: true });
  }
  function place() {
    if (n < 0) return; const s = STEPS[n], el = s.at(), away = !!document.querySelector('dialog[open]') || S.step !== 'edit' || S.prefs.view !== 'plain'; box.hidden = away; ring.hidden = away || !el; if (away) return;
    if (!done && s.ok && s.ok(was)) { done = true; box.classList.add('did'); S.fill($('tourText'), icon('check'), h('span', null, n === STEPS.length - 1 ? 'Done.' : 'That worked. Press Next when you are ready.')); } else if (!done) box.classList.remove('did');
    const b = el ? el.getBoundingClientRect() : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }, lim = el && el.closest('#designBody, #layerList'), c = lim ? lim.getBoundingClientRect() : { top: 0, bottom: innerHeight }, top = Math.max(b.top, c.top) - 6, low = Math.min(b.bottom, c.bottom) + 6;
    Object.assign(ring.style, { left: b.left - 6 + 'px', top: top + 'px', width: b.width + 12 + 'px', height: Math.max(0, low - top) + 'px' });
    const w = box.offsetWidth, t = box.offsetHeight, gap = 16; let x, y;
    if (!wide()) { x = (innerWidth - w) / 2; y = (top + low) / 2 < innerHeight / 2 ? Math.max(low + gap, innerHeight - t - 88) : Math.max(70, Math.min(top - t - gap, innerHeight * .3)); }
    else if (b.left > innerWidth * .6 && b.height > 100) { x = b.left - w - gap - 6; y = top; } else if (b.right < innerWidth * .4) { x = b.right + gap + 6; y = top; } else { x = b.right - w; y = low + gap; }
    box.style.left = Math.max(10, Math.min(x, innerWidth - w - 10)) + 'px'; box.style.top = Math.max(10, Math.min(y, innerHeight - t - 10)) + 'px';
  }
  function end() { n = -1; clearInterval(timer); timer = 0; box.hidden = ring.hidden = true; document.body.classList.remove('touring'); S.sheet(''); met(); const f = from && from.isConnected && from.offsetParent ? from : wide() ? $('helpBtn') : dock('help'); if (f) f.focus({ preventScroll: true }); }
  S.tour = (by) => { from = by || null; talk(false); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); if (S.step !== 'edit') S.go('edit'); if (S.prefs.view !== 'plain') S.setView('plain'); met(); document.body.classList.add('touring'); scrollTo(0, 0); clearInterval(timer); timer = setInterval(place, 160); show(0); };
  addEventListener('resize', place); addEventListener('scroll', place, { passive: true, capture: true });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return; if (n >= 0) { e.stopPropagation(); end(); } else if (!$('helper').hidden && $('helper').contains(document.activeElement)) { e.stopPropagation(); talk(false); } }, true);

  // ---- The assistant ----
  const pane = $('helper'), log = $('helpLog'), ask = $('helpAsk'), prov = () => AI.PROVIDERS.find((p) => p.id === S.prefs.provider) || AI.PROVIDERS[0], keyed = () => !!S.keys[prov().id]; let busy = null, opener = null, last = null;
  const GO = {
    install: (app) => { if (app) { S.prefs.app = app; S.savePrefs(); } S.go('install'); if (!wide()) talk(false); }, templates: () => { talk(false); $('tplBtn').click(); }, add: () => { talk(false); S.openAdd({}); }, tour: () => S.tour($('helpBtn')),
    key: () => { talk(false); S.makeFrom(''); $('aiBox').open = true; $('aiKey').focus(); }, share: () => { talk(false); document.querySelector('[data-dlg=shareDlg]').click(); }, about: () => { talk(false); document.querySelector('[data-dlg=aboutDlg]').click(); },
  };
  const go = ([to, label]) => { const [k, v] = to.split(':'); return h('button', { type: 'button', class: 'btn', onclick: () => GO[k](v) }, label); };
  const line = (who, ...x) => { const e = h('div', { class: `said ${who}` }, ...x); log.append(e); log.scrollTop = log.scrollHeight; return e; };
  const chips = (l) => l.length > 0 && h('div', { class: 'chips snug' }, l.map((t) => h('button', { type: 'button', class: 'chip', onclick: () => send(t) }, t)));
  const ideas = () => [...S.wishIdeas().slice(0, 1), 'Make it cozy for a rainy night', 'Add Korean thrillers', 'How do I get this into Odin?'];
  function hello() { line('it', h('p', null, 'Tell me what to change, or ask how something works.'), h('div', { class: 'btns' }, go(['tour', 'Take the tour'])), chips(ideas())); foot(); }
  const foot = () => S.fill($('helpFoot'), keyed() ? `Freer requests go to ${prov().name} with your message and row names. Your key stays in this browser.` : ['No key needed. ', h('button', { type: 'button', class: 'linky', onclick: GO.key }, 'Connect your own AI'), ' for freer requests.']);
  function talk(on, by) { if (on === !pane.hidden) return; pane.hidden = !on; document.body.classList.toggle('helping', on); $('helpBtn').setAttribute('aria-expanded', String(on)); if (on) { opener = by || null; if (S.step === 'edit') S.sheet(''); if (!log.childElementCount) hello(); foot(); if (wide()) ask.focus(); else $('helpH').focus(); } else { if (busy) busy.abort(); if (opener && opener.isConnected) opener.focus({ preventScroll: true }); } }
  S.talk = talk;

  // Carries out typed requests as one step. The page's own small message stays away, the answer here has the Undo.
  function carry(list, safe) {
    const did = [], not = [], real = S.toast; let undo = null; S.toast = (t, a, fn) => { if (a === 'Undo') undo = fn; };
    try {
      S.together(() => { for (const t of list) {
        const w = S.wish(t), c = w && w.list && w.list[0]; if (c && safe && ['undo', 'redo', 'empty'].includes(c.do)) { not.push(t); continue; } const before = JSON.stringify(S.profile());
        if (c) S.grant(c); else { const top = /\s+(?:to|at) the (?:top|start)$/i.test(t), x = S.understand(t.replace(/^(?:add|show me|give me|i want|find|put)\s+(?:a |an |some |me )?(?:rows? (?:of|with|for) )?/i, '').replace(/\s+(?:to|at) the (?:top|bottom|start|end)$/i, '')); if (!x.s.length || (x.left || []).length || (w && w.miss && w.miss.say)) { not.push(t); continue; } S.put({ name: x.name, s: x.s }, top ? { at: 0 } : {}); did.push(`Added ${x.name}`); continue; }
        if (JSON.stringify(S.profile()) !== before) did.push(c.label.replace(/^\w+/, (x) => PAST[x] || x));
      } }, 'Changed');
    } finally { S.toast = real; }
    return { did, not, undo };
  }
  const PAST = { Move: 'Moved', Make: 'Made', Combine: 'Combined', Remove: 'Removed', Hide: 'Hid', Rename: 'Renamed', Add: 'Added', Swap: 'Swapped', Duplicate: 'Duplicated', Split: 'Split', Put: 'Put' };
  function changed(say, r, also) {
    if (last) last.remove(); last = r.did.length && r.undo ? h('button', { type: 'button', class: 'btn', onclick: (e) => { r.undo(); e.currentTarget.replaceWith(h('span', { class: 'hint' }, 'Undone')); last = null; } }, icon('undo'), 'Undo') : null;
    line('it', say && h('p', null, say), r.did.length > 0 && h('ul', { class: 'did' }, r.did.map((t) => h('li', null, icon('check'), t))), r.not.length > 0 && h('p', { class: 'hint' }, `I could not do: ${r.not.join('; ')}.`), last, also);
  }
  const names = () => S.blocks(S.profile().state).flatMap((b) => (b.kind === 'tiles' ? [b.title] : [b.rows[0].n])).map((x) => x.toLowerCase());
  async function think(text) {
    const t = H.bare(text), q = H.isQuestion(text), fact = H.answer(text), polite = /^(can|could|would|will) you\b/i.test(text.trim()); if (/^(take|start|show)( me)? (the |a )?(tour|walk ?through|tutorial)$/i.test(t)) return S.tour($('helpBtn'));
    if (q && !polite && fact) return line('it', h('p', null, fact.say), fact.go && h('div', { class: 'btns' }, go(fact.go)));
    await S.loadTags().catch(() => {});
    if (/^(undo|redo)\b/i.test(t)) { const redo = /^redo/i.test(t), ok = redo ? S.redo() : S.undo(); return line('it', h('p', null, ok ? (redo ? 'Done again.' : 'Taken back.') : 'There is nothing to take back.')); }
    const like = L.read(t); if (like && like.look) { const l = like.look; return line('it', h('p', null, `I can make it feel like ${l.name}, with Queued’s own covers. Keep your rows, or use that layout too?`), h('div', { class: 'btns' }, [['Keep my rows', () => { S.wear(null, l.wear, `The ${l.name} style`); }], ['Use its layout', () => S.arrange(l)]].map(([a, fn]) => h('button', { type: 'button', class: 'btn', onclick: (e) => { e.currentTarget.parentNode.replaceWith(h('p', { class: 'hint' }, 'Done. Undo is at the top.')); fn(); } }, a)))); }
    const m = H.mood(t), named = names().some((x) => t.toLowerCase().includes(x)); if (m && !named && (!keyed() || t.split(' ').length < 9)) {
      const theme = Y.LIST.find((x) => x.id === m.theme), covers = S.profile().state.rows.some((r) => r.g), r = carry([...m.rows.filter((x) => !names().includes(x.toLowerCase())).reverse().map((x) => `add ${x} to the top`), ...(covers ? [`use ${theme.name} on everything`] : [])]); return changed(r.did.length ? 'Here you go. Look at the screen, and undo it if it is not right.' : 'Your screen already looks like that.', r, chips(['Surprise me', 'Put the original covers back'].slice(0, r.did.length ? 2 : 1)));
    }
    const w = S.wish(t), hit = w && w.list && w.list.length; if (hit || (!q && !keyed())) {
      const parts = hit ? [t] : H.cut(t), r = carry(parts); if (r.did.length) return changed('', r, w && w.list && w.list.length > 1 && h('p', { class: 'hint' }, `I took the closest match. Say it more exactly if you meant “${w.list[1].label}”.`)); if (hit) return line('it', h('p', null, 'It is already like that.'));
    }
    if (keyed()) return wonder(text);
    if (fact) return line('it', h('p', null, fact.say), fact.go && h('div', { class: 'btns' }, go(fact.go)));
    line('it', h('p', null, q && !polite ? 'I do not have an answer to that one. I know about these:' : w && w.miss ? w.miss.say : 'I did not understand that one. Try it a little shorter, or one of these:'), chips(q && !polite ? ['How do I install this?', 'How do I use my own photo?', 'What is a cover?'] : w && w.miss && w.miss.close.length ? w.miss.close.slice(0, 3) : ideas().slice(0, 3)), h('p', { class: 'hint' }, 'With your own AI key I understand freer requests.'), h('div', { class: 'btns' }, go(['key', 'Connect an AI'])));
  }
  async function wonder(text) {
    const p = prov(), mine = busy = new AbortController(), dots = line('it wait', h('p', null, `Asking ${p.name}`));
    try {
      const out = H.read(await AI.complete({ provider: p.id, key: S.keys[p.id], model: S.prefs.models[p.id] || p.defaultModel, signal: mine.signal, prompt: H.prompt(text, { styles: Y.LIST.map((t) => t.name), colours: Y.COLOURS.map((c) => c.name), rows: S.blocks(S.profile().state).map((b) => ({ name: b.kind === 'tiles' ? b.title : b.rows[0].n, covers: b.kind === 'tiles' ? b.rows.map((r) => r.n) : null, hidden: b.rows.every((r) => r.o) })) }) }));
      dots.remove(); if (!out) return line('it', h('p', null, `${p.name} sent an answer I could not read. Try again.`)); if (!out.do.length) return line('it', h('p', null, out.say || 'I have no answer to that.')); changed(out.say, carry(out.do, true));
    } catch (e) { dots.remove(); if (!mine.signal.aborted) line('it', h('p', null, e.message || 'That did not work. Try again.')); } finally { if (busy === mine) busy = null; }
  }
  async function send(text) { text = text.trim().slice(0, 600); if (!text || busy) return; ask.value = ''; foot(); line('me', h('p', null, text)); if (S.step !== 'edit' && !H.isQuestion(text)) S.go('edit'); try { await think(text); } catch { line('it', h('p', null, 'That did not work. Try again.')); } log.scrollTop = log.scrollHeight; }
  $('helpForm').addEventListener('submit', (e) => { e.preventDefault(); send(ask.value); });
  $('helpBtn').addEventListener('click', () => talk(pane.hidden, $('helpBtn'))); $('helpX').addEventListener('click', () => talk(false)); $('helpMenu').addEventListener('click', () => { $('moreMenu').hidden = true; talk(true, $('moreBtn')); });
  $('helloTour').addEventListener('click', () => S.tour());
})();
