const $ = id => document.getElementById(id);
let folders = [], notes = [], editing = null, query = '', ready = null; // editing: the open note and its unsaved state
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const folderOf = id => folders.find(f => f.id === id) || null;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const k in props) k in n ? n[k] = props[k] : n.setAttribute(k, props[k]);
  n.append(...kids.filter(k => k != null && k !== false && k !== '')); return n;
}
const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });
const icon = path => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${path}</svg>`; return t.content.firstChild; };
const FOLDER = '<path d="M3 6.5a1.5 1.5 0 0 1 1.5-1.5H9l2 2.5h8.500a1.500 1.500 0 0 1 1.500 1.500V18a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 18z"/>', PIN = '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7"/>', CHART = '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>', BIN = '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>';
function problem(t) { $('problem').textContent = t; $('problem').hidden = !t; }
function when(ms) {
  const d = new Date(ms), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
// Writes to storage first; memory is only changed once that worked.
async function save(changes) {
  if (changes.dropPhotos?.length) { // items from one receipt share its picture, so it stays until the last of them is gone
    const gone = new Set([...(changes.dropNotes || []), ...(changes.notes || []).map(n => n.id)]), used = new Set([...notes.filter(n => !gone.has(n.id)), ...(changes.notes || [])].flatMap(n => n.photos));
    changes = { ...changes, dropPhotos: changes.dropPhotos.filter(p => !used.has(p)) };
  }
  try { await write(changes); } catch { problem('That could not be saved on this device. Your phone may be low on space.'); return false; }
  const { folders: f = [], notes: n = [], dropFolders = [], dropNotes = [] } = changes, put = (list, items, drop) => {
    const gone = new Set([...drop, ...items.map(x => x.id)]); return [...list.filter(x => !gone.has(x.id)), ...items];
  };
  folders = put(folders, f, dropFolders); notes = put(notes, n, dropNotes);
  ready = null; problem(''); return true;
}

// Places in the app are kept in the address, so the phone's Back button works.
const home = '#/', toFolder = id => id ? `#/f/${id}` : home;
let previous = null;
const go = hash => { if (location.hash === hash || (hash === home && !location.hash)) return draw(); location.hash = hash; };
function goUp(hash) { if (previous === hash) history.back(); else { location.replace(hash); } }
const place = () => { const [, kind, id] = location.hash.split('/'); return { kind: kind || 'f', id: id || null }; };

function showDialog(...kids) { $('dialog').replaceChildren(...kids.filter(Boolean)); if (!$('dialog').open) $('dialog').showModal(); $('dialog').scrollTop = 0; }
const closeRow = () => el('div', { className: 'row' }, button('Close', () => $('dialog').close()));
function colorPicker(chosen) {
  const label = el('p', { className: 'muted' }), group = name => el('div', { className: 'swatches', role: 'group', ariaLabel: name }), plain = group('Regular colors'), neon = group('Neon colors');
  const nameOf = c => { const t = c.replace('-', ' '); return t[0].toUpperCase() + t.slice(1); };
  const show = () => {
    label.textContent = `Color: ${nameOf(chosen)}`;
    for (const b of [...plain.children, ...neon.children]) { const on = b.dataset.color === chosen; b.setAttribute('aria-pressed', on); b.textContent = on ? '✓' : ''; }
  };
  for (const [box, list] of [[plain, COLORS], [neon, NEONS]]) for (const c of list) { const b = button('', () => { chosen = c; show(); }, `c-${c}`); b.dataset.color = c; b.ariaLabel = nameOf(c); box.append(b); }
  show();
  return { node: el('div', {}, label, plain, el('p', { className: 'muted', textContent: 'Neon' }), neon), get value() { return chosen; } };
}
function nameForm(title, value, color, done, about) {
  const colors = colorPicker(color);
  const input = el('input', { value, maxLength: 80, placeholder: 'For example, Recipes', autocomplete: 'off' }), error = el('p', { className: 'error', role: 'alert' }), ok = el('button', { textContent: 'Save', className: 'primary' });
  const form = el('form', { noValidate: true }, el('h2', { textContent: title }), about && el('p', { className: 'muted', textContent: about }), el('label', {}, 'Name', input), colors.node, error, el('div', { className: 'row' }, button('Cancel', () => $('dialog').close()), ok));
  form.onsubmit = async e => {
    e.preventDefault();
    if (ok.disabled) return;
    if (!input.value.trim()) { error.textContent = 'Enter a name.'; return; }
    ok.disabled = true; const saved = await done(input.value.trim(), colors.value); ok.disabled = false;
    if (saved) { $('dialog').close(); draw(); } else error.textContent = saved === null ? '' : 'That could not be saved.';
  };
  showDialog(form); if (!value) input.focus();
}
function chooseFolder(title, current, skip, done, fresh) { // with "fresh", a new folder can be made on the spot
  const pick = (id, name, depth) => { const b = button(name, async () => { if (id === current || await done(id)) $('dialog').close(); }, 'pick'); b.style.paddingLeft = `${8 + Math.min(depth, 8) * 20}px`; b.setAttribute('aria-current', id === current); return b; };
  showDialog(el('h2', { textContent: title }), el('div', {}, pick(null, 'All notes (top level)', 0), ...tree(folders, skip).map(({ folder, depth }) => pick(folder.id, folder.name, depth + 1))),
    fresh && el('div', { className: 'stack' }, button('New folder…', () => nameForm('New folder', '', COLORS[0], async (name, color) => { const f = { id: newId(), name, parent: null, color }; return await save({ folders: [f] }) && done(f.id); }))), closeRow());
}
const newFolder = parent => nameForm(parent ? `New folder in ${folderOf(parent).name}` : 'New folder', '', colorOf(folderOf(parent)), (name, color) => save({ folders: [{ id: newId(), name, parent, color }] }));
// Ready-made folders for the main screen. Their features are stored with the folder, so it can be renamed.
const READY = [
  { name: 'Expenses', on: { expenses: true }, about: 'Records with a date, item, amount, notes and pictures, folders for each type of expense, and weekly, monthly and yearly totals.' },
  { name: 'Gifts', on: { gifts: true }, about: 'Records with a date, name, cash amount or gift item, notes and pictures.' },
  { name: 'Food Shopping List', on: { checks: true }, notes: ['Vegetables', 'Fruits', 'Meat/Seafood', 'Seasonings', 'Herbs for Soup', 'Snacks', 'Others'], about: 'Pictures and typed items you can check off, Today’s Shopping List, and a note for each category: vegetables, fruits, meat/seafood, seasonings, herbs for soup, snacks and others.' }];
