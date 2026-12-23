// Composes music one bar at a time. Pure: returns notes, plays nothing.
// Harmony is a random walk with voice leading, melodies are motifs that keep mutating, and drums vary every bar.
export const GENRES = {
  lofi: { name: 'Lo-fi', bpm: [68, 88], modes: ['dorian', 'major'], swing: 0.3 },
  ambient: { name: 'Ambient', bpm: [52, 66], modes: ['lydian', 'major', 'dorian'], swing: 0 },
  synthwave: { name: 'Synthwave', bpm: [88, 112], modes: ['minor', 'dorian'], swing: 0 },
};
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], lydian: [0, 2, 4, 6, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], minor: [0, 2, 3, 5, 7, 8, 10] };
const NEXT = { major: { 0: [3, 5, 1, 4, 2], 1: [4, 6, 3], 2: [5, 3], 3: [0, 4, 1, 5], 4: [0, 5, 3], 5: [3, 1, 4], 6: [2, 5] }, minor: { 0: [5, 3, 2, 6, 4], 1: [4, 6], 2: [5, 6, 3], 3: [0, 6, 4], 4: [0, 5], 5: [2, 6, 3, 0], 6: [0, 2, 5] } };
NEXT.lydian = { 0: [1, 5, 4, 2], 1: [0, 4, 5], 2: [5, 1], 3: [4, 0], 4: [0, 1, 5], 5: [1, 4, 0], 6: [2, 0] };
NEXT.dorian = { 0: [3, 6, 2, 1], 1: [3, 0], 2: [3, 6], 3: [0, 6, 4], 4: [0, 3], 5: [3, 1], 6: [0, 3, 2] };

