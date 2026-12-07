'use client';

import { useEffect, useState } from 'react';

// Sticky section tabs with scroll-spy: the tab for the section in view is highlighted.
export function Tabs({ tabs }: { tabs: { key: string; label: string }[] }) {
  const [active, setActive] = useState(tabs[0]?.key);

  useEffect(() => {
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        const best = [...seen.entries()].sort((a, b) => b[1] - a[1])[0];
        if (best && best[1] > 0) setActive(best[0]);
      },
      { rootMargin: '-56px 0px -40% 0px', threshold: [0, 0.1, 0.25, 0.5] },
    );
    for (const t of tabs) {
      const el = document.getElementById(t.key);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [tabs]);

  return (
    <nav
      aria-label="Sections"
      className="sticky top-0 z-10 -mx-4 w-[calc(100%+2rem)] border-b border-line bg-bg/90 backdrop-blur"
    >
      <ul className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
        {tabs.map((t) => (
          <li key={t.key}>
            <a
              href={`#${t.key}`}
              aria-current={active === t.key ? 'true' : undefined}
              className={`block whitespace-nowrap rounded-full px-4 py-2 text-sm transition ${
                active === t.key ? 'bg-accent text-surface' : 'text-muted hover:text-text'
              }`}
            >
              {t.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
