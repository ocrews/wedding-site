'use client';

import { useRouter } from 'next/navigation';
import { type MouseEvent, type ReactNode, useEffect, useRef } from 'react';

/** The game's own colours: the page breaks into these pixels on the way in. */
const PIXELS = ['#5aa64c', '#3f8a3e', '#13261f', '#c8553d', '#ffc24a', '#8fb8de', '#1d1a24'];
const CELL = 14;
const MS = 750;

/**
 * A link into the game that "pulls you in": the page tips toward where you tapped while it
 * breaks into game-coloured pixels from that point outward, then the game opens. Smooth, under
 * a second, nothing flashes. With reduced motion (or a modified click) it's a plain link.
 */
export function PortalLink({
  href,
  className,
  children,
  onClick,
}: {
  href: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  const router = useRouter();
  const busy = useRef(false);
  useEffect(() => {
    router.prefetch(href);
  }, [href, router]);

  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.();
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const ox = e.clientX || window.innerWidth / 2;
    const oy = e.clientY || window.innerHeight / 2;
    pullIn(ox, oy, () => router.push(href));
  };

  return (
    <a href={href} className={className} onClick={go}>
      {children}
    </a>
  );
}

function pullIn(ox: number, oy: number, done: () => void) {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const cv = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.setAttribute('aria-hidden', 'true');
  Object.assign(cv.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    zIndex: '100',
    pointerEvents: 'none',
  });
  document.body.appendChild(cv);
  const c = cv.getContext('2d')!;
  c.scale(dpr, dpr);

  // Every cell gets its moment: nearer the tap goes first, with a little shuffle so the edge
  // looks pixel-ragged rather than a perfect circle.
  const cols = Math.ceil(W / CELL);
  const rows = Math.ceil(H / CELL);
  const far = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy));
  const cells: { x: number; y: number; at: number; color: string }[] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const d = Math.hypot(x * CELL + CELL / 2 - ox, y * CELL + CELL / 2 - oy) / far;
      cells.push({
        x: x * CELL,
        y: y * CELL,
        at: Math.min(0.95, d * 0.85 + Math.random() * 0.12),
        color: PIXELS[Math.floor(Math.random() * PIXELS.length)]!,
      });
    }

  const page = document.querySelector<HTMLElement>('main') ?? document.body;
  const box = page.getBoundingClientRect();
  page.style.transformOrigin = `${ox - box.left}px ${oy - box.top}px`;
  page.style.transition = `transform ${MS}ms cubic-bezier(.5,0,.9,.4), filter ${MS}ms ease-in`;
  page.style.transform = 'scale(1.35)';
  page.style.filter = 'blur(2px)';

  const start = performance.now();
  let drawn = 0;
  cells.sort((a, b) => a.at - b.at);
  const frame = (now: number) => {
    const t = Math.min(1, (now - start) / MS);
    while (drawn < cells.length && cells[drawn]!.at <= t) {
      const k = cells[drawn++]!;
      c.fillStyle = k.color;
      c.fillRect(k.x, k.y, CELL, CELL);
    }
    if (t < 1) requestAnimationFrame(frame);
    else {
      // Settle on the night-meadow colour the game loads on, then go.
      c.fillStyle = '#13261f';
      c.fillRect(0, 0, W, H);
      const from = location.pathname;
      done();
      // Hold the cover until the game page has arrived, then fade it out (give up after 6 s).
      const begun = performance.now();
      const wait = setInterval(() => {
        const arrived = location.pathname !== from;
        if (!arrived && performance.now() - begun < 6000) return;
        clearInterval(wait);
        page.style.transform = '';
        page.style.filter = '';
        page.style.transition = '';
        cv.style.transition = 'opacity 350ms ease-out';
        cv.style.opacity = '0';
        setTimeout(() => cv.remove(), 400);
      }, 100);
    }
  };
  requestAnimationFrame(frame);
}
