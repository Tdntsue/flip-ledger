// DOM 小工具。import 時不碰 DOM，呼叫時才查詢。
export const $ = id => document.getElementById(id);

/** 讀 CSS 變數當版面開關，斷點只寫在 layout.css 一處 */
export const cssFlag = (name, value) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() === value;

/** 記帳面板的提示文字 */
export function showMessage(text) {
  $('msg').textContent = text;
}

/** 設定視窗的提示文字 */
export function showSettingsMessage(text) {
  $('smsg').textContent = text;
}

// 目前選的日期以日期欄位為準：書翻頁、點左右頁、手動輸入都會改它
export const selectedDate = () => $('dt').value;

export function selectDate(date) {
  if ($('dt').value !== date) $('dt').value = date;
}
