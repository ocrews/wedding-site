'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { gnome, mushroom } from '@wedding/game/art';
import { chip } from '@wedding/game/audio';
import { TRIP_MS, tripAmount } from '@wedding/game/trip';

/**
 * Easter eggs on the guest home page (signed-in households only):
 * - 🍄 the mushroom in the bottom-left corner melts the page into rainbows for a minute
 * - ↑↑↓↓←→←→ B A (or swipe ↑↑↓↓←→←→ on a phone): 8-bit mode for a minute
 * - tap the site title 7 times: pixel fireworks
 * - type "party" (outside a text box): disco lights
 * - <SiteGnome/>: one of the game's 11 gnomes hides on the page
 *
 * Nothing flashes: colours drift and lights move slowly (photosensitivity). Sound only plays if
 * the guest turned game sound on. Everything is skipped gently with prefers-reduced-motion.
 */

const SOUND_KEY = 'wedding-game-sound';
const soundOn = () => {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
};
const sfx = (k: Parameters<typeof chip.sfx>[0]) => soundOn() && chip.sfx(k, true);
const reducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Safari and every iPhone/iPad browser (they're all WebKit underneath). */
const isWebKit = () => {
  const ua = navigator.userAgent;
  return (
    /iP(hone|ad|od)/.test(ua) || (/AppleWebKit/.test(ua) && !/(Chrome|Chromium|Edg)\//.test(ua))
  );
};
const typing = (e: Event) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
};

/** Show a short message from anywhere on the page (e.g. the gnome). */
export const eggToast = (text: string) =>
  window.dispatchEvent(new CustomEvent('egg-toast', { detail: text }));

/** A tiny pixel-art drawing from the game, scaled up crisply. */
function Pixel({
  draw,
  scale = 2,
}: {
  draw: (c: CanvasRenderingContext2D) => void;
  scale?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const out = ref.current?.getContext('2d');
    if (!out) return;
    const tmp = document.createElement('canvas');
    tmp.width = 16;
    tmp.height = 16;
    draw(tmp.getContext('2d', { willReadFrequently: true })!);
    out.imageSmoothingEnabled = false;
    out.clearRect(0, 0, 16 * scale, 16 * scale);
    out.drawImage(tmp, 0, 0, 16 * scale, 16 * scale);
  }, [draw, scale]);
  return (
    <canvas
      ref={ref}
      width={16 * scale}
      height={16 * scale}
      className="[image-rendering:pixelated]"
      aria-hidden
    />
  );
}

type Effect = 'trip' | '8bit' | 'fireworks' | 'party';

