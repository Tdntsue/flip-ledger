// 日期工具。日期一律用 'YYYY-MM-DD'、月份用 'YYYY-MM' 的本地時間字串。
export const pad2 = n => String(n).padStart(2, '0');

export const toDateString = date => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
export const toTimeString = date => `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

// 開啟 App 當下的日期；跨過午夜後由 main.js 重新載入頁面來更新
export const TODAY = toDateString(new Date());
export const THIS_MONTH = TODAY.slice(0, 7);

export const monthOf = date => date.slice(0, 7);
export const dayOf = date => +date.slice(8);

/** '2026-12-05' → '12/5' */
export const shortDate = date => `${+date.slice(5, 7)}/${dayOf(date)}`;

export function splitMonth(month) {
  return { year: +month.slice(0, 4), monthNo: +month.slice(5, 7) };
}

export const daysInMonth = (year, monthNo) => new Date(year, monthNo, 0).getDate();

export function addMonths(month, count) {
  const { year, monthNo } = splitMonth(month);
  return monthOf(toDateString(new Date(year, monthNo - 1 + count, 1)));
}

export function previousDay(date) {
  const [year, monthNo, day] = date.split('-').map(Number);
  return toDateString(new Date(year, monthNo - 1, day - 1));
}

export const isDateString = value => /^\d{4}-\d\d-\d\d$/.test(value);

/** 接受 2026/1/5、2026.1.5 等寫法；看不懂或日期不存在時回傳空字串。 */
export function normalizeDate(value) {
  const match = String(value).trim().match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (!match) return '';
  const [year, monthNo, day] = match.slice(1).map(Number);
  const exists = monthNo >= 1 && monthNo <= 12 && day >= 1 && day <= daysInMonth(year, monthNo);
  return exists ? `${match[1]}-${pad2(monthNo)}-${pad2(day)}` : '';
}

export function normalizeTime(value) {
  const match = String(value).trim().match(/^(\d{1,2}):(\d{2})/);
  return match ? `${pad2(match[1])}:${match[2]}` : '';
}
