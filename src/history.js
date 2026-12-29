// The history page: totals, trends, zones, bests and every saved ride. The sums are in stats.js, the drawing in charts.js.
import { listRides, loadSamples, deleteRide, saveBests } from './store.js';
import { summary } from './metrics.js';
import { BESTS, RANGES, bestsOf, overview, streak, condition, records, guessFtp, zoneTime, stressOf } from './stats.js';
import { bars, lines, meters } from './charts.js';
import { POWER, HR, HEIGHT } from './record.js';
const $ = (id) => document.getElementById(id), PAGE = 20;
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== '') e.textContent = text; return e; };
const num = (x, k = 0) => x.toLocaleString('en', { maximumFractionDigits: k, minimumFractionDigits: k }), hours = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const date = (d, how) => d.toLocaleDateString([], how), short = { day: 'numeric', month: 'short' }, full = { day: 'numeric', month: 'short', year: 'numeric' }, at = (r) => new Date(r.start * 1000);
const kms = (m) => `${num(m / 1000, m < 1e5 ? 1 : 0)} km`, VOLUME = {
  distance: ['Distance', (b) => b.distance / 1000, (v) => `${num(v, v < 100 ? 1 : 0)} km`, 'km'], time: ['Riding time', (b) => b.time / 3600, (v) => hours(v * 3600), 'h'], up: ['Climbing', (b) => b.up, (v) => `${num(v)} m`, 'm'],
  kcal: ['Calories', (b) => b.kcal, (v) => `${num(v)} kcal`, 'kcal'], tss: ['Training stress', (b) => b.tss ?? 0, (v) => num(v), ''] };
const TREND = {
  np: ['Normalized power', (r) => r.totals.np || null, (v) => `${num(v)} W`, 'What the ride would have felt like at one steady power.'],
  speed: ['Average speed', (r) => (r.totals.time ? r.totals.distance / r.totals.time * 3.6 : null), (v) => `${num(v, 1)} km/h`, 'Hilly rides are slower, so compare the same route.', 0.1],
  hr: ['Average heart rate', (r) => r.totals.avgHr || null, (v) => `${num(v)} bpm`, 'A lower heart rate for the same power is a good sign.'],
  ef: ['Watts per heartbeat', (r) => (r.totals.avgHr > 0 && r.totals.np ? r.totals.np / r.totals.avgHr : null), (v) => num(v, 2), 'When this climbs over a few weeks, your endurance is improving.', 0.01],
  match: ['Matched the land', (r) => (r.totals.distance > 1 && r.totals.matched != null ? r.totals.matched / r.totals.distance * 100 : null), (v) => `${num(v)}%`, 'How much of the way you matched the land, or your workout.'] };
const POWERS = ['Recovery', 'Endurance', 'Tempo', 'Threshold', 'VO₂ max', 'Anaerobic', 'Sprint'], HEARTS = ['Very easy', 'Easy', 'Steady', 'Hard', 'Very hard'], EFFORT = ['5 seconds', '1 minute', '5 minutes', '20 minutes', '1 hour'];
const some = (n, most) => { const step = Math.ceil(n / most); return Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step); }; // evenly spread places for labels
const wide = (box) => (box.clientWidth > 460 ? 6 : 4);

