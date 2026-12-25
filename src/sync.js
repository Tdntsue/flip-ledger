// 翻書記帳本：Firebase 登入與雲端同步（打包成 ../flip-ledger/sync.js）
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
  setPersistence, browserLocalPersistence
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, deleteDoc, writeBatch
} from 'firebase/firestore';

const ERR = {
  'auth/invalid-email': 'Email 格式不對',
  'auth/missing-password': '請輸入密碼',
  'auth/weak-password': '密碼至少要 6 個字',
  'auth/email-already-in-use': '這個 Email 已經註冊過，請直接登入',
  'auth/invalid-credential': 'Email 或密碼不對',
  'auth/wrong-password': 'Email 或密碼不對',
  'auth/user-not-found': '找不到這個帳號，請先註冊',
  'auth/too-many-requests': '嘗試太多次，請稍後再試',
  'auth/popup-blocked': '登入視窗被擋住了，請改用 Email 登入',
  'auth/popup-closed-by-user': '登入視窗被關掉了',
  'auth/cancelled-popup-request': '登入視窗被關掉了',
  'auth/network-request-failed': '網路連不上，請稍後再試',
  'auth/unauthorized-domain': '這個網址還沒加到 Firebase 的已授權網域',
  'auth/operation-not-allowed': 'Firebase 還沒開啟這種登入方式',
  'permission-denied': '雲端拒絕了這次存取，請登出再登入試試',
  'resource-exhausted': '雲端今天的用量滿了，紀錄先存在這台裝置',
  'invalid-argument': '這筆資料雲端存不下'
};
const msgOf = e => ERR[e && e.code] || ('發生錯誤：' + (e && (e.code || e.message) || e));

// Firestore 一份文件上限 1 MiB；封面太大時重新壓縮，不然會被雲端拒收
const COVER_MAX = 1000000;
async function fitCover(img) {
  if (img.length <= COVER_MAX) return img;
  const im = new Image(); im.src = img; await im.decode();
  const c = document.createElement('canvas');
  for (let scale = 1, q = .8; ; q > .6 ? q -= .1 : scale *= .8) {
    c.width = Math.round(im.width * scale); c.height = Math.round(im.height * scale);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const out = c.toDataURL('image/jpeg', q);
    if (out.length <= COVER_MAX) return out;
  }
}

window.FLSync = {
  start(config, h) {
    // h: { onUser(user|null), onEntries(list, fromCache, hasPending),
    //      onProfile({cats,title,label,owner}；雲端確定沒有時是 {}), onCover(img；雲端確定沒有時是 undefined), onError(msg) }
    const app = initializeApp(config);
    const auth = getAuth(app);
    setPersistence(auth, browserLocalPersistence).catch(() => {});
    let db;
    try {
      db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch (e) { db = initializeFirestore(app, {}); }
    let uid = null, unsubs = [], coverSeq = 0;
    const stop = () => { unsubs.forEach(u => u()); unsubs = []; };
    const ent = id => doc(db, 'users', uid, 'entries', String(id));
    const fail = e => h.onError(msgOf(e));
    // 監聽出錯後 Firestore 不會自己恢復：隔 30 秒重新監聽，一直失敗就拉長到 10 分鐘
    const listen = (ref, cb) => {
      let off, timer, wait = 30000;
      const go = () => {
        off = onSnapshot(ref, { includeMetadataChanges: true }, s => { if (!s.metadata.fromCache) wait = 30000; cb(s); }, e => {
          fail(e); timer = setTimeout(go, wait); wait = Math.min(wait * 2, 600000);
        });
      };
      go();
      unsubs.push(() => { off && off(); clearTimeout(timer); });
    };
    // 單一文件：「快取裡沒有」不等於「雲端沒有」，等伺服器確認才回報，而且一次登入只回報一次，
    // 免得離線時用這台的預設值蓋掉雲端的設定
    const listenDoc = (ref, cb) => {
      let told = false;
      listen(ref, s => {
        if (s.exists()) cb(s.data());
        else if (!s.metadata.fromCache && !told) { told = true; cb(null); }
      });
    };
    onAuthStateChanged(auth, user => {
      stop(); uid = user ? user.uid : null; coverSeq++;
      h.onUser(user ? { uid: user.uid, email: user.email, name: user.displayName } : null);
      if (!user) return;
      listen(collection(db, 'users', uid, 'entries'), s =>
        h.onEntries(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata.fromCache, s.metadata.hasPendingWrites));
      listenDoc(doc(db, 'users', uid), d => h.onProfile(d || {}));
      listenDoc(doc(db, 'users', uid, 'meta', 'cover'), d => h.onCover(d ? d.img || '' : undefined));
    });
    const clean = e => {
      const o = { date: e.date || '', time: e.time || '', category: e.category || '其他', note: e.note || '', amount: +e.amount || 0, type: e.type === '收入' ? '收入' : '支出' };
      return o;
    };
    return {
      get user() { return uid; },
      google: () => signInWithPopup(auth, new GoogleAuthProvider()).catch(e => { throw msgOf(e); }),
      emailIn: (em, pw) => signInWithEmailAndPassword(auth, em, pw).catch(e => { throw msgOf(e); }),
      emailUp: (em, pw) => createUserWithEmailAndPassword(auth, em, pw).catch(e => { throw msgOf(e); }),
      reset: em => sendPasswordResetEmail(auth, em).catch(e => { throw msgOf(e); }),
      out: () => signOut(auth),
      // 寫入不等伺服器回應：離線時先存在本機，連上後自動上傳。沒登入時不寫，add、del 回傳 false
      add: e => { if (!uid) return false; setDoc(ent(e.id), clean(e)).catch(fail); return true; },
      del: id => { if (!uid) return false; deleteDoc(ent(id)).catch(fail); return true; },
      // 每批都要馬上送出：commit 要等伺服器回應才完成，離線時若一批等一批，400 筆以後的會不見
      addMany: async list => {
        if (!uid) return false;
        const jobs = [];
        for (let i = 0; i < list.length; i += 400) {
          const b = writeBatch(db);
          list.slice(i, i + 400).forEach(e => b.set(ent(e.id), clean(e)));
          jobs.push(b.commit().catch(fail));
        }
        await Promise.all(jobs);
        return true;
      },
      saveCats: c => { if (!uid) return; setDoc(doc(db, 'users', uid), { cats: c }, { merge: true }).catch(fail); },
      saveProfile: o => { if (!uid) return; setDoc(doc(db, 'users', uid), o, { merge: true }).catch(fail); },
      // 封面另外存一份文件（圖片較大）；'' 代表用預設封面
      saveCover: async img => {
        if (!uid) return;
        const ref = doc(db, 'users', uid, 'meta', 'cover'), n = ++coverSeq;
        try {
          const fit = await fitCover(img || '');
          if (n === coverSeq) await setDoc(ref, { img: fit }); // 壓縮期間又換了封面或帳號就作廢
        } catch (e) { fail(e); }
      }
    };
  }
};
