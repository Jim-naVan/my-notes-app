// Scan a receipt: the photo is read on this device, and the items are checked by the user before anything is saved.
const READER = 'receipt-reader-1'; // the reader's files are kept in their own storage, because they are large and never change
const READER_FILES = { wasm: ['reader/engine.wasm', 14848852], det: ['reader/find.ort', 9982352], rec: ['reader/read.ort', 21290816], dict: ['reader/letters.txt', 74948] };
const READER_SIZE = Object.values(READER_FILES).reduce((t, [, size]) => t + size, 0);
class ScanProblem extends Error {}
async function readerFiles(status, signal) {
  const store = await caches.open(READER).catch(() => null), out = {}; let got = 0;
  for (const [key, [url, size]] of Object.entries(READER_FILES)) {
    const kept = await store?.match(url), buf = kept && await kept.arrayBuffer();
    if (buf?.byteLength === size) { out[key] = buf; got += size; continue; }
    try {
      const r = await fetch(url, { signal }); if (!r.ok) throw 0;
      const parts = []; let part = 0;
      for (const s = r.body.getReader(); ;) { const { done, value } = await s.read(); if (done) break; parts.push(value); part += value.length; status(`Getting the receipt reader, ${Math.min(100, Math.floor((got + part) / READER_SIZE * 100))}%. This is only needed once.`); }
      out[key] = await new Blob(parts).arrayBuffer(); if (out[key].byteLength !== size) throw 0;
    } catch { throw new ScanProblem('The receipt reader couldn’t be downloaded. Check your internet connection and try again.'); }
    got += size; await store?.put(url, new Response(out[key])).catch(() => {}); // without room to keep it, it's downloaded again next time
  }
  return out;
}
async function scanWords(file, status, signal) {
  let image;
  try { image = await scaledPhoto(file, 2400, .92); } catch { throw new ScanProblem('That picture couldn’t be opened.'); }
  const files = await readerFiles(status, signal);
  if (signal.aborted) throw 0;
  status('Reading the receipt. This can take up to a minute…');
  const worker = new Worker('reader/worker.js', { type: 'module' });
  try {
    return await new Promise((ok, bad) => {
      const fail = () => bad(new ScanProblem('The receipt couldn’t be read on this phone. Update your phone’s software, or close other apps, then try again.'));
      signal.onabort = () => bad(0); worker.onerror = fail; const late = setTimeout(fail, 180000);
      worker.onmessage = ({ data }) => { if (data.words) { clearTimeout(late); ok(data.words); } else if (data.error) { clearTimeout(late); fail(); } };
      worker.postMessage({ ...files, image }, [...Object.values(files), image]);
    });
  } finally { worker.terminate(); } // gives its memory back
}

