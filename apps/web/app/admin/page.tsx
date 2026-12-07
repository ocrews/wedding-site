import { cookies } from 'next/headers';

// Admin shell. Auth is enforced by the API (`/admin/me`); this page only renders what it says.
// The guest list, CSV import and slip printing land here in the next PR.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin' };

type Me =
  | { ok: true; login: string; name: string | null; fake: boolean }
  | { ok: false; mode: 'github' | 'fake' | 'off' | 'unknown' };

async function whoAmI(): Promise<Me> {
  const session = (await cookies()).get('__Host-admin')?.value;
  try {
    const res = await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:4000'}/admin/me`, {
      headers: session ? { cookie: `__Host-admin=${session}` } : {},
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    const body = (await res.json()) as Record<string, unknown>;
    if (res.ok) {
      return {
        ok: true,
        login: String(body.login),
        name: (body.name as string) ?? null,
        fake: body.fake === true,
      };
    }
    const mode = body.mode;
    return {
      ok: false,
      mode: mode === 'github' || mode === 'fake' || mode === 'off' ? mode : 'unknown',
    };
  } catch {
    return { ok: false, mode: 'unknown' };
  }
}

const button =
  'rounded-full border-2 border-accent bg-surface px-6 py-3 font-display text-lg transition hover:bg-accent hover:text-surface';

export default async function AdminPage() {
  const me = await whoAmI();

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="font-display text-4xl tracking-tight">Admin</h1>

      {me.ok ? (
        <>
          <p className="text-muted">
            Signed in as <strong>{me.name ?? me.login}</strong>
            {me.fake ? ' (preview test admin)' : ''}.
          </p>
          <p className="text-muted">Guest list and slips are coming next.</p>
          <form method="post" action="/api/admin/auth/logout">
            <button type="submit" className={button}>
              Sign out
            </button>
          </form>
        </>
      ) : me.mode === 'github' ? (
        <a className={button} href="/api/admin/auth/login">
          Sign in with GitHub
        </a>
      ) : me.mode === 'fake' ? (
        <form method="post" action="/api/admin/auth/fake-login">
          <button type="submit" className={button}>
            Sign in as test admin (preview only)
          </button>
        </form>
      ) : me.mode === 'off' ? (
        <p className="text-muted">Admin sign-in is not enabled on this site.</p>
      ) : (
        <p className="text-muted">Can’t reach the API right now. Try again in a minute.</p>
      )}
    </main>
  );
}
