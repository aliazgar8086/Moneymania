// Meeting history in IndexedDB (stays on this device).

let dbp;
const open = () =>
  (dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("meetingscribe", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("meetings", { keyPath: "id" });
      req.result.createObjectStore("audio", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

async function run(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const out = fn(...[].concat(stores).map((n) => tx.objectStore(n)));
    tx.oncomplete = () => resolve(out?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** Saves a meeting. Audio (a Blob) is stored separately so edits stay cheap. */
export function saveMeeting(m) {
  const { audio, ...rest } = m;
  rest.hasAudio = !!(rest.hasAudio || audio);
  return run("meetings", "readwrite", (s) => s.put(rest));
}
export const saveAudio = (id, blob) => run("audio", "readwrite", (s) => s.put({ id, blob }));
export const getMeeting = (id) => run("meetings", "readonly", (s) => s.get(id));
export const getAudio = async (id) => (await run("audio", "readonly", (s) => s.get(id)))?.blob ?? null;
export const deleteMeeting = (id) =>
  run(["meetings", "audio"], "readwrite", (m, a) => { m.delete(id); a.delete(id); });
export async function listMeetings() {
  const all = (await run("meetings", "readonly", (s) => s.getAll())) || [];
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
