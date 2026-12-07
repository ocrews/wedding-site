'use client';

import { useEffect, useState } from 'react';
import { Modal, unlockText } from './modal';
import type { ScoreResult } from './scoreboard';

// trivia

interface Q {
  id: string;
  prompt: string;
  choices: string[];
}

export function Trivia({
  guestId,
  onClose,
  onResult,
}: {
  guestId: string | null;
  onClose: () => void;
  onResult: (r: ScoreResult) => void;
}) {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<
    (ScoreResult & { correct: number; total: number; answers: Record<string, number> }) | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(guestId ? '/api/guest/play/trivia' : '/api/admin/game/trivia', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { questions: (Q & { enabled?: boolean })[] }) =>
        setQs(d.questions.filter((q) => q.enabled !== false)),
      )
      .catch(() => setError('Couldn’t load the quiz. Try again soon.'));
  }, [guestId]);

  const submit = async (all: Record<string, number>) => {
    if (!guestId) return setResult(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/guest/play/${guestId}/trivia`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          answers: Object.entries(all).map(([id, choice]) => ({ id, choice })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? 'That didn’t save.');
      setResult(body);
      onResult(body);
    } catch (e) {
      setError((e as Error).message || 'That didn’t save.');
    } finally {
      setBusy(false);
    }
  };

  const q = qs?.[i];
  return (
    <Modal title="Couple trivia" onClose={onClose}>
      {error && <p className="text-sm text-rave">{error}</p>}
      {!qs && !error && <p className="text-sm text-muted">Shuffling the cards…</p>}
      {qs && qs.length === 0 && (
        <p className="text-sm text-muted">The couple is still writing questions. Come back soon!</p>
      )}
      {qs && q && !result && i < qs.length && (
        <div>
          <p className="text-xs text-muted">
            Question {i + 1} of {qs.length}
            {i === 0 && guestId ? ' · only your first try counts for the scoreboard' : ''}
          </p>
          <p className="mt-1 font-display text-xl">{q.prompt}</p>
          <div className="mt-3 flex flex-col gap-2">
            {q.choices.map((c, ci) => (
              <button
                key={ci}
                disabled={busy}
                className="rounded-xl border border-line px-3 py-2 text-left hover:border-accent"
                onClick={() => {
                  const next = { ...answers, [q.id]: ci };
                  setAnswers(next);
                  if (i + 1 < qs.length) setI(i + 1);
                  else {
                    setI(i + 1);
                    void submit(next);
                  }
                }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      {qs && !guestId && i >= qs.length && (
        <p className="text-sm text-muted">Preview done. (You know the answers 😉)</p>
      )}
      {result && qs && (
        <div>
          <p className="font-display text-3xl">
            {result.correct} / {result.total}
          </p>
          <p className="text-sm text-muted">Your scoreboard score: {result.best}</p>
          {result.unlocked && (
            <p className="mt-1 text-sm text-accent">{unlockText(result.unlocked)}</p>
          )}
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {qs.map((x) => {
              const right = result.answers[x.id];
              const mine = answers[x.id];
              return (
                <li key={x.id}>
                  <span>{mine === right ? '✓' : '✗'}</span> {x.prompt}
                  <div className="text-xs text-muted">
                    Answer: {right != null ? x.choices[right] : '—'}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Modal>
  );
}
