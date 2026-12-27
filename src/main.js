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
import { BUILT_IN, NO_FTP, guiding, lengthOf, newRun, now as nowOn, outcome, placed, ride, seek, skip, spent, stepName, worked } from './workout.js';
import { blocks, freshGuide, hills, minutes, preview, showGuide, stepList, stepResults } from './coach.js';
import { feel, guessTime, makeTrip, mostUp, nameOf, tidy, MOST } from './trip.js';
import { newLab, riderTurns, createLab } from './lab.js';
import { season, sunAt, hoursOf, lightFor, newWeather, settle, stepWeather, WEATHERS } from './sky.js';
import { getPlace, setPlace, addRide, nowhere } from './place.js';
const $ = (id) => document.getElementById(id);
const SOUNDS = { lofi: 'Lo-fi music', ambient: 'Ambient music', synthwave: 'Synthwave music', nature: 'Nature and bike only', off: 'Off' };
const opts = new URLSearchParams(location.search); // for testing: ?test&ride=stage&at=40000&auto&flow=1

let saved = {}; try { saved = JSON.parse(localStorage.velohaze || '{}'); } catch {}
const save = () => { try { localStorage.velohaze = JSON.stringify({ ...lastRide, custom: ROUTES.custom.spec && { ...ROUTES.custom.spec, seed: ROUTES.custom.seed }, sound: $('sound').value, flat: $('flat').value, climb: $('climb').value, mass: $('mass').value, watch: $('watch').value, maxHr: $('maxHr').value, ftp: $('ftp').value, first }); } catch {} };
// Two roads that aren't in the list of routes: one without an end, and one made to order
const dice = () => 1 + Math.floor(Math.random() * 89999), made = (spec, seed) => ({ ...spec, spec, seed, name: nameOf(spec), about: `${spec.up.toLocaleString('en')} m of climbing. ${feel(spec)}, about ${minutes(Math.round(guessTime(spec) / 300) * 300 || 300)}.` });
ROUTES.free = { name: 'Free ride', km: 500, about: 'As long as you like, on a new road every time', up: 7, down: 9, seed: Number(opts.get('seed')) || dice(), endless: true };
ROUTES.custom = made(tidy(saved.custom?.km ?? 20, saved.custom?.up ?? 200), saved.custom?.seed || dice());
let lastRide = { route: saved.route, workout: saved.workout ?? '' }, kind = 'first', planId = ''; // what was ridden last; the road and workout chosen now
for (const [id, names] of [['sound', SOUNDS], ['sound2', SOUNDS]]) for (const [k, v] of Object.entries(names)) $(id).append(new Option(v, k));
$('watch').append(...WATCHES.map((w) => new Option(w.name, w.id)));
for (const k of ['flat', 'climb', 'mass', 'maxHr', 'ftp', 'watch']) if (saved[k]) $(k).value = saved[k];
$('sound').value = SOUNDS[saved.sound] ? saved.sound : 'lofi';

let first = opts.has('first') || !!saved.first; // riding in first person
const shape = document.createElement('canvas');
let view, audio = null, bike = null, route, cues, st, running = false, riding = false, last = 0, lock = null, cued = -1, uiAt = 0, frames = 0, rec = null, info = null, testing = false, trend = 0, weather = null, year = null, yearAt = 0, monitor = null, warned = null, run = null, stripOf = null, stripA = 0, stripB = 1, pipped = 0, keepPlace = null; /* run: the workout being ridden, or null */
const lab = newLab(), speedo = { at: 0, n: 0, cost: 0, fps: 0, each: 0 }; // a test ride: extra controls, and nothing about it is saved
try { view = createRenderer($('view')); } catch (e) { $('home').querySelector('p').textContent = e.message; for (const b of $('home').querySelectorAll('button')) b.disabled = true; throw e; }

const number = (id, lo, hi, or) => { const v = Number($(id).value); return $(id).value !== '' && Number.isFinite(v) ? clamp(v, lo, hi) : or; };
const knobs = () => { const flat = number('flat', 1, 20, 4); return { flat, climb: Math.max(flat + 1, number('climb', 2, 24, 8)) }; };
const sumUp = () => {
  const { flat, climb } = knobs(), wrong = $('climb').value !== '' && Number($('climb').value) <= flat; $('knobSum').textContent = `Level ${flat} on the flat, ${climb} on a climb`;
  $('climb').setAttribute('aria-invalid', String(wrong)); const say = wrong ? `The climb level has to be higher than ${flat}, so rides will use ${climb}.` : ''; if ($('knobMsg').textContent !== say) $('knobMsg').textContent = say;
};
const body = () => ({ maxHr: number('maxHr', 120, 220, null), ftp: number('ftp', 50, 500, null) });
$('zoneSet').oninput = () => save(); sumUp(); $('knobSet').oninput = () => { sumUp(); save(); }; $('knobTip').hidden = !!saved.route;
let places; try { places = localStorage; } catch { places = { getItem: () => null, setItem() { throw new Error('blocked'); } }; }
const keeps = () => !testing && !opts.has('at');
const resumes = (k) => keeps() && !ROUTES[k].endless; // test rides, ?at= and free rides don't keep a place
const known = (k) => (!resumes(k) ? null : getPlace(places, k, ROUTES[k].km * 1000));
const placeOn = (k) => ($('again').checked ? null : known(k));
const km = (m) => (Math.floor(m / 100) / 10).toFixed(1); // rounded down, so it never says a stage is finished early
const build = (k) => { const R = ROUTES[k]; return R.track ? trackRoute(k, R.track, R.seed) : R.spec ? makeTrip(k, R.spec, R.seed) : makeRoute(k); }, keyOf = (k) => [k, ROUTES[k].seed, ROUTES[k].km, ROUTES[k].spec?.up].join();
const far = (m) => String(+(m / 1000).toFixed(1));
function reset(kind) {
  if (route?.key !== keyOf(kind)) route = Object.assign(build(kind), { key: keyOf(kind) }); view.setRoute(route);
  cues = makeCues(route, { ...knobs(), max: bike ? bike.max : 11 });
  const from = placeOn(kind);
  st = { s: opts.has('at') ? clamp(Number(opts.get('at')) || 0, 0, route.length - 50) : from ? from.s : 0, before: from || nowhere(), v: 0, u: 1.1, lean: 0, crank: 0, time: 0, light: null, weather: null, flow: 0.15, cues, cueI: 0, f: newFlow(), ride: 0, joules: 0, up: 0, down: 0, start: 0, power: 0, shift: { x: 0, y: 0, z: 0 } };
  weather = null; skies(0); st.start = st.s; st.cueI = cueIndex(cues, st.s); st.f.cue = st.cueI; cued = -1; if (opts.has('flow')) st.f.flow = Number(opts.get('flow')); drawProfile();
}
kind = ROUTES[opts.get('ride') ?? lastRide.route] ? opts.get('ride') ?? lastRide.route : 'first'; const begins = kind; reset(kind);

