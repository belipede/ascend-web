// Wishlist photos and item page (v1.17). Run: node tests/wish-photos.js [old.html]
// Photos stay out of the saved data, survive reloads, undo, backups and the older version, and move with the wishlist file.
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const NEW = fs.readFileSync(path.join(__dirname, '..', 'index.html')), OLD = process.argv[2] ? fs.readFileSync(process.argv[2]) : null;
const PORT = 8803;
// The older version is served at the same address, so it sees the same storage, as on a real phone.
let page = NEW;
const srv = http.createServer((q, r) => { if (q.url.split('?')[0] !== '/') { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html' }); r.end(page); }).listen(PORT);
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const LS = 'ascend-proto-v1';
const seed = () => ({ v: 1, started: true, savedAt: Date.now() - 1000, opens: {}, entries: [], logs: {},
  goals: [{ id: 'g1', name: 'Read 24 books', target: 24, unit: 'books', deadline: null, createdDay: '2026-01-01' }],
  habits: [{ id: 'h1', name: 'Walk', days: [], goalId: null, amount: 0, startDay: '2026-01-01' }], tasks: [],
  wish: { items: [{ id: 'w1', name: 'Kindle', price: 23900, urg: 2, added: '2026-12-01', link: 'https://www.amazon.sg/kindle', note: 'wait for a sale' }, { id: 'w2', name: 'Running shoes', price: 16000, urg: 1, added: '2026-12-02' }, { id: 'w3', name: 'Lego Botanical', urg: 3, added: '2026-12-03' }] } });
const stored = p => p.evaluate(k => JSON.parse(localStorage.getItem(k)), LS);
const click = (p, s) => p.click(s).then(() => p.waitForTimeout(150));
const photoIds = p => p.evaluate(() => new Promise((res, rej) => { const q = indexedDB.open('ascend-photos', 1); q.onerror = () => rej(q.error); q.onupgradeneeded = () => q.result.createObjectStore('photos', { keyPath: 'id' }); q.onsuccess = () => { const g = q.result.transaction('photos').objectStore('photos').getAllKeys(); g.onsuccess = () => { q.result.close(); res(g.result); }; }; }));
const picture = (p, w, h) => p.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); for (let n = 0; n < 60; n++) { g.fillStyle = `hsl(${n * 47} 60% 50%)`; g.fillRect((n * 97) % w, (n * 61) % h, w / 5, h / 5); } return c.toDataURL('image/png').split(',')[1]; }, [w, h]).then(s => ({ name: 'p.png', mimeType: 'image/png', buffer: Buffer.from(s, 'base64') }));
async function phone(b, data, opt = {}) {
  const ctx = await b.newContext({ ...devices['iPhone 14'], serviceWorkers: 'block', ...opt });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/`);
  await p.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [LS, JSON.stringify(data)]);
  await p.reload(); await p.waitForTimeout(400);
  return { ctx, p };
}
const openWish = async p => { await click(p, 'nav.tabs button[data-tab="tasks"]'); await click(p, '[data-act="tasksView"][data-id="shop"]'); await click(p, '[data-act="shopView"][data-id="wish"]'); await p.waitForTimeout(300); };
const openItem = async (p, id) => { await click(p, `.wopen[data-id="${id}"]`); await p.waitForTimeout(700); };
const shownPhotos = p => p.$$eval('#wwall .wtile:not(.gone) .wphoto img', es => es.filter(e => e.naturalWidth > 0).length);
const addPhoto = async (p, id, file) => { await openItem(p, id); await click(p, `#wv [data-form="wish:${id}"]`); await p.setInputFiles('#wi-ph', file); await p.waitForTimeout(500); await click(p, 'form[data-form="wish"] button[type=submit]'); await p.waitForTimeout(500); };
const closed = p => p.evaluate(() => document.getElementById('wv').hidden && !document.documentElement.classList.contains('wish-open') && !document.querySelector('.wrap').inert && [...document.querySelectorAll('.wphoto')].every(e => e.style.visibility !== 'hidden') && getComputedStyle(document.getElementById('wbg')).opacity === '0');
(async () => {
  const b = await chromium.launch(), errs = [];
  // 1. Add a photo, keep it out of the saved data, and still have it after a reload.
  {
    const { ctx, p } = await phone(b, seed()); await openWish(p);
    await addPhoto(p, 'w1', await picture(p, 2400, 3200));
    let s = await stored(p), i = s.wish.items[0];
    ok(/^[a-z0-9]+$/.test(i.photo) && Math.abs(i.pr - 4 / 3) < .01, 'the wish holds a photo id and its shape');
    ok(JSON.stringify(s).length < 3000 && !/data:|blob:/.test(JSON.stringify(s)), 'no picture inside the saved data');
    const size = await p.evaluate(id => new Promise(res => { const q = indexedDB.open('ascend-photos'); q.onsuccess = () => { const g = q.result.transaction('photos').objectStore('photos').get(id); g.onsuccess = async () => { const m = await createImageBitmap(new Blob([g.result.buf], { type: g.result.type })); q.result.close(); res([m.width, m.height, g.result.type]); }; }; }), i.photo);
    ok(size.join() === '900,1200,image/jpeg', 'stored as a JPEG of at most 1200 px: ' + size.join());
    ok(await p.$eval('#wvhero img', e => e.naturalWidth > 0), 'the open item page shows the new photo');
    await click(p, '#wvgrab'); await p.waitForTimeout(700);
    await p.reload(); await p.waitForTimeout(400); await openWish(p);
    ok(await shownPhotos(p) === 1, 'the photo is still there after reopening the app');
    // Editing without touching the photo keeps it; cancel after Remove keeps it; Remove and Save drops it.
    await openItem(p, 'w1'); await click(p, '#wv [data-form="wish:w1"]'); await p.fill('#wi-p', '200'); await click(p, 'form[data-form="wish"] button[type=submit]');
    s = await stored(p); ok(s.wish.items[0].photo === i.photo && s.wish.items[0].price === 20000, 'editing the price keeps the photo');
    await click(p, '#wv [data-form="wish:w1"]'); await click(p, '[data-act="wishNoPhoto"]'); await click(p, 'form[data-form="wish"] [data-act="closeForm"]');
    ok((await stored(p)).wish.items[0].photo === i.photo, 'Remove then Cancel keeps the photo');
    // Not a picture: says so, and keeps the old photo.
    await click(p, '#wv [data-form="wish:w1"]'); await p.setInputFiles('#wi-ph', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') }); await p.waitForTimeout(300);
    ok(/couldn't be opened/.test(await p.innerText('.toast')), 'a file that is not a picture is refused');
    await click(p, 'form[data-form="wish"] button[type=submit]'); await p.waitForTimeout(300);
    ok((await stored(p)).wish.items[0].photo === i.photo, 'and the old photo stays');
    // Delete the wish, undo: photo is back.
    await click(p, '#wv [data-form="wish:w1"]'); await click(p, '[data-act="wishDel"]'); await p.waitForTimeout(300);
    ok(await closed(p) && (await stored(p)).wish.items.length === 2, 'deleting closes the item page');
    await click(p, '.toast button'); await p.waitForTimeout(700);
    ok(await shownPhotos(p) === 1, 'undo after delete brings the photo back');
    errs.push(...p.errs); await ctx.close();
  }
  // 2. Save a copy with photos, wipe the phone, add it back.
  {
    const { ctx, p } = await phone(b, seed()); await openWish(p);
    await addPhoto(p, 'w2', await picture(p, 600, 400)); await click(p, '#wvgrab'); await p.waitForTimeout(700);
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="wishSave"]')]);
    const text = fs.readFileSync(await dl.path(), 'utf8'), f = JSON.parse(text), before = (await stored(p)).wish;
    ok(f.type === 'ascend-wishlist' && f.items.length === 3 && Object.keys(f.photos).length === 1, 'the file holds the wishes and the photo');
    ok(!/base64|ascend-wishlist/.test(JSON.stringify(await stored(p))), 'saving a copy changes nothing in the app');
    await ctx.close();
    const d = seed(); delete d.wish;
    const { ctx: c2, p: q } = await phone(b, d); await openWish(q);
    await q.setInputFiles('#wishfile', { name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await q.waitForTimeout(700);
    ok(JSON.stringify((await stored(q)).wish) === JSON.stringify(before) && await shownPhotos(q) === 1, 'adding the file on an empty phone brings back every wish and the photo');
    await q.setInputFiles('#wishfile', { name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await q.waitForTimeout(500);
    ok((await stored(q)).wish.items.length === 3 && /already here/.test(await q.innerText('.toast')), 'adding the same file twice makes no copies');
    // Never overwrites: my own price wins, only the missing photo is filled in, and undo takes it back.
    const m = seed(); m.wish.items = [{ id: 'mine', name: 'running SHOES', price: 9900, urg: 3, added: '2026-11-01' }];
    await q.evaluate(([k, v]) => localStorage.setItem(k, v), [LS, JSON.stringify(m)]); await q.reload(); await q.waitForTimeout(400); await openWish(q);
    await q.setInputFiles('#wishfile', { name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await q.waitForTimeout(700);
    let s = await stored(q); ok(s.wish.items.length === 3 && s.wish.items[0].price === 9900 && s.wish.items[0].urg === 3 && !!s.wish.items[0].photo, 'a wish I already have keeps my price and gains the photo');
    await click(q, '.toast button'); s = await stored(q);
    ok(JSON.stringify(s.wish.items) === JSON.stringify(m.wish.items), 'undo leaves the list exactly as it was');
    for (const [n, t] of [['not JSON', 'hello'], ['a normal export', JSON.stringify(seed())], ['no items', '{"type":"ascend-wishlist"}']]) {
      await q.setInputFiles('#wishfile', { name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(t) }); await q.waitForTimeout(300);
      ok(/isn't an Ascend wishlist/.test(await q.innerText('.toast')) && JSON.stringify((await stored(q)).wish.items) === JSON.stringify(m.wish.items), `refuses a file that is ${n}`);
    }
    const evil = { type: 'ascend-wishlist', v: 1, items: [{ id: '"><img src=x onerror=window.bad=1>', name: '<b onclick=1>Lamp</b>', urg: 2, photo: 'ok1' }, { id: 'z', name: 'Mug', photo: '"><script>' }], photos: { ok1: { type: 'text/html', data: 'eA==' } } };
    await q.setInputFiles('#wishfile', { name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(evil)) }); await q.waitForTimeout(500);
    s = await stored(q); ok(s.wish.items.length === 3 && s.wish.items.slice(1).every(i => !i.photo && /^[a-z0-9]+$/i.test(i.id)) && !await q.evaluate(() => window.bad), 'bad photos and ids in a file are dropped safely');
    errs.push(...q.errs); await c2.close();
  }
  // 3. Clean-up only removes old photos nothing mentions, including automatic backups.
  {
    const d = seed(); d.wish.items[0].photo = 'used'; d.wish.items[1].photo = 'nothere';
    const { ctx, p } = await phone(b, d);
    await p.evaluate(() => new Promise(res => { const q = indexedDB.open('ascend-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('photos', { keyPath: 'id' }); q.onsuccess = () => { const t = q.result.transaction('photos', 'readwrite'), st = t.objectStore('photos'), old = Date.now() - 30 * 864e5, buf = new ArrayBuffer(4); for (const [id, at] of [['used', old], ['inbackup', old], ['orphan', old], ['fresh', Date.now()]]) st.put({ id, at, buf, type: 'image/jpeg' }); t.oncomplete = () => { q.result.close(); res(); }; }; localStorage.setItem('ascend-bak:2026-12-01', JSON.stringify({ at: Date.now(), reason: 'daily', data: '{"wish":{"items":[{"photo":"inbackup"}]}}' })); }));
    await openWish(p); await p.waitForTimeout(300);
    ok(/Photo isn't on this phone/.test(await p.innerText('.wtile[data-id="w2"]')), 'a photo that is on another device says so');
    await p.waitForTimeout(8500);
    ok((await photoIds(p)).join() === 'fresh,inbackup,used', 'clean-up keeps used, backed-up and new photos: ' + (await photoIds(p)).join());
    errs.push(...p.errs); await ctx.close();
  }
  // 4. No photo storage at all: the wish is still saved and the app says the photo wasn't.
  {
    const { ctx, p } = await phone(b, seed()); await p.addInitScript(() => { IDBFactory.prototype.open = () => { throw new Error('blocked'); }; }); await p.reload(); await p.waitForTimeout(400); await openWish(p);
    const pic = await picture(p, 300, 300); await click(p, '#fab'); await p.fill('#wi-n', 'Bag'); await p.setInputFiles('#wi-ph', pic); await p.waitForTimeout(300); await click(p, 'form[data-form="wish"] button[type=submit]'); await p.waitForTimeout(300);
    const i = (await stored(p)).wish.items[3]; ok(i?.name === 'Bag' && !i.photo && /couldn't store the photo/.test(await p.innerText('.toast')), 'if photos can\'t be stored, the wish is saved and the app says so');
    errs.push(...p.errs); await ctx.close();
  }
  // 5. Motion: tiles glide, the page follows the finger, and nothing is left behind.
  for (const colorScheme of ['light', 'dark']) {
    const { ctx, p } = await phone(b, seed(), { colorScheme }); await openWish(p);
    const pos = () => p.$$eval('.wtile:not(.gone)', es => es.map(e => e.dataset.id + e.style.transform).join('|'));
    const a = await pos(); await p.click('[data-act="wishSort"][data-id="price"]'); await p.waitForTimeout(60);
    ok(await p.$eval('.wtile[data-id="w1"]', e => { const m = new DOMMatrix(getComputedStyle(e).transform); return m.e > 0 || m.f > 0; }), `${colorScheme}: a tile is still on its way just after sorting`);
    await p.waitForTimeout(800); ok(a !== await pos() && await p.$$eval('.segpill', e => e.length) === 0, `${colorScheme}: tiles moved and the sliding pill is gone`);
    await addPhoto(p, 'w1', await picture(p, 600, 800)); await click(p, '#wvgrab'); await p.waitForTimeout(700); ok(await closed(p), `${colorScheme}: page closes`);
    const c = await ctx.newCDPSession(p), T = (t, y) => c.send('Input.dispatchTouchEvent', { type: t, touchPoints: t === 'touchEnd' ? [] : [{ x: 195, y }] });
    const pull = async (to, ms) => { await T('touchStart', 150); for (let k = 1; k <= 10; k++) { await T('touchMove', 150 + (to - 150) * k / 10); await p.waitForTimeout(ms); } };
    await openItem(p, 'w1'); await pull(210, 40); ok(await p.$eval('#wvpage', e => e.style.transform.includes('translateY')), `${colorScheme}: page follows the finger`);
    await p.waitForTimeout(100); await T('touchEnd'); await p.waitForTimeout(700);
    ok(await p.evaluate(() => !document.getElementById('wv').hidden && getComputedStyle(document.getElementById('wbg')).opacity === '1' && getComputedStyle(document.getElementById('wvbody')).opacity === '1'), `${colorScheme}: a short pull springs back`);
    await pull(420, 16); await T('touchEnd'); await p.waitForTimeout(800); ok(await closed(p), `${colorScheme}: a long pull closes it`);
    await openItem(p, 'w1'); await p.click('[data-act="wvGot"]');
    ok(!!(await stored(p)).wish.items[0].got, `${colorScheme}: Got it is saved at once, not after the animation`);
    await p.waitForTimeout(2000); ok(await closed(p) && (await p.$$('.wtile')).length === 2 && await p.innerText('#wtot') === '$160', `${colorScheme}: the tile is gone and the total counts down`);
    await click(p, '.toast button'); await p.waitForTimeout(900); ok((await p.$$('.wtile')).length === 3 && await p.innerText('#wtot') === '$399' && await shownPhotos(p) === 1, `${colorScheme}: undo puts it back with its photo`);
    await p.click('.wopen[data-id="w2"]'); await p.waitForTimeout(60); await p.keyboard.press('Escape'); await p.waitForTimeout(700); ok(await closed(p), `${colorScheme}: closing while it opens`);
    await openItem(p, 'w2'); await click(p, '#wv [data-form="wish:w2"]'); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    ok(await p.evaluate(() => !document.getElementById('wv').hidden && !document.querySelector('.sheet')), `${colorScheme}: Escape closes the form first`);
    // Same design rules as every other screen (tests/style-rules.js).
    const r = await p.evaluate(() => { const o = { sizes: new Set(), weights: new Set(), grid: [] }; for (const e of document.querySelectorAll('#wv *')) { if (!e.getClientRects().length || e.closest('svg')) continue; const s = getComputedStyle(e); if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) { o.sizes.add(s.fontSize); o.weights.add(s.fontWeight); } for (const k of ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'paddingLeft']) if (parseFloat(s[k]) % 4) o.grid.push(e.id + e.className + k + s[k]); } return { sizes: [...o.sizes], weights: [...o.weights], grid: o.grid }; });
    ok(r.sizes.every(x => ['13px', '17px', '28px'].includes(x)) && r.weights.every(x => ['400', '600'].includes(x)) && !r.grid.length, `${colorScheme}: item page follows the design rules ${JSON.stringify(r)}`);
    errs.push(...p.errs); await ctx.close();
  }
  {
    const { ctx, p } = await phone(b, seed(), { viewport: { width: 360, height: 640 }, reducedMotion: 'reduce' }); await openWish(p);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= 360), '360 px wide: no sideways scroll');
    await click(p, '.wopen[data-id="w1"]'); ok(await p.isVisible('[data-act="wvGot"]'), 'reduced motion: opens at once'); await click(p, '#wvgrab'); ok(await closed(p), 'reduced motion: closes at once');
    await p.evaluate(() => window.scrollTo(0, 200)); const y = await p.evaluate(() => scrollY); await click(p, '[data-act="wishSort"][data-id="new"]'); ok(await p.evaluate(() => scrollY) === y, 'sorting keeps the scroll position');
    errs.push(...p.errs); await ctx.close();
  }
  // 6. Going back to the previous live version keeps photo ids, and coming forward shows the photos again.
  if (OLD) {
    const { ctx, p } = await phone(b, seed()); await openWish(p); await addPhoto(p, 'w1', await picture(p, 300, 400)); const w = JSON.stringify((await stored(p)).wish);
    page = OLD; await p.reload(); await p.waitForTimeout(400); await p.click('[data-act="toggleHabit"][data-id="h1"]'); await p.waitForTimeout(200);
    ok(JSON.stringify((await stored(p)).wish) === w, 'the previous version keeps the photo ids when it saves');
    page = NEW; await p.reload(); await p.waitForTimeout(400); await openWish(p); ok(await shownPhotos(p) === 1, 'the photo shows again after updating');
    await ctx.close();
  } else console.log('SKIP old-version check (no old.html given)');
  ok(errs.length === 0, 'no page errors ' + errs.join(' / '));
  await b.close(); srv.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL crashed: ' + e.stack); process.exit(1); });
