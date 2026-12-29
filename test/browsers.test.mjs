import test from 'node:test'; import assert from 'node:assert/strict';
import { browserHelp, plainError } from '../src/browsers.js';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)', IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';
const SAFARI = `${MAC} Version/26.0 Safari/605.1.15`, FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0', LINUX = `Mozilla/5.0 (X11; Linux x86_64) ${CHROME}`;
const words = (h) => [h.title, ...h.steps.flat(), h.also].flat().join(' ');
test('each browser is told what it needs', () => {
  for (const [facts, says] of [
    [{ ua: FIREFOX }, /WebBT Server/], [{ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0' }, /WebBT Server/], [{ ua: 'Mozilla/5.0 (Android 15; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0' }, /phone.*Chrome/],
    [{ ua: SAFARI }, /beacio.*macOS 26/], [{ ua: SAFARI, touch: 5 }, /beacio.*iPadOS 18/], [{ ua: `${IPHONE} Version/18.7 Mobile/15E148 Safari/604.1`, touch: 5 }, /beacio.*iPadOS 18/],
    [{ ua: `${IPHONE} CriOS/156.0.0.0 Mobile/15E148 Safari/604.1`, touch: 5 }, /in Safari/], [{ ua: `${IPHONE} FxiOS/162.0 Mobile/15E148 Safari/605.1.15`, touch: 5 }, /in Safari/], [{ ua: `${IPHONE} Version/18.7 Mobile/15E148 Safari/604.1`, touch: 5, brave: true }, /in Safari/],
    [{ ua: `${MAC} Version/26.0 Safari/605.1.15 Ddg/26.0` }, /Chrome or Edge/], [{ ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME}`, brave: true }, /brave:\/\/flags/], [{ ua: LINUX }, /chrome:\/\/flags/], [{ ua: '' }, /Chrome or Edge/],
  ]) assert.match(words(browserHelp(facts)), says, facts.ua);
});
test('add-ons are never offered where they cannot work', () => {
  for (const ua of [FIREFOX, SAFARI]) for (const facts of [{ ua, file: true }, { ua, secure: false }]) { const h = browserHelp(facts); assert.ok(!h.again && !h.by); assert.match(words(h), /sergium-dev\.github\.io\/velohaze/); }
  assert.match(words(browserHelp({ ua: LINUX, secure: false })), /secure address/);
});
test('bare words from an add-on become errors that help', () => {
  for (const [raw, says] of [['WebBT Server native host is not connected. Latest fatal error reason: x', /Install WebBT Server/], ['Unsupported WebBT Server version. Extension or server update required.', /out of date/], ['No Bluetooth adapter available or Bluetooth is turned off in your system settings.', /Bluetooth is off/],
    [new DOMException('User has not enabled Web Bluetooth for this origin.', 'NotFoundError'), /Enable Web Bluetooth/], [new Error('Reload this page and try again.'), /beacio isn't answering/]]) { const e = plainError(raw); assert.ok(e instanceof Error && e.ready); assert.match(e.message, says); }
  for (const raw of ['Error: User canceled device chooser', 'User canceled device chooser']) assert.deepEqual([plainError(raw).name, plainError(raw).chosen], ['NotFoundError', false]);
  assert.equal(plainError('Unreachable').message, 'Unreachable.'); assert.equal(plainError(undefined).message, 'The browser didn\'t say why.');
  for (const own of [new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'), new Error('away')]) assert.equal(plainError(own), own); // a browser's own errors pass through
});
