'use client';

import type { StoryScene } from '@wedding/schema/story';
import type { ReactNode } from 'react';

/**
 * The cinema intro and the story scenes, drawn as a 1930s sepia cartoon (vector SVG, original
 * art, no film/cartoon IP). A dark old theatre: a lanky showman in a top hat and monocle cranks a
 * projector while red velvet curtains part; the lamp comes on; the view follows the beam and
 * zooms into the screen, where the couple's video (or the story scenes) plays.
 * Motion is slow; the film flicker is a few percent of brightness, never a flash; with reduced
 * motion everything holds still and the intro is a short still frame.
 */

export const INTRO_S = 8.2;
/** When the curtains finish opening and the lamp comes on, and when the zoom starts/ends. */
const LAMP_S = 5;
const ZOOM_FROM = 6;
const ZOOM_S = 2;

// sepia ink palette
const INK = '#2b1d10';
const PAPER = '#efdcb5';
const CREAM = '#fbf1da';
const TAN = '#d9b98a';
const MID = '#b9874a';
const DARK = '#6b4423';
const VELVET = '#7d2b20';
const VELVET_D = '#561a12';
const VELVET_L = '#a4473a';
const GOLD = '#c9a24a';

const CSS = `
@keyframes cin-spin { to { transform: rotate(360deg) } }
@keyframes cin-crank { to { transform: rotate(360deg) } }
@keyframes cin-curtL { from { transform: scaleX(1) } to { transform: scaleX(.16) } }
@keyframes cin-curtR { from { transform: scaleX(1) } to { transform: scaleX(.16) } }
@keyframes cin-beam { 0% { opacity: 0 } 40% { opacity: .55 } 55% { opacity: .35 } 100% { opacity: .62 } }
@keyframes cin-screen { from { fill: #4a3826 } to { fill: ${PAPER} } }
@keyframes cin-zoom {
  0% { transform: translate(0, 0) scale(1) }
  35% { transform: translate(-14%, -35.3%) scale(1.6) }
  100% { transform: translate(-92.86%, -53.97%) scale(2.857) }
}
@keyframes cin-flicker { 0%, 100% { opacity: .05 } 50% { opacity: .1 } }
@keyframes cin-bob { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-4px) } }
@keyframes cin-smoke { from { transform: translateY(0); opacity: .7 } to { transform: translateY(-30px); opacity: 0 } }
@keyframes cin-twinkle { 0%, 100% { opacity: .35 } 50% { opacity: 1 } }
@keyframes cin-roll { from { transform: translateX(0) } to { transform: translateX(-280px) } }
.cin-run * { animation-play-state: running }
.cin-paused * { animation-play-state: paused !important }
@media (prefers-reduced-motion: reduce) { .cin-anim, .cin-anim * { animation: none !important } }
`;

/** The keyframes every cinema piece uses; render once inside the player. */
export function CinemaStyles() {
  return <style>{CSS}</style>;
}

/** Pie-cut cartoon eye. */
function Eye({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse rx="5" ry="9" fill={INK} />
      <path d="M 1.5 -6 L 4 -4 L 1 -1 Z" fill={CREAM} />
    </g>
  );
}

/** A white cartoon glove (three stitch lines on the back). */
function Glove({ x, y, r = 0, s = 1 }: { x: number; y: number; r?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <path
        d="M -10 -8 Q -14 4 -6 10 Q 4 14 10 6 Q 14 -2 8 -10 Q 0 -14 -10 -8 Z"
        fill={CREAM}
        stroke={INK}
        strokeWidth="3"
      />
      <path d="M -3 -6 L -2 2 M 1 -7 L 2 1 M 5 -6 L 5 1" stroke={INK} strokeWidth="1.6" />
      <path d="M -12 -2 Q -18 -6 -16 -12" fill="none" stroke={INK} strokeWidth="3" />
    </g>
  );
}

