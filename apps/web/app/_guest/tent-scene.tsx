/**
 * The hero picture: a party tent at night, two silhouettes dancing behind the DJ table, string
 * lights, and lasers fanning out. Drawn in SVG with theme tokens, so every preset recolours it.
 * Motion is slow and smooth (beams sweep and drift through colours; bulbs fade); nothing flashes,
 * and it all holds still with reduced motion (styles in globals.css: .wd-laser, .wd-beam).
 * Generic figures only: no likeness, no photos.
 */
const BEAMS = [-62, -40, -18, 0, 18, 40, 62];
const BULBS = Array.from({ length: 13 }, (_, i) => 30 + i * 21.67);
const sag = (x: number) => 102 + 14 * (1 - ((x - 160) / 136) ** 2);

export function TentScene({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 200"
      role="img"
      aria-label="A party tent at night: two people dancing behind the DJ table under lasers and string lights"
      className={className}
    >
      <defs>
        <radialGradient id="tent-glow" cx="50%" cy="85%" r="60%">
          <stop offset="0%" stopColor="var(--wd-color-light)" stopOpacity="0.55" />
          <stop offset="60%" stopColor="var(--wd-color-accent-3)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--wd-color-bg)" stopOpacity="0" />
        </radialGradient>
        <filter id="beam-blur" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.4" />
        </filter>
        <clipPath id="tent-inside">
          <path d="M24 98 L296 98 L296 182 L24 182 Z" />
        </clipPath>
      </defs>

      {/* glow spilling out onto the grass */}
      <ellipse cx="160" cy="182" rx="150" ry="14" fill="var(--wd-color-light)" opacity="0.12" />

      {/* inside the tent */}
      <rect x="24" y="98" width="272" height="84" fill="var(--wd-color-bg)" opacity="0.85" />
      <rect x="24" y="98" width="272" height="84" fill="url(#tent-glow)" />

      {/* roof: two peaks, scalloped valance, flags */}
      <path
        d="M10 100 L110 18 L160 52 L210 18 L310 100 Z"
        fill="var(--wd-color-surface)"
        stroke="var(--wd-color-accent)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M110 18 L94 100 M210 18 L226 100 M160 52 L160 100"
        stroke="var(--wd-color-border)"
        strokeWidth="1.5"
      />
      <path
        d={`M10 100 ${Array.from({ length: 15 }, () => 'q 10 10 20 0').join(' ')}`}
        fill="var(--wd-color-surface)"
        stroke="var(--wd-color-accent)"
        strokeWidth="1.5"
      />
      <path
        d="M110 18 V4 L122 9 L110 14"
        fill="var(--wd-color-accent-3)"
        stroke="var(--wd-color-accent-3)"
        strokeWidth="1"
      />
      <path
        d="M210 18 V4 L222 9 L210 14"
        fill="var(--wd-color-accent-2)"
        stroke="var(--wd-color-accent-2)"
        strokeWidth="1"
      />

      {/* lasers: from the DJ table, fanning up over the roof (screen blend) */}
      <g style={{ mixBlendMode: 'screen' }} filter="url(#beam-blur)">
        {BEAMS.map((a, i) => (
          <g key={a} transform={`rotate(${a} 160 150)`}>
            <g
              className="wd-laser"
              style={{
                animationDelay: `${-i * 1.3}s`,
                animationDirection: i % 2 ? 'alternate-reverse' : 'alternate',
              }}
            >
              <line
                className="wd-beam"
                x1="160"
                y1="150"
                x2="160"
                y2="-40"
                strokeWidth="2.2"
                strokeLinecap="round"
                opacity="0.55"
                style={{ animationDelay: `${-i * 1.7}s` }}
              />
            </g>
          </g>
        ))}
      </g>

      {/* the two dancers (generic silhouettes), arms up */}
      <g fill="#07100b" stroke="#07100b" strokeLinecap="round" clipPath="url(#tent-inside)">
        <circle cx="142" cy="127" r="7" />
        <path d="M128 152 Q130 136 142 135 Q154 136 156 152 Z" strokeWidth="1" />
        <path d="M132 139 L122 114" strokeWidth="4.5" fill="none" />
        <path d="M152 139 L156 146" strokeWidth="4.5" fill="none" />
        <circle cx="179" cy="125" r="6.5" />
        <circle cx="181" cy="117" r="3.6" />
        <path d="M166 152 Q168 135 179 134 Q191 135 193 152 Z" strokeWidth="1" />
        <path d="M189 138 L200 111" strokeWidth="4.5" fill="none" />
        <path d="M169 139 L162 120" strokeWidth="4.5" fill="none" />
      </g>
      {/* headphones on the DJ */}
      <path
        d="M134 126 Q142 114 150 126"
        fill="none"
        stroke="var(--wd-color-accent-3)"
        strokeWidth="2"
      />
      <rect x="132" y="124" width="4" height="6" rx="1" fill="var(--wd-color-accent-3)" />
      <rect x="148" y="124" width="4" height="6" rx="1" fill="var(--wd-color-accent-3)" />

      {/* DJ table + speakers */}
      <rect x="92" y="146" width="18" height="34" rx="2" fill="#07100b" />
      <circle
        cx="101"
        cy="157"
        r="5"
        fill="none"
        stroke="var(--wd-color-border)"
        strokeWidth="1.5"
      />
      <circle
        cx="101"
        cy="171"
        r="3"
        fill="none"
        stroke="var(--wd-color-border)"
        strokeWidth="1.5"
      />
      <rect x="210" y="146" width="18" height="34" rx="2" fill="#07100b" />
      <circle
        cx="219"
        cy="157"
        r="5"
        fill="none"
        stroke="var(--wd-color-border)"
        strokeWidth="1.5"
      />
      <circle
        cx="219"
        cy="171"
        r="3"
        fill="none"
        stroke="var(--wd-color-border)"
        strokeWidth="1.5"
      />
      <rect x="116" y="150" width="88" height="30" rx="2" fill="var(--wd-color-surface)" />
      <rect x="116" y="150" width="88" height="4" fill="var(--wd-color-accent)" />
      <rect
        x="126"
        y="160"
        width="68"
        height="3"
        rx="1.5"
        fill="var(--wd-color-accent-2)"
        opacity="0.8"
      />
      <rect x="140" y="146" width="40" height="5" rx="1" fill="#07100b" />

      {/* poles + grass */}
      <path d="M24 100 V182 M296 100 V182" stroke="var(--wd-color-accent)" strokeWidth="2.5" />
      <path d="M0 182 H320" stroke="var(--wd-color-accent-2)" strokeWidth="2" />

      {/* string lights across the opening */}
      <path
        d="M24 102 Q160 130 296 102"
        fill="none"
        stroke="var(--wd-color-border)"
        strokeWidth="1"
      />
      {BULBS.map((x, i) => (
        <circle
          key={x}
          cx={x}
          cy={sag(x) + 1}
          r="2.4"
          fill="var(--wd-color-light)"
          className="motion-safe:animate-[wd-twinkle_4s_ease-in-out_infinite]"
          style={{ animationDelay: `${(i % 4) * 0.9}s` }}
        />
      ))}
    </svg>
  );
}
