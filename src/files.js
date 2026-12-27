// Turns a saved ride into FIT, GPX, TCX or CSV. Pure functions, no browser needed.
// ride = { start, end, tz (minutes ahead of UTC), route, name, simulated, totals: { distance, time, joules, up, down }, samples }
import { T, DIST, SPEED, POWER, CAD, LEVEL, TARGET, CLEAR, HEIGHT, SLOPE, EAST, SOUTH, GRAVEL, START, HR, BAL, RR } from './record.js';
import { summary } from './metrics.js';
const SEA = 200; // the made-up routes start 200 m above sea level, so valleys never end up under water
// GPX can't exist without a location. The ride happened indoors, so it is drawn in the emptiest part of the South Pacific.
const LAT = -48.5, LON = -125, DEG = 6371008.8 * Math.PI / 180;
export function place(s) { const lat = LAT - s[SOUTH] / DEG; return [lat, LON + s[EAST] / (DEG * Math.cos(lat * Math.PI / 180))]; }
const iso = (t) => new Date(t * 1000).toISOString().replace('.000', ''), round = Math.round, fix = (x, n) => String(+x.toFixed(n));
const body = (r) => summary(r.samples, { time: r.totals.time, ftp: r.totals.ftp }); // heart rate, normalized power and so on; FTP is the one set when the ride was done
const most = (ride, k) => ride.samples.reduce((m, s) => Math.max(m, s[k]), 0);
const xml = (s) => String(s).replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const title = (r) => `Velohaze: ${r.name}${r.simulated ? ' (simulated bike)' : ''}`;
export const kcal = (r) => round(r.totals.joules / 1000); // riders turn about a quarter of food energy into work, so 1 kJ on the pedals is about 1 kcal eaten
function averages(r) { const { distance, time, joules } = r.totals, turns = r.samples.filter((s) => s[CAD] > 0); return { speed: time ? distance / time : 0, power: time ? joules / time : 0, cadence: turns.length ? turns.reduce((a, s) => a + s[CAD], 0) / turns.length : 0 }; }
function stretches(ride) { const out = []; for (const s of ride.samples) { if (s[START] || !out.length) out.push([]); out[out.length - 1].push(s); } return out; }

const TABLE = Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? (i >> 1) ^ 0xA001 : i >> 1; return i; });
export function crc(bytes, from = 0, to = bytes.length) { let c = 0; for (let i = from; i < to; i++) c = (c >> 8) ^ TABLE[(c ^ bytes[i]) & 255]; return c; }

