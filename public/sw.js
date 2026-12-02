// Retira el service worker de la versión anterior del manual (abierta) para que nadie vea copias guardadas sin pasar por la clave.
self.addEventListener("install",function(){self.skipWaiting()});
self.addEventListener("activate",function(e){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).then(function(){return self.registration.unregister()}).then(function(){return self.clients.matchAll({type:"window"})}).then(function(cs){cs.forEach(function(c){try{c.navigate(c.url)}catch(e){}})}))});
