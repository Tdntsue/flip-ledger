// 記帳面板下方「某天的紀錄」清單：顯示、移至前一天、刪除。
import { highlightDate, renderAtDate } from './book.js';
import { cloud } from './cloud.js';
import { previousDay, shortDate, TODAY } from './dates.js';
import { $, selectedDate, showMessage } from './dom.js';
import { entriesOfDay, isIncome } from './entries.js';
import { escapeHtml, formatMoney } from './format.js';
import { applyEntries, state } from './state.js';

const CONFIRM_MS = 3000;

const listItem = entry =>
  `<li class="${isIncome(entry) ? 'in-c' : ''}"><span class="n">${escapeHtml(entry.note || entry.category)}<small>${escapeHtml(entry.category)} ${escapeHtml(entry.time || '')}</small></span><span class="v">${isIncome(entry) ? '+' : ''}${formatMoney(entry.amount)}</span><button type="button" data-prev="${escapeHtml(entry.id)}" aria-label="把這筆移至前一天">移至前一天</button><button type="button" data-del="${escapeHtml(entry.id)}" aria-label="刪除這筆">刪除</button></li>`;

export function drawDayList() {
  const date = selectedDate();
  const entries = entriesOfDay(state.entries, date);
  $('lh').textContent = `${date === TODAY ? '今天' : shortDate(date)} 的紀錄`;
  $('list').innerHTML = entries.map(listItem).join('') || '<li class="none">還沒有紀錄</li>';
  highlightDate(date);
}

function moveToPreviousDay(id) {
  const entry = state.entries.find(candidate => candidate.id === id);
  if (!entry) return;
  const moved = { ...entry, date: previousDay(entry.date) };
  applyEntries(state.entries.map(other => (other.id === id ? moved : other)));
  cloud.addEntry(moved); // 同一個 id，會覆蓋雲端原本那筆
  renderAtDate(selectedDate());
  showMessage(`已把「${entry.note || entry.category}」移到 ${shortDate(moved.date)}`);
}

function deleteEntry(id) {
  cloud.deleteEntry(id);
  applyEntries(state.entries.filter(entry => entry.id !== id));
  renderAtDate(selectedDate());
  showMessage('已刪除');
}

/** 第一次按變成「確定？」，三秒內再按一次才真的刪 */
function askToDelete(button) {
  if (button.classList.contains('sure')) {
    deleteEntry(button.dataset.del);
    return;
  }
  button.classList.add('sure');
  button.textContent = '確定？';
  setTimeout(() => {
    button.classList.remove('sure');
    button.textContent = '刪除';
  }, CONFIRM_MS);
}

export function initDayList() {
  $('list').onclick = event => {
    const moveButton = event.target.closest('[data-prev]');
    if (moveButton) {
      moveToPreviousDay(moveButton.dataset.prev);
      return;
    }
    const deleteButton = event.target.closest('[data-del]');
    if (deleteButton) askToDelete(deleteButton);
  };
}
