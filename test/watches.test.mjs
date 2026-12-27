import test from 'node:test'; import assert from 'node:assert/strict'; import { WATCHES } from '../src/watches.js';
test('every make of watch has its own steps', () => { assert.equal(new Set(WATCHES.map((w) => w.id)).size, WATCHES.length); for (const w of WATCHES) { assert.ok(['itself', 'app', 'some'].includes(w.how)); assert.ok(w.steps.length >= 2 && w.steps.every((s) => /[.]$/.test(s))); } });
