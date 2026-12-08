/**
 * "Sign in with Google" for admin (ADR-0014). OpenID Connect authorization-code flow with state,
 * PKCE and a nonce. The ID token comes straight from Google's token endpoint over TLS with our
 * client secret, so (per OIDC Core §3.1.3.7) we check its claims (iss, aud, exp, nonce) rather
 * than its signature. An interface so tests never touch the network.
 */
export interface GoogleUser {
  /** Google's stable account id. */
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

export interface GoogleOAuth {
  authorizeUrl(p: {
    state: string;
    codeChallenge: string;
    nonce: string;
    redirectUri: string;
  }): string;
  /** Exchange the callback code for the signed-in user (claims checked). */
  userFromCode(p: {
    code: string;
    codeVerifier: string;
    nonce: string;
    redirectUri: string;
  }): Promise<GoogleUser>;
}

const TIMEOUT_MS = 8000;
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/** Decode a JWT's payload (no signature check: see the note at the top). */
function payload(jwt: string): Record<string, unknown> {
  const part = jwt.split('.')[1];
  if (!part) throw new Error('google id_token is malformed');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

/** Validate the ID token's claims; returns the user. Exported for tests. */
export function checkIdToken(
  claims: Record<string, unknown>,
  clientId: string,
  nonce: string,
  nowS = Math.floor(Date.now() / 1000),
): GoogleUser {
  if (!ISSUERS.has(String(claims.iss))) throw new Error('google id_token: wrong issuer');
  const aud = claims.aud;
  if (aud !== clientId && !(Array.isArray(aud) && aud.includes(clientId)))
    throw new Error('google id_token: wrong audience');
  if (typeof claims.exp !== 'number' || claims.exp < nowS - 60)
    throw new Error('google id_token: expired');
  if (claims.nonce !== nonce) throw new Error('google id_token: nonce mismatch');
  if (typeof claims.sub !== 'string' || !/^[0-9]{1,64}$/.test(claims.sub))
    throw new Error('google id_token: bad subject');
  if (typeof claims.email !== 'string') throw new Error('google id_token: no email');
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: claims.email_verified === true || claims.email_verified === 'true',
    name: typeof claims.name === 'string' ? claims.name.slice(0, 100) : null,
  };
}

export function googleOAuth(clientId: string, clientSecret: string): GoogleOAuth {
  return {
    authorizeUrl({ state, codeChallenge, nonce, redirectUri }) {
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      }).toString();
      return u.toString();
    },

    async userFromCode({ code, codeVerifier, nonce, redirectUri }) {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          code_verifier: codeVerifier,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = (await res.json()) as { id_token?: string; error?: string };
      if (!res.ok || !body.id_token)
        throw new Error(`google token exchange failed: ${body.error ?? res.status}`);
      // We only needed identity; the access token is never used or stored.
      return checkIdToken(payload(body.id_token), clientId, nonce);
    },
  };
}
