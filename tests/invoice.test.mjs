// 電子發票：QR code 內容解析，以及掃描視窗（用畫出來的發票當相機畫面）
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import { itemsNote, readInvoice, sideOf } from '../src/js/invoice.js';
import { open, stored, click, E } from './helper.mjs';

const eq = assert.deepEqual;
prepareZXingModule({ overrides: { wasmBinary: await readFile(fileURLToPath(import.meta.resolve('zxing-wasm/writer/zxing_writer.wasm'))) } });

const big5Table = new Map();
for (let a = 0xa1; a < 0xfa; a += 1) for (let b = 0x40; b < 0xff; b += 1) {
  const c = new TextDecoder('big5').decode(Uint8Array.of(a, b));
  if (c.length === 1 && c !== '\ufffd' && !big5Table.has(c)) big5Table.set(c, [a, b]);
}
const big5 = s => Uint8Array.from([...s].flatMap(c => c.charCodeAt(0) < 128 ? [c.charCodeAt(0)] : big5Table.get(c)));
const utf8 = s => new TextEncoder().encode(s);
const b64 = s => Buffer.from(s, 'utf8').toString('base64');

// 規格文件的範例：民國 102/05/23，總計 0x154 = 340 元
const HEAD = 'AB112233441020523999900000144000001540000000001234567ydXZt4LAN1UHN/j1juVcRA==';
const head = (enc, inCodes = 3, all = 3) => `${HEAD}:**********:${inCodes}:${all}:${enc}`;
const names = invoice => invoice.items.map(i => i.name);
const ALL = ['乾電池', '口罩', '牛奶'];

describe('發票內容解析', () => {
  it('Big5、UTF-8、Base64 的規格範例', () => {
    assert.equal(HEAD.length, 77);
    const b = b64('乾電池:1:105:口罩:1:210:牛奶:1:25');
    for (const [l, r] of [
      [big5(head(0) + ':乾電池:1:105:'), big5('**口罩:1:210:牛奶:1:25')],
      [utf8(head(1) + ':乾電池:1:105:'), utf8('**口罩:1:210:牛奶:1:25')],
      [utf8(head(2) + ':' + b.slice(0, 12)), utf8('**' + b.slice(12))],
      [utf8(head(2) + ':' + b64('乾電池:1:105')), utf8('**' + b64('口罩:1:210:牛奶:1:25'))]
    ]) {
      const v = readInvoice(l, r);
      eq([v.date, v.amount, names(v), v.complete], ['2013-05-23', 340, ALL, true]);
      const only = readInvoice(l);
      eq([only.amount, only.complete], [340, false]);
    }
  });
  it('左碼沒有以冒號收尾、右碼以冒號開頭、斷在字或數字中間', () => {
    const full = utf8(head(1) + ':乾電池:1:105:口罩:1:210:牛奶:1:25');
    for (let cut = utf8(head(1) + ':').length; cut < full.length; cut += 1) {
      const v = readInvoice(full.slice(0, cut), new Uint8Array([42, 42, ...full.slice(cut)]));
      eq(names(v), ALL, `切在 ${cut}`);
    }
    eq(names(readInvoice(utf8(head(1) + ':乾電池:1:105'), utf8('**口罩:1:210:牛奶:1:25'))), ALL);
  });
  it('編碼標示錯了也讀得到', () => {
    eq(names(readInvoice(big5(head(1) + ':乾電池:1:105:'), big5('**口罩:1:210:牛奶:1:25'))), ALL);
    eq(names(readInvoice(utf8(head(0) + ':乾電池:1:105:'), utf8('**口罩:1:210:牛奶:1:25'))), ALL);
  });
  it('品項全在左碼就不用等右碼', () => {
    const v = readInvoice(utf8(head(1, 1, 1) + ':乾電池:1:340'));
    eq([names(v), v.complete], [['乾電池'], true]);
  });
  it('只有 77 碼、右碼是空的', () => {
    eq(readInvoice(utf8(HEAD)), { date: '2013-05-23', amount: 340, items: [], itemCount: 0, complete: true });
    const v = readInvoice(utf8(head(1) + ':乾電池:1:105:'), utf8('**      '));
    eq([names(v), v.complete, itemsNote(v, 40)], [['乾電池'], true, '乾電池 等 3 項']);
  });
  it('境外電商不猜金額', () => {
    const v = readInvoice(utf8(HEAD.slice(0, 21) + '0000014400' + '0000015400' + HEAD.slice(37) + ':**********:0:0:3:'));
    eq([v.date, v.amount], ['2013-05-23', null]);
  });
  it('不是電子發票', () => {
    for (const s of ['https://example.com', '', HEAD.slice(0, 30), HEAD.replace('1020523', '1021323')]) {
      eq([sideOf(utf8(s)), readInvoice(utf8(s))], [null, null]);
    }
    eq([sideOf(utf8(HEAD)), sideOf(utf8('**'))], ['left', 'right']);
  });
  it('備註：折扣不列、重複只寫一次、太長會縮短', () => {
    const note = (list, max = 40) => itemsNote({ items: list.map(([name, price = 10]) => ({ name, price })), itemCount: list.length }, max);
    assert.equal(note([['茶葉蛋'], ['茶葉蛋'], ['折扣', -5]]), '茶葉蛋');
    assert.equal(note([['一二三四五'], ['六七八九十'], ['甲乙丙丁']], 15), '一二三四五 等 3 項');
    assert.ok(note([['超'.repeat(60)]]).length <= 40);
  });
});

