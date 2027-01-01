// Who is riding: fair starting guesses for people who don't know their FTP or highest heart rate. Pure functions, no browser needed.
import { clamp } from './world.js';
// Watts per kilo someone might hold for an hour: [women, men]. Rough, on the low side, after the usual power tables. Too easy is a better first ride than too hard
export const LEVELS = { new: { name: 'New to cycling', hold: [1.4, 1.7] }, some: { name: 'I ride now and then', hold: [1.8, 2.2] }, regular: { name: 'I ride every week', hold: [2.3, 2.8] }, trained: { name: 'I train or race', hold: [2.9, 3.5] } };
const between = ([w, m], sex) => (sex === 'f' ? w : sex === 'm' ? m : (w + m) / 2);
export const startFtp = ({ level, sex, mass }) => (level || sex ? clamp(Math.round(between((LEVELS[level] || LEVELS.new).hold, sex) * mass / 5) * 5, 50, 400) : null); // null: nothing to go on
export const TOP_HEART = 183; // for a rider who tells us nothing: the usual highest heart rate at 35
export const topHeart = ({ age, sex }) => (age ? Math.round(sex === 'f' ? 206 - 0.88 * age : 208 - 0.7 * age) : null); // Gulati 2010 for women, Tanaka 2001
