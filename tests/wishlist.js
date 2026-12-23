// Wishlist checks (v1.13). Run: node tests/wishlist.js [old.html]
// The wishlist replaces the Spending tab. Wishlist data must survive loading, export/restore, backups and sync;
// broken entries never block the rest; spending data stays stored and reachable. With old.html (the live version),
// also checks that the version before this one keeps the wishlist if Ben ever gets the older page again.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const NEW = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const OLD = process.argv[2] ? fs.readFileSync(process.argv[2]) : null;
const PORT = 8799;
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
const seed = (extra = {}) => ({ v: 1, started: true, trialStart: day(-10), savedAt: Date.now() - 1000, opens: {},
  goals: [{ id: 'g1', name: 'Read 24 books', target: 24, unit: 'books', deadline: null, createdDay: day(-30) }],
  habits: [{ id: 'h1', name: 'Walk', days: [], goalId: null, amount: 0, startDay: day(-30) }],
  tasks: [{ id: 't1', title: 'Call Sam', due: null, priority: 2, goalId: null, amount: 0, done: false }],
  logs: { h1: { [day(-1)]: 'done' } }, entries: [], shop: shop(), wish: wish(), ...extra });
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
const openWish = async p => { await tab(p, 'tasks'); await click(p, '[data-act="tasksView"][data-id="shop"]'); await click(p, '[data-act="shopView"][data-id="wish"]'); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  // 1. Tabs: Stock, List, Wishlist. Spending is still there behind a link on the List, with its data.
  {
    const { ctx, p } = await phone(b, seed());
    await tab(p, 'tasks'); await click(p, '[data-act="tasksView"][data-id="shop"]');
    const segs = await p.$$eval('[aria-label="Shopping view"] button', bs => bs.map(x => x.textContent.trim()));
    ok(segs.join() === 'Stock,List,Wishlist', 'shopping tabs read Stock, List, Wishlist: ' + segs.join());
    await click(p, '[data-act="shopView"][data-id="list"]'); await click(p, '[data-act="shopView"][data-id="spend"]');
    const t = await p.innerText('#view');
    ok(/\$6\.30/.test(t) && /Budget and shop day/.test(t), 'spending, budget and shop day still open from the List, with the old shop');
    await click(p, '[data-act="shopView"][data-id="list"]');
    ok(/Next shop/i.test(await p.innerText('#view')), 'back to the list from spending');
    errs.push(...p.errs); await ctx.close();
  }
  // 2. Wishlist shows tiles, totals by urgency, sort, and what you already got.
  {
    const { ctx, p } = await phone(b, seed());
    await openWish(p);
    const t = await p.innerText('#view');
    ok(/3 items on your list/i.test(t) && /\$399/.test(t), 'header counts 3 open items and $399 to go: ' + t.slice(0, 200).replace(/\n/g, ' | '));
    ok(/Must have \$160/.test(t) && /Want \$239/.test(t) && /Someday \$0/.test(t), 'totals split by urgency');
    ok(/1 without a price yet/.test(t), 'notes the item without a price');
    const names = await p.$$eval('.wtile .wcap b', bs => bs.map(x => x.textContent));
    ok(names.join() === 'Running shoes,Kindle Paperwhite,Lego Botanical', 'sorted by urgency: ' + names.join());
    ok(await p.$$eval('.wtile', es => { const r = es.map(e => e.getBoundingClientRect()); return r.every((a, n) => r.every((b, m) => n === m || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)); }), 'tiles sit in two columns without overlapping');
    await click(p, '[data-act="wishSort"][data-id="price"]');
    ok((await p.$$eval('.wtile .wcap b', bs => bs.map(x => x.textContent))).join() === 'Kindle Paperwhite,Running shoes,Lego Botanical', 'sort by price, highest first');
    ok(/Got them \(1, \$39\)/.test(await p.innerText('#view')), 'got list shows 1 item at the paid price');
    ok((await p.getAttribute('#fab', 'data-form')) === 'wish', 'the + button adds to the wishlist here');
    errs.push(...p.errs); await ctx.close();
  }
  // 3. Quick add, edit form, got it with undo, put back, delete with undo.
  {
    const { ctx, p } = await phone(b, seed({ wish: undefined }));
    await openWish(p);
    ok(/Start your wishlist/.test(await p.innerText('#view')), 'empty wishlist explains what to do');
    await p.fill('#wq', 'AirPods Pro $329 !'); await click(p, 'form[data-form="wishquick"] button[type=submit]');
    let s = await stored(p), a = s.wish.items[0];
    ok(a && a.name === 'AirPods Pro' && a.price === 32900 && a.urg === 1 && a.added === day(0), 'quick add reads name, price and ! for must have');
    await p.fill('#wq', 'Switch 2 $1,049.90'); await click(p, 'form[data-form="wishquick"] button[type=submit]');
    s = await stored(p); ok(s.wish.items[1].price === 104990 && s.wish.items[1].urg === 2, 'price with a comma and cents, default urgency Want');
    await click(p, `.wopen[data-id="${a.id}"]`); await p.waitForTimeout(700); await click(p, `#wv [data-form="wish:${a.id}"]`);
    await p.fill('#wi-p', '299'); await click(p, 'form[data-form="wish"] [data-act="pickIn"][data-id="3"]');
    await p.fill('#wi-l', 'https://www.apple.com/sg/airpods'); await p.fill('#wi-o', 'grey');
    await click(p, 'form[data-form="wish"] button[type=submit]');
    s = await stored(p); a = s.wish.items[0];
    ok(a.price === 29900 && a.urg === 3 && a.link === 'https://www.apple.com/sg/airpods' && a.note === 'grey', 'edit saves price, urgency, link and note');
    ok(/\$299/.test(await p.innerText('#wvbody')) && /grey/.test(await p.innerText('#wvbody')), 'the item page behind the form shows the edit');
    await click(p, '#wvgrab'); await p.waitForTimeout(700);
    await click(p, `[data-act="wishGot"][data-id="${a.id}"]`);
    s = await stored(p); ok(s.wish.items[0].got === day(0) && s.wish.items[0].paid === 29900, 'tick marks it got today at its price');
    await click(p, '.toast button');
    s = await stored(p); ok(!('got' in s.wish.items[0]) && !('paid' in s.wish.items[0]), 'undo puts it back');
    await click(p, `[data-act="wishGot"][data-id="${a.id}"]`); await click(p, '[data-act="toggleWishGot"]');
    await click(p, `[data-act="wishBack"][data-id="${a.id}"]`);
    s = await stored(p); ok(!s.wish.items[0].got, 'Put back returns it to the wishlist');
    await click(p, `.wopen[data-id="${a.id}"]`); await p.waitForTimeout(700); await click(p, `#wv [data-form="wish:${a.id}"]`); await click(p, `[data-act="wishDel"][data-id="${a.id}"]`);
    s = await stored(p); ok(s.wish.items.length === 1, 'delete removes it');
    await click(p, '.toast button');
    s = await stored(p); ok(s.wish.items.length === 2 && s.wish.items[0].id === a.id, 'undo brings the deleted item back in place');
    ok(JSON.stringify(s.shop) === JSON.stringify(shop()), 'shopping and spending data untouched');
    errs.push(...p.errs); await ctx.close();
  }
  // 4. Data safety: saved back unchanged, export/restore, broken entries, only-wishlist data.
  {
    const { ctx, p } = await phone(b, seed());
    await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(200);
    ok(JSON.stringify((await stored(p)).wish) === JSON.stringify(wish()), 'wishlist saved back unchanged after using the app');
    await tab(p, 'more'); await click(p, '[data-act="showExport"]');
    const exp = await p.inputValue('#exp');
    ok(JSON.stringify(JSON.parse(exp).wish) === JSON.stringify(wish()), 'export includes the wishlist');
    await click(p, '[data-act="askReset"]'); await click(p, '[data-act="confirmYes"]'); await tab(p, 'more');
    await p.fill('#imp', exp); await click(p, '[data-act="askImport"]'); await click(p, '[data-act="confirmYes"]');
    const s = await stored(p);
    ok(JSON.stringify(s.wish) === JSON.stringify(wish()) && JSON.stringify(s.shop) === JSON.stringify(shop()), 'restore brings the wishlist and spending back');
    errs.push(...p.errs); await ctx.close();
  }
  {
    const bad = seed(); bad.wish.items.push(null, { name: '' }, { id: 'w1', name: 'Dup', urg: 9, price: -5, paid: 100, got: 'soon', added: 'x', link: 'javascript:alert(1)', note: 7 });
    const { ctx, p } = await phone(b, bad);
    ok(!/couldn't read/i.test(await p.innerText('#view')), 'data with broken wishlist entries still opens');
    const s = await stored(p), w = s.wish.items[4];
    ok(s.goals.length === 1 && s.tasks.length === 1 && s.shop.items.length === 1, 'goals, tasks and shopping are untouched');
    ok(s.wish.items.length === 5 && new Set(s.wish.items.map(i => i.id)).size === 5, 'bad entries dropped, duplicate id made unique');
    ok(w.urg === 2 && !('price' in w) && !('paid' in w) && !('got' in w) && !('added' in w) && !('link' in w) && !('note' in w), 'bad fields fixed or removed');
    errs.push(...p.errs); await ctx.close();
  }
  {
    const d = seed(); d.wish = 'lots';
    const { ctx, p } = await phone(b, d); const s = await stored(p);
    ok(s.goals.length === 1 && !('wish' in s), 'a wishlist section that isn\'t an object is ignored');
    errs.push(...p.errs); await ctx.close();
  }
  {
    const d = seed(); d.goals = []; d.habits = []; d.tasks = []; d.logs = {}; delete d.shop; d.started = false;
    const { ctx, p } = await phone(b, d);
    ok(!/Start with/i.test(await p.innerText('#view')), 'only-wishlist data does not show the welcome screen');
    ok((await backups(p)).length === 1, 'a daily backup is made for only-wishlist data');
    errs.push(...p.errs); await ctx.close();
  }
  // 5. GitHub: an empty phone never uploads over a wishlist; sync carries it.
  {
    const remote = seed(); remote.goals = []; remote.habits = []; remote.tasks = []; remote.logs = {}; delete remote.shop; remote.savedAt = 1000;
    GH.file = JSON.stringify(remote); GH.puts = 0;
    const { ctx, p } = await phone(b, { v: 1, goals: [], habits: [], tasks: [], logs: {}, entries: [], started: true, savedAt: Date.now() }, { gh: true });
    ok(GH.puts === 0 && JSON.parse(GH.file).wish.items.length === 4, 'empty phone did not upload over GitHub\'s wishlist');
    errs.push(...p.errs); await ctx.close();
  }
  {
    GH.file = null; GH.puts = 0;
    const { ctx, p } = await phone(b, seed(), { gh: true });
    await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(2500);
    ok(GH.puts > 0 && JSON.stringify(JSON.parse(GH.file).wish) === JSON.stringify(wish()), 'GitHub sync uploads the wishlist');
    errs.push(...p.errs); await ctx.close();
  }
  // 6. The live version before this one keeps the wishlist (so going back never loses it).
  if (OLD) {
    const { ctx, p } = await phone(b, seed(), { page: 'old.html' });
    await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(200);
    ok(JSON.stringify((await stored(p)).wish) === JSON.stringify(wish()), 'the previous live version keeps the wishlist data');
    await ctx.close();
  } else console.log('SKIP old-version check (no old.html given)');
  // 7. Dark mode renders.
  {
    const { ctx, p } = await phone(b, seed(), { dark: true });
    await openWish(p);
    ok((await p.$$('.wtile')).length === 3, 'dark mode wishlist renders');
    errs.push(...p.errs); await ctx.close();
  }
  ok(errs.length === 0, 'no page errors ' + errs.join(' / '));
  await b.close(); srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
