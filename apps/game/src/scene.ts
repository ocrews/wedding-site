import * as Phaser from 'phaser';
import type { AvatarLook } from '@wedding/schema/avatar';
import * as art from './art';
import { chip } from './audio';
import { MeltPipeline, TRIP_MS, tripAmount } from './fx/melt';
import { CHICKEN_HOMES, CHICKEN_IDS, chickenKind, decide, nextDecisionMs } from './chickens';
import { num, PAL, UI } from './theme';
import {
  COOP_GATE,
  COUPLE_SPOTS,
  GNOMES,
  HEIGHT,
  isSolid,
  MUSHROOM,
  NPCS,
  type Npc,
  type Pickup,
  QUEST_ITEMS,
  type QuestKind,
  DECOYS,
  PETS,
  type PetKind,
  scatter,
  SPAWN,
  tentStart,
  TILE,
  tileAt,
  WIDTH,
} from './world';

/** What the world needs to know about the player's progress (which pickups to show). */
export interface WorldProgress {
  gnomes: readonly string[];
  quests: Partial<Record<QuestKind, number>>;
  /** Chickens already in the coop. */
  chickens?: readonly string[] | undefined;
}

/** A ghost drifting around the grounds (a tribute; see @wedding/schema/game GHOSTS). */
export interface GhostCharacter {
  name: string;
  look: AvatarLook;
}

/** Chicken roundup events for the page: one home (with play time since the last), or a peck. */
export type ChickenEvent = { type: 'home'; id: string; ms: number } | { type: 'peck' };

export type Emote = 'wave' | 'dance' | 'cheer' | 'heart';

/** Input shared with the page's on-screen controls (touch D-pad and A button). */
export interface ControlState {
  dx: number;
  dy: number;
  /** Set to true for one "talk" press; the scene clears it. */
  action: boolean;
  /** While true (e.g. a dialog is open) the player can't move. */
  locked: boolean;
}

/** The couple as characters in the world (greeting at the tent, or under the arch). */
export interface CoupleCharacter {
  slot: number;
  name: string;
  look: AvatarLook;
  weddingOutfit: 'suit' | 'dress';
  message: string;
}

/** Another guest's saved character (first name, look, approved message only). */
export interface OtherGuest {
  id: string;
  firstName: string;
  look: AvatarLook;
  message: string | null;
}

export interface SceneHooks {
  controls: ControlState;
  onTalk: (npc: Npc) => void;
  onHint: (npc: Npc | null) => void;
  /** Called after each step (used to attach the position to problem reports). */
  onMove?: ((pos: { x: number; y: number }) => void) | undefined;
  look: AvatarLook;
  /** Wear a wedding outfit (the couple, in wedding mode). */
  outfit?: art.Outfit | undefined;
  couple?: CoupleCharacter[] | undefined;
  others?: OtherGuest[] | undefined;
  weddingMode?: boolean | undefined;
  progress?: WorldProgress | undefined;
  /** Walked onto a gnome, quest item or the mushroom. */
  onPickup?: ((p: Pickup) => void) | undefined;
  /** Start in the tent instead of at the street (households that have RSVP'd). */
  startAt?: 'tent' | undefined;
  ghosts?: GhostCharacter[] | undefined;
  /** Snacks for the cat already in the bag (remembered by the page). */
  snacks?: readonly string[] | undefined;
  /** The pets' display names (set in admin). */
  petNames?: Partial<Record<PetKind, string>> | undefined;
  onChicken?: ((e: ChickenEvent) => void) | undefined;
}

interface LiveChicken {
  id: string;
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
  nextAt: number;
  busy: boolean;
}

interface LivePet {
  id: string;
  kind: PetKind;
  name: string;
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  home: { x: number; y: number };
  nextAt: number;
  /** Following the player until this time (0 = not following). */
  followUntil: number;
  /** Won't notice the player again before this time. */
  coolUntil: number;
  stillSince: number;
  busy: boolean;
}

interface LiveGhost {
  i: number;
  name: string;
  dir: 'down' | 'left' | 'right';
  frame: number;
  img: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

const GHOST_SPEED = 9; // px per second: a slow drift
const GHOST_TALK_PX = 26;
const CHICKEN_KEYS = ['hen', 'skittish', 'rooster'] as const;

const STEP_MS = 150;
const FLAT = new Set<Npc['kind']>(['sign', 'board', 'cornhole', 'jar', 'bonfire', 'cork']);

const GROUND_OF: Record<string, string> = {
  ',': 'meadow',
  '.': 'lawn',
  '=': 'path',
  ':': 'gravel',
  '#': 'road',
  t: 'tent-floor',
  d: 'tent-floor',
  P: 'tent-floor',
  K: 'tent-floor',
  '~': 'water',
  k: 'water',
  h: 'gravel',
  r: 'gravel',
};

function groundFor(c: string, x: number): string {
  if (c === '*') return x < 38 ? 'meadow-flowers' : 'flowers';
  return GROUND_OF[c] ?? (x < 38 ? 'meadow' : 'lawn');
}

type Group = { x: number; y: number; w: number; h: number; tiles: [number, number][] };

/** Connected groups of the given tile characters (4-way), as bounding boxes. */
function components(chars: string): Group[] {
  const seen = new Set<string>();
  const out: Group[] = [];
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      if (!chars.includes(tileAt(x, y)!) || seen.has(`${x},${y}`)) continue;
      const tiles: [number, number][] = [];
      const q: [number, number][] = [[x, y]];
      seen.add(`${x},${y}`);
      while (q.length) {
        const [cx, cy] = q.pop()!;
        tiles.push([cx, cy]);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          const k = `${nx},${ny}`;
          if (!seen.has(k) && chars.includes(tileAt(nx, ny) ?? '_')) {
            seen.add(k);
            q.push([nx, ny]);
          }
        }
      }
      const xs = tiles.map((t) => t[0]);
      const ys = tiles.map((t) => t[1]);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      out.push({
        x: minX,
        y: minY,
        w: Math.max(...xs) - minX + 1,
        h: Math.max(...ys) - minY + 1,
        tiles,
      });
    }
  return out;
}

