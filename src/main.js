import { ROUTES, makeRoute, makeCues, cueIndex, roadAt, stepSpeed, stepFlow, newFlow, clamp, GRACE } from './world.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { simulatedBike, bluetoothBike, heartRateMonitor, heartOf, balanceOf, takeBeats } from './bike.js';
import { WATCHES } from './watches.js';
import { heartZone, summary, mainZone } from './metrics.js';
import { createRecorder } from './record.js';
import { saveRide, saveRoute, listRoutes, deleteRoute, saveWorkout, listWorkouts, deleteWorkout } from './store.js';
import { createHistory } from './history.js';
import { FORMATS, fileName, slug } from './files.js';
import { importGpx, trackRoute, decode } from './gpx.js';
import { readPlan } from './plans.js';
import { BUILT_IN, NO_FTP, guiding, lengthOf, newRun, now as nowOn, outcome, placed, ride, seek, skip, spent, worked } from './workout.js';
import { blocks, freshGuide, minutes, preview, showGuide, stepList, stepResults } from './coach.js';
import { newLab, riderTurns, createLab } from './lab.js';
import { season, sunAt, hoursOf, lightFor, newWeather, settle, stepWeather, WEATHERS } from './sky.js';
import { getPlace, setPlace, addRide, nowhere } from './place.js';
const $ = (id) => document.getElementById(id);
const SOUNDS = { lofi: 'Lo-fi music', ambient: 'Ambient music', synthwave: 'Synthwave music', nature: 'Nature and bike only', off: 'Off' }, SHORT = { lofi: 'Lo-fi', ambient: 'Ambient', synthwave: 'Synthwave', nature: 'Nature', off: 'Off' };
const opts = new URLSearchParams(location.search); // for testing: ?test&ride=stage&at=40000&auto&flow=1

let saved = {}; try { saved = JSON.parse(localStorage.velohaze || '{}'); } catch {}
const save = () => { try { localStorage.velohaze = JSON.stringify({ route: route.kind, sound: $('sound').value, flat: $('flat').value, climb: $('climb').value, mass: $('mass').value, watch: $('watch').value, maxHr: $('maxHr').value, ftp: $('ftp').value, workout: $('plan').value, first }); } catch {} };
function addRow(k, r) {
  const l = document.createElement('label'); l.className = 'route'; l.innerHTML = '<input type="radio" name="route"><b></b><span></span><small></small>';
  l.children[0].value = k; l.children[1].textContent = r.name; l.children[2].textContent = r.km + ' km'; l.children[3].textContent = r.about; $('routes').append(l);
}
for (const [k, r] of Object.entries(ROUTES)) addRow(k, r);
for (const [id, names] of [['sound', SOUNDS], ['sound2', SHORT]]) for (const [k, v] of Object.entries(names)) $(id).append(new Option(v, k));
$('watch').append(...WATCHES.map((w) => new Option(w.name, w.id)));
for (const k of ['flat', 'climb', 'mass', 'maxHr', 'ftp', 'watch']) if (saved[k]) $(k).value = saved[k];
$('sound').value = SOUNDS[saved.sound] ? saved.sound : 'lofi';

let first = opts.has('first') || !!saved.first; // riding in first person
const shape = document.createElement('canvas');
let view, audio = null, bike = null, route, cues, st, running = false, riding = false, last = 0, lock = null, cued = -1, uiAt = 0, frames = 0, rec = null, info = null, testing = false, trend = 0, weather = null, year = null, yearAt = 0, monitor = null, warned = null, run = null, stripOf = null, pipped = 0; /* run: the workout being ridden, or null */
const lab = newLab(), speedo = { at: 0, n: 0, cost: 0, fps: 0, each: 0 }; // a test ride: extra controls, and nothing about it is saved
try { view = createRenderer($('view')); } catch (e) { $('msg').textContent = e.message; $('connect').disabled = $('connectAll').disabled = $('simulate').disabled = $('test').disabled = true; throw e; }

const number = (id, lo, hi, or) => { const v = Number($(id).value); return $(id).value !== '' && Number.isFinite(v) ? clamp(v, lo, hi) : or; };
const knobs = () => { const flat = number('flat', 1, 20, 4); return { flat, climb: Math.max(flat + 1, number('climb', 2, 24, 8)) }; };
const sumUp = () => {
  const { flat, climb } = knobs(), wrong = $('climb').value !== '' && Number($('climb').value) <= flat; $('knobSum').textContent = `Level ${flat} on the flat, ${climb} on a climb. You weigh ${number('mass', 30, 200, 75)} kg.`;
  $('climb').setAttribute('aria-invalid', String(wrong)); const say = wrong ? `The climb level has to be higher than ${flat}, so rides will use ${climb}.` : ''; if ($('knobMsg').textContent !== say) $('knobMsg').textContent = say;
};
const body = () => ({ maxHr: number('maxHr', 120, 220, null), ftp: number('ftp', 50, 500, null) });
const zonesUp = () => { const { maxHr, ftp } = body(); $('zoneSum').textContent = [maxHr && `Highest heart rate ${maxHr}`, ftp && `FTP ${ftp} W`].filter(Boolean).join(', ') || 'Not set'; };
zonesUp(); $('zoneSet').oninput = () => { zonesUp(); save(); showPlan(); };
sumUp(); $('knobSet').oninput = sumUp; $('knobSet').open = !saved.flat; // folded away once you have ridden
let places; try { places = localStorage; } catch { places = { getItem: () => null, setItem() { throw new Error('blocked'); } }; }
const keeps = () => !testing && !opts.has('at');
const known = (kind) => (!keeps() ? null : getPlace(places, kind, ROUTES[kind].km * 1000)); // test rides and ?at= leave saved places alone
const placeOn = (kind) => ($('again').checked ? null : known(kind));
const km = (m) => (Math.floor(m / 100) / 10).toFixed(1); // rounded down, so it never says a stage is finished early
function showPlaces() { // the menu: how far along each route, and where to start on the chosen one
  for (const i of document.querySelectorAll('[name=route]')) { const p = known(i.value); i.parentNode.children[3].textContent = p ? `${km(p.s)} km done in ${p.rides} ride${p.rides > 1 ? 's' : ''}` : ROUTES[i.value].about; }
  const p = known(pickRoute()); $('where').hidden = !p; if (p) $('goOnText').textContent = `Continue from ${km(p.s)} km`;
  $('forget').hidden = !ROUTES[pickRoute()].track; $('forget').textContent = 'Remove this route';
}
const build = (kind) => (ROUTES[kind].track ? trackRoute(kind, ROUTES[kind].track, ROUTES[kind].seed) : makeRoute(kind));
const far = (m) => String(+(m / 1000).toFixed(1));
function reset(kind) {
  route = !route || route.kind !== kind ? build(kind) : route; view.setRoute(route);
  cues = makeCues(route, { ...knobs(), max: bike ? bike.max : 11 });
  const from = placeOn(kind);
  st = { s: opts.has('at') ? clamp(Number(opts.get('at')) || 0, 0, route.length - 50) : from ? from.s : 0, before: from || nowhere(), v: 0, u: 1.1, lean: 0, crank: 0, time: 0, light: null, weather: null, flow: 0.15, cues, cueI: 0, f: newFlow(), ride: 0, joules: 0, up: 0, down: 0, start: 0, power: 0, shift: { x: 0, y: 0, z: 0 } };
  weather = null; skies(0); st.start = st.s; st.cueI = cueIndex(cues, st.s); st.f.cue = st.cueI; cued = -1; if (opts.has('flow')) st.f.flow = Number(opts.get('flow')); drawProfile();
}
const pickRoute = () => document.querySelector('[name=route]:checked').value;
const begins = ROUTES[opts.get('ride')] ? opts.get('ride') : ROUTES[saved.route] ? saved.route : 'first'; document.querySelector(`[value=${begins}]`).checked = true; reset(begins);
showPlaces(); $('routes').onchange = () => { $('goOn').checked = true; showPlaces(); reset(pickRoute()); listPlans(true); }; $('where').onchange = () => reset(pickRoute());

