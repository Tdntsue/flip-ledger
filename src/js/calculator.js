// 金額算式：可輸入 120+85、3*45 這類四則運算（先乘除後加減）。
const normalize = text => String(text)
  .replace(/[，,\s]/g, '')
  .replace(/[×xX＊]/g, '*')
  .replace(/[÷／]/g, '/')
  .replace(/[−－–]/g, '-')
  .replace(/＋/g, '+');

/** 算不出來（空白、算式不完整、除以零）時回傳 NaN */
export function evaluate(text) {
  const source = normalize(text);
  if (!source) return NaN;
  let pos = 0;
  const at = (a, b) => source[pos] === a || source[pos] === b;

  function readNumber() {
    let sign = 1;
    while (at('+', '-')) {
      if (source[pos] === '-') sign = -sign;
      pos += 1;
    }
    const match = /^\d*\.?\d+|^\d+\.?/.exec(source.slice(pos));
    if (!match) return NaN;
    pos += match[0].length;
    return sign * parseFloat(match[0]);
  }

  function readTerm() {
    let value = readNumber();
    while (at('*', '/')) {
      const operator = source[pos];
      pos += 1;
      const right = readNumber();
      value = operator === '*' ? value * right : value / right;
    }
    return value;
  }

  let value = readTerm();
  while (at('+', '-')) {
    const operator = source[pos];
    pos += 1;
    const right = readTerm();
    value = operator === '+' ? value + right : value - right;
  }
  return pos === source.length && Number.isFinite(value) ? value : NaN;
}

/** 是否含有運算符號（單純的數字不算） */
export const isExpression = text => /\d\s*[+\-*\/×÷xX−－＋／＊]/.test(text);
