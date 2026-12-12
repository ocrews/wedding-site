'use client';

import { type Story, transcriptCues } from '@wedding/schema/story';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CARTOON_SCENES, CinemaIntro, CinemaStyles, FilmFX, INTRO_S } from './cinema';
import { CinemaSound } from './cinema-audio';

/**
 * "Our story" (ADR-0015): it opens in an old movie theatre. A showman cranks a projector as the
 * curtains part, the lamp comes on and the view zooms into the screen, where the couple's video
 * plays (or, until it's uploaded, the story pages as 1930s sepia cartoon scenes with silent-film
 * title cards). Then the closing card (in memoriam) and the two RSVP buttons. Captions are always
 * on; pause is allowed; there is no skip when it's the first watch. Motion is slow and nothing
 * flashes; with reduced motion the art is still and the captions appear at once.
 */

type Step =
  | { kind: 'cinema' }
  | { kind: 'page'; i: number }
  | { kind: 'intro' }
  | { kind: 'video' }
  | { kind: 'closing' }
  | { kind: 'choices' };

const CPS = 32; // typed characters per second

const REDUCE = '(prefers-reduced-motion: reduce)';
function useReducedMotion() {
  return useSyncExternalStore(
    (on) => {
      const mq = window.matchMedia(REDUCE);
      mq.addEventListener('change', on);
      return () => mq.removeEventListener('change', on);
    },
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
}

/** Text that types itself out (all at once with reduced motion). Screen readers get it whole. */
function Typed({ text, elapsed, reduced }: { text: string; elapsed: number; reduced: boolean }) {
  const shown = reduced ? text.length : Math.min(text.length, Math.floor(elapsed * CPS));
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {text.slice(0, shown)}
        <span className="invisible">{text.slice(shown)}</span>
      </span>
    </>
  );
}

export interface StoryPlayerProps {
  story: Story;
  /** First watch (the gate): no closing until the end. Rewatch: close any time. */
  required: boolean;
  responded: boolean;
  /** Where clips stream from (the admin preview uses the admin route). */
  videoBase?: string;
  funHref?: string;
  /** The guest reached the closing card (or read the text version). */
  onFinished: () => void;
  /** Close the player; `to` = where they chose to go. */
  onClose: (to: 'rsvp' | 'fun' | null) => void;
}

