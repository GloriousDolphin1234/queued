/* Queued covers: 14 procedural cover themes, drawn as standalone SVG.
 * The same seed always draws the same picture (only the internal ids differ between calls,
 * so many covers can sit on one page). Fonts are system stacks: an SVG used as an image cannot load page fonts.
 * Classic script (window.QueuedCovers), also loads under require() in Node. toPng needs a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QueuedCovers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIZES = { poster: [600, 900], wide: [1280, 720], square: [800, 800] };
  const SANS = "'Helvetica Neue', Helvetica, Arial, 'Liberation Sans', sans-serif";
  const GEO = "Futura, 'Century Gothic', 'Avenir Next', 'Trebuchet MS', 'Helvetica Neue', Arial, sans-serif";
  const SERIF = "Didot, 'Bodoni MT', 'Playfair Display', Georgia, 'Times New Roman', serif";
  const BOOK = "'Iowan Old Style', Palatino, 'Palatino Linotype', Georgia, 'Times New Roman', serif";
  const MONO = "Menlo, Consolas, 'Courier New', 'Liberation Mono', monospace";

  // ---- Small helpers ----
  const n = (x) => Math.round(x * 10) / 10;
  const clean = (s) => Array.from(String(s == null ? '' : s)).filter((c) => !/^[\ud800-\udfff]$/.test(c)).join('')
    .replace(/[\u0000-\u001f\u007f-\u009f\ufffe\uffff]+/g, ' ').replace(/\s+/g, ' ').trim();
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isHex = (c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c || '');
  function random(seed) { // mulberry32 over an FNV hash
    let h = 2166136261;
    for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const rgb = (hex) => { const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
  const light = (hex) => { const [r, g, b] = rgb(hex); return (r * 299 + g * 587 + b * 114) / 255000; };
  const stops = (list) => list.map((c, i) => `<stop offset="${n((i / (list.length - 1)) * 100)}%" stop-color="${c}"/>`).join('');
  const rect = (x, y, w, h, attrs) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" ${attrs || ''}/>`;
  const circle = (x, y, r, attrs) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${attrs || ''}/>`;
  const dot = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`;
  const poly = (pts) => 'M' + pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L') + 'Z';
  // A smooth closed line through points (quadratic curves between midpoints).
  function blob(pts) {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m0 = mid(pts[pts.length - 1], pts[0]);
    return `M${n(m0[0])} ${n(m0[1])}` + pts.map((p, i) => { const m = mid(p, pts[(i + 1) % pts.length]); return `Q${n(p[0])} ${n(p[1])} ${n(m[0])} ${n(m[1])}`; }).join('') + 'Z';
  }

  // ---- Fitting text without measuring it (works in Node too) ----
  // Widths are close to Arial Bold, in em. `k` adjusts for the family in use.
  function charWidth(c) {
    const p = c.codePointAt(0);
    if (/^[\u0300-\u036f\u200b-\u200f\ufe00-\ufe0f]/.test(c)) return 0;
    if (p >= 0x1100 && !/^[\u1e00-\u2fff\ufb00-\ufdff]/.test(c)) return 1.02;
    if (/^[iljI.,:;'|!’‘]/.test(c)) return 0.31;
    if (/^[ftr()\-[\]/ ]/.test(c)) return 0.36;
    if (/^[mwMW@%&—…Ж-Щж-щЮю]/.test(c)) return 0.92;
    if (/^[A-Z\u00c0-\u00de\u0370-\u052f]/.test(c)) return 0.74;
    return 0.6;
  }
  const chars = (s) => (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(s)].map((x) => x.segment) : Array.from(s));
  function fit(title, o) {
    const text = o.upper ? title.toUpperCase() : title, k = o.k || 1, ls = o.ls || 0;
    const width = (s) => chars(s).reduce((a, c) => a + (o.mono ? (charWidth(c) > 1 ? 1.02 : 0.61) : charWidth(c) * k) + ls, 0);
    const units = []; // words, with ideographs breakable one by one
    for (const w of text.split(' ')) (w.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]|[^\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]+/g) || []).forEach((u, i) => units.push({ u, gap: i ? '' : ' ' }));
    const wrap = (list, max) => list.reduce((lines, x) => {
      const last = lines[lines.length - 1], next = last === undefined ? x.u : last + x.gap + x.u;
      if (last !== undefined && width(next) <= max) lines[lines.length - 1] = next; else lines.push(x.u);
      return lines;
    }, []);
    const lh = o.lh || 1.05;
    let list = units, size = o.max;
    for (; size > o.min; size *= 0.94) {
      const max = o.w / size;
      if (units.every((x) => width(x.u) <= max) && wrap(units, max).length * lh * size <= o.h) break;
    }
    size = Math.max(size, o.min);
    const max = o.w / size;
    if (units.some((x) => width(x.u) > max)) list = units.flatMap((x) => { // a word longer than a line: cut it
      if (width(x.u) <= max) return [x];
      const parts = ['']; for (const c of chars(x.u)) { if (parts[parts.length - 1] && width(parts[parts.length - 1] + c) > max) parts.push(''); parts[parts.length - 1] += c; }
      return parts.map((u, i) => ({ u, gap: i ? '' : x.gap }));
    });
    let lines = wrap(list, max);
    for (let lo = max * 0.4, hi = max, i = 0; i < 8; i++) { // even out the lines
      const m = (lo + hi) / 2, t = wrap(list, m);
      if (t.length === lines.length && t.every((l) => width(l) <= m)) { hi = m; lines = t; } else lo = m;
    }
    const room = Math.max(1, Math.floor(o.h / (lh * size) + 0.01));
    if (lines.length > room) { lines = wrap(list, max).slice(0, room); const l = chars(lines[room - 1]); while (l.length && width(l.join('') + '…') > max) l.pop(); lines[room - 1] = l.join('').trim() + '…'; }
    return { lines, size, height: lines.length * lh * size, width: Math.max(0, ...lines.map(width)) * size };
  }
  /* A title block. o: x, y (top of the box), w, h, max, min, font, weight, anchor, v:'top'|'mid'|'end', lh, ls, upper, k.
   * Returns { el(attrs, dx, dy), top, bottom, size, width, height } so themes can print it several times. */
  function block(title, o) {
    const f = fit(title, o), lh = o.lh || 1.05, anchor = o.anchor || 'start';
    const top = o.y + (o.v === 'mid' ? (o.h - f.height) / 2 : o.v === 'end' ? o.h - f.height : 0);
    const nudge = anchor === 'middle' ? ((o.ls || 0) * f.size) / 2 : 0;
    const el = (attrs, dx, dy) => (f.lines.length ? `<text font-family="${o.font || SANS}" font-weight="${o.weight || 700}" font-size="${n(f.size)}" text-anchor="${anchor}"${o.ls ? ` letter-spacing="${n(o.ls * f.size)}"` : ''} ${attrs || ''}>` +
      f.lines.map((l, i) => `<tspan x="${n(o.x + (dx || 0) + nudge)}" y="${n(top + (dy || 0) + (i + 0.5) * lh * f.size + f.size * 0.355)}">${esc(l)}</tspan>`).join('') + '</text>' : '');
    return { ...f, el, top, bottom: top + f.height };
  }

  // ---- Themes. c: { W, H, s (scale), r() random, pick(list), title, label, accent, id(name), wide } -> svg body ----
  const small = (c, o, attrs) => (c.label ? block(c.label, { max: 26 * c.s, min: 13 * c.s, h: 34 * c.s, w: c.W * 0.7, weight: 700, ...o }).el(attrs) : '');

  function holo(c) {
    const { W, H, s, r } = c, hue = r() * 360, cell = 118 * s, tint = c.accent;
    let facets = '';
    for (let y = -1; y * cell < H; y++) for (let x = -1; x * cell < W; x++) {
      const px = x * cell, py = y * cell, a = [px, py], b = [px + cell, py], d = [px, py + cell], e = [px + cell, py + cell], flip = (x + y) & 1;
      (flip ? [[a, b, d], [b, e, d]] : [[a, b, e], [a, e, d]]).forEach((t, i) => {
        const h = (hue + (t[0][0] + t[1][0]) * 0.22 / s + (t[1][1] + t[2][1]) * 0.16 / s + i * 38 + 360) % 360;
        facets += `<path d="${poly(t)}" fill="hsl(${n(h)} 95% ${n(66 + r() * 20)}%)" fill-opacity="${n(0.35 + r() * 0.55)}"/>`;
      });
    }
    const cx = W * (c.wide ? 0.77 : 0.66), cy = H * (c.wide ? 0.42 : 0.3), R = Math.min(W, H) * 0.34;
    const star = (x, y, q, o) => `<path d="M${n(x)} ${n(y - q)}Q${n(x)} ${n(y)} ${n(x + q)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y + q)}Q${n(x)} ${n(y)} ${n(x - q)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y - q)}Z" fill="#fff" fill-opacity="${o}"/>`;
    let rings = ''; for (let i = 0; i < 13; i++) rings += circle(cx, cy, R * (1 - i / 13), `stroke="hsl(${n((hue + 180 + i * 34) % 360)} 100% ${i % 2 ? 88 : 58}%)"`);
    const pad = 58 * s, t = block(c.title, { x: pad, y: H * 0.45, w: W * (c.wide ? 0.62 : 1) - pad * (c.wide ? 1 : 2), h: H * 0.55 - pad - 6 * s, max: 173 * s, min: 24 * s, weight: 900, v: 'end', lh: 0.98, ls: -0.025, k: 1.07 });
    return `<defs><linearGradient id="${c.id('g')}" x1="0" y1="0" x2="1" y2="1">${stops(tint ? [tint, '#ffffff', mix(tint, '#7af7ff', 0.6), mix(tint, '#ff9df0', 0.6), '#fff6b0', tint] : ['#8ff3ff', '#d7a8ff', '#ffb6e6', '#fff1a6', '#a8ffd2', '#9db8ff'])}</linearGradient>
<linearGradient id="${c.id('f')}" x1="0" y1="0" x2="0" y2="1"><stop offset="35%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#fff" stop-opacity=".72"/></linearGradient></defs>
${rect(0, 0, W, H, `fill="url(#${c.id('g')})"`)}<g opacity="${tint ? 0.6 : 0.85}">${facets}</g>
<g fill="none" stroke-width="${n(7 * s)}" opacity=".85">${rings}</g>${star(cx, cy, R * 0.92, 0.9)}
<path d="${poly([[W * 0.1, 0], [W * 0.32, 0], [W * 0.32 - H * 0.55, H], [W * 0.1 - H * 0.55, H]])}${poly([[W * 0.92, 0], [W * 0.98, 0], [W * 0.98 - H * 0.55, H], [W * 0.92 - H * 0.55, H]])}" fill="#fff" fill-opacity=".3"/>
${rect(0, 0, W, H, `fill="url(#${c.id('f')})"`)}${star(W * 0.14, H * 0.16, 34 * s, 1)}${star(W * 0.9, H * 0.62, 26 * s, 1)}
${rect(20 * s, 20 * s, W - 40 * s, H - 40 * s, `rx="${n(26 * s)}" fill="none" stroke="#fff" stroke-width="${n(5 * s)}"`)}
${t.el('fill="#1b1145"')}${small(c, { x: pad, y: t.top - 44 * s }, 'fill="#1b1145"')}`;
  }

  function neon(c) {
    const { W, H, s, r } = c, pair = c.pick([['#ff2e88', '#19e3ff'], ['#ff5b3a', '#7b5cff'], ['#b14bff', '#2dffc0'], ['#ff3355', '#ffc53a']]), hot = c.accent || pair[0], cool = pair[1], road = H * 0.8;
    const city = (min, max, fill, lit) => {
      let o = '', x = -20 * s;
      while (x < W) {
        const w = (46 + r() * 70) * s, h = H * (min + r() * (max - min)), y = road - h;
        o += rect(x, y, w + 1, h, `fill="${fill}"`);
        if (r() > 0.6) o += rect(x + w * 0.45, y - 38 * s, 4 * s, 38 * s, `fill="${fill}"`);
        for (let wy = y + 16 * s; lit && wy < road - 22 * s; wy += 24 * s) for (let wx = x + 11 * s; wx < x + w - 14 * s; wx += 19 * s) if (r() > 0.74) o += rect(wx, wy, 9 * s, 13 * s, `fill="${r() > 0.35 ? '#ffd58a' : cool}" opacity="${n(0.25 + r() * 0.6)}"`);
        x += w;
      }
      return o;
    };
    let rain = ''; for (let i = 0; i < 90; i++) { const x = r() * W * 1.2, y = r() * H, l = (24 + r() * 60) * s; rain += `M${n(x)} ${n(y)}l${n(-l * 0.26)} ${n(l)}`; }
    let wet = ''; for (let i = 0; i < 46; i++) { const y = road + 6 * s + r() * (H - road), w = (30 + r() * 130) * s; wet += rect(r() * W - w / 2, y, w, (2 + r() * 4) * s, `fill="${r() > 0.45 ? hot : cool}" opacity="${n(0.12 + r() * 0.4)}"`); }
    const boxW = W * (c.wide ? 0.74 : 0.8), boxH = H * (c.wide ? 0.44 : 0.38), bx = (W - boxW) / 2, by = H * (c.wide ? 0.17 : 0.2), q = n(24 * s);
    const t = block(c.title, { x: W / 2, y: by + 22 * s, w: boxW - 60 * s, h: boxH - 44 * s, max: 159 * s, min: 22 * s, anchor: 'middle', v: 'mid', font: GEO, weight: 500, k: 1.02, lh: 1.04 });
    const fy = t.top - 32 * s, fh = t.height + 64 * s;
    const tube = `M${n(bx + 60 * s)} ${n(fy)}H${n(bx + boxW - q)}q${q} 0 ${q} ${q}V${n(fy + fh - 60 * s)}M${n(bx + boxW - 60 * s)} ${n(fy + fh)}H${n(bx + q)}q${-q} 0 ${-q} ${-q}V${n(fy + 60 * s)}`;
    return `<defs><linearGradient id="${c.id('k')}" x1="0" y1="0" x2="0" y2="1">${stops(['#04050d', '#0d0a24', mix(hot, '#0d0a24', 0.72)])}</linearGradient><filter id="${c.id('b')}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${n(13 * s)}"/></filter></defs>
${rect(0, 0, W, H, `fill="url(#${c.id('k')})"`)}${city(0.3, 0.62, '#120f2b', false)}${city(0.12, 0.4, '#080714', true)}${rect(0, road, W, H - road, 'fill="#05050d"')}${wet}
<path d="M${n(W * 0.3)} 0V${n(fy)}M${n(W * 0.7)} 0V${n(fy)}" stroke="#2a2550" stroke-width="${n(4 * s)}"/>${rect(bx, fy, boxW, fh, `rx="${q}" fill="#05050d" opacity=".78"`)}
<g filter="url(#${c.id('b')})"><path d="${tube}" fill="none" stroke="${cool}" stroke-width="${n(9 * s)}" stroke-linecap="round"/>${t.el(`fill="${hot}" stroke="${hot}" stroke-width="${n(t.size * 0.07)}" stroke-linejoin="round"`)}</g>
<path d="${tube}" fill="none" stroke="${cool}" stroke-width="${n(8 * s)}" stroke-linecap="round"/><path d="${tube}" fill="none" stroke="${mix(cool, '#ffffff', 0.8)}" stroke-width="${n(3 * s)}" stroke-linecap="round"/>
${t.el(`fill="${mix(hot, '#ffffff', 0.88)}" stroke="${hot}" stroke-width="${n(t.size * 0.07)}" stroke-linejoin="round" paint-order="stroke"`)}<path d="${rain}" stroke="#b9c8ff" stroke-width="${n(1.4 * s)}" opacity=".28"/>
${small(c, { x: W / 2, y: H - 62 * s, anchor: 'middle', font: GEO, ls: 0.14, upper: true, weight: 500 }, `fill="${mix(cool, '#ffffff', 0.5)}" stroke="#05050d" stroke-width="${n(8 * s)}" paint-order="stroke"`)}`;
  }

  function imax(c) {
    const { W, H, s, r } = c, p = c.pick([['#2b1a3d', '#c2553a', '#ffc069'], ['#06222e', '#1f7a86', '#d9f0d8'], ['#1a0d12', '#8f1f2b', '#ff9a5c'], ['#0b1438', '#41509e', '#f2c6d8']]), mid = c.accent || p[1];
    const top = H * (c.wide ? 0.125 : 0.1), bot = H * (c.wide ? 0.74 : 0.73), h = bot - top, px = W * (0.3 + r() * 0.4), R = Math.min(W * 0.46, h * 0.52), py = top + h * 0.5;
    const ridge = (y, amp) => { let d = `M0 ${n(bot)}V${n(y)}`; for (let i = 0; i < 5; i++) d += `Q${n(((i + 0.5) / 5) * W)} ${n(y + (r() - 0.65) * amp)} ${n(((i + 1) / 5) * W)} ${n(y + (r() - 0.5) * amp * 0.5)}`; return d + `V${n(bot)}Z`; };
    let stars = ''; for (let i = 0; i < 70; i++) stars += dot(r() * W, top + r() * h * 0.6, (0.6 + r() * 1.5) * s);
    const fx = W * (px > W / 2 ? 0.27 : 0.73);
    const t = block(c.title, { x: W / 2, y: bot + 22 * s, w: W * 0.86, h: H - bot - (c.label ? 82 : 44) * s, max: 100 * s, min: 18 * s, anchor: 'middle', v: 'mid', weight: 300, upper: true, ls: 0.14, k: 0.96, lh: 1.16 });
    return `<defs><linearGradient id="${c.id('k')}" x1="0" y1="0" x2="0" y2="1">${stops([p[0], mix(p[0], mid, 0.6), mid, p[2]])}</linearGradient><linearGradient id="${c.id('p')}" x1="0" y1="0" x2=".9" y2="1">${stops([mix(p[2], '#ffffff', 0.45), mix(p[2], mid, 0.35), mix(mid, p[0], 0.75)])}</linearGradient><clipPath id="${c.id('c')}">${rect(0, top, W, h)}</clipPath></defs>
${rect(0, 0, W, H, 'fill="#000"')}<g clip-path="url(#${c.id('c')})">${rect(0, top, W, h, `fill="url(#${c.id('k')})"`)}<path d="${stars}" fill="#fff" opacity=".7"/>
${circle(px, py, R, `fill="url(#${c.id('p')})"`)}<ellipse cx="${n(px)}" cy="${n(py)}" rx="${n(R * 1.62)}" ry="${n(R * 0.2)}" fill="none" stroke="${mix(p[2], '#ffffff', 0.5)}" stroke-width="${n(3 * s)}" opacity=".75" transform="rotate(-14 ${n(px)} ${n(py)})"/>
<path d="${ridge(bot - h * 0.22, h * 0.16)}" fill="${mix(mid, p[0], 0.45)}"/><path d="${ridge(bot - h * 0.14, h * 0.12)}" fill="${mix(mid, p[0], 0.78)}"/><path d="M0 ${n(bot)}V${n(bot - h * 0.06)}Q${n(fx)} ${n(bot - h * 0.12)} ${n(W)} ${n(bot - h * 0.05)}V${n(bot)}Z" fill="${mix(p[0], '#000000', 0.5)}"/>
<g fill="#0a070c" transform="translate(${n(fx)} ${n(bot - h * 0.08)}) scale(${n(1.5 * s)})"><circle cx="0" cy="-38" r="7"/><path d="M-8 -30h16l3 18h-5l-1 14h-4l-1 -12l-1 12h-4l-1 -14h-5z"/></g></g>
<path d="M${n(24 * s)} ${n(top - 14 * s)}v${n(-18 * s)}h${n(18 * s)}M${n(W - 24 * s)} ${n(top - 14 * s)}v${n(-18 * s)}h${n(-18 * s)}" fill="none" stroke="#fff" stroke-width="${n(2 * s)}" opacity=".55"/>
${block('70 MM   1.43 : 1', { x: W / 2, y: top - 40 * s, w: W * 0.6, h: 28 * s, max: 15 * s, min: 9 * s, anchor: 'middle', v: 'mid', weight: 400, ls: 0.3 }).el('fill="#fff" opacity=".6"')}
${t.el('fill="#f7f3ea"')}${small(c, { x: W / 2, y: H - 52 * s, anchor: 'middle', max: 19 * s, upper: true, ls: 0.24, weight: 500, w: W * 0.84 }, `fill="${mix(p[2], '#ffffff', 0.2)}"`)}`;
  }

  function swiss(c) {
    const { W, H, s, r } = c, p = c.pick([['#e5231b', '#ffffff'], ['#f1ede4', '#e5231b'], ['#ffc800', '#111111'], ['#1546c0', '#ffffff'], ['#f1ede4', '#0b7a4b']]), bg = c.accent || p[0], ink = light(bg) > 0.52 ? '#111111' : '#ffffff';
    const shape = c.accent ? ink : p[1], m = 44 * s, kind = Math.floor(r() * 4);
    const ax = c.wide ? W * 0.46 : 0, ay = c.wide ? 0 : H * 0.44, aw = W - ax, ah = H - ay; let art = '';
    if (kind === 0) { const R = Math.min(aw, ah) * 0.98; for (let i = 0; i < 7; i++) art += circle(ax + aw, ay + ah, R * (1 - i / 7) - R / 28, `fill="none" stroke="${shape}" stroke-width="${n(R / 14)}"`); }
    if (kind === 1) { for (let i = 0; i < 9; i++) art += rect(ax - aw * 0.7, ay + ah * 0.02 + i * ah * 0.17, aw * 2.4, ah * (0.012 + i * 0.0155), `fill="${shape}"`); art = `<g transform="rotate(-38 ${n(ax + aw / 2)} ${n(ay + ah / 2)})">${art}</g>`; }
    if (kind === 2) { const g = Math.min(aw, ah * 1.2) / 6, rowsN = Math.ceil(ah / g); for (let y = 0; y < rowsN; y++) for (let x = 0; x * g < aw - 1; x++) art += circle(ax + (x + 0.5) * g, ay + ah - (y + 0.5) * g, g * 0.48 * Math.min(1, 0.12 + ((x + 1) / 6) * (1 - y / rowsN) * 1.3), `fill="${shape}"`); }
    if (kind === 3) { const R = Math.min(aw * 0.45, ah * 0.46), x = ax + aw - R - m * 0.6, y = ay + ah / 2; art = circle(x, y, R, `fill="${shape}"`) + `<path d="M${n(x)} ${n(y)}h${n(R)}a${n(R)} ${n(R)} 0 0 1 ${n(-R)} ${n(R)}z" fill="${bg}"/>` + rect(x, y, R * 0.94, R * 0.94, `fill="${ink}"`); }
    const tw = c.wide ? W * 0.46 - m : W - m * 2;
    const t = block(c.title, { x: m, y: m + 24 * s, w: tw, h: c.wide ? H - m * 2 - 90 * s : H * 0.4 - m - (c.label ? 40 * s : 0), max: 165 * s, min: 22 * s, weight: 700, lh: 0.96, ls: -0.045, k: 1.02 });
    const l = c.label && block(c.label, { x: m, y: c.wide ? H - m - 34 * s : t.bottom + 12 * s, w: tw, h: 34 * s, max: 25 * s, min: 13 * s, weight: 400 });
    return `<defs><clipPath id="${c.id('c')}">${rect(ax, ay, aw, ah)}</clipPath></defs>${rect(0, 0, W, H, `fill="${bg}"`)}<g clip-path="url(#${c.id('c')})">${art}</g>${rect(m, m, 74 * s, 8 * s, `fill="${ink}"`)}${t.el(`fill="${ink}"`)}${l ? l.el(`fill="${ink}"`) : ''}`;
  }

  function anime(c) {
    const { W, H, s, r } = c, p = c.pick([['#ffd21f', '#ff4f81', '#3aa7ff'], ['#ff7a3d', '#6b4dff', '#38c6f4'], ['#ff5fa2', '#20b8a6', '#5b8cff'], ['#7ee04b', '#ff4b4b', '#4aa3ff']]), pop = c.accent || p[0], g = 12 * s, G = g / 2, INK = '#140a1e';
    // three slanted panels: sky, eyes, title
    const P = c.wide
      ? [[[g, g], [W * 0.36 - G, g], [W * 0.31 - G, H * 0.55 - G], [g, H * 0.47 - G]], [[g, H * 0.47 + G], [W * 0.31 - G, H * 0.55 + G], [W * 0.27 - G, H - g], [g, H - g]], [[W * 0.36 + G, g], [W - g, g], [W - g, H - g], [W * 0.27 + G, H - g]]]
      : [[[g, g], [W - g, g], [W - g, H * 0.24 - G], [g, H * 0.31 - G]], [[g, H * 0.31 + G], [W - g, H * 0.24 + G], [W - g, H * 0.42 - G], [g, H * 0.47 - G]], [[g, H * 0.47 + G], [W - g, H * 0.42 + G], [W - g, H - g], [g, H - g]]];
    const box = (q) => { const x = q.map((a) => a[0]), y = q.map((a) => a[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
    const A = box(P[0]), B = box(P[1]), C = box(P[2]), cw = C[2] - C[0], ch = C[3] - C[1], cx = (C[0] + C[2]) / 2 + (c.wide ? 16 * s : 0), cy = (C[1] + C[3]) / 2;
    const far = Math.hypot(W, H), hole = Math.min(cw, ch); let rays = '';
    for (let a = 0; a < Math.PI * 2; a += 0.05 + r() * 0.1) { const q = hole * (0.44 + r() * 0.26), w = 0.006 + r() * 0.018; rays += poly([[cx + Math.cos(a) * q * 1.25, cy + Math.sin(a) * q], [cx + Math.cos(a - w) * far, cy + Math.sin(a - w) * far], [cx + Math.cos(a + w) * far, cy + Math.sin(a + w) * far]]); }
    const aW = A[2] - A[0], aH = A[3] - A[1]; let cloud = ''; for (let i = 0; i < 13; i++) { const u = i / 12; cloud += circle(A[0] + u * aW, A[3] - aH * (0.1 + 0.22 * Math.sin(u * 5 + r() * 2) ** 2), aH * (0.16 + r() * 0.12)); }
    let petals = ''; for (let i = 0; i < 16; i++) petals += `<path d="M0 0q9 -13 0 -24q-9 11 0 24z" transform="translate(${n(A[0] + r() * aW)} ${n(A[1] + r() * aH)}) rotate(${n(r() * 360)}) scale(${n((0.8 + r() * 0.7) * s)})"/>`;
    const iris = p[1], eye = (x, y, q, f) => `<g transform="translate(${n(x)} ${n(y)}) scale(${(q * f).toFixed(3)} ${q.toFixed(3)})"><path d="M-62 6Q-40 -42 6 -42Q50 -40 62 2Q40 40 0 42Q-44 40 -62 6Z" fill="#fff"/><ellipse cx="4" cy="0" rx="29" ry="39" fill="${mix(iris, '#000000', 0.55)}"/><ellipse cx="4" cy="8" rx="24" ry="29" fill="${iris}"/><ellipse cx="4" cy="20" rx="17" ry="14" fill="${mix(iris, '#ffffff', 0.5)}"/><ellipse cx="4" cy="-3" rx="11" ry="16" fill="${INK}"/><circle cx="${4 - 12 * f}" cy="-17" r="10" fill="#fff"/><circle cx="${4 + 12 * f}" cy="15" r="5" fill="#fff"/><path d="M-74 10Q-46 -50 8 -51Q58 -48 70 -4L80 -16L66 6Q46 -34 6 -37Q-38 -37 -62 9Z" fill="${INK}"/><path d="M-60 -62Q-10 -86 58 -66" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M-34 47Q0 56 36 45" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/></g>`;
    const bw = B[2] - B[0], bh = B[3] - B[1], eq = Math.min(bh / 190, bw / 350), ey = (B[1] + B[3]) / 2 + 12 * eq, ex = B[0] + bw * (c.wide ? 0.46 : 0.5);
    const t = block(c.title, { x: cx, y: C[1] + (c.wide ? 60 : 84) * s, w: cw * (c.wide ? 0.78 : 0.82), h: ch - (c.wide ? 130 : 150) * s, max: 178 * s, min: 22 * s, anchor: 'middle', v: 'mid', weight: 900, lh: 1.02, ls: 0.01, upper: true, k: 1.04 });
    const clip = P.map((q, i) => `<clipPath id="${c.id('c' + i)}"><path d="${poly(q)}"/></clipPath>`).join('');
    const l = c.label && block(c.label, { x: C[2] - 34 * s, y: C[3] - 54 * s, w: cw * 0.6, h: 34 * s, max: 23 * s, min: 12 * s, weight: 900, anchor: 'end', v: 'mid' });
    return `<defs>${clip}<linearGradient id="${c.id('k')}" x1="0" y1="0" x2="0" y2="1">${stops([p[2], mix(p[2], '#ffffff', 0.75)])}</linearGradient><pattern id="${c.id('d')}" width="${n(12 * s)}" height="${n(12 * s)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">${circle(6 * s, 6 * s, 2.9 * s, `fill="${INK}"`)}</pattern></defs>
${rect(0, 0, W, H, 'fill="#fff"')}<g clip-path="url(#${c.id('c0')})">${rect(A[0], A[1], aW, aH, `fill="url(#${c.id('k')})"`)}${circle(A[0] + aW * 0.78, A[1] + aH * 0.34, 40 * s, 'fill="#fffbe0"')}<g fill="#fff">${cloud}</g><g fill="#ff8fb8">${petals}</g></g>
<g clip-path="url(#${c.id('c1')})">${rect(B[0], B[1], bw, bh, 'fill="#ffe3d1"')}${rect(B[0], B[1], bw, bh, `fill="url(#${c.id('d')})" opacity=".16"`)}${eye(ex - 88 * eq, ey, eq, -1)}${eye(ex + 88 * eq, ey, eq, 1)}</g>
<g clip-path="url(#${c.id('c2')})">${rect(C[0], C[1], cw, ch, `fill="${pop}"`)}<path d="${rays}" fill="${INK}"/>${rect(C[0], C[3] - 90 * s, cw, 90 * s, `fill="url(#${c.id('d')})" opacity=".3"`)}</g>
<path d="${P.map(poly).join('')}" fill="none" stroke="${INK}" stroke-width="${n(5 * s)}" stroke-linejoin="round"/>
<g transform="rotate(-4 ${n(cx)} ${n(cy)})">${t.el(`fill="${INK}" stroke="${INK}" stroke-width="${n(t.size * 0.26)}" stroke-linejoin="round"`, t.size * 0.03, t.size * 0.05)}${t.el('fill="#fff"')}</g>
${l ? rect(C[2] - 48 * s - l.width, C[3] - 58 * s, l.width + 28 * s, 42 * s, `fill="#fff" stroke="${INK}" stroke-width="${n(4 * s)}"`) + l.el(`fill="${INK}"`) : ''}`;
  }

  function velvet(c) {
    const { W, H, s, r } = c, base = c.accent || c.pick(['#a3122b', '#7a1140', '#14513f', '#3a1d78', '#8a2a12']), dark = mix(base, '#000000', 0.78), hi = mix(base, '#ffb9a0', 0.22);
    let folds = '', x = -10 * s; while (x < W) { const w = (34 + r() * 46) * s; folds += rect(x, 0, w + 1, H, `fill="url(#${c.id('f')})"`); x += w; }
    const vh = H * (c.wide ? 0.2 : 0.15), k = c.wide ? 6 : 4, sw = W / k; let val = '', fringe = '';
    for (let i = 0; i < k; i++) {
      const a = i * sw; val += `<path d="M${n(a)} 0H${n(a + sw)}V${n(vh * 0.55)}Q${n(a + sw / 2)} ${n(vh * 1.45)} ${n(a)} ${n(vh * 0.55)}Z" fill="url(#${c.id('v')})"/>`;
      for (let j = 1; j < 4; j++) val += `<path d="M${n(a)} ${n(vh * 0.14 * j)}Q${n(a + sw / 2)} ${n(vh * (0.14 * j + 0.155 * j))} ${n(a + sw)} ${n(vh * 0.14 * j)}" fill="none" stroke="${dark}" stroke-width="${n(5 * s)}" opacity=".55"/>`;
      fringe += `M${n(a)} ${n(vh * 0.55)}Q${n(a + sw / 2)} ${n(vh * 1.45)} ${n(a + sw)} ${n(vh * 0.55)}`;
    }
    const stage = H * 0.93, t = block(c.title, { x: W / 2, y: vh * 1.35, w: W * 0.8, h: stage - vh * 1.35 - (c.label ? 110 : 60) * s, max: 170 * s, min: 24 * s, anchor: 'middle', v: 'mid', font: SERIF, weight: 700, k: 1.02, lh: 1.04 });
    const cy = (t.top + t.bottom) / 2, spot = (q, o) => `<ellipse cx="${n(W / 2)}" cy="${n(cy)}" rx="${n(W * q)}" ry="${n(Math.min(H * q * 0.72, W * q))}" fill="#ffe9c0" opacity="${o}"/>`;
    return `<defs><linearGradient id="${c.id('f')}">${stops([dark, mix(base, '#000000', 0.35), hi, base, mix(base, '#000000', 0.55), dark])}</linearGradient><linearGradient id="${c.id('v')}" x1="0" y1="0" x2="0" y2="1">${stops([dark, base, hi, mix(base, '#000000', 0.4)])}</linearGradient>
<radialGradient id="${c.id('s')}" gradientUnits="userSpaceOnUse" cx="${n(W / 2)}" cy="${n(cy)}" r="${n(Math.max(W, H) * 0.62)}"><stop offset="0%" stop-color="#000" stop-opacity=".5"/><stop offset="40%" stop-color="#000" stop-opacity=".34"/><stop offset="100%" stop-color="#000" stop-opacity=".78"/></radialGradient></defs>
${rect(0, 0, W, H, `fill="${dark}"`)}${folds}${rect(0, 0, W, H, `fill="url(#${c.id('s')})"`)}${spot(0.46, 0.12)}${spot(0.43, 0.08)}
<path d="${fringe}" transform="translate(0 ${n(12 * s)})" fill="none" stroke="#000" stroke-width="${n(18 * s)}" opacity=".4"/>${val}<path d="${fringe}" fill="none" stroke="#d9a441" stroke-width="${n(18 * s)}" stroke-dasharray="${n(3 * s)} ${n(2.4 * s)}"/><path d="${fringe}" transform="translate(0 ${n(-9 * s)})" fill="none" stroke="#f6d88a" stroke-width="${n(4 * s)}"/>
${rect(0, stage, W, H - stage, 'fill="#1c0f0a"')}${rect(0, stage, W, 5 * s, 'fill="#d9a441"')}
${t.el('fill="#000" opacity=".55"', 4 * s, 6 * s)}${t.el('fill="#fff0cf"')}${small(c, { x: W / 2, y: t.bottom + 20 * s, anchor: 'middle', font: SERIF, max: 28 * s }, 'fill="#f1c766"')}`;
  }

  function film(c) {
    const { W, H, s, r } = c, p = c.pick([['#f0a13a', '#c2402b', '#2b1420'], ['#56b8b0', '#1d5f7a', '#0b1c2b'], ['#e8c15a', '#7a8a3a', '#1d2412'], ['#e58aa6', '#8a4a9c', '#1e1233']]), hue = c.accent || p[0], L = c.wide ? W : H, X = c.wide ? H : W, edge = X * 0.125, inner = X - edge * 2, gap = 16 * s;
    const at = (u, v, du, dv, a) => (c.wide ? rect(u, v, du, dv, a) : rect(v, u, dv, du, a)); // u runs along the strip, v across it
    const main = L * (c.wide ? 0.58 : 0.52), u0 = (L - main) / 2; let holes = '';
    for (let u = 10 * s; u < L; u += 46 * s) holes += at(u, edge * 0.32, 25 * s, edge * 0.42, `rx="${n(6 * s)}"`) + at(u, X - edge * 0.74, 25 * s, edge * 0.42, `rx="${n(6 * s)}"`);
    const scene = (u, du, i) => {
      const x = c.wide ? u : edge, y = c.wide ? edge : u, w = c.wide ? du : inner, h = c.wide ? inner : du, near = i ? 0.2 : 0.8, sx = c.wide ? x + w * near : x + w * (0.3 + r() * 0.4), sy = c.wide ? y + h * 0.42 : y + h * (i ? 0.22 : 0.72), hz = c.wide ? y + h * 0.7 : y + h * (i ? 0.34 : 0.88);
      let hill = `M${n(x)} ${n(y + h)}V${n(hz)}`; const k = c.wide ? 9 : 6; for (let j = 1; j <= k; j++) hill += `L${n(x + (w * j) / k)} ${n(hz - r() * inner * (j % 2 ? 0.22 : 0.06))}`;
      return `<clipPath id="${c.id('c' + i)}">${rect(x, y, w, h, `rx="${n(8 * s)}"`)}</clipPath><g clip-path="url(#${c.id('c' + i)})">${rect(x, y, w, h, `fill="url(#${c.id('g')})"`)}${circle(sx, sy, inner * 0.13, 'fill="#fff1cf"')}<path d="${hill}V${n(y + h)}Z" fill="${p[2]}"/></g>`;
    };
    const fx = c.wide ? u0 : edge, fy = c.wide ? edge : u0, fw = c.wide ? main : inner, fh = c.wide ? inner : main, R = Math.min(fw, fh) * 0.44, cx = fx + fw / 2, cy = fy + fh / 2, turn = 0.15 + r() * 0.7, a = turn * Math.PI * 2 - Math.PI / 2, far = Math.hypot(fw, fh);
    const t = block(c.title, { x: cx, y: fy + 40 * s, w: fw - 56 * s, h: fh - (c.label ? 130 : 80) * s, max: 146 * s, min: 21 * s, anchor: 'middle', v: 'mid', weight: 800, lh: 1, ls: -0.02, k: 1.03 });
    const code = (u, v, txt) => `<text font-family="${MONO}" font-size="${n(12.5 * s)}" font-weight="700" fill="${hue}" ${c.wide ? `x="${n(u)}" y="${n(v)}"` : `transform="translate(${n(X - v)} ${n(u)}) rotate(90)"`}>${txt}</text>`, num = 11 + Math.floor(r() * 20);
    return `<defs><linearGradient id="${c.id('g')}" x1="0" y1="0" x2="0" y2="1">${stops([p[1], hue, mix(hue, '#ffffff', 0.55)])}</linearGradient><clipPath id="${c.id('m')}">${rect(fx, fy, fw, fh, `rx="${n(8 * s)}"`)}</clipPath></defs>
${rect(0, 0, W, H, 'fill="#17110d"')}<g fill="${mix(hue, '#ffffff', 0.8)}">${holes}</g>${scene(u0 - gap - main, main, 0)}${scene(u0 + main + gap, main, 1)}
<g clip-path="url(#${c.id('m')})">${rect(fx, fy, fw, fh, 'fill="#efe6d2"')}<path d="M${n(cx)} ${n(cy)}V${n(cy - far)}A${n(far)} ${n(far)} 0 ${turn > 0.5 ? 1 : 0} 1 ${n(cx + Math.cos(a) * far)} ${n(cy + Math.sin(a) * far)}Z" fill="#d8cbb0"/><g fill="none" stroke="#2a211a" stroke-width="${n(3 * s)}" opacity=".5">${circle(cx, cy, R)}${circle(cx, cy, R * 0.88)}<path d="M${n(fx)} ${n(cy)}H${n(fx + fw)}M${n(cx)} ${n(fy)}V${n(fy + fh)}"/></g></g>
${t.el(`fill="#1b130e" stroke="#e6dbc3" stroke-width="${n(t.size * 0.14)}" stroke-linejoin="round" paint-order="stroke"`)}${small(c, { x: cx, y: fy + fh - 56 * s, w: fw - 60 * s, anchor: 'middle', font: MONO, mono: true, max: 21 * s }, `fill="${mix(p[1], '#000000', 0.35)}" stroke="#e6dbc3" stroke-width="${n(6 * s)}" paint-order="stroke"`)}
${code(u0 + 6 * s, edge * 0.24, `QUEUED  ${5200 + num}`)}${code(u0 + main * 0.7, edge * 0.24, `${num}A`)}${code(u0 + 6 * s, X - edge * 0.1, `${num}`)}`;
  }

  function riso(c) {
    const { W, H, s, r } = c, p = c.pick([['#ff48b0', '#0078bf', '#ffe800'], ['#ff6c2f', '#00737a', '#ffc2d4'], ['#ff7477', '#2f4a86', '#6fd39a'], ['#ff665e', '#3255a4', '#ffe800']]), a = c.accent || p[0], b = p[1], off = 5 * s, mul = 'style="mix-blend-mode:multiply"';
    const split = c.wide ? 0 : H * 0.4, ox = c.wide ? W * 0.5 : 0, aw = W - ox, ah = H - split, cx = ox + aw * (0.4 + r() * 0.2), cy = split + ah * 0.4, R = Math.min(aw, ah) * 0.37, g = 15 * s, hh = ah * 0.62;
    let half = ''; for (let y = 0; y * g < hh; y++) for (let x = 0; x * g < aw + g; x++) { const q = g * 0.62 * ((y * g) / hh) ** 0.8; if (q > 1.2 * s) half += dot(ox + x * g + (y % 2 ? g / 2 : 0), H - hh + y * g, q); }
    const range = (y, amp, k) => { let d = `M${n(ox - 20)} ${n(H + 20)}V${n(y)}`; for (let i = 0; i <= k; i++) d += `L${n(ox + (aw * (i + 0.5)) / k)} ${n(y - (i % 2 ? 0.25 : 1) * amp * (0.6 + r() * 0.5))}`; return d + `L${n(W + 20)} ${n(y)}V${n(H + 20)}Z`; };
    let speck = ''; for (let i = 0; i < 150; i++) speck += dot(r() * W, r() * H, (0.5 + r() * 1.5) * s);
    const m = 46 * s, t = block(c.title, { x: m, y: m, w: c.wide ? W * 0.5 - m : W - m * 2, h: c.wide ? H - m * 2 - 50 * s : H * 0.4 - m, max: 167 * s, min: 22 * s, font: GEO, weight: 800, lh: 0.98, ls: -0.02, k: 1.1, v: c.wide ? 'mid' : 'top' });
    const l = c.label && block(c.label, { x: c.wide ? m + 14 * s : W - m - 14 * s, anchor: c.wide ? 'start' : 'end', y: H - m - 32 * s, w: W * 0.4, h: 32 * s, max: 22 * s, min: 12 * s, weight: 800, font: GEO, k: 1.1, v: 'mid' });
    return `<defs><clipPath id="${c.id('c')}">${rect(ox, 0, aw, H)}</clipPath></defs>${rect(0, 0, W, H, 'fill="#f4eedd"')}
<g clip-path="url(#${c.id('c')})" ${mul}>${circle(cx + R * 0.55, cy - R * 0.42, R * 0.8, `fill="${p[2]}" ${mul}`)}${circle(cx, cy, R, `fill="${a}" fill-opacity=".92" ${mul}`)}<path d="${range(H - ah * 0.2, ah * 0.3, 5)}" fill="${p[2]}" ${mul}/><path d="${half}" fill="${a}" ${mul}/><path d="${range(H - ah * 0.1, ah * 0.27, 7)}" transform="translate(${n(off)} ${n(-off)})" fill="${b}" fill-opacity=".9" ${mul}/></g>
${t.el(`fill="${a}" ${mul}`, t.size * 0.05, t.size * 0.042)}${t.el(`fill="${b}" ${mul}`)}<path d="${speck}" fill="#f4eedd" opacity=".75"/>${l ? rect(c.wide ? m : W - m - 28 * s - l.width, H - m - 36 * s, l.width + 28 * s, 40 * s, 'fill="#f4eedd"') + l.el(`fill="${b}"`) : ''}`;
  }

  function blueprint(c) {
    const { W, H, s, r } = c, bg = c.accent ? mix(c.accent, '#04142e', 0.45) : c.pick(['#0f4c9a', '#13528f', '#0c4a7d', '#1c4587']), m = 26 * s, LINE = '#eaf4ff', bh = c.wide ? H : H * 0.34, bw = c.wide ? W * 0.44 : W;
    const by = c.wide ? m : H - bh, bx = c.wide ? W - bw : m, tw = c.wide ? bw - m : W - m * 2, th = c.wide ? H - m * 2 : bh - m;
    const dw = c.wide ? W - bw : W, dh = c.wide ? H : H - bh, q = Math.min(dw / 640, dh / 590), spin = r() * 60, k = c.pick([5, 6]);
    const reel = (x, y, R) => { let o = circle(x, y, R) + circle(x, y, R * 0.93) + circle(x, y, R * 0.16) + circle(x, y, 4); for (let i = 0; i < k; i++) { const a = ((spin + (i * 360) / k) * Math.PI) / 180; o += circle(x + Math.cos(a) * R * 0.56, y + Math.sin(a) * R * 0.56, R * (k === 5 ? 0.23 : 0.2)); } return o + `<path d="M${n(x - R * 1.15)} ${n(y)}h${n(R * 2.3)}M${n(x)} ${n(y - R * 1.15)}v${n(R * 2.3)}" stroke-dasharray="14 4 3 4" stroke-width="1.1" opacity=".7"/>`; };
    const note = (x, y, txt, a) => `<text x="${x}" y="${y}" fill="${LINE}" stroke="none" font-family="${MONO}" font-size="16" ${a || ''}>${txt}</text>`;
    const d1 = 280 + Math.floor(r() * 60), d2 = 140 + Math.floor(r() * 40);
    const art = `<g transform="translate(${n(dw / 2)} ${n(dh / 2 + 18 * s)}) scale(${q.toFixed(3)})" fill="none" stroke="${LINE}" stroke-width="2.6" stroke-linejoin="round">${reel(-118, -132, 96)}${reel(82, -120, 78)}<path d="M-190 -20H150V130H-190ZM-168 2H40V108H-168ZM150 18h44v76h-44M194 6h30v100h-30zM224 22l22 -8v84l-22 -8M-118 -36v16M82 -42v22M-190 130l-30 62M150 130l30 62M-120 130v26H90v-26"/><path d="M62 10h66v32h-66zM62 58h66M62 74h66M62 90h66" stroke-width="1.6"/>${circle(-64, 55, 34)}${circle(-64, 55, 20, 'stroke-width="1.6"')}<path d="M246 24L310 -8M246 88L310 120" stroke-dasharray="10 7" stroke-width="1.6"/>
<path d="M-190 226H150M-190 218v16M150 218v16M-248 -20V130M-256 -20h16M-256 130h16M-52 -200L-12 -246H50" stroke-width="1.4"/>${note(-20, 217, `${d1} mm`, 'text-anchor="middle"')}<g transform="translate(-257 55) rotate(-90)">${note(0, 0, `${d2} mm`, 'text-anchor="middle"')}</g>${note(-8, -253, 'REEL A')}</g>`;
    const row = 40 * s, t = block(c.title, { x: bx + 20 * s, y: by + row + 12 * s, w: tw - 40 * s, h: th - row * 2 - 24 * s, max: 124 * s, min: 19 * s, font: MONO, mono: true, weight: 700, upper: true, v: 'mid', lh: 1.08 });
    const cell = (x, y, txt) => `<text x="${n(x)}" y="${n(y + row * 0.64)}" font-family="${MONO}" font-size="${n(15 * s)}" fill="${LINE}">${txt}</text>`, x2 = bx + tw * 0.62;
    const grid = (id, d, w, o) => `<pattern id="${c.id(id)}" width="${n(d * s)}" height="${n(d * s)}" patternUnits="userSpaceOnUse"><path d="M0 0H${n(d * s)}M0 0V${n(d * s)}" stroke="#bfe0ff" stroke-width="${w}" opacity="${o}"/></pattern>`;
    return `<defs>${grid('g', 20, 1.4, 0.2)}${grid('h', 100, 2.6, 0.32)}</defs>${rect(0, 0, W, H, `fill="${bg}"`)}${rect(0, 0, W, H, `fill="url(#${c.id('g')})"`)}${rect(0, 0, W, H, `fill="url(#${c.id('h')})"`)}${art}
${rect(bx, by, tw, th, `fill="${bg}" stroke="${LINE}" stroke-width="${n(3 * s)}"`)}<path d="M${n(bx)} ${n(by + row)}h${n(tw)}M${n(bx)} ${n(by + th - row)}h${n(tw)}M${n(x2)} ${n(by + th - row)}v${n(row)}M${n(x2)} ${n(by)}v${n(row)}" stroke="${LINE}" stroke-width="${n(1.8 * s)}"/>
${cell(bx + 16 * s, by, 'PROJECTION UNIT')}${cell(x2 + 14 * s, by, `SHEET ${1 + Math.floor(r() * 9)} OF 9`)}${t.el('fill="#fff"')}
${c.label ? block(c.label, { x: bx + 16 * s, y: by + th - row, w: tw * 0.62 - 28 * s, h: row, max: 17 * s, min: 10 * s, mono: true, font: MONO, v: 'mid', weight: 700 }).el('fill="#fff"') : cell(bx + 16 * s, by + th - row, 'SCALE 1:2')}${cell(x2 + 14 * s, by + th - row, `REV ${'ABCDEF'[Math.floor(r() * 6)]}`)}`;
  }

  function vhs(c) {
    const { W, H, s, r } = c, bars = ['#c4c4c4', '#c4c318', '#19c3c4', '#1fc41b', '#c419c3', '#c4181c', '#1a1ac4'], cut = [0]; let art = '';
    while (cut[cut.length - 1] < 1) cut.push(Math.min(1, cut[cut.length - 1] + 0.02 + r() * 0.13));
    for (let i = 0; i < cut.length - 1; i++) { const y = cut[i] * H, h = (cut[i + 1] - cut[i]) * H + 1, dx = (r() - 0.5) * (r() > 0.6 ? 150 : 26) * s; for (let j = -1; j < 8; j++) art += rect(j * (W / 7) + dx, y, W / 7 + 1, h, `fill="${bars[(j + 7) % 7]}"`); }
    let noise = ''; const bands = [H * (0.1 + r() * 0.08), H * (0.84 + r() * 0.05), H * (0.72 + r() * 0.06)];
    for (let i = 0; i < 420; i++) { const y = r() > 0.35 ? bands[i % 3] + (r() - 0.5) * 46 * s : r() * H; noise += `M${n(r() * W)} ${n(y)}h${n((3 + r() ** 3 * 90) * s)}`; }
    const t = block(c.title, { x: W / 2, y: H * 0.24, w: W * 0.84, h: H * 0.48, max: 173 * s, min: 24 * s, anchor: 'middle', v: 'mid', weight: 900, upper: true, lh: 1.02, k: 1.04 }), dx = Math.max(3 * s, t.size * 0.05), y0 = t.top - 34 * s, hh = t.height + 68 * s;
    const edge = `stroke="#000" stroke-width="${n(6 * s)}" stroke-linejoin="round" paint-order="stroke"`, osd = (x, y, txt, a) => `<text x="${n(x)}" y="${n(y)}" font-family="${MONO}" font-weight="700" font-size="${n(30 * s)}" fill="#fff" ${edge} ${a || ''}>${txt}</text>`, p2 = (x) => String(Math.floor(x)).padStart(2, '0');
    return `<defs><pattern id="${c.id('l')}" width="8" height="${n(5 * s)}" patternUnits="userSpaceOnUse">${rect(0, 0, 8, 2.4 * s, 'fill="#000"')}</pattern></defs>
${rect(0, 0, W, H, 'fill="#08080c"')}<g opacity=".68">${art}</g>${c.accent ? rect(0, 0, W, H, `fill="${c.accent}" opacity=".5"`) : ''}${rect(0, 0, W, H, 'fill="#08061a" opacity=".25"')}
${rect(0, y0, W, hh, 'fill="#07070d" opacity=".9"')}${rect(0, y0 - 8 * s, W, 5 * s, 'fill="#fff" opacity=".5"')}${rect(0, y0 + hh + 3 * s, W, 5 * s, 'fill="#fff" opacity=".5"')}<path d="${noise}" stroke="#fff" stroke-width="${n(2.6 * s)}" opacity=".72"/>
${t.el('fill="#ff1f3d" style="mix-blend-mode:screen"', -dx, 0)}${t.el('fill="#14e0ff" style="mix-blend-mode:screen"', dx, 0)}${t.el('fill="#fff" opacity=".92"')}
${rect(0, 0, W, H, `fill="url(#${c.id('l')})" opacity=".26"`)}${osd(36 * s, 62 * s, 'PLAY')}<path d="M${n(122 * s)} ${n(40 * s)}l${n(20 * s)} ${n(11 * s)}l${n(-20 * s)} ${n(11 * s)}z" fill="#fff" ${edge}/>${osd(W - 36 * s, 62 * s, `SP ${Math.floor(r() * 3)}:${p2(r() * 60)}:${p2(r() * 60)}`, 'text-anchor="end"')}
${c.label ? block(c.label, { x: 36 * s, y: H - 72 * s, w: W - 72 * s, h: 40 * s, max: 28 * s, min: 13 * s, font: MONO, mono: true, upper: true, v: 'mid' }).el(`fill="#fff" ${edge}`) : ''}`;
  }

  function synth(c) {
    const { W, H, s, r } = c, p = c.pick([['#1a0638', '#7b1fa2', '#ff5e8a'], ['#0b0b3b', '#4a1fb8', '#ff7ac6'], ['#16052e', '#a1195b', '#ff8a4c']]), sun = c.accent || '#ffd23f', hz = H * 0.66, cx = W / 2, R = Math.min(W * 0.34, H * 0.28), cy = hz - R * 0.42;
    let grid = ''; for (let i = 0; i < 11; i++) grid += `M0 ${n(hz + (H - hz) * (i / 11) ** 2.1)}H${n(W)}`; for (let i = -22; i <= 22; i++) grid += `M${n(cx + i * 26 * s)} ${n(hz)}L${n(cx + i * 190 * s)} ${n(H)}`;
    let gaps = ''; for (let i = 0; i < 7; i++) gaps += rect(cx - R - 2, cy - R * 0.12 + i * R * 0.165, R * 2 + 4, R * (0.022 + i * 0.013), 'fill="#000"');
    let stars = ''; for (let i = 0; i < 90; i++) stars += dot(r() * W, r() * hz * 0.75, (0.6 + r() * 1.7) * s);
    const range = (dir) => {
      const x = dir > 0 ? 0 : W, end = cx - dir * W * 0.12, top = [[x, hz - H * 0.15]];
      for (let i = 1; i < 6; i++) top.push([x + ((end - x) * i) / 6, hz - H * (0.17 - i * 0.025) * (i % 2 ? 0.55 : 1) * (0.75 + r() * 0.4)]);
      top.push([end, hz]);
      return `<path d="${poly([[x, hz], ...top])}" fill="${p[0]}"/><path d="M${top.map((q) => `${n(q[0])} ${n(q[1])}`).join('L')}${top.map((q, i) => (i ? `M${n(q[0])} ${n(q[1])}L${n(q[0] - dir * 20 * s)} ${n(hz)}M${n(q[0])} ${n(q[1])}L${n(top[i - 1][0])} ${n(hz)}` : '')).join('')}" fill="none" stroke="#3df0ff" stroke-width="${n(2 * s)}" stroke-linejoin="round" opacity=".85"/>`;
    };
    const t = block(c.title, { x: cx, y: 44 * s, w: W * 0.82, h: H * (c.wide ? 0.46 : 0.38) - 30 * s, max: 165 * s, min: 24 * s, anchor: 'middle', v: 'mid', weight: 900, upper: true, lh: 0.98, k: 1.06, ls: -0.01 }), ty = (t.top + t.bottom) / 2;
    const l = c.label && block(c.label, { x: cx, y: H - 74 * s, w: W * 0.7, h: 40 * s, max: 23 * s, min: 12 * s, anchor: 'middle', v: 'mid', upper: true, ls: 0.12 });
    return `<defs><linearGradient id="${c.id('k')}" x1="0" y1="0" x2="0" y2="1">${stops(p)}</linearGradient><linearGradient id="${c.id('u')}" x1="0" y1="0" x2="0" y2="1">${stops([sun, '#ff8a3d', '#ff2e88'])}</linearGradient><linearGradient id="${c.id('t')}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(t.top)}" x2="0" y2="${n(t.top + t.size * 0.98)}" spreadMethod="repeat"><stop offset="12%" stop-color="#eafcff"/><stop offset="50%" stop-color="#7fd9ff"/><stop offset="53%" stop-color="#ffffff"/><stop offset="58%" stop-color="#ffd0f0"/><stop offset="90%" stop-color="#ff9be0"/></linearGradient>
<mask id="${c.id('m')}">${circle(cx, cy, R, 'fill="#fff"')}${gaps}</mask><linearGradient id="${c.id('f')}" x1="0" y1="0" x2="0" y2="1">${stops(['#ff4fd8', '#2a0a5e'])}</linearGradient></defs>
${rect(0, 0, W, H, `fill="url(#${c.id('k')})"`)}<path d="${stars}" fill="#fff" opacity=".85"/><g mask="url(#${c.id('m')})">${rect(cx - R, cy - R, R * 2, R * 2, `fill="url(#${c.id('u')})"`)}</g>${range(1)}${range(-1)}
${rect(0, hz, W, H - hz, 'fill="#12042a"')}${rect(0, hz, W, (H - hz) * 0.35, `fill="url(#${c.id('f')})" opacity=".35"`)}<path d="${grid}" fill="none" stroke="#ff4fd8" stroke-width="${n(2.2 * s)}"/>
<g transform="translate(${n(cx)} ${n(ty)}) skewX(-10) translate(${n(-cx)} ${n(-ty)})">${t.el(`fill="#1b0540" stroke="#1b0540" stroke-width="${n(t.size * 0.18)}" stroke-linejoin="round"`, 4 * s, 5 * s)}${t.el(`fill="url(#${c.id('t')})"`)}</g>
${l ? rect(cx - l.width / 2 - 18 * s, H - 78 * s, l.width + 36 * s, 48 * s, 'fill="#12042a" stroke="#3df0ff" stroke-width="2"') + l.el('fill="#eafcff"') : ''}`;
  }

  // Contour lines of a height field: marching squares, with the pieces joined into smooth lines.
  function contour(v, cols, rows, gx, gy, lv) {
    const next = new Map(), pt = new Map(), seen = new Set(); let d = '';
    const cut = (x0, y0, x1, y1) => { const a = v[y0][x0], b = v[y1][x1]; if (a > lv === b > lv) return null; const k = (lv - a) / (b - a), key = `${x0},${y0},${x1},${y1}`; pt.set(key, [(x0 + (x1 - x0) * k) * gx, (y0 + (y1 - y0) * k) * gy]); return key; };
    const link = (a, b) => { if (!next.has(a)) next.set(a, []); next.get(a).push(b); };
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const e = [cut(x, y, x + 1, y), cut(x + 1, y, x + 1, y + 1), cut(x, y + 1, x + 1, y + 1), cut(x, y, x, y + 1)].filter(Boolean);
      for (let i = 0; i + 1 < e.length; i += 2) { link(e[i], e[i + 1]); link(e[i + 1], e[i]); }
    }
    const walk = (k) => { const path = []; while (k && !seen.has(k)) { seen.add(k); path.push(pt.get(k)); k = next.get(k).find((q) => !seen.has(q)); } return path; };
    for (const k of next.keys()) if (next.get(k).length === 1) {
      const q = walk(k), z = q.length - 1; if (z < 2) continue;
      d += `M${n(q[0][0])} ${n(q[0][1])}`; for (let i = 1; i < z; i++) d += `Q${n(q[i][0])} ${n(q[i][1])} ${n((q[i][0] + q[i + 1][0]) / 2)} ${n((q[i][1] + q[i + 1][1]) / 2)}`; d += `L${n(q[z][0])} ${n(q[z][1])}`;
    }
    for (const k of next.keys()) { const q = walk(k); if (q.length > 4) d += blob(q); }
    return d;
  }
  function topo(c) {
    const { W, H, s, r } = c, p = c.pick([['#e9e2cd', '#a8643a', '#1f3b2c'], ['#16302b', '#7fbf9b', '#f3efdc'], ['#dfe9ea', '#4f8a99', '#17323b'], ['#2b1f2b', '#d98f5c', '#fbeede']]), line = c.accent || p[1], cols = Math.round(W / (19 * s)), rows = Math.round(H / (19 * s)), gx = W / cols, gy = H / rows;
    const hills = Array.from({ length: 7 }, () => [r() * W, r() * H, (90 + r() * 170) * s, (r() > 0.25 ? 1 : -0.7) * (0.55 + r() * 0.6)]), f = (0.006 + r() * 0.004) / s, ph = r() * 9;
    const val = (x, y) => hills.reduce((a, h) => a + h[3] * Math.exp(-((x - h[0]) ** 2 + (y - h[1]) ** 2) / (2 * h[2] * h[2])), 0) + 0.16 * Math.sin(x * f + ph) * Math.cos(y * f * 1.3 + ph);
    const v = Array.from({ length: rows + 1 }, (_, y) => Array.from({ length: cols + 1 }, (_, x) => val(x * gx, y * gy)));
    let thin = '', bold = ''; for (let L = -7; L < 18; L++) { const d = contour(v, cols, rows, gx, gy, L * 0.1 + 0.003); if (L % 5 === 0) bold += d; else thin += d; }
    const peaks = hills.filter((h) => h[3] > 0 && h[0] > W * 0.12 && h[0] < W * 0.78 && h[1] > H * 0.08 && h[1] < H * 0.45).slice(0, 3).map((h) => `<path d="M${n(h[0])} ${n(h[1] - 11 * s)}l${n(10 * s)} ${n(17 * s)}h${n(-20 * s)}z" fill="${p[2]}"/><text x="${n(h[0] + 16 * s)}" y="${n(h[1] + 7 * s)}" font-family="${BOOK}" font-style="italic" font-size="${n(19 * s)}" fill="${p[2]}" stroke="${p[0]}" stroke-width="${n(6 * s)}" paint-order="stroke">${Math.round(900 + h[3] * 2400)} m</text>`).join('');
    const m = 48 * s, t = block(c.title, { x: m, y: H * 0.42, w: W * (c.wide ? 0.72 : 1) - m * 2, h: H * 0.58 - m - 40 * s, max: 157 * s, min: 23 * s, font: BOOK, weight: 700, v: 'end', lh: 1.02, k: 1.02 });
    const halo = (q) => `fill="${p[2]}" stroke="${p[0]}" stroke-width="${n(q)}" stroke-linejoin="round" paint-order="stroke"`, bar = (x, w) => rect(x * s, 0, w * s, 8 * s, `fill="${p[2]}"`);
    return `${rect(0, 0, W, H, `fill="${p[0]}"`)}<g fill="none" stroke="${line}"><path d="${thin}" stroke-width="${n(1.7 * s)}" opacity=".8"/><path d="${bold}" stroke-width="${n(4 * s)}"/></g>${peaks}
${rect(16 * s, 16 * s, W - 32 * s, H - 32 * s, `fill="none" stroke="${p[2]}" stroke-width="${n(2.4 * s)}"`)}${t.el(halo(Math.max(16 * s, t.size * 0.24)))}${small(c, { x: m, y: t.top - 40 * s, font: BOOK, max: 25 * s }, halo(12 * s) + ' font-style="italic"')}
<g transform="translate(${n(m)} ${n(H - 54 * s)})">${rect(-6 * s, -8 * s, 212 * s, 24 * s, `fill="${p[0]}"`)}${rect(0, 0, 200 * s, 8 * s, `fill="none" stroke="${p[2]}" stroke-width="${n(2 * s)}"`)}${bar(0, 50)}${bar(100, 50)}</g>`;
  }

  function deco(c) {
    const { W, H, s } = c, bg = c.accent ? mix(c.accent, '#000000', 0.6) : c.pick(['#0c1b2e', '#0d2b26', '#2a0f1c', '#141217']), gold = '#e8bf6a', cx = W / 2, base = H * (c.wide ? 1.02 : 0.98), k = c.pick([24, 28, 32]), foil = `url(#${c.id('g')})`; let fan = '';
    for (let i = 1; i < k; i += 2) { const a = Math.PI + (Math.PI * i) / k, b = Math.PI + (Math.PI * (i + 1)) / k, R = W + H; fan += poly([[cx, base], [cx + Math.cos(a) * R, base + Math.sin(a) * R], [cx + Math.cos(b) * R, base + Math.sin(b) * R]]); }
    const pad = 30 * s, pw = W - pad * 2 - 56 * s, ph = H * (c.wide ? 0.48 : 0.4), px = (W - pw) / 2, py = H * (c.wide ? 0.29 : 0.34);
    const t = block(c.title, { x: cx, y: py + 26 * s, w: pw - 74 * s, h: ph - 52 * s, max: 151 * s, min: 21 * s, anchor: 'middle', v: 'mid', font: GEO, weight: 500, upper: true, ls: 0.05, k: 1.06, lh: 1.08 });
    const nx = Math.round(pw / (31 * s)), ny = Math.round(ph / (31 * s)), bulb = (x, y, i) => circle(x, y, 7.4 * s, i % 3 ? '' : 'opacity=".6"'); let bulbs = '';
    for (let i = 0; i <= nx; i++) bulbs += bulb(px + (pw * i) / nx, py, i) + bulb(px + (pw * i) / nx, py + ph, i + 1); for (let i = 1; i < ny; i++) bulbs += bulb(px, py + (ph * i) / ny, i) + bulb(px + pw, py + (ph * i) / ny, i + 1);
    const step = (i) => { const a = i * 15 * s, w = W * (c.wide ? 0.16 : 0.24) - a * 0.8, h = py - 34 * s - a * 1.5; return `M${n(cx - w)} ${n(py - 14 * s)}V${n(py - h * 0.55)}H${n(cx - w * 0.62)}V${n(py - h * 0.8)}H${n(cx - w * 0.28)}V${n(py - h)}H${n(cx + w * 0.28)}V${n(py - h * 0.8)}H${n(cx + w * 0.62)}V${n(py - h * 0.55)}H${n(cx + w)}V${n(py - 14 * s)}`; };
    const cy = py + ph + 20 * s, arcs = [1, 0.79, 0.58, 0.37].map((q) => { const R = Math.min(W * 0.34, H - cy - (c.label ? 86 : 44) * s) * q; return `M${n(cx - R)} ${n(cy)}A${n(R)} ${n(R)} 0 0 0 ${n(cx + R)} ${n(cy)}`; }).join('');
    const corner = (x, y, a, b) => `<path d="M${n(x)} ${n(y + b * 74 * s)}V${n(y)}H${n(x + a * 74 * s)}M${n(x + a * 12 * s)} ${n(y + b * 58 * s)}V${n(y + b * 12 * s)}H${n(x + a * 58 * s)}M${n(x + a * 24 * s)} ${n(y + b * 42 * s)}V${n(y + b * 24 * s)}H${n(x + a * 42 * s)}"/>`;
    const l = c.label && block(c.label, { x: cx, y: H - pad - 40 * s, w: W * 0.6, h: 32 * s, max: 22 * s, min: 12 * s, anchor: 'middle', v: 'mid', font: GEO, upper: true, ls: 0.14, k: 1.05, weight: 500 });
    return `<defs><linearGradient id="${c.id('g')}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}">${stops(['#fbe7b0', gold, '#c08d3e', '#f6d98f', '#d2a250', '#fbe7b0'])}</linearGradient></defs>${rect(0, 0, W, H, `fill="${bg}"`)}<path d="${fan}" fill="${gold}" opacity=".2"/>
<g fill="none" stroke="${foil}" stroke-width="${n(4 * s)}">${corner(pad, pad, 1, 1)}${corner(W - pad, pad, -1, 1)}${corner(pad, H - pad, 1, -1)}${corner(W - pad, H - pad, -1, -1)}<path d="${step(0)}" fill="${bg}"/><path d="${step(1)}"/><path d="${step(2)}"/><path d="${arcs}" stroke-width="${n(6 * s)}"/></g>
${rect(px, py, pw, ph, `fill="#0a0709" stroke="#7a1f22" stroke-width="${n(28 * s)}"`)}${rect(px - 17 * s, py - 17 * s, pw + 34 * s, ph + 34 * s, `fill="none" stroke="${foil}" stroke-width="${n(5 * s)}"`)}${rect(px + 17 * s, py + 17 * s, pw - 34 * s, ph - 34 * s, `fill="none" stroke="${foil}" stroke-width="${n(3 * s)}"`)}<g fill="#fff2c2">${bulbs}</g>
${t.el(`fill="${foil}"`)}${l ? l.el(`fill="#fbe7b0" stroke="${bg}" stroke-width="${n(9 * s)}" paint-order="stroke"`) : ''}`;
  }

  function paper(c) {
    const { W, H, s, r } = c, p = c.pick([['#fff0d6', '#ff6b5e', '#5b1a4a'], ['#e9f7ef', '#2fa39a', '#0f3350'], ['#fff3c4', '#f08a3c', '#8c1d40'], ['#eaf0ff', '#7c7be0', '#241a5e']]), mid = c.accent || p[1], N = 6, cx = W / 2, cy = H * 0.5, k = 11;
    const wob = Array.from({ length: k }, () => 0.86 + r() * 0.28), frame = `M-60 -60H${W + 60}V${H + 60}H-60Z`; let art = '';
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), rx = W * (0.4 + u * 0.19) * 1.12, ry = H * (0.335 + u * 0.215) * 1.12;
      const hole = blob(wob.map((w, j) => { const a = (j / k) * Math.PI * 2 + i * 0.13, q = w + (r() - 0.5) * 0.12; return [cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q]; }));
      const fill = u < 0.5 ? mix(mix(p[0], mid, 0.4), mid, u * 2) : mix(mid, p[2], (u - 0.5) * 2), sheet = (a) => `<path d="${frame}${hole}" fill-rule="evenodd" ${a}/>`;
      art += sheet(`fill="#000" opacity=".13" transform="translate(${n(10 * s)} ${n(17 * s)})"`) + sheet(`fill="#000" opacity=".2" transform="translate(${n(4 * s)} ${n(8 * s)})"`) + sheet(`fill="${fill}" stroke="${mix(fill, '#ffffff', 0.3)}" stroke-width="${n(1.6 * s)}"`);
    }
    let frond = '<path d="M-3 30L0 -168L3 30Z"/>'; for (let i = 0; i < 6; i++) for (const d of [-1, 1]) { const w = 60 - i * 7; frond += `<path d="M0 ${-i * 24}Q${d * w * 0.5} ${-i * 24 - 26} ${d * w} ${-i * 24 - 30}Q${d * w * 0.6} ${-i * 24 + 2} 0 ${-i * 24}Z"/>`; }
    const leaf = (x, y, a, q, f) => `<g transform="translate(${n(x + 5 * s)} ${n(y + 9 * s)}) rotate(${a}) scale(${q.toFixed(2)})" fill="#000" opacity=".25">${frond}</g><g transform="translate(${n(x)} ${n(y)}) rotate(${a}) scale(${q.toFixed(2)})" fill="${f}">${frond}</g>`;
    const deep = mix(p[2], '#000000', 0.25), soft = mix(mid, p[2], 0.55), t = block(c.title, { x: cx, y: H * (c.wide ? 0.29 : 0.31), w: W * 0.62, h: H * 0.38, max: 132 * s, min: 20 * s, anchor: 'middle', v: 'mid', font: BOOK, weight: 700, lh: 1, k: 1.02 });
    return `${rect(0, 0, W, H, `fill="${p[0]}"`)}${circle(W * (r() > 0.5 ? 0.62 : 0.38), H * 0.3, 92 * s, `fill="${mix(p[0], mid, 0.24)}"`)}${art}${leaf(W * 0.24, H * 1.0, 34, 1.05 * s, soft)}${leaf(W * 0.1, H * 0.99, 12, 1.45 * s, deep)}${leaf(W * 0.78, H * 1.0, -36, 1.05 * s, soft)}${leaf(W * 0.92, H * 0.99, -14, 1.55 * s, deep)}
${t.el(`fill="${deep}"`)}${small(c, { x: cx, y: t.bottom + 10 * s, w: W * 0.5, anchor: 'middle', font: BOOK, max: 24 * s }, `fill="${deep}"`)}`;
  }

  const DRAW = { holo, neon, imax, swiss, anime, velvet, film, riso, blueprint, vhs, synth, topo, deco, paper };
  const THEMES = [['holo', 'Holographic foil'], ['neon', 'Neon noir'], ['imax', 'IMAX letterbox'], ['swiss', 'Minimalist Swiss'], ['anime', 'Anime grid'], ['velvet', 'Velvet curtain'], ['film', 'Film strip'],
    ['riso', 'Risograph'], ['blueprint', 'Blueprint'], ['vhs', 'VHS static'], ['synth', 'Sunset synth'], ['topo', 'Topographic'], ['deco', 'Art deco marquee'], ['paper', 'Paper cut']].map(([id, name]) => ({ id, name }));

  let calls = 0;
  function svg(o) {
    o = o || {};
    const shape = Object.prototype.hasOwnProperty.call(SIZES, o.shape) ? o.shape : 'poster', [W, H] = SIZES[shape], theme = Object.prototype.hasOwnProperty.call(DRAW, o.theme) ? o.theme : 'holo';
    const title = chars(clean(o.title)).slice(0, 200).join(''), label = chars(clean(o.label)).slice(0, 60).join(''), key = `q${(++calls).toString(36)}`;
    const r = random(`${o.seed == null || o.seed === '' ? title : o.seed}|${theme}`);
    const c = { W, H, s: { poster: 1, wide: 1.12, square: 1.05 }[shape], r, pick: (l) => l[Math.floor(r() * l.length)], title, label, accent: isHex(o.accent) ? o.accent : '', id: (x) => `${key}-${x}`, wide: shape === 'wide' };
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title || 'Cover')}" style="isolation:isolate"><defs><clipPath id="${key}-page"><rect width="${W}" height="${H}"/></clipPath></defs><g clip-path="url(#${key}-page)">${DRAW[theme](c)}</g></svg>`;
  }

  // Draw an SVG string to a PNG `width` pixels wide. Browser only.
  function toPng(text, width) {
    return new Promise((resolve, reject) => {
      const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(text) || [0, 600, 900], w = Math.round(width || +box[1]), h = Math.round((w * box[2]) / box[1]);
      const img = new Image(), url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), fail = () => { URL.revokeObjectURL(url); reject(new Error('The cover could not be turned into a picture.')); };
      img.onerror = fail;
      img.onload = () => {
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        canvas.toBlob((b) => (b ? resolve(b) : fail()), 'image/png');
      };
      img.src = url;
    });
  }

  return { THEMES, svg, toPng };
});
