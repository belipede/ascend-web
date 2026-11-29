// Shopping list -> Stock: everything bought lands in Stock, one-tap − / +, quick add, Stock tab first.

// Run: node tests/shop-links.js   (Playwright + Chromium, simulated iPhone, fixed clock in Singapore time)
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const NEW = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const PORT = 8797, U = `http://localhost:${PORT}/new.html`;
const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/new.html') { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html' }); r.end(NEW); }).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const LS = 'ascend-proto-v1';
const N = d => `2026-11-${String(d).padStart(2, '0')}`;
const it = (id, name, cat, price, extra = {}) => ({ id, name, cat, price, ...extra });
const seed = () => ({ v: 1, started: true, trialStart: N(1), savedAt: 1, opens: {},
  goals: [], habits: [{ id: 'h1', name: 'Stretch', days: [], goalId: null, amount: 0, startDay: N(1) }],
  tasks: [{ id: 't1', title: 'Call mum', due: N(20), priority: 2, goalId: null, amount: 0, done: false }], logs: {}, entries: [],
  shop: { shopDay: 6, budget: { week: 7000 }, cart: {}, items: [
    it('milk', 'Fresh milk 1L', 'dairy', 315, { rate: 2, keeps: 7, stock: 1, stockOn: N(18), boughtOn: N(14) }),
    it('yog', 'Greek yoghurt', 'dairy', 520, { rate: 1, keeps: 10, stock: 1, stockOn: N(19), boughtOn: N(14) }),
    it('eggs', 'Eggs (10)', 'dairy', 340, { rate: 0.5, keeps: 28, stock: 1, stockOn: N(14) }),
    it('ban', 'Bananas', 'fruitveg', 250, { rate: 2, keeps: 5, stock: 0, stockOn: N(19) }),
    it('spin', 'Baby spinach', 'fruitveg', 195, { rate: 2, keeps: 4, stock: 0.5, stockOn: N(17) }),
    it('chk', 'Frozen chicken thigh', 'meat', 790, { rate: 1.5, keeps: 60, stock: 0.5, stockOn: N(16) }),
    it('rice', 'Jasmine rice 5kg', 'pantry', 1290, { staple: true, low: true }),
    it('tp', 'Toothpaste', 'care', 450, { staple: true }),
    it('card', 'Birthday card', 'other', 400, { want: 1 }),
  ], trips: [
    { id: 'a', day: N(14), where: 'FairPrice', lines: [{ name: 'Milk', cat: 'dairy', qty: 2, cents: 630 }, { name: 'Chicken', cat: 'meat', qty: 2, cents: 1580 }] },
    { id: 'b', day: N(17), lines: [{ name: 'Snacks', cat: 'snacks', qty: 1, cents: 560 }] },
    { id: 'c', day: '2026-10-31', lines: [{ name: 'Rice', cat: 'pantry', qty: 1, cents: 1290 }] },
  ] } });
