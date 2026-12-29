// What to do in a browser that can't reach a bike by itself. Only Chrome, Edge and their relatives have Bluetooth built in.
// The add-ons for Firefox and Safari are made by other people. They give the page the same Bluetooth that Chrome has, so the rest of the app doesn't change.
export const SITE = 'https://sergium-dev.github.io/velohaze/';
const site = ['Velohaze website', SITE], ELSE = 'Or open this page in Chrome or Edge on a computer, with nothing to add.';
// facts: { ua, touch: number of fingers the screen can feel, brave, secure, file: opened from a disk }. Steps are lists of words and [words, address] links.
export function browserHelp({ ua = '', touch = 0, brave = false, secure = true, file = false } = {}) {
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1), safari = /Safari\//.test(ua) && !/Chrom|CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|OPR\/|Ddg\/|DuckDuckGo|GSA\/|Android/.test(ua) && !brave; // an iPad says it's a Mac
  const firefox = /Firefox\//.test(ua), mobile = /Android/.test(ua), addOn = (apple && safari) || (/Macintosh/.test(ua) && safari) || (firefox && !mobile);
  if (addOn && file) return { title: 'This file can\'t reach a bike in this browser', steps: [['Open the ', site, ' instead. It will show you what to add.']], also: 'Or open this file in Chrome or Edge.' };
  if (addOn && !secure) return { title: 'Bluetooth needs a secure address', steps: [['Open the ', site, ' instead.']] };
  if (apple && !safari) return { title: 'Open this page in Safari', steps: [['On an iPhone or iPad, only Safari can be given Bluetooth. Open this page there and it will show you how.']] };
  if (safari) return { title: 'Safari needs a free extension', again: true, by: 'beacio', steps: [
    ['Get ', ['beacio', 'https://apps.apple.com/app/id6761301368'], apple ? ' from the App Store. It needs iOS or iPadOS 18.' : ' from the App Store. It needs macOS 26 and an Apple chip.'],
    [apple ? 'In Settings, go to Apps, Safari, Extensions, beacio. Turn on Allow Extension, and allow it on other websites.' : 'In Safari\'s settings, open Extensions and turn on beacio. Choose Edit Websites and allow this one.'],
    ['Come back here and check again.']], also: apple ? '' : ELSE };
  if (firefox && mobile) return { title: 'Firefox on a phone can\'t reach a bike', steps: [['Open this page in Chrome instead.']] };
  if (firefox) return { title: 'Firefox needs a free add-on', again: true, by: 'WebBT', steps: [
    ['Add ', ['WebBT', 'https://addons.mozilla.org/firefox/addon/webbt/'], ' to Firefox.'],
    ['Install its helper, ', ['WebBT Server', 'https://github.com/stevennyman/webbt/releases/latest'], '. The installer isn\'t signed, so your computer will warn you about it.'],
    ['Come back here and check again.']], also: ELSE };
  if (!secure) return { title: 'Bluetooth needs a secure address', steps: [['Open the ', site, ' instead, or http://localhost on the computer that runs your copy.']] };
  if (brave) return { title: 'Brave keeps Bluetooth switched off', again: true, steps: [['Type brave://flags in the address bar and search for Bluetooth.'], ['Set Web Bluetooth API to Enabled, and relaunch Brave.']] };
  if (/Linux/.test(ua) && !mobile && /Chrome\//.test(ua)) return { title: 'On Linux, Bluetooth is switched off', again: true, steps: [['Type chrome://flags in the address bar and search for Experimental Web Platform features.'], ['Set it to Enabled, and relaunch the browser.']] };
  return { title: 'This browser can\'t reach a bike', steps: [['Open this page in Chrome or Edge on a computer.']] };
}
export const thisBrowser = () => ({ ua: navigator.userAgent, touch: navigator.maxTouchPoints || 0, brave: !!navigator.brave, secure: isSecureContext, file: location.protocol === 'file:' });

// The add-ons don't fail the way browsers do: WebBT hands over bare text, and beacio has reasons of its own. This makes a normal error with something useful to say.
// ready: the message can be shown as it is. chosen: false when the add-on's own list was closed. Browsers' own errors say that even when they have no list, so those are left for pick() to judge
export function plainError(e) {
  const text = String(e?.message ?? e ?? '').replace(/^(\w*Error: ?)+/, '').trim(), says = (message, name = 'NotReady') => Object.assign(new Error(message), { name, ready: true });
  if (/user cancell?ed/i.test(text) && !(e instanceof DOMException)) return Object.assign(new Error(text), { name: 'NotFoundError', chosen: false });
  if (/WebBT Server|native host|native application/i.test(text)) return says(/unsupported/i.test(text) ? 'WebBT Server is out of date. Install the latest one, then try again.' : 'WebBT\'s helper isn\'t running. Install WebBT Server, restart Firefox, then try again.');
  if (/not enabled web bluetooth for this origin/i.test(text)) return says('beacio isn\'t allowed on this page yet. Open it from Safari\'s address bar, choose Enable Web Bluetooth, then try again.');
  if (/^reload this page|activation timed out/i.test(text)) return says('beacio isn\'t answering. Reload this page, then try again.');
  if (/no bluetooth adapter|bluetooth is turned o|device is not ready for use/i.test(text)) return says('Bluetooth is off. Turn it on, then try again.');
  return e instanceof Error || e?.message ? e : new Error(text ? (/[.!?]$/.test(text) ? text : `${text}.`) : 'The browser didn\'t say why.');
}
