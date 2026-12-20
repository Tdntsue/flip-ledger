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
  'auth/operation-not-allowed': 'Firebase 還沒開啟這種登入方式'
};
const msgOf = e => ERR[e && e.code] || ('發生錯誤：' + (e && (e.code || e.message) || e));

window.FLSync = {
  start(config, h) {
    // h: { onUser(user|null), onEntries(list, fromCache, hasPending), onCats(obj|null), onError(msg) }
    const app = initializeApp(config);
    const auth = getAuth(app);
    setPersistence(auth, browserLocalPersistence).catch(() => {});
    let db;
    try {
      db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch (e) { db = initializeFirestore(app, {}); }
    let uid = null, unsubs = [];
    const stop = () => { unsubs.forEach(u => u()); unsubs = []; };
    const ent = id => doc(db, 'users', uid, 'entries', id);
    onAuthStateChanged(auth, user => {
      stop(); uid = user ? user.uid : null;
      h.onUser(user ? { uid: user.uid, email: user.email, name: user.displayName } : null);
      if (!user) return;
      unsubs.push(onSnapshot(collection(db, 'users', uid, 'entries'), { includeMetadataChanges: true }, s => {
        h.onEntries(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata.fromCache, s.metadata.hasPendingWrites);
      }, e => h.onError(msgOf(e))));
      unsubs.push(onSnapshot(doc(db, 'users', uid), s => {
        h.onProfile(s.exists() ? s.data() : {});
      }, e => h.onError(msgOf(e))));
      unsubs.push(onSnapshot(doc(db, 'users', uid, 'meta', 'cover'), s => {
        h.onCover(s.exists() ? (s.data().img || '') : undefined);
      }, e => h.onError(msgOf(e))));
    });
    const clean = e => {
      const o = { date: e.date, time: e.time || '', category: e.category || '其他', note: e.note || '', amount: +e.amount || 0, type: e.type === '收入' ? '收入' : '支出' };
      return o;
    };
    return {
      get user() { return uid; },
      google: () => signInWithPopup(auth, new GoogleAuthProvider()).catch(e => { throw msgOf(e); }),
      emailIn: (em, pw) => signInWithEmailAndPassword(auth, em, pw).catch(e => { throw msgOf(e); }),
      emailUp: (em, pw) => createUserWithEmailAndPassword(auth, em, pw).catch(e => { throw msgOf(e); }),
      reset: em => sendPasswordResetEmail(auth, em).catch(e => { throw msgOf(e); }),
      out: () => signOut(auth),
      // 寫入不等伺服器回應：離線時先存在本機，連上後自動上傳
      add: e => { if (!uid) return; setDoc(ent(e.id), clean(e)).catch(x => h.onError(msgOf(x))); },
      del: id => { if (!uid) return; deleteDoc(ent(id)).catch(x => h.onError(msgOf(x))); },
      addMany: async list => {
        if (!uid) return;
        for (let i = 0; i < list.length; i += 400) {
          const b = writeBatch(db);
          list.slice(i, i + 400).forEach(e => b.set(ent(e.id), clean(e)));
          await b.commit().catch(x => h.onError(msgOf(x)));
        }
      },
      saveCats: c => { if (!uid) return; setDoc(doc(db, 'users', uid), { cats: c }, { merge: true }).catch(x => h.onError(msgOf(x))); },
      saveProfile: o => { if (!uid) return; setDoc(doc(db, 'users', uid), o, { merge: true }).catch(x => h.onError(msgOf(x))); },
      // 封面另外存一份文件（圖片較大）；'' 代表用預設封面
      saveCover: img => { if (!uid) return; setDoc(doc(db, 'users', uid, 'meta', 'cover'), { img: img || '' }).catch(x => h.onError(msgOf(x))); }
    };
  }
};
