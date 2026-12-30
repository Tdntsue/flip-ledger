// 「記一筆」表單。
import { clearAmount, initAmountInput, setAmount } from './amount-input.js';
import { goToDate, renderAtDate } from './book.js';
import { evaluate } from './calculator.js';
import { currentChoice, initCategoryPicker, selectType } from './category-picker.js';
import { cloud } from './cloud.js';
import { isDateString, shortDate, toTimeString } from './dates.js';
import { drawDayList } from './day-list.js';
import { $, selectDate, selectedDate, showMessage } from './dom.js';
import { entriesOfDay, EXPENSE, newId } from './entries.js';
import { formatMoney } from './format.js';
import { itemsNote } from './invoice.js';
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

/** 把掃到的發票填進表單；分類由使用者選，按「記下來」才會存 */
export function fillFromInvoice(invoice) {
  const { date, amount } = invoice;
  const note = itemsNote(invoice, $('note').maxLength);
  selectType(EXPENSE);
  if (amount === null) clearAmount();
  else setAmount(amount);
  $('note').value = note;
  if (selectedDate() !== date) {
    selectDate(date);
    goToDate(date);
    drawDayList();
  }

  for (const id of ['amt', 'dt', 'note']) {
    if (!$(id).value) continue;
    $(id).classList.add('filled');
    $(id).addEventListener('animationend', () => $(id).classList.remove('filled'), { once: true });
  }
  showMessage(invoiceMessage(invoice, note));
}

function invoiceMessage({ date, amount }, note) {
  if (amount === null) return '這是境外電商的發票，金額請自己填';
  const isRecorded = entriesOfDay(state.entries, date).some(entry => entry.type === EXPENSE && +entry.amount === amount);
  if (isRecorded) return `${shortDate(date)} 已經有一筆 ${formatMoney(amount)} 元，確認沒記過再按「記下來」`;
  return note ? '已帶入發票，選好分類就按「記下來」' : '已帶入日期和金額，沒讀到品項，備註可以自己填';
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