function readyFolder({ name: start, on, notes: titles = [], about }) {
  nameForm(`New ${start} folder`, start, COLORS[0], (name, color) => {
    if (folders.some(f => !f.parent && plain(f.name).trim() === plain(name)) && !confirm(`You already have a folder called ${name}. Make another one?`)) return null;
    const id = newId(), now = Date.now();
    return save({ folders: [{ id, name, parent: null, color, ...on }], notes: titles.map(title => ({ id: newId(), folder: id, title, text: '', created: now, updated: now, deleted: 0, pinned: false, photos: [] })) });
  }, about);
}
// A drop-down that looks like a button: always shows its label, and runs "pick" with the chosen value.
function pickMenu(label, options, pick) {
  const menu = el('select', { className: label.length > 12 ? 'menu long' : 'menu', ariaLabel: label, onchange: () => { const v = menu.value; menu.value = ''; if (v) pick(v); } },
    el('option', { value: '', textContent: label, disabled: true, hidden: true }), ...options.map(o => el('option', o)));
  menu.value = ''; return menu;
}
const folderMenu = () => pickMenu('New folder', [...READY.map((x, i) => ({ value: i, textContent: x.name })), { value: 'own', textContent: 'My own folder…' }], v => v === 'own' ? newFolder(null) : readyFolder(READY[v]));
// Types of expense are folders with the same features as the expense folder they are in.
const TYPES = ['Clothing/Shoes', 'Food', 'Gift', 'Household', 'Snacks'];
function typeMenu(parent) {
  const have = new Set(subfolders(folders, parent).map(f => plain(f.name).trim())), add = name => nameForm('New expense type', name, colorOf(folderOf(parent)), (name, color) => save({ folders: [{ id: newId(), name, parent, color, expenses: true }] }));
  return pickMenu('New expense type', [...TYPES.map(t => { const there = have.has(plain(t)); return { value: t, disabled: there, textContent: there ? `${t} (already added)` : t }; }), { value: 'own', textContent: 'My own type…' }], v => add(v === 'own' ? '' : v));
}
function folderOptions(f) {
  showDialog(el('h2', { textContent: f.name }), el('div', { className: 'stack' },
    button('Rename or change color', () => nameForm('Name and color', f.name, colorOf(f), (name, color) => save({ folders: [{ ...f, name, color }] }))),
    button('Move to another folder', () => chooseFolder(`Move ${f.name} to`, f.parent, f.id, async id => { const ok = await save({ folders: [{ ...f, parent: id }] }); draw(); return ok; })),
    button(`Turn ${checksOn(folders, f.id) ? 'off' : 'on'} shopping checks`, async () => { if (await save({ folders: [{ ...f, checks: !checksOn(folders, f.id) }] })) { $('dialog').close(); draw(); } }),
    button(giftsOn(folders, f.id) ? 'Turn off gift list' : 'Make this a gift list', async () => { const on = !giftsOn(folders, f.id); if (await save({ folders: [{ ...f, gifts: on, ...(on ? { expenses: false } : {}) }] })) { $('dialog').close(); draw(); } }),
    button(expensesOn(folders, f.id) ? 'Turn off expense list' : 'Make this an expense list', async () => { if (await save({ folders: [{ ...f, expenses: !expensesOn(folders, f.id) }] })) { $('dialog').close(); draw(); } }),
    expensesOn(folders, f.id) && button(showsFees(f.id) ? 'Hide the fees column' : 'Show a fees column', async () => { if (await save({ folders: [{ ...f, fees: !showsFees(f.id) }] })) { $('dialog').close(); draw(); } }),
    button('Delete folder', () => deleteFolder(f), 'danger')), closeRow());
}
async function deleteFolder(f) {
  const ids = withDescendants(folders, f.id), inside = notes.filter(n => ids.includes(n.folder) && !n.deleted), subs = ids.length - 1;
  const what = [subs && plural(subs, 'folder'), inside.length && plural(inside.length, 'note')].filter(Boolean).join(' and ');
  if (!confirm(`Delete ${f.name}?${what ? ` It contains ${what}.` : ''}${inside.length ? ` The notes will stay in Recently deleted for ${TRASH_DAYS} days.` : ''}`)) return;
  const now = Date.now();
  // Older deleted notes from these folders stay restorable; they go back to the top level.
  if (await save({ dropFolders: ids, notes: notes.filter(n => ids.includes(n.folder)).map(n => ({ ...n, folder: null, deleted: n.deleted || now })) })) { $('dialog').close(); goUp(toFolder(f.parent)); }
}

