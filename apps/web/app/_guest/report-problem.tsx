'use client';

import { type FormEvent, useState } from 'react';

// "Report a problem" for signed-in guests: category + description, with harmless device info
// (browser, screen size, page, game position) attached automatically. Goes to Admin → Tickets.

const CATEGORIES = [
  { value: 'site', label: 'The website' },
  { value: 'rsvp', label: 'RSVP' },
  { value: 'game', label: 'The game' },
  { value: 'login', label: 'My code / signing in' },
  { value: 'other', label: 'Something else' },
] as const;

export function ReportProblem({
  defaultCategory = 'site',
  extraContext,
  className = '',
  plate = false,
}: {
  defaultCategory?: (typeof CATEGORIES)[number]['value'];
  extraContext?: () => Record<string, unknown>;
  className?: string;
  /** The game's framed-plate style (matches its other top-bar buttons). */
  plate?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>(defaultCategory);
  const [description, setDescription] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      const context = {
        page: window.location.pathname,
        userAgent: navigator.userAgent.slice(0, 300),
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        touch: window.matchMedia('(pointer: coarse)').matches,
        ...extraContext?.(),
      };
      const res = await fetch('/api/guest/tickets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ category, description, context }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(body.message ?? 'That didn’t send. Try again in a minute.');
      setState('sent');
      setDescription('');
    } catch (err) {
      setError((err as Error).message);
      setState('error');
    }
  };

  return (
    <>
      <button
        type="button"
        className={`${
          plate
            ? 'border-[1.5px] border-accent bg-[#132017]/95 px-3.5 py-2 [font-family:'Old_Standard_TT',Georgia,serif] text-xs font-bold uppercase tracking-[0.12em] text-text shadow-[2px_3px_0_rgba(0,0,0,.5)] outline outline-1 -outline-offset-[5px] outline-accent/50'
            : 'rounded-full bg-surface/90 px-4 py-2 text-sm text-muted hover:text-text'
        } ${className}`}
        onClick={() => {
          setOpen(true);
          setState('idle');
        }}
      >
        Report a problem
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Report a problem"
            className="w-full max-w-md rounded-2xl border-2 border-accent bg-surface p-5 text-left shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">Report a problem</h2>
              <button aria-label="Close" className="text-muted" onClick={() => setOpen(false)}>
                ✕
              </button>
            </div>
            {state === 'sent' ? (
              <div className="mt-3 flex flex-col gap-3">
                <p>Thank you! Your report is received and we’ll look into it.</p>
                <button
                  className="self-start rounded-full bg-accent px-5 py-2 text-sm text-surface"
                  onClick={() => setOpen(false)}
                >
                  Close
                </button>
              </div>
            ) : (
              <form className="mt-3 flex flex-col gap-3" onSubmit={submit}>
                <label className="flex flex-col gap-1 text-sm">
                  What’s it about?
                  <select
                    className="rounded-lg border border-line bg-bg px-3 py-2"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  What happened?
                  <textarea
                    required
                    minLength={5}
                    maxLength={2000}
                    className="h-28 rounded-lg border border-line bg-bg px-3 py-2"
                    placeholder="What were you trying to do, and what went wrong?"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
                <p className="text-xs text-muted">
                  We’ll also include your browser, screen size and the page you were on.
                </p>
                {state === 'error' && <p className="text-sm text-rave">{error}</p>}
                <button
                  type="submit"
                  disabled={state === 'sending' || description.trim().length < 5}
                  className="self-start rounded-full bg-accent px-5 py-2 text-sm text-surface disabled:opacity-50"
                >
                  {state === 'sending' ? 'Sending…' : 'Send'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
