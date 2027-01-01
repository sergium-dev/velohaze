import { ROUTES, makeRoute, makeCues, cueIndex, offBy, roadAt, stepSpeed, stepFlow, newFlow, clamp, GRACE, STEP } from './world.js';
import { createRenderer } from './render.js';
import { STILL, newCamera, ownPace, poseOf, stepCamera } from './camera.js';
import { createAudio } from './audio.js';
import { simulatedBike, bluetoothBike, heartRateMonitor, heartOf, balanceOf, takeBeats } from './bike.js';
import { TRAINERS, HILLS, newFeel, feelEffort, wheelPower, pedalPower } from './trainer.js';
import { WATCHES } from './watches.js';
import { browserHelp, thisBrowser } from './browsers.js';
import { heartZone, summary, mainZone } from './metrics.js';
import { createRecorder } from './record.js';
import { saveRide, saveRoute, listRoutes, deleteRoute, saveWorkout, listWorkouts, deleteWorkout } from './store.js';
import { createHistory } from './history.js';
import { FORMATS, fileName, slug } from './files.js';
import { SEA, importGpx, trackRoute, decode } from './gpx.js';
import { readPlan } from './plans.js';
import { LEVELS, TOP_HEART, startFtp, topHeart } from './rider.js';
import { BUILT_IN, NO_FTP, guiding, lengthOf, listen, much, newRun, now as nowOn, outcome, placed, ride, seek, skip, spent, stepName, worked } from './workout.js';
import { blocks, freshGuide, hills as drawHills, minutes, preview, showGuide, stepList, stepResults } from './coach.js';
import { feel, guessTime, makeTrip, mostUp, nameOf, tidy, MOST } from './trip.js';
import { STEEP, newLab, riderTurns, createLab, steepRoad } from './lab.js';
import { inventPlaces, namesOf, placesOf } from './near.js';
import { placeAlong, placeOfZone, snowOdds } from './climate.js';
import { CORNER, NUMBERS, USUAL, setNumber, tidyNumbers } from './numbers.js';
import { season, sunAt, hoursOf, lightFor, newWeather, settle, stepWeather, WEATHERS } from './sky.js';
import { getPlace, setPlace, addRide, nowhere } from './place.js';
const $ = (id) => document.getElementById(id);
const SOUNDS = { lofi: 'Lo-fi music', ambient: 'Ambient music', synthwave: 'Synthwave music', nature: 'Nature and bike only', off: 'Off' };
const opts = new URLSearchParams(location.search); // for testing: ?test&ride=stage&at=40000&auto&flow=1

let saved = {}; try { saved = JSON.parse(localStorage.velohaze || '{}'); } catch {}
const save = () => { try { localStorage.velohaze = JSON.stringify({ ...lastRide, custom: customRidden, sound: $('sound').value, trainer: $('trainer').value, hills: $('hills').value, highest: $('highest').value, flat: $('flat').value, climb: $('climb').value, mass: $('mass').value, watch: $('watch').value, maxHr: $('maxHr').value, ftp: $('ftp').value, level: $('level').value, sex: $('sex').value, age: $('age').value, byHeart: $('byHeart').checked, numbers, first, hour: $('showHour').checked }); } catch {} };
// Two roads that aren't in the list of routes: one without an end, and one made to order
const dice = () => 1 + Math.floor(Math.random() * 89999), made = (spec, seed) => ({ ...spec, spec, seed, villages: true, name: nameOf(spec), about: `${spec.up.toLocaleString('en')} m of climbing. ${feel(spec)}, about ${minutes(Math.round(guessTime(spec) / 300) * 300 || 300)}.` });
ROUTES.free = { name: 'Free ride', km: 500, about: 'As long as you like, on a new road every time. You choose the resistance.', up: 7, down: 9, seed: Number(opts.get('seed')) || dice(), endless: true, villages: true };
if (opts.has('test')) ROUTES.steep = STEEP; // only for test rides
ROUTES.custom = made(tidy(saved.custom?.km ?? 20, saved.custom?.up ?? 200), saved.custom?.seed || dice());
let customRidden = saved.custom, customAt = ''; // the road made to order that was last ridden: a kept place belongs to that one, not to one you are still choosing
let lastRide = { route: saved.route, workout: saved.workout ?? '' }, kind = 'first', planId = ''; // what was ridden last; the road and workout chosen now
for (const [id, names] of [['sound', SOUNDS], ['sound2', SOUNDS]]) for (const [k, v] of Object.entries(names)) $(id).append(new Option(v, k));
$('trainer').append(...Object.entries(TRAINERS).map(([k, x]) => new Option(x.name, k))); $('hills').append(...Object.entries(HILLS).map(([k, x]) => new Option(x.name, k))); $('hills').value = 'medium'; $('level').append(new Option('Not set', ''), ...Object.entries(LEVELS).map(([k, x]) => new Option(x.name, k))); $('byHeart').checked = saved.byHeart !== false;
$('watch').append(...WATCHES.map((w) => new Option(w.name, w.id)));
for (const k of ['trainer', 'hills', 'highest', 'flat', 'climb', 'mass', 'maxHr', 'ftp', 'watch', 'level', 'sex', 'age']) if (saved[k]) { const was = $(k).value; $(k).value = saved[k]; if ($(k).tagName === 'SELECT' && $(k).selectedIndex < 0) $(k).value = was; }
$('sound').value = SOUNDS[saved.sound] ? saved.sound : 'lofi';

let numbers = tidyNumbers(saved.numbers);
const homeland = placeOfZone(Intl.DateTimeFormat().resolvedOptions().timeZone); let snowy = 0, snowyAt = -1; // roughly where this device is, and how often rain is snow where you ride
let first = opts.has('first') || !!saved.first; // riding in first person
const shape = document.createElement('canvas');
let noList = false; // this browser has Bluetooth, but switched off
let view, audio = null, bike = null, route, cues, st, running = false, riding = false, last = 0, lock = null, cued = -1, uiAt = 0, frames = 0, rec = null, info = null, testing = false, trend = 0, weather = null, year = null, yearAt = 0, monitor = null, warned = null, run = null, stripOf = null, stripA = 0, stripB = 1, pipped = 0, keepPlace = null; /* run: the workout being ridden, or null */
const lab = newLab(), speedo = { at: 0, n: 0, cost: 0, fps: 0, each: 0 }; // a test ride: extra controls, and nothing about it is saved
try { view = createRenderer($('view')); } catch (e) { $('pitch').textContent = e.message; for (const b of $('menu').querySelectorAll('button')) b.disabled = true; throw e; }

