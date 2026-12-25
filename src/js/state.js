// 全站共用資料的唯一持有者。其他模組只讀 state，要改就呼叫這裡的函式。
import { defaultCategories, isCategories } from './categories.js';
import { cloud } from './cloud.js';
import { THIS_MONTH } from './dates.js';
import { KEYS, readStored, removeStored, writeStored } from './storage.js';

export const DEFAULT_TITLE = '記帳本';

function readEntries() {
  const stored = readStored(KEYS.entries, []);
  return Array.isArray(stored) ? stored.filter(entry => entry && typeof entry === 'object') : [];
}

const storedCategories = readStored(KEYS.categories, null);

export const state = {
  entries: readEntries(),
  categories: isCategories(storedCategories) ? storedCategories : defaultCategories(),
  coverImage: readStored(KEYS.cover, null), // null 代表預設封面
  coverTitle: readStored(KEYS.title, DEFAULT_TITLE),
  showLabel: readStored(KEYS.label, true) !== false,
  owner: readStored(KEYS.owner, ''),
  month: THIS_MONTH // 目前翻到的月份
};

export function showMonth(month) {
  state.month = month;
}

/* ---- 帳目 ---- */

/** 換掉整份帳目並存檔。登入中即使本機存不下也算成功（雲端有一份）；失敗時還原並回傳 false。 */
export function replaceEntries(entries) {
  const previous = state.entries;
  state.entries = entries;
  if (writeStored(KEYS.entries, entries) || cloud.signedIn) return true;
  state.entries = previous;
  return false;
}

/** 換掉帳目，本機存不下也照樣更新畫面（刪除、搬移、雲端同步用） */
export function applyEntries(entries) {
  state.entries = entries;
  writeStored(KEYS.entries, entries);
}

/** 另一個分頁存了新的帳目，重新讀進來 */
export function reloadEntries() {
  state.entries = readEntries();
}

/* ---- 分類 ---- */

/** 只更新這台裝置（雲端傳來的分類用） */
export function applyCategories(categories) {
  state.categories = categories;
  writeStored(KEYS.categories, categories);
}

function saveCategories(categories) {
  applyCategories(categories);
  cloud.saveCategories(categories);
}

export function addCategory(type, name) {
  if (state.categories[type].includes(name)) return;
  saveCategories({ ...state.categories, [type]: [...state.categories[type], name] });
}

/** 刪除並回傳分類名稱 */
export function removeCategory(type, index) {
  const names = [...state.categories[type]];
  const [removed] = names.splice(index, 1);
  saveCategories({ ...state.categories, [type]: names });
  return removed;
}

export const resetCategories = () => saveCategories(defaultCategories());

/* ---- 封面標題、標題框、扉頁名字 ---- */

/** 只更新這台裝置（雲端傳來的設定用） */
export function applyProfile({ title, label, owner }) {
  state.coverTitle = title;
  state.showLabel = label;
  state.owner = owner;
  writeStored(KEYS.title, title);
  writeStored(KEYS.label, label);
  writeStored(KEYS.owner, owner);
}

export const pushProfile = () =>
  cloud.saveProfile({ title: state.coverTitle, label: state.showLabel, owner: state.owner });

export function setCoverTitle(title) {
  state.coverTitle = title;
  writeStored(KEYS.title, title);
  pushProfile();
}

export function setShowLabel(showLabel) {
  state.showLabel = showLabel;
  writeStored(KEYS.label, showLabel);
  pushProfile();
}

export function setOwner(owner) {
  state.owner = owner;
  writeStored(KEYS.owner, owner);
  pushProfile();
}

/* ---- 封面圖 ---- */

/** 換封面圖；本機存不下又沒登入時回傳 false，不做任何改變 */
export function setCoverImage(image) {
  if (!writeStored(KEYS.cover, image) && !cloud.signedIn) return false;
  cloud.saveCover(image);
  state.coverImage = image;
  return true;
}

export function clearCoverImage() {
  applyCoverImage('');
  cloud.saveCover('');
}

/** 只更新這台裝置（雲端傳來的封面用）；空字串代表預設封面 */
export function applyCoverImage(image) {
  state.coverImage = image || null;
  if (image) writeStored(KEYS.cover, image);
  else removeStored(KEYS.cover);
}
