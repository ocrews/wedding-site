'use client';

import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { CopyButton } from './copy-button';

// Admin guest list: import, add/edit households, codes, slips. Talks to /api/admin/* (same
// origin, session cookie). Codes are only fetched on an explicit "Show code".

interface Guest {
  id: string;
  firstName: string;
  kind: 'invited' | 'extra';
  version: number;
  attending: boolean | null;
}
interface Household {
  isTest?: boolean;
  /** Skips "Our story" and opens at the plain RSVP form (ADR-0015). */
  simpleMode?: boolean;
  storyWatchedAt?: string | null;
  id: string;
  number: number;
  label: string;
  maxExtraGuests: number;
  notes: string | null;
  version: number;
  hasCode: boolean;
  codeStatus: 'active' | 'revoked';
  slipPrintedAt: string | null;
  mailedAt: string | null;
  guests: Guest[];
}
interface ListResponse {
  households: Household[];
  totals: {
    households: number;
    invited: number;
    maxPeople: number;
    attending: number;
    declined: number;
    withoutCode: number;
  };
}
interface ImportResult {
  dryRun: boolean;
  create: { line: number; label: string; guests: string[]; maxExtraGuests: number }[];
  skipped: { line: number; label: string }[];
  errors: { line: number; message: string }[];
  totals: { households: number; invited: number; extraAllowed: number };
}

async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.body !== undefined ? { 'content-type': 'application/json' } : {},
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok && !(res.status === 422 && 'create' in body)) {
    throw new Error(body.message ?? body.error ?? `HTTP ${res.status}`);
  }
  return body;
}

const btn =
  'rounded-full border border-accent px-4 py-2 text-sm transition hover:bg-accent hover:text-surface disabled:opacity-40';
const quiet = 'rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-text';
const input = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm';
const card = 'rounded-2xl border border-line bg-surface p-4';

export function GuestAdmin() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  // Bumping `tick` refetches the list (after any change).
  const [tick, setTick] = useState(0);
  const load = useCallback(async () => setTick((t) => t + 1), []);
  useEffect(() => {
    let alive = true;
    api<ListResponse>('/households').then(
      (d) => {
        if (alive) {
          setData(d);
          setError(null);
        }
      },
      (e: unknown) => alive && setError((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (e) {
        setError((e as Error).message);
      }
      await load();
    },
    [load],
  );

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!data) return [];
    if (!q) return data.households;
    return data.households.filter(
      (h) =>
        h.label.toLowerCase().includes(q) ||
        String(h.number) === q ||
        h.guests.some((g) => g.firstName.toLowerCase().includes(q)),
    );
  }, [data, filter]);

  if (!data) return <p className="text-muted">{error ?? 'Loading…'}</p>;
  const t = data.totals;

  return (
    <div className="flex w-full flex-col gap-6 text-left">
      {error && (
        <p role="alert" className="rounded-lg border border-rave p-3 text-sm">
          {error}{' '}
          <button className="underline" onClick={() => setError(null)}>
            dismiss
          </button>
        </p>
      )}

      <section className={`${card} grid grid-cols-3 gap-3 text-center sm:grid-cols-6`}>
        {[
          ['Envelopes', t.households],
          ['Named', t.invited],
          ['Max people', t.maxPeople],
          ['Yes', t.attending],
          ['No', t.declined],
          ['No code', t.withoutCode],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="font-display text-2xl">{v}</div>
            <div className="text-xs text-muted">{k}</div>
          </div>
        ))}
      </section>

      <section className="flex flex-wrap gap-2">
        <a className={btn} href="/api/admin/slips.pdf">
          Download all slips (PDF)
        </a>
        {t.withoutCode > 0 && (
          <button
            className={btn}
            onClick={() => run(() => api('/codes/issue-missing', { method: 'POST', body: {} }))}
          >
            Give {t.withoutCode} household(s) a code
          </button>
        )}
        <TestHousehold run={run} />
      </section>

      <Importer onDone={load} />
      <AddHousehold onAdd={(body) => run(() => api('/households', { method: 'POST', body }))} />

      <input
        className={input}
        placeholder="Search name or #"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <ul className="flex flex-col gap-3">
        {shown.map((h) => (
          <HouseholdCard key={h.id} h={h} run={run} />
        ))}
      </ul>
    </div>
  );
}