// body() gives { maxHr, ftp }; setFtp(watts) stores one; openSettings() leaves for the Settings screen; stats(dl, totals) fills in a ride's numbers; steps(workout) lists a workout's steps or gives null; files(getRide, say) makes the download buttons; name(ride) is its line in the list
export function createHistory({ body, setFtp, openSettings, stats, steps, files, name }) {
  let rides = [], range = 'quarter', shown = PAGE, turn = 0, counting = null; // counting: whether the simulated bike counts; null until chosen
  for (const [k, text] of Object.entries(RANGES)) { const l = el('label', '', ''), i = el('input'); i.type = 'radio'; i.name = 'range'; i.value = k; i.checked = k === range; l.append(i, el('span', '', text)); $('range').append(l); }
  for (const [k, [text]] of Object.entries(VOLUME)) $('volume').append(new Option(text, k)); for (const [k, [text]] of Object.entries(TREND)) $('trend').append(new Option(text, k));
  $('shapeSettings').onclick = $('zonesSettings').onclick = () => openSettings(); $('range').onchange = (e) => { range = e.target.value; shown = PAGE; draw(); }; $('counts').onchange = (e) => { counting = e.target.checked; shown = PAGE; draw(); }; $('volume').onchange = $('trend').onchange = () => draw(false); $('moreRides').onclick = () => { shown += PAGE; list(); };
  const say = (text) => { $('rideMsg').textContent = text; }, included = () => (counting ?? !rides.some((r) => !r.simulated) ? rides : rides.filter((r) => !r.simulated)); let now, view;

  function tiles() {
    const { now: a, was: b } = view, pct = (x) => Math.round((x ?? 0) * 100), rows = [['Distance', kms(a.distance), b && [a.distance - b.distance, kms]], ['Riding time', hours(a.time), b && [a.time - b.time, hours]], ['Climbed', `${num(a.up)} m`, b && [a.up - b.up, (x) => `${num(x)} m`]], ['Rides', num(a.rides), b && [a.rides - b.rides, num]],
      ['Calories', `${num(a.kcal)} kcal`, b && [a.kcal - b.kcal, (x) => num(x)]], ['Training stress', a.tss === null ? '' : num(a.tss), b?.tss != null && [a.tss - b.tss, (x) => num(x)]], ['Matched the land', a.match === null ? '' : `${pct(a.match)}%`, b?.match != null && [pct(a.match) - pct(b.match), (x) => `${x} points`]], ['Weeks in a row', num(streak(included(), now))]];
    $('tiles').replaceChildren(...rows.filter((r) => r[1] !== '').map(([k, v, d]) => { const t = el('div'); t.append(el('dt', '', k), el('dd', '', v)); if (d) { const [x, f] = d, text = f(Math.abs(x)); t.append(el('dd', 'change', text === f(0) ? 'no change' : `${text} ${x > 0 ? 'more' : 'less'}`)); } return t; }));
    $('versus').hidden = !b; $('versus').textContent = b ? `Compared with the ${{ month: '4 weeks', quarter: '3 months', year: 'year' }[range]} before.` : '';
  }
  function volume() {
    const [text, get, f, unit] = VOLUME[$('volume').value], { bins } = view, name = (b, i) => (view.unit === 'year' ? String(b.start.getFullYear()) : view.unit === 'month' ? date(b.start, { month: 'long', year: 'numeric' }) : view.unit === 'day' ? date(b.start, { weekday: 'short', ...short }) : `${date(b.start, short)} to ${date(new Date(b.end - 432e5), short)}`);
    $('volumeTitle').textContent = `${text} per ${view.unit}`;
    bars($('volumeChart'), { values: bins.map(get), grain: unit === 'km' || unit === 'h' ? 0.1 : 1, axis: (v) => `${num(v, v % 1 ? 1 : 0)}${v && unit ? ` ${unit}` : ''}`, title: `${text} per ${view.unit}`, heads: [view.unit, text, 'Rides'], labels: some(bins.length, wide($('volumeChart'))).map((i) => [i, view.unit === 'year' ? String(bins[i].start.getFullYear()) : date(bins[i].start, view.unit === 'month' ? { month: 'short', ...(range === 'all' ? { year: '2-digit' } : {}) } : short)]), say: (i) => [name(bins[i], i), [text, f(get(bins[i]))], ['Rides', String(bins[i].rides)]] });
  }
  function shape() {
    const { ftp } = body(), all = condition(included(), ftp, now), guess = guessFtp(included(), now), offer = guess >= 50 && guess <= 500 && (!ftp || guess > ftp);
    $('ftpTip').hidden = !offer && !!all; $('useFtp').hidden = !offer; $('shapeSettings').hidden = offer; $('ftpSay').textContent = offer ? `Your best 20 minutes suggest an FTP of about ${guess} W.${all ? '' : ' With an FTP, this shows your fitness, fatigue and form.'}` : 'Set your FTP in Settings to see this. FTP is the most watts you can hold for an hour.'; $('useFtp').onclick = () => { setFtp(guess); draw(); $('histTitle').focus(); };
    $('shapeNow').hidden = $('shapeHint').hidden = !all; if (!all) { $('shapeChart').replaceChildren(); return; }
    const last = all[all.length - 1], days = all.filter((d) => d.date >= view.start), n = days.length, f = Math.round(last.form), xs = days.map((_, i) => (n > 1 ? i / (n - 1) : 0.5));
    $('shapeNow').replaceChildren(...[['Fitness', num(last.fitness), 'fit'], ['Fatigue', num(last.fatigue), 'tired'], ['Form', f > 0 ? `+${f}` : String(f || 0), '']].map(([k, v, cls]) => { const t = el('div'); t.append(el('dt', cls && `key ${cls}`, k), el('dd', '', v)); return t; }));
    $('shapeHint').textContent = `${f > 5 ? 'You\'re fresh: a good day to push.' : f < -20 ? 'You\'re carrying a lot of fatigue: take it easy.' : 'You\'re training steadily.'} ${all.length < 42 ? 'These numbers settle after about six weeks of riding.' : 'Form is fitness minus fatigue.'}`;
    lines($('shapeChart'), { lines: [{ values: days.map((d) => d.fatigue), cls: 'tired' }, { values: days.map((d) => d.fitness), cls: 'fit' }], xs, zero: true, dots: n === 1, grain: 1, axis: (v) => num(v), title: 'Fitness and fatigue by day', heads: ['Day', 'Fitness', 'Fatigue', 'Form'], labels: some(n, wide($('shapeChart'))).map((i) => [xs[i], date(days[i].date, n > 400 ? { month: 'short', year: '2-digit' } : short)]), say: (i) => { const d = days[i]; return [date(d.date, full), ['Fitness', num(d.fitness), 'fit'], ['Fatigue', num(d.fatigue), 'tired'], ['Form', num(d.form)]]; } });
  }
  function trend() {
    for (const o of $('trend').options) o.disabled = !view.rides.some((r) => TREND[o.value][1](r) !== null); if ($('trend').selectedOptions[0]?.disabled) $('trend').value = [...$('trend').options].find((o) => !o.disabled)?.value ?? 'np';
    const [text, get, f, hint, grain = 1] = TREND[$('trend').value], some_ = view.rides.filter((r) => get(r) !== null).reverse(), n = some_.length; $('trendHint').textContent = [n && `${hint} Choose a point to open the ride.`, !view.rides.some((r) => TREND.hr[1](r) !== null) && 'Heart rate choices need a ride with a heart rate monitor.'].filter(Boolean).join(' '); if (!n) { $('trendChart').replaceChildren(el('p', 'none', 'No ride here is long enough.')); return; }
    const xs = some_.map((_, i) => (n > 1 ? 0.02 + 0.96 * i / (n - 1) : 0.5)); lines($('trendChart'), { lines: [{ values: some_.map(get), cls: 'fit' }], xs, dots: n <= 60, grain, axis: f, title: `${text} for each ride`, heads: ['Ride', text], labels: some(n, wide($('trendChart'))).map((i) => [xs[i], date(at(some_[i]), short)]), say: (i) => [`${date(at(some_[i]), full)}, ${some_[i].name}`, [text, f(get(some_[i]))]], pick: (i) => goTo(some_[i].id) });
  }
  function zones() {
    let any = false; for (const [key, box, names] of [['powerZones', 'powerZones', POWERS], ['heartZones', 'heartZones', HEARTS]]) { const z = zoneTime(view.rides, key), all = z?.reduce((a, b) => a + b, 0); $(box).hidden = !all; if (!all) continue; any = true; meters($(`${box}Bars`), z.map((s, i) => [`${i + 1} ${names[i]}`, s / all, `${hours(s)}, ${Math.round(s / all * 100)}%`])); }
    $('zonesSettings').hidden = any; $('zonesHint').textContent = any ? 'Counts rides done after you set your zones.' : 'Set your FTP and highest heart rate in Settings. Rides after that show up here.';
  }
  function bests() {
    const b = records(view.rides), watts = (v) => `${num(v)} W`, rows = [...EFFORT.map((t, i) => [`Best ${t}`, b.power[i], watts]), ['Longest ride', b.distance, kms], ['Longest time', b.time, hours], ['Most climbing', b.up, (v) => `${num(v)} m`], ['Top speed', b.speed, (v) => `${num(v * 3.6, 1)} km/h`]];
    $('bests').replaceChildren(...rows.filter((r) => r[1]).map(([k, { value, ride }, f]) => { const r = el('tr'), go = el('button', 'link', date(at(ride), full)), th = el('th', '', k), td = el('td'); th.scope = 'row'; go.type = 'button'; go.setAttribute('aria-label', `Open the ride from ${go.textContent}`); go.onclick = () => goTo(ride.id); td.append(go); r.append(th, el('td', 'value', f(value)), td); return r; }));
  }
  const curve = (samples, k, smooth) => { const n = Math.min(240, samples.length), out = []; for (let i = 0; i < n; i++) { const a = Math.floor(i * samples.length / n), b = Math.max(a + 1, Math.floor((i + 1) * samples.length / n)), part = samples.slice(Math.max(0, a - smooth), b).map((s) => s[k]).filter((v) => v !== null && v !== undefined); out.push(part.length ? part.reduce((x, y) => x + y, 0) / part.length : null); } return out; };
  async function curves(r, box, seen) {
    let s; try { s = await loadSamples(r.id); } catch { return; } seen(s); if (s.length < 30) return; const n = Math.min(240, s.length), xs = Array.from({ length: n }, (_, i) => i / (n - 1)), when = (i) => Math.floor(i * s.length / n), clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    for (const [text, k, unit, smooth, zero] of [['Power', POWER, 'W', 5, true], ['Heart rate', HR, 'bpm', 0, false], ['Height', HEIGHT, 'm', 0, false]]) { const v = curve(s, k, smooth); if (v.every((x) => x === null)) continue; const hold = el('div'); box.append(el('h4', '', text), hold);
      lines(hold, { lines: [{ values: v, cls: 'fit' }], xs, zero, grain: 1, axis: (y) => `${num(y)} ${unit}`, title: `${text} during the ride`, heads: ['Time', text], labels: [0, 0.5, 1].map((x) => [x, (s.length < 600 ? clock : hours)(x * s.length)]), say: (i) => [clock(when(i)), [text, v[i] === null ? 'none' : `${num(v[i])} ${unit}`]] }); }
  }
  function item(r) {
    const d = el('details'), sum = el('summary'), dl = el('dl'), row = el('div', 'go'), del = el('button', '', 'Delete'), graph = el('div', 'curves'), load = stressOf(r, body().ftp); d.dataset.ride = r.id; sum.append(el('b', '', at(r).toLocaleString([], { ...full, hour: '2-digit', minute: '2-digit' })), el('span', '', name(r))); const totals = { ...r.totals, workout: r.workout, ...(r.totals.tss == null && load !== null ? { tss: load, if: r.totals.np / body().ftp } : {}) }; stats(dl, totals);
    del.type = 'button'; del.onblur = () => { del.textContent = 'Delete'; };
    del.onclick = async () => { if (del.textContent === 'Delete') { del.textContent = 'Delete for good?'; return; } try { await deleteRide(r.id); rides = rides.filter((x) => x !== r); draw(); say('Ride deleted.'); $('ridesTitle').focus(); } catch (e) { say(`Couldn't delete the ride: ${e.message}`); } };
    d.ontoggle = () => { if (d.open && !graph.dataset.done) { graph.dataset.done = 1; curves(r, graph, (s) => { if (totals.avgCad === undefined) { const { avgCad, maxCad } = summary(s); stats(dl, { ...totals, avgCad, maxCad }); } }); } }; /* rides from before cadence was kept with the totals */ row.append(...files(async () => ({ ...r, samples: await loadSamples(r.id) }), $('rideMsg')), del); const inside = el('div', 'inside'); inside.append(dl, graph); d.append(sum, inside); const by = steps(r.workout); if (by) d.append(by); d.append(row); return d;
  }
  function list() { const have = new Map([...$('rideList').children].map((d) => [d.dataset.ride, d])); $('rideList').replaceChildren(...view.rides.slice(0, shown).map((r) => have.get(r.id) || item(r))); $('moreRides').hidden = view.rides.length <= shown; $('moreRides').textContent = `Show ${Math.min(PAGE, view.rides.length - shown)} more`; }
  function goTo(id) { const i = view.rides.findIndex((r) => r.id === id); if (i < 0) return; if (i >= shown) { shown = i + 1; list(); } const d = $('rideList').children[i]; d.open = true; d.scrollIntoView({ block: 'start' }); d.firstChild.focus({ preventScroll: true }); }

  function draw(fresh = true) {
    const some = rides.length > 0, fake = rides.filter((r) => r.simulated).length; $('histEmpty').hidden = some; $('histBody').hidden = $('histFilter').hidden = !some; if (!some) return;
    now = new Date(); $('countsRow').hidden = !fake || fake === rides.length; $('counts').checked = counting ?? fake === rides.length; $('countsText').textContent = `Count ${fake} ${fake === 1 ? 'ride' : 'rides'} on the simulated bike`; const used = included(); view = overview(used, range, now, body().ftp); const none = !view.rides.length;
    $('histNone').hidden = !none; $('histNumbers').hidden = none; if (none) return; if (fresh) { tiles(); shape(); zones(); bests(); $('rideList').replaceChildren(); list(); $('ridesTitle').textContent = `Rides (${view.rides.length})`; } volume(); trend();
  }
  async function open() {
    const mine = ++turn; say(''); $('histMsg').textContent = ''; try { rides = await listRides(); } catch (e) { rides = []; draw(); $('histEmpty').hidden = true; $('histMsg').textContent = `Saved rides can't be opened in this browser: ${e.message}`; return; } if (mine !== turn) return;
    if (counting === false && rides.every((r) => r.simulated)) counting = null; draw(); const old = rides.filter((r) => r.bests?.v !== BESTS); if (!old.length) return; // best efforts are worked out once for each ride, then kept with it
    $('histMsg').textContent = 'Working out your bests…'; for (const r of old) { if (mine !== turn) return; try { r.bests = bestsOf(await loadSamples(r.id)); await saveBests(r.id, r.end, r.bests); } catch { /* the page works without it, and tries again next time */ } }
    if (mine !== turn) return; $('histMsg').textContent = ''; if (view?.rides.length) { bests(); shape(); }
  }
  let room = 0; new ResizeObserver(() => { const w = $('volumeChart').clientWidth && wide($('volumeChart')); if (w && room && w !== room) { volume(); shape(); trend(); } room = w || room; }).observe($('volumeChart')); // turning a tablet changes how many dates fit
  return { open, close() { turn++; } };
}
