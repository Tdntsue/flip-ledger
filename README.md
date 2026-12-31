# 翻書記帳本

像手帳一樣可以翻頁的記帳本，一天一頁。

網址：https://tdntsue.github.io/flip-ledger/

## 功能
- 記一筆：支出／收入、金額、分類、日期、備註，記錯可以刪除
- 掃發票：掃台灣電子發票上的兩個 QR code（開相機或選照片），自動帶入金額、日期和品項，選好分類再按「記下來」。影像只在自己的裝置上處理，不會上傳
- 翻書：拖曳頁角或點頁面邊緣翻頁，可切換月份
- 設定：自訂封面圖片與標題、匯入／匯出 CSV

## 安裝成 App
iPhone：Safari 打開網址 → 分享 →「加入主畫面」。Android：Chrome 會提示「安裝」。安裝後全螢幕開啟，沒網路也能用。

## 資料存在哪裡
- 沒有登入時，所有紀錄、封面和設定只存在你自己的瀏覽器（localStorage），不會上傳。清除瀏覽器資料或使用無痕模式會讓紀錄消失，請定期在「設定」匯出 CSV 備份。
- 雲端同步可用可不用。在「設定」登入後，紀錄、分類、封面圖片、封面標題和扉頁名字會上傳到這個專案的 Firebase（Google 的雲端服務），並同步到同一個帳號的其他裝置。

## CSV 格式
```
date,time,category,note,amount,type
2026-12-01,12:36,午餐,便當,95,支出
```
type 填「支出」或「收入」。匯入時重複的紀錄會自動略過。

## 開發
網站是純靜態檔案，GitHub Pages 直接從 repo 根目錄提供。原始碼在 `src/`，根目錄的 `index.html`、`app.js`、`app.css`、`cloud.js`、`scan.js`、`zxing-reader.*.wasm`、`sw.js`、`version.txt` 是打包產出，不要手改。

```
npm install
npm run build     # 打包，版本號由內容雜湊自動產生
npm run serve     # http://localhost:8100/
```

改完 `src/` 要重新打包，並把產出檔一起 commit。

合併到 `main` 後，GitHub Pages 會自動部署（repo 的 Actions 分頁看得到進度）。網站上的 `version.txt` 和 repo 裡的相同，就代表新版已上線。

| 位置 | 內容 |
|---|---|
| `src/index.html`、`src/css/`、`src/js/` | 畫面與程式 |
| `src/sync.js` | Firebase 登入與同步，打包成 `cloud.js` |
| `src/js/invoice.js`、`src/js/scanner.js` | 電子發票內容解析、掃描視窗 |
| `src/scan.js` | QR code 解碼（zxing-wasm），打包成 `scan.js`，第一次掃描才載入 |
| `src/sw.js` | 離線快取，檔案清單和雜湊由打包時填入 |
| `scripts/build.mjs` | 打包 |
| `scripts/split_font.py` | 切字型，產生 `fonts/` 和 `src/css/fonts.css` |

### 字型
原始字型 4.8 MB，切成 51 片放在 `fonts/`，瀏覽器只下載畫面上用到的那幾片。第 0 片有英數、標點、注音和 `src/` 裡出現過的字，其餘先常用字、後罕用字。第一次開啟後，service worker 會在背景把其他片補齊（約 4.8 MB，開啟省流量模式時不補），離線時也能顯示罕用字。

介面多了新的字時重跑一次，讓新字併進第 0 片；沒重跑也能正常顯示，只是可能多下載一片。虛擬環境請放在 repo 外面：

```
python3 -m venv /tmp/fontenv
/tmp/fontenv/bin/pip install -r scripts/requirements.txt
/tmp/fontenv/bin/python scripts/split_font.py
npm run build
```

## 授權
- 字型：`fonts/` 由辰宇落雁體 ChenYuluoyan 2.0 Thin 切片而成，字形沒有修改。原作者劉韋辰、王立宇，SIL Open Font License 1.1（見 `OFL.txt`），原始檔案：https://github.com/Chenyu-otf/chenyuluoyan_thin 。依授權的保留字型名稱規定，切片的內部名稱改為「FlipLedger Hand」；未切的 WOFF2 檔在 `scripts/font-src/`，只供重新切片
- 常用字順序 `scripts/font-order.txt`：改自 googlefonts/nam-files，Apache License 2.0
- 翻頁：StPageFlip（page-flip 2.0.7），MIT License（見 `page-flip-LICENSE.txt`）
- QR code 解碼：zxing-wasm（MIT）與 zxing-cpp（Apache License 2.0），見 `zxing-LICENSE.txt`
