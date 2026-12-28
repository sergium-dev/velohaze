// The kinds of trainer people ride: what to call a change of resistance, and how to feel the effort where there is no number to read. Pure functions, no browser needed.
import { TORQUE, clamp, torqueAt } from './world.js';
const levels = (up, bit) => `${up ? 'raise' : 'lower'} the resistance${bit ? ' a little' : ''}`, gears = { numbered: false, geared: true, call: 'Shift gears', turn: (up) => (up ? 'Harder gear' : 'Easier gear'), nudge: (up, bit) => `shift to ${bit ? 'a slightly' : up ? 'a' : 'an'} ${up ? 'harder' : 'easier'} gear`, buttons: ['Easier gear', 'Harder gear'] };
// numbered: it has levels you can read. turn: the banner. nudge: the same as part of a sentence. buttons: for riding without a bike, or telling the app your level
export const TRAINERS = {
  knob: { name: 'Bike with a numbered knob', numbered: true, call: 'Turn your resistance knob', turn: (up, to) => `Turn ${up ? 'up' : 'down'} to ${to}`, nudge: (up, bit) => `turn the knob ${up ? 'up' : 'down'}${bit ? ' a little' : ''}`, buttons: ['Knob −', 'Knob +'],
    about: 'Gym and home bikes with numbers on the knob. If the bike sends its level, Velohaze reads it. If not, you keep it up to date with − and + while riding.' },
  levels: { name: 'Bike with buttons or a lever', numbered: true, call: 'Change your resistance', turn: (up, to) => `Go ${up ? 'up' : 'down'} to ${to}`, nudge: levels, buttons: ['Level −', 'Level +'],
    about: 'Bikes with levels you set by button, lever or screen. If the bike sends its level, Velohaze reads it. If not, you keep it up to date with − and + while riding.' },
  plain: { name: 'Bike with no numbers', numbered: false, call: 'Change your resistance', turn: (up) => (up ? 'More resistance' : 'Less resistance'), nudge: levels, buttons: ['Less', 'More'],
    about: 'Spin bikes and others with a knob or lever and nothing to read. Velohaze feels how hard you push from your power and pedalling speed, so the bike or its pedals should send power.' },
  gears: { ...gears, name: 'My own bike on a trainer', about: 'Any turbo trainer or rollers: you shift gears to match the land. Power comes from the trainer or a power meter. With only a speed sensor on the back wheel, it is a rough guess.' },
  smart: { ...gears, name: 'Smart trainer', about: 'You shift gears to match the land, as on the road. Velohaze reads the trainer\'s power, but doesn\'t change its resistance.' },
};
// Without numbers, 1 to 11 stand for how hard each push on the pedals is, as on the bike this was first made for. low: what a descent asks for
export const HILLS = { gentle: { name: 'Gentle', flat: 3, climb: 5, low: 2 }, medium: { name: 'Medium', flat: 4, climb: 6, low: 3 }, hard: { name: 'Hard', flat: 5, climb: 8, low: 3 } };

export const newFeel = () => ({ push: 0, idle: 0, level: null });
const place = (nm) => { let i = 0; while (i < 10 && nm >= TORQUE[i + 1]) i++; return clamp(i + Math.log(Math.max(nm, 0.1) / TORQUE[i]) / Math.log(TORQUE[i + 1] / TORQUE[i]), 1, 11); };
export function feelEffort(f, { power, cadence }, low, dt) { // the level the legs feel. It holds on to its answer until the push is clearly different, so it doesn't flicker
  const rpm = cadence < 5 && power > 30 ? 80 : cadence; // some power meters don't send how fast you pedal
  if (rpm < 20 || power < 5) { f.idle += dt; if (f.level !== null && f.idle > 1.5) { f.level = low; f.push = 0; } return f.level; } // coasting is as light as it gets
  const push = power / (rpm * 2 * Math.PI / 60); f.push = f.push && f.idle < 1.5 ? f.push + (push - f.push) * Math.min(1, dt / 1.5) : push; f.idle = 0;
  const at = place(f.push); if (f.level === null || Math.abs(at - f.level) > 0.62) f.level = Math.round(at); return f.level;
}
// For bikes and sensors that never send power. A back wheel on a fluid trainer needs about this much (Kurt Kinetic's published curve)
export const wheelPower = (v) => { const mph = Math.max(0, v) * 2.23694; return Math.round(5.24482 * mph + 0.01968 * mph ** 3); };
export const pedalPower = (level, max, cadence) => Math.round(torqueAt(level, max) * cadence * 2 * Math.PI / 60);
