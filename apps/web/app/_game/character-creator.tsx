'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAR_H, CHAR_W, character, DIRS } from '@wedding/game/art';
import {
  ACCESSORIES,
  type AvatarLook,
  BUILDS,
  DEFAULT_LOOK,
  FACIAL_HAIR,
  HAIR_COLORS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
} from '@wedding/schema/avatar';

// Simple, recognizable character creator. Used by guests on /play and by admin for the couple.

const LABELS: Record<string, string> = {
  slim: 'Slim',
  broad: 'Broad',
  short: 'Short',
  long: 'Long',
  curly: 'Curly',
  bun: 'Bun',
  ponytail: 'Ponytail',
  buzz: 'Buzz',
  bald: 'Bald',
  none: 'None',
  beard: 'Beard',
  mustache: 'Mustache',
  glowsticks: 'Glow sticks',
  flowercrown: 'Flower crown',
  hat: 'Hat',
  bowtie: 'Bow tie',
};

export function Preview({
  look,
  outfit,
  scale = 5,
  dirs = DIRS,
}: {
  look: AvatarLook;
  outfit?: { wedding?: 'suit' | 'dress' };
  scale?: number;
  dirs?: readonly (typeof DIRS)[number][];
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const c = cv.getContext('2d', { willReadFrequently: true })!;
    c.clearRect(0, 0, cv.width, cv.height);
    dirs.forEach((d, i) => {
      const tmp = document.createElement('canvas');
      tmp.width = CHAR_W;
      tmp.height = CHAR_H;
      const t = tmp.getContext('2d', { willReadFrequently: true })!;
      character(t, look, d, 0, outfit);
      c.imageSmoothingEnabled = false;
      c.drawImage(tmp, i * (CHAR_W + 2) * scale, 0, CHAR_W * scale, CHAR_H * scale);
    });
  }, [look, outfit, scale, dirs]);
  return (
    <canvas
      ref={ref}
      width={dirs.length * (CHAR_W + 2) * scale}
      height={CHAR_H * scale}
      className="[image-rendering:pixelated]"
      role="img"
      aria-label="Character preview"
    />
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-widest text-muted">{label}</span>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-sm ${on ? 'border-accent bg-accent text-surface' : 'border-line text-muted hover:text-text'}`;
const swatch = (on: boolean) =>
  `h-8 w-8 rounded-full border-2 ${on ? 'border-accent ring-2 ring-accent/60' : 'border-line'}`;

export function CharacterCreator({
  initial,
  onSave,
  saveLabel = 'Save character',
  busy = false,
  children,
}: {
  initial?: AvatarLook | null;
  onSave: (look: AvatarLook) => void;
  saveLabel?: string;
  busy?: boolean;
  children?: React.ReactNode;
}) {
  const [look, setLook] = useState<AvatarLook>(initial ?? DEFAULT_LOOK);
  const set = <K extends keyof AvatarLook>(k: K, v: AvatarLook[K]) =>
    setLook((l) => ({ ...l, [k]: v }));
  const options = <K extends 'build' | 'hairStyle' | 'facialHair' | 'accessory'>(
    k: K,
    list: readonly AvatarLook[K][],
  ) =>
    list.map((v) => (
      <button
        key={String(v)}
        type="button"
        className={chip(look[k] === v)}
        onClick={() => set(k, v)}
      >
        {LABELS[String(v)] ?? String(v)}
      </button>
    ));
  const colors = <K extends 'skin' | 'hairColor' | 'top' | 'bottom'>(
    k: K,
    list: readonly string[],
    name: string,
  ) =>
    list.map((c, i) => (
      <button
        key={c}
        type="button"
        aria-label={`${name} ${i + 1}`}
        aria-pressed={look[k] === i}
        className={swatch(look[k] === i)}
        style={{ background: c }}
        onClick={() => set(k, i as AvatarLook[K])}
      />
    ));

  return (
    <div className="flex w-full flex-col gap-4 text-left">
      <div className="flex justify-center rounded-2xl bg-bg/60 p-3">
        <Preview look={look} />
      </div>
      <Row label="Build">{options('build', BUILDS)}</Row>
      <Row label="Skin">{colors('skin', SKIN_TONES, 'Skin tone')}</Row>
      <Row label="Hair">{options('hairStyle', HAIR_STYLES)}</Row>
      <Row label="Hair color">{colors('hairColor', HAIR_COLORS, 'Hair color')}</Row>
      <Row label="Top">{colors('top', OUTFIT_COLORS, 'Top color')}</Row>
      <Row label="Bottom">{colors('bottom', OUTFIT_COLORS, 'Bottom color')}</Row>
      <Row label="Face">
        {options('facialHair', FACIAL_HAIR)}
        <button
          type="button"
          className={chip(look.glasses)}
          onClick={() => set('glasses', !look.glasses)}
        >
          Glasses
        </button>
      </Row>
      <Row label="Accessory">{options('accessory', ACCESSORIES)}</Row>
      {children}
      <button
        type="button"
        disabled={busy}
        onClick={() => onSave(look)}
        className="self-center rounded-full border-2 border-accent bg-accent px-8 py-3 font-display text-lg text-surface disabled:opacity-50"
      >
        {busy ? 'Saving…' : saveLabel}
      </button>
    </div>
  );
}
