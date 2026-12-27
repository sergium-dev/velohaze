import test from 'node:test'; import assert from 'node:assert/strict';
import { simulatedBike, bluetoothBike, heartRateMonitor, heartOf, balanceOf, takeBeats } from '../src/bike.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), id = (h) => `0000${h}-0000-1000-8000-00805f9b34fb`;
const view = (hex) => new DataView(Uint8Array.from(hex.split(' ').map((x) => parseInt(x, 16))).buffer);
function fake(list, { failConnects = 0 } = {}) { // stands in for a Bluetooth device; counts anything written to it
  const chars = list.map(([u, value]) => ({ uuid: id(u), readValue: async () => value, startNotifications: async () => {}, writeValue: async () => { dev.writes++; }, writeValueWithResponse: async () => { dev.writes++; } }));
  const dev = { name: 'JFICcycle', writes: 0, connects: 0, chars, on: {}, addEventListener: (k, f) => { dev.on[k] = f; }, gatt: { connect: async () => { dev.connects++; if (dev.connects > 1 && failConnects-- > 0) throw new Error('away'); return { getPrimaryServices: async () => [{ getCharacteristics: async () => chars }] }; }, disconnect() { dev.on.gattserverdisconnected?.(); } } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { bluetooth: { requestDevice: async () => dev } } });
  dev.send = (u, hex) => chars.find((c) => c.uuid === id(u)).oncharacteristicvaluechanged({ target: { value: view(hex) } }); return dev;
}
test('the simulated bike starts pedalling at any frame rate', () => { for (const fps of [30, 60, 120, 240]) { const b = simulatedBike(); for (let i = 0; i < fps * 4; i++) b.tick(1 / fps); assert.ok(b.cadence > 60, fps + ' fps: ' + b.cadence); } });
test('real packets from the Basic-Fit bike', async () => {
  const dev = fake([['2ad6', view('00 00 6e 00 0a 00')], ['2ad2']]), b = await bluetoothBike(false, () => {});
  assert.equal(b.max, 11); dev.send('2ad2', 'fd 08 52 00 50 00 4e 01 00 06 00 5e 00 5e 00 6e 00');
  assert.deepEqual([b.level, b.power, b.cadence, b.sendsLevel], [6, 94, 41, true]);
  dev.send('2ad2', '00 01 d0 04 00 00 00 00 00'); assert.deepEqual([b.level, b.power, b.cadence], [6, 94, 41], 'the other message leaves these alone');
  dev.send('2ad2', 'fd 08 52 00 57 00 93 00 00 02 00 0c 00 0c 00 30 00'); assert.deepEqual([b.level, b.power], [2, 12]);
  b.turn(1); assert.equal(b.level, 2, 'the real knob wins'); assert.equal(dev.writes, 0); b.stop();
});
test('a dropped connection stops the rider, then recovers', async () => {
  const dev = fake([['2ad2']], { failConnects: 1 }), said = [], b = await bluetoothBike(false, (m) => said.push(m));
  dev.send('2ad2', 'fd 08 52 00 50 00 4e 01 00 06 00 5e 00 5e 00 6e 00'); dev.on.gattserverdisconnected(); assert.deepEqual([b.connected, b.power], [false, 0]);
  await wait(1300); assert.equal(b.connected, true); assert.match(said.at(-1), /is back/); b.stop();
});
test('a bike with no knob data lets the rider say the level', async () => { const dev = fake([['2a63']]), b = await bluetoothBike(false, () => {}); dev.send('2a63', '00 00 78 00'); assert.deepEqual([b.power, b.level, b.sendsLevel], [120, null, false]); b.turn(1); assert.equal(b.level, 5); b.stop(); });
test('a device with no cycling data is refused', async () => { fake([['2a19']]); await assert.rejects(bluetoothBike(true, () => {}), /cycling data/); });

test('a heart rate monitor beats the bike\'s own reading, and the bike fills in when it goes quiet', async () => {
  const strap = fake([['2a37'], ['2a19', view('55')]]), h = await heartRateMonitor(false, () => {}), now = performance.now(); assert.equal(h.battery, 85); assert.equal(heartOf(h, null), null);
  strap.send('2a37', '10 48 00 04 00 02'); assert.equal(heartOf(h, null).bpm, 72); assert.deepEqual(takeBeats(h), [1000, 500]); assert.equal(takeBeats(h), null, 'each beat is handed out once');
  const dev = fake([['2ad2']]), b = await bluetoothBike(false, () => {}); dev.send('2ad2', '01 02 7b'); assert.equal(b.heartRate, 123); assert.equal(heartOf(h, b).bpm, 72); h.heartAt = now - 6000; assert.equal(heartOf(h, b).bpm, 72, 'a slow watch keeps its reading'); h.heartAt = now - 13000; assert.equal(heartOf(h, b).bpm, 123); assert.equal(heartOf(h, b, performance.now() + 13000), null, 'nothing frozen');
  strap.send('2a37', '00 00'); assert.equal(heartOf(h, null), null, 'zero means no reading'); assert.equal(strap.writes + dev.writes, 0); b.stop(); h.stop();
});
test('a lost monitor comes back by itself', async () => { const dev = fake([['2a37']], { failConnects: 1 }), h = await heartRateMonitor(false, () => {}); dev.send('2a37', '00 64'); dev.on.gattserverdisconnected(); assert.deepEqual([h.connected, heartOf(h, null)], [false, null]); await wait(1300); assert.equal(h.connected, true); h.stop(); });
test('a device with no heart rate is refused', async () => { fake([['2a19', view('55')]]); await assert.rejects(heartRateMonitor(true, () => {}), /heart rate/); });
test('left and right balance, only when the sensor says which leg', async () => { const dev = fake([['2a63']]), b = await bluetoothBike(false, () => {}); dev.send('2a63', '01 00 78 00 60'); assert.equal(balanceOf(b), null); dev.send('2a63', '03 00 78 00 60'); assert.deepEqual([b.power, balanceOf(b)], [120, 48]); b.stop(); });
test('the made-up heart follows the legs slowly, and only in test rides', () => { const b = simulatedBike({ heart: true }); b.watts = 200; for (let i = 0; i < 20; i++) b.tick(0.5); const early = b.heartRate; for (let i = 0; i < 600; i++) b.tick(0.5); assert.ok(early > 72 && early < 110, String(early)); assert.ok(Math.abs(b.heartRate - 155) <= 1); const plain = simulatedBike(); plain.tick(1); assert.equal(heartOf(null, plain), null); });

test('a watch that asks for confirmation first still connects', async () => { const dev = fake([['2a37']]); let no = 1; dev.chars[0].startNotifications = async () => { if (no-- > 0) throw new Error('GATT operation not permitted'); }; let chosen; const h = await heartRateMonitor(false, () => {}, (n) => { chosen = n; }); assert.equal(chosen, 'JFICcycle'); dev.send('2a37', '00 64'); assert.equal(heartOf(h, null).bpm, 100); h.stop(); });
test('a watch that shares nothing is told apart from choosing nothing', async () => { const dev = fake([]); dev.gatt.connect = async () => ({ getPrimaryServices: async () => { throw Object.assign(new Error('No Services found in device.'), { name: 'NotFoundError' }); } }); await assert.rejects(heartRateMonitor(true, () => {}), (e) => e.notSharing && /isn't sharing/.test(e.message)); });
