// 翻書區：建立 PageFlip、翻頁、換月，以及書頁與日期欄位的連動。
import { addMonths, dayOf, monthOf, pad2, shortDate, THIS_MONTH, TODAY } from './dates.js';
import { $, cssFlag, selectDate, selectedDate } from './dom.js';
import { entriesOfMonth } from './entries.js';
import { summarizeMonth } from './month.js';
import { dayOfPage, pageLabels, pageOfDay, renderPages, wrapUpPage } from './pages.js';
import { showMonth, state } from './state.js';

let flipBook = null;
let labels = [];
let lastDay = 0; // 目前這本書有幾天的頁面
let signature = ''; // 上次畫出來的內容，相同就不重畫
let spread = []; // 電腦版雙頁時左右兩天的日期；不是兩天並排時為空
let onDateShown = () => {}; // 選定日期或書頁內容變了，通知記帳面板重畫清單

/* ---- 畫書 ---- */

const contentSignature = () => state.month + state.showLabel + state.coverTitle
  + (state.coverImage || '').length + JSON.stringify(entriesOfMonth(state.entries, state.month));

/**
 * 重畫整本書。
 * page：要停在哪一頁；不給就留在目前頁，而且內容沒變時不重畫（force 可強制）。
 */
export function renderBook({ page, force = false } = {}) {
  const newSignature = contentSignature();
  if (page === undefined && !force && flipBook && newSignature === signature) return;
  signature = newSignature;

  const targetPage = page ?? (flipBook ? flipBook.getCurrentPageIndex() : 0);
  destroyFlipBook();

  const month = summarizeMonth(state.entries, state.month, TODAY);
  const pages = renderPages(month, state);
  labels = pageLabels(month);
  lastDay = month.lastDay;
  $('mon').textContent = `${month.year} 年 ${month.monthNo} 月`;

  const wrap = $('wrap');
  wrap.innerHTML = '<div id="book"></div>';
  const book = wrap.firstChild;
  book.innerHTML = pages.join('');
  flipBook = createFlipBook(book, Math.min(Math.max(targetPage, 0), pages.length - 1));

  placeBook(flipBook.getCurrentPageIndex());
  // 沒指定頁數代表只是內容更新，不要動使用者選好的日期
  onPageShown(flipBook.getCurrentPageIndex(), { keepDate: page === undefined });
  fitDays();
}

/** 單雙頁由 CSS 決定（layout.css 的 --desk、--pages）。PageFlip 看 minWidth：區塊寬不到兩倍就用單頁 */
function layoutSettings() {
  return {
    minWidth: cssFlag('--pages', '2') ? 1 : 4000,
    maxWidth: 4000,
    disableFlipByClick: cssFlag('--desk', '1')
  };
}

function createFlipBook(book, startPage) {
  const flip = new St.PageFlip(book, {
    width: 420,
    height: 594,
    size: 'stretch',
    minHeight: 1,
    maxHeight: 4000,
    ...layoutSettings(),
    startPage,
    showCover: true,
    usePortrait: true,
    maxShadowOpacity: .45,
    flippingTime: matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : 800,
    mobileScrollSupport: false
  });
  flip.loadFromHTML(book.querySelectorAll('.page'));

  let shownPage = flip.getCurrentPageIndex();
  let shownOrientation = flip.getOrientation();
  const settle = () => {
    if (flip !== flipBook) return; // 已經被換掉的舊書，遲到的事件不算
    const page = flip.getCurrentPageIndex();
    const samePlace = page === shownPage && flip.getOrientation() === shownOrientation;
    shownPage = page;
    shownOrientation = flip.getOrientation();
    placeBook(page);
    onPageShown(page, { keepDate: samePlace });
  };
  flip.on('flip', settle);
  flip.on('changeOrientation', settle);
  // 一開始翻就先移動，書才會邊翻邊滑到定位
  flip.on('changeState', ({ data: phase }) => {
    if (flip !== flipBook) return;
    if (phase === 'flipping') {
      placeBook(flipTarget());
    } else if (phase === 'user_fold') {
      queueMicrotask(() => {
        const target = flipTarget();
        if (!isOuterCover(target)) placeBook(target);
      });
    } else if (phase === 'read') {
      placeBook(flip.getCurrentPageIndex());
    }
  });
  return flip;
}