const folderIcon = f => { const i = icon(FOLDER); i.classList.add('folder', `c-${colorOf(f)}`); return i; };
const buyCount = id => toBuy(folders, notes, id).reduce((sum, n) => sum + buyTotal(n), 0);
const buyText = count => count > 0 && el('small', { className: 'buy', textContent: `✓ ${count} to buy` });
const folderRow = (f, sub) => el('button', { type: 'button', className: expensesOn(folders, f.id) ? 'item total' : 'item', onclick: () => go(toFolder(f.id)) }, folderIcon(f), el('span', {}, el('b', { textContent: f.name }), sub && el('small', { textContent: sub }), buyText(buyCount(f.id))), el('span', { className: 'count', textContent: countIn(folders, notes, f.id) }));
function noteRow(n, sub, onclick = () => go(`#/n/${n.id}`)) {
  const text = snippet(n), img = n.photos.length ? el('img', { alt: '' }) : null;
  if (img) thumbURL(n.photos[0]).then(u => { if (u) img.src = u; });
  return el('button', { type: 'button', className: 'item', onclick }, n.pinned && !n.deleted && icon(PIN), el('span', {}, el('b', { textContent: titleOf(n) }), text && el('small', { textContent: text }), el('small', { textContent: sub || when(n.updated) }), !n.deleted && checksOn(folders, n.folder) && buyText(buyTotal(n))), img);
}
// A folder's gifts or expenses as a table, newest first. Tapping a row opens that entry.
const dayText = d => d ? new Date(`${d}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date';
const showsFees = id => typeof feesOn === 'function' && feesOn(folders, id);
function recordTable(list, expenses, picked, changed) { // with "picked", a set of ids, rows are chosen instead of opened
  const fees = expenses && showsFees(list[0].folder), feeSum = l => l.reduce((t, n) => t + feesOf(n), 0);
  const row = n => {
    const pic = n.photos.length > 0 && el('img', { alt: plural(n.photos.length, 'picture') }), open = () => { if (!picked) return go(`#/n/${n.id}`); picked.delete(n.id) || picked.add(n.id); mark(); changed(); };
    const box = picked && el('span', { className: 'box', ariaHidden: 'true' }), mark = () => { box.textContent = picked.has(n.id) ? '✓' : ''; name.setAttribute('aria-pressed', picked.has(n.id)); };
    const name = el('button', { type: 'button', ariaLabel: `${picked ? 'Choose' : 'Open'} ${titleOf(n)}, ${dayText(recordOf(n).date)}`, onclick: e => { e.stopPropagation(); open(); } }, box, el('span', { textContent: n.title.trim() || 'No name' }));
    if (picked) mark();
    if (pic) thumbURL(n.photos[0]).then(u => { if (u) pic.src = u; });
    return el('tr', { onclick: open }, el('td', { textContent: dayText(recordOf(n).date) }), el('td', {}, name),
      el('td', { className: expenses && toCents(n.expense.amount) !== null ? 'amount' : '', textContent: (expenses ? amountText(n) : giftWhat(n)) || '–' }), fees && el('td', { className: 'amount', textContent: feesOf(n) ? money(feesOf(n)) : '–' }), el('td', {}, el('div', { className: 'giftnote', textContent: n.text.trim() }), pic, n.photos.length > 1 && el('small', { textContent: ` +${n.photos.length - 1}` })));
  };
  // Under the last of two or more items bought on the same date: their total, and a button to make them one receipt.
  const dayTotal = date => {
    const day = list.filter(n => n.expense.date === date); if (day.length < 2) return null;
    return el('tr', { className: 'daysum' }, el('th', { colSpan: fees ? 5 : 4, scope: 'row' }, el('div', {}, el('span', { textContent: `${dayText(date)} total (${plural(day.length, 'item')})` }), el('b', { textContent: money(day.reduce((t, n) => t + (toCents(n.expense.amount) || 0), 0)) })), fees && el('div', { className: 'feesum' }, el('span', { textContent: 'Fees in this total' }), el('b', { textContent: money(feeSum(day)) })), !picked && button('Save as one receipt', () => combineExpenses(day))));
  };
  return el('table', { className: `gifts${expenses ? ' spending' : ''}${fees ? ' fees' : ''}${picked ? ' picking' : ''}` }, el('thead', {}, el('tr', {}, ...(fees ? ['Date', 'Item', 'Order Total', 'Total fees', 'Notes'] : expenses ? ['Date', 'Item', 'Amount', 'Notes'] : ['Date', 'Name', 'Cash or gift', 'Notes']).map(t => el('th', { scope: 'col', textContent: t })))), el('tbody', {}, ...list.flatMap((n, i) => [row(n), expenses && n.expense.date && n.expense.date !== list[i + 1]?.expense.date && dayTotal(n.expense.date)]).filter(Boolean)), expenses && el('tfoot', {}, el('tr', {}, el('th', { colSpan: 2, scope: 'row', textContent: `Total (${plural(list.length, 'item')})` }), el('td', { className: 'amount', textContent: money(list.reduce((t, n) => t + (toCents(n.expense.amount) || 0), 0)) }), fees && el('td', { className: 'amount', textContent: money(feeSum(list)) }), el('td'))));
}
// Expense totals by week, month or year, newest first, for a folder and the folders inside it.
const toSummary = id => `#/sum/${id}`, PERIODS = [['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly']], PERIODS_SHOWN = 12;
let summaryBy = 'month';
const today = () => isoDay(new Date());
const spentNow = (id, by) => summary(folders, notes, id, by).periods.find(p => p.start === periodOf(today(), by))?.total || 0;
const spentEver = id => summary(folders, notes, id, 'year').periods.reduce((t, p) => t + p.total, 0);
function periodText(start, by) {
  const d = new Date(`${start}T12:00`), text = (x, o) => x.toLocaleDateString(undefined, o);
  if (by === 'year') return start.slice(0, 4);
  if (by === 'month') return text(d, { month: 'long', year: 'numeric' });
  const end = new Date(d); end.setDate(d.getDate() + 6);
  return `${text(d, { month: 'short', day: 'numeric', ...(d.getFullYear() === end.getFullYear() ? {} : { year: 'numeric' }) })} – ${text(end, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}
function drawSummary(id) {
  const f = folderOf(id), box = el('div'), tabs = el('div', { className: 'segments', role: 'group', ariaLabel: 'Summary by' }); let shown = PERIODS_SHOWN;
  const fill = () => {
    const by = summaryBy, { periods, skipped } = summary(folders, notes, id, by), current = periodOf(today(), by), typed = folders.some(x => x.parent === id);
    tabs.replaceChildren(...PERIODS.map(([key, name]) => { const b = button(name, () => { summaryBy = key; shown = PERIODS_SHOWN; fill(); [...tabs.children].find(x => x.textContent === name).focus(); }); b.setAttribute('aria-pressed', key === by); return b; }));
    box.replaceChildren(...[...periods.slice(0, shown).map(p => el('section', { className: 'card pad sum' },
      el('h2', {}, el('span', {}, periodText(p.start, by), p.start === current && el('small', { textContent: `This ${by}` })), el('b', { textContent: money(p.total) })),
      ...(typed ? p.types.map(t => el('button', { type: 'button', className: 'sumrow', onclick: () => t.folder === id ? goUp(toFolder(id)) : go(toFolder(t.folder)) }, el('span', { textContent: t.folder === id ? `${f.name} (no type)` : folderOf(t.folder).name }), el('span', { textContent: money(t.total) }))) : []),
      el('p', { className: 'muted', textContent: plural(p.count, 'expense') }))),
    periods.length > shown && button('Show earlier', () => { shown += PERIODS_SHOWN; fill(); }, 'wide'),
    !periods.length && el('div', { className: 'card' }, el('p', { className: 'empty', textContent: 'No expenses yet. Totals will show up here once you add some.' })),
    skipped > 0 && el('p', { className: 'muted', textContent: `${plural(skipped, 'expense')} without a date or a correct amount ${skipped === 1 ? 'isn’t' : 'aren’t'} counted.` })].filter(Boolean));
  };
  fill();
  $('view').replaceChildren(el('nav', { className: 'crumbs' }, button(`‹ ${f.name}`, () => goUp(toFolder(id)))), el('h1', { textContent: `${f.name} summary` }), tabs, box);
}
// In a folder with types inside, a new expense first asks for its type.
function addExpense(id) {
  const types = tree(folders, null, id).filter(({ folder }) => expensesOn(folders, folder.id));
  if (!types.length) return newNote(id, 'expense');
  const pick = (to, name, depth) => { const b = button(name, () => { $('dialog').close(); newNote(to, 'expense'); }, 'pick'); b.style.paddingLeft = `${8 + Math.min(depth, 8) * 20}px`; return b; };
  showDialog(el('h2', { textContent: 'What type of expense?' }), el('div', {}, ...types.map(({ folder, depth }) => pick(folder.id, folder.name, depth)), pick(id, `No type (keep in ${folderOf(id).name})`, 0)), closeRow());
}
const pathText = id => ['All notes', ...pathTo(folders, id).map(f => f.name)].join(' › ');

// Checkable items. "set" gets the new state and says whether it could be saved.
function checkable(node, on, set, name) {
  const show = () => { node.setAttribute('aria-pressed', on); name(on); };
  node.onclick = async () => { on = !on; show(); if (await set(on) === false) { on = !on; show(); } };
  show(); return node;
}
// A picture with its check box in the corner and its name underneath: a box to type in, or plain text without "rename".
function buyTile(view, i, on, set, name, rename) {
  const buy = el('button', { type: 'button', className: 'check' }, el('span', { className: 'box', ariaHidden: 'true' })), tile = el('div', {}, el('div', { className: 'shot' }, view, buy));
  const label = v => { buy.ariaLabel = `Buy ${v || `picture ${i + 1}`}`; }; label(name);
  if (rename) {
    const box = el('textarea', { className: 'name', rows: 2, maxLength: 60, value: name, placeholder: 'Name', ariaLabel: `Name of picture ${i + 1}`, autocomplete: 'off',
      oninput: () => { if (/\n/.test(box.value)) box.value = box.value.replace(/\s*\n\s*/g, ' '); label(box.value.trim()); fit(); rename(box.value); },
      onkeydown: k => { if (k.key === 'Enter' && !k.isComposing) { k.preventDefault(); box.blur(); } } });
    // Two lines, or as many as a longer name needs.
    const fit = () => { box.style.height = 'auto'; if (box.scrollHeight > box.clientHeight) box.style.height = `${box.scrollHeight + 2}px`; };
    tile.append(box); requestAnimationFrame(fit);
  } else if (name) tile.append(el('p', { className: 'name', textContent: name }));
  checkable(buy, on, set, v => { buy.firstChild.textContent = v ? '✓' : ''; tile.className = v ? 'tile on' : 'tile'; }); return tile;
}
function buyLine(text, on, set) {
  const box = el('span', { className: 'box', ariaHidden: 'true' }), row = el('button', { type: 'button', className: 'line' }, box, el('span', { textContent: text }));
  return checkable(row, on, set, v => { box.textContent = v ? '✓' : ''; });
}
const pictureButton = (p, i, onclick, large) => {
  const img = el('img', { alt: '' }); thumbURL(p).then(u => { if (u) img.src = u; });
  if (large) img.onload = () => { img.onload = null; if (Math.max(img.naturalWidth, img.naturalHeight) === 160) sharpen(p, () => notes.some(n => n.photos.includes(p))).then(u => { if (u) img.src = u; }); };
  const b = el('button', { type: 'button', ariaLabel: `View picture ${i + 1}`, onclick }, img); b.dataset.photo = p; return b;
};
async function uncheckAll(id) {
  const count = buyCount(id);
  if (confirm(`Uncheck ${count === 1 ? 'the 1 checked item' : `all ${count} checked items`}? The pictures and notes stay.`) && await save({ notes: toBuy(folders, notes, id).map(n => ({ ...n, checked: [], checkedLines: [] })) })) draw();
}
// Today's Shopping List: everything checked in a folder (or everywhere) on one page. It only shows the items; they stay in their own notes. Unchecked items stay in view until the page is left, so a wrong tap can be undone.
const TODAY = 'Today’s Shopping List', BAG = '<path d="M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8M9.500 14l2 2 3.500-3.500"/>', toToday = id => id ? `#/buy/${id}` : '#/buy';
// The check is for the moment when an update has only partly arrived and logic.js is still the older one.
const canWrite = id => typeof shoppingFolder === 'function' && shoppingFolder(folders, id);
let buyQueue = Promise.resolve();
function drawBuy(id) {
  const f = folderOf(id), about = el('p', { className: 'muted' }), count = el('b', { role: 'status' }), show = () => { const n = buyCount(id); count.textContent = n ? `${plural(n, 'item')} to buy` : groups.children.length ? 'All done. Nothing left to buy.' : 'Nothing checked yet.'; clear.hidden = !n;
    about.textContent = groups.children.length ? 'Tap an item to uncheck it once you have it. It stays in its own note for next time.' : 'Write what you need above, or open a category and check the items. They will show up here.'; };
  const clear = button('Uncheck all', () => uncheckAll(id));
  // One at a time and always from the newest copy, so quick taps don't undo each other.
  const setter = (noteId, line, key) => on => buyQueue = buyQueue.then(async () => {
    const n = notes.find(x => x.id === noteId); if (!n) return false;
    const ok = await save({ notes: [{ ...n, ...withCheck(n, line, key, on) }] }); show(); return ok;
  });
  const lineRow = (n, l) => { const row = buyLine(l, true, setter(n.id, true, l)); row.dataset.key = `${n.id}|${nameKey(l)}`; return row; };
  const tileOf = (n, p, i) => { const tile = buyTile(pictureButton(p, i, () => viewPhoto(p), true), i, true, setter(n.id, false, p), nameOf(n, p)); tile.dataset.key = `${n.id}|${p}`; return tile; };
  const section = n => { const s = el('section', { className: 'card pad' }, el('h2', {}, button(titleOf(n), () => go(`#/n/${n.id}`), 'open')), ...checkedLinesIn(n).map(l => lineRow(n, l)), el('div', { className: 'pics checks' }, ...checkedIn(n).map((p, i) => tileOf(n, p, i)))); s.dataset.note = n.id; return s; };
  const groups = el('div', {}, ...toBuy(folders, notes, id).sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true, sensitivity: 'base' })).map(section));
  // Writing an item: checks the same item if a category has it, otherwise adds it to the note "Written items".
  const write = text => buyQueue = buyQueue.then(async () => {
    const found = writtenItem(folders, notes, id, text); if (!found) return false;
    const { note, line, photo, changes } = found, n = note ? { ...note, ...changes } : { id: newId(), title: WRITTEN, created: Date.now(), updated: Date.now(), deleted: 0, pinned: false, photos: [], ...changes };
    if (!await save({ notes: [n] })) return false;
    const key = `${n.id}|${photo || nameKey(line)}`, box = [...groups.children].find(s => s.dataset.note === n.id), shown = box && [...box.querySelectorAll('[data-key]')].find(x => x.dataset.key === key), fresh = photo ? tileOf(n, photo, n.photos.indexOf(photo)) : lineRow(n, line);
    if (!box) groups.prepend(section(n)); else if (shown) shown.replaceWith(fresh); else if (photo) box.lastChild.append(fresh); else box.lastChild.before(fresh);
    show(); return true;
  });
  const input = el('input', { type: 'text', maxLength: 200, placeholder: 'Write an item to buy', ariaLabel: 'Write an item to buy', autocomplete: 'off', enterKeyHint: 'done' });
  const form = canWrite(id) && el('form', { className: 'writeitem' }, input, el('button', { textContent: 'Add', className: 'primary' }));
  if (form) form.onsubmit = async e => { e.preventDefault(); const t = input.value.trim(); input.focus(); if (!t) return; input.value = ''; if (!await write(t) && !input.value) input.value = t; };
  show();
  $('view').replaceChildren(...[el('nav', { className: 'crumbs' }, button(`‹ ${f ? f.name : 'All notes'}`, () => goUp(toFolder(id)))), el('h1', { textContent: TODAY }), form, el('div', { className: 'buying' }, el('div', {}, count, clear)), about, groups].filter(Boolean));
}

