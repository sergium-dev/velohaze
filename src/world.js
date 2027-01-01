// Route, physics and knob rules. Pure functions, no browser needed.
export const STEP = 5; // metres between route samples
export const TAIL = 1200; // metres of road generated past the finish, so there is always something to look at

export function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y = 0) { // value noise, 0..1
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), u), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}

export const ROUTES = { // villages: how far north the houses look, in degrees (see build.js)
  first: { name: 'First light', km: 5, about: 'Gentle hills and one short, steep climb, about 15 minutes', up: 4, down: 4, seed: 11, villages: 50, ramps: { share: 0.3, from: 7, to: 10 } },
  valley: { name: 'Long valley', km: 40, about: 'Rolling, with steep climbs of up to 14%', up: 6, down: 7, seed: 23, villages: 42, ramps: { share: 0.25, from: 8, to: 14 } },
  stage: { name: 'Grand stage', km: 300, about: 'Mountain passes with stretches of up to 20%, and fast descents', up: 9, down: 14, seed: 42, villages: 46, mountains: true, ramps: { share: 0.2, from: 10, to: 20 } },
};

// Stretches of road, each with one gradient. Climbs are short because riders are slow on them.
export function makeSegments(kind, R = ROUTES[kind]) {
  const r = rng(R.seed), total = R.km * 1000, segs = [];
  let s = 0, height = 0, climbing = 0, last = '';
  const add = (len, grade, surface = 'road') => { segs.push({ s, len, grade, surface }); s += len; height += len * grade / 100; };
  const q = rng(R.seed + 5), ramp = () => { if (!R.ramps || q() >= R.ramps.share) return false; const { from, to } = R.ramps, g = from + q() * (to - from); add(clamp(1700 / g, 90, 200) * (0.8 + q() * 0.4) + 60, g); return true; }; // now and then a climb is short and steep: the steeper, the shorter
  add(250, 0);
  while (s < total + TAIL) {
    if (R.mountains && climbing === 0 && r() < 0.12) climbing = 1;
    if (climbing > 0) { // a pass: 5-10 km up in steps, then down
      const steps = 14 + Math.floor(r() * 14); for (let i = 0; i < steps; i++) { add(250 + r() * 200, 4 + r() * (R.up - 4)); ramp(); }
      add(300, 0); let drop = height; while (drop > 60) { const len = 500 + r() * 900, g = 4 + r() * (R.down - 4); add(len, -g); drop -= len * g / 100; }
      climbing = 0; last = 'down'; continue;
    }
    // stay near the start height overall: high ground makes descents likelier
    const pUp = clamp(0.42 - height / 400, 0.12, 0.7), x = r();
    const type = x < pUp ? 'up' : x < pUp + 0.33 ? 'flat' : 'down';
    if (type === last && r() < 0.7) continue;
    last = type;
    if (type === 'up') { if (ramp()) continue; add(140 + r() * 220, 1.5 + r() * (R.up - 1.5)); }
    else if (type === 'flat') add(250 + r() * 350, (r() - 0.5) * 0.8, r() < 0.35 ? 'gravel' : 'road');
    else add(300 + r() * 400, -(1.5 + r() * (R.down - 1.5)));
  }
  return segs;
}

export const makeRoute = (kind, R = ROUTES[kind]) => layRoad(kind, makeSegments(kind, R), R.km * 1000, R.seed);
export function layRoad(kind, segs, length, seed) { // turns stretches of gradient into a winding road
  const n = Math.ceil((length + TAIL) / STEP) + 4, X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), H = new Float64Array(n), G = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * STEP;
    while (j < segs.length - 1 && s >= segs[j + 1].s) j++;
    const a = segs[j], b = segs[Math.min(j + 1, segs.length - 1)], edge = a.s + a.len;
    let g = a.grade; // ease between gradients over 60 m
    if (edge - s < 30) g = mix(a.grade, b.grade, smooth(edge - 30, edge + 30, s)); else if (j && s - a.s < 30) g = mix(segs[j - 1].grade, a.grade, smooth(a.s - 30, a.s + 30, s));
    // heading stays within +-75 degrees, so the road can never cross itself
    const open = smooth(0, 250, s), h = open * (1.7 * (noise(s / 800, seed) - 0.5) + 0.9 * (noise(s / 260, seed + 9) - 0.5));
    G[i] = g; H[i] = h;
    if (i) { X[i] = X[i - 1] + Math.sin((h + H[i - 1]) / 2) * STEP; Z[i] = Z[i - 1] - Math.cos((h + H[i - 1]) / 2) * STEP; Y[i] = Y[i - 1] + (g + G[i - 1]) / 200 * STEP; }
  }
  return { kind, length, segs, n, X, Y, Z, H, G, seed };
}
const cat = (A, i, u, n) => { const b = A[i], c = A[Math.min(i + 1, n - 1)], a = i ? A[i - 1] : 2 * b - c, d = A[Math.min(i + 2, n - 1)]; return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); };
export function roadAt(R, s, out = {}) {
  const q = clamp(s / STEP, 0, R.n - 1.001), i = Math.floor(q), u = q - i;
  out.x = cat(R.X, i, u, R.n); out.y = cat(R.Y, i, u, R.n); out.z = cat(R.Z, i, u, R.n);
  out.heading = mix(R.H[i], R.H[i + 1], u); out.grade = mix(R.G[i], R.G[i + 1], u);
  return out;
}

