// Design rules from Ben's restyle brief (v1.15.0), checked on every screen in light and dark mode:
// 3 text sizes (13 / 17 / 28), 2 weights, no gradients, no app-added emojis, one 12px radius on cards,
// inputs and buttons, spacing on a 4pt grid, blur only on the tab bar, at most one filled button.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const PORT = 8811;
const srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(HTML); }).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const pad = n => String(n).padStart(2, '0'); const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = o => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + o); return key(d); };
const seed = { v: 1, started: true, trialStart: day(-10), savedAt: Date.now(), opens: {},
  goals: [{ id: 'g1', name: 'Read 24 books', target: 24, unit: 'books', deadline: day(60), createdDay: day(-30), color: 'violet' }],
  habits: [{ id: 'h1', name: 'Walk', days: [], goalId: 'g1', amount: 0.1, startDay: day(-30) }, { id: 'h2', name: 'Gym', days: [], times: 3, every: 7, anchor: day(-2), goalId: null, amount: 0, startDay: day(-20) }],
  logs: { h1: { [day(-1)]: 'done', [day(-2)]: 'done' } }, entries: [{ id: 'e1', goalId: 'g1', day: day(-3), amount: 5, note: '' }],
  tasks: [{ id: 't1', title: 'Pay phone bill', due: day(0), priority: 1, goalId: null, amount: 0, done: false }, { id: 't2', title: 'Return books', due: day(-1), priority: 2, goalId: null, amount: 0, done: false }],
  shop: { items: [{ id: 's1', name: 'Fresh milk 1L', cat: 'dairy', price: 315, rate: 2, keeps: 7, stock: 1, stockOn: day(-2), boughtOn: day(-6), want: 1 }], trips: [], cart: {}, budget: { week: 7000 }, shopDay: 6 },
  wish: { items: [{ id: 'w1', name: 'Running shoes', price: 16000, urg: 1, added: day(-3) }, { id: 'w2', name: 'Kindle', price: 23900, urg: 2, added: day(-5) }] },
  cravings: { list: [{ id: 'c1', name: 'Bubble tea', cat: 'drink', day: day(0), at: '15:00', level: 2 }] },
  pack: { lists: [{ id: 'p1', title: 'Bangkok trip', from: day(5), to: day(8), note: 'Flight 7.40am', items: [{ id: 'i1', name: 'T-shirts', qty: 4 }, { id: 'i2', name: 'Passport', qty: 1, done: true }] }] },
  events: { list: [{ id: 'e1', title: 'Dinner', day: day(0), at: '19:00', mins: 120, who: 'Sam', where: 'Jewel', pr: 1 }, { id: 'e2', title: 'Chalet', day: day(1), days: 3, pr: 2 }] } };