let scan = null; // the receipt being checked: { folder, root, date, store, total, items: [{ on, name, amount, kind, to }], one, oneTo, keep, file, url }
const scanRoot = id => pathTo(folders, id).find(f => expensesOn(folders, f.id))?.id || id;
// Where items can go: the types of expense there are, and the usual ones not made yet ("new:Food"), which are made when saving.
function scanPlaces(root) {
  const have = tree(folders, null, root).filter(({ folder }) => expensesOn(folders, folder.id)).map(({ folder, depth }) => ({ id: folder.id, name: folder.name, depth }));
  return [...have, ...TYPES.filter(t => !have.some(h => plain(h.name).trim() === plain(t) || TYPE_WORDS[t].test(h.name))).map(t => ({ id: `new:${t}`, name: t, depth: 0, fresh: true }))];
}
const placeOptions = root => [...scanPlaces(root).map(p => ({ value: p.id, textContent: `${'\u2003'.repeat(p.depth)}${p.name}${p.fresh ? ' (new)' : ''}` })), { value: '', textContent: `No type (keep in ${folderOf(root).name})` }];
// Turns a chosen place into a folder id. Types that don't exist yet are collected in "made", to be saved together with the items.
function placeMaker(root) {
  const made = new Map();
  return { made, place: to => {
    if (!to.startsWith('new:')) return folderOf(to) ? to : root;
    if (!made.has(to)) made.set(to, { id: newId(), name: to.slice(4), parent: root, color: colorOf(folderOf(root)), expenses: true });
    return made.get(to).id;
  } };
}
// Moves expenses to another type. Only the folder changes.
async function moveExpenses(ids, to, root) {
  const { made, place } = placeMaker(root), folder = place(to), now = Date.now(), list = notes.filter(n => ids.has(n.id) && live(n) && n.folder !== folder);
  return await save({ folders: [...made.values()], notes: list.map(n => ({ ...n, folder, updated: now })) }) ? { folder, count: list.length } : null;
}
// From the main screen: uses the expense folder, asks which one if there are several, and makes one if there is none.
function scanFromHome() {
  if (scan) return go(`#/scan/${scan.folder}`);
  const lists = tree(folders).map(t => t.folder).filter(f => expensesOn(folders, f.id) && !(f.parent && expensesOn(folders, f.parent)));
  if (lists.length < 2) return startScan(lists[0]?.id || null);
  showDialog(el('h2', { textContent: 'Which expense folder?' }), el('div', {}, ...lists.map(f => button(f.parent ? pathText(f.id).replace('All notes › ', '') : f.name, () => startScan(f.id), 'pick'))), closeRow());
}
function startScan(id) {
  if (scan && !confirm('You haven’t saved the last receipt yet. Scan a new one instead?')) return go(`#/scan/${scan.folder}`);
  dropScan();
  const text = el('p', { className: 'muted', role: 'status', textContent: 'Lay the receipt flat in good light and fill the picture with it, one receipt at a time. It’s read on your phone and isn’t sent anywhere.' }), error = el('p', { className: 'error', role: 'alert' });
  const inputs = [el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, id: 'scan-camera' }), el('input', { type: 'file', accept: 'image/*', hidden: true, id: 'scan-gallery' })];
  const pick = el('div', { className: 'stack' }, button('Take photo', () => inputs[0].click(), 'primary'), button('Choose a picture', () => inputs[1].click()));
  const stop = new AbortController(), first = el('p', { className: 'muted', textContent: 'The first time, the app downloads its receipt reader (about 45 MB), so use Wi-Fi if you can.', hidden: true });
  caches.open(READER).then(c => c.match(READER_FILES.rec[0])).then(r => { first.hidden = !!r; }, () => { first.hidden = false; });
  inputs.forEach(i => { i.onchange = async () => {
    const file = i.files[0]; i.value = ''; if (!file) return;
    pick.hidden = first.hidden = true; error.textContent = ''; text.textContent = 'Opening the picture…';
    try {
      const words = await scanWords(file, t => { text.textContent = t; }, stop.signal);
      if (stop.signal.aborted) return;
      const found = readReceipt(words, today());
      if (!id) { const f = { id: newId(), name: READY[0].name, parent: null, color: COLORS[0], ...READY[0].on }; if (!await save({ folders: [f] })) throw 0; id = f.id; }
      openScan(id, file, found);
    } catch (e) {
      if (stop.signal.aborted) return;
      pick.hidden = false; text.textContent = ''; error.textContent = e instanceof ScanProblem ? e.message : 'The receipt couldn’t be read. Please try again.';
    }
  }; });
  showDialog(el('h2', { textContent: 'Scan receipt' }), text, first, error, pick, ...inputs, el('div', { className: 'row' }, button('Cancel', () => $('dialog').close())));
  $('dialog').addEventListener('close', () => stop.abort(), { once: true });
}
// Items saved from one receipt: they were all created within the same moment, which never happens with typed ones.
const receiptMates = (n, root) => notes.filter(x => x.id !== n.id && live(x) && x.expense && Math.abs(x.created - n.created) < 200 && expensesOn(folders, x.folder) && scanRoot(x.folder) === root).sort((a, b) => b.created - a.created);
// A receipt saved as one expense lists its items in the notes, "MILK 3.49" on each line. These can be made separate later.
function listedItems(text) {
  return text.split('\n').map((l, at) => ({ at, m: /^(.*\S)\s+(-?\$?-?[\d,]*\.\d\d)$/.exec(l.trim()) })).filter(({ m }) => m && toCents(m[2]) !== null).map(({ at, m }) => ({ at, name: m[1], cents: toCents(m[2]), kind: /^tax$/i.test(m[1]) ? 'tax' : toCents(m[2]) < 0 ? 'coupon' : 'item' }));
}
// The other way around: items bought on the same date become one expense, with the items listed in its notes.
function combineExpenses(list) {
  if (new Set(list.map(n => n.expense.date)).size > 1) return alert('These items have different purchase dates. Choose items with the same date.');
  const wrong = list.find(n => toCents(n.expense.amount) === null); if (wrong) return alert(`${titleOf(wrong)} doesn’t have a correct amount. Fix it first.`);
  const total = centsText(list.reduce((t, n) => t + toCents(n.expense.amount), 0)), whole = n => listedItems(n.text).length > 1, folder = list[0].folder;
  const stores = [...new Set(list.map(n => (whole(n) ? n.title : n.text).trim()).filter(t => t && !t.includes('\n')))];
  const name = el('input', { value: stores.length === 1 ? stores[0] : '', maxLength: 200, placeholder: 'Store', autocomplete: 'off' }), error = el('p', { className: 'error', role: 'alert' }), ok = el('button', { textContent: 'Save', className: 'primary' });
  const form = el('form', { noValidate: true }, el('h2', { textContent: 'Save as one receipt' }), el('p', { className: 'scantotal' }, el('span', { textContent: `${dayText(list[0].expense.date)}, ${plural(list.length, 'item')}` }), el('b', { textContent: money(toCents(total)) })), el('label', {}, 'Store or name', name),
    el('p', { className: 'muted', textContent: `They become one expense in ${folderOf(folder).name}, with the items listed in it. You can separate them again later.` }), error, el('div', { className: 'row' }, button('Cancel', () => $('dialog').close()), ok));
  form.onsubmit = async e => {
    e.preventDefault(); if (ok.disabled) return; ok.disabled = true;
    const title = name.value.trim() || 'Receipt', now = Date.now(), lines = list.flatMap(n => whole(n) ? n.text.trim().split('\n') : [`${n.title.trim().replace(/\s+/g, ' ') || 'Item'} ${centsText(toCents(n.expense.amount))}`]);
    const more = [...new Set(list.map(n => (whole(n) ? n.title : n.text).trim()).filter(t => t && t !== title))]; // other notes are kept below the items
    const one = { id: newId(), folder, title, text: [...lines, ...more].join('\n'), created: list[0].created, updated: now, deleted: 0, pinned: false, photos: [...new Set(list.flatMap(n => n.photos))], expense: { date: list[0].expense.date, amount: total } };
    // Typed fees are added up. The others are found again in the listed items.
    if (list.some(n => n.expense.fees)) one.expense.fees = Object.fromEntries(FEES.filter(([k]) => list.some(n => k in (n.expense.fees || {}))).map(([k]) => [k, centsText(list.reduce((t, n) => t + feeParts(n)[k], 0))]));
    // Kept in Recently deleted, like after deleting them.
    if (await save({ notes: [one, ...list.map(n => ({ ...n, deleted: now, updated: now }))] })) { $('dialog').close(); draw(); } else { ok.disabled = false; error.textContent = 'That could not be saved.'; }
  };
  showDialog(form);
}
async function splitExpense(n, root) {
  if (scan && !confirm('You haven’t saved the last receipt yet. Leave it and separate this one instead?')) return;
  const pic = n.photos.length ? await photoGet(n.photos[0]).catch(() => null) : null;
  const items = listedItems(n.text), typed = n.expense.fees || {}; // typed fees that aren't listed become items too
  for (const [k, name] of typeof FEES === 'undefined' ? [] : FEES) if (toCents(typed[k] || '') && !items.some(i => feeKind(i.name) === k)) items.push({ name, cents: toCents(typed[k]), kind: 'tax' });
  dropScan(); openScan(root, pic ? new Blob([pic.full], { type: 'image/jpeg' }) : null, { date: n.expense.date, store: n.title, total: toCents(n.expense.amount), items }, n);
}
function openScan(id, file, found, from) { // from: the saved expense that is being made into separate items
  const root = scanRoot(id), places = scanPlaces(root), inside = new Set(withDescendants(folders, root)), known = new Set(places.map(p => p.id));
  const earlier = new Map(notes.filter(n => live(n) && n.expense && inside.has(n.folder) && known.has(n.folder)).sort((a, b) => a.created - b.created).map(n => [nameKey(n.title), n.folder]));
  // Started inside a type, everything goes there; otherwise each item gets a suggestion.
  const to = id !== root ? found.items.map(() => id) : placeItems(found.items, places, name => earlier.get(nameKey(name)));
  scan = { folder: id, root, date: found.date || today(), dated: !!found.date, store: found.store, total: found.total, one: !from && id !== root && typeof feesOn === 'function' && feesOn(folders, id), oneTo: id !== root ? id : to.find(Boolean) || '', keep: !from || from.photos.length > 0, file, url: file && URL.createObjectURL(file), from: from?.id,
    items: found.items.map((x, i) => ({ on: true, name: x.name, amount: centsText(x.cents), kind: x.kind, to: to[i] })) };
  go(`#/scan/${id}`);
}
const centsText = c => money(c).replace(/[$,]/g, '');
function dropScan() { if (scan?.url) URL.revokeObjectURL(scan.url); scan = null; }

