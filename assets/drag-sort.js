/* Drag to reorder. While a card moves, the page is only measured once and only transforms change:
 * no reordering in the page, no redrawing. The new order is handed over once, at the drop. */
(() => {
  'use strict';
  // o: { el, items, axis: 'x'|'y', scroller, edges: () => [start, end], grab: px from the card's edge, done(index), cancel() }
  window.dragSort = (e, o) => {
    const { el, items } = o, x = o.axis === 'x', from = items.indexOf(el), sc = o.scroller || document.scrollingElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const at = () => (x ? sc.scrollLeft : sc.scrollTop), point = (v) => (x ? v.clientX : v.clientY), base = at();
    const box = items.map((n) => { const b = n.getBoundingClientRect(); return x ? [b.left, b.width] : [b.top, b.height]; });
    const [top, size] = box[from], step = (from + 1 < box.length ? box[from + 1][0] - top : from ? top - box[from - 1][0] - box[from - 1][1] + size : size);
    const grab = o.grab ?? point(e) - top, edges = o.edges(), limit = sc.scrollHeight - sc.clientHeight, wide = sc.scrollWidth - sc.clientWidth;
    let p = point(e), to = from, raf = 0, last = null; const moved = new Map();
    const shift = (n, d) => { if ((moved.get(n) || 0) === d) return; moved.set(n, d); n.style.transform = d ? `translate${x ? 'X' : 'Y'}(${d}px)` : ''; };
    const place = (scroll) => {
      const a = p - grab + scroll - base, end = a + size; to = from;
      while (to + 1 < box.length && end > box[to + 1][0] + box[to + 1][1] / 2) to++;
      if (to === from) while (to > 0 && a < box[to - 1][0] + box[to - 1][1] / 2) to--;
      items.forEach((n, i) => { if (n !== el) shift(n, i > from && i <= to ? -step : i < from && i >= to ? step : 0); });
      el.style.transform = `translate${x ? 'X' : 'Y'}(${a - top}px)`;
    };
    // Scrolls on at an edge, but only while the list itself goes on past it.
    const tick = () => {
      const s = at(), end = box[box.length - 1], go = p < edges[0] && box[0][0] - s + base < edges[0] ? -9 : p > edges[1] && end[0] + end[1] - s + base > edges[1] ? 9 : 0, next = Math.max(0, Math.min(x ? wide : limit, s + go));
      if (next !== s) { if (x) sc.scrollLeft = next; else sc.scrollTop = next; }
      const key = p + ':' + next; if (key !== last) { last = key; place(next); }
      raf = requestAnimationFrame(tick);
    };
    document.documentElement.classList.add('sorting'); el.classList.add('dragging');
    items.forEach((n) => { n.style.transition = n === el || calm ? 'none' : 'transform .16s ease-out'; n.style.willChange = 'transform'; });
    raf = requestAnimationFrame(tick);
    const move = (v) => { if (v.pointerId === e.pointerId) p = point(v); };
    const end = (v) => {
      if (v.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf); if (v.type === 'pointerup') { p = point(v); place(at()); }
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      items.forEach((n) => { n.style.transform = n.style.transition = n.style.willChange = ''; });
      el.classList.remove('dragging'); document.documentElement.classList.remove('sorting');
      if (v.type === 'pointerup' && to !== from) o.done(to); else if (o.cancel) o.cancel();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
})();
