// Bikes (a real one over Bluetooth, or a simulated one) and heart rate monitors. Nothing is ever written to any of them.
import { short, indoorBike, cyclingPower, speedCadence, perMinute, heartRate, battery } from './decode.js';
import { clamp, notch, torqueAt } from './world.js';
import { plainError } from './browsers.js';
const uuid = (h) => `0000${h}-0000-1000-8000-00805f9b34fb`;
const FRESH = 5000, BEAT = 12000; // ms a reading stays good. After that it is better to show nothing than a frozen number. Some watches only send a heart rate every few seconds
const pulse = () => ({ heartRate: null, heartAt: -1e9, beats: [], battery: null }), balance = () => ({ balance: null, balanceAt: -1e9 });
function beat(b, d) { // takes in one heart rate message
  const now = performance.now(); b.heartRate = d.heartRate > 0 ? d.heartRate : null; if (b.heartRate) b.heartAt = now;
  for (const ms of d.rr || []) b.beats.push([now, Math.round(ms)]); if (b.beats.length > 60) b.beats.splice(0, b.beats.length - 60);
}
// The best heart rate right now: the monitor's, or the bike's while the monitor is silent
export function heartOf(monitor, bike, now = performance.now()) { for (const from of [monitor, bike]) if (from?.heartRate > 0 && now - from.heartAt < BEAT) return { bpm: from.heartRate, from }; return null; }
export const balanceOf = (bike, now = performance.now()) => (bike && bike.balance !== null && now - bike.balanceAt < FRESH ? bike.balance : null);
export function takeBeats(from, now = performance.now()) { const all = from.beats.splice(0).filter(([at]) => now - at < 2500).map(([, ms]) => ms); return all.length ? all : null; } // each gap is handed out once; old ones, from a pause, are dropped
// A few browsers have Bluetooth but no window to pick a device in. They say no at once, faster than anyone can
export async function pick(options) {
  let ticks = 0; const t = performance.now(), timer = setInterval(() => { ticks++; }, 25); // counts only while the page gets to run, so a busy computer isn't mistaken for a person
  try { return await navigator.bluetooth.requestDevice(options); } catch (raw) {
    const e = plainError(raw); if (e.name !== 'NotFoundError' || e.chosen === false || ticks > 10 || performance.now() - t > 1500) throw e; const off = (await navigator.bluetooth.getAvailability?.().catch(() => true)) === false;
    throw Object.assign(new Error(off ? 'Bluetooth is off. Turn it on, then try again.' : `This browser can't show a list of Bluetooth devices. Open ${location.host || 'this file'} in Chrome or Edge instead.`), { name: off ? 'NotReady' : 'NoList', ready: true });
  } finally { clearInterval(timer); }
}
// ownMax: the highest level, if the bike says. feels: the level comes from the effort instead of a number. estimated: it doesn't send power, so that's a guess
const base = () => ({ power: 0, cadence: 0, level: null, sendsLevel: false, sendsPower: false, ownMax: null, feels: false, estimated: false, heardAt: 0, wheelSpeed: null, max: 11, at: 0, name: '', connected: true, ...pulse(), ...balance() });

export function simulatedBike({ heart = false, max = 11 } = {}) { // heart: also make up a heart rate and pedal balance, for test rides
  let bpm = 72;
  const b = { ...base(), name: 'Simulated bike', simulated: true, max, level: max > 16 ? Math.round(max * 0.36) : Math.min(4, max), sendsLevel: true, wantCadence: 65, watts: null, // watts: a set power instead of the knob's, for test rides
    turn(d) { b.level = clamp(b.level + d * notch(b.max), 1, b.max); }, pace(d) { b.wantCadence = clamp(b.wantCadence + d, 0, 110); },
    tick(dt) { b.cadence += (b.wantCadence - b.cadence) * Math.min(1, dt * 1.5); if (!b.wantCadence && b.cadence < 1) b.cadence = 0; b.power = b.watts ?? Math.round(torqueAt(b.level, b.max) * b.cadence * 2 * Math.PI / 60); b.at = performance.now();
      if (heart) { bpm += (Math.min(195, 65 + b.power * 0.45) - bpm) * Math.min(1, dt / 35); b.heartRate = Math.round(bpm); b.balance = 49.5 + Math.sin(b.at / 9000) * 1.5; b.heartAt = b.balanceAt = b.at; } // a heart takes a minute or so to answer the legs
    }, stop() {} };
  return b;
}