// FIT messages: number, then [field number, type] for each value
const enm = { id: 0x00, size: 1, none: 0xFF, put: 'setUint8', max: 0xFE }, u8 = { id: 0x02, size: 1, none: 0xFF, put: 'setUint8', max: 0xFE }, u16 = { id: 0x84, size: 2, none: 0xFFFF, put: 'setUint16', max: 0xFFFE }, s16 = { id: 0x83, size: 2, none: 0x7FFF, put: 'setInt16', max: 0x7FFE, min: -0x7FFF }, u32 = { id: 0x86, size: 4, none: 0xFFFFFFFF, put: 'setUint32', max: 0xFFFFFFFE }, u32z = { id: 0x8C, size: 4, none: 0, put: 'setUint32', max: 0xFFFFFFFF }, u16x5 = { id: 0x84, size: 10, many: 5 };
const totals = [[7, u32], [8, u32], [9, u32]]; // elapsed, riding, distance
const FIT = {
  fileId: [0, [[0, enm], [1, u16], [2, u16], [3, u32z], [4, u32]]],
  device: [23, [[253, u32], [0, u8], [2, u16], [4, u16], [5, u16]]],
  event: [21, [[253, u32], [0, enm], [1, enm], [4, u8]]],
  record: [20, [[253, u32], [2, u16], [5, u32], [6, u16], [7, u16], [4, u8], [9, s16], [10, u8], [3, u8], [30, u8]]],
  hrv: [78, [[0, u16x5]]],
  lap: [19, [[253, u32], [254, u16], [0, enm], [1, enm], [2, u32], ...totals, [11, u16], [13, u16], [14, u16], [17, u8], [18, u8], [19, u16], [20, u16], [21, u16], [22, u16], [25, enm], [39, enm], [15, u8], [16, u8], [33, u16]]],
  session: [18, [[253, u32], [254, u16], [0, enm], [1, enm], [2, u32], ...totals, [11, u16], [14, u16], [15, u16], [18, u8], [19, u8], [20, u16], [21, u16], [22, u16], [23, u16], [5, enm], [6, enm], [25, u16], [26, u16], [28, enm], [48, u32], [16, u8], [17, u8], [34, u16], [35, u16], [36, u16], [45, u16]]],
  activity: [34, [[253, u32], [0, u32], [1, u16], [2, enm], [3, enm], [4, enm], [5, u32]]],
};
const local = new Map(Object.keys(FIT).map((k, i) => [k, i]));
export function toFit(ride) {
  let buf = new Uint8Array(4096), view = new DataView(buf.buffer), n = 14; const known = new Set(), t = (x) => x - 631065600; // FIT counts from the end of 1989
  const room = (k) => { if (n + k > buf.length) { const b = new Uint8Array(buf.length * 2); b.set(buf); buf = b; view = new DataView(b.buffer); } };
  const add = (kind, values) => {
    const [num, fields] = FIT[kind], id = local.get(kind); room(300);
    if (!known.has(kind)) { known.add(kind); buf[n++] = 0x40 | id; buf[n++] = 0; buf[n++] = 0; view.setUint16(n, num, true); n += 2; buf[n++] = fields.length; for (const [f, ty] of fields) { buf[n++] = f; buf[n++] = ty.size; buf[n++] = ty.id; } }
    buf[n++] = id; fields.forEach(([, ty], i) => { const v = values[i]; if (ty.many) { for (let k = 0; k < ty.many; k++, n += 2) view.setUint16(n, k < v.length ? Math.min(0xFFFE, v[k]) : 0xFFFF, true); return; } view[ty.put](n, v === null || !Number.isFinite(v) ? ty.none : Math.min(ty.max, Math.max(ty.min ?? 0, round(v))), true); n += ty.size; });
  };
  const S = ride.samples, first = S[0][T], last = S[S.length - 1][T], a = averages(ride), b = body(ride), { distance, time, joules, up, down } = ride.totals, elapsed = Math.max(last - first, time);
  add('fileId', [4, 255, 1, first, t(first)]); add('device', [t(first), 0, 255, 1, 10]);
  S.forEach((s, i) => {
    if (s[START] || !i) { if (i) add('event', [t(S[i - 1][T]), 0, 4, 0]); add('event', [t(s[T]), 0, 0, 0]); }
    add('record', [t(s[T]), (s[HEIGHT] + SEA + 500) * 5, s[DIST] * 100, s[SPEED] * 1000, s[POWER], s[CAD], s[SLOPE] * 100, s[LEVEL], s[HR], s[BAL] == null ? null : 0x80 | round(100 - s[BAL])]); // the top bit says the share is the right leg's
    for (let k = 0; k < (s[RR]?.length ?? 0); k += 5) add('hrv', [s[RR].slice(k, k + 5)]);
  });
  add('event', [t(last), 0, 4, 0]);
  const sums = [elapsed * 1000, time * 1000, distance * 100, kcal(ride), a.speed * 1000, most(ride, SPEED) * 1000, a.cadence, most(ride, CAD), a.power, most(ride, POWER), up, down];
  add('lap', [t(last), 0, 9, 1, t(first), ...sums, 2, 6, b.avgHr, b.maxHr, b.np]); add('session', [t(last), 0, 8, 1, t(first), ...sums, 2, 6, 0, 1, 0, joules, b.avgHr, b.maxHr, b.np, b.tss === null ? null : b.tss * 10, b.if === null ? null : b.if * 1000, ride.totals.ftp]); // cycling, indoor
  add('activity', [t(last), time * 1000, 1, 0, 26, 1, t(last) + ride.tz * 60]);
  room(2); buf.set([14, 0x10]); view.setUint16(2, 2132, true); view.setUint32(4, n - 14, true); buf.set([0x2E, 0x46, 0x49, 0x54], 8); view.setUint16(12, crc(buf, 0, 12), true); view.setUint16(n, crc(buf, 0, n), true);
  return buf.slice(0, n + 2);
}

export function toGpx(ride) {
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<gpx version="1.1" creator="Velohaze" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">', `<metadata><name>${xml(title(ride))}</name><desc>Indoor ride. The location is not real.</desc><time>${iso(ride.samples[0][T])}</time></metadata>`, `<trk><name>${xml(title(ride))}</name><type>VirtualRide</type>`];
  for (const part of stretches(ride)) { out.push('<trkseg>'); for (const s of part) { const [lat, lon] = place(s); out.push(`<trkpt lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"><ele>${fix(s[HEIGHT] + SEA, 1)}</ele><time>${iso(s[T])}</time><extensions><power>${round(s[POWER])}</power><gpxtpx:TrackPointExtension>${s[HR] > 0 ? `<gpxtpx:hr>${Math.min(255, round(s[HR]))}</gpxtpx:hr>` : ''}<gpxtpx:cad>${Math.min(254, round(s[CAD]))}</gpxtpx:cad></gpxtpx:TrackPointExtension></extensions></trkpt>`); } out.push('</trkseg>'); }
  out.push('</trk>', '</gpx>', ''); return out.join('\n');
}

