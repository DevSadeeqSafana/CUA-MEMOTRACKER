'use client';

import { clearOutbox } from '@/lib/offline-outbox';
import { disablePush } from '@/lib/push-client';

/**
 * Removes everything this device keeps for the signed-in user: saved copies of pages
 * (for offline reading), replies waiting to be sent, and its pop-up notifications. Called on sign-out and when a
 * different user signs in on the same device.
 */
export async function clearOfflineData() {
    try {
        // Stop this device getting the signed-out user's pop-ups
        await disablePush().catch(() => {});
        navigator.serviceWorker?.controller?.postMessage('CLEAR_USER_DATA');
        if ('clearAppBadge' in navigator) await navigator.clearAppBadge().catch(() => {});
        if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.filter(k => k.startsWith('imts-pages-')).map(k => caches.delete(k)));
        }
        await clearOutbox();
    } catch (e) {
        console.error('Could not clear offline data:', e);
    }
}

/** Is the app running from the home screen (installed) rather than in a browser tab? */
export function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** iPhone, iPod or iPad (iPadOS reports itself as a Mac, but with a touch screen). */
export function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
        || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** Phone or tablet: a touch-first device, where installing the app is worth suggesting. */
export function isMobileOrTablet() {
    if (isIOS()) return true;
    if (/Android|Mobi|Tablet|Silk|Kindle/i.test(navigator.userAgent)) return true;
    return window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches;
}
