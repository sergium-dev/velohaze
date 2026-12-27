import test from 'node:test'; import assert from 'node:assert/strict';
import { heartRate, cyclingPower, indoorBike, battery } from '../src/decode.js';
const view = (hex) => new DataView(Uint8Array.from(hex.split(' ').map((x) => parseInt(x, 16))).buffer);
test('heart rate: short and long numbers, skin contact, energy and beat gaps', () => {
  assert.deepEqual(heartRate(view('00 48')), { heartRate: 72 }); assert.deepEqual(heartRate(view('01 2c 01')), { heartRate: 300 });
  assert.equal(heartRate(view('06 48')).contact, true); assert.equal(heartRate(view('04 48')).contact, false); assert.equal(heartRate(view('02 48')).contact, undefined, 'the sensor can\'t tell');
  assert.deepEqual(heartRate(view('1e 8c 2c 01 00 04 00 02')), { heartRate: 140, contact: true, energy: 300, rr: [1000, 500] }); assert.deepEqual(heartRate(view('10 48 00 04 07')).rr, [1000], 'half a number at the end is left out'); assert.equal(heartRate(view('01 48')).short, true);
});
test('power: balance needs to know the leg, torque adds up, and what follows is still read', () => {
  assert.deepEqual(cyclingPower(view('03 00 c8 00 63')), { power: 200, balance: 49.5 }); assert.deepEqual(cyclingPower(view('01 00 c8 00 63')), { power: 200 });
  assert.deepEqual(cyclingPower(view('27 00 c8 00 64 40 00 0a 00 00 04')), { power: 200, balance: 50, torque: 2, crank: { revs: 10, time: 1024, hz: 1024 } });
});
test('indoor bike: heart rate, energy and METs', () => {
  assert.deepEqual(indoorBike(view('01 07 2a 00 58 02 0a 8c 55')), { energy: 42, heartRate: 140, mets: 8.5 }); assert.equal(indoorBike(view('01 01 ff ff ff ff ff')).energy, undefined, 'all ones means unknown');
});
test('battery', () => { assert.equal(battery(view('55')), 85); assert.equal(battery(new DataView(new ArrayBuffer(0))), undefined); });
