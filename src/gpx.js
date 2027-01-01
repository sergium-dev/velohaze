// Turns a GPX file into a route. Distance, hills and bends follow the file. Only where the road meets itself again within
// a kilometre or so (laps, turning round and riding back, loops under a bridge) are the bends opened out: two roads can't share one place.
import { readZwo, planFromPlaces } from './plans.js';
import { STEP, TAIL, clamp, mix, smooth, noise } from './world.js';
const RAD = Math.PI / 180, EARTH = 6371008.8;
export const SEA = 200; // exports add 200 m, so it is taken off here and real heights come out right
export const LIMITS = { bytes: 60e6, short: 500, long: 1000e3 };

export function decode(bytes) { // most files are UTF-8; follow the byte marks or the declared encoding when they are not
  const b = new Uint8Array(bytes), head = String.fromCharCode(...b.slice(0, 200)), said = b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : b[0] === 0xFE && b[1] === 0xFF ? 'utf-16be' : /encoding=["']([\w-]+)["']/.exec(head)?.[1] || 'utf-8';
  try { return new TextDecoder(said).decode(b); } catch { return new TextDecoder().decode(b); }
}
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, x) => x.replace(/&/g, '&amp;')).replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => { if (e[0] !== '#') return NAMED[e] ?? m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/\s+/g, ' ').trim();
const metres = (a, b) => { const p = Math.sin((b[0] - a[0]) * RAD / 2), q = Math.sin((b[1] - a[1]) * RAD / 2); return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(p * p + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * q * q))); };

