import type { MetadataRoute } from 'next';

// Web app manifest (served at /manifest.webmanifest). It is what lets phones and
// tablets install IMTS to the home screen and open it full-screen like an app.
export default function manifest(): MetadataRoute.Manifest {
    return {
        id: '/dashboard',
        name: 'IMTS – Cosmopolitan University Abuja',
        short_name: 'IMTS',
        description: 'Internal Memo Tracker System for Cosmopolitan University Abuja.',
        start_url: '/dashboard',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f4f7fb',
        theme_color: '#0b2a5b',
        categories: ['business', 'productivity'],
        icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
    };
}
