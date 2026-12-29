// Training numbers worked out from a ride's readings. Pure functions. A missing heart rate or balance is null, never 0.
import { POWER, CAD, HR, BAL } from './record.js';
const heartEdges = [0.6, 0.7, 0.8, 0.9], powerEdges = [0.55, 0.75, 0.9, 1.05, 1.2, 1.5]; // power zones after Coggan
const zoneOf = (x, edges, reach) => 1 + edges.filter((e) => reach(x, e)).length;
export const heartZone = (bpm, maxHr) => (bpm > 0 && maxHr > 0 ? zoneOf(bpm / maxHr, heartEdges, (x, e) => x >= e) : null); // 1 to 5
export const powerZone = (watts, ftp) => (watts >= 0 && ftp > 0 ? zoneOf(watts / ftp, powerEdges, (x, e) => x > e) : null); // 1 to 7
// Normalized power: uneven riding costs more than its average, so it weighs surges by the fourth power of a 30 s average. Pauses are left out.
export function normalizedPower(samples) {
  if (samples.length < 30) return null; let sum = 0, all = 0, n = 0;
  for (let i = 0; i < samples.length; i++) { sum += samples[i][POWER]; if (i >= 30) sum -= samples[i - 30][POWER]; if (i >= 29) { all += (sum / 30) ** 4; n++; } }
  return (all / n) ** 0.25;
}
export const intensity = (np, ftp) => (np !== null && ftp > 0 ? np / ftp : null);
export const stress = (seconds, np, ftp) => (np !== null && ftp > 0 ? seconds * np * (np / ftp) / (ftp * 3600) * 100 : null); // 100 = one hour at FTP
export function summary(samples, { time = samples.length, ftp = null, maxHr = null } = {}) {
  let beats = 0, n = 0, top = 0, left = 0, m = 0, turns = 0, legs = 0, quick = 0; const heart = Array(5).fill(0), power = Array(7).fill(0);
  for (const s of samples) { if (s[CAD] > 0) { turns += s[CAD]; legs++; quick = Math.max(quick, s[CAD]); } if (s[HR] > 0) { beats += s[HR]; n++; top = Math.max(top, s[HR]); const z = heartZone(s[HR], maxHr); if (z) heart[z - 1]++; } if (s[BAL] !== null && s[BAL] !== undefined) { left += s[BAL]; m++; } const z = powerZone(s[POWER], ftp); if (z) power[z - 1]++; }
  const np = normalizedPower(samples), avgHr = n ? beats / n : null;
  return { avgCad: legs ? turns / legs : null, maxCad: legs ? quick : null, /* freewheeling isn't counted */ avgHr, maxHr: n ? top : null, np, if: intensity(np, ftp), tss: stress(time, np, ftp), ef: np !== null && avgHr ? np / avgHr : null, avgBal: m ? left / m : null, heartZones: n && maxHr ? heart : null, powerZones: samples.length && ftp ? power : null }; // zones hold seconds
}
export const mainZone = (zones) => { const all = zones ? zones.reduce((a, b) => a + b, 0) : 0; if (!all) return null; const i = zones.indexOf(Math.max(...zones)); return { zone: i + 1, share: zones[i] / all }; };
