'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { AvatarLook, Ghost } from '@wedding/schema/avatar';
import {
  CHICKEN_IDS,
  formatScore,
  type Pets,
  PETS_DEFAULT,
  GAMES,
  type GameProgress,
  GNOME_IDS,
  QUEST_IDS,
  type QuestId,
  QUESTS,
  type SceneGameId,
} from '@wedding/schema/game';
import type { ContentSection, Household } from '../_guest/types';
import { type Page, pagesFor } from './dialog';
import { advance, DialogBox, type DialogState } from './dialog-box';
import { useGameProgress, useMovementLock, useSound, useToasts } from './hooks';
import { Corkboard } from './overlays/corkboard';
import { Backpack } from './overlays/backpack';
import { Toasts } from './overlays/modal';
import { PhotoBooth } from './overlays/photo-booth';
import { Leaderboard, MinigameResult, type ScoreResult } from './overlays/scoreboard';
import { Trivia } from './overlays/trivia';
import { RsvpChat } from './rsvp-chat';
import {
  CAT_SNACKS,
  type CatSnack,
  LINES,
  PITCH,
  QUEST_ACCEPT,
  QUEST_LINES,
  TOASTS,
} from './script';
import { TopBar } from './top-bar';
import { MinigameButtons, TouchControls } from './touch';
import {
  type Controls,
  type Couple,
  EMPTY_PROGRESS,
  type GameMod,
  type Handle,
  type NpcLite,
  type Other,
  type Overlay,
  type Pickup,
} from './types';

/** Which quest (if any) an NPC gives, from the shared quest list. */
const questOf = (npcId: string): QuestId | undefined =>
  QUEST_IDS.find((q) => QUESTS[q].giver === npcId);

/**
 * The Phaser game (loaded on demand) plus the page around it: speech box, overlays (scoreboard,
 * trivia, photo booth, backpack, results), top bar and touch controls. This file decides *what
 * happens* when you talk to someone or pick something up; the words are in script.ts.
 */