/** Film look: grain, vignette and a faint flicker over whatever is under it. */
export function FilmFX({ id }: { id: string }) {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full"
      preserveAspectRatio="none"
      viewBox="0 0 160 90"
    >
      <defs>
        <filter id={`${id}-g`}>
          <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="4" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <radialGradient id={`${id}-v`} cx="50%" cy="50%" r="75%">
          <stop offset="55%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#1a0f05" stopOpacity=".75" />
        </radialGradient>
      </defs>
      <rect width="160" height="90" filter={`url(#${id}-g)`} opacity=".12" />
      <rect width="160" height="90" fill={`url(#${id}-v)`} />
      <rect
        width="160"
        height="90"
        fill="#fff6dd"
        className="cin-anim"
        style={{ animation: 'cin-flicker .35s steps(2) infinite' }}
      />
      <rect
        width="160"
        height="90"
        fill="#704214"
        opacity=".14"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}

/** The showman: lanky, top hat and monocle, bow tie, striped waistcoat, cranking with one hand. */
function Showman() {
  return (
    <g>
      {/* legs + shoes */}
      <path
        d="M 196 860 Q 190 790 200 730 M 236 860 Q 244 790 232 730"
        stroke={INK}
        strokeWidth="11"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M 168 866 Q 196 846 214 866 Z M 226 866 Q 252 846 276 866 Z" fill={INK} />
      {/* tailcoat + waistcoat */}
      <path
        d="M 176 742 Q 168 640 214 618 Q 262 640 254 742 L 270 790 L 232 760 L 200 760 L 160 790 Z"
        fill={DARK}
        stroke={INK}
        strokeWidth="4"
      />
      <path
        d="M 198 640 Q 214 628 230 640 L 232 744 L 196 744 Z"
        fill={TAN}
        stroke={INK}
        strokeWidth="3"
      />
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M ${202 + i * 6} 642 L ${202 + i * 6} 742`}
          stroke={MID}
          strokeWidth="2"
        />
      ))}
      {/* bow tie */}
      <path d="M 200 618 L 214 626 L 228 618 L 228 636 L 214 628 L 200 636 Z" fill={INK} />
      {/* free arm on hip */}
      <path
        d="M 182 650 Q 150 690 178 716"
        stroke={INK}
        strokeWidth="9"
        fill="none"
        strokeLinecap="round"
      />
      <Glove x={182} y={716} r={-20} s={1.1} />
      {/* head */}
      <circle cx="214" cy="568" r="44" fill={CREAM} stroke={INK} strokeWidth="4" />
      <Eye x={200} y={560} />
      <Eye x={228} y={560} />
      {/* monocle + chain */}
      <circle
        cx="228"
        cy="560"
        r="14"
        fill="rgba(255,255,255,.18)"
        stroke={GOLD}
        strokeWidth="3.5"
      />
      <path
        d="M 241 566 Q 250 600 236 622"
        fill="none"
        stroke={GOLD}
        strokeWidth="1.8"
        strokeDasharray="3 2"
      />
      <path d="M 210 572 Q 216 580 222 574" fill="none" stroke={INK} strokeWidth="3" />
      <path d="M 190 588 Q 214 612 240 588" fill={INK} />
      <path d="M 198 592 Q 214 604 232 592" fill="#c0544a" />
      {/* top hat */}
      <ellipse cx="214" cy="530" rx="58" ry="12" fill={INK} />
      <path d="M 180 530 L 184 436 Q 214 426 244 436 L 248 530 Z" fill={INK} />
      <path d="M 182 506 L 246 506 L 247 520 L 181 520 Z" fill={VELVET} />
      <path d="M 192 446 Q 196 480 194 500" stroke="#5a4636" strokeWidth="4" fill="none" />
    </g>
  );
}

/** Hand-cranked projector on a tripod; reels spin and the crank turns while it runs. */
function Projector({ lampOn }: { lampOn: boolean }) {
  const reel = (cx: number, cy: number, r: number, dur: string) => (
    <g
      className="cin-anim"
      style={{
        transformBox: 'fill-box',
        transformOrigin: 'center',
        animation: `cin-spin ${dur} linear infinite`,
      }}
    >
      <circle cx={cx} cy={cy} r={r} fill={TAN} stroke={INK} strokeWidth="4" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <circle
          key={a}
          cx={cx + Math.cos((a * Math.PI) / 180) * r * 0.55}
          cy={cy + Math.sin((a * Math.PI) / 180) * r * 0.55}
          r={r * 0.2}
          fill={DARK}
        />
      ))}
      <circle cx={cx} cy={cy} r={r * 0.15} fill={INK} />
    </g>
  );
  return (
    <g>
      <path
        d="M 352 650 L 300 860 M 360 650 L 362 860 M 368 650 L 426 860"
        stroke={INK}
        strokeWidth="8"
        strokeLinecap="round"
      />
      {reel(318, 520, 40, '1.2s')}
      {reel(398, 528, 34, '1s')}
      <path d="M 318 520 L 340 580 M 398 528 L 384 580" stroke={INK} strokeWidth="3" />
      <rect
        x="300"
        y="574"
        width="120"
        height="78"
        rx="10"
        fill={MID}
        stroke={INK}
        strokeWidth="4"
      />
      <rect x="312" y="586" width="96" height="10" fill={DARK} />
      <rect
        x="420"
        y="596"
        width="30"
        height="30"
        rx="4"
        fill={DARK}
        stroke={INK}
        strokeWidth="4"
      />
      <circle
        cx="454"
        cy="611"
        r="10"
        fill={lampOn ? '#fff3c4' : '#7a6448'}
        stroke={INK}
        strokeWidth="3"
      />
      {/* the crank, turning; the glove rides on its handle */}
      <circle cx="300" cy="614" r="6" fill={INK} />
      <g
        className="cin-anim"
        style={{
          transformBox: 'view-box',
          transformOrigin: '300px 614px',
          animation: 'cin-crank .9s linear infinite',
        }}
      >
        <path d="M 300 614 L 276 614" stroke={INK} strokeWidth="6" strokeLinecap="round" />
        <Glove x={272} y={614} s={1.15} />
      </g>
      {/* the showman's cranking arm reaches to the crank */}
      <path
        d="M 246 650 Q 268 630 290 618"
        stroke={INK}
        strokeWidth="9"
        fill="none"
        strokeLinecap="round"
      />
    </g>
  );
}

/** The whole theatre. `t0` lets the parent restart the timeline. */
export function CinemaIntro({ paused, reduced }: { paused: boolean; reduced: boolean }) {
  const play = paused ? 'paused' : 'running';
  const curtain = (side: 'L' | 'R') => {
    const x0 = side === 'L' ? 500 : 800;
    const folds = Array.from({ length: 6 }, (_, i) => x0 + i * 50);
    return (
      <g
        className="cin-anim"
        style={{
          transformBox: 'view-box',
          transformOrigin: side === 'L' ? '500px 0' : '1100px 0',
          animation: reduced ? 'none' : `cin-curt${side} ${LAMP_S - 0.4}s ease-in-out .4s both`,
          animationPlayState: play,
          transform: reduced ? 'scaleX(.16)' : undefined,
        }}
      >
        <rect x={x0} y="150" width="300" height="380" fill={VELVET} />
        {folds.map((x, i) => (
          <g key={i}>
            <rect x={x + 8} y="150" width="14" height="380" fill={VELVET_D} opacity=".8" />
            <rect x={x + 30} y="150" width="8" height="380" fill={VELVET_L} opacity=".55" />
          </g>
        ))}
        <path
          d={`M ${x0} 530 Q ${x0 + 150} 548 ${x0 + 300} 530`}
          fill="none"
          stroke={GOLD}
          strokeWidth="6"
        />
      </g>
    );
  };
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-sm bg-[#120a05]">
      <div
        className="cin-anim absolute inset-0 origin-top-left"
        style={{
          animation: reduced ? 'none' : `cin-zoom ${ZOOM_S}s ease-in-out ${ZOOM_FROM}s both`,
          animationPlayState: play,
        }}
      >
        <svg
          viewBox="0 0 1600 900"
          className="h-full w-full"
          role="img"
          aria-label="An old movie theatre: a showman in a top hat and monocle cranks a projector as red velvet curtains open and the light hits the screen"
        >
          <defs>
            <linearGradient id="cin-wall" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3a2414" />
              <stop offset="1" stopColor="#120a05" />
            </linearGradient>
            <linearGradient id="cin-beam" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#fff6d6" stopOpacity=".95" />
              <stop offset="1" stopColor="#fff6d6" stopOpacity=".15" />
            </linearGradient>
          </defs>
          <rect width="1600" height="900" fill="url(#cin-wall)" />
          {/* wall sconces */}
          {[260, 1340].map((x) => (
            <g key={x}>
              <path
                d={`M ${x - 18} 260 L ${x + 18} 260 L ${x + 10} 300 L ${x - 10} 300 Z`}
                fill={GOLD}
                opacity=".6"
              />
              <circle cx={x} cy="250" r="26" fill="#ffd98a" opacity=".12" />
            </g>
          ))}
          {/* proscenium */}
          <path
            d="M 440 560 L 440 140 Q 800 40 1160 140 L 1160 560 Z"
            fill="#5a3a1c"
            stroke={GOLD}
            strokeWidth="10"
          />
          <path d="M 470 540 L 470 150 Q 800 70 1130 150 L 1130 540 Z" fill="#1c120a" />
          {/* the screen */}
          <rect
            x="520"
            y="170"
            width="560"
            height="315"
            className="cin-anim"
            style={{
              fill: reduced ? PAPER : undefined,
              animation: reduced ? 'none' : `cin-screen .8s ease-out ${LAMP_S}s both`,
              animationPlayState: play,
            }}
          />
          {curtain('L')}
          {curtain('R')}
          {/* valance */}
          <path
            d="M 470 150 Q 800 70 1130 150 L 1130 186 Q 1075 214 1020 186 Q 965 214 910 186 Q 855 214 800 186 Q 745 214 690 186 Q 635 214 580 186 Q 525 214 470 186 Z"
            fill={VELVET}
            stroke={GOLD}
            strokeWidth="5"
          />
          {/* stage lip + footlights */}
          <rect
            x="430"
            y="540"
            width="740"
            height="26"
            fill="#4a2e16"
            stroke={GOLD}
            strokeWidth="4"
          />
          {[480, 560, 640, 720, 800, 880, 960, 1040, 1120].map((x) => (
            <circle key={x} cx={x} cy="553" r="6" fill="#ffe7a8" opacity=".75" />
          ))}
          {/* the beam */}
          <polygon
            points="452,611 520,172 1080,172 1080,484"
            fill="url(#cin-beam)"
            className="cin-anim"
            style={{
              opacity: reduced ? 0.5 : 0,
              animation: reduced ? 'none' : `cin-beam 1s ease-out ${LAMP_S}s both`,
              animationPlayState: play,
              mixBlendMode: 'screen',
            }}
          />
          <Projector lampOn />
          <Showman />
          {/* front row of seats */}
          {Array.from({ length: 11 }, (_, i) => 520 + i * 98).map((x) => (
            <path
              key={x}
              d={`M ${x} 900 L ${x} 800 Q ${x + 40} 772 ${x + 80} 800 L ${x + 80} 900 Z`}
              fill="#160d06"
              stroke="#3a2414"
              strokeWidth="3"
            />
          ))}
        </svg>
      </div>
      <FilmFX id="cin" />
    </div>
  );
}

// ------------------------------------------------------------------ story scenes (sepia cartoon)

const frame = (children: ReactNode, label: string) => (
  <svg viewBox="0 0 560 315" className="block h-full w-full" role="img" aria-label={label}>
    <rect width="560" height="315" fill={PAPER} />
    {children}
  </svg>
);

/** The pair, rubber-hose style: one with a bowler and bow tie, one with a bun and a bow. */
function Pair({
  x,
  y,
  s = 1,
  holding = true,
}: {
  x: number;
  y: number;
  s?: number;
  holding?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* left: bowler hat */}
      <path
        d="M -50 90 L -46 40 Q -36 24 -26 40 L -22 90"
        fill={DARK}
        stroke={INK}
        strokeWidth="3"
      />
      <path
        d="M -44 92 Q -48 110 -54 116 M -28 92 Q -26 110 -20 116"
        stroke={INK}
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="-36" cy="16" r="20" fill={CREAM} stroke={INK} strokeWidth="3" />
      <Eye x={-42} y={14} s={0.7} />
      <Eye x={-30} y={14} s={0.7} />
      <path d="M -44 24 Q -36 32 -28 24" fill="none" stroke={INK} strokeWidth="2.5" />
      <ellipse cx="-36" cy="0" rx="24" ry="5" fill={INK} />
      <path d="M -50 0 Q -50 -20 -36 -20 Q -22 -20 -22 0 Z" fill={INK} />
      <path d="M -42 40 L -36 44 L -30 40 L -30 48 L -36 44 L -42 48 Z" fill={INK} />
      {/* right: bun + bow, skirt */}
      <path d="M 22 90 L 26 42 Q 36 28 46 42 L 52 90 Z" fill={MID} stroke={INK} strokeWidth="3" />
      <path
        d="M 30 92 Q 28 110 24 116 M 44 92 Q 46 110 50 116"
        stroke={INK}
        strokeWidth="5"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="36" cy="16" r="20" fill={CREAM} stroke={INK} strokeWidth="3" />
      <circle cx="36" cy="-6" r="10" fill={INK} />
      <path
        d="M 44 -12 L 56 -18 L 54 -4 Z M 44 -12 L 48 -24 L 58 -16 Z"
        fill="#c0544a"
        stroke={INK}
        strokeWidth="1.5"
      />
      <path d="M 16 14 Q 18 -6 36 -6 Q 54 -6 56 14 Q 46 2 36 4 Q 24 2 16 14 Z" fill={INK} />
      <Eye x={30} y={16} s={0.7} />
      <Eye x={42} y={16} s={0.7} />
      <path d="M 28 26 Q 36 33 44 26" fill="none" stroke={INK} strokeWidth="2.5" />
      {/* arms, holding hands in the middle */}
      {holding ? (
        <>
          <path d="M -26 50 Q 0 70 22 50" stroke={INK} strokeWidth="5" fill="none" />
          <Glove x={0} y={64} s={0.75} />
        </>
      ) : null}
    </g>
  );
}

export const CARTOON_SCENES: Record<StoryScene, (reduced: boolean) => ReactNode> = {
  fireside: () =>
    frame(
      <>
        <rect width="560" height="230" fill={TAN} />
        <rect y="230" width="560" height="85" fill={MID} />
        {/* fireplace */}
        <rect x="360" y="110" width="150" height="120" fill={DARK} stroke={INK} strokeWidth="4" />
        <rect x="385" y="140" width="100" height="90" fill={INK} />
        <path
          className="cin-anim"
          style={{
            transformBox: 'fill-box',
            transformOrigin: 'bottom',
            animation: 'cin-bob 1.6s ease-in-out infinite',
          }}
          d="M 410 230 Q 420 180 435 200 Q 445 160 460 205 Q 470 190 465 230 Z"
          fill="#e8a33a"
          stroke={INK}
          strokeWidth="2"
        />
        {/* armchair + old storyteller with a book */}
        <path
          d="M 120 240 L 120 140 Q 180 110 240 140 L 240 240 Z"
          fill={VELVET}
          stroke={INK}
          strokeWidth="4"
        />
        <circle cx="180" cy="150" r="24" fill={CREAM} stroke={INK} strokeWidth="3" />
        <path d="M 160 140 Q 180 120 200 140" fill="none" stroke={CREAM} strokeWidth="8" />
        <Eye x={172} y={150} s={0.7} />
        <Eye x={188} y={150} s={0.7} />
        <path
          d="M 166 166 Q 180 182 194 166 Q 180 196 166 166 Z"
          fill={CREAM}
          stroke={INK}
          strokeWidth="2"
        />
        <rect x="150" y="180" width="60" height="50" fill={DARK} stroke={INK} strokeWidth="3" />
        <path
          d="M 156 196 L 204 188 L 206 214 L 158 220 Z"
          fill={CREAM}
          stroke={INK}
          strokeWidth="2.5"
        />
        <path d="M 180 192 L 182 218" stroke={INK} strokeWidth="2" />
      </>,
      'An old storyteller in an armchair by the fire, opening a book',
    ),
  cafe: () =>
    frame(
      <>
        <rect width="560" height="200" fill={TAN} />
        <path d="M 0 200 H 560 V 315 H 0 Z" fill={MID} />
        <path
          d="M 60 40 h 120 v 90 h -120 Z M 380 40 h 120 v 90 h -120 Z"
          fill={CREAM}
          stroke={INK}
          strokeWidth="4"
        />
        <path
          d="M 120 40 v 90 M 60 85 h 120 M 440 40 v 90 M 380 85 h 120"
          stroke={INK}
          strokeWidth="3"
        />
        <Pair x={280} y={100} s={1} holding={false} />
        <rect x="200" y="210" width="160" height="12" fill={DARK} stroke={INK} strokeWidth="3" />
        <path d="M 280 222 L 280 290 M 250 292 h 60" stroke={INK} strokeWidth="6" />
        {[250, 310].map((x) => (
          <g key={x}>
            <path
              d={`M ${x - 12} 194 h 24 l -3 16 h -18 Z`}
              fill={CREAM}
              stroke={INK}
              strokeWidth="2.5"
            />
            <path
              d={`M ${x - 4} 188 q 4 -8 0 -16`}
              fill="none"
              stroke={INK}
              strokeWidth="1.5"
              opacity=".6"
            />
          </g>
        ))}
        <path
          d="M 236 166 Q 250 150 280 140 Q 310 150 324 166"
          fill="none"
          stroke="#c0544a"
          strokeWidth="3"
          strokeDasharray="4 4"
        />
      </>,
      'The two of them at a café table over two cups of coffee',
    ),
  roadtrip: (reduced) =>
    frame(
      <>
        <rect width="560" height="200" fill={CREAM} />
        <g
          className="cin-anim"
          style={{ animation: reduced ? 'none' : 'cin-roll 6s linear infinite' }}
        >
          {[0, 280, 560].map((dx) => (
            <path
              key={dx}
              d={`M ${dx} 200 Q ${dx + 70} 130 ${dx + 140} 200 Q ${dx + 210} 150 ${dx + 280} 200 Z`}
              fill={TAN}
              stroke={INK}
              strokeWidth="3"
            />
          ))}
        </g>
        <rect y="200" width="560" height="115" fill={MID} />
        <path d="M 0 262 H 560" stroke={CREAM} strokeWidth="6" strokeDasharray="30 24" />
        {/* jalopy */}
        <g
          className="cin-anim"
          style={{ animation: reduced ? 'none' : 'cin-bob .5s ease-in-out infinite' }}
        >
          <Pair x={250} y={150} s={0.8} holding={false} />
          <path
            d="M 170 250 L 180 200 L 290 196 L 330 220 L 380 224 L 386 252 Z"
            fill={VELVET}
            stroke={INK}
            strokeWidth="4"
          />
          <path d="M 180 210 L 330 214" stroke={INK} strokeWidth="3" />
        </g>
        {[210, 350].map((x) => (
          <g
            key={x}
            className="cin-anim"
            style={{
              transformBox: 'fill-box',
              transformOrigin: 'center',
              animation: reduced ? 'none' : 'cin-spin .7s linear infinite',
            }}
          >
            <circle cx={x} cy="256" r="22" fill={INK} />
            <circle cx={x} cy="256" r="9" fill={TAN} />
            <path d={`M ${x - 18} 256 h 36 M ${x} 238 v 36`} stroke={TAN} strokeWidth="3" />
          </g>
        ))}
      </>,
      'The two of them driving an old jalopy down a country road',
    ),
  home: (reduced) =>
    frame(
      <>
        <rect width="560" height="240" fill={CREAM} />
        <rect y="240" width="560" height="75" fill={MID} />
        <path d="M 170 140 L 280 60 L 390 140 Z" fill={VELVET} stroke={INK} strokeWidth="4" />
        <rect x="190" y="140" width="180" height="110" fill={TAN} stroke={INK} strokeWidth="4" />
        <rect x="262" y="180" width="36" height="70" fill={DARK} stroke={INK} strokeWidth="3" />
        <rect x="208" y="160" width="36" height="32" fill={CREAM} stroke={INK} strokeWidth="3" />
        <rect x="316" y="160" width="36" height="32" fill={CREAM} stroke={INK} strokeWidth="3" />
        <rect x="330" y="78" width="22" height="44" fill={DARK} stroke={INK} strokeWidth="3" />
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            className="cin-anim"
            style={{ animation: reduced ? 'none' : `cin-smoke 3s ease-out ${i}s infinite` }}
            d="M 341 70 c -10 -10 10 -14 0 -24 c 10 -6 14 8 4 12 Z"
            fill="#c0544a"
            opacity=".7"
          />
        ))}
        <Pair x={120} y={150} s={0.8} />
        <path
          d="M 440 246 q 6 -24 12 0 M 470 246 q 6 -30 12 0"
          stroke={INK}
          strokeWidth="3"
          fill={TAN}
        />
      </>,
      'Their first little home, smoke curling from the chimney in heart shapes',
    ),
  proposal: (reduced) =>
    frame(
      <>
        <rect width="560" height="230" fill={TAN} />
        <rect y="230" width="560" height="85" fill={MID} />
        {/* one kneels with a ring box, the other gasps */}
        <g transform="translate(230 140)">
          <circle cx="0" cy="0" r="20" fill={CREAM} stroke={INK} strokeWidth="3" />
          <ellipse cx="0" cy="-16" rx="24" ry="5" fill={INK} />
          <path d="M -14 -16 Q -14 -36 0 -36 Q 14 -36 14 -16 Z" fill={INK} />
          <Eye x={-6} y={-2} s={0.7} />
          <Eye x={6} y={-2} s={0.7} />
          <path
            d="M -12 22 L -8 70 L 30 70 L 30 90 M -8 70 L -10 92"
            stroke={INK}
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
          <path d="M -14 22 L 14 22 L 18 70 L -16 70 Z" fill={DARK} stroke={INK} strokeWidth="3" />
          <path d="M 14 34 Q 40 40 54 30" stroke={INK} strokeWidth="5" fill="none" />
          <rect x="52" y="20" width="20" height="16" fill={VELVET} stroke={INK} strokeWidth="2.5" />
          <circle cx="62" cy="16" r="6" fill="none" stroke={GOLD} strokeWidth="3" />
          <path
            className="cin-anim"
            style={{ animation: reduced ? 'none' : 'cin-twinkle 1.4s ease-in-out infinite' }}
            d="M 62 0 l 3 8 l 8 2 l -8 2 l -3 8 l -3 -8 l -8 -2 l 8 -2 Z"
            fill={CREAM}
            stroke={INK}
            strokeWidth="1.5"
          />
        </g>
        <g transform="translate(360 110)">
          <path d="M -14 40 L -10 120 L 24 120 L 26 40 Z" fill={MID} stroke={INK} strokeWidth="3" />
          <circle cx="6" cy="14" r="22" fill={CREAM} stroke={INK} strokeWidth="3" />
          <circle cx="6" cy="-10" r="10" fill={INK} />
          <path d="M -16 12 Q -14 -10 6 -10 Q 26 -10 28 12 Q 16 0 6 2 Q -6 0 -16 12 Z" fill={INK} />
          <Eye x={0} y={14} s={0.75} />
          <Eye x={12} y={14} s={0.75} />
          <ellipse cx="6" cy="28" rx="5" ry="6" fill={INK} />
          <path
            d="M -10 50 Q -24 30 -8 22 M 22 50 Q 36 30 20 22"
            stroke={INK}
            strokeWidth="5"
            fill="none"
          />
        </g>
      </>,
      'One kneels with a ring; the other gasps in surprise',
    ),
  stars: (reduced) =>
    frame(
      <>
        <rect width="560" height="315" fill="#3b2a17" />
        {Array.from({ length: 26 }, (_, i) => (
          <path
            key={i}
            className="cin-anim"
            style={{
              animation: reduced
                ? 'none'
                : `cin-twinkle ${2 + (i % 4)}s ease-in-out ${i * 0.3}s infinite`,
            }}
            d={`M ${((i * 97) % 540) + 10} ${((i * 53) % 150) + 12} l 2 5 l 5 2 l -5 2 l -2 5 l -2 -5 l -5 -2 l 5 -2 Z`}
            fill={CREAM}
          />
        ))}
        <circle cx="470" cy="60" r="28" fill={CREAM} />
        <circle cx="482" cy="52" r="24" fill="#3b2a17" />
        <path d="M 0 250 Q 280 180 560 250 V 315 H 0 Z" fill={DARK} stroke={INK} strokeWidth="3" />
        <Pair x={280} y={98} s={0.85} />
      </>,
      'The two of them on a hill under a sky full of stars',
    ),
  tent: (reduced) =>
    frame(
      <>
        <rect width="560" height="315" fill="#3b2a17" />
        <path
          d="M 120 250 L 120 140 L 200 70 L 280 130 L 360 70 L 440 140 L 440 250 Z"
          fill={CREAM}
          stroke={INK}
          strokeWidth="4"
        />
        {[140, 180, 220, 260, 300, 340, 380, 420].map((x, i) => (
          <rect key={x} x={x} y="140" width="20" height="110" fill={i % 2 ? TAN : CREAM} />
        ))}
        <path d="M 120 140 L 440 140" stroke={INK} strokeWidth="4" />
        <path d="M 120 140 Q 280 175 440 140" fill="none" stroke={INK} strokeWidth="2" />
        {[150, 190, 230, 270, 310, 350, 390, 420].map((x, i) => (
          <circle
            key={x}
            className="cin-anim"
            style={{
              animation: reduced ? 'none' : `cin-twinkle 2.6s ease-in-out ${i * 0.25}s infinite`,
            }}
            cx={x}
            cy={140 + Math.sin((i / 7) * Math.PI) * 14 + 6}
            r="5"
            fill="#ffe7a8"
          />
        ))}
        <path d="M 230 250 L 230 170 Q 280 150 330 170 L 330 250 Z" fill={INK} />
        <Pair x={280} y={160} s={0.55} />
        <rect y="250" width="560" height="65" fill={DARK} />
      </>,
      'The party tent at night, string lights glowing, the two of them inside',
    ),
};
