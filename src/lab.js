// The test ride: try the riding, physics and haze without a bike. The rules at the top are plain functions; the panel below them only sets `lab`.
import { forces, stepSpeed, clamp } from './world.js';
import { WEATHERS } from './sky.js';
export const clockText = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;

export const newLab = () => ({ rider: 'me', watts: null, rate: 1, haze: null, hour: null, weather: null }); // null = leave it to the game
const WAITS = { ready: 2.5, late: 14 }; // seconds after a change before the pretend rider turns the knob; the haze forgives the first 9
export const riderTurns = (rider, since) => since > (WAITS[rider] ?? Infinity);

const LEAD = 40; // land this far before a feature, so its gate and the prompt are seen too
const KINDS = { climb: (g) => g.grade >= 1.5, descent: (g) => g.grade <= -1.5, gravel: (g) => g.surface === 'gravel' };
export function findSpot(route, s, what) { // metres along the route, or null when there is none
  const segs = route.segs.filter((g) => g.s < route.length); let hit;
  if (what === 'finish') return route.length - 150;
  if (what === 'steepest-climb') { const m = segs.reduce((a, b) => (b.grade > a.grade ? b : a)); hit = m.grade > 0 ? m : null; }
  else if (what === 'steepest-descent') { const m = segs.reduce((a, b) => (b.grade < a.grade ? b : a)); hit = m.grade < 0 ? m : null; }
  else { const is = KINDS[what]; hit = segs.find((g, i) => g.s > s + LEAD + 1 && is(g) && !(i && is(segs[i - 1]))); }
  return hit ? Math.max(0, hit.s - LEAD) : null;
}
export function settles(power, grade, mass, surface) { let v = 5; for (let i = 0; i < 150; i++) v = stepSpeed(v, power, grade, mass, 2, surface); return v; } // the speed this effort ends up at

export function createLab(root, lab, { jump, look }) {
  const at = (k) => root.querySelector(`[data-lab=${k}]`), put = (k, v) => { const e = at(k); if (e.textContent !== v) e.textContent = v; };
  const watts = (n) => `${n} W`, percent = (n) => `${n}% clear`;
  at('rider').onchange = (e) => { lab.rider = e.target.value; e.target.blur(); };
  for (const b of root.querySelectorAll('[data-rate]')) b.onclick = () => { lab.rate = Number(b.dataset.rate); for (const x of root.querySelectorAll('[data-rate]')) x.setAttribute('aria-pressed', String(x === b)); };
  const byHand = (key, scale, show, free = 'game decides') => { // a tick box that takes over from the game, and the slider it unlocks
    const box = at(`${key}On`), slider = at(key), sync = () => { slider.disabled = !box.checked; lab[key] = box.checked ? Number(slider.value) * scale : null; put(`${key}Out`, box.checked ? show(Number(slider.value)) : free); };
    box.onchange = () => { if (box.checked) slider.value = Math.round(look()[key] / scale); sync(); }; slider.oninput = sync; sync();
  };
  byHand('watts', 1, watts); byHand('haze', 0.01, percent); byHand('hour', 0.25, (n) => clockText(n / 4), 'your clock');
  for (const [k, x] of Object.entries(WEATHERS)) at('weather').append(new Option(x.name, k)); at('weather').onchange = (e) => { lab.weather = e.target.value || null; e.target.blur(); };
  at('place').oninput = (e) => jump(Number(e.target.value));
  for (const b of root.querySelectorAll('[data-spot]')) b.onclick = () => { const l = look(), s = findSpot(l.route, l.s, b.dataset.spot); if (s === null) put('note', b.dataset.spot.startsWith('steepest') ? 'This route has none.' : `No more ${b.dataset.spot === 'gravel' ? 'gravel' : `${b.dataset.spot}s`} ahead.`); else { put('note', ''); jump(s); } };
  root.addEventListener('click', (e) => { if (e.detail && root.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') document.activeElement.blur(); }); // after a mouse click the arrow keys go back to the knob
  const sign = (n) => { const r = Math.round(n); return `${r > 0 ? '+' : ''}${r || 0} W`; };
  return { update() {
    const l = look(), f = forces(l.v, l.power, l.grade, l.mass, l.surface), end = settles(l.power, l.grade, l.mass, l.surface), slider = at('place');
    slider.max = Math.floor(l.route.length - 1); slider.value = Math.round(l.s); put('placeOut', `${(l.s / 1000).toFixed(2)} km`);
    put('settles', `${(end * 3.6).toFixed(1)} km/h`); put('legs', sign(f.push * l.v)); put('hill', sign(-f.hill * l.v)); put('rolling', sign(-f.roll * l.v)); put('air', sign(-f.air * l.v));
    put('fit', l.level === l.want ? 'matches' : `${Math.abs(l.level - l.want)} too ${l.level > l.want ? 'high' : 'low'}`);
    put('mood', `${Math.round(l.haze * 100)}% clear, ${lab.haze !== null ? 'held' : l.trend > 0 ? 'clearing' : l.trend < 0 ? 'closing in' : l.level !== l.want && l.since < 9 ? `forgiving for ${Math.ceil(clamp(9 - l.since, 0, 9))} s` : 'steady'}`);
    put('sky', `${clockText(l.hour)}, ${WEATHERS[l.weather.kind].name.toLowerCase()}`);
    put('fps', `${Math.round(l.fps)} a second (${l.cost.toFixed(1)} ms)`);
  } };
}