// Workouts: ready-made ones, files the rider has added, and one written into the chosen route's GPX file
let mine = []; const planOf = (id) => (id === 'route' ? ROUTES[route.kind].workout : [...BUILT_IN, ...mine].find((w) => w.id === id)) || null;
function listPlans(moved, want = $('plan').value) { // moved: the route has changed, so its own workout is offered
  const own = ROUTES[route.kind].workout, group = (label, all) => { const g = document.createElement('optgroup'); g.label = label; g.append(...all.map((w) => new Option(w.name, w.id))); return g; };
  $('plan').replaceChildren(new Option('None, just ride', ''), ...(own ? [group('Written into this route', [own])] : []), group('Ready-made', BUILT_IN), ...(mine.length ? [group('Added by you', mine)] : []));
  $('plan').value = moved && own ? 'route' : planOf(want) ? want : ''; showPlan();
}
function showPlan() {
  const w = planOf($('plan').value), { ftp } = body(); $('planBox').hidden = !w; $('dropPlan').hidden = !mine.includes(w); $('dropPlan').textContent = 'Remove this workout'; if (!w) return;
  const many = `${w.steps.length} step${w.steps.length > 1 ? 's' : ''}`, along = placed(w); $('planAbout').textContent = `${along ? `${many} along the route.` : `${minutes(lengthOf(w))}, ${many}.`} ${w.about}${!along && route.length / 6.5 < lengthOf(w) ? ' This route is shorter than the workout, so the road will start again at the end.' : ''}`;
  $('planFtp').hidden = !w.steps.some((s) => s.power?.unit === 'ftp'); $('planFtp').firstChild.textContent = ftp ? `Targets are set from your FTP of ${ftp} W.` : `Targets assume an FTP of ${NO_FTP} W, because yours isn't set.`; $('setFtp').textContent = ftp ? 'Change it' : 'Set your FTP';
  $('planSteps').replaceChildren(...stepList(w, ftp || NO_FTP)); preview($('planView'), w, ftp || NO_FTP, route.length);
}
$('plan').onchange = () => { $('planMsg').textContent = ''; showPlan(); save(); };
$('setFtp').onclick = () => { $('zoneSet').open = true; $('ftp').focus(); $('ftp').scrollIntoView({ block: 'center' }); };
$('addPlan').onclick = () => $('planFile').click(); $('planFile').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await addFiles(fs); };
$('dropPlan').onblur = () => { $('dropPlan').textContent = 'Remove this workout'; };
$('dropPlan').onclick = async () => { const w = planOf($('plan').value), b = $('dropPlan'); if (b.textContent === 'Remove this workout') { b.textContent = 'Remove it for good?'; return; } try { await deleteWorkout(w.id); mine = mine.filter((x) => x !== w); listPlans(false, ''); save(); $('planMsg').textContent = `${w.name} removed. Rides you did with it are kept.`; $('plan').focus(); } catch (e) { $('planMsg').textContent = `Couldn't remove the workout: ${e.message}`; } };
async function addPlan(text, name) { const w = readPlan(text, name), had = mine.find((x) => x.id === w.id); if (!had) mine.push(w); listPlans(false, w.id); save(); if (had) return `${w.name} is already in your list.`; try { await saveWorkout({ ...w, added: Date.now() }); } catch (e) { return `${w.name} couldn't be saved, so it will be gone after a reload: ${e.message}`; } return `${w.name} added.`; }
listPlans(false, opts.get('workout') ?? saved.workout ?? '');
listWorkouts().then((all) => { mine = [...all, ...mine.filter((w) => !all.some((x) => x.id === w.id))]; if (!riding) listPlans(false, $('plan').value || (saved.workout ?? '')); }, (e) => { $('planMsg').textContent = `Your added workouts can't be opened: ${e.message}`; });

