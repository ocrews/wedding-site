'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        o: { sitekey: string; callback: (token: string) => void; 'error-callback'?: () => void },
      ) => string;
      remove: (id: string) => void;
    };
  }
}

/** Cloudflare Turnstile, loaded only when the API asks for it (ADR-0016). */
function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('turnstile'));
    document.head.appendChild(s);
  });
}

// Code sign-in. A scanned slip opens /#code=…: the fragment never reaches any server, so we read
// it here, strip it from the address bar, and post it once. After a couple of wrong codes the API
// may ask for a quick human check (Turnstile); the code is sent again with its token.
export function CodeEntry() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);
  const [challenge, setChallenge] = useState<{ siteKey: string; code: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const submit = useCallback(
    async (value: string, turnstile?: string) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/guest/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(turnstile ? { code: value, turnstile } : { code: value }),
        });
        if (res.ok) {
          router.refresh();
          return;
        }
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
          siteKey?: string;
        };
        if (
          (body.error === 'challenge_required' || body.error === 'challenge_failed') &&
          body.siteKey
        ) {
          setChallenge({ siteKey: body.siteKey, code: value });
          setError(body.message ?? null);
          return;
        }
        setError(body.message ?? 'Something went amiss. Do try again in a minute.');
      } catch {
        setError('The wires seem to be down. Check your connection and try again.');
      } finally {
        setBusy(false);
      }
    },
    [router],
  );

  useEffect(() => {
    if (tried.current) return;
    const m = /(?:^#|&)code=([^&]+)/.exec(window.location.hash);
    if (!m) return;
    const fromSlip = decodeURIComponent(m[1]!);
    // Submit after this render (not synchronously inside the effect); once, even in StrictMode.
    const t = setTimeout(() => {
      if (tried.current) return;
      tried.current = true;
      window.history.replaceState(null, '', window.location.pathname);
      void submit(fromSlip);
    }, 0);
    return () => clearTimeout(t);
  }, [submit]);

  // Show the check; when it passes, send the code again with its token.
  useEffect(() => {
    if (!challenge || !box.current) return;
    let id: string | null = null;
    let live = true;
    loadTurnstile().then(
      () => {
        if (!live || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: challenge.siteKey,
          callback: (token) => {
            setChallenge(null);
            void submit(challenge.code, token);
          },
          'error-callback': () => setError('That check didn’t load. Refresh and try again.'),
        });
      },
      () => setError('That check didn’t load. Check your connection and try again.'),
    );
    return () => {
      live = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [challenge, submit]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(code);
  };

  return (
    <form onSubmit={onSubmit} className="flex w-full max-w-sm flex-col items-center gap-4">
      <label htmlFor="code" className="text-muted">
        Kindly enter the code printed on your invitation
      </label>
      <input
        id="code"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        maxLength={24}
        placeholder="WORD-1234"
        className="w-full rounded-[3px] border-2 border-line bg-surface px-6 py-3 text-center font-accent text-xl tracking-widest shadow-[inset_0_2px_6px_rgba(0,0,0,.5)] focus:border-accent focus:outline-none"
      />
      <button
        type="submit"
        disabled={busy || code.trim().length < 6}
        className="rounded-full border-2 border-accent bg-surface px-8 py-3 font-display text-lg transition hover:bg-accent hover:text-surface disabled:opacity-40"
      >
        {busy ? 'Opening…' : 'Step inside'}
      </button>
      {challenge && <div ref={box} className="min-h-16" />}
      <p role="alert" aria-live="polite" className="min-h-6 text-sm text-rave">
        {error}
      </p>
    </form>
  );
}
