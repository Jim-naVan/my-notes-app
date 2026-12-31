// The user manual at the bottom of the main screen: [topic, steps or facts]. Text between ** is shown in bold.
const MANUAL = [
  ['Put the app on your phone', [
    '**iPhone:** open this page in Safari, tap the Share button, then **Add to Home Screen**.',
    '**Android:** open this page in Chrome, tap the ⋮ menu, then **Add to Home screen** or **Install app**.',
    'Do this before you start adding notes, and always open the app from its icon. On iPhone, notes made in Safari don’t move to the icon by themselves.',
    'To get updates, close the app fully and open it again while you’re online.']],
  ['Notes', [
    'Tap **New note**, then type a title and your note. It saves by itself. Tap **‹ Back** when you’re done.',
    '**Pin to top** keeps a note at the top of its folder.',
    'To move a note, open it, tap **Move to another folder** and choose any folder, or **New folder…** to make one.',
    'To move several notes, tap **Move notes to another folder** below the list, tap the notes, then **Move to…**.',
    'To delete a note, open it and tap **Delete note**. It stays in **Recently deleted** on the main screen for 30 days, where you can put it back.']],
  ['Folders', [
    'On the main screen, tap **New folder** and choose **Expenses**, **Gifts**, **Food Shopping List** or **My own folder…**. You can change the name and pick a color.',
    'Inside a folder, tap **New sub-folder** to make a folder within it.',
    'To rename, recolor, move or delete a folder, open it and tap **Folder name, color, move or delete** at the bottom. You can also turn shopping checks, the gift list or the expense list on or off there.',
    'Deleting a folder moves its notes to **Recently deleted**, but the folder itself can’t be brought back.']],
  ['Pictures', [
    'Open a note and tap **Take photo** or **Add picture**.',
    'Tap a picture to see it large. Swipe left or right, or tap ‹ and ›, to see the others.',
    'To change a picture, open it large, tap **Replace**, then take a photo or choose another one. Its name, place and check mark stay the same. The old picture can’t be brought back.',
    'To delete a picture, open it large and tap **Remove**. Removed pictures can’t be brought back.',
    'The app keeps its own smaller copy, so deleting the photo from your phone’s photo library doesn’t affect the app.']],
  ['Food Shopping List', [
    'Each category, such as Fruits, is a note. Add your own pictures, or tap **Add ready-made pictures** and uncheck the ones you don’t want.',
    'The categories are listed from A to Z. A new one goes to its place by itself, and pinned ones stay at the top.',
    'Type a name in the box under each picture.',
    'Tap the check box on a picture when you need to buy it. Tap it again to uncheck it.',
    'You can also type items, one on each line. Tap **Show as items to check** to check them off, or **Edit typed items** to change them.',
    'You can also write what you need: open **Today’s Shopping List**, type an item at the top and tap **Add**. If a category already has it, that one gets checked. Otherwise it’s kept in a note called “Written items” in your shopping folder, where you can change or remove it.',
    '**Today’s Shopping List** shows everything you checked, from every category. Tap an item once you have it. It stays in its category for next time.']],
  ['Gifts', [
    'Open the Gifts folder and tap **Add gift**. Fill in the date, name, cash amount or gift item, and notes. Add pictures if you like, then tap **Done**.',
    'The newest date is at the top. Tap a row to see, change or delete a gift. To delete several, tap **Delete items** below the list.']],
  ['Expenses', [
    'Open the Expenses folder and tap **New expense type**. Choose Clothing/Shoes, Food, Gift, Household or Snacks, or **My own type…** to name your own. Every type works the same way.',
    'Tap **Add expense** and fill in the date, item, amount and notes. Add a picture of the receipt if you like, then tap **Done**.',
    '**Scan receipt**, on the main screen and in the Expenses folder, reads the items and prices from a photo of a receipt. Lay the receipt flat in good light, then check the list: fix mistakes, uncheck what you don’t want and choose a folder for each item. The app suggests one, such as Food, Household or Clothing/Shoes. If you scan inside a type, such as Food, everything goes there. The items go to their folders when you tap **Save**. Tap **One expense** to save one total for each folder instead of every item. The app tells you if the items don’t add up to the receipt’s total. **Items total** changes when you change a price, and you can correct **Receipt total** too.',
    'The first scan downloads the receipt reader (about 45 MB), so use Wi-Fi. After that it works without internet. Receipts are read on your phone and aren’t sent anywhere.',
    'Items saved from one receipt share its picture.',
    'If something is in the wrong folder, open that folder and tap **Move or delete items**. Tap the items, then **Move to…** and choose the right folder. You can also open one expense and change its **Folder:** there. The next time you scan an item with the same name, the app suggests the folder you moved it to.',
    'While checking a receipt, tap **Move items** to choose several items and put them in the same folder. After saving, open any item and tap **Other items from this receipt** to move or delete the others.',
    'If you saved a receipt as one expense, open it to see **Items on this receipt**. Choose another folder for an item to move it there, or tap **Delete**. The amount goes down by that item’s price. To make every item its own expense, tap **Separate into items**.',
    'A type named “Take Outs” has a **Total fees** column next to **Order Total**. Open an order to enter its delivery fee, service fee, tip, donation and other fees, and the app adds them up. Taxes have their own box and aren’t counted in the total fees. **Order Total** is everything you paid, with fees and taxes included. When you scan a receipt there, fees printed on it are filled in for you. A gift card counts as a way to pay, so the order’s total stays the same. A reward, a credit or a fee with a minus lowers the total. To show or hide this column in any type, open it, tap **Folder name, color, move or delete**, then **Show a fees column** or **Hide the fees column**.',
    'Items with the same purchase date have a total under them. Tap **Save as one receipt** there to turn them into one expense with one total. To combine only some of them, tap **Move or delete items**, choose them, then tap **Save as one receipt**.',
    'The total of a folder is at the bottom of its list. It changes when you move, delete or change an item.',
    'To delete several items at once, tap **Move or delete items**, tap the items or **Select all**, then tap **Delete**. They stay in **Recently deleted** on the main screen for 30 days.',
    'Tap **Summary** for weekly, monthly or yearly totals. Weeks run from Sunday to Saturday.',
    'An expense without a date or a correct amount isn’t counted in the totals.']],
  ['Search', [
    'Type in the search box at the top. It looks through all your folders, notes, picture names, gifts and expenses.']],
  ['Backup and changing phones', [
    'Everything is stored only on your phone and isn’t sent anywhere. Deleting the app, clearing the browser’s data or losing the phone can erase it.',
    'Tap **Save backup** on the main screen now and then, and keep the file somewhere safe, such as iCloud Drive or Google Drive. It includes your pictures.',
    'On a new phone, add the app to the Home Screen, open it, tap **Restore** and choose the backup file.',
    'Restoring adds to what is already there. If a note is in both places, the one changed last is kept.',
    'Anyone who has the backup file can read it, so keep it private. Don’t keep passwords in the app.']]
];
const manualOpen = new Set(); // what is unfolded stays that way when the screen is redrawn
function manual() {
  const fold = (key, title, ...body) => {
    const d = el('details', {}, el('summary', { textContent: title }), ...body);
    d.open = manualOpen.has(key); d.ontoggle = () => { if (d.isConnected) manualOpen[d.open ? 'add' : 'delete'](key); }; return d;
  };
  const rich = text => text.split('**').map((t, i) => i % 2 ? el('b', { textContent: t }) : t);
  const box = fold('manual', 'User manual', ...MANUAL.map(([title, facts]) => fold(title, title, el('ul', {}, ...facts.map(t => el('li', {}, ...rich(t)))))));
  box.className = 'card manual'; return box;
}
