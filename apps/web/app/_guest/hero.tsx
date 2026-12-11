import { Countdown } from './countdown';
import { PortalLink } from './portal-link';
import { Clothesline } from './photos/clothesline';
import { TentScene } from './tent-scene';
import type { Household, SiteSettings } from './types';

/** "Saturday, May 22, 2027" from an ISO date-time, in the wedding's own calendar day. */
export function weddingDay(at?: string) {
  const day = at?.slice(0, 10);
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function status(h: Household) {
  if (!h.responded) return { text: 'We haven’t heard from you yet', cta: 'RSVP', yes: false };
  const coming = h.invited.filter((g) => g.attending).length + h.extras.length;
  return coming > 0
    ? { text: `${coming} coming from your household`, cta: 'Edit RSVP', yes: true }
    : { text: 'Sorry you can’t make it', cta: 'Change RSVP', yes: false };
}

/**
 * Top of the page: the tent scene, string lights with polaroids, names, date, countdown, the
 * household's RSVP status and the two ways to RSVP (the form, or the DJ in the game).
 */
export function Hero({
  title,
  site,
  household,
}: {
  title: string;
  site: SiteSettings;
  household: Household;
}) {
  const s = status(household);
  const subline = site.subline ?? weddingDay(site.weddingAt);
  return (
    <header
      className="-mx-4 flex flex-col items-center gap-6 px-4 pt-8 pb-4 text-center"
      style={{
        background:
          'radial-gradient(ellipse at 50% 0%, var(--wd-color-bg-glow) 0%, transparent 70%)',
      }}
    >
      <TentScene className="w-full max-w-md" />
      <Clothesline />
      <p className="font-accent text-xs font-bold uppercase tracking-[0.3em] text-moss">
        {site.tagline ?? 'You’re invited to a party under the tent'}
      </p>
      <h1
        id="site-title"
        className="select-none font-display text-6xl leading-none tracking-tight sm:text-8xl"
      >
        {title}
      </h1>
      {subline && <p className="text-lg text-muted">{subline}</p>}
      {site.weddingAt && <Countdown at={site.weddingAt} />}
      <p>
        Welcome, <span className="font-bold">{household.greeting}</span> ·{' '}
        <span className={s.yes ? 'text-moss' : 'text-accent'}>{s.text}</span>
      </p>
      <div className="flex w-full max-w-xl flex-col gap-3 sm:flex-row">
        <a
          href="#rsvp"
          className="flex flex-1 items-center justify-center whitespace-nowrap rounded-full bg-accent px-6 py-4 text-lg font-bold text-on-accent transition hover:brightness-110"
        >
          {s.cta}
        </a>
        <PortalLink
          href={household.responded ? '/play' : '/play?rsvp=1'}
          className="flex flex-1 items-center justify-center whitespace-nowrap rounded-full border-2 border-accent px-6 py-4 text-lg font-bold text-accent transition hover:bg-accent/10"
        >
          {household.responded ? '🎮 Play' : '🎮 RSVP (the fun way)'}
        </PortalLink>
      </div>
    </header>
  );
}