export function GameView({
  greeting,
  sections,
  look,
  outfit,
  couple,
  others,
  weddingMode,
  funHint,
  ghosts = [],
  pets = PETS_DEFAULT,
  household,
  playerId,
  playerName,
  progress: initialProgress,
  onProgress,
  onExit,
  onChangeLook,
}: {
  greeting: string;
  sections: ContentSection[];
  look: AvatarLook;
  outfit: { wedding: 'suit' | 'dress' } | undefined;
  couple: Couple[];
  others: Other[];
  weddingMode: boolean;
  /** Shown when arriving by "RSVP (the fun way)". */
  funHint?: string | undefined;
  /** The two ghosts and what they say. */
  ghosts?: Ghost[] | undefined;
  /** The pets' names and what they "say". */
  pets?: Pets | undefined;
  household: Household | null;
  /** Guest id for saving progress; null for the couple (practice, nothing saved). */
  playerId: string | null;
  playerName: string;
  progress: GameProgress | null;
  onProgress: (p: GameProgress) => void;
  onExit: (() => void) | undefined;
  /** Opens the character creator from the backpack (guests only). */
  onChangeLook?: (() => void) | undefined;
}) {
  const host = useRef<HTMLDivElement>(null);
  const controls = useRef<Controls>({ dx: 0, dy: 0, action: false, locked: false });
  const handle = useRef<Handle | null>(null);
  const mod = useRef<GameMod | null>(null);
  const pos = useRef({ x: 0, y: 0 });
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState<NpcLite | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [playing, setPlaying] = useState<SceneGameId | null>(null);
  const [mgButtons, setMgButtons] = useState<ReturnType<Handle['buttons']>>([]);
  const [hh, setHh] = useState(household);
  const hhRef = useRef(household);
  const [rsvpOpen, setRsvpOpen] = useState(false);

  const { toasts, toast } = useToasts();
  const { sound, toggleSound } = useSound(mod);
  const { progress, progressRef, apply, event, setQuest } = useGameProgress({
    initial: initialProgress ?? EMPTY_PROGRESS,
    playerId,
    handle,
    mod,
    toast,
    onProgress,
  });
  // Snacks picked up for the cat stay in the bag (remembered on this device).
  const snackKey = `wd-snacks-${playerId ?? 'couple'}`;
  const [snacks, setSnacks] = useState<CatSnack[]>(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem(snackKey) ?? '[]') as unknown;
      return Array.isArray(v) ? CAT_SNACKS.filter((f) => v.includes(f)) : [];
    } catch {
      return [];
    }
  });
  const snacksRef = useRef(snacks);
  const world = useRef({
    look,
    outfit,
    couple,
    others,
    weddingMode,
    progress,
    ghosts: ghosts.map(({ name, look }) => ({ name, look })),
    petNames: { dog: pets.dog.name, cat: pets.cat.name },
    snacks,
  });
  const ghostsRef = useRef(ghosts);
  const petsRef = useRef(pets);
  const funHintRef = useRef(funHint);
  const ctx = useRef({ greeting, sections });

  const busy = !!(dialog || overlay || rsvpOpen || playing);
  const setLocked = useCallback((locked: boolean) => {
    controls.current.locked = locked;
  }, []);
  useMovementLock(setLocked, busy);

  // ------------------------------------------------------------------ minigames
  const startMinigame = useCallback(async (id: SceneGameId) => {
    const h = handle.current;
    if (!h) return;
    setDialog(null);
    setOverlay(null);
    setPlaying(id);
    setMgButtons(h.buttons(id));
    controls.current.locked = true;
    const score = await h.play(id);
    setPlaying(null);
    setMgButtons([]);
    if (score != null) setOverlay({ kind: 'result', game: id, score, result: null });
  }, []);

  // Save a finished minigame's score (guests), then show the result.
  useEffect(() => {
    if (overlay?.kind !== 'result' || overlay.result || !playerId) return;
    let alive = true;
    const { game, score } = overlay;
    const done = (result: ScoreResult) =>
      alive && setOverlay((o) => (o?.kind === 'result' ? { ...o, result } : o));
    fetch(`/api/guest/play/${playerId}/score`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ game, score }),
    })
      .then((r) => r.json())
      .then((body: ScoreResult & { message?: string; error?: string }) => {
        if (body.error) {
          toast(body.message ?? TOASTS.scoreFailed);
          return done({ best: 0, newBest: false, unlocked: null });
        }
        done(body);
        if (body.progress) apply(body.progress);
        if (body.unlocked) mod.current?.chip.sfx('unlock');
      })
      .catch(() => alive && toast(TOASTS.scoreFailed));
    return () => {
      alive = false;
    };
  }, [overlay, playerId, apply, toast]);

  // ------------------------------------------------------------------ talking
  const openDialog = useCallback(
    (npc: NpcLite) => {
      controls.current.locked = true;
      mod.current?.chip.sfx('blip');
      const p = progressRef.current;
      const say = (pages: Page[]) => setDialog({ npc, pages, i: 0 });

      if (npc.topic === 'scores') return setOverlay({ kind: 'board' });
      if (npc.topic === 'ghost') {
        // Each ghost has a few sayings; you hear the next one each time (remembered per device).
        const i = Number(npc.id.split('-')[1]);
        const g = ghostsRef.current[i];
        if (!g?.sayings.length) return say([{ title: npc.name, lines: ['…'] }]);
        const key = `wd-ghost-${i}`;
        let n: number;
        try {
          n = Number(localStorage.getItem(key) ?? 0) || 0;
          localStorage.setItem(key, String((n + 1) % g.sayings.length));
        } catch {
          n = Math.floor(Math.random() * g.sayings.length);
        }
        return say([{ title: g.name, lines: [g.sayings[n % g.sayings.length]!] }]);
      }
      if (npc.topic === 'coop') {
        const home = p.chickens.length;
        const total = CHICKEN_IDS.length;
        return say([
          {
            title: LINES.coopTitle,
            lines:
              home >= total
                ? [
                    LINES.coopDone(
                      p.best.chickens != null ? formatScore('chickens', p.best.chickens) : '',
                    ),
                  ]
                : [LINES.coopCount(home, total), ...LINES.coopHow],
            actions: [
              {
                label: LINES.scoreboard,
                run: () => setOverlay({ kind: 'board', start: 'chickens' }),
              },
            ],
          },
        ]);
      }
      if (npc.topic === 'photo') return setOverlay({ kind: 'photo' });
      if (npc.topic === 'wall') return setOverlay({ kind: 'cork' });
      if (npc.topic === 'trivia')
        return say([
          {
            lines: [LINES.triviaIntro, LINES.triviaBest(p.best.trivia)],
            actions: [
              { label: LINES.triviaStart, run: () => setOverlay({ kind: 'trivia' }) },
              {
                label: LINES.scoreboard,
                run: () => setOverlay({ kind: 'board', start: 'trivia' }),
              },
            ],
          },
        ]);
      if (npc.topic.startsWith('play:')) {
        const game = npc.topic.slice(5) as SceneGameId;
        return say([
          {
            title: GAMES[game].name,
            lines: [PITCH[game], LINES.best(game, p.best[game])],
            actions: [
              { label: LINES.play, run: () => void startMinigame(game) },
              { label: LINES.scoreboard, run: () => setOverlay({ kind: 'board', start: game }) },
            ],
          },
        ]);
      }

      // Quest givers: the quest comes first, then their usual chat.
      const quest = questOf(npc.id);
      const questPages: Page[] = [];
      if (quest) {
        const step = p.quests[quest] ?? 0;
        const [offer, looking, thanks] = QUEST_LINES[quest];
        if (step === 0)
          questPages.push({
            title: QUESTS[quest].name,
            lines: [offer],
            actions: [{ label: QUEST_ACCEPT, run: () => void setQuest(quest, 1), keepOpen: true }],
          });
        else if (step === 1 && quest === 'cheese')
          // You start with a few snacks for him. He only eats cheese, and he'll let you know.
          questPages.push({
            lines: [looking],
            actions: snacksRef.current.map((food) => ({
              label: LINES.offer(food),
              run: () =>
                setTimeout(() => say([{ title: npc.name, lines: [LINES.catRefuses(food)] }]), 0),
            })),
          });
        else if (step === 1) questPages.push({ lines: [looking] });
        else if (step === 2) {
          questPages.push({ title: QUESTS[quest].name, lines: [thanks] });
          void setQuest(quest, 3).then(() => mod.current?.chip.sfx('success'));
        }
      }

      // The DJ runs the RSVP as a conversation (guests only; the couple doesn't RSVP).
      if (npc.topic === 'rsvp' && hhRef.current) {
        if (!questPages.length) return setRsvpOpen(true);
        return say([
          ...questPages,
          {
            lines: [LINES.djBridge],
            actions: [{ label: LINES.djRsvp, run: () => setRsvpOpen(true) }],
          },
        ]);
      }
      if (npc.topic === 'pet') {
        // Their admin-set sayings, the next one each time (remembered per device).
        const kind = npc.id === 'pet-dog' ? 'dog' : 'cat';
        const lines = petsRef.current[kind].sayings;
        const key = `wd-pet-${kind}`;
        let n: number;
        try {
          n = Number(localStorage.getItem(key) ?? 0) || 0;
          localStorage.setItem(key, String((n + 1) % lines.length));
        } catch {
          n = Math.floor(Math.random() * lines.length);
        }
        mod.current?.chip.sfx('pickup');
        return say([...questPages, { title: npc.name, lines: [lines[n % lines.length]!] }]);
      }
      say([...questPages, ...pagesFor(npc.topic, ctx.current.sections, ctx.current.greeting, npc)]);
    },
    [progressRef, setQuest, startMinigame],
  );

  // ------------------------------------------------------------------ chickens
  const onChicken = useCallback(
    (e: Parameters<NonNullable<Parameters<GameMod['startGame']>[1]['onChicken']>>[0]) => {
      if (e.type === 'peck') return toast(TOASTS.peck);
      const p = progressRef.current;
      if (p.chickens.includes(e.id)) return;
      const n = p.chickens.length + 1;
      toast(n >= CHICKEN_IDS.length ? TOASTS.flockHome : TOASTS.chicken(n, CHICKEN_IDS.length));
      void event({ event: 'chicken', id: e.id, ms: e.ms }, (q) => ({
        ...q,
        chickens: [...q.chickens, e.id],
      }));
    },
    [event, progressRef, toast],
  );
  const onChickenRef = useRef(onChicken);
  useEffect(() => {
    onChickenRef.current = onChicken;
  }, [onChicken]);

  // ------------------------------------------------------------------ pickups
  const onPickup = useCallback(
    (pk: Pickup) => {
      const p = progressRef.current;
      if (pk.kind === 'gnome') {
        if (p.gnomes.includes(pk.id)) return;
        toast(TOASTS.gnome(p.gnomes.length + 1, GNOME_IDS.length));
        void event({ event: 'gnome', id: pk.id }, (q) => ({ ...q, gnomes: [...q.gnomes, pk.id] }));
      } else if (pk.kind === 'mushroom') {
        handle.current?.trip();
        toast(TOASTS.mushroom);
        void event({ event: 'mushroom' }, (q) => q);
      } else if (pk.kind === 'fish' || pk.kind === 'carrot' || pk.kind === 'cupcake') {
        const food = pk.kind;
        if (snacksRef.current.includes(food)) return;
        const next = [...snacksRef.current, food];
        snacksRef.current = next;
        setSnacks(next);
        try {
          window.localStorage.setItem(snackKey, JSON.stringify(next));
        } catch {
          // Private mode: the bag empties next visit; nothing breaks.
        }
        toast(TOASTS.snack(food));
      } else {
        const quest = pk.kind as QuestId;
        if ((p.quests[quest] ?? 0) !== 1) return;
        toast(TOASTS.questItem(quest));
        void setQuest(quest, 2);
      }
    },
    [event, progressRef, setQuest, snackKey, toast],
  );

  // ------------------------------------------------------------------ game engine
  // The engine calls back through refs, so it never needs restarting when handlers change.
  const onPickupRef = useRef(onPickup);
  const openDialogRef = useRef(openDialog);
  useEffect(() => {
    onPickupRef.current = onPickup;
    openDialogRef.current = openDialog;
  }, [onPickup, openDialog]);

  useEffect(() => {
    let cancelled = false;
    // "RSVP (the fun way)" from the home page lands here with ?rsvp=1: start at the street with a
    // cryptic hint toward the DJ. Once the household has RSVP'd, every visit starts in the tent.
    const url = new URL(window.location.href);
    const responded = !!hhRef.current?.responded;
    const fun = url.searchParams.get('rsvp') === '1' && !!hhRef.current && !responded;
    if (url.searchParams.has('rsvp')) {
      url.searchParams.delete('rsvp');
      window.history.replaceState(null, '', url);
    }
    import('@wedding/game')
      .then((m) => {
        if (cancelled || !host.current) return;
        mod.current = m;
        handle.current = m.startGame(host.current, {
          controls: controls.current,
          onTalk: (n) => openDialogRef.current(n),
          onHint: (n) => setHint(n),
          onMove: (p) => (pos.current = p),
          onPickup: (pk) => onPickupRef.current(pk),
          ...world.current,
          startAt: responded ? 'tent' : undefined,
          onChicken: (e) => onChickenRef.current(e),
        });
        setLoading(false);
        if (fun && funHintRef.current) toast(funHintRef.current, 9000);
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      handle.current?.destroy();
      handle.current = null;
      mod.current?.chip.setEnabled(false);
    };
  }, [toast]);

  const setDir = useCallback((dx: number, dy: number) => {
    controls.current.dx = dx;
    controls.current.dy = dy;
  }, []);
  const closeOverlay = useCallback(() => setOverlay(null), []);
  const frame = useVisibleViewport();
  const coupleNames = couple.map((c) => c.name).join(' & ');

  return (
    <div ref={frame} className="fixed inset-x-0 top-0 h-dvh touch-none overflow-hidden bg-bg">
      <div ref={host} className="absolute inset-0" aria-label="Game" />

      {!playing && (
        <TopBar
          onExit={onExit}
          report={household ? () => ({ game: { ...pos.current } }) : null}
          sound={sound}
          onToggleSound={toggleSound}
          onEmote={(k) => handle.current?.emote(k)}
          onBackpack={() => setOverlay({ kind: 'backpack' })}
        />
      )}

      {hint && !busy && (
        <span className="pointer-events-none absolute inset-x-0 bottom-36 mx-auto w-fit rounded-full bg-surface/90 px-3 py-1 text-xs text-accent [@media(pointer:fine)]:bottom-6">
          Talk to {hint.name}
        </span>
      )}

      <Toasts toasts={toasts} />

      {(loading || failed) && (
        <div className="absolute inset-0 flex items-center justify-center text-muted">
          {failed
            ? 'The game couldn’t load. The rest of the site works without it.'
            : 'Lighting the lanterns…'}
        </div>
      )}

      {!playing && (
        <TouchControls
          setDir={setDir}
          onA={() => {
            if (dialog) setDialog(advance(dialog));
            else controls.current.action = true;
          }}
        />
      )}

      {playing && mgButtons.length > 0 && (
        <MinigameButtons
          buttons={mgButtons}
          onButton={(b, down) => handle.current?.button(playing, b, down)}
        />
      )}

      {rsvpOpen && hh && (
        <RsvpChat
          initial={hh}
          onSaved={(next) => {
            hhRef.current = next;
            setHh(next);
          }}
          onClose={() => setRsvpOpen(false)}
        />
      )}

      {overlay?.kind === 'board' && (
        <Leaderboard onClose={closeOverlay} {...(overlay.start ? { start: overlay.start } : {})} />
      )}
      {overlay?.kind === 'backpack' && (
        <Backpack
          progress={playerId ? progress : null}
          snacks={snacks}
          onClose={closeOverlay}
          onChangeLook={onChangeLook}
        />
      )}
      {overlay?.kind === 'photo' && (
        <PhotoBooth
          look={look}
          outfit={outfit}
          caption={coupleNames ? `${playerName} · ${coupleNames}` : playerName}
          onClose={closeOverlay}
        />
      )}
      {overlay?.kind === 'cork' && <Corkboard onClose={closeOverlay} />}
      {overlay?.kind === 'trivia' && (
        <Trivia
          guestId={playerId}
          onClose={closeOverlay}
          onResult={(r) => {
            if (r.progress) apply(r.progress);
            if (r.unlocked) mod.current?.chip.sfx('unlock');
          }}
        />
      )}
      {overlay?.kind === 'result' && (
        <MinigameResult
          game={overlay.game}
          score={overlay.score}
          result={overlay.result}
          practice={!playerId}
          onAgain={() => void startMinigame(overlay.game)}
          onBoard={() => setOverlay({ kind: 'board', start: overlay.game })}
          onClose={closeOverlay}
        />
      )}

      {dialog && <DialogBox dialog={dialog} setDialog={setDialog} />}
    </div>
  );
}

/**
 * iPhone Safari can slide its address bar over a full-screen page after an app switch, covering
 * the bottom of the pad. Size the game to the part of the screen that is actually visible, and
 * re-measure whenever that changes (resize, bars moving, coming back to the tab).
 */
function useVisibleViewport() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      el.style.height = `${Math.round(vv?.height ?? window.innerHeight)}px`;
      el.style.top = `${Math.round(vv?.offsetTop ?? 0)}px`;
      if (window.scrollY) window.scrollTo(0, 0);
    };
    fit();
    const later = () => {
      fit();
      // Safari settles its bars a moment after returning; measure again then.
      setTimeout(fit, 350);
    };
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', later);
    window.addEventListener('pageshow', later);
    document.addEventListener('visibilitychange', later);
    return () => {
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
      window.removeEventListener('orientationchange', later);
      window.removeEventListener('pageshow', later);
      document.removeEventListener('visibilitychange', later);
    };
  }, []);
  return ref;
}
