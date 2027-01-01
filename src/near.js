// Which towns and landmarks a GPX route passes. Everything is worked out here, from a list that comes with the app (places.js): nothing is looked up online.
import { STEP, clamp, rng, smooth } from './world.js';
const RAD = Math.PI / 180, EARTH = 6371008.8; export const EVERY = 50; // metres between the spots along the route that are compared
// Landmarks: how far from the road one still counts, the closest it can stand, and how much room it needs along the road, in metres
export const KINDS = { C: { far: 900, least: 42, room: 300 }, A: { far: 450, least: 30, room: 200 }, L: { far: 900, least: 22, room: 200 }, W: { far: 450, least: 24, room: 120 }, T: { far: 400, least: 24, room: 150 }, P: { far: 250, least: 6, room: 400 } };

// Latitude and longitude every 50 m, from the exact places kept with the route and the way it heads in between
export function whereabouts({ d, turn, fixes, length }) {
  if (!fixes?.length) return null; const n = Math.floor(length / EVERY) + 1, lat = new Float64Array(n), lon = new Float64Array(n); let [, a, o] = fixes[0], k = 0, i = 0;
  for (let j = 0; j < d.length; j++) {
    while (k < fixes.length && fixes[k][0] <= d[j] + 0.5) { [, a, o] = fixes[k]; k++; }
    const step = (j + 1 < d.length ? d[j + 1] : length + 1) - d[j], da = Math.cos(turn[j]) / EARTH / RAD, dn = Math.sin(turn[j]) / EARTH / RAD / Math.cos(a * RAD);
    for (; i < n && i * EVERY < d[j] + step; i++) { const t = Math.max(0, i * EVERY - d[j]); lat[i] = a + da * t; lon[i] = o + dn * t; } a += da * step; o += dn * step;
  }
  return { n, lat, lon };
}
// The places in the squares of one degree around the route: [latitude, longitude, kind, name]
export function placesAround(text, digits, { n, lat, lon }) {
  const want = new Set(), out = [], B = digits.length, value = Object.fromEntries([...digits].map((c, i) => [c, i])); for (let i = 0; i < n; i += 10) { const wide = 0.12 / Math.max(0.1, Math.cos(lat[i] * RAD)); for (const a of [-0.12, 0.12]) for (const o of [-wide, wide]) want.add(`${Math.floor(lat[i] + a)},${Math.floor(((lon[i] + o + 540) % 360) - 180)}`); }
  for (const key of want) { const at = text.startsWith(`${key}|`) ? 0 : text.indexOf(`\n${key}|`) + 1; if (!at && !text.startsWith(`${key}|`)) continue; const [, ...list] = text.slice(at, (text.indexOf('\n', at) + 1 || text.length + 1) - 1).split('|'), [a, o] = key.split(',').map(Number); for (const x of list) out.push([a + (value[x[0]] * B + value[x[1]] + 0.5) / (B * B), o + (value[x[2]] * B + value[x[3]] + 0.5) / (B * B), x[4], x.slice(5)]); }
  return out;
}
const people = (kind) => 250 * 2 ** ((kind.charCodeAt(0) - 97) / 1.5), sizeOf = (kind, many = people(kind)) => 10 * Math.sqrt(many); // metres from the middle to the edge of a town
// What a GPX route passes. There are no houses here: the list has one dot for each town, which can't say where its houses are. Drawn around the dot, they covered forests and hills.
// built: how built up each spot is, 0 to 1, and tall: storeys a house has there, both only for made-up roads. towns: [{ s, mid, name, people }]. marks: [{ s, u, kind, name }], u = metres to the right
export function findNear(where, places) {
  const { n, lat, lon } = where, built = new Float32Array(n), tall = new Float32Array(n).fill(1), who = new Int32Array(n).fill(-1), best = new Float32Array(n).fill(9), marks = [], towns = [];
  const gap = (i, p, k) => Math.hypot((lat[i] - p[0]) * RAD * EARTH, (((lon[i] - p[1] + 540) % 360) - 180) * RAD * EARTH * k), hop = (d) => Math.max(1, Math.floor(d / EVERY)); // the road can't get closer faster than it is long
  places.forEach((p, id) => { const k = Math.cos(p[0] * RAD), L = KINDS[p[2]];
    if (!L) { const r = Math.min(1500, sizeOf(p[2])), edge = r + 150; for (let i = 0; i < n;) { const d = gap(i, p, k); if (d < edge) { if (d / r < best[i]) { best[i] = d / r; who[i] = id; } i++; } else i += hop(d - edge); } return; } // a town is named near its middle
    let near = Infinity, at = 0; for (let i = 0; i < n;) { const d = gap(i, p, k); if (d < near) { near = d; at = i; } i += hop(d - Math.min(near, L.far)); } if (near > L.far) return; // the first time you come closest
    const a = Math.max(0, at - 1), b = Math.min(n - 1, at + 1), dy = lat[b] - lat[a], dx = (lon[b] - lon[a]) * k, t = clamp(((p[0] - lat[a]) * dy + (p[1] - lon[a]) * k * dx) / (dx * dx + dy * dy || 1), 0, 1), off = ((p[1] - lon[a]) * k * dy - (p[0] - lat[a]) * dx) / (Math.hypot(dx, dy) || 1) * RAD * EARTH, far = Math.abs(off) < near / 3 ? near : Math.abs(off);
    marks.push({ s: (a + t * (b - a)) * EVERY, u: (off < 0 ? -1 : 1) * (p[2] === 'P' ? L.least : Math.max(L.least, far <= 60 ? far : 60 + Math.min(20, (far - 60) * 0.04))), kind: p[2], name: p[3], near }); // what is further off stands closer, or the mist would hide it
  });
  marks.sort((x, y) => x.near - y.near); const kept = []; for (const m of marks) if (!kept.some((x) => Math.abs(x.s - m.s) < (x.kind === 'P' || m.kind === 'P' ? (x.kind === m.kind ? 400 : 0) : (KINDS[x.kind].room + KINDS[m.kind].room) / 2) || x.name === m.name)) kept.push(m);
  for (let i = 0, was = -1, since = -1e9; i < n; i++) { const id = who[i]; if (id < 0 || id === was || i * EVERY - since < 500) continue; was = id; since = i * EVERY; let mid = i; for (let j = i; j < n && j < i + 400 && (who[j] === id || j < i + 4); j++) if (who[j] === id && best[j] < best[mid]) mid = j; towns.push({ s: i * EVERY, mid: mid * EVERY, name: places[id][3], people: Math.round(people(places[id][2])), lat: places[id][0] }); }
  return { built, tall, lat: lat[0], towns, marks: kept.sort((x, y) => x.s - y.s) };
}
export function builtAt(near, s, what = near.built) { const x = clamp(s / EVERY, 0, what.length - 1), i = Math.floor(x); return what[i] + ((what[i + 1] ?? what[i]) - what[i]) * (x - i); }
// What to say as you pass: [[metres, name], ...]. Landmarks close together, such as a row of windmills, are named once
export function namesOf(near) {
  const out = near.towns.map((t) => [t.s, t.name]); for (const m of near.marks) { const s = Math.max(0, m.s - (m.kind === 'P' ? 10 : 90)); if (m.kind === 'P' || !out.some((x) => Math.abs(x[0] - s) < 400)) out.push([s, m.name]); }
  return out.sort((a, b) => a[0] - b[0]);
}
// Everything a route passes, or null when its places aren't known. The list is big, so it's only opened when it is needed
export async function placesOf(track) { const where = whereabouts(track); if (!where) return null; const list = await import('./places.js'); return findNear(where, placesAround(list.default, list.DIGITS, where)); }

