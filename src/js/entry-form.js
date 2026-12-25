// 「記一筆」表單。
import { clearAmount, initAmountInput } from './amount-input.js';
import { goToDate, renderAtDate } from './book.js';
import { evaluate } from './calculator.js';
import { currentChoice, initCategoryPicker } from './category-picker.js';
import { cloud } from './cloud.js';
import { isDateString, toTimeString } from './dates.js';
import { drawDayList } from './day-list.js';
import { $, selectedDate, showMessage } from './dom.js';
import { newId } from './entries.js';
import { formatMoney } from './format.js';
import { replaceEntries, state } from './state.js';

function amountError(amount) {
  if (amount < 0) return '金額不能是負的';
  return $('amt').value.trim() ? '算式不完整，請再檢查一下' : '請輸入金額';
}

function submitEntry() {
  const amount = Math.round(evaluate($('amt').value)) + 0; // +0 把 -0 變成 0
  if (!(amount >= 0)) {
    showMessage(amountError(amount));
    $('amt').focus();
    return;
  }
  const date = selectedDate();
  if (!isDateString(date)) {
    showMessage('請選日期');
    return;
  }

  const { type, category } = currentChoice();
  const entry = { id: newId(), date, time: toTimeString(new Date()), category, note: $('note').value.trim(), amount, type };
  if (!replaceEntries([...state.entries, entry])) {
    showMessage('瀏覽器空間不足，沒存成功');
    return;
  }
  cloud.addEntry(entry);
  renderAtDate(date);
  showMessage(`已記下：${entry.note || category} ${formatMoney(amount)} 元`);
  clearAmount();
  $('note').value = '';
}

export function initEntryForm() {
  initCategoryPicker();
  initAmountInput();
  $('dt').addEventListener('change', () => {
    if (!selectedDate()) return;
    goToDate(selectedDate());
    drawDayList();
  });
  $('f').addEventListener('submit', event => {
    event.preventDefault();
    submitEntry();
  });
}