// Reads the points. Returns { name, parts: [[ [lat, lon, height or null], ... ], ...] }
export function readGpx(text) {
  const t = text.replace(/<!--[\s\S]*?-->/g, ''); if (!/<(?:[\w.-]+:)?gpx[\s>]/i.test(t)) throw new Error('This isn\'t a GPX file.');
  const collect = (tag, part) => {
    const parts = [[]], re = new RegExp(`<(?:[\\w.-]+:)?(${part}|${tag})\\b([^>]*)>`, 'g'); let m;
    while ((m = re.exec(t))) {
      if (m[1] === part) { if (parts[parts.length - 1].length) parts.push([]); continue; }
      const lat = parseFloat(/\blat\s*=\s*["']([^"']*)/.exec(m[2])?.[1]), lon = parseFloat(/\blon\s*=\s*["']([^"']*)/.exec(m[2])?.[1]); if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (lat === 0 && lon === 0)) continue;
      let ele = null; if (!m[2].endsWith('/')) { const end = t.indexOf('<', re.lastIndex), close = t.indexOf(`${tag}>`, re.lastIndex), e = /<(?:[\w.-]+:)?ele>\s*([-+\d.eE]+)/.exec(t.slice(end, close < 0 ? end + 400 : close)); const h = e ? parseFloat(e[1]) : NaN; if (h > -500 && h < 9000) ele = h; }
      parts[parts.length - 1].push([lat, lon, ele]);
    }
    return parts.filter((p) => p.length);
  };
  let parts = collect('trkpt', 'trkseg'); if (!parts.length) parts = collect('rtept', 'rte');
  if (!parts.length) throw new Error(/<(?:[\w.-]+:)?wpt\b/.test(t) ? 'This file only has separate places marked, not a route to follow.' : 'There\'s no route in this file.');
  const named = /<(?:[\w.-]+:)?(?:trk|rte)>\s*(?:<(?!\/?(?:[\w.-]+:)?(?:trkseg|trkpt|rtept|name)\b)[^>]*>[^<]*)*<(?:[\w.-]+:)?name>([\s\S]*?)<\/(?:[\w.-]+:)?name>/.exec(t) || /<(?:[\w.-]+:)?metadata>[\s\S]*?<(?:[\w.-]+:)?name>([\s\S]*?)<\/(?:[\w.-]+:)?name>/.exec(t);
  return { name: named ? plain(named[1]).slice(0, 80) : '', parts };
}

// Places marked in the file, with their words: [[lat, lon], name, description]. Route points can carry words too.
export function readPlaces(text) {
  const t = text.replace(/<!--[\s\S]*?-->/g, ''), out = [];
  for (const m of t.matchAll(/<(?:[\w.-]+:)?(wpt|rtept)\b([^>]*[^/>])>([\s\S]*?)<\/(?:[\w.-]+:)?\1>/g)) { const n = (k) => parseFloat(new RegExp(`\\b${k}\\s*=\\s*["']([^"']*)`).exec(m[2])?.[1]), word = (k) => plain(new RegExp(`<(?:[\\w.-]+:)?${k}>([\\s\\S]*?)</(?:[\\w.-]+:)?${k}>`).exec(m[3])?.[1] || ''), at = [n('lat'), n('lon')], name = word('name'), more = word('desc') || word('cmt'); if (at.every(Number.isFinite) && (name || more)) out.push([at, name || more, more]); if (out.length >= 2000) break; }
  return out;
}
// How far along the route each place is. Places off to the side are left out. Where a road is ridden twice, the first time after the place before is used.
export function along(spots, parts) {
  const line = []; let total = 0, last = null; for (const part of parts) part.forEach((p, i) => { if (last) { const far = metres(last, p); if (!(i === 0 && far > 200)) { if (far < 3) return; total += far; } } line.push([p, total]); last = p; }); // the same distances as layOut
  const out = []; let from = 0; for (const [at, name, more] of spots) { let best = null; for (const again of [false, true]) { let near = Infinity; for (let i = again ? 0 : from; i < line.length; i++) { const far = metres(at, line[i][0]); if (far < near) { near = far; best = i; } else if (near < 40 && far > 150) break; } if (near < 150) break; best = null; } if (best !== null) { out.push([line[best][1], name, more]); from = best; } }
  return out;
}

// Cleans the points and lays them out by distance: { d, ele, turn } where turn is the unwrapped compass heading leaving each point.
export function layOut(parts) {
  const d = [0], ele = [], turn = [], spots = [], fixes = [], spot = (x, now) => { if (now || !fixes.length || total - fixes.at(-1)[0] > 1000) fixes.push([Math.round(total), +x[0].toFixed(5), +x[1].toFixed(5)]); if (!spots.length || total - spots.at(-1)[0] > 5000) spots.push([Math.round(total), +x[0].toFixed(1), +x[1].toFixed(1)]); }; let last = null, total = 0, lift = 0, heading = null, skipped = 0, height = null;
  for (const part of parts) {
    const p = part.filter((x, i) => { const a = part[i - 1], c = part[i + 1]; if (!a || !c) return true; const out = Math.min(metres(a, x), metres(x, c)); return !(out > 300 && metres(a, c) < out * 0.3); }); // drop single points that jump away and back
    p.forEach((x, i) => {
      if (!last) { spot(x); last = x; height = x[2]; ele.push(x[2]); return; }
      const far = metres(last, x), gap = i === 0 && far > 200; // recording stopped here and started again elsewhere
      if (gap) { skipped++; if (x[2] !== null && height !== null) lift = height - x[2]; last = x; spot(x, true); return; }
      if (far < 3) return; // standing still
      const mid = Math.cos((x[0] + last[0]) / 2 * RAD), h = Math.atan2((((x[1] - last[1] + 540) % 360) - 180) * mid, x[0] - last[0]);
      heading = heading === null ? h : heading + Math.atan2(Math.sin(h - heading), Math.cos(h - heading)); turn.push(heading);
      total += far; d.push(total); spot(x); height = x[2] === null ? height : x[2] + lift; ele.push(x[2] === null ? null : height); last = x;
    });
  }
  turn.push(heading ?? 0); const have = ele.filter((e) => e !== null).length, flat = have < 2;
  if (!flat) { let a = ele.findIndex((e) => e !== null); for (let i = 0; i < a; i++) ele[i] = ele[a]; for (let i = a + 1; i <= ele.length; i++) if (i === ele.length) { for (let j = a + 1; j < i; j++) ele[j] = ele[a]; } else if (ele[i] !== null) { for (let j = a + 1; j < i; j++) ele[j] = mix(ele[a], ele[i], (d[j] - d[a]) / (d[i] - d[a])); a = i; } }
  return { d: Float64Array.from(d), ele: Float32Array.from(flat ? d.map(() => SEA) : ele), turn: Float32Array.from(turn), length: total, flat, skipped, spots, fixes }; // where in the world it is: spots roughly, for the weather, and fixes exactly, for the villages. They stay in this browser with the route
}

function average(A, r) { const n = A.length, out = new Float64Array(n); let sum = 0, a = 0, b = 0; for (let i = 0; i < n; i++) { while (b < n && b <= i + r) sum += A[b++]; while (a < i - r) sum -= A[a++]; out[i] = sum / (b - a); } return out; } // mean of the neighbours within r samples
const pace = (g) => clamp(7 - g * 0.8, 2.2, 15); // rough speed on a gradient, m/s

// Splits the road into stretches of similar gradient, each long enough (about 45 s) that the knob isn't turned all the time.
export function stretches(G, end) {
  let list = []; for (let i = 0; i < end; i += 10) { let g = 0, k = 0; for (let j = i; j < Math.min(i + 10, end); j++, k++) g += G[j]; list.push({ len: k * STEP, grade: g / k }); }
  const join = (a, b) => ({ len: a.len + b.len, grade: (a.grade * a.len + b.grade * b.len) / (a.len + b.len) });
  for (const secs of [8, 15, 25, 35, 45]) for (let again = true; again;) { // shortest first, so real hills survive and wobbles don't
    again = false; const out = [];
    for (let i = 0; i < list.length; i++) {
      const x = list[i], p = out[out.length - 1], n = list[i + 1];
      if (p && Math.abs(p.grade - x.grade) < 0.5) { out[out.length - 1] = join(p, x); again = true; }
      else if (x.len / pace(x.grade) >= secs || (!p && !n)) out.push(x);
      else if (n && (!p || Math.abs(n.grade - x.grade) < Math.abs(p.grade - x.grade))) { list[i + 1] = join(x, n); again = true; }
      else { out[out.length - 1] = join(p, x); again = true; }
    }
    list = out;
  }
  let s = 0; return list.map((x) => { const seg = { s, len: x.len, grade: x.grade, surface: 'road' }; s += x.len; return seg; });
}

export const APART = 11; const WINDOW = 240, TIGHT = 12; // metres between two stretches of road; samples ahead that are checked for it; the tightest bend, as a radius in metres
// How the road heads at every sample, following the file. Shaky recordings are smoothed more on straight roads than in bends.
function trueHeadings(W, m) {
  const X = new Float64Array(m), Z = new Float64Array(m); for (let i = 1; i < m; i++) { X[i] = X[i - 1] + Math.sin(W[i - 1]) * STEP; Z[i] = Z[i - 1] + Math.cos(W[i - 1]) * STEP; }
  const along = (r, far) => { const x = average(average(X, r), r), z = average(average(Z, r), r), out = new Float64Array(m); for (let i = 0, was = W[0]; i < m; i++) { const a = Math.max(0, i - far), b = Math.min(m - 1, i + far), dx = x[b] - x[a], dz = z[b] - z[a]; if (Math.hypot(dx, dz) > 0.5) { const h = Math.atan2(dx, dz); was += Math.atan2(Math.sin(h - was), Math.cos(h - was)); } out[i] = was; } return out; };
  const near = along(2, 1), wide = average(along(6, 3), 4), off = new Float64Array(m); for (let i = 0; i < m; i++) { wide[i] += Math.round((near[i] - wide[i]) / (2 * Math.PI)) * 2 * Math.PI; off[i] = near[i] - wide[i]; }
  const turn = average(off.map(Math.abs), 4), out = new Float64Array(m); for (let i = 0; i < m; i++) out[i] = wide[i] + off[i] * smooth(0.12, 0.4, turn[i]); return out;
}
function lay(H, X, Z) { for (let i = 1; i < H.length; i++) { const a = (H[i] + H[i - 1]) / 2; X[i] = X[i - 1] + Math.sin(a) * STEP; Z[i] = Z[i - 1] - Math.cos(a) * STEP; } }
// Where the road comes too close to itself: [[from, to], ...] in samples
export function clashes({ X, Z }, span = WINDOW) {
  const n = X.length, out = []; for (let i = 0; i < n; i += 2) for (let j = i + 6, end = Math.min(n, i + span); j < end;) { const d = Math.hypot(X[i] - X[j], Z[i] - Z[j]); if (d < APART) { out.push([i, j]); break; } j += Math.max(1, Math.floor((d - APART) / STEP)); }
  return out;
}
const GRIP = 5, BRAKES = 2.5; // m/s² leaning into a bend, and slowing down before it
export function bendLimits(H) { // the fastest each place can be ridden, in m/s. Only real bends slow you down
  const n = H.length, L = new Float32Array(n).fill(99); for (let i = 1; i < n - 1; i++) { const bend = Math.abs(H[i + 1] - H[i - 1]) / (2 * STEP); if (bend > 0.01) L[i] = Math.sqrt(GRIP / bend); }
  for (let i = n - 2; i >= 0; i--) L[i] = Math.min(L[i], Math.sqrt(L[i + 1] ** 2 + 2 * BRAKES * STEP)); return L;
}

export function trackRoute(kind, track, seed) { // the same shape makeRoute gives, plus real: true and how fast each bend can be taken
  const { d, ele, turn, length } = track, n = Math.ceil((length + TAIL) / STEP) + 4, m = Math.ceil(length / STEP) + 1, E = new Float64Array(m), W = new Float64Array(m);
  for (let i = 0, j = 0; i < m; i++) { const s = Math.min(i * STEP, length); while (j < d.length - 2 && d[j + 1] <= s) j++; const t = d.length > 1 ? clamp((s - d[j]) / (d[j + 1] - d[j]), 0, 1) : 0; E[i] = mix(ele[j], ele[Math.min(j + 1, ele.length - 1)], t); W[i] = turn[j]; }
  const up = average(average(E, 15), 15), base = average(average(W, 60), 60), local = average(W, 6), real = trueHeadings(W, m); // heights over 75 m each way
  const X = new Float64Array(n), Y = new Float64Array(n), Z = new Float64Array(n), G = new Float32Array(n), open = new Float64Array(n); let H = new Float64Array(n);
  for (let i = 0, h = 0; i < n; i++) { // open = the bends compared with the general direction, which can never double back. No bend tighter than about 125 m
    const k = Math.min(i, m - 1), past = smooth(length - 60, length + 120, i * STEP); h += clamp(1.2 * Math.tanh((local[k] - base[k]) / 1.2) * (1 - past) + past * 0.7 * (noise(i * STEP / 500, seed) - 0.5) - h, -0.04, 0.04); open[i] = h;
    G[i] = i < m - 1 ? clamp((up[i + 1] - up[Math.max(i - 1, 0)]) / ((i ? 2 : 1) * STEP) * 100, -30, 30) : 0;
  }
  let give = new Float64Array(n); // how far each bend is opened out: 0 = as in the file, 1 = never doubles back
  for (let round = 0; ; round++) {
    const raw = new Float64Array(n); for (let i = 1, want = real[0], h = want, top = STEP / TIGHT; i < n; i++) { if (i === 1) raw[0] = h; want += mix(i < m ? real[i] - real[i - 1] : open[i] - open[i - 1], open[i] - open[i - 1], give[i]); h += clamp(want - h, -top, top); raw[i] = h; }
    H = average(raw, 1); lay(H, X, Z); const bad = clashes({ X, Z }); if (!bad.length || round > 11) break;
    const more = new Float64Array(n); let to = 0; for (const [a, b] of bad) { for (let i = Math.max(to, a - 15); i < Math.min(n, b + 15); i++) more[i] = 1; to = Math.max(to, b + 15); }
    for (let i = 0; i < n; i++) give[i] = Math.min(1, give[i] + more[i] * (round < 8 ? 0.2 : 1)); give = average(give, 6).map((g, i) => Math.max(g, give[i]));
  }
  const last = G[m - 2] || 0; for (let i = m - 1; i < n; i++) G[i] = last * (1 - smooth(0, 100, (i - m + 1) * STEP));
  Y[0] = up[0] - SEA; let climb = 0;
  for (let i = 1; i < n; i++) { Y[i] = Y[i - 1] + (G[i] + G[i - 1]) / 200 * STEP; if (i < m) climb += Math.max(0, Y[i] - Y[i - 1]); }
  const segs = stretches(G, m), end = segs[segs.length - 1]; segs.push({ s: end.s + end.len, len: n * STEP - end.s - end.len, grade: 0, surface: 'road' });
  return { kind, length, segs, n, X, Y, Z, H, G, seed, climb, real: true, limit: bendLimits(H), give };
}

// From file contents to something the menu can list and the browser can keep.
export function importGpx(bytes, fileName = '') {
  if (bytes.byteLength > LIMITS.bytes) throw new Error('This file is too big. The limit is 60 MB.');
  const text = decode(bytes), { name, parts } = readGpx(text), track = layOut(parts);
  if (track.length < LIMITS.short) throw new Error('This route is shorter than 500 m.'); if (track.length > LIMITS.long) throw new Error('This route is longer than 1,000 km.');
  let h = 2166136261; for (const p of parts) for (const x of p) for (const v of x) h = Math.imul(h ^ Math.round((v ?? 0) * 1e5), 16777619) >>> 0; // the same route always gets the same id
  const seed = h % 90000 + 100;
  const title = name || fileName.replace(/\.gpx$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || 'My route'; let workout = null;
  if (/<workout_file[\s>]/i.test(text)) try { workout = { ...readZwo(text.slice(text.search(/<workout_file[\s>]/i))), id: 'route' }; } catch { /* the route is still good without it */ } // a whole workout tucked into the file
  workout ||= planFromPlaces(along(readPlaces(text), parts), track.length, title);
  return { id: `gpx-${h.toString(36)}`, name: title, seed, track, climb: trackRoute('', track, seed).climb, ...(workout ? { workout } : {}) };
}