const number = (id, lo, hi, or) => { const v = Number($(id).value); return $(id).value !== '' && Number.isFinite(v) ? clamp(v, lo, hi) : or; };
const trainer = () => TRAINERS[$('trainer').value], topLevel = () => Math.round(number('highest', 3, 100, 11));
const knobs = () => { const top = topLevel(), flat = Math.round(number('flat', 1, top - 1, Math.max(1, Math.round(top * 0.36)))); return { flat, climb: Math.round(Math.max(flat + 1, number('climb', 2, top, Math.round(top * 0.73)))) }; };
const wants = () => (trainer().numbered ? { ...knobs(), low: 1, max: bike?.max ?? topLevel() } : { ...HILLS[$('hills').value], max: 11 }); // what the land asks for on the flat, on a climb and going down
function sumUp() {
  const T = trainer(), { flat, climb } = knobs(), typed = Number($('climb').value), wrong = T.numbered && $('climb').value !== '' && typed <= flat, over = T.numbered && !wrong && (typed > topLevel() || Number($('flat').value) >= topLevel());
  $('pitch').textContent = `${T.call} to match the land. Get it right and the haze lifts.`; $('trainerSum').textContent = `${T.name}. ${T.numbered ? `Level ${flat} on the flat, ${climb} on a climb` : `${HILLS[$('hills').value].name} hills`}`; $('trainerAbout').textContent = T.about; $('numbered').hidden = !T.numbered; $('effort').hidden = T.numbered;
  $('climb').setAttribute('aria-invalid', String(wrong)); const say = wrong ? `The climb level has to be higher than ${flat}, so rides will use ${climb}.` : over ? `Your bike goes up to ${topLevel()}, so rides will use ${flat} on the flat and ${climb} on a climb.` : ''; if ($('knobMsg').textContent !== say) $('knobMsg').textContent = say;
}
let topWas = topLevel(); function newTop() { const top = topLevel(); if (top === topWas) return; for (const id of ['flat', 'climb']) if ($(id).value !== '') $(id).value = clamp(Math.round(Number($(id).value) * top / topWas), 1, top); topWas = top; } // a bike that counts further keeps the same feel
const body = () => ({ maxHr: number('maxHr', 120, 220, null), ftp: number('ftp', 50, 500, null) });
// What workouts go by: the rider's own numbers, or guesses from what they told us. Guesses are only for workouts. They never reach the history
const planFor = () => { const you = { level: $('level').value, sex: $('sex').value, age: number('age', 10, 100, null), mass: number('mass', 30, 200, 75) }, { ftp, maxHr } = body(), guess = startFtp(you), top = topHeart(you); return { ftp: ftp || guess, guessed: !ftp && !!guess, maxHr: maxHr || top, byHeart: $('byHeart').checked }; };
function sayYou() { const s = planFor(); $('youSay').textContent = `Workouts go by an FTP of ${s.ftp || NO_FTP} W${s.guessed ? ', a guess' : s.ftp ? '' : ' until you choose'}${s.byHeart ? `, and a highest heart rate of ${s.maxHr || TOP_HEART}${body().maxHr ? '' : ', a guess'}` : ''}.`; }
$('zoneSet').oninput = () => { sayYou(); save(); }; sumUp(); $('trainerSet').oninput = () => { sumUp(); save(); }; $('highest').onchange = () => { newTop(); sumUp(); save(); }; $('knobTip').hidden = !!saved.route;
let places; try { places = localStorage; } catch { places = { getItem: () => null, setItem() { throw new Error('blocked'); } }; }
const keeps = () => !testing && !opts.has('at');
const resumes = (k) => keeps() && !ROUTES[k].endless; // test rides, ?at= and free rides don't keep a place
const asks = (k = route.kind) => !ROUTES[k].endless; // a free ride leaves the resistance to you: no prompts, no gates, and the haze lifts as you ride
const known = (k) => (!resumes(k) || (k === 'custom' && keyOf(k) !== customAt) ? null : getPlace(places, k, ROUTES[k].km * 1000));
const placeOn = (k) => ($('where').value === '0' ? null : known(k));
const km = (m) => (Math.floor(m / 100) / 10).toFixed(1); // rounded down, so it never says a stage is finished early
const build = (k) => { const R = ROUTES[k]; return R.slopes ? steepRoad(k, R) : R.track ? trackRoute(k, R.track, R.seed) : R.spec ? makeTrip(k, R.spec, R.seed) : makeRoute(k); }, keyOf = (k) => [k, ROUTES[k].seed, ROUTES[k].km, ROUTES[k].spec?.up].join();
const far = (m) => String(+(m / 1000).toFixed(1));
async function settlePlaces(r) { // the real landmarks beside a GPX route, and the names of its towns, from the list that comes with the app
  try { const near = await placesOf(ROUTES[r.kind].track); if (!near || r.near) return; r.near = near; r.names = namesOf(near); if (route === r) view.setRoute(r); } catch { /* offline, and the list was never opened before: the ride just has no landmarks */ }
}
function sayPlace() { // names of villages, passes and landmarks as you come to them
  const all = route.names; if (!all) return; if (route.named === null) { route.named = all.findIndex((x) => x[0] >= st.s - 1); if (route.named < 0) route.named = all.length; } let name = null; while (route.named < all.length && all[route.named][0] <= st.s) name = all[route.named++][1]; if (name) toast(name, 4000);
}
function reset(kind) {
  if (route?.key !== keyOf(kind)) route = Object.assign(build(kind), { key: keyOf(kind) }); if (ROUTES[kind].villages && !route.near) { const { villages, seed } = ROUTES[kind]; route.near = inventPlaces(route, villages === true ? [50, 42, 46][seed % 3] : villages); /* other roads look like one region or another */ route.names = namesOf(route.near); } view.setRoute(route); if (route.real && !route.near) settlePlaces(route); route.named = null;
  cues = makeCues(route, wants());
  const from = placeOn(kind);
  st = { s: opts.has('at') ? clamp(Number(opts.get('at')) || 0, 0, route.length - 50) : from ? from.s : 0, before: from || nowhere(), v: 0, u: 1.1, lean: 0, crank: 0, time: 0, light: null, weather: null, flow: 0.15, cues, cueI: 0, f: newFlow(), ride: 0, joules: 0, up: 0, down: 0, start: 0, power: 0, shift: { x: 0, y: 0, z: 0 }, camera: newCamera(), pose: STILL };
  weather = null; skies(0); st.start = st.s; st.cueI = cueIndex(cues, st.s); st.f.cue = st.cueI; cued = -1; if (opts.has('flow')) st.f.flow = Number(opts.get('flow')); drawProfile();
}
kind = ROUTES[opts.get('ride') ?? lastRide.route] ? opts.get('ride') ?? lastRide.route : 'first'; customAt = keyOf('custom'); const begins = kind; reset(kind);

// The menu is three screens: connect, choose a ride, and settings. Each has its own address, such as #ride, so the browser's Back button works too.
const SCREENS = ['connect', 'ride', 'settings'], OLD = ['ready', 'routes', 'distance', 'workouts']; let screen = 'connect', focusOn = null; // OLD: addresses from before, which are all on the ride screen now
const home = () => (bike ? 'ride' : 'connect'); // connecting comes first
// Settings remembers, in the browser's own history, which screen it was opened from. So Back and Forward always agree with it. After a reload, that is forgotten
const visit = Math.random(), openedFrom = () => (history.state?.visit === visit && history.state.from) || home();
const go = (name, focus = null, from = null) => { focusOn = focus; if (location.hash.slice(1) !== name) history.pushState({ visit, from }, '', `#${name}`); show(); };
function show(quiet = false) {
  const was = !$('history').hidden; showHistory(); if (riding || !$('history').hidden) return; const want = location.hash.slice(1); screen = SCREENS.includes(want) ? want : OLD.includes(want) ? 'ride' : home(); for (const s of SCREENS) $(s).hidden = s !== screen; $('bar').hidden = screen === 'settings';
  draw(); if (quiet === true) return; if (was && screen !== 'settings') { $('toHistory').focus(); return; } $(screen).querySelector('.scroll').scrollTop = 0; const at = $(focusOn) || $(`${screen}Title`); at.focus(); focusOn = null;
}
const draw = () => ({ connect: showConnect, ride: showRide, settings() { sumUp(); sayYou(); } })[screen]();
let viaRide = false; // the connect screen was opened from the ride screen, so there is something to go back to
$('backSettings').onclick = () => go(openedFrom()); $('backConnect').onclick = () => { viaRide = false; go('connect'); }; $('backRide').onclick = () => go('ride');
$('toSettings').onclick = () => go('settings', null, screen); $('setTrainer').onclick = () => go('settings', 'trainer', 'connect'); $('setFtp').onclick = () => go('settings', body().ftp ? 'ftp' : 'level', 'ride');
$('toConnect').onclick = $('connectFirst').onclick = () => { viaRide = true; go('connect'); }; $('next').onclick = () => go('ride');
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !riding && $('history').hidden && screen === 'settings') { if (e.target.matches?.('select,input[type=number]')) e.target.blur(); else $('backSettings').click(); } }); // the first press only leaves the field