const stored = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), LS);
const item = async (p, id) => (await stored(p)).shop.items.find(i => i.id === id);
async function phone(b, when, data = seed(), tz = 'Asia/Singapore') {
  const ctx = await b.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block', timezoneId: tz });
  await ctx.route(/fonts\./, r => r.abort());
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.clock.setFixedTime(new Date(when));
  await p.goto(U);
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); localStorage.setItem('ascend-ui-v1', JSON.stringify({ swiped: true, checkSeen: 'x' })); }, [LS, JSON.stringify(data)]);
  await p.reload(); await p.waitForTimeout(400);
  return { ctx, p };
}
const click = async (p, sel) => { await p.click(sel); await p.waitForTimeout(200); };
const view = p => p.innerText('#view');
const FRI = '2026-11-20T18:30:00+08:00';
const SHOTS = process.env.SHOTS;   // folder for proposal screenshots (optional)
const shot = async (p, name, full) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: !!full }); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const S0 = '2026-11-21T11:00:00+08:00';   // Saturday, shop day
  // 1. Stock comes first; mid-shop it opens on the List.
  {
    const { ctx, p } = await phone(b, S0);
    await click(p, 'nav.tabs button[data-tab="tasks"]'); await click(p, '[data-act="tasksView"][data-id="shop"]');
    const segs = await p.$$eval('[data-act="shopView"]', a => a.map(x => x.dataset.id));
    ok(segs.join() === 'stock,list,wish', 'tabs read Stock, List, Wishlist: ' + segs.join());
    ok(await p.getAttribute('[data-act="shopView"][data-id="stock"]', 'aria-pressed') === 'true', 'Shopping opens on Stock');
    await shot(p, '1-stock-first', true);
    await p.evaluate(k => { const s = JSON.parse(localStorage.getItem(k)); s.shop.cart = { card: true }; localStorage.setItem(k, JSON.stringify(s)); }, LS);
    await p.reload(); await p.waitForTimeout(400);
    await click(p, 'nav.tabs button[data-tab="tasks"]');
    ok(await p.getAttribute('[data-act="shopView"][data-id="list"]', 'aria-pressed') === 'true', 'with things in the cart it opens on the List');
    errs.push(...p.errs); await ctx.close();
  }
  // 2. Log a shop: every bought item lands in Stock, not just tracked ones.
  {
    const { ctx, p } = await phone(b, S0);
    await click(p, '[data-act="goShop"]');
    await p.fill('#sq', 'batteries $6 x2'); await p.press('#sq', 'Enter'); await p.waitForTimeout(300);
    for (const id of ['card', 'rice', 'milk']) await click(p, `[data-act="shopTick"][data-id="${id}"]`);
    const bat = (await stored(p)).shop.items.find(i => i.name === 'batteries');
    await click(p, `[data-act="shopTick"][data-id="${bat.id}"]`);
    await click(p, '[data-act="openForm"][data-form="trip"]');
    await shot(p, '2-finish-shop');
    await click(p, '.sheet button[type="submit"]');
    let s = await stored(p); const get = id => s.shop.items.find(i => i.id === id);
    ok(get('card').stock === 1 && get('card').stockOn === N(21), 'a "just this once" item goes into Stock with its count');
    ok(get(bat.id).stock === 2, 'quick-added batteries ×2 go in as 2');
    ok(get('rice').stock === 1 && !get('rice').low, 'a staple bought gets a count and is no longer Low');
    ok(get('milk').stock > 1 && get('milk').rate === 2, 'tracked milk still tops up its estimate');
    const tr = s.shop.trips[s.shop.trips.length - 1];
    ok(tr.lines.every(l => l.added > 0), 'every line remembers what it added, so deleting the shop can take it back');
    await click(p, '[data-act="shopView"][data-id="stock"]');
    const v = await view(p);
    ok(/At home\s*3/i.test(v) && /Birthday card/.test(v) && /batteries/.test(v) && /Jasmine rice/.test(v), 'Stock shows them under At home');
    await p.evaluate(() => document.querySelector('.toast')?.remove()); await shot(p, '3-stock-after-shop', true);
    // Delete the shop: counts come back out.
    await click(p, '[data-act="shopView"][data-id="list"]'); await click(p, '[data-act="shopView"][data-id="spend"]');
    await click(p, `[data-act="askDelTrip"][data-id="${tr.id}"]`);
    ok(/batteries/.test(await p.innerText('[role="alertdialog"]')), 'delete warning names the untracked items too');
    await p.click('[role="alertdialog"] button:has-text("Delete shop")'); await p.waitForTimeout(300);
    s = await stored(p);
    ok(get('card').stock === 0 && get(bat.id).stock === 0, 'deleting the shop takes the counts back out');
    errs.push(...p.errs); await ctx.close();
  }
  // 3. One-tap − / +, hitting 0 puts a staple on the list, Undo.
  {
    const d = seed();
    d.shop.items.push(it('soap', 'Dish soap', 'home', 350, { staple: true, stock: 1, stockOn: N(10), boughtOn: N(10) }));
    d.shop.items.push(it('cola', 'Coke zero', 'drinks', 120, { stock: 2, stockOn: N(10) }));
    const { ctx, p } = await phone(b, S0, d);
    await click(p, '[data-act="goShop"]'); await click(p, '[data-act="shopView"][data-id="stock"]');
    await click(p, '[data-act="stockStep"][data-id="cola"][data-v="-1"]');
    ok((await item(p, 'cola')).stock === 1, 'minus: 2 → 1');
    await click(p, '[data-act="stockStep"][data-id="cola"][data-v="1"]');
    await click(p, '[data-act="stockStep"][data-id="cola"][data-v="1"]');
    ok((await item(p, 'cola')).stock === 3, 'plus twice: 1 → 3');
    await click(p, '[data-act="stockStep"][data-id="soap"][data-v="-1"]');
    const so = await item(p, 'soap');
    ok(so.stock === 0 && so.low === true, 'staple at 0 is marked Low');
    ok(/Dish soap: none left\. On the list/.test(await p.innerText('.toast')), 'toast says it went on the list');
    await shot(p, '4-stock-step');
    await click(p, '[data-act="shopView"][data-id="list"]');
    ok(/Dish soap/.test(await view(p)), 'Dish soap is on the shopping list');
    await click(p, '[data-act="shopView"][data-id="stock"]');
    ok(await p.isDisabled('[data-act="stockStep"][data-id="soap"][data-v="-1"]'), 'minus is disabled at 0');
    await click(p, '[data-act="stockStep"][data-id="soap"][data-v="1"]');
    ok((await item(p, 'soap')).stock === 1 && !(await item(p, 'soap')).low, 'plus from 0 takes it off Low');
    // Tracked item: − then Undo restores exactly.
    const before = await item(p, 'eggs');
    await click(p, '[data-act="stockStep"][data-id="eggs"][data-v="-1"]');
    ok((await item(p, 'eggs')).stock === 0, 'tracked eggs minus to 0');
    await p.click('.toast button'); await p.waitForTimeout(200);
    ok(JSON.stringify(await item(p, 'eggs')) === JSON.stringify(before), 'Undo puts eggs back exactly');
    errs.push(...p.errs); await ctx.close();
  }
  // 4. Quick add in Stock, the count sheet covers counted items, item sheet edits the count.
  {
    const { ctx, p } = await phone(b, S0);
    await click(p, '[data-act="goShop"]'); await click(p, '[data-act="shopView"][data-id="stock"]');
    await p.fill('#stq', 'Kitchen roll x4'); await p.press('#stq', 'Enter'); await p.waitForTimeout(300);
    let kr = (await stored(p)).shop.items.find(i => i.name === 'Kitchen roll');
    ok(kr && kr.stock === 4 && kr.stockOn === N(21) && !kr.want, 'quick add puts 4 at home, not on the list');
    await p.fill('#stq', 'kitchen roll x2'); await p.press('#stq', 'Enter'); await p.waitForTimeout(300);
    ok((await item(p, kr.id)).stock === 6 && (await stored(p)).shop.items.filter(i => /kitchen roll/i.test(i.name)).length === 1, 'same name adds to it: 6, no duplicate');
    await p.fill('#stq', 'eggs (10) x1'); await p.press('#stq', 'Enter'); await p.waitForTimeout(300);
    ok((await item(p, 'eggs')).stock === 1.5 && (await item(p, 'eggs')).rate === 0.5, 'quick add on a tracked item tops up its estimate');
    await click(p, '[data-act="openForm"][data-form="count"]');
    ok(await p.$(`[name="n-${kr.id}"]`) !== null, 'Count what\'s left includes counted items');
    await p.fill(`[name="n-${kr.id}"]`, '3'); await click(p, '.sheet button[type="submit"]');
    ok((await item(p, kr.id)).stock === 3, 'count sets it to 3');
    await click(p, `[data-form="item:${kr.id}"]`);
    ok(await p.inputValue('#it-s') === '3', 'item sheet shows You have now: 3');
    await p.fill('#it-s', ''); await click(p, '.sheet button[type="submit"]');
    kr = await item(p, kr.id);
    ok(kr.stock === undefined && kr.stockOn === undefined, 'emptying it stops counting');
    await click(p, '[data-form="item:yog"]');
    await click(p, '[data-act="pickIn"][data-name="kind"][data-id="staple"]');
    await click(p, '.sheet button[type="submit"]');
    const m = await item(p, 'yog');
    ok(m.staple && !m.rate && m.stock === 0.5, 'switching tracked yoghurt to staple keeps what you have as a count: ' + m.stock);
    errs.push(...p.errs); await ctx.close();
  }
  // 5. Old data (no counts) still shows the old Cupboard staples OK / Low.
  {
    const { ctx, p } = await phone(b, S0);
    await click(p, '[data-act="goShop"]'); await click(p, '[data-act="shopView"][data-id="stock"]');
    const v = await view(p); if (process.env.DBG) console.log(v);
    ok(/Cupboard staples\s*2/i.test(v) && !/At home\s*\d/i.test(v) && await p.$('[data-act="shopLow"][data-id="tp"]') !== null, 'uncounted staples keep OK / Low, no empty At home section');
    errs.push(...p.errs); await ctx.close();
  }
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
