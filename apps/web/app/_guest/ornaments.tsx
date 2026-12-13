/**
 * Printer's ornaments for The Wedding Gazette: small inline SVGs in the period style, used in
 * place of emoji (which read as modern). All decorative: aria-hidden, sized by the caller.
 */

/** The SVG filter behind .gz-ink: a whisper of displacement so big type looks pressed, not drawn. */
export function InkFilter() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <filter id="gz-ink">
        <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="3" result="t" />
        <feDisplacementMap in="SourceGraphic" in2="t" scale="1.1" />
        <feComponentTransfer>
          <feFuncA type="table" tableValues="0 .85 1" />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

/** A centred flourish between two fading rules. */
export function Fleuron({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden className={`gz-fleuron ${className}`}>
      <svg width="60" height="14" viewBox="0 0 60 14">
        <path
          d="M30 2c4 0 6 5 10 5 3 0 4-2 6-2M30 2c-4 0-6 5-10 5-3 0-4-2-6-2M30 12c3 0 4-3 4-5 0 2-1 5-4 5-3 0-4-3-4-5 0 2 1 5 4 5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <circle cx="30" cy="7" r="1.6" fill="currentColor" />
        <circle cx="8" cy="5" r="1.2" fill="currentColor" />
        <circle cx="52" cy="5" r="1.2" fill="currentColor" />
      </svg>
    </div>
  );
}

/** The printer's pointing hand (☞), pointing right at the words after it. */
export function Manicule({ className = 'h-[0.8em] w-[1.6em]' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 40 20" className={`inline-block shrink-0 ${className}`}>
      <g transform="translate(40 0) scale(-1 1)">
        <path
          d="M2 8h18c3 0 4-3 1-3.5-2-.4-6 0-8-.2 2-2 6-3 9-2l9 3c3 1 6 2 7 4.5 1 3-1 5-4 5.5l-12 1c-2 0-3-1.5-2-2.5-2 0-3-1.6-1.8-2.6-2-.2-2.6-2-1.2-2.8H2z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M27 5c2 1 4 2 5 4" fill="none" stroke="currentColor" strokeWidth="1" />
      </g>
    </svg>
  );
}

/** A film reel: marks the "Welcome" tab as the moving picture. */
export function ReelIcon({ className = 'size-[1.1em]' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`inline-block shrink-0 ${className}`}>
      <g fill="none" stroke="currentColor">
        <circle cx="10" cy="10" r="8.5" strokeWidth="1.5" />
        <circle cx="10" cy="4.6" r="2" strokeWidth="1.2" />
        <circle cx="10" cy="15.4" r="2" strokeWidth="1.2" />
        <circle cx="4.6" cy="10" r="2" strokeWidth="1.2" />
        <circle cx="15.4" cy="10" r="2" strokeWidth="1.2" />
      </g>
      <circle cx="10" cy="10" r="1.8" fill="currentColor" />
    </svg>
  );
}

/** An engraved gold play medallion, for a picture you can start. */
export function PlayMedallion({ className = 'size-[74px]' }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 74 74" className={className}>
      <circle cx="37" cy="37" r="34" fill="rgba(10,14,11,.78)" stroke="#e3c983" strokeWidth="2.5" />
      <circle
        cx="37"
        cy="37"
        r="29"
        fill="none"
        stroke="#e3c983"
        strokeWidth="1"
        strokeDasharray="2 3"
      />
      <path d="M30 24 52 37 30 50z" fill="#e3c983" stroke="#7a6230" strokeWidth="1" />
    </svg>
  );
}

/** Small engraved glyphs for player controls (play, pause, sound on/off). */
export function Glyph({
  name,
  className = 'size-[1em]',
}: {
  name: 'play' | 'pause' | 'sound' | 'mute';
  className?: string;
}) {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className={`inline-block shrink-0 ${className}`}>
      {name === 'play' && <path d="M6 4 16 10 6 16z" fill="currentColor" />}
      {name === 'pause' && (
        <g fill="currentColor">
          <rect x="5" y="4" width="3.4" height="12" />
          <rect x="11.6" y="4" width="3.4" height="12" />
        </g>
      )}
      {(name === 'sound' || name === 'mute') && (
        <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          {/* a gramophone horn */}
          <path d="M2 13h5v2H2zM4.5 13v-3l6-6c1.6 1.6 3 3.8 3.8 6-3-.8-5.2-.8-6.8.6z" />
          {name === 'sound' ? (
            <path d="M15.5 6.5c1.2 1.2 1.8 2.4 1.8 3.8M17 4.5c1.6 1.6 2.4 3.4 2.4 5.6" />
          ) : (
            <path d="M14 13l5 5M19 13l-5 5" />
          )}
        </g>
      )}
    </svg>
  );
}