// The menu is a few small screens. Each has its own address, such as #ready, so the browser's Back button works too.
const SCREENS = ['home', 'routes', 'distance', 'workouts', 'ready', 'settings']; let screen = 'home', changing = false, focusOn = null; // changing: choosing a new road or workout for the ride on the Ready screen
// Each step remembers, in the browser's own history, which screen it was opened from. So Back and Forward always agree with it. After a reload, that is forgotten
const visit = Math.random(), openedFrom = () => (history.state?.visit === visit ? history.state.from : 'home');
const go = (name, focus = null, from = 'home') => { focusOn = focus; if (location.hash.slice(1) !== name) history.pushState({ visit, from }, '', `#${name}`); show(); };
function show(quiet = false) {
  const was = !$('history').hidden; showHistory(); if (riding || !$('history').hidden) return; const want = location.hash.slice(1); screen = SCREENS.includes(want) ? want : 'home'; for (const s of SCREENS) $(s).hidden = s !== screen;
  changing = ['routes', 'distance', 'workouts'].includes(screen) && openedFrom() === 'ready'; draw(); if (quiet === true) return; if (was && screen === 'home') { $('toHistory').focus(); return; } $(screen).querySelector('.scroll').scrollTop = 0; const at = $(focusOn) || $(`${screen}Title`); at.focus(); focusOn = null;
}
const draw = () => ({ home: showHome, routes: showRoutes, distance: showTrip, workouts: showPlans, ready: showReady, settings: sumUp })[screen]();
for (const b of document.querySelectorAll('.back')) b.onclick = () => go(openedFrom());
function choose(k, plan = ROUTES[k].workout ? 'route' : changing && planId !== 'route' ? planId : '') { kind = k; planId = plan; $('goOn').checked = true; reset(k); go('ready'); } // a route's own workout comes with it
function showHome() {
  const R = ROUTES[lastRide.route], p = R && known(lastRide.route), w = R && planOf(lastRide.workout, lastRide.route); $('last').hidden = !R; if (!R) return;
  $('last').children[0].textContent = p ? 'Continue' : 'Same as last time'; $('last').children[1].textContent = [`${R.name}${p ? ` from ${km(p.s)} km` : ''}`, w?.name].filter(Boolean).join(', ');
}
$('last').onclick = () => choose(lastRide.route, planOf(lastRide.workout, lastRide.route) ? lastRide.workout : '');
$('toFree').onclick = $('freeRoad').onclick = () => choose('free'); $('toDistance').onclick = () => go('distance'); $('ownRoad').onclick = () => go('distance', null, 'ready'); $('toRoutes').onclick = () => go('routes'); $('toWorkouts').onclick = () => go('workouts');
$('newRoad').onclick = () => go('routes', null, 'ready'); $('pickPlan').onclick = () => go('workouts', null, 'ready');
$('toSettings').onclick = () => go('settings'); $('setKnob').onclick = () => go('settings', 'flat', 'ready'); $('setFtp').onclick = () => go('settings', 'ftp', 'ready');
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !riding && $('history').hidden && screen !== 'home') { if (e.target.matches?.('select,input[type=number]')) e.target.blur(); else $(screen).querySelector('.back').click(); } }); // the first press only leaves the field

function card(name, side, about, act) { const b = document.createElement('button'); b.type = 'button'; b.className = 'choice'; for (const [tag, text] of [['b', name], ['span', side], ['small', about]]) b.append(Object.assign(document.createElement(tag), { textContent: text })); b.onclick = act; return b; }
function mineToo(row, name, remove) { // a card for something the rider added, with a delete button that asks once more
  const box = document.createElement('div'), b = document.createElement('button'); box.className = 'mine'; b.type = 'button'; b.className = 'bin'; const calm = () => { b.textContent = 'Delete'; b.setAttribute('aria-label', `Delete ${name}`); }; calm(); b.onblur = calm;
  b.onclick = () => { if (b.textContent === 'Delete') { b.textContent = 'Sure?'; b.setAttribute('aria-label', `Delete ${name} for good?`); } else remove(); }; box.append(row, b); return box;
}
function showRoutes() {
  $('otherRoads').hidden = !changing; $('routeList').replaceChildren(...Object.entries(ROUTES).filter(([, R]) => !R.endless && !R.spec).map(([k, R]) => { const p = known(k), row = card(R.name, `${far(R.km * 1000)} km`, p ? `${km(p.s)} km done in ${p.rides} ride${p.rides > 1 ? 's' : ''}` : R.about, () => choose(k)); return R.track ? mineToo(row, R.name, () => dropRoute(k)) : row; }));
}

