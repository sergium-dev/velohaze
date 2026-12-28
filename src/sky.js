// What the sky is doing: the sun follows the device's clock, and the weather drifts at random. Plain functions, no browser needed.
import { clamp, mix, smooth } from './world.js';
const RAD = Math.PI / 180, rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), blend = (a, b, t) => a.map((x, i) => mix(x, b[i], t)), lum = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11;
const toward = (az, el) => [Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD)]; // az 0 is the way routes mostly head

// Sunrise and sunset come from the date alone, so no location is asked for. Which half of the world it is comes from when the clocks change.
export function season(date) {
  const y = date.getFullYear(), jan = new Date(y, 0, 1).getTimezoneOffset(), jul = new Date(y, 6, 1).getTimezoneOffset(), half = Math.sign(jan - jul); // 1 north, -1 south, 0 the clocks never change
  const day = (Date.UTC(y, date.getMonth(), date.getDate()) - Date.UTC(y, 0, 1)) / 864e5, summer = -Math.cos((day + 10) / 365 * 2 * Math.PI) * half; // 1 midsummer, -1 midwinter
  const noon = 12.2 + (Math.max(jan, jul) - date.getTimezoneOffset()) / 60, light = 6.1 + 2.1 * summer;
  return { rise: noon - light, set: noon + light, peak: 44 + 14 * summer, summer };
}
export const hoursOf = (date) => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
export function sunAt(hours, { rise, set, peak }) { // el = degrees above the horizon, day = 0 at sunrise, 1 at sunset
  const long = set - rise, h = ((hours - rise) % 24 + 24) % 24;
  if (h <= long) return { el: peak * Math.sin(Math.PI * h / long), day: h / long };
  return { el: -peak * (24 - long) / long * Math.sin(Math.PI * (h - long) / (24 - long)), day: h - long < (24 - long) / 2 ? 1 : 0 };
}

// Colours by height of the sun: hor/zen = sky, sun/amb/gnd = light from the sun (or moon), sky and ground, far = colour of the middle distance.
const TIMES = [
  [-14, '#34466c', '#0b1130', '#6c82a8', '#424f74', '#262b42', '#2d3a5c', 1],
  [-6, '#80618c', '#1a2352', '#30283c', '#4f5a92', '#36355e', '#4c4b7e', .8],
  [-1, '#d98a7e', '#2b3264', '#d0705a', '#6c75ab', '#4a4266', '#6a5c8c', .35],
  [4, '#f6ad7e', '#42609a', '#ff9f5a', '#7b86b7', '#5c4a64', '#8b7797', 0],
  [11, '#ffc58a', '#4f74a8', '#ffb45e', '#8590bd', '#6b5560', '#a58a9c', 0],
  [24, '#fbe6b8', '#4b8fc0', '#ffd98c', '#8fa6c6', '#6f6a5c', '#a9b7bb', 0],
  [50, '#dcebe2', '#3f86c6', '#efe0b8', '#93abcc', '#72786a', '#a8c0ce', 0],
].map(([el, hor, zen, sun, amb, gnd, far, stars]) => ({ el, hor: rgb(hor), zen: rgb(zen), sun: rgb(sun), amb: rgb(amb), gnd: rgb(gnd), far: rgb(far), stars }));
export function lightFor({ el, day }, { cover }) {
  let i = 0; while (i < TIMES.length - 2 && TIMES[i + 1].el < el) i++;
  const a = TIMES[i], b = TIMES[i + 1], t = clamp((el - a.el) / (b.el - a.el), 0, 1), L = {}; for (const k of ['hor', 'zen', 'sun', 'amb', 'gnd', 'far']) L[k] = blend(a[k], b[k], t);
  if (day > .5) L.hor = blend(L.hor, [L.hor[0], L.hor[1] * .9, L.hor[2] * .84], (1 - smooth(4, 20, el)) * smooth(-13, -5, el)); // evenings are redder than mornings
  const grey = smooth(.45, 1, cover), dull = (c, k, tint = 1) => { const m = lum(c) * tint; return blend(c, [m * .95, m, m * 1.07], k * grey); }; // cloud takes the colour out
  L.zen = dull(L.zen, .85, 1.25); L.hor = dull(L.hor, .8, .92); L.far = dull(L.far, .7); L.amb = dull(L.amb, .6, 1.06); L.sun = L.sun.map((x) => x * (1 - .78 * grey));
  const night = 1 - smooth(-9, -5, el), dark = 1 - smooth(-5, 5, el); // night: the moon has taken over from the sun
  const az = (day - .5) * 64, side = 37 * Math.tanh((day - .5) * 9); // the light that shapes things comes from further to the side than the sun you see, so there is always a bright side and a dark side
  return { ...L, stars: mix(a.stars, b.stars, t) * (1 - grey), night, dark, clear: 1 - grey, disc: night > .5 ? toward(14, 8 + 22 * (1 - smooth(-16, -7, el))) : toward(az, el), key: night > .5 ? toward(52, 36) : toward(az + side, clamp(el, 27, 58)), shadow: (1 - grey) * (night > .5 ? .55 * (1 - smooth(-13, -9, el)) : smooth(-3, 3, el)) };
}

