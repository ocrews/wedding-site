import { cookies } from 'next/headers';
import { CodeEntry } from './_guest/code-entry';
import { EasterEggs, SiteGnome } from './_eggs/easter-eggs';
import { Hero, Masthead, edition } from './_guest/hero';
import { SocietyPages } from './_guest/society';
import { Fleuron, InkFilter } from './_guest/ornaments';
import { WelcomeReel } from './_guest/welcome-reel';
import { CoupleName } from './_guest/photos/couple-name';
import { columnSpan, PageModule } from './_guest/modules';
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
      <div data-theme="gazette" className="min-h-dvh bg-bg font-body text-text">
        <div className="px-2 py-3 sm:px-6 sm:py-6">
          <main className="gz-sheet mx-auto flex min-h-[calc(100dvh-1.5rem)] max-w-xl flex-col items-center gap-5 px-4 pt-5 pb-16 text-center">
            <Masthead edition="evening" />
            {/* eslint-disable-next-line @next/next/no-img-element -- static drawing */}
            <img
              src="/gazette/tent.svg"
              alt="A hand-inked drawing of the striped party tent, wrapped in ivy"
              width={390}
              height={260}
              className="w-full max-w-sm"
            />
            <h1 id="site-title" className="gz-press select-none font-display text-5xl leading-none">
              {title}
            </h1>
            <div className="flex w-full flex-1 flex-col items-center justify-center pb-16">
              <CodeEntry />
            </div>
            <span aria-hidden className="gz-corner" />
          </main>
        </div>
      </div>
    );
  }

  const site = content?.site ?? { theme: 'gazette' };
  // If content failed to load, still show the RSVP so the page is never a dead end.
  const sections = content?.sections ?? [{ key: 'rsvp', label: 'RSVP', kind: 'widget', items: [] }];
  const today = new Date().toISOString().slice(0, 10);

  const ed = edition(site.weddingAt);
  // The front page carries the schedule (left) and travel + stay (right) when they're switched on;
  // every other module flows into newspaper columns below, in admin's order.
  const FRONT = ['schedule', 'travel', 'stay'];
  const front = (key: string) => sections.find((x) => x.key === key);
  const mod = (sec: (typeof sections)[number] | undefined) =>
    sec && <PageModule key={sec.key} section={sec} household={h} today={today} />;
  const rest = sections.filter((x) => !FRONT.includes(x.key));

  // One look for every guest now: The Wedding Gazette (the old theme presets are retired).
  return (
    <div
      id="top"
      data-theme="gazette"
      data-edition={ed}
      className="min-h-dvh bg-bg font-body text-text"
    >
      {/* If the story fails to load, there's no gate: the page is never a dead end. */}
      {story && <StoryGate story={story} responded={h.responded} />}
      <CoupleName title={title} />
      <SiteNav tabs={sections.map(({ key, label }) => ({ key, label }))} story={!!story} />
      <div className="px-2 py-3 sm:px-6 sm:py-6">
        <div className="gz-sheet mx-auto max-w-6xl">
          <main className="flex flex-col gap-12 px-4 pb-10 sm:px-8">
            <Hero
              title={title}
              site={site}
              household={h}
              edition={ed}
              left={mod(front('schedule'))}
              right={
                <>
                  {mod(front('travel'))}
                  {mod(front('stay'))}
                </>
              }
            />
            {story && (
              <>
                <Fleuron />
                <div className="mx-auto w-full max-w-xl">
                  <WelcomeReel line="Dear friends, we are so very glad you came. Pull up a chair, have a look about, and we shall see you under the canvas." />
                </div>
              </>
            )}
            <Fleuron />
            <div className="grid gap-x-10 gap-y-12 lg:grid-flow-row-dense lg:grid-cols-3">
              {rest.map((sec) => (
                <PageModule
                  key={sec.key}
                  section={sec}
                  household={h}
                  today={today}
                  className={columnSpan(sec.key)}
                />
              ))}
              <SocietyPages clips={site.clippings} />
            </div>
          </main>
          <footer className="gz-rule mx-4 flex flex-col items-center gap-2 py-6 text-center text-xs italic text-muted sm:mx-8">
            <span>Printed with love under canvas · {monogram(title)}</span>
            <span className="not-italic">
              Intro film: 3D models by ItsKrish7, fisherfx.pro, sedayuzlu and adiko1889 (
              <a
                href="https://creativecommons.org/licenses/by/4.0/"
                className="underline underline-offset-2"
                rel="license noopener"
                target="_blank"
              >
                CC BY 4.0
              </a>
              ) · Music: “Kitten on the Keys,” Zez Confrey, 1921
            </span>
            <ReportProblem />
            <SiteGnome />
          </footer>
          <span aria-hidden className="gz-corner" />
        </div>
      </div>
      <EasterEggs titleId="site-title" />
      <InkFilter />
    </div>
  );
}
