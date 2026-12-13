/**
 * The back page's clippings, pasted on: small nods to the game (the two friendly spirits by the
 * pond, the cheese-loving cat, the hens at large). Generic text only: no names. Set as one
 * newspaper column at the end of the page.
 */
export const DEFAULT_CLIPS: { head: string; body: string; picture: 'none' | 'chicken' }[] = [
  {
    head: 'Society Pages',
    body: 'Two friendly spirits have been sighted drifting near the pond, halos and all. Readers may say hello in the game; advice is dispensed whether wanted or not.',
    picture: 'none',
  },
  {
    head: 'Found',
    body: 'One orange cat of excellent fluff. Will accept cheese, and only cheese. Ask at the coop.',
    picture: 'none',
  },
  {
    head: 'Notice',
    body: 'Twelve hens remain at large on the grounds. Whoever returns them to the coop shall be rewarded with a hat.',
    picture: 'chicken',
  },
];

const TILTS = [-1.2, 1, -0.6, 0.8, -0.9, 1.1, -0.5, 0.7];

export function SocietyPages({
  clips = DEFAULT_CLIPS,
}: {
  clips?: { head: string; body: string; picture: 'none' | 'chicken' }[];
}) {
  if (!clips.length) return null;
  return (
    <aside aria-label="Society pages" className="gz-rule flex flex-col gap-6 pt-6">
      {clips.map((c, n) => {
        const tilt = TILTS[n % TILTS.length]!;
        return (
          <div key={n} className="gz-cutout" style={{ transform: `rotate(${tilt}deg)` }}>
            <div className="gz-torn bg-surface p-4 pt-6 text-left">
              <p className="font-accent text-xs font-bold uppercase tracking-[0.16em] text-accent">
                {c.head}
              </p>
              <p className="mt-1 font-accent text-sm leading-relaxed">
                {c.picture === 'chicken' && (
                  // eslint-disable-next-line @next/next/no-img-element -- static drawing
                  <img
                    src="/gazette/chicken.svg"
                    alt=""
                    width={44}
                    height={44}
                    className="float-right ml-2 size-10"
                  />
                )}
                {c.body}
              </p>
            </div>
            <span aria-hidden className="gz-tape -top-2 left-5 rotate-[-6deg]" />
            {tilt > 0 && (
              <span
                aria-hidden
                className="gz-tape -top-2 right-5 rotate-[5deg] shadow-[2px_3px_3px_rgba(0,0,0,.45)]"
              />
            )}
          </div>
        );
      })}
    </aside>
  );
}