function Importer({ onDone }: { onDone: () => Promise<void> }) {
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const send = async (dryRun: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<ImportResult>('/import', { method: 'POST', body: { csv, dryRun } });
      setResult(r);
      if (!dryRun && !r.errors.length) {
        setCsv('');
        await onDone();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className={card}>
      <summary className="cursor-pointer font-display text-lg">Import guest list (CSV)</summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-xs text-muted">
          Columns: household, guests (separated by ;), extra_guests, notes. Households already here
          are skipped, and existing codes never change.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          className="text-sm"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) {
              setCsv(await f.text());
              setResult(null);
            }
          }}
        />
        <textarea
          className={`${input} h-28 font-mono text-xs`}
          placeholder="…or paste the CSV here"
          value={csv}
          onChange={(e) => {
            setCsv(e.target.value);
            setResult(null);
          }}
        />
        <div className="flex gap-2">
          <button className={btn} disabled={!csv || busy} onClick={() => send(true)}>
            Preview
          </button>
          {result?.dryRun && !result.errors.length && result.totals.households > 0 && (
            <button className={btn} disabled={busy} onClick={() => send(false)}>
              Import {result.totals.households} household(s)
            </button>
          )}
        </div>
        {err && <p className="text-sm text-rave">{err}</p>}
        {result && (
          <div className="text-sm">
            <p>
              {result.dryRun ? 'Will add' : 'Added'} {result.totals.households} household(s),{' '}
              {result.totals.invited} named guest(s), {result.totals.extraAllowed} extra spot(s).
              Skipped {result.skipped.length} already here.
            </p>
            {result.errors.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-rave">
                {result.errors.map((e) => (
                  <li key={e.line}>
                    Line {e.line}: {e.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

function AddHousehold({ onAdd }: { onAdd: (b: unknown) => Promise<void> }) {
  const [label, setLabel] = useState('');
  const [names, setNames] = useState('');
  const [extra, setExtra] = useState(0);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const guests = names
      .split(/[;,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    await onAdd({ label, guests, maxExtraGuests: extra });
    setLabel('');
    setNames('');
    setExtra(0);
  };
  return (
    <details className={card}>
      <summary className="cursor-pointer font-display text-lg">Add a household</summary>
      <form className="mt-3 flex flex-col gap-3" onSubmit={submit}>
        <input
          className={input}
          required
          placeholder="Household name (e.g. Sam & Alex)"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <input
          className={input}
          placeholder="Named guests, separated by commas"
          value={names}
          onChange={(e) => setNames(e.target.value)}
        />
        <label className="flex items-center gap-2 text-sm">
          Extra guests they can add
          <input
            className={`${input} w-20`}
            type="number"
            min={0}
            max={10}
            value={extra}
            onChange={(e) => setExtra(Number(e.target.value))}
          />
        </label>
        <button className={btn} type="submit">
          Add and create code
        </button>
      </form>
    </details>
  );
}

function HouseholdCard({
  h,
  run,
}: {
  h: Household;
  run: (fn: () => Promise<unknown>) => Promise<void>;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [newGuest, setNewGuest] = useState('');
  const invited = h.guests.filter((g) => g.kind === 'invited').length;
  const extrasUsed = h.guests.length - invited;
  const status = (g: Guest) => (g.attending === true ? '✓ ' : g.attending === false ? '✗ ' : '');
  const patch = (body: Record<string, unknown>) =>
    run(() =>
      api(`/households/${h.id}`, { method: 'PATCH', body: { version: h.version, ...body } }),
    );

  return (
    <li className={card}>
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <span className="mr-2 font-mono text-xs text-muted">#{h.number}</span>
          <span className="font-display text-lg">{h.label}</span>
          <span className="ml-2 text-sm text-muted">up to {invited + h.maxExtraGuests}</span>
        </div>
        <div className="flex gap-1 text-xs">
          {h.isTest && (
            <span className="rounded bg-rave/20 px-1 font-semibold text-rave">TEST</span>
          )}
          {h.simpleMode && (
            <span className="rounded bg-moss/20 px-1 font-semibold text-moss">SIMPLE</span>
          )}
          {h.storyWatchedAt && <span className="text-muted">watched story</span>}
          {!h.hasCode && <span className="text-rave">no code</span>}
          {h.codeStatus === 'revoked' && <span className="text-rave">revoked</span>}
          {h.slipPrintedAt && <span className="text-muted">printed</span>}
          {h.mailedAt && <span className="text-accent">mailed</span>}
        </div>
      </div>
      {h.guests.length > 0 && (
        <p className="mt-1 text-sm text-muted">
          {h.guests
            .map((g) => `${status(g)} ${g.firstName}${g.kind === 'extra' ? ' (extra)' : ''}`)
            .join('  ·  ')}
        </p>
      )}
      <p className="mt-1 text-xs text-muted">
        {invited} named · {extrasUsed} of {h.maxExtraGuests} extra spot(s) used
      </p>
      {h.notes && <p className="mt-1 text-xs text-muted">{h.notes}</p>}

      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-muted">Manage</summary>
        {localError && (
          <p role="alert" className="mt-2 text-xs text-rave">
            {localError}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {h.hasCode ? (
            <button
              className={quiet}
              onClick={async () => {
                setLocalError(null);
                try {
                  setCode((await api<{ code: string }>(`/households/${h.id}/code`)).code);
                } catch (e) {
                  setLocalError((e as Error).message);
                }
              }}
            >
              {code ? `Code: ${code}` : 'Show code'}
            </button>
          ) : null}
          {code && <CopyButton text={code} className={quiet} label="Copy code" />}
          {h.hasCode ? null : (
            <button
              className={quiet}
              onClick={() =>
                run(async () =>
                  setCode(
                    (
                      await api<{ code: string }>(`/households/${h.id}/code`, {
                        method: 'POST',
                        body: { action: 'reissue' },
                      })
                    ).code,
                  ),
                )
              }
            >
              {code ? `Code: ${code}` : 'Create code'}
            </button>
          )}
          <a className={quiet} href={`/api/admin/slips.pdf?ids=${h.id}`}>
            Print this slip
          </a>
          <button className={quiet} onClick={() => patch({ mailed: !h.mailedAt })}>
            {h.mailedAt ? 'Unmark mailed' : 'Mark mailed'}
          </button>
          <label
            className="flex items-center gap-1 text-xs text-muted"
            title="No story video; the site opens at the plain RSVP form"
          >
            <input
              type="checkbox"
              checked={!!h.simpleMode}
              onChange={(e) => patch({ simpleMode: e.target.checked })}
            />
            Simple mode
          </label>
          <label className="flex items-center gap-1 text-xs text-muted">
            Extra spots
            <select
              className="rounded border border-line bg-surface px-1"
              value={h.maxExtraGuests}
              onChange={(e) => patch({ maxExtraGuests: Number(e.target.value) })}
            >
              {Array.from({ length: 11 }, (_, i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
          <button
            className={quiet}
            onClick={() => {
              if (
                window.confirm(`New code for ${h.label}? Their printed slip will stop working.`)
              ) {
                void run(async () => {
                  setCode(
                    (
                      await api<{ code: string }>(`/households/${h.id}/code`, {
                        method: 'POST',
                        body: { action: 'reissue' },
                      })
                    ).code,
                  );
                });
              }
            }}
          >
            New code
          </button>
          <button
            className={quiet}
            onClick={() => {
              if (window.confirm(`Turn off ${h.label}'s code?`)) {
                void run(() =>
                  api(`/households/${h.id}/code`, { method: 'POST', body: { action: 'revoke' } }),
                );
              }
            }}
          >
            Turn off code
          </button>
          <button
            className={quiet}
            onClick={() => {
              if (window.confirm(`Delete ${h.label} and their RSVPs? This can't be undone.`)) {
                void run(() => api(`/households/${h.id}`, { method: 'DELETE' }));
              }
            }}
          >
            Delete
          </button>
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newGuest.trim()) return;
            void run(() =>
              api(`/households/${h.id}/guests`, { method: 'POST', body: { firstName: newGuest } }),
            ).then(() => setNewGuest(''));
          }}
        >
          <input
            className={input}
            placeholder="Add a named guest"
            value={newGuest}
            onChange={(e) => setNewGuest(e.target.value)}
          />
          <button className={quiet} type="submit">
            Add
          </button>
        </form>
        {h.guests.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {h.guests.map((g) => (
              <li key={g.id}>
                <button
                  className={quiet}
                  onClick={() => {
                    const n = window.prompt('Rename guest (empty to remove)', g.firstName);
                    if (n === null) return;
                    void run(() =>
                      n.trim()
                        ? api(`/guests/${g.id}`, {
                            method: 'PATCH',
                            body: { version: g.version, firstName: n.trim() },
                          })
                        : api(`/guests/${g.id}`, { method: 'DELETE' }),
                    );
                  }}
                >
                  ✎ {g.firstName}
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

/**
 * Creates (or reuses) the admin's test household and shows its code, so you can sign in as a
 * guest in another tab. It isn't counted in totals and is never printed on slips.
 */
function TestHousehold({ run }: { run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [code, setCode] = useState<string | null>(null);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        className={btn}
        onClick={() =>
          run(async () =>
            setCode(
              (await api<{ code: string }>('/test-household', { method: 'POST', body: {} })).code,
            ),
          )
        }
      >
        Test as a guest
      </button>
      {code && (
        <span className="text-sm">
          Code: <span className="font-mono text-accent">{code}</span>{' '}
          <CopyButton text={code} className="rounded-full border border-line px-2 py-0.5 text-xs" />{' '}
          <span className="text-muted">
            · open the home page in another tab and enter it (not counted, never printed)
          </span>
        </span>
      )}
    </span>
  );
}
