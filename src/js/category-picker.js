// 收支切換、分類按鈕、新增分類，以及設定裡的分類管理。
import { $, showSettingsMessage } from './dom.js';
import { EXPENSE, TYPES } from './entries.js';
import { escapeHtml } from './format.js';
import { addCategory, removeCategory, resetCategories, state } from './state.js';

const MAX_NAME_LENGTH = 8;

let type = EXPENSE;
let category = '早餐';

/** 目前選的收支與分類 */
export const currentChoice = () => ({ type, category });

/** 切換支出或收入 */
export function selectType(newType) {
  type = newType;
  for (const button of document.querySelectorAll('.seg button')) button.classList.toggle('on', button.dataset.t === type);
  drawCategories();
}

export function drawCategories() {
  const names = state.categories[type];
  if (!names.includes(category)) category = names[0] || '';
  const chips = names.map(name =>
    `<button type="button" class="${name === category ? 'on' : ''}" data-c="${escapeHtml(name)}">${escapeHtml(name)}</button>`);
  $('cats').innerHTML = `${chips.join('')}<button type="button" class="add" data-add >＋ 新增</button>`;
  drawManager();
}

function drawManager() {
  const chip = (ofType, name, index) =>
    `<span class="cc">${escapeHtml(name)}<button type="button" data-rm="${ofType}|${index}" aria-label="刪除分類 ${escapeHtml(name)}">×</button></span>`;
  $('catmgr').innerHTML = TYPES
    .map(ofType => `<div class="cm"><span class="cmt">${ofType}</span>${state.categories[ofType].map((name, i) => chip(ofType, name, i)).join('')}</div>`)
    .join('');
}

function closeAddBox() {
  $('newcat').value = '';
  $('addcat').hidden = true;
}

function submitNewCategory() {
  const name = $('newcat').value.trim().slice(0, MAX_NAME_LENGTH);
  if (!name) {
    $('newcat').focus();
    return;
  }
  addCategory(type, name);
  category = name;
  closeAddBox();
  drawCategories();
}

function onManagerClick(event) {
  const button = event.target.closest('[data-rm]');
  if (!button) return;
  const [ofType, index] = button.dataset.rm.split('|');
  if (state.categories[ofType].length <= 1) {
    showSettingsMessage('每種至少要留一個分類');
    return;
  }
  const removed = removeCategory(ofType, +index);
  drawCategories();
  showSettingsMessage(`已刪除分類「${removed}」，原本的紀錄不受影響`);
}

export function initCategoryPicker() {
  document.querySelector('.seg').onclick = event => {
    const picked = event.target.closest('[data-t]');
    if (picked) selectType(picked.dataset.t);
  };

  $('cats').onclick = event => {
    if (event.target.closest('[data-add]')) {
      $('addcat').hidden = false;
      $('newcat').focus();
      return;
    }
    const chip = event.target.closest('[data-c]');
    if (!chip) return;
    category = chip.dataset.c;
    drawCategories();
  };

  $('addok').onclick = submitNewCategory;
  $('addno').onclick = closeAddBox;
  $('newcat').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    submitNewCategory();
  });

  $('catmgr').onclick = onManagerClick;
  $('catreset').onclick = () => {
    resetCategories();
    drawCategories();
    showSettingsMessage('分類已恢復預設');
  };

  drawCategories();
}
