const version = 'attira-shell-v1';
const shell = ['/', '/offline.html', '/offline.css', '/manifest.webmanifest', '/brand/icon-192.png', '/brand/logo-marfil.png', '/brand/arco-marfil.png', '/brand/wordmark-marfil.png', '/images/editorial.jpg'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('attira-shell-') && key !== version).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req=event.request;
  const url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin) return;
  if(req.mode==='navigate'){
    event.respondWith(fetch(req).then(response=>{
      if(response.ok && url.pathname==='/') {
        const copy=response.clone();
        event.waitUntil(caches.open(version).then(cache=>cache.put('/',copy)));
      }
      return response;
    }).catch(async()=> (await caches.match('/'))??(await caches.match('/offline.html'))??Response.error()));
    return;
  }
  if(!/^\/(assets|images|brand)\//.test(url.pathname)) return;
  event.respondWith(caches.match(req).then(cached=>cached??fetch(req).then(response=>{
    if(response.ok && !response.headers.get('content-type')?.includes('text/html')) {
      const copy=response.clone();
      event.waitUntil(caches.open(version).then(cache=>cache.put(req,copy)));
    }
    return response;
  })));
});