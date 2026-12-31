// Turns the text found on a receipt photo, [{ text, box: { x, y, width, height } }], into a date, store, items and total. Pure logic.
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
// Rows of text, top to bottom. Paper is rarely straight: a tilted line needs a taller box the longer it is, which gives the size
// of the tilt, and its direction is the one that brings prices level with the names beside them.
function receiptRows(words) {
  const all = words.filter(w => w.text.trim() && w.box.width > 0).map(({ text, box }) => ({ text: text.trim(), x: box.x, w: box.width, h: box.height, cx: box.x + box.width / 2, cy: box.y + box.height / 2 }));
  if (!all.length) return [];
  const usual = median(all.map(w => w.h)), b = all.filter(w => w.h > usual * .4 && w.h < usual * 2.2), steps = [];
  for (const p of b) for (const q of b) if (q.w - p.w > usual * 3) steps.push((q.h - p.h) / (q.w - p.w));
  const size = Math.min(.2, Math.max(0, median(steps))), prices = b.filter(w => PRICE.test(w.text) && w.w < usual * 8);
  const uneven = s => median(prices.map(p => Math.min(usual * 2, ...b.filter(w => w.x + w.w <= p.x + p.w * .3).map(w => Math.abs(p.cy - w.cy - s * (p.cx - w.cx))))));
  let tilt = 0, best = Infinity;
  for (const sign of [1, -1]) for (let d = -.012; d <= .0121; d += .004) { const s = sign * Math.max(0, size + d), u = uneven(s) + Math.abs(d) * usual; if (u < best - 1e-9) { best = u; tilt = s; } }
  const line = Math.max(8, median(b.map(w => w.h - Math.abs(tilt) * w.w))), rows = [];
  for (const w of b.sort((p, q) => (p.cy - tilt * p.cx) - (q.cy - tilt * q.cx))) {
    const off = r => { const n = r.reduce((m, o) => Math.abs(o.cx - w.cx) < Math.abs(m.cx - w.cx) ? o : m); return Math.abs(w.cy - n.cy - tilt * (w.cx - n.cx)); };
    const free = r => r.every(o => Math.min(o.x + o.w, w.x + w.w) - Math.max(o.x, w.x) < Math.min(o.w, w.w) * .5);
    const near = rows.slice(-4).filter(r => free(r) && off(r) < line * .55).sort((p, q) => off(p) - off(q))[0];
    if (near) near.push(w); else rows.push([w]);
  }
  return rows.map(r => {
    const t = r.sort((p, q) => p.x - q.x).map(w => w.text);
    while (t.length > 1 && /^[\dIl|!.]$/.test(t.at(-1)) && PRICE.test(t.slice(0, -1).join(' '))) t.pop(); // a fold or edge read as a 1
    return t.join(' ');
  });
}

