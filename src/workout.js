// Guided workouts: what a step asks for, how far along you are, and what to tell you. Pure functions, no browser needed.
// A workout: { id, name, about, steps } and each step has either `secs`, or `s` and `end` (metres along the route, for workouts written into a GPX file).
// A step's power: { from, to, give, unit } where unit 'ftp' means a share of your FTP and 'w' means watts; `give` is how far off still counts. null = no power target.
// Its cad: [lowest, highest] rpm or null. tips: [[seconds in, text], ...]
import { clamp, mix, offBy, torqueAt } from './world.js';
import { TRAINERS } from './trainer.js';
import { powerZone } from './metrics.js';
import { TOP_HEART } from './rider.js';
export const NO_FTP = 150; // watts to work from until the rider has set an FTP
const GIVE = 0.07, SETTLE = 8, SHOW = 12; // share of FTP either side; seconds at the start of a step that aren't scored; seconds a tip stays up
export const step = (secs, power, cad = null, name = '', tip = '') => { const [from, to] = Array.isArray(power) ? power : [power, power]; return { secs, power: power === null ? null : { from, to, unit: 'ftp' }, cad, name, tips: tip ? [[0, tip]] : [] }; };
const repeat = (n, ...parts) => Array.from({ length: n }, (_, i) => parts.map((p) => ({ ...p, name: p.name.replace('#', `${i + 1} of ${n}`) }))).flat();
const easy = (secs, name = 'Easy') => step(secs, 0.5, [75, 100], name, 'Take it easy and spin your legs loose.');
const SLOW = [50, 60], FAST = [100, 115];
export const BUILT_IN = [
  { id: 'high-gear', name: 'High gear strength', about: 'Slow, heavy pedalling at 50 to 60 rpm, like a steep climb in a big gear. Builds leg strength.', steps: [step(480, [0.45, 0.7], null, 'Warm-up', 'Start gently. The power rises bit by bit.'), ...repeat(5, step(240, 0.8, SLOW, 'High gear #', 'Heavy pedals, slow legs. Stay seated and push smoothly all the way round.'), easy(180)), step(300, [0.6, 0.4], null, 'Cool-down')] },
  { id: 'fast-legs', name: 'Fast legs', about: 'Quick, light pedalling above 100 rpm. Makes your pedalling smoother.', steps: [step(480, [0.45, 0.65], null, 'Warm-up'), ...repeat(8, step(60, 0.65, FAST, 'Fast legs #', 'Light pedals, quick legs. Keep your hips still.'), easy(120)), step(300, [0.55, 0.4], null, 'Cool-down')] },
  { id: 'sweet-spot', name: 'Sweet spot', about: 'Three steady 10-minute efforts, just under your limit. A lot of fitness for the time.', steps: [step(600, [0.45, 0.75], null, 'Warm-up'), ...repeat(3, step(600, 0.9, [80, 95], 'Sweet spot #', 'Hard but steady. You could say a few words, not a sentence.'), easy(300)), step(300, [0.55, 0.4], null, 'Cool-down')] },
  { id: 'hard-fives', name: 'Hard 3-minute efforts', about: 'Five efforts well above your limit. Short and tough, for a bigger engine.', steps: [step(600, [0.45, 0.75], null, 'Warm-up'), ...repeat(5, step(180, 1.12, [85, 105], 'Hard #', 'Start controlled. The last minute should be a fight.'), easy(180)), step(360, [0.55, 0.4], null, 'Cool-down')] },
  { id: 'short-sharp', name: '30 seconds on, 30 off', about: 'Two sets of ten short, sharp efforts.', steps: [step(600, [0.45, 0.75], null, 'Warm-up'), ...repeat(10, step(30, 1.2, null, 'On #'), step(30, 0.5, null, 'Off #')), easy(300), ...repeat(10, step(30, 1.2, null, 'On #'), step(30, 0.5, null, 'Off #')), step(360, [0.55, 0.4], null, 'Cool-down')] },
  { id: 'easy-45', name: 'Easy endurance', about: 'Steady and comfortable. You should be able to chat the whole way.', steps: [step(300, [0.45, 0.6], null, 'Warm-up'), step(2100, 0.65, [80, 95], 'Steady', 'Comfortable. If you can\'t chat, ease off.'), step(300, [0.6, 0.45], null, 'Cool-down')] },
  { id: 'ftp-test', name: '20-minute FTP test', about: 'Finds the most power you can hold. Afterwards, the History page suggests your FTP.', steps: [step(600, [0.45, 0.75], null, 'Warm-up'), ...repeat(3, step(60, 0.9, [95, 110], 'Wake the legs #'), step(60, 0.5, null, 'Easy')), step(300, 0.55, null, 'Easy', 'Get ready. Have some water.'), { ...step(1200, null, null, 'Test: 20 minutes', 'Go as hard as you can hold for 20 minutes. Start a little easier than you want to.'), open: true, tips: [[0, 'Go as hard as you can hold for 20 minutes. Start a little easier than you want to.'], [600, 'Half way. Hold it steady.'], [900, '5 minutes left. Raise it if you can.'], [1140, 'Last minute. Everything you have.']] }, step(480, [0.5, 0.4], null, 'Cool-down')] },
];

