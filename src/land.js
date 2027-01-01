// The land beside a road that follows a real route, where hairpins bring one stretch of road close to another.
// Each stretch owns the land up to halfway to the next. There, both agree on the height; past it, the land dips under its neighbour's.
import { STEP, clamp, mix, smooth, noise, roadAt } from './world.js';
import { APART } from './gpx.js';
export const CH = 100, N = CH / STEP; // metres, and road samples, in one stretch of land
export const US = [-150, -115, -85, -62, -45, -32, -22, -15, -10, -6.5, -4.2, -3, 0, 3, 4.2, 6.5, 10, 15, 22, 32, 45, 62, 85, 115, 150]; // metres to the side
export const WIDE = [-300, -160, -100, -66, ...US.slice(4, -4), 66, 100, 160, 300]; // the same on a real route, where a bend can point you straight at the edge
const REACH = 350, SPAN = 30, SURE = 11; // metres over which the road shapes the land; stretches that are checked for each other; stretches ahead that trackRoute keeps apart

// Two stretches of road that share one place, far apart along the route, can't both be there. Only one is shown at a time.
export function share(R, a, b) {
  if (Math.abs(a - b) < SURE) return false; if (a > b) [a, b] = [b, a]; const seen = (R.shares ||= new Map()), key = a * 1e5 + b; let is = seen.get(key); if (is !== undefined) return is; is = false;
  const to = Math.min(R.n - 1, (a + 1) * N), end = Math.min(R.n - 1, (b + 1) * N); for (let i = a * N; i <= to && !is; i += 2) for (let j = b * N; j <= end;) { const d = Math.hypot(R.X[i] - R.X[j], R.Z[i] - R.Z[j]); if (d < APART) { is = true; break; } j += Math.max(1, Math.floor((d - APART) / STEP)); }
  seen.set(key, is); return is;
}
// Which stretches to show from metre s: the usual ones, and where the road folds, those that lie close by
export function shown(R, s, x, z, first, last) {
  const k0 = Math.floor(s / CH), end = Math.floor((R.n - 2) * STEP / CH) - 1, close = (k) => { const i = Math.min(k * N + N / 2, R.n - 1), d = Math.hypot(R.X[i] - x, R.Z[i] - z); return d < 450 && d < 0.6 * Math.abs(i * STEP - s); };
  let a = Math.max(0, first), b = Math.min(end, last), up = b, down = a; const clear = (k) => { for (let j = a; j <= b; j++) if (share(R, j, k)) return false; return true; };
  for (let k = b + 1; k <= Math.min(end, k0 + 19); k++) if (close(k)) up = k; for (let k = a - 1; k >= Math.max(0, k0 - 10); k--) if (close(k)) down = k;
  while (b < up && clear(b + 1)) b++; while (a > down && clear(a - 1)) a--; return [a, b];
}