function destroyFlipBook() {
  if (!flipBook) return;
  try {
    flipBook.destroy();
  } catch {
    // 舊書清不乾淨也沒關係，接下來會整個換掉
  }
}

/* ---- 版面 ---- */

const isOuterCover = page => page <= 0 || page === labels.length - 1;

/** 雙頁闔上時只剩封面或封底一頁：標在 #wrap 上，由 CSS 移到中間 */
function placeBook(page) {
  let side = '';
  if (page <= 0) side = 'front';
  else if (isOuterCover(page)) side = 'back';
  $('wrap').dataset.at = side;
}

/** 正在翻的這一下會停在哪個跨頁（該跨頁的第一頁） */
function flipTarget() {
  const calculation = flipBook.getFlipController().getCalculation();
  if (!calculation) return flipBook.getCurrentPageIndex();
  const isForward = calculation.getDirection() === 0;
  const target = flipBook.getPageCollection().getCurrentSpreadIndex() + (isForward ? 1 : -1);
  return flipBook.getOrientation() === 'landscape' ? Math.max(0, 2 * target - 1) : target;
}

/** 書的空間變了（視窗縮放、轉向、字型載入）：重算大小；手機轉向時留在原本那一天 */
function fitBookToSpace() {
  if (!flipBook) return;
  const orientation = flipBook.getOrientation();
  const date = selectedDate();
  const page = pageOfDay(dayOf(date));
  const isShown = spread.includes(date)
    || (monthOf(date) === state.month && flipBook.getCurrentPageIndex() === page);
  Object.assign(flipBook.getSettings(), layoutSettings());
  flipBook.update();
  if (isShown && orientation !== flipBook.getOrientation()) {
    selectDate(date);
    flipBook.turnToPage(page);
    onPageShown(flipBook.getCurrentPageIndex());
  }
}

const MIN_FONT_SCALE = .45;
const FONT_STEP = .05;

/** 一天紀錄太多時自動縮小字，避免超出頁面 */
function fitDays() {
  const wrap = $('wrap');
  const dayPages = [...wrap.querySelectorAll('.page.day')];
  const visiblePage = [...wrap.querySelectorAll('.page')].find(page => page.offsetWidth > 0);
  if (!visiblePage || !dayPages.length) return;

  // 沒翻到的頁面量不到尺寸，所以複製到畫面外同樣大小的頁面裡量
  const ruler = document.createElement('div');
  ruler.className = 'page day';
  ruler.style.cssText = `position:fixed;left:-9999px;top:0;width:${visiblePage.offsetWidth}px;height:${visiblePage.offsetHeight}px;visibility:hidden`;
  document.body.append(ruler);
  for (const page of dayPages) {
    const rows = page.querySelector('.rows');
    if (!rows) continue;
    rows.style.fontSize = '';
    ruler.innerHTML = page.querySelector('.in').outerHTML;
    const scale = fittingScale(ruler.firstChild);
    page.classList.toggle('dense', scale < 1);
    if (scale < 1) rows.style.fontSize = `${scale}em`;
  }
  ruler.remove();
}

/** 逐步縮小 inner 裡的紀錄直到放得下，回傳最後的倍率 */
function fittingScale(inner) {
  const rows = inner.querySelector('.rows');
  let scale = 1;
  while (scale > MIN_FONT_SCALE && overflows(inner, rows)) {
    scale -= FONT_STEP;
    rows.style.fontSize = `${scale}em`;
  }
  return scale;
}

function overflows(inner, rows) {
  const column = inner.querySelector('.rc');
  if (column.scrollHeight > column.clientHeight + 1) return true;
  const bottomOf = element => element.getBoundingClientRect().bottom;
  const contentBottom = bottomOf(inner) - parseFloat(getComputedStyle(inner).paddingBottom);
  return bottomOf(inner.querySelector('.band')) > contentBottom + 1
    || bottomOf(rows.lastElementChild) > bottomOf(column) - 4;
}

