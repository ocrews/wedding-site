import { cookies } from 'next/headers';
import { CodeEntry } from './_guest/code-entry';
import { EasterEggs, SiteGnome } from './_eggs/easter-eggs';
import { Hero } from './_guest/hero';
import { TentScene } from './_guest/tent-scene';
import { PageModule } from './_guest/modules';
import { ReportProblem } from './_guest/report-problem';
import { SiteNav } from './_guest/site-nav';
import { StoryGate } from './_guest/story/gate';
import type { Story } from '@wedding/schema/story';
import type { ContentSection, Household, SiteSettings } from './_guest/types';

// Guest home. Without a household session: only the site title and a code box (nothing else is
// public). With one: the hero, then every module admin has switched on, in admin's order.
// Household data is fetched server-side per request and the page is never cached (next.config.ts).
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

/** "Owen & Haley" → "O & H"; anything else → its first letter. */
function monogram(title: string) {
  const parts = title.split('&').map((p) => p.trim()[0]?.toUpperCase());
  return parts.length === 2 && parts.every(Boolean)
    ? `${parts[0]} & ${parts[1]}`
    : (title[0] ?? '');
}

export default async function Home() {
  const session = (await cookies()).get('__Host-hh')?.value;
  const [h, content, story] = session
    ? await Promise.all([
        guestApi<Household>('/guest/me', session),
        guestApi<{ site: SiteSettings; sections: ContentSection[] }>('/guest/content', session),
        guestApi<Story>('/guest/story', session),
      ])
    : [null, null, null];
  // Set per environment (e.g. the couple's first names); nothing real lives in the repo.
  const title = process.env.SITE_TITLE ?? 'Under the tent';

  if (!h) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center gap-6 px-4 pt-8 pb-24 text-center">
        <TentScene className="w-full max-w-sm" />
        <h1 id="site-title" className="select-none font-display text-5xl tracking-tight">
          {title}
        </h1>
        <div className="flex w-full flex-1 flex-col items-center justify-center pb-24">
          <CodeEntry />
        </div>
      </main>
    );
  }

  const site = content?.site ?? { theme: 'lantern' };
  // If content failed to load, still show the RSVP so the page is never a dead end.
  const sections = content?.sections ?? [{ key: 'rsvp', label: 'RSVP', kind: 'widget', items: [] }];
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div id="top" data-theme={site.theme} className="min-h-dvh bg-bg font-body text-text">
      {/* If the story fails to load, there's no gate: the page is never a dead end. */}
      {story && <StoryGate story={story} responded={h.responded} />}
      <SiteNav
        brand={monogram(title)}
        tabs={sections.map(({ key, label }) => ({ key, label }))}
        story={!!story}
      />
      <main className="mx-auto flex max-w-6xl flex-col gap-24 px-4 pb-24">
        <Hero title={title} site={site} household={h} />
        {sections.map((sec) => (
          <PageModule key={sec.key} section={sec} household={h} today={today} />
        ))}
      </main>
      <footer className="flex flex-col items-center gap-3 border-t border-line px-4 py-10 text-sm text-muted">
        <span className="font-display text-2xl text-accent">{monogram(title)}</span>
        <ReportProblem />
        <SiteGnome />
      </footer>
      <EasterEggs titleId="site-title" />
    </div>
  );
}