export function EasterEggs({ titleId }: { titleId: string }) {
  const [active, setActive] = useState<Set<Effect>>(new Set());
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tripRaf = useRef(0);
  const turb = useRef<SVGFETurbulenceElement>(null);
  const disp = useRef<SVGFEDisplacementMapElement>(null);
  const rainbow = useRef<HTMLDivElement>(null);
  const drips = useRef<HTMLDivElement>(null);
  const fireworks = useRef<HTMLCanvasElement>(null);

  const say = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const on = useCallback((e: Effect, ms: number) => {
    setActive((s) => new Set(s).add(e));
    setTimeout(
      () =>
        setActive((s) => {
          const n = new Set(s);
          n.delete(e);
          return n;
        }),
      ms,
    );
  }, []);

  // ------------------------------------------------------------------ the mushroom
  const trip = useCallback(() => {
    const main = document.querySelector('main');
    if (!main) return;
    cancelAnimationFrame(tripRaf.current);
    sfx('unlock');
    say('🍄 Whoa… the colors…');
    on('trip', TRIP_MS);
    // Reduced motion: full colours, no movement.
    const still = reducedMotion();
    // Safari / every iPhone browser (WebKit) handles SVG filters on page content poorly, so it
    // gets the CSS-only melt; the SVG warp is a bonus where it works well.
    const svgWarp = !isWebKit();
    // Only the page's own blocks melt (not fixed buttons/overlays or the SVG defs).
    const blocks = (Array.from(main.children) as HTMLElement[]).filter(
      (b) => b instanceof HTMLElement && getComputedStyle(b).position !== 'fixed',
    );
    const reset = () => {
      main.style.filter = '';
      for (const b of blocks) {
        b.style.transform = '';
        b.style.transformOrigin = '';
      }
    };
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = now - t0;
      if (t >= TRIP_MS) return reset();
      const a = tripAmount(t, false); // colour strength
      const m = still ? 0 : a; // motion strength
      const s = t / 1000;
      // Colours: hue cycles faster as it peaks; extra saturation.
      const colour = `hue-rotate(${((s * 77 * a) % 360).toFixed(0)}deg) saturate(${(1 + a * 1.4).toFixed(2)})`;
      if (svgWarp && m > 0) {
        turb.current?.setAttribute(
          'baseFrequency',
          `${(0.004 + 0.004 * Math.sin(s * 0.3)).toFixed(4)} ${(0.012 + 0.01 * m).toFixed(4)}`,
        );
        turb.current?.setAttribute('seed', String(Math.floor(s * 2) % 50));
        disp.current?.setAttribute('scale', (m * 70).toFixed(1));
        main.style.filter = `url(#egg-melt) ${colour}`;
      } else {
        main.style.filter = colour;
      }
      // Melt: every block of the page sags, drips lower over time, leans and wobbles on its own.
      const drip = Math.min(1, t / 25_000);
      blocks.forEach((b, i) => {
        const k = 0.6 + ((i * 37) % 10) / 10; // each block melts a bit differently
        const sag = m * (10 * k + 48 * drip * k) * (0.7 + 0.3 * Math.sin(s * 1.1 + i));
        const lean = m * 7 * Math.sin(s * 0.7 + i * 1.3);
        const wob = m * 9 * Math.sin(s * 1.7 + i * 0.9);
        const tilt = m * 2.2 * Math.sin(s * 0.9 + i * 2.1);
        const stretch = 1 + m * 0.14 * k * (0.6 + 0.4 * Math.sin(s * 0.6 + i));
        b.style.transformOrigin = '50% 0';
        b.style.transform = `translate(${wob.toFixed(1)}px, ${sag.toFixed(1)}px) rotate(${tilt.toFixed(2)}deg) skewX(${lean.toFixed(2)}deg) scaleY(${stretch.toFixed(3)})`;
      });
      if (rainbow.current) {
        // Multicoloured light over the page (overlay keeps text readable), slowly swirling.
        rainbow.current.style.opacity = (a * 0.85).toFixed(2);
        const cx = 50 + 25 * Math.sin(s * 0.4);
        const cy = 40 + 20 * Math.cos(s * 0.33);
        rainbow.current.style.background = `conic-gradient(from ${((s * 40) % 360).toFixed(0)}deg at ${cx.toFixed(0)}% ${cy.toFixed(0)}%, #ff5f6d, #ffc371, #f9f871, #7dff8a, #45c9b6, #6a8dff, #c86dd7, #ff5f6d)`;
      }
      // Rainbow drips oozing down from the top edge.
      if (drips.current)
        Array.from(drips.current.children).forEach((d, i) => {
          const el = d as HTMLElement;
          const k = 0.4 + ((i * 53) % 10) / 10;
          const len = m * (8 + 55 * drip * k) * (0.85 + 0.15 * Math.sin(s * 1.3 + i * 2));
          el.style.height = `${len.toFixed(1)}vh`;
          el.style.opacity = a.toFixed(2);
          el.style.transform = `translateX(${(m * 6 * Math.sin(s * 0.8 + i)).toFixed(1)}px)`;
        });
      tripRaf.current = requestAnimationFrame(tick);
    };
    tripRaf.current = requestAnimationFrame(tick);
  }, [on, say]);

  useEffect(
    () => () => {
      cancelAnimationFrame(tripRaf.current);
      const main = document.querySelector('main');
      if (main) {
        main.style.filter = '';
        for (const b of Array.from(main.children) as HTMLElement[]) b.style.transform = '';
      }
    },
    [],
  );

  // ------------------------------------------------------------------ 8-bit mode
  const eightBit = useCallback(() => {
    sfx('unlock');
    say('★ 8-BIT MODE ★');
    document.documentElement.classList.add('egg-8bit');
    on('8bit', 60_000);
    setTimeout(() => document.documentElement.classList.remove('egg-8bit'), 60_000);
  }, [on, say]);

  // ------------------------------------------------------------------ fireworks
  const boom = useCallback(() => {
    say('🎆');
    on('fireworks', 6500);
  }, [on, say]);

  useEffect(() => {
    if (!active.has('fireworks')) return;
    const cv = fireworks.current;
    const c = cv?.getContext('2d');
    if (!cv || !c) return;
    const dpr = 1;
    cv.width = innerWidth * dpr;
    cv.height = innerHeight * dpr;
    const colors = ['#ffe08a', '#f08fb8', '#7dff8a', '#45c9b6', '#c86dd7', '#f6a35c'];
    type P = { x: number; y: number; vx: number; vy: number; life: number; color: string };
    let parts: P[] = [];
    const burst = () => {
      const x = cv.width * (0.15 + Math.random() * 0.7);
      const y = cv.height * (0.12 + Math.random() * 0.4);
      const color = colors[Math.floor(Math.random() * colors.length)]!;
      const n = reducedMotion() ? 24 : 64;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const sp = 2 + Math.random() * 4;
        parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color });
      }
      sfx('pop');
    };
    const timer = setInterval(burst, 380);
    burst();
    let raf = 0;
    const loop = () => {
      c.clearRect(0, 0, cv.width, cv.height);
      parts = parts.filter((p) => p.life > 0);
      for (const p of parts) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.05;
        p.life -= 0.01;
        c.globalAlpha = Math.max(0, p.life) * 0.35;
        c.fillStyle = p.color;
        c.fillRect(Math.round(p.x) - 4, Math.round(p.y) - 4, 14, 14); // soft glow
        c.globalAlpha = Math.max(0, p.life);
        c.fillRect(Math.round(p.x), Math.round(p.y), 6, 6); // chunky pixels
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const stop = setTimeout(() => clearInterval(timer), 5000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
      cancelAnimationFrame(raf);
      c.clearRect(0, 0, cv.width, cv.height);
    };
  }, [active]);

  // ------------------------------------------------------------------ party
  const party = useCallback(() => {
    sfx('party');
    say('🪩 PARTY!');
    on('party', 15_000);
  }, [on, say]);

  // ------------------------------------------------------------------ triggers
  useEffect(() => {
    const KONAMI = [
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ArrowLeft',
      'ArrowRight',
      'b',
      'a',
    ];
    let keys: string[] = [];
    let word = '';
    const onKey = (e: KeyboardEvent) => {
      if (typing(e)) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      keys = [...keys, k].slice(-KONAMI.length);
      if (keys.join() === KONAMI.join()) {
        keys = [];
        eightBit();
      }
      if (k.length === 1) {
        word = (word + k).slice(-5);
        if (word === 'party') {
          word = '';
          party();
        }
      }
    };
    // Phones: swipe ↑↑↓↓←→←→.
    const SWIPES = ['U', 'U', 'D', 'D', 'L', 'R', 'L', 'R'];
    let swipes: string[] = [];
    let start: { x: number; y: number } | null = null;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      start = t ? { x: t.clientX, y: t.clientY } : null;
    };
    const onEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      start = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 40) return;
      // A finger moving up is a swipe "up".
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U';
      swipes = [...swipes, dir].slice(-SWIPES.length);
      if (swipes.join() === SWIPES.join()) {
        swipes = [];
        eightBit();
      }
    };
    // Tap the title 7 times within a few seconds.
    let taps: number[] = [];
    const title = document.getElementById(titleId);
    const onTap = () => {
      const now = Date.now();
      taps = [...taps.filter((t) => now - t < 3000), now];
      if (taps.length >= 7) {
        taps = [];
        boom();
      }
    };
    const onToast = (e: Event) => say((e as CustomEvent<string>).detail);
    window.addEventListener('keydown', onKey);
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('egg-toast', onToast);
    title?.addEventListener('click', onTap);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('egg-toast', onToast);
      title?.removeEventListener('click', onTap);
    };
  }, [boom, eightBit, party, say, titleId]);

  return (
    <>
      <button
        type="button"
        aria-label="A suspicious mushroom"
        title="Hmm… a mushroom"
        onClick={trip}
        className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-20 rounded-full bg-surface/80 p-1.5 transition hover:scale-110"
      >
        <Pixel draw={mushroom} scale={2} />
      </button>

      {/* SVG filters used by the effects (no visual footprint) */}
      <svg aria-hidden width="0" height="0" className="absolute">
        <filter id="egg-melt" x="-5%" y="-5%" width="110%" height="120%">
          <feTurbulence
            ref={turb}
            type="fractalNoise"
            baseFrequency="0.004 0.012"
            numOctaves={2}
            seed={1}
          />
          <feDisplacementMap
            ref={disp}
            in="SourceGraphic"
            scale="0"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter id="egg-posterize">
          <feComponentTransfer>
            <feFuncR type="discrete" tableValues="0 0.33 0.66 1" />
            <feFuncG type="discrete" tableValues="0 0.33 0.66 1" />
            <feFuncB type="discrete" tableValues="0 0.33 0.66 1" />
          </feComponentTransfer>
        </filter>
      </svg>

      {active.has('trip') && (
        <>
          <div
            ref={rainbow}
            aria-hidden
            className="pointer-events-none fixed inset-0 z-10 mix-blend-overlay"
            style={{ opacity: 0 }}
          />
          <div
            ref={drips}
            aria-hidden
            className="pointer-events-none fixed inset-x-0 top-0 z-10 flex justify-around"
          >
            {DRIP_COLORS.map((c, i) => (
              <span
                key={i}
                className="block w-[4vw] max-w-6 rounded-b-full mix-blend-screen"
                style={{
                  background: `linear-gradient(${c}, ${c}cc 70%, ${c}66)`,
                  height: 0,
                  opacity: 0,
                }}
              />
            ))}
          </div>
        </>
      )}

      {active.has('8bit') && (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background:
              'repeating-linear-gradient(to bottom, rgba(0,0,0,0.18) 0 1px, transparent 1px 3px)',
          }}
        />
      )}

      {active.has('fireworks') && (
        <canvas
          ref={fireworks}
          aria-hidden
          className="pointer-events-none fixed inset-0 z-30 h-full w-full [image-rendering:pixelated]"
        />
      )}

      {active.has('party') && (
        <div
          aria-hidden
          className="egg-disco pointer-events-none fixed inset-0 z-10 overflow-hidden"
        >
          <span className="egg-ball" />
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`egg-spot egg-spot-${i}`} />
          ))}
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-6 z-40 mx-auto w-fit rounded-full border-2 border-accent bg-surface px-4 py-2 text-sm shadow-lg"
        >
          {toast}
        </div>
      )}

      <style>{EGG_CSS}</style>
    </>
  );
}

