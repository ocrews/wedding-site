import type { ReactNode } from 'react';
import type { ContentItem, ContentSection } from './types';

// Renders guest info sections from API data. Plain text only (React escapes it); links open in
// a new tab without a referrer.

const card = 'rounded-2xl border border-line bg-surface p-4 text-left';
const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
const button =
  'inline-block rounded-full border border-accent px-4 py-2 text-sm transition hover:bg-accent hover:text-surface';

function Para({ text }: { text?: string }) {
  return text ? <p className="mt-1 whitespace-pre-line text-sm text-muted">{text}</p> : null;
}

function Event({ b }: { b: ContentItem['body'] }) {
  return (
    <li className="grid grid-cols-[5.5rem_1fr] gap-3 border-l-2 border-accent py-2 pl-3 text-left">
      <span className="font-mono text-sm text-accent">{s(b.time)}</span>
      <div>
        <div className="font-display text-lg">{s(b.title)}</div>
        <Para text={s(b.note)} />
      </div>
    </li>
  );
}

function Airport({ b }: { b: ContentItem['body'] }) {
  return (
    <div className={card}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-lg">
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
    <div className={`${card} border-accent`}>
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
        <span className="font-display text-lg">{s(b.name)}</span>
        <span className="text-sm text-accent">{TIER[s(b.tier) ?? ''] ?? ''}</span>
      </div>
      {s(b.distance) && <p className="text-sm">{s(b.distance)}</p>}
      <Para text={s(b.notes)} />
      {hasBlock && (
        <div className="mt-3 rounded-xl border border-dashed border-accent p-3 text-sm">
          {closed ? (
            <span className="text-muted">Our room block has closed; regular rates apply.</span>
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
      <summary className="cursor-pointer list-none font-display text-lg marker:hidden">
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
        <div className="font-display text-lg">{s(b.label)}</div>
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
      {children}
    </div>
  );
}

export function Section({ section, today }: { section: ContentSection; today: string }) {
  const of = (type: string) => section.items.filter((i) => i.type === type);
  let body: ReactNode = null;
  switch (section.key) {
    case 'schedule':
      body = (
        <ol className="flex flex-col gap-1">
          {of('event').map((i) => (
            <Event key={i.id} b={i.body} />
          ))}
        </ol>
      );
      break;
    case 'travel':
      body = (
        <>
          {of('venue').map((i) => (
            <Venue key={i.id} b={i.body} />
          ))}
          {of('airport').length > 0 && (
            <Group title="Flying in">
              {of('airport').map((i) => (
                <Airport key={i.id} b={i.body} />
              ))}
            </Group>
          )}
          {of('getting-around').length > 0 && (
            <Group title="Getting around">
              {of('getting-around').map((i) => (
                <div key={i.id} className={card}>
                  <div className="font-display text-lg">{s(i.body.title)}</div>
                  <Para text={s(i.body.body)} />
                </div>
              ))}
            </Group>
          )}
        </>
      );
      break;
    case 'stay': {
      const near = of('hotel').filter((i) => i.body.area === 'venue');
      const air = of('hotel').filter((i) => i.body.area === 'airport');
      body = (
        <>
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
        </>
      );
      break;
    }
    case 'faq':
      body = of('faq').map((i) => <Faq key={i.id} id={i.id} b={i.body} />);
      break;
    case 'registry':
      body = of('registry').map((i) => <Registry key={i.id} b={i.body} />);
      break;
  }
  return (
    <section id={section.key} className="flex w-full scroll-mt-16 flex-col gap-4">
      <h2 className="font-display text-3xl">{section.label}</h2>
      {body}
    </section>
  );
}
