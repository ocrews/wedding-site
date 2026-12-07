import { Countdown } from './countdown';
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
  if (!h.responded) return { text: 'We haven’t heard from you yet', cta: 'RSVP now', yes: false };
  const coming = h.invited.filter((g) => g.attending).length + h.extras.length;
  return coming > 0
    ? { text: `${coming} coming from your household`, cta: 'Edit RSVP', yes: true }
    : { text: 'Sorry you can’t make it', cta: 'Change RSVP', yes: false };
}

const BULBS = [0, 14, 22, 14, 0, 14, 22, 14, 0];

/** Top of the page: string lights, names, date, countdown and the household's RSVP status. */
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
      className="-mx-4 flex flex-col items-center gap-6 px-4 pt-14 pb-4 text-center"
      style={{
        background:
          'radial-gradient(ellipse at 50% 0%, var(--wd-color-bg-glow) 0%, transparent 70%)',
      }}
    >
      <div aria-hidden className="flex justify-center gap-6 sm:gap-9">
        {BULBS.map((y, i) => (
          <span
            key={i}
            className="h-2.5 w-2.5 rounded-full bg-light motion-safe:animate-[wd-twinkle_4s_ease-in-out_infinite]"
            style={{
              marginTop: y,
              boxShadow: '0 0 16px 6px color-mix(in srgb, var(--wd-color-light) 50%, transparent)',
              animationDelay: `${(i % 4) * 0.9}s`,
            }}
          />
        ))}
      </div>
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
      <div
        className={`mt-2 inline-flex flex-wrap items-center justify-center gap-3 rounded-card border bg-surface px-5 py-3 sm:rounded-full sm:py-2 sm:pr-2 ${
          s.yes ? 'border-moss' : 'border-accent'
        }`}
      >
        <span>
          Welcome, <span className="font-bold">{household.greeting}</span> ·{' '}
          <span className={s.yes ? 'text-moss' : 'text-accent'}>{s.text}</span>
        </span>
        <a
          href="#rsvp"
          className={`rounded-full px-4 py-2 text-sm font-bold text-on-accent ${
            s.yes ? 'bg-moss' : 'bg-accent'
          }`}
        >
          {s.cta}
        </a>
      </div>
    </header>
  );
}