// Routes made from GPX files. They stay in this browser and are never uploaded anywhere.
function listRoute(r) { // r = what importGpx gives
  if (ROUTES[r.id]) { if (r.workout) ROUTES[r.id].workout = r.workout; return; } const m = Math.round(r.climb);
  ROUTES[r.id] = { name: r.name, km: r.track.length / 1000, about: `${m.toLocaleString('en')} m of climbing, from a GPX file`, seed: r.seed, track: r.track, workout: r.workout }; addRow(r.id, { ...ROUTES[r.id], km: far(r.track.length) });
}
function choose(kind) { document.querySelector(`[value="${kind}"]`).checked = true; $('goOn').checked = true; showPlaces(); reset(kind); listPlans(true); }
async function addFiles(files) {
  if (riding) return; const said = [], plans = []; $('gpxMsg').textContent = 'Reading…'; $('planMsg').textContent = ''; await new Promise((r) => setTimeout(r, 30));
  for (const f of files) if (/\.fit$/i.test(f.name)) plans.push(`${f.name}: FIT files can't be read. Export the workout as .zwo, .erg or .mrc instead.`); else if (/\.(zwo|erg|mrc)$/i.test(f.name)) try { plans.push(await addPlan(decode(await f.arrayBuffer()), f.name)); } catch (e) { plans.push(`${f.name}: ${e.message}`); } else try {
    const r = importGpx(await f.arrayBuffer(), f.name), had = !!ROUTES[r.id]; listRoute(r); if (!riding) choose(r.id);
    let note = had ? 'is already in your list.' : `added: ${far(r.track.length)} km, ${Math.round(r.climb).toLocaleString('en')} m of climbing.`;
    if (r.track.flat) note += ' The file has no heights, so the ride is flat.'; if (r.track.skipped) note += ` Skipped ${r.track.skipped} gap${r.track.skipped > 1 ? 's' : ''} in the recording.`;
    if (r.workout) note += ` It has a workout in it, with ${r.workout.steps.length} step${r.workout.steps.length > 1 ? 's' : ''}. Look under Workout below.`;
    if (!had || r.workout) try { await saveRoute({ ...r, added: Date.now() }); } catch (e) { note += ` It couldn't be saved, so it will be gone after a reload: ${e.message}`; }
    said.push(`${ROUTES[r.id].name} ${note}`);
  } catch (e) { said.push(`${f.name}: ${e.message}`); }
  $('gpxMsg').textContent = said.join(' '); $('planMsg').textContent = plans.join(' ');
}
$('addGpx').onclick = () => $('gpx').click(); $('gpx').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await addFiles(fs); };
let dropping = 0; // the browser keeps sending dragover while a file is held over the page, so the sign goes away when that stops
addEventListener('dragover', (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (riding) return; $('drop').hidden = false; clearTimeout(dropping); dropping = setTimeout(() => { $('drop').hidden = true; }, 700); });
addEventListener('drop', (e) => { $('drop').hidden = true; if (!e.dataTransfer?.files.length) return; e.preventDefault(); addFiles([...e.dataTransfer.files]); });
$('forget').onblur = () => { $('forget').textContent = 'Remove this route'; };
$('forget').onclick = async () => {
  const kind = pickRoute(), b = $('forget'); if (b.textContent === 'Remove this route') { b.textContent = 'Remove it for good?'; return; }
  try { await deleteRoute(kind); setPlace(places, kind, null); const { name } = ROUTES[kind]; document.querySelector(`[value="${kind}"]`).parentNode.remove(); delete ROUTES[kind]; choose('first'); $('gpxMsg').textContent = `${name} removed. Rides you did on it are kept.`; } catch (e) { $('gpxMsg').textContent = `Couldn't remove the route: ${e.message}`; }
};
listRoutes().then((all) => { const before = pickRoute(); all.forEach(listRoute); const want = opts.get('ride') || saved.route; if (!riding && before === begins && ROUTES[want]?.track) { choose(want); if (saved.workout !== undefined) listPlans(false, saved.workout); } else if (!riding) showPlaces(); }, (e) => { $('gpxMsg').textContent = `Your added routes can't be opened: ${e.message}`; });

// The sun follows this device's clock. The weather starts at random and drifts. A test ride, or ?hour=21&weather=rain, can hold either still.
function heldHour() { if (testing && lab.hour !== null) return lab.hour; const h = opts.has('hour') ? Number(opts.get('hour')) : NaN; return h >= 0 && h <= 24 ? h : null; }
function heldWeather() { return testing && lab.weather ? lab.weather : WEATHERS[opts.get('weather')] ? opts.get('weather') : null; }
function skies(dt) {
  const now = new Date(); if (!year || now - yearAt > 6e5) { year = season(now); yearAt = now; }
  const held = heldWeather(); weather ||= newWeather(year.summer); if (held && weather.kind !== held) settle(Object.assign(weather, { kind: held })); if (!held) stepWeather(weather, dt, year.summer);
  st.hour = heldHour() ?? hoursOf(now); st.weather = weather; st.light = lightFor(sunAt(st.hour, year), weather); st.first = first;
}
function step(dt) {
  st.time += dt; st.level = bike ? bike.level : null; const road = roadAt(route, st.s);
  if (running) {
    if (testing) bike.watts = lab.watts;
    if (bike.simulated && riderTurns(testing ? lab.rider : opts.has('auto') ? 'ready' : 'me', st.f.since)) { if (!guiding(run)) bike.level = cues[st.cueI].level; else { const cad = nowOn(run).target.cad; bike.level = run.want ?? bike.level; bike.wantCadence = cad ? (cad[0] + cad[1]) / 2 : 85; } }
    bike.tick(dt); const surface = cues[st.cueI].surface, y0 = road.y, s0 = st.s, flow0 = st.f.flow;
    st.v = stepSpeed(st.v, bike.power, road.grade, number('mass', 30, 200, 75) + 10, dt, surface);
    st.s = Math.min(route.length, st.s + st.v * dt); st.cueI = cueIndex(cues, st.s);
    const moving = st.v > 0.3 || bike.cadence > 5, rise = roadAt(route, st.s).y - y0; if (moving) { st.ride += dt; st.joules += bike.power * dt; } st.up += Math.max(0, rise); st.down += Math.max(0, -rise);
    if (run && !run.done) coach(dt); const own = guiding(run), turning = own ? { level: run.fits ? 0 : 1 + (run.want !== null && Math.abs((bike.level ?? run.want) - run.want) > 1), target: 0, cue: `step ${run.i}` } : { level: bike.level, target: cues[st.cueI].level, cue: st.cueI }; st.cues = own ? [] : cues; // no gates on the road while the workout sets the knob
    stepFlow(st.f, { ...turning, speed: st.v, pedalling: bike.cadence > 15 }, st.s - s0, dt);
    trend = st.f.flow - flow0; if (testing && lab.haze !== null) st.f.flow = st.flow = lab.haze;
    rec.tick(dt, moving); // standing still pauses the recording
    if (st.s >= route.length && run && !run.done && !placed(run.workout)) { // the road is shorter than the workout: ride it again. The recording carries on from where it was
      const a = roadAt(route, route.length), b = roadAt(route, 0); for (const k of ['x', 'y', 'z']) st.shift[k] += a[k] - b[k]; st.start -= st.s; st.s = 0; st.cueI = 0; toast('End of the road. Starting it again');
    }
    if (st.s >= route.length) { st.over = true; if (keeps()) setPlace(places, route.kind, null); finish(); }
  }
  st.flow += (st.f.flow - st.flow) * Math.min(1, dt * 0.8); st.power += ((bike ? bike.power : 0) - st.power) * Math.min(1, dt * 1.5);
  st.crank = (st.crank + (running ? bike.cadence : 0) * 2 * Math.PI / 60 * dt) % (Math.PI * 200);
  const bend = (roadAt(route, st.s + 12).heading - road.heading) / 12; st.lean += (clamp(Math.atan(bend * st.v * st.v / 9.81), -0.5, 0.5) - st.lean) * Math.min(1, dt * 2.5);
  st.u = 1.1 + Math.sin(st.s * 0.021) * 0.25;
}

