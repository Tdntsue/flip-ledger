// 基本記帳：不登入
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { open, newTab, E, stored, ids, notes, list, add, setDate, click, del } from './helper.mjs';

const eq = assert.deepEqual;
describe('記帳', { concurrency: 4 }, () => {
  it('新增後存檔、顯示，重新整理還在', async t => {
    const p = await open(t);
    await add(p, 120, '牛肉麵');
    const [e] = await stored(p);
    eq({ ...e, id: 0 }, { id: 0, date: '2026-12-25', time: '21:00', category: '早餐', note: '牛肉麵', amount: 120, type: '支出' });
    eq(await list(p), ['牛肉麵']);
    await p.reload(); await p.waitForSelector('#list li');
    eq(await list(p), ['牛肉麵']);
    eq(p.context().errors, []);
  });
  it('金額空白或算式不完整不會存', async t => {
    const p = await open(t);
    for (const v of ['1+', '5/0', '-5']) await add(p, v, 'x');
    eq(await stored(p), null);
  });
  it('收入', async t => {
    const p = await open(t);
    await click(p, '[data-t="收入"]'); await add(p, 5000, '打工');
    const [e] = await stored(p); eq([e.type, e.category], ['收入', '薪水']);
    assert.match(await p.textContent('#list .v'), /^\+5,000$/);
  });
  it('刪除要按兩次', async t => {
    const p = await open(t, { store: { entries: [E('a', '2026-12-25'), E('b', '2026-12-25')] } });
    await click(p, '[data-del="a"]'); eq(await ids(p), ['a', 'b']);
    await click(p, '[data-del="a"]'); eq(await ids(p), ['b']); eq(await list(p), ['b']);
  });
  it('移至前一天，跨月也對', async t => {
    const p = await open(t, { store: { entries: [E('a', '2026-12-25'), E('b', '2026-12-01')] } });
    await click(p, '[data-prev="a"]');
    await setDate(p, '2026-12-01'); await click(p, '[data-prev="b"]');
    eq((await stored(p)).map(e => e.date), ['2026-12-24', '2026-11-30']);
  });
  it('計算機', async t => {
    const p = await open(t);
    for (const [k, v] of [['120+85', 205], ['3*45', 135], ['10+2*3', 16], ['1,000/3', 333], ['５', null], ['100-30-20', 50]]) {
      await p.fill('#amt', k); await click(p, '[data-op="="]');
      if (v != null) eq(+(await p.inputValue('#amt')).replace(',', ''), v, k);
    }
    await p.fill('#amt', '50'); await click(p, '[data-op="+"]'); await click(p, '[data-op="*"]');
    eq(await p.inputValue('#amt'), '50*');
    await click(p, '[data-op="bs"]'); await add(p, '50+25', '算式');
    eq((await stored(p))[0].amount, 75);
  });
  it('換月份', async t => {
    const p = await open(t, { store: { entries: [E('d', '2026-12-25'), E('n', '2026-11-01')] } });
    await click(p, '#pm');
    eq([await p.textContent('#mon'), await p.inputValue('#dt'), await list(p)], ['2026 年 11 月', '2026-11-01', ['n']]);
    await click(p, '#nm'); await click(p, '#nm');
    eq([await p.textContent('#mon'), await p.inputValue('#dt')], ['2027 年 1 月', '2027-01-01']);
    await click(p, '#today');
    eq([await p.textContent('#mon'), await p.inputValue('#dt'), await list(p)], ['2026 年 12 月', '2026-12-25', ['d']]);
  });
  it('舊的 localStorage 資料讀得進來', async t => {
    const p = await open(t, { store: { entries: [E('a', '2026-12-25'), { id: 'old', date: '2026-12-25', category: '晚餐', amount: 80, type: '支出' }],
      title: '我的帳本', label: true, owner: '小明', cats: { 支出: ['貓糧', '早餐'], 收入: ['薪水'] }, cover: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' } });
    eq((await list(p)).sort(), ['a', '晚餐']);
    eq(await p.locator('#cats [data-c]').allTextContents(), ['貓糧', '早餐']);
    const b = p.locator('#wrap');
    assert.match(await b.locator('.label h2').textContent(), /我的帳本/);
    assert.match(await b.locator('.own').textContent(), /小明/);
    assert.match(await b.locator('.cover img').getAttribute('src'), /^data:image\/gif/);
    eq(p.context().errors, []);
  });
  it('兩個分頁各記一筆，兩筆都在', async t => {
    const a = await open(t, { store: { entries: [E('x', '2026-12-25')] } }), b = await newTab(a.context());
    await add(a, 10, 'A'); await a.waitForTimeout(150);
    await add(b, 20, 'B');
    eq(await notes(b), ['A', 'B', 'x']);
  });
  it('一直開著過了午夜，記一筆是記在新的一天', async t => {
    const p = await open(t, { now: '2026-12-25T23:58:00+08:00' });
    await p.clock.setFixedTime(new Date('2026-12-26T00:05:00+08:00'));
    await add(p, 10, '宵夜');
    eq((await stored(p))[0].date, '2026-12-26');
  });
});