export function composer(genre, random) {
  const g = GENRES[genre], r = random, pick = (a) => a[Math.floor(r() * a.length)], st = { bar: 0, root: 45 + Math.floor(r() * 8), mode: pick(g.modes), deg: 0, voicing: null, motif: null, drums: null, sparse: 0 };
  const note = (d, base = st.root) => { const S = SCALE[st.mode], o = Math.floor(d / 7); return base + S[((d % 7) + 7) % 7] + 12 * o; };
  const newMotif = () => { const n = 2 + Math.floor(r() * 4), a = []; let t = Math.floor(r() * 4) * 2, d = pick([0, 2, 4, 6]); for (let i = 0; i < n && t < 16; i++) { a.push([t, d]); t += pick([2, 2, 3, 4, 6]); d += pick([-2, -1, -1, 1, 1, 2, 3]); } return a; };
  const newDrums = () => ({ kick: [0, ...[6, 7, 10, 11, 14].filter(() => r() < 0.32)], ghost: [3, 7, 9, 15].filter(() => r() < 0.3), open: r() < 0.4 ? 14 : -1 });
  function voice(degs) { // move each voice as little as possible from the last chord
    const pcs = degs.map((d) => note(d) % 12), prev = st.voicing || [55, 60, 64, 69];
    const left = pcs.slice(), out = prev.slice(0, pcs.length).map((p) => { let best = 99, bi = 0, bn = p; left.forEach((pc, i) => { let n = p + ((pc - p % 12 + 18) % 12) - 6; if (n < 50) n += 12; if (n > 76) n -= 12; if (Math.abs(n - p) < best) { best = Math.abs(n - p); bi = i; bn = n; } }); left.splice(bi, 1); return bn; });
    return (st.voicing = out.sort((a, b) => a - b));
  }
  // Each event: step 0-16 (fractions allowed), instrument, midi note, length in steps, loudness, and how clear the haze must be to hear it.
  return function nextBar() {
    const ev = [], add = (step, inst, midi, len, vel, need = 0) => { while (midi > (inst === 'bell' ? 93 : 86)) midi -= 12; ev.push({ step, inst, midi, len, vel, need }); }, b = st.bar++;
    if (b && b % 16 === 0 && r() < 0.6) { st.root += pick([-5, -2, 2, 3, 5, 7]); if (st.root > 54) st.root -= 12; if (st.root < 41) st.root += 12; if (r() < 0.4) st.mode = pick(g.modes); }
    if (b % 8 === 0) { st.drums = newDrums(); st.sparse = r(); }
    if (!st.motif || (b % 4 === 0 && r() < 0.55)) st.motif = newMotif();
    if (b) st.deg = pick(NEXT[st.mode][st.deg]);
    const d = st.deg, chord = voice([d, d + 2, d + 4, d + 6].concat(r() < 0.3 ? [] : [])), bass = note(d, st.root - 12);
    // vary the motif every time it is used
    const tune = st.motif.map(([t, x]) => [r() < 0.18 ? (t + pick([1, 2, 15])) % 16 : t, r() < 0.25 ? x + pick([-1, 1, 2]) : x]);
    const hum = () => (r() - 0.5) * 0.12;
    if (genre === 'lofi') {
      const hits = pick([[0, 10], [0, 7], [0, 6, 12], [2, 10], [0]]);
      hits.forEach((h, k) => chord.forEach((n, i) => add(h + i * 0.09 + Math.abs(hum()), 'keys', n, (hits[k + 1] ?? 16) - h, 0.3 + r() * 0.12)));
      add(0, 'bass', bass, 5, 0.6, 0.1); if (r() < 0.7) add(pick([7, 8, 10]), 'bass', r() < 0.6 ? bass : note(d + 4, st.root - 12), 4, 0.5, 0.1); if (r() < 0.3) add(14, 'bass', bass + pick([-1, 2, 12]), 2, 0.4, 0.2);
      for (const k of st.drums.kick) if (k === 0 || r() < 0.85) add(k, 'kick', 0, 1, 0.8, 0.25);
      add(4 + Math.abs(hum()), 'snare', 0, 1, 0.5, 0.3); add(12 + Math.abs(hum()), 'snare', 0, 1, 0.55, 0.3);
      for (let i = 0; i < 16; i += 2) if (r() < 0.88) add(i, 'hat', 0, 1, (i % 4 ? 0.16 : 0.24) + r() * 0.08, 0.4);
      for (const k of st.drums.ghost) if (r() < 0.6) add(k, 'hat', 0, 1, 0.09, 0.5);
      if (b % 8 > 1 && r() < 0.8) for (const [t, x] of tune) add(t + Math.abs(hum()), 'pluck', note(d + x, st.root + 24), pick([2, 3, 4]), 0.22 + r() * 0.12, 0.5);
    } else if (genre === 'ambient') {
      chord.forEach((n, i) => add(i * 0.7 + r(), 'pad', n, 19, 0.2)); add(0, 'pad', bass + 12, 20, 0.26);
      if (r() < 0.75) for (const [t, x] of tune) if (r() < 0.75) add(t + r() * 0.8, 'bell', note(d + x, st.root + 24 + (r() < 0.25 ? 12 : 0)), 8, 0.1 + r() * 0.12, 0.2);
      if (r() < 0.3) add(8 + r() * 4, 'pluck', note(d + pick([0, 2, 4]), st.root + 12), 6, 0.14, 0.5);
    } else {
      const arp = pick([[0, 2, 4, 6], [0, 4, 2, 6], [6, 4, 2, 0], [0, 4, 7, 4]]);
      for (let i = 0; i < 16; i += 2) add(i, 'saw', r() < 0.12 ? bass + 12 : bass, 1.6, i % 4 ? 0.34 : 0.44, 0);
      chord.forEach((n) => add(0, 'pad', n, 16, 0.15));
      for (let i = 0; i < 16; i++) if (r() < 0.55 + 0.35 * st.sparse) add(i, 'pluck', note(d + arp[i % 4] + (r() < 0.12 ? 7 : 0), st.root + 12), 1.4, 0.12 + r() * 0.08, 0.35);
      for (const k of [0, 4, 8, 12]) add(k, 'kick', 0, 1, 0.85, 0.25); add(4, 'snare', 0, 1, 0.7, 0.3); add(12, 'snare', 0, 1, 0.7, 0.3);
      for (let i = 2; i < 16; i += 4) add(i, 'hat', 0, 1, 0.22 + r() * 0.08, 0.45); if (st.drums.open > 0) add(st.drums.open, 'hat', 0, 3, 0.18, 0.5);
      if (b % 8 > 3) for (const [t, x] of tune) if (r() < 0.85) add(t, 'lead', note(d + x, st.root + 24), pick([2, 3, 5]), 0.2, 0.6);
    }
    return ev.sort((a, c) => a.step - c.step);
  };
}
// Fold the rider's cadence into the genre's tempo range (45 rpm and 90 rpm both give 90 bpm).
export function tempoFor(genre, cadence) {
  const [lo, hi] = GENRES[genre].bpm; if (!(cadence > 25)) return (lo + hi) / 2;
  let t = cadence; while (t < lo) t *= 2; while (t > hi && t / 2 >= lo) t /= 2; return Math.min(hi, Math.max(lo, t));
}