function coach(dt) { // moves the workout on. The clock waits whenever you stop pedalling
  const was = nowOn(run)?.target?.mid ?? 0, fresh = ride(run, dt, { s: st.s, power: bike.power, cadence: bike.cadence, level: bike.level, max: bike.max, moving: bike.cadence > 5 || bike.power > 10 }), c = nowOn(run), real = !testing || lab.rate === 1;
  if (run.done) { run.overAt = performance.now(); audio?.chime(true); drawProfile(); } else if (fresh) { pipped = 0; if (run.i || c.step) audio?.chime((c.target?.mid ?? 0) >= was); }
  if (c && real && c.unit === 's' && c.next && c.left <= 3 && Math.ceil(c.left) !== pipped) { pipped = Math.ceil(c.left); audio?.pip(); }
}
const heart = () => (testing && lab.heart !== null ? { bpm: lab.heart, from: null } : heartOf(monitor, bike)); // { bpm, from } or null
// The heart rate monitor. It stays connected between rides, and its box moves between the menu and the pause screen.
let heartSays = '';
function heartBox() {
  if (!navigator.bluetooth) return; $('heart').hidden = false; const h = heartOf(monitor, null), m = monitor;
  const say = heartSays || (!m ? 'Optional: a chest strap, armband or watch' : m.lost ? `Couldn't find ${m.name}` : !m.connected ? `Lost ${m.name}. Reconnecting…` : `${m.name}: ${h ? `${h.bpm} bpm` : 'waiting for a beat'}${m.battery === null ? '' : `, battery ${m.battery}%`}`);
  if ($('heartState').textContent !== say) $('heartState').textContent = say; const go = !m ? 'Connect' : m.lost ? 'Reconnect' : 'Disconnect'; if ($('heartGo').textContent !== go) $('heartGo').textContent = go;
}
async function pair(all) {
  const bs = [$('heartGo'), $('heartAll')]; for (const b of bs) b.disabled = true; heartSays = 'Choose your monitor. Wear it so it wakes up.'; heartBox();
  try { monitor = await heartRateMonitor(all, () => heartBox(), (name) => { heartSays = `Connecting to ${name}. If your watch asks, accept it there.`; heartBox(); }); heartSays = ''; $('watchHelp').open = false; $('heartAll').hidden = true; }
  catch (e) { heartSays = e.name === 'NotFoundError' ? 'No monitor chosen.' : e.notSharing ? e.message : `Couldn't connect: ${e.message}`; if (e.notSharing || e.name === 'NotFoundError') $('watchHelp').open = true; $('heartAll').hidden = false; }
  for (const b of bs) b.disabled = false; heartBox();
}
$('heartGo').onclick = async () => { heartSays = ''; const m = monitor; if (!m) return pair(false); if (!m.lost) { m.stop(); monitor = null; heartBox(); return; } $('heartGo').disabled = true; m.lost = false; await m.reconnect(); $('heartGo').disabled = false; heartBox(); };
$('heartAll').onclick = () => pair(true); heartBox();
if (!$('watch').value) $('watch').value = WATCHES[0].id; /* a make that is no longer listed */
const steps = () => $('watchSteps').replaceChildren(...WATCHES.find((w) => w.id === $('watch').value).steps.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
$('watch').onchange = () => { steps(); save(); }; steps();
function hudHeart() {
  const h = heart(), m = monitor, shown = !!(h || m || bike.heartAt > 0), low = [m, bike].find((x) => x?.connected && x.battery !== null && x.battery < 20), z = heartZone(h?.bpm, body().maxHr), bal = balanceOf(bike);
  $('heartRow').hidden = !shown; $('hud').classList.toggle('heart', shown); put('bpm', h ? String(h.bpm) : '–');
  $('zone').hidden = !z; put('zone', `Z${z}`); $('zone').className = `tag${z >= 4 ? ' hard' : ''}`;
  const note = m && !m.connected ? (m.lost ? 'lost' : 'reconnecting') : low && low === m ? `${m.battery}% left` : ''; $('heartNote').hidden = !note; put('heartNote', note); $('heartNote').title = low === m && note ? 'Heart rate monitor battery' : '';
  $('bal').hidden = bal === null; if (bal !== null) put('bal', `L${Math.round(bal)} R${100 - Math.round(bal)}`);
  if (low && warned !== low) { warned = low; toast(`${low.name}: battery at ${low.battery}%`); }
}

const put = (id, v) => { if ($(id).textContent !== v) $(id).textContent = v; };
const clock = (t) => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(Math.floor(t) % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
function hud() {
  const g = roadAt(route, st.s).grade, now = cues[st.cueI], nx = cues[st.cueI + 1], lv = bike.level, own = guiding(run), want = own ? (run.fits ? lv : run.want) : now.level, live = !!run && (!run.done || performance.now() - run.overAt < 12000);
  put('speed', String(Math.round(st.v * 3.6))); put('power', String(Math.round(st.power))); put('cad', String(Math.round(bike.cadence)));
  put('grade', (Math.abs(g) < 0.05 ? 0 : g).toFixed(1)); put('dist', (st.s / 1000).toFixed(st.s < 1e5 ? 2 : 1)); put('total', `of ${far(route.length)} km`); put('clock', clock(st.ride));
  const n = bike.max, el = $('cells'), gauge = n > 16; // one bar per level, or a single gauge when there are too many levels to count
  if (el.dataset.n !== String(n)) { el.dataset.n = n; el.replaceChildren(...Array.from({ length: gauge ? 2 : n }, (_, i) => { const c = document.createElement('i'); if (!gauge) c.style.height = 30 + 70 * i / (n - 1) + '%'; return c; })); }
  if (gauge) { const [fill, mark] = el.children; fill.className = 'on'; fill.style.width = `${(lv ?? 0) / n * 100}%`; mark.className = 'want'; mark.style.left = `${(want ?? -9) / n * 100}%`; }
  else [...el.children].forEach((c, i) => { c.className = (lv !== null && i < lv ? 'on' : '') + (i + 1 === want ? ' want' : ''); });
  el.className = (gauge ? 'gauge' : '') + (lv === want ? ' ok' : '');
  hudHeart();
  put('knobText', bike.lost ? 'Bike lost. Pause to reconnect' : !bike.connected ? 'Reconnecting…' : lv === null ? 'Tell me your level with − and +' : want === null ? `Level ${lv}` : lv === want ? `Level ${lv}: just right` : `Level ${lv}, ${own ? 'workout' : 'land'} wants ${want}`);
  // what to say at the top: the next change if it is close, otherwise a reminder if the knob is wrong
  const away = nx ? nx.s - st.s : 1e9, soon = nx && nx.s <= route.length && away / Math.max(st.v, 2.5) < 15, c = $('cue'); let to = null, sub = '';
  if (own) { /* the workout says what to do */ } else if (soon && nx.level !== lv) { to = nx.level; sub = `in ${Math.max(5, Math.round(away / 5) * 5)} m` + (nx.surface === 'gravel' ? ', gravel ahead' : ''); }
  else if (!soon && lv !== null && lv !== want && st.f.since > 3) { to = want; sub = 'to match the land'; }
  c.hidden = to === null || !running || live; let say = ''; $('guide').hidden = !live; $('hud').classList.toggle('guided', live);
  if (live) { const heard = showGuide(run, { level: lv, cadence: bike.cadence, land: to === null ? '' : `Turn ${to > (lv ?? want) ? 'up' : 'down'} to ${to} ${sub}`, t: performance.now() }); say = heard; }
  if (!c.hidden) {
    const up = to > (lv ?? want), [line, dist] = c.children, turn = `Turn ${up ? 'up' : 'down'} to ${to}`, by = lv === null ? '' : `(${up ? '+' : '−'}${Math.abs(to - lv)})`; say = turn; c.className = up ? 'up' : 'down';
    if (line.children[0].textContent !== turn) line.children[0].textContent = turn; if (line.children[1].textContent !== by) line.children[1].textContent = by; if (dist.textContent !== sub) dist.textContent = sub;
    if (soon && cued !== st.cueI) { cued = st.cueI; if (audio) audio.chime(up); }
  }
  put('say', say); // screen readers hear each change once, not every 5 m
  const fits = own ? run.fits : lv === want, left = Math.ceil(GRACE - st.f.since), mood = $('mood'), rolling = st.v > 0.8; mood.className = fits || left > 0 ? '' : 'closing'; mood.querySelector('b').style.width = `${Math.round(st.flow * 100)}%`;
  const feel = !rolling ? (bike.cadence > 15 ? 'Too slow to clear' : 'Pedal to lift haze') : fits ? (st.flow > 0.97 ? 'Haze lifted' : 'Haze lifting') : left > 0 ? `${left} s to match` : 'Haze closing in'; if (mood.lastElementChild.textContent !== feel) mood.lastElementChild.textContent = feel;
  $('reconnect').hidden = !bike.lost || !!st.over || $('resume').hidden;
  if (stripOf !== strip()) drawProfile(); const p = $('profile'), k = p.getContext('2d'), x = Math.round((stripOf ? spent(run) / lengthOf(run.workout) : st.s / route.length) * p.width); k.clearRect(0, 0, p.width, p.height); k.drawImage(shape, 0, 0);
  if (x > 0) k.drawImage(shape, 0, p.height, x, p.height, 0, 0, x, p.height); // the part already ridden
  if (!stripOf && nx && nx.s <= route.length) { k.fillStyle = '#fbf1df'; k.fillRect(Math.round(nx.s / route.length * p.width), p.height - 12, 2, 12); } // the next change
  k.fillStyle = '#ffb45c'; k.fillRect(x - 2, 0, 4, p.height);
}
function strip() { return run && !run.done && !placed(run.workout) ? run.workout : null; } // a timed workout shows its blocks in place of the hills
function drawProfile() { // two pictures, one above the other: the road ahead, and the road already ridden
  const p = $('profile'), w = p.width = Math.max(200, Math.round(innerWidth - 56)), h = p.height = 44; shape.width = w; shape.height = h * 2; const c = shape.getContext('2d'); stripOf = strip();
  if (stripOf) { c.fillStyle = 'rgba(31,27,42,.72)'; c.fillRect(0, 0, w, h * 2); blocks(c, w, h, 0, stripOf, run.ftp, 0, ['#7d7587', '#a8682b', '#3f8a7f']); blocks(c, w, h, h, stripOf, run.ftp, 0, ['#d5c9c4', '#ffb45c', '#8fdccd']); return; }
  const n = Math.floor(route.length / 5); let lo = 1e9, hi = -1e9; for (let i = 0; i <= n; i++) { lo = Math.min(lo, route.Y[i]); hi = Math.max(hi, route.Y[i]); }
  const px = (s) => Math.round(s / route.length * w), ends = (i) => Math.min(route.length, cues[i + 1]?.s ?? route.length), gates = cues.filter((q) => q.s > 0 && q.s < route.length);
  if (run && !run.done) { c.fillStyle = 'rgba(255,180,92,.45)'; for (const g of run.workout.steps) for (const top of [0, h]) c.fillRect(px(g.s), top, Math.max(2, px(g.end) - px(g.s)), h); } // where the route's own steps are
  for (const [top, land, gravel] of [[0, 'rgba(31,27,42,.72)', '#c79a63'], [h, 'rgba(122,82,48,.88)', '#e0b27a']]) {
    c.fillStyle = land; for (let x = 0; x < w; x++) { const y = (route.Y[Math.round(x / w * n)] - lo) / Math.max(hi - lo, 30), t = 5 + y * (h - 8); c.fillRect(x, top + h - t, 1, t); }
    c.fillStyle = gravel; cues.forEach((q, i) => { if (q.surface === 'gravel' && q.s < route.length) c.fillRect(px(q.s), top + h - 3, Math.max(2, px(ends(i)) - px(q.s)), 3); });
    if (w / gates.length > 9) { c.fillStyle = 'rgba(251,241,223,.4)'; for (const q of gates) c.fillRect(px(q.s), top + h - 8, 1, 5); } // knob changes, unless there are too many to tell apart
  }
}
const scrub = (e) => { if (testing && e.buttons & 1) { const r = $('profile').getBoundingClientRect(); const x = clamp((e.clientX - r.left) / r.width, 0, 1); if (stripOf) { seek(run, x * lengthOf(run.workout)); hud(); } else jump(x * route.length); } }; // test rides: drag along the hills
$('profile').onpointerdown = (e) => { if (!testing) return; $('profile').setPointerCapture(e.pointerId); scrub(e); }; $('profile').onpointermove = scrub;

function advance(dt) { // one frame of riding. A test ride can run fast or slow, in steps small enough to give the same ride.
  const total = dt * (testing ? lab.rate : 1), n = testing ? Math.ceil(total / 0.05) : 1;
  for (let i = 0; i < n && (!i || running); i++) step(total / n);
  if (audio && running) audio.update(st.flow, bike.cadence, st.v, cues[st.cueI].surface === 'gravel', { rain: st.weather.rain, night: st.light.dark });
}
function jump(s) { // test rides only: move along the route without it counting as riding
  if (!testing || st.over) return; const to = clamp(s, 0, route.length - 1); st.start += to - st.s; st.s = to; st.cueI = cueIndex(cues, to); st.f.cue = st.cueI; st.f.since = 0; cued = -1; hud(); panel.update();
}
const look = () => { const c = cues[st.cueI]; return { route, s: st.s, v: st.v, power: bike ? bike.power : 0, watts: bike ? bike.power : 0, heart: heart()?.bpm ?? 72, grade: roadAt(route, st.s).grade, surface: c.surface, mass: number('mass', 30, 200, 75) + 10, level: bike ? bike.level : 4, want: guiding(run) ? run.want ?? c.level : c.level, haze: st.flow, hour: st.hour, year, weather: st.weather, trend, since: st.f.since, fps: speedo.fps, cost: speedo.each }; };
const panel = createLab($('lab'), lab, { jump, look });
function showLab(on) { $('lab').hidden = !on; $('hud').classList.toggle('panelled', on); $('labToggle').setAttribute('aria-expanded', String(on)); $('labToggle').firstChild.textContent = on ? 'Hide' : 'Test'; }
$('labToggle').onclick = () => showLab($('lab').hidden);

let hush = 0; const toast = (s) => { $('toast').textContent = s; clearTimeout(hush); hush = setTimeout(() => { $('toast').textContent = ''; }, 1800); };
function lookFrom(eyes, tell = true) { first = eyes; $('eyes').setAttribute('aria-pressed', String(first)); $('view').setAttribute('aria-label', `A misty road through hills, ${first ? 'seen through the rider\'s eyes' : 'seen from behind the rider'}`); if (tell) { toast(first ? 'First-person view (V)' : 'Behind the rider (V)'); save(); } }
$('eyes').onclick = () => lookFrom(!first); lookFrom(first, false);
function showKeys(on) { $('keys').hidden = !on; $('help').setAttribute('aria-expanded', String(on)); }
$('help').onclick = () => showKeys($('keys').hidden);
function tick(now) { const dt = (now - last) / 1000; last = now; skies(riding && !running ? 0 : clamp(dt || 0, 0, 5)); if (dt > 0 && dt < 5) advance(dt); else if (dt >= 5 && rec) rec.stop(); } // a longer gap means the computer slept
const calm = matchMedia('(prefers-reduced-motion: reduce)'); let pan = null;
function aside(dt) { // 0 = centred. A panel covers the left on wide windows, so the rider moves to the middle of what is left
  const to = innerWidth > 820 && !($('menu').hidden && $('done').hidden) ? 400 / innerWidth : 0; pan = pan === null || calm.matches ? to : pan + (to - pan) * Math.min(1, dt * 5); return Math.abs(pan) < 1e-3 ? 0 : pan;
}
function frame(now) { requestAnimationFrame(frame); const gap = clamp((now - last) / 1000 || 0, 0, 1); tick(now); st.pan = aside(gap); const t = performance.now(); if ($('history').hidden) view.draw(st); frames++; speedo.n++; speedo.cost += performance.now() - t;
  if (now - speedo.at > 500) { speedo.fps = speedo.n * 1000 / (now - speedo.at); speedo.each = speedo.cost / speedo.n; speedo.at = now; speedo.n = speedo.cost = 0; if (testing) panel.update(); heartBox(); }
  if (riding && now - uiAt > 100) { uiAt = now; hud(); } }
// Keep riding and recording when the window is hidden. Browsers slow a hidden page's own timers to one a minute, but not a worker's.
const hidden = () => { if (document.hidden && riding) { tick(performance.now()); hud(); } };
try { new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 500)'], { type: 'text/javascript' }))).onmessage = hidden; } catch { setInterval(hidden, 500); }
last = performance.now(); requestAnimationFrame((t) => { last = t; frame(t); });
addEventListener('resize', () => { drawProfile(); if (!$('menu').hidden) showPlan(); });

async function awake(on) { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch {} }
document.addEventListener('visibilitychange', () => { if (document.hidden) rec?.save(); else if (running) awake(true); });
addEventListener('pagehide', () => rec?.save());
let loud = SOUNDS[saved.sound] && saved.sound !== 'off' ? saved.sound : 'lofi'; // what unmuting goes back to
function sound(mode) { if (mode !== 'off') loud = mode; $('sound').value = $('sound2').value = mode; $('mute').setAttribute('aria-pressed', String(mode === 'off')); if (audio) audio.setMode(mode); save(); }
const mute = () => { const off = $('sound2').value !== 'off'; sound(off ? 'off' : loud); toast(off ? 'Muted (M)' : `${SOUNDS[loud]} (M)`); };
function begin(b, test = false) {
  bike = b; testing = test; $('labToggle').hidden = !test; $('hud').classList.toggle('test', test); showKeys(false); for (const x of document.querySelectorAll('[data-test]')) x.hidden = !test; showLab(test && innerWidth > 820); reset(pickRoute()); { const w = planOf($('plan').value); run = w ? newRun(w, body().ftp) : null; if (testing && w && innerWidth <= 1240) showLab(false); freshGuide(); pipped = 0; $('guide').hidden = true; $('hud').classList.remove('guided'); for (const x of document.querySelectorAll('[data-guide]')) x.hidden = !w; for (const id of ['easier', 'harder', 'skip']) $(id).disabled = false; if (w) $('skip').hidden = placed(w); drawProfile(); } save(); if (!audio) audio = createAudio(); audio.start(); sound($('sound').value);
  $('menu').hidden = true; showHud(true); $('sim').hidden = b.sendsLevel && !b.simulated; for (const x of document.querySelectorAll('.pace')) x.hidden = !b.simulated;
  record(); riding = running = true; awake(true); hud();
  warned = null; if (!b.simulated) setTimeout(() => { if (bike === b) $('sim').hidden = b.sendsLevel; }, 5000);
}
// one reading, in the order record.js describes
const reading = () => { const r = roadAt(route, st.s), c = cues[st.cueI], n = (x, k) => +x.toFixed(k), h = heart(), bal = balanceOf(bike), rr = h?.from ? takeBeats(h.from) : null, extra = h || bal !== null ? [h ? h.bpm : null, bal === null ? null : n(bal, 1), rr] : []; return [n(st.s - st.start, 2), n(st.v, 3), Math.round(bike.power), n(bike.cadence, 1), bike.level, guiding(run) ? run.want : c.level, n(st.f.flow, 2), n(r.y + st.shift.y, 2), n(r.grade, 2), n(r.x + st.shift.x, 2), n(r.z + st.shift.z, 2), c.surface === 'gravel' ? 1 : 0, ...extra]; };
const bodyTotals = (samples, my, { maxHr, ftp }) => { const { if: hard, tss, ef, ...x } = summary(samples, { time: my.ride, ftp, maxHr }); return { ...x, if: hard, tss, ef, ftp, kcal: Math.round(my.joules / 1000) }; };
function record() {
  const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, base = { id, version: 1, route: route.kind, slug: ROUTES[route.kind].track ? slug(ROUTES[route.kind].name) : route.kind, name: ROUTES[route.kind].name, tz: -new Date().getTimezoneOffset(), bike: bike.name, simulated: !!bike.simulated, from: st.start }, my = st, kind = route.kind;
  const keep = () => { my.placeKept = !keeps() || setPlace(places, kind, my.over ? null : addRide(my.before, my)); };
  const mine = body(), mineRun = run; info = () => ({ ...base, start: rec.samples[0][0], end: rec.samples[rec.samples.length - 1][0], ...(monitor ? { hrDevice: monitor.name } : {}), ...(worked(mineRun) ? { workout: outcome(mineRun) } : {}), totals: { distance: my.s - my.start, time: my.ride, joules: my.joules, up: my.up, down: my.down, matched: my.f.clear, ...bodyTotals(rec.samples, my, mine) } });
  rec = createRecorder(reading, async (from) => { if (testing) return; keep(); return saveRide(info(), rec.samples, from); }); if (!testing) navigator.storage?.persist?.().catch(() => {}); // a test ride is only kept in memory
}
function fillStats(dl, t) { // rows for things that weren't measured are left out
  const share = (z) => { const m = mainZone(z); return m && `Zone ${m.zone} (${Math.round(m.share * 100)}%)`; }, watts = (w) => `${Math.round(w)} W`;
  const w = t.workout, rows = [...(w ? [['Workout', w.name], ['Steps finished', `${w.finished} of ${w.of}`], ['On target', w.share !== null && `${Math.round(w.share * 100)}% of the time`]] : []), ['Distance', (t.distance / 1000).toFixed(2) + ' km'], ['Riding time', clock(t.time)], ['Climbed', Math.round(t.up) + ' m'], ['Average power', watts(t.time ? t.joules / t.time : 0)], ['Normalized power', t.np > 0 && watts(t.np)], ['Intensity / stress', t.tss != null && `${t.if.toFixed(2)} / ${Math.round(t.tss)}`],
    ['Heart rate, avg / max', t.avgHr > 0 && `${Math.round(t.avgHr)} / ${t.maxHr} bpm`], ['Main heart zone', share(t.heartZones)], ['Main power zone', share(t.powerZones)], ['Left / right legs', t.avgBal != null && `${Math.round(t.avgBal)} / ${100 - Math.round(t.avgBal)}%`],
    ['Calories', `${Math.round(t.joules / 1000)} kcal`], [w ? 'Haze lifting' : 'Knob matched the land', (t.distance > 1 ? Math.round(t.matched / t.distance * 100) : 0) + '% of the way']];
  dl.textContent = ''; for (const [k, v] of rows) if (v) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; dl.append(a, b); }
}
let cameFrom = null; // where the keyboard was before pausing
function push(by) { if (!run || run.done) return; run.scale = clamp(Math.round((run.scale + by) * 100) / 100, 0.5, 1.5); toast(`Targets at ${Math.round(run.scale * 100)}%`); }
const onward = () => { if (!run || run.done || placed(run.workout)) return; skip(run); pipped = 0; if (run.done) run.overAt = performance.now(); else toast('Skipped to the next step'); audio?.chime(true); hud(); };
$('easier').onclick = () => push(-0.05); $('harder').onclick = () => push(0.05); $('skip').onclick = onward;
const showHud = (on) => { $('hud').hidden = $('hud').inert = !on; };
function stats(title, over) {
  if ($('done').hidden) cameFrom = document.activeElement; showHud(false); $('bikeMsg').textContent = bike.lost ? `${bike.name} is disconnected. Pedal to wake it, then reconnect.` : ''; $('reconnect').hidden = !bike.lost || over;
  running = false; audio.pause(true); awake(false); $('cue').hidden = true; $('doneTitle').textContent = title; $('resume').hidden = over; $('quit').textContent = over ? 'Back to menu' : testing ? 'End test ride' : 'Stop for today';
  rec.stop(); fillStats($('stats'), { distance: st.s - st.start, time: st.ride, joules: st.joules, up: st.up, matched: st.f.clear, ...bodyTotals(rec.samples, st, body()), workout: worked(run) ? outcome(run) : null });
  const by = over && worked(run) ? stepResults(outcome(run)) : null; $('stepBox').replaceChildren(...(by ? [by] : [])); if (by) by.open = run.workout.steps.length <= 14; const test = run?.workout.id === 'ftp-test' && run.scale > 0 ? run.log[run.workout.steps.findIndex((s) => s.open)] : null, best = test?.secs > 1190 ? Math.round(test.joules / test.secs * 0.95) : 0;
  $('ftpDone').hidden = !over || !(best >= 50 && best <= 500); $('ftpDone').firstChild.textContent = `This test puts your FTP at ${best} W.`; $('keepFtp').hidden = body().ftp === best; $('keepFtp').textContent = 'Use it'; $('keepFtp').onclick = () => { $('ftp').value = best; zonesUp(); save(); showPlan(); $('keepFtp').hidden = true; $('ftpDone').firstChild.textContent = `Your FTP is now ${best} W.`; $('quit').focus(); };
  if (over) $('heartMenu').append($('heart')); else $('heartPause').append($('heart')); heartBox();
  $('files').hidden = true; $('saved').textContent = ''; const r = rec, about = info, my = st, now = r.save(), all = addRide(my.before, my);
  $('whole').hidden = !(my.over && my.before.rides); $('whole').textContent = `Whole route: ${far(route.length)} km in ${all.rides} rides, ${clock(all.time)} of riding, ${Math.round(all.up)} m climbed.`;
  now.then(() => { if (rec !== r || running) return; // the rider has moved on
    $('saved').textContent = testing ? (over && r.worthKeeping ? 'Test rides aren\'t saved, but you can download this one.' : 'Test rides aren\'t saved.') : !r.worthKeeping ? 'Too short to save.' : r.error ? 'This browser couldn\'t save the ride. Download it before you leave this page.' : !my.placeKept ? 'Ride saved, but this browser couldn\'t keep your place on the route.' : my.over || !keeps() ? 'Saved in this browser.' : over ? `Saved. You can continue from ${km(my.s)} km another day.` : 'Saved so far in this browser.';
    $('files').hidden = !over || !r.worthKeeping; if (!$('files').hidden) $('fileButtons').replaceChildren(...fileButtons(async () => ({ ...about(), samples: r.samples }), $('saved'))); });
  $('done').hidden = false; (over ? $('quit') : $('resume')).focus();
}
const finish = () => stats('You made it', true), pause = () => { if (running) stats('Paused', false); }, resume = () => { $('done').hidden = true; showHud(true); hud(); (cameFrom?.isConnected && cameFrom !== document.body ? cameFrom : $('pause')).focus(); /* Safari doesn't focus a clicked button */ running = true; audio.pause(false); awake(true); };

function fileButtons(getRide, say) {
  return Object.entries(FORMATS).map(([kind, f]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = f.name; b.setAttribute('aria-label', `Download ${f.name}`);
    b.onclick = async () => { try { const ride = await getRide(); if (!ride.samples.length) throw new Error('its readings are missing.'); const a = document.createElement('a'), url = URL.createObjectURL(new Blob([f.make(ride)], { type: f.type })); a.href = url; a.download = fileName(ride, kind); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); say.textContent = `Downloaded ${a.download}`; } catch (e) { say.textContent = `Couldn't make the ${f.name} file: ${e.message}`; } };
    return b; });
}
// The history page has its own address, #history, so the browser's Back button closes it
const past = createHistory({ body, setFtp(w) { $('ftp').value = w; zonesUp(); save(); }, stats: fillStats, steps: stepResults, files: fileButtons, name: (r) => `${r.name}, ${(r.totals.distance / 1000).toFixed(1)} km${r.from ? ` from ${km(r.from)} km` : ''}, ${clock(r.totals.time)}${r.simulated ? ', simulated bike' : ''}` });
let cameByButton = false;
function showHistory() {
  const on = location.hash === '#history' && !riding; if (on === !$('history').hidden) return; $('history').hidden = !on; $('menu').hidden = on || riding;
  if (on) { $('history').scrollTop = 0; past.open(); $('histTitle').focus(); } else { past.close(); cameByButton = false; if (!riding) $('toHistory').focus(); }
}
$('toHistory').onclick = () => { cameByButton = true; location.hash = 'history'; };
$('histBack').onclick = () => { if (cameByButton) history.back(); else { history.replaceState(null, '', location.pathname + location.search); showHistory(); } };
addEventListener('hashchange', showHistory); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('history').hidden) $('histBack').click(); });
$('reconnect').onclick = async () => { const b = bike, r = $('reconnect'); r.disabled = true; $('bikeMsg').textContent = `Looking for ${b.name}…`; const ok = await b.reconnect(); r.disabled = false; if (bike !== b) return; r.hidden = ok; $('bikeMsg').textContent = ok ? `${b.name} is back.` : `Couldn't find ${b.name}. Check it's on and close by, then try again.`; if (ok) $('resume').focus(); };
$('mute').onclick = mute; $('pause').onclick = pause; $('resume').onclick = resume;
$('quit').onclick = () => { if (!$('resume').hidden) { stats('Ride ended', true); return; } bike.stop(); bike = null; rec = null; run = null; testing = false; showLab(false); riding = running = false; $('done').hidden = true; $('heartMenu').append($('heart')); showHud(false); $('menu').hidden = false; sumUp(); $('knobSet').open = false; $('msg').textContent = ''; $('goOn').checked = true; showPlaces(); reset(pickRoute()); showPlan(); };
$('simulate').onclick = () => begin(simulatedBike()); $('test').onclick = () => begin(simulatedBike({ heart: true }), true);
async function connect(all) {
  if (!audio) audio = createAudio(); // made now, while the click still counts as permission to play sound
  const bs = [$('connect'), $('connectAll'), $('simulate'), $('test')]; for (const b of bs) b.disabled = true; $('msg').textContent = 'Choose your bike, then keep pedalling.';
  try { const b = await bluetoothBike(all, (m) => { $('msg').textContent = m; }); $('msg').textContent = ''; begin(b); }
  catch (e) { $('msg').textContent = e.name === 'NotFoundError' ? 'No bike chosen. Pedal to wake it, then try again.' : `Couldn't connect: ${e.message} Close other apps using the bike and try again.`; }
  finally { for (const b of bs) b.disabled = false; }
}
if (navigator.bluetooth) { $('connect').onclick = () => connect(false); $('connectAll').onclick = () => connect(true); } else { $('connect').disabled = $('connectAll').disabled = true; $('msg').textContent = 'To connect a bike, open this in Chrome or Edge on a computer. You can still ride without one.'; }
$('sound').onchange = (e) => sound(e.target.value); $('sound2').onchange = (e) => { sound(e.target.value); e.target.blur(); };
$('sim').onclick = (e) => { const b = e.target.closest('button'); if (!b || !bike) return; if (b.dataset.turn) bike.turn(+b.dataset.turn); else bike.pace(+b.dataset.pace); hud(); };
addEventListener('keydown', (e) => {
  if (!riding || /INPUT|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, onOff = () => (running ? pause() : $('resume').hidden || resume()); if (key === ' ' && e.target.closest?.('button,summary')) return; // the space bar presses what is in focus
  const always = { p: onOff, ' ': onOff, Escape: () => ($('keys').hidden || !running ? onOff() : showKeys(false)) }, live = { ArrowUp: () => bike.turn(1), ArrowDown: () => bike.turn(-1), ArrowRight: () => bike.pace(5), ArrowLeft: () => bike.pace(-5), t: () => testing && showLab($('lab').hidden), v: () => lookFrom(!first), m: mute, e: () => push(-0.05), h: () => push(0.05), n: onward, '?': () => showKeys($('keys').hidden) };
  const k = always[key] || (running && live[key]); if (k && !(e.repeat && always[key])) { e.preventDefault(); k(); hud(); }
});
window.velohaze = { get st() { return st; }, get bike() { return bike; }, get audio() { return audio; }, get rec() { return rec; }, get run() { return run; }, get frames() { return frames; }, lab, look, jump, view, step }; // for testing
if (opts.has('test')) begin(simulatedBike({ heart: true }), true); showHistory();