const wattsOf = (x, unit, ftp) => (unit === 'w' ? x : x * ftp);
const ends = (st, ftp) => [st.power.from, st.power.to].map((x) => wattsOf(x, st.power.unit, ftp) / ftp); // as shares of FTP
export const gentle = (st, ftp) => { if (!st.power || st.power.give) return false; const e = ends(st, ftp); return Math.min(...e) <= 0.56 && Math.max(...e) <= 0.76; }; // warm-ups, cool-downs and easy parts. Decided for a whole step, so the target doesn't change its width half-way
export function aim(st, u, ftp, scale = 1) { // what a step asks for, u of the way through: { lo, mid, hi, cad }. Watts are null when there is no power target
  if (!st.power) return { lo: null, mid: null, hi: null, cad: st.cad }; const { from, to, unit, give } = st.power, mid = wattsOf(mix(from, to, clamp(u, 0, 1)), unit, ftp) * scale, off = give ? wattsOf(give, unit, ftp) * scale : Math.max(10, ftp * GIVE, mid * GIVE), rest = gentle(st, ftp); // knob levels are coarse, so there is some room; easy parts may be easier still
  return { lo: Math.max(0, Math.round(rest ? mid * 0.6 : mid - off)), mid: Math.round(mid), hi: Math.round(mid + off), cad: st.cad };
}
const NAMES = ['Easy', 'Endurance', 'Tempo', 'Threshold', 'Hard', 'Very hard', 'Sprint'];
export function stepName(st, ftp) { if (st.name) return st.name; const slow = st.cad && st.cad[1] <= 70, fast = st.cad && st.cad[0] >= 100; if (!st.power) return slow ? 'High gear' : fast ? 'Fast legs' : 'Free ride'; const n = NAMES[powerZone(wattsOf((st.power.from + st.power.to) / 2, st.power.unit, ftp), ftp) - 1]; return slow ? `High gear, ${n.toLowerCase()}` : fast ? `Fast legs, ${n.toLowerCase()}` : n; }
export const lengthOf = (w) => w.steps.reduce((a, s) => a + (s.secs || 0), 0); // seconds; 0 for workouts laid out along a route
export const placed = (w) => w.steps[0]?.s !== undefined;

// Knob levels. torqueAt is what a Basic-Fit bike asks of the legs at each level; `k` corrects it for this bike.
export function levelFor(watts, rpm, k, max) { const want = watts / (rpm * 2 * Math.PI / 60) / k; let best = 1, off = Infinity; for (let l = 1; l <= max; l++) { const d = Math.abs(Math.log(torqueAt(l, max) / Math.max(want, 0.1))); if (d < off) { off = d; best = l; } } return best; }