// Choosing a ride
let mine = []; const planOf = (id, k = kind) => (id === 'route' ? ROUTES[k].workout : [...BUILT_IN, ...mine].find((w) => w.id === id)) || null; // workouts: ready-made ones, files the rider has added, and one written into the chosen route's GPX file
function fill(list, groups, value) { // a drop-down menu from [[heading, [[value, text], ...]], ...]
  list.replaceChildren(...groups.filter(([, all]) => all.length).flatMap(([name, all]) => { const os = all.map(([v, text]) => new Option(text, v)); if (!name) return os; const g = document.createElement('optgroup'); g.label = name; g.append(...os); return [g]; })); list.value = value;
}
function bin(b, name, remove) { b.hidden = !name; if (b.dataset.name !== name) { b.dataset.name = name; b.textContent = `Delete ${name}`; } b.onblur = () => { b.textContent = `Delete ${name}`; }; b.onclick = () => { if (b.textContent.startsWith('Delete')) b.textContent = `Sure? Press again to delete ${name}`; else { b.dataset.name = ''; remove(); } }; } // asks once more
function chooseRoad(k) { clearTimeout(tripTimer); tripTimer = 0; kind = k; $('where').value = 'on'; if (ROUTES[k].workout) planId = 'route'; else if (planId === 'route') planId = ''; reset(k); showRide(); } // a route's own workout comes with it
// Adding a file is the last thing in each list. A browser that won't open its file window from a list gets a button to press instead
function addFrom(list, value, input, button) { list.value = value; if (navigator.userActivation && !navigator.userActivation.isActive) { $(button).hidden = false; $(button).focus(); } else $(input).click(); setTimeout(() => { if (list.value === 'add') list.value = value; }, 400); }
$('gpx').oncancel = $('planFile').oncancel = () => showRide(); // closed without choosing: the lists go back to what was chosen
$('road').onchange = (e) => (e.target.value === 'add' ? addFrom(e.target, kind, 'gpx', 'addGpx') : chooseRoad(e.target.value)); $('where').onchange = () => reset(kind); $('plan').onchange = (e) => { if (e.target.value === 'add') return addFrom(e.target, planId, 'planFile', 'addPlan'); planId = e.target.value; showRide(); };
function showRide() {
  const all = Object.entries(ROUTES).filter(([, R]) => !R.endless && !R.spec && !R.slopes), line = ([k, R]) => [k, `${R.name}, ${far(R.km * 1000)} km`], R = ROUTES[kind], p = known(kind), w = planOf(planId), long = (x) => [x.id, `${x.name}, ${minutes(lengthOf(x))}`];
  fill($('road'), [['Made for you', [['free', 'Free ride, no end'], ['custom', 'Set your distance']]], ['Stages', all.filter(([, x]) => !x.track).map(line)], ['Your GPX routes', [...all.filter(([, x]) => x.track).map(line), ['add', 'Add a GPX route…']]]], kind);
  $('tripBox').hidden = $('otherRoad').hidden = !R.spec; if (R.spec) for (const [id, v] of [['tripKm', R.spec.km], ['tripUp', R.spec.up]]) if (document.activeElement !== $(id) && !tripTimer) $(id).value = v;
  $('roadAbout').textContent = [tripSays(), R.about, R.track && !R.track.fixes ? 'Add the file again to see its landmarks.' : ''].filter(Boolean).join(' '); $('roadView').hidden = !!R.endless; if (!R.endless) drawHills($('roadView'), route); bin($('dropRoad'), R.track ? R.name : '', () => dropRoute(kind));
  $('whereBox').hidden = !p; if (p) $('where').options[0].textContent = `Continue from ${km(p.s)} km`; else $('where').value = 'on';
  if (!w) planId = ''; fill($('plan'), [['', [['', ROUTES[kind].endless ? 'No workout, just ride' : 'No workout, just match the land']]], ['In this route', R.workout ? [['route', R.workout.name]] : []], ['Ready-made', BUILT_IN.map(long)], ['Your workouts', [...mine.map(long), ['add', 'Add a workout file…']]]], planId); showPlan(w); bin($('dropPlan'), mine.includes(w) ? w.name : '', () => dropPlan(w)); gearBox();
}
function showPlan(w) { const { ftp, guessed, byHeart } = planFor();
  $('planBox').hidden = !w; if (!w) { $('planAbout').textContent = ''; return; } const many = `${w.steps.length} step${w.steps.length > 1 ? 's' : ''}`, along = placed(w);
  $('planAbout').textContent = `${w.about ? `${w.about} ` : ''}${along ? `${many} along the route.` : `${many}.`}${!along && route.length / 6.5 < lengthOf(w) ? ' This road is shorter than the workout, so it will start again at the end.' : ''}`;
  $('planFtp').hidden = !w.steps.some((s) => s.power?.unit === 'ftp'); $('planFtp').firstChild.textContent = guessed ? `Targets suit your level: an FTP of about ${ftp} W.` : ftp ? `Targets are set from your FTP of ${ftp} W.` : `Targets assume an FTP of ${NO_FTP} W.`; $('setFtp').textContent = ftp ? 'Change it' : 'Choose your level';
  $('planHeart').hidden = !byHeart || !w.steps.some((s) => s.power); $('planHeart').textContent = (bike ? heart() : monitor) ? 'They follow your heart rate as you ride.' : 'With a heart rate monitor, they also follow your heart.';
  $('planSteps').replaceChildren(...stepList(w, ftp || NO_FTP)); preview($('planView'), w, ftp || NO_FTP, route.length);
}
// A road made to order follows what you type
let tripTimer = 0; const typed = (id) => Number($(id).value);
function tripSays() { if (kind !== 'custom' || !tripTimer) return ''; const { km, up } = ROUTES.custom.spec, a = typed('tripKm'), b = typed('tripUp'); return a > MOST.km ? `The longest ride is ${MOST.km} km.` : a < 1 ? 'The shortest ride is 1 km.' : b > up + 1 ? `The most that fits in ${km} km is ${up.toLocaleString('en')} m, so that's what you'll get.` : ''; }
function makeRoad(seed = ROUTES.custom.seed) { const spec = tidy(typed('tripKm'), typed('tripUp')); ROUTES.custom = made(spec, seed); $('tripUp').max = mostUp(spec.km); reset('custom'); showRide(); }
const tripDone = () => { if (!tripTimer) return; clearTimeout(tripTimer); makeRoad(); tripTimer = 0; for (const [id, k] of [['tripKm', 'km'], ['tripUp', 'up']]) $(id).value = ROUTES.custom.spec[k]; };
$('tripBox').oninput = () => { clearTimeout(tripTimer); tripTimer = setTimeout(makeRoad, 200); }; $('tripBox').onchange = (e) => { if (e.target.id === 'tripUp' || typed('tripUp') <= mostUp(typed('tripKm'))) tripDone(); }; $('otherRoad').onclick = () => { tripDone(); makeRoad(dice()); };

$('addPlan').onclick = () => $('planFile').click(); $('planFile').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await addFiles(fs); };
async function dropPlan(w) { try { await deleteWorkout(w.id); mine = mine.filter((x) => x !== w); if (planId === w.id) planId = ''; showRide(); $('planMsg').textContent = `${w.name} deleted. Rides you did with it are kept.`; $('plan').focus(); } catch (e) { $('planMsg').textContent = `Couldn't delete the workout: ${e.message}`; } }
async function addPlan(text, name) { const w = readPlan(text, name); planId = w.id; if (mine.some((x) => x.id === w.id)) return `${w.name} is already in your list.`; mine.unshift(w); try { await saveWorkout({ ...w, added: Date.now() }); } catch (e) { return `${w.name} couldn't be saved, so it will be gone after a reload: ${e.message}`; } return `${w.name} added.`; }
if (opts.has('workout') || lastRide.route) planId = opts.get('workout') ?? lastRide.workout;
listWorkouts().then((all) => { mine = [...mine.filter((w) => !all.some((x) => x.id === w.id)), ...all.reverse()]; if (planId === '' && kind === begins && !opts.has('workout')) planId = lastRide.workout; if (!riding) draw(); }, (e) => { $('planMsg').textContent = `Your added workouts can't be opened: ${e.message}`; });

