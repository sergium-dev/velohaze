// Remembers how far the rider has got on each route, with totals over every ride so far, so a long stage can be ridden over many days.
const KEY = 'velohaze-places', SUMS = ['time', 'joules', 'up', 'matched'];
const read = (store) => { try { const v = JSON.parse(store.getItem(KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
export const nowhere = () => ({ s: 0, rides: 0, time: 0, joules: 0, up: 0, matched: 0 });
export function getPlace(store, kind, length) { // null when there is nothing worth continuing
  const p = read(store)[kind]; if (!p || !Number.isFinite(p.s) || p.s < 1 || p.s >= length) return null;
  const out = { ...nowhere(), s: p.s, rides: Math.max(1, Math.round(p.rides) || 1) }; for (const k of SUMS) if (p[k] > 0 && Number.isFinite(p[k])) out[k] = p[k]; return out;
}
// Totals including the current ride. Built from the totals before it, so saving twice never counts anything twice.
export function addRide(before, st) { return { s: st.s, rides: before.rides + 1, time: before.time + st.ride, joules: before.joules + st.joules, up: before.up + st.up, matched: before.matched + st.f.clear }; }
export function setPlace(store, kind, place) { // place = null forgets it; returns whether it worked
  try { const all = read(store); if (place) all[kind] = place; else delete all[kind]; store.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; }
}