export const much = (r) => r.scale * r.ease; // how much of the written workout is asked for: the rider's own easier or harder, and what their heart says
// Knob levels are far apart, so a target can fall between two of them. When the legs are fixed too, the target reaches as far as the closest level can be.
// That room is worked out once for a step. Following every small change in what we know of the bike made the target jump about.
function within(r, st, u) {
  const a = aim(st, u, r.ftp, much(r)); if (!a.cad || a.mid === null || a.mid < 5) return a; const rpm = (a.cad[0] + a.cad[1]) / 2, key = `${r.i} ${much(r)} ${r.max}`;
  if (r.room?.key !== key || Math.abs(Math.log(r.k / r.room.k)) > 0.15) { const want = aim(st, 0.5, r.ftp, much(r)).mid / (rpm * 2 * Math.PI / 60) / r.k, l = levelFor(want * r.k * rpm * 2 * Math.PI / 60, rpm, r.k, r.max), t = torqueAt(l, r.max), other = torqueAt(clamp(l + (t > want ? -1 : 1), 1, r.max), r.max); r.room = { key, k: r.k, by: Math.max(Math.sqrt(Math.max(t, other) / Math.min(t, other)), t / want, want / t) * 1.03 }; }
  return { ...a, lo: Math.min(a.lo, Math.floor(a.mid / r.room.by * a.cad[0] / rpm)), hi: Math.max(a.hi, Math.ceil(a.mid * r.room.by)) };
}
export function newRun(workout, ftp, { maxHr = null, byHeart = true } = {}) { return { workout, ftp: ftp || NO_FTP, maxHr: maxHr || TOP_HEART, byHeart, ease: 1, beat: null, high: 0, low: 0, wait: 30, room: null, scale: 1, i: 0, t: 0, done: false, began: false, k: 1, max: 11, watts: 0, rpm: 0, usual: 80, want: null, wantFor: '', fits: false, seen: 0, hits: 0, log: workout.steps.map(() => ({ secs: 0, joules: 0, turns: 0, seen: 0, hits: 0 })) }; }
export function now(r) { // { step, target, left, unit, u, next, free }
  const all = r.workout.steps, st = all[r.i]; if (r.done || !st) return null;
  if (st.s !== undefined) { const before = r.s < st.s, over = r.s >= st.end || (st.secs && r.t >= st.secs); if (before || over) { const n = before ? st : all[r.i + 1]; return { step: null, target: null, left: n ? Math.max(0, n.s - r.s) : null, unit: 'm', u: 0, next: n || null, free: true }; }
    return st.secs ? { step: st, target: within(r, st, r.t / st.secs), left: st.secs - r.t, unit: 's', u: r.t / st.secs, next: all[r.i + 1] || null, free: !st.power && !st.cad } : { step: st, target: within(r, st, 0), left: st.end - r.s, unit: 'm', u: clamp((r.s - st.s) / (st.end - st.s), 0, 1), next: all[r.i + 1] || null, free: !st.power && !st.cad }; }
  return { step: st, target: within(r, st, r.t / st.secs), left: st.secs - r.t, unit: 's', u: r.t / st.secs, next: all[r.i + 1] || null, free: !st.power && !st.cad };
}
// Moves the workout on by dt seconds of riding. Returns true when a new step has begun. Time stands still while you do.
export function ride(r, dt, { s = 0, power, cadence, level, max = 11, moving }) {
  if (r.done) return false; const all = r.workout.steps, near = Math.min(1, dt / 3), was = r.i; r.s = s; r.max = max; r.watts += (power - r.watts) * near; r.rpm += (cadence - r.rpm) * near;
  if (level && r.rpm > 30 && r.watts > 20 && Math.abs(cadence - r.rpm) < 6 && Math.abs(power - r.watts) < 25) { const real = r.watts / (r.rpm * 2 * Math.PI / 60) / torqueAt(level, max); r.k += (clamp(real, 0.25, 4) - r.k) * Math.min(1, dt / 10); } // learns how heavy this bike's levels really are
  if (!moving) { r.fits = false; return false; }
  let fresh = !r.began; if (fresh && all[0].s !== undefined) { while (r.i < all.length - 1 && s >= all[r.i + 1].s) r.i++; if (s > all[r.i].s + 60 && all[r.i].secs) r.t = all[r.i].secs; } /* starting part-way along the route: what is behind you is over */ r.began = true; const cur = now(r), log = r.log[r.i];
  if (cur?.step) { log.secs += dt; log.much = much(r); log.joules += power * dt; log.turns += cadence / 60 * dt; const { lo, hi, cad } = cur.target; r.fits = cur.free || ((lo === null || (r.watts >= lo - 1 && r.watts <= hi + 1)) && (!cad || unknown(r) || (r.rpm >= cad[0] - 2 && r.rpm <= cad[1] + 2))) && r.watts > 5; if (!cur.free && log.secs > SETTLE) { log.seen += dt; r.seen += dt; if (r.fits) { log.hits += dt; r.hits += dt; } } if (!cad && r.rpm > 55) r.usual += (clamp(r.rpm, 60, 100) - r.usual) * Math.min(1, dt / 20); } else r.fits = true;
  if (all[r.i].s !== undefined) { if (s >= all[r.i].s) r.t += dt; while (r.i < all.length - 1 && s >= all[r.i + 1].s) { r.i++; r.t = 0; } const last = all[r.i]; if (r.i === all.length - 1 && s >= last.s && (s >= last.end || (last.secs && r.t >= last.secs))) r.done = true; }
  else { r.t += dt; while (!r.done && r.t >= all[r.i].secs - 1e-9) { r.t -= all[r.i].secs; if (++r.i >= all.length) { r.done = true; r.i = all.length - 1; } } }
  fresh ||= r.i !== was; if (fresh || r.done) { r.fits = false; r.high = r.low = 0; } aimKnob(r, max, fresh); return fresh;
}
function aimKnob(r, max, fresh) { // which level should give the target. It only changes its mind when it is clearly off, so the advice doesn't flicker
  const c = now(r), t = c?.target; if (!t || t.mid === null || t.mid < 5) { r.want = null; return; } const rpm = t.cad ? (t.cad[0] + t.cad[1]) / 2 : r.usual, best = levelFor(t.mid, rpm, r.k, max);
  if (fresh || r.want === null || Math.abs(best - r.want) > 1) r.want = best; else if (best !== r.want) { const off = torqueAt(r.want, max) * r.k * rpm * 2 * Math.PI / 60; if (Math.abs(off - t.mid) > Math.max(12, t.mid * 0.12)) r.want = best; }
}
export const guiding = (r) => { const c = r && now(r); return !!c?.step && (!c.free || !!c.step.open); }; // the workout decides what the knob should do; otherwise the land does
export const worked = (r) => !!r && r.log.some((l) => l.secs >= 1);
export const skip = (r) => { if (r.done || placed(r.workout)) return; r.t = 0; r.began = true; if (++r.i >= r.workout.steps.length) { r.done = true; r.i--; } r.want = null; r.fits = false; };
export function seek(r, secs) { let i = 0, t = clamp(secs, 0, lengthOf(r.workout) - 1); while (t >= r.workout.steps[i].secs) t -= r.workout.steps[i++].secs; Object.assign(r, { i, t, done: false, want: null, fits: false }); } // test rides only
export const spent = (r) => r.workout.steps.slice(0, r.i).reduce((a, s) => a + (s.secs || 0), 0) + (r.done ? r.workout.steps[r.i].secs || 0 : r.t); // seconds into a timed workout

