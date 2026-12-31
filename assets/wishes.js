/* Changes asked for in words: "move anime to the top", "combine Netflix and Hulu", "make genres wide", "darker covers".
 * Reads the words against what is on the screen. No AI, no network, and nothing is changed here: studio-wishes.js carries it out.
 * Classic script (window.QueuedWishes) and Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QueuedWishes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const plain = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/\+/g, ' plus ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const bare = (s) => plain(s).replace(/\b(the|my|a|an|all|this|that|row|rows|cover|covers|tile|tiles|section|heading|group|called|named|please)\b/g, ' ').replace(/ +/g, ' ').trim();
  const stem = (w) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/s$/, '') : w);
  function off(a, b) { // letters that differ
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(row[j] + 1, n[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = n; }
    if (a.length === b.length && row[b.length] === 2) for (let i = 0; i < a.length - 1; i++) if (a[i] !== b[i]) return a[i] === b[i + 1] && a[i + 1] === b[i] ? 1 : 2; // two letters swapped
    return row[b.length];
  }
  // How well a name fits what was typed: 0 not at all, 5 exactly.
  function fit(name, typed) {
    const a = bare(name) || plain(name), b = bare(typed); if (!b) return 0; if (a === b) return 5;
    const x = a.split(' ').map(stem), y = b.split(' ').map(stem); if (x.join(' ') === y.join(' ')) return 4.5;
    if (y.every((w) => x.includes(w))) return 3 + y.length / x.length / 2; if (x.length > 1 && b.length > 2 && a.startsWith(b)) return 3;
    const max = b.length > 7 ? 2 : b.length > 3 ? 1 : 0; if (max && off(a, b) <= max) return 2.5; return y.length === 1 && max && x.some((w) => w.length > 3 && off(w, y[0]) <= 1) ? 2 : 0;
  }
  // things: { key, name, kind: 'row' | 'cover' | 'head', in, hidden }. The best ones, those of a wanted kind first.
  function find(typed, things, kinds) {
    const l = things.filter((t) => !kinds || kinds.includes(t.kind)).map((t) => ({ t, n: fit(t.name, typed) })).filter((x) => x.n), top = Math.max(0, ...l.map((x) => x.n)), best = l.filter((x) => x.n > top - .3).map((x) => x.t);
    const says = /\brow\b/i.test(typed) ? 'row' : /\bcover\b/i.test(typed) ? 'cover' : /\b(heading|section|group)\b/i.test(typed) ? 'head' : '', named = says ? best.filter((t) => t.kind === says) : []; return (named.length ? named : best).slice(0, 4);
  }
  const near = (typed, things) => { const b = bare(typed), pairs = (s) => new Set([...Array(Math.max(0, s.length - 1)).keys()].map((i) => s.slice(i, i + 2))), x = pairs(b); const seen = new Set(); return things.filter((t) => t.name && !seen.has(t.name) && seen.add(t.name)).map((t) => { const y = pairs(bare(t.name)); let n = 0; x.forEach((p) => { if (y.has(p)) n++; }); return [2 * n / (x.size + y.size || 1), t]; }).filter((p) => p[0] > .28).sort((p, q) => q[0] - p[0]).slice(0, 3).map((p) => p[1]); };

  const SHAPE = { wide: 'wide', wider: 'wide', landscape: 'wide', horizontal: 'wide', poster: 'poster', posters: 'poster', tall: 'poster', taller: 'poster', portrait: 'poster', vertical: 'poster', square: 'square', squares: 'square' };
  const SAY = { wide: 'wide', poster: 'tall posters', square: 'square' };
  const MOODS = { dark: ['blackout', 'neon', 'silver'], darker: ['blackout', 'neon', 'silver'], black: ['blackout', 'mono'], bright: ['daylight', 'pastel', 'poster'], brighter: ['daylight', 'pastel', 'poster'], light: ['daylight', 'pastel'], lighter: ['daylight', 'pastel'], soft: ['pastel', 'glass'], softer: ['pastel', 'glass'], colorful: ['gradient', 'poster', 'neon'], colourful: ['gradient', 'poster', 'neon'], bold: ['poster', 'mono'], bolder: ['poster', 'mono'], simple: ['blackout', 'pastel'], simpler: ['blackout', 'pastel'], minimal: ['blackout', 'mono'], clean: ['blackout', 'pastel'], cleaner: ['blackout', 'pastel'], calm: ['pastel', 'glass'], calmer: ['pastel', 'glass'], retro: ['tickets', 'twoinks', 'neon'], vintage: ['silver', 'tickets'], fancy: ['gala', 'silver'], fancier: ['gala', 'silver'], elegant: ['gala', 'silver'], classy: ['gala', 'silver'], warm: ['cinema', 'daylight'], warmer: ['cinema', 'daylight'], cool: ['glass', 'neon'], cooler: ['glass', 'neon'], modern: ['gradient', 'glass'] };
  const ALL = /^(everything|every ?thing|it|them|all|all of (it|them)|(all )?(of )?(the |my |every )?(covers?|tiles|rows?|screen|home ?screen|headings)|(the |my )?whole (screen|thing))$/i;
  const VERBS = 'move|put|drag|bring|send|combine|merge|mix|join|split|separate|remove|delete|get rid of|take out|take away|take off|hide|switch off|turn off|switch on|turn on|unhide|rename|call|make|turn|change|set|swap|switch|duplicate|copy|add|undo|redo|give|use';

  const MILD = /^(hide|call|name|copy|duplicate|drop|take|turn|switch|swap|split|separate|join|mix|blend|bring|send|drag|put|remove|delete|show)\b/i;

  /* text, { things, themes: [{ id, name }], colours: [{ name, hex }], known(words) -> { name, s } | null }
   * -> null: this asks for a row, not a change.
   * -> { list: [{ label, do, ... }], miss }: what can be done, best first. miss: { say, close: [text to try] } when something was not understood. */
  function read(text, ctx) {
    const s = String(text).trim().replace(/^((?!rename|call).*?)[.!?]+$/i, '$1').replace(/\s+/g, ' ').replace(/^(please|can you|could you|can we|i want to|i want you to|id like to|i'd like to|lets|let's|just|now)\s+/i, '').replace(/\s+please$/i, '');
    if (!s) return null;
    const cut = s.split(new RegExp(`\\s*(?:,|;|\\bthen\\b|\\band\\b)(?:\\s*(?:and|then))*\\s+(?=(?:${VERBS})\\b)`, 'i')).filter(Boolean);
    if (cut.length > 1) { // several at once: all of them or none, so nothing is half done
      const parts = cut.map((x) => one(x, ctx)); if (parts[0] || parts.some((p) => p && p.list.length)) { const bad = parts.findIndex((p) => !p || !p.list.length); if (bad < 0) { const l = parts.map((p) => p.list[0]); return { list: [{ label: l.map((x, i) => (i ? x.label[0].toLowerCase() + x.label.slice(1) : x.label)).join(', then '), do: 'all', steps: l }] }; } return { list: [], miss: (parts[bad] || {}).miss || { say: `Queued did not understand “${cut[bad]}”.`, close: [] } }; }
    }
    const out = one(s, ctx); return out && !out.list.length && out.miss && !out.miss.close.length && MILD.test(s) ? null : out; // "Call of Duty" and "Drop dead gorgeous" are titles
  }
  function one(s, ctx) {
    const T = ctx.things, on = T.filter((t) => !t.hidden), where = (t) => (t.kind === 'cover' ? `${t.name} in ${t.in}` : t.name); let m;
    const missing = (typed, again) => { const c = near(typed, T); return { say: `There is no “${typed.trim()}” on your screen.`, close: again ? c.map((t) => again(t.name)) : [] }; };
    const each = (typed, kinds, make, again, pool = T) => { const l = find(typed, pool, kinds).map(make).filter(Boolean); return l.length ? { list: l } : { list: [], miss: missing(typed, again) }; };
    const add = (typed, spot, tail) => { const x = ctx.known(bare(typed) ? typed.replace(/^(a |an |the |my |some )/i, '').replace(/ rows?$/i, '') : ''); return x ? [{ label: `Add ${x.name} ${tail}`, do: 'add', item: x, ...spot }] : []; };

    if (/^(?:(?:empty|clear|remove|delete|erase|wipe|get rid of|reset) (?:everything|all|it all|all (?:the |my )?rows|(?:the |my )?(?:whole |home )*screen)|start (?:over|again|from scratch|from nothing|empty)|empty|clear)$/i.test(s)) return { list: [{ label: 'Empty everything', do: 'empty' }] };
    if (/^(undo|go back|undo that|undo it)$/i.test(s)) return { list: [{ label: 'Undo the last change', do: 'undo' }] };
    if (/^(redo|redo that|redo it)$/i.test(s)) return { list: [{ label: 'Redo', do: 'redo' }] };
    if (/^surprise me$/i.test(s)) return { list: [{ label: 'Surprise me with a style', do: 'surprise' }] };

    // Two things into one
    if ((m = /^(?:combine|merge|mix|join|blend)\s+(.+)$/i.exec(s))) {
      const ways = []; m[1].replace(/\s+(?:and|with|into|plus|\+|&)\s+/gi, (w, i) => { ways.push([m[1].slice(0, i), m[1].slice(i + w.length)]); return w; }); // names can hold "and" themselves, so every place to cut is tried
      let best = null; for (const [a, b] of ways) { const x = find(a, on), y = find(b, on); for (const p of x) for (const q of y) { if (p.key === q.key) continue; const n = fit(p.name, a) + fit(q.name, b) + (p.kind === q.kind ? 1 : 0) + (p.kind === 'cover' && p.in === q.in ? .5 : 0) - (p.kind === 'head' && q.kind !== 'head' ? 9 : 0); if (!best || n > best.n) best = { n, p, q }; } }
      if (best && best.n > 0) { const { p, q } = best; return { list: [{ label: q.kind === 'head' && p.kind === 'head' ? `Put the covers of ${q.name} into ${p.name}` : q.kind === 'head' ? `Put ${p.name} into ${q.name}` : `Combine ${p.name} and ${q.name}`, do: 'combine', key: q.kind === 'head' && p.kind !== 'head' ? q.key : p.key, from: q.kind === 'head' && p.kind !== 'head' ? p.key : q.key }] }; }
      if (!ways.length) return { list: [], miss: { say: 'Name two things to combine.', close: on.length > 1 ? [`combine ${on[0].name} and ${on[1].name}`] : [] } };
      for (const [a, b] of ways) for (const [p, q] of [[a, b], [b, a]]) { const t = find(p, on, ['row', 'cover'])[0], x = t && !find(q, on).length && ctx.known(q); if (x) return { list: [{ label: `Combine ${t.name} with ${x.name}`, do: 'combine', key: t.key, item: x }] }; }
      const [a, b] = ways[0], lost = find(a, on).length ? b : a, kept = lost === a ? b : a; return { list: [], miss: missing(lost, (n) => (lost === a ? `combine ${n} and ${kept}` : `combine ${kept} and ${n}`)) };
    }
    if ((m = /^(?:split|separate|uncombine|unmerge)\s+(?:up\s+)?(.+)$/i.exec(s))) { const l = T.filter((t) => t.split); const hit = find(m[1], l); if (hit.length) return { list: hit.map((t) => ({ label: `Split ${where(t)}`, do: 'split', key: t.key })) }; const is = find(m[1], T); return is.length ? { list: [], miss: { say: `${is[0].name} is not combined from other rows.`, close: l.slice(0, 3).map((t) => `split ${t.name}`) } } : { list: [], miss: missing(m[1], null) }; }
    if ((m = /^(?:swap|switch)\s+(.+?)\s+(?:and|with)\s+(.+)$/i.exec(s))) { const x = find(m[1], on), y = find(m[2], on).filter((q) => x.some((p) => (p.kind === 'cover') === (q.kind === 'cover') && p.key !== q.key)); if (x.length && y.length) { const q = y[0], p = x.find((t) => (t.kind === 'cover') === (q.kind === 'cover') && t.key !== q.key); return { list: [{ label: `Swap ${p.name} and ${q.name}`, do: 'swap', key: p.key, to: q.key }] }; } return { list: [], miss: missing(x.length ? m[2] : m[1], null) }; }

    // Places
    const PLACE = /^(?:(?:up |down )?(?:to |at |on |in )?(?:the )?(?:very )?)(top|bottom|end|start|front|beginning|first|last|back)$/i;
    const move = (typed, make, again) => each(typed, null, make, again, on);
    if ((m = /^(?:move|put|drag|bring|send|place|add)\s+(.+)$/i.exec(s))) {
      const isAdd = /^add/i.test(s), v = s.split(' ')[0].toLowerCase(), rest = m[1]; let x;
      if ((x = /^(.+?)\s+((?:up |down )?(?:to |at |on |in |as )?(?:the )?(?:very )?(?:top|bottom|end|start|front|beginning|first|last|back))(?: of (?:the |my )?(?:screen|page|list|home ?screen|everything))?$/i.exec(rest)) && PLACE.test(x[2].replace(/^as /i, ''))) {
        const up = /(top|start|front|beginning|first)$/i.test(x[2]), l = isAdd ? [] : find(x[1], on); l.sort((a, b) => (a.kind === 'cover') - (b.kind === 'cover'));
        const list = l.map((t) => ({ label: t.kind === 'cover' ? `Move ${t.name} to the ${up ? 'front' : 'end'} of ${t.in}` : `Move ${t.name} to the ${up ? 'top' : 'bottom'}`, do: 'move', key: t.key, at: up ? 'first' : 'last' })); if (list.length && l[0].kind === 'cover') list.splice(1, 0, { label: `Make ${l[0].name} a row at the ${up ? 'top' : 'bottom'}`, do: 'out', key: l[0].key, at: up ? 'first' : 'last' });
        const more = list.length ? [] : add(x[1], { at: up ? 'first' : 'last' }, `at the ${up ? 'top' : 'bottom'}`); return list.length || more.length ? { list: [...list, ...more] } : { list: [], miss: missing(x[1], (n) => `${v} ${n} to the ${up ? 'top' : 'bottom'}`) };
      }
      if ((x = /^(.+?)\s+(up|down|left|right)$/i.exec(rest))) { const d = /up|left/i.test(x[2]) ? -1 : 1; return move(x[1], (t) => ({ label: `Move ${where(t)} ${t.kind === 'cover' ? (d < 0 ? 'left' : 'right') : d < 0 ? 'up' : 'down'}`, do: 'step', key: t.key, by: d }), (n) => `move ${n} ${x[2]}`); }
      if ((x = /^(.+?)\s+(above|over|before|on top of|below|under|beneath|after|behind|next to|beside|right after|right before)\s+(.+)$/i.exec(rest))) {
        const before = /above|over|before|on top/i.test(x[2]), w = before ? 'above' : 'below', a = isAdd ? [] : find(x[1], on), b = find(x[3], on); if (!b.length) return { list: [], miss: missing(x[3], (n) => `${v} ${x[1]} ${w} ${n}`) };
        const list = []; for (const p of a) for (const q of b) if (p.key !== q.key && (p.kind === 'cover') === (q.kind === 'cover')) list.push({ label: `Move ${p.name} ${q.kind === 'cover' ? (before ? 'before' : 'after') : w} ${q.name}`, do: 'beside', key: p.key, to: q.key, before });
        if (!list.length && a.length) { const p = a[0], q = b[0]; list.push(q.kind === 'cover' && p.kind === 'row' ? { label: `Put ${p.name} ${before ? 'before' : 'after'} ${q.name} in ${q.in}`, do: 'beside', key: p.key, to: q.key, before } : { label: `Make ${p.name} a row ${w} ${q.name}`, do: 'beside', key: p.key, to: q.key, before }); }
        if (!list.length) list.push(...add(x[1], { to: b[0].key, before }, `${w} ${b[0].name}`)); return list.length ? { list } : { list: [], miss: missing(x[1], (n) => `${v} ${n} ${w} ${x[3]}`) };
      }
      if ((x = /^(.+)\s+(?:into|inside|in|to|under|with)\s+(.+)$/i.exec(rest))) {
        const g = find(x[2], on, ['head']); if (g.length) { const l = isAdd ? [] : find(x[1], on, ['row', 'cover']).filter((t) => t.in !== g[0].name), list = l.map((t) => ({ label: `Move ${t.name} into ${g[0].name}`, do: 'into', key: t.key, to: g[0].key })); if (!list.length) list.push(...add(x[1], { to: g[0].key }, `to ${g[0].name}`)); return list.length ? { list } : { list: [], miss: missing(x[1], (n) => `${v} ${n} into ${g[0].name}`) }; }
        if (!isAdd) return { list: [], miss: missing(x[2], null) };
      }
      if (!isAdd && v !== 'bring' && v !== 'put') return find(rest, on).length ? { list: [], miss: { say: 'Say where it should go.', close: [`move ${find(rest, on)[0].name} to the top`, `move ${find(rest, on)[0].name} down`] } } : v === 'move' || v === 'drag' ? { list: [], miss: missing(rest, (n) => `move ${n} to the top`) } : null;
      if (isAdd) return null;
    }

    // Away and back
    if ((m = /^(?:remove|delete|get rid of|take (?:out|away|off)|trash|drop)\s+(.+)$/i.exec(s))) return each(m[1], null, (t) => ({ label: `Remove ${where(t)}`, do: 'remove', key: t.key }), (n) => `remove ${n}`);
    if ((m = /^(?:hide|switch off|turn off)\s+(.+)$/i.exec(s)) || (m = /^(?:switch|turn)\s+(.+)\s+off$/i.exec(s))) return each(m[1], null, (t) => ({ label: `Hide ${where(t)}`, do: 'hide', key: t.key }), (n) => `hide ${n}`, on);
    if ((m = /^(?:show|unhide|switch on|turn on|bring back)\s+(.+?)(?:\s+again)?$/i.exec(s)) || (m = /^(?:switch|turn)\s+(.+)\s+on$/i.exec(s))) { const l = find(m[1], T.filter((t) => t.hidden)); if (l.length) return { list: l.map((t) => ({ label: `Show ${where(t)} again`, do: 'show', key: t.key })) }; if (/^show/i.test(s)) return null; return { list: [], miss: { say: `Nothing called “${m[1]}” is hidden.`, close: [] } }; }
    if ((m = /^(?:duplicate|copy)\s+(.+)$/i.exec(s))) return each(m[1], ['row', 'cover'], (t) => ({ label: `Duplicate ${where(t)}`, do: 'copy', key: t.key }), (n) => `duplicate ${n}`);
    if ((m = /^(?:rename|change the name of|name|call)\s+(.+?)\s+(?:to|as|into)\s+(.+)$/i.exec(s)) || (m = /^(?:rename|call)\s+(.+)$/i.exec(s))) {
      const pairs = m[2] ? [[m[1], m[2]]] : m[1].split(' ').map((_, i, l) => [l.slice(0, i + 1).join(' '), l.slice(i + 1).join(' ')]).filter((p) => p[1]).reverse(), hit = pairs.find((p) => find(p[0], T).length); if (!hit) return { list: [], miss: missing(m[2] ? m[1] : m[1], null) };
      const name = hit[1].replace(/^[“"']|[”"']$/g, ''), up = name[0].toUpperCase() + name.slice(1); return { list: find(hit[0], T).map((t) => ({ label: `Rename ${where(t)} to ${up}`, do: 'rename', key: t.key, name: up })) };
    }

    // Shapes, styles and colours
    const look = (words) => { // -> [{ name, look }]
      const w = plain(words).replace(/\b(the|a|an|of|in|to|style|styled|theme|themed|look|looking|covers?|colou?rs?|coloured|colored|more|much|bit|little|very|be)\b/g, ' ').replace(/ +/g, ' ').trim(); if (!w) return [];
      if (/^(original|normal|default|as they were|plain again)$/.test(w)) return [{ name: 'The original covers', look: null }];
      const col = ctx.colours.find((c) => plain(c.name) === w || ({ yellow: 'Gold', purple: 'Plum', pink: 'Rose', violet: 'Indigo', navy: 'Indigo' })[w] === c.name), t = ctx.themes.find((x) => plain(x.name) === w || x.id === w); if (t) return [{ name: t.name, look: { theme: t.id } }]; if (col) return [{ name: col.name, colour: col.hex }];
      const two = ctx.themes.flatMap((x) => ctx.colours.filter((c) => w === `${plain(c.name)} ${plain(x.name)}` || w === `${plain(x.name)} ${plain(c.name)}`).map((c) => ({ name: `${c.name} ${x.name}`, look: { theme: x.id, colour: c.hex } }))); if (two.length) return two;
      return Object.hasOwn(MOODS, w) ? MOODS[w].map((id) => ctx.themes.find((x) => x.id === id)).filter(Boolean).map((x) => ({ name: x.name, look: { theme: x.id } })) : [];
    };
    const dress = (typed, how) => {
      if (ALL.test(typed)) return how.map((o) => ({ label: o.look === null ? 'Put the original covers back' : `${o.name} on every cover`, do: 'wear', key: '', ...o })); const l = find(typed, T, ['head', 'cover']); l.sort((a, b) => (b.kind === 'head') - (a.kind === 'head')); return l.slice(0, how.length > 1 ? 1 : 3).flatMap((t) => how.map((o) => ({ label: o.look === null ? `Original covers on ${where(t)}` : `${o.name} on ${where(t)}`, do: 'wear', key: t.key, ...o })));
    };
    const shape = (typed, sh, again) => (ALL.test(typed) ? { list: [{ label: `Make everything ${SAY[sh]}`, do: 'shape', key: '', shape: sh }] } : (() => { const l = find(typed, T, ['row', 'head']); if (l.length) return { list: l.map((t) => ({ label: `Make ${t.name} ${SAY[sh]}`, do: 'shape', key: t.key, shape: sh })) }; const c = find(typed, T, ['cover']); return c.length ? { list: [{ label: `Make every cover in ${c[0].in} ${SAY[sh]}`, do: 'shape', key: 'g:' + c[0].in, shape: sh }] } : { list: [], miss: missing(typed, again) }; })());
    if ((m = /^(?:make|turn|change|set|give|switch|use|put|i want)\s+(.+)$/i.exec(s))) {
      const rest = m[1], w = rest.split(' ');
      for (let i = w.length - 1; i > 0; i--) { // the thing, then how: "genres wide", "the genres row more colorful"
        const a = w.slice(0, i).join(' ').replace(/\s+(to|into|in|be|look|a|an|as|the)$/i, '').replace(/\s+(to|into|in|be|look|as)$/i, '').replace(/\s+(a (little|bit|lot)|much|more|very|really|way|less)$/i, '').replace(/\s+(a (little|bit|lot)|be|look)$/i, ''), b = w.slice(i).join(' ').replace(/^(to|into|in|be|look|a|an|as)\s+/i, ''), sh = SHAPE[plain(b).replace(/ (shape|shaped|cards?|covers?)$/, '')];
        if (sh) return shape(a, sh, (n) => `make ${n} ${b}`); const how = look(b); if (how.length) { const l = dress(a, how); return l.length ? { list: l } : { list: [], miss: missing(a, (n) => `make ${n} ${b}`) }; }
      }
      if ((m = /^(?:use|put|give|i want)\s+(?:me\s+)?(.+?)(?:\s+(?:on|for|to|covers? (?:on|for))\s+(.+))?$/i.exec(s))) { const how = look(m[1]); if (how.length) { const l = dress(m[2] || 'everything', how); return l.length ? { list: l } : { list: [], miss: missing(m[2], null) }; } }
      const t = /^(change|set|make)\b/i.test(s) && find(rest, T)[0]; return t && fit(t.name, rest) >= 4 ? { list: [], miss: { say: 'Say how it should change.', close: [`make ${t.name} wide`, `make ${t.name} neon`] } } : null;
    }
    if ((m = /^(.+?)\s+(covers|everywhere|on everything)$/i.exec(s))) { // "darker covers", "neon covers", "wide covers"
      const sh = SHAPE[plain(m[1])]; if (sh) return shape('everything', sh); const how = look(m[1]); if (how.length) return { list: dress('everything', how) };
    }
    if ((m = /^(\w+)\s+(.+)$/.exec(s)) && Object.hasOwn(SHAPE, m[1].toLowerCase())) { const l = find(m[2], T, ['row', 'head']).filter((t) => fit(t.name, m[2]) >= 4.5); if (l.length) return shape(m[2], SHAPE[m[1].toLowerCase()]); }
    if (/^(darker|brighter|lighter|more colou?rful)$/i.test(s)) return { list: dress('everything', look(s)) };
    return null;
  }
  return { read, find, fit };
});
