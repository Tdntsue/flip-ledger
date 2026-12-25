// 待送清單：還沒確定進到雲端的變更，存在 localStorage。
// 離線、登入還沒恢復或登出期間記的帳，靠它在重新連上後補送，不會被雲端的舊資料蓋掉。
import { dedupeKey } from './entries.js';
import { KEYS, readStored, writeStored } from './storage.js';

const read = () => readStored(KEYS.outbox, {}) || {};

/** changes：[id, 紀錄] 的陣列，紀錄是 null 代表刪除 */
function enqueue(changes) {
  // 從沒同步過的裝置不用記，第一次同步時會整份比對
  if (!readStored(KEYS.syncedUid, '')) return;
  writeStored(KEYS.outbox, { ...read(), ...Object.fromEntries(changes) });
}

export const queueEntries = entries => enqueue(entries.map(entry => [entry.id, entry]));
export const queueDeletion = id => enqueue([[id, null]]);

function isDone(change, inCloud, { settled, isFirst }) {
  if (!settled) return false;
  if (!change) return !inCloud;
  if (!inCloud) return false;
  // 送出後雲端卻是別的內容：別台裝置改得更晚，以雲端為準
  return dedupeKey(inCloud) === dedupeKey(change) || !isFirst;
}

/**
 * 把待送的變更套到雲端清單上，並移除雲端已經收下的。
 * settled：這份清單來自伺服器，而且沒有寫入還在路上。
 * isFirst：這次登入後第一份伺服器資料，此時要把 pending 重送一次。
 */
export function reconcile(cloudEntries, { settled, isFirst }) {
  const outbox = read();
  const ids = Object.keys(outbox);
  if (!ids.length) return { entries: cloudEntries, pending: [] };

  const byId = new Map(cloudEntries.map(entry => [entry.id, entry]));
  const remaining = {};
  for (const id of ids) {
    const change = outbox[id];
    if (isDone(change, byId.get(id), { settled, isFirst })) continue;
    remaining[id] = change;
    if (change) byId.set(id, change);
    else byId.delete(id);
  }
  writeStored(KEYS.outbox, remaining);
  return { entries: [...byId.values()], pending: Object.entries(remaining) };
}
