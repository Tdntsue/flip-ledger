// 金額欄位與下方的計算機按鈕。
import { evaluate, isExpression } from './calculator.js';
import { $ } from './dom.js';
import { formatMoney } from './format.js';

export function clearAmount() {
  $('amt').value = '';
  $('amtres').textContent = '';
}

export function setAmount(amount) {
  $('amt').value = String(amount);
  $('amtres').textContent = '';
}

/** 欄位裡是算得出來的算式時回傳四捨五入的結果，否則回傳 null */
function expressionResult() {
  const text = $('amt').value;
  const value = evaluate(text);
  return isExpression(text) && Number.isFinite(value) ? Math.round(value) : null;
}

function showResult() {
  const result = expressionResult();
  $('amtres').textContent = result === null ? '' : `= ${formatMoney(result)}`;
}

/** 按「=」：把算式換成結果 */
function applyResult() {
  const result = expressionResult();
  if (result !== null) $('amt').value = String(result);
  showResult();
}

function pressKey(operation) {
  const input = $('amt');
  if (operation === '=') {
    applyResult();
  } else if (operation === 'bs') {
    input.value = input.value.slice(0, -1);
  } else {
    if (!input.value && operation !== '-') return; // 開頭只能放負號
    input.value = input.value.replace(/[+\-*\/]$/, '') + operation;
  }
  showResult();
  input.focus({ preventScroll: true });
  const end = input.value.length;
  input.setSelectionRange(end, end);
}

export function initAmountInput() {
  $('amt').addEventListener('input', showResult);
  $('amt').addEventListener('keydown', event => {
    if (event.key !== '=') return;
    event.preventDefault();
    applyResult();
  });

  const keypad = document.querySelector('.calc');
  // 按計算機時不讓金額欄位失去焦點，手機鍵盤才不會收起來
  keypad.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) event.preventDefault();
  });
  keypad.onclick = event => {
    const button = event.target.closest('[data-op]');
    if (button) pressKey(button.dataset.op);
  };
}
