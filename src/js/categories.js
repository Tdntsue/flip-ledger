// 分類資料：{ 支出: [...], 收入: [...] }
import { EXPENSE, INCOME } from './entries.js';

const DEFAULTS = {
  [EXPENSE]: ['早餐', '午餐', '晚餐', '休閒', '日用品'],
  [INCOME]: ['薪水', '其他']
};

export const defaultCategories = () => ({ [EXPENSE]: [...DEFAULTS[EXPENSE]], [INCOME]: [...DEFAULTS[INCOME]] });

export const isCategories = value =>
  Boolean(value) && Array.isArray(value[EXPENSE]) && Array.isArray(value[INCOME]);
