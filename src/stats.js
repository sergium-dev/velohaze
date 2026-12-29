// Numbers for the history page, worked out from saved rides. Pure functions. `now` is a Date; days are the device's own.
import { T, SPEED, POWER, START } from './record.js';
import { stress } from './metrics.js';
export const EFFORTS = [5, 60, 300, 1200, 3600]; // seconds
export const BESTS = 1; // raise this when bestsOf changes, so saved bests are worked out again
// The highest average power held for each length of time, and the top speed. A pause ends an effort.
export function bestsOf(samples) {
  const best = { v: BESTS, power: EFFORTS.map(() => null), speed: 0 }; let sum = [0], from = 0;
  samples.forEach((s, i) => {
    sum.push(sum[i] + s[POWER]); best.speed = Math.max(best.speed, s[SPEED]); if (i && (s[START] || s[T] - samples[i - 1][T] > 3)) from = i;
    EFFORTS.forEach((n, k) => { if (i + 1 - from >= n) { const w = (sum[i + 1] - sum[i + 1 - n]) / n; if (best.power[k] === null || w > best.power[k]) best.power[k] = w; } });
  });
  return best;
}
const day = (d, add = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + add), month = (d, add = 0) => new Date(d.getFullYear(), d.getMonth() + add, 1); // through the calendar, so clock changes don't shift a day
const at = (r) => new Date(r.start * 1000), within = (rides, a, b) => rides.filter((r) => at(r) >= a && at(r) < b);
export const RANGES = { month: '4 weeks', quarter: '3 months', year: '1 year', all: 'All time' };
// The time a range covers, the same length of time before it, and the bars to cut it into
export function period(range, rides, now) {
  const end = day(now, 1), cut = (start, step) => { const bins = []; for (let i = 0; ; i++) { const a = step(i), b = step(i + 1); if (a >= end) break; bins.push({ start: a, end: b }); } return bins; };
  if (range === 'month') { const start = day(now, -27); return { start, end, before: [day(now, -55), start], unit: 'day', bins: cut(start, (i) => day(start, i)) }; }
  if (range === 'quarter') { const start = day(now, -90); return { start, end, before: [day(now, -181), start], unit: 'week', bins: cut(start, (i) => day(start, i * 7)) }; }
  if (range === 'year') { const start = month(now, -11), back = (d) => new Date(d.getFullYear() - 1, d.getMonth(), d.getDate()); return { start, end, before: [back(start), back(end)], unit: 'month', bins: cut(start, (i) => month(start, i)) }; }
  const first = month(rides.length ? new Date(Math.min(...rides.map((r) => r.start)) * 1000) : now), long = (now - first) / 864e5 > 1100, start = long ? new Date(first.getFullYear(), 0, 1) : first;
  return { start, end, before: null, unit: long ? 'year' : 'month', bins: cut(start, (i) => (long ? new Date(start.getFullYear() + i, 0, 1) : month(start, i))) };
}
export const stressOf = (r, ftp) => r.totals.tss ?? stress(r.totals.time, r.totals.np ?? null, ftp); // rides from before the FTP was set use today's
export function sums(rides, ftp = null) {
  const s = { rides: rides.length, distance: 0, time: 0, up: 0, kcal: 0, tss: null, matched: 0 }; let asked = 0; // the distance on roads that ask for a level. A free ride doesn't
  for (const r of rides) { const t = r.totals, load = stressOf(r, ftp); s.distance += t.distance; s.time += t.time; s.up += t.up; s.kcal += t.joules / 1000; if (t.matched != null) { s.matched += t.matched; asked += t.distance; } if (load !== null) s.tss = (s.tss ?? 0) + load; }
  return { ...s, match: asked > 1 ? s.matched / asked : null };
}
export function overview(rides, range, now, ftp = null) {
  const p = period(range, rides, now), inside = within(rides, p.start, p.end), old = p.before && within(rides, ...p.before);
  return { ...p, rides: inside, now: sums(inside, ftp), was: old?.length ? sums(old, ftp) : null, bins: p.bins.map((b) => ({ ...b, ...sums(within(inside, b.start, b.end), ftp) })) };
}
// Weeks in a row (from Monday) with at least one ride. This week only counts against you once it is over.
export function streak(rides, now) {
  const monday = (d) => day(d, -((d.getDay() + 6) % 7)), had = new Set(rides.map((r) => +monday(at(r)))); let w = monday(now), n = 0;
  if (!had.has(+w)) w = day(w, -7); while (had.has(+w)) { n++; w = day(w, -7); } return n;
}
// Fitness is what you've built over about six weeks, fatigue what the last week cost, and form is what is left: the usual 42 and 7 day averages of training stress
export function condition(rides, ftp, now) {
  const loads = new Map(); let any = false; for (const r of rides) { const x = stressOf(r, ftp); if (x === null) continue; any = true; const k = +day(at(r)); loads.set(k, (loads.get(k) || 0) + x); }
  if (!any) return null; const days = [], first = new Date(Math.min(...loads.keys())); let fitness = 0, fatigue = 0;
  for (let i = 0, d = first; d <= now; d = day(first, ++i)) { const x = loads.get(+d) || 0, form = fitness - fatigue; fitness += (x - fitness) / 42; fatigue += (x - fatigue) / 7; days.push({ date: d, fitness, fatigue, form, stress: x }); }
  return days.length ? days : null;
}
// The best of everything, each with the ride it came from
export function records(rides) {
  const top = (get) => { let best = null; for (const r of rides) { const value = get(r); if (value > 0 && (!best || value > best.value)) best = { value, ride: r }; } return best; };
  return { power: EFFORTS.map((_, k) => top((r) => (r.totals.guessed ? null : r.bests?.power[k]))) /* a guess is no record */, distance: top((r) => r.totals.distance), time: top((r) => r.totals.time), up: top((r) => r.totals.up), speed: top((r) => r.bests?.speed) };
}
export function guessFtp(rides, now) { const best = records(within(rides, day(now, -90), day(now, 1))).power[3]; return best && Math.round(best.value * 0.95); } // 95% of the best 20 minutes
export function zoneTime(rides, key) { let all = null; for (const r of rides) { const z = r.totals[key]; if (z) all = (all || z.map(() => 0)).map((x, i) => x + z[i]); } return all; } // seconds in each zone
