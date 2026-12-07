import type { ContentSection } from '../_guest/types';
import { NPC_LINES as L } from './script';

/** What each NPC says, built from the site's content (same data as the info sections). */
export interface Page {
  title?: string;
  lines: string[];
  link?: { href: string; label: string };
  /** Buttons instead of Next (the first is the main one). keepOpen: go to the next page. */
  actions?: { label: string; run: () => void; keepOpen?: boolean }[];
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');

export function pagesFor(
  topic: string,
  sections: ContentSection[],
  greeting: string,
  npc?: { name: string; message?: string | undefined },
): Page[] {
  const items = (key: string, type?: string) =>
    (sections.find((x) => x.key === key)?.items ?? []).filter((i) => !type || i.type === type);
  const chunk = <T>(xs: T[], n: number) =>
    Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

  switch (topic) {
    case 'welcome':
      return L.welcome(greeting).map((lines) => ({ lines }));
    case 'schedule': {
      const ev = items('schedule', 'event');
      if (!ev.length) return [{ lines: [L.scheduleEmpty] }];
      return [
        { lines: [L.scheduleIntro] },
        ...chunk(ev, 3).map((g) => ({
          lines: g.map((e) => `${s(e.body.time)} · ${s(e.body.title)}`),
        })),
      ];
    }
    case 'travel': {
      const pages: Page[] = [];
      for (const v of items('travel', 'venue'))
        pages.push({
          title: s(v.body.name),
          lines: [s(v.body.address), s(v.body.notes)].filter(Boolean),
        });
      for (const a of items('travel', 'airport'))
        pages.push({
          title: `${s(a.body.name)} (${s(a.body.code)})`,
          lines: [
            typeof a.body.driveMinutes === 'number' ? L.drive(a.body.driveMinutes) : '',
            s(a.body.notes),
          ].filter(Boolean),
        });
      for (const g of items('travel', 'getting-around'))
        pages.push({ title: s(g.body.title), lines: [s(g.body.body)] });
      return pages.length ? pages : [{ lines: [L.travelEmpty] }];
    }
    case 'stay': {
      const hotels = items('stay', 'hotel');
      if (!hotels.length) return [{ lines: [L.stayEmpty] }];
      const near = hotels.filter((h) => h.body.area === 'venue');
      const air = hotels.filter((h) => h.body.area === 'airport');
      return [
        { lines: [L.stayIntro] },
        ...(near.length ? [{ title: L.nearVenue, lines: near.map((h) => s(h.body.name)) }] : []),
        ...(air.length ? [{ title: L.nearAirport, lines: air.map((h) => s(h.body.name)) }] : []),
        {
          lines: [L.stayMore],
          link: { href: '/#stay', label: L.openStay },
        },
      ];
    }
    case 'faq': {
      const qs = items('faq', 'faq');
      if (!qs.length) return [{ lines: [L.faqEmpty] }];
      return [
        { lines: [L.faqIntro] },
        ...qs.map((q) => ({ title: s(q.body.question), lines: [s(q.body.answer)] })),
      ];
    }
    case 'couple': {
      const msg = npc?.message?.trim();
      return [{ lines: [msg || L.coupleDefault(greeting)] }];
    }
    case 'guest': {
      const msg = npc?.message?.trim();
      return [{ title: npc?.name, lines: [msg || L.guestDefault(npc?.name ?? 'They')] }];
    }
    case 'rsvp':
      return [
        { lines: [L.rsvpFallback[0]] },
        {
          lines: [L.rsvpFallback[1]],
          link: { href: '/#rsvp', label: L.goRsvp },
        },
      ];
    default:
      return [{ lines: ['…'] }];
  }
}