/** The website's hidden gnome. One of the 11; counts for everyone in the household. */
export function SiteGnome() {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <button
      type="button"
      aria-label="A garden gnome"
      className="self-start opacity-40 transition hover:opacity-100"
      onClick={async () => {
        setGone(true);
        sfx('pickup');
        try {
          const res = await fetch('/api/guest/play/site-gnome', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          });
          const body = (await res.json()) as { found?: boolean; unlocked?: string[] };
          if (!res.ok) throw new Error();
          eggToast(
            body.found
              ? body.unlocked?.length
                ? `🧙 You found the website gnome! That's all 11. Gnome hat unlocked for ${body.unlocked.join(' & ')}!`
                : '🧙 You found the website gnome! It counts in the game for your whole household.'
              : '🧙 You already found this gnome. Sneaky!',
          );
        } catch {
          setGone(false);
        }
      }}
    >
      <Pixel draw={gnome} scale={2} />
    </button>
  );
}

const DRIP_COLORS = [
  '#ff5f6d',
  '#ffc371',
  '#f9f871',
  '#7dff8a',
  '#45c9b6',
  '#6a8dff',
  '#c86dd7',
  '#ff8fd0',
  '#ffe08a',
  '#45c9b6',
  '#f08fb8',
  '#7dff8a',
];