// The checked items by the folder they go to: [{ to, items, cents }].
function scanGroups(s) {
  const by = new Map(); for (const i of s.items) if (i.on) by.set(i.to, [...(by.get(i.to) || []), i]);
  return [...by].map(([to, items]) => ({ to, items, cents: items.reduce((t, i) => t + (toCents(i.amount) || 0), 0) }));
}
const placeName = (root, to) => placeOptions(root).find(o => o.value === to)?.textContent.trim() || folderOf(root).name;
function drawScan(id) {
  if (!scan || scan.folder !== id) return location.replace(toFolder(id));
  const s = scan, options = () => placeOptions(s.root);
  const menu = (value, label, change) => { const m = el('select', { ariaLabel: label, onchange: () => change(m.value) }, ...options().map(o => el('option', o))); m.value = value; return m; };
  const field = (label, props, value, change) => { const i = el('input', { ...props, value, autocomplete: 'off', oninput: () => { change(i.value); show(); } }); return el('label', {}, label, i); };
  // The total read from the receipt can be corrected. "One expense" uses it, until an item is changed: then it follows the items.
  const itemsTotal = el('b'), totalLabel = field('Receipt total ($)', { inputMode: 'text', maxLength: 20, placeholder: 'Not found' }, s.total === null ? '' : centsText(s.total), v => { s.total = toCents(v); s.edited = false; }), totalBox = totalLabel.querySelector('input');
  const useSum = button('', () => { s.total = s.items.reduce((t, i) => t + (toCents(i.amount) || 0), 0); totalBox.value = centsText(s.total); show(); }, 'wide');
  const list = el('div', { className: 'scanlist' }), sums = el('p', { className: 'scansum', role: 'status' }), error = el('p', { className: 'error', role: 'alert' }), split = el('div'), whole = el('div'), modes = el('div', { className: 'segments', role: 'group', ariaLabel: 'Save as' });
  const oneLabel = field(typeof feesOn === 'function' && feesOn(folders, id) ? 'Order Total ($)' : 'Amount ($)', { inputMode: 'text', maxLength: 20, placeholder: '0.00' }, s.oneAmount || '', v => { s.oneAmount = v; s.oneTyped = true; }), oneBox = oneLabel.querySelector('input');
  const allTo = v => { s.items.forEach(i => { i.to = v; }); s.oneTo = v; fill(); };
  const oneMenu = menu(s.oneTo, 'Folder', allTo), oneFolder = el('label', {}, 'Folder', oneMenu), goes = el('div', { className: 'card pad goes' });
  const severalBox = el('div', {}, el('p', { textContent: 'Your items go to different folders, so each folder gets one expense with its own items and total.' }), el('div', { className: 'row' }, pickMenu('Put all in one folder…', options().map(o => ({ ...o, value: `to:${o.value}` })), v => allTo(v.slice(3)))));
  const saveIt = button('', () => storeScan(s, error, saveIt), 'primary wide');
  const show = () => {
    const cents = s.items.map(i => toCents(i.amount)), all = cents.reduce((t, c) => t + (c || 0), 0), on = s.items.filter(i => i.on), chosen = s.items.reduce((t, x, i) => t + (x.on ? cents[i] || 0 : 0), 0);
    const bad = s.items.some((x, i) => x.on && cents[i] === null), off = s.total !== null && all !== s.total; error.textContent = '';
    itemsTotal.textContent = money(chosen); useSum.hidden = bad || !off; useSum.textContent = `Change the receipt total to ${money(all)}`;
    if (!s.oneTyped) oneBox.value = s.oneAmount = centsText(s.edited || s.total === null ? chosen : s.total);
    sums.className = `scansum${off || s.total === null ? ' off' : ''}`;
    sums.textContent = bad ? 'An amount isn’t a number. Enter it like 12.50.' : s.total === null ? `The items add up to ${money(all)}. No total was found on the receipt, so please compare the amounts with the picture.`
      : off ? `The items add up to ${money(all)}, but the receipt’s total is ${money(s.total)}. Look for a wrong amount or a missing item, or change the total if you meant to.` : `✓ The items add up to the receipt’s total, ${money(s.total)}.`;
    split.hidden = s.one; whole.hidden = !s.one;
    // With items for different folders, "One expense" means one for each folder, with only its own items.
    const groups = scanGroups(s), several = s.one && groups.length > 1; if (groups.length === 1) s.oneTo = groups[0].to;
    oneLabel.hidden = oneFolder.hidden = several; oneMenu.value = s.oneTo; severalBox.hidden = !several;
    goes.hidden = !groups.length || (s.one && !several); goes.replaceChildren(el('b', { textContent: 'When you tap Save, this goes to:' }), ...groups.map(g => el('p', { className: 'mateleft' }, el('span', { textContent: `${placeName(s.root, g.to)} (${plural(g.items.length, 'item')})` }), el('b', { textContent: money(g.cents) }))));
    saveIt.textContent = several ? `Save ${groups.length} expenses · ${money(chosen)}` : s.one ? 'Save 1 expense' : `Save ${plural(on.length, 'expense')} · ${money(chosen)}`; saveIt.disabled = (!s.one || several) && (!on.length || bad);
    modes.replaceChildren(...[[false, 'Separate items'], [true, 'One expense']].map(([v, t]) => { const b = button(t, () => { s.one = v; show(); [...modes.children].find(x => x.textContent === t).focus(); }); b.setAttribute('aria-pressed', s.one === v); return b; }));
  };
  const row = x => {
    const name = el('input', { value: x.name, maxLength: 200, placeholder: 'Item', ariaLabel: 'Item', autocomplete: 'off', oninput: () => { x.name = name.value; } }), amount = el('input', { value: x.amount, inputMode: 'text', maxLength: 20, placeholder: '0.00', ariaLabel: 'Amount', className: 'amount', autocomplete: 'off', oninput: () => { x.amount = amount.value; amount.classList.toggle('wrong', toCents(x.amount) === null); s.edited = true; show(); } });
    const box = el('span', { className: 'box', ariaHidden: 'true' }), check = el('button', { type: 'button', className: 'line', ariaLabel: 'Save this item' }, box), node = el('div', { className: 'scanrow' }, check, name, menu(x.to, 'Folder', v => { x.to = v; show(); }), amount);
    checkable(check, x.on, on => { x.on = on; s.edited = true; show(); }, on => { box.textContent = on ? '✓' : ''; node.classList.toggle('skip', !on); }); return node;
  };
  // Choosing several items to give them the same folder. "picked" holds their places in the list.
  let picked = null;
  const pickRow = (x, i) => {
    const place = placeOptions(s.root).find(o => o.value === x.to)?.textContent.trim() || '', line = buyLine(x.name.trim() || 'Item', picked.has(i), on => { on ? picked.add(i) : picked.delete(i); showMove(); });
    line.lastChild.append(el('small', { textContent: `${x.amount} · ${place}` })); return line;
  };
  const move = el('div', { className: 'movescan' }), showMove = () => {
    if (!picked) return move.replaceChildren(el('div', { className: 'row' }, button('Move items', () => { picked = new Set(); fill(); }), pickMenu('Put all in…', options().map(o => ({ ...o, value: `to:${o.value}` })), v => { s.items.forEach(i => { i.to = v.slice(3); }); fill(); })));
    const to = pickMenu('Move to…', options().map(o => ({ ...o, value: `to:${o.value}` })), v => { picked.forEach(i => { s.items[i].to = v.slice(3); }); picked = null; fill(); }); to.disabled = !picked.size;
    move.replaceChildren(el('p', { className: 'muted', role: 'status', textContent: picked.size ? `${plural(picked.size, 'item')} chosen. Now choose the folder.` : 'Tap the items that belong in another folder.' }), el('div', { className: 'row' }, button('Cancel', () => { picked = null; fill(); }), to));
  };
  const fill = () => { show(); showMove(); move.classList.toggle('on', !!picked); more.hidden = !!picked; list.replaceChildren(...s.items.map(picked ? pickRow : row)); };
  const more = button('Add a missing item', () => addLine(), 'wide');
  const fallback = () => id !== s.root ? id : s.items.at(-1)?.to || '';
  split.append(s.items.length ? el('p', { className: 'muted', textContent: 'Fix anything that was read wrong, uncheck what you don’t want, and choose a folder for each item.' }) : el('p', { className: 'muted', textContent: 'No items could be read. Try again with a flatter, brighter picture, or add them yourself.' }), el('p', { className: 'scantotal' }, el('span', { textContent: 'Items total' }), itemsTotal), sums, useSum,
    s.items.length ? move : '', list, more);
  function addLine() { s.items.push({ on: true, name: '', amount: '', kind: 'item', to: fallback() }); fill(); show(); list.lastChild.querySelector('input').focus(); }
  whole.append(oneLabel, oneFolder, severalBox, el('p', { className: 'muted', textContent: 'The items are listed in the notes.' }));
  const keep = buyLine('Keep the receipt picture with these expenses', s.keep, on => { s.keep = on; });
  fill(); show();
  $('view').replaceChildren(...[el('div', { className: 'top' }, button(`‹ ${folderOf(id).name}`, () => goUp(toFolder(id)))), el('h1', { textContent: s.from ? 'Separate the items' : 'Check the receipt' }),
    el('div', { className: 'card pad' }, s.url && el('details', { className: 'scanpic' }, el('summary', { textContent: 'Show the picture' }), el('img', { src: s.url, alt: 'The receipt' })),
      field('Store', { maxLength: 60 }, s.store, v => { s.store = v; }), field('Date', { type: 'date' }, s.date, v => { s.date = v; }), !s.dated && el('p', { className: 'muted', textContent: 'No date could be read, so this is today’s date.' }), totalLabel),
    !s.from && modes, el('div', { className: 'card pad' }, split, whole, !(s.from && !s.url) && keep), goes, error, saveIt,
    button('Don’t save this receipt', () => { if (confirm('Leave this receipt without saving it?')) { dropScan(); goUp(toFolder(id)); } }, 'danger wide')].filter(Boolean));
}
async function storeScan(s, error, saveIt) {
  const store = s.store.trim(), picked = s.items.filter(i => i.on);
  const asText = items => items.filter(i => i.name.trim() || i.amount.trim()).map(i => `${i.name.trim() || 'Item'} ${i.amount.trim()}`).join('\n'), groups = scanGroups(s);
  if (s.one && groups.length > 1 && picked.some(i => toCents(i.amount) === null)) { error.textContent = 'An amount isn’t a number. Enter it like 12.50.'; return; }
  const list = s.one && groups.length > 1 ? groups.map(g => ({ name: store || 'Receipt', amount: centsText(g.cents), to: g.to, text: asText(g.items) })) : s.one ? [{ name: store || 'Receipt', amount: s.oneAmount, to: s.oneTo, text: asText(picked) }] : picked.map(i => ({ ...i, text: store }));
  if (list.some(i => toCents(i.amount) === null)) { error.textContent = 'Enter the amount as a number, like 12.50.'; return; }
  if (!s.date) { error.textContent = 'Choose the date first.'; return; }
  const inside = new Set(withDescendants(folders, s.root)), same = i => notes.some(n => live(n) && n.expense && inside.has(n.folder) && n.expense.date === s.date && nameKey(n.title) === nameKey(i.name || 'Item') && toCents(n.expense.amount) === toCents(i.amount));
  if (list.every(same) && !confirm('This receipt looks like one you already saved. Save it again?')) return;
  saveIt.disabled = true; const now = Date.now(), { made, place } = placeMaker(s.root), photos = {};
  const from = s.from && notes.find(n => n.id === s.from && live(n));
  if (s.keep && !s.from) try { photos[newId()] = await shrinkPhoto(s.file, 2000); } catch { saveIt.disabled = false; error.textContent = 'The picture couldn’t be added. Uncheck “Keep the receipt picture” to save without it.'; return; }
  // All items share one copy of the picture. Lists show the newest first, so the receipt's first line gets the latest time.
  const added = list.map((i, k) => ({ id: newId(), folder: place(i.to), title: i.name.trim() || 'Item', text: i.text, created: now + list.length - k, updated: now, deleted: 0, pinned: false, photos: from && s.keep ? [...from.photos] : Object.keys(photos), expense: { date: s.date, amount: i.amount.trim() } }));
  if (!await save({ folders: [...made.values()], notes: from ? [...added, { ...from, deleted: now, updated: now }] : added, photos })) { saveIt.disabled = false; error.textContent = 'That could not be saved. Your phone may be low on space.'; return; }
  const where = [...new Set(added.map(n => n.folder))].map(id => folderOf(id).name).join(', '), id = s.folder;
  dropScan(); goUp(toFolder(id)); alert(`Saved ${plural(added.length, 'expense')} in ${where}.`);
}
