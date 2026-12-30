// 打包：src/ → 根目錄（GitHub Pages 直接從根目錄提供檔案）。
// 版本號取自所有輸出檔的內容雜湊，內容沒變版本就不變，不必手動改。
// 字型切片（fonts/ 與 src/css/fonts.css）另由 scripts/split_font.py 產生。
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { copyFile, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const sha = data => createHash('sha256').update(data).digest('hex').slice(0, 16);

const common = { bundle: true, minify: true, charset: 'utf8', target: ['es2020', 'safari15'], legalComments: 'none', logLevel: 'warning' };
// 輸出叫 cloud.js 而不是 sync.js：v24 以前的 service worker 不看版本參數，同名會拿到它存的舊檔
const SYNC = 'cloud.js';
const renameSync = s => s.replaceAll('sync.js', SYNC);
// 解碼器的 wasm 檔名帶內容雜湊，和字型一樣跨版本共用，升級套件時才會換
const wasmSource = fileURLToPath(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm'));
const wasm = `zxing-reader.${sha(await readFile(wasmSource)).slice(0, 8)}.wasm`;
for (const f of await readdir('.')) if (/^zxing-reader\..*\.wasm$/.test(f) && f !== wasm) await rm(f);
await copyFile(wasmSource, wasm);

await Promise.all([
  build({ ...common, entryPoints: ['src/js/main.js'], outfile: 'app.js', format: 'iife' }),
  build({ ...common, entryPoints: ['src/css/app.css'], outfile: 'app.css', external: ['*.woff2', '*.webp'] }),
  build({ ...common, entryPoints: ['src/sync.js'], outfile: SYNC, format: 'iife' }),
  build({ ...common, entryPoints: ['src/scan.js'], outfile: 'scan.js', format: 'iife', define: { __WASM__: JSON.stringify(wasm) } })
]);
await writeFile('app.js', renameSync(await readFile('app.js', 'utf8')));

const css = await readFile('app.css', 'utf8');
const fonts = (await readdir('fonts')).filter(f => f.endsWith('.woff2')).sort().map(f => 'fonts/' + f);
const missing = fonts.filter(f => !css.includes(f));
if (!fonts.length || missing.length) throw new Error('app.css 沒有引用字型切片（要 @import "./fonts.css"）：' + missing.slice(0, 3));
for (const f of fonts) if (!sha(await readFile(f)).startsWith(f.split('.')[1])) throw new Error('字型檔名與內容不符，請重跑 split_font.py：' + f);

const html = renameSync(await readFile('src/index.html', 'utf8'));
const sw = await readFile('src/sw.js', 'utf8');

const CORE = ['index.html', 'app.js', 'app.css', SYNC, 'scan.js', 'pageflip.js', 'bg.webp'];
const EXTRA = ['manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const lazy = [...fonts, wasm];
const hashes = async names => Object.fromEntries(await Promise.all(names.map(async f => [f, sha(await readFile(f))])));

const rest = await hashes([...CORE.slice(1), ...EXTRA]);
const v = sha(JSON.stringify([html, sw, rest, lazy])).slice(0, 10); // 字型和 wasm 檔名含內容雜湊
await writeFile('index.html', html.replaceAll('__V__', v));
await writeFile('sw.js', sw.replaceAll('__V__', v)
  .replace('__CORE__', JSON.stringify(await hashes(CORE)))
  .replace('__EXTRA__', JSON.stringify(await hashes(EXTRA)))
  .replace('__FONTS__', JSON.stringify(lazy)));
await writeFile('version.txt', v + '\n');
console.log('built', v);
