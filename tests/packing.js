// Packing list checks (v1.14). Run: node tests/packing.js [old.html]
// Packing lists live under Tasks. Lists and items must survive loading, export/restore, backups and sync;
// broken entries never block the rest. With old.html (the live version), also checks the version before this
// one keeps packing data if Ben ever gets the older page again.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const NEW = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const OLD = process.argv[2] ? fs.readFileSync(process.argv[2]) : null;
const PORT = 8798;
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], body = u === '/new.html' ? NEW : u === '/old.html' && OLD ? OLD : null; if (!body) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html' }); r.end(body); }).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const LS = 'ascend-proto-v1';
const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = off => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + off); return key(d); };
const shop = () => ({
  items: [{ id: 'milk', name: 'Fresh milk 1L', cat: 'dairy', price: 315, rate: 2, keeps: 7, stock: 1, stockOn: day(-2), boughtOn: day(-6) }],
  trips: [{ id: 'tr1', day: day(0), where: 'FairPrice', lines: [{ name: 'Fresh milk 1L', cat: 'dairy', qty: 2, cents: 630, itemId: 'milk' }] }],
  cart: {}, budget: { week: 7000 }, shopDay: 6,
});
const wish = () => ({ items: [
  { id: 'w1', name: 'Kindle Paperwhite', price: 23900, urg: 2, added: day(-5), link: 'https://www.amazon.sg/kindle', note: 'wait for 12.12' },
  { id: 'w2', name: 'Running shoes', price: 16000, urg: 1, added: day(-3) },
  { id: 'w3', name: 'Lego Botanical', urg: 3, added: day(-1), futureField: { kept: true } },
  { id: 'w4', name: 'Desk lamp', price: 4500, paid: 3900, urg: 2, added: day(-20), got: day(-2) } ] });
const pack = () => ({ lists: [
  { id: 'p1', title: 'Bangkok trip', from: day(5), to: day(8), note: 'Flight 7.40am', made: day(-2), items: [
    { id: 'i1', name: 'T-shirts', qty: 4 }, { id: 'i2', name: 'Passport', qty: 1, done: true }, { id: 'i3', name: 'Charger', qty: 1, note: 'long cable', futureField: 1 } ] },
  { id: 'p2', title: 'Camp', from: day(-20), to: day(-15), items: [{ id: 'i4', name: 'Water bottle', qty: 2, done: true }] },
  { id: 'p3', title: 'Beach day', items: [] } ] });
const seed = (extra = {}) => ({ v: 1, started: true, trialStart: day(-10), savedAt: Date.now() - 1000, opens: {},
  goals: [{ id: 'g1', name: 'Read 24 books', target: 24, unit: 'books', deadline: null, createdDay: day(-30) }],
  habits: [{ id: 'h1', name: 'Walk', days: [], goalId: null, amount: 0, startDay: day(-30) }],
  tasks: [{ id: 't1', title: 'Call Sam', due: null, priority: 2, goalId: null, amount: 0, done: false }],
  logs: { h1: { [day(-1)]: 'done' } }, entries: [], shop: shop(), wish: wish(), pack: pack(), ...extra });
