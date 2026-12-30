/* 翻書記帳本：離線快取。
   - 每個版本一個快取，裝進去的檔案都核對過雜湊，不會新舊混用；缺一個就不啟用，繼續用舊版。
   - 畫面和程式走快取優先，平常開啟不耗流量；有新版時由 index.html 比對 version.txt 後換版。
   - 字型切片檔名帶雜湊、跨版本共用；第 0 片隨版本安裝，其餘在背景補齊。 */
const V='ceb1b38220',C='flipledger-'+V,FONTS='flipledger-fonts';
const CORE={"index.html":"5344ffbe845c3aa3","app.js":"d76f41a6dc844f41","app.css":"4266ad7c5e1b8cb8","cloud.js":"61e58c0ce022a4f1","scan.js":"28074c7661e179e1","pageflip.js":"bbaca0bbef57a22b","bg.webp":"9f6ed8a53004c51d"}; // 必要檔案：{檔名: 雜湊}
const EXTRA={"manifest.webmanifest":"18df438d72fdbf75","apple-touch-icon.png":"ae450659d7b9fae8","icon-192.png":"aa71d1cc6fda703e","icon-512.png":"ec46bf30a979e263","icon-maskable-512.png":"35db07441200957f"}; // 圖示等，缺了也能用
const FONT_FILES=["fonts/hand-00.93a3b50d.woff2","fonts/hand-01.0d60d3cb.woff2","fonts/hand-02.f72a21d8.woff2","fonts/hand-03.36325e75.woff2","fonts/hand-04.4034513d.woff2","fonts/hand-05.b4d6f172.woff2","fonts/hand-06.31c7446a.woff2","fonts/hand-07.8f90c94a.woff2","fonts/hand-08.bc28857b.woff2","fonts/hand-09.380bcd22.woff2","fonts/hand-10.a5bcf766.woff2","fonts/hand-11.1cedaab8.woff2","fonts/hand-12.b91a044c.woff2","fonts/hand-13.7ae89157.woff2","fonts/hand-14.944fa6f6.woff2","fonts/hand-15.8f360231.woff2","fonts/hand-16.9cca78cb.woff2","fonts/hand-17.b9138532.woff2","fonts/hand-18.37a3fc14.woff2","fonts/hand-19.19ee6490.woff2","fonts/hand-20.3b23e62a.woff2","fonts/hand-21.99792b8e.woff2","fonts/hand-22.0d127967.woff2","fonts/hand-23.1c7b0fe6.woff2","fonts/hand-24.af5cebcb.woff2","fonts/hand-25.079fb44d.woff2","fonts/hand-26.7cb65fcc.woff2","fonts/hand-27.11eeb0c0.woff2","fonts/hand-28.c52f95c7.woff2","fonts/hand-29.93c7a80a.woff2","fonts/hand-30.fa88dbaa.woff2","fonts/hand-31.9c9e4d7a.woff2","fonts/hand-32.15ea1b30.woff2","fonts/hand-33.61e32fea.woff2","fonts/hand-34.9c1a9458.woff2","fonts/hand-35.7c8050d8.woff2","fonts/hand-36.da484be9.woff2","fonts/hand-37.e35686c3.woff2","fonts/hand-38.07454073.woff2","fonts/hand-39.bc5e1935.woff2","fonts/hand-40.7ea712d4.woff2","fonts/hand-41.0f31c738.woff2","fonts/hand-42.a1af3a25.woff2","fonts/hand-43.d5bd79ae.woff2","fonts/hand-44.bdbce711.woff2","fonts/hand-45.e9d3112e.woff2","fonts/hand-46.5a895feb.woff2","fonts/hand-47.be2c24c5.woff2","fonts/hand-48.30098683.woff2","fonts/hand-49.14bf7421.woff2","fonts/hand-50.99930c20.woff2","zxing-reader.98354cd6.wasm"]; // 第 0 片在最前，常用字在前；最後一個是掃發票用的 wasm
const ALL={...CORE,...EXTRA};
const base=new URL('./',location).href;

