/* IMTS service worker. Served at /sw.js by src/app/sw.js/route.ts, which replaces
 * __BUILD_ID__ with the build's id: every deploy therefore ships a byte-different
 * worker, which is how installed apps learn that an update is available.
 *
 * What it does:
 * - Static build files (/_next/static, icons): cache first. Their names are hashed, so
 *   a cached copy is never stale.
 * - Dashboard pages: network first. A copy of each page the user opens is kept, and
 *   shown read-only when there is no connection. Pages never opened fall back to /offline.
 * - Everything else (server actions, /api, POSTs, other sites): untouched, never cached.
 * - Pop-up notifications: shows pushes and opens the memo when one is tapped (bottom of file).
 *
 * A new version waits until the user taps "Reload" (message SKIP_WAITING), so a page in
 * use is never swapped out under them. Caches from older versions are deleted on activate.
 */
const VERSION = '__BUILD_ID__';
const STATIC_CACHE = `imts-static-${VERSION}`;
const PAGE_CACHE = `imts-pages-${VERSION}`;
const OFFLINE_URL = '/offline';
const PRECACHE = [OFFLINE_URL, '/icons/icon-192.png', '/CUALogo.png'];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keep = new Set([STATIC_CACHE, PAGE_CACHE]);
        for (const key of await caches.keys()) {
            if (key.startsWith('imts-') && !keep.has(key)) await caches.delete(key);
        }
        await self.clients.claim();
    })());
});

self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
    // Sign-out, or a different user signing in: drop every saved page
    if (event.data === 'CLEAR_USER_DATA') {
        event.waitUntil(caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k.startsWith('imts-pages-')).map((k) => caches.delete(k)))));
    }
});

const isStatic = (url) =>
    url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/fonts/');

async function cacheFirst(request) {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) {
        const cache = await caches.open(STATIC_CACHE);
        cache.put(request, response.clone());
    }
    return response;
}

async function pageNetworkFirst(request) {
    const url = new URL(request.url);
    try {
        const response = await fetch(request);
        // Keep only real dashboard pages: not a redirect to the login page, not an error
        if (response.ok && !response.redirected && response.type === 'basic' && url.pathname.startsWith('/dashboard')) {
            const cache = await caches.open(PAGE_CACHE);
            cache.put(request, response.clone());
        }
        return response;
    } catch {
        const cached = await caches.match(request, { cacheName: PAGE_CACHE });
        if (cached) return cached;
        const offline = await caches.match(OFFLINE_URL, { cacheName: STATIC_CACHE });
        return offline || new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    }
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.startsWith('/api/')) return;

    if (isStatic(url)) {
        event.respondWith(cacheFirst(request));
    } else if (request.mode === 'navigate') {
        event.respondWith(pageNetworkFirst(request));
    }
});

// ─── Pop-up notifications (Web Push) ─────────────────────────────────────────
// Sent by src/lib/notify.ts whenever a notification is created for this user:
// a memo sent to them, a memo moving on, replies, consultations, payments.

self.addEventListener('push', (event) => {
    let data = {};
    try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
    const title = data.title || 'IMTS';
    event.waitUntil(self.registration.showNotification(title, {
        body: data.body || 'You have a new notification.',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: data.tag,
        renotify: Boolean(data.tag),
        data: { url: data.url || '/dashboard' },
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = new URL((event.notification.data && event.notification.data.url) || '/dashboard', self.location.origin).href;
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        // Reuse an open IMTS window: bring it forward and open the memo there
        for (const client of windows) {
            if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
                await client.focus();
                if ('navigate' in client) await client.navigate(target).catch(() => {});
                return;
            }
        }
        await self.clients.openWindow(target);
    })());
});
