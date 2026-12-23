// Events and calendar checks (v1.18). Run: node tests/events.js [old.html]
// Events must survive loading, saving, backups and sync; a broken event never blocks the rest.
// With old.html (the live version), also checks the version before this one keeps events when it saves.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const NEW = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const OLD = process.argv[2] ? fs.readFileSync(process.argv[2]) : null;
const PORT = 8812;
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
const events = () => ({ futureTop: 1, list: [
  { id: 'e1', title: 'Dinner', day: day(0), at: '23:58', mins: 90, who: 'Sam', where: 'Jewel', pr: 1, remind: 1440, futureField: { kept: true } },
  { id: 'e2', title: 'Outfield', day: day(1), days: 3, pr: 2 },
  { id: 'e3', title: 'Church', day: day(-1), at: '10:00', pr: 2 } ] });
const seed = (extra = {}) => ({ v: 1, started: true, trialStart: day(-10), savedAt: Date.now() - 1000, opens: {},
  goals: [{ id: 'g1', name: 'Read 24 books', target: 24, unit: 'books', deadline: null, createdDay: day(-30) }],
  habits: [{ id: 'h1', name: 'Walk', days: [], goalId: null, amount: 0, startDay: day(-30) }],
  tasks: [{ id: 't2', title: 'Pay bill', due: day(1), priority: 2, goalId: null, amount: 0, done: false }, { id: 't1', title: 'Call Sam', due: null, priority: 2, goalId: null, amount: 0, done: false }],
  logs: { h1: { [day(-1)]: 'done' } }, entries: [], shop: shop(), wish: wish(), pack: pack(), events: events(), ...extra });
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
const cal = async p => { await tab(p, 'tasks'); await click(p, '[data-act="tasksView"][data-id="cal"]'); };
const last = async p => (await stored(p)).events.list.at(-1);
const quick = async (p, txt) => { await p.fill('#eq', txt); await p.press('#eq', 'Enter'); await p.waitForTimeout(150); return last(p); };
(async () => {
  const b = await chromium.launch(); const errs = [];
  { // 1. Today shows today's events, a reminder that has come due, and nothing about events in the done count.
    const { ctx, p } = await phone(b, seed());
    const v = await p.innerText('#view');
    ok(/Events/.test(v) && /Dinner/.test(v) && /with Sam/.test(v) && /Jewel/.test(v) && /1 h 30 min/.test(v), 'Today lists the event with duration, place and people');
    ok(/Reminder: Dinner, today at/.test(v), 'a due reminder shows on Today');
    await click(p, '[data-act="evSeen"]'); ok(!/Reminder:/.test(await p.innerText('#view')), 'OK dismisses it');
    await p.reload(); await p.waitForTimeout(400); ok(!/Reminder:/.test(await p.innerText('#view')), 'and it stays dismissed after reopening');
    ok(/0 of 1\b/.test(await p.innerText('.hello')), 'events are not counted as things to do');
    await click(p, `[data-act="pickDay"][data-day="${day(-1)}"]`); ok(/Church/.test(await p.innerText('#view')), 'a past day shows its events');
    await click(p, '.evhead [data-act="goCal"]'); ok(await p.innerText('#heading') === 'Calendar' && /Church/.test(await p.innerText('#view')), 'Calendar button opens that day');
    errs.push(...p.errs); await ctx.close();
  }
  { // 2. No event today: one line for the next one.
    const { ctx, p } = await phone(b, seed({ events: { list: [{ id: 'x', title: 'Chalet', day: day(3), pr: 2 }, { id: 'y', title: 'Far', day: day(40), pr: 2 }] } }));
    ok(/Next: Chalet/.test(await p.innerText('.evpeek')), 'Today points to the next event');
    await click(p, '.evpeek button'); ok(await p.getAttribute(`.mcal [data-id="${day(3)}"]`, 'aria-pressed') === 'true', 'See selects its day');
    await ctx.close();
  }
  { // 3. Calendar: every day of the month once, several-day events on each day, tasks alongside, months move.
    const { ctx, p } = await phone(b, seed()); await cal(p);
    const n = new Date(), want = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    const ids = await p.$$eval('.mcal button', x => x.map(e => e.dataset.id));
    ok(ids.length === want && new Set(ids).size === want, `one square per day (${ids.length})`);
    const cols = await p.$$eval('.mcal > *', x => x.slice(7).findIndex(e => e.tagName === 'BUTTON'));
    ok(cols === (new Date(n.getFullYear(), n.getMonth(), 1).getDay() + 6) % 7, 'the 1st sits under the right weekday');
    for (const [o, w] of [[1, 'Day 1/3'], [3, 'Day 3/3']]) { await p.evaluate(m => {}, 0); const k = day(o); if (k.slice(0, 7) !== ids[0].slice(0, 7)) await click(p, '.mnav >> nth=1'); await click(p, `.mcal [data-id="${k}"]`); ok((await p.innerText('.evrow >> nth=0')).includes(w), `the 3-day event shows ${w}`); if (o === 1) ok(/Pay bill/.test(await p.innerText('#view')), 'tasks due that day are listed too'); }
    await click(p, '.mhead [data-act="calPick"]');
    const m0 = await p.innerText('.mhead .kv'); for (let i = 0; i < 14; i++) await click(p, '.mnav >> nth=1'); for (let i = 0; i < 14; i++) await click(p, '.mnav >> nth=0');
    ok(await p.innerText('.mhead .kv') === m0, '14 months ahead and back lands on the same month');
    for (const w of [375, 390]) { await p.setViewportSize({ width: w, height: 700 }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && await p.$eval('.tvseg', e => e.scrollWidth <= e.clientWidth + 1), `fits a ${w}px wide phone`); }
    errs.push(...p.errs); await ctx.close();
  }
  { // 4. Quick add understands time, duration, people, place, importance and day.
    const { ctx, p } = await phone(b, seed({ events: undefined })); await cal(p);
    const has = async (txt, o) => { await click(p, '.mhead [data-act="calPick"]').catch(() => {}); const e = await quick(p, txt); const bad = Object.entries(o).filter(([k, v]) => e[k] !== v); ok(!bad.length, `"${txt}" ${bad.length ? JSON.stringify(e) : ''}`); };
    p.setDefaultTimeout(1500);
    await has('Dinner 7pm 2h with Sam @ Jewel', { title: 'Dinner', day: day(0), at: '19:00', mins: 120, who: 'Sam', where: 'Jewel', pr: 2 });
    await has('Movie tomorrow 9.30pm at Golden Village with Sam and Joy', { title: 'Movie', day: day(1), at: '21:30', who: 'Sam and Joy', where: 'Golden Village' });
    await has('Lunch with Mum at Tampines 12pm', { title: 'Lunch', at: '12:00', who: 'Mum', where: 'Tampines' });
    await has('Book out 1830h !', { title: 'Book out', at: '18:30', pr: 1 });
    await has('Service 9-11am', { title: 'Service', at: '09:00', mins: 120 });
    await has('Brunch 11-1pm', { title: 'Brunch', at: '11:00', mins: 120 });
    await has('Party 10pm-1am', { title: 'Party', at: '22:00', mins: 180 });
    await has('Run 45 min', { title: 'Run', mins: 45, at: undefined });
    await has('Study 1h30', { title: 'Study', mins: 90 });
    await has('Chalet for 3 days', { title: 'Chalet', days: 3 });
    await has('Look at the flat', { title: 'Look at the flat', where: undefined });
    await has('Morning run', { title: 'Morning run' });
    await has('5 a side football', { title: '5 a side football', at: undefined });
    await has('Meet 25:99', { title: 'Meet 25:99', at: undefined });
    const sat = (() => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + (6 - d.getDay() + 7) % 7); return key(d); })();
    await has('Dinner sat with Sam', { title: 'Dinner', day: sat, who: 'Sam' });
    const c = (await stored(p)).events.list.length; await quick(p, 'Oops'); await click(p, '.toast button'); ok((await stored(p)).events.list.length === c, 'Undo removes a quick-added event');
    errs.push(...p.errs); await ctx.close();
  }
  { // 5. The form: every field is optional except title and day; edits, reminder step, calendar file, delete + undo.
    const { ctx, p } = await phone(b, seed()); await cal(p);
    await click(p, '#fab'); await p.fill('#ev-t', 'Only a title'); await click(p, '.sheet button[type=submit]');
    let e = await last(p); ok(JSON.stringify(Object.keys(e).sort()) === '["day","id","pr","title"]', 'a title alone is enough: ' + Object.keys(e));
    await click(p, `[data-form="event:${e.id}"]`);
    await p.fill('#ev-a', '19:30'); await p.selectOption('#ev-l', 'm120'); await p.fill('#ev-w', 'Joy, Sam'); await p.fill('#ev-p', 'Jewel; B2'); await p.fill('#ev-d', day(5));
    await click(p, '.sheet [data-act="pickPr"][data-id="1"]'); await p.selectOption('#ev-r', '60'); await click(p, '.sheet button[type=submit]');
    e = await last(p); ok(e.day === day(5) && e.at === '19:30' && e.mins === 120 && e.who === 'Joy, Sam' && e.where === 'Jewel; B2' && e.pr === 1 && e.remind === 60, 'all fields save');
    const ics = decodeURIComponent((await p.getAttribute('#ev-ics', 'href')).split(',').slice(1).join(',')), ymd = day(5).replace(/-/g, '');
    ok(ics.includes(`DTSTART:${ymd}T193000\r\n`) && ics.includes(`DTEND:${ymd}T213000\r\n`) && ics.includes('TRIGGER:-PT60M') && ics.includes('LOCATION:Jewel\\; B2') && ics.endsWith('END:VCALENDAR\r\n'), 'calendar file has the time, end, alert and escaped place');
    const g = new URL(await p.getAttribute('#ev-gcal', 'href')); ok(g.searchParams.get('dates') === `${ymd}T193000/${ymd}T213000` && g.searchParams.get('text') === 'Only a title', 'Google Calendar link has the time');
    await click(p, '.sheet [data-act="closeForm"].btn');
    await click(p, `#view [data-form="event:${e.id}"]`); await p.selectOption('#ev-l', 'd3'); await p.fill('#ev-a', ''); await p.selectOption('#ev-r', '1440'); await click(p, '.sheet button[type=submit]');
    const ics2 = decodeURIComponent((await p.getAttribute('#ev-ics', 'href')).split(',').slice(1).join(','));
    ok(ics2.includes(`DTSTART;VALUE=DATE:${ymd}`) && ics2.includes(`DTEND;VALUE=DATE:${day(8).replace(/-/g, '')}`) && ics2.includes('TRIGGER:-PT900M'), '3 days all day ends the day after, alert 9 am the day before');
    e = await last(p); ok(e.days === 3 && !('mins' in e) && !('at' in e), 'clearing the time and switching to days cleans up');
    await click(p, '.sheet [data-act="closeForm"].btn'); await click(p, `#view [data-form="event:${e.id}"]`); await p.fill('#ev-t', 'Renamed'); await click(p, '.sheet [name="tocal"]'); ok((await last(p)).title === 'Renamed' && (await p.getAttribute('#ev-ics', 'href')).includes('Renamed'), 'Save and add to phone calendar keeps unsaved edits'); await click(p, '.sheet [data-act="closeForm"].btn');
    await click(p, `#view [data-form="event:${e.id}"]`); await click(p, '[data-act="evDel"]');
    ok(!(await stored(p)).events.list.some(x => x.id === e.id), 'delete removes it'); await click(p, '.toast button'); ok((await stored(p)).events.list.some(x => x.id === e.id), 'undo brings it back');
    await tab(p, 'today'); await click(p, '#fab'); await p.fill('#qa2', 'Gym 6pm 1h'); await click(p, '.moreadd [data-form="event"]');
    ok(await p.inputValue('#ev-t') === 'Gym' && await p.inputValue('#ev-a') === '18:00' && await p.inputValue('#ev-l') === 'm60', 'text typed in Add carries into New event');
    errs.push(...p.errs); await ctx.close();
  }
  { // 6. Safety: text is shown as text, bad events are dropped, everything else survives, newer fields kept.
    const bad = { list: [null, 3, { title: 'No day' }, { title: 'Bad day', day: '2026-02-31' }, { id: 'ok', title: '<img src=x onerror=window.X=1>', day: day(0), at: '99:99', mins: -4, who: 7, pr: 9, remind: 'x' }, { id: 'ok', title: 'Twin', day: day(0) }] };
    const { ctx, p } = await phone(b, seed({ events: bad })); await cal(p);
    ok(await p.evaluate(() => !window.X) && /<img/.test(await p.innerText('#view')), 'markup in a title is shown, not run');
    await quick(p, 'Save now'); const s = await stored(p);
    ok(s.events.list.length === 3 && new Set(s.events.list.map(x => x.id)).size === 3 && JSON.stringify(Object.keys(s.events.list[0]).sort()) === '["day","id","pr","title"]', 'bad events and fields are dropped, twins get their own id');
    ok(s.tasks.length === 2 && s.habits.length === 1 && s.wish.items.length === 4 && s.pack.lists.length === 3, 'the rest of the data is untouched');
    await ctx.close();
    for (const ev of ['x', [], 5]) { const { ctx, p } = await phone(b, seed({ events: ev })); ok((await p.innerText('#heading')).startsWith('Good') || /Hello/.test(await p.innerText('#heading')), `events = ${JSON.stringify(ev)} still opens`); await ctx.close(); }
  }
  { // 7. Export and restore, daily backup, sync, and an events-only phone counts as having data.
    const { ctx, p } = await phone(b, seed(), { gh: true }); await cal(p); await quick(p, 'Synced thing 8pm'); await p.waitForTimeout(2200);
    const g = JSON.parse(GH.file); ok(g.events.list.length === 4 && g.events.futureTop === 1 && g.events.list[0].futureField.kept, 'sync uploads events and keeps newer fields');
    ok((await backups(p)).length >= 1, 'a daily backup exists');
    await ctx.close();
    const two = await phone(b, { ...seed(), events: { list: [] }, opens: { [day(0)]: true }, savedAt: 5 }, { gh: true }); await two.p.waitForTimeout(500);
    ok((await stored(two.p)).events.list.length === 4, 'an older phone downloads them'); await two.ctx.close(); GH.file = null;
    const only = { v: 1, goals: [], habits: [], tasks: [], logs: {}, entries: [], savedAt: 1, events: { list: [{ id: 'z', title: 'Solo', day: day(0), pr: 2 }] } };
    const o = await phone(b, only); ok(/Solo/.test(await o.p.innerText('#view')), 'events alone count as data, no welcome screen'); await o.ctx.close();
  }
  if (OLD) { // 8. The live version before this one keeps events when it saves; this one opens old data unchanged.
    const { ctx, p } = await phone(b, seed(), { page: 'old.html' });
    await p.fill('#qa', 'From old'); await p.press('#qa', 'Enter'); await p.waitForTimeout(200);
    const s = await stored(p); ok(s.tasks.length === 3 && JSON.stringify(s.events) === JSON.stringify(events()), 'the previous version keeps events as they are');
    await p.goto(`http://localhost:${PORT}/new.html`); await p.waitForTimeout(400); ok(/Dinner/.test(await p.innerText('#view')), 'and they are back in this version'); await ctx.close();
    const d = seed(); delete d.events; const n = await phone(b, d); await n.p.fill('#qa', 'x1'); await n.p.press('#qa', 'Enter'); await n.p.waitForTimeout(200); const a = await stored(n.p);
    ok(!('events' in a) && JSON.stringify(a.pack) === JSON.stringify(d.pack), 'without events nothing extra is written'); await n.ctx.close();
  }
  { // 9. Calendar settings (v1.19): layout, week start, tasks shown, default reminder; kept on this phone, never in the data.
    const { ctx, p } = await phone(b, seed()); const set = async (n, v) => { await tab(p, 'more'); await click(p, `[data-act="calSet"][data-name="${n}"][data-id="${v}"]`); };
    await cal(p); await click(p, '[data-act="goCalSet"]'); ok(await p.isVisible('#calset') && await p.getAttribute('[data-name="lay"][data-id="month"]', 'aria-checked') === 'true', 'Calendar settings opens from the calendar; Month is the default');
    await set('sun', '1'); await cal(p); const n = new Date();
    ok((await p.innerText('.mcal .h >> nth=0')) === 'Su' && await p.$$eval('.mcal > *', x => x.slice(7).findIndex(e => e.tagName === 'BUTTON')) === new Date(n.getFullYear(), n.getMonth(), 1).getDay(), 'Sunday start moves the headings and the 1st together');
    await set('noTasks', '1'); await cal(p); await click(p, `.mcal [data-id="${day(0)}"]`); await p.fill('#eq', 'Peek tomorrow'); await p.press('#eq', 'Enter'); await p.waitForTimeout(150);
    ok(!/Pay bill/.test(await p.innerText('#view')) && !(await p.$('.cm .tk')), 'Events only hides tasks');
    await set('noTasks', ''); await set('lay', 'week'); await cal(p);
    ok(await p.$$eval('.wday', x => x.length) === 7 && await p.getAttribute('.wdate >> nth=0', 'data-id') === (() => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() - d.getDay()); return key(d); })(), 'Week plan shows 7 days from Sunday');
    await click(p, '.mnav >> nth=1'); ok(/Back to this week/.test(await p.innerText('#view')), 'next week offers a way back'); await click(p, '.mcard >> text=Back to this week');
    await tab(p, 'more'); await p.selectOption('#cs-remind', '30'); await cal(p); const k6 = await p.getAttribute('.wdate >> nth=6', 'data-id'); await click(p, '.wdate >> nth=6');
    ok(await p.inputValue('#ev-d') === k6 && await p.inputValue('#ev-r') === '30', 'tapping a date adds there, with your usual reminder'); await click(p, '.sheet [data-act="closeForm"].btn');
    await set('lay', 'today'); await tab(p, 'tasks'); ok(!(await p.$('[data-act="tasksView"][data-id="cal"]')) && await p.innerText('#heading') === 'Tasks', 'On Today hides the Calendar tab and lands on To do');
    await tab(p, 'today'); ok(await p.$$eval('.mcal button', x => x.length) === 7 && !(await p.$('.strip')), 'Today shows a week in place of the day strip');
    await click(p, '[data-act="calOpen"]'); ok(await p.$$eval('.mcal button', x => x.length) >= 28, 'and it opens into the month'); await click(p, '[data-act="calOpen"]');
    await p.click('.mnav >> nth=1'); await p.waitForTimeout(150); const e = await quick(p, 'Later thing 5pm'); ok(e.day === day(7) && e.remind === 30, 'a future day opens for adding events');
    await click(p, '.mhead [data-act="calPick"]:has-text("Today")');
    await click(p, '.mnav >> nth=0'); await click(p, '.mhead [data-act="calPick"]:has-text("Today")');
    if (!(await p.$(`.mcal [data-id="${day(-1)}"]`))) await click(p, '.mnav >> nth=0');
    await click(p, `.mcal [data-id="${day(-1)}"]`); ok(/Logging habits for/.test(await p.innerText('#view')) && /Church/.test(await p.innerText('#view')), 'yesterday still opens for logging habits');
    await click(p, '[data-act="pickDay"]'); ok(!/Logging habits for/.test(await p.innerText('#view')), 'Back to today works');
    await p.reload(); await p.waitForTimeout(400); ok(!!(await p.$('.mcal')), 'settings stay after reopening');
    const s = await stored(p); ok(!('cal' in s) && s.events.list[0].remind === 1440, 'settings are not in your data and old events are unchanged');
    await p.evaluate(() => { const u = JSON.parse(localStorage.getItem('ascend-ui-v1')); u.cal = { lay: 'zzz', remind: 'x' }; localStorage.setItem('ascend-ui-v1', JSON.stringify(u)); }); await p.reload(); await p.waitForTimeout(400); ok(!!(await p.$('.strip')), 'a bad setting falls back to Month');
    errs.push(...p.errs); await ctx.close();
  }
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
