// 書頁的 HTML 樣板（純函式：month.js 的統計結果 → 字串）。
import { bottomOrnament, dayDrawing, drawing, PAPER_CLIP, topOrnament } from './art.js';
import { DEFAULT_COVER } from './cover-art.js';
import { dayOf } from './dates.js';
import { escapeHtml, formatMoney } from './format.js';
import { quoteFor } from './quotes.js';

/* ---- 頁碼：封面 0、扉頁 1、每天各一頁、本月小結、月總覽、封底 ---- */
export const COVER_PAGE = 0;
export const ENDPAPER_PAGE = 1;
export const FIRST_DAY_PAGE = 2;
export const pageOfDay = day => FIRST_DAY_PAGE + day - 1;
export const dayOfPage = page => page - FIRST_DAY_PAGE + 1;
export const wrapUpPage = lastDay => pageOfDay(lastDay) + 1;

const MANY_DAYS = 14; // 超過這個天數，月總覽改成兩欄

/** 在＋、逗號、空白等處切段，讓備註只在這些地方換行 */
const wrapSegments = text => String(text || '')
  .split(/(?<=[＋+、，,／/ ])/)
  .filter(Boolean)
  .map(segment => `<span class="w">${escapeHtml(segment)}</span>`)
  .join('');

/* ---- 每日頁 ---- */

const entryRow = ({ category, note, time, inflow, amount }) =>
  `<li class="${inflow ? 'in-c' : ''}"><span class="nm"><span class="tg">${escapeHtml(category)}</span><span class="tx">${wrapSegments(note)}<span class="c">${escapeHtml(time)}</span></span></span><i></i><span class="a">${inflow ? '+' : ''}${formatMoney(amount)}</span></li>`;

function dayPage(month, day) {
  const { year, monthNo } = month;
  const isToday = day.day === month.todayDay;
  const body = day.rows.length
    ? `<ul class="rows">${day.rows.map(entryRow).join('')}</ul>`
    : '<div class="empty">這天沒有紀錄</div>';
  const income = day.income
    ? `<small style="font-size:.6em;color:#2f4a42">　收入 +${formatMoney(day.income)}</small>`
    : '';
  return `<div class="page day${isToday ? ' today' : ''}" data-day="${day.date}"><div class="in">${isToday ? PAPER_CLIP : ''}
   <div class="grid">
    <div class="lc"><div class="wk">${day.weekdayEn}</div><div class="dn">${day.day}</div><div class="zh">${monthNo}月 ${day.weekdayZh}</div><div class="xd">${dayDrawing(day.day)}</div>
     <div class="qt">${quoteFor(year, monthNo, day.day)}</div></div>
    <div class="rc"><div class="xs2">${topOrnament(day.day)}</div><div class="xl2">${bottomOrnament(day.day)}</div><h3>${year} / ${monthNo} / ${day.day}${isToday ? '　今天' : ''}</h3>${body}<div class="blank"></div></div>
   </div>
   <div class="band"><span>今日支出</span><i class="hl">${drawing('flake')}</i><b>NT$ ${formatMoney(day.spent)}${income}</b></div>
   <div class="pno">${day.day}</div></div></div>`;
}

/* ---- 本月小結 ---- */

const figure = (label, value, className = '') =>
  `<div${className && ` class="${className}"`}><small>${label}</small><b>${value}</b></div>`;

function categoryBars(categoryTotals) {
  if (!categoryTotals.length) return '';
  const largest = Math.max(...categoryTotals.map(([, total]) => total));
  const bars = categoryTotals.map(([category, total]) =>
    `<div class="br"><span>${escapeHtml(category)}</span><span class="t"><i style="width:${total / largest * 100}%"></i></span><span class="v">${formatMoney(total)}</span></div>`);
  return `<h3 class="ch">花最多的類別</h3>
  <div class="brs">${bars.join('')}</div>`;
}