function drawFolder(id) {
  const f = folderOf(id), list = el('div', { className: 'card' }), spending = expensesOn(folders, id), gifting = giftsOn(folders, id), listing = spending || gifting, records = listing ? recordsIn(notes, id, spending ? 'expense' : 'gift') : [];
  const table = listing && (records.length > 0 || !spending || !subfolders(folders, id).length) && el('div', { className: 'card' }, records.length ? recordTable(records, spending) : el('p', { className: 'empty', textContent: spending ? 'No expenses yet. Tap Add expense to record one.' : 'No gifts yet. Tap Add gift to record one.' }));
  // Choose rows in the table, then delete them or (expenses) move them to the folder they belong in.
  const showTable = picked => {
    if (!picked) return table.replaceChildren(recordTable(records, spending), button(spending ? 'Move or delete items' : 'Delete items', () => showTable(new Set()), 'wide movebar'));
    const root = spending && scanRoot(id), count = el('p', { className: 'muted', role: 'status' }), menu = spending && pickMenu('Move to…', placeOptions(root).map(o => ({ ...o, disabled: (o.value || root) === id, value: `to:${o.value}` })), async v => {
      const done = await moveExpenses(picked, v.slice(3), root); if (!done) return;
      draw(); alert(`Moved ${plural(done.count, 'expense')} to ${folderOf(done.folder).name}.`);
    });
    const remove = button('Delete', async () => {
      const list = notes.filter(n => picked.has(n.id) && live(n)), now = Date.now();
      if (!confirm(`Delete ${plural(list.length, 'item')}? You can get ${list.length === 1 ? 'it' : 'them'} back from Recently deleted for ${TRASH_DAYS} days.`)) return;
      if (await save({ notes: list.map(n => ({ ...n, deleted: now, updated: now })) })) draw();
    }, 'danger');
    const join = spending && button('Save as one receipt', () => combineExpenses(records.filter(n => picked.has(n.id))), 'wide');
    const every = button('', () => { const all = picked.size < records.length; showTable(new Set(all ? records.map(n => n.id) : [])); });
    const show = () => { count.textContent = picked.size ? `${plural(picked.size, 'item')} chosen` : `Tap the items you want to ${spending ? 'move or delete' : 'delete'}.`; if (menu) menu.disabled = !picked.size; remove.disabled = !picked.size; if (join) join.disabled = picked.size < 2; every.textContent = picked.size < records.length ? 'Select all' : 'Select none'; }; show();
    table.replaceChildren(el('div', { className: 'movetop' }, count, el('div', { className: 'row' }, button('Cancel', () => showTable()), every), el('div', { className: 'row' }, menu, remove), join), recordTable(records, spending, picked, show));
    table.scrollIntoView({ block: 'start' });
  };
  if (records.length) showTable();
  // Choose notes in the list, then the folder to move them to. "moving" holds the chosen ones.
  let moving = null;
  const movable = () => listedIn(folders, notes, id).filter(n => !records.includes(n)), moveBox = el('div');
  const showMove = () => {
    moveBox.hidden = !!query.trim() || !movable().length;
    if (!moving) return moveBox.replaceChildren(button('Move notes to another folder', () => { moving = new Set(); fill(); list.scrollIntoView({ block: 'start' }); }, 'wide'));
    const to = button('Move to…', () => chooseFolder(`Move ${plural(moving.size, 'note')} to`, id, null, async folder => {
      const chosen = movable().filter(n => moving.has(n.id)); if (!await save({ notes: chosen.map(n => ({ ...n, folder })) })) return false;
      $('dialog').close(); draw(); alert(`Moved ${plural(chosen.length, 'note')} to ${folderOf(folder)?.name || 'All notes'}.`); return true;
    }, true), 'primary'); to.disabled = !moving.size;
    moveBox.replaceChildren(el('div', { className: 'card pad movenotes' }, el('p', { role: 'status', textContent: moving.size ? `${plural(moving.size, 'note')} chosen` : 'Tap the notes you want to move.' }), el('div', { className: 'row' }, button('Cancel', () => { moving = null; fill(); }), to)));
  };
  const moveRow = n => { const line = buyLine(titleOf(n), moving.has(n.id), on => { on ? moving.add(n.id) : moving.delete(n.id); showMove(); }), text = snippet(n); if (text) line.lastChild.append(el('small', { textContent: text })); return line; };
  const fill = () => {
    showMove();
    let rows; if (table) table.hidden = !!query.trim();
    if (query.trim()) {
      const r = search(folders, notes, query);
      rows = [...r.folders.map(x => folderRow(x, pathText(x.parent))), ...r.notes.map(n => noteRow(n, `${pathText(n.folder)} · ${recordOf(n) ? dayText(recordOf(n).date) : when(n.updated)}`))];
      if (!rows.length) rows = [el('p', { className: 'empty', textContent: 'Nothing found.' })];
    } else if (moving) rows = movable().map(moveRow);
    else {
      rows = [...subfolders(folders, id).map(x => folderRow(x, expensesOn(folders, x.id) && `${money(spentNow(x.id, 'month'))} this month · ${money(spentEver(x.id))} total`)), ...listedIn(folders, notes, id).filter(n => !records.includes(n)).map(n => noteRow(n, recordOf(n) && dayText(recordOf(n).date)))];
      if (!rows.length && !listing) rows = [el('p', { className: 'empty', textContent: f ? 'This folder is empty.' : 'No notes yet. Tap New note to write one, or New folder to get organized.' })];
    }
    list.hidden = !rows.length; list.replaceChildren(...rows);
  };
  const find = el('input', { type: 'search', className: 'search', placeholder: 'Search all notes', ariaLabel: 'Search all notes', value: query, autocomplete: 'off', oninput: () => { query = find.value; fill(); } });
  fill();
  const up = f && el('nav', { className: 'crumbs', ariaLabel: 'Folder path' }, ...[null, ...pathTo(folders, id).slice(0, -1)].flatMap((x, i) => [i ? '›' : '', button(x ? x.name : '‹ All notes', () => goUp(toFolder(x && x.id)))]));
  const gone = notes.filter(n => n.deleted), buying = buyCount(id);
  $('view').replaceChildren(...[up, el('h1', {}, f && folderIcon(f), f ? f.name : 'My Notes'), find,
    spending ? button('Add expense', () => addExpense(id), 'primary wide') : gifting && button('Add gift', () => newNote(id, 'gift'), 'primary wide'), spending && button(scan ? 'Finish checking your receipt (not saved yet)' : 'Scan receipt', () => scan ? go(`#/scan/${scan.folder}`) : startScan(id), 'wide'),
    el('div', { className: 'row' }, button('New note', () => newNote(id), listing ? '' : 'primary'), spending ? typeMenu(id) : f ? button('New sub-folder', () => newFolder(id)) : folderMenu()),
    !f && button(scan ? 'Finish checking your receipt (not saved yet)' : 'Scan receipt', scanFromHome, 'wide'),
    (buying > 0 || (f ? checksOn(folders, id) : canWrite(null))) && el('div', { className: 'card' }, el('button', { type: 'button', className: 'item', onclick: () => go(toToday(id)) }, icon(BAG), el('span', {}, el('b', { textContent: TODAY }), buying ? buyText(buying) : el('small', { textContent: 'Nothing checked yet' })))),
    spending && el('div', { className: 'card' }, el('button', { type: 'button', className: 'item total', onclick: () => go(toSummary(id)) }, icon(CHART), el('span', {}, el('b', { textContent: 'Summary' }), el('small', { textContent: `${money(spentNow(id, 'week'))} this week · ${money(spentNow(id, 'month'))} this month` })))), ...(spending ? [list, moveBox, table] : [table, list, moveBox]),
    f && el('div', { className: 'row' }, button('Folder name, color, move or delete', () => folderOptions(f))),
    !f && gone.length > 0 && el('div', { className: 'card' }, el('button', { type: 'button', className: 'item', onclick: () => go('#/trash') }, icon(BIN), el('span', {}, el('b', { textContent: 'Recently deleted' })), el('span', { className: 'count', textContent: gone.length }))),
    !f && el('section', { className: 'card pad' }, el('h2', { textContent: 'Backup' }), el('p', { className: 'muted', textContent: 'Your notes and pictures are stored only on this device. Deleting the app deletes them, so save a backup now and then. Restoring adds to what’s here.' }),
      el('div', { className: 'row' }, el('button', { type: 'button', id: 'backup', textContent: 'Save backup', onclick: saveBackup }), button('Restore', () => $('file').click()))), !f && manual()].filter(Boolean));
}
function drawTrash() {
  const gone = notes.filter(n => n.deleted).sort((a, b) => b.deleted - a.deleted);
  const drop = list => save({ dropNotes: list.map(n => n.id), dropPhotos: list.flatMap(n => n.photos) });
  const open = n => showDialog(el('h2', { textContent: titleOf(n) }), el('p', { className: 'muted', textContent: n.text.slice(0, 400) }), el('div', { className: 'stack' },
    button('Put it back', async () => { if (await save({ notes: [{ ...n, deleted: 0, folder: folderOf(n.folder) ? n.folder : null }] })) { $('dialog').close(); draw(); } }, 'primary'),
    button('Delete forever', async () => { if (confirm('Delete this note forever?') && await drop([n])) { $('dialog').close(); draw(); } }, 'danger')), closeRow());
  $('view').replaceChildren(el('nav', { className: 'crumbs' }, button('‹ All notes', () => goUp(home))), el('h1', { textContent: 'Recently deleted' }), el('p', { className: 'muted', textContent: `Notes are removed for good after ${TRASH_DAYS} days.` }),
    el('div', { className: 'card' }, ...(gone.length ? gone.map(n => noteRow(n, `Deleted ${when(n.deleted)}`, () => open(n))) : [el('p', { className: 'empty', textContent: 'Nothing here.' })])),
    ...(gone.length ? [button('Delete all forever', async () => { if (confirm(`Delete ${plural(gone.length, 'note')} forever?`) && await drop(gone)) draw(); }, 'danger')] : []));
}

