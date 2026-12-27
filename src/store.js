// Rides live in this browser's own database (IndexedDB). Readings are kept in one-minute pieces so a long ride never has to be rewritten.
const PIECE = 60; let opening = null;
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error || new Error('The browser stopped the save.')); });
const got = (rq) => new Promise((ok, no) => { rq.onsuccess = () => ok(rq.result); rq.onerror = () => no(rq.error); });
function open() {
  return (opening ||= new Promise((ok, no) => {
    const rq = indexedDB.open('velohaze', 3);
    rq.onupgradeneeded = (e) => { // each step adds to what is already there, so older rides are kept
      if (e.oldVersion < 1) { rq.result.createObjectStore('rides', { keyPath: 'id' }); rq.result.createObjectStore('pieces', { keyPath: ['ride', 'n'] }); }
      if (e.oldVersion < 2) rq.result.createObjectStore('routes', { keyPath: 'id' });
      if (e.oldVersion < 3) rq.result.createObjectStore('workouts', { keyPath: 'id' });
    };
    rq.onblocked = () => { opening = null; no(new Error('Close other Velohaze tabs, then reload this page.')); };
    rq.onsuccess = () => { const db = rq.result; db.onversionchange = () => { db.close(); opening = null; }; db.onclose = () => { opening = null; }; ok(db); }; rq.onerror = () => { opening = null; no(rq.error); };
  }));
}
const pieces = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);
export async function saveRide(info, samples, from = 0) { // details and readings are saved together or not at all
  const first = Math.floor(from / PIECE), parts = []; for (let n = first; n * PIECE < samples.length; n++) parts.push({ ride: info.id, n, data: samples.slice(n * PIECE, (n + 1) * PIECE) });
  const tx = (await open()).transaction(['rides', 'pieces'], 'readwrite'), end = done(tx); tx.objectStore('rides').put(info); for (const p of parts) tx.objectStore('pieces').put(p); return end;
}
export async function listRides() { return (await got((await open()).transaction('rides').objectStore('rides').getAll())).sort((a, b) => b.start - a.start); }
export async function loadSamples(id) { return (await got((await open()).transaction('pieces').objectStore('pieces').getAll(pieces(id)))).flatMap((p) => p.data); }
export async function saveBests(id, end, bests) { const tx = (await open()).transaction('rides', 'readwrite'), all = tx.objectStore('rides'), over = done(tx), r = await got(all.get(id)); if (r && r.end === end) all.put({ ...r, bests }); return over; } // left alone if the ride has grown since
export async function deleteRide(id) { const tx = (await open()).transaction(['rides', 'pieces'], 'readwrite'), end = done(tx); tx.objectStore('rides').delete(id); tx.objectStore('pieces').delete(pieces(id)); return end; }
export async function saveRoute(route) { const tx = (await open()).transaction('routes', 'readwrite'), end = done(tx); tx.objectStore('routes').put(route); return end; }
export async function listRoutes() { return (await got((await open()).transaction('routes').objectStore('routes').getAll())).sort((a, b) => a.added - b.added); }
export async function deleteRoute(id) { const tx = (await open()).transaction('routes', 'readwrite'), end = done(tx); tx.objectStore('routes').delete(id); return end; }
export async function saveWorkout(w) { const tx = (await open()).transaction('workouts', 'readwrite'), end = done(tx); tx.objectStore('workouts').put(w); return end; }
export async function listWorkouts() { return (await got((await open()).transaction('workouts').objectStore('workouts').getAll())).sort((a, b) => a.added - b.added); }
export async function deleteWorkout(id) { const tx = (await open()).transaction('workouts', 'readwrite'), end = done(tx); tx.objectStore('workouts').delete(id); return end; }