// A ride made to order
let trip = null, tripSeed = ROUTES.custom.seed, tripTimer = 0;
function showTrip() { $('tripKm').value ||= ROUTES.custom.spec.km; if ($('tripUp').value === '') $('tripUp').value = ROUTES.custom.spec.up; drawTrip(); }
function drawTrip() {
  clearTimeout(tripTimer); const km = Number($('tripKm').value), up = Number($('tripUp').value); trip = tidy(km, up); const same = trip.km === ROUTES.custom.spec.km && trip.up === ROUTES.custom.spec.up; hills($('tripView'), makeTrip('custom', trip, tripSeed)); $('tripUp').max = mostUp(trip.km);
  const limit = km > MOST.km ? `The longest ride is ${MOST.km} km.` : km < 1 ? 'The shortest ride is 1 km.' : up > trip.up + 1 ? `The most that fits in ${trip.km} km is ${trip.up.toLocaleString('en')} m, so that's what you'll get.` : ''; $('tripSay').textContent = [limit, made(trip, 1).about].filter(Boolean).join(' '); return same;
}
$('tripKm').oninput = $('tripUp').oninput = () => { clearTimeout(tripTimer); tripTimer = setTimeout(drawTrip, 200); }; $('otherRoad').onclick = () => { tripSeed = dice(); drawTrip(); };
$('distance').onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') $('useTrip').click(); };
$('useTrip').onclick = () => { if (!drawTrip() || tripSeed !== ROUTES.custom.seed) { ROUTES.custom = made(trip, tripSeed); setPlace(places, 'custom', null); save(); } $('tripKm').value = trip.km; $('tripUp').value = trip.up; choose('custom'); };

// Workouts: ready-made ones, files the rider has added, and one written into the chosen route's GPX file
let mine = []; function planOf(id, k = kind) { return (id === 'route' ? ROUTES[k].workout : [...BUILT_IN, ...mine].find((w) => w.id === id)) || null; }
function showPlans() {
  const own = changing && ROUTES[kind].workout, ftp = body().ftp || NO_FTP, pick = (id) => { if (changing) { planId = id; go('ready'); } else choose('free', id); };
  $('planList').replaceChildren(...[...(own ? [own] : []), ...mine, ...BUILT_IN].map((w) => { const c = document.createElement('canvas'), row = card(w.name, placed(w) ? 'on this route' : minutes(lengthOf(w)), w.about, () => pick(w.id)); c.setAttribute('aria-hidden', 'true'); row.append(c); return mine.includes(w) ? mineToo(row, w.name, () => dropPlan(w)) : row; }));
  [...(own ? [own] : []), ...mine, ...BUILT_IN].forEach((w, i) => preview($('planList').querySelectorAll('canvas')[i], w, ftp, route.length, 28));
}
function showReady() {
  const R = ROUTES[kind], p = known(kind), w = planOf(planId), { ftp } = body(); $('roadName').textContent = R.name; $('roadAbout').textContent = R.endless || R.spec ? R.about : `${far(route.length)} km. ${R.about}`; $('roadView').hidden = !!R.endless; if (!R.endless) hills($('roadView'), route);
  $('where').hidden = !p; if (p) $('goOnText').textContent = `Continue from ${km(p.s)} km`; $('planName').textContent = w ? w.name : 'No workout'; $('pickPlan').textContent = w ? 'Change' : 'Add'; $('pickPlan').setAttribute('aria-label', w ? 'Change workout' : 'Add a workout'); $('planBox').hidden = !w; if (!w) { planId = ''; $('planAbout').textContent = 'Just ride, and match the land'; return; }
  const many = `${w.steps.length} step${w.steps.length > 1 ? 's' : ''}`, along = placed(w); $('planAbout').textContent = `${along ? `${many} along the route.` : `${minutes(lengthOf(w))}, ${many}.`}${!along && route.length / 6.5 < lengthOf(w) ? ' This route is shorter than the workout, so the road will start again at the end.' : ''}`;
  $('planFtp').hidden = !w.steps.some((s) => s.power?.unit === 'ftp'); $('planFtp').firstChild.textContent = ftp ? `Targets are set from your FTP of ${ftp} W.` : `Targets assume an FTP of ${NO_FTP} W, because yours isn't set.`; $('setFtp').textContent = ftp ? 'Change it' : 'Set your FTP';
  $('planSteps').replaceChildren(...stepList(w, ftp || NO_FTP)); preview($('planView'), w, ftp || NO_FTP, route.length);
}
$('noPlan').onclick = () => { planId = ''; showReady(); $('pickPlan').focus(); }; $('where').onchange = () => reset(kind);
$('addPlan').onclick = () => $('planFile').click(); $('planFile').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await addFiles(fs); };
async function dropPlan(w) { try { await deleteWorkout(w.id); mine = mine.filter((x) => x !== w); if (planId === w.id) planId = ''; showPlans(); $('planMsg').textContent = `${w.name} deleted. Rides you did with it are kept.`; $('workoutsTitle').focus(); } catch (e) { $('planMsg').textContent = `Couldn't delete the workout: ${e.message}`; } }
async function addPlan(text, name) { const w = readPlan(text, name); if (mine.some((x) => x.id === w.id)) return `${w.name} is already in your list.`; mine.unshift(w); try { await saveWorkout({ ...w, added: Date.now() }); } catch (e) { return `${w.name} couldn't be saved, so it will be gone after a reload: ${e.message}`; } return `${w.name} added.`; }
if (opts.has('workout') || lastRide.route) planId = opts.get('workout') ?? lastRide.workout;
listWorkouts().then((all) => { mine = [...mine.filter((w) => !all.some((x) => x.id === w.id)), ...all.reverse()]; if (planId === '' && kind === begins && !opts.has('workout')) planId = lastRide.workout; if (!riding) draw(); }, (e) => { $('planMsg').textContent = `Your added workouts can't be opened: ${e.message}`; });

