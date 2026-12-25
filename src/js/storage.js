// localStorage 的唯一出入口。鍵名是舊資料相容的一部分，不可更改。
export const KEYS = {
  entries: 'flipledger.entries',
  cover: 'flipledger.cover',
  title: 'flipledger.title',
  label: 'flipledger.label',
  owner: 'flipledger.owner',
  categories: 'flipledger.cats',
  syncedUid: 'flipledger.syncedUid',
  outbox: 'flipledger.outbox'
};

export function readStored(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** 寫入成功回傳 true；空間不足或被瀏覽器擋住時回傳 false。 */
export function writeStored(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStored(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // 讀不到 localStorage 時沒有東西需要刪
  }
}
