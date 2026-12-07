import * as Phaser from 'phaser';
import * as art from './art';
import { HEIGHT, isSolid, NPCS, type Npc, SPAWN, TILE, tileAt, WIDTH } from './world';

/** Input shared with the page's on-screen controls (touch D-pad and A button). */
export interface ControlState {
  dx: number;
  dy: number;
  /** Set to true for one "talk" press; the scene clears it. */
  action: boolean;
  /** While true (e.g. a dialog is open) the player can't move. */
  locked: boolean;
}

export interface SceneHooks {
  controls: ControlState;
  onTalk: (npc: Npc) => void;
  onHint: (npc: Npc | null) => void;
  look?: art.Look | undefined;
}

const DEFAULT_LOOK: art.Look = {
  skin: '#e0ac69',
  hair: '#6b4423',
  shirt: '#e0b04a',
  pants: '#2f4a6b',
};
const STEP_MS = 150;

const GROUND_OF: Record<string, string> = {
  ',': 'meadow',
  '.': 'lawn',
  '=': 'path',
  ':': 'gravel',
  '#': 'road',
  '*': 'flowers',
  t: 'tent-floor',
  d: 'tent-floor',
  '~': 'water',
  W: 'tent-floor',
};

function groundFor(c: string, x: number): string {
  if (c === '*') return x < 38 ? 'meadow-flowers' : 'flowers';
  return GROUND_OF[c] ?? (x < 38 ? 'meadow' : 'lawn');
}

/** Connected groups of the given tile characters (4-way), as bounding boxes. */
function components(chars: string) {
  const seen = new Set<string>();
  const out: { x: number; y: number; w: number; h: number; tiles: [number, number][] }[] = [];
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
  const c = cv.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  draw(c);
  ctx.drawImage(cv, x, y);
}

export class WorldScene extends Phaser.Scene {
  private hooks!: SceneHooks;
  private player!: Phaser.GameObjects.Image;
  private pos = { ...SPAWN };
  private facing: art.Dir = 'left';
  private moving = false;
  private frame = 0;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private hintIcon!: Phaser.GameObjects.Text;
  private hinted: Npc | null = null;

  constructor() {
    super('world');
  }

  init(data: SceneHooks) {
    this.hooks = data;
  }

  private canvasTexture(key: string, w: number, h: number, draw: (c: art.Ctx) => void) {
    const tex = this.textures.createCanvas(key, w, h)!;
    const c = tex.getContext();
    c.imageSmoothingEnabled = false;
    draw(c);
    tex.refresh();
    return key;
  }