// Keeps trying after a lost connection, then waits for reconnect().
function stay(dev, b, open, onStatus, onLost = () => {}) {
  const retry = async (times) => {
    for (let i = 0; i < times && !b.closed; i++) { onStatus(`Lost ${b.name}. Reconnecting…`); try { await open(); b.lost = false; onStatus(`${b.name} is back.`); return true; } catch { if (i < times - 1) await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** i, 15000))); } }
    if (!b.closed) { b.lost = true; onStatus(`Couldn't reconnect to ${b.name}.`); } return false;
  };
  let trying = null; const start = (n) => (trying ||= retry(n).finally(() => { trying = null; }));
  b.reconnect = () => start(3); dev.addEventListener('gattserverdisconnected', () => { b.connected = false; onLost(); if (!b.closed) start(20); });
}

export async function bluetoothBike(all, onStatus) {
  const filters = ['1826', '1818', '1816'].map((s) => ({ services: [uuid(s)] })), optionalServices = ['1826', '1818', '1816', '180d', '180f'].map(uuid);
  const dev = await pick(all ? { acceptAllDevices: true, optionalServices } : { filters, optionalServices }); onStatus(`Connecting to ${dev.name || 'your bike'}…`);
  const b = { ...base(), name: dev.name || 'Bike', closed: false, crank: null, crankAt: -1e9, wheel: null, wheelAt: -1e9, fromMachine: -1e9, ownHeart: -1e9,
    turn(d) { if (!b.sendsLevel && !b.feels) b.level = clamp((b.level ?? (b.max > 16 ? Math.round(b.max * 0.36) : 4)) + d, 1, b.max); }, // bikes that don't send the knob level: the rider says where it is
    pace() {}, tick() { const old = performance.now() - b.at > 5000; if (old) { b.power = b.cadence = 0; if (b.wheelSpeed) b.wheelSpeed = 0; } }, // no data: stop rather than ride on
    stop() { b.closed = true; dev.gatt.disconnect(); } };
  const got = (chr, v) => {
    const now = performance.now(); if (!b.heardAt && ['2ad2', '2a63', '2a5b'].includes(chr)) b.heardAt = now;
    if (chr === '2ad2') { const d = indoorBike(v); if (d.speed !== undefined && now - b.wheelAt > 5000) b.wheelSpeed = d.speed / 3.6; if (d.power !== undefined) { b.sendsPower = true; b.power = Math.max(0, d.power); b.fromMachine = now; b.at = now; } if (d.cadence !== undefined) { b.cadence = d.cadence; b.at = now; } if (d.resistance !== undefined) { b.sendsLevel = true; if (!b.feels) b.level = d.resistance > b.max ? Math.round(d.resistance / 10) : d.resistance; } if (d.heartRate > 0 && now - b.ownHeart > BEAT) beat(b, d); }
    else if (chr === '2a37') { b.ownHeart = now; beat(b, heartRate(v)); }
    else if (chr === '2a19') b.battery = battery(v) ?? null;
    else if (chr === '2a63' || chr === '2a5b') {
      const d = chr === '2a63' ? cyclingPower(v) : speedCadence(v);
      if (d.balance !== undefined) { b.balance = d.balance; b.balanceAt = now; }
      if (d.power !== undefined) b.sendsPower = true; if (d.power !== undefined && now - b.fromMachine > 5000) { b.power = Math.max(0, d.power); b.at = now; }
      if (d.wheel) { const w = perMinute(b.wheel, { ...d.wheel }, 32); if (w !== undefined && w < 900) { b.wheelSpeed = w / 60 * 2.105; b.wheelAt = b.at = now; } else if (now - b.wheelAt > 3000 && b.wheel) b.wheelSpeed = 0; b.wheel = d.wheel; } // a road tyre is about 2.1 m around
      if (d.crank && now - b.fromMachine > 5000) { const c = perMinute(b.crank, d.crank, 16); if (c !== undefined && c < 250) { b.cadence = c; b.crankAt = b.at = now; } else if (now - b.crankAt > 3000) b.cadence = 0; b.crank = d.crank; }
    }
  };
  async function open() {
    const server = await dev.gatt.connect(), keep = (b.chars = []); let live = 0;
    for (const s of await server.getPrimaryServices()) for (const c of await s.getCharacteristics().catch(() => [])) {
      const chr = short(c.uuid);
      if (chr === '2ad6') try { const v = await c.readValue(); b.max = b.ownMax = clamp(Math.round(v.getInt16(2, true) / 10), 3, 100); } catch {}
      if (chr === '2a19') try { got(chr, await c.readValue()); } catch {}
      if (['2ad2', '2a63', '2a5b', '2a37'].includes(chr)) try { await c.startNotifications(); c.oncharacteristicvaluechanged = (e) => got(chr, e.target.value); keep.push(c); if (chr !== '2a37') live++; } catch {}
    }
    if (!live) throw new Error('This bike isn\'t offering any cycling data.');
    b.connected = true;
  }
  stay(dev, b, open, onStatus, () => { b.power = b.cadence = 0; });
  try { await open(); } catch (e) { b.closed = true; dev.gatt.disconnect(); throw plainError(e); }
  return b;
}

