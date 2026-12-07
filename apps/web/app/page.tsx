import Link from 'next/link';
import { cookies } from 'next/headers';
import { CodeEntry } from './_guest/code-entry';
import { EasterEggs, SiteGnome } from './_eggs/easter-eggs';
import { ReportProblem } from './_guest/report-problem';
import { RsvpForm } from './_guest/rsvp-form';
import { Section } from './_guest/sections';
import { Tabs } from './_guest/tabs';
import type { ContentSection, Household } from './_guest/types';

// Guest home. Without a household session: only the site title and a code box (nothing else is
// public). With one: a welcome and the RSVP. Household data is fetched server-side per request
// and the page is never cached (see next.config.ts).
export const dynamic = 'force-dynamic';

async function guestApi<T>(path: string, session: string): Promise<T | null> {
  try {
    const res = await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:4000'}${path}`, {
      headers: { cookie: `__Host-hh=${session}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export default async function Home() {
  const session = (await cookies()).get('__Host-hh')?.value;
  const [h, content] = session
    ? await Promise.all([
        guestApi<Household>('/guest/me', session),
        guestApi<{ sections: ContentSection[] }>('/guest/content', session),
      ])
    : [null, null];
  const sections = content?.sections ?? [];
  const today = new Date().toISOString().slice(0, 10);
  // Set per environment (e.g. the couple's first names); nothing real lives in the repo.
  const title = process.env.SITE_TITLE ?? 'Under the tent';

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center gap-8 px-4 pt-12 pb-24 text-center">
      <div
        aria-hidden
        className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-accent bg-surface shadow-[0_0_40px_-8px_var(--color-accent)]"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-accent" />
      </div>
      <h1 id="site-title" className="select-none font-display text-4xl tracking-tight">
        {title}
      </h1>
      {h ? (
        <>
          <div className="fixed right-3 top-3 z-20">
            <ReportProblem />
          </div>
          <EasterEggs titleId="site-title" />
          <p className="text-lg text-muted">
            Welcome, <span className="text-text">{h.greeting}</span>
          </p>
          <Link
            href="/play"
            className="flex w-full items-center justify-between rounded-2xl border-2 border-accent bg-surface px-5 py-4 text-left transition hover:bg-accent/10"
          >
            <span>
              <span className="block font-display text-xl">Explore the party grounds</span>
              <span className="text-sm text-muted">
                A little 8-bit adventure. Totally optional.
              </span>
            </span>
            <span className="font-display text-2xl text-accent">▶</span>
          </Link>
          <Tabs
            tabs={[
              { key: 'rsvp', label: 'RSVP' },
              ...sections.map(({ key, label }) => ({ key, label })),
            ]}
          />
          <section id="rsvp" className="flex w-full scroll-mt-16 flex-col gap-4">
            <h2 className="font-display text-3xl">RSVP</h2>
            <RsvpForm initial={h} />
          </section>
          {sections.map((sec) => (
            <Section key={sec.key} section={sec} today={today} />
          ))}
          <SiteGnome />
        </>
      ) : (
        <div className="flex w-full flex-1 flex-col items-center justify-center pb-24">
          <CodeEntry />
        </div>
      )}
    </main>
  );
}
