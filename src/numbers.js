// The numbers on screen while riding: a row at the top centre, and a small block at the bottom left. The rider picks which ones, and in what order.
export const NUMBERS = { speed: 'Speed', power: 'Power', cadence: 'Cadence', heart: 'Heart rate', slope: 'Slope', distance: 'Distance', time: 'Time', togo: 'Distance to go', climbed: 'Climbed', avgPower: 'Average power', avgSpeed: 'Average speed', perKg: 'Watts per kg' };
export const CORNER = 8, PLACES = 12, USUAL = ['heart', 'cadence', 'power', 'togo', '', '', '', '', 'time', 'speed', 'slope', 'climbed']; // the first 8 places are at the top, the last 4 at the bottom left. '' is an empty place
const BEFORE = 'heart,cadence,power,togo,,,,,time'; // the usual numbers when there was only one place at the bottom left
export function tidyNumbers(list) { // whatever was saved, back to the right number of places without repeats
  if (!Array.isArray(list) || (list.length !== PLACES && list.length !== 9) || list.join() === BEFORE) return [...USUAL];
  const seen = new Set(); return Array.from({ length: PLACES }, (_, i) => { const k = list[i]; if (!Object.hasOwn(NUMBERS, k ?? '') || seen.has(k)) return ''; seen.add(k); return k; });
}
export function setNumber(list, i, k) { // choosing a number that is already on screen swaps the two places
  const out = [...list], was = k ? out.indexOf(k) : -1; if (was >= 0) out[was] = out[i]; out[i] = k; return out;
}
