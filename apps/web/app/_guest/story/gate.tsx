'use client';

import type { Story } from '@wedding/schema/story';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { StoryPlayer } from './player';

/** Per device: once this browser has seen the story, it doesn't have to again. */
export const SEEN_KEY = 'wd-story-seen';
const COVER_ID = 'story-cover';

/** Anyone can ask for the story again (the nav's "▶ Our story" button). */
export const openStory = () => window.dispatchEvent(new Event('story:open'));

/** Read once per page load (watching now doesn't change what this visit started as). */
let seenAtLoad: boolean | undefined;
function seen() {
  if (seenAtLoad === undefined) {
    try {
      seenAtLoad = !!window.localStorage.getItem(SEEN_KEY);
    } catch {
      seenAtLoad = false;
    }
  }
  return seenAtLoad;
}
const noSubscribe = () => () => {};

/**
 * The story gate (ADR-0015). For households that must watch, the server renders a dark cover
 * so the site never flashes before the story; a tiny inline script lifts it before paint on
 * devices that have already watched. Without JavaScript the cover is hidden (never a dead end).
 * Simple-mode households skip it and land on the RSVP form.
 */
export function StoryGate({ story, responded }: { story: Story; responded: boolean }) {
  const required = !story.exempt;
  // null while server-rendering/hydrating: keep the cover up until we know.
  const wasSeen = useSyncExternalStore(noSubscribe, seen, () => null);
  const [dismissed, setDismissed] = useState(false);
  const [again, setAgain] = useState(false);
  const first = required && wasSeen === false && !dismissed;
  const covered = required && wasSeen !== true && !dismissed;
  const open = first ? 'first' : again ? 'again' : null;

  useEffect(() => {
    if (story.simpleMode && !window.location.hash)
      document.getElementById('rsvp')?.scrollIntoView();
    const onOpen = () => setAgain(true);
    window.addEventListener('story:open', onOpen);
    return () => window.removeEventListener('story:open', onOpen);
  }, [story.simpleMode]);

  const onFinished = useCallback(() => {
    try {
      window.localStorage.setItem(SEEN_KEY, new Date().toISOString());
    } catch {
      // Private mode: they'll just see it again next time.
    }
    void fetch('/api/guest/story/watched', { method: 'POST' }).catch(() => {});
  }, []);

  const onClose = (to: 'rsvp' | 'fun' | null) => {
    setDismissed(true);
    setAgain(false);
    if (to === 'rsvp')
      requestAnimationFrame(() =>
        document.getElementById('rsvp')?.scrollIntoView({ behavior: 'smooth' }),
      );
  };

  return (
    <>
      {covered && (
        <>
          <div
            id={COVER_ID}
            aria-hidden
            suppressHydrationWarning
            className="fixed inset-0 z-40 bg-[#0b0806]"
          />
          <script
            // Lift the cover before first paint on devices that have already watched.
            dangerouslySetInnerHTML={{
              __html: `try{if(localStorage.getItem(${JSON.stringify(SEEN_KEY)}))document.getElementById(${JSON.stringify(COVER_ID)}).style.display='none'}catch(e){}`,
            }}
          />
          <noscript>
            <style>{`#${COVER_ID}{display:none}`}</style>
          </noscript>
        </>
      )}
      {open && (
        <StoryPlayer
          story={story}
          required={open === 'first'}
          responded={responded}
          onFinished={onFinished}
          onClose={onClose}
        />
      )}
    </>
  );
}
