import { Countdown } from './countdown';
import { Clothesline } from './photos/clothesline';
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

export type Edition = 'evening' | 'weekend' | 'tonight';

/**
 * Which edition of the paper to print: the ordinary evening edition, the wedding-weekend edition
 * (the day before through the day after), or "tonight" on the day itself. Uses the wedding's own
 * calendar day from `weddingAt` (it carries its UTC offset).
 */
export function edition(weddingAt?: string, now = new Date()): Edition {
  const m = weddingAt?.match(/^(\d{4}-\d{2}-\d{2})T.*?(Z|[+-]\d{2}:\d{2})$/);
  if (!m) return 'evening';
  const offset =
    m[2] === 'Z'
      ? 0
      : (m[2]!.startsWith('-') ? -1 : 1) *
        (Number(m[2]!.slice(1, 3)) * 60 + Number(m[2]!.slice(4, 6)));
  const local = new Date(now.getTime() + offset * 60_000).toISOString().slice(0, 10);
  const days = Math.round(
    (Date.parse(`${local}T00:00:00Z`) - Date.parse(`${m[1]}T00:00:00Z`)) / 86_400_000,
  );
  if (days === 0) return 'tonight';
  return days >= -1 && days <= 1 ? 'weekend' : 'evening';
}

const EDITION_LABEL: Record<Edition, string> = {
  evening: 'Evening Edition',
  weekend: 'Wedding Weekend Edition',
  tonight: 'Special Late Edition',
};

/** The nameplate: "The Wedding Gazette" in blackletter between two rules, with the folio line. */
export function Masthead({ edition: ed }: { edition: Edition }) {
  return (
    <div className="w-full text-center">
      <div className="gz-smallcaps flex items-center justify-between gap-2 border-b border-line pb-1 text-[0.7rem] text-muted sm:text-xs">
        <span>Vol. I · No. 1</span>
        <span className="text-accent">{EDITION_LABEL[ed]}</span>
        <span>Price: one reply</span>
      </div>
      <div className="flex items-center justify-center gap-4 py-2 sm:gap-8">
        <span aria-hidden className="gz-seal hidden size-16 shrink-0 text-[0.55rem] sm:flex">
          O &amp; H
          <br />
          EST.
          <br />
          MMXXVII
        </span>
        <p className="gz-press font-masthead text-[2.6rem] leading-none text-text sm:text-7xl lg:text-8xl">
          The Wedding Gazette
        </p>
        <span aria-hidden className="gz-seal hidden size-16 shrink-0 text-[0.55rem] sm:flex">
          ALL
          <br />
          THE NEWS
          <br />
          FIT TO DANCE
        </span>
      </div>
      <div className="gz-rule" />
    </div>
  );
}

function status(h: Household) {
  if (!h.responded) return { text: 'We’ve not yet had your reply', cta: 'RSVP', yes: false };
  const coming = h.invited.filter((g) => g.attending).length + h.extras.length;
  return coming > 0
    ? { text: `${coming} attending from your household`, cta: 'Amend RSVP', yes: true }
    : { text: 'Sorry you can’t attend', cta: 'Change RSVP', yes: false };
}

/**
 * The front page: nameplate, the inked tent with the photo string lights under it, then the
 * headline (names), date, countdown, the household's RSVP status and the two ways to RSVP (the
 * form, or the DJ in the game). On wide screens the drawing and the story sit side by side.
 */
export function Hero({
  title,
  site,
  household,
  edition: ed,
}: {
  title: string;
  site: SiteSettings;
  household: Household;
  edition: Edition;
}) {
  const s = status(household);
  const subline = site.subline ?? weddingDay(site.weddingAt);
  const kicker =
    ed === 'tonight'
      ? 'Tonight! Wed under canvas'
      : (site.tagline ?? 'Extra! Extra! You are cordially invited to a party under the tent');
  return (
    <header className="flex flex-col items-center gap-6 pt-4 text-center">
      <Masthead edition={ed} />
      <div className="grid w-full items-center gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
        <div className="flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static drawing */}
          <img
            src="/gazette/tent.svg"
            alt="A hand-inked drawing of the striped party tent wrapped in ivy, the couple at the DJ table with lasers behind them"
            width={390}
            height={260}
            className="w-full max-w-xl"
          />
          <Clothesline />
        </div>
        <div className="flex flex-col items-center gap-5 lg:border-l lg:border-line lg:pl-10">
          <p className="font-accent text-sm uppercase tracking-[0.18em] text-accent">{kicker}</p>
          <h1
            id="site-title"
            className="gz-press select-none font-display text-6xl leading-[0.95] sm:text-8xl"
          >
            {title}
          </h1>
          {subline && <p className="gz-smallcaps text-lg text-muted">{subline}</p>}
          <div className="gz-rule-thin w-full max-w-sm" />
          {site.weddingAt && <Countdown at={site.weddingAt} />}
          <p className="italic">
            Welcome, <span className="font-bold not-italic">{household.greeting}</span>.{' '}
            <span className={s.yes ? 'text-moss' : 'text-accent'}>{s.text}.</span>
          </p>
          <div className="flex w-full max-w-xl flex-col gap-4 sm:flex-row">
            <a
              href="#rsvp"
              className="flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-accent px-6 py-3 text-base font-bold text-on-accent"
            >
              {s.cta}
            </a>
            <a
              href={household.responded ? '/play' : '/play?rsvp=1'}
              className="flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-full border-2 border-accent px-6 py-3 text-base font-bold text-accent"
            >
              {household.responded ? '▶ Play' : '▶ RSVP (the fun way)'}
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}
