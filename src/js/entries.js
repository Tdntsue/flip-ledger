// 帳目資料的純函式。entry 欄位：id, date, time, category, note, amount, type
export const EXPENSE = '支出';
export const INCOME = '收入';
export const TYPES = [EXPENSE, INCOME];

export const isIncome = entry => entry.type === INCOME;

export const newId = () => `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

const sortKey = entry => entry.date + (entry.time || '');
export const byDateTime = (a, b) => sortKey(a).localeCompare(sortKey(b));

export const entriesOfMonth = (entries, month) => entries.filter(entry => entry.date && entry.date.startsWith(month));

export const entriesOfDay = (entries, date) => entries
  .filter(entry => entry.date === date)
  .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

/** 不看 id，內容完全相同就視為同一筆（CSV 匯入與首次同步去重用） */
export const dedupeKey = entry =>
  [entry.date, entry.time || '', entry.category, entry.note || '', +entry.amount, entry.type].join('|');

/** candidates 之中，existing 還沒有的那些 */
export function missingFrom(existing, candidates) {
  const known = new Set(existing.map(dedupeKey));
  return candidates.filter(entry => !known.has(dedupeKey(entry)));
}