export function StoryPlayer({
  story,
  required,
  responded,
  videoBase = '/api/guest/story/video',
  funHref = '/play?rsvp=1',
  onFinished,
  onClose,
}: StoryPlayerProps) {
  const reduced = useReducedMotion();
  const steps = useMemo<Step[]>(
    () =>
      story.mode === 'video' && story.fullVideo
        ? [
            { kind: 'cinema' },
            { kind: 'intro' },
            { kind: 'video' },
            { kind: 'closing' },
            { kind: 'choices' },
          ]
        : [
            { kind: 'cinema' },
            ...story.pages.map((_, i) => ({ kind: 'page' as const, i })),
            { kind: 'closing' },
            { kind: 'choices' },
          ],
    [story],
  );
  const [at, setAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(false);
  const [asText, setAsText] = useState(false);
  const [finished, setFinished] = useState(false);
  const [cue, setCue] = useState('');
  const [videoLength, setVideoLength] = useState(120);
  const elapsedRef = useRef(0);
  const chip = useRef<CinemaSound | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const step = steps[at]!;
  const page = step.kind === 'page' ? story.pages[step.i]! : null;
  const isVideo = step.kind === 'video' || !!page?.video;
  const last = steps.length - 1;

  // Reaching the closing card (or reading the text version) counts as watched.
  const closingAt = steps.findIndex((s) => s.kind === 'closing');
  const atRef = useRef(0);
  const finishedRef = useRef(false);
  const onFinishedRef = useRef(onFinished);
  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);
  const go = useCallback(
    (to: number) => {
      atRef.current = to;
      elapsedRef.current = 0;
      setAt(to);
      setElapsed(0);
      setCue('');
      if (to >= closingAt && !finishedRef.current) {
        finishedRef.current = true;
        setFinished(true);
        onFinishedRef.current();
      }
    },
    [closingAt],
  );
  const next = useCallback(() => go(Math.min(atRef.current + 1, last)), [go, last]);

  // The page clock: timed pages advance on their own; videos advance when they end.
  const duration =
    step.kind === 'cinema'
      ? reduced
        ? 2
        : INTRO_S
      : step.kind === 'page' && !page?.video
        ? Math.max(page!.seconds, page!.caption.length / CPS + 1.5)
        : step.kind === 'intro'
          ? Math.max(6, story.introLine.length / CPS + 2)
          : step.kind === 'closing'
            ? 7
            : null;
  const durationRef = useRef(duration);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);
  useEffect(() => {
    if (paused || asText || step.kind === 'choices') return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      elapsedRef.current += Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const d = durationRef.current;
      if (d != null && elapsedRef.current >= d) next();
      else setElapsed(elapsedRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, asText, step.kind, next]);

  // Videos follow pause and sound.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = !sound;
    if (paused || asText) v.pause();
    else void v.play().catch(() => {});
  }, [paused, sound, asText, at]);

  // Old-time piano (and the projector's clatter during the intro): only with sound on, while
  // playing, and never over a video's own audio.
  const music = sound && !paused && !asText && !isVideo;
  useEffect(() => {
    chip.current?.setEnabled(music);
  }, [music]);
  useEffect(() => {
    chip.current?.setClatter(step.kind === 'cinema' && !paused);
  }, [step.kind, paused, sound]);
  useEffect(() => () => chip.current?.stop(), []);

  const toggleSound = () => {
    const on = !sound;
    // The first "on" must create the audio inside this click (browser autoplay rules).
    if (on && !chip.current) chip.current = new CinemaSound();
    if (on && !isVideo) chip.current?.setEnabled(true);
    setSound(on);
  };

  // Keep focus inside; no page scrolling behind; Escape closes a rewatch.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const canClose = !required || finished;
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && canClose) onClose(null);
    if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault();
      setPaused((p) => !p);
    }
    if (e.key !== 'Tab') return;
    const f = [
      ...(dialog.current?.querySelectorAll<HTMLElement>('button, a[href], video[controls]') ?? []),
    ];
    if (!f.length) return;
    const first = f[0]!;
    const end = f[f.length - 1]!;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      end.focus();
    } else if (!e.shiftKey && document.activeElement === end) {
      e.preventDefault();
      first.focus();
    }
  };

  const running = !paused && !reduced && !asText;
  /** The projected picture: a 16:9 screen in a gilt frame, with grain and a faint flicker. */
  const screen = (content: React.ReactNode, id: string) => (
    <div className={`relative mx-auto w-full max-w-4xl ${paused ? 'cin-paused' : ''}`}>
      <div className="rounded-sm bg-[#5a3a1c] p-1.5 shadow-2xl ring-2 ring-[#c9a24a] sm:p-2">
        <div className="relative aspect-video w-full overflow-hidden bg-[#efdcb5]">
          {content}
          <FilmFX id={id} />
        </div>
      </div>
    </div>
  );
  /** A silent-film title card: cream type in an ornate black frame. */
  const titleCard = (children: React.ReactNode) => (
    <div className="mx-auto mt-3 w-full max-w-3xl rounded-sm bg-[#120a05] p-1 ring-1 ring-[#c9a24a]/70">
      <div className="border-2 border-double border-[#efdcb5]/70 px-5 py-3 text-center font-display text-lg leading-snug text-[#efdcb5] sm:text-2xl">
        {children}
      </div>
    </div>
  );
  const cues = useMemo(
    () => transcriptCues(story.transcript, videoLength),
    [story.transcript, videoLength],
  );

  const closing = story.closing;
  const btn =
    'rounded-full px-5 py-3 text-base font-bold transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

  // ------------------------------------------------------------------ views
  let body: React.ReactNode;
  if (asText) {
    body = (
      <div className="mx-auto max-w-prose space-y-4 overflow-y-auto rounded-card bg-surface p-6 text-left">
        <h2 className="font-display text-3xl">Our story</h2>
        {story.mode === 'video' && story.fullVideo ? (
          <>
            <p>{story.introLine}</p>
            {cues.map((c, i) => (
              <p key={i}>{c.text}</p>
            ))}
          </>
        ) : (
          story.pages.map((p) => <p key={p.id}>{p.caption}</p>)
        )}
        {closing.names && (
          <p className="border-t border-line pt-4 italic">
            {closing.heading} {closing.names}. {closing.line}
          </p>
        )}
        <button
          type="button"
          data-autofocus
          className={`${btn} bg-accent text-on-accent`}
          onClick={() => {
            setAsText(false);
            go(last);
          }}
        >
          Done reading
        </button>
      </div>
    );
  } else if (step.kind === 'cinema') {
    body = (
      <div className={`mx-auto w-full max-w-4xl ${paused ? 'cin-paused' : ''}`}>
        <CinemaIntro key={at} paused={paused} reduced={reduced} />
      </div>
    );
  } else if (step.kind === 'intro') {
    body = (
      <>
        {screen(
          <div className="flex h-full w-full items-center justify-center bg-[#120a05] p-6">
            <p className="max-w-xl border-4 border-double border-[#efdcb5]/80 px-6 py-5 text-center font-display text-xl leading-snug text-[#efdcb5] sm:text-3xl">
              <Typed text={story.introLine} elapsed={elapsed} reduced={reduced} />
            </p>
          </div>,
          'intro',
        )}
      </>
    );
  } else if (step.kind === 'video') {
    body = (
      <>
        {screen(
          <video
            ref={video}
            key="full"
            src={`${videoBase}/full`}
            playsInline
            autoPlay
            muted={!sound}
            preload="auto"
            onEnded={next}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setVideoLength(d);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCue(cues.find((c) => t >= c.start && t < c.end)?.text ?? ' ');
            }}
            className="block h-full w-full bg-black object-contain"
          />,
          'video',
        )}
        <p
          aria-live="polite"
          className="min-h-14 px-2 pt-3 text-center font-display text-lg text-[#f5eedb]"
        >
          {cue.trim()}
        </p>
      </>
    );
  } else if (step.kind === 'page' && page) {
    body = (
      <>
        {screen(
          page.video ? (
            <video
              ref={video}
              key={page.id}
              src={`${videoBase}/${page.id}`}
              playsInline
              autoPlay
              muted={!sound}
              preload="auto"
              onEnded={next}
              className="block h-full w-full bg-black object-cover"
            />
          ) : (
            <div className={`h-full w-full ${running ? '' : 'cin-paused'}`}>
              {CARTOON_SCENES[page.scene ?? 'stars'](reduced)}
            </div>
          ),
          `p${step.i}`,
        )}
        {titleCard(<Typed text={page.caption} elapsed={elapsed} reduced={reduced} />)}
      </>
    );
  } else {
    // Closing card, then the two buttons.
    body = (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-5 rounded-card border-2 border-[#c9a56b] bg-[#1a1210] px-6 py-10 text-center text-[#f5eedb] shadow-2xl">
        <span aria-hidden className="text-3xl">
          🕯️
        </span>
        {closing.names ? (
          <>
            <p className="font-accent text-xs uppercase tracking-[0.3em] text-[#c9a56b]">
              {closing.heading}
            </p>
            <p className="font-display text-4xl leading-tight sm:text-5xl">{closing.names}</p>
            {closing.line && <p className="max-w-md text-lg text-[#d8ccb0]">{closing.line}</p>}
          </>
        ) : (
          <p className="font-display text-4xl">Thanks for listening</p>
        )}
        {step.kind === 'choices' && (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              data-autofocus
              className={`${btn} bg-accent text-on-accent`}
              onClick={() => onClose('rsvp')}
            >
              {responded ? 'Edit RSVP' : 'RSVP'}
            </button>
            <a
              href={funHref}
              className={`${btn} border-2 border-accent text-accent`}
              onClick={() => onClose('fun')}
            >
              {responded ? 'Play' : 'RSVP (the fun way)'}
            </a>
          </div>
        )}
      </div>
    );
  }

  const dots = steps.filter((s) => s.kind !== 'choices');
  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label="Our story"
      onKeyDown={onKey}
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0b0806] text-[#f5eedb]"
      style={{
        background: 'radial-gradient(ellipse at 50% 40%, #3a2416 0%, #0b0806 75%)',
      }}
    >
      <CinemaStyles />
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="font-display text-xl text-[#c9a56b]">Our story</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => setAsText(true)}
          className="sr-only rounded-full border border-[#c9a56b] px-3 py-2 text-sm focus:not-sr-only"
        >
          Read the story as text
        </button>
        {canClose && (
          <button
            type="button"
            onClick={() => onClose(null)}
            className="rounded-full border border-[#c9a56b]/60 px-3 py-2 text-sm hover:bg-white/10"
          >
            Close ✕
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-center gap-4 px-3 pb-4 sm:px-6">
        {body}
        {!sound && step.kind !== 'choices' && !asText && (
          <button
            type="button"
            data-autofocus
            onClick={toggleSound}
            className="mx-auto rounded-full bg-[#e0b04a] px-6 py-3 text-lg font-bold text-[#1a1210] shadow-lg hover:brightness-110"
          >
            🔊 Sound on
          </button>
        )}
      </div>

      {!asText && (
        <div className="flex items-center justify-center gap-4 border-t border-white/10 px-4 py-3">
          {step.kind !== 'choices' && step.kind !== 'closing' && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              className="rounded-full border border-[#c9a56b]/60 px-4 py-2 text-sm hover:bg-white/10"
            >
              {paused ? '▶ Play' : '❚❚ Pause'}
            </button>
          )}
          <ol
            className="flex gap-1.5"
            aria-label={`Page ${Math.min(at + 1, dots.length)} of ${dots.length}`}
          >
            {dots.map((_, i) => (
              <li
                key={i}
                className={`h-2 w-2 rounded-full ${i <= at ? 'bg-[#e0b04a]' : 'bg-white/20'}`}
              />
            ))}
          </ol>
          {sound && (
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed
              className="rounded-full border border-[#c9a56b]/60 px-4 py-2 text-sm hover:bg-white/10"
            >
              🔇 Sound off
            </button>
          )}
        </div>
      )}
    </div>
  );
}
