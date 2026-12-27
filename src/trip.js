// A road made to order: this many kilometres, with this many metres of climbing. Pure functions.
import { TAIL, STEP, clamp, layRoad, rng } from './world.js';
export const MOST = { km: 500, steep: 80 }; // longest ride, and the most climbing that fits in a kilometre
export const mostUp = (km) => Math.floor(km * MOST.steep);
export function tidy(km, up) { const k = clamp(Math.round(km * 10) / 10 || 1, 1, MOST.km); return { km: k, up: clamp(Math.round(up) || 0, 0, mostUp(k)) }; }
export const nameOf = ({ km }) => `${km} km ride`;
export function feel({ km, up }) { const d = up / km; return d < 3 ? 'Flat' : d < 8 ? 'Gentle hills' : d < 16 ? 'Rolling hills' : d < 28 ? 'Hilly' : d < 55 ? 'Mountains' : 'One long climb after another'; }
export const guessTime = ({ km, up }) => km * 1000 / 7 + up * 4; // seconds, for an easy pace

export function climbOf(R) { let up = 0; for (let i = 1, n = Math.round(R.length / STEP); i <= n; i++) up += Math.max(0, R.Y[i] - R.Y[i - 1]); return up; }
// Splits the climbing over hills: the more climbing, the fewer and longer they are, up to real mountain passes
function pieces({ km, up }, seed) {
  const r = rng(seed), total = km * 1000, dense = up / km, steep = clamp(2 + dense / 6, 2, 9), climbing = up / steep * 100, falling = Math.min(climbing / 1.15, Math.max(0, total * 0.94 - climbing)), flat = total - climbing - falling;
  const hills = up ? Math.max(1, Math.round(km / (3 + dense / 4))) : 0, share = Array.from({ length: hills }, () => 0.6 + r() * 0.8), all = share.reduce((a, x) => a + x, 0), rests = Array.from({ length: hills + 1 }, () => 0.5 + r()), rest = rests.reduce((a, x) => a + x, 0), segs = []; let s = 0;
  const add = (len, grade, surface = 'road') => { if (len < 1) return; segs.push({ s, len, grade, surface }); s += len; };
  const run = (len, short, long, grade, surface) => { const n = Math.max(1, Math.round(len / (short + r() * (long - short)))), cut = Array.from({ length: n }, () => 0.7 + r() * 0.6), sum = cut.reduce((a, x) => a + x, 0); for (const c of cut) add(len * c / sum, grade(), surface()); };
  const road = () => 'road', level = (len) => run(len, 250, 700, () => (r() - 0.5) * Math.min(0.8, dense / 10), () => (r() < 0.25 && s > 400 ? 'gravel' : 'road'));
  level(flat * rests[0] / rest);
  for (let i = 0; i < hills; i++) { const part = share[i] / all; run(climbing * part, 200, 450, () => steep * (0.6 + r() * 0.8), road); run(falling * part, 300, 900, () => -steep * 1.15 * (0.6 + r() * 0.8), road); level(flat * rests[i + 1] / rest); }
  add(TAIL + total - s, 0); return segs;
}
export function makeTrip(kind, spec, seed) { // builds the road, measures its climbing and corrects the hills until it is right
  const segs = pieces(spec, seed); let R = layRoad(kind, segs, spec.km * 1000, seed);
  for (let i = 0; i < 6; i++) { const got = climbOf(R); if (!spec.up || Math.abs(got - spec.up) < Math.max(1, spec.up * 0.005)) break; for (const g of segs) if (g.grade > 0) g.grade = Math.min(g.grade * spec.up / got, 14); R = layRoad(kind, segs, spec.km * 1000, seed); }
  return R;
}
