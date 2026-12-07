'use client';

import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { type Field, ITEM_FIELDS, type ItemType, SECTIONS } from '@wedding/schema/content';

// Admin content editor: one card per guest-page section; add, edit, reorder, delete items,
// publish/hide a section, and bulk-import JSON. Forms are generated from the shared schemas.

interface Item {
  id: string;
  type: string;
  body: Record<string, unknown>;
  version: number;
}
interface Sec {
  key: string;
  label: string;
  status: 'draft' | 'published';
  items: Item[];
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (res.status === 204) return undefined as T;
  const out = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) throw new Error(out.message ?? out.error ?? `HTTP ${res.status}`);
  return out;
}

const btn =
  'rounded-full border border-accent px-4 py-2 text-sm transition hover:bg-accent hover:text-surface disabled:opacity-40';
const quiet =
  'rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-text disabled:opacity-30';
const input = 'w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm';
const card = 'rounded-2xl border border-line bg-surface p-4';

function summary(type: string, b: Record<string, unknown>) {
  const v = (k: string) =>
    typeof b[k] === 'string' || typeof b[k] === 'number' ? String(b[k]) : '';
  switch (type) {
    case 'event':
      return `${v('time')} · ${v('title')}`;
    case 'airport':
      return `${v('code')} · ${v('name')}`;
    case 'hotel':
      return `${v('name')} (${b.area === 'airport' ? 'airport' : 'venue'})`;
    case 'faq':
      return v('question');
    case 'registry':
      return v('label');
    default:
      return v('title') || v('name');
  }
}

