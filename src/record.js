// Records one reading a second while the rider is moving, and hands new readings to `persist` every few seconds.
// A reading: [time (unix s), distance m, speed m/s, watts, rpm, knob level, wanted level, haze clear 0-1, height m, slope %, x m, z m, gravel 0/1, starts a new stretch 0/1]
// Rides with a heart rate or pedal balance have three more: [..., heart rate bpm, left leg's share %, ms between beats]. Each can be null, and older rides don't have them.
export const T = 0, DIST = 1, SPEED = 2, POWER = 3, CAD = 4, LEVEL = 5, TARGET = 6, CLEAR = 7, HEIGHT = 8, SLOPE = 9, EAST = 10, SOUTH = 11, GRAVEL = 12, START = 13, HR = 14, BAL = 15, RR = 16;
const SAVE_EVERY = 5, SHORTEST = 5; // seconds between saves; readings needed before a ride is worth keeping

export function createRecorder(read, persist, now = Date.now) {
  const samples = []; let clock = 0, on = false, dirty = 0, since = 0, saving = Promise.resolve(), busy = false, waiting = null;
  const row = (sec, start, was) => { const r = read(), s = [sec, ...r.slice(0, START - 1), start, ...r.slice(START - 1)]; if (was?.[RR]) { while (s.length < RR) s.push(null); s[RR] = [...was[RR], ...(s[RR] || [])]; } return s; };
  const write = () => {
    const from = dirty; dirty = samples.length - 1; busy = true; // the last reading may still change, so it is written again next time
    return (saving = persist(from).then(() => { rec.error = null; }, (e) => { rec.error = e; dirty = Math.min(dirty, from); }).then(() => { busy = false; }));
  };
  const rec = {
    samples, error: null, get worthKeeping() { return samples.length >= SHORTEST; },
    tick(dt, moving) {
      if (!moving) { rec.stop(); return; }
      const fresh = !on; if (fresh) { on = true; rec.newStretch = 1; clock = Math.max(clock, now()); } else clock += dt * 1000;
      const sec = Math.floor(clock / 1000), last = samples[samples.length - 1];
      if (!last || sec > last[T]) { samples.push(row(sec, rec.newStretch)); rec.newStretch = 0; }
      since += dt; if (since >= SAVE_EVERY) rec.save();
    },
    stop() { // paused, stood still, or finished: bring the last reading up to date so totals agree
      if (!on) return; on = false; const i = samples.length - 1, last = samples[i];
      if (last) samples[i] = row(last[T], last[START], last); rec.save();
    },
    save() { // one at a time: while one is being written, later ones wait together as a single save
      since = 0; if (!rec.worthKeeping) return saving;
      return busy ? (waiting ||= saving.then(() => { waiting = null; return write(); })) : write();
    },
    newStretch: 0,
  };
  return rec;
}
