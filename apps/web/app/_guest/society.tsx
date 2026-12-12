/**
 * The back page: a few clippings pasted on near the bottom of the paper. Small nods to the game
 * (the two friendly spirits by the pond, the cheese-loving cat, the hens at large). Generic text
 * only: no names.
 */
const CLIPS = [
  {
    head: 'Society Pages',
    body: 'Two friendly spirits have been seen drifting about the pond of an evening, halos and all. They are said to dispense advice to anyone who stops to chat, wanted or not.',
    tilt: -1.5,
  },
  {
    head: 'Found',
    body: 'One orange cat of excellent fluff. Answers to nobody. Will accept cheese, and only cheese. Enquire by the coop.',
    tilt: 1.2,
  },
  {
    head: 'Notice',
    body: 'Twelve hens remain at large on the grounds. Any guest who returns them to the coop shall be handsomely rewarded with a hat.',
    tilt: -0.8,
    chicken: true,
  },
];

export function SocietyPages() {
  return (
    <aside aria-label="From the back pages" className="px-4 pb-10 sm:px-8">
      <div className="gz-rule mb-6" />
      <p className="gz-smallcaps mb-6 text-center text-sm text-muted">From the back pages</p>
      <ul className="grid gap-6 sm:grid-cols-3">
        {CLIPS.map((c) => (
          <li
            key={c.head}
            className="gz-clip relative border border-line bg-surface p-4 pt-5 text-left"
            style={{ transform: `rotate(${c.tilt}deg)` }}
          >
            <span aria-hidden className="gz-tape -top-2 left-1/2 -translate-x-1/2 rotate-[-4deg]" />
            <p className="font-display text-2xl">{c.head}</p>
            <div className="gz-rule-thin my-2" />
            <p className="text-sm leading-relaxed text-muted">
              {c.chicken && (
                // eslint-disable-next-line @next/next/no-img-element -- static drawing
                <img
                  src="/gazette/chicken.svg"
                  alt=""
                  width={44}
                  height={44}
                  className="float-right ml-2 size-11"
                />
              )}
              {c.body}
            </p>
          </li>
        ))}
      </ul>
    </aside>
  );
}