/* ---- 書頁與日期欄位連動 ---- */

function onPageShown(page, { keepDate = false } = {}) {
  $('pg').textContent = labels[page] ?? '';

  const isLandscape = flipBook.getOrientation() === 'landscape';
  const dates = (isLandscape ? [page, page + 1] : [page])
    .map(dayOfPage)
    .filter(day => day >= 1 && day <= lastDay)
    .map(day => `${state.month}-${pad2(day)}`);
  spread = dates.length === 2 ? dates : [];
  drawSpreadButtons();

  if (!keepDate && dates.length && !dates.includes(selectedDate())) {
    selectDate(dates.includes(TODAY) ? TODAY : dates[0]);
  }
  onDateShown();
}

function drawSpreadButtons() {
  const box = $('spread');
  box.hidden = !spread.length;
  box.innerHTML = spread
    .map((date, i) => `<button type="button" data-sd="${date}">${i ? '右頁' : '左頁'} ${shortDate(date)}</button>`)
    .join('');
}

/** 標出雙頁中目前選到的那一天 */
export function highlightDate(date) {
  for (const button of $('spread').querySelectorAll('[data-sd]')) {
    button.classList.toggle('on', button.dataset.sd === date);
  }
  for (const page of $('wrap').querySelectorAll('.page.day[data-day]')) {
    page.classList.toggle('sel', spread.length > 0 && page.dataset.day === date);
  }
}

function pickDate(date) {
  selectDate(date);
  onDateShown();
}

/* ---- 翻頁與換月 ---- */

/** 重畫並停在某一天（會切到那個月） */
export function renderAtDate(date) {
  showMonth(monthOf(date));
  renderBook({ page: pageOfDay(dayOf(date)) });
}

/** 翻到某一天；同一個月內用翻頁動畫 */
export function goToDate(date) {
  if (monthOf(date) !== state.month) renderAtDate(date);
  else flipBook.flip(pageOfDay(dayOf(date)));
}

function changeMonth(count) {
  showMonth(addMonths(state.month, count));
  selectDate(state.month === THIS_MONTH ? TODAY : `${state.month}-01`);
  renderAtDate(selectedDate());
}

function goToToday() {
  if (state.month !== THIS_MONTH) {
    selectDate(TODAY);
    renderAtDate(TODAY);
    return;
  }
  goToDate(TODAY);
}

export function initBook({ onDateShown: listener }) {
  onDateShown = listener;

  $('pm').onclick = () => changeMonth(-1);
  $('nm').onclick = () => changeMonth(1);
  $('prev').onclick = () => flipBook.flipPrev();
  $('next').onclick = () => flipBook.flipNext();
  $('towrap').onclick = () => flipBook.flip(wrapUpPage(lastDay));
  $('today').onclick = goToToday;

  // 用 capture 搶在 PageFlip 之前處理，點月總覽的日期才不會變成翻頁
  $('wrap').addEventListener('click', event => {
    const dayBar = event.target.closest('[data-go]');
    if (dayBar) {
      event.stopPropagation();
      flipBook.flip(+dayBar.dataset.go);
      return;
    }
    const page = event.target.closest('.page.day[data-day]');
    if (page && spread.includes(page.dataset.day)) pickDate(page.dataset.day);
  }, true);

  $('spread').onclick = event => {
    const button = event.target.closest('[data-sd]');
    if (button) pickDate(button.dataset.sd);
  };

  addEventListener('keydown', event => {
    if (event.target.closest('input,dialog')) return;
    if (event.key === 'ArrowRight') flipBook.flipNext();
    if (event.key === 'ArrowLeft') flipBook.flipPrev();
  });
  // 視窗沒變、但字型載入後書的空間也會變，所以看 #wrap 本身而不是 resize
  new ResizeObserver(fitBookToSpace).observe($('wrap'));

  // 字型載入後字寬會變，要重新量一次
  document.fonts.ready.then(fitDays);
}