function stamp(
  ctx: art.Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  draw: (c: art.Ctx) => void,
) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingEnabled = false;
  draw(c);
  ctx.drawImage(cv, x, y);
}

/** Anyone the player can talk to: fixed NPCs plus the couple. */
type Talker = Npc & { message?: string };

export class WorldScene extends Phaser.Scene {
  private hooks!: SceneHooks;
  private player!: Phaser.GameObjects.Image;
  private pos = { ...SPAWN };
  private facing: art.Dir = 'left';
  private moving = false;
  private frame = 0;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private hintIcon!: Phaser.GameObjects.Text;
  private hinted: Talker | null = null;
  private talkers: Talker[] = [];
  private occupied = new Set<string>();
  private pickups = new Map<
    string,
    { p: Pickup; img: Phaser.GameObjects.Image; spark: Phaser.GameObjects.Image }
  >();
  private progress: WorldProgress = { gnomes: [], quests: {} };
  private emoting = false;
  private tripStart = -1;
  private tripReduced = false;
  private chickens = new Map<string, LiveChicken>();
  /** Play time toward the next chicken (counts while chasing, not while idle or in dialogs). */
  private chickenMs = 0;
  private chasing = false;
  private ghosts: LiveGhost[] = [];
  private ghostTalker: Talker | null = null;
  private reduced = false;
  /** Snacks picked up for the cat: in the bag for good (the page remembers them). */
  private snacks = new Set<string>();
  private pets: LivePet[] = [];

  constructor() {
    super('world');
  }

  init(data: SceneHooks) {
    this.hooks = data;
    if (data.progress) this.progress = data.progress;
    this.snacks = new Set(data.snacks ?? []);
    this.reduced =
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (data.startAt === 'tent') {
      const at = tentStart();
      this.pos = { x: at.x, y: at.y };
      this.facing = at.facing;
    }
  }

  private canvasTexture(key: string, w: number, h: number, draw: (c: art.Ctx) => void) {
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.createCanvas(key, w, h)!;
    const c = tex.getContext();
    c.imageSmoothingEnabled = false;
    // Draw on a scratch canvas first: outline() reads pixels back.
    stamp(c, 0, 0, w, h, draw);
    tex.refresh();
    return key;
  }

  private placeCharacter(key: string, x: number, y: number) {
    return this.add
      .image(x * TILE, (y + 1) * TILE, key)
      .setOrigin(0, 1)
      .setDepth(10 + y);
  }

