// 測試共用：靜態伺服器、開頁、假的雲端。預設測 repo 根目錄的打包結果，FL_ROOT 可改測別的資料夾。
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { after, before } from 'node:test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { chromium } = createRequire('/opt/')('playwright');
export const ROOT = path.resolve(process.env.FL_ROOT || fileURLToPath(new URL('..', import.meta.url)));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

let browser, server, base;
before(async () => {
  server = createServer(async (q, r) => {
    const p = path.join(ROOT, path.normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { const b = await readFile(p); r.setHeader('content-type', MIME[path.extname(p)] || 'text/plain'); r.end(b); }
    catch { r.statusCode = 404; r.end(); }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); server?.closeAllConnections(); server?.close(); });

// 假的 FLSync：介面和 src/sync.js 相同；沒登入時寫入無效，也和真的一樣。
// fake.login(uid) 登入；fake.snap(list, fromCache, pending) 模擬雲端回報；fake.calls 是收到的寫入。
const FAKE = `(() => {
  let uid = null; const calls = [];
  const rec = k => (...a) => { if (!uid) return; calls.push([k, ...JSON.parse(JSON.stringify(a))]); };
  window.FLSync = { start(cfg, h) {
    window.fake = { calls, h,
      login(u) { uid = u; h.onUser(u ? { uid: u, email: u + '@example.com' } : null); },
      snap(list, fromCache = false, pending = false) { h.onEntries(JSON.parse(JSON.stringify(list)), fromCache, pending); },
      added: () => calls.flatMap(c => c[0] === 'add' ? [c[1]] : c[0] === 'addMany' ? c[1] : []),
      deleted: () => calls.filter(c => c[0] === 'del').map(c => c[1]) };
    return { get user() { return uid; }, add: rec('add'), del: rec('del'), addMany: async l => rec('addMany')(l),
      saveCats: rec('saveCats'), saveProfile: rec('saveProfile'), saveCover: rec('saveCover'), out: () => window.fake.login(null),
      google: async () => {}, emailIn: async () => {}, emailUp: async () => {}, reset: async () => {} };
  } };
})();`;

export const NOW = '2026-12-25T21:00:00+08:00';
const seedScript = s => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in s) localStorage['flipledger.' + k] = JSON.stringify(s[k]); } };

// opt: store 初始 localStorage（不含前綴）、sync 'fake'|'none'、now 目前時間、viewport
export async function open(t, opt = {}) {
  const ctx = await browser.newContext({ viewport: opt.viewport || { width: 1366, height: 768 }, timezoneId: 'Asia/Taipei', locale: 'zh-TW', serviceWorkers: 'block' });
  t.after(() => ctx.close());
  ctx.errors = [];
  // 不連外網，也不碰真的 Firebase
  await ctx.route(u => !u.href.startsWith(base), r => r.abort());
  await ctx.route('**/cloud.js*', r => opt.sync === 'fake' ? r.fulfill({ contentType: 'text/javascript', body: FAKE }) : r.abort());
  await ctx.route('**/version.txt*', r => r.fulfill({ body: '' }));
  await ctx.addInitScript(seedScript, opt.store || {});
  const page = await newTab(ctx, opt.now);
  if (opt.sync === 'fake') await page.waitForFunction(() => window.fake);
  return page;
}
export async function newTab(ctx, now = NOW) {
  const page = await ctx.newPage();
  page.on('pageerror', e => ctx.errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.clock.setFixedTime(new Date(now));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.getElementById('loading'));
  return page;
}
// 空白頁加上一段腳本，外網全擋；測 sync.js 用
export async function openLab(t, js) {
  const ctx = await browser.newContext(); t.after(() => ctx.close());
  await ctx.route('**/*', r => r.request().url() === base + 'lab' ? r.fulfill({ contentType: 'text/html', body: '<!doctype html><script src="lab.js"></script>' })
    : r.request().url() === base + 'lab.js' ? r.fulfill({ contentType: 'text/javascript; charset=utf-8', body: js }) : r.abort());
  const page = await ctx.newPage(); await page.goto(base + 'lab'); return page;
}
export const E = (id, date, amount = 100, o = {}) => ({ id, date, time: '12:00', category: '午餐', note: id, amount, type: '支出', ...o });
export const stored = (page, k = 'entries') => page.evaluate(k => JSON.parse(localStorage['flipledger.' + k] ?? 'null'), k);
export const ids = async page => (await stored(page)).map(e => e.id).sort();
export const notes = async page => (await stored(page)).map(e => e.note).sort();
export const list = page => page.locator('#list li:not(.none) .n').evaluateAll(a => a.map(x => x.firstChild.data));
// 直接改值並送出 submit，不受翻頁動畫影響
export async function add(page, amount, note, date) {
  if (date) await setDate(page, date);
  await page.fill('#amt', String(amount)); await page.fill('#note', note);
  await page.locator('#save').evaluate(b => b.click());
}
export const setDate = (page, d) => page.locator('#dt').evaluate((el, d) => { el.value = d; el.dispatchEvent(new Event('change', { bubbles: true })); }, d);
export const click = (page, sel) => page.locator(sel).evaluate(b => b.click());
export async function del(page, id) { await click(page, `[data-del="${id}"]`); await click(page, `[data-del="${id}"]`); }
export const importCSV = async (page, text) => {
  await page.evaluate(() => { document.getElementById('smsg').textContent = ''; });
  await page.setInputFiles('#csv', { name: 'a.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
  await page.waitForFunction(() => document.getElementById('smsg').textContent);
  return page.textContent('#smsg');
};
