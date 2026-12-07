'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAR_H, CHAR_W, character, DIRS } from '@wedding/game/art';
import {
  type AvatarLook,
  BOTTOM_LABELS,
  BOTTOM_STYLES,
  BROW_LABELS,
  BROWS,
  BUILD_LABELS,
  BUILDS,
  CHEEK_LABELS,
  CHEEKS,
  DEFAULT_LOOK,
  EYE_LABELS,
  EYES,
  FACIAL_HAIR,
  FACIAL_HAIR_LABELS,
  FULL_TOPS,
  GLASSES,
  GLASSES_LABELS,
  HAIR_COLORS,
  HAIR_LABELS,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
  TOP_LABELS,
  TOP_STYLES,
} from '@wedding/schema/avatar';
import {
  BASE_ITEMS,
  type ItemId,
  ITEMS,
  itemsIn,
  type Slot,
  UNLOCKS,
  type UnlockId,
} from '@wedding/schema/game';

// Character creator, in tabs (body, hair, face, outfit, gear). Used by guests on /play and by
// admin for the couple. Every option list comes from @wedding/schema/avatar, so a new part shows
// up here automatically once it's drawn in apps/game/src/art.ts.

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
  `min-h-9 rounded-full border px-3 py-1 text-sm ${on ? 'border-accent bg-accent text-surface' : 'border-line text-muted hover:text-text'}`;
const swatch = (on: boolean) =>
  `h-9 w-9 rounded-full border-2 ${on ? 'border-accent ring-2 ring-accent/60' : 'border-line'}`;

const TABS = [
  { key: 'body', label: 'Body' },
  { key: 'hair', label: 'Hair' },
  { key: 'face', label: 'Face' },
  { key: 'outfit', label: 'Outfit' },
  { key: 'gear', label: 'Gear' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const SLOT_LABELS: Record<Slot, string> = {
  hat: 'Head',
  face: 'Face',
  neck: 'Neck',
  held: 'In hand',
};

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;

export function CharacterCreator({
  initial,
  onSave,
  saveLabel = 'Save character',
  busy = false,
  unlocked,
  children,
}: {
  initial?: AvatarLook | null;
  onSave: (look: AvatarLook) => void;
  saveLabel?: string;
  busy?: boolean;
  /** Earned items. Omit to allow every item (the couple, in admin). */
  unlocked?: readonly string[];
  children?: React.ReactNode;
}) {
  const canWear = (id: ItemId) => !unlocked || id in BASE_ITEMS || unlocked.includes(id);
  const [look, setLook] = useState<AvatarLook>({ ...DEFAULT_LOOK, ...initial });
  const [tab, setTab] = useState<Tab>('body');
  const set = <K extends keyof AvatarLook>(k: K, v: AvatarLook[K]) =>
    setLook((l) => ({ ...l, [k]: v }));

  const options = <K extends keyof AvatarLook>(
    k: K,
    list: readonly AvatarLook[K][],
    labels: Record<string, string>,
  ) =>
    list.map((v) => (
      <button
        key={String(v)}
        type="button"
        aria-pressed={look[k] === v}
        className={chip(look[k] === v)}
        onClick={() => set(k, v)}
      >
        {labels[String(v)] ?? String(v)}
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

  const shuffle = () =>
    setLook((l) => ({
      ...l,
      skin: Math.floor(Math.random() * SKIN_TONES.length),
      hairStyle: pick(HAIR_STYLES),
      hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
      eyes: pick(EYES),
      brows: pick(BROWS),
      cheeks: pick(CHEEKS),
      topStyle: pick(TOP_STYLES),
      top: Math.floor(Math.random() * OUTFIT_COLORS.length),
      bottomStyle: pick(BOTTOM_STYLES),
      bottom: Math.floor(Math.random() * OUTFIT_COLORS.length),
    }));

  const fullTop = FULL_TOPS.includes(look.topStyle);
  const locked = (unlocked ? (Object.keys(UNLOCKS) as UnlockId[]) : []).filter((u) => !canWear(u));

  return (
    <div className="flex w-full flex-col gap-4 text-left">
      <div className="flex flex-col items-center gap-2 rounded-2xl bg-bg/60 p-3">
        <Preview look={look} />
        <button type="button" className={chip(false)} onClick={shuffle}>
          🎲 Surprise me
        </button>
      </div>
      <div role="tablist" aria-label="Character parts" className="flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={chip(tab === t.key)}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex min-h-48 flex-col gap-4">
        {tab === 'body' && (
          <>
            <Row label="Build">{options('build', BUILDS, BUILD_LABELS)}</Row>
            <Row label="Skin">{colors('skin', SKIN_TONES, 'Skin tone')}</Row>
          </>
        )}
        {tab === 'hair' && (
          <>
            <Row label="Style">{options('hairStyle', HAIR_STYLES, HAIR_LABELS)}</Row>
            <Row label="Color">{colors('hairColor', HAIR_COLORS, 'Hair color')}</Row>
            <Row label="Facial hair">{options('facialHair', FACIAL_HAIR, FACIAL_HAIR_LABELS)}</Row>
          </>
        )}
        {tab === 'face' && (
          <>
            <Row label="Eyes">{options('eyes', EYES, EYE_LABELS)}</Row>
            <Row label="Brows">{options('brows', BROWS, BROW_LABELS)}</Row>
            <Row label="Cheeks">{options('cheeks', CHEEKS, CHEEK_LABELS)}</Row>
            <Row label="Glasses">{options('glasses', GLASSES, GLASSES_LABELS)}</Row>
          </>
        )}
        {tab === 'outfit' && (
          <>
            <Row label="Top">{options('topStyle', TOP_STYLES, TOP_LABELS)}</Row>
            <Row label="Top color">{colors('top', OUTFIT_COLORS, 'Top color')}</Row>
            {!fullTop && (
              <Row label="Bottom">{options('bottomStyle', BOTTOM_STYLES, BOTTOM_LABELS)}</Row>
            )}
            <Row
              label={
                fullTop
                  ? look.topStyle === 'dress'
                    ? 'Sash color'
                    : 'Overalls color'
                  : 'Bottom color'
              }
            >
              {colors('bottom', OUTFIT_COLORS, 'Bottom color')}
            </Row>
          </>
        )}
        {tab === 'gear' && (
          <>
            {(['hat', 'face', 'neck', 'held'] as const).map((slot) => (
              <Row key={slot} label={SLOT_LABELS[slot]}>
                {(['none', ...itemsIn(slot).filter(canWear)] as AvatarLook[typeof slot][]).map(
                  (v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={look[slot] === v}
                      className={chip(look[slot] === v)}
                      onClick={() => set(slot, v)}
                    >
                      {v === 'none' ? 'None' : ITEMS[v].name}
                    </button>
                  ),
                )}
              </Row>
            ))}
            {locked.length > 0 && (
              <Row label="Earn in the game">
                {locked.map((u) => (
                  <span
                    key={u}
                    className="rounded-full border border-dashed border-line px-3 py-1 text-xs text-muted"
                  >
                    🔒 {UNLOCKS[u].name} · {UNLOCKS[u].how}
                  </span>
                ))}
              </Row>
            )}
          </>
        )}
      </div>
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
