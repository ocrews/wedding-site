'use client';

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { GameProgress, ProgressEvent, QuestId, UnlockId } from '@wedding/schema/game';
import { unlockText, type Toast } from './overlays/modal';
import type { GameMod, Handle } from './types';

/** Short messages that fade after a few seconds (max 3 on screen). */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const toast = useCallback((text: string | null, ms = 4000) => {
    if (!text) return;
    const id = ++next.current;
    setToasts((t) => [...t.slice(-2), { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);
  return { toasts, toast };
}

/** Lock movement while anything is open; release a beat later so the closing key doesn't talk again. */
export function useMovementLock(setLocked: (locked: boolean) => void, busy: boolean) {
  useEffect(() => {
    if (busy) {
      setLocked(true);
      return;
    }
    const t = setTimeout(() => setLocked(false), 150);
    return () => clearTimeout(t);
  }, [busy, setLocked]);
}

const SOUND_KEY = 'wedding-game-sound';
const readSound = () => {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on';
  } catch {
    return false;
  }
};

/**
 * Sound: off by default. Remembered per browser; if it was on, it comes back on with the player's
 * first tap/key (browsers only allow audio after a gesture).
 */
export function useSound(mod: RefObject<GameMod | null>) {
  const [sound, setSound] = useState(false);
  useEffect(() => {
    if (!readSound()) return;
    const go = () => {
      if (!mod.current) return;
      mod.current.chip.setEnabled(true);
      setSound(true);
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
    return () => {
      window.removeEventListener('pointerdown', go);
      window.removeEventListener('keydown', go);
    };
  }, [mod]);
  const toggle = useCallback(() => {
    setSound((was) => {
      const on = !was;
      mod.current?.chip.setEnabled(on);
      try {
        localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
      } catch {
        /* private mode: fine */
      }
      return on;
    });
  }, [mod]);
  return { sound, toggleSound: toggle };
}

/**
 * The player's progress: shown in the world (which pickups remain) and saved for guests.
 * The couple (playerId null) plays a practice run: changes are local only.
 */
export function useGameProgress({
  initial,
  playerId,
  handle,
  mod,
  toast,
  onProgress,
}: {
  initial: GameProgress;
  playerId: string | null;
  handle: RefObject<Handle | null>;
  mod: RefObject<GameMod | null>;
  toast: (t: string | null) => void;
  onProgress: (p: GameProgress) => void;
}) {
  const [progress, setProgress] = useState(initial);
  const ref = useRef(initial);

  const apply = useCallback(
    (p: GameProgress) => {
      ref.current = p;
      setProgress(p);
      handle.current?.setProgress(p);
      onProgress(p);
    },
    [handle, onProgress],
  );

  const celebrate = useCallback(
    (id: UnlockId | null | undefined) => {
      if (!id) return;
      mod.current?.chip.sfx('unlock');
      toast(unlockText(id));
    },
    [mod, toast],
  );

  /** Apply an event right away, then save it (guests) and take the server's version. */
  const event = useCallback(
    async (ev: ProgressEvent, local: (p: GameProgress) => GameProgress) => {
      apply(local(ref.current));
      if (!playerId) return;
      try {
        const res = await fetch(`/api/guest/play/${playerId}/progress`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(ev),
        });
        if (!res.ok) return;
        const body = (await res.json()) as { unlocked: UnlockId | null; progress: GameProgress };
        apply(body.progress);
        celebrate(body.unlocked);
      } catch {
        /* offline: the local change stands until the next save */
      }
    },
    [apply, celebrate, playerId],
  );

  const setQuest = useCallback(
    (quest: QuestId, step: 1 | 2 | 3) =>
      event({ event: 'quest', quest, step }, (p) => ({
        ...p,
        quests: { ...p.quests, [quest]: step },
      })),
    [event],
  );

  return { progress, progressRef: ref, apply, event, setQuest };
}
