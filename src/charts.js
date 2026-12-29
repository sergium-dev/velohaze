// Small charts made of plain HTML and SVG. They stretch with the page. Each has a tooltip (mouse, touch or arrow keys) and a table for screen readers.
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== '') e.textContent = text; return e; };
export function ticks(lo, hi, grain = 0) { // round numbers from at or below lo to at or above hi, three or four steps apart. grain: the smallest step the labels can show, so none repeats or is rounded
  if (!(hi > lo)) hi = lo + 1; const raw = (hi - lo) / 3, p = 10 ** Math.floor(Math.log10(raw)), fits = (s) => !grain || Math.abs(s / grain - Math.round(s / grain)) < 1e-6, step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((s) => s >= raw * 0.999 && s >= grain * 0.999 && fits(s)) ?? grain, from = Math.floor(lo / step + 1e-9), to = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: to - from + 1 }, (_, i) => +((from + i) * step).toPrecision(10));
}
// n places along x (each 0 to 1); say(i) gives the tooltip as [title, [name, value], ...]; labels are [x, text]; pick(i) is called on a click
function frame(box, { n, x, scale, axis, labels, say, title, heads, pick }) {
  const chart = el('div', 'chart'), area = el('div', 'area'), tip = el('div', 'tip'), line = el('i', 'cross'), lo = scale[0], hi = scale[scale.length - 1], y = (v) => (v - lo) / (hi - lo) * 100; let now = -1;
  for (const t of scale) { const g = el('span', 'rule', axis(t)); g.style.bottom = `${y(t)}%`; area.append(g); }
  labels.forEach(([at, text]) => { const s = el('span', 'when', text); s.style.left = `${at * 100}%`; if (at > 0.96) s.style.transform = 'translateX(-100%)'; area.append(s); });
  const show = (i) => { if (i === now) return; now = i; tip.hidden = line.hidden = i < 0; for (const o of area.querySelectorAll('.lit')) o.classList.remove('lit'); if (i < 0) return;
    const [head, ...rows] = say(i); tip.replaceChildren(el('b', '', head), ...rows.map(([k, v, cls]) => { const r = el('div'), name = el('span', cls ? `key ${cls}` : '', k); r.append(name, el('strong', '', v)); return r; }));
    const at = x(i); line.style.left = `${at * 100}%`; tip.style.left = `${at * 100}%`; tip.style.transform = `translateX(${at > 0.5 ? 'calc(-100% - 10px)' : '10px'})`; for (const o of area.querySelectorAll(`[data-i="${i}"]`)) o.classList.add('lit'); };
  const near = (e) => { const r = area.getBoundingClientRect(), at = (e.clientX - r.left) / r.width; let a = 0, b = n - 1; while (a < b) { const m = (a + b) >> 1; if ((x(m) + x(m + 1)) / 2 < at) a = m + 1; else b = m; } return a; };
  area.onpointermove = area.onpointerdown = (e) => show(near(e)); area.onpointerleave = (e) => { if (e.pointerType === 'mouse') show(-1); }; if (pick) { area.classList.add('picks'); area.onclick = (e) => pick(near(e)); }
  area.tabIndex = 0; area.setAttribute('role', 'img'); area.setAttribute('aria-label', title); area.onblur = () => show(-1); tip.hidden = line.hidden = true;
  area.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); show(Math.min(n - 1, Math.max(0, now < 0 ? n - 1 : now + d))); } else if (pick && e.key === 'Enter' && now >= 0) { e.preventDefault(); /* or the same press would also close the ride it opens */ pick(now); } else if (e.key === 'Escape' && now >= 0) { e.stopPropagation(); show(-1); } };
  const table = el('table', 'unseen'), row = (cells, tag) => { const r = el('tr'); r.append(...cells.map((c) => el(tag, '', c))); return r; }; table.append(el('caption', '', title), row(heads, 'th')); for (let i = 0; i < n; i++) { const [head, ...rows] = say(i); table.append(row([head, ...rows.map((r) => r[1])], 'td')); }
  area.append(line, tip); chart.append(area); if (n <= 400) { const hide = el('div', 'unseen'); hide.append(table); chart.append(hide); } box.replaceChildren(chart); return { area, y };
}
export function bars(box, { values, grain, ...how }) {
  const n = values.length, x = (i) => (i + 0.5) / n, { area, y } = frame(box, { ...how, n, x, scale: ticks(0, Math.max(...values), grain), labels: how.labels.map(([i, t]) => [x(i), t]) });
  const cols = el('div', 'cols'); values.forEach((v, i) => { const b = el('i'); b.dataset.i = i; b.style.height = v > 0 ? `max(3px,${y(v)}%)` : '0'; cols.append(b); }); area.prepend(cols);
}
// lines: [{ values, cls }], a missing value (null) leaves a gap. xs: where each value sits, 0 to 1
export function lines(box, { lines: all, xs, dots, zero, grain, ...how }) {
  const every = all.flatMap((l) => l.values.filter((v) => v !== null)), hi = every.reduce((a, b) => Math.max(a, b), -Infinity), lo = zero ? 0 : every.reduce((a, b) => Math.min(a, b), Infinity), { area, y } = frame(box, { ...how, n: xs.length, x: (i) => xs[i], scale: ticks(lo === hi ? lo * 0.9 : lo, hi, grain) });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  for (const { values, cls = '' } of all) { let d = '', on = false; values.forEach((v, i) => { if (v === null) { on = false; return; } d += `${on ? 'L' : 'M'}${(xs[i] * 100).toFixed(2)} ${(100 - y(v)).toFixed(2)}`; on = true; }); const p = document.createElementNS(svg.namespaceURI, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); svg.append(p); }
  area.prepend(svg); if (dots) for (const { values, cls = '' } of all) values.forEach((v, i) => { if (v === null) return; const s = el('i', `dot ${cls}`); s.dataset.i = i; s.style.left = `${xs[i] * 100}%`; s.style.bottom = `${y(v)}%`; area.append(s); });
}
export function meters(box, rows) { // [name, share 0-1, text]
  const top = Math.max(...rows.map((r) => r[1])) || 1, dl = el('dl', 'meters'); for (const [name, share, text] of rows) { const dt = el('dt', '', name), dd = el('dd'), track = el('i'), fill = el('b'); fill.style.width = `${share / top * 100}%`; track.append(fill); dd.append(track, el('span', '', text)); dl.append(dt, dd); } box.replaceChildren(dl);
}
