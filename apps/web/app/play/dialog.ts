import type { ContentSection } from '../_guest/types';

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
      return [
        {
          lines: [
            `Welcome to the party grounds, ${greeting}!`,
            'Follow the lanterns west to the tent.',
          ],
        },
        { lines: ['Walk: arrow keys / WASD, or the pad.', 'Talk: Space / E, or the A button.'] },
      ];
    case 'schedule': {
      const ev = items('schedule', 'event');
      if (!ev.length) return [{ lines: ['The schedule is still being written. Check back soon!'] }];
      return [
        { lines: ['Here’s how the day goes…'] },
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
            typeof a.body.driveMinutes === 'number'
              ? `About ${a.body.driveMinutes} minutes by car.`
              : '',
            s(a.body.notes),
          ].filter(Boolean),
        });
      for (const g of items('travel', 'getting-around'))
        pages.push({ title: s(g.body.title), lines: [s(g.body.body)] });
      return pages.length ? pages : [{ lines: ['Travel tips are on their way!'] }];
    }
    case 'stay': {
      const hotels = items('stay', 'hotel');
      if (!hotels.length) return [{ lines: ['Hotel list coming soon!'] }];
      const near = hotels.filter((h) => h.body.area === 'venue');
      const air = hotels.filter((h) => h.body.area === 'airport');
      return [
        { lines: ['Need a bed for the night? Here’s where folks are staying.'] },
        ...(near.length
          ? [{ title: 'Near the venue', lines: near.map((h) => s(h.body.name)) }]
          : []),
        ...(air.length
          ? [{ title: 'Near the airport', lines: air.map((h) => s(h.body.name)) }]
          : []),
        {
          lines: ['Links and room block details are in the Stay section.'],
          link: { href: '/#stay', label: 'Open Stay' },
        },
      ];
    }
    case 'faq': {
      const qs = items('faq', 'faq');
      if (!qs.length) return [{ lines: ['Hoo! Ask me again later.'] }];
      return [
        { lines: ['Hoo! Wise owl here. Ask me anything…'] },
        ...qs.map((q) => ({ title: s(q.body.question), lines: [s(q.body.answer)] })),
      ];
    }
    case 'couple': {
      const msg = npc?.message?.trim();
      return [{ lines: [msg || `So glad you're here, ${greeting}!`] }];
    }
    case 'guest': {
      const msg = npc?.message?.trim();
      return [
        { title: npc?.name, lines: [msg || `${npc?.name ?? 'They'} is having a great time!`] },
      ];
    }
    case 'rsvp':
      return [
        { lines: ['Yo! The RSVP booth is still being wired up.'] },
        {
          lines: ['For now, RSVP on the main page. Then come back and dance!'],
          link: { href: '/#rsvp', label: 'Go to RSVP' },
        },
      ];
    default:
      return [{ lines: ['…'] }];
  }
}