function newNote(folder, kind) { // kind: "gift", "expense" or nothing
  const now = Date.now();
  const n = { id: newId(), folder, title: '', text: '', created: now, updated: now, deleted: 0, pinned: false, photos: [], ...(kind ? { [kind]: { date: today(), [kind === 'gift' ? 'what' : 'amount']: '' } } : {}) };
  notes.push(n); go(`#/n/${n.id}`); // stored as soon as something is typed; dropped again if left empty
}
// Typing is saved after a short pause, and at once when leaving the note or the app.
function flush() {
  const e = editing;
  if (!e || !e.dirty) return e?.saving || Promise.resolve(true);
  clearTimeout(e.timer); e.dirty = false;
  e.saving = (e.saving || Promise.resolve()).then(() => save({ notes: [{ ...e.note }] })).then(ok => {
    if (!ok) e.dirty = true;
    if (!e.dirty) e.state.textContent = 'Saved'; else if (!ok) e.state.textContent = 'Not saved';
    return ok;
  });
  return e.saving;
}
// A closing app has no time to finish a normal save, so unsaved text is also copied somewhere instant.
const DRAFT = 'my-notes.draft';
function keepDraft() {
  if (editing?.dirty) try { localStorage.setItem(DRAFT, JSON.stringify(editing.note)); } catch { /* the normal save still runs */ }
  flush();
}
async function recoverDraft() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(DRAFT)); } catch { /* unreadable copy */ }
  const stored = d && notes.find(n => n.id === d.id);
  if (d && !isEmpty(d) && (!stored || d.updated > stored.updated) && !await save({ notes: [{ ...d, folder: folderOf(d.folder) ? d.folder : null }] })) return; // try again next time
  try { localStorage.removeItem(DRAFT); } catch { /* nothing to clear */ }
}
function touched(changes) {
  const e = editing;
  Object.assign(e.note, changes, { updated: Date.now() });
  e.dirty = true; e.state.textContent = 'Saving…';
  clearTimeout(e.timer); e.timer = setTimeout(flush, 400);
}
async function leaveNote() {
  const e = editing;
  if (!e) return;
  const done = flush(); editing = null;
  await done;
  if (e.adding) await e.adding;
  if (isEmpty(e.note) && !e.note.deleted) { await save({ dropNotes: [e.note.id] }); }
}
// The shared pictures: choose a category and which ones to add. Ones whose name is already in the note are left out.
const SHARED = [['Vegetables', /veg|produce|greens/i], ['Fruits', /fruit/i], ['Seasonings', /season|sauce|spice|condiment/i], ['Herbs for Soup', /herb|soup/i], ['Snacks', /snack/i], ['Others', /other|dried/i]];
const sharedFor = title => SHARED.find(([, words]) => words.test(title))?.[0];
async function chooseShared(start, have, done) {
  let list;
  try { const r = await fetch('shared/list.json'); if (!r.ok) throw 0; list = await r.json(); } catch { return alert('The pictures couldn’t be loaded. Check your internet connection and try again.'); }
  const known = new Set(have.map(nameKey)); let left = [], rows = [], chosen = new Set();
  const pick = el('select', { onchange: () => fill() }, ...SHARED.map(([name]) => el('option', { value: name, textContent: name }))), text = el('p', { className: 'muted' }), box = el('div', { className: 'veg' }), every = el('div', { className: 'row' }, button('Check all', () => all(true)), button('Uncheck all', () => all(false)));
  const go = button('', () => { const picks = left.filter(v => chosen.has(v)); $('dialog').close(); done(picks.map(v => async () => { const r = await fetch(v.file); if (!r.ok) throw 0; return r.blob(); }), picks.map(v => v.name)); }, 'primary');
  const show = () => { go.textContent = `Add ${plural(chosen.size, 'picture')}`; go.disabled = !chosen.size; };
  const all = on => rows.forEach(r => { if ((r.getAttribute('aria-pressed') === 'true') !== on) r.click(); });
  const fill = () => {
    left = list.filter(v => v.cat === pick.value && !known.has(nameKey(v.name))); chosen = new Set(left);
    rows = left.map(v => { const line = buyLine(v.name, true, on => { on ? chosen.add(v) : chosen.delete(v); show(); }); line.append(el('img', { src: v.file, alt: '', loading: 'lazy' })); return line; });
    text.textContent = left.length ? 'Uncheck the ones you don’t want, then tap Add. You can rename or remove them later.' : 'All of these pictures are already in this note.';
    every.hidden = go.hidden = !left.length; box.replaceChildren(...rows); show();
  };
  pick.value = start || SHARED[0][0]; fill();
  showDialog(el('h2', { textContent: 'Ready-made pictures' }), el('label', {}, 'Category', pick), text, every, box,
    el('p', { className: 'muted' }, el('a', { href: 'shared/credits.html', target: '_blank', rel: 'noopener', textContent: 'Picture credits' })), el('div', { className: 'row sticky' }, button('Close', () => $('dialog').close()), go));
}
function drawNote(id) {
  const stored = notes.find(n => n.id === id);
  if (!stored || stored.deleted) return location.replace(home);
  const note = { ...stored, photos: [...stored.photos] }, state = el('span', { className: 'state', role: 'status', textContent: isEmpty(note) ? '' : `Edited ${when(note.updated)}` });
  const e = editing = { note, state, dirty: false, timer: 0, saving: null, adding: null };
  const title = el('input', { value: note.title, placeholder: stored.gift ? 'Who is it from or for?' : stored.expense ? 'What did you buy or pay for?' : 'Title', maxLength: 200, ariaLabel: stored.gift ? 'Name' : stored.expense ? 'Item or product' : 'Title', autocomplete: 'off', oninput: () => { touched({ title: title.value }); showVeg(); } });
  const text = el('textarea', { value: note.text, placeholder: stored.gift ? 'Occasion, thank-you sent…' : stored.expense ? 'Store, how you paid…' : 'Write anything…', ariaLabel: recordOf(stored) ? 'Notes' : 'Note', oninput: () => { grow(); touched({ text: text.value }); showFees(); type.hidden = !checking() || !itemsIn(note).length; } });
  title.onkeydown = k => { if (k.key === 'Enter' && !k.isComposing) { k.preventDefault(); if (!text.hidden) text.focus(); } };
  const grow = () => { const y = scrollY; text.style.height = 'auto'; text.style.height = `${text.scrollHeight}px`; if (scrollY !== y) scrollTo(0, y); };
  const kind = note.gift ? 'gift' : note.expense ? 'expense' : ''; // what this entry is; plain notes have no kind
  const checking = () => !kind && checksOn(folders, note.folder);
  const replace = old => {
    const swap = async file => {
      state.textContent = 'Replacing picture…';
      try {
        const p = await shrinkPhoto(file), pid = newId(); await flush();
        const next = { ...note, ...swapPhoto(note, old, pid), updated: Date.now() };
        if (!await save({ notes: [next], photos: { [pid]: p }, dropPhotos: [old] })) throw 0;
        Object.assign(note, swapPhoto(note, old, pid), { updated: next.updated }); await save({ notes: [{ ...note }] }); // keeps anything typed meanwhile
        state.textContent = 'Saved'; showPics();
      } catch { state.textContent = ''; alert('The picture couldn’t be replaced. The old one is still there.'); }
    };
    const files = ['camera', 'gallery'].map(kind => el('input', { type: 'file', accept: 'image/*', hidden: true, id: `replace-${kind}`, ...(kind === 'camera' ? { capture: 'environment' } : {}), onchange: x => { const f = x.target.files[0]; if (f) { $('dialog').close(); e.adding = swap(f); } } }));
    showDialog(el('h2', { textContent: `Replace ${nameOf(note, old) || 'picture'}` }), checking() && el('p', { className: 'muted', textContent: 'The name and check mark stay the same.' }),
      el('div', { className: 'stack' }, button('Take photo', () => files[0].click(), 'primary'), button('Choose a picture', () => files[1].click())), ...files, el('div', { className: 'row' }, button('Cancel', () => $('dialog').close())));
  };
  const pics = el('div'), showPics = () => {
    const checks = checking(); pics.className = checks ? 'pics checks' : 'pics';
    pics.replaceChildren(...note.photos.map((p, i) => {
      const view = pictureButton(p, i, () => viewPhoto(p, async gone => {
        touched(withoutPhoto(note, gone)); await flush(); await save({ dropPhotos: [gone] }); showPics();
      }, replace), checks);
      return checks ? buyTile(view, i, checkedIn(note).includes(p), setCheck(false, p), nameOf(note, p), v => touched({ names: { ...note.names, [p]: v.trim() } })) : view;
    }));
  };
  // Like pinning, checking doesn't count as editing the note, so the notes keep their order.
  const setCheck = (line, key) => on => { Object.assign(note, withCheck(note, line, key, on)); e.dirty = true; return flush(); };
  // In shopping folders the typed lines are shown as items to check, with a button to go back to typing.
  let typing = !itemsIn(note).length;
  const items = el('div', { className: 'lines' }), type = button('', () => { typing = !typing; showText(); if (typing) { grow(); text.focus(); } });
  const showText = () => {
    const checks = checking(), some = itemsIn(note).length > 0, listed = checks && some && !typing;
    text.hidden = listed; items.hidden = !listed; type.hidden = !checks || !some; type.textContent = listed ? 'Edit typed items' : 'Show as items to check';
    items.replaceChildren(...(listed ? itemsIn(note).map(l => buyLine(l, checkedLinesIn(note).includes(l), setCheck(true, l))) : []));
  };
  showText();
  showPics();
  const inputs = [el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, id: 'camera' }), el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, id: 'gallery' })];
  const snap = button('Take photo', () => inputs[0].click()), choose = button('Add picture', () => inputs[1].click());
  const add = async (files, names = []) => {
    let failed = 0; snap.disabled = choose.disabled = veg.disabled = true; state.textContent = 'Adding picture…';
    for (const [k, file] of files.entries()) {
      if (names.length) state.textContent = `Adding ${k + 1} of ${files.length}…`;
      try {
        const p = await shrinkPhoto(typeof file === 'function' ? await file() : file), pid = newId();
        const next = { ...note, photos: [...note.photos, pid], ...(names[k] ? { names: { ...note.names, [pid]: names[k] } } : {}), updated: Date.now() };
        if (await save({ notes: [next], photos: { [pid]: p } })) { note.photos = next.photos; if (names[k]) note.names = { ...note.names, [pid]: names[k] }; note.updated = next.updated; } else failed++;
      } catch { failed++; }
    }
    if (failed < files.length) await save({ notes: [{ ...note }] }); // keeps anything typed or checked while the pictures were being added
    snap.disabled = choose.disabled = veg.disabled = false; state.textContent = failed ? '' : 'Saved'; showPics();
    if (failed) alert(`${plural(failed, 'picture')} couldn’t be added.`);
  };
  inputs.forEach(i => { i.onchange = () => { const files = [...i.files]; i.value = ''; if (files.length) e.adding = add(files); }; });
  // Ready-made pictures with names, offered in shopping notes. The note's title decides which category comes up first.
  const veg = button('', () => chooseShared(sharedFor(note.title), note.photos.map(p => nameOf(note, p)), (files, names) => { e.adding = add(files, names); }), 'wide');
  const showVeg = () => { veg.hidden = !checking(); veg.textContent = `Add ready-made pictures${sharedFor(note.title) ? `: ${sharedFor(note.title)}` : ''}`; };
  showVeg();
  const nowIn = el('small', { textContent: `Now in ${folderOf(note.folder)?.name || 'All notes'}` }), where = el('button', { type: 'button', className: 'where', onclick: () => chooseFolder(`Move ${kind || 'note'} to`, note.folder, null, async to => {
    note.folder = to; e.dirty = true; const ok = await flush(); nowIn.textContent = `Now in ${folderOf(to)?.name || 'All notes'}`; showPics(); showText(); showVeg(); grow(); return ok;
  }, true) }, el('span', { textContent: 'Move to another folder' }), nowIn);
  const pin = button(note.pinned ? 'Unpin' : 'Pin to top', async () => { note.pinned = !note.pinned; e.dirty = true; await flush(); pin.textContent = note.pinned ? 'Unpin' : 'Pin to top'; });
  const back = () => goUp(/^#\/(buy|sum)/.test(previous) ? previous : toFolder(folderOf(note.folder) ? note.folder : null));
  const field = (name, props) => { const i = el('input', { ...props, value: note[kind][name], autocomplete: 'off', oninput: () => { touched({ [kind]: { ...note[kind], [name]: i.value } }); wrong(); showSums(); showFees(); } }); return i; };
  const hint = el('p', { className: 'error', role: 'alert' }), wrong = () => { hint.textContent = note.expense?.amount.trim() && toCents(note.expense.amount) === null ? 'Enter the amount as a number, like 12.50, so it’s counted in the summary.' : ''; }; wrong();
  const amountBox = note.expense && field('amount', { inputMode: 'decimal', maxLength: 20, placeholder: '0.00' });
  // The fees in an order. A box shows what the notes list, until something is typed in it.
  const amountName = document.createTextNode('Amount ($)'), feeSumText = el('b'), feeHint = el('p', { className: 'error', role: 'alert' }), feeInputs = note.expense && typeof FEES !== 'undefined' ? FEES.map(([key, label]) => {
    const box = el('input', { inputMode: 'decimal', maxLength: 20, placeholder: '0.00', autocomplete: 'off', oninput: () => { touched({ expense: { ...note.expense, fees: { ...note.expense.fees, [key]: box.value } } }); showFees(); } });
    return { key, box, node: el('label', {}, label, box) };
  }) : [];
  const feeBox = el('div', { className: 'feebox', role: 'group', ariaLabel: 'Fees' }, el('p', { className: 'muted', textContent: 'Fees in this order. The total above should be everything you paid, with fees and taxes included.' }), el('div', { className: 'feegrid' }, ...feeInputs.filter(f => f.key !== 'tax').map(f => f.node)), el('p', { className: 'scantotal' }, el('span', { textContent: 'Total fees' }), feeSumText), el('div', { className: 'feegrid' }, ...feeInputs.filter(f => f.key === 'tax').map(f => f.node), el('p', { className: 'muted', textContent: 'Not counted in total fees' })), feeHint);
  function showFees() {
    if (!feeInputs.length) return;
    const own = note.expense.fees || {}, now = feeParts(note), all = feesOf(note), cents = toCents(note.expense.amount);
    for (const { key, box } of feeInputs) { const v = key in own ? own[key] : now[key] ? centsText(now[key]) : ''; if (box.value !== v) box.value = v; }
    feeBox.hidden = !showsFees(note.folder) && !Object.values(own).some(v => v.trim());
    amountName.data = showsFees(note.folder) ? 'Order Total ($)' : 'Amount ($)'; feeSumText.textContent = money(all);
    feeHint.textContent = Object.values(own).some(v => v.trim() && toCents(v) === null) ? 'Enter each fee as a number, like 3.99.' : cents !== null && all > cents && cents >= 0 ? 'The fees are more than the total. Enter everything you paid as the total.' : '';
  }
  showFees();
  // An expense's folder is a field of its own, with the types of expense to choose from.
  const root = kind === 'expense' && expensesOn(folders, note.folder) && scanRoot(note.folder);
  const folderPick = root && el('select', { onchange: async () => {
    const { made, place } = placeMaker(root), was = note.folder, to = place(folderPick.value);
    if (made.size && !await save({ folders: [...made.values()] })) { folderPick.value = was === root ? '' : was; return; }
    note.folder = to; touched({}); await flush(); folderPick.replaceChildren(...placeOptions(root).map(o => el('option', o))); folderPick.value = to === root ? '' : to; showFees(); if (parts) showParts();
  } }, ...placeOptions(root).map(o => el('option', o)));
  if (root) folderPick.value = note.folder === root ? '' : note.folder;
  // The receipt this expense came from: items still listed in its notes, and items saved on their own. Each can be moved or deleted.
  const listing = root && listedItems(note.text).length > 1, partList = el('div'), leftHere = el('b'), leftName = el('span'), wholeSum = el('b');
  const showSums = () => {
    if (!root) return;
    const mates = receiptMates(note, root), sum = l => money(l.reduce((t, n) => t + (toCents(n.expense.amount) || 0), 0));
    leftName.textContent = `Left in ${folderOf(note.folder).name}`; leftHere.textContent = sum([note, ...mates.filter(m => m.folder === note.folder)]); wholeSum.textContent = sum([note, ...mates]);
  };
  // Takes one line out of the notes: it becomes an expense of its own, and this expense's amount goes down by its price.
  const takeOut = async (item, to, gone) => {
    await flush();
    const { made, place } = placeMaker(root), now = Date.now(), cents = toCents(note.expense.amount), rest = note.text.split('\n').filter((_, k) => k !== item.at).join('\n');
    const part = { id: newId(), folder: place(to), title: item.name, text: note.title, created: Math.min(note.created, ...receiptMates(note, root).map(m => m.created)) - 1, updated: now, deleted: gone ? now : 0, pinned: false, photos: [...note.photos], expense: { date: note.expense.date, amount: centsText(item.cents) } };
    const next = { ...note, text: rest, updated: now, expense: { ...note.expense, amount: cents === null ? note.expense.amount : centsText(cents - item.cents) } };
    if (!await save({ folders: [...made.values()], notes: [next, part] })) return;
    Object.assign(note, next); text.value = note.text; amountBox.value = note.expense.amount; wrong(); showFees(); grow(); state.textContent = 'Saved';
  };
  const showParts = () => {
    const part = (name, amount, folder, move, remove) => {
      const act = run => async () => { for (const x of partList.querySelectorAll('select,button')) x.disabled = true; await run(); showParts(); };
      const m = el('select', { ariaLabel: `Folder of ${name}`, onchange: () => act(() => move(m.value))() }, ...placeOptions(root).map(o => el('option', o))); m.value = folder === root ? '' : folder;
      return el('div', { className: 'mate' }, el('span', {}, el('b', { textContent: name }), el('small', { textContent: amount })), m,
        el('button', { type: 'button', className: 'danger', ariaLabel: `Delete ${name}`, textContent: 'Delete', onclick: () => { if (confirm(`Delete ${name} (${amount}) from this receipt? You can get it back from Recently deleted for ${TRASH_DAYS} days.`)) act(remove)(); } }));
    };
    partList.replaceChildren(...(listing ? listedItems(note.text) : []).map(i => part(i.name, money(i.cents), note.folder, to => takeOut(i, to), () => takeOut(i, note.folder === root ? '' : note.folder, true))),
      ...receiptMates(note, root).map(x => part(titleOf(x), amountText(x), x.folder, to => moveExpenses(new Set([x.id]), to, root), () => save({ notes: [{ ...x, deleted: Date.now(), updated: Date.now() }] }))));
    showSums();
  };
  const parts = root && (listing || receiptMates(note, root).length > 0), together = parts && el('details', { className: 'card mates', open: listing }, el('summary', { textContent: listing ? 'Items on this receipt' : 'Other items from this receipt' }),
    el('p', { className: 'mateleft' }, leftName, leftHere), el('p', { className: 'mateleft' }, el('span', { textContent: 'Whole receipt' }), wholeSum), el('p', { className: 'muted', textContent: 'Choose another folder to move an item there. The totals change by themselves.' }), partList);
  if (parts) showParts();
  const splitting = listing && button('Separate into items', async () => { await flush(); splitExpense({ ...note }, root); }, 'wide');
  const editor = note.expense ? el('div', { className: 'editor giftform' }, el('label', {}, 'Date', field('date', { type: 'date' })), el('label', {}, 'Item/Product', title),
    el('label', {}, amountName, amountBox), hint, feeInputs.length > 0 && feeBox, folderPick && el('label', {}, 'Folder', folderPick), el('label', {}, 'Notes', text), pics) : note.gift ? el('div', { className: 'editor giftform' }, el('label', {}, 'Date', field('date', { type: 'date' })), el('label', {}, 'Name', title),
    el('label', {}, 'Cash Amount or Gift Item', field('what', { maxLength: 200, placeholder: '100, or Coffee maker' })), el('label', {}, 'Notes', text), pics) : el('div', { className: 'editor' }, title, text, items, type, pics);
  $('view').replaceChildren(...[el('div', { className: 'top' }, button('‹ Back', back), state), editor, splitting, together, ...inputs, veg,
    el('div', { className: 'row' }, snap, choose), kind && button('Done', back, 'primary wide'), !root && el('div', { className: 'row' }, where, !kind && pin),
    el('div', { className: 'row' }, button(`Delete ${kind || 'note'}`, async () => {
      if (isEmpty(note)) return goUp(toFolder(note.folder));
      if (!confirm(`Delete this ${kind || 'note'}? You can get it back from Recently deleted for ${TRASH_DAYS} days.`)) return;
      note.deleted = Date.now(); e.dirty = true;
      if (await flush()) goUp(toFolder(note.folder)); else note.deleted = 0;
    }, 'danger'))].filter(Boolean));
  grow();
  if (isEmpty(note)) (kind ? title : text).focus();
}
// Full-size pictures, one per page of a strip that is swiped sideways. It follows the pictures on the screen behind it,
// including their names and check boxes. Only the picture in view and its neighbors are loaded.
function viewPhoto(id, remove, replace) {
  const shots = [...$('view').querySelectorAll('button[data-photo]')], strip = $('viewer-strip'), urls = new Map(); let at = -1;
  const slides = shots.map(() => el('div', { className: 'slide' }, el('img', { alt: '' })));
  const load = async i => {
    if (urls.has(i)) return;
    urls.set(i, null); const p = await photoGet(shots[i].dataset.photo).catch(() => null);
    if (!urls.has(i)) return; // swiped away or closed meanwhile
    if (!p) { slides[i].replaceChildren(el('p', { className: 'muted', textContent: 'That picture couldn’t be found on this device.' })); return; }
    urls.set(i, jpegURL(p.full)); slides[i].firstChild.src = urls.get(i);
  };
  const unload = i => { const u = urls.get(i); urls.delete(i); if (u) { slides[i].firstChild.removeAttribute('src'); URL.revokeObjectURL(u); } };
  const check = () => shots[at].closest('.tile')?.querySelector('.check');
  const caption = () => {
    const name = shots[at].closest('.tile')?.querySelector('.name'), text = name ? (name.value ?? name.textContent).trim() : '', on = check()?.getAttribute('aria-pressed') === 'true';
    $('viewer-text').replaceChildren(...[text && el('b', { textContent: text }), shots.length > 1 && el('span', { textContent: `${at + 1} of ${shots.length}` })].filter(Boolean));
    $('viewer-check').hidden = !check(); $('viewer-check').setAttribute('aria-pressed', on); $('viewer-check').firstChild.textContent = on ? '✓' : '';
    $('viewer-prev').disabled = at === 0; $('viewer-next').disabled = at === shots.length - 1;
  };
  const show = i => {
    if (i === at || !shots[i]) return;
    if (slides[at]) slides[at].firstChild.removeAttribute('id');
    at = i; slides[i].firstChild.id = 'viewer-img';
    for (const k of [...urls.keys()]) if (Math.abs(k - i) > 1) unload(k);
    for (const k of [i, i + 1, i - 1]) if (shots[k]) load(k);
    caption();
  };
  const move = step => { const i = Math.min(Math.max(at + step, 0), shots.length - 1); strip.scrollTo({ left: i * strip.clientWidth, behavior: 'smooth' }); };
  strip.replaceChildren(...slides);
  $('viewer').showModal();
  const first = Math.max(0, shots.findIndex(b => b.dataset.photo === id));
  strip.scrollLeft = first * strip.clientWidth; show(first);
  strip.onscroll = () => show(Math.round(strip.scrollLeft / strip.clientWidth));
  $('viewer-prev').hidden = $('viewer-next').hidden = shots.length < 2;
  $('viewer-prev').onclick = () => move(-1); $('viewer-next').onclick = () => move(1);
  $('viewer').onkeydown = k => { if (k.key === 'ArrowLeft' || k.key === 'ArrowRight') { k.preventDefault(); move(k.key === 'ArrowLeft' ? -1 : 1); } };
  $('viewer-check').onclick = () => { check()?.click(); caption(); };
  $('viewer').onclose = () => { strip.onscroll = null; for (const k of [...urls.keys()]) unload(k); strip.replaceChildren(); };
  $('viewer-remove').hidden = !remove; const other = $('viewer-replace'); // missing for a moment if an update has only partly arrived
  if (other) other.hidden = !replace;
  if (other) other.onclick = () => { const old = shots[at].dataset.photo; $('viewer').close(); replace(old); };
  $('viewer-remove').onclick = () => { const gone = shots[at].dataset.photo; if (confirm('Remove this picture from the note?')) { $('viewer').close(); remove(gone); } };
}
$('viewer-close').onclick = () => $('viewer').close();

