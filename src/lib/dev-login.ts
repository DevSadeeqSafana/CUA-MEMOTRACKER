// Development login: sign in as any active user by typing their email, with no Google
// step. For local testing only. It is on only when BOTH hold:
//   - NODE_ENV is not 'production' (next build / next start always run as production), and
//   - NEXT_PUBLIC_DEV_LOGIN=true is set (kept in .env.local, which git ignores).
// The server provider (src/auth.ts) and the login form (src/app/page.tsx) both check this,
// so a production deployment never offers it or accepts it, even if the flag is copied.

export const DEV_LOGIN_PROVIDER = 'dev-login';

export function devLoginEnabled(): boolean {
    return process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEV_LOGIN === 'true';
}
