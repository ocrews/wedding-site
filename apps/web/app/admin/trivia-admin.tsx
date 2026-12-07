'use client';

import { useCallback, useEffect, useState } from 'react';
import { GAME_IDS, GAMES } from '@wedding/schema/game';

// Admin → Game → Couple trivia (guests answer it in the game) and scoreboard resets.

interface Q {
  id: string;
  prompt: string;
  choices: string[];
  answer: number;
  sort: number;
  enabled: boolean;
}

const field = 'w-full rounded-lg border border-line bg-bg px-2 py-1 text-sm';
const btn = 'rounded-full border border-line px-3 py-1 text-xs';
const solid = 'rounded-full bg-accent px-3 py-1 text-xs text-surface disabled:opacity-50';

async function call(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`/api/admin/game${path}`, {
    method,
    cache: 'no-store',
    ...(body
      ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.message ?? `HTTP ${res.status}`);
  return out;
}

export function TriviaAdmin() {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Q | null>(null);

  useEffect(() => {
    call('/trivia').then(
      (d: { questions: Q[] }) => setQs(d.questions),
      (e: Error) => setError(e.message),
    );
  }, []);

  const save = useCallback(async (q: Q) => {
    setError(null);
    const body = {
      prompt: q.prompt,
      choices: q.choices.map((c) => c.trim()).filter(Boolean),
      answer: q.answer,
      enabled: q.enabled,
    };
    try {
      const d = q.id
        ? await call(`/trivia/${q.id}`, 'PUT', { ...body, sort: q.sort })
        : await call('/trivia', 'POST', body);
      setQs(d.questions);
      setDraft(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const remove = async (id: string) => {
    if (!confirm('Delete this question?')) return;
    try {
      setQs((await call(`/trivia/${id}`, 'DELETE')).questions);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-2xl">Couple trivia</h2>
      <p className="text-sm text-muted">
        The Quizmaster by the arch asks these. Guests never see the answers until they finish, and
        only their first try counts for the scoreboard.
      </p>
      {error && <p className="mt-2 text-sm text-rave">{error}</p>}
      {!qs && !error && <p className="mt-2 text-sm text-muted">Loading…</p>}
      <ol className="mt-3 flex flex-col gap-2">
        {qs?.map((q, i) =>
          draft?.id === q.id ? (
            <li key={q.id}>
              <Editor q={draft} setQ={setDraft} onSave={save} onCancel={() => setDraft(null)} />
            </li>
          ) : (
            <li
              key={q.id}
              className={`rounded-xl border border-line p-3 ${q.enabled ? '' : 'opacity-60'}`}
            >
              <div className="text-sm">
                {i + 1}. {q.prompt}{' '}
                {!q.enabled && <span className="text-xs text-muted">(hidden)</span>}
              </div>
              <div className="mt-1 text-xs text-muted">
                {q.choices.map((c, ci) => (
                  <span key={ci} className={ci === q.answer ? 'font-semibold text-accent' : ''}>
                    {ci ? ' · ' : ''}
                    {c}
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <button className={btn} onClick={() => setDraft(q)}>
                  Edit
                </button>
                <button className={btn} onClick={() => remove(q.id)}>
                  Delete
                </button>
              </div>
            </li>
          ),
        )}
      </ol>
      {draft && !draft.id ? (
        <div className="mt-3">
          <Editor q={draft} setQ={setDraft} onSave={save} onCancel={() => setDraft(null)} />
        </div>
      ) : (
        <button
          className={`${solid} mt-3`}
          onClick={() =>
            setDraft({
              id: '',
              prompt: '',
              choices: ['', '', ''],
              answer: 0,
              sort: qs?.length ?? 0,
              enabled: true,
            })
          }
        >
          + Add a question
        </button>
      )}
    </section>
  );
}

function Editor({
  q,
  setQ,
  onSave,
  onCancel,
}: {
  q: Q;
  setQ: (q: Q) => void;
  onSave: (q: Q) => void;
  onCancel: () => void;
}) {
  const choices = [...q.choices, '', '', '', ''].slice(0, 4);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-accent p-3">
      <input
        className={field}
        placeholder="Question (e.g. Where was our first date?)"
        maxLength={200}
        value={q.prompt}
        onChange={(e) => setQ({ ...q, prompt: e.target.value })}
      />
      {choices.map((c, i) => (
        <label key={i} className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name="answer"
            aria-label={`Choice ${i + 1} is the right answer`}
            checked={q.answer === i}
            onChange={() => setQ({ ...q, choices, answer: i })}
          />
          <input
            className={field}
            placeholder={i < 2 ? `Choice ${i + 1}` : `Choice ${i + 1} (optional)`}
            maxLength={80}
            value={c}
            onChange={(e) =>
              setQ({ ...q, choices: choices.map((x, j) => (j === i ? e.target.value : x)) })
            }
          />
        </label>
      ))}
      <label className="flex items-center gap-2 text-xs text-muted">
        <input
          type="checkbox"
          checked={q.enabled}
          onChange={(e) => setQ({ ...q, enabled: e.target.checked })}
        />
        Show this question to guests
      </label>
      <p className="text-xs text-muted">Pick the right answer with the circle next to it.</p>
      <div className="flex gap-2">
        <button className={solid} onClick={() => onSave({ ...q, choices })}>
          Save
        </button>
        <button className={btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function ScoresAdmin() {
  const [msg, setMsg] = useState<string | null>(null);
  const reset = async (game: string) => {
    if (!confirm(`Clear every ${GAMES[game as keyof typeof GAMES].name} score? Unlocks are kept.`))
      return;
    try {
      await call('/scores/reset', 'POST', { game });
      setMsg(`${GAMES[game as keyof typeof GAMES].name} scores cleared.`);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-2xl">Scoreboard</h2>
      <p className="text-sm text-muted">
        Clear a game’s scores (e.g. after testing). Test-household scores never show anyway.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {GAME_IDS.map((g) => (
          <button key={g} className={btn} onClick={() => reset(g)}>
            Reset {GAMES[g].name}
          </button>
        ))}
      </div>
      {msg && <p className="mt-2 text-xs text-muted">{msg}</p>}
    </section>
  );
}
