// Офлайн-режим: сначала сеть (чтобы всегда была свежая версия), без сети — сохранённая копия.
const CACHE = 'teachclean-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
    const req = e.request;
    if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
    e.respondWith(
        fetch(req).then(resp => {
            if (resp.ok) {
                const copy = resp.clone();
                caches.open(CACHE).then(c => c.put(req, copy));
            }
            return resp;
        }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
});
