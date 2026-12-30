/* 翻書記帳本：離線快取。
   - 每個版本一個快取，裝進去的檔案都核對過雜湊，不會新舊混用；缺一個就不啟用，繼續用舊版。
   - 畫面和程式走快取優先，平常開啟不耗流量；有新版時由 index.html 比對 version.txt 後換版。
   - 字型切片檔名帶雜湊、跨版本共用；第 0 片隨版本安裝，其餘在背景補齊。 */
const V='__V__',C='flipledger-'+V,FONTS='flipledger-fonts';
const CORE=__CORE__; // 必要檔案：{檔名: 雜湊}
const EXTRA=__EXTRA__; // 圖示等，缺了也能用
const FONT_FILES=__FONTS__; // 第 0 片在最前，常用字在前；最後一個是掃發票用的 wasm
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
