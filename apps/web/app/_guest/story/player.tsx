'use client';

import { Glyph } from '../ornaments';
import { FIRESIDE, Chip } from '@wedding/game/audio';
import { type Story, transcriptCues } from '@wedding/schema/story';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { drawRoom, PAGE_H, PAGE_W, ROOM_H, ROOM_W, SCENES } from './scenes';

/**
 * "Our story" (ADR-0015): an old man by the fire reads a short book, page by page (8-bit scenes
 * or clips), or introduces the couple's own video, then a closing card and the two RSVP buttons.
 * With an intro film uploaded (ADR-0018), a "take your seat" card starts the film with sound and
 * the film replaces the old man; the couple's video then fades up from black.
 * Captions are always on; pause is allowed; there is no skip when it's the first watch. Motion is
 * slow and nothing flashes; with reduced motion the art is still and the captions appear at once.
 */

type Step =
  | { kind: 'seat' }
  | { kind: 'film' }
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

/** A pixel-art canvas, redrawn each frame while `running` (once when not). */
function Pixels({
  w,
  h,
  draw,
  running,
  label,
  className = '',
}: {
  w: number;
  h: number;
  draw: (c: CanvasRenderingContext2D, t: number) => void;
  running: boolean;
  label?: string;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  const t = useRef(0);
  useEffect(() => {
    drawRef.current = draw;
  }, [draw]);
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    drawRef.current(c, t.current);
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      t.current += Math.min(0.1, (now - last) / 1000);
      last = now;
      c.clearRect(0, 0, w, h);
      drawRef.current(c, t.current);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [running, w, h]);
  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`block h-auto w-full [image-rendering:pixelated] ${className}`}
    />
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

/** A silent-film title card: white on black, a double rule with corner flourishes, grain and a
 * gentle projector flicker (still with reduced motion; see .silent-card in globals.css). */
