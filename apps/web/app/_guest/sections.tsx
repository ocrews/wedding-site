import type { ReactNode } from 'react';
import type { ContentItem, ContentSection } from './types';

// Renders item modules (schedule, travel, stay, story, party, FAQ, registry…) from API data.
// Plain text only (React escapes it); links open in a new tab without a referrer. Interactive
// modules (map, nearby, songs, wall) live in their own client components.

export const card = 'rounded-card border-theme bg-surface p-5 text-left';
const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
export const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
export const button =
  'inline-block rounded-full border border-accent px-4 py-2 text-sm transition hover:bg-accent hover:text-on-accent';

function Para({ text }: { text?: string }) {
  return text ? <p className="mt-1 whitespace-pre-line text-sm text-muted">{text}</p> : null;
}

function Event({ b, last }: { b: ContentItem['body']; last: boolean }) {
  return (
    <li className={`${card} ${last ? 'border-rave!' : ''}`}>
      <div className={`font-accent text-sm font-bold ${last ? 'text-rave' : 'text-accent'}`}>
        {s(b.time)}
      </div>
      <div className="mt-1 font-display text-2xl">{s(b.title)}</div>
      <Para text={s(b.note)} />
    </li>
  );
}

function Story({ items }: { items: ContentItem[] }) {
  const paras = items.filter((i) => i.type === 'story');
  const steps = items.filter((i) => i.type === 'milestone');
  return (
    <div className="grid items-center gap-10 md:grid-cols-2">
      <TentArt />
      <div className="flex flex-col gap-6 text-left">
        {paras.map((i) => (
          <div key={i.id}>
            {s(i.body.heading) && (
              <h3 className="mb-2 font-display text-3xl">{s(i.body.heading)}</h3>
            )}
            <p className="whitespace-pre-line leading-relaxed text-muted">{s(i.body.body)}</p>
          </div>
        ))}
        {steps.length > 0 && (
          <ol className="flex flex-col gap-4 border-l-2 border-line pl-5">
            {steps.map((i) => (
              <li key={i.id}>
                <span className="font-bold text-accent">{s(i.body.when)}</span> · {s(i.body.title)}
                <Para text={s(i.body.note)} />
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/** Decorative tent under string lights, drawn in theme colours (stands in for a photo). */
function TentArt() {
  const bulbs = [12, 24, 36, 50, 64, 76, 88];
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 80"
      className="w-full rounded-card border-theme bg-surface"
      style={{ aspectRatio: '5 / 4' }}
    >
      <path d="M0 22 Q50 34 100 22" fill="none" stroke="var(--wd-color-border)" strokeWidth="0.6" />
      {bulbs.map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={22 + 12 * (1 - ((x - 50) / 50) ** 2) * 0.9}
          r="1.4"
          fill="var(--wd-color-light)"
          className="motion-safe:animate-[wd-twinkle_4s_ease-in-out_infinite]"
          style={{ animationDelay: `${i * 0.6}s` }}
        />
      ))}
      <path
        d="M22 70 L50 36 L78 70 Z"
        fill="var(--wd-color-bg)"
        stroke="var(--wd-color-accent)"
        strokeWidth="0.8"
      />
      <path d="M44 70 L50 52 L56 70 Z" fill="var(--wd-color-light)" opacity="0.8" />
      <path d="M50 36 V30" stroke="var(--wd-color-accent)" strokeWidth="0.8" />
      <path d="M50 30 l6 2 -6 2 Z" fill="var(--wd-color-accent-3)" />
      <path d="M0 70 H100" stroke="var(--wd-color-accent-2)" strokeWidth="0.8" />
      {[8, 16, 86, 93].map((x) => (
        <path key={x} d={`M${x} 70 l-3 -9 h6 Z`} fill="var(--wd-color-accent-2)" opacity="0.7" />
      ))}
    </svg>
  );
}

function initials(name: string) {
  return name
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

function Party({ items }: { items: ContentItem[] }) {
  return (
    <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((i) => (
        <li key={i.id} className="flex flex-col items-center text-center">
          <span
            aria-hidden
            className="mb-3 flex h-24 w-24 items-center justify-center rounded-full border-2 border-accent bg-surface font-display text-3xl text-accent"
          >
            {initials(s(i.body.name) ?? '')}
          </span>
          <span className="font-bold">{s(i.body.name)}</span>
          <span className="text-sm text-muted">{s(i.body.role)}</span>
          {s(i.body.blurb) && <span className="mt-1 text-sm text-muted">{s(i.body.blurb)}</span>}
        </li>
      ))}
    </ul>
  );
}

function Airport({ b }: { b: ContentItem['body'] }) {
  return (
    <div className={card}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-xl">
          {s(b.name)} <span className="font-mono text-sm text-muted">{s(b.code)}</span>
        </span>
        {b.recommended === true && (
          <span className="rounded-full bg-moss/20 px-2 py-0.5 text-xs text-moss">Recommended</span>
        )}
      </div>
      {typeof b.driveMinutes === 'number' && (
        <p className="text-sm">About {b.driveMinutes} min drive to the venue area</p>
      )}
      <Para text={s(b.notes)} />
    </div>
  );
}

function Venue({ b }: { b: ContentItem['body'] }) {
  const address = s(b.address);
  const q = address ? encodeURIComponent(address) : '';
  return (
    <div className={`${card} border-accent!`}>
      <div className="text-xs uppercase tracking-widest text-accent">The venue</div>
      <div className="font-display text-xl">{s(b.name)}</div>
      {address && <p className="mt-1 text-sm">{address}</p>}
      <Para text={s(b.notes)} />
      {address && (
        <div className="mt-3 flex flex-wrap gap-2">
          <a className={button} href={`https://maps.apple.com/?daddr=${q}`} {...ext}>
            Apple Maps
          </a>
          <a
            className={button}
            href={`https://www.google.com/maps/dir/?api=1&destination=${q}`}
            {...ext}
          >
            Google Maps
          </a>
        </div>
      )}
    </div>
  );
}

const TIER: Record<string, string> = { budget: '$', mid: '$$', upscale: '$$$' };

function Hotel({ b, today }: { b: ContentItem['body']; today: string }) {
  const bookBy = s(b.bookBy);
  const closed = bookBy ? bookBy < today : false;
  const hasBlock = s(b.blockCode) || s(b.blockRate) || bookBy;
  return (
    <div className={card}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-xl">{s(b.name)}</span>
        <span className="text-sm text-accent">{TIER[s(b.tier) ?? ''] ?? ''}</span>
      </div>
      {s(b.distance) && <p className="text-sm">{s(b.distance)}</p>}
      <Para text={s(b.notes)} />
      {hasBlock && (
        <div className="mt-3 rounded-xl border border-dashed border-accent p-3 text-sm">
          {closed ? (
            <span className="text-muted">Our room block has closed; regular rates now apply.</span>
          ) : (
            <>
              <div className="font-semibold text-accent">Our room block</div>
              {s(b.blockCode) && (
                <div>
                  Code: <span className="font-mono">{s(b.blockCode)}</span>
                </div>
              )}
              {s(b.blockRate) && <div>Rate: {s(b.blockRate)}</div>}
              {bookBy && (
                <div>
                  Book by{' '}
                  {new Date(`${bookBy}T12:00:00`).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {s(b.url) && (
          <a className={button} href={s(b.url)} {...ext}>
            Website
          </a>
        )}
        {s(b.phone) && (
          <a className={button} href={`tel:${s(b.phone)!.replace(/[^\d+]/g, '')}`}>
            Call {s(b.phone)}
          </a>
        )}
      </div>
    </div>
  );
}

function Faq({ b, id }: { b: ContentItem['body']; id: string }) {
  return (
    <details id={`faq-${id.slice(0, 8)}`} className={`${card} group`}>
      <summary className="cursor-pointer list-none font-display text-xl marker:hidden">
        <span className="mr-2 inline-block text-accent transition group-open:rotate-90">›</span>
        {s(b.question)}
      </summary>
      <Para text={s(b.answer)} />
    </details>
  );
}

function Registry({ b }: { b: ContentItem['body'] }) {
  return (
    <div className={`${card} flex items-center justify-between gap-3`}>
      <div>
        <div className="font-display text-xl">{s(b.label)}</div>
        <Para text={s(b.note)} />
      </div>
      <a className={button} href={s(b.url)} {...ext}>
        Open
      </a>
    </div>
  );
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      {title && <h3 className="text-left text-xs uppercase tracking-widest text-muted">{title}</h3>}
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </div>
  );
}

/** The body of an item module (the heading/wrapper is in modules.tsx). */
export function SectionBody({ section, today }: { section: ContentSection; today: string }) {
  const of = (type: string) => section.items.filter((i) => i.type === type);
  switch (section.key) {
    case 'story':
      return <Story items={section.items} />;
    case 'schedule': {
      const events = of('event');
      return (
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((i, n) => (
            <Event key={i.id} b={i.body} last={n === events.length - 1 && events.length > 1} />
          ))}
        </ol>
      );
    }
    case 'party':
      return <Party items={of('member')} />;
    case 'travel':
      return (
        <div className="flex flex-col gap-6">
          {of('venue').map((i) => (
            <Venue key={i.id} b={i.body} />
          ))}
          {of('airport').length > 0 && (
            <Group title="Arriving by air">
              {of('airport').map((i) => (
                <Airport key={i.id} b={i.body} />
              ))}
            </Group>
          )}
          {of('getting-around').length > 0 && (
            <Group title="Getting about">
              {of('getting-around').map((i) => (
                <div key={i.id} className={card}>
                  <div className="font-display text-xl">{s(i.body.title)}</div>
                  <Para text={s(i.body.body)} />
                </div>
              ))}
            </Group>
          )}
        </div>
      );
    case 'stay': {
      const near = of('hotel').filter((i) => i.body.area === 'venue');
      const air = of('hotel').filter((i) => i.body.area === 'airport');
      return (
        <div className="flex flex-col gap-6">
          {near.length > 0 && (
            <Group title="Near the venue">
              {near.map((i) => (
                <Hotel key={i.id} b={i.body} today={today} />
              ))}
            </Group>
          )}
          {air.length > 0 && (
            <Group title="Near the airport">
              {air.map((i) => (
                <Hotel key={i.id} b={i.body} today={today} />
              ))}
            </Group>
          )}
        </div>
      );
    }
    case 'faq':
      return (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
          {of('faq').map((i) => (
            <Faq key={i.id} id={i.id} b={i.body} />
          ))}
        </div>
      );
    case 'registry':
      return (
        <div className="mx-auto grid w-full max-w-3xl gap-3">
          {of('registry').map((i) => (
            <Registry key={i.id} b={i.body} />
          ))}
        </div>
      );
    default:
      return null;
  }
}