// Some bikes count to 32 or 100. There, changes come in bigger steps, and close is good enough.
export const notch = (max) => (max > 16 ? Math.round(max / 11) : 1);
export function offBy(level, target, max = 11) { if (level === null || level === undefined) return 9; const d = Math.abs(level - target) - (max > 16 ? Math.floor(max / 22) : 0); return d <= 0 ? 0 : Math.ceil(d / notch(max)); } // 0 = it fits
// Which knob level a stretch asks for. flat = comfortable level, climb = hard but doable level.
// low = what a descent asks for.
export function targetFor(seg, prefs) {
  const { flat, climb, max, low = 1 } = prefs, g = seg.grade, n = notch(max);
  let t = g >= 0 ? mix(flat, climb, clamp(g / 7, 0, 1)) : mix(flat, low, clamp(-g / 4, 0, 1));
  if (seg.surface === 'gravel') t += n;
  return clamp(flat + Math.round((t - flat) / n) * n, low, max);
}
// Join neighbours that ask for the same level, so a lantern always means "turn the knob".
export function makeCues(route, prefs) {
  const cues = [];
  for (const g of route.segs) { const level = targetFor(g, prefs), p = cues[cues.length - 1]; if (!p || p.level !== level) cues.push({ s: g.s, level, surface: g.surface, grade: g.grade }); }
  return cues;
}
export function cueIndex(cues, s) { let a = 0, b = cues.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (cues[m].s <= s) a = m; else b = m - 1; } return a; }

// Speed from power: gravity, rolling resistance, air. Speeds in m/s, gradient in %.
const CRAWL = 0.3; // m/s. Power over speed has no limit at a standstill, so below this the legs push as hard as they do here
export function forces(v, power, grade, mass, surface = 'road', tuck = v > 11 && power < 40 ? 0.24 : 0.34) { // newtons: push drives, the rest hold back (hill is negative going down)
  const th = Math.atan(grade / 100);
  return { push: Math.min(power * 0.97 / Math.max(v, CRAWL), 300), hill: mass * 9.81 * Math.sin(th), roll: v > 0.05 ? mass * 9.81 * (surface === 'gravel' ? 0.008 : 0.005) : 0, air: 0.6 * tuck * v * v };
}
export function stepSpeed(v, power, grade, mass, dt, surface = 'road') {
  const tuck = v > 11 && power < 40 ? 0.24 : 0.34;
  const n = Math.max(1, Math.ceil(dt / 0.05)), h = dt / n;
  for (let i = 0; i < n; i++) {
    const f = forces(v, power, grade, mass, surface, tuck);
    v = Math.max(0, v + (f.push - f.hill - f.roll - f.air) / (mass * 1.03) * h);
  }
  return v;
}

export const GRACE = 9; // seconds to answer a change before the haze closes in
export const newFlow = () => ({ flow: 0.15, clear: 0, since: 99, cue: 0 });
// The haze: clears while the knob fits the land, closes in when it doesn't. There are a few seconds of grace after each change.
export function stepFlow(f, { level, target, max, cue, speed, pedalling }, ds, dt) {
  if (cue !== f.cue) { f.cue = cue; f.since = 0; } else f.since += dt;
  const off = offBy(level, target, max), moving = speed > 0.25 /* the steepest climbs are ridden at walking pace */ && (pedalling || speed > 5);
  let rate = 0;
  if (!moving) rate = -1 / 60;
  else if (off === 0) rate = 1 / 28;
  else if (f.since > GRACE) rate = off === 1 ? -1 / 90 : -1 / 22;
  f.flow = clamp(f.flow + rate * dt, 0, 1);
  if (moving && off === 0) f.clear += ds;
  return f;
}
// Pedal torque per knob level. Levels 1, 2 and 6 come from a real Basic-Fit bike; the rest are guesses to fill the gaps.
export const TORQUE = [0.7, 1.5, 2.8, 5.5, 10, 15.5, 21.5, 27, 33, 40, 47, 55];
export const simPower = (level, cadence) => Math.round(TORQUE[clamp(Math.round(level), 0, 11)] * cadence * 2 * Math.PI / 60);
export const torqueAt = (level, max = 11) => { const x = clamp(max > 16 ? level / max * 11 : level, 0, 11), i = Math.min(10, Math.floor(x)); return mix(TORQUE[i], TORQUE[i + 1], x - i); }; // between levels, and for bikes that count further
