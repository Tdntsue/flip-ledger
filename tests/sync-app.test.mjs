// 網頁和雲端的互動：用假的 FLSync，不連 Firebase
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { open, E, ids, notes, stored, list, add, setDate, click, del, importCSV } from './helper.mjs';

const eq = assert.deepEqual, D = '2026-12-25', A = E('a', D), B = E('b', D);
const login = (p, u = 'u1') => p.evaluate(u => fake.login(u), u);
const snap = (p, l, c = false, w = false) => p.evaluate(([l, c, w]) => fake.snap(l, c, w), [l, c, w]);
const added = p => p.evaluate(() => fake.added()), deleted = p => p.evaluate(() => fake.deleted());
const synced = { entries: [A, B], syncedUid: 'u1' }; // 這台之前同步過 u1
const go = (t, store = synced) => open(t, { sync: 'fake', store });

describe('雲端同步', { concurrency: 4 }, () => {
  it('登入後的新增、刪除、移動都會送上雲端', async t => {
    const p = await go(t); await login(p); await snap(p, [A, B]);
    await add(p, 10, 'n'); await del(p, 'a'); await click(p, '[data-prev="b"]');
    eq((await added(p)).map(e => [e.note, e.date]), [['n', D], ['b', '2026-12-24']]);
    eq(await deleted(p), ['a']);
  });
  it('別台的新增與刪除會反映到這台', async t => {
    const p = await go(t); await login(p); await snap(p, [A, B]); await snap(p, [B, E('c', D)]);
    eq(await ids(p), ['b', 'c']); eq((await list(p)).sort(), ['b', 'c']); eq(await added(p), []);
  });
  it('第一次登入：本機紀錄上傳並與雲端合併，內容相同的不重複', async t => {
    const p = await go(t, { entries: [A, B] }); await login(p); await snap(p, [], true); eq(await ids(p), ['a', 'b']);
    await snap(p, [{ ...A, id: 'z' }, E('c', D)]);
    eq((await added(p)).map(e => e.id), ['b']); eq(await ids(p), ['b', 'c', 'z']); eq(await stored(p, 'syncedUid'), 'u1');
  });
  it('第一次登入：兩筆相同紀錄，雲端只有一筆時補上另一筆', async t => {
    const p = await go(t, { entries: [A, { ...A, id: 'a2' }] }); await login(p); await snap(p, [{ ...A, id: 'z' }]);
    eq((await stored(p)).length, 2);
  });
  it('第一次登入：伺服器回應前記的帳，不會讓雲端已有的紀錄重複上傳', async t => {
    const p = await go(t, { entries: [A] }); await login(p); await add(p, 10, 'n');
    const n = (await added(p))[0]; await snap(p, [n], true, true); await snap(p, [{ ...A, id: 'z' }, n]);
    eq(await notes(p), ['a', 'n']); eq((await added(p)).filter(e => e.note === 'a'), []);
  });
  it('登入狀態還在恢復時的新增、刪除、移動不會不見', async t => {
    const p = await go(t); // cloud 已建立，但 uid 還是 null
    await add(p, 10, 'n'); await del(p, 'a'); await click(p, '[data-prev="b"]');
    await login(p); await snap(p, [], true); await snap(p, [A, B], true); await snap(p, [A, B]);
    eq((await stored(p)).map(e => [e.note, e.date]).sort(), [['b', '2026-12-24'], ['n', D]]);
    eq((await added(p)).map(e => e.note).sort(), ['b', 'n']); eq(await deleted(p), ['a']);
    // 雲端收下之後就不再重送；之後別台刪掉也要跟著刪
    const s = await stored(p); await snap(p, s); await snap(p, []); eq(await ids(p), []);
  });
  it('同步程式沒載入（離線）時記的帳，下次開啟會補上傳', async t => {
    const p = await open(t, { sync: 'none', store: synced }); await add(p, 10, 'n'); await importCSV(p, 'date,amount,note\n2026-12-20,5,csv\n');
    const store = await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k.slice(11), JSON.parse(localStorage[k])])));
    const q = await go(t, store); await login(q); await snap(q, [A, B]);
    eq(await notes(q), ['a', 'b', 'csv', 'n']); eq((await added(q)).map(e => e.note).sort(), ['csv', 'n']);
  });
  it('登出後記的帳，再登入同一帳號不會不見', async t => {
    const p = await go(t); await login(p); await snap(p, [A, B]); await login(p, null);
    await add(p, 10, 'n'); await login(p); await snap(p, [A, B]);
    eq(await notes(p), ['a', 'b', 'n']); eq((await added(p)).map(e => e.note), ['n']);
  });
  it('伺服器回應前，不完整的快取不會蓋掉本機紀錄', async t => {
    const p = await go(t); await login(p); await add(p, 10, 'n'); await snap(p, await added(p), true, true);
    eq(await notes(p), ['a', 'b', 'n']);
  });
  it('大量匯入分批寫入時，雲端先回報一部分，其餘不會不見', async t => {
    const p = await go(t); await login(p); await snap(p, [A, B]);
    await importCSV(p, 'date,amount,note\n2026-12-20,5,x\n2026-12-20,5,y\n');
    const [x, y] = await added(p); await snap(p, [A, B, x], false, true); eq(await notes(p), ['a', 'b', 'x', 'y']);
    await snap(p, [A, B, x, y]); await snap(p, [A, B, x]); eq(await notes(p), ['a', 'b', 'x']);
  });
  it('第一次登入的上傳還沒寫完就關掉，下次會補完', async t => {
    const p = await go(t, { entries: [A, B] }); await login(p); await snap(p, []); await snap(p, [A], false, true); eq(await ids(p), ['a', 'b']);
    const q = await go(t, await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k.slice(11), JSON.parse(localStorage[k])]))));
    await login(q); await snap(q, [A]); eq(await ids(q), ['a', 'b']); eq((await added(q)).map(e => e.id), ['b']);
  });
  it('還有沒上傳的紀錄或離線時，不顯示已同步', async t => {
    const p = await go(t), st = () => p.textContent('#syncst'); await login(p);
    assert.doesNotMatch(await st(), /已同步/);
    await snap(p, [A, B], false, true); assert.doesNotMatch(await st(), /已同步/);
    await snap(p, [A, B], true); assert.doesNotMatch(await st(), /已同步/);
    await snap(p, [A, B]); assert.match(await st(), /已同步/);
    await p.evaluate(() => fake.h.onError('x')); assert.doesNotMatch(await st(), /已同步/);
  });
  it('選了日期後別台資料進來，日期不會跳掉', async t => {
    const p = await go(t); await login(p); await snap(p, [A, B]);
    await click(p, '#today'); await p.waitForTimeout(1000);
    await setDate(p, '2026-12-31'); await snap(p, [A, B, E('c', D)]); eq(await p.inputValue('#dt'), '2026-12-31');
    await setDate(p, '2026-12-10'); await snap(p, [A, B]); eq(await p.inputValue('#dt'), '2026-12-10');
  });
  it('分類、標題與封面從雲端套用', async t => {
    const p = await go(t); await login(p);
    await p.evaluate(() => { fake.h.onProfile({ cats: { 支出: ['貓糧'], 收入: ['薪水'] }, title: '雲端本', label: true, owner: '小明' }); fake.h.onCover('data:image/gif;base64,R0lGODlhAQABAAAAACw='); });
    eq(await p.locator('#cats [data-c]').allTextContents(), ['貓糧']); eq(await stored(p, 'title'), '雲端本');
    assert.match(await p.locator('.cover img').getAttribute('src'), /gif/);
  });
});
