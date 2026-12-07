'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAR_H, CHAR_W, character, emoteIcon } from '@wedding/game/art';
import type { AvatarLook } from '@wedding/schema/avatar';
import { Modal, solid } from './modal';

// photo booth

const BACKDROPS = {
  tent: 'Tent lights',
  sunset: 'Meadow sunset',
  dance: 'Dance floor',
} as const;
type Backdrop = keyof typeof BACKDROPS;
const POSES = { down: 'Smile', left: 'Left', right: 'Right' } as const;
const STICKERS = { none: 'None', heart: '❤', cheer: '!', wave: '👋', dance: '♪' } as const;

const W = 120;
const H = 90;
const SCALE = 5;

function drawBackdrop(c: CanvasRenderingContext2D, b: Backdrop) {
  if (b === 'sunset') {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f6a35c');
    g.addColorStop(0.55, '#f08fb8');
    g.addColorStop(0.56, '#4a8c3f');
    g.addColorStop(1, '#3a7433');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffe08a';
    c.beginPath();
    c.arc(90, 46, 10, Math.PI, 0);
    c.fill();
  } else if (b === 'dance') {
    const cols = ['#e07fd6', '#45c9b6', '#f6d84e', '#8a55c8'];
    for (let y = 0; y < H; y += 10)
      for (let x = 0; x < W; x += 10) {
        c.fillStyle = cols[(x / 10 + y / 10) % 4]!;
        c.fillRect(x, y, 10, 10);
      }
    c.fillStyle = 'rgba(29,26,36,0.35)';
    c.fillRect(0, 0, W, H);
  } else {
    c.fillStyle = '#1d1a24';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#d2a874';
    c.fillRect(0, 62, W, 28);
    const cols = ['#ffe08a', '#f08fb8', '#45c9b6', '#f6d84e'];
    for (let x = 4; x < W; x += 8) {
      const y = 12 + Math.round(Math.sin(x / 14) * 5);
      c.fillStyle = 'rgba(255,224,138,0.22)';
      c.fillRect(x - 1, y - 1, 4, 4);
      c.fillStyle = cols[Math.floor(x / 8) % 4]!;
      c.fillRect(x, y, 2, 2);
    }
  }
}

export function PhotoBooth({
  look,
  outfit,
  caption,
  onClose,
}: {
  look: AvatarLook;
  outfit?: { wedding: 'suit' | 'dress' } | undefined;
  caption: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [bg, setBg] = useState<Backdrop>('tent');
  const [pose, setPose] = useState<keyof typeof POSES>('down');
  const [sticker, setSticker] = useState<keyof typeof STICKERS>('heart');

  useEffect(() => {
    const out = ref.current;
    if (!out) return;
    const low = document.createElement('canvas');
    low.width = W;
    low.height = H;
    const c = low.getContext('2d', { willReadFrequently: true })!;
    c.imageSmoothingEnabled = false;
    drawBackdrop(c, bg);
    const sprite = document.createElement('canvas');
    sprite.width = CHAR_W;
    sprite.height = CHAR_H;
    character(sprite.getContext('2d', { willReadFrequently: true })!, look, pose, 0, outfit);
    c.drawImage(sprite, W / 2 - CHAR_W * 1.5, H - 8 - CHAR_H * 3, CHAR_W * 3, CHAR_H * 3);
    if (sticker !== 'none') {
      const e = document.createElement('canvas');
      e.width = 12;
      e.height = 12;
      emoteIcon(e.getContext('2d', { willReadFrequently: true })!, sticker);
      c.drawImage(e, W / 2 + 14, H - 8 - CHAR_H * 3 + 4, 24, 24);
    }
    const o = out.getContext('2d')!;
    o.imageSmoothingEnabled = false;
    o.fillStyle = '#e8b84a';
    o.fillRect(0, 0, out.width, out.height);
    o.drawImage(low, 16, 16, W * SCALE, H * SCALE);
    o.fillStyle = '#1d1a24';
    o.font = 'bold 26px ui-monospace, Menlo, monospace';
    o.textAlign = 'center';
    o.fillText(caption, out.width / 2, out.height - 22);
  }, [bg, pose, sticker, look, outfit, caption]);

  const save = () => {
    ref.current?.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'party-photo.png', { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await nav.share({ files: [file] });
          return;
        } catch {
          /* fall back to download */
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'party-photo.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  };

  const pick = <T extends string>(
    label: string,
    opts: Record<T, string>,
    value: T,
    set: (v: T) => void,
  ) => (
    <div className="flex flex-wrap items-center gap-1">
      <span className="w-20 text-xs uppercase tracking-widest text-muted">{label}</span>
      {(Object.keys(opts) as T[]).map((k) => (
        <button
          key={k}
          onClick={() => set(k)}
          className={`rounded-full px-3 py-1 text-xs ${value === k ? 'bg-accent text-surface' : 'border border-line'}`}
        >
          {opts[k]}
        </button>
      ))}
    </div>
  );

  return (
    <Modal title="Photo booth" onClose={onClose} wide>
      <canvas
        ref={ref}
        width={W * SCALE + 32}
        height={H * SCALE + 72}
        className="mx-auto w-full max-w-[632px] rounded-lg [image-rendering:pixelated]"
        role="img"
        aria-label="Your party photo"
      />
      <div className="mt-3 flex flex-col gap-2">
        {pick('Backdrop', BACKDROPS, bg, setBg)}
        {pick('Pose', POSES, pose, setPose)}
        {pick('Sticker', STICKERS, sticker, setSticker)}
      </div>
      <button className={`${solid} mt-3`} onClick={save}>
        Save photo
      </button>
    </Modal>
  );
}
