# 翻書記帳本

像手帳一樣可以翻頁的記帳本，一天一頁。

網址：https://tdntsue.github.io/flip-ledger/

## 功能
- 記一筆：支出／收入、金額、分類、日期、備註，記錯可以刪除
- 翻書：拖曳頁角或點頁面邊緣翻頁，可切換月份
- 設定：自訂封面圖片與標題、匯入／匯出 CSV

## 安裝成 App
iPhone：Safari 打開網址 → 分享 →「加入主畫面」。Android：Chrome 會提示「安裝」。安裝後全螢幕開啟，沒網路也能用。

## 資料存在哪裡
所有紀錄和封面只存在你自己的瀏覽器（localStorage），不會上傳到任何伺服器。
清除瀏覽器資料或使用無痕模式會讓紀錄消失，請定期在「設定」匯出 CSV 備份。

## CSV 格式
```
date,time,category,note,amount,type
2026-12-01,12:36,午餐,便當,95,支出
```
type 填「支出」或「收入」。匯入時重複的紀錄會自動略過。

## 授權
- 字型：辰宇落雁體 ChenYuluoyan 2.0 Thin，SIL Open Font License 1.1（見 `OFL.txt`），原始檔案：https://github.com/Chenyu-otf/chenyuluoyan_thin ，此處僅轉為 WOFF2 格式
- 翻頁：StPageFlip（page-flip 2.0.7），MIT License（見 `page-flip-LICENSE.txt`）
