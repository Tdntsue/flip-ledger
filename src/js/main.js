// 進入點：把各模組接起來。
import { alignPanel, initBook, renderBook } from './book.js';
import { TODAY, toDateString } from './dates.js';
import { drawDayList, initDayList } from './day-list.js';
import { $, selectDate } from './dom.js';
import { initEntryForm } from './entry-form.js';
import { COVER_PAGE } from './pages.js';
import { initSettings } from './settings.js';
import { initSync } from './sync-panel.js';

selectDate(TODAY);
initBook({ onDateShown: drawDayList });
initEntryForm();
initDayList();
initSettings();
renderBook({ page: COVER_PAGE });
$('loading').remove();
alignPanel(); // 拿掉載入字樣後書本會往上移
initSync();

// 跨過午夜後回到 App，自動換成新的一天；正在輸入時不打斷
document.addEventListener('visibilitychange', () => {
  const isNewDay = toDateString(new Date()) !== TODAY;
  const isTyping = $('amt').value || $('note').value;
  if (!document.hidden && isNewDay && !isTyping) location.reload();
});
