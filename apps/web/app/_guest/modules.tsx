import Link from 'next/link';
import type { ReactNode } from 'react';
import { MapModule } from './map-module';
import { Nearby } from './nearby';
import { PhotoWall } from './photos/photo-wall';
import { RsvpForm } from './rsvp-form';
import { SectionBody } from './sections';
import { Songs } from './songs';
import type { ContentSection, Household } from './types';
import { Wall } from './wall';

/**
 * One page module: heading + body. Which modules show, their order and labels come from admin
 * (MODULES in @wedding/schema/content). A new module = a registry entry + a case here.
 */
export function PageModule({
  section,
  household,
  today,
}: {
  section: ContentSection;
  household: Household;
  today: string;
}) {
  let body: ReactNode;
  let narrow = false;
  switch (section.key) {
    case 'rsvp':
      narrow = true;
      body = (
        <div className="gz-coupon">
          <p className="gz-smallcaps mb-4 text-center text-sm text-muted">
            Reply coupon · kindly return at your earliest convenience
          </p>
          <RsvpForm initial={household} />
        </div>
      );
      break;
    case 'songs':
      body = (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- static drawing */}
            <img src="/gazette/gramophone.svg" alt="" width={70} height={70} className="size-16" />
            <p className="max-w-xs text-left italic text-muted">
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
      narrow = true;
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
    <section id={section.key} className="flex w-full scroll-mt-20 flex-col gap-8">
      <header className="flex flex-col items-center gap-2">
        <div className="gz-rule w-full" />
        <h2 className="gz-press pt-2 text-center font-display text-4xl sm:text-5xl">
          {section.label}
        </h2>
        <FernRule />
      </header>
      <div className={narrow ? 'mx-auto w-full max-w-xl' : 'w-full'}>{body}</div>
    </section>
  );
}

/** A small inked flourish under each headline. */
function FernRule() {
  return (
    <svg viewBox="0 0 200 16" aria-hidden className="h-4 w-48 text-accent">
      <path d="M0 8 H70 M130 8 H200" stroke="currentColor" strokeWidth="1" />
      <path
        d="M76 8 Q88 1 100 8 Q112 15 124 8 M100 8 l-6 -5 M100 8 l6 -5 M100 8 l-6 5 M100 8 l6 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <circle cx="100" cy="8" r="2" fill="currentColor" />
    </svg>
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
      className="gz-clip group flex w-full flex-col gap-4 border-2 border-text bg-paper p-4 text-left transition hover:-translate-y-0.5"
    >
      <p className="gz-smallcaps text-center text-xs text-muted">
        Now showing · The moving picture show
      </p>
      <div className="flex items-end">
        {/* eslint-disable-next-line @next/next/no-img-element -- static drawing */}
        <img
          src="/gazette/showman.svg"
          alt="An inked old-time cameraman cranking a film camera"
          width={104}
          height={104}
          className="relative z-10 -mr-1 w-24 shrink-0 sm:w-28"
        />
        <span
          aria-hidden
          className="mb-10 h-14 w-6 shrink-0 bg-[linear-gradient(90deg,rgba(255,226,150,.4),transparent)] [clip-path:polygon(0_40%,100%_0,100%_100%,0_60%)]"
        />
        <div className="min-w-0 flex-1 border-2 border-text bg-[#10160f] shadow-[3px_4px_0_rgba(0,0,0,.5)]">
          <FilmEdge />
          {/* eslint-disable-next-line @next/next/no-img-element -- static drawing */}
          <img
            src="/gazette/penny.svg"
            alt="A film frame: the couple on a high-wheel bicycle past factory chimneys, racing a chicken"
            width={220}
            height={150}
            className="block w-full px-1.5"
          />
          <FilmEdge />
        </div>
      </div>
      <span className="block text-center font-display text-3xl">Explore the party grounds</span>
      <span className="text-center text-sm text-muted">
        A little 8-bit adventure: find the gnomes, round up the hens, dance and fish. Entirely
        optional, thoroughly diverting.
      </span>
      <span className="gz-stamp mx-auto flex min-h-12 items-center px-6 text-sm font-bold">
        Step inside ▶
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
