// 打包：src/ → 根目錄（GitHub Pages 直接從根目錄提供檔案）。
// 版本號取自輸出內容的雜湊，內容沒變版本就不變，不必手動改。
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);

const common = { bundle: true, minify: true, charset: 'utf8', target: ['es2020', 'safari15'], legalComments: 'none', logLevel: 'warning' };
await Promise.all([
  build({ ...common, entryPoints: ['src/js/main.js'], outfile: 'app.js', format: 'iife' }),
  build({ ...common, entryPoints: ['src/css/app.css'], outfile: 'app.css', external: ['*.woff2', '*.webp'] }),
  build({ ...common, entryPoints: ['src/sync.js'], outfile: 'sync.js', format: 'iife' })
]);

const html = await readFile('src/index.html', 'utf8');
const sw = await readFile('src/sw.js', 'utf8');
const hash = createHash('sha256').update(html).update(sw);
for (const f of ['app.js', 'app.css', 'sync.js', 'pageflip.js', 'manifest.webmanifest']) hash.update(await readFile(f));
const v = hash.digest('hex').slice(0, 10);

await writeFile('index.html', html.replaceAll('__V__', v));
await writeFile('sw.js', sw.replaceAll('__V__', v));
await writeFile('version.txt', v + '\n');
console.log('built', v);