// Routes made from GPX files. They stay in this browser and are never uploaded anywhere.
function listRoute(r) { // r = what importGpx gives
  if (ROUTES[r.id]) { if (r.workout) ROUTES[r.id].workout = r.workout; if (!ROUTES[r.id].track.fixes && r.track.fixes) { Object.assign(ROUTES[r.id].track, { spots: r.track.spots, fixes: r.track.fixes }); if (route?.kind === r.id) settlePlaces(route); } return; }
  ROUTES[r.id] = { name: r.name, km: r.track.length / 1000, about: `${Math.round(r.climb).toLocaleString('en')} m of climbing, from a GPX file`, seed: r.seed, track: r.track, workout: r.workout };
}
async function addFiles(files) {
  if (riding) return; const said = [], plan = (f) => /\.(zwo|erg|mrc|fit)$/i.test(f.name), box = $([...files].every(plan) ? 'planMsg' : 'gpxMsg'); $('gpxMsg').textContent = $('planMsg').textContent = ''; box.textContent = 'Reading…'; go('ride'); await new Promise((r) => setTimeout(r, 30));
  for (const f of files) try {
    if (/\.fit$/i.test(f.name)) throw new Error('FIT files can\'t be read. Export the workout as .zwo, .erg or .mrc instead.'); if (plan(f)) { said.push(await addPlan(decode(await f.arrayBuffer()), f.name)); continue; }
    const r = importGpx(await f.arrayBuffer(), f.name), had = !!ROUTES[r.id]?.track.fixes; /* routes added before the app knew about landmarks are saved again, with their places */ listRoute(r); chooseRoad(r.id);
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
  try { await deleteRoute(k); setPlace(places, k, null); const { name } = ROUTES[k]; delete ROUTES[k]; if (kind === k) chooseRoad('first'); $('gpxMsg').textContent = `${name} deleted. Rides you did on it are kept.`; $('road').focus(); } catch (e) { $('gpxMsg').textContent = `Couldn't delete the route: ${e.message}`; }
}
listRoutes().then((all) => { all.forEach(listRoute); const want = opts.get('ride') || lastRide.route; if (!riding && kind === begins && ROUTES[want]?.track) { kind = want; planId = opts.get('workout') ?? lastRide.workout; reset(kind); } if (!riding) draw(); }, (e) => { $('gpxMsg').textContent = `Your added routes can't be opened: ${e.message}`; });

// The sun follows this device's clock. The weather starts at random and drifts. A test ride, or ?hour=21&weather=rain, can hold either still.
function heldHour() { if (testing && lab.hour !== null) return lab.hour; const h = opts.has('hour') ? Number(opts.get('hour')) : NaN; return h >= 0 && h <= 24 ? h : null; }
function heldWeather() { return testing && lab.weather ? lab.weather : WEATHERS[opts.get('weather')] ? opts.get('weather') : null; }
function snowHere(now) { // a GPX route has its own place and heights. Other roads get the climate of the device's time zone
  const track = ROUTES[route.kind].track, at = placeAlong(track?.spots, st.s); return snowOdds(at ? { ...at, height: track.flat ? undefined : roadAt(route, st.s).y + SEA } : homeland, now);
}
function skies(dt) {
  const now = new Date(); if (!year || now - yearAt > 6e5) { year = season(now); yearAt = now; } if (!weather || st.time - snowyAt > 5 || st.time < snowyAt) { snowy = snowHere(now); snowyAt = st.time; }
  const held = heldWeather(); weather ||= newWeather(snowy); if (held && weather.kind !== held) settle(Object.assign(weather, { kind: held })); if (!held) stepWeather(weather, dt, snowy);
  st.hour = heldHour() ?? hoursOf(now); st.weather = weather; st.light = lightFor(sunAt(st.hour, year), weather); st.first = first;
}
function step(dt) {
  st.time += dt; st.level = bike ? bike.level : null; st.signs = !trainer().numbered; const road = roadAt(route, st.s);
  if (running) {
    if (testing) bike.watts = lab.watts;
    if (bike.simulated && riderTurns(testing ? lab.rider : opts.has('auto') ? 'ready' : 'me', st.f.since)) { if (!guiding(run)) bike.level = cues[st.cueI].level; else { const cad = nowOn(run).target.cad; bike.level = run.want ?? bike.level; bike.wantCadence = cad ? (cad[0] + cad[1]) / 2 : 85; } }
    bike.tick(dt); feelBike(dt); const surface = cues[st.cueI].surface, y0 = road.y, s0 = st.s, flow0 = st.f.flow;
    st.v = stepSpeed(st.v, bike.power, road.grade, number('mass', 30, 200, 75) + 10, dt, surface); if (route.limit) st.v = Math.min(st.v, route.limit[Math.min(Math.round(st.s / STEP), route.n - 1)]); // nobody takes a hairpin at 60: you brake for it, as on a real descent
    st.s = Math.min(route.length, st.s + st.v * dt); st.cueI = cueIndex(cues, st.s); sayPlace();
    const moving = st.v > 0.3 || bike.cadence > 5, rise = roadAt(route, st.s).y - y0; if (moving) { st.ride += dt; st.joules += bike.power * dt; } st.up += Math.max(0, rise); st.down += Math.max(0, -rise);
    if (run && !run.done) coach(dt); const own = guiding(run), turning = own ? { level: run.fits ? 0 : 1 + (run.want !== null && offBy(bike.level ?? run.want, run.want, bike.max) > 1), target: 0, cue: `step ${run.i}` } : !asks() ? { level: 0, target: 0, cue: 0 } : { level: bike.level, target: cues[st.cueI].level, max: bike.max, cue: st.cueI }; st.cues = own || !asks() ? [] : cues; // no gates on the road while the workout, or nobody, sets the knob
    stepFlow(st.f, { ...turning, speed: st.v, pedalling: bike.cadence > 15 || bike.power > 30 }, st.s - s0, dt);
    trend = st.f.flow - flow0; if (testing && lab.haze !== null) st.f.flow = st.flow = lab.haze;
    rec.tick(dt, moving); // standing still pauses the recording
    if (st.s >= route.length && run && !run.done && !placed(run.workout)) { // the road is shorter than the workout: ride it again. The recording carries on from where it was
      const a = roadAt(route, route.length), b = roadAt(route, 0); for (const k of ['x', 'y', 'z']) st.shift[k] += a[k] - b[k]; st.start -= st.s; st.s = 0; st.cueI = 0; route.named = null; toast('End of the road. Starting it again');
    }
    if (st.s >= route.length) { st.over = true; if (resumes(route.kind)) setPlace(places, route.kind, null); finish(); }
  }
  st.flow += (st.f.flow - st.flow) * Math.min(1, dt * 0.8); st.power += ((bike ? bike.power : 0) - st.power) * Math.min(1, dt * 1.5);
  st.crank = (st.crank + (running ? bike.cadence : 0) * 2 * Math.PI / 60 * dt) % (Math.PI * 200);
  const bend = (roadAt(route, st.s + 12).heading - road.heading) / 12; st.lean += (clamp(Math.atan(bend * st.v * st.v / 9.81), -0.5, 0.5) - st.lean) * Math.min(1, dt * 2.5);
  st.u = 1.1 + Math.sin(st.s * 0.021) * 0.25;
  if (running) { stepCamera(st.camera, { watts: bike.power, pace: ownPace({ ftp: body().ftp, mass: number('mass', 30, 200, 75) }), grade: road.grade, cadence: bike.cadence }, dt); st.pose = calm.matches ? STILL : poseOf(st.camera, st); } // it holds still while paused, and always for people who ask their device for less motion
}

// What the bike doesn't say itself: a guess at the power if it sends none, and the effort where there are no numbers to read
function feelBike(dt) {
  const b = bike, T = trainer(), rolls = b.wheelSpeed !== null; if (b.simulated) return; b.estimated = !b.sendsPower && b.heardAt > 0 && performance.now() - b.heardAt > 3000; b.feels = !T.numbered && (b.sendsPower || rolls);
  if (b.estimated) b.power = T.geared && rolls ? wheelPower(b.wheelSpeed) : pedalPower(b.level ?? wants().flat, b.max, b.cadence); if (b.feels) b.level = feelEffort((b.felt ||= newFeel()), b, wants().low, dt);
}
function fitBike(b) { // the bike's own range of levels wins over the one in Settings
  if (!trainer().numbered) { b.max = 11; return; } if (b.ownMax && b.ownMax !== topLevel()) { $('highest').value = b.ownMax; newTop(); sumUp(); save(); } b.max = b.ownMax ?? topLevel();
}
function coach(dt) { // moves the workout on. The clock waits whenever you stop pedalling
  const was = nowOn(run)?.target?.mid ?? 0, fresh = ride(run, dt, { s: st.s, power: bike.power, cadence: bike.cadence, level: bike.level, max: bike.max, moving: bike.cadence > 5 || bike.power > 10 }), c = nowOn(run), real = !testing || lab.rate === 1;
  if (run.done) { run.overAt = performance.now(); audio?.chime(true); drawProfile(); } else if (fresh) { pipped = 0; if (run.i || c.step) audio?.chime((c.target?.mid ?? 0) >= was); }
  const by = bike.cadence > 5 || bike.power > 10 ? listen(run, dt, heart()?.bpm ?? null) : 0; /* resting changes nothing */ if (by) toast(`Heart rate ${by < 0 ? 'high: targets down' : 'low: targets up'} to ${Math.round(much(run) * 100)}%`, 5000);
  if (c && real && c.unit === 's' && c.next && c.left <= 3 && Math.ceil(c.left) !== pipped) { pipped = Math.ceil(c.left); audio?.pip(); }
}
const heart = () => (testing && lab.heart !== null ? { bpm: lab.heart, from: null } : heartOf(monitor, bike)); // { bpm, from } or null
// The heart rate monitor. It stays connected between rides, and its box moves between the menu and the pause screen.
let heartSays = '';
function heartBox() {
  bikeBox(); if (!navigator.bluetooth) return; $('heart').hidden = false; const h = heartOf(monitor, null), m = monitor;
  const say = heartSays || (!m ? 'Optional: a chest strap, armband or watch' : m.lost ? `Couldn't find ${m.name}` : !m.connected ? `Lost ${m.name}. Reconnecting…` : `${m.name}: ${h ? `${h.bpm} bpm` : 'waiting for a beat'}${m.battery === null ? '' : `, battery ${m.battery}%`}`);
  if ($('heartState').textContent !== say) $('heartState').textContent = say; const go = !m ? 'Connect' : m.lost ? 'Reconnect' : 'Disconnect'; if ($('heartGo').textContent !== go) $('heartGo').textContent = go;
}
async function pair(all) {
  const bs = [$('heartGo'), $('heartAll')]; for (const b of bs) b.disabled = true; heartSays = ''; const soon = setTimeout(() => { heartSays = 'Choose your monitor. Wear it so it wakes up.'; heartBox(); }, 300); heartBox();
  try { monitor = await heartRateMonitor(all, () => heartBox(), (name) => { clearTimeout(soon); heartSays = `Connecting to ${name}. If your watch asks, accept it there.`; heartBox(); }); heartSays = ''; $('watchHelp').open = false; $('heartAll').hidden = true; }
  catch (e) { heartSays = e.name === 'NotFoundError' ? 'No monitor chosen.' : e.notSharing || e.ready ? e.message : `Couldn't connect: ${e.message}`; if (e.notSharing || e.name === 'NotFoundError') $('watchHelp').open = true; $('heartAll').hidden = false; }
  clearTimeout(soon); for (const b of bs) b.disabled = false; heartBox();
}
$('heartGo').onclick = async () => { heartSays = ''; const m = monitor; if (!m) return pair(false); if (!m.lost) { m.stop(); monitor = null; heartBox(); return; } $('heartGo').disabled = true; m.lost = false; await m.reconnect(); $('heartGo').disabled = false; heartBox(); };
$('heartAll').onclick = () => pair(true); heartBox();
if (!$('watch').value) $('watch').value = WATCHES[0].id; /* a make that is no longer listed */
const steps = () => $('watchSteps').replaceChildren(...WATCHES.find((w) => w.id === $('watch').value).steps.map((s) => Object.assign(document.createElement('li'), { textContent: s })));
$('watch').onchange = () => { steps(); save(); }; steps();
function hudHeart() {
  const h = heart(), m = monitor, shown = !!(h || m || bike.heartAt > 0), low = [m, bike].find((x) => x?.connected && x.battery !== null && x.battery < 20), z = heartZone(h?.bpm, body().maxHr);
  $('heartRow').hidden = !shown; put('bpm', h ? String(h.bpm) : '–');
  $('zone').hidden = !z; put('zone', `Z${z}`); $('zone').className = `tag${z >= 4 ? ' hard' : ''}`;
  const note = m && !m.connected ? (m.lost ? 'lost' : 'reconnecting') : low && low === m ? `${m.battery}% left` : ''; $('heartNote').hidden = !note; put('heartNote', note); $('heartNote').title = low === m && note ? 'Heart rate monitor battery' : '';
  if (low && warned !== low) { warned = low; toast(`${low.name}: battery at ${low.battery}%`); }
}

// Which numbers are at the top, and in what order. The choice is in Settings and on the pause screen
function showNumbers() { const cells = new Map([...document.querySelectorAll('[data-num]')].map((c) => [c.dataset.num, c])); for (const [k, c] of cells) c.classList.toggle('off', !numbers.includes(k)); numbers.forEach((k, i) => { if (k) $(i < CORNER ? 'nums' : 'corner').append(cells.get(k)); }); $('numbersList').querySelectorAll('select').forEach((x, i) => { x.value = numbers[i]; }); $('usualNumbers').hidden = numbers.join() === USUAL.join(); }
$('numbersList').append(...numbers.flatMap((_, i) => { const row = document.createElement('label'), n = document.createElement('span'), x = document.createElement('select'); const low = i >= CORNER, at = low ? i - CORNER + 1 : i + 1; n.textContent = at; x.setAttribute('aria-label', `${low ? 'Bottom left' : 'Top'} ${at}`); x.append(new Option('Nothing', ''), ...Object.entries(NUMBERS).map(([k, name]) => new Option(name, k))); x.onchange = () => { numbers = setNumber(numbers, i, x.value); showNumbers(); save(); }; row.append(n, x); return at > 1 ? [row] : [Object.assign(document.createElement('h4'), { textContent: low ? 'Bottom left' : 'Top, from left to right' }), row]; }));
$('showHour').checked = !!saved.hour; const wall = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }), tellTime = () => { $('hour').hidden = !$('showHour').checked; if (!$('hour').hidden) put('hour', wall.format(new Date())); }; // 12 or 24 hours, as the device has it
$('showHour').onchange = () => { tellTime(); save(); };
$('usualNumbers').onclick = () => { numbers = [...USUAL]; showNumbers(); save(); $('numbersList').querySelector('select').focus(); }; showNumbers();
const put = (id, v) => { if ($(id).textContent !== v) $(id).textContent = v; };
const clock = (t) => { const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(Math.floor(t) % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
function hud() {
  const g = roadAt(route, st.s).grade, now = cues[st.cueI], nx = cues[st.cueI + 1], lv = bike.level, T = trainer(), own = guiding(run), want = own ? (run.fits ? lv : run.want) : asks() ? now.level : null, live = !!run && (!run.done || performance.now() - run.overAt < 12000), off = (to) => offBy(lv, to, bike.max) > 0, fits = lv !== null && want !== null && !off(want);
  $('sim').hidden = !bike.simulated && (bike.sendsLevel || bike.feels || !(performance.now() - bike.heardAt > 5000 && bike.heardAt)); // a bike that doesn't say its level: the rider does
  put('speed', String(Math.round(st.v * 3.6))); put('power', String(Math.round(st.power))); put('cad', String(Math.round(bike.cadence)));
  put('dist', (st.s / 1000).toFixed(1)); put('land', st.v <= 0.25 && !live ? 'Pedal to lift the haze' : ''); { const n = Math.round(g); put('slope', `${Math.abs(n)}%`); put('slopeWay', n > 0 ? 'uphill' : n < 0 ? 'downhill' : 'flat'); }
  { const endless = ROUTES[route.kind].endless, secs = Math.max(1, st.ride); put('total', endless ? 'km' : `of ${far(route.length)} km`); put('togo', ((endless ? st.s : route.length - st.s) / 1000).toFixed(1)); put('togoWord', endless ? 'km' : 'km left'); /* a road without an end counts up */ put('climbed', String(Math.round(st.up))); put('avgPower', String(Math.round(st.joules / secs))); put('avgSpeed', ((st.s - st.start) / secs * 3.6).toFixed(1)); put('perKg', (st.power / number('mass', 30, 200, 75)).toFixed(1)); } put('clock', clock(st.ride));
  const n = bike.max, el = $('cells'), gauge = n > 16; // one bar per level, or a single gauge when there are too many levels to count
  if (el.dataset.n !== String(n)) { el.dataset.n = n; el.replaceChildren(...Array.from({ length: gauge ? 2 : n }, (_, i) => { const c = document.createElement('i'); if (!gauge) c.style.height = 30 + 70 * i / (n - 1) + '%'; return c; })); }
  if (gauge) { const [fill, mark] = el.children; fill.className = 'on'; fill.style.width = `${(lv ?? 0) / n * 100}%`; mark.className = 'want'; mark.style.left = `${(want ?? -9) / n * 100}%`; }
  else [...el.children].forEach((c, i) => { c.className = (lv !== null && i < lv ? 'on' : '') + (i + 1 === want ? ' want' : ''); });
  el.className = (gauge ? 'gauge' : '') + (fits ? ' ok' : '');
  hudHeart(); tellTime();
  put('knobText', bike.lost ? 'Bike lost. Pause to reconnect' : !bike.connected ? 'Reconnecting…' : lv === null ? (T.numbered ? 'Tell me your level with − and +' : 'Pedal, so it can feel your effort') : !T.numbered ? (fits ? 'Just right' : want === null ? 'Your own pace' : lv < want ? 'Too light' : 'Too heavy') : want === null ? `Level ${lv}` : fits ? `Level ${lv}: just right` : `Level ${lv} → ${want}`);
  // what to say at the top: the next change if it is close, otherwise a reminder if the knob is wrong
  const away = nx ? nx.s - st.s : 1e9, soon = nx && nx.s <= route.length && away / Math.max(st.v, 2.5) < 15, c = $('cue'); let to = null, sub = '';
  if (own || !asks()) { /* the workout says what to do, or nobody does */ } else if (soon && off(nx.level)) { to = nx.level; sub = `in ${Math.max(5, Math.round(away / 5) * 5)} m` + (nx.surface === 'gravel' ? ', gravel ahead' : ''); }
  else if (!soon && lv !== null && off(want) && st.f.since > 3) { to = want; sub = st.f.since > GRACE ? 'to lift the haze' : 'to match the land'; }
  c.hidden = to === null || !running || live; let say = ''; $('guide').hidden = !live; $('hud').classList.toggle('guided', live);
  if (live) { const heard = showGuide(run, { level: lv, cadence: bike.cadence, trainer: T, land: to === null ? '' : `${T.turn(to > (lv ?? want), to)} ${sub}`, t: performance.now() }); say = heard; }
  if (!c.hidden) {
    const up = to > (lv ?? want), [line, dist] = c.children, turn = T.turn(up, to), by = lv === null || !T.numbered ? '' : `(${up ? '+' : '−'}${Math.abs(to - lv)})`; say = turn; c.className = up ? 'up' : 'down';
    if (line.children[0].textContent !== turn) line.children[0].textContent = turn; if (line.children[1].textContent !== by) line.children[1].textContent = by; if (dist.textContent !== sub) dist.textContent = sub;
    if (soon && cued !== st.cueI) { cued = st.cueI; if (audio) audio.chime(up); }
  }
  put('say', say); // screen readers hear each change once, not every 5 m
  $('reconnect').hidden = !bike.lost || !!st.over || $('resume').hidden;
  if (stripOf !== strip() || stripA !== span()[0]) drawProfile(); const p = $('profile'), k = p.getContext('2d'), x = Math.round((stripOf ? spent(run) / lengthOf(run.workout) : (st.s - stripA) / (stripB - stripA)) * p.width); k.clearRect(0, 0, p.width, p.height); k.drawImage(shape, 0, 0);
  if (x > 0) k.drawImage(shape, 0, p.height, x, p.height, 0, 0, x, p.height); // the part already ridden
  if (!stripOf && asks() && nx && nx.s <= route.length) { k.fillStyle = '#fbf1df'; k.fillRect(Math.round((nx.s - stripA) / (stripB - stripA) * p.width), p.height - 12, 2, 12); } // the next change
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
  if (!testing || st.over) return; const to = clamp(s, 0, route.length - 1); st.start += to - st.s; st.s = to; route.named = null; st.cueI = cueIndex(cues, to); st.f.cue = st.cueI; st.f.since = 0; cued = -1; hud(); panel.update();
}
const look = () => { const c = cues[st.cueI]; return { route, s: st.s, v: st.v, power: bike ? bike.power : 0, watts: bike ? bike.power : 0, heart: heart()?.bpm ?? 72, grade: roadAt(route, st.s).grade, surface: c.surface, mass: number('mass', 30, 200, 75) + 10, level: bike ? bike.level : 4, want: guiding(run) ? run.want ?? c.level : c.level, haze: st.flow, hour: st.hour, year, weather: st.weather, trend, since: st.f.since, fps: speedo.fps, cost: speedo.each }; };
const panel = createLab($('lab'), lab, { jump, look, steep() { kind = 'steep'; planId = ''; begin(simulatedBike({ heart: true }), true); } });
function showLab(on) { $('lab').hidden = !on; $('hud').classList.toggle('panelled', on); $('labToggle').setAttribute('aria-expanded', String(on)); $('labToggle').firstChild.textContent = on ? 'Hide' : 'Test'; if (on && testing && route) panel.update(); }
$('labToggle').onclick = () => showLab($('lab').hidden);

let hush = 0; const toast = (s, ms = 1800) => { $('toast').textContent = s; clearTimeout(hush); hush = setTimeout(() => { $('toast').textContent = ''; }, ms); };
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
  bike = b; testing = test; tripDone(); if (kind === 'custom') { if (keyOf(kind) !== customAt) setPlace(places, kind, null); customAt = keyOf(kind); customRidden = { ...ROUTES.custom.spec, seed: ROUTES.custom.seed }; } if (!b.simulated) fitBike(b); [...document.querySelectorAll('[data-turn] span')].forEach((x, i) => { x.textContent = trainer().buttons[i]; }); $('labToggle').hidden = !test; $('hud').classList.toggle('test', test); for (const x of document.querySelectorAll('[data-test]')) x.hidden = !test; showLab(test && innerWidth > 820); reset(kind); { const w = planOf(planId); if (!testing) lastRide = { route: kind, workout: w ? planId : '' }; $('knobTip').hidden = true; run = w ? newRun(w, planFor().ftp, planFor()) : null; if (testing && w && innerWidth <= 1240) showLab(false); freshGuide(); pipped = 0; $('guide').hidden = true; $('hud').classList.remove('guided'); for (const x of document.querySelectorAll('[data-guide]')) x.hidden = !w; drawProfile(); } save(); if (!audio) audio = createAudio(); audio.start(); sound($('sound').value);
  $('menu').hidden = true; showHud(true); for (const x of document.querySelectorAll('.pace')) x.hidden = !b.simulated;
  record(); riding = running = true; awake(true); hud(); if (testing) panel.update();
  warned = null;
}
// one reading, in the order record.js describes
const reading = () => { const r = roadAt(route, st.s), c = cues[st.cueI], n = (x, k) => +x.toFixed(k), h = heart(), bal = balanceOf(bike), rr = h?.from ? takeBeats(h.from) : null, extra = h || bal !== null ? [h ? h.bpm : null, bal === null ? null : n(bal, 1), rr] : []; return [n(st.s - st.start, 2), n(st.v, 3), Math.round(bike.power), n(bike.cadence, 1), bike.level, guiding(run) ? run.want : asks() ? c.level : null, n(st.f.flow, 2), n(r.y + st.shift.y, 2), n(r.grade, 2), n(r.x + st.shift.x, 2), n(r.z + st.shift.z, 2), c.surface === 'gravel' ? 1 : 0, ...extra]; };
const asked = (my, w, k) => (asks(k) || worked(w) ? my.f.clear : null); // how much of the way matched, where anything was asked for
const bodyTotals = (samples, my, { maxHr, ftp }) => { const { if: hard, tss, ef, ...x } = summary(samples, { time: my.ride, ftp, maxHr }); return { ...x, if: hard, tss, ef, ftp, kcal: Math.round(my.joules / 1000) }; };
function record() {
  const id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, base = { id, version: 1, route: route.kind, slug: ROUTES[route.kind].track ? slug(ROUTES[route.kind].name) : route.kind, name: ROUTES[route.kind].name, tz: -new Date().getTimezoneOffset(), bike: bike.name, simulated: !!bike.simulated, from: st.start }, my = st, kind = route.kind;
  const keep = () => { my.placeKept = !resumes(kind) || setPlace(places, kind, my.over ? null : addRide(my.before, my)); };
  keepPlace = () => { if (!testing) keep(); };
  const mine = body(), mineRun = run; info = () => ({ ...base, start: rec.samples[0][0], end: rec.samples[rec.samples.length - 1][0], ...(monitor ? { hrDevice: monitor.name } : {}), ...(worked(mineRun) ? { workout: outcome(mineRun) } : {}), totals: { distance: my.s - my.start, time: my.ride, joules: my.joules, up: my.up, down: my.down, matched: asked(my, mineRun, kind), ...(bike?.estimated ? { guessed: true } : {}), ...bodyTotals(rec.samples, my, mine) } });
  rec = createRecorder(reading, async (from) => { if (testing) return; keep(); return saveRide(info(), rec.samples, from); }); // a test ride is only kept in memory
}
const EXTRA = new Set(['Normalized power', 'Intensity / stress', 'Main heart zone', 'Main power zone', 'Left / right legs', 'Calories', 'Haze lifting', 'Matched the land']);
function fillStats(dl, t, more = null) { // more: a second list, for the numbers that matter less // rows for things that weren't measured are left out
  const share = (z) => { const m = mainZone(z); return m && `Zone ${m.zone} (${Math.round(m.share * 100)}%)`; }, watts = (w) => `${Math.round(w)} W`;
  const w = t.workout, rows = [...(w ? [['Workout', w.name], ['Steps finished', `${w.finished} of ${w.of}`], ['On target', w.share !== null && `${Math.round(w.share * 100)}% of the time`]] : []), ['Distance', (t.distance / 1000).toFixed(2) + ' km'], ['Riding time', clock(t.time)], ['Climbed', Math.round(t.up) + ' m'], [t.guessed ? 'Average power, a guess' : 'Average power', watts(t.time ? t.joules / t.time : 0)], ['Normalized power', t.np > 0 && watts(t.np)], ['Intensity / stress', t.tss != null && `${t.if.toFixed(2)} / ${Math.round(t.tss)}`],
    ['Cadence, avg / max', t.avgCad > 0 && `${Math.round(t.avgCad)} / ${Math.round(t.maxCad)} rpm`], ['Heart rate, avg / max', t.avgHr > 0 && `${Math.round(t.avgHr)} / ${t.maxHr} bpm`], ['Main heart zone', share(t.heartZones)], ['Main power zone', share(t.powerZones)], ['Left / right legs', t.avgBal != null && `${Math.round(t.avgBal)} / ${100 - Math.round(t.avgBal)}%`],
    ['Calories', `${Math.round(t.joules / 1000)} kcal`], [w ? 'Haze lifting' : 'Matched the land', t.matched != null && (t.distance > 1 ? Math.round(t.matched / t.distance * 100) : 0) + '% of the way']];
  dl.textContent = ''; if (more) more.textContent = ''; for (const [k, v] of rows) if (v) { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; (more && EXTRA.has(k) ? more : dl).append(a, b); }
}
let cameFrom = null; // where the keyboard was before pausing
function planNow() { // the workout's own controls, on the pause screen
  const on = !!run && !run.done, c = on && nowOn(run); $('pausePlan').hidden = !on; if (on) { put('planNow', `${c?.step ? stepName(c.step, run.ftp) : 'Open road'}, targets at ${Math.round(much(run) * 100)}%${run.ease === 1 ? '' : ', set by your heart rate'}`); $('skip').hidden = placed(run.workout); }
}
function push(by) { if (!run || run.done) return; run.scale = clamp(Math.round((run.scale + by) * 100) / 100, 0.5, 1.5); toast(`Targets at ${Math.round(much(run) * 100)}%`); }
const onward = () => { if (!run || run.done || placed(run.workout)) return; skip(run); pipped = 0; if (run.done) run.overAt = performance.now(); else toast('Skipped to the next step'); audio?.chime(true); hud(); };
for (const [id, does] of [['easier', () => push(-0.05)], ['harder', () => push(0.05)], ['skip', onward]]) $(id).onclick = () => { does(); planNow(); if ($('pausePlan').hidden) $('resume').focus(); };
const showHud = (on) => { $('hud').hidden = $('hud').inert = !on; };
function stats(title, over) {
  if ($('done').hidden) cameFrom = document.activeElement; showHud(false); $('bikeMsg').textContent = bike.lost ? `${bike.name} is disconnected. Pedal to wake it, then reconnect.` : ''; $('reconnect').hidden = !bike.lost || over;
  running = false; audio.pause(true); awake(false); $('cue').hidden = true; $('doneTitle').textContent = title; $('done').scrollTop = 0; $('backDone').setAttribute('aria-label', over ? 'Back' : 'Back to the ride'); $('resume').hidden = over; $('quit').textContent = over ? 'Back to menu' : testing ? 'End test ride' : 'Stop for today';
  rec.stop(); if (rec.worthKeeping) keepPlace(); fillStats($('stats'), { distance: st.s - st.start, time: st.ride, joules: st.joules, up: st.up, matched: asked(st, run), guessed: bike.estimated, ...bodyTotals(rec.samples, st, body()), workout: worked(run) ? outcome(run) : null }, $('stats2')); $('pauseMore').hidden = $('numbersPause').hidden = $('keys').hidden = over; planNow(); if (!over) $('moreStats').open = $('keys').open = $('numbersPause').open = false;
  const by = over && worked(run) ? stepResults(outcome(run)) : null; $('stepBox').replaceChildren(...(by ? [by] : [])); if (by) by.open = run.workout.steps.length <= 14; const test = run?.workout.id === 'ftp-test' && run.scale > 0 ? run.log[run.workout.steps.findIndex((s) => s.open)] : null, best = test?.secs > 1190 ? Math.round(test.joules / test.secs * 0.95) : 0;
  $('ftpDone').hidden = !over || !(best >= 50 && best <= 500); $('ftpDone').firstChild.textContent = `This test puts your FTP at ${best} W.`; $('keepFtp').hidden = body().ftp === best; $('keepFtp').textContent = 'Use it'; $('keepFtp').onclick = () => { $('ftp').value = best; save(); $('keepFtp').hidden = true; $('ftpDone').firstChild.textContent = `Your FTP is now ${best} W.`; $('quit').focus(); };
  if (over) { $('heartMenu').append($('heart')); $('numbersSet').append($('numbersBox')); } else { $('heartPause').append($('heart')); $('numbersPause').append($('numbersBox')); } heartBox();
  $('files').hidden = true; $('saved').textContent = ''; const r = rec, about = info, my = st, now = r.save(), all = addRide(my.before, my);
  $('whole').hidden = !(my.over && my.before.rides); $('whole').textContent = `Whole route: ${far(route.length)} km in ${all.rides} rides, ${clock(all.time)} of riding, ${Math.round(all.up)} m climbed.`;
  now.then(() => { if (rec !== r || running) return; // the rider has moved on
    $('saved').textContent = testing ? (over && r.worthKeeping ? 'Test rides aren\'t saved, but you can download this one.' : 'Test rides aren\'t saved.') : !r.worthKeeping ? 'Too short to save.' : r.error ? 'This browser couldn\'t save the ride. Download it before you leave this page.' : !my.placeKept ? 'Ride saved, but this browser couldn\'t keep your place on the route.' : my.over || !resumes(route.kind) ? 'Saved in this browser.' : over ? `Saved. You can continue from ${km(my.s)} km another day.` : 'Saved so far in this browser.';
    $('files').hidden = !over || !r.worthKeeping; if (!$('files').hidden) $('fileButtons').replaceChildren(...fileButtons(async () => ({ ...about(), samples: r.samples }), $('saved'))); });
  if (over && rec.worthKeeping) keepForGood(); $('done').hidden = false; (over ? $('quit') : $('resume')).focus();
}
// Asks the browser to keep rides for good. Firefox puts a question on the screen for this, which ends full screen, so it waits for the end of a ride and an ordinary window
async function keepForGood() { try { if (testing || (fills() && /Firefox\//.test(navigator.userAgent)) || await navigator.storage?.persisted?.()) return; await navigator.storage?.persist?.(); } catch {} }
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
// Full screen, where the browser has it. iPhones don't
const page = document.documentElement, fills = () => document.fullscreenElement || document.webkitFullscreenElement, fullButtons = document.querySelectorAll('.full'), canFill = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
async function fillScreen() { try { if (fills()) await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()); else await (page.requestFullscreen ? page.requestFullscreen({ navigationUI: 'hide' }) : page.webkitRequestFullscreen()); } catch { if (riding) toast('This browser wouldn\'t go full screen'); } }
const filled = () => { const on = !!fills(); for (const b of fullButtons) { b.classList.toggle('on', on); b.title = on ? 'Leave full screen (F)' : 'Full screen (F)'; b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); } };
for (const b of fullButtons) { b.hidden = !canFill; b.onclick = () => { fillScreen(); if (riding) b.blur(); }; } $('fullKey').hidden = $('fullKeys').hidden = !canFill; for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(k, filled); filled(); // blur: the space bar should still pause
addEventListener('keydown', (e) => { if (canFill && e.key.toLowerCase() === 'f' && !e.repeat && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); fillScreen(); } });
$('pause').onclick = pause; $('resume').onclick = resume;
$('quit').onclick = () => { if (!$('resume').hidden) { stats('Ride ended', true); return; } if (ROUTES[kind].slopes) kind = 'first'; bike = testing ? null : bike.simulated ? pretend() : bike; rec = null; run = null; testing = false; /* a real bike stays connected for the next ride */ showLab(false); riding = running = false; $('done').hidden = true; $('heartMenu').append($('heart')); $('numbersSet').append($('numbersBox')); showHud(false); $('menu').hidden = false; sumUp(); say(''); $('where').value = 'on'; ROUTES.free.seed = dice(); reset(kind); history.replaceState(null, '', location.pathname + location.search); show(); };
const pretend = () => simulatedBike({ max: trainer().numbered ? topLevel() : 11 });
$('simulate').onclick = () => begin(pretend()); $('noBike').onclick = () => { bike = pretend(); reset(kind); go('ride'); }; $('start').onclick = () => { if (bike.lost) { go('connect'); return; } if (bike.simulated) bike = pretend(); begin(bike); };
// The Connect screen. What went wrong stays there until you try again
function say(text, wrong = false) { if ($('msg').textContent !== text) $('msg').textContent = text; $('msg').className = wrong ? 'wrong' : ''; }
const live = (b) => (b.heardAt ? `${Math.round(b.power)} W, ${Math.round(b.cadence)} rpm${b.estimated ? '. It sends no power, so that\'s a guess' : ''}` : 'connected. Pedal to see your numbers');
function bikeBox() { $('backRide').hidden = !bike && !viaRide; // hoisted: called from start-up on
  const b = bike, real = b && !b.simulated, put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; }; if (riding || testing) return; if (real) { b.tick(0.5); feelBike(0.5); }
  put('bikeState', !b ? 'Not connected yet. Pedal to wake it up.' : !real ? 'None. The arrow keys or buttons pedal for you.' : b.lost ? `Couldn't find ${b.name}` : !b.connected ? `Lost ${b.name}. Reconnecting…` : `${b.name}: ${live(b)}`);
  $('bikeGo').hidden = !real; put('bikeGo', b?.lost ? 'Reconnect' : 'Disconnect'); $('next').hidden = !b; const help = !real && (noList || !navigator.bluetooth); $('connectBike').hidden = $('connectAll').hidden = !!real || !navigator.bluetooth || help; $('connectBike').className = b ? '' : 'main'; $('bikePick').hidden = help && !b; $('again').className = b ? '' : 'main'; showHelp(help); $('noBike').hidden = !!b; gearBox();
}
// Steps for a browser that needs something first. An add-on that arrives while the page is open is noticed by itself
function showHelp(on) {
  if ($('help').hidden === !on) return; $('help').hidden = !on; if (!on) { $('again').hidden = true; say('Bluetooth is ready.'); return; }
  const h = browserHelp(thisBrowser()), line = (tag, words) => { const e = document.createElement(tag); e.append(...words.map((w) => (Array.isArray(w) ? Object.assign(document.createElement('a'), { textContent: w[0], href: w[1], target: '_blank', rel: 'noreferrer' }) : w))); return e; };
  const steps = h.steps.length > 1 ? document.createElement('ol') : document.createElement('div'); steps.append(...h.steps.map((s) => line(h.steps.length > 1 ? 'li' : 'p', s)));
  $('help').replaceChildren(line('h3', [h.title]), steps, ...(h.by ? [line('p', [`${h.by} is made by other people, so check you're happy with it.`])] : []), ...(h.also ? [line('p', [h.also])] : [])); $('again').hidden = !h.again;
}
function gearBox() {
  const b = bike, h = heartOf(monitor, b), put = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; }; $('gear').hidden = $('start').hidden = !b; $('connectFirst').hidden = $('simulate').hidden = !!b; if (!b) return;
  put('gearBike', b.simulated ? 'No bike' : b.lost || !b.connected ? `${b.name} is disconnected` : b.name); put('gearHeart', h ? `Heart rate: ${h.bpm} bpm` : monitor ? `${monitor.name}: ${monitor.connected ? 'waiting for a beat' : 'disconnected'}` : 'No heart rate monitor'); put('start', b.lost ? 'Reconnect your bike' : 'Start riding');
}
function showConnect() { sumUp(); bikeBox(); }
$('backDone').onclick = () => ($('resume').hidden ? $('quit') : $('resume')).click(); // paused: to the ride. Ended: to the menu
async function connect(all) {
  if (!audio) audio = createAudio(); // made now, while the click still counts as permission to play sound
  const bs = [$('connectBike'), $('connectAll'), $('noBike')]; for (const b of bs) b.disabled = true; say(''); const soon = setTimeout(() => say('Choose your bike from the list. Not there? Pedal to wake it up.'), 300);
  try { const b = await bluetoothBike(all, (m) => { clearTimeout(soon); if (!riding) say(m); }); bike = b; fitBike(b); reset(kind); say(`${b.name} is connected. Add a heart rate monitor if you have one, or go on.`); bikeBox(); $('next').focus(); }
  catch (e) { clearTimeout(soon); const h = browserHelp(thisBrowser()); if (e.name === 'NoList' && h.again && !h.by) { noList = true; bikeBox(); } say(e.name === 'NotFoundError' ? 'No bike chosen. Pedal to wake it up, then try again.' : e.ready ? e.message : `Couldn't connect: ${e.message} Close other apps using the bike and try again.`, true); }
  finally { clearTimeout(soon); for (const b of bs) b.disabled = false; }
}
$('bikeGo').onclick = async () => { const b = bike; if (!b.lost) { b.stop(); bike = null; say(''); bikeBox(); $('connectBike').focus(); return; } $('bikeGo').disabled = true; b.lost = false; const ok = await b.reconnect(); $('bikeGo').disabled = false; say(ok ? `${b.name} is back.` : `Couldn't find ${b.name}. Check it's on and close by, then try again.`, !ok); bikeBox(); };
$('connectBike').onclick = () => connect(false); $('connectAll').onclick = () => connect(true);
$('again').onclick = () => { try { sessionStorage.checking = '1'; } catch {} location.reload(); }; // some add-ons only reach a page when it loads
try { if (sessionStorage.checking && !navigator.bluetooth) say('Still no Bluetooth here. Check that every step is done.', true); delete sessionStorage.checking; } catch {}
$('quiet').onclick = () => sound($('sound2').value === 'off' ? loud : 'off'); $('sound').onchange = (e) => sound(e.target.value); $('sound2').onchange = (e) => { sound(e.target.value); e.target.blur(); };
$('sim').onclick = (e) => { const b = e.target.closest('button'); if (!b || !bike) return; if (b.dataset.turn) bike.turn(+b.dataset.turn); else bike.pace(+b.dataset.pace); hud(); };
addEventListener('keydown', (e) => {
  if (!riding || /INPUT|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key, onOff = () => (running ? pause() : $('resume').hidden || resume()); if (key === ' ' && e.target.closest?.('button,summary')) return; // the space bar presses what is in focus
  const always = { p: onOff, ' ': onOff, Escape: onOff }, live = { ArrowUp: () => bike.turn(1), ArrowDown: () => bike.turn(-1), ArrowRight: () => bike.pace(5), ArrowLeft: () => bike.pace(-5), t: () => testing && showLab($('lab').hidden), v: () => lookFrom(!first), m: mute, e: () => push(-0.05), h: () => push(0.05), n: onward, '?': () => { pause(); $('keys').open = true; $('keys').scrollIntoView({ block: 'nearest' }); } };
  const k = always[key] || (running && live[key]); if (k && !(e.repeat && always[key])) { e.preventDefault(); k(); hud(); }
});
window.velohaze = { get st() { return st; }, snowy: () => snowy, get bike() { return bike; }, get audio() { return audio; }, get rec() { return rec; }, get run() { return run; }, get route() { return route; }, get frames() { return frames; }, lab, look, jump, view, step }; // for testing
if (opts.has('test')) begin(simulatedBike({ heart: true }), true); show(true);
