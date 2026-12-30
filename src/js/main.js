// 進入點：把各模組接起來。
import { initBook, renderBook } from './book.js';
import { TODAY, toDateString } from './dates.js';
import { drawDayList, initDayList } from './day-list.js';
import { $, selectDate, selectedDate } from './dom.js';
import { initEntryForm } from './entry-form.js';
import { COVER_PAGE } from './pages.js';
import { initScanner } from './scanner.js';
import { initSettings } from './settings.js';
import { reloadEntries } from './state.js';
import { KEYS } from './storage.js';
import { initSync } from './sync-panel.js';

selectDate(TODAY);
initBook({ onDateShown: drawDayList });
initEntryForm();
initDayList();
initScanner();
initSettings();
renderBook({ page: COVER_PAGE });
$('loading').remove();
initSync();

// 跨過午夜後回到 App，自動換成新的一天；正在輸入時不打斷
document.addEventListener('visibilitychange', () => {
  const isNewDay = toDateString(new Date()) !== TODAY;
  const isTyping = $('amt').value || $('note').value;
  if (!document.hidden && isNewDay && !isTyping) location.reload();
});

// 一直開著沒離開過頁面的情況：過了午夜第一次要記帳時，把日期帶到新的一天（只帶一次）
let rolledOver = false;
$('f').addEventListener('focusin', () => {
  const today = toDateString(new Date());
  if (rolledOver || today === TODAY) return;
  rolledOver = true;
  if (selectedDate() !== TODAY) return;
  selectDate(today);
  drawDayList();
});

// 另一個分頁改了帳目：跟著更新，才不會之後用舊資料蓋回去
addEventListener('storage', event => {
  if (event.key !== KEYS.entries) return;
  reloadEntries();
  renderBook();
  drawDayList();
});