export async function heartRateMonitor(all, onStatus, onChosen = () => {}) { // chest straps, armbands, and watches set to broadcast
  const optionalServices = ['180d', '180f'].map(uuid), dev = await pick(all ? { acceptAllDevices: true, optionalServices } : { filters: [{ services: [uuid('180d')] }], optionalServices });
  const h = { ...pulse(), name: dev.name || 'Heart rate monitor', connected: true, closed: false, stop() { h.closed = true; dev.gatt.disconnect(); } };
  onChosen(h.name);
  const listen = async (c) => { for (let i = 0; ; i++) try { return await c.startNotifications(); } catch (e) { if (i === 5 || h.closed || dev.gatt.connected === false) throw e; await new Promise((ok) => setTimeout(ok, 1500)); } }; // some watches refuse until you've accepted on the watch
  async function open() {
    const server = await dev.gatt.connect(), keep = (h.chars = []); let live = 0, refused = false;
    for (const s of await server.getPrimaryServices().catch((e) => { if (e.name === 'NotFoundError') return []; throw e; })) for (const c of await s.getCharacteristics().catch(() => [])) {
      const chr = short(c.uuid), got = chr === '2a37' ? (v) => beat(h, heartRate(v)) : chr === '2a19' ? (v) => { h.battery = battery(v) ?? null; } : null; if (!got) continue;
      if (chr === '2a19') try { got(await c.readValue()); } catch {}
      try { await (chr === '2a37' ? listen(c) : c.startNotifications()); c.oncharacteristicvaluechanged = (e) => got(e.target.value); keep.push(c); if (chr === '2a37') live++; } catch { if (chr === '2a37') refused = true; }
    }
    if (!live) throw Object.assign(new Error(refused ? `${h.name} didn't accept the connection. Try again, and confirm on the watch if it asks.` : `${h.name} isn't sharing a heart rate yet.`), { notSharing: true }); h.connected = true;
  }
  stay(dev, h, open, onStatus, () => { h.heartRate = null; });
  try { await open(); } catch (e) { h.closed = true; dev.gatt.disconnect(); throw plainError(e); }
  return h;
}
