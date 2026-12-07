'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';

// Code sign-in. A scanned slip opens /#code=…: the fragment never reaches any server, so we read
// it here, strip it from the address bar, and post it once.
export function CodeEntry() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);

  const submit = useCallback(
    async (value: string) => {
      setBusy(true);
      setError(null);
      try {
        const res = await fetch('/api/guest/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: value }),
        });
        if (res.ok) {
          router.refresh();
          return;
        }
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setError(body.message ?? 'Something went wrong. Try again in a minute.');
      } catch {
        setError('Can’t reach the site right now. Check your connection and try again.');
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

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(code);
  };

  return (
    <form onSubmit={onSubmit} className="flex w-full max-w-sm flex-col items-center gap-4">
      <label htmlFor="code" className="text-muted">
        Enter the code from your invitation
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
        className="w-full rounded-full border-2 border-line bg-surface px-6 py-3 text-center font-mono text-xl tracking-widest focus:border-accent focus:outline-none"
      />
      <button
        type="submit"
        disabled={busy || code.trim().length < 6}
        className="rounded-full border-2 border-accent bg-surface px-8 py-3 font-display text-lg transition hover:bg-accent hover:text-surface disabled:opacity-40"
      >
        {busy ? 'Opening…' : 'Come in'}
      </button>
      <p role="alert" aria-live="polite" className="min-h-6 text-sm text-rave">
        {error}
      </p>
    </form>
  );
}
