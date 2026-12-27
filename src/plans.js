// Reads workouts from files: .zwo, .erg and .mrc from training apps, and instructions written into a GPX file. Pure functions.
import { step } from './workout.js';
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
const plain = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => { if (e[0] !== '#') return NAMED[e] ?? m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }).replace(/\s+/g, ' ').trim();
const hash = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0; return h.toString(36); };
function checked(w) { // the same limits for every kind of file
  w.steps = w.steps.filter((s) => s.secs >= 1); if (!w.steps.length) throw new Error('There are no steps in this workout.'); if (w.steps.length > 1000) throw new Error('This workout has more than 1,000 steps.');
  if (w.steps.reduce((a, s) => a + s.secs, 0) > 43200) throw new Error('This workout is longer than 12 hours.'); for (const { power: p } of w.steps) if (p && !(Math.min(p.from, p.to) >= 0 && Math.max(p.from, p.to) <= (p.unit === 'w' ? 2500 : 10))) throw new Error('Some power targets in this workout make no sense.');
  return { ...w, id: `own-${hash(JSON.stringify(w.steps))}`, name: (w.name || 'My workout').slice(0, 80), about: (w.about || '').slice(0, 300) };
}
export function readZwo(text) {
  const t = text.replace(/<!--[\s\S]*?-->/g, ''), body = /<workout(?:\s[^>]*)?>([\s\S]*?)<\/workout>/i.exec(t)?.[1], tag = (n) => plain(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`, 'i').exec(t)?.[1] || ''); if (body === undefined) throw new Error('There\'s no workout in this file.'); if (/^run/i.test(tag('sportType'))) throw new Error('This is a running workout.');
  const steps = [], re = /<(\w+)\b((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g; let m;
  while ((m = re.exec(body))) {
    const kind = m[1].toLowerCase(), read = (s) => Object.fromEntries([...s.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((x) => [x[1].toLowerCase(), x[2] ?? x[3]])), a = read(m[2]), n = (k) => { const x = parseFloat(a[k]); return Number.isFinite(x) ? x : null; }; let tips = [];
    if (!m[3]) { const end = body.toLowerCase().indexOf(`</${kind}>`, re.lastIndex); if (end > 0) { tips = [...body.slice(re.lastIndex, end).matchAll(/<text(?:event|notification)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)].map((x) => read(x[1])).filter((x) => x.message).map((x) => [parseFloat(x.timeoffset) || 0, plain(x.message).slice(0, 160)]).sort((x, y) => x[0] - y[0]); re.lastIndex = end; } }
    const span = (lo, hi, one) => (lo && hi ? [lo, hi] : one ? [one - 5, one + 5] : null), cad = span(n('cadencelow'), n('cadencehigh'), n('cadence')), secs = n('duration') ?? 0, lo = n('powerlow') ?? n('power'), hi = n('powerhigh') ?? n('power'), add = (s, p, c, name = '') => steps.push({ ...step(s, p, c, name), tips: [] }), first = steps.length;
    if (kind === 'warmup') add(secs, lo === null ? null : [Math.min(lo, hi), Math.max(lo, hi)], cad, 'Warm-up'); else if (kind === 'cooldown') add(secs, lo === null ? null : [Math.max(lo, hi), Math.min(lo, hi)], cad, 'Cool-down'); // apps disagree on which end is low
    else if (kind === 'ramp') add(secs, lo === null ? null : [lo, hi], cad); else if (kind === 'steadystate' || kind === 'solidstate') add(secs, lo === null ? null : (lo + hi) / 2, cad); else if (kind === 'freeride') add(secs, null, cad); else if (kind === 'maxeffort') { add(secs, null, cad, 'All out'); steps[steps.length - 1].open = true; }
    else if (kind === 'intervalst') { const times = Math.min(200, Math.max(1, n('repeat') || 1)), mid = (one, l, h) => n(one) ?? (n(l) !== null && n(h) !== null ? (n(l) + n(h)) / 2 : null), on = mid('onpower', 'poweronlow', 'poweronhigh'), off = mid('offpower', 'powerofflow', 'poweroffhigh'), rest = span(n('cadencerestinglow'), n('cadencerestinghigh'), n('cadenceresting')); for (let i = 0; i < times; i++) { add(n('onduration') ?? 0, on, cad); add(n('offduration') ?? 0, off, rest); } }
    else continue;
    for (const [at, words] of tips) { let t0 = at, i = first; while (i < steps.length - 1 && t0 >= steps[i].secs) t0 -= steps[i++].secs; steps[i].tips.push([t0, words]); }
  }
  return checked({ name: tag('name'), about: tag('description'), steps });
}
export function readErg(text, fileName = '') { // .erg gives watts, .mrc a percentage of FTP
  const part = (n) => new RegExp(`\\[COURSE ${n}\\]([\\s\\S]*?)\\[END COURSE ${n}\\]`, 'i').exec(text)?.[1], head = part('HEADER') ?? '', data = part('DATA'); if (data === undefined) throw new Error('There\'s no workout in this file.');
  const percent = /MINUTES\s+PERCENT/i.test(head) || (!/MINUTES\s+WATTS/i.test(head) && /\.mrc$/i.test(fileName)), at = data.split(/\r?\n/).map((l) => l.trim().split(/[\s,;]+/).map(Number)).filter((x) => x.length >= 2 && x.every(Number.isFinite)), steps = [];
  for (let i = 1; i < at.length; i++) { const secs = Math.round((at[i][0] - at[i - 1][0]) * 60), from = percent ? at[i - 1][1] / 100 : at[i - 1][1], to = percent ? at[i][1] / 100 : at[i][1]; if (secs < 0) throw new Error('The times in this workout go backwards.'); if (!secs) continue; const p = steps[steps.length - 1]; if (p && p.power.from === p.power.to && from === to && from === p.power.to) p.secs += secs; else steps.push({ secs, power: { from, to, unit: percent ? 'ftp' : 'w' }, cad: null, name: '', tips: [] }); }
  for (const l of (part('TEXT') ?? '').split(/\r?\n/)) { const x = /^\s*(\d+(?:\.\d+)?)[\s,]+["']?(.*?)["']?[\s,]*\d*\s*$/.exec(l); if (!x || !x[2]) continue; let t = +x[1], i = 0; while (i < steps.length - 1 && t >= steps[i].secs) t -= steps[i++].secs; steps[i]?.tips.push([t, plain(x[2]).slice(0, 160)]); }
  const field = (k) => new RegExp(`^\\s*${k}\\s*=\\s*(.+)$`, 'im').exec(head)?.[1].trim() ?? ''; return checked({ name: field('DESCRIPTION') || field('FILE NAME').replace(/\.(erg|mrc)$/i, '') || fileName.replace(/\.(erg|mrc)$/i, ''), about: '', steps });
}
export function readPlan(text, fileName = '') { if (/<workout_file|<workout[\s>]/i.test(text)) { const w = readZwo(text); return w.name === 'My workout' ? { ...w, name: fileName.replace(/\.\w+$/, '').replace(/_+/g, ' ').trim().slice(0, 80) || w.name } : w; } if (/\[COURSE DATA\]/i.test(text)) return readErg(text, fileName); throw new Error('This isn\'t a workout Velohaze can read. It takes .zwo, .erg and .mrc files.'); }

// Words in a GPX file's marked places: "High gear, 5 min at 60 rpm", "3 min 250 W", "95% FTP for 2 km"
const ZONES = [0.5, 0.65, 0.83, 0.97, 1.12, 1.35, 1.6], WORDS = [[/\bwarm(ing)?[ -]?up\b/i, 0.55], [/\bcool(ing)?[ -]?down\b|\brecover(y)?\b/i, 0.5], [/\bendurance\b/i, 0.65], [/\bsweet[ -]?spot\b/i, 0.9], [/\btempo\b/i, 0.83], [/\bthreshold\b/i, 1], [/\bvo2\b/i, 1.12]];
export function readWords(text) { // null when there is nothing to aim for. sure: the text gives a number or names a gear, rather than one loose word
  const range = (unit) => new RegExp(`(\\d+(?:\\.\\d+)?)(?:\\s*(?:-|–|to)\\s*(\\d+(?:\\.\\d+)?))?\\s*${unit}`, 'i').exec(text), pair = (m) => [+m[1], +(m[2] ?? m[1])]; let power = null, cad = null, sure = false, m;
  if ((m = range('w(?:atts?)?\\b'))) { const [a, b] = pair(m); power = { from: (a + b) / 2, to: (a + b) / 2, unit: 'w', ...(b > a ? { give: (b - a) / 2 } : {}) }; } else if ((m = range('%')) && +m[1] >= 40) { const [a, b] = pair(m); power = { from: (a + b) / 200, to: (a + b) / 200, unit: 'ftp', ...(b > a ? { give: (b - a) / 200 } : {}) }; } else if ((m = /\b(?:z|zone )\s?([1-7])\b/i.exec(text))) power = { from: ZONES[m[1] - 1], to: ZONES[m[1] - 1], unit: 'ftp' };
  if ((m = range('rpm\\b'))) { const [a, b] = pair(m); cad = b > a ? [a, b] : [a - 5, a + 5]; } sure = !!(power || cad);
  if (/\b(high|big|heavy|hard) gear\b|\blow cadence\b/i.test(text)) { sure = true; cad ||= [50, 60]; power ||= { from: 0.8, to: 0.8, unit: 'ftp' }; } else if (/\b(low|small|light|easy) gear\b|\b(high|fast) cadence\b/i.test(text)) { sure = true; cad ||= [95, 110]; }
  if (!power) for (const [re, x] of WORDS) if (re.test(text)) { power = { from: x, to: x, unit: 'ftp' }; break; } if (!power && !cad) return null; if (power && (power.from <= 0 || power.from > (power.unit === 'w' ? 2000 : 3))) return null;
  let secs = 0, metres = 0; const h = /(\d+(?:\.\d+)?)\s*(?:h|hours?|hrs?)\b/i.exec(text), mi = /(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?|['’′])(?![\w])/i.exec(text), se = /(\d+)\s*(?:s|secs?|seconds?|["”″])(?![\w])/i.exec(text), cl = /\b(\d{1,2}):([0-5]\d)\b/.exec(text), k = /(\d+(?:\.\d+)?)\s*(km|m)\b(?!\s*(?:up|high|climb))/i.exec(text);
  if (h || mi || se) secs = (h ? h[1] * 3600 : 0) + (mi ? mi[1] * 60 : 0) + (se ? +se[1] : 0); else if (cl) secs = cl[1] * 60 + +cl[2]; else if (k) metres = k[1] * (k[2].toLowerCase() === 'km' ? 1000 : 1);
  return { power, cad, sure, secs: Math.round(secs), metres };
}
// Marked places on a route, as [metres along it, short name, description], become steps. Each lasts as long as it says, or until the next one.
export function planFromPlaces(places, length, name) {
  const all = places.map(([s, title, words]) => ({ s, title, words, read: readWords(`${title}. ${words}`) })).filter((p) => p.read).sort((a, b) => a.s - b.s).filter((p, i, a) => !i || p.s - a[i - 1].s > 20); if (!all.some((p) => p.read.sure)) return null;
  const steps = all.map((p, i) => { const next = all[i + 1]?.s ?? length, { power, cad, secs, metres } = p.read; return { s: p.s, end: secs ? next : Math.min(next, metres ? p.s + metres : next), ...(secs ? { secs } : {}), power, cad, name: p.title.slice(0, 40), tips: p.words && p.words !== p.title ? [[0, p.words.slice(0, 160)]] : [] }; }).filter((s) => s.end - s.s >= 20);
  return steps.length ? { id: 'route', name, about: 'Written into this GPX file.', steps } : null;
}