function draw() {
  const { kind, id } = place();
  if (kind === 'n') return drawNote(id);
  if (kind === 'trash') return drawTrash();
  if (id && !folderOf(id)) return location.replace(home);
  if (kind === 'buy') return drawBuy(id);
  if (kind === 'sum' && id) return drawSummary(id);
  if (kind === 'scan' && id) return drawScan(id);
  drawFolder(id);
}

async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
  const a = el('a', { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function makeBackup() {
  const parts = [JSON.stringify({ format: 'my-notes-backup', version: 1, folders, notes }).slice(0, -1), ',"pictures":{']; let n = 0, missing = 0;
  for (const id of new Set(notes.flatMap(x => x.photos))) {
    const p = await photoGet(id);
    if (!p) { missing++; continue; }
    parts.push(new Blob([(n++ ? ',' : '') + JSON.stringify(id) + ':' + JSON.stringify({ full: await toBase64(p.full), thumb: await toBase64(p.thumb) })]));
  }
  const d = new Date(), stamp = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  return { missing, file: new File([...parts, '}}'], `my-notes-backup-${stamp}.txt`, { type: 'text/plain' }) };
}
// Phones only open the share menu right after a tap. If preparing took too long, a second tap saves the file.
async function saveBackup() {
  const b = $('backup');
  if (!notes.length && !folders.length) return alert('There is nothing to back up yet.');
  try {
    if (!ready) { b.disabled = true; b.textContent = 'Preparing…'; ready = await makeBackup(); }
    b.disabled = false; b.textContent = 'Save backup file';
    const { file, missing } = ready;
    await shareFile(file);
    ready = null; b.textContent = 'Save backup';
    if (missing) alert(`${plural(missing, 'picture')} couldn’t be found and aren’t in this backup.`);
  } catch (e) {
    b.disabled = false;
    if (e.name === 'NotAllowedError' && ready) return alert('Your backup is ready. Tap “Save backup file” to save it.');
    ready = null; b.textContent = 'Save backup';
    if (e.name !== 'AbortError') alert('The backup didn’t work. Please try again.');
  }
}
async function restore(text) {
  const backup = readBackup(text), m = merge(folders, notes, backup), incoming = [...m.added, ...m.updated], photos = {};
  try {
    for (const id of incoming.flatMap(n => n.photos)) if (Object.hasOwn(backup.pictures, id)) photos[id] = { full: fromBase64(backup.pictures[id].full), thumb: fromBase64(backup.pictures[id].thumb) };
  } catch { throw new Error('That backup is damaged, so nothing was changed.'); }
  const keep = new Set(incoming.flatMap(n => n.photos)), dropPhotos = m.updated.flatMap(n => notes.find(x => x.id === n.id).photos).filter(id => !keep.has(id));
  if (!await save({ folders: m.folders, notes: incoming, photos, dropPhotos })) return 'The backup could not be restored. Nothing was changed.';
  for (const id in photos) thumbs.delete(id);
  draw();
  return `Added ${plural(m.added.length, 'note')} and ${plural(m.folders.length, 'folder')}. Updated ${plural(m.updated.length, 'note')}.`;
}
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { alert(await restore(await f.text())); } catch (err) { alert(err.message); }
};

let last = location.hash || home;
addEventListener('hashchange', async () => {
  const now = location.hash || home; previous = last; last = now;
  for (const d of [$('dialog'), $('viewer')]) if (d.open) d.close();
  if (now.startsWith('#/n/')) query = '';
  await leaveNote(); draw(); scrollTo(0, 0);
});
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return keepDraft();
  if (editing || $('dialog').open || place().kind === 'scan') return;
  try { ({ folders, notes } = await readAll()); if (!query) draw(); } catch { /* keep what is on screen */ }
});
addEventListener('pagehide', keepDraft);
(async () => {
  try {
    ({ folders, notes } = await readAll());
    await recoverDraft();
    const old = expired(notes, Date.now());
    if (old.length) await save({ dropNotes: old.map(n => n.id), dropPhotos: old.flatMap(n => n.photos) });
    draw();
  } catch { problem('Your notes could not be opened. Close the app and open it again. If you’re using a private window, open the app from your Home Screen instead.'); }
})();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
