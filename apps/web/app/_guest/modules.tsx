import Link from 'next/link';
import { PennyArt, ShowmanArt } from './gazette-art';
import type { ReactNode } from 'react';
import { MapModule } from './map-module';
import { Nearby } from './nearby';
import { PhotoWall } from './photos/photo-wall';
import { RsvpForm } from './rsvp-form';
import { SectionBody } from './sections';
import { Songs } from './songs';
import type { ContentSection, Household } from './types';
import { Wall } from './wall';

/** Modules that read best across two newspaper columns on wide screens; the rest take one. */
const WIDE = new Set(['photos', 'rsvp', 'map', 'nearby', 'story', 'party']);
export const columnSpan = (key: string) => (WIDE.has(key) ? 'lg:col-span-2' : '');

/**
 * One page module, set as a newspaper article: a double rule, a left-aligned headline (the label
 * from admin) and the body. Which modules show, their order and labels come from admin (MODULES in
 * @wedding/schema/content). A new module = a registry entry + a case here.
 */
export function PageModule({
  section,
  household,
  today,
  className = '',
}: {
  section: ContentSection;
  household: Household;
  today: string;
  className?: string;
}) {
  let body: ReactNode;
  switch (section.key) {
    case 'rsvp':
      body = (
        <div className="gz-coupon">
          <p className="gz-smallcaps mb-4 text-center text-sm text-muted">
            Reply coupon · kindly return at your earliest convenience
          </p>
          <div className="mx-auto max-w-xl">
            <RsvpForm initial={household} />
          </div>
        </div>
      );
      break;
    case 'songs':
      body = (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- static drawing */}
            <img src="/gazette/gramophone.svg" alt="" width={70} height={70} className="size-14" />
            <p className="text-left text-sm italic text-muted">
              Telephone the bandstand: request a tune and vote for the ones you&rsquo;d dance to.
            </p>
          </div>
          <Songs />
        </div>
      );
      break;
    case 'photos':
      body = <PhotoWall />;
      break;
    case 'wall':
      body = <Wall />;
      break;
    case 'game':
      body = <GameCard />;
      break;
    case 'map':
      body = <MapModule items={section.items} />;
      break;
    case 'nearby':
      body = <Nearby items={section.items} />;
      break;
    default:
      body = <SectionBody section={section} today={today} />;
  }
  return (
    <section
      id={section.key}
      className={`gz-rule flex w-full min-w-0 scroll-mt-16 flex-col gap-4 pt-4 ${className}`}
    >
      <h2 className="gz-ink gz-press text-left font-display text-3xl leading-tight">
        {section.label}
      </h2>
      <div className="w-full">{body}</div>
    </section>
  );
}

/**
 * The game, advertised as an old moving-picture show: an inked showman cranking his camera,
 * its beam lighting a film frame of the couple on a high-wheel bicycle racing a chicken.
 */
function GameCard() {
  return (
    <Link
      href="/play"
      className="gz-clip group flex w-full flex-col gap-3 border-2 border-text bg-paper p-4 text-left outline outline-1 outline-offset-[-7px] outline-line transition hover:-translate-y-0.5"
    >
      <p className="font-accent text-xs uppercase tracking-[0.18em] text-accent">
        Amusements · Now showing
      </p>
      <span className="block font-display text-2xl leading-tight">
        Marvel at the Moving Picture-Game!
      </span>
      <div className="flex items-end">
        <ShowmanArt className="relative z-10 -mr-1 w-20 shrink-0 sm:w-24" />
        <span
          aria-hidden
          className="mb-8 h-12 w-5 shrink-0 bg-[linear-gradient(90deg,rgba(255,226,150,.4),transparent)] [clip-path:polygon(0_40%,100%_0,100%_100%,0_60%)]"
        />
        <div className="min-w-0 flex-1 border-2 border-text bg-[#10160f] shadow-[3px_4px_0_rgba(0,0,0,.5)]">
          <FilmEdge />
          <div className="px-1.5">
            <PennyArt />
          </div>
          <FilmEdge />
        </div>
      </div>
      <span className="text-sm italic text-muted">
        Step right up! Herd the hens, visit the angler on his dock, find the gnomes and deliver your
        reply to the DJ in person. Entirely optional, thoroughly diverting.
      </span>
      <span className="gz-stamp flex min-h-12 items-center justify-center px-6 text-sm font-bold">
        Enter the game
      </span>
    </Link>
  );
}

function FilmEdge() {
  return (
    <div aria-hidden className="flex gap-2 overflow-hidden px-1.5 py-1">
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className="h-1.5 w-2.5 shrink-0 rounded-[2px] bg-[#2a3a2e]" />
      ))}
    </div>
  );
}