// Weather: cover = how much cloud, rain and snow = how hard it falls. wet and white are what it leaves on the ground, and change more slowly.
export const WEATHERS = { clear: { name: 'Clear', cover: .12, rain: 0, snow: 0 }, cloudy: { name: 'Some cloud', cover: .5, rain: 0, snow: 0 }, overcast: { name: 'Overcast', cover: .92, rain: 0, snow: 0 }, drizzle: { name: 'Drizzle', cover: .85, rain: .35, snow: 0 }, rain: { name: 'Rain', cover: 1, rain: 1, snow: 0 }, snow: { name: 'Snow', cover: .9, rain: 0, snow: 1 } };
const NEXT = { clear: { cloudy: 1 }, cloudy: { clear: 3, overcast: 2, drizzle: 1 }, overcast: { cloudy: 3, drizzle: 2, rain: 2 }, drizzle: { cloudy: 2, overcast: 1, rain: 1 }, rain: { drizzle: 2, overcast: 1 }, snow: { overcast: 2, cloudy: 2 } }, START = { clear: 7, cloudy: 6, overcast: 3, drizzle: 2, rain: 2 };
const pick = (odds, random) => { let r = random() * Object.values(odds).reduce((a, b) => a + b, 0); for (const [k, n] of Object.entries(odds)) if ((r -= n) < 0) return k; return Object.keys(odds)[0]; };
const cold = (kind, snowy, random) => (snowy > 0 && (kind === 'rain' || kind === 'drizzle') && random() < snowy ? 'snow' : kind); // snowy = how often rain is snow in this place at this time of year (climate.js)
const lasts = (random) => 240 + random() * 420; // seconds
export function newWeather(snowy = 0, random = Math.random) { const kind = cold(pick(START, random), snowy, random), w = { kind, left: lasts(random) }; return settle(w); }
export function settle(w) { const { cover, rain, snow } = WEATHERS[w.kind]; return Object.assign(w, { cover, rain, snow, wet: rain ? 1 : 0, white: snow }); } // as if it had been like this for a while
export function stepWeather(w, dt, snowy = 0, random = Math.random) {
  if (w.kind === 'snow' && !snowy) w.kind = 'drizzle'; else if (snowy > .95 && (w.kind === 'rain' || w.kind === 'drizzle')) w.kind = 'snow'; // riding down into milder air, or up into the cold
  w.left -= dt; if (w.left <= 0) { w.kind = cold(pick(NEXT[w.kind], random), snowy, random); w.left = lasts(random); }
  const go = WEATHERS[w.kind], to = (k, v, up, down = up) => { w[k] += clamp(v - w[k], -dt / down, dt / up); };
  to('cover', go.cover, 80); if (go.rain + go.snow === 0 || w.cover > .7) { to('rain', go.rain, 60); to('snow', go.snow, 60); } // clouds arrive before rain
  to('wet', w.rain > .05 ? 1 : 0, 90, 420); to('white', w.snow > .05 ? 1 : 0, 240, 600); return w;
}
