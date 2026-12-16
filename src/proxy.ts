import NextAuth from 'next-auth';
import { authConfig } from './auth.config';

export default NextAuth(authConfig).auth;

export const config = {
    // https://nextjs.org/docs/app/building-your-application/routing/middleware#matcher
    // The service worker, the app manifest and the offline page must load without a
    // session (and without the signed-in redirect to /dashboard).
    matcher: ['/((?!api|_next/static|_next/image|sw\\.js$|manifest\\.webmanifest$|offline$|.*\\.png$).*)'],
};
