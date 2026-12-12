'use client';

import { useEffect, useState } from 'react';
import { openStory } from './story/gate';

/**
 * Sticky top bar: monogram, one link per visible module (scroll-spy highlights the one in view)
 * "▶ Our story" (watch it again) and an RSVP button. On phones the links scroll sideways.
 */
export function SiteNav({
  brand,
  tabs,
  story = false,
}: {
  brand: string;
  tabs: { key: string; label: string }[];
  story?: boolean;
}) {
  const [active, setActive] = useState<string | undefined>(undefined);

  useEffect(() => {
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        const best = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
        setActive(best && best[1] > 0 ? best[0] : undefined);
      },
      { rootMargin: '-64px 0px -45% 0px', threshold: [0, 0.1, 0.25, 0.5] },
    );
    for (const t of tabs) {
      const el = document.getElementById(t.key);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [tabs]);

  const links = tabs.filter((t) => t.key !== 'rsvp');
  return (
    <nav
      aria-label="Sections"
      className="sticky top-0 z-20 border-b-[3px] border-double border-line bg-bg/95 shadow-[0_4px_12px_rgba(0,0,0,.5)] backdrop-blur"
      style={{ minHeight: 'var(--wd-tabbar-height)' }}
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
        <a href="#top" className="shrink-0 font-masthead text-2xl text-accent">
          {brand}
        </a>
        <ul className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] md:justify-end">
          {links.map((t) => (
            <li key={t.key}>
              <a
                href={`#${t.key}`}
                aria-current={active === t.key ? 'true' : undefined}
                className={`gz-smallcaps block whitespace-nowrap border-b-2 px-2.5 py-2 text-sm transition ${
                  active === t.key
                    ? 'border-accent font-bold text-accent'
                    : 'border-transparent text-muted hover:text-text'
                }`}
              >
                {t.label}
              </a>
            </li>
          ))}
        </ul>
        {story && (
          <button
            type="button"
            onClick={openStory}
            aria-label="Watch our story"
            className="shrink-0 rounded-full border border-accent px-3 py-2 text-sm font-bold text-accent transition hover:bg-accent/10"
          >
            ▶<span className="hidden sm:inline"> Our story</span>
          </button>
        )}
        <a
          href="#rsvp"
          aria-current={active === 'rsvp' ? 'true' : undefined}
          className="shrink-0 rounded-full bg-accent px-4 py-2 text-sm font-bold text-on-accent transition hover:brightness-110"
        >
          RSVP
        </a>
      </div>
    </nav>
  );
}
