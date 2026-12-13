/**
 * The back page's clippings, pasted on: small nods to the game (the two friendly spirits by the
 * pond, the cheese-loving cat, the hens at large). Generic text only: no names. Set as one
 * newspaper column at the end of the page.
 */
const CLIPS = [
  {
    head: 'Society Pages',
    body: 'Two friendly spirits have been sighted drifting near the pond, halos and all. Readers may say hello in the game; advice is dispensed whether wanted or not.',
    tilt: -1.2,
  },
  {
    head: 'Found',
    body: 'One orange cat of excellent fluff. Will accept cheese, and only cheese. Ask at the coop.',
    tilt: 1,
  },
  {
    head: 'Notice',
    body: 'Twelve hens remain at large on the grounds. Whoever returns them to the coop shall be rewarded with a hat.',
    tilt: -0.6,
    chicken: true,
  },
];

export function SocietyPages() {
  return (
    <aside aria-label="Society pages" className="gz-rule flex flex-col gap-6 pt-6">
      {CLIPS.map((c) => (
        <div key={c.head} className="gz-cutout" style={{ transform: `rotate(${c.tilt}deg)` }}>
          <div className="gz-torn bg-surface p-4 pt-6 text-left">
            <p className="font-accent text-xs font-bold uppercase tracking-[0.16em] text-accent">
              {c.head}
            </p>
            <p className="mt-1 font-accent text-sm leading-relaxed">
              {c.chicken && (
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
          {c.tilt > 0 && (
            <span
              aria-hidden
              className="gz-tape -top-2 right-5 rotate-[5deg] shadow-[2px_3px_3px_rgba(0,0,0,.45)]"
            />
          )}
        </div>
      ))}
    </aside>
  );
}
