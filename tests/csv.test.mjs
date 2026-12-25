import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { open, E, stored, importCSV, click } from './helper.mjs';

const eq = assert.deepEqual, H = 'date,time,category,note,amount,type\n';
const rows = async p => (await stored(p) || []).map(({ id, ...e }) => e);
const exportCSV = async p => { const [d] = await Promise.all([p.waitForEvent('download'), click(p, '#exp')]); return readFile(await d.path(), 'utf8'); };
describe('CSV', { concurrency: 4 }, () => {
  it('匯出再匯入到空的裝置，內容一樣', async t => {
    const src = [E('a', '2026-11-03', 1200, { note: '含,逗號與"引號"' }), E('b', '2026-12-24', 50, { note: '' }), E('c', '2026-12-25', 30000, { type: '收入', category: '薪水' })];
    const a = await open(t, { store: { entries: src } }), text = await exportCSV(a);
    const b = await open(t); await importCSV(b, text);
    eq(await rows(b), src.map(({ id, ...e }) => e));
    // 同一個檔案再匯入一次會略過
    assert.match(await importCSV(b, text), /匯入 0 筆，略過重複 3 筆/);
  });
  it('兩筆內容完全相同的紀錄，匯出再匯入仍是兩筆', async t => {
    const bus = { time: '', category: '交通', note: '公車' };
    const a = await open(t, { store: { entries: [E('a', '2026-12-25', 15, bus), E('b', '2026-12-25', 15, bus)] } }), text = await exportCSV(a);
    const b = await open(t); await importCSV(b, text);
    eq((await rows(b)).length, 2);
    await importCSV(b, text); eq((await rows(b)).length, 2);
  });
  it('各種寫法與壞掉的行', async t => {
    const p = await open(t);
    const m = await importCSV(p, '\uFEFF' + H + '2026/12/5,9:05,,早,"1,200",\r\n2026-12-06,,午餐,x,NT$80,income\r\n壞的,,,,,\r\n2026-12-07,,午餐,x,,支出\r\n');
    assert.match(m, /匯入 2 筆.*無法讀取 2 行/);
    eq(await rows(p), [{ date: '2026-12-05', time: '09:05', category: '其他', note: '早', amount: 1200, type: '支出' }, { date: '2026-12-06', time: '', category: '午餐', note: 'x', amount: 80, type: '收入' }]);
  });
  it('不存在的日期算無法讀取，不會變成看不到的紀錄', async t => {
    const p = await open(t);
    assert.match(await importCSV(p, H + '2026-02-31,,午餐,x,80,支出\n2026-13-01,,午餐,x,80,支出\n2026-12-01,,午餐,ok,80,支出\n'), /匯入 1 筆.*無法讀取 2 行/);
  });
});
