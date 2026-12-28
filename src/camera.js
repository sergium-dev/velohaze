// How the camera moves with your effort. Pure functions: main.js feeds in the ride, render.js reads the pose.
import { clamp } from './world.js';
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, wave = (t, a, b, c) => (Math.sin(t * a) + Math.sin(t * b + c)) / 2;
export const STILL = { x: 0, y: 0, back: 0, roll: 0, wide: 0 }; // metres to the right and up, metres further behind, radians, and degrees of extra view
export const ownPace = ({ ftp, mass }) => ftp || mass * 2.5; // the watts this rider could hold for an hour, or a fair guess. A sprint is a sprint for everyone
export const newCamera = () => ({ felt: 0, now: 0, usual: 0, push: 0, sprint: 0, surge: 0 });
// push: 0 at an easy pace, 1 above what you could hold for an hour. sprint: 1 at about twice that. surge: harder (or softer, below 0) than the last few seconds
export function stepCamera(c, watts, pace, dt) {
  const p = Math.max(0, watts) / pace; const k = 1 - Math.exp(-dt / 0.45); c.felt += (p - c.felt) * k; c.now += (c.felt - c.now) * k; c.usual += (p - c.usual) * (1 - Math.exp(-dt / 6)); // bikes send power about once a second, so it is smoothed twice: no sudden starts
  c.push = smooth(0.55, 1.2, c.now); c.sprint = smooth(1.2, 2.2, c.now); c.surge = clamp((c.now - c.usual) / 0.9, -0.35, 1); return c;
}
export function poseOf({ push, sprint, surge }, { crank, time, v, first }) {
  const roll = smooth(0.5, 4, v), side = Math.sin(crank) * roll, dip = Math.sin(crank * 2) * roll; // once per turn of the pedals from side to side, twice up and down
  const x = wave(time, 0.43, 0.71, 1) * roll, y = wave(time, 0.57, 0.93, 2) * roll; // a slow drift, as if someone were holding it
  if (first) return { x: x * 0.012 + side * (0.008 + 0.012 * push + 0.03 * sprint), y: y * 0.006 + dip * (0.004 + 0.005 * push + 0.013 * sprint) - 0.03 * push - 0.04 * sprint, back: -0.03 * push - 0.03 * sprint + 0.05 * surge, roll: side * (0.002 + 0.005 * push + 0.016 * sprint), wide: 2 * push + 5 * sprint }; // your head goes down and rocks
  return { x: x * 0.07 + side * (0.012 * push + 0.05 * sprint), y: y * 0.04 + dip * (0.005 * push + 0.02 * sprint) - 0.18 * push - 0.22 * sprint, back: 1.1 * surge - 0.4 * push - 0.65 * sprint, roll: side * (0.003 * push + 0.013 * sprint), wide: 2 * push + 6 * sprint }; // it drops in low and close behind you, near enough that you stay about the same size in the wider view, and a jump leaves it behind for a moment
}
