/* The original artwork behind the "Genre scene" and "Textured wall" covers, drawn with SVG noise and light filters.
 * Browsers disagree about those filters, so they never run on the site: tools/bake-plates.mjs draws them once in
 * Chromium and the site only shows the resulting pictures. All drawings are original to this project. */
'use strict';
  // ---- Small helpers ----
  const n = (x) => Math.round(x * 10) / 10;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clean = (s) => Array.from(String(s == null ? '' : s)).filter((c) => !/^[\ud800-\udfff]$/.test(c)).join('')
    .replace(/[\u0000-\u001f\u007f-\u009f\ufffe\uffff]+/g, ' ').replace(/\s+/g, ' ').trim();
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isHex = (c) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c);
  function random(seed) { // mulberry32 over an FNV hash
    let h = 2166136261;
    for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
    return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const rgb = (hex) => { const h = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, '$&$&') : hex; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
  const lum = (hex) => { const [r, g, b] = rgb(hex); return (r * 299 + g * 587 + b * 114) / 255000; };
  const col = (v) => (typeof v === 'number' ? `#${Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0').repeat(3)}` : v);
  const D = Math.PI / 180;

  // ---- Drawing kit. Everything a style needs: gradients, filters, noise, light. (x0..x1, y0..y1) is the visible area. ----
  function kit(key, r, x0, x1, y0, y1) {
    const defs = []; let count = 0;
    const W = x1 - x0, H = y1 - y0;
    const def = (make) => { const id = `${key}-${(count++).toString(36)}`; defs.push(make(id)); return `url(#${id})`; };
    const stops = (l) => l.map(([o, c, a]) => `<stop offset="${o}" stop-color="${col(c)}"${a == null ? '' : ` stop-opacity="${a}"`}/>`).join('');
    const K = { r, x0, x1, y0, y1, W, H, defs, def };
    K.rnd = (a, b) => a + (b - a) * r();
    K.lin = (l, a, b, c, d) => def((id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(a || 0)}" y1="${n(b == null ? y0 : b)}" x2="${n(c || 0)}" y2="${n(d == null ? y1 : d)}">${stops(l)}</linearGradient>`);
    K.rad = (x, y, R, l, ry, rot) => def((id) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${n(R)}" gradientTransform="translate(${n(x)} ${n(y)})${rot ? ` rotate(${rot})` : ''}${ry ? ` scale(1 ${(ry / R).toFixed(3)})` : ''}">${stops(l)}</radialGradient>`);
    K.rect = (fill, x = x0, y = y0, w = W, h = H, more = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${col(fill)}" ${more}/>`;
    K.filter = (body, x = x0, y = y0, w = W, h = H) => def((id) => `<filter id="${id}" filterUnits="userSpaceOnUse" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" color-interpolation-filters="sRGB">${body}</filter>`);
    K.noise = (fx, fy, o, res = 'n') => `<feTurbulence type="fractalNoise" baseFrequency="${fx} ${fy == null ? fx : fy}" numOctaves="${o}" seed="${Math.floor(r() * 900) + 1}" result="${res}"/>`;
    K.blur = (s, x, y, w, h) => `filter="${K.filter(`<feGaussianBlur stdDeviation="${s}"/>`, x, y, w, h)}"`;
    // A soft light: v is a grey level or a colour, a its strength in the middle.
    K.glow = (x, y, R, v, a = 1, ry, rot) => K.rect(K.rad(x, y, R, [[0, v, a], [0.35, v, n(a * 55) / 100], [0.7, v, n(a * 14) / 100], [1, v, 0]], ry, rot), rot ? x0 : x - R, rot ? y0 : y - (ry || R), rot ? W : 2 * R, rot ? H : 2 * (ry || R));
    // Drifting vapour: noise cut into a fill. k is contrast, b coverage (0.5 = half the area), f its frequency.
    K.vapour = (o) => {
      const y = o.y == null ? y0 : o.y, h = o.h || y1 - y, x = o.x == null ? x0 : o.x, w = o.w || x1 - x, k = o.k || 3.2, f = o.f || [0.004, 0.009];
      const fill = o.fill || K.lin([[0, o.v, 0], [o.mid || 0.5, o.v, 1], [1, o.v, o.end == null ? 0 : o.end]], 0, y, 0, y + h);
      return K.rect(fill, x, y, w, h, `opacity="${o.a == null ? 1 : o.a}" filter="${K.filter(`${K.noise(f[0], f[1], o.o || 4)}<feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${k} 0 0 0 ${n((0.5 - k * (1 - (o.b == null ? 0.5 : o.b))) * 100) / 100}" result="a"/><feComposite in="SourceGraphic" in2="a" operator="in"/>`, x, y, w, h)}"`);
    };
    // Noise as a lit surface: cloud, rock, sand, sea. s is the relief, az/el the light. Fades by its fill's alpha.
    K.surface = (o) => {
      const y = o.y == null ? y0 : o.y, h = o.h || y1 - y, f = o.f || [0.006, 0.012], x = o.x == null ? x0 : o.x, w = o.w || W;
      return K.rect(o.fill || 0, x, y, w, h, `opacity="${o.a == null ? 1 : o.a}"${o.blend ? ` style="mix-blend-mode:${o.blend}"` : ''} filter="${K.filter(`${K.noise(f[0], f[1], o.o || 4)}<feDiffuseLighting in="n" surfaceScale="${o.s || 40}" diffuseConstant="${o.c || 1}" lighting-color="${col(o.v == null ? 255 : o.v)}" result="l"><feDistantLight azimuth="${o.az == null ? 270 : o.az}" elevation="${o.el || 45}"/></feDiffuseLighting><feComposite in="l" in2="SourceGraphic" operator="in"/>`, x, y, w, h)}"`);
    };
    /* What makes a flat silhouette look photographed. Melts the parts together (goo), roughens the edge (rough),
     * models soft volume from the shape itself (vol) with some cloth or rock grain (tex), and catches light on one edge (rim). */
    K.solid = (o, x, y, w, h) => {
      // Work a little past the visible edge, or the rim light would find an edge there.
      const l = x <= x0 ? 30 : 0, e = x + w >= x1 ? 30 : 0, d = y + h >= y1 ? 30 : 0; x -= l; w += l + e; h += d;
      let s = 'SourceGraphic', b = '';
      if (o.goo) { b += `<feGaussianBlur stdDeviation="${o.goo}"/><feComponentTransfer result="s"><feFuncA type="linear" slope="9" intercept="-4"/></feComponentTransfer>`; s = 's'; }
      if (o.rough) { b += `${K.noise(o.rf || 0.06, null, 2, 'd')}<feDisplacementMap in="${s}" in2="d" scale="${o.rough}" xChannelSelector="R" yChannelSelector="G"/><feGaussianBlur stdDeviation="${o.soft || 1}" result="t"/>`; s = 't'; }
      let out = s;
      if (o.vol) {
        const tex = (o.tex == null ? 0.5 : o.tex) * (o.goo ? 0.22 : 1), vol = o.vol * (o.goo && !o.lit ? 0.2 : 1);
        b += `<feGaussianBlur in="${s}" stdDeviation="${o.vb || 9}" result="v"/>${K.noise(o.tf ? o.tf[0] : 0.035, o.tf ? o.tf[1] : 0.02, 3, 'c')}<feComposite in="v" in2="c" operator="arithmetic" k1="${tex}" k2="${1 - tex / 2}" k3="0" k4="0"/><feDiffuseLighting surfaceScale="${o.vs || 14}" lighting-color="${col(o.vv || 255)}" result="l"><feDistantLight azimuth="${o.az == null ? 270 : o.az}" elevation="${o.el || 12}"/></feDiffuseLighting><feComposite in="l" in2="${s}" operator="in" result="l"/><feComposite in="${s}" in2="l" operator="arithmetic" k1="0" k2="1" k3="${n(vol * 1000) / 1000}" k4="0" result="m"/>`; out = 'm';
      }
      if (o.rim) b += `<feOffset in="${s}" dx="${-o.rim[0]}" dy="${-o.rim[1]}"/><feGaussianBlur stdDeviation="${o.rim[2] || 1.5}"/><feComponentTransfer result="o"><feFuncA type="linear" slope="2"/></feComponentTransfer><feFlood flood-color="${col(o.rv == null ? 230 : o.rv)}" flood-opacity="${o.ra == null ? 0.8 : o.ra}"/><feComposite in2="${s}" operator="in"/><feComposite in2="o" operator="out" result="e"/><feMerge><feMergeNode in="${out}"/><feMergeNode in="e"/></feMerge>`;
      return `filter="${K.filter(b, x, y, w, h)}"`;
    };
    // The finish: grey picture -> film grain -> a tint per brightness level.
    K.grade = (pal, body, grain = 0.16) => {
      const t = [0, 1, 2].map((i) => pal.map((c) => (rgb(c)[i] / 255).toFixed(3)).join(' '));
      return `<g filter="${K.filter(`${K.noise(0.75, null, 2)}<feColorMatrix in="n" values="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1" result="g"/><feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="${grain}" k2="${1 - grain / 2}" k3="${n(grain * 350) / 1000}" k4="${n(-grain * 175) / 1000}"/><feComponentTransfer><feFuncR type="table" tableValues="${t[0]}"/><feFuncG type="table" tableValues="${t[1]}"/><feFuncB type="table" tableValues="${t[2]}"/><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer>`)}">${body}</g>`;
    };
    K.vignette = (a, x = (x0 + x1) / 2, y = (y0 + y1) / 2, inner = 0.45) => K.rect(K.rad(x, y, Math.hypot(W, H) / 2, [[inner, 0, 0], [1, 0, a]], (Math.hypot(W, H) / 2) * Math.min(1, (H / W) * 1.25)));
    return K;
  }

  // ---- Shapes ----
  const P = (d, v = 0, more = '') => `<path d="${d}" fill="${col(v)}" ${more}/>`;
  const L = (d, v, w, more = '') => `<path d="${d}" fill="none" stroke="${col(v)}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`;
  const G = (body, more) => `<g ${more}>${body}</g>`;
  const at = (x, y, s, body, rot = 0, flip) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  const oval = (x, y, rx, ry, v = 0, rot = 0, more = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry == null ? rx : ry)}" fill="${col(v)}"${rot ? ` transform="rotate(${n(rot)} ${n(x)} ${n(y)})"` : ''} ${more}/>`;
  const poly = (pts) => 'M' + pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L') + 'Z';
  // A tapered limb: the hull of circles [x, y, r] one after another.
  function limb(...c) {
    let d = '';
    for (let i = 0; i + 1 < c.length; i++) {
      const [ax, ay, ra] = c[i], [bx, by, rb] = c[i + 1], q = Math.hypot(bx - ax, by - ay);
      if (q <= Math.abs(ra - rb) + 0.01) continue;
      const a = Math.atan2(by - ay, bx - ax), o = Math.acos((ra - rb) / q), p = (x, y, R, t) => `${n(x + R * Math.cos(t))} ${n(y + R * Math.sin(t))}`;
      d += `M${p(ax, ay, ra, a + o)}A${n(ra)} ${n(ra)} 0 ${ra > rb ? 1 : 0} 1 ${p(ax, ay, ra, a - o)}L${p(bx, by, rb, a - o)}A${n(rb)} ${n(rb)} 0 ${ra > rb ? 0 : 1} 1 ${p(bx, by, rb, a + o)}Z`;
    }
    return d;
  }
  // Head in profile, looking right, 13 units tall, centred on 0,0.
  const PROFILE = 'M-.6-6.7C2.4-6.9 4.6-5.2 4.9-3C5-2.3 4.7-1.8 4.8-1.3C5.1-.5 6.2.7 6.2 1.2C6.2 1.6 5.4 1.6 5.2 1.8C5.1 2.1 5.6 2.4 5.5 2.8C5.4 3 5.1 3.1 5.1 3.2C5.4 3.5 5.3 3.9 5 4.1C4.7 4.4 5.1 4.9 4.9 5.4C4.6 6.5 3.4 6.7 2.4 6.3C1.2 6 .8 6.2.6 7L.8 10L-4.6 10L-4.2 6C-5.7 3.4-6.3.6-6.1-1.6C-5.7-5-3.4-6.6-.6-6.7Z';
  /* A person with true proportions, posed by joint angles in degrees (0 = straight down, + = to the right).
   * o: x, y (feet, or the joint named by `pin`), h (standing height), side: 0 front/back, 1 facing right, -1 left,
   * lean, bow (head), armL, armR, legL, legR: [upper, lower], b (bulk). Returns { el, J } with every joint for props. */
  function person(o) {
    const u = o.h / 100, b = o.b || 1, side = o.side || 0, lean = o.lean || 0, J = {};
    const go = (p, a, l) => [p[0] + Math.sin(a * D) * l * u, p[1] + Math.cos(a * D) * l * u], up = (p, a, l) => go(p, 180 - a, l), out = (p, l) => [p[0] + Math.cos(lean * D) * l * u, p[1] + Math.sin(lean * D) * l * u];
    J.pelvis = [0, 0]; J.chest = up(J.pelvis, lean, 26); J.sh = up(J.pelvis, lean, 31.5); J.neck = up(J.sh, lean + (o.bow || 0) * 0.5, 4); J.head = up(J.neck, lean + (o.bow || 0), 8.5);
    const sw = side ? 1.6 : 8.9 * b, hw = side ? 0.6 : 4.4;
    J.shL = out(J.sh, -sw); J.shR = out(J.sh, sw); J.hipL = out(J.pelvis, -hw); J.hipR = out(J.pelvis, hw);
    const armL = o.armL || [-8, -4], armR = o.armR || [8, 4], legL = o.legL || [-4, -2], legR = o.legR || [4, 2];
    for (const [k, a, g] of [['L', armL, legL], ['R', armR, legR]]) {
      J['el' + k] = go(J['sh' + k], a[0], 16.5); J['wr' + k] = go(J['el' + k], a[1], 13.5); J['ha' + k] = go(J['wr' + k], a[2] == null ? a[1] : a[2], 5);
      J['kn' + k] = go(J['hip' + k], g[0], 24.5); J['an' + k] = go(J['kn' + k], g[1], 23);
      const f = g[2] == null ? (side ? 82 * side : k === 'L' ? -58 : 58) : g[2]; J['ft' + k] = go(J['an' + k], f, side || g[2] != null ? 8 : 4.5);
    }
    const base = o.pin ? J[o.pin] : [(J.anL[0] + J.anR[0]) / 2, Math.max(J.ftL[1], J.ftR[1], J.anL[1] + 1.5 * u, J.anR[1] + 1.5 * u) + 1.5 * u], dx = o.x - base[0], dy = o.y - base[1];
    for (const k in J) J[k] = [J[k][0] + dx, J[k][1] + dy];
    const c = (k, q) => [J[k][0], J[k][1], q * u], t = (k, l, q) => { const p = up(J.pelvis, lean, k); return [p[0] + Math.cos(lean * D) * l * u, p[1] + Math.sin(lean * D) * l * u, q * u]; }; // on the spine
    let d = '';
    for (const k of ['L', 'R']) d += limb(c('hip' + k, 5.6 * b), c('kn' + k, 3.7 * b), c('an' + k, 2.5 * b), c('ft' + k, 1.7)) + limb(c('sh' + k, 3.7 * b), c('el' + k, 2.7 * b), c('wr' + k, 2), c('ha' + k, 1.9));
    d += side ? limb(t(28, 0.4 * side, 6 * b), t(20, 0.8 * side, 6.4 * b), t(10, 0, 5 * b), t(1, -0.8 * side, 6 * b)) : limb(c('shL', 3.7 * b), c('shR', 3.7 * b)) + limb(t(27, -4.8 * b, 5 * b), t(14, -2.4 * b, 4.8 * b), t(1, -2.6 * b, 5 * b)) + limb(t(27, 4.8 * b, 5 * b), t(14, 2.4 * b, 4.8 * b), t(1, 2.6 * b, 5 * b)) + limb(t(27, 0, 6), t(1, 0, 6));
    if (!side) d += limb([J.neck[0], J.neck[1] - 0.6 * u, 2.5 * u], c('shL', 3.6 * b)) + limb([J.neck[0], J.neck[1] - 0.6 * u, 2.5 * u], c('shR', 3.6 * b)); // the slope from neck to shoulder
    d += limb(c('sh', side ? 3 : 3.6), c('neck', 2.6), [J.head[0], J.head[1], 2.5 * u]);
    const ang = lean + (o.bow || 0), v = o.v || 0;
    const head = o.nohead ? '' : side ? `<path fill="${col(v)}" transform="translate(${n(J.head[0])} ${n(J.head[1])}) rotate(${n(ang)}) scale(${(u * side).toFixed(3)} ${u.toFixed(3)})" d="${PROFILE}"/>` : oval(J.head[0], J.head[1], 4.9 * u, 6.5 * u, v, ang);
    return { el: P(d, v) + head, J, u, ang };
  }
  // A closed curve through points.
  function blob(pts, open) {
    const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], q = pts.length, s = open ? pts[0] : m(pts[q - 1], pts[0]);
    let d = `M${n(s[0])} ${n(s[1])}`;
    pts.forEach((p, i) => { const e = open && i === q - 1 ? p : m(p, pts[(i + 1) % q]); d += `Q${n(p[0])} ${n(p[1])} ${n(e[0])} ${n(e[1])}`; });
    return d + (open ? '' : 'Z');
  }
  // A mountain line across the stage, closed at the bottom. peaks: [[x, y], ...] roughened by midpoint displacement.
  function ridge(K, peaks, rough = 0.18, base = 960) {
    let p = [[Math.min(K.x0 - 20, peaks[0][0] - 1), peaks[0][1]], ...peaks, [Math.max(K.x1 + 20, peaks[peaks.length - 1][0] + 1), peaks[peaks.length - 1][1]]];
    for (let i = 0; i < 5; i++) p = p.flatMap((a, j) => { const b = p[j + 1]; if (!b) return [a]; const w = Math.abs(b[0] - a[0]); return w < 7 ? [a] : [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + (K.r() - 0.5) * w * rough * 2]]; });
    return poly([...p, [p[p.length - 1][0], base], [p[0][0], base]]);
  }
  // A leafless tree as tapered limbs.
  function bare(K, x, y, len, w, a = 180, depth = 6, spread = 26) {
    let d = '';
    const grow = (px, py, l, q, ang, k) => {
      const m = ang + K.rnd(-9, 9), mx = px + Math.sin(m * D) * l * 0.5, my = py + Math.cos(m * D) * l * 0.5, e = m + K.rnd(-10, 10), ex = mx + Math.sin(e * D) * l * 0.5, ey = my + Math.cos(e * D) * l * 0.5;
      d += k < 3 ? limb([px, py, q], [ex, ey, q * 0.68]) : limb([px, py, q], [mx, my, q * 0.85], [ex, ey, q * 0.68]);
      if (k > 0) { const c = K.r() < 0.35 && k < depth ? 3 : 2; for (let i = 0; i < c; i++) grow(ex, ey, l * K.rnd(0.66, 0.86), Math.max(0.5, q * K.rnd(0.5, 0.68)), e + (i - (c - 1) / 2) * spread * K.rnd(0.9, 1.9) + K.rnd(-6, 6), k - 1); }
    };
    grow(x, y, len, w, a, depth);
    return d;
  }
  function pine(K, x, y, h) {
    const w = h * 0.2, k = 9, l = [], q = [];
    for (let i = 0; i <= k; i++) { const t = i / k, s = w * Math.pow(t, 0.85) * K.rnd(0.8, 1.15), yy = y - h + h * 0.93 * t; l.push([x - s, yy + h * 0.035], [x - s * 0.45, yy + h * 0.012]); q.push([x + s * K.rnd(0.85, 1.1), yy + h * 0.035], [x + s * 0.45, yy + h * 0.012]); }
    return poly([[x, y - h - 4], ...q, [x + 3, y], [x - 3, y], ...l.reverse()]);
  }
  // Maps the unit square onto four corners in perspective.
  function plane([a, b, c, d]) {
    const dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1], z = dx1 * dy2 - dx2 * dy1 || 1e-6;
    const g = (sx * dy2 - dx2 * sy) / z, h = (dx1 * sy - sx * dy1) / z;
    return (u, v) => { const w = g * u + h * v + 1; return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + h * d[0]) * v + a[0]) / w, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + h * d[1]) * v + a[1]) / w]; };
  }
  function cells(q, cols, rows, gx = 0.2, gy = 0.25, keep = () => true) {
    const m = plane(q); let d = '';
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (keep(i, j)) d += poly([m((i + gx) / cols, (j + gy) / rows), m((i + 1 - gx) / cols, (j + gy) / rows), m((i + 1 - gx) / cols, (j + 1 - gy) / rows), m((i + gx) / cols, (j + 1 - gy) / rows)]);
    return d;
  }
  const specks = (K, count, x, y, w, h, a, b, fn) => { let d = ''; for (let i = 0; i < count; i++) { const s = K.rnd(a, b), px = x + K.r() * w, py = y + K.r() * h; d += (fn || dot)(px, py, s); } return d; };
  const dot = (x, y, q) => `M${n(x - q)} ${n(y)}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0Z`;
  function grass(K, y, h, count, bend = 0) { let d = ''; count = Math.round(count * K.W / 600); for (let i = 0; i < count; i++) { const x = K.rnd(K.x0 - 10, K.x1 + 10), q = h * K.rnd(0.35, 1), t = bend + K.rnd(-0.35, 0.35), w = K.rnd(1.2, 3); d += `M${n(x - w)} ${n(y)}Q${n(x + t * q * 0.3)} ${n(y - q * 0.6)} ${n(x + t * q)} ${n(y - q)}Q${n(x + t * q * 0.3 + w)} ${n(y - q * 0.5)} ${n(x + w)} ${n(y)}Z`; } return d; }
  const birds = (list, v = 30, w = 2.4) => L(list.map(([x, y, s]) => `M${n(x - s)} ${n(y - s * 0.35)}Q${n(x - s * 0.4)} ${n(y - s * 0.5)} ${n(x)} ${n(y)}Q${n(x + s * 0.4)} ${n(y - s * 0.5)} ${n(x + s)} ${n(y - s * 0.3)}`).join(''), v, w);

  // ---- Scenes: drawn in greys on the 900-high stage, then graded. pal: darkest to lightest. Coordinates: x 0..600 is the poster. ----
  // Clothing and props, placed on a person's joints. q is the person.
  const wear = {
    // A hat with a brim: size in head units. dir tips it.
    fedora: (q, side = 0, v = 0) => at(q.J.head[0], q.J.head[1], q.u, P('M-9.4-2.2C-6-3.6 6-3.8 9.6-2C10.2-1.4 8-.6 0-.8C-7-.6-10-1.4-9.4-2.2ZM-6-2.4C-6.2-6-5.4-9.4-3.4-10C-1.4-10.4-.6-9.4.4-9.4C1.6-9.4 2.6-10.4 4-9.8C5.8-8.8 6-5.6 6.2-2.4Z', v), q.ang + side * 4, side < 0),
    cowboy: (q, side = 0, v = 0) => at(q.J.head[0], q.J.head[1], q.u, P('M-13.6-4.6C-11-2-6-1.4 0-1.4C6-1.4 11-2 13.6-4.6C12.6-1 6 1.2 0 1.2C-6 1.2-12.6-1-13.6-4.6ZM-6.2-1.6C-6.6-6-5.6-10.6-3.6-11C-1.8-11.2-.8-9.8 0-9.8C.8-9.8 1.8-11.2 3.6-11C5.6-10.6 6.6-6 6.2-1.6Z', v), q.ang + side * 3),
    helmet: (q, side = 0, v = 0) => at(q.J.head[0], q.J.head[1], q.u, P('M-7.4-.4C-7.8-5.4-4.6-8.2 0-8.2C4.6-8.2 7.6-5.4 7.6-1C7.8-.2 6.6 0 5.8-.4C2-1.2-3-1-6 .8C-7.2 1.2-7.4.6-7.4-.4Z', v), q.ang, side < 0),
    pack: (q, w = 7, v = 0) => at(q.J.sh[0], q.J.sh[1], q.u, `<rect x="${-w}" y="-2" width="${w * 2}" height="21" rx="3.4" fill="${col(v)}"/><rect x="${-w + 1}" y="-5" width="${w * 2 - 2}" height="5" rx="2.5" fill="${col(v)}"/>`, q.ang),
    // A long coat from the shoulders to `len` units below, blown by `wind`.
    coat: (q, len = 58, flare = 11, wind = 0, v = 0) => { const [x, y] = q.J.sh, s = q.u, p = (a, b) => [x + a * s, y + b * s]; return P(blob([p(-10.5, -2.6), p(0, -4), p(10.5, -2.6), p(12.4, 6), p(9.6, 20), p(9.6, 32), p(flare + wind * 0.5, len * 0.8), p(flare + 1.5 + wind, len), p(2 + wind * 0.8, len - 1.5), p(1 + wind * 0.5, len - 9), p(-1 + wind * 0.6, len), p(-flare - 1 + wind * 0.8, len - 1), p(-flare + wind * 0.4, len * 0.78), p(-9.6, 32), p(-9.6, 20), p(-12.4, 6)]), v); },
  };
  // A rifle along the x axis, muzzle at +, 34 units long.
  const RIFLE = 'M-14 1.6L-13.6 5L-8 2.4L-4.6 1.8L-4 5.2L-2 5.4L-1.6 1.8L2 1.8L3 6L5 5.4L4.4 1.6L11 1.2L11 .4L21 .3L21-.6L11-.7L10-1.4L9.4-1.4L9.2-.8L1-1L0-2.2L-4-2.2L-4.6-.8L-8-.6Z';

  const SCN = {
    action: {
      name: 'Action', pal: ['#170803', '#6b2608', '#cf6a1c', '#f0b85a', '#fdf0bf'], edge: 0.42,
      draw(K) {
        const vp = [330, 300], pull = (p, t) => [p[0] + (vp[0] - p[0]) * t, p[1] + (vp[1] - p[1]) * t];
        let b = K.rect(K.lin([[0, 226], [0.35, 214], [0.68, 158], [1, 70]])) + K.glow(330, 250, 520, 255, 0.95) + K.vapour({ y: -40, h: 760, v: 128, a: 0.5, f: [0.0035, 0.006], b: 0.5, k: 3 });
        // Towers seen from below: two walls each, narrowing to one point in the sky.
        const tower = (p1, p2, p3, t, near, cols, rows) => {
          const haze = (a, c) => K.lin([[0, near + c, 1], [0.55, near + c + 46, 0.96], [1, 200, 0.12]], a[0], a[1], ...pull(a, t));
          return [[p1, p2, 0, cols], [p2, p3, 24, Math.round(cols * 0.8)]].map(([a, c, s, k]) => { const f = [a, c, pull(c, t), pull(a, t)], mid = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]; return P(poly(f), haze(mid, s)) + P(cells(f, k, rows, 0.16, 0.24), K.lin([[0, near + s - 26, 0.9], [0.6, near + s + 12, 0.7], [1, 190, 0]], mid[0], mid[1], ...pull(mid, t))) + P(cells(f, k, rows, 0.16, 0.24, () => K.r() < 0.07), K.lin([[0, 215, 0.75], [1, 230, 0.2]], mid[0], mid[1], ...pull(mid, t))); }).join('');
        };
        b += tower([-190, 60], [70, -130], [190, -260], 0.62, 78, 11, 22) + tower([470, -200], [720, -60], [860, 190], 0.6, 84, 11, 22);
        if (K.x0 < -100) b += tower([-640, 700], [-470, 330], [-540, 120], 0.55, 96, 9, 20) + tower([1240, 160], [1090, 420], [1230, 760], 0.55, 90, 9, 20);
        b += K.vapour({ y: 330, h: 570, v: 214, a: 0.4, f: [0.004, 0.007], b: 0.46, k: 3.4, end: 0.3 });
        b += tower([-160, 880], [60, 1010], [250, 1180], 0.52, 14, 10, 20) + tower([330, 1160], [560, 960], [790, 860], 0.54, 10, 11, 20);
        b += K.glow(180, 900, 300, 240, 0.4, 200) + K.vapour({ y: 560, h: 340, v: 232, a: 0.34, f: [0.006, 0.01], b: 0.44, k: 4, end: 0.8, mid: 0.8 });
        // Helicopter and line
        const heli = P('M-62 6C-66-14-44-30-10-31L22-31C42-29 50-17 64-12L150-22L170-54L180-54L172-12L152-8L62 11C42 26 12 29-18 28C-44 27-58 19-62 6ZM-4-30L0-45L14-45L18-30Z', 38) + P('M-54 2C-54-12-40-22-22-23L-22-2Z', 170, 'opacity=".7"') + L('M-54 45L36 45M-28 27L-34 45M16 27L20 45', 38, 4) + oval(4, -48, 172, 5, 60, 0, 'opacity=".55"') + oval(4, -48, 90, 3, 40, 0, 'opacity=".6"') + oval(176, -32, 20, 21, 70, 0, 'opacity=".28"');
        b += G(at(352, 118, 0.62, heli, -7), K.solid({ vol: 0.3, vb: 5, az: 250, rough: 1 }, 200, 30, 320, 160));
        const man = person({ x: 338, y: 400, pin: 'haR', h: 372, side: 0, lean: 24, bow: -8, armR: [168, 176], armL: [-62, -100, -80], legL: [-82, -52, -30], legR: [-8, -44, -30], b: 1.1, v: 6 });
        b += L(`M350 146Q344 270 ${n(man.J.haR[0])} ${n(man.J.haR[1])}`, 30, 3.4) + L(`M${n(man.J.haR[0])} ${n(man.J.haR[1])}C330 520 470 600 430 740S350 880 372 930`, 26, 4);
        b += G(man.el + wear.helmet(man, 1, 14) + at(man.J.sh[0], man.J.sh[1], man.u, '<rect x="-7.6" y="-1" width="15.2" height="17" rx="3" fill="#121212"/><rect x="-9" y="26" width="18" height="4.6" rx="1.6" fill="#0c0c0c"/><rect x="8" y="25" width="4.4" height="9" rx="1.4" fill="#0c0c0c"/>', 24), K.solid({ goo: 2.2, rough: 5, vol: 0.62, vb: 7, vs: 13, az: 292, el: 10, tex: 0.7, rim: [4, -5, 2], rv: 236, ra: 0.9 }, 60, 330, 420, 430));
        b += G(P(specks(K, 46, K.x0, 380, K.W, 520, 2, 9, (x, y, s) => `M${n(x)} ${n(y)}l${n(s * 1.8)} ${n(-s)}l${n(s * 0.6)} ${n(s)}l${n(-s * 1.5)} ${n(s * 0.7)}Z`), 24), 'opacity=".8"');
        return b + L(specks(K, 60, K.x0, 420, K.W, 480, 4, 22, (x, y, s) => `M${n(x)} ${n(y)}l${n(s * 0.55)} ${n(-s)}`), 255, 2, 'opacity=".75"');
      },
      over: (K) => G(K.rect(K.lin([[0, '#ffe98a', 0.55], [0.45, '#ff9a2e', 0.2], [1, '#d01f04', 0.85]])), 'style="mix-blend-mode:soft-light"'),
    },

    comedy: {
      name: 'Comedy', pal: ['#06100a', '#1d4528', '#6f9a3c', '#dccf62', '#fff7c4'], edge: 0.55,
      draw(K) {
        let b = K.rect(66), br = ['', '', '', ''];
        for (let j = 0; j < 27; j++) for (let x = Math.floor(K.x0 / 62) * 62 - (j % 2 ? 31 : 0); x < K.x1; x += 62) br[Math.floor(K.r() * 4)] += `M${n(x + 2 + K.rnd(0, 1.5))} ${j * 28 + 2}h${n(56 + K.rnd(0, 2))}v${n(22.5 + K.rnd(0, 1.5))}h-57z`;
        const wall = br.map((d, i) => P(d, 104 + i * 13)).join('');
        b += G(wall, K.solid({ rough: 4, rf: 0.09, vol: 0.34, vb: 2.2, vs: 5, tex: 0.9, tf: [0.12, 0.12], az: 250, el: 24 }, K.x0, 0, K.W, 760));
        b += G(K.rect(K.rad(318, 322, 900, [[0, 255], [0.2, 236], [0.275, 170], [0.31, 62], [0.6, 26], [1, 12]])), 'style="mix-blend-mode:multiply"') + K.glow(318, 300, 330, 255, 0.42);
        // Stage
        b += K.rect(K.lin([[0, 34], [0.2, 70], [1, 22]], 0, 742, 0, 900), K.x0, 742, K.W, 160) + L(Array.from({ length: 34 }, (_, i) => { const x = 300 + (i - 17) * 64; return `M${x} 744L${n(300 + (x - 300) * 1.9)} 900`; }).join(''), 12, 2, 'opacity=".7"') + G(K.glow(318, 800, 330, 255, 0.95, 62), '');
        // His shadow on the wall
        const pose = { h: 530, lean: -3, bow: 5, armR: [34, -152, -150], armL: [-62, -118, -96], legL: [-8, -4], legR: [8, 3], b: 1.02 };
        b += G(person({ ...pose, x: 392, y: 806, h: 545 }).el, `opacity=".5" ${K.blur(9, 180, 200, 420, 545)}`) + K.rect(K.lin([[0, 34], [0.25, 74], [1, 24]], 0, 742, 0, 900), K.x0, 742, K.W, 2);
        const q = person({ ...pose, x: 292, y: 806, v: 8 }), hand = q.J.haR, H = q.J.head, u = q.u;
        const jacket = P(blob([[q.J.sh[0] - 5 * u, q.J.sh[1] - 2 * u], [q.J.sh[0] + 5 * u, q.J.sh[1] - 2 * u], [q.J.sh[0] + 7.6 * u, q.J.sh[1] + 12 * u], [q.J.pelvis[0] + 7.4 * u, q.J.pelvis[1] + 3 * u], [q.J.pelvis[0] + 2 * u, q.J.pelvis[1] + 8 * u], [q.J.pelvis[0] - 7.6 * u, q.J.pelvis[1] + 7 * u], [q.J.pelvis[0] - 6.6 * u, q.J.pelvis[1] - 8 * u], [q.J.sh[0] - 7 * u, q.J.sh[1] + 10 * u]]), 12);
        const hair = at(H[0], H[1], u, P('M-5.4 1C-6.6-1-7-4.6-5.4-6.6L-6.4-8.4L-3.8-7.8L-3.4-9.8L-1-8.4L.6-10.2L2-8.2L4.4-9.4L4.6-7.2L6.6-6.8C7.2-4 6.2-1 5.4 1C5-1.4 4.2-3.6 2-3.8C-1-4.2-4.6-3.4-5.4 1Z', 4), q.ang);
        b += G(oval(300, 812, 150, 13, 0), `opacity=".7" ${K.blur(7, 100, 780, 400, 60)}`);
        b += G(q.el + jacket + hair, K.solid({ goo: 2, rough: 4, vol: 0.3, vb: 8, vs: 15, az: 285, el: 9, tex: 0.55, tf: [0.02, 0.05], rim: [3, -5, 2.4], rv: 246 }, 40, 220, 480, 600));
        // Microphone, stand, stool with a glass
        b += G(L(`M${n(hand[0] + 16)} ${n(hand[1] + 24)}L${n(hand[0] - 6)} ${n(hand[1] - 12)}`, 4, 9) + `<circle cx="${n(hand[0] - 11)}" cy="${n(hand[1] - 20)}" r="11" fill="#9a9a9a"/>` + L(`M${n(hand[0] + 16)} ${n(hand[1] + 24)}C${n(hand[0] + 60)} ${n(hand[1] + 190)} 420 690 392 800S470 850 640 836`, 8, 4) + L('M482 806L482 430M482 430L470 398M446 814L518 814', 14, 5) + L('M478 420L466 392', 60, 8), K.solid({ vol: 0.5, vb: 2, rim: [2, -2, 1], rv: 230 }, 200, 220, 460, 650));
        b += G(P('M84 592L176 592L176 604L84 604ZM94 604L102 604L88 812L79 812ZM158 604L166 604L181 812L172 812ZM90 700L170 700L171 706L89 706Z', 18) + P('M112 556L134 556L131 592L115 592Z', 190, 'opacity=".75"') + P('M144 540L154 540L154 556Q158 560 158 566L158 592L140 592L140 566Q140 560 144 556Z', 90), K.solid({ vol: 0.5, vb: 3, rim: [3, -2, 1], rv: 220 }, 60, 520, 140, 310));
        // Light beam, audience
        b += G(P('M300-40L392-40L700 790L-40 790Z', K.lin([[0, 255, 0.3], [0.7, 255, 0.07], [1, 255, 0]]), 'opacity=".35"'), K.blur(14, -80, -60, 820, 880));
        let crowd = ''; for (let x = K.x0 - 10; x < K.x1 + 30; x += K.rnd(66, 92)) { const y = K.rnd(850, 884), s = K.rnd(30, 37); crowd += oval(x, y, s * 0.78, s) + P(blob([[x - s * 2, 960], [x - s * 1.9, y + s * 1.6], [x - s * 0.5, y + s], [x + s * 0.5, y + s], [x + s * 1.9, y + s * 1.6], [x + s * 2, 960]])); }
        return b + G(crowd, K.solid({ goo: 3, rim: [0, 4, 3], rv: 150, ra: 0.7 }, K.x0, 800, K.W, 110));
      },
      over: (K) => G(K.rect(K.lin([[0, '#5fd0e8', 0.6], [0.4, '#c8e05a', 0.25], [1, '#1e7a2c', 0.6]])), 'style="mix-blend-mode:soft-light"'),
    },

    mystery: {
      name: 'Mystery', pal: ['#02040b', '#10264f', '#3e6da6', '#9fb9cf', '#f3ead3'], edge: 0.6,
      draw(K) {
        let b = K.rect(K.lin([[0, 40], [0.5, 120], [0.72, 150], [1, 40]])) + K.surface({ y: 0, h: 560, f: [0.0035, 0.006], s: 30, el: 46, az: 300, v: 200, fill: K.lin([[0, 0, 0.9], [0.7, 0, 0.5], [1, 0, 0]], 0, 0, 0, 560) });
        // Street of tall houses closing on the far end
        const house = (x0, x1, y0, y1, g0, g1, v) => { const f = [[x0, y0], [x1, y1], [x1, g1], [x0, g0]]; return P(poly(f), v) + P(cells(f, 4, 6, 0.3, 0.26), v * 0.55) + P(cells(f, 4, 6, 0.3, 0.26, (i, j) => j > 1 && K.r() < 0.16), 215); };
        const haze = (y = 300, a = 0.8) => K.vapour({ y, h: 900 - y, v: 176, f: [0.0035, 0.009], a, k: 2.8, b: 0.6, end: 0.25, mid: 0.55 });
        b += K.glow(322, 520, 330, 236, 0.95);
        b += house(238, 176, 372, 318, 612, 628, 122) + house(392, 452, 380, 330, 612, 628, 118) + haze(330, 0.6);
        b += house(176, 74, 316, 206, 628, 664, 82) + P('M176 318L160 262L120 214L74 208Z', 82) + house(452, 562, 326, 216, 628, 668, 76) + P('M452 328L486 250L562 218Z', 76) + haze(340, 0.55);
        b += house(74, -130, 206, 10, 664, 740, 44) + house(562, 780, 214, 4, 668, 750, 38);
        if (K.x0 < -100) b += house(-130, -540, 60, -160, 740, 890, 22) + house(780, 1190, 40, -160, 750, 900, 20);
        // Wet cobbles
        b += K.surface({ y: 600, h: 300, f: [0.016, 0.07], o: 3, s: 34, el: 26, az: 270, v: 170, fill: K.lin([[0, 0, 0], [0.2, 0, 0.75], [1, 0, 1]], 0, 600, 0, 900) }) + K.rect(K.lin([[0, 30, 0], [1, 8, 0.8]], 0, 640, 0, 900), K.x0, 640, K.W, 260) + G(K.glow(400, 730, 90, 255, 0.85, 190), 'style="mix-blend-mode:screen"');
        // Lamp
        b += G(P('M431 706L434 330L441 330L444 706L452 716L423 716ZM420 330L455 330L451 322L424 322ZM418 262L457 262L451 322L424 322ZM412 262L437 236L463 262Z', 16) + P('M424 267L451 267L446 318L429 318Z', 255), K.solid({ rim: [-2, 1, 1], rv: 190, vol: 0.2, vb: 3 }, 400, 220, 80, 510)) + K.glow(437, 292, 230, 255, 0.95) + K.glow(437, 292, 60, 255, 1);
        // The other one, waiting under the lamp
        const far = person({ x: 366, y: 726, h: 236, side: 1, armR: [16, 40], armL: [6, 26], v: 14 });
        b += G(far.el + wear.coat(far, 52, 8, 2, 14) + wear.fedora(far, 1, 12), K.solid({ goo: 1.4, rough: 3, vol: 0.4, vb: 5, az: 320, rim: [3, -3, 2], rv: 240 }, 300, 460, 140, 280)) + G(P('M352 726L380 726L352 900L262 900Z', K.lin([[0, 0, 0.75], [1, 0, 0.1]], 0, 726, 0, 900)), K.blur(5, 230, 710, 180, 200));
        b += haze(560, 0.75);
        // Close to us, in profile: hat, turned collar, heavy coat
        const me = { J: { head: [142, 420] }, u: 17.4, ang: 2 };
        const near = at(142, 420, 17.4, P(PROFILE, 6), 2) + wear.fedora(me, 1, 3) + P('M-90 910C-96 800-74 690-20 634C10 604 44 588 62 562C74 534 86 516 112 508L150 548L196 552L214 566C232 590 226 616 250 634C300 668 322 742 328 910Z', 7) + P('M58 590C54 546 66 512 92 498C100 540 128 566 170 572L206 556C224 574 232 606 224 640C170 640 110 632 58 590Z', 14);
        b += G(near, K.solid({ goo: 1.6, rough: 5, rf: 0.04, vol: 0.5, vb: 14, vs: 22, az: 335, el: 9, tex: 0.6, tf: [0.03, 0.03], rim: [6, -4, 4], rv: 226, ra: 0.9 }, -100, 230, 450, 670));
        return b + K.vapour({ y: 640, h: 260, v: 150, f: [0.004, 0.012], a: 0.4, k: 3.4, b: 0.46, end: 0.7, mid: 0.8 });
      },
    },

    fantasy: {
      name: 'Fantasy', pal: ['#030a12', '#0d3a4e', '#3f8d96', '#aad6cb', '#fbf7e0'], edge: 0.55,
      draw(K) {
        let b = K.rect(K.lin([[0, 34], [0.45, 96], [0.75, 150], [1, 80]])) + P(specks(K, Math.round(K.W / 6), K.x0, 0, K.W, 420, 0.5, 1.6), 235, 'opacity=".8"');
        b += K.glow(372, 268, 460, 220, 0.7);
        const moon = K.rad(330, 220, 300, [[0, 252], [0.6, 226], [1, 150]]);
        b += `<circle cx="372" cy="268" r="196" fill="${moon}"/>` + K.surface({ x: 176, y: 72, w: 392, h: 392, f: [0.009, 0.009], o: 4, s: 11, el: 58, az: 230, a: 0.55, blend: 'multiply', fill: K.rad(372, 268, 196, [[0, 0, 1], [0.985, 0, 1], [1, 0, 0]]) }) + K.vapour({ y: 60, h: 420, v: 210, f: [0.003, 0.011], a: 0.42, k: 3.4, b: 0.48 });
        b += P(ridge(K, [[-520, 520], [-300, 400], [-120, 540], [60, 430], [170, 520], [330, 560], [470, 470], [600, 560], [780, 420], [980, 540], [1120, 470]], 0.26), 128) + K.vapour({ y: 420, h: 300, v: 200, f: [0.003, 0.01], a: 0.85, k: 2.6, b: 0.6 });
        // Castle on its crag
        const tw = (x, w, top, base, roof = 1.9, v = 34) => P(`M${x - w} ${base}L${x - w} ${top}L${x - w - 3} ${top}L${x - w - 3} ${top - 7}L${x + w + 3} ${top - 7}L${x + w + 3} ${top}L${x + w} ${top}L${x + w} ${base}Z`, v) + (roof ? P(`M${x - w - 4} ${top - 7}Q${x - w * 0.35} ${top - w * roof * 0.9} ${x} ${top - w * roof * 2}Q${x + w * 0.35} ${top - w * roof * 0.9} ${x + w + 4} ${top - 7}Z`, v - 8) : P(Array.from({ length: 5 }, (_, i) => `M${n(x - w - 3 + i * (2 * w + 6) / 4.6)} ${top - 7}v-7h${n(w * 0.26)}v7z`).join(''), v));
        const crag = ridge({ ...K, x0: 0, x1: 0 }, [[-60, 900], [-30, 800], [12, 690], [36, 610], [66, 560], [196, 552], [226, 600], [262, 660], [300, 760], [352, 900]], 0.3);
        const keep = tw(60, 9, 470, 590) + tw(92, 13, 420, 590) + tw(132, 20, 350, 590, 2.1) + tw(172, 12, 404, 590, 2.2) + tw(200, 9, 476, 600) + tw(150, 8, 300, 400, 2.4) + tw(112, 7, 372, 460, 2.6) + tw(78, 26, 512, 600, 0) + tw(184, 26, 520, 600, 0);
        b += G(P(crag, 40) + keep, K.solid({ rough: 3, vol: 0.62, vb: 5, vs: 16, az: 330, el: 12, tex: 1, tf: [0.03, 0.016], rim: [3, -1, 1.5], rv: 226 }, -60, 220, 420, 690));
        b += P([[88, 452], [129, 392], [139, 440], [170, 448], [148, 330], [60, 508], [120, 500], [186, 552]].map(([x, y]) => `M${x} ${y}h5v9h-5z`).join(''), 255) + K.glow(134, 420, 90, 255, 0.35);
        b += K.vapour({ y: 560, h: 340, v: 196, f: [0.0035, 0.01], a: 0.9, k: 2.8, b: 0.58, mid: 0.4 });
        // Dragon
        const body = limb([-118, -36, 7], [-96, -34, 8], [-74, -20, 9], [-50, -4, 13], [-18, 4, 18], [18, 6, 16], [50, 14, 11], [82, 30, 8], [118, 40, 5.5], [152, 34, 4], [180, 18, 2.6], [200, 0, 1.5]) + 'M194 6L218-18L210 8ZM-122-44C-134-46-152-40-166-28L-148-28L-162-20C-148-16-130-20-116-28ZM-120-42L-96-62L-108-40ZM-112-40L-82-54L-100-34Z' + limb([-14, 14, 9], [-4, 34, 6], [-20, 46, 4], [-30, 44, 2]) + limb([24, 12, 8], [40, 34, 5], [28, 48, 3], [18, 48, 2]) + 'M-70-28L-62-40L-56-20ZM-46-16L-36-32L-28-14ZM-14-12L-2-28L6-10ZM22-8L32-22L38-4Z';
        const w1 = P('M-34-8C-30-54-16-100 6-132C54-160 124-170 196-146Q146-122 164-66Q112-78 104-20Q68-38 40 12Z', 26), w2 = P('M-46-10C-60-58-74-96-66-138C-98-172-140-186-200-172Q-152-146-158-98Q-116-104-108-54Q-84-50-66-8Z', 48);
        const veins = L('M6-132Q90-120 164-66M6-132Q66-80 104-20M6-132Q30-60 40 12M-66-138Q-120-130-158-98M-66-138Q-96-100-108-54', 8, 3, 'opacity=".8"');
        b += G(at(392, 236, 0.94, w2 + P(body, 14) + w1 + veins, -10), K.solid({ rough: 3, vol: 0.4, vb: 5, vs: 10, az: 250, rim: [2, -3, 1.6], rv: 235, ra: 0.7 }, 170, 30, 430, 330));
        b += birds([[250, 402, 8], [272, 392, 6], [232, 420, 6]]);
        // The traveller
        b += G(P(ridge(K, [[-520, 860], [-200, 800], [60, 830], [260, 812], [380, 742], [450, 716], [520, 724], [620, 800], [760, 780], [1120, 850]], 0.2), 12) + (K.x0 < 0 ? P(pine(K, -330, 850, 260) + pine(K, -410, 860, 330) + pine(K, -240, 830, 190) + pine(K, 900, 840, 280) + pine(K, 990, 850, 350) + pine(K, 800, 810, 180), 10) : ''), K.solid({ rough: 6, vol: 0.4, vb: 6, vs: 16, az: 280, tex: 1, tf: [0.03, 0.05], rim: [0, -3, 2], rv: 190, ra: 0.6 }, K.x0, 480, K.W, 420));
        const t = person({ x: 462, y: 726, h: 196, side: -1, lean: -4, armR: [-50, -92], armL: [-10, -20], legL: [-12, 4], legR: [14, 22], v: 8 });
        b += G(t.el + P(blob([[t.J.head[0] - 14, t.J.head[1] - 6], [t.J.head[0] + 2, t.J.head[1] - 21], [t.J.head[0] + 17, t.J.head[1] - 2], [t.J.sh[0] + 26, t.J.sh[1] + 14], [492, 610], [536, 672], [566, 704], [520, 700], [498, 722], [470, 706], [444, 700], [438, 620], [t.J.sh[0] - 18, t.J.sh[1] + 8]]), 10) + L(`M${n(t.J.haR[0])} ${n(t.J.haR[1] - 80)}L${n(t.J.haR[0] - 4)} 736`, 8, 5), K.solid({ goo: 1.2, rough: 4, vol: 0.5, vb: 6, az: 250, rim: [-3, -3, 2], rv: 236 }, 380, 500, 210, 250)) + K.glow(t.J.haR[0], t.J.haR[1] - 84, 80, 255, 0.95) + `<circle cx="${n(t.J.haR[0])}" cy="${n(t.J.haR[1] - 84)}" r="6" fill="#fff"/>`;
        return b + K.vapour({ y: 700, h: 200, v: 120, f: [0.004, 0.014], a: 0.55, k: 3.4, b: 0.46, end: 0.7, mid: 0.7 });
      },
      over: (K) => G(K.rect(K.lin([[0, '#6a4bd0', 0.55], [0.5, '#2bb6b0', 0.15], [1, '#0a3b52', 0.5]])), 'style="mix-blend-mode:soft-light"'),
    },

    horror: {
      name: 'Horror', pal: ['#050101', '#3d0606', '#9c1a12', '#dd6a4a', '#ffdcc0'], edge: 0.72,
      draw(K) {
        // Someone behind wet glass: the body lost in the fog, the palms sharp against the pane.
        let b = K.rect(14) + K.glow(300, 330, 700, 235, 1, 660) + K.glow(300, 240, 300, 255, 0.6);
        const q = person({ x: 300, y: 1240, h: 1060, armL: [-46, -164], armR: [42, 162], b: 0.9, bow: 7, v: 6 });
        const hair = P(blob([[214, 320], [232, 228], [306, 190], [384, 232], [402, 330], [414, 450], [390, 560], [366, 470], [356, 380], [300, 300], [262, 380], [246, 480], [222, 590], [196, 470]]), 0);
        b += G(q.el + hair, K.blur(15, K.x0, 0, K.W, 900));
        b += G(oval(276, 322, 15, 11, 0) + oval(338, 326, 15, 11, 0) + oval(310, 392, 17, 30, 0), `opacity=".85" ${K.blur(9, 220, 280, 180, 170)}`);
        b += K.surface({ f: [0.05, 0.035], o: 3, s: 12, el: 55, az: 270, a: 0.5, blend: 'multiply', v: 255 }) + K.vapour({ v: 200, f: [0.006, 0.004], a: 0.26, k: 3, b: 0.55, fill: 190 });
        // Hands: palm, thumb and four fingers pressed flat
        const hand = (x, y, s, rot, f) => at(x, y, s, P(limb([-15, 26, 15], [-17, -8, 11]) + limb([0, 28, 17], [0, -10, 12]) + limb([15, 28, 14], [16, -4, 10]) + limb([-6, 52, 19], [-2, 92, 17], [10, 560, 34]), 2) + P([[-19, -14, -29, -56, -33, -82, 8.4], [-6, -18, -8, -66, -9, -98, 8.8], [8, -16, 13, -62, 16, -90, 8.4], [19, -8, 30, -44, 37, -66, 7.2]].map(([a, c, d, e, g, h, w]) => limb([a, c, w], [d, e, w * 0.92], [g, h, w * 0.86])).join('') + limb([-20, 34, 11], [-42, 10, 9], [-58, -14, 7.6]), 2) + [[-33, -84], [-9, -100], [16, -92], [37, -68], [-59, -17]].map(([a, c]) => oval(a, c, 6.4, 8.6, 58, 0, 'opacity=".8"')).join('') + oval(-3, 24, 17, 20, 34, 0, 'opacity=".6"'), rot, f);
        const f1 = K.solid({ goo: 2.4, rough: 3, vol: 0.5, vb: 7, vs: 12, az: 265, el: 14, tex: 0.7, tf: [0.06, 0.06] }, 20, 330, 240, 570), f2 = K.solid({ goo: 2.4, rough: 3, vol: 0.5, vb: 7, vs: 12, az: 265, el: 14, tex: 0.7, tf: [0.06, 0.06] }, 350, 290, 250, 610);
        b += G(hand(140, 520, 1.12, -9, true), f1) + G(hand(470, 476, 1.12, 11, false), f2);
        // Smears below the fingers, running drops
        b += G(L('M104 610Q100 700 106 800M140 640Q136 740 142 830M176 610Q178 700 172 770M440 560Q444 680 438 790M474 590Q478 700 474 850M508 560Q506 650 512 720', 210, 9, 'opacity=".22"'), K.blur(4, 60, 540, 500, 340));
        let run = '', drops = ''; for (let i = 0; i < K.W / 26; i++) { const x = K.rnd(K.x0, K.x1), y = K.rnd(0, 620), l = K.rnd(60, 330), w = K.rnd(-5, 5); run += `M${n(x)} ${n(y)}q${n(w)} ${n(l * 0.3)} 0 ${n(l * 0.55)}t${n(w * 0.6)} ${n(l * 0.45)}`; drops += dot(x + w * 0.6, y + l, K.rnd(2.4, 4.6)); }
        b += L(run, 0, 3.4, 'opacity=".5"') + L(run, 235, 1.1, 'opacity=".5" transform="translate(1.8 0)"') + P(drops, 235, 'opacity=".7"') + P(specks(K, Math.round(K.W / 3), K.x0, 0, K.W, 900, 0.8, 2.6), 225, 'opacity=".4"');
        return b + K.rect(K.lin([[0, 0, 0.55], [0.3, 0, 0], [0.72, 0, 0], [1, 0, 0.85]]));
      },
    },

    romance: {
      name: 'Romance', pal: ['#17040f', '#6c1f3f', '#d9606b', '#fbb487', '#fff2d2'], edge: 0.4,
      draw(K) {
        let b = K.rect(K.lin([[0, 92], [0.35, 158], [0.62, 220], [0.635, 118], [1, 44]])) + K.vapour({ y: 0, h: 520, v: 232, f: [0.0024, 0.011], a: 0.75, k: 3.4, b: 0.5 }) + K.vapour({ y: 60, h: 460, v: 86, f: [0.003, 0.015], a: 0.5, k: 4, b: 0.38 });
        b += K.glow(306, 480, 430, 255, 0.95) + `<circle cx="312" cy="420" r="104" fill="#fff"/>`;
        b += P(ridge(K, [[-520, 540], [-260, 500], [-60, 548], [90, 566], [600, 568], [760, 520], [960, 548], [1120, 510]], 0.1, 574), 120);
        // Sea with the sun's path on it
        b += K.rect(K.lin([[0, 168], [0.3, 110], [1, 58]], 0, 571, 0, 800), K.x0, 571, K.W, 330) + K.surface({ y: 571, h: 240, f: [0.008, 0.09], o: 3, s: 30, el: 32, v: 190, a: 0.6, fill: K.lin([[0, 0, 0.3], [0.3, 0, 1], [1, 0, 1]], 0, 571, 0, 811) }) + K.vapour({ y: 571, h: 250, f: [0.012, 0.13], o: 3, k: 7, b: 0.52, fill: K.rad(306, 600, 210, [[0, 255, 1], [0.4, 255, 0.85], [1, 255, 0]], 330) });
        const beach = `M${K.x0 - 9} 800C100 772 320 806 480 786S800 780 ${K.x1 + 9} 800L${K.x1 + 9} 910L${K.x0 - 9} 910Z`;
        b += P(beach, K.lin([[0, 120], [0.18, 52], [1, 14]], 0, 780, 0, 900)) + L(`M${K.x0 - 9} 800C100 772 320 806 480 786S800 780 ${K.x1 + 9} 800`, 240, 3, 'opacity=".7"') + K.surface({ y: 790, h: 110, f: [0.03, 0.12], o: 3, s: 12, el: 20, a: 0.35, v: 180, blend: 'screen', fill: K.lin([[0, 0, 0], [0.4, 0, 1], [1, 0, 0.3]], 0, 790, 0, 900) });
        // The couple, forehead to forehead
        const he = person({ x: 250, y: 842, h: 500, side: 1, lean: 2, bow: 12, armR: [6, 76, 70], armL: [0, 64, 70], legL: [-7, -5], legR: [7, -3], b: 1.04, v: 14 });
        const she = person({ x: 366, y: 842, h: 462, side: -1, lean: -3, bow: 4, armR: [-44, -142, -150], armL: [-36, -132, -150], legL: [-3, 1], legR: [6, 17], b: 0.8, v: 14 });
        const sh = she.J.sh, p = she.J.pelvis, dress = P(blob([[sh[0] - 15, sh[1] + 2], [sh[0] + 14, sh[1] + 2], [sh[0] + 24, sh[1] + 40], [p[0] + 15, p[1] - 44], [p[0] + 32, p[1] + 10], [p[0] + 66, p[1] + 78], [p[0] + 128, p[1] + 128], [p[0] + 104, p[1] + 148], [p[0] + 60, p[1] + 146], [p[0] + 22, p[1] + 158], [p[0] - 26, p[1] + 148], [p[0] - 28, p[1] + 60], [p[0] - 25, p[1]], [p[0] - 14, p[1] - 50], [sh[0] - 26, sh[1] + 42]]), 20);
        const hh = she.J.head, hair = P(blob([[hh[0] - 20, hh[1] - 24], [hh[0] - 4, hh[1] - 38], [hh[0] + 28, hh[1] - 30], [hh[0] + 38, hh[1] + 8], [hh[0] + 58, hh[1] + 52], [hh[0] + 104, hh[1] + 78], [hh[0] + 74, hh[1] + 86], [hh[0] + 92, hh[1] + 116], [hh[0] + 44, hh[1] + 102], [hh[0] + 20, hh[1] + 66], [hh[0] + 6, hh[1] + 22], [hh[0] - 2, hh[1] - 8]]), 10);
        const h1 = he.J.head, cut = at(h1[0], h1[1], he.u, P('M-6.8 2.4C-7.8-1.2-7.2-6.4-3.2-7.8C.6-9 5.2-7.6 5.9-4.2C4.4-5 2.2-4.8 1-3C.4-1.6-.6-1.4-1 .4C-2 2.4-4 5-6.8 2.4Z', 8), he.ang);
        const shirt = P(blob([[he.J.sh[0] - 32, he.J.sh[1] + 4], [he.J.sh[0] + 8, he.J.sh[1] - 16], [he.J.sh[0] + 36, he.J.sh[1] + 10], [he.J.sh[0] + 38, he.J.sh[1] + 70], [he.J.pelvis[0] + 30, he.J.pelvis[1] + 16], [he.J.pelvis[0] - 34, he.J.pelvis[1] + 18], [he.J.pelvis[0] - 30, he.J.pelvis[1] - 50]]), 18);
        const pair = he.el + shirt + cut + she.el + dress + hair;
        b += G(G(pair, 'transform="translate(0 1690) scale(1 -1)"'), `opacity=".5" ${K.blur(4, 120, 840, 420, 70)}`);
        b += G(pair, K.solid({ goo: 0.9, rough: 2, vol: 0.4, vb: 8, vs: 13, az: 270, el: 9, tex: 0.5, tf: [0.05, 0.012], rim: [0, -2, 2.4], rv: 250, ra: 0.55 }, 130, 310, 400, 545));
        b += K.glow(306, 440, 250, 255, 0.36) + birds([[132, 250, 15], [170, 226, 11], [106, 282, 10], [462, 196, 9]], 70);
        return b + G(P(specks(K, 22, K.x0, 100, K.W, 800, 5, 20), 255, 'opacity=".13"'), K.blur(2.5));
      },
      over: (K) => G(K.rect(K.lin([[0, '#7a2ea8', 0.6], [0.5, '#ff8a5a', 0.1], [1, '#5a1050', 0.55]])), 'style="mix-blend-mode:soft-light"'),
    },

    thriller: {
      name: 'Thriller', pal: ['#010606', '#0b2f2c', '#2f7a63', '#b4c882', '#fdfbd2'], edge: 0.62,
      draw(K) {
        const c = [318, 418]; let b = K.rect(10);
        // Tunnel: rings from us to the light
        b += (() => { let s = ''; for (let i = 0; i < 15; i++) { const z = 62 * Math.pow(1.25, 14 - i), k = i / 14, fl = c[1] + z * 0.44; const arch = `M${n(c[0] - z)} ${n(fl)}L${n(c[0] - z)} ${n(c[1] - z * 0.1)}A${n(z)} ${n(z)} 0 0 1 ${n(c[0] + z)} ${n(c[1] - z * 0.1)}L${n(c[0] + z)} ${n(fl)}Z`; s += P(arch, 12 + 150 * Math.pow(k, 2.1)) + L(arch, 34 + 200 * Math.pow(k, 1.5), n(Math.max(1, z * 0.022)), 'opacity=".65"') + (i % 2 ? P(`M${n(c[0] - z * 0.17)} ${n(c[1] - z * 1.09)}h${n(z * 0.34)}l${n(-z * 0.03)} ${n(z * 0.045)}h${n(-z * 0.28)}z`, 255) : ''); } return s; })();
        b += K.surface({ y: 0, h: 620, f: [0.03, 0.02], o: 4, s: 22, el: 40, blend: 'multiply', a: 0.75, fill: 0 });
        b += K.glow(c[0], c[1], 90, 255, 1) + K.glow(c[0], c[1], 330, 246, 0.85);
        // Wet floor
        b += P(`M${c[0] - 62} ${c[1] + 27}L${c[0] + 62} ${c[1] + 27}L${c[0] + 1100} 940L${c[0] - 1100} 940Z`, K.lin([[0, 215], [0.25, 104], [1, 16]], 0, 445, 0, 900)) + K.surface({ y: 446, h: 454, f: [0.012, 0.06], o: 4, s: 30, el: 30, v: 210, blend: 'multiply', a: 0.85, fill: K.lin([[0, 0, 0], [0.2, 0, 1], [1, 0, 1]], 0, 446, 0, 900) }) + K.vapour({ y: 450, h: 450, f: [0.02, 0.07], o: 3, k: 6, b: 0.46, a: 0.7, fill: K.rad(c[0], 500, 220, [[0, 255, 1], [0.5, 255, 0.45], [1, 255, 0]], 420) });
        // The one in the light, not hurrying
        const chase = person({ x: 332, y: 470, h: 118, armL: [-10, -6], armR: [12, 8], legL: [-9, -4], legR: [9, 5], v: 8 });
        b += G(chase.el + wear.coat(chase, 50, 10, 0, 8), K.solid({ goo: 0.8, rim: [0, -1, 1], rv: 240 }, 280, 330, 100, 150)) + P('M322 470L346 470L420 760L250 760Z', K.lin([[0, 0, 0.6], [1, 0, 0]], 0, 470, 0, 760));
        // The one running at us
        const run = person({ x: 176, y: 800, h: 440, side: 1, lean: 17, bow: -6, armL: [-58, 34, 44], armR: [46, 142, 150], legL: [-26, -92, -20], legR: [46, -14, 84], b: 1.02, v: 6 });
        const s = run.J.sh, u = run.u, jac = P(blob([[s[0] - 26, s[1] - 4], [s[0] + 2, s[1] - 18], [s[0] + 30, s[1] + 8], [s[0] + 24, s[1] + 70], [run.J.pelvis[0] + 30, run.J.pelvis[1] + 6], [run.J.pelvis[0] - 2, run.J.pelvis[1] + 16], [run.J.pelvis[0] - 62, run.J.pelvis[1] + 14], [run.J.pelvis[0] - 74, run.J.pelvis[1] - 6], [run.J.pelvis[0] - 36, run.J.pelvis[1] - 40]]), 9);
        b += G(P('M196 802L260 802L380 930L-120 930Z', K.lin([[0, 0, 0.85], [1, 0, 0.3]], 0, 800, 0, 900)), K.blur(8, -140, 780, 600, 120));
        b += G(run.el + jac + at(run.J.head[0], run.J.head[1], u, P('M-6.4 2.4C-9-.6-9.6-4-7-6.6C-3.6-9.4 3.6-9 5.6-5.2C4-5.4 2-4.8 1-3C.4-1.6-.6-1.4-1 .4C-2 2.6-4.4 4-6.4 2.4Z', 3), run.ang), K.solid({ goo: 2, rough: 5, vol: 0.34, vb: 8, vs: 14, az: 265, el: 9, tex: 0.6, rim: [4, -5, 2.6], rv: 252, ra: 0.95 }, 0, 310, 400, 510));
        return b + K.vapour({ y: 300, h: 600, v: 190, f: [0.004, 0.009], a: 0.32, k: 3, b: 0.5 });
      },
    },

    drama: {
      name: 'Drama', pal: ['#0a0706', '#3b2a2b', '#8a6a63', '#d8bfa4', '#fff6e4'], edge: 0.6,
      draw(K) {
        let b = K.rect(K.lin([[0, 34], [0.7, 58], [0.71, 40], [1, 20]])) + K.surface({ y: 0, h: 640, f: [0.01, 0.012], o: 4, s: 14, el: 40, v: 90, a: 0.5, blend: 'screen' });
        // Tall window, sheer curtain, city haze outside
        const wx = 40, wy = 40, ww = 300, wh = 520;
        b += K.glow(190, 300, 520, 200, 0.55) + K.rect(K.lin([[0, 238], [0.6, 255], [1, 205]], 0, wy, 0, wy + wh), wx, wy, ww, wh) + G(P(ridge({ ...K, x0: wx, x1: wx + ww }, [[wx, 430], [90, 400], [150, 452], [230, 410], [300, 440], [wx + ww, 420]], 0.1, wy + wh), 208), '');
        b += P(`M${wx - 14} ${wy - 14}h${ww + 28}v${wh + 28}h${-ww - 28}zM${wx} ${wy}v${wh}h${ww}v${-wh}z`, 26, 'fill-rule="evenodd"') + P(`M${wx + 96} ${wy}h8v${wh}h-8zM${wx + 197} ${wy}h8v${wh}h-8zM${wx} ${wy + 168}h${ww}v8h${-ww}zM${wx} ${wy + 344}h${ww}v8h${-ww}z`, 30) + K.rect(20, wx - 26, wy + wh + 6, ww + 52, 16);
        const curtain = (x, w, f) => { let s = ''; for (let i = 0; i < 9; i++) { const a = x + (i / 9) * w; s += P(`M${n(a)} 12C${n(a + 3)} 200 ${n(a - 5 * f)} 420 ${n(a + 2 * f)} 640L${n(a + w / 9 + 6)} 640C${n(a + w / 9 - 2)} 420 ${n(a + w / 9 + 4)} 200 ${n(a + w / 9)} 12Z`, i % 2 ? 74 : 112, 'opacity=".93"'); } return s; };
        b += G(curtain(-34, 92, 1) + curtain(322, 84, -1), K.solid({ rough: 5, rf: 0.02, vol: 0.2, vb: 3 }, -60, 0, 500, 660));
        // Floor and the light thrown across it
        b += K.rect(K.lin([[0, 46], [1, 22]], 0, 640, 0, 900), K.x0, 640, K.W, 260) + L(Array.from({ length: 40 }, (_, i) => `M${n(300 + (i - 20) * 56)} 642L${n(300 + (i - 20) * 110)} 900`).join(''), 10, 2, 'opacity=".6"');
        const pane = [[0, 0.31], [0.35, 0.65], [0.69, 1]].flatMap(([a, c]) => [[0, 0.3], [0.36, 0.64], [0.7, 1]].map(([e, g]) => { const m = plane([[196, 676], [430, 676], [640, 884], [300, 884]]); return poly([m(a, e), m(c, e), m(c, g), m(a, g)]); })).join('');
        b += G(P(pane, 250, 'opacity=".85"'), K.blur(3.5, 150, 650, 540, 250));
        // Someone on a chair, head down
        const q = person({ x: 446, y: 674, pin: 'pelvis', h: 520, side: -1, lean: -30, bow: -34, armR: [-14, -52, -30], armL: [-2, -44, -30], legL: [-84, 4], legR: [-76, 12], b: 1.02, v: 16 });
        const s = q.J.sh, h = q.J.head, u = q.u;
        const top = P(blob([[s[0] - 14, s[1] - 24], [s[0] + 26, s[1] - 20], [s[0] + 50, s[1] + 40], [q.J.pelvis[0] + 40, q.J.pelvis[1] - 50], [q.J.pelvis[0] + 42, q.J.pelvis[1] + 22], [q.J.pelvis[0] - 34, q.J.pelvis[1] + 20], [q.J.pelvis[0] - 40, q.J.pelvis[1] - 50], [s[0] - 24, s[1] + 40]]), 22);
        const hair = at(h[0], h[1], u, P('M6.4 3.2C8.4 0 8-6 3.8-7.8C0-9.2-5-7.6-5.6-4.2C-4.4-4.4-2.2-4.6-1-2.8C-.4-1.4.6-1.2 1 .6C2 3 5 5.2 6.4 3.2Z', 8), q.ang);
        const chair = P('M388 634L500 634L500 648L388 648ZM394 648L404 648L400 770L391 770ZM488 648L498 648L504 770L495 770ZM492 470L501 468L506 640L496 640ZM494 474L506 474L506 492L495 492ZM495 520L507 520L507 534L496 534Z', 10);
        b += G(P('M330 836L520 836L640 905L420 905Z', 0), `opacity=".75" ${K.blur(8, 300, 820, 380, 90)}`) + G(at(0, 62, 1, chair), K.solid({ vol: 0.4, vb: 3, az: 200, rim: [-2, -1, 1], rv: 210 }, 370, 500, 150, 350));
        b += G(q.el + top + hair, K.solid({ goo: 2.2, rough: 4, vol: 0.62, vb: 10, vs: 18, az: 200, el: 10, tex: 0.55, tf: [0.02, 0.05], rim: [-5, -4, 3], rv: 248, ra: 0.9 }, 190, 330, 360, 560));
        // Light through the air
        b += G([[wx, 100], [wx + 104, 100], [wx + 205, 95]].map(([x, w], i) => P(`M${x} ${wy}L${x + w} ${wy}L${x + w + 330} 900L${x + 210} 900Z`, K.lin([[0, 255, 0.4], [0.6, 255, 0.12], [1, 255, 0.02]], x, wy, x + 240, 900))).join(''), `opacity=".8" ${K.blur(9, 0, 0, 760, 900)}`);
        return b + G(P(specks(K, 70, 60, 120, 520, 700, 0.8, 2.6), 255, 'opacity=".55"'), K.blur(0.6, 0, 100, 620, 760));
      },
    },

    scifi: {
      name: 'Sci-Fi', pal: ['#01050c', '#07324a', '#1f8aa0', '#8fe0d6', '#f6fff4'], edge: 0.55,
      draw(K) {
        let b = K.rect(K.lin([[0, 8], [0.4, 34], [0.68, 110], [1, 40]])) + K.vapour({ v: 96, f: [0.0028, 0.0045], a: 0.6, k: 3, b: 0.45, y: 0, h: 640 }) + P(specks(K, Math.round(K.W / 2.4), K.x0, 0, K.W, 600, 0.4, 1.5), 255, 'opacity=".85"') + P(specks(K, 12, K.x0, 0, K.W, 460, 1.6, 2.6), 255);
        // Ringed planet: back half of the ring, globe with bands and a shadowed side, front half
        const X = 356, Y = 292, R = 188, ring = (up) => G([[1.95, 9, 150], [1.78, 20, 215], [1.55, 24, 178], [1.36, 8, 120]].map(([q, w, v]) => `<path d="M${n(-R * q)} 0A${n(R * q)} ${n(R * q * 0.2)} 0 0 ${up ? 1 : 0} ${n(R * q)} 0" fill="none" stroke="${col(v)}" stroke-width="${w}" opacity=".85"/>`).join(''), `transform="translate(${X} ${Y}) rotate(-17)"`);
        b += K.glow(X - 40, Y - 20, 420, 170, 0.5) + ring(true) + `<circle cx="${X}" cy="${Y}" r="${R}" fill="${K.rad(X - 90, Y - 80, 330, [[0, 255], [0.35, 205], [0.68, 96], [0.9, 22], [1, 12]])}"/>` + G(K.surface({ x: X - R, y: Y - R, w: 2 * R, h: 2 * R, f: [0.004, 0.034], o: 4, s: 26, el: 48, az: 260, a: 0.62, blend: 'multiply', fill: K.rad(X, Y, R, [[0, 0, 1], [0.985, 0, 1], [1, 0, 0]]) }), '') + `<circle cx="${X}" cy="${Y}" r="${R - 1}" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="420 900" stroke-dashoffset="-560" opacity=".8" ${K.blur(1.2, X - R - 9, Y - R - 9, 2 * R + 18, 2 * R + 18)}/>` + ring(false);
        b += `<circle cx="96" cy="150" r="30" fill="${K.rad(86, 138, 44, [[0, 240], [0.6, 120], [1, 26]])}"/>`;
        // Land
        b += K.glow(320, 640, 620, 215, 0.75, 170) + P(ridge(K, [[-520, 600], [-360, 500], [-220, 590], [-40, 560], [40, 486], [100, 590], [300, 622], [470, 600], [560, 520], [640, 600], [820, 480], [960, 590], [1120, 540]], 0.34), 96) + K.vapour({ y: 520, h: 200, v: 190, f: [0.003, 0.014], a: 0.75, k: 2.8, b: 0.55 });
        // Something built, far off, with one light
        b += P('M474 640L486 452L494 430L502 452L514 640Z', 46) + P('M448 640L456 548L466 548L470 640ZM520 640L524 520L534 520L542 640Z', 54) + `<circle cx="494" cy="446" r="4" fill="#fff"/>` + K.glow(494, 446, 70, 255, 0.8);
        b += G(P(ridge(K, [[-520, 690], [-300, 640], [-80, 668], [80, 650], [240, 664], [420, 640], [560, 660], [760, 630], [1120, 680]], 0.12), 60), K.solid({ rough: 6, vol: 0.6, vb: 6, vs: 20, az: 235, el: 14, tex: 1.4, tf: [0.012, 0.05] }, K.x0, 600, K.W, 300)) + K.vapour({ y: 610, h: 160, v: 160, f: [0.003, 0.02], a: 0.5, k: 3, b: 0.5 });
        const rock = P(ridge(K, [[-520, 850], [-260, 800], [-60, 834], [90, 806], [200, 778], [330, 782], [440, 830], [600, 838], [800, 780], [1120, 860]], 0.16), 20);
        b += G(rock, K.solid({ rough: 8, vol: 0.75, vb: 6, vs: 22, az: 280, el: 12, tex: 1.5, tf: [0.02, 0.06], rim: [1, -4, 2], rv: 200, ra: 0.6 }, K.x0, 740, K.W, 160));
        // Astronaut, from behind
        const q = person({ x: 262, y: 792, h: 372, armL: [-22, -10], armR: [24, 12], legL: [-10, -4], legR: [10, 5], b: 1.62, nohead: true, v: 74 }), u = q.u, [hx, hy] = q.J.head;
        const suit = q.el + P(dot(q.J.haL[0], q.J.haL[1], 4.6 * u) + dot(q.J.haR[0], q.J.haR[1], 4.6 * u), 60) + `<circle cx="${n(hx)}" cy="${n(hy + 2 * u)}" r="${n(9.6 * u)}" fill="#606060"/>` + `<ellipse cx="${n(hx)}" cy="${n(hy + 11 * u)}" rx="${n(9 * u)}" ry="${n(2.6 * u)}" fill="#2a2a2a"/>`;
        const pack = `<rect x="${n(q.J.sh[0] - 11.4 * u)}" y="${n(q.J.sh[1] - 1 * u)}" width="${n(22.8 * u)}" height="${n(30 * u)}" rx="${n(4 * u)}" fill="#3c3c3c"/><rect x="${n(q.J.sh[0] - 8 * u)}" y="${n(q.J.sh[1] + 4 * u)}" width="${n(16 * u)}" height="${n(6 * u)}" rx="6" fill="#161616"/><path d="M${n(q.J.sh[0] - 7 * u)} ${n(q.J.sh[1] + 15 * u)}h${n(14 * u)}M${n(q.J.sh[0] - 7 * u)} ${n(q.J.sh[1] + 19 * u)}h${n(14 * u)}" stroke="#101010" stroke-width="4"/>` + L(`M${n(hx + 8 * u)} ${n(hy)}L${n(hx + 13 * u)} ${n(hy - 16 * u)}`, 60, 3);
        b += G(P('M240 792L300 792L190 905L60 905Z', 0), `opacity=".8" ${K.blur(7, 30, 780, 300, 120)}`);
        b += G(suit, K.solid({ goo: 2.6, lit: 1, rough: 4, vol: 0.6, vb: 9, vs: 14, az: 300, el: 12, tex: 0.7, tf: [0.02, 0.05], rim: [6, -4, 3], rv: 255, ra: 0.95 }, 130, 390, 270, 415)) + G(pack, K.solid({ vol: 0.7, vb: 4, az: 300, el: 12, rim: [3, -3, 1.6], rv: 250 }, 180, 380, 170, 260)) + P(dot(q.J.sh[0] + 5 * u, q.J.sh[1] + 7 * u, 3.4), 255) + K.glow(q.J.sh[0] + 5 * u, q.J.sh[1] + 7 * u, 26, 255, 0.8);
        return b + K.vapour({ y: 760, h: 140, v: 150, f: [0.004, 0.016], a: 0.4, k: 3.2, b: 0.46, end: 0.6, mid: 0.7 });
      },
    },

    animation: {
      name: 'Animation', pal: ['#190b3a', '#4a2a8c', '#c45aa0', '#ffb36b', '#fff6c9'], edge: 0.3, grain: 0.08,
      draw(K) {
        let b = K.rect(K.lin([[0, 44], [0.45, 116], [0.75, 214], [1, 170]])) + P(specks(K, Math.round(K.W / 9), K.x0, 0, K.W, 420, 0.8, 2.6), 255, 'opacity=".9"') + K.glow(430, 250, 380, 240, 0.7) + `<circle cx="438" cy="236" r="104" fill="${K.rad(410, 200, 170, [[0, 255], [0.7, 244], [1, 214]])}"/>` + P(dot(400, 210, 18) + dot(470, 270, 26) + dot(462, 184, 10), 214, 'opacity=".7"');
        // Plump clouds and round hills, lit like models
        const puff = (x, y, s, v) => P([[-70, 6, 30], [-36, -16, 42], [10, -30, 54], [56, -10, 40], [88, 8, 26], [0, 8, 40]].map(([a, c, q]) => dot(x + a * s, y + c * s, q * s)).join(''), v);
        const soft = (y, h, o) => K.solid({ goo: 3, vol: 0.5, vb: 16, vs: 34, az: 300, el: 16, tex: 0, rim: [3, -4, 4], rv: 255, ra: 0.5, ...o }, K.x0, y, K.W, h);
        b += G(puff(120, 330, 1.1, 150) + puff(560, 420, 0.9, 158) + (K.x0 < 0 ? puff(-300, 260, 1.4, 140) + puff(900, 270, 1.3, 146) : ''), `opacity=".92" ${soft(150, 370)}`);
        const hill = (cy, rx, ry, list, v) => P(list.map((x) => `M${n(x - rx)} 960A${rx} ${ry} 0 0 1 ${n(x + rx)} 960Z`).join(''), v);
        b += G(hill(0, 250, 400, [-420, -60, 330, 700, 1060], 128), soft(500, 400)) + G(hill(0, 330, 300, [-330, 90, 560, 980], 92) + P([[60, 690, 20], [92, 676, 26], [500, 700, 24], [540, 690, 18], [-210, 690, 26], [820, 720, 24]].map(([x, y, q]) => dot(x, y, q)).join(''), 70), soft(600, 300));
        b += G(hill(0, 560, 210, [280, -560, 1130], 52), soft(700, 200));
        // Tiny house with a warm window
        b += G(P('M70 690L70 650L58 652L92 616L126 652L114 650L114 690Z', 40) + P('M84 660h14v14h-14z', 255), K.solid({ rim: [2, -2, 1], rv: 240 }, 40, 600, 100, 100)) + K.glow(91, 667, 46, 255, 0.6);
        // Robot
        const metal = K.solid({ vol: 0.85, vb: 13, vs: 26, az: 305, el: 15, tex: 0, rim: [6, -5, 4], rv: 255, ra: 0.85 }, 110, 330, 380, 480);
        const body = P(limb([232, 640, 15], [176, 668, 12], [150, 716, 12]) + limb([350, 636, 15], [404, 600, 12], [420, 536, 12]) + limb([260, 712, 17], [258, 764, 17]) + limb([322, 712, 17], [324, 764, 17]), 74) + P('M222 780Q222 752 256 752Q286 752 286 780ZM296 780Q296 752 328 752Q360 752 360 780Z', 60) + `<rect x="222" y="588" width="138" height="138" rx="50" fill="#707070"/><rect x="196" y="424" width="190" height="150" rx="60" fill="#858585"/><rect x="270" y="560" width="42" height="40" fill="#4a4a4a"/>` + P(dot(192, 500, 19) + dot(390, 500, 19), 66) + L('M291 426L291 384', 74, 7) + P(dot(150, 724, 17) + dot(422, 526, 17), 88);
        b += G(oval(290, 786, 120, 12, 0), `opacity=".5" ${K.blur(7, 140, 760, 300, 50)}`) + G(body, metal);
        b += `<rect x="216" y="452" width="150" height="94" rx="42" fill="#0c0c0c"/>` + G(P(dot(258, 498, 17) + dot(324, 498, 17), 255) + L('M276 526Q291 538 306 526', 255, 5), K.solid({ rim: [0, 0, 0.1] }, 200, 440, 190, 120)) + K.glow(258, 498, 46, 255, 0.7) + K.glow(324, 498, 46, 255, 0.7) + P('M232 470Q248 456 276 456L262 466Q246 468 238 482Z', 255, 'opacity=".4"') + P(dot(291, 378, 11), 255) + K.glow(291, 378, 54, 255, 0.85) + G(P('M291 676C276 662 262 650 270 638C277 629 288 633 291 641C294 633 305 629 312 638C320 650 306 662 291 676Z', 250), '');
        // A butterfly on its finger
        b += at(432, 478, 1, P('M0 6C-10-22-40-34-46-16C-50 2-22 14 0 10C-16 18-26 34-12 38C0 40 2 22 0 8Z', 236) + P('M0 6C6-24 32-40 42-24C48-6 22 12 0 10C16 16 28 30 16 36C4 40-2 22 0 8Z', 252) + L('M0-4L0 26M0-4L-7-16M0-4L6-17', 30, 3), 16) + K.glow(432, 478, 90, 255, 0.4);
        b += G(P(grass(K, 905, 74, 90), 34), '') + [[90, 836], [150, 862], [430, 850], [510, 830], [-120, 850], [760, 846], [-330, 838], [930, 850]].map(([x, y]) => L(`M${x} ${y + 50}L${x} ${y}`, 40, 3) + P([0, 72, 144, 216, 288].map((a) => dot(x + Math.sin(a * D) * 8, y - Math.cos(a * D) * 8, 6)).join(''), 236) + P(dot(x, y, 5), 170)).join('');
        return b + G(P(specks(K, 26, K.x0, 420, K.W, 460, 1.6, 4), 255), 'opacity=".85"') + G(P(specks(K, 26, K.x0, 420, K.W, 460, 5, 13), 255), `opacity=".22" ${K.blur(3)}`);
      },
      over: (K) => G(K.rect(K.lin([[0, '#2b5cff', 0.6], [0.5, '#ff6aa8', 0.2], [1, '#22c7a0', 0.55]])), 'style="mix-blend-mode:soft-light"') + G(K.rect(K.lin([[0.5, '#12b886', 0], [1, '#12b886', 0.5]])), 'style="mix-blend-mode:color"'),
    },

    crime: {
      name: 'Crime', pal: ['#030409', '#1a2338', '#54607a', '#b9b6b0', '#fff8ea'], edge: 0.62,
      draw(K) {
        let b = K.rect(K.lin([[0, 12], [0.5, 52], [0.66, 66], [1, 18]]));
        // Wet night street, blocks either side
        const block = (f, v, c, q) => P(poly(f), v) + P(cells(f, c, q, 0.28, 0.26), v * 0.5) + P(cells(f, c, q, 0.28, 0.26, (i, j) => j < q - 2 && K.r() < 0.13), 190);
        b += K.glow(300, 520, 420, 150, 0.8) + block([[214, 210], [386, 210], [386, 590], [214, 590]], 44, 7, 12) + K.vapour({ y: 260, h: 360, v: 120, f: [0.004, 0.008], a: 0.7, k: 3, b: 0.55 });
        b += block([[-40, -140], [206, 170], [206, 596], [-40, 660]], 26, 7, 13) + block([[394, 150], [640, -160], [640, 660], [394, 596]], 24, 7, 13) + (K.x0 < -100 ? block([[-540, -340], [-60, -150], [-60, 664], [-540, 780]], 16, 9, 13) + block([[660, -170], [1140, -340], [1140, 780], [660, 664]], 15, 9, 13) : '');
        b += K.rect(K.lin([[0, 84], [0.3, 44], [1, 16]], 0, 592, 0, 900), K.x0, 592, K.W, 308) + K.surface({ y: 592, h: 308, f: [0.01, 0.06], o: 4, s: 28, el: 28, v: 150, a: 0.8, blend: 'screen', fill: K.lin([[0, 0, 0.2], [0.3, 0, 0.6], [1, 0, 0.35]], 0, 592, 0, 900) });
        // Patrol car facing us
        const car = P('M-122 24C-130-6-126-34-104-46L-84-52L-60-98C-50-108 50-108 60-98L84-52L104-46C126-34 130-6 122 24L116 40L84 40L82 28L-82 28L-84 40L-116 40Z', 14) + P('M-72-54L-52-92C-44-97 44-97 52-92L72-54Z', 52) + P('M-132-54L-106-58L-104-46L-126-42ZM132-54L106-58L104-46L126-42Z', 14) + P('M-46-120h92v14h-92z', 90) + P('M-50 0h100v12h-100zM-60-26h120v14h-120z', 34);
        b += K.vapour({ y: 640, h: 260, f: [0.012, 0.07], o: 3, k: 6, b: 0.5, a: 0.85, fill: K.rad(206, 690, 190, [[0, 255, 1], [0.5, 255, 0.35], [1, 255, 0]], 260) }) + K.glow(210, 590, 300, 235, 0.55);
        b += G(at(206, 640, 1.02, car), K.solid({ rough: 1, vol: 0.34, vb: 6, az: 270, rim: [0, -3, 2], rv: 200, ra: 0.7 }, 60, 500, 292, 200));
        for (const x of [116, 296]) b += `<circle cx="${x}" cy="622" r="13" fill="#fff"/>` + K.glow(x, 622, 150, 255, 0.95) + K.glow(x, 622, 330, 255, 0.5, 16);
        b += P('M162 516h42v14h-42zM208 516h42v14h-42z', 255) + K.glow(182, 522, 120, 255, 0.9) + K.glow(230, 522, 120, 255, 0.9);
        // Two detectives over the scene
        const a = person({ x: 424, y: 812, h: 440, side: -1, lean: -3, bow: -8, armR: [-34, -118, -120], armL: [10, -30], v: 12 }), c = person({ x: 540, y: 838, h: 462, side: -1, lean: 2, armR: [-14, -60], armL: [22, -40, -60], legL: [-6, -2], legR: [10, 6], v: 10 });
        const tie = P(`M${n(a.J.haR[0] - 22)} ${n(a.J.haR[1] - 20)}l30-6l5 26l-30 7z`, 200);
        b += G(P('M392 814L452 814L600 910L380 910ZM500 838L570 838L690 910L560 910Z', 0), `opacity=".7" ${K.blur(8, 360, 800, 360, 110)}`);
        b += G(a.el + wear.coat(a, 55, 9, 3, 14) + tie + c.el + wear.coat(c, 60, 10, 4, 10) + wear.fedora(c, -1, 6) + at(a.J.head[0], a.J.head[1], a.u, P('M6.6 2C8.2-1.6 7.4-7 3.4-8.2C-1-9.2-5.2-7.6-5.7-4C-4-4.6-2-4.4-1-2.8C-.2-1.2.8-1 1.2.6C2.4 3 5 4.4 6.6 2Z', 6), a.ang), K.solid({ goo: 1.8, rough: 4, vol: 0.46, vb: 9, vs: 15, az: 200, el: 10, tex: 0.6, tf: [0.03, 0.02], rim: [-5, -2, 2.6], rv: 240, ra: 0.9 }, 300, 340, 330, 520));
        // Rain, then the tape close to the lens
        b += L(specks(K, Math.round(K.W / 3), K.x0, -20, K.W, 900, 14, 44, (x, y, s) => `M${n(x)} ${n(y)}l${n(-s * 0.16)} ${n(s)}`), 230, 1.3, 'opacity=".3"');
        const tape = (y1, y2, h, sag) => { const x0 = K.x0 - 20, x1 = K.x1 + 20, m = (x0 + x1) / 2; let s = P(`M${x0} ${y1}Q${m} ${(y1 + y2) / 2 + sag} ${x1} ${y2}L${x1} ${y2 + h}Q${m} ${(y1 + y2) / 2 + sag + h} ${x0} ${y1 + h}Z`, 214); const q = (t) => [x0 + (x1 - x0) * t, (1 - t) * (1 - t) * y1 + 2 * t * (1 - t) * ((y1 + y2) / 2 + sag) + t * t * y2], k = Math.round((x1 - x0) / 46); for (let i = 0; i < k; i++) { const [ax, ay] = q(i / k), [bx, by] = q((i + 0.5) / k); s += P(`M${n(ax + h * 0.6)} ${n(ay)}L${n(bx + h * 0.6)} ${n(by)}L${n(bx)} ${n(by + h)}L${n(ax)} ${n(ay + h)}Z`, 14); } return s; };
        return b + G(tape(742, 690, 40, 46), K.solid({ rough: 5, rf: 0.012, vol: 0.3, vb: 6, tex: 0.6 }, K.x0, 660, K.W, 160)) + G(tape(800, 884, 58, 30), `opacity=".95" ${K.blur(3.2, K.x0, 760, K.W, 140)}`);
      },
      over: (K) => G(K.glow(120, 520, 460, '#ff1430', 0.85) + K.glow(330, 520, 520, '#1450ff', 0.95) + K.glow(100, 800, 320, '#ff1430', 0.5, 140) + K.glow(390, 800, 360, '#1450ff', 0.6, 140), 'style="mix-blend-mode:overlay"') + G(K.glow(140, 528, 230, '#ff1838', 0.7) + K.glow(300, 528, 260, '#2a62ff', 0.7), 'style="mix-blend-mode:color"') + G(K.rect(K.lin([[0.72, '#ffc400', 0], [0.86, '#ffc400', 0.8], [1, '#ffc400', 0.8]])), 'style="mix-blend-mode:color" opacity=".75"'),
    },

    documentary: {
      name: 'Documentary', pal: ['#0b0a04', '#47401a', '#a08a3a', '#e6c877', '#fff9df'], edge: 0.45,
      draw(K) {
        let b = K.rect(K.lin([[0, 118], [0.4, 184], [0.68, 236], [1, 150]])) + K.vapour({ y: 0, h: 480, v: 240, f: [0.002, 0.012], a: 0.6, k: 3, b: 0.48 }) + K.glow(214, 420, 520, 255, 0.9) + `<circle cx="214" cy="410" r="128" fill="#fff"/>` + K.vapour({ y: 380, h: 170, v: 196, f: [0.002, 0.02], a: 0.55, k: 4, b: 0.46 });
        b += P(ridge(K, [[-520, 560], [-300, 520], [-80, 570], [120, 584], [330, 560], [470, 510], [560, 516], [700, 570], [1120, 540]], 0.09), 170) + K.vapour({ y: 500, h: 160, v: 236, f: [0.003, 0.02], a: 0.8, k: 2.6, b: 0.6 });
        const plain = (y, v) => P(ridge(K, [[-520, y], [0, y + 6], [300, y - 4], [600, y + 5], [1120, y]], 0.02), v);
        b += plain(618, 128);
        // Acacias: flat crowns on forked trunks
        const acacia = (x, y, s, v) => G(at(x, y, s, P(limb([0, 0, 7], [-4, -50, 5], [-30, -92, 3], [-66, -118, 1.6]) + limb([-4, -50, 5], [14, -92, 3.4], [50, -122, 1.6]) + limb([-14, -72, 3.4], [-6, -124, 1.6]) + limb([12, -88, 3], [16, -128, 1.5]), v) + [[-62, -126, 58, 13], [-6, -138, 66, 15], [54, -128, 56, 12], [-30, -150, 46, 11], [26, -148, 40, 10], [92, -118, 24, 6], [-104, -116, 22, 6]].map(([a, c, p, q]) => oval(a, c, p, q, v)).join('')), K.solid({ rough: 26 * s, rf: 0.07 }, x - 160 * s, y - 180 * s, 330 * s, 190 * s));
        b += acacia(330, 622, 0.6, 104) + acacia(-250, 624, 0.9, 92) + acacia(860, 624, 1, 88) + K.vapour({ y: 540, h: 120, v: 226, f: [0.004, 0.02], a: 0.6, k: 3, b: 0.5 });
        // Elephant and calf crossing the sun
        const ele = P('M-96-22C-100-60-74-90-32-94C0-98 24-90 40-92C48-108 84-112 100-92C114-74 112-46 114-14C115 4 122 14 134 10L138 17C126 30 106 24 102 4C99-14 96-28 88-38C84-26 76-18 64-20L60 0L64 62L34 62L33 10C16 14-16 14-38 8L-40 62L-68 62L-72 10C-80 2-86-8-88-20L-94 22L-99 30L-101 20Z') + P('M14 0L18 60L-4 60L-10 4ZM-30 0L-14 60L-38 60L-50 6Z') + P('M98-32Q116-22 128-32Q114-14 96-22Z', 150), ear = P('M40-86C28-60 34-30 54-22C68-28 74-58 66-88Z', 10);
        b += G(at(196, 556, 0.96, ele + ear) + at(56, 588, 0.46, ele), K.solid({ goo: 0.7, rough: 3, vol: 0.4, vb: 6, vs: 12, az: 270, tex: 1, tf: [0.06, 0.05], rim: [0, -2, 1.6], rv: 250, ra: 0.7 }, 0, 440, 350, 190)) + plain(622, 96) + G(P(grass(K, 640, 34, 220, 0.2), 84), '') + K.vapour({ y: 560, h: 130, v: 240, f: [0.004, 0.02], a: 0.6, k: 3, b: 0.48 }) + birds([[330, 262, 13], [366, 244, 10], [392, 270, 9], [300, 240, 8]], 60);
        // The crew: camera on a tripod, operator bent to the eyepiece
        b += G(P(ridge(K, [[-520, 850], [-200, 826], [60, 840], [300, 812], [600, 800], [820, 820], [1120, 846]], 0.05), 18), '');
        const q = person({ x: 492, y: 822, h: 430, side: -1, lean: -17, bow: 6, armR: [-46, -102, -98], armL: [-34, -80, -100], legL: [-16, 3], legR: [20, 24], b: 1.06, v: 12 }), u = q.u, vest = P(blob([[q.J.sh[0] - 24, q.J.sh[1] - 14], [q.J.sh[0] + 24, q.J.sh[1] - 8], [q.J.sh[0] + 44, q.J.sh[1] + 60], [q.J.pelvis[0] + 34, q.J.pelvis[1] + 18], [q.J.pelvis[0] - 32, q.J.pelvis[1] + 20], [q.J.sh[0] - 30, q.J.sh[1] + 60]]), 16), cap = at(q.J.head[0], q.J.head[1], u, P('M6.4-1.6C7-6-.4-9.4-4.4-6.4C-6-5-6.2-3.6-6.2-2.6L-11.2-1.4C-11.4-.4-8-.6-5.6-1.2C-2-2.2 3-2.4 6.4-1.6Z', 6), q.ang);
        const cx = q.J.head[0] - 62, cy = q.J.head[1] + 10;
        const cam = P(`M${n(cx - 44)} ${n(cy - 26)}h88v50h-88zM${n(cx - 44)} ${n(cy - 14)}l-26-6v40l26-6zM${n(cx - 72)} ${n(cy - 34)}l-26-10v60l26-10zM${n(cx + 44)} ${n(cy - 12)}h18v14h-18zM${n(cx - 20)} ${n(cy - 26)}v-14h50v-8h-60v22z`, 10) + `<circle cx="${n(cx + 18)}" cy="${n(cy - 58)}" r="23"/><circle cx="${n(cx - 22)}" cy="${n(cy - 54)}" r="19"/>` + P(`M${n(cx - 16)} ${n(cy + 24)}h34v18h-34z`, 8);
        const legs = L(`M${n(cx + 1)} ${n(cy + 40)}L${n(cx - 70)} 824M${n(cx + 1)} ${n(cy + 40)}L${n(cx + 2)} 838M${n(cx + 1)} ${n(cy + 40)}L${n(cx + 66)} 822M${n(cx - 40)} ${n(cy + 220)}L${n(cx + 38)} ${n(cy + 220)}`, 10, 8);
        b += G(legs + cam + q.el + vest + cap, K.solid({ goo: 0.9, rough: 3, vol: 0.44, vb: 6, vs: 12, az: 200, el: 10, tex: 0.7, rim: [-4, -3, 2], rv: 250, ra: 0.85 }, 230, 340, 360, 510));
        return b + P(grass(K, 905, 130, 300, 0.25), 10) + G(P(grass(K, 912, 210, 26, 0.3), 6), K.blur(3.5, K.x0, 680, K.W, 230));
      },
    },

    family: {
      name: 'Family', pal: ['#1c0d08', '#6e3b1a', '#d08a3a', '#f8cf80', '#fffbe6'], edge: 0.35,
      draw(K) {
        let b = K.rect(K.lin([[0, 150], [0.35, 200], [0.62, 246], [1, 150]])) + K.vapour({ y: 0, h: 440, v: 250, f: [0.0026, 0.009], a: 0.75, k: 3.2, b: 0.5 }) + K.glow(330, 430, 560, 255, 1);
        b += P(ridge(K, [[-520, 560], [-240, 500], [40, 560], [260, 530], [460, 566], [720, 500], [1120, 556]], 0.07), 206) + K.vapour({ y: 470, h: 180, v: 250, f: [0.003, 0.014], a: 0.8, k: 2.6, b: 0.6 }) + P(ridge(K, [[-520, 640], [-200, 596], [60, 622], [300, 640], [560, 610], [820, 580], [1120, 640]], 0.05), 176);
        // Old tree with a swing
        const leaves = (l, v) => l.map(([x, y, p, q]) => oval(x, y, p, q, v)).join('');
        b += G(P(limb([10, 760, 30], [16, 600, 19], [2, 470, 14], [-40, 360, 8]) + limb([14, 520, 14], [70, 400, 10], [150, 316, 6]) + limb([40, 460, 8], [130, 372, 5], [196, 350, 3]), 40), K.solid({ goo: 1, rough: 6, rf: 0.04, vol: 0.5, rim: [4, 0, 2], rv: 240, ra: 0.7 }, -80, 320, 300, 460)) + G(leaves([[-60, 290, 130, 90], [60, 220, 130, 90], [150, 270, 80, 56], [-10, 150, 130, 80], [190, 318, 44, 26], [90, 330, 60, 30], [-120, 200, 110, 90]], 52), K.solid({ rough: 40, rf: 0.11, vol: 0.1, vb: 6, vs: 10, az: 330, tex: 0.6, tf: [0.05, 0.05], rim: [3, 2, 2], rv: 220, ra: 0.5 }, Math.max(K.x0, -260), 30, 560, 740));
        if (K.x0 < 0) b += G(leaves([[860, 520, 90, 66], [930, 470, 100, 80], [1010, 520, 90, 66], [-420, 540, 90, 60], [-330, 520, 80, 60]], 96) + P('M925 520L940 520L944 660L920 660ZM-376 540L-364 540L-360 660L-380 660Z', 96), K.solid({ rough: 34, rf: 0.1 }, K.x0, 360, K.W, 320));
        b += K.glow(350, 440, 330, 255, 0.55);
        b += P(ridge(K, [[-520, 770], [-200, 740], [80, 752], [330, 730], [600, 744], [820, 720], [1120, 770]], 0.03), 120) + P(grass(K, 780, 60, 380, 0.15), 104) + K.glow(330, 700, 420, 255, 0.35, 110);
        // Four of them, walking home hand in hand, the small one swung off the ground
        const dad = person({ x: 176, y: 806, h: 384, armL: [-14, -6], armR: [30, 26], legL: [-9, -2], legR: [6, 10], b: 1.1, v: 22 });
        const girl = person({ x: 284, y: 770, h: 196, armL: [-128, -150], armR: [120, 132], legL: [-22, -64, -80], legR: [10, -52, -70], b: 0.9, v: 24 });
        const mum = person({ x: 396, y: 806, h: 350, armL: [-34, -30], armR: [28, 24], legL: [-6, -3], legR: [7, 2], b: 0.86, v: 22 });
        const boy = person({ x: 498, y: 808, h: 238, armL: [-104, -140], armR: [26, 60], legL: [-14, -2], legR: [12, 8], b: 0.98, v: 24 });
        const m = mum.J, u = mum.u, skirt = P(blob([[m.sh[0] - 22, m.sh[1] + 40], [m.sh[0] + 22, m.sh[1] + 40], [m.pelvis[0] + 24, m.pelvis[1]], [m.pelvis[0] + 48, m.pelvis[1] + 112], [m.pelvis[0], m.pelvis[1] + 122], [m.pelvis[0] - 44, m.pelvis[1] + 108], [m.pelvis[0] - 24, m.pelvis[1]]]), 26), long = P(blob([[m.head[0] - 21, m.head[1] - 14], [m.head[0], m.head[1] - 29], [m.head[0] + 21, m.head[1] - 14], [m.head[0] + 26, m.head[1] + 34], [m.head[0] + 34, m.head[1] + 62], [m.head[0] + 4, m.head[1] + 56], [m.head[0] - 22, m.head[1] + 58], [m.head[0] - 24, m.head[1] + 30]]), 16);
        const g = girl.J, dress = P(blob([[g.sh[0] - 13, g.sh[1] + 6], [g.sh[0] + 13, g.sh[1] + 6], [g.pelvis[0] + 14, g.pelvis[1] - 12], [g.pelvis[0] + 30, g.pelvis[1] + 34], [g.pelvis[0] - 12, g.pelvis[1] + 40], [g.pelvis[0] - 42, g.pelvis[1] + 26], [g.pelvis[0] - 14, g.pelvis[1] - 12]]), 30), tails = P(dot(g.head[0] - 17, g.head[1] - 2, 8) + dot(g.head[0] + 17, g.head[1] - 2, 8) + dot(g.head[0] - 23, g.head[1] + 10, 6) + dot(g.head[0] + 23, g.head[1] + 10, 6), 18);
        const join = P(limb([dad.J.haR[0], dad.J.haR[1], 6], [girl.J.haL[0], girl.J.haL[1], 5]) + limb([mum.J.haL[0], mum.J.haL[1], 5], [girl.J.haR[0], girl.J.haR[1], 5]) + limb([mum.J.haR[0], mum.J.haR[1], 5], [boy.J.haL[0], boy.J.haL[1], 4.6]), 22);
        const all = dad.el + mum.el + skirt + long + girl.el + dress + tails + boy.el + join + at(dad.J.head[0], dad.J.head[1], dad.u, P('M-5.6-1C-6.4-5.4-3.6-8 0-8C3.8-8 6.2-5.4 5.6-1C4.4-3-4.4-3-5.6-1Z', 12)) + at(boy.J.head[0], boy.J.head[1], boy.u, P('M-6-1.6C-6.4-6-3.4-8.6.6-8.4C4.8-8.2 6.4-5 5.8-1L8.4-.4L5.4.4C3-1.2-3-1.4-6-1.6Z', 12));
        b += G(P('M150 806L206 806L120 910L20 910ZM350 806L400 806L380 910L280 910ZM444 808L490 808L520 910L430 910Z', 0), `opacity=".45" ${K.blur(9, 0, 790, 560, 120)}`);
        b += G(all, K.solid({ goo: 1.4, rough: 3, vol: 0.5, vb: 7, vs: 14, az: 270, el: 10, tex: 0.5, rim: [1, -4, 2.2], rv: 255, ra: 0.95 }, 80, 400, 500, 420));
        b += P(grass(K, 908, 120, 420, 0.2), 30) + G(P(grass(K, 915, 190, 24, 0.25), 20), K.blur(4, K.x0, 700, K.W, 210));
        return b + K.glow(330, 430, 460, 255, 0.35) + G(P(specks(K, 30, K.x0, 420, K.W, 440, 2, 5), 255), `opacity=".8" ${K.blur(1)}`) + G(P(specks(K, 16, K.x0, 360, K.W, 520, 10, 28), 255), `opacity=".18" ${K.blur(3)}`);
      },
    },

    adventure: {
      name: 'Adventure', pal: ['#04100a', '#1c4a34', '#5c9a5a', '#d3d27e', '#fffbd8'], edge: 0.5,
      draw(K) {
        let b = K.rect(K.lin([[0, 170], [0.4, 232], [0.75, 190], [1, 96]])) + K.glow(372, 230, 480, 255, 1) + K.vapour({ y: 0, h: 420, v: 255, f: [0.003, 0.008], a: 0.7, k: 3.2, b: 0.48 });
        const cliff = (pts, v, o) => G(P(poly(pts), v), K.solid({ rough: 26, rf: 0.02, vol: 0.62, vb: 5, vs: 24, az: 300, el: 16, tex: 1.5, tf: [0.03, 0.008], ...o }, Math.min(...pts.map((p) => p[0])) - 20, Math.max(0, Math.min(...pts.map((p) => p[1])) - 20), Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])) + 40, 930));
        const mist = (y, h, a) => K.vapour({ y, h, v: 236, f: [0.0032, 0.009], a, k: 2.8, b: 0.58 });
        // Karst towers fading back
        const tower = (x, w, top, v) => P(blob([[x - w, 960], [x - w * 0.95, top + 140], [x - w * 0.7, top + 30], [x - w * 0.2, top - 6], [x + w * 0.4, top + 12], [x + w * 0.86, top + 90], [x + w, top + 220], [x + w * 1.05, 960]]), v);
        b += G([[60, 60, 300], [180, 44, 380], [470, 56, 330], [570, 60, 250], [-160, 90, 280], [-380, 80, 220], [760, 80, 300], [960, 90, 240]].map(([x, w, t]) => tower(x, w, t, 196)).join(''), K.solid({ rough: 16, rf: 0.03, vol: 0.12, vb: 6 }, K.x0, 200, K.W, 700)) + mist(320, 380, 0.8);
        b += G([[270, 62, 400], [400, 46, 470], [-60, 80, 380], [660, 80, 400], [-280, 90, 420], [900, 80, 380]].map(([x, w, t]) => tower(x, w, t, 150)).join(''), K.solid({ rough: 18, rf: 0.03, vol: 0.24, vb: 6, az: 300 }, K.x0, 330, K.W, 570)) + mist(470, 330, 0.9);
        // Gorge walls with a waterfall on the left one
        const edge = K.x0 - 40, far = K.x1 + 40;
        b += cliff([[edge, 200], [-20, 236], [60, 262], [112, 330], [100, 420], [140, 520], [116, 640], [150, 780], [130, 940], [edge, 940]], 58) + G(L('M64 268C76 280 78 330 78 420S84 640 82 900', 250, 20) + L('M56 268C64 300 66 420 68 900M90 300C92 420 96 640 98 900', 230, 5, 'opacity=".8"'), K.solid({ rough: 12, rf: 0.03 }, 20, 250, 110, 650)) + K.glow(86, 820, 150, 250, 0.7, 120);
        b += cliff([[far, 150], [640, 210], [560, 270], [508, 380], [520, 470], [486, 590], [500, 720], [470, 940], [far, 940]], 42, { az: 235 }) + mist(620, 280, 0.95);
        // Rope bridge across, traveller midway
        const Y = (x) => 496 + 74 * (1 - Math.pow((x - 312) / 212, 2)); let deck = '', hang = '', top = 'M94 424', bot = 'M94 498';
        for (let x = 100; x <= 524; x += 9) { const y = Y(x); deck += `M${x} ${n(y - 3)}l8 ${n(Y(x + 8) - y)}l0 7l-8 ${n(-(Y(x + 8) - y))}z`; if ((x - 100) % 27 === 0) hang += `M${x} ${n(y)}L${x} ${n(y - 62 + 6 * Math.sin(x))}`; top += `L${x} ${n(y - 62)}`; bot += `L${x} ${n(y)}`; }
        b += G(P(deck, 14) + L(top, 14, 4) + L(top, 60, 2.4, 'transform="translate(5 10)"') + L(hang, 18, 2.2) + L('M100 520L100 410M524 520L524 400', 12, 10), K.solid({ rough: 3, rim: [0, -2, 1], rv: 225, ra: 0.6 }, 60, 380, 500, 220));
        const q = person({ x: 306, y: Y(306) - 2, h: 218, side: 1, lean: 7, armR: [42, 86], armL: [-34, 18], legL: [-20, -26], legR: [26, 4], b: 1.05, v: 8 });
        const bag = at(q.J.sh[0], q.J.sh[1], q.u, '<rect x="-17" y="-2" width="12" height="22" rx="4" fill="#0a0a0a"/><rect x="-18" y="-8" width="13" height="6.6" rx="3.3" fill="#0a0a0a"/>', q.ang);
        b += G(q.el + bag + wear.fedora(q, 1, 6), K.solid({ goo: 1.1, rough: 3, vol: 0.4, vb: 5, az: 290, rim: [2, -3, 2], rv: 255, ra: 0.9 }, 220, 320, 190, 260));
        b += birds([[300, 190, 13], [336, 170, 9], [274, 164, 8], [452, 214, 8]], 90);
        // Jungle close to the lens
        const leaf = (x, y, s, a) => at(x, y, s, P('M0 0C-34-40-38-120 0-190C38-120 34-40 0 0Z', 8) + L('M0 0L0-176', 40, 2.4), a), fern = (x, y, s, a) => { let d = ''; for (let i = 0; i < 13; i++) for (const e of [-1, 1]) { const w = (13 - i) * 8 + 8, yy = -i * 17; d += `M0 ${yy}Q${e * w * 0.5} ${yy - 26} ${e * w} ${yy - 14}Q${e * w * 0.5} ${yy - 6} 0 ${yy + 7}Z`; } return at(x, y, s, P(d, 10) + L('M0 20L0-226', 10, 5), a); };
        let near = fern(20, 930, 1.3, 14) + fern(150, 960, 1.1, 34) + leaf(-20, 900, 1.5, 34) + leaf(560, 930, 1.6, -26) + leaf(628, 880, 1.4, -50) + fern(470, 960, 1.15, -22) + fern(600, 960, 1.4, -10) + leaf(330, 990, 0.9, 12);
        if (K.x0 < 0) near += fern(-200, 940, 1.5, 10) + leaf(-330, 930, 1.7, 22) + fern(-420, 930, 1.6, 24) + leaf(780, 930, 1.6, -14) + fern(900, 950, 1.6, -20) + leaf(1030, 930, 1.8, -30) + fern(680, 960, 1.2, 8);
        near += G(L('M560-10C548 90 580 170 556 260M596-10C590 60 604 120 588 190', 12, 5) + at(560, 0, 1.2, P('M0 0C-34-40-38-120 0-190C38-120 34-40 0 0Z', 8), 200) + at(630, 20, 1.3, P('M0 0C-34-40-38-120 0-190C38-120 34-40 0 0Z', 8), 232), `transform="translate(${n(K.x1 - 600)} 0)"`) + G(L('M20-10C30 60 6 120 24 190', 12, 5) + at(-10, -10, 1.1, P('M0 0C-34-40-38-120 0-190C38-120 34-40 0 0Z', 8), 150), `transform="translate(${n(K.x0)} 0)"`);
        return b + G(near, K.solid({ rough: 3, rim: [1, -3, 2], rv: 170, ra: 0.6 }, K.x0, 0, K.W, 900)) + K.glow(372, 200, 420, 255, 0.35);
      },
    },

    western: {
      name: 'Western', pal: ['#140402', '#5c1a0a', '#bf4f1c', '#f2a24a', '#fff0b8'], edge: 0.5,
      draw(K) {
        let b = K.rect(K.lin([[0, 74], [0.35, 140], [0.68, 226], [0.69, 120], [1, 40]])) + K.vapour({ y: 0, h: 480, v: 214, f: [0.0018, 0.013], a: 0.7, k: 3.4, b: 0.46 }) + K.glow(300, 500, 560, 255, 0.9) + `<circle cx="300" cy="476" r="150" fill="${K.lin([[0, 238], [1, 255]], 0, 326, 0, 626)}"/>`;
        const mesa = (x, w, top, base, v) => P(ridge({ ...K, x0: x, x1: x }, [[x - w * 1.5, base], [x - w * 1.12, base - (base - top) * 0.42], [x - w, base - (base - top) * 0.5], [x - w * 0.94, top], [x - w * 0.3, top - 3], [x + w * 0.5, top + 4], [x + w * 0.9, top], [x + w, base - (base - top) * 0.52], [x + w * 1.16, base - (base - top) * 0.4], [x + w * 1.6, base]], 0.12, base + 4), v);
        b += G(mesa(70, 74, 446, 626, 150) + mesa(540, 90, 418, 626, 144) + mesa(455, 20, 470, 626, 148) + (K.x0 < 0 ? mesa(-300, 120, 400, 626, 138) + mesa(880, 110, 430, 626, 140) + mesa(-130, 26, 460, 626, 146) : ''), K.solid({ rough: 7, vol: 0.2, vb: 5, vs: 12, az: 330, tex: 0.8, tf: [0.05, 0.008] }, K.x0, 380, K.W, 260)) + K.vapour({ y: 520, h: 150, v: 240, f: [0.003, 0.02], a: 0.7, k: 2.8, b: 0.55 });
        b += K.rect(K.lin([[0, 176], [0.25, 108], [1, 30]], 0, 622, 0, 900), K.x0, 622, K.W, 280) + K.surface({ y: 622, h: 278, f: [0.012, 0.07], o: 4, s: 34, el: 24, v: 200, blend: 'multiply', a: 0.7, fill: K.lin([[0, 0, 0], [0.2, 0, 1], [1, 0, 1]], 0, 622, 0, 900) });
        // The other man
        const foe = person({ x: 392, y: 662, h: 138, armL: [-26, 14], armR: [26, -12], legL: [-11, -4], legR: [11, 4], v: 40 });
        b += G(foe.el + wear.cowboy(foe, 0, 34) + wear.coat(foe, 40, 9, 2, 40), K.solid({ goo: 0.8, rough: 2, rim: [0, -2, 1], rv: 250 }, 330, 510, 130, 160)) + P('M382 662L402 662L360 780L300 780Z', K.lin([[0, 20, 0.7], [1, 20, 0]], 0, 662, 0, 780));
        // Cacti
        const cactus = (x, y, s, v) => at(x, y, s, P(limb([0, 0, 13], [0, -170, 12]) + limb([0, -70, 9], [-42, -72, 9], [-46, -128, 8.4]) + limb([0, -92, 9], [38, -94, 9], [42, -150, 8]), v));
        b += G(cactus(70, 716, 0.8, 34) + (K.x0 < 0 ? cactus(-220, 760, 1.4, 20) + cactus(820, 740, 1.2, 24) + cactus(-420, 690, 0.7, 44) : ''), K.solid({ goo: 1, rough: 3, vol: 0.4, vb: 4, tex: 1.4, tf: [0.14, 0.008], rim: [2, -2, 1.6], rv: 244 }, K.x0, 500, K.W, 270));
        // The one we stand behind: hat, long duster, hand by the holster
        const q = person({ x: 212, y: 872, h: 590, armL: [-20, -8], armR: [30, -4, -8], legL: [-10, -3], legR: [11, 4], b: 1.02, v: 12 }), u = q.u, S = q.J.sh, B = q.J.pelvis, p = (a, c) => [S[0] + a * u, S[1] + c * u];
        const duster = P(blob([p(-11.6, -2.4), p(-4, -6), p(4, -6), p(11.6, -2.4), p(12.6, 8), p(9.4, 22), p(9.4, 34), p(14, 56), p(23, 80), p(14, 77), p(5, 81), p(2.6, 62), p(0, 42), p(-2.8, 64), p(-6, 82), p(-14, 78), p(-20, 81), p(-13.6, 54), p(-9.4, 34), p(-9.4, 22), p(-12.6, 8)]), 18), belt = P(`M${n(B[0] - 9.6 * u)} ${n(B[1] - 5 * u)}L${n(B[0] + 9.6 * u)} ${n(B[1] - 1 * u)}L${n(B[0] + 9.6 * u)} ${n(B[1] + 2 * u)}L${n(B[0] - 9.6 * u)} ${n(B[1] - 2 * u)}Z`, 4) + P(`M${n(B[0] + 7.4 * u)} ${n(B[1])}l${n(5 * u)} ${n(0.6 * u)}l${n(-0.8 * u)} ${n(13 * u)}l${n(-3.4 * u)} ${n(-0.6 * u)}z`, 4) + P(`M${n(B[0] + 9 * u)} ${n(B[1] - 5 * u)}l${n(4.6 * u)} ${n(1 * u)}l${n(-1 * u)} ${n(5 * u)}l${n(-3 * u)} 0z`, 60);
        const scarf = P(blob([p(-6, -6), p(0, -8.4), p(6, -6), p(6.4, -2), p(0, 0.6), p(-6.4, -2)]), 28);
        b += G(P('M170 874L262 874L330 930L60 930Z', 0), `opacity=".8" ${K.blur(8, 30, 850, 330, 80)}`);
        b += G(q.el + duster + belt + scarf + wear.cowboy(q, 0, 8), K.solid({ goo: 1.8, rough: 6, rf: 0.04, vol: 0.55, vb: 11, vs: 20, az: 300, el: 10, tex: 0.75, tf: [0.03, 0.01], rim: [5, -4, 2.6], rv: 252, ra: 0.95 }, 40, 230, 360, 660));
        return b + K.vapour({ y: 640, h: 260, v: 236, f: [0.005, 0.014], a: 0.5, k: 3.6, b: 0.45, end: 0.5, mid: 0.7 }) + L(specks(K, 60, K.x0, 600, K.W, 290, 4, 14, (x, y, s) => `M${n(x)} ${n(y)}l${n(s)} ${n(-s * 0.16)}`), 250, 1.6, 'opacity=".5"');
      },
      over: (K) => G(K.rect(K.lin([[0, '#7a1230', 0.55], [0.5, '#ff7a1a', 0.1], [1, '#5a0a08', 0.5]])), 'style="mix-blend-mode:soft-light"'),
    },

    war: {
      name: 'War', pal: ['#070806', '#2c3126', '#6f745a', '#b9b592', '#f8f2d8'], edge: 0.6,
      draw(K) {
        let b = K.rect(K.lin([[0, 86], [0.45, 158], [0.7, 206], [1, 70]])) + K.surface({ y: 0, h: 640, f: [0.0034, 0.0056], o: 5, s: 32, el: 44, az: 290, v: 205, a: 0.75, fill: K.lin([[0, 0, 1], [0.7, 0, 0.6], [1, 0, 0]], 0, 0, 0, 640) }) + K.glow(356, 470, 430, 255, 0.95) + `<circle cx="356" cy="452" r="50" fill="#fff" opacity=".85"/>`;
        // Aircraft in formation
        const plane = P('M-2-22C2-26 6-20 6-10L6-4L46 6L46 13L6 10L4 26L16 32L16 36L0 34L-16 36L-16 32L-4 26L-6 10L-46 13L-46 6L-6-4L-6-10C-6-18-4-22-2-22Z', 44);
        b += G([[160, 120, 1], [250, 86, 0.8], [96, 204, 0.72], [420, 150, 0.6]].map(([x, y, s]) => at(x, y, s, plane, 58)).join(''), K.blur(0.8, 40, 40, 460, 220));
        // Ruins and columns of smoke
        const ruin = (x, w, top, v) => { const f = [[x, top], [x + w, top + 24], [x + w, 660], [x, 660]]; return P(poly([[x, top + 40], [x + w * 0.14, top], [x + w * 0.3, top + 8], [x + w * 0.42, top + 58], [x + w * 0.6, top + 44], [x + w * 0.74, top + 100], [x + w, top + 124], [x + w, 660], [x, 660]]), v) + P(cells([[x, top + 90], [x + w, top + 110], [x + w, 650], [x, 650]], 4, 5, 0.28, 0.24), 188); };
        b += G(ruin(-10, 130, 372, 128) + ruin(486, 150, 336, 122) + ruin(130, 80, 480, 140) + (K.x0 < 0 ? ruin(-280, 170, 330, 112) + ruin(760, 180, 380, 116) + ruin(-480, 120, 440, 120) + ruin(990, 130, 350, 110) : ''), K.solid({ rough: 9, rf: 0.05, vol: 0.2, vb: 4, tex: 1.2 }, K.x0, 320, K.W, 350));
        const smoke = (x, y, w, h, v, a) => K.vapour({ x, y, w, h, f: [0.009, 0.0065], o: 5, k: 4.2, b: 0.6, a, fill: K.rad(x + w * 0.5, y + h * 0.62, w * 0.5, [[0, v, 1], [0.55, v, 0.8], [1, v, 0]], h * 0.62) });
        b += smoke(-80, 60, 330, 620, 54, 0.95) + smoke(430, 0, 330, 680, 62, 0.9) + (K.x0 < 0 ? smoke(-480, 40, 400, 640, 50, 0.9) + smoke(800, 40, 380, 640, 52, 0.9) : '') + K.vapour({ y: 460, h: 260, v: 220, f: [0.004, 0.01], a: 0.85, k: 2.8, b: 0.56 });
        const mud = (pts, v, y) => G(P(ridge(K, pts, 0.12), v), K.solid({ rough: 8, vol: 0.5, vb: 5, vs: 20, az: 285, el: 12, tex: 1.5, tf: [0.03, 0.06], rim: [0, -2, 1.6], rv: 190, ra: 0.5 }, K.x0, y, K.W, 900 - y));
        b += mud([[-520, 690], [-200, 660], [60, 690], [260, 668], [460, 690], [700, 660], [1120, 690]], 72, 630);
        // A patrol climbing the ridge
        const soldier = (x, y, h, v, o = {}) => { const q = person({ x, y, h, side: 1, lean: 11, bow: -4, armR: [-6, 66, 70], armL: [40, 78, 80], legL: [-24, -30], legR: [26, 4], b: 1.2, v, ...o }), J = q.J, u = q.u; return q.el + wear.helmet(q, 1, v) + at(J.sh[0], J.sh[1], u, `<rect x="-15" y="0" width="11" height="19" rx="3" fill="${col(v)}"/><rect x="-14.6" y="-5" width="10" height="6" rx="3" fill="${col(v)}"/><rect x="-6" y="24" width="12" height="6" rx="2" fill="${col(v)}"/>`, q.ang) + at((J.haR[0] + J.haL[0]) / 2, (J.haR[1] + J.haL[1]) / 2, u * 1.42, P(RIFLE, v), o.gun == null ? 10 : o.gun); };
        b += G(soldier(420, 684, 150, 60) + soldier(498, 688, 146, 64, { legL: [-10, -8], legR: [14, 2] }) + soldier(560, 690, 140, 70), K.solid({ goo: 0.7, rim: [0, -2, 1.2], rv: 230, ra: 0.7 }, 360, 520, 280, 180)) + K.vapour({ y: 560, h: 200, v: 206, f: [0.005, 0.012], a: 0.75, k: 3, b: 0.52 });
        b += mud([[-520, 800], [-240, 776], [0, 800], [130, 778], [320, 792], [520, 820], [760, 790], [1120, 820]], 24, 740);
        const near = soldier(296, 806, 330, 14, { gun: 6 }) + soldier(132, 800, 356, 10, { legL: [-14, -34], legR: [22, 0], gun: 16, lean: 14 });
        b += G(near, K.solid({ goo: 1.3, rough: 4, vol: 0.5, vb: 7, vs: 14, az: 300, el: 10, tex: 0.8, rim: [4, -4, 2.2], rv: 246, ra: 0.9 }, 20, 420, 420, 400));
        // Wire
        let wire = ''; for (const [x, y] of [[-40, 830], [180, 850], [420, 838], [640, 846], [-300, 846], [-520, 830], [900, 836], [1120, 850]]) wire += L(`M${x - 26} ${y + 66}L${x + 22} ${y - 60}M${x + 26} ${y + 66}L${x - 22} ${y - 60}`, 6, 8);
        let coil = `M${K.x0 - 30} 850`; for (let x = K.x0 - 30, i = 0; x < K.x1 + 40; x += 31, i++) coil += `c-6-62 44-72 48-14s-34 44-17 ${i % 2 ? 18 : 10}`; let barb = ''; for (let x = K.x0; x < K.x1; x += 15.5) { const y = 822 + 26 * Math.sin(x * 0.9); barb += `M${n(x - 5)} ${n(y - 5)}l10 10M${n(x + 5)} ${n(y - 6)}l-9 11`; }
        return b + G(wire + L(coil, 8, 2.8) + L(barb, 8, 2.2), K.solid({ rim: [1, -1, 0.8], rv: 200, ra: 0.6 }, K.x0, 740, K.W, 160)) + K.vapour({ y: 640, h: 260, v: 170, f: [0.005, 0.012], a: 0.5, k: 3.4, b: 0.46, end: 0.6, mid: 0.7 }) + P(specks(K, 90, K.x0, 200, K.W, 640, 0.8, 2.6), 240, 'opacity=".7"');
      },
      over: (K) => G(K.glow(356, 470, 420, '#ff8a2a', 0.65), 'style="mix-blend-mode:soft-light"'),
    },

    music: {
      name: 'Music', pal: ['#08020f', '#42106a', '#c22a86', '#ff8f8a', '#fff1e0'], edge: 0.5,
      draw(K) {
        let b = K.rect(K.lin([[0, 10], [0.5, 70], [0.72, 120], [1, 30]])) + K.glow(300, 470, 520, 225, 0.85);
        // Rig and beams
        const beam = (x, a, w, v, s) => at(x, 74, 1, P(`M-5 0L5 0L${w} 760L${-w} 760Z`, K.lin([[0, 255, s], [0.5, 255, s * 0.4], [1, 255, 0]], 0, 0, 0, 760)), a);
        let rays = ''; for (let i = 0; i < K.W / 62; i++) { const x = K.x0 + 30 + i * 62; rays += beam(x, (x - 300) * 0.07 + K.rnd(-14, 14) + (i % 2 ? 16 : -16), K.rnd(34, 74), 255, K.rnd(0.35, 0.8)); }
        b += G(rays, `style="mix-blend-mode:screen" ${K.blur(4)}`);
        b += K.vapour({ y: 160, h: 560, v: 210, f: [0.004, 0.007], a: 0.6, k: 3, b: 0.5 });
        let truss = `M${K.x0} 50H${K.x1}M${K.x0} 78H${K.x1}`; for (let x = K.x0; x < K.x1; x += 28) truss += `M${n(x)} 50l14 28l14-28`; b += L(truss, 6, 4);
        for (let i = 0; i < K.W / 62; i++) { const x = K.x0 + 30 + i * 62; b += P(`M${n(x - 12)} 78h24v20l-5 8h-14l-5-8z`, 6) + `<circle cx="${n(x)}" cy="104" r="6" fill="#fff"/>` + K.glow(x, 104, 44, 255, 0.8); }
        // Stacks, drum riser
        b += P('M20 430h92v230h-92zM488 430h92v230h-92z', 14) + P([[66, 480], [66, 545], [66, 610], [534, 480], [534, 545], [534, 610]].map(([x, y]) => dot(x, y, 26)).join(''), 30) + P(`M${K.x0} 640H${K.x1}V760H${K.x0}Z`, 16);
        b += K.glow(330, 420, 260, 255, 0.95);
        // Guitarist, back arched into the light
        const q = person({ x: 306, y: 646, h: 372, side: 1, lean: -13, bow: -20, armR: [70, 118, 110], armL: [20, 62, 62], legL: [-22, -10], legR: [26, 6], b: 0.98, v: 10 }), J = q.J, u = q.u, mx = J.pelvis[0] + 12, my = J.pelvis[1] - 26, ang = Math.atan2(J.haR[1] - my, J.haR[0] - mx) / D;
        const guitar = at(mx, my, 1.22, P('M-52-20C-40-36-20-30-8-20C2-14 10-18 20-20L30-10L30 8L18 12C14 20 4 18-6 18C-18 28-40 36-54 22C-62 10-60-8-52-20Z', 6) + P('M26-5L132-4L132 4L26 5ZM132-7L166-12L170 2L134 8Z', 6), ang), hair = at(J.head[0], J.head[1], u, P('M4.4-4.4C3-8.6-3-9.4-6-6.6C-9.6-3-9.4 4-12 9C-14 13-17 14-18 18C-13 17-12 19-10 21C-8 16-5 15-4 11C-2.6 8-3.6 4-2 1.4C-1-1.4 2.6-2.6 4.4-4.4Z', 4), q.ang);
        b += G(q.el + guitar + hair, K.solid({ goo: 1.2, rough: 3, vol: 0.4, vb: 7, vs: 13, az: 280, rim: [3, -3, 2.4], rv: 255, ra: 0.95 }, 130, 250, 400, 410));
        b += L('M452 646L452 398M452 398L432 384M430 648L474 648', 8, 5) + L('M436 388L420 378', 14, 10);
        const spark = specks(K, 90, 120, 160, 380, 480, 0.8, 2.6); b += P(spark, 255, 'opacity=".9"');
        // The crowd, row on row
        const fan = (x, y, s, v) => { const t = K.r(), h = oval(x, y, s * 0.72, s * 0.92, v) + P(blob([[x - s * 1.7, y + s * 6], [x - s * 1.65, y + s * 1.9], [x - s * 0.5, y + s * 1], [x + s * 0.5, y + s * 1], [x + s * 1.65, y + s * 1.9], [x + s * 1.7, y + s * 6]]), v); const arm = (e) => { const a = K.rnd(6, 30) * e, f = a + K.rnd(-26, 10) * e, ex = x + e * s * 1.5 + Math.sin(a * D) * s * 2.2, ey = y + s * 1.9 - Math.cos(a * D) * s * 2.2, hx = ex + Math.sin(f * D) * s * 2.3, hy = ey - Math.cos(f * D) * s * 2.3; let g = P(limb([x + e * s * 1.4, y + s * 2.1, s * 0.52], [ex, ey, s * 0.38], [hx, hy, s * 0.27]) + limb([hx, hy, s * 0.36], [hx + Math.sin(f * D) * s * 0.4, hy - s * 0.4, s * 0.34]), v); const k = K.r(), tip = (d, l) => limb([hx + d * s * 0.2, hy - s * 0.5, s * 0.12], [hx + d * s * 0.34 + Math.sin(f * D) * s * 0.4, hy - s * l, s * 0.1]); if (k < 0.45) g += P(tip(-1, 1.35) + tip(1, 1.25), v); else if (k < 0.75) g += P(tip(-1.2, 1.1) + tip(-0.3, 1.3) + tip(0.5, 1.28) + tip(1.3, 1.05), v); return g; }; return h + (t < 0.8 ? arm(1) : '') + (t > 0.35 ? arm(-1) : ''); };
        const row = (y, s, v, rim) => { let g = ''; for (let x = K.x0 - s; x < K.x1 + s * 2; x += s * K.rnd(2.7, 3.7)) g += fan(x, y + K.rnd(-s * 0.4, s * 0.4), s * K.rnd(0.9, 1.1), v); return G(g, K.solid({ goo: s * 0.045, rim: [0, -2 - s * 0.05, s * 0.07], rv: rim, ra: 0.85 }, K.x0, y - s * 6, K.W, Math.min(900 - y + s * 6, s * 13))); };
        b += row(716, 13, 40, 210) + K.vapour({ y: 600, h: 200, v: 190, f: [0.005, 0.012], a: 0.5, k: 3, b: 0.5 }) + row(772, 21, 22, 235) + K.glow(300, 700, 330, 240, 0.3, 110) + row(848, 34, 6, 215);
        return b;
      },
      over: (K) => G(K.rect(K.lin([[0, '#1a3cff', 0.75], [0.5, '#ff2a90', 0.15], [1, '#4a10b0', 0.6]])), 'style="mix-blend-mode:soft-light"') + G(K.glow(110, 260, 380, '#2f7bff', 0.55), 'style="mix-blend-mode:overlay"'),
    },

    history: {
      name: 'History', pal: ['#0b0704', '#4a3018', '#a67a3c', '#e3c183', '#fff7dc'], edge: 0.55,
      draw(K) {
        let b = K.rect(K.lin([[0, 104], [0.4, 176], [0.7, 232], [1, 110]])) + K.surface({ y: 0, h: 560, f: [0.0028, 0.006], o: 5, s: 26, el: 48, az: 300, v: 225, a: 0.6, fill: K.lin([[0, 0, 1], [1, 0, 0]], 0, 0, 0, 560) }) + K.glow(196, 420, 480, 255, 1) + `<circle cx="196" cy="420" r="66" fill="#fff"/>`;
        b += P(ridge(K, [[-520, 560], [-260, 490], [0, 566], [180, 590], [380, 540], [560, 470], [760, 560], [1120, 500]], 0.14), 182) + K.vapour({ y: 470, h: 200, v: 240, f: [0.003, 0.012], a: 0.85, k: 2.6, b: 0.6 });
        // Temple in the distance
        const temple = (x, y, s, v) => { let g = P('M-150-128L0-184L150-128ZM-146-126h292v14h-292zM-150 0h300v10h-300zM-162 10h324v12h-324z', v); for (let i = 0; i < 7; i++) g += P(`M${-134 + i * 42}-112h16l2 112h-20z`, v); return at(x, y, s, g); };
        b += temple(214, 616, 0.72, 126) + (K.x0 < 0 ? temple(-260, 622, 0.9, 134) : '') + K.vapour({ y: 520, h: 150, v: 236, f: [0.004, 0.016], a: 0.7, k: 2.8, b: 0.54 });
        // An army on the plain: spears and banners
        b += K.rect(K.lin([[0, 150], [0.3, 92], [1, 30]], 0, 640, 0, 900), K.x0, 640, K.W, 262);
        let host = '', poles = ''; for (let x = K.x0 - 8; x < K.x1 + 8; x += K.rnd(8, 13)) { const y = 676 + K.rnd(-6, 8); host += dot(x, y - 20, 5.4) + `M${n(x - 7)} ${n(y - 15)}h14v40h-14z`; poles += `M${n(x + 5)} ${n(y + 4)}L${n(x + 9)} ${n(y - 74 - K.rnd(0, 18))}`; }
        b += P(host, 58) + L(poles, 62, 1.7) + [[120, 1], [436, 1.1], [-210, 1.1], [820, 1.2], [-420, 0.9], [1000, 1]].map(([x, s]) => at(x, 690, s, L('M0 0L0-140', 50, 3) + P('M-22-138L22-138L20-88Q10-98 0-88Q-10-98-20-88Z', 58))).join('') + K.vapour({ y: 620, h: 150, v: 226, f: [0.005, 0.014], a: 0.75, k: 3, b: 0.52 });
        // Fallen columns framing the right
        const column = (x, w, top, base) => { let s = P(`M${x - w} ${base}L${x - w * 0.86} ${top}L${x + w * 0.86} ${top}L${x + w} ${base}Z`, 54); for (let i = -3; i <= 3; i++) s += P(`M${n(x + i * w * 0.27 - 2.4)} ${top}h5l${n(i * w * 0.03)} ${base - top}h-6z`, i % 2 ? 26 : 32); return s + P(`M${x - w * 1.24} ${base}h${n(w * 2.48)}v18h${n(-w * 2.48)}zM${x - w * 1.12} ${base - 12}h${n(w * 2.24)}v12h${n(-w * 2.24)}z`, 48); };
        const cap = (x, w, y) => P(`M${n(x - w * 0.9)} ${y}Q${n(x - w * 1.3)} ${y - 6} ${n(x - w * 1.3)} ${y - 22}h${n(w * 2.6)}Q${n(x + w * 1.3)} ${y - 6} ${n(x + w * 0.9)} ${y}ZM${n(x - w * 1.5)} ${y - 44}h${n(w * 3)}v22h${n(-w * 3)}z`, 50);
        const stone = K.solid({ rough: 4, rf: 0.04, vol: 0.3, vb: 6, vs: 10, az: 200, el: 14, tex: 0.5, tf: [0.03, 0.05], rim: [-3, -1, 2], rv: 236, ra: 0.7 }, K.x0, 0, K.W, 900);
        b += G(column(548, 36, 96, 800) + cap(548, 36, 96) + P('M470-20L640-20L640 52L478 52Z', 40) + column(24, 30, 470, 790).replace(/^/, '') + (K.x0 < 0 ? column(-330, 38, 60, 800) + cap(-330, 38, 60) + column(780, 38, 60, 806) + cap(780, 38, 60) + column(960, 38, 330, 806) + P('M-420-20L-240-20L-240 16L-420 16ZM640-20L880-20L880 16L640 16Z', 40) : ''), stone);
        b += G(P(ridge(K, [[-520, 820], [-200, 800], [80, 812], [300, 800], [600, 808], [1120, 820]], 0.05), 20), K.solid({ rough: 8, vol: 0.4, vb: 5, vs: 18, az: 230, tex: 1.4, tf: [0.03, 0.08], rim: [0, -2, 1.6], rv: 190, ra: 0.5 }, K.x0, 770, K.W, 130));
        // Hoplite: crested helmet, cloak, round shield, spear
        const q = person({ x: 330, y: 846, h: 520, side: -1, lean: 1, armR: [-52, -118, -120], armL: [26, 8], legL: [-13, -4], legR: [12, 10], b: 1.14, v: 12 }), u = q.u, H = q.J.head, S = q.J.sh, B = q.J.pelvis;
        const helm = at(H[0], H[1], u, P('M-6.2 6.2C-6.8 3-5.6 1.4-6.6-.4C-7.4-5.4-3.6-8.2 1-8C6-7.8 8.2-3.6 7.4 1.4C7 4.6 8 6.4 9 8.2L3 9.4L1.6 5.4L-1.6 3L-3 7.6Z', 14) + P('M-4.6-8C-4-14.6 4-17 10-13.6C15.4-10.4 16.4-2 15 5C14.4 8.4 13 10 12.6 12C11.4 7 11 1 9-3C7-7.4 2-9.4-4.6-8Z', 26) + P('M-6.2-.2L-1.6-.6L-1.8 1L-5.8 1.6Z', 0), q.ang);
        const cloak = P(blob([[S[0] - 12, S[1] - 18], [S[0] + 26, S[1] - 14], [S[0] + 58, S[1] + 60], [B[0] + 58, B[1]], [B[0] + 84, B[1] + 130], [B[0] + 128, B[1] + 196], [B[0] + 74, B[1] + 200], [B[0] + 34, B[1] + 188], [B[0] + 8, B[1] + 120], [B[0] - 4, B[1]], [S[0] - 14, S[1] + 60]]), 22), kilt = P(`M${n(B[0] - 36)} ${n(B[1] - 26)}h72l14 76l-20-5l-8 7l-14-7l-12 7l-14-7l-12 6l-22-4z`, 26);
        const hx = q.J.haR[0], hy = q.J.haR[1], spear = L(`M${n(hx + 8)} 850L${n(hx - 12)} 214`, 10, 7) + P(`M${n(hx - 12)} 148L${n(hx - 2)} 196L${n(hx - 9)} 220L${n(hx - 15)} 220L${n(hx - 23)} 196Z`, 30), ex = q.J.elL[0] + 26, ey = q.J.wrL[1] - 4;
        const shield = `<circle cx="${n(ex)}" cy="${n(ey)}" r="86" fill="#222"/><circle cx="${n(ex)}" cy="${n(ey)}" r="70" fill="none" stroke="#3c3c3c" stroke-width="5"/>` + P(`M${n(ex)} ${n(ey - 48)}L${n(ex + 42)} ${n(ey + 40)}L${n(ex + 24)} ${n(ey + 40)}L${n(ex)} ${n(ey - 12)}L${n(ex - 24)} ${n(ey + 40)}L${n(ex - 42)} ${n(ey + 40)}Z`, 76);
        b += G(P('M290 848L380 848L640 912L400 912Z', 0), `opacity=".7" ${K.blur(8, 260, 830, 400, 90)}`);
        b += G(cloak + q.el + kilt + spear + helm, K.solid({ goo: 1.4, rough: 4, vol: 0.66, vb: 9, vs: 17, az: 205, el: 10, tex: 0.6, tf: [0.05, 0.012], rim: [-5, -3, 2.6], rv: 252, ra: 0.95 }, 180, 130, 340, 740)) + G(shield, K.solid({ rough: 2, vol: 0.42, vb: 14, vs: 24, az: 215, el: 14, tex: 0.12, tf: [0.05, 0.05], rim: [-4, -4, 2], rv: 250, ra: 0.9 }, ex - 100, ey - 100, 200, 200));
        return b + K.vapour({ y: 720, h: 180, v: 200, f: [0.005, 0.014], a: 0.4, k: 3.4, b: 0.46, end: 0.6, mid: 0.7 }) + P(specks(K, 50, K.x0, 200, K.W, 640, 0.8, 2.2), 255, 'opacity=".6"');
      },
    },

    anime: {
      name: 'Anime', pal: ['#0c0626', '#3a2c86', '#b45fb8', '#ffb0b8', '#fff7ec'], edge: 0.38, grain: 0.08,
      draw(K) {
        let b = K.rect(K.lin([[0, 60], [0.4, 128], [0.72, 226], [1, 120]])) + P(specks(K, Math.round(K.W / 10), K.x0, 0, K.W, 300, 0.6, 2), 255, 'opacity=".8"');
        // Towering clouds with hard lit edges
        const tall = (x, y, s, v) => { let d = ''; for (const [a, c, q] of [[-230, 40, 40], [-176, 14, 54], [-116, -24, 62], [-50, -62, 70], [16, -104, 62], [70, -76, 66], [128, -34, 62], [184, 6, 54], [236, 36, 40], [0, 24, 96], [-100, 44, 70], [110, 40, 80], [-14, -140, 40], [52, -146, 42]]) d += dot(x + a * s, y + c * s, q * s); return P(d, v); };
        const cel = (y, h, v) => K.solid({ goo: 1.4, rough: 7, rf: 0.03, vol: 0.2, vb: 14, vs: 30, az: 230, tex: 0.2, rim: [9, 11, 1.2], rv: v, ra: 0.95 }, K.x0, y, K.W, h);
        b += K.glow(332, 400, 470, 255, 0.75) + G(tall(560, 560, 1.05, 178) + tall(10, 610, 0.8, 172) + (K.x0 < 0 ? tall(-350, 580, 1.2, 168) + tall(920, 580, 1.3, 170) : ''), cel(180, 480, 250));
        b += `<circle cx="318" cy="360" r="172" fill="${K.lin([[0, 255], [1, 238]], 0, 190, 0, 540)}"/>`;
        // The mountain, the torii
        b += P('M-60 660C60 628 150 560 214 498L236 512L256 498L280 516L302 500L326 512C392 572 500 632 640 660Z', 150) + P('M214 498L236 512L256 498L280 516L302 500L326 512L348 534L324 526L308 548L288 530L270 556L250 532L228 546L214 528L190 524Z', 250) + K.vapour({ y: 560, h: 150, v: 246, f: [0.003, 0.02], a: 0.8, k: 3.4, b: 0.55 });
        b += K.rect(K.lin([[0, 170], [1, 60]], 0, 664, 0, 860), K.x0, 664, K.W, 240) + K.vapour({ y: 664, h: 180, f: [0.012, 0.13], o: 2, k: 9, b: 0.5, fill: K.rad(318, 664, 240, [[0, 255, 1], [1, 255, 0]], 190) });
        b += G(at(470, 716, 1, P('M-112-252Q0-232 112-252L104-226Q0-208-104-226ZM-92-190h184v15h-184zM-9-214h18v28h-18zM-68-222L-54-222L-52 0L-72 0ZM54-222L68-222L72 0L52 0Z', 34)), K.solid({ rough: 1, vol: 0.3, vb: 4, rim: [-3, -2, 1], rv: 240 }, 340, 440, 260, 290));
        b += G(P(ridge(K, [[-520, 780], [-240, 740], [0, 772], [120, 760], [250, 762], [360, 790], [520, 800], [760, 770], [1120, 800]], 0.08), 22) + P(grass(K, 806, 56, 260, 0.45), 22), K.solid({ rim: [0, -3, 1], rv: 190, ra: 0.6 }, K.x0, 690, K.W, 210));
        // Swordsman, wind behind
        const q = person({ x: 214, y: 774, h: 420, side: 1, lean: 2, bow: -2, armR: [34, 48, 50], armL: [-22, 30, 60], legL: [-15, -8], legR: [17, 3], b: 0.95, v: 14 }), u = q.u, H = q.J.head, S = q.J.sh, B = q.J.pelvis;
        const kimono = P(blob([[S[0] - 24, S[1] - 14], [S[0] + 22, S[1] - 12], [S[0] + 32, S[1] + 40], [B[0] + 24, B[1] - 16], [B[0] + 40, B[1] + 60], [B[0] + 66, B[1] + 166], [B[0] + 14, B[1] + 170], [B[0] - 4, B[1] + 120], [B[0] - 26, B[1] + 172], [B[0] - 84, B[1] + 158], [B[0] - 46, B[1] + 60], [B[0] - 28, B[1] - 16], [S[0] - 34, S[1] + 40]]), 18), coat = P(blob([[S[0] - 10, S[1] - 14], [S[0] - 30, S[1] + 40], [B[0] - 36, B[1]], [B[0] - 96, B[1] + 50], [B[0] - 176, B[1] + 62], [B[0] - 150, B[1] + 84], [B[0] - 186, B[1] + 112], [B[0] - 110, B[1] + 118], [B[0] - 60, B[1] + 104], [B[0], B[1] + 40], [S[0] + 10, S[1] + 30]]), 28);
        const hair = at(H[0], H[1], u, P('M5.4-4.6L7.6-1.8L4.6-2.8L4.4.2L2.2-2.4L.8 1.8L-1-1.4L-1.8 3.4L-4.4 5.4L-5 1.6L-8 3L-6.8-1C-12-1.6-18 1-25-1.4C-20-3-18-4.4-14-5.6C-18-6.6-22-6-25.6-8.6C-19-9-14-10-7.4-6.8L-9-10L-4.8-8.4L-4-11.4L-.8-8.8L2-11L2.8-8L6.4-8.4Z', 6), q.ang), scarf = P(blob([[S[0] + 18, S[1] - 20], [S[0] - 18, S[1] - 26], [S[0] - 80, S[1] - 8], [S[0] - 150, S[1] - 34], [S[0] - 206, S[1] - 18], [S[0] - 150, S[1] - 8], [S[0] - 176, S[1] + 18], [S[0] - 90, S[1] + 16], [S[0] - 14, S[1] + 2], [S[0] + 20, S[1] - 2]]), 92);
        const [hx, hy] = q.J.haR, sword = at(hx, hy, 1, P('M-34-4.5L6-4.5L6 4.5L-34 4.5Z', 8) + P('M6-11h6v22h-6z', 60) + P('M12-4C80-6 160-2 226-16C172 4 80 7 12 4Z', 250), 34);
        b += G(coat + q.el + kimono + hair + scarf, K.solid({ goo: 0.8, rough: 2, vol: 0.22, vb: 6, vs: 14, az: 300, tex: 0.3, rim: [5, -3, 0.9], rv: 252, ra: 0.95 }, -20, 300, 340, 490)) + sword + K.glow(hx + 130, hy + 84, 60, 255, 0.5);
        // Blossom
        const branch = G(P(limb([640, 40, 15], [540, 70, 10], [440, 58, 6], [350, 88, 2.4]) + limb([540, 70, 7], [480, 130, 4], [430, 150, 1.8]) + limb([470, 62, 5], [420, 20, 2]), 14), ''); let bloom = '', petals = '';
        for (const [x, y] of [[352, 88], [380, 74], [410, 62], [430, 150], [456, 136], [420, 20], [444, 40], [480, 60], [500, 118], [530, 76], [560, 50], [590, 84], [474, 92]]) for (let i = 0; i < 5; i++) bloom += dot(x + K.rnd(-20, 20), y + K.rnd(-16, 16), K.rnd(5, 11));
        for (let i = 0; i < K.W / 14; i++) { const x = K.rnd(K.x0, K.x1), y = K.rnd(60, 880), s = K.rnd(4, 10), a = K.rnd(0, 6.3); petals += `M${n(x)} ${n(y)}q${n(Math.cos(a) * s)} ${n(Math.sin(a) * s - s * 0.7)} ${n(Math.cos(a) * s * 1.7)} ${n(Math.sin(a) * s * 1.7)}q${n(-Math.cos(a) * s)} ${n(-Math.sin(a) * s + s * 0.7)} ${n(-Math.cos(a) * s * 1.7)} ${n(-Math.sin(a) * s * 1.7)}Z`; }
        b += G(branch + G(P(bloom, 226), K.solid({ rough: 8, rf: 0.08, vol: 0.2, vb: 4, az: 60, rim: [2, 3, 1], rv: 255 }, 310, 0, 330, 180)), `transform="translate(${n(K.x1 - 600)} 0)"`) + P(petals, 246, 'opacity=".95"');
        return b + G(P(specks(K, 9, K.x0, 200, K.W, 700, 12, 22), 250), `opacity=".5" ${K.blur(5)}`);
      },
      over: (K) => G(K.rect(K.lin([[0, '#2a4cff', 0.6], [0.45, '#ff6fae', 0.2], [1, '#3a1a9a', 0.5]])), 'style="mix-blend-mode:soft-light"'),
    },
  };

  // Plaster in greys, square, lit from one side. v picks one of the plates.
  function plaster(v) {
    const N = 1280, r = random(`plaster ${v}`), K = kit('p', r, 0, N, 0, N), rnd = K.rnd, f = (x) => Math.round(x * 1e5) / 1e5;
    const sliver = (x, y, t, q, w, c) => { const dx = Math.cos(t) * q, dy = Math.sin(t) * q, nx = -Math.sin(t), ny = Math.cos(t), mx = x + dx * 0.55 + nx * c, my = y + dy * 0.55 + ny * c; return `M${n(x)} ${n(y)}Q${n(mx)} ${n(my)} ${n(x + dx)} ${n(y + dy)}Q${n(mx + nx * w)} ${n(my + ny * w)} ${n(x)} ${n(y)}Z`; };
    let ridges = '', fine = '', cracks = '';
    const main = [38, 128, 62, 20][v % 4];
    for (let i = 0; i < 54; i++) {
      const x = rnd(-0.1, 0.95) * N, y = rnd(-0.1, 0.95) * N, t = (r() < 0.7 ? main + rnd(-18, 18) : rnd(0, 180)) * D, q = N * rnd(0.05, 0.24), c = q * rnd(-0.2, 0.2);
      ridges += sliver(x, y, t, q, rnd(2, 9), c);
      for (let j = 0, k = Math.floor(rnd(0, 3)); j < k; j++) { const o = rnd(-40, 40); fine += sliver(x - Math.sin(t) * o, y + Math.cos(t) * o, t + rnd(-0.08, 0.08), q * rnd(0.25, 0.8), rnd(1.2, 3), c * 0.7); }
    }
    for (let i = 0; i < 16; i++) { let x = rnd(0, N), y = rnd(0, N), a = rnd(0, 6.28); cracks += `M${n(x)} ${n(y)}`; for (let j = 0; j < 9; j++) { a += rnd(-0.7, 0.7); cracks += `l${n(Math.cos(a) * rnd(8, 26))} ${n(Math.sin(a) * rnd(8, 26))}`; } }
    const big = N * 1.5, streaks = `<g transform="translate(${N / 2} ${N / 2}) rotate(${main})">${K.rect(255, -big / 2, -big / 2, big, big, `filter="${K.filter(`${K.noise(0.0032, 0.011, 3)}<feColorMatrix in="n" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 2 0 0 0 -.55"/>`, -big / 2, -big / 2, big, big)}"`)}</g>`;
    const src = `<g opacity=".1">${streaks}</g>${P(ridges, 255, 'opacity=".17"')}${P(fine, 255, 'opacity=".16"')}${L(cracks, 255, 1.6, 'opacity=".2"')}`;
    const relief = K.filter(`<feGaussianBlur stdDeviation="1.5" result="s"/>${K.noise(f(0.010), f(0.012), 6)}<feDisplacementMap in="s" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G" result="s"/><feComposite in="s" in2="n" operator="arithmetic" k1="0" k2="1" k3=".12" k4="0"/><feDiffuseLighting surfaceScale="8" diffuseConstant="1.0" lighting-color="#fff"><feDistantLight azimuth="${main < 90 ? 300 : 235}" elevation="38"/></feDiffuseLighting>`, -24, -24, N + 48, N + 48);
    const mottle = K.vapour({ v: 0, f: [0.0026, 0.0032], o: 4, k: 3, b: 0.42, a: 0.3, fill: '#000' }) + K.vapour({ v: 255, f: [0.004, 0.005], o: 4, k: 3, b: 0.36, a: 0.12, fill: '#fff' });
    return page(N, N, K, `<g filter="${relief}">${src}</g>${mottle}`);
  }
  const page = (w, h, K, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${K.x0} ${K.y0} ${K.W} ${K.H}" style="isolation:isolate"><defs>${K.defs.join('')}</defs>${body}</svg>`;
  // One scene in its own colours, 1600 x 900, the middle 600 is the poster. No edge darkening and no grain: the site adds those.
  function scene(id) {
    const S = SCN[id], K = kit('s', random(`${id}|scene`), -500, 1100, 0, 900), art = K.grade(S.pal, S.draw(K), 0.0001) + (S.over ? S.over(K) : '');
    return page(1600, 900, K, art);
  }
  module.exports = { scene, plaster, SCENES: Object.keys(SCN).map((id) => ({ id, name: SCN[id].name, edge: SCN[id].edge == null ? 0.5 : SCN[id].edge })) };
