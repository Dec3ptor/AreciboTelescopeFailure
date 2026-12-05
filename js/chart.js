// Minimal monochrome SVG line chart. No dependencies.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};

function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1;
  const step0 = Math.pow(10, Math.floor(Math.log10(span / n)));
  const err = (span / n) / step0;
  const step = step0 * (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1);
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
const fmt = (v) => {
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e4 || a < 1e-2) return v.toExponential(0).replace('e+', 'e');
  return +v.toPrecision(3) + '';
};

// opts: { series:[{x:[],y:[],label,dash,width,opacity}], points:[{x,y,label,shape}],
//         vlines:[{x,label}], bands:[{x0,x1,label}], hlines:[{y,label}],
//         xlabel, ylabel, logY, logX, xmin,xmax,ymin,ymax, height }
export function lineChart(container, o) {
  container.innerHTML = '';
  const W = container.clientWidth || 640, H = o.height || 320;
  const m = { l: 58, r: 16, t: 14, b: 40 };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', height: H, class: 'chart' }, container);
  const xs = [], ys = [];
  for (const s of o.series || []) { xs.push(...s.x); ys.push(...s.y.filter(v => isFinite(v) && (!o.logY || v > 0))); }
  for (const p of o.points || []) { xs.push(p.x); ys.push(p.y); }
  for (const h of o.hlines || []) ys.push(h.y);
  const tx = o.logX ? Math.log10 : (v) => v, ty = o.logY ? Math.log10 : (v) => v;
  let x0 = o.xmin ?? Math.min(...xs), x1 = o.xmax ?? Math.max(...xs);
  let y0 = o.ymin ?? Math.min(...ys), y1 = o.ymax ?? Math.max(...ys);
  if (!isFinite(y0) || !isFinite(y1)) { y0 = 0; y1 = 1; }
  if (y0 === y1) { y1 = y0 + 1; }
  if (!o.logY && o.ymin === undefined) { const pad = (y1 - y0) * 0.06; y1 += pad; if (y0 > 0 && y0 - pad < 0) y0 = 0; else y0 -= pad; }
  const X = (v) => m.l + (tx(v) - tx(x0)) / (tx(x1) - tx(x0)) * (W - m.l - m.r);
  const Y = (v) => H - m.b - (ty(Math.max(v, o.logY ? 1e-300 : -Infinity)) - ty(y0)) / (ty(y1) - ty(y0)) * (H - m.t - m.b);
  const clipId = 'c' + Math.random().toString(36).slice(2);
  const cp = el('clipPath', { id: clipId }, el('defs', {}, svg));
  el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b }, cp);

  for (const b of o.bands || []) {
    el('rect', { x: X(Math.max(b.x0, x0)), y: m.t, width: Math.max(0, X(Math.min(b.x1, x1)) - X(Math.max(b.x0, x0))), height: H - m.t - m.b, class: 'band' + (b.cls ? ' ' + b.cls : '') }, svg);
    if (b.label) { const t = el('text', { x: X(Math.max(b.x0, x0)) + 4, y: m.t + 11, class: 'band-label' }, svg); t.textContent = b.label; }
  }
  // grid + axes
  const yt = o.logY ? (() => { const a = []; for (let e = Math.floor(Math.log10(y0)); e <= Math.ceil(Math.log10(y1)); e++) a.push(10 ** e); return a.filter(v => v >= y0 * 0.999 && v <= y1 * 1.001); })() : niceTicks(y0, y1);
  for (const v of yt) {
    el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'grid' }, svg);
    const t = el('text', { x: m.l - 6, y: Y(v) + 3, class: 'tick', 'text-anchor': 'end' }, svg); t.textContent = fmt(v);
  }
  const xt = o.logX ? (() => { const a = []; for (let e = Math.floor(Math.log10(x0)); e <= Math.ceil(Math.log10(x1)); e++) a.push(10 ** e); return a.filter(v => v >= x0 && v <= x1); })() : niceTicks(x0, x1, Math.max(3, Math.floor(W / 90)));
  for (const v of xt) {
    const t = el('text', { x: X(v), y: H - m.b + 15, class: 'tick', 'text-anchor': 'middle' }, svg); t.textContent = o.xfmt ? o.xfmt(v) : fmt(v);
  }
  el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'axis' }, svg);
  el('line', { x1: m.l, x2: m.l, y1: m.t, y2: H - m.b, class: 'axis' }, svg);
  if (o.xlabel) { const t = el('text', { x: (W + m.l) / 2, y: H - 6, class: 'axis-label', 'text-anchor': 'middle' }, svg); t.textContent = o.xlabel; }
  if (o.ylabel) { const t = el('text', { x: 12, y: (H - m.b + m.t) / 2, class: 'axis-label', 'text-anchor': 'middle', transform: `rotate(-90 12 ${(H - m.b + m.t) / 2})` }, svg); t.textContent = o.ylabel; }

  const g = el('g', { 'clip-path': `url(#${clipId})` }, svg);
  for (const h of o.hlines || []) {
    el('line', { x1: m.l, x2: W - m.r, y1: Y(h.y), y2: Y(h.y), class: 'hline' }, g);
    if (h.label) { const t = el('text', { x: W - m.r - 4, y: Y(h.y) - 4, class: 'note', 'text-anchor': 'end' }, g); t.textContent = h.label; }
  }
  for (const v of o.vlines || []) {
    el('line', { x1: X(v.x), x2: X(v.x), y1: m.t, y2: H - m.b, class: 'vline' }, g);
    if (v.label) { const t = el('text', { x: X(v.x) - 3, y: m.t + 10 + (v.row || 0) * 11, class: 'note', 'text-anchor': 'end' }, g); t.textContent = v.label; }
  }
  for (const s of o.series || []) {
    let d = '', pen = false;
    for (let i = 0; i < s.x.length; i++) {
      const ok = isFinite(s.y[i]) && (!o.logY || s.y[i] > 0);
      if (!ok) { pen = false; continue; }
      d += (pen ? 'L' : 'M') + X(s.x[i]).toFixed(1) + ' ' + Y(s.y[i]).toFixed(1);
      pen = true;
    }
    el('path', { d, class: 'line', 'stroke-width': s.width || 1.6, 'stroke-dasharray': s.dash || '', opacity: s.opacity ?? 1 }, g);
  }
  for (const p of o.points || []) {
    if (p.shape === 'x') {
      const x = X(p.x), y = Y(p.y), r = 4;
      el('path', { d: `M${x - r} ${y - r}L${x + r} ${y + r}M${x - r} ${y + r}L${x + r} ${y - r}`, class: 'pt-x' }, g);
    } else el('circle', { cx: X(p.x), cy: Y(p.y), r: 3.5, class: p.hollow ? 'pt hollow' : 'pt' }, g);
    if (p.label) { const t = el('text', { x: X(p.x) + 6, y: Y(p.y) - 6, class: 'note' }, g); t.textContent = p.label; }
  }
  // legend
  const labelled = (o.series || []).filter(s => s.label);
  if (labelled.length) {
    const lg = document.createElement('div'); lg.className = 'legend';
    for (const s of labelled) {
      const i = document.createElement('span');
      i.innerHTML = `<svg width="26" height="8"><line x1="0" x2="26" y1="4" y2="4" stroke="currentColor" stroke-width="${s.width || 1.6}" stroke-dasharray="${s.dash || ''}" opacity="${s.opacity ?? 1}"/></svg>${s.label}`;
      lg.appendChild(i);
    }
    container.appendChild(lg);
  }
  return svg;
}