// The heart has the last word on how hard a workout is. Each step has a heart rate that suits it, and the watts move in steps of 5% until the two agree.
const FLOOR = 0.5, TOP = 1.15, five = (x) => Math.round(x / 5) * 5;
export function pulse(r, st, u = 0) { // { lo, hi } in beats a minute, or null where no power is asked for. A gentle step has no lowest, and its highest goes up with the watts
  if (!st?.power) return null; if (gentle(st, r.ftp)) { const [a, b] = ends(st, r.ftp); return { lo: null, hi: five(r.maxHr * (0.47 + 0.42 * mix(a, b, u))) }; } const hi = clamp(0.43 + 0.49 * Math.max(...ends(st, r.ftp)), 0.65, 0.97); return { lo: Math.round(r.maxHr * (hi - 0.14)), hi: Math.round(r.maxHr * hi) };
}
export function listen(r, dt, bpm) { // after ride(), with the heart rate or null. Returns -1 when it has just made the targets easier, 1 when harder, otherwise 0
  const c = r.done ? null : now(r), st = c?.step, p = r.byHeart && bpm > 0 ? pulse(r, st, c?.u) : null; r.aims = p; if (!p) { r.beat = null; r.high = r.low = 0; return 0; }
  r.beat = r.beat === null ? bpm : r.beat + (bpm - r.beat) * Math.min(1, dt / 5); r.wait -= dt; const before = r.workout.steps[r.i - 1], calming = before?.power && r.t < 180 && Math.max(...ends(before, r.ftp)) > Math.max(...ends(st, r.ftp)) + 0.05; // a heart takes a while to come down after something harder
  r.high = r.beat > p.hi + 2 && !calming ? r.high + dt : 0; if (p.lo === null ? r.ease >= 1 || r.beat > p.hi - 8 : r.beat >= p.lo) r.low = 0; else if (r.fits && r.t > 60) r.low += dt; // too low only counts while you do what is asked
  if (r.wait > 0) return 0; const set = (x, wait) => { const was = r.ease; r.ease = Math.round(x * 100) / 100; r.wait = wait; r.high = r.low = 0; return Math.sign(r.ease - was); };
  if (r.high >= 15 && r.ease > FLOOR) return set(Math.max(FLOOR, r.ease - (r.beat > p.hi + 10 ? 0.1 : 0.05)), 45); if (r.low >= 45 && r.ease < (p.lo === null ? 1 : TOP)) return set(r.ease + 0.05, 60); return 0;
}
const panting = (r) => r.high >= 15 && r.ease <= FLOOR; // the targets can't go lower, and the heart is still too fast