function audit() {
  const px = v => parseFloat(v) || 0, out = { sizes: new Set(), weights: new Set(), grads: [], radii: [], grid: [], blur: [], filled: 0, big: 0, emoji: [] };
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const name = el => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').join('.') : '');
  for (const el of document.querySelectorAll('body *')) {
    if (!shown(el) || ['SCRIPT', 'STYLE', 'svg', 'path', 'circle', 'rect', 'polyline', 'line'].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (hasText) { out.sizes.add(cs.fontSize); out.weights.add(cs.fontWeight); if (px(cs.fontSize) === 28) out.big++; }
    if (/gradient/.test(cs.backgroundImage)) out.grads.push(name(el));
    if ((cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none')) out.blur.push(name(el));
    if (el.matches('.btn, input:not([type=file]):not([type=date]), select, .card, .list, .keystat, .peek, .note, .sheet .card') && cs.borderTopLeftRadius !== '12px' && !el.closest('.sheet .card')) out.radii.push(name(el) + ' ' + cs.borderTopLeftRadius);
    for (const p of ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'rowGap', 'columnGap']) {
      const v = px(cs[p]); if (v && Math.abs(v) % 4 && !/auto/.test(cs[p]) && !el.closest('#sheet .grab')) out.grid.push(name(el) + ' ' + p + ' ' + cs[p]);
    }
    if (el.matches('button, .btn') && cs.backgroundColor === accent && !el.closest('.sheet') && !el.matches('.check, .cal button, .strip button, .days button, .pills *, .srow .acts button')) out.filled++;
  }
  // accent colour as rgb
  return { ...out, sizes: [...out.sizes], weights: [...out.weights], text: document.body.innerText };
}
(async () => {
  const b = await chromium.launch();
  for (const dark of [false, true]) {
    const ctx = await b.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block', colorScheme: dark ? 'dark' : 'light' });
    const p = await ctx.newPage();
    await p.goto(`http://localhost:${PORT}/`);
    await p.evaluate(d => { localStorage.clear(); localStorage.setItem('ascend-proto-v1', JSON.stringify(d)); }, seed);
    await p.reload(); await p.waitForTimeout(400);
    const accentRgb = await p.evaluate(() => { const d = document.createElement('i'); d.style.color = 'var(--accent)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; });
    const screens = [['today', null], ['goals', null], ['habits', null], ['tasks', 'todo'], ['tasks', 'cal'], ['tasks', 'shop:stock'], ['tasks', 'shop:list'], ['tasks', 'shop:wish'], ['tasks', 'crave'], ['tasks', 'pack'], ['more', null], ['tasks', 'cal', 'week'], ['today', null, 'today']];
    for (const [tab, sub, lay] of screens) {
      if (lay) { await p.click('nav.tabs button[data-tab="more"]'); await p.click(`[data-name="lay"][data-id="${lay}"]`); }
      await p.click(`nav.tabs button[data-tab="${tab}"]`); await p.waitForTimeout(200);
      if (sub) { const [tv, sv] = sub.split(':'); await p.click(`[data-act="tasksView"][data-id="${tv}"]`); await p.waitForTimeout(200); if (sv) { await p.click(`[data-act="shopView"][data-id="${sv}"]`); await p.waitForTimeout(200); } }
      const a = await p.evaluate(audit);
      const filled = await p.evaluate(acc => { let n = 0; for (const el of document.querySelectorAll('#view button, #view .btn, .fab, .cartbar .btn')) { const r = el.getBoundingClientRect(); if (!r.width || el.closest('[hidden]')) continue; if (el.matches('.check, .cal button, .mcal button, .strip button, .days button, .pills *, .srow .acts button, .nbbox, .seg button, .ptabs button')) continue; if (getComputedStyle(el).backgroundColor === acc) n++; } return n; }, accentRgb);
      const label = `${dark ? 'dark' : 'light'} ${tab}${sub ? ' ' + sub : ''}${lay ? ' ' + lay : ''}`;
      ok(a.sizes.every(s => ['13px', '17px', '28px'].includes(s)), `${label}: text sizes only 13/17/28 (${a.sizes.join(', ')})`);
      ok(a.weights.every(w => ['400', '600'].includes(w)), `${label}: weights only regular/semibold (${a.weights.join(', ')})`);
      ok(!a.grads.length, `${label}: no gradients ${a.grads.slice(0, 3).join(' ')}`);
      ok(a.blur.every(n => n.startsWith('nav')), `${label}: blur only on the tab bar ${a.blur.join(' ')}`);
      ok(!a.radii.length, `${label}: cards, inputs and buttons use 12px corners ${a.radii.slice(0, 3).join(' | ')}`);
      ok(!a.grid.length, `${label}: spacing on the 4pt grid ${a.grid.slice(0, 3).join(' | ')}`);
      ok(filled <= 1, `${label}: at most one filled button (${filled})`);
      ok(tab === 'more' || a.big >= 2, `${label}: has a key number at 28 besides the title`);
      ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(a.text), `${label}: no emojis`);
    }
    await ctx.close();
  }
  await b.close(); srv.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
