// Bike sources: a real one over Bluetooth, or a simulated one. Both are read the same way. Nothing is ever written to the bike.
import { short, indoorBike, cyclingPower, speedCadence, perMinute } from './decode.js';
import { clamp, simPower } from './world.js';
const uuid = (h) => `0000${h}-0000-1000-8000-00805f9b34fb`;
const base = () => ({ power: 0, cadence: 0, level: null, sendsLevel: false, max: 11, at: 0, name: '', connected: true });

export function simulatedBike() {
  const b = { ...base(), name: 'Simulated bike', simulated: true, level: 4, sendsLevel: true, wantCadence: 65, watts: null, // watts: a set power instead of the knob's, for test rides
    turn(d) { b.level = clamp(b.level + d, 1, b.max); }, pace(d) { b.wantCadence = clamp(b.wantCadence + d, 0, 110); },
    tick(dt) { b.cadence += (b.wantCadence - b.cadence) * Math.min(1, dt * 1.5); if (!b.wantCadence && b.cadence < 1) b.cadence = 0; b.power = b.watts ?? simPower(b.level, b.cadence); b.at = performance.now(); }, stop() {} };
  return b;
}

export async function bluetoothBike(all, onStatus) {
  const filters = ['1826', '1818', '1816'].map((s) => ({ services: [uuid(s)] })), optionalServices = ['1826', '1818', '1816'].map(uuid);
  const dev = await navigator.bluetooth.requestDevice(all ? { acceptAllDevices: true, optionalServices } : { filters, optionalServices });
  const b = { ...base(), name: dev.name || 'Bike', closed: false, crank: null, crankAt: -1e9, fromMachine: -1e9,
    turn(d) { if (!b.sendsLevel) b.level = clamp((b.level ?? 4) + d, 1, b.max); }, // bikes that don't send the knob level: the rider says where it is
    pace() {}, tick() { const old = performance.now() - b.at > 5000; if (old) b.power = b.cadence = 0; }, // no data: stop rather than ride on
    stop() { b.closed = true; dev.gatt.disconnect(); } };
  const got = (chr, v) => {
    const now = performance.now();
    if (chr === '2ad2') { const d = indoorBike(v); if (d.power !== undefined) { b.power = Math.max(0, d.power); b.fromMachine = now; b.at = now; } if (d.cadence !== undefined) { b.cadence = d.cadence; b.at = now; } if (d.resistance !== undefined) { b.sendsLevel = true; b.level = d.resistance > b.max ? Math.round(d.resistance / 10) : d.resistance; } }
    else if (chr === '2a63' || chr === '2a5b') {
      const d = chr === '2a63' ? cyclingPower(v) : speedCadence(v);
      if (d.power !== undefined && now - b.fromMachine > 5000) { b.power = Math.max(0, d.power); b.at = now; }
      if (d.crank && now - b.fromMachine > 5000) { const c = perMinute(b.crank, d.crank, 16); if (c !== undefined && c < 250) { b.cadence = c; b.crankAt = b.at = now; } else if (now - b.crankAt > 3000) b.cadence = 0; b.crank = d.crank; }
    }
  };
  async function open() {
    const server = await dev.gatt.connect(), keep = (b.chars = []); let live = 0;
    for (const s of await server.getPrimaryServices()) for (const c of await s.getCharacteristics().catch(() => [])) {
      const chr = short(c.uuid);
      if (chr === '2ad6') try { const v = await c.readValue(); b.max = clamp(Math.round(v.getInt16(2, true) / 10), 3, 100); } catch {}
      if (['2ad2', '2a63', '2a5b'].includes(chr)) try { await c.startNotifications(); c.oncharacteristicvaluechanged = (e) => got(chr, e.target.value); keep.push(c); live++; } catch {}
    }
    if (!live) throw new Error('This bike isn\'t offering any cycling data.');
    b.connected = true;
  }
  dev.addEventListener('gattserverdisconnected', async () => {
    b.connected = false; b.power = b.cadence = 0; if (b.closed) return;
    for (let i = 0; i < 20 && !b.closed; i++) { onStatus(`Lost ${b.name}. Reconnecting…`); try { await open(); onStatus(`${b.name} is back.`); return; } catch { await new Promise((r) => setTimeout(r, Math.min(1000 * 2 ** i, 15000))); } }
    if (!b.closed) { b.lost = true; onStatus(`Couldn't reconnect to ${b.name}.`); }
  });
  try { await open(); } catch (e) { b.closed = true; dev.gatt.disconnect(); throw e; }
  return b;
}
