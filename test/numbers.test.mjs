import test from 'node:test'; import assert from 'node:assert/strict';
import { CORNER, NUMBERS, PLACES, USUAL, setNumber, tidyNumbers } from '../src/numbers.js';
test('the usual numbers, until the rider picks others', () => { assert.deepEqual(tidyNumbers(undefined), USUAL); assert.equal(USUAL.length, PLACES); assert.ok(USUAL.every((k) => !k || NUMBERS[k])); });
test('saved choices are cleaned up', () => { assert.deepEqual(tidyNumbers(['time', 'nonsense', 'time', 'toString', null, 'speed', '', '', '']), ['time', '', '', '', '', 'speed', '', '', '']); assert.deepEqual(tidyNumbers(Array(PLACES).fill('')), Array(PLACES).fill('')); });
test('picking a number that is already shown swaps the two', () => { const a = setNumber(USUAL, 0, 'time'); assert.equal(a[0], 'time'); assert.equal(a[CORNER], 'heart'); assert.equal(setNumber(a, 0, '')[0], ''); assert.deepEqual(tidyNumbers(a), a); });
