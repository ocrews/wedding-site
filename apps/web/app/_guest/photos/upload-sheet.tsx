'use client';

import { useEffect, useRef, useState } from 'react';
import { MAX_BYTES, uploadOne } from './api';
import { isHeicFile, toJpeg } from './heic';

/**
 * "Add your photos": pick several, one optional caption, upload one at a time with progress.
 * The server strips location data and resizes; guests' photos wait for the couple's OK.
 * `admin` switches the endpoint and copy for the couple's own uploads (approved at once).
 */
export function UploadSheet({
  onClose,
  onDone,
  admin,
}: {
  onClose: () => void;
  onDone: () => void;
  admin?: { credit: string };
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const pick = async (list: FileList | null) => {
    const picked = Array.from(list ?? []).filter(
      (f) => f.type.startsWith('image/') || isHeicFile(f),
    );
    const problems: string[] = [];
    const chosen: File[] = [];
    if (picked.some(isHeicFile)) setBusy('Preparing iPhone photos…');
    for (const f of picked) {
      let file = f;
      if (isHeicFile(f)) {
        try {
          file = await toJpeg(f);
        } catch {
          problems.push(`${f.name} couldn’t be read. Try exporting it as a JPEG.`);
          continue;
        }
      }
      if (file.size > MAX_BYTES) problems.push(`${f.name} is over 15 MB.`);
      else chosen.push(file);
    }
    setBusy(null);
    setErrors(problems);
    setFiles((cur) => [...cur, ...chosen].slice(0, 20));
  };

  const send = async () => {
    const failed: string[] = [];
    for (const [n, f] of files.entries()) {
      setBusy(`Uploading ${n + 1} of ${files.length}…`);
      try {
        await uploadOne(
          f,
          caption,
          admin ? '/api/admin/photos' : '/api/guest/photos',
          admin ? `&credit=${encodeURIComponent(admin.credit)}` : '',
        );
      } catch (e) {
        failed.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy(null);
    if (failed.length) {
      setErrors(failed);
      setFiles([]);
    } else onDone();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 sm:items-center"
      onClick={() => !busy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add your photos"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-3xl border-t-2 border-accent bg-surface p-5 text-left sm:rounded-3xl sm:border-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display text-3xl">{admin ? 'Add our photos' : 'Add your photos'}</h3>
          <button
            type="button"
            aria-label="Close"
            disabled={!!busy}
            onClick={onClose}
            className="h-11 w-11 rounded-full border border-line text-xl"
          >
            ×
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          className="sr-only"
          onChange={(e) => {
            const list = e.target.files;
            void pick(list).finally(() => {
              e.target.value = '';
            });
          }}
        />
        <div className="grid grid-cols-4 gap-2">
          {files.map((f, i) => (
            <Thumb key={`${f.name}-${f.size}-${i}`} file={f} label={`Selected photo ${i + 1}`} />
          ))}
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="aspect-square rounded-lg border border-dashed border-accent text-sm text-accent"
          >
            {files.length ? '+ More' : '+ Choose photos'}
          </button>
        </div>
        <label className="flex flex-col gap-1.5 text-sm">
          Caption (optional)
          <input
            value={caption}
            maxLength={140}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Who’s in it? Where was it?"
            className="rounded-lg border border-line bg-bg px-3 py-3 text-base"
          />
        </label>
        <ul className="flex flex-col gap-1.5 text-sm text-muted">
          <li>
            <span className="text-moss">✓</span> Only guests with a code can see photos.
          </li>
          <li>
            <span className="text-moss">✓</span> We remove location info from every photo.
          </li>
          {!admin && (
            <li>
              <span className="text-accent">●</span> The couple approves each one before others see
              it.
            </li>
          )}
        </ul>
        {errors.length > 0 && (
          <ul role="alert" className="rounded-lg border border-rave p-3 text-sm">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <button
          type="button"
          disabled={!files.length || !!busy}
          onClick={() => void send()}
          className="min-h-13 rounded-full bg-accent text-lg font-bold text-on-accent disabled:opacity-50"
        >
          {busy ??
            (files.length
              ? `Upload ${files.length} photo${files.length === 1 ? '' : 's'}`
              : 'Choose photos first')}
        </button>
      </div>
    </div>
  );
}

/**
 * A preview of a chosen file, decoded and drawn on a canvas (no URL from the file ever reaches
 * the DOM). Falls back to a plain tile if the browser can't decode it here.
 */
function Thumb({ file, label }: { file: File; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true;
    createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((bmp) => {
        const cv = ref.current;
        if (!live || !cv) return bmp.close();
        const s = Math.min(bmp.width, bmp.height);
        const c = cv.getContext('2d');
        c?.drawImage(
          bmp,
          (bmp.width - s) / 2,
          (bmp.height - s) / 2,
          s,
          s,
          0,
          0,
          cv.width,
          cv.height,
        );
        bmp.close();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [file]);
  return (
    <canvas
      ref={ref}
      width={160}
      height={160}
      role="img"
      aria-label={label}
      className="aspect-square w-full rounded-lg bg-bg"
    />
  );
}