// Roads that aren't anywhere real have made-up villages: about one every 5 km, where the road is gentle, and one at the finish. The same road always gets the same ones
const FIRST = ['Alder', 'Amber', 'Ash', 'Birch', 'Bracken', 'Bramble', 'Cedar', 'Clover', 'Elder', 'Fern', 'Finch', 'Hazel', 'Heron', 'Juniper', 'Larch', 'Linden', 'Mist', 'Moss', 'Otter', 'Raven', 'Rowan', 'Silver', 'Thorn', 'Willow'], LAST = ['bridge', 'brook', 'combe', 'field', 'ford', 'mere', 'stead', 'well', 'wick'];
export function inventPlaces(route, lat) {
  const { G, Y, length, seed } = route, q = rng(seed * 101 + 7), n = Math.floor(length / EVERY) + 8, built = new Float32Array(n), tall = new Float32Array(n).fill(1), towns = [], marks = [], pick = (list) => list[Math.floor(q() * list.length)], used = new Set();
  const fresh = (make) => { let name = ''; for (let i = 0; i < 60; i++) { name = make(i < 30 ? pick(FIRST) : pick(FIRST) + pick(LAST)); if (!used.has(name)) break; } used.add(name); return name; };
  const steep = (s, wide) => { let sum = 0, many = 0; for (let x = Math.max(0, s - wide); x <= Math.min(length, s + wide); x += 50) { sum += Math.abs(G[Math.round(x / STEP)]); many++; } return sum / many; }, gentlest = (from, to, wide, free = () => true) => { let best = null, least = Infinity; for (let s = Math.round(from / 50) * 50; s <= to; s += 50) { if (!free(s)) continue; const g = steep(s, wide); if (g < least) { least = g; best = s; } } return best; };
  const found = (mid, people) => { const r = sizeOf(0, people), edge = 1.3 * r + 150; for (let i = 0; i < n; i++) { const b = 1 - smooth(0.6 * r, edge, Math.abs(i * EVERY - mid)); if (b > built[i]) { built[i] = b; tall[i] = 1 + 0.35 * b * Math.log2(people / 250); } } towns.push({ s: Math.max(0, mid - r - 100), mid, name: fresh((word) => word + pick(LAST)), people, lat }); };
  const many = length < 4000 ? 0 : Math.max(1, Math.round(length / 5500)), from = 1000, slot = (length - 1800 - from) / many; for (let i = 0; i < many; i++) found(gentlest(from + slot * (i + 0.25), from + slot * (i + 0.8), 300), Math.round(350 * 2 ** (q() ** 1.6 * 5))); found(length - 150, length > 1e5 ? 9000 : 900);
  { let low = Y[0], top = 0, rising = true; for (let i = 0; i * STEP < length; i++) { if (rising) { if (Y[i] > Y[top]) top = i; else if (Y[top] - Y[i] > 80) { if (Y[top] - low > (length > 1e5 ? 150 : 200)) marks.push({ s: top * STEP, u: 6, kind: 'P', name: fresh((word) => `${word} ${pick(['Pass', 'Pass', 'Gap', 'Saddle'])}`) }); rising = false; low = Y[i]; } } else if (Y[i] < low) low = Y[i]; else if (Y[i] - low > 80) { rising = true; top = i; } } } // mountain passes, at the top of every long climb
  let bag = []; const open = (s) => built[Math.round(s / EVERY)] < 0.1 && !marks.some((m) => Math.abs(m.s - s) < 300);
  for (let i = 0; i < many; i++) { const s = gentlest(from + slot * i - 300, from + slot * (i + 0.3), 60, open); if (s === null) continue; if (!bag.length) bag = ['W', 'C', 'A', 'T', 'W', 'C'].map((k) => [q(), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); // every kind gets its turn
    const kind = bag.pop(); marks.push({ s, u: (q() < 0.5 ? -1 : 1) * (KINDS[kind].least + q() * 20), kind, name: fresh((word) => `${word} ${{ W: 'Windmill', C: 'Castle', A: 'Abbey', T: 'Tower' }[kind]}`) }); }
  return { built, tall, lat, towns: towns.sort((a, b) => a.s - b.s), marks: marks.sort((a, b) => a.s - b.s) };
}
