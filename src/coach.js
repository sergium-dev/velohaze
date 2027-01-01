// Shows workouts: the list and preview in the menu, the panel while riding, and the results. The rules are in workout.js.
import { advise, aim, describe, lengthOf, much, now, placed, stepName, tipAt } from './workout.js';
const $ = (id) => document.getElementById(id), put = (e, v) => { if (e.textContent !== v) e.textContent = v; };
const el = (tag, text = '', cls = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const clock = (t) => { const s = Math.max(0, Math.ceil(t - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, metres = (m) => (m < 1000 ? `${Math.ceil(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
export const minutes = (secs) => { const m = Math.round(secs / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };

// The workout as blocks: wide = long, tall = hard. Heavy gears are orange and fast legs green, as on the knob.
export function blocks(c, w, h, top, workout, ftp, length, [plain, slow, fast]) {
  const road = placed(workout), total = road ? length : lengthOf(workout); let from = 0;
  for (const st of workout.steps) { const a = road ? st.s : from, b = road ? (st.secs ? Math.min(st.end, st.s + st.secs * 7) : st.end) : from + st.secs, x0 = Math.round(a / total * w), x1 = Math.max(x0 + 1, Math.round(b / total * w)), gap = x1 - x0 > 3 ? 1 : 0; from = b; c.fillStyle = st.cad && st.cad[1] <= 70 ? slow : st.cad && st.cad[0] >= 95 ? fast : plain;
    for (let x = x0; x < x1 - gap; x++) { const { mid } = aim(st, (x - x0) / (x1 - x0), ftp), share = mid === null ? (st.open ? 1 : 0.4) : mid / ftp, t = Math.round(5 + Math.min(1, share / 1.25) * (h - 5)); c.fillRect(x, top + h - t, 1, t); } }
}
export function hills(canvas, route) { // the road's shape, from start to finish
  const w = canvas.width = Math.max(200, Math.round(canvas.clientWidth)), h = canvas.height = Math.max(20, Math.round(canvas.clientHeight)), c = canvas.getContext('2d'), n = Math.floor(route.length / 5); let lo = 1e9, hi = -1e9; for (let i = 0; i <= n; i++) { lo = Math.min(lo, route.Y[i]); hi = Math.max(hi, route.Y[i]); }
  c.fillStyle = '#b9aeb4'; for (let x = 0; x < w; x++) { const t = Math.round(4 + (route.Y[Math.round(x / (w - 1) * n)] - lo) / Math.max(hi - lo, 40) * (h - 4)); c.fillRect(x, h - t, 1, t); }
}
export function preview(canvas, workout, ftp, length, h = 56) { const w = canvas.width = Math.max(200, Math.round(canvas.clientWidth)), _ = canvas.height = h; blocks(canvas.getContext('2d'), w, h, 0, workout, ftp, length, ['#b9aeb4', '#ffb45c', '#8fdccd']); }
export const stepList = (workout, ftp) => workout.steps.map((s) => { const [name, long, what] = describe(s, ftp), li = el('li'); li.append(el('b', name), ` ${long}, ${what}`); return li; });

// The panel while riding. `land` is what the ordinary game would say, for parts with no target.
let shown = '', shownAt = 0;
function gauge(box, a, b, mid, mine, side, unit) { // the band stays in the middle, so the job is always the same: bring the marker to the band
  const at = (x) => Math.max(1, Math.min(99, 50 + (x - mid) / Math.max(mid, 1) * 100)), [me, aimAt, bar] = box.children, [band, mark] = bar.children; put(me, String(Math.round(mine))); put(aimAt, `aim ${a === b ? Math.round(mid) : `${a}–${b}`} ${unit}`); box.className = side === 'ok' ? 'ok' : 'off';
  return { band(lo, hi) { band.style.left = `${at(lo)}%`; band.style.right = `${100 - at(hi)}%`; mark.style.left = `${at(mine)}%`; } };
}
export function showGuide(r, { level, cadence, land, trainer, t }) { // returns what a screen reader should hear
  const c = now(r), box = $('guide'); if (!c) { box.className = 'over'; put($('gName'), 'Workout done'); put($('gLeft'), ''); put($('gTip'), ''); put($('gHeart'), ''); return 'Workout done'; }
  const ad = advise(r, { level, cadence, trainer }), next = c.next && describe(c.next, r.ftp, much(r)), near = c.left !== null && c.left <= (c.unit === 's' ? 20 : 200), tip = near && next ? `Next: ${next[0]}, ${next[1]}, ${next[2]}` : tipAt(r); // what comes next is only news shortly before it does
  box.className = c.step && c.target.cad && c.target.cad[1] <= 70 ? 'slow' : '';
  put($('gName'), c.step ? stepName(c.step, r.ftp) : 'Open road'); put($('gLeft'), c.left === null ? '' : c.unit === 's' ? clock(c.left) : metres(c.left));
  { const p = r.aims; put($('gHeart'), !p ? '' : p.lo === null ? `Heart: keep under ${p.hi} bpm` : `Heart: aim ${p.lo}–${p.hi} bpm`); $('gHeart').className = p && r.high > 3 ? 'off' : ''; }
  const { lo, mid, hi, cad } = c.target || { lo: null, cad: null }; $('gPower').hidden = lo === null; $('gLegs').hidden = !cad; $('gauges').hidden = lo === null && !cad;
  if (lo !== null) gauge($('gPower'), mid, mid, mid, r.watts, ad.power, 'W').band(lo, hi); if (cad) gauge($('gLegs'), cad[0], cad[1], (cad[0] + cad[1]) / 2, r.rpm, ad.legs, 'rpm').band(cad[0], cad[1]);
  const free = c.free && !c.step?.open, say = free && r.began && cadence >= 5 ? land || ad.say || 'Ride as you like' : ad.say || 'Ride as you like'; if (say !== shown && (t - shownAt > 1200 || shown === '')) { shown = say; shownAt = t; } // held for a moment so it can be read
  put($('gSay'), shown); $('gSay').className = shown === 'On target' ? 'ok' : c.free ? '' : 'off'; put($('gTip'), tip);
  return `${stepName(c.step || { name: 'Open road' }, r.ftp)}. ${c.step ? describe(c.step, r.ftp, much(r)).slice(1).join(', ') : ''}`;
}
export const freshGuide = () => { shown = ''; shownAt = 0; };

export function stepResults(w) { // the steps of a finished workout, or null when there is nothing to tell
  if (!w?.steps.length) return null; const box = el('details', '', 'steps'), table = el('table'), head = el('tr'), body = el('tbody'); for (const t of ['Step', 'Aim', 'You', 'On target']) { const th = el('th', t); th.scope = 'col'; head.append(th); }
  for (const s of w.steps) { const tr = el('tr'), th = el('th', s.name); th.scope = 'row'; th.append(el('small', clock(s.secs))); tr.append(th, el('td', s.want), el('td', `${s.watts} W, ${s.rpm} rpm`), el('td', s.share === null ? '' : `${Math.round(s.share * 100)}%`)); body.append(tr); }
  const top = el('thead'); top.append(head); table.append(top, body); box.append(el('summary', 'Step by step'), table); return box;
}
