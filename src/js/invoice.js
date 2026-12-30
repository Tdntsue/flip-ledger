// 解析電子發票證明聯上的兩個 QR code（純函式，輸入是 QR code 的原始位元組）。
// 規格：財政部「電子發票證明聯一維及二維條碼規格說明」
//   左：字軌號碼10 民國日期7 隨機碼4 銷售額8 總計額8 買方8 賣方8 加密驗證24，共 77 碼，
//       再接 :自行使用區(10碼):兩碼合計品項數:整張品項數:中文編碼:品名:數量:單價:品名…
//   右：以 ** 開頭，接續左碼放不下的品項；可能斷在一個字的中間，所以先接位元組再解碼。
import { normalizeDate } from './dates.js';

const COLON = 0x3a;
const HEADER = /^[A-Z]{2}\d{8}(\d{3})(\d{2})(\d{2})\d{4}([\dA-F]{8})([\dA-F]{8})/i;
const HEADER_LENGTH = 77;
const OVERSEAS_HEADER_LENGTH = 81; // 境外電商的兩個金額各 10 碼，而且可能不是台幣
const DETAIL = /^:(?:.{10}|[^:]*):(\d+):(\d+):(\d)(?::|\s*$)/s;
const BASE64 = '2';

const latin1 = bytes => Array.from(bytes, byte => String.fromCharCode(byte)).join('');
const toBytes = text => Uint8Array.from(text, char => char.charCodeAt(0));

function joinBytes(...parts) {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

/** 'left'、'right'；不是電子發票的 QR code 回傳 null */
export function sideOf(bytes) {
  const text = latin1(bytes);
  if (text.startsWith('**')) return 'right';
  const match = HEADER.exec(text);
  return match && toDate(match) ? 'left' : null;
}

const toDate = ([, year, month, day]) => normalizeDate(`${+year + 1911}-${month}-${day}`);

function fromBase64(text) {
  const clean = text.replace(/\s/g, '');
  const usable = clean.length % 4 === 1 ? clean.slice(0, -1) : clean;
  try {
    return toBytes(atob(usable));
  } catch {
    return null;
  }
}

/** 店家標示的編碼不一定對，所以看內容：不是合法的 UTF-8 就當 Big5 */
function decodeText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true }); // stream：結尾少半個字不算錯
  } catch {
    return new TextDecoder('big5').decode(bytes);
  }
}

/** 左碼有的以冒號收尾、有的沒有；斷在品項之間又沒有冒號時要補上 */
function joinItems(left, right) {
  if (!left.length || !right.length || left[left.length - 1] === COLON || right[0] === COLON) return joinBytes(left, right);
  const leftFields = latin1(left).split(':').length;
  const rightFields = latin1(right).replace(/:\s*$/, '').split(':');
  const cutInsidePrice = rightFields.length % 3 === 1 && /^[\d.]+$/.test(rightFields[0]);
  const needsColon = leftFields % 3 === 0 && !cutInsidePrice;
  return needsColon ? joinBytes(left, Uint8Array.of(COLON), right) : joinBytes(left, right);
}

function itemBytes(left, right, encoding) {
  if (encoding !== BASE64) return joinItems(left, right);
  const [leftText, rightText] = [latin1(left), latin1(right)];
  // 斷點剛好是完整的 Base64 時分開解，兩半才接得上冒號；否則是整段編碼後才切的，要接起來再解
  if (leftText.replace(/\s/g, '').length % 4) {
    const whole = fromBase64(leftText + rightText);
    if (whole) return whole;
  }
  const leftPart = fromBase64(leftText);
  return leftPart ? joinItems(leftPart, fromBase64(rightText) || new Uint8Array()) : joinItems(left, right);
}

function trimSpaces(bytes) {
  let end = bytes.length;
  while (end && (bytes[end - 1] === 0x20 || bytes[end - 1] === 0)) end -= 1;
  return bytes.subarray(0, end);
}

const isNumber = text => /^-?[\d,]*\.?\d+$/.test((text ?? '').trim());

function readItems(text, limit) {
  const fields = text.split(':');
  const items = [];
  for (let i = 0; i + 2 < fields.length && items.length < limit; i += 3) {
    const [name, quantity, price] = fields.slice(i, i + 3);
    if (!isNumber(quantity) || !isNumber(price)) break;
    items.push({ name: name.replace(/\s+/g, ' ').trim(), price: parseFloat(price.replace(/,/g, '')) });
  }
  return items;
}

/**
 * 解析一張發票。right 可省略。
 * 回傳 { date, amount, items, itemCount, complete }；左碼不是電子發票時回傳 null。
 * amount 為 null 代表金額要自己填（境外電商）；complete 為 false 代表還有品項在右碼。
 */
export function readInvoice(left, right = null) {
  const text = latin1(left);
  const match = HEADER.exec(text);
  const date = match && toDate(match);
  if (!date) return null;

  const isOverseas = text[HEADER_LENGTH] !== ':' && text[OVERSEAS_HEADER_LENGTH] === ':';
  const headerLength = isOverseas ? OVERSEAS_HEADER_LENGTH : HEADER_LENGTH;
  const [sales, total] = match.slice(4).map(hex => parseInt(hex, 16));
  const invoice = { date, amount: isOverseas ? null : total || sales, items: [], itemCount: 0, complete: true };

  const detail = DETAIL.exec(text.slice(headerLength));
  if (!detail) return invoice;
  const [inCodes, inInvoice] = [+detail[1], +detail[2]];
  const expected = inCodes || inInvoice;
  const leftItems = trimSpaces(left.subarray(headerLength + detail[0].length));
  const rightItems = right ? trimSpaces(right.subarray(2)) : new Uint8Array();
  invoice.items = readItems(decodeText(itemBytes(leftItems, rightItems, detail[3])), expected || Infinity);
  invoice.itemCount = Math.max(inInvoice, invoice.items.length);
  invoice.complete = Boolean(right) || invoice.items.length >= expected;
  return invoice;
}

/** 品名接成一行備註，放不下時寫「等 N 項」；折扣（負數）不列 */
export function itemsNote({ items, itemCount }, maxLength) {
  const names = [...new Set(items.filter(item => item.price >= 0 && item.name).map(item => item.name))];
  if (!names.length) return '';
  const everything = names.join('、');
  if (everything.length <= maxLength && items.length >= itemCount) return everything;
  const suffix = ` 等 ${itemCount} 項`;
  const room = maxLength - suffix.length;
  let note = names[0].slice(0, room);
  for (const name of names.slice(1)) {
    if (note.length + 1 + name.length > room) break;
    note += `、${name}`;
  }
  return note + suffix;
}