const stored = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), LS);
const backups = p => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ascend-bak:')));
const click = (p, s) => p.click(s).then(() => p.waitForTimeout(150));
const tab = (p, t) => click(p, `nav.tabs button[data-tab="${t}"]`);
const GH = { file: null, sha: 0, puts: 0 };
async function fakeGh(route) {
  const q = route.request(), u = new URL(q.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,PUT' };
  if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
  const j = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (u.pathname === '/repos/ben/data') return j(200, { private: true });
  if (q.method() === 'GET') return GH.file ? j(200, { sha: 's' + GH.sha, size: GH.file.length, content: Buffer.from(GH.file).toString('base64') }) : j(404, {});
  const b = JSON.parse(q.postData());
  if (GH.file && b.sha !== 's' + GH.sha) return j(409, {});
  GH.file = Buffer.from(b.content, 'base64').toString(); GH.sha++; GH.puts++;
  return j(200, { content: { sha: 's' + GH.sha } });
}
async function phone(b, data, { gh = false, page = 'new.html', dark = false } = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block', colorScheme: dark ? 'dark' : 'light' });
  await ctx.route(/fonts\./, r => r.abort()); await ctx.route(/api\.github\.com/, fakeGh);
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/${page}`);
  await p.evaluate(([k, v, g]) => { localStorage.clear(); if (g) localStorage.setItem('ascend-gh-sync-v1', JSON.stringify({ repo: 'ben/data', token: 'tok' })); if (v != null) localStorage.setItem(k, v); }, [LS, data == null ? null : JSON.stringify(data), gh]);
  await p.reload(); await p.waitForTimeout(gh ? 900 : 400);
  return { ctx, p };
}
const openPack = async p => { await tab(p, 'tasks'); await click(p, '[data-act="tasksView"][data-id="pack"]'); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  // 1. Tasks switch has five options that fit on an iPhone; Packing opens with its tabs in trip order.
  {
    const { ctx, p } = await phone(b, seed());
    await tab(p, 'tasks');
    const segs = await p.$$eval('.tvseg button', bs => bs.map(x => x.textContent.trim()));
    ok(segs.join() === 'To do,Calendar,Shop,Cravings,Packing', 'tasks switch reads To do, Calendar, Shop, Cravings, Packing: ' + segs.join());
    ok(await p.$eval('.tvseg', e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth), 'the five options fit on screen');
    await click(p, '[data-act="tasksView"][data-id="pack"]');
    const tabs = await p.$$eval('.ptabs [role=tab] b', bs => bs.map(x => x.textContent));
    ok(tabs.join() === 'Bangkok trip,Beach day,Camp', 'tabs: upcoming, undated, then past: ' + tabs.join());
    const t = await p.innerText('#view');
    ok(/Bangkok trip/.test(t) && /In 5 days/.test(t) && /4 days/.test(t) && /Flight 7\.40am/.test(t) && /1 of 3 packed/.test(t), 'header shows title, dates, countdown, remarks and progress');
    ok(/×4/.test(t) && /long cable/.test(t), 'items show qty and remarks');
    ok((await p.getAttribute('#fab', 'data-form')) === 'pitem', 'the + button adds an item here');
    await click(p, '[data-act="packSel"][data-id="p2"]');
    ok(/Past trip/.test(await p.innerText('#view')) && /Camp/.test(await p.$eval('.phead h2', e => e.textContent)), 'switching tabs shows the other list');
    await p.reload(); await p.waitForTimeout(400); await openPack(p);
    ok(/Camp/.test(await p.$eval('.phead h2', e => e.textContent)), 'the chosen list stays selected after reopening');
    errs.push(...p.errs); await ctx.close();
  }
  // 2. Empty: create a list with title, dates and remarks, quick add, tick, edit, untick all, copy, delete with undo.
  {
    const { ctx, p } = await phone(b, seed({ pack: undefined }));
    await openPack(p);
    ok(/Start a packing list/.test(await p.innerText('#view')), 'empty state explains what to do');
    ok((await p.getAttribute('#fab', 'data-form')) === 'plist', 'the + button makes a new list when there is none');
    await click(p, '.nbempty [data-form="plist"]');
    await p.fill('#pl-t', 'Penang'); await p.fill('#pl-f', day(10)); await p.fill('#pl-to', day(7)); await p.fill('#pl-n', 'Book Grab\nPack light');
    await click(p, 'form[data-form="plist"] button[type=submit]');
    let s = await stored(p), l = s.pack.lists[0];
    ok(l && l.title === 'Penang' && l.from === day(7) && l.to === day(10) && l.note === 'Book Grab\nPack light' && l.made === day(0), 'list saved with title, dates (swapped into order) and remarks');
    for (const q of ['socks x5, the thin ones', '2 chargers', 'Passport', 'Shirts ×3']) { await p.fill('#pq', q); await click(p, 'form[data-form="packquick"] button[type=submit]'); }
    s = await stored(p); l = s.pack.lists[0];
    ok(l.items.map(i => `${i.name}:${i.qty}:${i.note || ''}`).join('|') === 'socks:5:the thin ones|chargers:2:|Passport:1:|Shirts:3:', 'quick add reads qty and remarks: ' + l.items.map(i => `${i.name}:${i.qty}:${i.note || ''}`).join('|'));
    const pass = l.items[2];
    await click(p, `[data-act="packTick"][data-id="${pass.id}"]`);
    s = await stored(p); ok(s.pack.lists[0].items[2].done === true, 'checkbox marks it packed');
    let t = await p.innerText('#view');
    ok(/1 of 4 packed/.test(t) && (await p.$$eval('.nbname', e => e.map(x => x.textContent))).indexOf('Passport') === 2, 'progress updates and the row stays in place');
    await click(p, `[data-form="pitem:${l.items[0].id}"]`);
    await p.fill('#pi-q', '6'); await p.fill('#pi-o', 'ankle'); await p.fill('#pi-g', '6');
    await click(p, 'form[data-form="pitem"] button[type=submit]');
    s = await stored(p); let a = s.pack.lists[0].items[0];
    ok(a.qty === 6 && a.note === 'ankle' && a.done === true, 'edit saves qty, remarks and packed');
    await click(p, '[data-act="packReset"]');
    s = await stored(p); ok(s.pack.lists[0].items.every(i => !i.done), 'Untick all clears the ticks');
    await click(p, '.toast button');
    s = await stored(p); ok(s.pack.lists[0].items.filter(i => i.done).length === 2, 'undo puts the ticks back');
    await click(p, '[data-act="packCopy"]');
    s = await stored(p);
    ok(s.pack.lists.length === 2 && s.pack.lists[1].title === 'Penang (copy)' && s.pack.lists[1].items.length === 4 && s.pack.lists[1].items.every(i => !i.done) && !s.pack.lists[1].from, 'copy makes an unticked, undated list');
    ok(/Penang \(copy\)/.test(await p.$eval('.phead h2', e => e.textContent)), 'the copy is selected');
    await click(p, `[data-form="plist:${s.pack.lists[1].id}"]`); await click(p, '[data-act="packDel"]');
    s = await stored(p); ok(s.pack.lists.length === 1, 'delete removes the list');
    await click(p, '.toast button');
    s = await stored(p); ok(s.pack.lists.length === 2, 'undo brings the list back');
    await click(p, `[data-act="packSel"][data-id="${s.pack.lists[0].id}"]`);
    await click(p, `[data-form="pitem:${s.pack.lists[0].items[1].id}"]`); await click(p, '[data-act="packItemDel"]');
    s = await stored(p); ok(s.pack.lists[0].items.length === 3, 'remove takes an item off');
    await click(p, '#fab'); await p.fill('#pi-n', 'Sunscreen'); await p.fill('#pi-q', '1'); await click(p, 'form[data-form="pitem"] button[type=submit]');
    s = await stored(p); ok(s.pack.lists.some(x => x.items.some(i => i.name === 'Sunscreen')), 'the + button form adds an item');
    ok(JSON.stringify(s.wish) === JSON.stringify(wish()) && JSON.stringify(s.shop) === JSON.stringify(shop()), 'shopping and wishlist untouched');
    errs.push(...p.errs); await ctx.close();
  }
  // 3. Data safety: saved back unchanged, export/restore, broken entries, only-packing data.
  {
    const { ctx, p } = await phone(b, seed());
    await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(200);
    ok(JSON.stringify((await stored(p)).pack) === JSON.stringify(pack()), 'packing saved back unchanged after using the app (newer fields kept)');
    await tab(p, 'more'); await click(p, '[data-act="showExport"]');
    const exp = await p.inputValue('#exp');
    ok(JSON.stringify(JSON.parse(exp).pack) === JSON.stringify(pack()), 'export includes packing lists');
    await click(p, '[data-act="askReset"]'); await click(p, '[data-act="confirmYes"]'); await tab(p, 'more');
    await p.fill('#imp', exp); await click(p, '[data-act="askImport"]'); await click(p, '[data-act="confirmYes"]');
    const s = await stored(p);
    ok(JSON.stringify(s.pack) === JSON.stringify(pack()) && JSON.stringify(s.wish) === JSON.stringify(wish()), 'restore brings packing lists back');
    errs.push(...p.errs); await ctx.close();
  }
  {
    const bad = seed(); bad.pack.lists.push(null, { title: '' }, { id: 'p1', title: 'Dup', from: 'soon', to: day(3), note: 5, items: [null, { name: '' }, { id: 'i1', name: 'Hat', qty: -2, done: 'yes', note: {} }] }, { id: 'p9', title: 'Back to front', from: day(9), to: day(2), items: 'nope' });
    const { ctx, p } = await phone(b, bad);
    ok(!/couldn't read/i.test(await p.innerText('#view')), 'data with broken packing entries still opens');
    const s = await stored(p), L = s.pack.lists, d = L[3], r = L[4];
    ok(s.goals.length === 1 && s.tasks.length === 1 && s.wish.items.length === 4, 'goals, tasks and wishlist are untouched');
    ok(L.length === 5 && new Set(L.map(x => x.id)).size === 5, 'bad lists dropped, duplicate list id made unique');
    ok(d.from === day(3) && !d.to && !('note' in d) && d.items.length === 1 && d.items[0].id !== 'i1' && d.items[0].qty === 1 && !('done' in d.items[0]) && !('note' in d.items[0]), 'bad fields fixed or removed: ' + JSON.stringify(d));
    ok(r.from === day(2) && r.to === day(9) && Array.isArray(r.items) && r.items.length === 0, 'reversed dates put in order, bad items list emptied');
    await openPack(p);
    ok((await p.$$('.ptabs [role=tab]')).length === 5, 'cleaned lists render');
    errs.push(...p.errs); await ctx.close();
  }
  {
    const d = seed(); d.pack = [1, 2];
    const { ctx, p } = await phone(b, d); const s = await stored(p);
    ok(s.goals.length === 1 && !('pack' in s), 'a packing section that isn\'t an object is ignored');
    errs.push(...p.errs); await ctx.close();
  }
  {
    const d = seed(); d.goals = []; d.habits = []; d.tasks = []; d.logs = {}; delete d.shop; delete d.wish; d.started = false;
    const { ctx, p } = await phone(b, d);
    ok(!/Start with/i.test(await p.innerText('#view')), 'only-packing data does not show the welcome screen');
    ok((await backups(p)).length === 1, 'a daily backup is made for only-packing data');
    errs.push(...p.errs); await ctx.close();
  }
  // 4. GitHub: an empty phone never uploads over packing lists; sync carries them.
  {
    const remote = seed(); remote.goals = []; remote.habits = []; remote.tasks = []; remote.logs = {}; delete remote.shop; delete remote.wish; remote.savedAt = 1000;
    GH.file = JSON.stringify(remote); GH.puts = 0;
    const { ctx, p } = await phone(b, { v: 1, goals: [], habits: [], tasks: [], logs: {}, entries: [], started: true, savedAt: Date.now() }, { gh: true });
    ok(GH.puts === 0 && JSON.parse(GH.file).pack.lists.length === 3, 'empty phone did not upload over GitHub\'s packing lists');
    errs.push(...p.errs); await ctx.close();
  }
  {
    GH.file = null; GH.puts = 0;
    const { ctx, p } = await phone(b, seed(), { gh: true });
    await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(2500);
    ok(GH.puts > 0 && JSON.stringify(JSON.parse(GH.file).pack) === JSON.stringify(pack()), 'GitHub sync uploads packing lists');
    errs.push(...p.errs); await ctx.close();
  }
  // 4b. v1.16: counters, done lists, stars, and data saved by the version before.
  {
    const { ctx, p } = await phone(b, seed()); await openPack(p);
    const cnt = id => p.$eval(`.nbrow:has([data-id="${id}"]) .qstep b`, e => e.textContent);
    const step = (id, v) => click(p, `[data-act="packStep"][data-id="${id}"][data-v="${v}"]`);
    const list = async n => (await stored(p)).pack.lists[n];
    ok(await cnt('i1') === '0' && await cnt('i2') === '1', 'old data: unticked starts at 0, ticked shows its full count');
    ok(await p.isDisabled('[data-act="packStep"][data-id="i1"][data-v="-1"]'), 'minus is off at 0');
    for (let k = 0; k < 4; k++) await step('i1', 1);
    let i = (await list(0)).items[0]; ok(i.got === 4 && i.done === true, 'reaching the number ticks the item');
    await step('i1', -1); i = (await list(0)).items[0]; ok(i.got === 3 && !i.done, 'minus unticks it again');
    await step('i2', -1); i = (await list(0)).items[1]; ok(!i.got && !i.done, 'minus on an old ticked item goes to 0');
    await click(p, '[data-act="packReset"]'); await click(p, '.toast button');
    ok((await list(0)).items[0].got === 3, 'undoing Reset to 0 puts part counts back');
    await click(p, '[data-act="packSel"][data-id="p3"]'); await click(p, '.phead [data-act="packStar"]');
    ok((await p.$$eval('.ptabs [role=tab]', e => e.map(x => x.dataset.id))).join() === 'p3,p1,p2', 'starred list comes first');
    await click(p, '[data-act="packSel"][data-id="p1"]'); await click(p, '.phead [data-act="packDone"]');
    ok((await list(0)).doneOn === day(0) && (await p.$$('.ptabs [data-id="p1"]')).length === 0, 'ticking a list off moves it out of the tabs');
    const sv = JSON.stringify((await stored(p)).pack);
    await p.reload(); await p.waitForTimeout(400); await openPack(p);
    ok(JSON.stringify((await stored(p)).pack) === sv, 'counts, star and done survive a reload');
    await click(p, '[data-act="togglePackArchive"]'); await click(p, '[data-act="packPeek"][data-id="p1"]');
    ok(/T-shirts/.test(await p.innerText('.pabody')) && /3 of 4/.test(await p.innerText('.pabody')), 'archive shows what was on the list');
    await click(p, '.parch [data-act="packDone"][data-id="p1"]');
    ok(!(await list(0)).doneOn && /Bangkok/.test(await p.$eval('.phead h2', e => e.textContent)), 'unticking brings it back');
    for (const id of ['p1', 'p2', 'p3']) { await click(p, `[data-act="packSel"][data-id="${id}"]`); await click(p, '.phead [data-act="packDone"]'); }
    const t = await p.innerText('#view');
    ok(/Start a packing list/.test(t) && /Done lists \(3\)/.test(t) && (await p.getAttribute('#fab', 'data-form')) === 'plist', 'all lists done: start-new page plus archive');
    if (OLD) {
      const now = JSON.stringify((await stored(p)).pack);
      await p.goto(`http://localhost:${PORT}/old.html`); await p.waitForTimeout(400);
      await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(200);
      ok(JSON.stringify((await stored(p)).pack) === now, 'the version before keeps counts, stars and done lists');
    }
    errs.push(...p.errs); await ctx.close();
  }
  // 5. The live version before this one keeps packing data.
  if (OLD) {
    const { ctx, p } = await phone(b, seed(), { page: 'old.html' });
    await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(200);
    ok(JSON.stringify((await stored(p)).pack) === JSON.stringify(pack()), 'the previous live version keeps the packing data');
    await ctx.close();
  } else console.log('SKIP old-version check (no old.html given)');
  // 6. Dark mode renders.
  {
    const { ctx, p } = await phone(b, seed(), { dark: true });
    await openPack(p);
    ok((await p.$$('.ptabs [role=tab]')).length === 3, 'dark mode packing renders');
    errs.push(...p.errs); await ctx.close();
  }
  ok(errs.length === 0, 'no page errors ' + errs.join(' / '));
  await b.close(); srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