  create() {
    const W = WIDTH * TILE;
    const H = HEIGHT * TILE;

    // --- static world image: ground + buildings + trees, drawn once
    this.canvasTexture('world', W, H, (ctx) => {
      for (let y = 0; y < HEIGHT; y++)
        for (let x = 0; x < WIDTH; x++) {
          const kind = groundFor(tileAt(x, y)!, x);
          stamp(ctx, x * TILE, y * TILE, TILE, TILE, (c) =>
            art.GROUND[kind]!(c, ((x * 31 + y * 17) % 4) + 1),
          );
        }
      // road centre line
      for (let y = 0; y < H; y += 12) art.px(ctx, 62 * TILE + 15, y, art.PAL.roadLine, 2, 6);
      for (const g of components('T'))
        stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) =>
          art.tree(c, g.w, g.h, g.x * 7 + g.y),
        );
      for (const g of components('RHD')) {
        const door = g.tiles.find(([x, y]) => tileAt(x, y) === 'D');
        stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) =>
          art.hillHome(c, g.w, g.h, door ? door[0] - g.x : Math.floor(g.w / 2)),
        );
      }
      for (const g of components('rB'))
        stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) => art.barn(c, g.w, g.h));
      for (const g of components('S'))
        stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) => art.shed(c, g.w, g.h));
      for (const g of components('o'))
        stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) =>
          art.fountain(c, g.w, g.h),
        );
      for (const g of components('A'))
        stamp(ctx, g.x * TILE, g.y * TILE, g.w * TILE, g.h * TILE, (c) => art.arch(c, g.w));
      for (const g of components('W'))
        for (const [x, y] of g.tiles) {
          const horizontal = tileAt(x - 1, y) === 'W' || tileAt(x + 1, y) === 'W';
          stamp(ctx, x * TILE, y * TILE, TILE, TILE, (c) =>
            art.tentWall(c, horizontal ? 'h' : 'v', x + y),
          );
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

    // --- lanterns with a gentle glow
    this.canvasTexture('lantern-on', TILE, TILE, (c) => art.lantern(c, true));
    this.canvasTexture('lantern-off', TILE, TILE, (c) => art.lantern(c, false));
    for (const g of components('L')) {
      const l = this.add.image(g.x * TILE, g.y * TILE, 'lantern-on').setOrigin(0);
      this.tweens.add({
        targets: l,
        alpha: { from: 0.85, to: 1 },
        duration: 900 + g.x * 10,
        yoyo: true,
        repeat: -1,
      });
    }

    // --- characters
    const look = this.hooks.look ?? DEFAULT_LOOK;
    for (const d of art.DIRS)
      for (const f of [0, 1])
        this.canvasTexture(`hero-${d}-${f}`, TILE, TILE, (c) => art.person(c, look, d, f));
    for (const n of NPCS) {
      const key = `npc-${n.id}`;
      this.canvasTexture(key, TILE, TILE, (c) => {
        if (n.kind === 'sign') art.signpost(c);
        else if (n.kind === 'owl') art.owl(c, 0);
        else
          art.person(
            c,
            { skin: '#c68642', hair: '#2b1d14', shirt: art.hex(n.color), pants: '#3a3145' },
            'down',
            0,
          );
      });
      const s = this.add.image(n.x * TILE, n.y * TILE, key).setOrigin(0);
      if (n.kind !== 'sign')
        this.tweens.add({
          targets: s,
          y: s.y - 1,
          duration: 600,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.inOut',
        });
    }

    this.player = this.add
      .image(this.pos.x * TILE, this.pos.y * TILE, `hero-${this.facing}-0`)
      .setOrigin(0)
      .setDepth(5);
    this.hintIcon = this.add
      .text(0, 0, '!', {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#f6d27a',
        stroke: '#1b1622',
        strokeThickness: 3,
      })
      .setOrigin(0.5, 1)
      .setDepth(10)
      .setVisible(false)
      .setResolution(4);

    // --- camera
    const cam = this.cameras.main;
    cam.setBounds(0, 0, W, H);
    cam.startFollow(this.player, true, 0.2, 0.2, -TILE / 2, -TILE / 2);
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
    // Let the page keep keyboard focus for dialogs etc.
    kb.removeCapture('SPACE,ENTER');
    this.updateHint();
  }

  private faced(): Npc | null {
    const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[this.facing];
    return NPCS.find((n) => n.x === this.pos.x + d[0]! && n.y === this.pos.y + d[1]!) ?? null;
  }

  private nearby(): Npc | null {
    return (
      this.faced() ??
      NPCS.find((n) => Math.abs(n.x - this.pos.x) + Math.abs(n.y - this.pos.y) === 1) ??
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
    if (n) this.hintIcon.setPosition(n.x * TILE + TILE / 2, n.y * TILE - 1);
  }

  private talk() {
    if (this.hooks.controls.locked || this.moving) return;
    const n = this.nearby();
    if (!n) return;
    // Turn to face whoever we're talking to.
    if (n.x < this.pos.x) this.facing = 'left';
    else if (n.x > this.pos.x) this.facing = 'right';
    else if (n.y < this.pos.y) this.facing = 'up';
    else this.facing = 'down';
    this.player.setTexture(`hero-${this.facing}-0`);
    this.hooks.onTalk(n);
  }

  override update() {
    const ctl = this.hooks.controls;
    if (ctl.action) {
      ctl.action = false;
      this.talk();
    }
    if (this.moving || ctl.locked) return;
    const k = this.keys;
    let dx = ctl.dx;
    let dy = ctl.dy;
    if (k.LEFT!.isDown || k.A!.isDown) dx = -1;
    else if (k.RIGHT!.isDown || k.D!.isDown) dx = 1;
    else if (k.UP!.isDown || k.W!.isDown) dy = -1;
    else if (k.DOWN!.isDown || k.S!.isDown) dy = 1;
    if (!dx && !dy) return;
    if (dx && dy) dy = 0;
    this.facing = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down';
    const nx = this.pos.x + dx;
    const ny = this.pos.y + dy;
    if (isSolid(nx, ny)) {
      this.player.setTexture(`hero-${this.facing}-0`);
      this.updateHint();
      return;
    }
    this.moving = true;
    this.frame = 1 - this.frame;
    this.player.setTexture(`hero-${this.facing}-${this.frame}`);
    this.pos = { x: nx, y: ny };
    this.tweens.add({
      targets: this.player,
      x: nx * TILE,
      y: ny * TILE,
      duration: STEP_MS,
      onComplete: () => {
        this.moving = false;
        this.player.setTexture(`hero-${this.facing}-0`);
        this.updateHint();
      },
    });
  }
}
