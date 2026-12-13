'use client';

import { PennyArt } from './gazette-art';
import { Manicule, PlayMedallion } from './ornaments';
import { openStory } from './story/gate';

/**
 * "A Word of Welcome": the front page's notice for the couple's welcome reel (the theatre intro
 * and their video, ADR-0018). The picture and the link both open the player; replays are the
 * full show.
 */
export function WelcomeReel({ line }: { line?: string }) {
  return (
    <section id="welcome" aria-labelledby="welcome-title" className="flex flex-col gap-3">
      <p className="text-xs font-bold uppercase tracking-[0.22em] text-muted">A moving picture</p>
      <h2 id="welcome-title" className="gz-ink gz-press font-display text-4xl leading-tight">
        A Word of Welcome
      </h2>
      <button
        type="button"
        onClick={openStory}
        aria-label="Watch A Word of Welcome"
        className="group border border-line bg-[#0a0f0c] p-1.5 text-left"
      >
        <span className="relative block overflow-hidden bg-black">
          <PennyArt className="mx-auto w-full max-w-md opacity-80 transition group-hover:opacity-100" />
          <span className="absolute inset-0 flex items-center justify-center">
            <PlayMedallion className="size-[74px] drop-shadow-[0_4px_8px_rgba(0,0,0,.6)] transition group-hover:scale-105" />
          </span>
        </span>
        <span className="mt-1.5 block text-center text-sm italic text-muted">
          The proprietors address their guests · one reel
        </span>
      </button>
      {line && <p className="gz-drop leading-relaxed">{line}</p>}
      <button
        type="button"
        onClick={openStory}
        className="inline-flex items-center gap-2 self-start italic text-accent hover:text-text"
      >
        <Manicule />
        Watch the welcome reel
      </button>
    </section>
  );
}