function SilentCard({ children }: { children: React.ReactNode }) {
  const corner = 'pointer-events-none absolute h-8 w-8 border-[#ecebe4] sm:h-12 sm:w-12';
  return (
    <div className="silent-card relative mx-auto w-full max-w-3xl px-6 py-12 text-center font-body text-[#ecebe4] sm:px-14 sm:py-16">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-2 border-2 border-[#ecebe4]"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-4 border border-[#ecebe4]/60"
      />
      <span aria-hidden className={`${corner} left-5 top-5 rounded-tl-3xl border-l border-t`} />
      <span aria-hidden className={`${corner} right-5 top-5 rounded-tr-3xl border-r border-t`} />
      <span aria-hidden className={`${corner} bottom-5 left-5 rounded-bl-3xl border-b border-l`} />
      <span aria-hidden className={`${corner} bottom-5 right-5 rounded-br-3xl border-b border-r`} />
      <div className="silent-glow relative">{children}</div>
    </div>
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
  const steps = useMemo<Step[]>(() => {
    const video = story.mode === 'video' && story.fullVideo;
    const middle: Step[] = video
      ? story.film
        ? [{ kind: 'video' }]
        : [{ kind: 'intro' }, { kind: 'video' }]
      : story.pages.map((_, i) => ({ kind: 'page' as const, i }));
    return [
      ...(story.film ? [{ kind: 'seat' } as Step, { kind: 'film' } as Step] : []),
      ...middle,
      { kind: 'closing' },
      { kind: 'choices' },
    ];
  }, [story]);
  const [at, setAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(false);
  const [asText, setAsText] = useState(false);
  const [finished, setFinished] = useState(false);
  const [cue, setCue] = useState('');
  const [videoLength, setVideoLength] = useState(120);
  const [videoShown, setVideoShown] = useState(false);
  /** The couple's video's own shape (landscape or portrait), learned when it loads. */
  const [ratio, setRatio] = useState(16 / 9);
  const elapsedRef = useRef(0);
  const chip = useRef<Chip | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const step = steps[at]!;
  const page = step.kind === 'page' ? story.pages[step.i]! : null;
  const isVideo = step.kind === 'video' || step.kind === 'film' || !!page?.video;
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
    step.kind === 'page' && !page?.video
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
    if (paused || asText || step.kind === 'choices' || step.kind === 'seat') return;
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
    if (step.kind === 'seat') return v.pause();
    v.muted = !sound;
    if (paused || asText) v.pause();
    else void v.play().catch(() => {});
  }, [paused, sound, asText, at, step.kind]);

  // Fireside tune: only with sound on, while playing, and never over a video's own audio.
  const music = sound && !paused && !asText && !isVideo;
  useEffect(() => {
    chip.current?.setEnabled(music);
  }, [music]);
  useEffect(() => () => chip.current?.stop(), []);

  /** "Take your seat": start the film inside the tap, so browsers allow its sound. */
  const takeSeat = (withSound: boolean) => {
    if (withSound && !chip.current) chip.current = new Chip(FIRESIDE);
    const v = video.current;
    if (v) {
      v.muted = !withSound;
      void v.play().catch(() => {});
    }
    setSound(withSound);
    next();
  };

  const toggleSound = () => {
    const on = !sound;
    // The first "on" must create the audio inside this click (browser autoplay rules).
    if (on && !chip.current) chip.current = new Chip(FIRESIDE);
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
  const room = (open: number) => (c: CanvasRenderingContext2D, t: number) => drawRoom(c, t, open);
  const firstOpen = step.kind === 'page' && step.i === 0 ? Math.min(1, elapsed / 1.5) : 1;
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
        <h2 className="font-display text-3xl">{story.film ? 'A Word of Welcome' : 'Our story'}</h2>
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
  } else if (step.kind === 'seat' || step.kind === 'film') {
    body = (
      <figure
        className="relative mx-auto max-w-5xl overflow-hidden bg-black shadow-2xl"
        style={{ width: 'min(100%, calc(68dvh * 16 / 9))' }}
      >
        <video
          ref={video}
          key="film"
          src={`${videoBase}/film`}
          playsInline
          preload="auto"
          muted={!sound}
          onEnded={next}
          aria-label="A silent-era picture palace: the projectionist cranks, the curtains part"
          className={`block aspect-video w-full bg-black object-contain ${
            step.kind === 'seat' ? 'absolute inset-0 opacity-0' : ''
          }`}
        />
        {/* The seat card sits in the flow (phones are too short for it over a 16:9 frame); the
            film loads underneath, hidden, so the tap can start it. */}
        {step.kind === 'seat' && (
          <div className="relative flex items-center justify-center bg-black p-3">
            <SilentCard>
              <p className="my-3 text-2xl font-bold uppercase tracking-[0.06em] sm:my-5 sm:text-5xl">
                Kindly take your seat
              </p>
              <button
                type="button"
                data-autofocus
                onClick={() => takeSeat(true)}
                className="silent-stamp mt-2 rounded px-6 py-3 text-base font-bold uppercase tracking-[0.14em] sm:text-lg"
              >
                <span className="inline-flex items-center gap-2">
                  <Glyph name="play" className="size-[0.9em]" />
                  Begin the picture
                </span>
              </button>
              <button
                type="button"
                onClick={() => takeSeat(false)}
                className="mt-3 block w-full text-sm italic text-[#ecebe4]/70 underline underline-offset-4 hover:text-[#ecebe4]"
              >
                or watch without sound
              </button>
            </SilentCard>
          </div>
        )}
      </figure>
    );
  } else if (step.kind === 'page' && page && page.scene === 'fireside' && !page.video) {
    body = (
      <figure className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-card border-4 border-[#4f311a] shadow-2xl">
        <Pixels
          w={ROOM_W}
          h={ROOM_H}
          draw={room(firstOpen)}
          running={running}
          label="An old man in a recliner by the fire, opening a book"
        />
        <figcaption className="absolute inset-x-3 bottom-3 rounded-lg border-2 border-[#c9a56b] bg-[#1a1210]/90 px-4 py-3 text-left font-accent text-sm text-[#f5eedb] sm:text-lg">
          <Typed text={page.caption} elapsed={elapsed} reduced={reduced} />
        </figcaption>
      </figure>
    );
  } else if (step.kind === 'intro') {
    body = (
      <figure className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-card border-4 border-[#4f311a] shadow-2xl">
        <Pixels
          w={ROOM_W}
          h={ROOM_H}
          draw={room(Math.min(1, elapsed / 1.5))}
          running={running}
          label="An old man in a recliner by the fire, opening a book"
        />
        <figcaption className="absolute inset-x-3 bottom-3 rounded-lg border-2 border-[#c9a56b] bg-[#1a1210]/90 px-4 py-3 text-left font-accent text-sm text-[#f5eedb] sm:text-lg">
          <Typed text={story.introLine} elapsed={elapsed} reduced={reduced} />
        </figcaption>
      </figure>
    );
  } else if (step.kind === 'video' && story.film) {
    // After the film: the couple's video fades up from black, no book frame.
    body = (
      <figure
        className="mx-auto max-w-5xl bg-black shadow-2xl"
        style={{ width: `min(100%, calc(68dvh * ${ratio}))` }}
      >
        <video
          ref={video}
          key="full"
          src={`${videoBase}/full`}
          playsInline
          autoPlay
          muted={!sound}
          preload="auto"
          onEnded={next}
          onPlaying={() => setVideoShown(true)}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) setVideoLength(v.duration);
            if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setCue(cues.find((c) => t >= c.start && t < c.end)?.text ?? ' ');
          }}
          style={{ opacity: videoShown || reduced ? 1 : 0, aspectRatio: ratio }}
          className="block w-full bg-black object-contain transition-opacity duration-[1500ms] ease-in"
        />
        <figcaption
          aria-live="polite"
          className="min-h-14 px-2 pt-3 text-center font-body text-base italic text-[#ecebe4] sm:text-lg"
        >
          {cue.trim()}
        </figcaption>
      </figure>
    );
  } else if (step.kind === 'video') {
    body = (
      <figure
        className="mx-auto max-w-4xl rounded-card bg-[#7a2e2e] p-2 shadow-2xl sm:p-3"
        style={{ width: `min(100%, calc(62dvh * ${ratio}))` }}
      >
        <div className="relative overflow-hidden rounded bg-[#f3ead8] p-2 sm:p-3">
          <span
            aria-hidden
            className="absolute inset-y-0 left-1/2 z-10 w-1 -translate-x-1/2 bg-[#6e4626]/40"
          />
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
              const v = e.currentTarget;
              if (Number.isFinite(v.duration) && v.duration > 0) setVideoLength(v.duration);
              if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCue(cues.find((c) => t >= c.start && t < c.end)?.text ?? ' ');
            }}
            style={{ aspectRatio: ratio }}
            className="block w-full rounded-sm bg-black object-contain"
          />
        </div>
        <figcaption
          aria-live="polite"
          className="min-h-14 px-2 pt-3 text-center font-accent text-base text-[#f5eedb] sm:text-lg"
        >
          {cue.trim()}
        </figcaption>
      </figure>
    );
  } else if (step.kind === 'page' && page) {
    body = (
      <figure className="mx-auto grid w-full max-w-4xl gap-0 rounded-card bg-[#7a2e2e] p-2 shadow-2xl sm:grid-cols-2 sm:p-3">
        <div className="rounded-t bg-[#f3ead8] p-3 sm:rounded-l sm:rounded-tr-none sm:border-r-4 sm:border-[#6e4626]/30">
          {page.video ? (
            <video
              ref={video}
              key={page.id}
              src={`${videoBase}/${page.id}`}
              playsInline
              autoPlay
              muted={!sound}
              preload="auto"
              onEnded={next}
              className="block aspect-[4/3] w-full rounded-sm bg-black object-cover"
            />
          ) : (
            <Pixels
              w={PAGE_W}
              h={PAGE_H}
              draw={SCENES[page.scene ?? 'stars']}
              running={running}
              className="rounded-sm"
            />
          )}
        </div>
        <figcaption className="flex items-center rounded-b bg-[#f3ead8] p-4 text-left font-accent text-lg leading-snug text-[#2a2419] sm:rounded-r sm:rounded-bl-none sm:p-6 sm:text-xl">
          <p className="w-full">
            <Typed text={page.caption} elapsed={elapsed} reduced={reduced} />
          </p>
        </figcaption>
      </figure>
    );
  } else {
    // Closing card, then the two buttons: a silent-film title card.
    body = (
      <SilentCard>
        {closing.names ? (
          <>
            <p className="text-sm italic tracking-[0.12em] sm:text-lg">— {closing.heading} —</p>
            <p className="my-3 font-display text-4xl leading-tight sm:my-5 sm:text-6xl">
              {closing.names}
            </p>
            {closing.line && (
              <p className="mx-auto max-w-md text-base italic sm:text-xl">{closing.line}</p>
            )}
          </>
        ) : (
          <p className="text-3xl font-bold uppercase tracking-[0.06em] sm:text-5xl">The End</p>
        )}
        {step.kind === 'choices' && (
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              data-autofocus
              className="silent-stamp rounded px-5 py-3 text-base font-bold uppercase tracking-[0.12em]"
              onClick={() => onClose('rsvp')}
            >
              {responded ? 'Edit RSVP' : 'RSVP'}
            </button>
            <a
              href={funHref}
              className="rounded border-2 border-[#ecebe4] px-5 py-3 text-base font-bold uppercase tracking-[0.12em] text-[#ecebe4] hover:bg-white/10"
              onClick={() => onClose('fun')}
            >
              {responded ? 'Play' : 'RSVP (the fun way)'}
            </a>
          </div>
        )}
      </SilentCard>
    );
  }

  const dots = steps.filter((s) => s.kind !== 'choices' && s.kind !== 'seat');
  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={story.film ? 'A Word of Welcome' : 'Our story'}
      onKeyDown={onKey}
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#0b0806] text-[#f5eedb]"
      style={{
        background: story.film
          ? '#000'
          : 'radial-gradient(ellipse at 50% 40%, #3a2416 0%, #0b0806 75%)',
      }}
    >
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="font-display text-xl text-[#c9a56b]">
          {story.film ? 'A Word of Welcome' : 'Our story'}
        </span>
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
            Close
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-center gap-4 px-3 pb-4 sm:px-6">
        {body}
        {!sound && step.kind !== 'choices' && step.kind !== 'seat' && !asText && (
          <button
            type="button"
            data-autofocus
            onClick={toggleSound}
            className="mx-auto rounded-full bg-[#e0b04a] px-6 py-3 text-lg font-bold text-[#1a1210] shadow-lg hover:brightness-110"
          >
            <span className="inline-flex items-center gap-2">
              <Glyph name="sound" className="size-[1.1em]" />
              Sound on
            </span>
          </button>
        )}
      </div>

      {!asText && (
        <div className="flex items-center justify-center gap-4 border-t border-white/10 px-4 py-3">
          {step.kind !== 'choices' && step.kind !== 'closing' && step.kind !== 'seat' && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              className="rounded-full border border-[#c9a56b]/60 px-4 py-2 text-sm hover:bg-white/10"
            >
              <span className="inline-flex items-center gap-1.5">
                <Glyph name={paused ? 'play' : 'pause'} className="size-[0.85em]" />
                {paused ? 'Play' : 'Pause'}
              </span>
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
              <span className="inline-flex items-center gap-1.5">
                <Glyph name="mute" className="size-[1.05em]" />
                Sound off
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