// The road that shapes the land of stretch k, as its first and last sample: as far as it goes without coming back to the same place
function reach(R, k) { let lo = k, hi = k; while (lo > 0 && lo > k - SPAN && !share(R, lo - 1, k)) lo--; while ((hi + 1) * N < R.n && hi < k + SPAN && !share(R, hi + 1, k)) hi++; return [lo * N, Math.min(R.n - 1, (hi + 1) * N)]; }
// Corners of the land for stretch k, with one extra row at each end. Tight bends get rows twice as close. { fine, at: [row][column] = [x, y, z, metres to the side, how far it dips], own: [row] = [first, last column that is this road's] }
export function landFor(R, k) {
  const i0 = k * N, mid = Math.min(i0 + N / 2, R.n - 1), all = reach(R, k), both = (o) => (o < 0 || o * N >= R.n ? all : reach(R, o).map((x, e) => (e ? Math.min(x, all[1]) : Math.max(x, all[0])))), ends = [both(k - 1), both(k + 1)]; let [from, to] = all, n0 = 0, n1 = 0; // where two stretches meet, both go by the road they have in common
  const xs = [], ys = [], zs = [], js = []; for (let j = from; j <= to; j++) if (Math.abs(R.X[j] - R.X[mid]) < 700 && Math.abs(R.Z[j] - R.Z[mid]) < 700) { xs.push(R.X[j]); ys.push(R.Y[j]); zs.push(R.Z[j]); js.push(j); }
  const n = xs.length, px = Float64Array.from(xs), py = Float64Array.from(ys), pz = Float64Array.from(zs);
  const gap = (x, z) => { let best = Infinity, b = 0; for (let j = n0; j < n1; j++) { const dx = px[j] - x, dz = pz[j] - z, d = dx * dx + dz * dz; if (d < best) { best = d; b = js[j]; } } // metres to the nearest road
    for (const e of [b - 1, b]) if (e >= from && e < to) { const ax = R.X[e], az = R.Z[e], bx = R.X[e + 1] - ax, bz = R.Z[e + 1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1); best = Math.min(best, (x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2); } return Math.sqrt(best); };
  const level = (x, z) => { let w = 0, y = 0; for (let j = n0; j < n1; j++) { const dx = px[j] - x, dz = pz[j] - z, d = dx * dx + dz * dz; if (d < REACH * REACH) { const f = 1 - d / (REACH * REACH), v = f * f / ((d + 4) * (d + 4)); w += v; y += v * py[j]; } } return y / w; }; // heights of the roads around, the nearest counting most
  let bend = 0; for (let i = i0; i < Math.min(i0 + N, R.n - 1); i++) bend = Math.max(bend, Math.abs(R.H[i + 1] - R.H[i])); const fine = bend > 0.12 ? 2 : 1, at = [], own = [], P = {};
  for (let r = 0; r < N * fine + 3; r++) {
    [from, to] = r < 2 ? ends[0] : r > N * fine ? ends[1] : all; for (n0 = 0; js[n0] < from;) n0++; for (n1 = n; js[n1 - 1] > to;) n1--;
    const i = clamp(i0 + (r - 1) / fine, 0, R.n - 1.001), { x: X, y: Y, z: Z, heading: h } = roadAt(R, i * STEP, P), c = Math.cos(h), s = Math.sin(h), tilt = (noise(i * STEP / 700, R.seed + 40) - 0.5) * 0.46, half = [0, 0], mine = [0, WIDE.length - 1];
    for (const e of [0, 1]) { const g = e ? 1 : -1, over = (u) => u - gap(X + c * u * g, Z + s * u * g) > 0.4; let a = 4.2, b = Infinity; for (const u of [6.5, 10, 15, 22, 32, 45, 66, 100, 160, 230, 300]) { if (over(u)) { b = u; break; } a = u; } if (b < Infinity) for (let t = 0; t < 5; t++) { const m = (a + b) / 2; if (over(m)) b = m; else a = m; } half[e] = b === Infinity ? b : a; }
    own.push(mine); at.push(WIDE.map((u0, col) => {
      let u = u0, a = Math.abs(u), past = false; const e = u > 0 ? 1 : 0, m = half[e]; if (a > m) { const inner = Math.abs(WIDE[col + (e ? -1 : 1)]); if (inner <= m) { mine[e] = col; a = m; u = e ? m : -m; } else past = true; }
      const x = X + c * u, z = Z + s * u, near = past ? gap(x, z) : a, lean = clamp(u, -150, 150) * tilt * smooth(5, 40, a) * (1 - (m < 300 ? smooth(0.4, 1, a / m) * (1 - smooth(200, 300, m)) : 0)), road = a <= 4.2 ? Y : past ? level(x, z) : mix(Y, level(x, z), smooth(4, 12, a));
      const y = road - 0.05 * smooth(3, 5, near) - 0.35 * smooth(3, 4.6, near) * (1 - smooth(5, 9, near)) + (noise(x / 34, z / 34) * 5 - 1.6) * smooth(4.5, 28, near) + (noise(x / 110, z / 110 + 50) * 34 - 9) * smooth(14, 120, near) + (past ? 0 : lean);
      return [x, y, z, u, past ? Math.min(45, 0.9 * (a - near)) : 0];
    }));
  }
  return { at, own, fine };
}