const unknown = (r) => r.rpm < 5 && r.watts > 30; // some bikes don't send how fast you pedal
const amount = (n) => (n > 0 ? '+' : '−') + Math.abs(n);
// What to say: { power, legs } are 'ok', 'low', 'high' or null; turn is the level to go to or null; say is one short line
export function advise(r, { level, cadence, trainer = TRAINERS.knob }) {
  const c = now(r); if (!c?.step) return { power: null, legs: null, turn: null, say: '' }; const { lo, hi, cad } = c.target, side = (x, a, b) => (x < a ? 'low' : x > b ? 'high' : 'ok');
  if (cadence < 5 && r.watts < 10) return { power: lo === null ? null : 'low', legs: cad ? 'low' : null, turn: null, say: r.began ? 'Pedal to keep the clock going' : 'Pedal to start the clock' };
  if (c.free) return { power: null, legs: null, turn: null, say: c.step.open ? 'Your own pace' : 'Ride as you like' };
  const power = lo === null ? null : side(r.watts, lo - 1, hi + 1), legs = cad && !unknown(r) ? side(r.rpm, cad[0] - 2, cad[1] + 2) : null, off = (power && power !== 'ok') || (legs && legs !== 'ok'), turn = off && level && r.want && offBy(level, r.want, r.max) ? r.want : null, bits = [];
  if (panting(r)) return { power, legs, turn: null, say: 'Ease off and let your heart settle' }; if (!off) return { power, legs, turn: null, say: 'On target' };
  const say1 = (s) => s[0].toLowerCase() + s.slice(1); if (turn) bits.push(trainer.numbered ? `${say1(trainer.turn(turn > level, turn))} (${amount(turn - level)})` : trainer.nudge(turn > level, false)); else if (power !== 'ok' && power !== null && !level) bits.push(trainer.nudge(power === 'low', false)); else if (power !== 'ok' && power !== null && (!legs || legs === 'ok')) bits.push(cad ? trainer.nudge(power === 'low', true) : `pedal a little ${power === 'low' ? 'faster' : 'slower'}`);
  if (legs === 'low') bits.push('pedal faster'); else if (legs === 'high') bits.push('pedal slower');
  const say = bits.join(', '); return { power, legs, turn, say: say[0].toUpperCase() + say.slice(1) };
}
export function tipAt(r) { const c = now(r); if (!c?.step) return ''; let tip = ''; for (const [at, text] of c.step.tips) if (r.t >= at && r.t < at + SHOW) tip = text; return tip; }

const mins = (s) => (s < 60 ? `${Math.round(s)} s` : s % 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} min` : `${s / 60} min`), far = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
export function describe(st, ftp, scale = 1) { // [name, how long, what to aim for]
  const a = aim(st, 0, ftp, scale), b = aim(st, 1, ftp, scale), what = []; if (a.mid !== null) what.push(a.mid === b.mid ? `${a.mid} W` : `${a.mid}–${b.mid} W`); if (st.cad) what.push(st.cad[0] === st.cad[1] ? `${st.cad[0]} rpm` : `${st.cad[0]}–${st.cad[1]} rpm`);
  return [stepName(st, ftp), st.secs ? mins(st.secs) : far(st.end - st.s), what.join(', ') || (st.open ? 'your best' : 'as you like')];
}
export function outcome(r) { // what is kept with the ride
  const steps = r.workout.steps.map((st, i) => ({ st, l: r.log[i] })).filter((x) => x.l.secs >= 1).map(({ st, l }) => { const asked = l.much ?? much(r), a = aim(st, 0, r.ftp, asked), b = aim(st, 1, r.ftp, asked); return { name: stepName(st, r.ftp), secs: Math.round(l.secs), want: describe(st, r.ftp, asked)[2], watts: Math.round(l.joules / l.secs), rpm: Math.round(l.turns / l.secs * 60), share: l.seen > 0 && (a.mid !== null || b.cad) ? l.hits / l.seen : null }; });
  return { id: r.workout.id, name: r.workout.name, done: r.done, finished: r.log.filter((l, i) => { const st = r.workout.steps[i]; return st.secs ? l.secs >= st.secs * 0.95 : l.secs > 0 && (i < r.i || r.done); }).length, of: r.workout.steps.length, share: r.seen > 0 ? r.hits / r.seen : null, steps };
}
