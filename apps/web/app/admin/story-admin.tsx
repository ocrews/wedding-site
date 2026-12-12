'use client';

import {
  STORY_SCENE_IDS,
  STORY_SCENES,
  STORY_SECONDS,
  MAX_VIDEO_BYTES,
  type Story,
  type StoryScene,
} from '@wedding/schema/story';
import { useCallback, useEffect, useState } from 'react';
import { StoryPlayer } from '../_guest/story/player';

// Admin → Story (ADR-0015): the pages the old man reads (an 8-bit scene or a clip each), the
// closing card, and the whole-story video option. Videos go up in pieces (Cloudflare caps one
// request at 100 MB). Real names live only in the database, never in the repo.

interface AdminPage {
  id: string;
  scene: StoryScene | null;
  video: boolean;
  videoBytes: number | null;
  caption: string;
  seconds: number;
  version: number;
}
interface Settings {
  mode: 'pages' | 'video';
  heading: string;
  names: string;
  line: string;
  introLine: string;
  transcript: string;
  hasVideo: boolean;
  videoBytes?: number;
  hasFilm: boolean;
  filmBytes?: number;
}
interface AdminStory {
  settings: Settings;
  version: number;
  pages: AdminPage[];
  watched: number;
  households: number;
}

const quiet =
  'rounded-full border border-line px-3 py-1 text-xs text-muted hover:text-text disabled:opacity-30';
