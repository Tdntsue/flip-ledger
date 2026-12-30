// QR code 解碼（zxing-wasm），打包成 scan.js；第一次按「掃發票」時才載入。
// 不用瀏覽器內建的 BarcodeDetector：iPhone 沒有，而且只給文字，Big5 的品名會變亂碼。
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

const locateFile = () => new URL(__WASM__, document.baseURI).href;

window.FLScan = {
  ready: () => prepareZXingModule({ overrides: { locateFile }, fireImmediately: true }),
  /** 回傳圖片裡每個 QR code 的原始位元組 */
  async read(imageData) {
    const found = await readBarcodes(imageData, { formats: ['QRCode'], tryInvert: false, maxNumberOfSymbols: 4 });
    return found.filter(code => code.isValid).map(code => code.bytes);
  }
};
