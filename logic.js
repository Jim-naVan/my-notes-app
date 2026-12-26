// Pure folder, search and backup logic. The top level is parent/folder null.
const TRASH_DAYS = 30;
const COLORS = ['brown', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];
const NEONS = ['pink', 'red', 'orange', 'yellow', 'lime', 'green', 'aqua', 'cyan', 'blue', 'purple'].map(c => `neon-${c}`);
const knownColor = c => COLORS.includes(c) || NEONS.includes(c);
const colorOf = f => knownColor(f?.color) ? f.color : COLORS[0]; // folders made before colors existed are brown
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const subfolders = (folders, id) => folders.filter(f => f.parent === id).sort(byName);
function withDescendants(folders, id) {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const f of folders) if (f.parent === out[i] && !out.includes(f.id)) out.push(f.id);
  return out;
}
function pathTo(folders, id) { // from the top down to the folder itself
  const out = [];
  for (let f = folders.find(x => x.id === id); f && !out.includes(f); f = folders.find(x => x.id === f.parent)) out.unshift(f);
  return out;
}
function tree(folders, skip = null, parent = null, depth = 0) { // every folder with its depth, leaving out one branch
  return subfolders(folders, parent).filter(f => f.id !== skip).flatMap(f => [{ folder: f, depth }, ...tree(folders, skip, f.id, depth + 1)]);
}
const live = n => !n.deleted;
const notesIn = (notes, id) => notes.filter(n => live(n) && n.folder === id).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updated - a.updated);
function countIn(folders, notes, id) { const ids = new Set(withDescendants(folders, id)); return notes.filter(n => live(n) && ids.has(n.folder)).length; }
// Shopping checks: pictures can be marked "Buy". A folder's own setting wins, then its name, then the folder it is in.
function checksOn(folders, id) {
  for (const f of pathTo(folders, id).reverse()) {
    if (typeof f.checks === 'boolean') return f.checks;
    if (/\b(shopping|grocer(y|ies))\b/i.test(f.name)) return true;
  }
  return false;
}
// Gift lists: an entry is a note with "gift" { date, what }; its title is the person's name and its text the notes.
function giftsOn(folders, id) {
  for (const f of pathTo(folders, id).reverse()) {
    if (typeof f.gifts === 'boolean') return f.gifts;
    if (/\bgifts?\b/i.test(f.name)) return true;
  }
  return false;
}
const giftsIn = (notes, id) => notes.filter(n => live(n) && n.gift && n.folder === id).sort((a, b) => b.gift.date.localeCompare(a.gift.date) || b.created - a.created); // newest first, without a date last
function giftWhat(n) { // a plain number is a cash amount: 1000 is shown as $1,000
  const t = n.gift.what.trim(), m = /^\$?\s*(\d+|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/.exec(t);
  return m ? `$${m[1].replace(/,/g, '').replace(/\B(?=(\d{3})+$)/g, ',')}${m[2] ? m[2].padEnd(3, '0') : ''}` : t;
}
const checkedIn = n => n.photos.filter(p => n.checked?.includes(p));
// Typed items: every line of a note is one, and its check is kept by its text.
const itemsIn = n => [...new Set(lines(n))];
const checkedLinesIn = n => itemsIn(n).filter(l => n.checkedLines?.includes(l));
const nameOf = (n, photo) => (Object.hasOwn(n.names || {}, photo) && n.names[photo]) || '';
const withoutPhoto = (n, photo) => ({ photos: n.photos.filter(p => p !== photo), ...(n.checked ? { checked: n.checked.filter(p => p !== photo) } : {}),
  ...(n.names ? { names: Object.fromEntries(Object.entries(n.names).filter(([p]) => p !== photo)) } : {}) });
const buyTotal = n => checkedIn(n).length + checkedLinesIn(n).length;
const withCheck = (n, line, key, on) => { // the changed part of the note, for a typed line or a picture
  const rest = (line ? checkedLinesIn(n) : checkedIn(n)).filter(x => x !== key), next = on ? [...rest, key] : rest;
  return line ? { checkedLines: next } : { checked: next };
};
function toBuy(folders, notes, id) { // notes with checked items in a folder and the folders inside it
  const ids = new Set(withDescendants(folders, id).filter(x => checksOn(folders, x)));
  return notes.filter(n => live(n) && ids.has(n.folder) && buyTotal(n));
}
const isEmpty = n => !n.title.trim() && !n.text.trim() && !n.photos.length && !n.gift?.what.trim();
const lines = n => n.text.split('\n').map(l => l.trim()).filter(Boolean);
const titleOf = n => n.title.trim() || (n.gift && giftWhat(n)) || lines(n)[0]?.slice(0, 80) || (n.photos.length ? 'Picture' : n.gift ? 'Gift' : 'New note');
const snippet = n => (n.gift ? [n.title.trim() && giftWhat(n), ...lines(n)].filter(Boolean) : n.title.trim() ? lines(n) : lines(n).slice(1)).join(' ').slice(0, 140);
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// Names that differ only in case, spaces, or an added Chinese name count as the same.
const nameKey = s => { const t = plain(s).trim(); return t.replace(/[^\p{Script=Latin}\d]+/gu, ' ').trim() || t; };
function search(folders, notes, query) { // every word must appear somewhere in the note or folder name
  const words = plain(query).split(/\s+/).filter(Boolean), hit = s => { const t = plain(s); return words.every(w => t.includes(w)); };
  if (!words.length) return { folders: [], notes: [] };
  return { folders: folders.filter(f => hit(f.name)).sort(byName), notes: notes.filter(n => live(n) && hit([n.title, n.text, ...(n.gift ? [n.gift.what, giftWhat(n)] : []), ...n.photos.map(p => nameOf(n, p))].join('\n'))).sort((a, b) => b.updated - a.updated) };
}
const expired = (notes, now) => notes.filter(n => n.deleted && now - n.deleted > TRASH_DAYS * 864e5);

function readBackup(text) {
  const bad = () => { throw new Error('That file isn’t a backup from this app.'); };
  let d; try { d = JSON.parse(text); } catch { bad(); }
  if (d?.format !== 'my-notes-backup' || ![d.folders, d.notes].every(Array.isArray)) bad();
  const str = s => typeof s === 'string', time = n => Number.isFinite(n) && n >= 0, ids = new Set(d.folders.map(f => f.id));
  const known = id => id === null || ids.has(id);
  const good = ids.size === d.folders.length && d.folders.every(f => str(f.id) && str(f.name) && known(f.parent))
    && d.folders.every(f => { const seen = new Set(); for (let x = f; x; x = d.folders.find(y => y.id === x.parent)) { if (seen.has(x.id)) return false; seen.add(x.id); } return true; })
    && d.notes.every(n => str(n.id) && str(n.title) && str(n.text) && known(n.folder) && time(n.created) && time(n.updated) && (n.deleted == null || time(n.deleted)) && Array.isArray(n.photos) && n.photos.every(str));
  if (!good) throw new Error('That backup is damaged, so nothing was changed.');
  return { folders: d.folders.map(({ id, name, parent, color, checks, gifts }) => ({ id, name, parent, ...(typeof checks === 'boolean' ? { checks } : {}), ...(typeof gifts === 'boolean' ? { gifts } : {}), ...(knownColor(color) ? { color } : {}) })), pictures: d.pictures || {},
    notes: d.notes.map(({ id, folder, title, text, created, updated, deleted, pinned, photos, checked, checkedLines, names, gift }) => ({ id, folder, title, text, created, updated, deleted: deleted || 0, pinned: !!pinned, photos, ...(Array.isArray(checked) ? { checked: checked.filter(c => photos.includes(c)) } : {}), ...(Array.isArray(checkedLines) ? { checkedLines: checkedLines.filter(str) } : {}),
      ...(names && typeof names === 'object' ? { names: Object.fromEntries(Object.entries(names).filter(([p, v]) => photos.includes(p) && str(v))) } : {}),
      ...(gift && typeof gift === 'object' ? { gift: { date: /^\d{4}-\d\d-\d\d$/.test(gift.date) ? gift.date : '', what: str(gift.what) ? gift.what : '' } } : {}) })) };
}
// Restoring adds what is missing and keeps whichever copy of a note was changed last. It never removes a note.
function merge(folders, notes, backup) {
  const haveF = new Set(folders.map(f => f.id)), haveN = new Map(notes.map(n => [n.id, n]));
  return { folders: backup.folders.filter(f => !haveF.has(f.id)), added: backup.notes.filter(n => !haveN.has(n.id)), updated: backup.notes.filter(n => haveN.has(n.id) && n.updated > haveN.get(n.id).updated) };
}
if (typeof module !== 'undefined') module.exports = { subfolders, withDescendants, pathTo, tree, notesIn, countIn, isEmpty, titleOf, snippet, search, expired, readBackup, merge, COLORS, NEONS, colorOf, checksOn, checkedIn, itemsIn, checkedLinesIn, buyTotal, withCheck, nameOf, withoutPhoto, toBuy, giftsOn, giftsIn, giftWhat, nameKey };
