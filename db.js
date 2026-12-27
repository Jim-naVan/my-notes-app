// Everything lives in IndexedDB on this device: folders, notes, and pictures as { full, thumb } JPEG ArrayBuffers.
const openDB = () => openDB.db ??= new Promise((ok, bad) => {
  const q = indexedDB.open('my-notes', 1);
  q.onupgradeneeded = () => { q.result.createObjectStore('folders', { keyPath: 'id' }); q.result.createObjectStore('notes', { keyPath: 'id' }); q.result.createObjectStore('photos'); };
  q.onsuccess = () => { q.result.onclose = () => { openDB.db = null; }; ok(q.result); };
  q.onerror = () => { openDB.db = null; bad(q.error); };
});
async function tx(mode, run) {
  const db = await openDB();
  return new Promise((ok, bad) => {
    const t = db.transaction(['folders', 'notes', 'photos'], mode), out = run(name => t.objectStore(name));
    t.oncomplete = () => ok(out); t.onerror = t.onabort = () => bad(t.error);
  });
}
async function readAll() {
  const r = await tx('readonly', s => [s('folders').getAll(), s('notes').getAll()]);
  return { folders: r[0].result, notes: r[1].result };
}
const photoGet = async id => (await tx('readonly', s => s('photos').get(id))).result;
// One transaction: either all of it is saved or none of it.
const write = ({ folders = [], notes = [], photos = {}, dropFolders = [], dropNotes = [], dropPhotos = [] }) => tx('readwrite', s => {
  folders.forEach(f => s('folders').put(f)); notes.forEach(n => s('notes').put(n));
  for (const id in photos) s('photos').put(photos[id], id);
  dropFolders.forEach(id => s('folders').delete(id)); dropNotes.forEach(id => s('notes').delete(id));
  dropPhotos.forEach(id => { s('photos').delete(id); thumbs.get(id)?.then(u => u && URL.revokeObjectURL(u)); thumbs.delete(id); });
});
const thumbs = new Map();
const jpegURL = buf => URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' }));
function thumbURL(id) {
  if (!thumbs.has(id)) thumbs.set(id, photoGet(id).then(p => p ? jpegURL(p.thumb) : null, () => null));
  return thumbs.get(id);
}

// Small copies used to be 160 px, which looks blurry in the shopping grid. This makes a sharper one from the full picture.
const THUMB = 360;
let sharpening = Promise.resolve();
const sharpen = (id, inUse) => sharpening = sharpening.then(async () => {
  const p = await photoGet(id); if (!p) return null;
  const { thumb } = await shrinkPhoto(new Blob([p.full], { type: 'image/jpeg' }));
  if (!inUse()) return null;
  await write({ photos: { [id]: { full: p.full, thumb } } });
  const url = jpegURL(thumb); thumbs.set(id, Promise.resolve(url)); return url;
}).catch(() => null);

// Redrawing shrinks the picture and drops hidden details such as location.
const shrinkPhoto = async (file, max = 1200) => ({ full: await scaledPhoto(file, max, 0.75), thumb: await scaledPhoto(file, THUMB, 0.7) });
async function scaledPhoto(file, max, quality) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url; await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
    if (!blob) throw new Error('no image');
    return await blob.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}

const toBase64 = buf => new Promise((ok, bad) => {
  const f = new FileReader();
  f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => bad(f.error);
  f.readAsDataURL(new Blob([buf]));
});
const fromBase64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
