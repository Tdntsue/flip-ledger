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

/**
 * 逐筆配對的去重器：existing 有幾筆相同的就只抵掉幾筆，
 * 這樣同一天兩筆一模一樣的帳（例如兩趟公車）都會留下。
 */
export function createMatcher(existing) {
  const counts = new Map();
  for (const entry of existing) {
    const key = dedupeKey(entry);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return entry => {
    const key = dedupeKey(entry);
    const left = counts.get(key) || 0;
    if (left) counts.set(key, left - 1);
    return left > 0;
  };
}

/** candidates 之中，existing 還沒有的那些 */
export function missingFrom(existing, candidates) {
  const ids = new Set(existing.map(entry => entry.id));
  const others = candidates.filter(entry => !ids.has(entry.id));
  const candidateIds = new Set(candidates.map(entry => entry.id));
  const isMatched = createMatcher(existing.filter(entry => !candidateIds.has(entry.id)));
  return others.filter(entry => !isMatched(entry));
}
