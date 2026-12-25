// src/sync.js 本身。登入換成假的；Firestore 用真的 SDK 但斷網，或用假的來模擬伺服器回應
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { openLab, E } from './helper.mjs';

const SRC = path.resolve(process.env.FL_SYNC || fileURLToPath(new URL('../src/sync.js', import.meta.url)));
const AUTH = `let cb; export const getAuth = () => ({}), setPersistence = async () => {}, browserLocalPersistence = 0;
export const onAuthStateChanged = (a, f) => { cb = f; window.login = u => f(u ? { uid: u } : null); };
export class GoogleAuthProvider {}
export const signInWithPopup = 0, signInWithEmailAndPassword = 0, createUserWithEmailAndPassword = 0, sendPasswordResetEmail = 0, signOut = 0;`;
const STORE = `window.subs = []; window.writes = [];
export const initializeFirestore = () => ({}), persistentLocalCache = () => 0, persistentMultipleTabManager = () => 0;
export const collection = (d, ...p) => p.join('/'), doc = collection;
export const onSnapshot = (ref, ...a) => { const [cb, err] = typeof a[0] === 'function' ? a : a.slice(1); const s = { ref, cb, on: true, err(e) { s.on = false; err(e); } }; subs.push(s); return () => { s.on = false; }; };
export const setDoc = async (ref, v) => { writes.push([ref, v]); }, deleteDoc = async ref => { writes.push([ref, null]); };
export const writeBatch = () => ({ set() {}, commit: async () => {} });`;
const bundle = async fakes => (await build({
  entryPoints: [SRC], bundle: true, write: false, format: 'iife', logLevel: 'error',
  nodePaths: [fileURLToPath(new URL('../node_modules', import.meta.url))],
  plugins: [{ name: 'fake', setup(b) {
    b.onResolve({ filter: /^firebase\// }, a => fakes[a.path] ? { path: a.path, namespace: 'fake' } : null);
    b.onLoad({ filter: /.*/, namespace: 'fake' }, a => ({ contents: fakes[a.path] }));
  } }]
})).outputFiles[0].text;
const real = bundle({ 'firebase/auth': AUTH }), fake = bundle({ 'firebase/auth': AUTH, 'firebase/firestore': STORE });

const start = p => p.evaluate(() => {
  window.got = { entries: [], profile: [], cover: [], error: [] };
  window.api = FLSync.start({ apiKey: 'x', projectId: 'demo-offline', appId: 'x' }, {
    onUser() {}, onEntries: (l, c, w) => got.entries.push([l.length, c, w]), onProfile: d => got.profile.push(d),
    onCover: i => got.cover.push(i === undefined ? 'none' : i), onError: m => got.error.push(m) });
});
const lab = async (t, js) => { const p = await openLab(t, await js); await start(p); return p; };
const last = p => p.evaluate(() => got.entries.at(-1));

describe('sync.js（真的 Firestore，離線）', { concurrency: 4 }, () => {
  it('離線匯入 900 筆，全部都留得住，重新開啟也在', async t => {
    const p = await lab(t, real);
    await p.evaluate(l => { login('u'); api.addMany(l); }, Array.from({ length: 900 }, (_, i) => E('e' + i, '2026-12-01')));
    await p.waitForFunction(() => got.entries.at(-1)?.[0] === 900);
    assert.deepEqual(await last(p), [900, true, true]);
    await p.reload(); await start(p); await p.evaluate(() => login('u'));
    await p.waitForFunction(() => got.entries.at(-1)?.[0]); assert.deepEqual(await last(p), [900, true, true]);
  });
  it('離線且沒有快取時，不會誤報雲端沒有設定或封面', async t => {
    const p = await lab(t, real); await p.evaluate(() => login('u'));
    await p.waitForFunction(() => got.entries.length, null, { timeout: 15000 }); await p.waitForTimeout(500);
    assert.deepEqual(await p.evaluate(() => [got.profile, got.cover]), [[], []]);
  });
  it('太大的封面會壓到 Firestore 收得下', async t => {
    const p = await lab(t, real);
    const n = await p.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 900; c.height = 1273; const x = c.getContext('2d'), d = x.createImageData(900, 1273);
      for (let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(new Uint8Array(d.data.buffer, i, Math.min(65536, d.data.length - i)));
      for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255;
      x.putImageData(d, 0, 0); const img = c.toDataURL('image/jpeg', .86); login('u'); api.saveCover(img); return img.length;
    });
    assert.ok(n > 1048576, '測試圖要超過上限：' + n);
    await p.waitForFunction(() => got.cover.some(x => x.length > 100));
    const m = await p.evaluate(() => got.cover.at(-1).length); assert.ok(m < 1048000, '送出 ' + m);
  });
});
describe('sync.js（假的 Firestore）', { concurrency: 4 }, () => {
  const meta = { fromCache: false, hasPendingWrites: false };
  it('沒登入時 add、del 回傳 false；欄位不全的紀錄也送得出去', async t => {
    const p = await lab(t, fake);
    assert.deepEqual(await p.evaluate(() => [api.add({ id: 'a' }), api.del('a')]), [false, false]);
    await p.evaluate(() => { login('u'); api.add({ id: 'a', amount: '5' }); });
    assert.deepEqual(await p.evaluate(() => writes), [['users/u/entries/a', { date: '', time: '', category: '其他', note: '', amount: 5, type: '支出' }]]);
  });
  it('雲端確定沒有設定時只回報一次', async t => {
    const p = await lab(t, fake);
    await p.evaluate(m => { login('u'); for (const s of subs.slice(1)) for (const c of [true, false, false]) s.cb({ exists: () => false, metadata: { ...m, fromCache: c } }); }, meta);
    assert.deepEqual(await p.evaluate(() => [got.profile, got.cover]), [[{}], ['none']]);
  });
  it('監聽出錯會重新監聽，登出後就不再重試', async t => {
    const p = await openLab(t, await fake); await p.clock.install(); await start(p);
    await p.evaluate(() => { login('u'); subs[0].err({ code: 'resource-exhausted' }); });
    assert.equal(await p.evaluate(() => got.error.length), 1);
    await p.clock.runFor(31000); assert.equal(await p.evaluate(() => subs.length), 4);
    await p.evaluate(() => { subs[3].err({ code: 'resource-exhausted' }); login(null); });
    await p.clock.runFor(120000); assert.deepEqual(await p.evaluate(() => [subs.length, subs.some(s => s.on)]), [4, false]);
  });
});
