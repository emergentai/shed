// "Continue with Google", through Better Auth (https://better-auth.com).
//
// Better Auth runs the OAuth dance: state, PKCE, the code exchange and reading the
// verified email from Google. It keeps its own small SQLite file (auth.db) for that.
// Once it has a verified email, Shed signs that person in exactly as a magic link
// would (same users table, same session cookie) and ends the Better Auth session, so
// there is still one notion of "who is signed in" and one way to sign out.
//
// Off unless SHED_GOOGLE_CLIENT_ID and SHED_GOOGLE_CLIENT_SECRET are set. The library
// is loaded only then, so a server without Google sign-in never imports it.
import path from 'node:path';
import fs from 'node:fs';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const GOOGLE_PATH = '/api/auth';

// opts: { clientId, clientSecret, secret?, baseUrl, dataDir, secure, provider? (extra provider options, for tests) }
export async function createGoogleSignIn(opts) {
  const [{ betterAuth }, { getMigrations }, { toNodeHandler }] = await Promise.all([
    import('better-auth'), import('better-auth/db/migration'), import('better-auth/node'),
  ]);
  const options = {
    appName: 'Shed',
    baseURL: opts.baseUrl,
    basePath: GOOGLE_PATH,
    secret: opts.secret || storedSecret(opts.dataDir),
    database: new DatabaseSync(path.join(opts.dataDir, 'auth.db')),
    telemetry: { enabled: false },
    trustedOrigins: [opts.baseUrl],
    // Shed has its own sign-in; Better Auth is here only for Google.
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: { clientId: opts.clientId, clientSecret: opts.clientSecret, prompt: 'select_account', ...(opts.provider || {}) },
    },
    // Only the Google flow is used; nothing else under /api/auth is a public endpoint Shed relies on.
    session: { expiresIn: 60 * 10, updateAge: 60 * 10 },
    // Over HTTPS its cookies are __Host- too, like Shed's own, so an app on a sibling subdomain can't
    // plant a Better Auth state or session (that would sign a visitor in as someone else). Better Auth
    // only knows the __Secure- prefix, so the __Host- one goes in the name and Secure is set directly.
    advanced: opts.secure
      ? { useSecureCookies: false, cookiePrefix: '__Host-shed-ba', defaultCookieAttributes: { secure: true, path: '/' } }
      : { useSecureCookies: false, cookiePrefix: 'shed-ba' },
    logger: { disabled: !!opts.quiet },
  };
  const auth = betterAuth(options);
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  const handler = toNodeHandler(auth);
  const headersOf = (req) => {
    const h = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) h.set(k, Array.isArray(v) ? v.join(', ') : String(v));
    return h;
  };

  return {
    // Better Auth's own routes: Google redirects back to /api/auth/callback/google.
    handle: (req, res) => handler(req, res),
    // Start: where to send the browser, plus the state cookie Better Auth needs back.
    async start(callbackPath, errorPath) {
      const r = await auth.api.signInSocial({
        body: { provider: 'google', callbackURL: callbackPath, errorCallbackURL: errorPath, disableRedirect: true },
        headers: new Headers({ origin: opts.baseUrl }), asResponse: true,
      });
      if (!r.ok) throw new Error(`Google sign-in could not start (${r.status}).`);
      const { url } = await r.json();
      return { url, cookies: r.headers.getSetCookie() };
    },
    // Finish: the verified email of whoever just came back from Google, or null.
    // Ends the Better Auth session either way; the cookies returned clear it in the browser.
    async finish(req) {
      const headers = headersOf(req);
      const s = await auth.api.getSession({ headers }).catch(() => null);
      let cookies = [];
      if (s) {
        const out = await auth.api.signOut({ headers, asResponse: true }).catch(() => null);
        cookies = out ? out.headers.getSetCookie() : [];
      }
      if (!s?.user?.email || !s.user.emailVerified) return { email: null, cookies };
      return { email: String(s.user.email).trim().toLowerCase(), cookies };
    },
    close: () => options.database.close(),
  };
}

// The secret signs Better Auth's state and session cookies. Set BETTER_AUTH_SECRET in
// production; otherwise one is made once and kept beside the database.
function storedSecret(dataDir) {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  const file = path.join(dataDir, 'auth-secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* first run */ }
  const s = randomBytes(32).toString('base64url');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}
