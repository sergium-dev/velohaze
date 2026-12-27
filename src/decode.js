// Pure functions: bytes in, plain values out. Tested by decode.test.mjs.
export const short = (u) => { const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(u); return m ? m[1] : u; };
export const hex = (v) => Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), (b) => b.toString(16).padStart(2, '0')).join(' ');
function reader(v) {
  let o = 0;
  const take = (n, f) => { if (o + n > v.byteLength) { r.short = true; o = v.byteLength; return undefined; } const x = f(o); o += n; return x; };
  const r = { short: false, left: () => v.byteLength - o,
    u8: () => take(1, (i) => v.getUint8(i)), u16: () => take(2, (i) => v.getUint16(i, true)), s16: () => take(2, (i) => v.getInt16(i, true)),
    u24: () => take(3, (i) => v.getUint16(i, true) + v.getUint8(i + 2) * 65536), u32: () => take(4, (i) => v.getUint32(i, true)) };
  return r;
}
const scaled = (x, k) => (x === undefined ? undefined : x * k);
// Fitness Machine: Indoor Bike Data (0x2AD2)
export function indoorBike(v) {
  const r = reader(v), f = r.u16(), has = (b) => (f >> b) & 1, d = {};
  if (f === undefined) return { short: true };
  // resistance is 2 bytes in most bikes and 1 byte in some: decide from the packet length
  const size = 2 + (has(0) ? 0 : 2) + 2 * has(1) + 2 * has(2) + 2 * has(3) + 3 * has(4) + 2 * has(5) + 2 * has(6) + 2 * has(7) + 5 * has(8) + has(9) + has(10) + 2 * has(11) + 2 * has(12);
  if (!has(0)) d.speed = scaled(r.u16(), 0.01); // this flag is inverted in the standard
  if (has(1)) r.u16();
  if (has(2)) d.cadence = scaled(r.u16(), 0.5);
  if (has(3)) r.u16();
  if (has(4)) d.distance = r.u24();
  if (has(5)) d.resistance = v.byteLength === size - 1 ? r.u8() : r.s16();
  if (has(6)) d.power = r.s16();
  if (has(7)) r.s16();
  if (has(8)) { const e = r.u16(); if (e !== 0xFFFF) d.energy = e; r.u16(); r.u8(); } // kcal; all ones means it doesn't know
  if (has(9)) d.heartRate = r.u8();
  if (has(10)) d.mets = scaled(r.u8(), 0.1);
  if (r.short) d.short = true;
  return d;
}
// Cycling Power Measurement (0x2A63)
export function cyclingPower(v) {
  const r = reader(v), f = r.u16(), d = { power: r.s16() };
  if (f & 1) { const share = scaled(r.u8(), 0.5); if (f & 2) d.balance = share; } // % from the left leg. Without the second flag the sensor doesn't say which leg it means
  if (f & 4) d.torque = scaled(r.u16(), 1 / 32); // newton metres, adding up
  if (f & 16) d.wheel = { revs: r.u32(), time: r.u16(), hz: 2048 };
  if (f & 32) d.crank = { revs: r.u16(), time: r.u16(), hz: 1024 };
  if (r.short) d.short = true;
  return d;
}
// Speed and cadence sensor (0x2A5B)
export function speedCadence(v) {
  const r = reader(v), f = r.u8(), d = {};
  if (f & 1) d.wheel = { revs: r.u32(), time: r.u16(), hz: 1024 };
  if (f & 2) d.crank = { revs: r.u16(), time: r.u16(), hz: 1024 };
  if (r.short) d.short = true;
  return d;
}
// Heart Rate Measurement (0x2A37)
export function heartRate(v) {
  const r = reader(v), f = r.u8(), d = { heartRate: f & 1 ? r.u16() : r.u8() };
  if (f & 4) d.contact = !!(f & 2); // only some sensors can tell whether they touch skin
  if (f & 8) d.energy = r.u16(); // kJ
  if (f & 16) { d.rr = []; while (r.left() >= 2) d.rr.push(r.u16() * 1000 / 1024); } // ms between beats
  if (r.short) d.short = true;
  return d;
}
export const battery = (v) => (v.byteLength ? v.getUint8(0) : undefined); // Battery Level (0x2A19), %
// turns per minute between two counter readings; both counters roll over
export function perMinute(a, b, bits) {
  if (!a || !b || b.time === undefined) return undefined;
  const dt = (b.time - a.time + 65536) % 65536, dn = (b.revs - a.revs + 2 ** bits) % 2 ** bits;
  if (!dt || dn > 1000) return undefined;
  return dn / (dt / b.hz) * 60;
}
export function machineFeatures(v) {
  if (v.byteLength < 8) return null;
  const a = v.getUint32(0, true), t = v.getUint32(4, true), on = (x, b) => !!((x >>> b) & 1);
  return { cadence: on(a, 1), resistanceLevel: on(a, 7), power: on(a, 14), setResistance: on(t, 2), setPower: on(t, 3), setSlope: on(t, 13) };
}
export const torque = (power, cadence) => (cadence > 0 ? power / (cadence * 2 * Math.PI / 60) : undefined);
