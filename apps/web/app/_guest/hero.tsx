import type { ReactNode } from 'react';
import { Countdown } from './countdown';
import { TentArt } from './gazette-art';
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

/**
 * The nameplate: the folio line, "The Wedding Gazette" in blackletter with an embossed seal, and
 * (signed in) the household's welcome line between double rules.
 */
export function Masthead({ edition: ed, welcome }: { edition: Edition; welcome?: ReactNode }) {
  return (
    <div className="w-full text-center">
      <div className="gz-smallcaps flex items-center justify-between gap-2 border-b border-line pb-1 text-[0.72rem] font-bold text-text sm:text-sm">
        <span>Vol. I · No. 1</span>
        <span className="text-accent">{EDITION_LABEL[ed]}</span>
        <span>Price: one RSVP</span>
      </div>
      <div className="flex items-center justify-center gap-5 py-3">
        <p className="gz-press font-masthead text-[2.5rem] leading-none text-text [text-shadow:0_0_18px_rgba(255,226,150,.18),0_1px_0_#000] sm:text-7xl lg:text-8xl">
          The Wedding Gazette
        </p>
        <span aria-hidden className="gz-seal hidden size-20 shrink-0 text-[0.6rem] sm:flex">
          O &amp; H
          <br />
          EST.
          <br />
          MMXXVII
        </span>
      </div>
      <div className="gz-rule" />
      {welcome && (
        <>
          <p className="py-1.5 text-sm italic">{welcome}</p>
          <div className="gz-rule" />
        </>
      )}
    </div>
  );
}

function status(h: Household) {
  if (!h.responded) return { text: 'not yet received', yes: false };
  const coming = h.invited.filter((g) => g.attending).length + h.extras.length;
  return coming > 0
    ? { text: `received · ${coming} attending`, yes: true }
    : { text: 'received · regretfully declined', yes: false };
}

/** The deck under the headline: "A & B to wed beneath the open sky" from the site title. */
export function defaultDeck(title: string) {
  return title.includes('&') ? `${title} to wed beneath the open sky` : undefined;
}

/** "Pat", "Pat & Lee", "Pat, Lee & Jo"; more than four guests: "Pat & Co." */
export function greetingFor(h: Household) {
  const names = h.invited.map((g) => g.firstName.trim()).filter(Boolean);
  if (!names.length) return h.greeting;
  if (names.length > 4) return `${names[0]} & Co.`;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
}

/**
 * The front page, in three columns on wide screens (stacked on phones, lead story first):
 * left, the countdown and the order of proceedings; middle, the headline, the inked tent and the
 * photo string lights and the two ways to RSVP; right, getting there and lodgings. The side
 * columns are the schedule / travel / stay modules when admin has them switched on.
 */
export function Hero({
  title,
  site,
  household,
  edition: ed,
  left,
  right,
}: {
  title: string;
  site: SiteSettings;
  household: Household;
  edition: Edition;
  left?: ReactNode;
  right?: ReactNode;
}) {
  const s = status(household);
  const day = weddingDay(site.weddingAt);
  const dateLine = site.subline ?? (day ? `${day} · Celebration to follow` : undefined);
  const kicker = ed === 'tonight' ? 'Tonight! Tonight!' : (site.tagline ?? 'Extra! Extra!');
  const deck = site.deck ?? defaultDeck(title);
  const aside = site.aside ?? 'Dancing until the lamps go out, and somewhat after';
  return (
    <header className="flex flex-col gap-6 pt-4">
      <Masthead
        edition={ed}
        welcome={
          <>
            Welcome, <span className="font-bold not-italic">{greetingFor(household)}</span> · Your
            reply: <span className={s.yes ? 'text-moss' : 'text-rave'}>{s.text}</span>
          </>
        }
      />
      <div className="grid gap-10 lg:grid-cols-[1fr_1.55fr_1fr] lg:gap-0">
        {/* Middle column first in the markup so phones lead with the headline. */}
        <div className="flex flex-col items-center gap-4 text-center lg:order-2 lg:border-x lg:border-line lg:px-8">
          <p className="font-accent text-xs uppercase tracking-[0.2em] text-accent">{kicker}</p>
          <h1
            id="site-title"
            className="gz-ink gz-press select-none font-display text-5xl uppercase leading-[0.95] sm:text-6xl"
          >
            {site.headline ?? 'A Union Most Joyous'}
          </h1>
          {/* The headline's stacked decks, as old front pages set them (all editable in admin). */}
          {deck && (
            <p className="font-display text-xl uppercase leading-tight tracking-[0.04em] sm:text-2xl">
              {deck}
            </p>
          )}
          {dateLine && (
            <p className="border-y border-line px-2 py-1.5 text-xs font-bold uppercase tracking-[0.18em]">
              {dateLine}
            </p>
          )}
          {aside && <p className="-mt-1 italic text-muted">{aside}</p>}
          <TentArt className="mt-2 w-full max-w-md" />
          <Clothesline />
          <div className="mt-2 flex w-full flex-col gap-4 sm:flex-row">
            <a
              href={household.responded ? '/play' : '/play?rsvp=1'}
              className="flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-accent px-5 py-3 text-sm font-bold text-on-accent"
            >
              {household.responded ? 'Play' : 'RSVP · Fun way'}
            </a>
            <a
              href="#rsvp"
              className="flex min-h-12 flex-1 items-center justify-center whitespace-nowrap rounded-full border-2 border-accent px-5 py-3 text-sm font-bold uppercase tracking-[0.06em] text-accent"
            >
              {household.responded ? 'Amend RSVP' : 'RSVP · By post'}
            </a>
          </div>
        </div>
        <div className="flex flex-col gap-8 lg:order-1 lg:pr-8">
          {site.weddingAt && <Countdown at={site.weddingAt} />}
          {left}
        </div>
        <div className="flex flex-col gap-8 lg:order-3 lg:pl-8">{right}</div>
      </div>
    </header>
  );
}
