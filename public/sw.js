// Retire the earlier offline app shell. Cloud register actions require connectivity.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil((async()=>{try{const keys=await caches.keys();for(const name of keys){if((/(^|-)precache-v\d+-|(^|-)runtime-|(^|-)googleAnalytics-/.test(name)&&name.endsWith(self.registration.scope))||name==='bandobast-assets')await caches.delete(name);}await self.clients.claim();}finally{await self.registration.unregister();}})()));
