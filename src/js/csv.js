// CSV 匯入／匯出的純函式。
import { normalizeDate, normalizeTime } from './dates.js';
import { byDateTime, dedupeKey, EXPENSE, INCOME, newId } from './entries.js';

const COLUMNS = ['date', 'time', 'category', 'note', 'amount', 'type'];
const BOM = '\uFEFF';

/** 解析成二維陣列；支援引號、引號內換行與 CRLF，並略過空白列 */
export function parseCsv(source) {
  const text = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = false;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      endField();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      endRow();
    } else {
      field += char;
    }
  }
  if (field || row.length) endRow();
  return rows.filter(cells => cells.some(cell => cell.trim()));
}

/**
 * 把 CSV 轉成要新增的帳目。
 * 缺少 date 或 amount 欄位時回傳 null；完全沒有內容時丟出錯誤。
 */
export function readEntriesCsv(text, existing) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('CSV 沒有內容');
  const columns = header.map(name => name.trim().toLowerCase());
  if (!columns.includes('date') || !columns.includes('amount')) return null;

  const known = new Set(existing.map(dedupeKey));
  const added = [];
  let invalid = 0;
  let duplicates = 0;

  for (const cells of rows) {
    const cell = name => (cells[columns.indexOf(name)] || '').trim();
    const date = normalizeDate(cell('date'));
    const amount = Math.abs(Math.round(+cell('amount').replace(/[,\s$NT]/g, '')));
    if (!date || !cell('amount') || !(amount >= 0)) {
      invalid += 1;
      continue;
    }
    const entry = {
      id: newId() + added.length,
      date,
      time: normalizeTime(cell('time')),
      category: cell('category') || '其他',
      note: cell('note'),
      amount,
      type: /收入|income/i.test(cell('type')) ? INCOME : EXPENSE
    };
    const key = dedupeKey(entry);
    if (known.has(key)) {
      duplicates += 1;
      continue;
    }
    known.add(key);
    added.push(entry);
  }
  return { added, invalid, duplicates };
}

function quoteCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function writeEntriesCsv(entries) {
  const lines = [...entries]
    .sort(byDateTime)
    .map(entry => COLUMNS.map(name => quoteCell(entry[name])).join(','));
  return `${BOM}${COLUMNS.join(',')}\n${lines.join('\n')}\n`;
}
