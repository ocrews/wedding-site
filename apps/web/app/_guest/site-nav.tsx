'use client';

import { useEffect, useState } from 'react';
import { ReelIcon } from './ornaments';
import { openStory } from './story/gate';

/**
 * Sticky sections strip: Front page, "Welcome" (the welcome reel, marked with a film reel so it
 * reads as a picture to watch), then one link per visible module (scroll-spy highlights the one in
 * view). On phones the links scroll sideways; the strip's end fades out to say there's more.
 */
export function SiteNav({
  tabs,
  story = false,
}: {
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

  // A newspaper's sections strip: Front page, then every module in admin's order, in small caps.
  const links = [{ key: 'top', label: 'Front page' }, ...tabs];
  return (
    <nav
      aria-label="Sections"
      className="sticky top-0 z-20 border-b-[3px] border-double border-line bg-bg/95 shadow-[0_4px_12px_rgba(0,0,0,.5)] backdrop-blur"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3">
        <ul className="flex min-w-0 flex-1 gap-1 overflow-x-auto [mask-image:linear-gradient(90deg,#000_calc(100%-2.5rem),transparent)] [scrollbar-width:none]">
          {links.map((t, n) => {
            const on = t.key === 'top' ? active === undefined : active === t.key;
            return (
              <li key={t.key} className="contents">
                {n === 1 && story && (
                  <button
                    type="button"
                    onClick={openStory}
                    aria-label="Watch A Word of Welcome"
                    className="flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2 py-3 text-xs font-bold uppercase tracking-[0.12em] text-accent hover:text-text"
                  >
                    <ReelIcon />
                    Welcome
                  </button>
                )}
                <a
                  href={`#${t.key}`}
                  aria-current={on ? 'true' : undefined}
                  className={`block whitespace-nowrap border-b-2 px-2 py-3 text-xs font-bold uppercase tracking-[0.12em] transition ${
                    on ? 'border-accent text-text' : 'border-transparent text-muted hover:text-text'
                  }`}
                >
                  {t.label}
                </a>
              </li>
            );
          })}
          {links.length === 1 && story && (
            <li>
              <button
                type="button"
                onClick={openStory}
                aria-label="Watch A Word of Welcome"
                className="flex items-center gap-1.5 whitespace-nowrap px-2 py-3 text-xs font-bold uppercase tracking-[0.12em] text-accent"
              >
                <ReelIcon />
                Welcome
              </button>
            </li>
          )}
        </ul>
      </div>
    </nav>
  );
}
