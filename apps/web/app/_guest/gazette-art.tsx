/* eslint-disable @next/next/no-img-element -- static drawings from /public, not photos */

// The Gazette's inked drawings, brought to life: each is a still drawing from /public/gazette with
// a thin SVG layer on top holding the moving parts (sweeping lasers and glowing bulbs in the tent,
// turning reels on the showman's camera, spinning wheels and a hopping chicken in the film).
// Motion is slow and smooth with nothing flashing; it all holds still with reduced motion
// (keyframes in globals.css: .gz-laser, .gz-spin, .gz-hop, .gz-bulb).

const INK = '#e3c983';

/** The tent, with lasers fanning from the decks and a string of little bulbs under the valance. */
export function TentArt({ className = '' }: { className?: string }) {
  const beams = [-62, -38, -14, 14, 38, 62];
  const x0 = 22;
  const x1 = 368;
  const sagAt = (x: number) => 132 + 8 * 4 * ((x - x0) / (x1 - x0)) * (1 - (x - x0) / (x1 - x0));
  const bulbs = Array.from({ length: 15 }, (_, k) => x0 + ((x1 - x0) * (k + 1)) / 16);
  return (
    <div className={`relative ${className}`}>
      <img
        src="/gazette/tent.svg"
        alt="A hand-inked drawing of the striped party tent wrapped in ivy, the couple at the DJ table with lasers behind them"
        width={390}
        height={260}
        className="block w-full"
      />
      <svg viewBox="0 0 390 260" aria-hidden className="absolute inset-0 h-full w-full">
        <defs>
          <clipPath id="gz-door">
            <path d="M89.7 230 L89.7 142 Q195 120 300.3 142 L300.3 230 Z" />
          </clipPath>
        </defs>
        <g clipPath="url(#gz-door)" style={{ mixBlendMode: 'screen' }}>
          {beams.map((a, i) => (
            <g key={a} transform={`rotate(${a} 195 172)`}>
              <line
                className="gz-laser"
                style={{ animationDelay: `${-i * 0.9}s` }}
                x1="195"
                y1="172"
                x2="195"
                y2="40"
                strokeWidth="1.5"
                opacity="0.85"
              />
            </g>
          ))}
          <circle cx="195" cy="172" r="3" fill="#c6f59a" />
        </g>
        <path
          d={`M ${x0} 132 ${bulbs.map((x) => `L ${x} ${sagAt(x)}`).join(' ')} L ${x1} 132`}
          fill="none"
          stroke={INK}
          strokeWidth="0.8"
        />
        {bulbs.map((x, k) => (
          <circle
            key={x}
            className="gz-bulb"
            style={{ animationDelay: `${(k * 0.7) % 5}s`, filter: 'drop-shadow(0 0 3px #ffd27a)' }}
            cx={x}
            cy={sagAt(x) + 3}
            r="2.4"
            fill="#ffe9a8"
          />
        ))}
      </svg>
    </div>
  );
}

function Spokes({ cx, cy, r, n }: { cx: number; cy: number; r: number; n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        return (
          <line
            key={k}
            x1={cx}
            y1={cy}
            x2={(cx + r * Math.cos(a)).toFixed(1)}
            y2={(cy + r * Math.sin(a)).toFixed(1)}
            stroke={INK}
            strokeWidth="0.7"
          />
        );
      })}
    </>
  );
}

/** The showman at his camera; the two film reels turn. */
export function ShowmanArt({ className = '' }: { className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <img
        src="/gazette/showman.svg"
        alt="An inked old-time cameraman cranking a film camera"
        width={104}
        height={104}
        className="block w-full"
      />
      <svg viewBox="0 0 120 120" aria-hidden className="absolute inset-0 h-full w-full">
        <g className="gz-spin" style={{ transformOrigin: '74px 36px', animationDuration: '2.4s' }}>
          <Spokes cx={74} cy={36} r={11} n={8} />
        </g>
        <g className="gz-spin" style={{ transformOrigin: '96px 38px', animationDuration: '2s' }}>
          <Spokes cx={96} cy={38} r={9} n={8} />
        </g>
      </svg>
    </div>
  );
}

/** The film frame: the couple on a high-wheel bicycle (wheels spinning) racing a hopping chicken. */
export function PennyArt({ className = '' }: { className?: string }) {
  const hx = 180;
  const hy = 116;
  return (
    <div className={`relative ${className}`}>
      <img
        src="/gazette/penny.svg"
        alt="A film frame: the couple on a high-wheel bicycle past factory chimneys, racing a chicken"
        width={220}
        height={150}
        className="block w-full"
      />
      <svg viewBox="0 0 220 150" aria-hidden className="absolute inset-0 h-full w-full">
        <g className="gz-spin" style={{ transformOrigin: '92px 88px', animationDuration: '3s' }}>
          <Spokes cx={92} cy={88} r={38} n={24} />
        </g>
        <g className="gz-spin" style={{ transformOrigin: '40px 119px', animationDuration: '0.9s' }}>
          <Spokes cx={40} cy={119} r={8} n={8} />
        </g>
        <g className="gz-hop">
          <path
            d={`M ${hx} ${hy} Q ${hx - 2} ${hy - 10} ${hx + 6} ${hy - 9} Q ${hx + 8} ${hy - 15} ${hx + 12} ${hy - 12} l 4 -1 l -2 3 Q ${hx + 16} ${hy - 4} ${hx + 10} ${hy + 1} Q ${hx + 2} ${hy + 4} ${hx} ${hy} Z`}
            fill="#121c16"
            stroke={INK}
            strokeWidth="1.2"
          />
          <path
            d={`M ${hx + 5} ${hy + 2} l -2 7 M ${hx + 9} ${hy + 2} l 3 7`}
            stroke={INK}
            strokeWidth="1"
          />
        </g>
      </svg>
    </div>
  );
}
