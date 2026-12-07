/** The two GitHub calls admin sign-in needs. An interface so tests never touch the network. */
export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
}

export interface GitHubOAuth {
  authorizeUrl(p: { state: string; codeChallenge: string; redirectUri: string }): string;
  /** Exchange the callback code for the signed-in user. The access token never leaves this call. */
  userFromCode(p: { code: string; codeVerifier: string; redirectUri: string }): Promise<GitHubUser>;
}

const TIMEOUT_MS = 8000;

export function githubOAuth(clientId: string, clientSecret: string): GitHubOAuth {
  return {
    authorizeUrl({ state, codeChallenge, redirectUri }) {
      const u = new URL('https://github.com/login/oauth/authorize');
      u.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        allow_signup: 'false',
      }).toString();
      return u.toString();
    },

    async userFromCode({ code, codeVerifier, redirectUri }) {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          code_verifier: codeVerifier,
          redirect_uri: redirectUri,
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const token = (await tokenRes.json()) as { access_token?: string; error?: string };
      if (!tokenRes.ok || !token.access_token) {
        // GitHub returns 200 with {error} for bad codes; only the error code is safe to surface.
        throw new Error(`github token exchange failed: ${token.error ?? tokenRes.status}`);
      }
      const auth = { authorization: `Bearer ${token.access_token}` };
      try {
        const userRes = await fetch('https://api.github.com/user', {
          headers: {
            ...auth,
            accept: 'application/vnd.github+json',
            'user-agent': 'wedding-site-admin',
          },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!userRes.ok) throw new Error(`github /user failed: ${userRes.status}`);
        const u = (await userRes.json()) as GitHubUser;
        if (!Number.isSafeInteger(u.id) || typeof u.login !== 'string') {
          throw new Error('github /user returned an unexpected shape');
        }
        return { id: u.id, login: u.login, name: u.name ?? null };
      } finally {
        // We only needed identity: revoke the user token right away (best effort).
        await fetch(`https://api.github.com/applications/${clientId}/token`, {
          method: 'DELETE',
          headers: {
            authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
            accept: 'application/vnd.github+json',
            'user-agent': 'wedding-site-admin',
          },
          body: JSON.stringify({ access_token: token.access_token }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        }).catch(() => {});
      }
    },
  };
}
