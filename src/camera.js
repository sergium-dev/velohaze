// The camera, and how the rider stands up on the pedals. Pure functions: main.js feeds in the ride, render.js reads the pose.
import { STEP, clamp, smooth } from './world.js';
export const STILL = { x: 0, y: 0, back: 0, roll: 0, wide: 0, stand: 0, rock: 0 }; // metres to the right and up, metres further behind, radians, degrees of extra view; how far out of the saddle (0 to 1), and the bike's lean in radians
export const ownPace = ({ ftp, mass }) => ftp || mass * 2.5; // the watts this rider could hold for an hour, or a fair guess. A sprint is a sprint for everyone
export const newCamera = () => ({ felt: 0, now: 0, usual: 0, sprint: 0, climb: 0, surge: 0 });
// sprint: 0 up to a hard steady effort, 1 at about twice what you could hold for an hour. climb: 0 up to 6%, 1 from 14%, while pedalling. surge: harder than the last few seconds
export function stepCamera(c, { watts, pace, grade, cadence }, dt) {
  const p = Math.max(0, watts) / pace, ease = (t) => 1 - Math.exp(-dt / t); c.felt += (p - c.felt) * ease(0.45); c.now += (c.felt - c.now) * ease(0.45); c.usual += (p - c.usual) * ease(6); // bikes send power about once a second, so it is smoothed twice: no sudden starts
  c.sprint = smooth(1.2, 2.2, c.now); c.climb += ((cadence > 15 ? smooth(6, 14, grade) : 0) - c.climb) * ease(1); c.surge = clamp((c.now - c.usual) / 0.9, 0, 1); return c;
}
export function poseOf({ sprint, climb, surge }, { crank, first }) { // on the flat, nothing moves unless you sprint
  const stand = Math.max(sprint, climb); if (stand < 0.01) return STILL;
  const over = -Math.cos(crank - 0.4), dip = Math.sin(crank * 2); // the bike leans away from the foot that pushes, once a turn. Up and down comes twice
  if (first) return { x: -over * 0.014 * stand, y: 0.05 * stand + dip * 0.005 * stand, back: -0.05 * stand, roll: over * 0.004 * stand, wide: 4 * sprint, stand, rock: over * 0.1 * stand };
  return { x: over * 0.015 * stand, y: dip * 0.006 * stand - 0.12 * sprint, back: (0.7 * surge - 0.4) * sprint, roll: over * 0.003 * stand, wide: 4 * sprint, stand, rock: over * 0.13 * stand };
}
// The gradient the land is drawn with, in %. On a screen even a true 30% hardly looks steep, so steep roads are drawn steeper than they are and gentle ones almost as they are. Only the picture uses this: speed, power and metres climbed don't
export const drawnGrade = (g) => g * (1.15 + 0.65 * smooth(3, 22, Math.abs(g)));
export function drawnRoute(route) { const { n, G, Y } = route, g = G.map(drawnGrade), y = new Float64Array(n); y[0] = Y[0]; for (let i = 1; i < n; i++) y[i] = y[i - 1] + (g[i] + g[i - 1]) / 200 * STEP; return { ...route, G: g, Y: y }; }
// How much of a slope to show. Tilting the camera with the road makes every hill look flat, so it stays level, and makes ordinary hills look a little steeper than they are. On the steepest roads it follows some of the way, to keep the rider, or the handlebar, in the picture
export const shownSlope = (angle, first) => (first && angle < 0 ? angle / (1 - angle / 0.2) : 1.6 * angle / (1 + Math.abs(angle) / 0.3));
