// 掃發票視窗：開相機或選照片，讀到左右兩個 QR code 後帶入表單。影像只在這台裝置上處理。
import { $ } from './dom.js';
import { fillFromInvoice } from './entry-form.js';
import { readInvoice, sideOf } from './invoice.js';

const SCAN_INTERVAL_MS = 120;
const RIGHT_CODE_WAIT_MS = 5000; // 讀到左碼後，最多再等右碼多久
const DONE_PAUSE_MS = 600; // 讓使用者看到兩個框都打勾
const FRAME_WIDTH = 1280;
const PHOTO_SIZES = [2400, 1400, 4000]; // 照片長邊；讀不到就換大小再試

const HINT = '把發票上的兩個 QR code 放進框裡';

let session = null; // 視窗開著時：{ left, right, stream, timer, busy }
let decoder = null;

function loadDecoder() {
  decoder ??= new Promise((resolve, reject) => {
    const version = new URL(document.querySelector('script[src^="app.js"]').src).search;
    const script = document.createElement('script');
    script.src = `scan.js${version}`;
    script.onload = () => window.FLScan.ready().then(() => resolve(window.FLScan), reject);
    script.onerror = reject;
    document.head.append(script);
  }).catch(error => {
    decoder = null; // 下次再試
    throw error;
  });
  return decoder;
}

const showStatus = text => { $('scanmsg').textContent = text; };

function markSides({ left, right }) {
  $('scanl').classList.toggle('ok', Boolean(left));
  $('scanr').classList.toggle('ok', Boolean(right));
}

/* ---- 相機 ---- */

function cameraError(error) {
  if (error?.name === 'NotAllowedError') return '沒有相機權限。可以到瀏覽器設定打開，或改選發票照片';
  if (error?.name === 'NotReadableError') return '相機正被其他程式使用，關掉後再試，或改選發票照片';
  return '這台裝置沒有可用的相機，請改選發票照片';
}

function stopCamera(current) {
  current.stream?.getTracks().forEach(track => track.stop());
  current.stream = null;
  $('scanv').srcObject = null;
}

async function startCamera(current) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    if (session !== current || current.stream || document.hidden) { // 等待授權時視窗已關掉或切到背景
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    current.stream = stream;
    $('scanv').srcObject = stream;
    $('scan').classList.remove('nocam');
    await $('scanv').play();
  } catch (error) {
    if (session !== current || error?.name === 'AbortError') return;
    $('scan').classList.add('nocam');
    showStatus(cameraError(error));
  }
}

const canvas = document.createElement('canvas');

function grab(source, crop, width, height) {
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** 只取畫面上看得到的範圍（影片是 object-fit: cover） */
function grabFrame(video) {
  const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
  const width = video.clientWidth / scale;
  const height = video.clientHeight / scale;
  const crop = { x: (video.videoWidth - width) / 2, y: (video.videoHeight - height) / 2, width, height };
  const shrink = Math.min(1, FRAME_WIDTH / width);
  return grab(video, crop, width * shrink, height * shrink);
}

async function scanLoop(current, scan) {
  const video = $('scanv');
  while (session === current && !current.done) {
    if (current.stream && !current.busy && video.readyState >= 2 && video.clientWidth) {
      const codes = await scan.read(grabFrame(video));
      if (session !== current || current.done) return;
      if (!current.busy) onCodes(current, codes);
    }
    await new Promise(resolve => setTimeout(resolve, SCAN_INTERVAL_MS));
  }
}

/* ---- 讀到 QR code ---- */

function collect(current, codes) {
  let recognized = false;
  for (const bytes of codes) {
    const side = sideOf(bytes);
    if (!side) continue;
    recognized = true;
    // 換了一張發票：先前讀到的右碼不能沿用
    if (side === 'left' && current.left && String(current.left) !== String(bytes)) current.right = null;
    current[side] = bytes;
  }
  // 同一個畫面裡左右都有時，右碼一定是這一張的
  const right = codes.find(bytes => sideOf(bytes) === 'right');
  if (right) current.right = right;
  return recognized;
}

function onCodes(current, codes) {
  if (!codes.length) return;
  if (!collect(current, codes)) {
    if (!current.left && !current.right) showStatus('這不是電子發票的 QR code');
    return;
  }
  markSides(current);
  if (!current.left) {
    showStatus('右邊讀到了，再對準左邊的 QR code');
    return;
  }
  const invoice = readInvoice(current.left, current.right);
  if (invoice.complete) {
    finish(current, invoice);
    return;
  }
  showStatus('左邊讀到了，再對準右邊的 QR code 讀品項');
  current.timer ??= setTimeout(() => {
    if (session === current && !current.busy) finish(current, readInvoice(current.left, current.right));
  }, RIGHT_CODE_WAIT_MS);
}

function finish(current, invoice) {
  if (current.done) return;
  current.done = true;
  clearTimeout(current.timer);
  $('scan').classList.add('done');
  showStatus('讀到了！');
  setTimeout(() => {
    if (session !== current) return; // 這段時間按了取消
    $('scan').close();
    fillFromInvoice(invoice);
  }, DONE_PAUSE_MS);
}

/* ---- 選照片 ---- */

async function readPhoto(file, scan) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const crop = { x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight };
    const longSide = Math.max(crop.width, crop.height);
    const best = {};
    for (const size of new Set(PHOTO_SIZES.map(limit => Math.min(limit, longSide)))) {
      const scale = size / longSide;
      collect(best, await scan.read(grab(image, crop, crop.width * scale, crop.height * scale)));
      if (best.left && readInvoice(best.left, best.right).complete) break;
    }
    return best;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function onPhoto(file) {
  const current = session;
  if (!current || current.done) return;
  current.busy = true;
  showStatus('讀取照片中…');
  try {
    const scan = await loadDecoder();
    const found = await readPhoto(file, scan).catch(() => null);
    if (session !== current) return;
    if (found?.left) {
      markSides(found);
      finish(current, readInvoice(found.left, found.right));
    } else if (!found) {
      showStatus('讀不到這張圖片');
    } else {
      showStatus(found.right ? '只讀到右邊的 QR code，左邊也要拍進去' : '照片裡找不到發票的 QR code，拍近一點、拍清楚再試');
    }
  } catch {
    if (session === current) showStatus('掃描功能載入失敗，請連上網路再試一次');
  } finally {
    current.busy = false;
  }
}

/* ---- 視窗 ---- */

async function openScanner() {
  const current = { left: null, right: null, stream: null, timer: undefined, busy: false, done: false };
  session = current;
  markSides(current);
  $('scan').classList.remove('done', 'nocam');
  showStatus(HINT);
  $('scan').showModal();
  startCamera(current);
  try {
    scanLoop(current, await loadDecoder());
  } catch {
    if (session === current) showStatus('掃描功能載入失敗，請連上網路再試一次');
  }
}

export function initScanner() {
  $('openscan').onclick = openScanner;
  $('closescan').onclick = () => $('scan').close();
  $('scan').addEventListener('close', () => {
    if (!session) return;
    clearTimeout(session.timer);
    stopCamera(session);
    session = null;
  });
  $('scanfile').addEventListener('change', async () => {
    const [file] = $('scanfile').files;
    if (file) await onPhoto(file);
    $('scanfile').value = '';
  });
  // 切到別的 App 時放掉相機，回來再打開
  document.addEventListener('visibilitychange', () => {
    if (!session || session.done) return;
    if (document.hidden) stopCamera(session);
    else if (!session.stream) startCamera(session);
  });
}