const qr = async bytes => {
  const { image, error } = await writeBarcode(bytes, { format: 'QRCode', scale: 6, addQuietZones: true });
  assert.ok(image, error);
  return 'data:image/png;base64,' + Buffer.from(await image.arrayBuffer()).toString('base64');
};
/** 畫一張有左右兩個 QR code 的發票；asCamera 時同時當成相機畫面 */
const drawInvoice = async (page, codes, { asCamera = true, width = 1280, height = 960 } = {}) => page.evaluate(async ({ urls, asCamera, width, height }) => {
  const c = document.createElement('canvas'); c.width = width; c.height = height;
  const g = c.getContext('2d'); g.fillStyle = '#e8e4da'; g.fillRect(0, 0, width, height);
  g.translate(width / 2, height / 2); g.rotate(.04);
  for (const [i, u] of urls.entries()) {
    if (!u) continue;
    const m = new Image(); m.src = u; await m.decode();
    g.drawImage(m, i ? width * .03 : -width * .43, -width * .2, width * .4, width * .4);
  }
  window.lastStream = null;
  if (asCamera) setInterval(() => g.fillRect(0, 0, 1, 1), 50); // 畫面有變動才會送出影格
  if (asCamera) navigator.mediaDevices.getUserMedia = async () => (window.lastStream = c.captureStream(10));
  return c.toDataURL('image/jpeg', .8);
}, { urls: await Promise.all(codes.map(b => b && qr(b))), asCamera, width, height });
const noCamera = page => page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', 'NotAllowedError'); }; });
const closed = page => page.waitForFunction(() => !document.getElementById('scan').open, null, { timeout: 15000 });
const form = page => page.evaluate(() => ['amt', 'dt', 'note'].map(id => document.getElementById(id).value));

const LEFT = big5(head(0).replace('1020523', '1151224') + ':乾電池:1:105:');
const RIGHT = big5('**口罩:1:210:牛奶:1:25');

describe('掃發票視窗', { concurrency: 2 }, () => {
  it('相機讀到左右兩碼，帶入表單，按記下來才存', async t => {
    const p = await open(t);
    await click(p, '[data-t="收入"]');
    await drawInvoice(p, [LEFT, RIGHT]);
    await click(p, '#openscan'); await closed(p);
    eq(await form(p), ['340', '2026-12-24', '乾電池、口罩、牛奶']);
    eq(await stored(p), null);
    eq(await p.evaluate(() => window.lastStream.getTracks().every(x => x.readyState === 'ended')), true);
    await click(p, '#save');
    const [e] = await stored(p);
    eq([e.date, e.amount, e.note, e.type], ['2026-12-24', 340, '乾電池、口罩、牛奶', '支出']);
    eq(p.context().errors, []);
  });
  it('一直讀不到右碼，等一下就先帶入左碼', async t => {
    const p = await open(t);
    await drawInvoice(p, [LEFT, null]);
    await click(p, '#openscan');
    await p.waitForFunction(() => /右邊/.test(document.getElementById('scanmsg').textContent));
    await closed(p);
    eq(await form(p), ['340', '2026-12-24', '乾電池 等 3 項']);
  });
  it('沒有相機權限，改選照片；當天有同金額會提醒', async t => {
    const p = await open(t, { store: { entries: [E('x', '2026-12-24', 340)] } });
    const photo = await drawInvoice(p, [LEFT, RIGHT], { asCamera: false, width: 3000, height: 4000 });
    await noCamera(p);
    await click(p, '#openscan');
    await p.waitForFunction(() => /相機權限/.test(document.getElementById('scanmsg').textContent));
    await p.setInputFiles('#scanfile', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo.split(',')[1], 'base64') });
    await closed(p);
    eq(await form(p), ['340', '2026-12-24', '乾電池、口罩、牛奶']);
    assert.match(await p.textContent('#msg'), /已經有一筆 340 元/);
  });
  it('不是發票的 QR code 不會帶入，取消會關掉相機', async t => {
    const p = await open(t);
    await drawInvoice(p, [utf8('https://example.com'), null]);
    await click(p, '#openscan');
    await p.waitForFunction(() => /不是電子發票/.test(document.getElementById('scanmsg').textContent));
    await click(p, '#closescan');
    eq((await form(p))[0], '');
    await p.waitForFunction(() => window.lastStream.getTracks().every(x => x.readyState === 'ended'));
  });
});
