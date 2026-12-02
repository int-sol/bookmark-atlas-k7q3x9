/* Bookmark Atlas Offline — service worker */
const V='20261202-2108';
const SHELL='atlas-shell-'+V, MEDIA='atlas-media-v1';
const SHELL_FILES=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(SHELL).then(c=>c.addAll(SHELL_FILES.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('atlas-shell-')&&k!==SHELL).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
async function ranged(req,res){
  const range=req.headers.get('range');
  if(!range) return res;
  const blob=await res.blob(), size=blob.size;
  const m=/bytes=(\d*)-(\d*)/.exec(range)||[];
  let s=m[1]?+m[1]:0, e=m[2]?+m[2]:size-1;
  if(!m[1]&&m[2]){s=Math.max(0,size-+m[2]);e=size-1}
  e=Math.min(e,size-1);
  if(s>e||s>=size) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  return new Response(blob.slice(s,e+1),{status:206,headers:{'Content-Type':res.headers.get('Content-Type')||'application/octet-stream','Content-Range':`bytes ${s}-${e}/${size}`,'Content-Length':String(e-s+1),'Accept-Ranges':'bytes'}});
}
self.addEventListener('fetch',e=>{
  const req=e.request; if(req.method!=='GET') return;
  const url=new URL(req.url);
  if(url.origin!==location.origin) return;
  const scope=new URL(self.registration.scope);
  const rel=url.pathname.slice(scope.pathname.length);
  if(rel.startsWith('packs/')) return; // always network; the page slices packs into the media cache
  if(rel.startsWith('m/')){
    e.respondWith((async()=>{
      const c=await caches.open(MEDIA);
      const hit=await c.match(url.origin+url.pathname);
      if(hit) return ranged(req,hit);
      const r=url.searchParams.get('r');
      if(r){try{return await fetch(r,{mode:'no-cors'})}catch(_){}}
      return new Response('',{status:404});
    })());
    return;
  }
  // app shell: cache first, refresh in background when online
  e.respondWith((async()=>{
    const c=await caches.open(SHELL);
    const key=req.mode==='navigate'?'./index.html':req;
    const hit=await c.match(key,{ignoreSearch:true});
    const net=fetch(req).then(r=>{ if(r.ok&&r.type==='basic'&&(req.mode==='navigate'||SHELL_FILES.some(f=>url.pathname.endsWith(f.slice(1))))) c.put(key,r.clone()); return r; });
    if(hit){ e.waitUntil(net.catch(()=>{})); return hit; }
    try{ return await net }catch(_){ return (await c.match('./index.html'))||new Response('Offline',{status:503}); }
  })());
});