  create() {
    const W = WIDTH * TILE;
    const H = HEIGHT * TILE;

    // --- static world image: ground, buildings, props, trees (drawn once)
    this.canvasTexture('world', W, H, (ctx) => {
      for (let y = 0; y < HEIGHT; y++)
        for (let x = 0; x < WIDTH; x++)
          stamp(ctx, x * TILE, y * TILE, TILE, TILE, (c) =>
            art.GROUND[groundFor(tileAt(x, y)!, x)]!(c, ((x * 31 + y * 17) % 4) + 1),
          );
      for (let y = 0; y < H; y += 12) art.px(ctx, 62 * TILE + 15, y, art.PAL.roadLine, 2, 6);
      const each = (chars: string, draw: (c: art.Ctx, g: Group) => void) => {
        for (const g of components(chars))
          stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) => draw(c, g));
      };
      const tiles = (ch: string, draw: (c: art.Ctx) => void) => {
        for (let y = 0; y < HEIGHT; y++)
          for (let x = 0; x < WIDTH; x++)
            if (tileAt(x, y) === ch) stamp(ctx, x * TILE, y * TILE, TILE, TILE, draw);
      };
      tiles('F', art.fence);
      each('RD', (c, g) => art.farmhouse(c, g.w, g.h));
      each('r', (c, g) => art.barn(c, g.w, g.h, g.w * g.h < 20));
      each('S', (c, g) => art.shed(c, g.w, g.h));
      each('CG', (c, g) => {
        const gate = g.tiles.find(([x, y]) => tileAt(x, y) === 'G');
        art.coop(c, g.w, g.h, gate ? gate[0] - g.x : 1);
      });
      each('o', (c, g) => art.pool(c, g.w, g.h));
      each('A', (c, g) => art.arch(c, g.w));
      each('K', (c, g) => art.djBooth(c, g.w));
      tiles('k', art.dock);
      tiles('h', art.hayBale);
      tiles('b', art.barrel);
      tiles('c', art.chair);
      tiles('l', art.logBench);
      each('T', (c, g) => art.tree(c, g.w, g.h, g.x * 7 + g.y));
      // Old trees are 2×2 each; ones that touch still draw as separate trees.
      for (const g of components('Y')) {
        const left = new Set(g.tiles.map(([x, y]) => `${x},${y}`));
        for (const [x, y] of [...g.tiles].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
          if (!left.has(`${x},${y}`)) continue;
          for (const k of [`${x},${y}`, `${x + 1},${y}`, `${x},${y + 1}`, `${x + 1},${y + 1}`])
            left.delete(k);
          stamp(ctx, x * TILE, y * TILE, 2 * TILE, 2 * TILE, (c) =>
            art.deadTree(c, 2, 2, x * 7 + y),
          );
        }
      }
    });
    this.add.image(0, 0, 'world').setOrigin(0);

    // --- dance floor: colours slowly cycle (~0.7 s per step; never a strobe)
    const dance = components('d')[0];
    if (dance) {
      for (let phase = 0; phase < 4; phase++)
        this.canvasTexture(`dance${phase}`, dance.w * TILE, dance.h * TILE, (c) => {
          for (let y = 0; y < dance.h; y++)
            for (let x = 0; x < dance.w; x++)
              stamp(c, x * TILE, y * TILE, TILE, TILE, (t) => art.danceTile(t, phase + x + y));
        });
      const floor = this.add.image(dance.x * TILE, dance.y * TILE, 'dance0').setOrigin(0);
      let phase = 0;
      this.time.addEvent({
        delay: 700,
        loop: true,
        callback: () => floor.setTexture(`dance${(phase = (phase + 1) % 4)}`),
      });
    }

    // --- tent poles + string lights (drawn above characters for a sense of height)
    this.canvasTexture('pole', TILE, TILE, art.tentPole);
    const poles: [number, number][] = [];
    for (let y = 0; y < HEIGHT; y++)
      for (let x = 0; x < WIDTH; x++) if (tileAt(x, y) === 'P') poles.push([x, y]);
    for (const [x, y] of poles)
      this.add
        .image(x * TILE, y * TILE, 'pole')
        .setOrigin(0)
        .setDepth(10 + y);
    if (poles.length) {
      const xs = poles.map((p) => p[0]);
      const ys = poles.map((p) => p[1]);
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs);
      const y0 = Math.min(...ys);
      const y1 = Math.max(...ys);
      this.canvasTexture('lights', (x1 - x0 + 1) * TILE, (y1 - y0 + 1) * TILE, (c) => {
        const at = (p: [number, number]): [number, number] => [
          (p[0] - x0) * TILE + 8,
          (p[1] - y0) * TILE + 4,
        ];
        const line = (a: [number, number], b: [number, number], seed: number) =>
          art.stringLights(c, ...at(a), ...at(b), seed);
        const edge = (k: 0 | 1, v: number) =>
          poles.filter((p) => p[k] === v).sort((a, b) => a[1 - k]! - b[1 - k]!);
        for (const e of [edge(1, y0), edge(1, y1), edge(0, x0), edge(0, x1)])
          for (let i = 0; i < e.length - 1; i++) line(e[i]!, e[i + 1]!, i * 13 + 1);
        line([x0, y0], [x1, y1], 3);
        line([x1, y0], [x0, y1], 5);
      });
      this.add
        .image(x0 * TILE, y0 * TILE, 'lights')
        .setOrigin(0)
        .setDepth(100);
    }

    // --- NPCs
    this.talkers = [...NPCS];
    NPCS.forEach((n, i) => {
      const key = `npc-${n.id}`;
      const flat: Partial<Record<Npc['kind'], (c: art.Ctx) => void>> = {
        sign: art.signpost,
        board: art.scoreboard,
        cornhole: art.cornholeBoard,
        jar: art.fireflyJar,
        bonfire: art.bonfire,
        cork: art.corkboard,
      };
      const drawFlat = flat[n.kind];
      if (drawFlat) {
        this.canvasTexture(key, TILE, TILE, drawFlat);
        this.add
          .image(n.x * TILE, n.y * TILE, key)
          .setOrigin(0)
          .setDepth(10 + n.y);
        if (n.kind === 'bonfire') {
          // Warm light that breathes slowly (a 2.4 s fade, never a flicker).
          const glow = this.add
            .circle(n.x * TILE + 8, n.y * TILE + 9, 22, num(PAL.flame), 0.14)
            .setDepth(9 + n.y)
            .setBlendMode(Phaser.BlendModes.ADD);
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            this.tweens.add({
              targets: glow,
              alpha: 0.24,
              scale: 1.1,
              duration: 2400,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.inOut',
            });
        }
        return;
      }
      if (n.kind === 'booth') {
        this.canvasTexture(key, art.CHAR_W, art.CHAR_H, art.photoBooth);
        this.placeCharacter(key, n.x, n.y);
        return;
      }
      this.canvasTexture(key, art.CHAR_W, art.CHAR_H, (c) =>
        n.kind === 'owl' ? art.owl(c) : art.character(c, art.npcLook(i * 5 + 3), 'down', 0),
      );
      const s = this.placeCharacter(key, n.x, n.y);
      this.tweens.add({
        targets: s,
        y: s.y - 1,
        duration: 650 + i * 40,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      });
    });

    // --- the couple: greeting at the tent, or under the arch in wedding mode
    const spots = this.hooks.weddingMode ? COUPLE_SPOTS.arch : COUPLE_SPOTS.tent;
    (this.hooks.couple ?? []).forEach((m, i) => {
      const spot = spots[i % spots.length]!;
      const key = `couple-${m.slot}`;
      const outfit: art.Outfit = this.hooks.weddingMode ? { wedding: m.weddingOutfit } : {};
      this.canvasTexture(key, art.CHAR_W, art.CHAR_H, (c) =>
        art.character(c, m.look, 'down', 0, outfit),
      );
      const s = this.placeCharacter(key, spot.x, spot.y);
      this.tweens.add({
        targets: s,
        y: s.y - 1,
        duration: 700 + i * 60,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.inOut',
      });
      this.occupied.add(`${spot.x},${spot.y}`);
      this.talkers.push({
        id: key,
        name: m.name,
        x: spot.x,
        y: spot.y,
        topic: 'couple',
        kind: 'person',
        message: m.message,
      });
    });

    // --- other guests' characters, scattered around the grounds
    const others = this.hooks.others ?? [];
    const placed = scatter(others.map((o) => o.id));
    const facings: art.Dir[] = ['down', 'left', 'right', 'down'];
    others.forEach((o, i) => {
      const spot = placed.get(o.id);
      if (!spot) return;
      const key = `guest-${i}`;
      const facing = facings[(spot.x + spot.y) % facings.length]!;
      this.canvasTexture(key, art.CHAR_W, art.CHAR_H, (c) => art.character(c, o.look, facing, 0));
      this.placeCharacter(key, spot.x, spot.y);
      this.occupied.add(`${spot.x},${spot.y}`);
      this.talkers.push({
        id: key,
        name: o.firstName,
        x: spot.x,
        y: spot.y,
        topic: 'guest',
        kind: 'person',
        ...(o.message ? { message: o.message } : {}),
      });
    });

    // --- pickups: gnomes, quest items, the mushroom (walk onto them)
    this.canvasTexture('pk-gnome', TILE, TILE, art.gnome);
    this.canvasTexture('pk-mushroom', TILE, TILE, art.mushroom);
    for (const k of [
      'lantern',
      'record',
      'apple',
      'bone',
      'cheese',
      'fish',
      'carrot',
      'cupcake',
    ] as const)
      this.canvasTexture(`pk-${k}`, TILE, TILE, (c) => art.questItem(c, k));
    this.canvasTexture('pk-spark', 5, 5, (c) => {
      art.px(c, 2, 0, art.PAL.white, 1, 5);
      art.px(c, 0, 2, art.PAL.white, 5, 1);
      art.px(c, 2, 2, art.PAL.goldLight);
    });
    let n = 0;
    for (const p of [...GNOMES, ...Object.values(QUEST_ITEMS), MUSHROOM, ...DECOYS]) {
      const img = this.add
        .image(p.x * TILE, p.y * TILE, `pk-${p.kind}`)
        .setOrigin(0)
        .setDepth(9 + p.y);
      const spark = this.add
        .image(p.x * TILE + 12, p.y * TILE + 2, 'pk-spark')
        .setDepth(9.5 + p.y)
        .setAlpha(0);
      // Gentle bob and a twinkle so things to pick up stand out from the scenery.
      if (!this.reduced) {
        const delay = (n++ % 7) * 180;
        this.tweens.add({
          targets: img,
          y: img.y - 2,
          duration: 650,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
          delay,
        });
        this.tweens.add({
          targets: spark,
          alpha: 1,
          duration: 300,
          yoyo: true,
          repeat: -1,
          repeatDelay: 1800,
          delay: delay * 3,
        });
      }
      this.pickups.set(p.id, { p, img, spark });
    }
    this.refreshPickups();
    for (const k of ['wave', 'dance', 'cheer', 'heart'] as const)
      this.canvasTexture(`emote-${k}`, 12, 12, (c) => art.emoteIcon(c, k));

    this.createChickens();
    this.createGhosts();
    this.createPets();

    // --- player
    for (const d of art.DIRS)
      for (const f of [0, 1, 2])
        this.canvasTexture(`hero-${d}-${f}`, art.CHAR_W, art.CHAR_H, (c) =>
          art.character(c, this.hooks.look, d, f, this.hooks.outfit),
        );
    this.player = this.placeCharacter(`hero-${this.facing}-0`, this.pos.x, this.pos.y);
    this.hintIcon = this.add
      .text(0, 0, '!', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: UI.great,
        stroke: UI.outline,
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(200)
      .setVisible(false)
      .setResolution(4);

    // --- camera
    const cam = this.cameras.main;
    cam.setBounds(0, 0, W, H);
    cam.startFollow(this.player, true, 0.2, 0.2, -TILE / 2, TILE / 2);
    cam.setRoundPixels(true);
    const fit = () => {
      const { width, height } = this.scale.gameSize;
      cam.setZoom(Math.max(2, Math.floor(Math.min(width, height) / (14 * TILE))));
    };
    fit();
    this.scale.on('resize', fit);

    // --- keyboard
    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,SPACE,E,ENTER') as Record<
      string,
      Phaser.Input.Keyboard.Key
    >;
    kb.on('keydown-SPACE', () => this.talk());
    kb.on('keydown-E', () => this.talk());
    kb.on('keydown-ENTER', () => this.talk());
    // Never swallow keystrokes: the page has text inputs (RSVP chat, dialogs).
    kb.disableGlobalCapture();
    this.updateHint();
  }

  // ------------------------------------------------------------------ chickens

  private createChickens() {
    for (const k of CHICKEN_KEYS)
      for (const f of [0, 1] as const)
        this.canvasTexture(`chicken-${k}-${f}`, TILE, TILE, (c) => art.chicken(c, k, f));
    const home = new Set(this.progress.chickens ?? []);
    for (const id of CHICKEN_IDS) {
      if (home.has(id)) continue;
      const at = CHICKEN_HOMES[id]!;
      const img = this.add
        .image(at.x * TILE, at.y * TILE, `chicken-${chickenKind(id)}-0`)
        .setOrigin(0)
        .setDepth(10 + at.y);
      this.chickens.set(id, {
        id,
        x: at.x,
        y: at.y,
        img,
        nextAt: Math.random() * 2000,
        busy: false,
      });
    }
  }

  private chickenAt(x: number, y: number) {
    for (const c of this.chickens.values()) if (c.x === x && c.y === y) return c;
    return null;
  }

  private updateChickens(time: number, delta: number) {
    if (!this.chickens.size) return;
    const visible = typeof document === 'undefined' || document.visibilityState === 'visible';
    if (this.chasing && visible && !this.hooks.controls.locked) this.chickenMs += delta;
    const open = (x: number, y: number) =>
      !isSolid(x, y, this.occupied) &&
      !this.chickenAt(x, y) &&
      !(x === this.pos.x && y === this.pos.y);
    for (const c of this.chickens.values()) {
      if (c.busy || time < c.nextAt) continue;
      const move = decide(c.id, c, this.pos, open, COOP_GATE, Math.random);
      const d = Math.abs(c.x - this.pos.x) + Math.abs(c.y - this.pos.y);
      const scared = move.kind !== 'stay' && d <= 4;
      if (scared) this.chasing = true;
      c.nextAt = time + nextDecisionMs(c.id, scared && move.kind !== 'peck', Math.random);
      if (move.kind === 'peck') {
        this.peck(c);
        c.nextAt = time + 900;
      } else if (move.kind === 'move') this.stepChicken(c, move.to.x, move.to.y, move.home);
    }
  }

  private stepChicken(c: LiveChicken, x: number, y: number, home: boolean) {
    const kind = chickenKind(c.id);
    if (x !== c.x) c.img.setFlipX(x < c.x);
    c.x = x;
    c.y = y;
    c.busy = true;
    c.img.setTexture(`chicken-${kind}-1`).setDepth(10 + y);
    this.tweens.add({
      targets: c.img,
      x: x * TILE,
      y: y * TILE,
      duration: 150,
      onComplete: () => {
        c.img.setTexture(`chicken-${kind}-0`);
        c.busy = false;
        if (home) this.chickenHome(c);
      },
    });
  }

  private chickenHome(c: LiveChicken) {
    this.chickens.delete(c.id);
    c.busy = true;
    chip.sfx('success');
    this.tweens.add({
      targets: c.img,
      y: c.img.y - 6,
      alpha: 0,
      duration: 400,
      onComplete: () => c.img.destroy(),
    });
    const ms = Math.round(this.chickenMs);
    this.chickenMs = 0;
    this.chasing = false;
    this.progress = {
      ...this.progress,
      chickens: [...(this.progress.chickens ?? []), c.id],
    };
    this.hooks.onChicken?.({ type: 'home', id: c.id, ms });
  }

  /** The cornered rooster pecks: a hop back if there's room, and a squawk. */
  private peck(c: LiveChicken) {
    chip.sfx('hit');
    this.tweens.add({ targets: c.img, y: c.img.y - 4, duration: 90, yoyo: true });
    const bx = this.pos.x + Math.sign(this.pos.x - c.x);
    const by = this.pos.y + Math.sign(this.pos.y - c.y);
    if (!this.moving && !isSolid(bx, by, this.occupied) && !this.chickenAt(bx, by)) {
      this.moving = true;
      this.pos = { x: bx, y: by };
      this.player.setDepth(10 + by);
      this.tweens.add({
        targets: this.player,
        x: bx * TILE,
        y: (by + 1) * TILE,
        duration: 120,
        onComplete: () => {
          this.moving = false;
          this.updateHint();
        },
      });
    }
    this.hooks.onChicken?.({ type: 'peck' });
  }

  // ------------------------------------------------------------------ ghosts

  private createGhosts() {
    const list = this.hooks.ghosts ?? [];
    const W = WIDTH * TILE;
    const H = HEIGHT * TILE;
    list.slice(0, 2).forEach((g, i) => {
      for (const dir of ['down', 'left', 'right'] as const)
        for (let f = 0; f < 4; f++)
          this.canvasTexture(`ghost-${i}-${dir}-${f}`, art.GHOST_W, art.GHOST_H, (c) =>
            art.ghostCharacter(c, g.look, dir, f),
          );
      // Start somewhere pleasant: one by the pond, one by the bonfire.
      const [sx, sy] = i === 0 ? [W * 0.72, H * 0.12] : [W * 0.15, H * 0.4];
      const glow = this.add
        .circle(sx, sy, 10, 0xffffff, 0.08)
        .setDepth(149)
        .setBlendMode(Phaser.BlendModes.ADD);
      const img = this.add
        .image(sx, sy, `ghost-${i}-down-0`)
        .setOrigin(0.5, 0.55)
        .setDepth(150)
        .setAlpha(0.8);
      this.ghosts.push({
        i,
        name: g.name,
        dir: 'down',
        frame: 0,
        img,
        glow,
        x: sx,
        y: sy,
        tx: sx,
        ty: sy,
      });
    });
    if (this.ghosts.length)
      this.time.addEvent({
        delay: 260,
        loop: true,
        callback: () => {
          for (const g of this.ghosts) {
            if (!this.reduced) g.frame = (g.frame + 1) % 4;
            g.img.setTexture(`ghost-${g.i}-${g.dir}-${g.frame}`);
          }
        },
      });
  }

  private updateGhosts(time: number, delta: number) {
    if (!this.ghosts.length) return;
    const W = WIDTH * TILE;
    const H = HEIGHT * TILE;
    const px = this.pos.x * TILE + TILE / 2;
    const py = this.pos.y * TILE + TILE / 2;
    for (const g of this.ghosts) {
      const near = Math.hypot(g.x - px, g.y - py) < 48;
      if (!near) {
        const dx = g.tx - g.x;
        const dy = g.ty - g.y;
        const d = Math.hypot(dx, dy);
        if (d < 4) {
          // Pick somewhere new, not too far: they meander rather than cross the map.
          g.tx = Phaser.Math.Clamp(g.x + (Math.random() - 0.5) * 22 * TILE, TILE, W - TILE * 4);
          g.ty = Phaser.Math.Clamp(g.y + (Math.random() - 0.5) * 16 * TILE, TILE * 2, H - TILE);
        } else {
          const step = (GHOST_SPEED * delta) / 1000;
          g.x += (dx / d) * step;
          g.y += (dy / d) * step;
          g.dir = Math.abs(dx) > Math.abs(dy) * 0.6 ? (dx < 0 ? 'left' : 'right') : 'down';
        }
      } else g.dir = 'down'; // turn to face you
      const bob = this.reduced ? 0 : Math.sin(time / 700 + g.i * 2) * 2;
      g.img.setPosition(Math.round(g.x), Math.round(g.y + bob));
      g.glow.setPosition(Math.round(g.x), Math.round(g.y + bob));
    }
  }

  /** The ghost close enough to talk to, as a talker. */
  private ghostNearby(): Talker | null {
    const px = this.pos.x * TILE + TILE / 2;
    const py = this.pos.y * TILE + TILE / 2;
    const g = this.ghosts.find((h) => Math.hypot(h.x - px, h.y - py) < GHOST_TALK_PX);
    if (!g) return null;
    const id = `ghost-${g.i}`;
    if (this.ghostTalker?.id !== id)
      this.ghostTalker = {
        id,
        name: g.name,
        x: Math.round((g.x - TILE / 2) / TILE),
        y: Math.round((g.y - TILE / 2) / TILE),
        topic: 'ghost',
        kind: 'ghost',
      };
    return this.ghostTalker;
  }

  // ------------------------------------------------------------------ pets

  private createPets() {
    for (const def of PETS) {
      for (const pose of ['walk0', 'walk1', 'sit', 'rest'] as const) {
        const [w, h] = art.PET_SIZE[def.kind][pose];
        this.canvasTexture(`pet-${def.kind}-${pose}`, w, h, (c) => art.pet(c, def.kind, pose));
      }
      const img = this.add
        .image(def.home.x * TILE + TILE / 2, (def.home.y + 1) * TILE, `pet-${def.kind}-rest`)
        .setOrigin(0.5, 1)
        .setDepth(10 + def.home.y);
      this.pets.push({
        id: def.id,
        kind: def.kind,
        name: this.hooks.petNames?.[def.kind] ?? (def.kind === 'dog' ? 'The pup' : 'The cat'),
        img,
        x: def.home.x,
        y: def.home.y,
        home: { ...def.home },
        nextAt: 0,
        followUntil: 0,
        coolUntil: 0,
        stillSince: 0,
        busy: false,
      });
    }
  }

  /** One step for a pet along the shortest open path to `to` (people and chickens in the way). */
  private petStep(p: LivePet, to: { x: number; y: number }) {
    const key = (x: number, y: number) => `${x},${y}`;
    const blocked = (x: number, y: number) =>
      isSolid(x, y, this.occupied) ||
      !!this.chickenAt(x, y) ||
      (x === this.pos.x && y === this.pos.y) ||
      this.pets.some((o) => o !== p && o.x === x && o.y === y);
    const prev = new Map<string, string | null>([[key(p.x, p.y), null]]);
    const q: [number, number][] = [[p.x, p.y]];
    let found: string | null = null;
    for (let i = 0; i < q.length && i < 600; i++) {
      const [x, y] = q[i]!;
      if (Math.abs(x - to.x) + Math.abs(y - to.y) <= 1 && (x !== p.x || y !== p.y)) {
        found = key(x, y);
        break;
      }
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (prev.has(key(nx, ny)) || blocked(nx, ny)) continue;
        prev.set(key(nx, ny), key(x, y));
        q.push([nx, ny]);
      }
    }
    if (!found) return false;
    let k = found;
    while (prev.get(k) !== key(p.x, p.y)) k = prev.get(k)!;
    const [nx, ny] = k.split(',').map(Number) as [number, number];
    this.movePet(p, nx, ny);
    return true;
  }

  private movePet(p: LivePet, x: number, y: number) {
    if (x !== p.x) p.img.setFlipX(x < p.x);
    p.x = x;
    p.y = y;
    p.busy = true;
    p.img.setTexture(`pet-${p.kind}-walk${p.img.texture.key.endsWith('walk0') ? 1 : 0}`);
    p.img.setDepth(10 + y);
    this.tweens.add({
      targets: p.img,
      x: x * TILE + TILE / 2,
      y: (y + 1) * TILE,
      duration: 230,
      onComplete: () => {
        p.busy = false;
        p.stillSince = this.time.now;
      },
    });
  }

  private updatePets(time: number) {
    for (const p of this.pets) {
      if (p.busy) continue;
      // Sit after a moment still; curl up after a while.
      const still = time - p.stillSince;
      const pose = still > 9000 ? 'rest' : still > 1200 ? 'sit' : null;
      if (pose && !p.img.texture.key.endsWith(pose)) p.img.setTexture(`pet-${p.kind}-${pose}`);
      if (time < p.nextAt || this.hooks.controls.locked) continue;
      const d = Math.abs(p.x - this.pos.x) + Math.abs(p.y - this.pos.y);
      // Coming close: the dog always tags along for a bit; the cat only sometimes (he's a cat).
      if (!p.followUntil && d <= 3 && time >= p.coolUntil) {
        if (p.kind === 'dog' || Math.random() < 0.5) p.followUntil = time + 10_000;
        else p.coolUntil = time + 15_000;
      }
      if (p.followUntil && time > p.followUntil) {
        p.followUntil = 0;
        p.coolUntil = time + 20_000;
      }
      p.nextAt = time + (p.followUntil ? 260 : 1800 + Math.random() * 2500);
      if (p.followUntil) {
        if (d > 1) this.petStep(p, this.pos);
        continue;
      }
      const fromHome = Math.abs(p.x - p.home.x) + Math.abs(p.y - p.home.y);
      if (fromHome > 3) {
        p.nextAt = time + 300;
        if (!this.petStep(p, p.home)) {
          // Truly stuck: pop home (rare; e.g. boxed in by guests).
          p.x = p.home.x;
          p.y = p.home.y;
          p.img.setPosition(p.x * TILE + TILE / 2, (p.y + 1) * TILE);
        }
      } else if (Math.random() < 0.35) {
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const;
        const [dx, dy] = dirs[Math.floor(Math.random() * 4)]!;
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (
          Math.abs(nx - p.home.x) + Math.abs(ny - p.home.y) <= 3 &&
          !isSolid(nx, ny, this.occupied) &&
          !this.chickenAt(nx, ny) &&
          !(nx === this.pos.x && ny === this.pos.y)
        )
          this.movePet(p, nx, ny);
      }
    }
  }

  /** A pet right next to the player, as a talker. */
  private petNearby(): Talker | null {
    const p = this.pets.find((q) => Math.abs(q.x - this.pos.x) + Math.abs(q.y - this.pos.y) === 1);
    if (!p) return null;
    return { id: p.id, name: p.name, x: p.x, y: p.y, topic: 'pet', kind: 'pet' };
  }

  /** Show only pickups that are still there for this player. */
  private refreshPickups() {
    for (const { p, img, spark } of this.pickups.values()) {
      let show = true;
      if (p.kind === 'gnome') show = !this.progress.gnomes.includes(p.id);
      else if (DECOYS.some((d) => d.id === p.id))
        show = !this.snacks.has(p.id); // lying around from the start
      else if (p.kind !== 'mushroom') show = this.progress.quests[p.kind as QuestKind] === 1;
      img.setVisible(show);
      spark.setVisible(show);
    }
  }

  setProgress(p: WorldProgress) {
    this.progress = p;
    this.refreshPickups();
    // Herded on another device: send them home here too.
    for (const id of p.chickens ?? []) {
      const c = this.chickens.get(id);
      if (!c) continue;
      this.chickens.delete(id);
      c.img.destroy();
    }
  }

  private checkPickup() {
    for (const { p, img, spark } of this.pickups.values()) {
      if (!img.visible || p.x !== this.pos.x || p.y !== this.pos.y) continue;
      if (DECOYS.some((d) => d.id === p.id)) this.snacks.add(p.id);
      if (p.kind !== 'mushroom') {
        img.setVisible(false);
        spark.setVisible(false);
      }
      chip.sfx('pickup');
      this.tweens.add({ targets: this.player, y: this.player.y - 3, duration: 90, yoyo: true });
      this.hooks.onPickup?.(p);
    }
  }

  /**
   * The mushroom: a melting rainbow shader over the world for about a minute.
   * Returns false without WebGL (the page then falls back to a CSS colour shift).
   */
  trip(reduced: boolean): boolean {
    if (this.renderer.type !== Phaser.WEBGL) return false;
    const cam = this.cameras.main;
    if (!this.melt()) {
      const r = this.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
      if (!r.pipelines.getPostPipeline('Melt')) r.pipelines.addPostPipeline('Melt', MeltPipeline);
      cam.setPostPipeline('Melt');
    }
    this.tripStart = this.time.now;
    this.tripReduced = reduced;
    return true;
  }

  /** The camera's melt effect, if attached (Phaser returns an array, possibly empty). */
  private melt(): MeltPipeline | undefined {
    const fx = this.cameras.main.getPostPipeline('Melt');
    return (Array.isArray(fx) ? fx[0] : fx) as MeltPipeline | undefined;
  }

  private updateTrip() {
    if (this.tripStart < 0) return;
    const cam = this.cameras.main;
    const melt = this.melt();
    const t = this.time.now - this.tripStart;
    if (t >= TRIP_MS || !melt) {
      cam.removePostPipeline('Melt');
      this.tripStart = -1;
      return;
    }
    melt.amount = tripAmount(t, this.tripReduced);
  }

  /** A little speech-bubble emote above the player, with a hop or a spin. */
  emote(kind: Emote) {
    if (this.emoting || !this.player) return;
    this.emoting = true;
    const bubble = this.add
      .image(this.player.x + 8, this.player.y - art.CHAR_H + 2, `emote-${kind}`)
      .setOrigin(0.5, 1)
      .setDepth(300);
    this.tweens.add({ targets: bubble, y: bubble.y - 3, duration: 300, yoyo: true, repeat: 2 });
    if (kind === 'dance') {
      const order: art.Dir[] = [
        'down',
        'left',
        'up',
        'right',
        'down',
        'left',
        'up',
        'right',
        'down',
      ];
      order.forEach((d, i) =>
        this.time.delayedCall(i * 140, () => this.player.setTexture(`hero-${d}-${i % 2 ? 1 : 2}`)),
      );
    } else {
      this.tweens.add({
        targets: this.player,
        y: this.player.y - (kind === 'cheer' ? 5 : 2),
        duration: 140,
        yoyo: true,
        repeat: kind === 'cheer' ? 2 : 1,
      });
    }
    this.time.delayedCall(1500, () => {
      bubble.destroy();
      this.player.setTexture(`hero-${this.facing}-0`);
      this.emoting = false;
    });
  }

  private faced(): Talker | null {
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[this.facing];
    return (
      this.talkers.find((n) => n.x === this.pos.x + d[0]! && n.y === this.pos.y + d[1]!) ?? null
    );
  }

  private nearby(): Talker | null {
    return (
      this.faced() ??
      this.petNearby() ??
      this.ghostNearby() ??
      this.talkers.find((n) => Math.abs(n.x - this.pos.x) + Math.abs(n.y - this.pos.y) === 1) ??
      null
    );
  }

  private updateHint() {
    const n = this.nearby();
    if (n !== this.hinted) {
      this.hinted = n;
      this.hooks.onHint(n);
    }
    this.hintIcon.setVisible(!!n);
    const ghost = n?.kind === 'ghost' ? this.ghosts.find((g) => `ghost-${g.i}` === n.id) : null;
    const pet = n?.kind === 'pet' ? this.pets.find((q) => q.id === n.id) : null;
    if (ghost) this.hintIcon.setPosition(ghost.x, ghost.y - 25);
    else if (pet) this.hintIcon.setPosition(pet.img.x, pet.img.y - pet.img.height - 3);
    else if (n)
      this.hintIcon.setPosition(
        n.x * TILE + TILE / 2,
        n.y * TILE - (FLAT.has(n.kind) ? 1 : n.kind === 'booth' ? 13 : 9),
      );
  }

  private talk() {
    if (this.hooks.controls.locked || this.moving) return;
    const n = this.nearby();
    if (!n) return;
    if (n.kind === 'ghost' && n.x === this.pos.x && n.y === this.pos.y) this.facing = 'up';
    else if (n.x < this.pos.x) this.facing = 'left';
    else if (n.x > this.pos.x) this.facing = 'right';
    else if (n.y < this.pos.y) this.facing = 'up';
    else this.facing = 'down';
    this.player.setTexture(`hero-${this.facing}-0`);
    this.hooks.onTalk(n);
  }

  override update(time: number, delta: number) {
    this.updateTrip();
    this.updateChickens(time, delta);
    this.updatePets(time);
    this.updateGhosts(time, delta);
    if (!this.moving) this.updateHint();
    const ctl = this.hooks.controls;
    if (ctl.action) {
      ctl.action = false;
      this.talk();
    }
    // Standing still: a slow breathing bob (one pixel, from the feet up).
    if (!this.moving && !this.reduced)
      this.player.setScale(1, Math.floor(time / 700) % 2 ? (art.CHAR_H - 1) / art.CHAR_H : 1);
    if (this.moving || ctl.locked || this.emoting) return;
    const typing = document.activeElement?.matches?.('input, textarea, select, [contenteditable]');
    const k = this.keys;
    let dx = ctl.dx;
    let dy = ctl.dy;
    if (!typing) {
      if (k.LEFT!.isDown || k.A!.isDown) dx = -1;
      else if (k.RIGHT!.isDown || k.D!.isDown) dx = 1;
      else if (k.UP!.isDown || k.W!.isDown) dy = -1;
      else if (k.DOWN!.isDown || k.S!.isDown) dy = 1;
    }
    if (!dx && !dy) return;
    if (dx && dy) dy = 0;
    this.facing = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down';
    const nx = this.pos.x + dx;
    const ny = this.pos.y + dy;
    if (isSolid(nx, ny, this.occupied) || this.chickenAt(nx, ny)) {
      this.player.setTexture(`hero-${this.facing}-0`);
      this.updateHint();
      return;
    }
    this.moving = true;
    this.frame = this.frame === 1 ? 2 : 1;
    this.player.setTexture(`hero-${this.facing}-${this.frame}`).setScale(1);
    // Four-beat walk: stride, pass (standing frame), other stride, pass.
    const facing = this.facing;
    this.time.delayedCall(STEP_MS / 2, () => {
      if (this.moving && this.facing === facing) this.player.setTexture(`hero-${facing}-0`);
    });
    this.pos = { x: nx, y: ny };
    this.player.setDepth(10 + ny);
    this.tweens.add({
      targets: this.player,
      x: nx * TILE,
      y: (ny + 1) * TILE,
      duration: STEP_MS,
      onComplete: () => {
        this.moving = false;
        this.hooks.onMove?.({ ...this.pos });
        this.player.setTexture(`hero-${this.facing}-0`);
        this.updateHint();
        this.checkPickup();
      },
    });
  }
}