const digest=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
// 先用瀏覽器剛下載過的那一份；內容不對（過期）才重新向伺服器要
async function grab(name,hash){
  const url=base+(name==='index.html'?'':name)+(name in CORE?'?v='+V:'');
  for(const cache of ['default','reload']){
    const r=await fetch(url,{cache}).catch(()=>null);
    if(!r||!r.ok)continue;
    const b=await r.arrayBuffer();
    if((await digest(b)).startsWith(hash))return new Response(b,{headers:{'Content-Type':r.headers.get('Content-Type')||'application/octet-stream'}});
  }
  throw new Error('檔案下載失敗或版本不符：'+name);
}
const fontHash=f=>f.split('.')[1];
async function addFont(f){
  const c=await caches.open(FONTS);
  if(!await c.match(base+f))await c.put(base+f,await grab(f,fontHash(f)));
}
async function install(){
  const c=await caches.open(C);
  await Promise.all([addFont(FONT_FILES[0]),...Object.entries(CORE).map(async([n,h])=>c.put(base+n,await grab(n,h)))]);
  await Promise.allSettled(Object.entries(EXTRA).map(async([n,h])=>c.put(base+n,await grab(n,h))));
  await self.skipWaiting();
}
async function activate(){
  const keep=new Set(FONT_FILES.map(f=>base+f)),fc=await caches.open(FONTS);
  await Promise.all([
    ...(await caches.keys()).filter(k=>k.startsWith('flipledger-')&&k!==C&&k!==FONTS).map(k=>caches.delete(k)),
    ...(await fc.keys()).filter(r=>!keep.has(r.url)).map(r=>fc.delete(r))
  ]);
  await self.clients.claim();
  // 補字型不能放在 waitUntil 裡（會擋住開頁），改寄訊息給自己
  try{self.registration.active.postMessage('fonts')}catch(e){}
}
// 背景補齊其餘切片，一次兩片；開了省流量模式就只存用到的
let filling;
function fill(){
  if(navigator.connection&&navigator.connection.saveData)return Promise.resolve();
  return filling||(filling=(async()=>{
    const have=new Set((await (await caches.open(FONTS)).keys()).map(r=>r.url)),todo=FONT_FILES.filter(f=>!have.has(base+f));
    const run=async()=>{for(let f;f=todo.shift();)await addFont(f)};
    await Promise.all([run(),run()]);
  })().catch(()=>{}).finally(()=>{filling=null}));
}

self.addEventListener('install',e=>e.waitUntil(install()));
self.addEventListener('activate',e=>e.waitUntil(activate()));
self.addEventListener('message',e=>{if(e.data==='fonts')e.waitUntil(fill())});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||!u.href.startsWith(base))return;
  const name=u.href.slice(base.length).split(/[?#]/)[0],ver=u.searchParams.get('v');
  if(r.mode==='navigate'){
    if(name&&name!=='index.html')return;
    e.respondWith(page(u,ver));
    e.waitUntil(fill()); // 上次沒補完的字型接著補
  }else if(FONT_FILES.includes(name))e.respondWith(cached(FONTS,name,fontHash(name),r));
  else if(name in ALL){
    if(ver&&ver!==V&&name in CORE)return; // 別的版本的檔案不可以拿這版的頂替
    e.respondWith(cached(C,name,ALL[name],r));
  }
});
async function page(u,ver){
  const own=()=>caches.open(C).then(c=>c.match(base+'index.html'));
  // 網址指定了別的版本＝正在換版，向伺服器拿；離線就用手上這版
  if(ver&&ver!==V)try{const r=await fetch(u.href,{cache:'no-cache'});if(r.ok)return r}catch(e){}
  return await own()||fetch(u.href);
}
async function cached(cache,name,hash,r){
  const c=await caches.open(cache),hit=await c.match(base+name);
  if(hit)return hit;
  try{const res=await grab(name,hash);await c.put(base+name,res.clone());return res}catch(e){return fetch(r)}
}
