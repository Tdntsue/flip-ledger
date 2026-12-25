/* 翻書記帳本：離線快取。網頁走「網路優先」，其他檔案走「快取優先、背景更新」。 */
const C='flipledger-fc7de21bef';
const CORE=['./','./index.html','./pageflip.js','./app.js','./app.css','./chenyuluoyan.woff2','./apple-touch-icon.png','./icon-192.png','./icon-512.png','./manifest.webmanifest','./bg.webp'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin)return;
  if(u.pathname.endsWith('/version.txt'))return; // 一律走網路
  if(r.mode==='navigate'){
    e.respondWith(fetch(r).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put('./index.html',cp));return res})
      .catch(()=>caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(hit=>{
    const net=fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(r.url.split('?')[0],cp))}return res}).catch(()=>hit);
    return hit||net;
  }));
});