// A price at the end of a line, with a minus before or after it and the store's tax letters: 3.00-N, $12.99 F, S2.99, 7.99F.
const PRICE = /(^|[\s$(-]|S(?=[$S]?\d))(-?\s?[$S]?\s?-?)(\d{1,3}(?:,\d{3})+|\d{1,5})\s?[.,]\s?([\dO]{2})\s?(-?)\s?[#@*.]?\s?[A-Z]{0,2}\d?\s*[!|.*]?$/;
const latin = s => (s.match(/[A-Za-z]/g) || []).length;
function priceOf(row) {
  const m = PRICE.exec(row); if (!m) return null;
  const cents = Number(m[3].replace(/,/g, '')) * 100 + Number(m[4].replace(/O/g, '0'));
  return { cents: cents && (m[1] === '-' || /-/.test(m[2]) || m[5]) ? -cents : cents, rest: row.slice(0, m.index + (/[$S(-]/.test(m[1]) ? 0 : m[1].length)).trim() };
}
// "2 @ 9.99", "5 FOR $5.00", "$3.49 each (2/$5.99)", "1.65 lb @ $1.79/lb": how the price was worked out, not the price itself.
const EACH = [/\(?\d+\s?\/\s?[$S]?\d+[.,]\d\d\)?/g, /(\d+(\.\d+)?\s*)?([l1I]b|kg|oz|ea)?\s*[@~]+\s*(\d+\s*for\s*)?[$S]?\s?\d*[.,]\d\d(\s?\/?\s?([l1Ii]b|kg|oz|ea(ch)?)\b)?/gi, /\d+\s*for\s*[$S]?\d+[.,]\d\d/gi, /(\d+\s+[0@]?\s*)?[$S]\d+[.,]\d\d\s*(\/|each|ea\b)\s*([l1I]b)?/gi];
const HOW = /@|\beach\b|\d\s*for\s*[$S]?\d|\/\s?[l1I]b\b/i;
function cleanName(s) {
  let t = s.replace(/[^\p{Script=Latin}\d\s&'’.,/%()+#:-]/gu, ' ').replace(/(^|\s)\d{6,}[A-Z]{0,2}(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^\d{1,2}\s+(?=[A-Za-z])(?!(ct|pk|oz|lb|in|ft)\b)/i, '').replace(/([A-Z])0(?=[A-Z0])/g, '$1O').replace(/([A-Z]O?)0(?=[A-Z]|\s|$)/g, '$1O');
  return t.replace(/^[^\p{L}\d]+|[^\p{L}\d)%]+$/gu, '').replace(/(\s\d)$/, m => s.trim().endsWith(m.trim()) ? '' : m).trim();
}
const SUB = /\bsub\s*-?\s?t[o0]ta[l1]/i, TAX = /\btax\b/i, TOTAL = /\bt[o0]ta[l1]\b|\bbalance\b|\bamount\s+due\b/i, NOT_TOTAL = /saving|saved|items?\b|discount|coupon|qty|number|points/i;
// The reader can miss or mistake a letter (SUBTOTAI, SU8TOTAL, SUBTTL), so these words are compared loosely. A subtotal is never an item.
const apart = (a, b) => { let row = [...b, ''].map((_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]))); row = next; } return row.at(-1); };
const starts = row => { const w = row.toUpperCase().replace(/[$S]?\d+\s?[.,]\s?\d\d.*$/, '').replace(/0/g, 'O').replace(/[1|!]/g, 'L').replace(/5/g, 'S').replace(/8/g, 'B').split(/[^A-Z]+/).filter(Boolean); return [w[0] || '', w.slice(0, 2).join(''), w.length]; };
const isSub = row => { if (SUB.test(row) || /小\s?[计計]|^\W*(net sales?|merchandise|merch)( total| amount| amt)?\W*([$S]?\d|$)/i.test(row)) return true; const [one, two, n] = starts(row); return (one === 'SUB' && n === 1) || [one, two].some(t => /^L?(SUBT[OT]?T?L?|SBTL|STOTAL)$/.test(t) || (t.length > 5 && apart(t, 'SUBTOTAL') <= 2)); };
const isTotal = row => { if (TOTAL.test(row) || /[合总總]\s?[计計]/.test(row)) return true; const [one, , n] = starts(row); return n === 1 && one.length > 3 && apart(one, 'TOTAL') <= 1; };
const COUPON = /\b[A-Z]?CPN\b|coupon|\bdisc(ount)?\b|\bsavings?\b|\bpromo|\bmarkdown\b|\bcash\b|\brewards?\b|% ?off|\$ ?off/i, NOTE = /\bpkg\b|\bqty\b|trans\s*disc|you saved|regular price|\breg\.? price/i;
const PAID = /\bvisa\b|master\s?card|\bamex\b|\bdebit\b|\bcredit\b|\bchange\b|\btend(er)?\b|\bpayment\b|\bapproved\b|\bauth\b|gift card|\bebt\b|\bpaid\b|purchase:/i;
const feeName = s => (typeof feeKind === 'function' ? feeKind : typeof require === 'function' ? require('./logic.js').feeKind : () => '')(s); // delivery, tip…
// A gift card is a way to pay: it doesn't make the order cheaper, even when the receipt takes it off the total.
const GIFT = /\be?-?gift\s*-?\s*(cards?|cert\w*|balance|credit)\b|\be-?gift\b|\bgift\s*cd\b/i;
// Credits and rewards do lower the total. "Rewards earned" and "credit card" are something else.
const isCredit = row => /\bcredits?\b|\breward'?s?\b|\bpoints\b/i.test(row) && !GIFT.test(row) && !/earn|balance|available|remaining|\bcard\b|visa|master|amex|debit|discover/i.test(row);
const HEAD = /cashier|station|\btrans\b|\breg(ister)?\b[:#]|member|expires|\bstore\b|thank you|customer|\bsale\b\s*:|\(?\d{3}\)?[ -]\d{3}[ -]\d{4}/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function receiptDate(rows, today) { // the first believable date: not in the future, and not older than three years
  const made = (y, m, d) => {
    [y, m, d] = [y, m, d].map(Number); if (y < 100) y += 2000;
    if (m > 12) m %= 10; if (d > 31) d %= 10; // a 0 is easily read as 8: 88/30
    const day = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, t = new Date(`${day}T12:00Z`);
    return m && d && !isNaN(t) && t.getUTCDate() === d && day <= today && day >= `${today.slice(0, 4) - 3}${today.slice(4)}` ? day : '';
  };
  for (const r of rows.filter(r => !/expire|return by|valid|birth/i.test(r))) {
    let m, day = '';
    if (m = /(?:^|\D)(20\d\d)[-/.](\d\d?)[-/.](\d\d?)(?!\d)/.exec(r)) day = made(m[1], m[2], m[3]);
    else if (m = /(?:^|[^\d/.-])(\d{1,2})\s?[-/.]\s?(\d{1,2})\s?[-/.]\s?(20\d\d|\d\d)(?![/-])/.exec(r)) day = made(m[3], m[1], m[2]);
    else if (m = /\b([a-z]{3})[a-z]*\.?\s*(\d{1,2}),?\s*(20\d\d)/i.exec(r)) { const k = MONTHS.indexOf(m[1].toLowerCase()); if (k >= 0) day = made(m[3], k + 1, m[2]); }
    if (day) return day;
  }
  return '';
}
// The store's name is usually the first words, often a logo much larger than the rest.
const storeOf = words => { const r = [...words].sort((a, b) => a.box.y - b.box.y).slice(0, 10).map(w => w.text).find(r => latin(r) >= 3 && !HEAD.test(r) && !/\d{4}|\b(ave|street|st|blvd|road|pkwy)\b/i.test(r)); return r ? cleanName(r).slice(0, 60) : ''; };

// items: [{ name, cents, kind }], where kind is "item", "coupon" or "tax". total is null when it isn't on the receipt.
function readReceipt(words, today) {
  const rows = receiptRows(words), items = [], extras = [], notes = []; let subtotal = null, total = null, waiting = null, nameless = null, done = false, after = false, late = [], gifts = [];
  const add = (name, cents, kind = 'item') => { if (cents) items.push({ name: name || 'Item', cents, kind }); };
  const settle = () => { if (nameless !== null) add('', nameless); nameless = null; };
  for (const row of rows) {
    let p = priceOf(row);
    if (done) { // a tip or credit under the total counts if there's a new total, or a payment, that includes it
      if (!p || !p.cents && !late.length) continue;
      const settled = paid => { const next = total + late.reduce((t, i) => t + i.cents, 0); if (!late.length || paid !== next) return false; items.push(...late); total = next; return true; };
      if (GIFT.test(row)) { gifts.push(Math.abs(p.cents)); if (settled(gifts.reduce((t, c) => t + c, 0))) break; continue; }
      if (isCredit(row)) { if (p.cents < 0) late.push({ name: cleanName(p.rest), cents: p.cents, kind: 'tax' }); continue; }
      const fee = feeName(p.rest); if (fee && fee !== 'tax' && !/%/.test(row)) { late.push({ name: cleanName(p.rest), cents: p.cents, kind: 'tax' }); continue; }
      if ((isTotal(row) || PAID.test(row)) && settled(p.cents)) break;
      continue;
    }
    if (/^\W*total\s+(fees?|tips?|donations?)\b/i.test(row)) continue; // adds up the lines around it
    if (p && GIFT.test(row) && (after || p.cents < 0)) { if (p.cents) gifts.push(Math.abs(p.cents)); continue; }
    if (p && (after || p.cents < 0) && isCredit(row)) { // without a minus, it counts only if the total needs it
      if (p.cents < 0) add(cleanName(p.rest), p.cents, after ? 'tax' : 'coupon'); else if (p.cents) extras.push({ name: cleanName(p.rest), cents: -p.cents, kind: 'coupon' });
      continue;
    }
    if (GIFT.test(row) && after) continue;
    // Delivery, service fee, tip and donation, printed after the subtotal.
    if (after && p?.cents && feeName(p.rest) && !/%/.test(row) && !(TAX.test(row) && feeName(p.rest) === 'tax')) { add(cleanName(p.rest), p.cents, 'tax'); continue; }
    if (isSub(row)) { if (p) subtotal = p.cents; else if (nameless !== null) { subtotal = nameless; nameless = null; } after = true; continue; } // its amount can sit just above the word
    if (/\btaxable\b/i.test(row) && !latin(row.replace(/non|taxable|amount|amt|total|sales?|items?/gi, '').replace(/\b[A-Z]\b/g, ''))) continue;
    if (isTotal(row) && !TAX.test(row) && !NOT_TOTAL.test(row)) { if (p && (items.length || subtotal !== null)) { total = p.cents; done = true; } continue; }
    if (TAX.test(row) && !/tax(ed|able|\s*id)/i.test(row)) { settle(); if (p) add('Tax', p.cents, 'tax'); after = true; continue; }
    if (HEAD.test(row)) { waiting = null; continue; }
    const how = HOW.test(row);
    if (how) { const t = EACH.reduce((s, r) => s.replace(r, ' '), row); p = priceOf(t); if (p) p.rest = cleanName(p.rest); }
    if (!p) { // a name whose price is on another line
      const name = how ? '' : cleanName(row);
      if (after || latin(name) < 3 || NOTE.test(row)) { if (NOTE.test(row)) waiting = null; else if (!how) waiting = null; continue; }
      if (nameless !== null) { add(name, nameless); nameless = null; } else waiting = name;
      continue;
    }
    if (NOTE.test(row)) { notes.push(p.cents); continue; }
    const last = items.at(-1), name = cleanName(p.rest);
    if (/^price\b/i.test(p.rest)) { if (last && Math.abs(last.cents) === Math.abs(p.cents)) last.cents = p.cents; else if (waiting) { add(waiting, p.cents); waiting = null; } continue; }
    if (after) { if (!PAID.test(row) && latin(name) >= 3) extras.push({ name, cents: p.cents, kind: COUPON.test(row) ? 'coupon' : 'item' }); continue; }
    if (latin(name) < 2) { settle(); if (waiting) { add(waiting, p.cents); waiting = null; } else nameless = p.cents; continue; }
    settle(); waiting = null; add(name, p.cents, COUPON.test(row) && p.cents < 0 ? 'coupon' : 'item');
  }
  settle();
  const sum = list => list.reduce((t, i) => t + i.cents, 0), goods = () => sum(items.filter(i => i.kind !== 'tax'));
  // A line that is exactly everything above it added up is the subtotal, whatever its name was read as, unless the total needs it.
  for (let k = 1; k < items.length; k++) {
    const above = sum(items.slice(0, k)), all = sum(items);
    if (items[k].kind === 'coupon' || items[k].cents !== above || all === total) continue;
    if (k > 1 || all - above === total) { subtotal ??= above; items.splice(k, 1); break; }
  }
  // The total left to pay after a gift card is made the order's full total again. A zero total is never kept for an order that cost something.
  const gross = subtotal === null ? sum(items) : subtotal + sum(items.filter(i => i.kind === 'tax'));
  if (total !== null && total !== gross && total !== sum(items)) {
    const bases = [gross, sum(items), gross + sum(extras), sum(items) + sum(extras)], used = [gifts.reduce((t, c) => t + c, 0), ...gifts], full = bases.find(b => used.some(c => c && total + c === b));
    if (full !== undefined) total = full;
    else if (total === 0 && gross > 0 && !bases.includes(0)) total = subtotal !== null ? gross : gifts.length ? Math.max(...gifts) : null;
  }
  // Store cash and coupons printed under the subtotal count only if the total needs them.
  if (total !== null && extras.length && sum(items) !== total && sum(items) + sum(extras) === total) items.push(...extras);
  // Two tax lines can be one tax printed twice.
  const taxes = items.filter(i => i.kind === 'tax'); if (total !== null && taxes.length > 1 && sum(items) !== total) for (const t of taxes) if (sum(items) - t.cents === total) { items.splice(items.indexOf(t), 1); break; }
  return { date: receiptDate(rows, today), store: storeOf(words), items: [...items.filter(i => i.kind !== 'tax'), ...items.filter(i => i.kind === 'tax')], total: total ?? (subtotal === null ? null : subtotal + sum(items.filter(i => i.kind === 'tax'))), read: rows.length };
}

// Which type of expense an item probably is.
const KINDS = [
  ['Household', /shampoo|conditioner|soap|deterg|laundry|bleach|cleaner|clorox|lysol|tide\b|paper|towel|tissue|toilet|napkin|trash|bag\b|bags\b|foil|sponge|battery|batteries|bulb|toothpaste|toothbrush|lotion|deodorant|diaper|wipes|candle|filter|\bpan\b|\bpot\b|dish|glove|mask|razor|vitamin|tylenol|advil|bandage/i],
  ['Clothing/Shoes', /activewear|sportswear|apparel|fleece|shirt|\btee\b|pants?\b|jeans?\b|dress\b|skirt|sock|shoe|sneaker|boot|sandal|slipper|jacket|coat\b|sweater|hoodie|\bbra\b|underwear|pajama|\bhat\b|scarf|belt\b|legging|shorts\b|footwear/i],
  ['Snacks', /snack|chip|cookie|cracker|candy|chocolate|choc\b|wafer|pocky|popcorn|pretzel|sunflower|pumpkin seed|\bnuts?\b|cashew|pistachio|almond cake|jerky|rice cake|ice cream|cake\b|gum\b|yoggies|granola|seaweed|roasted/i],
  ['Gift', /gift|greeting|birthday card|gift wrap|bouquet/i],
  ['Food', /milk|egg|bread|rice|noodle|ramen|pasta|flour|sugar|salt|sauce|\boil\b|vinegar|spinach|broccoli|lettuce|cabbage|bok choy|carrot|onion|potato|tomato|pepper|garlic|ginger|mushroom|fungus|bean|tofu|soy|apple|banana|orange|grape|berry|avocad|mango|melon|pear\b|peach|lemon|lime\b|chicken|chick|chckn|chix|beef|steak|pork|prk|ham\b|bacon|sausage|turkey|tndrl|rib\b|fish|salmon|shrimp|lobster|lbster|crab|snapper|tuna|cheese|butter|yogurt|cream|juice|water|soda|coffee|sumatra|tea\b|beverage|silk|essenti|deposit|bamboo|shoots|pickle|curd|cereal|oat|soup|frozen|pizza|wine|beer|liqueur|chiew|honey|deli/i]];
const kindOf = name => KINDS.find(([, words]) => words.test(name))?.[0] || '';
const TYPE_WORDS = { Household: /house|home|clean|toiletr/i, 'Clothing/Shoes': /cloth|shoe|apparel|wear/i, Snacks: /snack/i, Gift: /\bgifts?\b/i, Food: /food|grocer/i };
// A place for every item: where the same item went before, then by its words, then with most of the others. types: [{ id, name }].
// "past" gives an earlier folder for a name. Returns folder ids, "" for no type.
function placeItems(items, types, past = () => '') {
  const find = kind => types.find(t => plainWord(t.name) === plainWord(kind))?.id || types.find(t => TYPE_WORDS[kind]?.test(t.name))?.id || (kind === 'Snacks' ? find('Food') : '');
  const out = items.map(i => i.kind !== 'item' ? null : past(i.name) || (kindOf(i.name) && find(kindOf(i.name))) || null), count = new Map();
  for (const f of out) if (f) count.set(f, (count.get(f) || 0) + 1);
  const most = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || '', food = find('Food'), rest = most === find('Snacks') && food ? food : most;
  // Coupons and bottle deposits belong to the item above them.
  return items.map((i, k) => (i.kind === 'coupon' || /^dep[o0d]sit/i.test(i.name) ? out.slice(0, k).findLast(Boolean) : out[k]) || rest);
}
const plainWord = s => s.toLowerCase().replace(/[^a-z]+/g, '');
if (typeof module !== 'undefined') module.exports = { receiptRows, priceOf, cleanName, receiptDate, readReceipt, kindOf, placeItems };