function wrapUp(month) {
  const { monthNo, elapsedDays, biggest } = month;
  const average = Math.round(month.spent / elapsedDays);
  const biggestTip = biggest
    ? `<p class="tip">最大一筆：${monthNo}/${dayOf(biggest.date)} ${escapeHtml(biggest.note || biggest.category)}　${formatMoney(biggest.amount)} 元</p>`
    : '';
  return `<div class="page wrapup"><div class="in">
  <h2>本月小結</h2><div class="sub">到 ${monthNo}/${elapsedDays} 為止</div>
  <div class="kp">${figure('已花', formatMoney(month.spent))}${figure('平均每天', formatMoney(average), 'hi')}
  ${figure('收入', formatMoney(month.income))}${figure('有記帳的天數', `${month.recordedDays} / ${elapsedDays}`)}</div>
  ${categoryBars(month.categoryTotals)}
  ${biggestTip}
  <div class="pno">${month.lastDay + 1}</div></div></div>`;
}

/* ---- 月總覽 ---- */

function overview(month) {
  const { monthNo, lastDay, days } = month;
  const largest = Math.max(1, ...days.map(day => day.spent));
  const bars = days.map(({ day, rows, spent }) =>
    `<button class="br${rows.length ? '' : ' nope'}" data-go="${pageOfDay(day)}"><span>${day}日</span><span class="t"><i style="width:${spent / largest * 100}%"></i></span><span class="v">${rows.length ? formatMoney(spent) : '—'}</span></button>`);
  const tip = month.entryCount
    ? '點任一天就會翻到那一頁'
    : '這個月還沒有紀錄，用「記一筆」記下第一筆，或在「設定」匯入 CSV';
  return `<div class="page sum"><div class="in">
  <h2>${monthNo} 月總覽</h2><div class="sub">${monthNo}/1 – ${monthNo}/${lastDay}　共 ${month.entryCount} 筆</div>
  <div class="brs${days.length > MANY_DAYS ? ' two' : ''}" style="--rows:${Math.ceil(days.length / 2)}">${bars.join('')}</div>
  <p class="tip">${tip}</p><div class="pno">${lastDay + 2}</div></div></div>`;
}

/* ---- 封面、扉頁、封底 ---- */

function cover({ year }, { coverImage, coverTitle, showLabel }) {
  const label = showLabel
    ? `<div class="label"><div class="fr"><h2>${escapeHtml(coverTitle)}</h2><p>Notebook · ${year}</p></div></div>`
    : '';
  return `<div class="page cover" data-density="hard"><img src="${coverImage || DEFAULT_COVER}" alt="封面">${label}</div>`;
}

function endpaper({ year, monthNo }, { owner }) {
  const name = owner ? `<span class="own">${escapeHtml(owner)}</span>` : '＿＿＿＿';
  return `<div class="page end" data-density="hard"><div class="in"><span class="lt">${drawing('tree')}</span><div>這本屬於：${name}</div><div style="font-size:.8em;color:#8d897f">${year} · ${monthNo} 月</div></div></div>`;
}

const backCover = () =>
  `<div class="page end" data-density="hard"><div class="in"><span class="sl">${drawing('reindeer')}</span><div style="font-size:.85em">好好記帳，好好生活</div></div></div>`;

/* ---- 整本書 ---- */

/** profile 需要 coverImage、coverTitle、showLabel、owner */
export const renderPages = (month, profile) => [
  cover(month, profile),
  endpaper(month, profile),
  ...month.days.map(day => dayPage(month, day)),
  wrapUp(month),
  overview(month),
  backCover()
];

/** 各頁在下方工具列顯示的名稱，順序與 renderPages 相同 */
export const pageLabels = ({ monthNo, days }) => [
  '封面',
  '扉頁',
  ...days.map(day => `${monthNo}/${day.day} ${day.weekdayZh}`),
  '本月小結',
  `${monthNo} 月總覽`,
  '封底'
];
