// A goal archives itself when it reaches its target, and comes back if that is undone.
// Run: node tests/goal-archive.js [old.html]   (old.html = previous live index.html, for the old/new data checks)
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const NEW = fs.readFileSync(path.join(__dirname, '..', 'index.html'));
const OLD = process.argv[2] ? fs.readFileSync(process.argv[2]) : null;
const PORT = 8797, U = `http://localhost:${PORT}/`;
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], body = u === '/new.html' ? NEW : u === '/old.html' ? OLD : null; if (!body) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html' }); r.end(body); }).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const LS = 'ascend-proto-v1';
const pad = n => String(n).padStart(2, '0');
const day = off => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + off); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const goal = (id, name, target, more = {}) => ({ id, name, target, unit: 'books', deadline: null, createdDay: day(-10), ...more });
const seed = () => ({ v: 1, started: true, savedAt: Date.now() - 1000, opens: {}, trialStart: day(-3),
  goals: [goal('gt', 'By task', 3), goal('gh', 'By habit', 2), goal('gl', 'By log', 10), goal('ge', 'By edit', 20),
    goal('gx', 'Already past', 5), goal('gm', 'Archived by hand', 5, { archived: true }), goal('gr', 'Nearly', 1000)],
  habits: [{ id: 'h1', name: 'Read', days: [], goalId: 'gh', amount: 1, startDay: day(-5) }],
  tasks: [{ id: 't1', title: 'Last book', due: day(0), priority: 2, goalId: 'gt', amount: 1, done: false },
    { id: 't2', title: 'Tiny bit', due: day(0), priority: 2, goalId: 'gr', amount: 1, done: false },
    { id: 't3', title: 'Unrelated', due: day(0), priority: 2, goalId: null, amount: 0, done: false }],
  logs: { h1: { [day(-1)]: 'done' } },
  entries: [['gt', 2], ['gl', 6], ['ge', 8], ['gx', 6], ['gm', 1], ['gr', 997]].map(([g, amount], i) => ({ id: 'e' + i, goalId: g, day: day(-2), amount, note: '' })) });
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block' });
  await ctx.route(/fonts\./, r => r.abort());
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  const load = async (file, data) => { await p.goto(U + file); await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [LS, JSON.stringify(data)]); await p.reload(); await p.waitForTimeout(300); };
  const stored = () => p.evaluate(k => JSON.parse(localStorage.getItem(k)), LS);
  const g = async id => (await stored()).goals.find(x => x.id === id);
  const tab = async t => { await p.click(`nav.tabs button[data-tab="${t}"]`); await p.waitForTimeout(150); };
  // Ticked tasks sit in the folded Done list, so open it when needed.
  const act = async (a, id) => { if (a === 'toggleTask' && !await p.isVisible(`[data-act="${a}"][data-id="${id}"]`) && await p.isVisible('[data-act="toggleDone"][aria-expanded="false"]')) await p.click('[data-act="toggleDone"]'); await p.click(`[data-act="${a}"][data-id="${id}"]:visible`); await p.waitForTimeout(150); };
  const undo = async () => { await p.click('.toast button'); await p.waitForTimeout(150); };
  const toast = () => p.innerText('.toast');
  const log = async (id, n) => { await tab('goals'); if (!await p.isVisible(`[data-act="logGoal"][data-id="${id}"]`)) await act('toggleGoal', id); await act('logGoal', id); await p.fill('#lg-amt', String(n)); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(200); };
  const setTarget = async (id, n) => { await tab('goals'); if (!await p.isVisible(`[data-act="editGoal"][data-id="${id}"]`)) await act('toggleGoal', id); await act('editGoal', id); await p.fill('.sheet [name="target"]', String(n)); await p.click('.sheet button[type=submit]'); await p.waitForTimeout(200); };
  await load('new.html', seed());

  // Nothing moves on opening, or on saving something unrelated
  await act('toggleTask', 't3');
  ok(!(await g('gx')).archived && !(await g('gx')).doneOn, 'a goal already past its target before the update stays active');

  // Task
  await act('toggleTask', 't1');
  let x = await g('gt');
  ok(x.archived === true && x.doneOn === day(0), 'finishing by task archives the goal with today\'s date');
  ok(/target reached\. Moved to Archived/.test(await toast()), 'message says it moved: ' + await toast());
  ok(!await p.isVisible('.gcard[data-id="gt"]'), 'finished goal leaves Today');
  await undo(); x = await g('gt');
  ok(!x.archived && !x.doneOn && !(await stored()).tasks.find(t => t.id === 't1').done, 'Undo unticks the task and brings the goal back');
  await act('toggleTask', 't1'); await p.reload(); await p.waitForTimeout(300);
  ok((await g('gt')).archived, 'still archived after reopening');
  await act('toggleTask', 't1');
  ok(!(await g('gt')).archived, 'unticking later brings the goal back');
  await undo();
  ok((await g('gt')).archived, 'undoing the untick archives it again');

  // Habit
  await act('toggleHabit', 'h1');
  ok((await g('gh')).archived && (await g('gh')).doneOn === day(0), 'finishing by habit archives the goal');
  ok((await stored()).habits[0].goalId === 'gh' && !(await stored()).habits[0].archived, 'its habit stays active and linked');
  await undo(); ok(!(await g('gh')).archived, 'habit Undo brings the goal back');

  // 99.8% rounds to 100% but is not finished
  await act('toggleTask', 't2');
  ok(!(await g('gr')).archived && !/target reached/.test(await toast()), '998 of 1000 is not treated as finished: ' + await toast());

  // Logged progress
  await log('gl', 3); ok(!(await g('gl')).archived, 'below target: stays active');
  await log('gl', 1); ok((await g('gl')).archived && (await stored()).entries.filter(e => e.goalId === 'gl').length === 3, 'logging up to the target archives the goal and keeps its entries');
  await undo(); ok(!(await g('gl')).archived && (await stored()).entries.filter(e => e.goalId === 'gl').length === 2, 'log Undo removes only that entry and brings the goal back');
  await log('gl', 1);

  // Lowering or raising the target
  await setTarget('ge', 8); ok((await g('ge')).archived, 'lowering the target to the current progress archives the goal');

  // Goals tab, then unarchiving by hand
  await tab('goals'); await p.click('[data-act="toggleArchived"]'); await p.waitForTimeout(150);
  ok(/Finished /.test(await p.innerText('[data-act="toggleGoal"][data-id="gl"]')), 'archived goal shows its finish date');
  await setTarget('ge', 9); ok(!(await g('ge')).archived && !(await g('ge')).doneOn, 'raising the target brings a finished goal back');
  if (!await p.isVisible('[data-act="archiveGoal"][data-id="gl"]')) await act('toggleGoal', 'gl');
  await act('archiveGoal', 'gl');
  await tab('today'); await act('toggleTask', 't3');
  ok(!(await g('gl')).archived && !(await g('gl')).doneOn, 'unarchiving by hand sticks');
  ok((await g('gm')).archived && !(await g('gm')).doneOn, 'a goal archived by hand below its target is left alone');

  // Data: a bad date is dropped, and the previous version can read and keep the new field
  const bad = seed(); bad.goals[5].doneOn = 'nope'; await load('new.html', bad); await act('toggleTask', 't3');
  ok((await g('gm')).archived && !('doneOn' in await g('gm')) && (await stored()).goals.length === 7, 'an unreadable finish date is dropped, nothing else is lost');
  if (OLD) {
    await load('old.html', seed()); await act('toggleTask', 't3'); const o = await stored();
    await p.goto(U + 'new.html'); await p.waitForTimeout(300); await act('toggleTask', 't3'); const n = await stored();
    ok(JSON.stringify([n.goals, n.habits, n.logs, n.entries]) === JSON.stringify([o.goals, o.habits, o.logs, o.entries]), 'data saved by the previous version opens unchanged');
    await act('toggleTask', 't1'); await p.goto(U + 'old.html'); await p.waitForTimeout(300); await act('toggleTask', 't3');
    ok((await g('gt')).archived && (await g('gt')).doneOn === day(0), 'the previous version still reads a finished goal');
  }
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
