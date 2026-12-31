// Pure folder, search and backup logic. The top level is parent/folder null.
const TRASH_DAYS = 30;
const COLORS = ['brown', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'gray'];
const NEONS = ['pink', 'red', 'orange', 'yellow', 'lime', 'green', 'aqua', 'cyan', 'blue', 'purple', 'rose', 'coral', 'peach', 'gold', 'mint', 'sky', 'violet', 'lavender', 'magenta', 'bubblegum'].map(c => `neon-${c}`);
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
// Shopping categories are listed A to Z (pinned ones still come first); other notes by when they were last changed.
const listedIn = (folders, notes, id) => { const list = notesIn(notes, id); return checksOn(folders, id) ? list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true, sensitivity: 'base' })) : list; };
function countIn(folders, notes, id) { const ids = new Set(withDescendants(folders, id)); return notes.filter(n => live(n) && ids.has(n.folder)).length; }
// Shopping checks: pictures can be marked "Buy". A folder's own setting wins, then its name, then the folder it is in.
function checksOn(folders, id) {
  if (expensesOn(folders, id)) return folders.find(f => f.id === id).checks === true; // "Groceries" can be a type of expense
  for (const f of pathTo(folders, id).reverse()) {
    if (typeof f.checks === 'boolean') return f.checks;
    if (/\b(shopping|grocer(y|ies))\b/i.test(f.name)) return true;
  }
  return false;
}
// Gift lists: an entry is a note with "gift" { date, what }; its title is the person's name and its text the notes.
function giftsOn(folders, id) {
  if (expensesOn(folders, id)) return false; // "Gifts" can be a type of expense
  for (const f of pathTo(folders, id).reverse()) {
    if (typeof f.gifts === 'boolean') return f.gifts;
    if (/\bgifts?\b/i.test(f.name)) return true;
  }
  return false;
}
// Expense lists: an entry is a note with "expense" { date, amount }; its title is the item. Folders inside are the types of expense.
function expensesOn(folders, id) {
  for (const f of pathTo(folders, id).reverse()) {
    if (typeof f.expenses === 'boolean') return f.expenses;
    if (/\bexpenses?\b/i.test(f.name)) return true;
  }
  return false;
}
const recordOf = n => n.gift || n.expense;
const recordsIn = (notes, id, kind) => notes.filter(n => live(n) && n[kind] && n.folder === id).sort((a, b) => b[kind].date.localeCompare(a[kind].date) || b.created - a.created); // newest first, without a date last
const giftsIn = (notes, id) => recordsIn(notes, id, 'gift');
function toCents(text) { // "1,234.5", "$12" or "12,50"; null if it isn't an amount
  let t = text.replace(/[$\s]/g, '');
  if (/^-?\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  const m = /^(-?)(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d{0,2}))?$/.exec(t);
  if (!m || !(m[2] || m[3])) return null;
  const c = Number((m[2] || '0').replace(/,/g, '')) * 100 + Number((m[3] || '').padEnd(2, '0'));
  return Number.isSafeInteger(c) ? (m[1] && c ? -c : c) : null;
}
const money = cents => `${cents < 0 ? '-' : ''}$${String(Math.floor(Math.abs(cents) / 100)).replace(/\B(?=(\d{3})+$)/g, ',')}.${String(Math.abs(cents) % 100).padStart(2, '0')}`;
// Fees are part of an expense's amount: "fees" { delivery, service, tip, tax, donation, other } holds the typed ones. The rest come from
// the items listed in the notes ("Delivery fee 3.99"), or from the entry itself if it is a fee saved on its own.
const FEES = [['delivery', 'Delivery fee'], ['service', 'Service fee'], ['tip', 'Tip'], ['tax', 'Taxes'], ['donation', 'Donation'], ['other', 'Other fees']];
const FEE_WORDS = [['tax', /\btax(es)?\b|\b[gh]st\b/i], ['tip', /^((driver|courier|dasher|shopper|delivery|staff|crew|your|add(ed)?|total)\s+){0,2}tips?\b|\bgratuity\b/i], ['donation', /\bdonat|\bround(ed)?[ -]?up\b|\bcharity\b/i], ['delivery', /\bdelivery\b/i], ['service', /\bservice\b/i], ['other', /\bfees?\b|\bsurcharge\b/i]];
function feeKind(name) { return FEE_WORDS.find(([, words]) => words.test(name.trim()))?.[0] || ''; }
// Whether a folder's list has a column for fees: chosen in its options, otherwise folders named like "Take Outs".
function feesOn(folders, id) {
  if (!expensesOn(folders, id)) return false;
  for (const f of pathTo(folders, id).reverse()) {
    if (typeof f.fees === 'boolean') return f.fees;
    if (/\btake[\s-]*(outs?|aways?)\b|\bdeliver(y|ies)\b/i.test(f.name)) return true;
  }
  return false;
}
function feeParts(n) { // cents of each kind of fee
  const out = Object.fromEntries(FEES.map(([k]) => [k, 0])), own = n.expense.fees || {}; let listed = false;
  for (const l of lines(n)) {
    const m = /^(.*\S)\s+(-?\$?-?[\d,]*\.\d\d)$/.exec(l), cents = m && toCents(m[2]); if (cents == null) continue;
    listed = true; const k = feeKind(m[1]); if (k && (cents > 0 || k === 'tax')) out[k] += cents; // "Delivery discount -3.99" isn't a fee
  }
  const k = !listed && feeKind(n.title); if (k) out[k] = toCents(n.expense.amount) || 0;
  for (const [k] of FEES) if (k in own) out[k] = toCents(own[k]) || 0;
  return out;
}
const feesOf = n => Object.entries(feeParts(n)).reduce((t, [k, c]) => k === 'tax' || c < 0 ? t : t + c, 0); // taxes are kept, but aren't a fee
const amountText = n => { const c = toCents(n.expense.amount); return c === null ? n.expense.amount.trim() : money(c); };
const isoDay = d => [String(d.getFullYear()).padStart(4, '0'), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
function periodOf(day, by) { // the first day of the week (Sunday), month or year
  if (by === 'year') return `${day.slice(0, 4)}-01-01`;
  if (by === 'month') return `${day.slice(0, 7)}-01`;
  const d = new Date(`${day}T12:00`); d.setDate(d.getDate() - d.getDay()); return isoDay(d);
}
// Totals of a folder and the folders inside it: newest period first, each split by type (the folders directly inside).
function summary(folders, notes, id, by) {
  const typeOf = new Map([[id, id]]), periods = new Map(); let skipped = 0;
  for (const f of folders.filter(f => f.parent === id)) for (const x of withDescendants(folders, f.id)) typeOf.set(x, f.id);
  for (const n of notes) {
    if (!live(n) || !n.expense || !typeOf.has(n.folder)) continue;
    const cents = toCents(n.expense.amount);
    if (cents === null || !n.expense.date) { skipped++; continue; }
    const start = periodOf(n.expense.date, by), type = typeOf.get(n.folder);
    if (!periods.has(start)) periods.set(start, { start, total: 0, count: 0, types: new Map() });
    const p = periods.get(start); p.total += cents; p.count++; p.types.set(type, (p.types.get(type) || 0) + cents);
  }
  return { skipped, periods: [...periods.values()].sort((a, b) => b.start.localeCompare(a.start)).map(p => ({ ...p, types: [...p.types].map(([folder, total]) => ({ folder, total })).sort((a, b) => b.total - a.total) })) };
}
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
// A new picture in place of an old one keeps its place, name and check.
const swapPhoto = (n, old, photo) => { const swap = p => p === old ? photo : p; return { photos: n.photos.map(swap), ...(n.checked ? { checked: n.checked.map(swap) } : {}), ...(n.names ? { names: Object.fromEntries(Object.entries(n.names).map(([p, v]) => [swap(p), v])) } : {}) }; };
const buyTotal = n => checkedIn(n).length + checkedLinesIn(n).length;
const withCheck = (n, line, key, on) => { // the changed part of the note, for a typed line or a picture
  const rest = (line ? checkedLinesIn(n) : checkedIn(n)).filter(x => x !== key), next = on ? [...rest, key] : rest;
  return line ? { checkedLines: next } : { checked: next };
};
function toBuy(folders, notes, id) { // notes with checked items in a folder and the folders inside it
  const ids = new Set(withDescendants(folders, id).filter(x => checksOn(folders, x)));
  return notes.filter(n => live(n) && ids.has(n.folder) && buyTotal(n));
}
// Where written items go: this folder if it's for shopping, otherwise the first shopping folder in it.
const shoppingFolder = (folders, id) => (id && checksOn(folders, id) ? folders.find(f => f.id === id) : tree(folders, null, id).map(t => t.folder).find(f => checksOn(folders, f.id))) || null;
const WRITTEN = 'Written items';
// What writing an item on the shopping list changes: { note, line or photo, changes }. "note" is null when the note for written items isn't there yet.
function writtenItem(folders, notes, id, text) {
  const line = text.trim().replace(/\s+/g, ' '), key = nameKey(line), folder = shoppingFolder(folders, id); if (!line || !folder) return null;
  const ids = new Set(withDescendants(folders, id).filter(x => checksOn(folders, x))), list = notes.filter(n => live(n) && !recordOf(n) && ids.has(n.folder));
  for (const note of list) {
    const same = itemsIn(note).find(l => nameKey(l) === key), photo = note.photos.find(p => nameKey(nameOf(note, p)) === key);
    if (same) return { note, line: same, changes: withCheck(note, true, same, true) };
    if (photo) return { note, photo, changes: withCheck(note, false, photo, true) };
  }
  const note = list.find(n => n.folder === folder.id && plain(n.title).trim() === plain(WRITTEN)) || null, base = note || { text: '', photos: [], folder: folder.id };
  const next = { ...base, text: [base.text.trimEnd(), line].filter(Boolean).join('\n') };
  return { note, line, changes: { folder: folder.id, text: next.text, ...withCheck(next, true, line, true), ...(note ? { updated: Date.now() } : {}) } };
}
const isEmpty = n => !n.title.trim() && !n.text.trim() && !n.photos.length && !n.gift?.what.trim() && !n.expense?.amount.trim() && !Object.values(n.expense?.fees || {}).some(v => v.trim());
const lines = n => n.text.split('\n').map(l => l.trim()).filter(Boolean);
const titleOf = n => n.title.trim() || (n.gift && giftWhat(n)) || (n.expense && amountText(n)) || lines(n)[0]?.slice(0, 80) || (n.photos.length ? 'Picture' : n.gift ? 'Gift' : n.expense ? 'Expense' : 'New note');
const snippet = n => (recordOf(n) ? [n.title.trim() && (n.gift ? giftWhat(n) : amountText(n)), ...lines(n)].filter(Boolean) : n.title.trim() ? lines(n) : lines(n).slice(1)).join(' ').slice(0, 140);
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// Names that differ only in case, spaces, or an added Chinese name count as the same.
const nameKey = s => { const t = plain(s).trim(); return t.replace(/[^\p{Script=Latin}\d]+/gu, ' ').trim() || t; };
function search(folders, notes, query) { // every word must appear somewhere in the note or folder name
  const words = plain(query).split(/\s+/).filter(Boolean), hit = s => { const t = plain(s); return words.every(w => t.includes(w)); };
  if (!words.length) return { folders: [], notes: [] };
  return { folders: folders.filter(f => hit(f.name)).sort(byName), notes: notes.filter(n => live(n) && hit([n.title, n.text, ...(n.gift ? [n.gift.what, giftWhat(n)] : []), ...(n.expense ? [n.expense.amount, amountText(n)] : []), ...n.photos.map(p => nameOf(n, p))].join('\n'))).sort((a, b) => b.updated - a.updated) };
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
  return { folders: d.folders.map(({ id, name, parent, color, checks, gifts, expenses, fees }) => ({ id, name, parent, ...(typeof checks === 'boolean' ? { checks } : {}), ...(typeof gifts === 'boolean' ? { gifts } : {}), ...(typeof expenses === 'boolean' ? { expenses } : {}), ...(typeof fees === 'boolean' ? { fees } : {}), ...(knownColor(color) ? { color } : {}) })), pictures: d.pictures || {},
    notes: d.notes.map(({ id, folder, title, text, created, updated, deleted, pinned, photos, checked, checkedLines, names, gift, expense }) => ({ id, folder, title, text, created, updated, deleted: deleted || 0, pinned: !!pinned, photos, ...(Array.isArray(checked) ? { checked: checked.filter(c => photos.includes(c)) } : {}), ...(Array.isArray(checkedLines) ? { checkedLines: checkedLines.filter(str) } : {}),
      ...(names && typeof names === 'object' ? { names: Object.fromEntries(Object.entries(names).filter(([p, v]) => photos.includes(p) && str(v))) } : {}),
      ...(gift && typeof gift === 'object' ? { gift: { date: /^\d{4}-\d\d-\d\d$/.test(gift.date) ? gift.date : '', what: str(gift.what) ? gift.what : '' } } : {}),
      ...(expense && typeof expense === 'object' ? { expense: { date: /^\d{4}-\d\d-\d\d$/.test(expense.date) ? expense.date : '', amount: str(expense.amount) ? expense.amount : '', ...(expense.fees && typeof expense.fees === 'object' ? { fees: Object.fromEntries(FEES.filter(([k]) => str(expense.fees[k])).map(([k]) => [k, expense.fees[k]])) } : {}) } } : {}) })) };
}
// Restoring adds what is missing and keeps whichever copy of a note was changed last. It never removes a note.
function merge(folders, notes, backup) {
  const haveF = new Set(folders.map(f => f.id)), haveN = new Map(notes.map(n => [n.id, n]));
  return { folders: backup.folders.filter(f => !haveF.has(f.id)), added: backup.notes.filter(n => !haveN.has(n.id)), updated: backup.notes.filter(n => haveN.has(n.id) && n.updated > haveN.get(n.id).updated) };
}
if (typeof module !== 'undefined') module.exports = { FEES, feeKind, feesOn, feeParts, feesOf, subfolders, withDescendants, pathTo, tree, notesIn, countIn, isEmpty, titleOf, snippet, search, expired, readBackup, merge, COLORS, NEONS, colorOf, checksOn, checkedIn, itemsIn, checkedLinesIn, buyTotal, withCheck, nameOf, withoutPhoto, swapPhoto, shoppingFolder, writtenItem, WRITTEN, toBuy, giftsOn, giftsIn, giftWhat, nameKey, expensesOn, recordsIn, toCents, money, amountText, periodOf, summary, listedIn };
