import { PortalLink } from './portal-link';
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
      body = <RsvpForm initial={household} />;
      break;
    case 'songs':
      body = <Songs />;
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
      <h2 className="text-center font-display text-4xl sm:text-5xl">{section.label}</h2>
      <div className={narrow ? 'mx-auto w-full max-w-xl' : 'w-full'}>{body}</div>
    </section>
  );
}

function GameCard() {
  return (
    <PortalLink
      href="/play"
      className="flex w-full items-center justify-between gap-4 rounded-card border-2 border-accent bg-surface px-6 py-5 text-left transition hover:bg-accent/10"
    >
      <span>
        <span className="block font-display text-2xl">Explore the party grounds</span>
        <span className="text-sm text-muted">
          A little 8-bit adventure: find the gnomes, dance, fish. Totally optional.
        </span>
      </span>
      <span aria-hidden className="font-display text-3xl text-accent">
        ▶
      </span>
    </PortalLink>
  );
}
