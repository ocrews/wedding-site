'use client';

import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { type Field, ITEM_FIELDS, type ItemType, MODULES } from '@wedding/schema/content';

// Admin page editor: one card per page module, in page order. Move modules up/down, rename,
// show/hide them; for item modules add, edit, reorder and delete items. Bulk-import JSON.
// Forms are generated from the shared schemas (MODULES / ITEM_FIELDS in @wedding/schema).

interface Item {
  id: string;
  type: string;
  body: Record<string, unknown>;
  version: number;
}
interface Sec {
  key: string;
  label: string;
  kind: 'items' | 'widget';
  required: boolean;
  status: 'draft' | 'published';
  items: Item[];
}

/** What each live-data module shows, for the admin card. */
const WIDGET_NOTE: Record<string, string> = {
  rsvp: 'The RSVP form. Always shown.',
  songs: 'Shared song requests with upvotes. Approve requests in Site & songs.',
  wall: 'Congrats messages you approved in Game → Messages.',
  game: 'The “Explore the party grounds” card that opens the game.',
};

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
    case 'story':
      return v('heading') || v('body').slice(0, 60);
    case 'milestone':
      return `${v('when')} · ${v('title')}`;
    case 'member':
      return `${v('name')} · ${v('role')}`;
    case 'spot':
      return `${v('label')} (${v('x')}, ${v('y')})`;
    case 'place':
      return `${v('name')} · ${v('category')}`;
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
        The guest page, top to bottom. Everything is shown only to guests who signed in with a code.
        Hidden modules, and modules with nothing in them yet, don’t show up for guests.
      </p>
      {error && (
        <p role="alert" className="rounded-lg border border-rave p-3 text-sm">
          {error}
        </p>
      )}
      <Importer run={run} sections={sections} />
      {sections.map((sec, i) => (
        <SectionCard
          key={sec.key}
          sec={sec}
          run={run}
          first={i === 0}
          last={i === sections.length - 1}
        />
      ))}
    </div>
  );
}

function SectionCard({
  sec,
  run,
  first,
  last,
}: {
  sec: Sec;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  first: boolean;
  last: boolean;
}) {
  const mod = MODULES.find((m) => m.key === sec.key);
  const types = (mod?.types ?? []) as readonly ItemType[];
  const [adding, setAdding] = useState<ItemType | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const shown = sec.status === 'published';

  return (
    <section className={`${card} ${shown ? '' : 'opacity-70'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renaming !== null ? (
          <form
            className="flex flex-1 gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await run(() => api(`/content/sections/${sec.key}`, 'PATCH', { label: renaming }))
              )
                setRenaming(null);
            }}
          >
            <label className="sr-only" htmlFor={`label-${sec.key}`}>
              Label
            </label>
            <input
              id={`label-${sec.key}`}
              className={input}
              maxLength={40}
              value={renaming}
              placeholder={mod?.label}
              onChange={(e) => setRenaming(e.target.value)}
            />
            <button className={quiet} type="submit">
              Save
            </button>
            <button className={quiet} type="button" onClick={() => setRenaming(null)}>
              Cancel
            </button>
          </form>
        ) : (
          <h2 className="font-display text-2xl">
            {sec.label}
            {mod && sec.label !== mod.label && (
              <span className="ml-2 text-xs text-muted">({mod.label})</span>
            )}
          </h2>
        )}
        <span className="flex flex-wrap gap-1">
          <button
            className={quiet}
            disabled={first}
            aria-label={`Move ${sec.label} up the page`}
            onClick={() =>
              run(() => api(`/content/sections/${sec.key}/move`, 'POST', { direction: 'up' }))
            }
          >
            ↑
          </button>
          <button
            className={quiet}
            disabled={last}
            aria-label={`Move ${sec.label} down the page`}
            onClick={() =>
              run(() => api(`/content/sections/${sec.key}/move`, 'POST', { direction: 'down' }))
            }
          >
            ↓
          </button>
          <button className={quiet} onClick={() => setRenaming(sec.label)}>
            Rename
          </button>
          {sec.required ? (
            <span className="px-2 py-1 text-xs text-muted">Always shown</span>
          ) : (
            <button
              className={quiet}
              onClick={() =>
                run(() =>
                  api(`/content/sections/${sec.key}`, 'PATCH', {
                    status: shown ? 'draft' : 'published',
                  }),
                )
              }
            >
              {shown ? 'Shown to guests · hide' : 'Hidden · show to guests'}
            </button>
          )}
        </span>
      </div>

      {sec.kind === 'widget' ? (
        <p className="mt-2 text-sm text-muted">{WIDGET_NOTE[sec.key] ?? 'Live data.'}</p>
      ) : (
        <ItemsList
          sec={sec}
          run={run}
          types={types}
          {...{ adding, setAdding, editing, setEditing }}
        />
      )}
    </section>
  );
}

function ItemsList({
  sec,
  run,
  types,
  adding,
  setAdding,
  editing,
  setEditing,
}: {
  sec: Sec;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  types: readonly ItemType[];
  adding: ItemType | null;
  setAdding: (t: ItemType | null) => void;
  editing: string | null;
  setEditing: (id: string | null) => void;
}) {
  return (
    <>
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
    </>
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

/** Every item section as import-ready JSON (same format the importer takes). */
function exportJson(sections: Sec[]) {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (const sec of sections) {
    if (sec.kind !== 'items' || sec.items.length === 0) continue;
    out[sec.key] = sec.items.map((i) => ({ type: i.type, ...i.body }));
  }
  return JSON.stringify({ sections: out }, null, 2);
}

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `content-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Importer({
  run,
  sections,
}: {
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  sections: Sec[] | null;
}) {
  const [json, setJson] = useState('');
  const [replace, setReplace] = useState(true);
  const [done, setDone] = useState<string | null>(null);
  return (
    <details className={card}>
      <summary className="cursor-pointer font-display text-lg">
        Export / import content (JSON)
      </summary>
      <div className="mt-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={btn}
            disabled={!sections}
            onClick={() => sections && download(exportJson(sections))}
          >
            Download current content
          </button>
          <span className="text-xs text-muted">
            Item sections only, in the import format below. Keep the file private: it holds your
            real details.
          </span>
        </div>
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