export function ContentAdmin() {
  const [sections, setSections] = useState<Sec[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    api<{ sections: Sec[] }>('/content').then(
      (d) => alive && setSections(d.sections),
      (e: unknown) => alive && setError((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        setError(null);
        await fn();
        reload();
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    },
    [reload],
  );

  if (!sections) return <p className="text-muted">{error ?? 'Loading…'}</p>;

  return (
    <div className="flex w-full flex-col gap-6 text-left">
      <p className="text-sm text-muted">
        Everything here is shown only to guests who signed in with a code. Hidden sections and empty
        sections don’t show up for guests.
      </p>
      {error && (
        <p role="alert" className="rounded-lg border border-rave p-3 text-sm">
          {error}
        </p>
      )}
      <Importer run={run} />
      {sections.map((sec) => (
        <SectionCard key={sec.key} sec={sec} run={run} />
      ))}
    </div>
  );
}

function SectionCard({
  sec,
  run,
}: {
  sec: Sec;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
}) {
  const types = (SECTIONS.find((s) => s.key === sec.key)?.types ?? []) as readonly ItemType[];
  const [adding, setAdding] = useState<ItemType | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-2xl">{sec.label}</h2>
        <button
          className={quiet}
          onClick={() =>
            run(() =>
              api(`/content/sections/${sec.key}`, 'PATCH', {
                status: sec.status === 'published' ? 'draft' : 'published',
              }),
            )
          }
        >
          {sec.status === 'published' ? 'Shown to guests · hide' : 'Hidden · show to guests'}
        </button>
      </div>

      <ul className="mt-3 flex flex-col gap-2">
        {sec.items.length === 0 && <li className="text-sm text-muted">Nothing here yet.</li>}
        {sec.items.map((it, i) => (
          <li key={it.id} className="rounded-xl border border-line p-3">
            {editing === it.id ? (
              <ItemForm
                type={it.type as ItemType}
                initial={it.body}
                onCancel={() => setEditing(null)}
                onSave={async (body) => {
                  if (
                    await run(() =>
                      api(`/content/items/${it.id}`, 'PATCH', { version: it.version, body }),
                    )
                  )
                    setEditing(null);
                }}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">
                  <span className="mr-2 text-xs text-muted">
                    {ITEM_FIELDS[it.type as ItemType]?.label}
                  </span>
                  {summary(it.type, it.body)}
                </span>
                <span className="flex gap-1">
                  <button
                    className={quiet}
                    disabled={i === 0}
                    onClick={() =>
                      run(() => api(`/content/items/${it.id}/move`, 'POST', { direction: 'up' }))
                    }
                    aria-label="Move up"
                  >
                    ↑
                  </button>
                  <button
                    className={quiet}
                    disabled={i === sec.items.length - 1}
                    onClick={() =>
                      run(() => api(`/content/items/${it.id}/move`, 'POST', { direction: 'down' }))
                    }
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                  <button className={quiet} onClick={() => setEditing(it.id)}>
                    Edit
                  </button>
                  <button
                    className={quiet}
                    onClick={() => {
                      if (window.confirm(`Delete "${summary(it.type, it.body)}"?`)) {
                        void run(() => api(`/content/items/${it.id}`, 'DELETE'));
                      }
                    }}
                  >
                    Delete
                  </button>
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>

      {adding ? (
        <div className="mt-3 rounded-xl border border-accent p-3">
          <ItemForm
            type={adding}
            initial={{}}
            onCancel={() => setAdding(null)}
            onSave={async (body) => {
              if (
                await run(() =>
                  api('/content/items', 'POST', { sectionKey: sec.key, type: adding, body }),
                )
              )
                setAdding(null);
            }}
          />
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {types.map((t) => (
            <button key={t} className={quiet} onClick={() => setAdding(t)}>
              + {ITEM_FIELDS[t].label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function ItemForm({
  type,
  initial,
  onSave,
  onCancel,
}: {
  type: ItemType;
  initial: Record<string, unknown>;
  onSave: (body: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
}) {
  const { fields, label } = ITEM_FIELDS[type];
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const v: Record<string, unknown> = {};
    for (const f of fields)
      v[f.name] =
        initial[f.name] ??
        (f.kind === 'checkbox' ? false : f.kind === 'select' ? f.options?.[0]?.value : '');
    return v;
  });
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = {};
    for (const f of fields) {
      const v = values[f.name];
      if (f.kind === 'number') body[f.name] = v === '' ? undefined : Number(v);
      else if (f.kind === 'checkbox') body[f.name] = v === true;
      else body[f.name] = typeof v === 'string' ? v : v;
    }
    await onSave(body);
    setBusy(false);
  };

  const set = (f: Field, v: unknown) => setValues((x) => ({ ...x, [f.name]: v }));

  return (
    <form className="flex flex-col gap-2" onSubmit={submit}>
      <div className="text-xs uppercase tracking-widest text-accent">{label}</div>
      {fields.map((f) => (
        <label key={f.name} className="flex flex-col gap-1 text-xs text-muted">
          <span>
            {f.label}
            {f.required ? ' *' : ''}
            {f.hint ? <span className="ml-1 opacity-70">({f.hint})</span> : null}
          </span>
          {f.kind === 'textarea' ? (
            <textarea
              className={`${input} h-24`}
              value={String(values[f.name] ?? '')}
              onChange={(e) => set(f, e.target.value)}
            />
          ) : f.kind === 'checkbox' ? (
            <input
              type="checkbox"
              className="h-5 w-5 self-start"
              checked={values[f.name] === true}
              onChange={(e) => set(f, e.target.checked)}
            />
          ) : f.kind === 'select' ? (
            <select
              className={input}
              value={String(values[f.name] ?? '')}
              onChange={(e) => set(f, e.target.value)}
            >
              {f.options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              className={input}
              type={
                f.kind === 'url'
                  ? 'url'
                  : f.kind === 'number'
                    ? 'number'
                    : f.kind === 'date'
                      ? 'date'
                      : 'text'
              }
              value={String(values[f.name] ?? '')}
              onChange={(e) => set(f, e.target.value)}
            />
          )}
        </label>
      ))}
      <div className="mt-1 flex gap-2">
        <button className={btn} type="submit" disabled={busy}>
          Save
        </button>
        <button className={quiet} type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Importer({ run }: { run: (fn: () => Promise<unknown>) => Promise<boolean> }) {
  const [json, setJson] = useState('');
  const [replace, setReplace] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  return (
    <details className={card}>
      <summary className="cursor-pointer font-display text-lg">Import content (JSON)</summary>
      <div className="mt-3 flex flex-col gap-2">
        <p className="text-xs text-muted">
          {
            'Format: { "sections": { "stay": [ { "type": "hotel", … } ] } }. Everything is checked first; nothing is saved if any item is invalid.'
          }
        </p>
        <textarea
          className={`${input} h-32 font-mono text-xs`}
          value={json}
          onChange={(e) => setJson(e.target.value)}
          placeholder="Paste JSON here"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          Replace what’s already in those sections
        </label>
        <button
          className={`${btn} self-start`}
          disabled={!json}
          onClick={async () => {
            let msg = '';
            const ok = await run(async () => {
              const r = await api<{ imported: number; sections: string[] }>(
                '/content/import',
                'POST',
                { json, replace },
              );
              msg = `Imported ${r.imported} item(s) into ${r.sections.join(', ')}.`;
            });
            if (ok) {
              setDone(msg);
              setJson('');
            }
          }}
        >
          Import
        </button>
        {done && <p className="text-sm text-moss">{done}</p>}
      </div>
    </details>
  );
}
