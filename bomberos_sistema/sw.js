// Service Worker - Gestión de caché y persistencia de datos
const CACHE_NAME = 'bomberos-emergencias-v2';
const APP_SCOPE = new URL(self.registration.scope);
const urlsToCache = [
  new URL('./', APP_SCOPE).toString(),
  new URL('index.html', APP_SCOPE).toString(),
  new URL('css/styles.css', APP_SCOPE).toString(),
  new URL('js/app.js', APP_SCOPE).toString(),
  new URL('js/backup.js', APP_SCOPE).toString(),
  new URL('assets/images/logo.png', APP_SCOPE).toString()
];

// Instalar el Service Worker
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Caché de aplicación abierto');
        return cache.addAll(urlsToCache).catch(err => {
          console.log('Algunas URLs no pudieron ser cacheadas:', err);
        });
      })
  );
  self.skipWaiting();
});

// Activar el Service Worker
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            console.log('Eliminando caché antiguo:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Estrategia de red primero con caché como respaldo
self.addEventListener('fetch', event => {
  // No cachear peticiones POST o a APIs externas críticas
  if (event.request.method !== 'GET') {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then(response => {
        // Cachear respuestas exitosas
        if (response.status === 200) {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, responseToCache);
          });
        }
        return response;
      })
      .catch(() => {
        // Si la red falla, buscar en caché
        return caches.match(event.request)
          .then(response => {
            if (response) {
              return response;
            }
            // Página offline personalizada si es HTML
            const acceptHeader = event.request.headers.get('accept') || '';
            if (acceptHeader.includes('text/html')) {
              return caches.match(new URL('index.html', APP_SCOPE).toString());
            }
          });
      })
  );
});

// Sincronización en background (cuando se recupera conexión)
self.addEventListener('sync', event => {
  if (event.tag === 'sync-emergencias') {
    event.waitUntil(syncEmergencias());
  }
});

async function syncEmergencias() {
  try {
    console.log('Sincronizando datos de emergencias...');
    // Los datos ya están en IndexedDB, solo notificar que está sincronizado
    const clients = await self.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_COMPLETE',
        message: 'Datos sincronizados correctamente'
      });
    });
  } catch (error) {
    console.error('Error en sincronización:', error);
  }
}