const EGG_CSS = `
html.egg-8bit main { filter: url(#egg-posterize); text-transform: uppercase; letter-spacing: 0.04em; }
html.egg-8bit main, html.egg-8bit main * { font-family: ui-monospace, Menlo, Consolas, monospace !important; border-radius: 0 !important; box-shadow: none !important; }
html.egg-8bit main img, html.egg-8bit main canvas { image-rendering: pixelated; }

.egg-disco { background: transparent; }
.egg-ball { position: absolute; right: 18%; top: 64px; width: 72px; height: 72px; border-radius: 50%;
  background: repeating-conic-gradient(#fbf7ee 0 10deg, #9aa3b5 10deg 20deg); border: 3px solid #e8b84a;
  box-shadow: 0 0 40px 10px rgba(255,224,138,0.55); animation: egg-spin 3s linear infinite; }
.egg-ball::before { content: ''; position: absolute; left: 50%; top: -64px; width: 2px; height: 64px; background: #e8b84a; }
.egg-spot { position: absolute; left: 0; top: 0; width: 45vmax; height: 45vmax; border-radius: 50%; mix-blend-mode: screen; opacity: 0.7; }
.egg-spot-0 { background: radial-gradient(circle, #f08fb8 0, transparent 65%); animation: egg-sweep-a 4s ease-in-out infinite alternate; }
.egg-spot-1 { background: radial-gradient(circle, #45c9b6 0, transparent 65%); animation: egg-sweep-b 5s ease-in-out infinite alternate; }
.egg-spot-2 { background: radial-gradient(circle, #ffe08a 0, transparent 65%); animation: egg-sweep-c 4.5s ease-in-out infinite alternate; }
.egg-spot-3 { background: radial-gradient(circle, #c86dd7 0, transparent 65%); animation: egg-sweep-b 6s ease-in-out infinite alternate-reverse; }
.egg-spot-4 { background: radial-gradient(circle, #7dff8a 0, transparent 65%); animation: egg-sweep-a 5.5s ease-in-out infinite alternate-reverse; }
@keyframes egg-spin { to { transform: rotate(360deg); } }
@keyframes egg-sweep-a { from { transform: translate(-40vmax, -20vmax); } to { transform: translate(60vmax, 40vmax); } }
@keyframes egg-sweep-b { from { transform: translate(70vmax, -30vmax); } to { transform: translate(-30vmax, 50vmax); } }
@keyframes egg-sweep-c { from { transform: translate(10vmax, 60vmax); } to { transform: translate(30vmax, -40vmax); } }
@media (prefers-reduced-motion: reduce) {
  .egg-ball, .egg-spot { animation-duration: 30s !important; }
}
`;
