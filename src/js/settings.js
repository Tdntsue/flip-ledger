// 設定視窗：封面、扉頁名字、CSV 匯入與匯出。
import { renderBook } from './book.js';
import { cloud } from './cloud.js';
import { monthOf, TODAY } from './dates.js';
import { readEntriesCsv, writeEntriesCsv } from './csv.js';
import { $, selectDate, showSettingsMessage } from './dom.js';
import { COVER_PAGE, ENDPAPER_PAGE, FIRST_DAY_PAGE } from './pages.js';
import {
  clearCoverImage, DEFAULT_TITLE, replaceEntries, setCoverImage, setCoverTitle, setOwner, setShowLabel, showMonth, state
} from './state.js';

const COVER_WIDTH = 900;
const COVER_HEIGHT = Math.round(COVER_WIDTH * 1.414);

function openSettings() {
  $('ctitle').value = state.coverTitle;
  $('cowner').value = state.owner;
  $('clabel').checked = state.showLabel;
  showSettingsMessage('');
  $('set').showModal();
}

/** 重畫並翻到剛改的那一頁，讓使用者看到結果 */
function showChange(page, message) {
  renderBook({ page });
  showSettingsMessage(message);
}

/* ---- 封面 ---- */

/** 置中裁切成封面比例並壓成 JPEG data URL */
async function toCoverImage(file) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const scale = Math.max(COVER_WIDTH / image.width, COVER_HEIGHT / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  canvas.getContext('2d').drawImage(image, (COVER_WIDTH - width) / 2, (COVER_HEIGHT - height) / 2, width, height);
  URL.revokeObjectURL(url);
  return canvas.toDataURL('image/jpeg', .86);
}

async function changeCover(file) {
  try {
    if (setCoverImage(await toCoverImage(file))) showChange(COVER_PAGE, '封面已更換');
    else showSettingsMessage('圖片太大，存不進瀏覽器，換一張試試');
  } catch {
    showSettingsMessage('讀不到這張圖片');
  }
}

/* ---- CSV ---- */

async function importCsv(file) {
  try {
    const result = readEntriesCsv(await file.text(), state.entries);
    if (!result) {
      showSettingsMessage('第一行要有 date 和 amount 欄位');
      return;
    }
    const { added, duplicates, invalid } = result;
    if (!replaceEntries([...state.entries, ...added])) {
      showSettingsMessage('資料太多，瀏覽器存不下');
      return;
    }
    if (added.length) {
      cloud.addEntries(added);
      const latest = added.map(entry => entry.date).sort().pop();
      showMonth(monthOf(latest));
      selectDate(latest);
      renderBook({ page: FIRST_DAY_PAGE });
    }
    showSettingsMessage(`匯入 ${added.length} 筆${duplicates ? `，略過重複 ${duplicates} 筆` : ''}${invalid ? `，無法讀取 ${invalid} 行` : ''}`);
  } catch {
    showSettingsMessage('讀不到這個檔案');
  }
}

function exportCsv() {
  const url = URL.createObjectURL(new Blob([writeEntriesCsv(state.entries)], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `記帳本-${TODAY}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showSettingsMessage(`已匯出 ${state.entries.length} 筆`);
}

/** 選了檔案就處理，最後清空欄位，這樣同一個檔案可以再選一次 */
function onFilePicked(input, handle) {
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    await handle(file);
    input.value = '';
  });
}

export function initSettings() {
  $('openset').onclick = openSettings;
  $('closeset').onclick = () => $('set').close();

  $('ctitle').addEventListener('change', () => {
    setCoverTitle($('ctitle').value.trim() || DEFAULT_TITLE);
    showChange(COVER_PAGE, '封面標題已更新');
  });
  $('cowner').addEventListener('change', () => {
    setOwner($('cowner').value.trim());
    showChange(ENDPAPER_PAGE, '扉頁名字已更新');
  });
  $('clabel').addEventListener('change', () => {
    setShowLabel($('clabel').checked);
    showChange(COVER_PAGE, state.showLabel ? '封面標題框已顯示' : '封面標題框已隱藏');
  });
  $('creset').onclick = () => {
    clearCoverImage();
    showChange(COVER_PAGE, '已換回預設封面');
  };

  onFilePicked($('cfile'), changeCover);
  onFilePicked($('csv'), importCsv);
  $('exp').onclick = exportCsv;
}