// Routes made from GPX files. They stay in this browser and are never uploaded anywhere.
function listRoute(r) { // r = what importGpx gives
  if (ROUTES[r.id]) { if (r.workout) ROUTES[r.id].workout = r.workout; return; }
  ROUTES[r.id] = { name: r.name, km: r.track.length / 1000, about: `${Math.round(r.climb).toLocaleString('en')} m of climbing, from a GPX file`, seed: r.seed, track: r.track, workout: r.workout };
}
async function addFiles(files) {
  if (riding) return; const said = [], plan = (f) => /\.(zwo|erg|mrc|fit)$/i.test(f.name), box = $([...files].every(plan) ? 'planMsg' : 'gpxMsg'); $('gpxMsg').textContent = $('planMsg').textContent = ''; box.textContent = 'Reading…'; go(box.id === 'planMsg' ? 'workouts' : 'routes', null, changing ? 'ready' : 'home'); await new Promise((r) => setTimeout(r, 30));
  for (const f of files) try {
    if (/\.fit$/i.test(f.name)) throw new Error('FIT files can\'t be read. Export the workout as .zwo, .erg or .mrc instead.'); if (plan(f)) { said.push(await addPlan(decode(await f.arrayBuffer()), f.name)); continue; }
    const r = importGpx(await f.arrayBuffer(), f.name), had = !!ROUTES[r.id]; listRoute(r);
    let note = had ? 'is already in your list.' : `added: ${far(r.track.length)} km, ${Math.round(r.climb).toLocaleString('en')} m of climbing.`;
    if (r.track.flat) note += ' The file has no heights, so the ride is flat.'; if (r.track.skipped) note += ` Skipped ${r.track.skipped} gap${r.track.skipped > 1 ? 's' : ''} in the recording.`;
    if (r.workout) note += ` It has a workout in it, with ${r.workout.steps.length} step${r.workout.steps.length > 1 ? 's' : ''}.`;
    if (!had || r.workout) try { await saveRoute({ ...r, added: Date.now() }); } catch (e) { note += ` It couldn't be saved, so it will be gone after a reload: ${e.message}`; }
    said.push(`${ROUTES[r.id].name} ${note}`);
  } catch (e) { said.push(`${f.name}: ${e.message}`); }
  box.textContent = said.join(' '); if (!riding) draw(); box.scrollIntoView({ block: 'nearest' });
}
$('addGpx').onclick = () => $('gpx').click(); $('gpx').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await addFiles(fs); };
let dropping = 0; // the browser keeps sending dragover while a file is held over the page, so the sign goes away when that stops
addEventListener('dragover', (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (riding) return; $('drop').hidden = false; clearTimeout(dropping); dropping = setTimeout(() => { $('drop').hidden = true; }, 700); });
addEventListener('drop', (e) => { $('drop').hidden = true; if (!e.dataTransfer?.files.length) return; e.preventDefault(); addFiles([...e.dataTransfer.files]); });
async function dropRoute(k) {
  try { await deleteRoute(k); setPlace(places, k, null); const { name } = ROUTES[k]; delete ROUTES[k]; if (kind === k) { kind = 'first'; if (planId === 'route') planId = ''; reset(kind); } showRoutes(); $('gpxMsg').textContent = `${name} deleted. Rides you did on it are kept.`; $('routesTitle').focus(); } catch (e) { $('gpxMsg').textContent = `Couldn't delete the route: ${e.message}`; }
}
listRoutes().then((all) => { all.forEach(listRoute); const want = opts.get('ride') || lastRide.route; if (!riding && kind === begins && ROUTES[want]?.track) { kind = want; planId = opts.get('workout') ?? lastRide.workout; reset(kind); } if (!riding) draw(); }, (e) => { $('gpxMsg').textContent = `Your added routes can't be opened: ${e.message}`; });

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
    if (st.s >= route.length) { st.over = true; if (resumes(route.kind)) setPlace(places, route.kind, null); finish(); }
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
  const h = heart(), m = monitor, shown = !!(h || m || bike.heartAt > 0), low = [m, bike].find((x) => x?.connected && x.battery !== null && x.battery < 20), z = heartZone(h?.bpm, body().maxHr);
  $('heartRow').hidden = !shown; $('hud').classList.toggle('heart', shown); put('bpm', h ? String(h.bpm) : '–');
  $('zone').hidden = !z; put('zone', `Z${z}`); $('zone').className = `tag${z >= 4 ? ' hard' : ''}`;
  const note = m && !m.connected ? (m.lost ? 'lost' : 'reconnecting') : low && low === m ? `${m.battery}% left` : ''; $('heartNote').hidden = !note; put('heartNote', note); $('heartNote').title = low === m && note ? 'Heart rate monitor battery' : '';
  if (low && warned !== low) { warned = low; toast(`${low.name}: battery at ${low.battery}%`); }
}

