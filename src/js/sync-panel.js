// 雲端同步：設定裡的登入區塊，以及把雲端資料接到本機。
// 實際的 Firebase 程式在 src/sync.js，載入後會提供 window.FLSync。
import { renderBook } from './book.js';
import { drawCategories } from './category-picker.js';
import { isCategories } from './categories.js';
import { cloud, connectCloud } from './cloud.js';
import { drawDayList } from './day-list.js';
import { $, showMessage, showSettingsMessage } from './dom.js';
import { missingFrom } from './entries.js';
import { reconcile } from './outbox.js';
import { escapeHtml } from './format.js';
import { applyCategories, applyCoverImage, applyEntries, applyProfile, DEFAULT_TITLE, pushProfile, state } from './state.js';
import { KEYS, readStored, writeStored } from './storage.js';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDsm6HPbc7pd13rjzKISXpnXyXwZ5PwdYM',
  authDomain: 'flip-ledger-44941.firebaseapp.com',
  projectId: 'flip-ledger-44941',
  storageBucket: 'flip-ledger-44941.firebasestorage.app',
  messagingSenderId: '440003150761',
  appId: '1:440003150761:web:5953f361e1b6cf99c2bab8'
};

let user = null; // 登入中的使用者；沒登入為 null
let awaitingFirstSnapshot = true; // 這次登入後，還沒收到伺服器的資料
let status = '';

/* ---- 登入區塊 ---- */

function showStatus(text) {
  status = text;
  $('syncst').textContent = user ? `☁ ${status}` : '';
}

function drawSyncPanel() {
  showStatus(status);
  if (!cloud.connected) {
    $('syncbox').innerHTML = '<p class="n">同步功能載入中…（需要網路）</p>';
  } else if (user) {
    drawAccount();
  } else {
    drawSignInForm();
  }
}

function drawAccount() {
  $('syncbox').innerHTML = `<p class="who">已登入：${escapeHtml(user.email || user.name || '')}</p><p class="n">手機和電腦用同一個帳號登入，資料就會自動同步。</p><div class="row"><button type="button" class="fb" id="sout">登出</button></div>`;
  $('sout').onclick = () => {
    cloud.signOut();
    showSettingsMessage('已登出，這台裝置上的資料還在，但不會再同步');
  };
}

function drawSignInForm() {
  $('syncbox').innerHTML = `<p class="n">登入後，手機和電腦的帳會自動同步。不登入也能照常使用。</p>
  <div class="row"><button type="button" class="fb pri" id="sg">用 Google 登入</button></div>
  <p class="n" style="margin-top:10px">或用 Email（iPhone 主畫面 App 若 Google 視窗跳不出來，請用這個）：</p>
  <input id="sem" type="email" autocomplete="username" placeholder="Email" aria-label="Email">
  <input id="spw" type="password" autocomplete="current-password" placeholder="密碼（至少 6 個字）" aria-label="密碼">
  <div class="row"><button type="button" class="fb pri" id="sin">登入</button><button type="button" class="fb" id="sup">註冊新帳號</button><button type="button" class="lnk" id="srs">忘記密碼</button></div>`;

  const email = () => $('sem').value.trim();
  const password = () => $('spw').value;
  // 失敗時 sync.js 丟出來的就是可以直接顯示的中文訊息
  const report = (request, successMessage) => request
    .then(() => successMessage && showSettingsMessage(successMessage))
    .catch(showSettingsMessage);

  $('sg').onclick = () => report(cloud.signInWithGoogle());
  $('sin').onclick = () => report(cloud.signIn(email(), password()));
  $('sup').onclick = () => report(cloud.signUp(email(), password()), '註冊成功，已登入');
  $('srs').onclick = () => {
    if (!email()) {
      showSettingsMessage('先在上面填 Email');
      return;
    }
    report(cloud.resetPassword(email()), '重設密碼的信已寄出，請到信箱收信');
  };
}

/* ---- 雲端傳來的資料 ---- */

/** 這台裝置第一次和這個帳號同步時，把雲端沒有的紀錄補上去；回傳合併後的清單 */
function mergeOnFirstSync(cloudEntries) {
  if (readStored(KEYS.syncedUid, '') === user.uid) return cloudEntries;
  const missing = missingFrom(cloudEntries, state.entries);
  writeStored(KEYS.syncedUid, user.uid); // 要先寫，下面的上傳才會進待送清單
  if (missing.length) {
    cloud.addEntries(missing);
    showSettingsMessage(`已把這台裝置上的 ${missing.length} 筆紀錄上傳到雲端`);
  } else {
    showSettingsMessage('同步完成');
  }
  return [...cloudEntries, ...missing];
}

const cloudHandlers = {
  onUser(newUser) {
    user = newUser;
    awaitingFirstSnapshot = true;
    status = '同步中…';
    drawSyncPanel();
    if (user) showSettingsMessage('已登入，正在同步…');
  },

  onEntries(cloudEntries, fromCache, hasPendingWrites) {
    if (fromCache) showStatus('離線或連線中');
    else showStatus(hasPendingWrites ? '上傳中…' : '已同步');

    const isFirst = awaitingFirstSnapshot && !fromCache;
    const { entries, pending } = reconcile(cloudEntries, { settled: !fromCache && !hasPendingWrites, isFirst });

    // 伺服器回應前，快取可能不完整：以本機紀錄為準
    const isKnownAccount = readStored(KEYS.syncedUid, '') === user.uid;
    if (awaitingFirstSnapshot && fromCache && (state.entries.length || !isKnownAccount)) return;

    if (isFirst) {
      awaitingFirstSnapshot = false;
      cloud.resend(pending);
    }
    applyEntries(isFirst ? mergeOnFirstSync(entries) : entries);
    renderBook();
    drawDayList();
  },

  onProfile(profile) {
    if (!isCategories(profile.cats)) {
      if (user) cloud.saveCategories(state.categories);
    } else if (JSON.stringify(profile.cats) !== JSON.stringify(state.categories)) {
      applyCategories(profile.cats);
      drawCategories();
    }

    if (profile.title === undefined) {
      if (user) pushProfile();
      return;
    }
    const title = profile.title || DEFAULT_TITLE;
    const label = profile.label !== false;
    const owner = profile.owner || '';
    if (title !== state.coverTitle || label !== state.showLabel || owner !== state.owner) {
      applyProfile({ title, label, owner });
      renderBook({ force: true });
    }
  },

  /** image 是 undefined 代表雲端從沒存過封面，'' 代表用預設封面 */
  onCover(image) {
    if (image === undefined) {
      if (user && state.coverImage) cloud.saveCover(state.coverImage);
      return;
    }
    if (image !== (state.coverImage || '')) {
      applyCoverImage(image);
      renderBook({ force: true });
    }
  },

  onError(message) {
    showStatus('同步有問題');
    showSettingsMessage(message);
    showMessage(message);
  }
};

function startSync() {
  if (cloud.connected || !window.FLSync) return;
  try {
    connectCloud(window.FLSync.start(FIREBASE_CONFIG, cloudHandlers));
  } catch {
    showSettingsMessage('同步功能啟動失敗');
  }
  drawSyncPanel();
}

export function initSync() {
  // sync.js 是非同步載入：先載好就直接啟動，還沒好就由它的 onload 呼叫
  window.__flsync = startSync;
  startSync();
  drawSyncPanel();
}
