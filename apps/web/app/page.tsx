import { cookies } from 'next/headers';
import { CodeEntry } from './_guest/code-entry';
import { RsvpForm } from './_guest/rsvp-form';
import type { Household } from './_guest/types';

// Guest home. Without a household session: only the site title and a code box (nothing else is
// public). With one: a welcome and the RSVP. Household data is fetched server-side per request
// and the page is never cached (see next.config.ts).
export const dynamic = 'force-dynamic';

async function household(): Promise<Household | null> {
  const session = (await cookies()).get('__Host-hh')?.value;
  if (!session) return null;
  try {
    const res = await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:4000'}/guest/me`, {
      headers: { cookie: `__Host-hh=${session}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? ((await res.json()) as Household) : null;
  } catch {
    return null;
  }
}

export default async function Home() {
  const h = await household();
  // Set per environment (e.g. the couple's first names); nothing real lives in the repo.
  const title = process.env.SITE_TITLE ?? 'Under the tent';

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center gap-8 px-4 py-12 text-center">
      <div
        aria-hidden
        className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-accent bg-surface shadow-[0_0_40px_-8px_var(--color-accent)]"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-accent" />
      </div>
      <h1 className="font-display text-4xl tracking-tight">{title}</h1>
      {h ? (
        <>
          <p className="text-lg text-muted">
            Welcome, <span className="text-text">{h.greeting}</span>
          </p>
          <RsvpForm initial={h} />
        </>
      ) : (
        <div className="flex w-full flex-1 flex-col items-center justify-center pb-24">
          <CodeEntry />
        </div>
      )}
    </main>
  );
}