const put = (id, v) => { if ($(id).textContent !== v) $(id).textContent = v; };
const clock = (t) => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(Math.floor(t) % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
function hud() {
  const g = roadAt(route, st.s).grade, now = cues[st.cueI], nx = cues[st.cueI + 1], lv = bike.level, own = guiding(run), want = own ? (run.fits ? lv : run.want) : now.level, live = !!run && (!run.done || performance.now() - run.overAt < 12000);
  put('speed', String(Math.round(st.v * 3.6))); put('power', String(Math.round(st.power))); put('cad', String(Math.round(bike.cadence)));
  put('dist', (st.s / 1000).toFixed(1)); { const n = Math.round(g); put('land', st.v <= 0.8 ? 'Pedal to lift the haze' : n ? `${Math.abs(n)}% ${n > 0 ? 'uphill' : 'downhill'}` : 'Flat road'); } put('total', ROUTES[route.kind].endless ? 'km' : `of ${far(route.length)} km`); put('clock', clock(st.ride));
  const n = bike.max, el = $('cells'), gauge = n > 16; // one bar per level, or a single gauge when there are too many levels to count
  if (el.dataset.n !== String(n)) { el.dataset.n = n; el.replaceChildren(...Array.from({ length: gauge ? 2 : n }, (_, i) => { const c = document.createElement('i'); if (!gauge) c.style.height = 30 + 70 * i / (n - 1) + '%'; return c; })); }
  if (gauge) { const [fill, mark] = el.children; fill.className = 'on'; fill.style.width = `${(lv ?? 0) / n * 100}%`; mark.className = 'want'; mark.style.left = `${(want ?? -9) / n * 100}%`; }
  else [...el.children].forEach((c, i) => { c.className = (lv !== null && i < lv ? 'on' : '') + (i + 1 === want ? ' want' : ''); });
  el.className = (gauge ? 'gauge' : '') + (lv === want ? ' ok' : '');
  hudHeart();
  put('knobText', bike.lost ? 'Bike lost. Pause to reconnect' : !bike.connected ? 'Reconnecting…' : lv === null ? 'Tell me your level with − and +' : want === null ? `Level ${lv}` : lv === want ? `Level ${lv}: just right` : `Level ${lv} → ${want}`);
  // what to say at the top: the next change if it is close, otherwise a reminder if the knob is wrong
  const away = nx ? nx.s - st.s : 1e9, soon = nx && nx.s <= route.length && away / Math.max(st.v, 2.5) < 15, c = $('cue'); let to = null, sub = '';
  if (own) { /* the workout says what to do */ } else if (soon && nx.level !== lv) { to = nx.level; sub = `in ${Math.max(5, Math.round(away / 5) * 5)} m` + (nx.surface === 'gravel' ? ', gravel ahead' : ''); }
  else if (!soon && lv !== null && lv !== want && st.f.since > 3) { to = want; sub = st.f.since > GRACE ? 'to lift the haze' : 'to match the land'; }
  c.hidden = to === null || !running || live; let say = ''; $('guide').hidden = !live; $('hud').classList.toggle('guided', live);
  if (live) { const heard = showGuide(run, { level: lv, cadence: bike.cadence, land: to === null ? '' : `Turn ${to > (lv ?? want) ? 'up' : 'down'} to ${to} ${sub}`, t: performance.now() }); say = heard; }
  if (!c.hidden) {
    const up = to > (lv ?? want), [line, dist] = c.children, turn = `Turn ${up ? 'up' : 'down'} to ${to}`, by = lv === null ? '' : `(${up ? '+' : '−'}${Math.abs(to - lv)})`; say = turn; c.className = up ? 'up' : 'down';
    if (line.children[0].textContent !== turn) line.children[0].textContent = turn; if (line.children[1].textContent !== by) line.children[1].textContent = by; if (dist.textContent !== sub) dist.textContent = sub;
    if (soon && cued !== st.cueI) { cued = st.cueI; if (audio) audio.chime(up); }
  }
  put('say', say); // screen readers hear each change once, not every 5 m
  $('reconnect').hidden = !bike.lost || !!st.over || $('resume').hidden;
  if (stripOf !== strip() || stripA !== span()[0]) drawProfile(); const p = $('profile'), k = p.getContext('2d'), x = Math.round((stripOf ? spent(run) / lengthOf(run.workout) : (st.s - stripA) / (stripB - stripA)) * p.width); k.clearRect(0, 0, p.width, p.height); k.drawImage(shape, 0, 0);
  if (x > 0) k.drawImage(shape, 0, p.height, x, p.height, 0, 0, x, p.height); // the part already ridden
  if (!stripOf && nx && nx.s <= route.length) { k.fillStyle = '#fbf1df'; k.fillRect(Math.round((nx.s - stripA) / (stripB - stripA) * p.width), p.height - 12, 2, 12); } // the next change
  k.fillStyle = '#ffb45c'; k.fillRect(x - 2, 0, 4, p.height);
}
function strip() { return run && !run.done && !placed(run.workout) ? run.workout : null; } // a timed workout shows its blocks in place of the hills
// The part of the road the strip shows, in metres. On a road without an end, that is the next few kilometres
function span() { if (!ROUTES[route.kind].endless) return [0, route.length]; const a = Math.max(0, Math.floor(st.s / 1000) * 1000 - 1000); return [a, a + 6000]; }
function drawProfile() { // two pictures, one above the other: the road ahead, and the road already ridden
  const p = $('profile'), w = p.width = Math.max(200, Math.round(innerWidth - 56)), h = p.height = 44; shape.width = w; shape.height = h * 2; const c = shape.getContext('2d'); stripOf = strip();
  if (stripOf) { c.fillStyle = 'rgba(31,27,42,.72)'; c.fillRect(0, 0, w, h * 2); blocks(c, w, h, 0, stripOf, run.ftp, 0, ['#7d7587', '#a8682b', '#3f8a7f']); blocks(c, w, h, h, stripOf, run.ftp, 0, ['#d5c9c4', '#ffb45c', '#8fdccd']); return; }
  [stripA, stripB] = span(); const n0 = Math.round(stripA / 5), n = Math.floor(stripB / 5); let lo = 1e9, hi = -1e9; for (let i = n0; i <= n; i++) { lo = Math.min(lo, route.Y[i]); hi = Math.max(hi, route.Y[i]); }
  const px = (s) => Math.round((s - stripA) / (stripB - stripA) * w), ends = (i) => Math.min(route.length, cues[i + 1]?.s ?? route.length), gates = cues.filter((q) => q.s > stripA && q.s < stripB);
  if (run && !run.done) { c.fillStyle = 'rgba(255,180,92,.45)'; for (const g of run.workout.steps) for (const top of [0, h]) c.fillRect(px(g.s), top, Math.max(2, px(g.end) - px(g.s)), h); } // where the route's own steps are
  for (const [top, land, gravel] of [[0, 'rgba(31,27,42,.72)', '#c79a63'], [h, 'rgba(122,82,48,.88)', '#e0b27a']]) {
    c.fillStyle = land; for (let x = 0; x < w; x++) { const y = (route.Y[Math.round(n0 + x / w * (n - n0))] - lo) / Math.max(hi - lo, 30), t = 5 + y * (h - 8); c.fillRect(x, top + h - t, 1, t); }
    c.fillStyle = gravel; cues.forEach((q, i) => { if (q.surface === 'gravel' && q.s < route.length) c.fillRect(px(q.s), top + h - 3, Math.max(2, px(ends(i)) - px(q.s)), 3); });
    if (w / gates.length > 9) { c.fillStyle = 'rgba(251,241,223,.4)'; for (const q of gates) c.fillRect(px(q.s), top + h - 8, 1, 5); } // knob changes, unless there are too many to tell apart
  }
}
const scrub = (e) => { if (testing && e.buttons & 1) { const r = $('profile').getBoundingClientRect(); const x = clamp((e.clientX - r.left) / r.width, 0, 1); if (stripOf) { seek(run, x * lengthOf(run.workout)); hud(); } else jump(stripA + x * (stripB - stripA)); } }; // test rides: drag along the hills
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
function showLab(on) { $('lab').hidden = !on; $('hud').classList.toggle('panelled', on); $('labToggle').setAttribute('aria-expanded', String(on)); $('labToggle').firstChild.textContent = on ? 'Hide' : 'Test'; if (on && testing && route) panel.update(); }
$('labToggle').onclick = () => showLab($('lab').hidden);

let hush = 0; const toast = (s) => { $('toast').textContent = s; clearTimeout(hush); hush = setTimeout(() => { $('toast').textContent = ''; }, 1800); };
function lookFrom(eyes, tell = true) { first = eyes; $('eyes').value = first ? '1' : ''; $('view').setAttribute('aria-label', `A misty road through hills, ${first ? 'seen through the rider\'s eyes' : 'seen from behind the rider'}`); if (tell) { toast(first ? 'First-person view (V)' : 'Behind the rider (V)'); save(); } }
$('eyes').onchange = (e) => { lookFrom(!!e.target.value, false); save(); e.target.blur(); }; lookFrom(first, false);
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
addEventListener('resize', () => { drawProfile(); if (!$('menu').hidden) draw(); });

async function awake(on) { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch {} }
document.addEventListener('visibilitychange', () => { if (document.hidden) rec?.save(); else if (running) awake(true); });
addEventListener('pagehide', () => { if (rec?.worthKeeping && !st.over) keepPlace(); rec?.save(); }); // the place is stored at once, even if a save is still being written
let loud = SOUNDS[saved.sound] && saved.sound !== 'off' ? saved.sound : 'lofi'; // what unmuting goes back to
function sound(mode) { if (mode !== 'off') loud = mode; $('sound').value = $('sound2').value = mode; $('quiet').textContent = mode === 'off' ? 'Unmute' : 'Mute'; if (audio) audio.setMode(mode); save(); }
const mute = () => { const off = $('sound2').value !== 'off'; sound(off ? 'off' : loud); toast(off ? 'Muted (M)' : `${SOUNDS[loud]} (M)`); };
function begin(b, test = false) {
  bike = b; testing = test; $('labToggle').hidden = !test; $('hud').classList.toggle('test', test); for (const x of document.querySelectorAll('[data-test]')) x.hidden = !test; showLab(test && innerWidth > 820); reset(kind); { const w = planOf(planId); if (!testing) lastRide = { route: kind, workout: w ? planId : '' }; $('knobTip').hidden = true; run = w ? newRun(w, body().ftp) : null; if (testing && w && innerWidth <= 1240) showLab(false); freshGuide(); pipped = 0; $('guide').hidden = true; $('hud').classList.remove('guided'); for (const x of document.querySelectorAll('[data-guide]')) x.hidden = !w; drawProfile(); } save(); if (!audio) audio = createAudio(); audio.start(); sound($('sound').value);
  $('menu').hidden = true; showHud(true); $('sim').hidden = b.sendsLevel && !b.simulated; for (const x of document.querySelectorAll('.pace')) x.hidden = !b.simulated;
  record(); riding = running = true; awake(true); hud(); if (testing) panel.update();
  warned = null; if (!b.simulated) setTimeout(() => { if (bike === b) $('sim').hidden = b.sendsLevel; }, 5000);
}
// one reading, in the order record.js describes
const reading = () => { const r = roadAt(route, st.s), c = cues[st.cueI], n = (x, k) => +x.toFixed(k), h = heart(), bal = balanceOf(bike), rr = h?.from ? takeBeats(h.from) : null, extra = h || bal !== null ? [h ? h.bpm : null, bal === null ? null : n(bal, 1), rr] : []; return [n(st.s - st.start, 2), n(st.v, 3), Math.round(bike.power), n(bike.cadence, 1), bike.level, guiding(run) ? run.want : c.level, n(st.f.flow, 2), n(r.y + st.shift.y, 2), n(r.grade, 2), n(r.x + st.shift.x, 2), n(r.z + st.shift.z, 2), c.surface === 'gravel' ? 1 : 0, ...extra]; };
const bodyTotals = (samples, my, { maxHr, ftp }) => { const { if: hard, tss, ef, ...x } = summary(samples, { time: my.ride, ftp, maxHr }); return { ...x, if: hard, tss, ef, ftp, kcal: Math.round(my.joules / 1000) }; };
function record() {
  const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, base = { id, version: 1, route: route.kind, slug: ROUTES[route.kind].track ? slug(ROUTES[route.kind].name) : route.kind, name: ROUTES[route.kind].name, tz: -new Date().getTimezoneOffset(), bike: bike.name, simulated: !!bike.simulated, from: st.start }, my = st, kind = route.kind;
  const keep = () => { my.placeKept = !resumes(kind) || setPlace(places, kind, my.over ? null : addRide(my.before, my)); };
  keepPlace = () => { if (!testing) keep(); };
  const mine = body(), mineRun = run; info = () => ({ ...base, start: rec.samples[0][0], end: rec.samples[rec.samples.length - 1][0], ...(monitor ? { hrDevice: monitor.name } : {}), ...(worked(mineRun) ? { workout: outcome(mineRun) } : {}), totals: { distance: my.s - my.start, time: my.ride, joules: my.joules, up: my.up, down: my.down, matched: my.f.clear, ...bodyTotals(rec.samples, my, mine) } });
  rec = createRecorder(reading, async (from) => { if (testing) return; keep(); return saveRide(info(), rec.samples, from); }); if (!testing) navigator.storage?.persist?.().catch(() => {}); // a test ride is only kept in memory
}
const EXTRA = new Set(['Normalized power', 'Intensity / stress', 'Main heart zone', 'Main power zone', 'Left / right legs', 'Calories', 'Haze lifting', 'Knob matched the land']);
function fillStats(dl, t, more = null) { // more: a second list, for the numbers that matter less // rows for things that weren't measured are left out
  const share = (z) => { const m = mainZone(z); return m && `Zone ${m.zone} (${Math.round(m.share * 100)}%)`; }, watts = (w) => `${Math.round(w)} W`;
  const w = t.workout, rows = [...(w ? [['Workout', w.name], ['Steps finished', `${w.finished} of ${w.of}`], ['On target', w.share !== null && `${Math.round(w.share * 100)}% of the time`]] : []), ['Distance', (t.distance / 1000).toFixed(2) + ' km'], ['Riding time', clock(t.time)], ['Climbed', Math.round(t.up) + ' m'], ['Average power', watts(t.time ? t.joules / t.time : 0)], ['Normalized power', t.np > 0 && watts(t.np)], ['Intensity / stress', t.tss != null && `${t.if.toFixed(2)} / ${Math.round(t.tss)}`],
    ['Heart rate, avg / max', t.avgHr > 0 && `${Math.round(t.avgHr)} / ${t.maxHr} bpm`], ['Main heart zone', share(t.heartZones)], ['Main power zone', share(t.powerZones)], ['Left / right legs', t.avgBal != null && `${Math.round(t.avgBal)} / ${100 - Math.round(t.avgBal)}%`],
    ['Calories', `${Math.round(t.joules / 1000)} kcal`], [w ? 'Haze lifting' : 'Knob matched the land', (t.distance > 1 ? Math.round(t.matched / t.distance * 100) : 0) + '% of the way']];
  dl.textContent = ''; if (more) more.textContent = ''; for (const [k, v] of rows) if (v) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; (more && EXTRA.has(k) ? more : dl).append(a, b); }
}
let cameFrom = null; // where the keyboard was before pausing
function planNow() { // the workout's own controls, on the pause screen
  const on = !!run && !run.done, c = on && nowOn(run); $('pausePlan').hidden = !on; if (on) { put('planNow', `${c?.step ? stepName(c.step, run.ftp) : 'Open road'}, targets at ${Math.round(run.scale * 100)}%`); $('skip').hidden = placed(run.workout); }
}
function push(by) { if (!run || run.done) return; run.scale = clamp(Math.round((run.scale + by) * 100) / 100, 0.5, 1.5); toast(`Targets at ${Math.round(run.scale * 100)}%`); }
const onward = () => { if (!run || run.done || placed(run.workout)) return; skip(run); pipped = 0; if (run.done) run.overAt = performance.now(); else toast('Skipped to the next step'); audio?.chime(true); hud(); };
for (const [id, does] of [['easier', () => push(-0.05)], ['harder', () => push(0.05)], ['skip', onward]]) $(id).onclick = () => { does(); planNow(); if ($('pausePlan').hidden) $('resume').focus(); };
const showHud = (on) => { $('hud').hidden = $('hud').inert = !on; };
function stats(title, over) {
  if ($('done').hidden) cameFrom = document.activeElement; showHud(false); $('bikeMsg').textContent = bike.lost ? `${bike.name} is disconnected. Pedal to wake it, then reconnect.` : ''; $('reconnect').hidden = !bike.lost || over;
  running = false; audio.pause(true); awake(false); $('cue').hidden = true; $('doneTitle').textContent = title; $('resume').hidden = over; $('quit').textContent = over ? 'Back to menu' : testing ? 'End test ride' : 'Stop for today';
  rec.stop(); if (rec.worthKeeping) keepPlace(); fillStats($('stats'), { distance: st.s - st.start, time: st.ride, joules: st.joules, up: st.up, matched: st.f.clear, ...bodyTotals(rec.samples, st, body()), workout: worked(run) ? outcome(run) : null }, $('stats2')); $('pauseMore').hidden = $('keys').hidden = over; planNow(); if (!over) $('moreStats').open = $('keys').open = false;
  const by = over && worked(run) ? stepResults(outcome(run)) : null; $('stepBox').replaceChildren(...(by ? [by] : [])); if (by) by.open = run.workout.steps.length <= 14; const test = run?.workout.id === 'ftp-test' && run.scale > 0 ? run.log[run.workout.steps.findIndex((s) => s.open)] : null, best = test?.secs > 1190 ? Math.round(test.joules / test.secs * 0.95) : 0;
  $('ftpDone').hidden = !over || !(best >= 50 && best <= 500); $('ftpDone').firstChild.textContent = `This test puts your FTP at ${best} W.`; $('keepFtp').hidden = body().ftp === best; $('keepFtp').textContent = 'Use it'; $('keepFtp').onclick = () => { $('ftp').value = best; save(); $('keepFtp').hidden = true; $('ftpDone').firstChild.textContent = `Your FTP is now ${best} W.`; $('quit').focus(); };
  if (over) $('heartMenu').append($('heart')); else $('heartPause').append($('heart')); heartBox();
  $('files').hidden = true; $('saved').textContent = ''; const r = rec, about = info, my = st, now = r.save(), all = addRide(my.before, my);
  $('whole').hidden = !(my.over && my.before.rides); $('whole').textContent = `Whole route: ${far(route.length)} km in ${all.rides} rides, ${clock(all.time)} of riding, ${Math.round(all.up)} m climbed.`;
  now.then(() => { if (rec !== r || running) return; // the rider has moved on
    $('saved').textContent = testing ? (over && r.worthKeeping ? 'Test rides aren\'t saved, but you can download this one.' : 'Test rides aren\'t saved.') : !r.worthKeeping ? 'Too short to save.' : r.error ? 'This browser couldn\'t save the ride. Download it before you leave this page.' : !my.placeKept ? 'Ride saved, but this browser couldn\'t keep your place on the route.' : my.over || !resumes(route.kind) ? 'Saved in this browser.' : over ? `Saved. You can continue from ${km(my.s)} km another day.` : 'Saved so far in this browser.';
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
const past = createHistory({ body, setFtp(w) { $('ftp').value = w; save(); }, openSettings: () => go('settings', 'ftp', 'history'), stats: fillStats, steps: stepResults, files: fileButtons, name: (r) => `${r.name}, ${(r.totals.distance / 1000).toFixed(1)} km${r.from ? ` from ${km(r.from)} km` : ''}, ${clock(r.totals.time)}${r.simulated ? ', simulated bike' : ''}` });
let cameByButton = false;
function showHistory() {
  const on = location.hash === '#history' && !riding; if (on === !$('history').hidden) return; $('history').hidden = !on; $('menu').hidden = on || riding;
  if (on) { $('history').scrollTop = 0; past.open(); $('histTitle').focus(); } else { past.close(); cameByButton = false; }
}
$('toHistory').onclick = () => { cameByButton = true; location.hash = 'history'; };
$('histBack').onclick = () => { if (cameByButton) history.back(); else { history.replaceState(null, '', location.pathname + location.search); show(); } };
addEventListener('hashchange', () => show()); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('history').hidden) $('histBack').click(); });
$('reconnect').onclick = async () => { const b = bike, r = $('reconnect'); r.disabled = true; $('bikeMsg').textContent = `Looking for ${b.name}…`; const ok = await b.reconnect(); r.disabled = false; if (bike !== b) return; r.hidden = ok; $('bikeMsg').textContent = ok ? `${b.name} is back.` : `Couldn't find ${b.name}. Check it's on and close by, then try again.`; if (ok) $('resume').focus(); };
$('pause').onclick = pause; $('resume').onclick = resume;
$('quit').onclick = () => { if (!$('resume').hidden) { stats('Ride ended', true); return; } bike.stop(); bike = null; rec = null; run = null; testing = false; showLab(false); riding = running = false; $('done').hidden = true; $('heartMenu').append($('heart')); showHud(false); $('menu').hidden = false; sumUp(); $('msg').textContent = ''; $('goOn').checked = true; ROUTES.free.seed = dice(); reset(kind); history.replaceState(null, '', location.pathname + location.search); show(); };
$('simulate').onclick = () => begin(simulatedBike());
async function connect(all) {
  if (!audio) audio = createAudio(); // made now, while the click still counts as permission to play sound
  const bs = [$('connect'), $('connectAll'), $('simulate')]; for (const b of bs) b.disabled = true; $('msg').textContent = 'Choose your bike, then keep pedalling.';
  try { const b = await bluetoothBike(all, (m) => { $('msg').textContent = m; }); $('msg').textContent = ''; begin(b); }
  catch (e) { $('msg').textContent = e.name === 'NotFoundError' ? 'No bike chosen. Pedal to wake it, then try again.' : `Couldn't connect: ${e.message} Close other apps using the bike and try again.`; }
  finally { for (const b of bs) b.disabled = false; }
}
if (navigator.bluetooth) { $('connect').onclick = () => connect(false); $('connectAll').onclick = () => connect(true); } else { $('connect').disabled = $('connectAll').disabled = true; $('msg').textContent = 'To connect a bike, open this in Chrome or Edge on a computer. You can still ride without one.'; }
$('quiet').onclick = () => sound($('sound2').value === 'off' ? loud : 'off'); $('sound').onchange = (e) => sound(e.target.value); $('sound2').onchange = (e) => { sound(e.target.value); e.target.blur(); };
$('sim').onclick = (e) => { const b = e.target.closest('button'); if (!b || !bike) return; if (b.dataset.turn) bike.turn(+b.dataset.turn); else bike.pace(+b.dataset.pace); hud(); };
addEventListener('keydown', (e) => {
  if (!riding || /INPUT|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, onOff = () => (running ? pause() : $('resume').hidden || resume()); if (key === ' ' && e.target.closest?.('button,summary')) return; // the space bar presses what is in focus
  const always = { p: onOff, ' ': onOff, Escape: onOff }, live = { ArrowUp: () => bike.turn(1), ArrowDown: () => bike.turn(-1), ArrowRight: () => bike.pace(5), ArrowLeft: () => bike.pace(-5), t: () => testing && showLab($('lab').hidden), v: () => lookFrom(!first), m: mute, e: () => push(-0.05), h: () => push(0.05), n: onward, '?': () => { pause(); $('keys').open = true; $('keys').scrollIntoView({ block: 'nearest' }); } };
  const k = always[key] || (running && live[key]); if (k && !(e.repeat && always[key])) { e.preventDefault(); k(); hud(); }
});
window.velohaze = { get st() { return st; }, get bike() { return bike; }, get audio() { return audio; }, get rec() { return rec; }, get run() { return run; }, get route() { return route; }, get frames() { return frames; }, lab, look, jump, view, step }; // for testing
if (opts.has('test')) begin(simulatedBike({ heart: true }), true); show(true);
