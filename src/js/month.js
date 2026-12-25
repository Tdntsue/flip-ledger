// 把一個月的帳目整理成頁面需要的數字（純函式）。
import { dayOf, daysInMonth, monthOf, pad2, splitMonth } from './dates.js';
import { byDateTime, entriesOfMonth, isIncome } from './entries.js';

const WEEKDAYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEKDAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const MAX_CATEGORY_BARS = 7;

const sum = numbers => numbers.reduce((total, n) => total + n, 0);
const sumRows = rows => sum(rows.map(row => row.amount).filter(amount => amount > 0));

/** 收入以負數（零元收入為 -0）表示 */
const signedAmount = entry => (isIncome(entry) ? -entry.amount : entry.amount);
const isInflow = signed => signed < 0 || Object.is(signed, -0);

function toRow(entry) {
  const signed = signedAmount(entry);
  const inflow = isInflow(signed);
  return {
    category: entry.category,
    note: entry.note && entry.note !== entry.category ? entry.note : '',
    time: entry.time || '',
    inflow,
    amount: inflow ? -signed : signed
  };
}

function summarizeDay(date, day, entries) {
  const { year, monthNo } = splitMonth(date);
  const weekday = new Date(year, monthNo - 1, day).getDay();
  const rows = entries.filter(entry => dayOf(entry.date) === day).map(toRow);
  return {
    date,
    day,
    weekdayEn: WEEKDAYS_EN[weekday],
    weekdayZh: WEEKDAYS_ZH[weekday],
    rows,
    spent: sumRows(rows.filter(row => !row.inflow)),
    income: sumRows(rows.filter(row => row.inflow))
  };
}

/** 各類別合計，由多到少；超過 7 類時第 7 名以後併成「其餘」 */
export function totalsByCategory(expenses) {
  const totals = {};
  for (const { category, amount } of expenses) totals[category] = (totals[category] || 0) + amount;
  const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  if (ranked.length <= MAX_CATEGORY_BARS) return ranked;
  const kept = ranked.slice(0, MAX_CATEGORY_BARS - 1);
  const rest = ranked.slice(MAX_CATEGORY_BARS - 1);
  return [...kept, ['其餘', sum(rest.map(([, total]) => total))]];
}

export function summarizeMonth(allEntries, month, today) {
  const { year, monthNo } = splitMonth(month);
  const entries = entriesOfMonth(allEntries, month).sort(byDateTime);
  const expenses = entries.filter(entry => !isIncome(entry));

  // 過去的月份顯示整個月；這個月和未來只到今天或最後一筆
  const todayDay = month === monthOf(today) ? dayOf(today) : 0;
  const lastEntryDay = Math.max(0, ...entries.map(entry => dayOf(entry.date)));
  const lastDay = month < monthOf(today) ? daysInMonth(year, monthNo) : Math.max(todayDay, lastEntryDay, 1);
  const elapsedDays = todayDay || lastDay;

  const days = Array.from({ length: lastDay }, (_, i) =>
    summarizeDay(`${month}-${pad2(i + 1)}`, i + 1, entries));

  return {
    year,
    monthNo,
    todayDay,
    lastDay,
    elapsedDays,
    days,
    entryCount: entries.length,
    spent: sum(days.map(day => day.spent)),
    income: sum(days.map(day => day.income)),
    recordedDays: days.filter(day => day.rows.length && day.day <= elapsedDays).length,
    categoryTotals: totalsByCategory(expenses),
    biggest: [...expenses].sort((a, b) => b.amount - a.amount)[0]
  };
}