const field = 'w-full rounded border border-line bg-surface px-2 py-1.5 text-sm';
const card = 'rounded-card border border-line bg-surface p-4';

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

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/** Upload an MP4 in pieces; `onProgress` gets 0…1. */
async function uploadVideo(target: string, file: File, onProgress: (f: number) => void) {
  if (file.size > MAX_VIDEO_BYTES) throw new Error(`That video is over ${mb(MAX_VIDEO_BYTES)}.`);
  const { uploadId, chunkBytes, parts } = await api<{
    uploadId: string;
    chunkBytes: number;
    parts: number;
  }>('/story/uploads', 'POST', { target, bytes: file.size });
  for (let n = 0; n < parts; n++) {
    const piece = file.slice(n * chunkBytes, Math.min(file.size, (n + 1) * chunkBytes));
    const res = await fetch(`/api/admin/story/uploads/${uploadId}/${n}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: piece,
    });
    if (!res.ok) {
      const out = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      throw new Error(out.message ?? out.error ?? `Upload failed (HTTP ${res.status})`);
    }
    onProgress((n + 1) / parts);
  }
  await api(`/story/uploads/${uploadId}/complete`, 'POST', {});
}

function VideoPicker({
  label,
  target,
  onDone,
  onError,
}: {
  label: string;
  target: string;
  onDone: () => void;
  onError: (m: string) => void;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  return (
    <label className={`${quiet} cursor-pointer`}>
      {progress === null ? label : `Uploading… ${Math.round(progress * 100)}%`}
      <input
        type="file"
        accept="video/mp4"
        className="sr-only"
        disabled={progress !== null}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setProgress(0);
          try {
            await uploadVideo(target, file, setProgress);
            onDone();
          } catch (err) {
            onError((err as Error).message);
          } finally {
            setProgress(null);
          }
        }}
      />
    </label>
  );
}

function PageEditor({
  p,
  n,
  total,
  act,
  reload,
  onError,
}: {
  p: AdminPage;
  n: number;
  total: number;
  act: (fn: () => Promise<unknown>) => Promise<void>;
  reload: () => void;
  onError: (m: string) => void;
}) {
  const [scene, setScene] = useState<StoryScene | ''>(p.scene ?? '');
  const [caption, setCaption] = useState(p.caption);
  const [seconds, setSeconds] = useState(p.seconds);
  const dirty = scene !== (p.scene ?? '') || caption !== p.caption || seconds !== p.seconds;
  return (
    <li className={`${card} flex flex-col gap-2`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-muted">Page {n + 1}</span>
        <select
          aria-label="Scene"
          className="rounded border border-line bg-surface px-1 py-1 text-sm"
          value={scene}
          onChange={(e) => setScene(e.target.value as StoryScene | '')}
        >
          {p.video && <option value="">(clip only)</option>}
          {STORY_SCENE_IDS.map((id) => (
            <option key={id} value={id}>
              {STORY_SCENES[id]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-xs text-muted">
          Seconds
          <input
            type="number"
            min={STORY_SECONDS.min}
            max={STORY_SECONDS.max}
            value={seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
            className="w-14 rounded border border-line bg-surface px-1 py-1 text-sm"
          />
        </label>
        <span className="flex-1" />
        <button
          className={quiet}
          disabled={n === 0}
          aria-label="Move up"
          onClick={() => act(() => api(`/story/pages/${p.id}/move`, 'POST', { direction: 'up' }))}
        >
          ↑
        </button>
        <button
          className={quiet}
          disabled={n === total - 1}
          aria-label="Move down"
          onClick={() => act(() => api(`/story/pages/${p.id}/move`, 'POST', { direction: 'down' }))}
        >
          ↓
        </button>
        <button
          className={quiet}
          disabled={total <= 1}
          onClick={() =>
            window.confirm(`Delete page ${n + 1}?`) &&
            act(() => api(`/story/pages/${p.id}`, 'DELETE'))
          }
        >
          Delete
        </button>
      </div>
      <textarea
        aria-label="Caption"
        rows={2}
        maxLength={300}
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        className={field}
      />
      <div className="flex flex-wrap items-center gap-2">
        {p.video ? (
          <>
            <span className="text-xs text-moss">
              🎬 Plays a clip{p.videoBytes ? ` (${mb(p.videoBytes)})` : ''}
              {scene ? '' : ' · no scene'}
            </span>
            <VideoPicker label="Replace clip" target={p.id} onDone={reload} onError={onError} />
            <button
              className={quiet}
              onClick={() =>
                window.confirm('Remove this clip? The page goes back to its scene.') &&
                act(async () => {
                  if (!scene)
                    throw new Error('Pick a scene for this page first, then remove the clip.');
                  if (dirty) await save();
                  await api(`/story/pages/${p.id}/video`, 'DELETE');
                })
              }
            >
              Remove clip
            </button>
          </>
        ) : (
          <VideoPicker label="Use a clip instead" target={p.id} onDone={reload} onError={onError} />
        )}
        <span className="flex-1" />
        <button
          className="rounded-full bg-accent px-4 py-1.5 text-xs font-bold text-surface disabled:opacity-30"
          disabled={!dirty || !caption.trim()}
          onClick={() => act(save)}
        >
          Save page
        </button>
      </div>
    </li>
  );
  function save() {
    return api(`/story/pages/${p.id}`, 'PATCH', {
      version: p.version,
      scene: scene || null,
      caption,
      seconds,
    });
  }
}

export function StoryAdmin() {
  const [data, setData] = useState<AdminStory | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    api<AdminStory>('/story').then(
      (d) => {
        if (!alive) return;
        setData(d);
        // Keep unsaved edits (e.g. the mode switch) across reloads after uploads.
        setForm((f) => f ?? d.settings);
      },
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const act = async (fn: () => Promise<unknown>) => {
    try {
      setError(null);
      await fn();
      reload();
    } catch (e) {
      setError((e as Error).message);
      reload();
    }
  };

  if (!data || !form) return <p className="text-sm text-muted">{error ?? 'Loading…'}</p>;

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    setSaved(false);
    setForm({ ...form, [k]: v });
  };
  const saveSettings = () =>
    act(async () => {
      const { mode, heading, names, line, introLine, transcript } = form;
      await api('/story/settings', 'PUT', {
        version: data.version,
        settings: { mode, heading, names, line, introLine, transcript },
      });
      setSaved(true);
    });

  const story: Story = {
    mode: form.mode === 'video' && data.settings.hasVideo ? 'video' : 'pages',
    pages: data.pages.map(({ id, scene, video, caption, seconds }) => ({
      id,
      scene,
      video,
      caption,
      seconds,
    })),
    closing: { heading: form.heading, names: form.names, line: form.line },
    introLine: form.introLine,
    transcript: form.transcript,
    fullVideo: data.settings.hasVideo,
    film: data.settings.hasFilm,
    exempt: true,
    simpleMode: false,
  };

  return (
    <div className="flex w-full flex-col gap-6 text-left">
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-muted">
          Plays once per device before the site, for every household except test households and ones
          in Simple mode (Guests → Manage). Watched by{' '}
          <span className="font-bold text-text">
            {data.watched} of {data.households}
          </span>{' '}
          households.
        </p>
        <button
          className="rounded-full bg-accent px-5 py-2 text-sm font-bold text-surface"
          onClick={() => setPreview(true)}
        >
          ▶ Preview
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-rave">
          {error}
        </p>
      )}

      <section className={`${card} flex flex-col gap-3`}>
        <h3 className="font-display text-xl">Intro film</h3>
        <p className="text-xs text-muted">
          The theatre opening. Guests tap “Begin the picture” so it plays with sound, then your
          video (or the pages) follows. With a film, the old man by the fire is skipped.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {data.settings.hasFilm ? (
            <span className="text-moss">
              🎞️ Film uploaded
              {data.settings.filmBytes ? ` (${mb(data.settings.filmBytes)})` : ''}
            </span>
          ) : (
            <span className="text-muted">No film: the story opens as before.</span>
          )}
          <VideoPicker
            label={data.settings.hasFilm ? 'Replace film' : 'Upload film (MP4)'}
            target="film"
            onDone={reload}
            onError={setError}
          />
          {data.settings.hasFilm && (
            <button
              className={quiet}
              onClick={() =>
                window.confirm('Remove the intro film?') && act(() => api('/story/film', 'DELETE'))
              }
            >
              Remove
            </button>
          )}
        </div>
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <h3 className="font-display text-xl">What plays</h3>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="mode"
              checked={form.mode === 'pages'}
              onChange={() => set('mode', 'pages')}
            />
            The 8-bit pages
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="mode"
              checked={form.mode === 'video'}
              onChange={() => set('mode', 'video')}
            />
            Our own video (on the book’s pages)
          </label>
        </div>
        {form.mode === 'video' && (
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {data.settings.hasVideo ? (
                <span className="text-moss">
                  🎬 Video uploaded
                  {data.settings.videoBytes ? ` (${mb(data.settings.videoBytes)})` : ''}
                </span>
              ) : (
                <span className="text-rave">
                  No video yet: guests see the 8-bit pages until there is one.
                </span>
              )}
              <VideoPicker
                label={data.settings.hasVideo ? 'Replace video' : 'Upload video (MP4)'}
                target="full"
                onDone={reload}
                onError={setError}
              />
              {data.settings.hasVideo && (
                <button
                  className={quiet}
                  onClick={() =>
                    window.confirm('Remove the video? Guests will see the 8-bit pages.') &&
                    act(() => api('/story/video', 'DELETE'))
                  }
                >
                  Remove
                </button>
              )}
            </div>
            <p className="text-xs text-muted">
              MP4, up to {mb(MAX_VIDEO_BYTES)} (1–2 minutes at 1080p is plenty). It uploads in
              pieces; keep this tab open until it finishes.
            </p>
            <label className="flex flex-col gap-1 text-sm">
              What the old man says first
              <textarea
                rows={2}
                maxLength={300}
                value={form.introLine}
                onChange={(e) => set('introLine', e.target.value)}
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Transcript (captions and the text version). One line per caption; start a line with a
              time like <code>0:12</code> to place it exactly.
              <textarea
                rows={6}
                maxLength={6000}
                value={form.transcript}
                onChange={(e) => set('transcript', e.target.value)}
                className={`${field} font-mono`}
              />
            </label>
          </div>
        )}
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <h3 className="font-display text-xl">Closing card</h3>
        <label className="flex flex-col gap-1 text-sm">
          Heading
          <input
            maxLength={60}
            value={form.heading}
            onChange={(e) => set('heading', e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Names
          <input
            maxLength={120}
            value={form.names}
            onChange={(e) => set('names', e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          A line
          <input
            maxLength={200}
            value={form.line}
            onChange={(e) => set('line', e.target.value)}
            className={field}
          />
        </label>
      </section>
      <div className="flex items-center gap-3">
        <button
          className="rounded-full bg-accent px-5 py-2 text-sm font-bold text-surface"
          onClick={saveSettings}
        >
          Save settings
        </button>
        {saved && <span className="text-sm text-moss">Saved</span>}
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <h3 className="font-display text-xl">Pages</h3>
          <span className="text-xs text-muted">
            {data.pages.reduce((s, p) => s + p.seconds, 0)} seconds in all
            {form.mode === 'video' && data.settings.hasVideo ? ' (not playing: video mode)' : ''}
          </span>
        </div>
        <ol className="flex flex-col gap-3">
          {data.pages.map((p, i) => (
            <PageEditor
              key={`${p.id}:${p.version}`}
              p={p}
              n={i}
              total={data.pages.length}
              act={act}
              reload={reload}
              onError={setError}
            />
          ))}
        </ol>
        <button
          className={`${quiet} self-start`}
          onClick={() =>
            act(() =>
              api('/story/pages', 'POST', { scene: 'stars', caption: 'A new page.', seconds: 8 }),
            )
          }
        >
          + Add a page
        </button>
      </section>

      {preview && (
        <StoryPlayer
          story={story}
          required={false}
          responded={false}
          videoBase="/api/admin/story/video"
          funHref="#"
          onFinished={() => {}}
          onClose={() => setPreview(false)}
        />
      )}
    </div>
  );
}