export function toTcx(ride) {
  const { distance, time } = ride.totals, a = averages(ride), b = body(ride), heart = (tag, x) => (x > 0 ? `<${tag}><Value>${Math.min(255, round(x))}</Value></${tag}>` : ''), start = iso(ride.samples[0][T]);
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', '<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2" xmlns:x="http://www.garmin.com/xmlschemas/ActivityExtension/v2">', `<Activities><Activity Sport="Biking"><Id>${start}</Id><Lap StartTime="${start}"><TotalTimeSeconds>${fix(time, 1)}</TotalTimeSeconds><DistanceMeters>${fix(distance, 1)}</DistanceMeters><MaximumSpeed>${fix(most(ride, SPEED), 2)}</MaximumSpeed><Calories>${Math.min(65535, kcal(ride))}</Calories>${heart('AverageHeartRateBpm', b.avgHr)}${heart('MaximumHeartRateBpm', b.maxHr)}<Intensity>Active</Intensity><Cadence>${Math.min(254, round(a.cadence))}</Cadence><TriggerMethod>Manual</TriggerMethod>`];
  for (const part of stretches(ride)) { out.push('<Track>'); for (const s of part) out.push(`<Trackpoint><Time>${iso(s[T])}</Time><AltitudeMeters>${fix(s[HEIGHT] + SEA, 1)}</AltitudeMeters><DistanceMeters>${fix(s[DIST], 1)}</DistanceMeters>${heart('HeartRateBpm', s[HR])}<Cadence>${Math.min(254, round(s[CAD]))}</Cadence><Extensions><x:TPX><x:Speed>${fix(s[SPEED], 2)}</x:Speed><x:Watts>${round(s[POWER])}</x:Watts></x:TPX></Extensions></Trackpoint>`); out.push('</Track>'); }
  out.push(`<Extensions><x:LX><x:AvgSpeed>${fix(a.speed, 2)}</x:AvgSpeed><x:MaxBikeCadence>${Math.min(254, round(most(ride, CAD)))}</x:MaxBikeCadence><x:AvgWatts>${round(a.power)}</x:AvgWatts><x:MaxWatts>${round(most(ride, POWER))}</x:MaxWatts></x:LX></Extensions></Lap><Notes>${xml(title(ride))}</Notes></Activity></Activities>`, '</TrainingCenterDatabase>', ''); return out.join('\n');
}

export function toCsv(ride) {
  const out = ['time_utc,elapsed_s,distance_m,speed_kmh,power_w,cadence_rpm,altitude_m,slope_pct,knob_level,target_level,haze_clear_pct,surface,heart_rate_bpm,lr_balance_pct,rr_ms'], t0 = ride.samples[0][T];
  for (const s of ride.samples) out.push([iso(s[T]), s[T] - t0, fix(s[DIST], 1), fix(s[SPEED] * 3.6, 1), round(s[POWER]), fix(s[CAD], 1), fix(s[HEIGHT] + SEA, 1), fix(s[SLOPE], 1), s[LEVEL] ?? '', s[TARGET] ?? '', round(s[CLEAR] * 100), s[GRAVEL] ? 'gravel' : 'road', s[HR] ?? '', s[BAL] == null ? '' : fix(s[BAL], 1), s[RR]?.join(';') ?? ''].join());
  out.push(''); return out.join('\n');
}
export const FORMATS = { fit: { name: 'FIT', make: toFit, type: 'application/octet-stream' }, gpx: { name: 'GPX', make: toGpx, type: 'application/gpx+xml' }, tcx: { name: 'TCX', make: toTcx, type: 'application/vnd.garmin.tcx+xml' }, csv: { name: 'CSV', make: toCsv, type: 'text/csv' } };
export function fileName(ride, kind) { const d = new Date((ride.samples[0][T] + ride.tz * 60) * 1000).toISOString(); return `velohaze-${d.slice(0, 10)}-${d.slice(11, 16).replace(':', '')}-${ride.slug || ride.route}.${kind}`; }
export const slug = (name) => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-$/, '') || 'my-route';
