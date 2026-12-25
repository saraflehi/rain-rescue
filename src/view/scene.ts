import Phaser from 'phaser';
import { CLOUDS } from '../sim/clouds.ts';
import { coverCells, runoffCells } from '../sim/tools.ts';
import type { Cell } from '../sim/tools.ts';
import { DX, DY, turn } from '../sim/types.ts';
import type { Cloud, Dir, SimEvent, Tool, ToolKind } from '../sim/types.ts';
import { downhill, World } from '../sim/world.ts';
import { makeCloudTextures } from './clouds.ts';
import { HH, HW, iso, mix, Painter, shade, tint, ZH } from './paint.ts';
import type { P } from './paint.ts';
import { canopyHeight, drawBuilding, drawCanopy, drawResident, drawTool, drawTree } from './props.ts';

const CLOUD_Z = 8.2;
const BASE = -1.3;

interface Drop {
  x: number;
  y: number;
  z: number;
  end: number;
  hail: boolean;
  /** Rim cell this drop will drip to after it lands on a cover. */
  drip: Cell | null;
}
interface Ring {
  p: P;
  age: number;
  life: number;
  size: number;
  color: number;
}
interface Bolt {
  points: P[];
  cells: number[];
  age: number;
}
interface Seen {
  x: number;
  y: number;
  r: number;
  img: Phaser.GameObjects.Image;
}

export interface ViewState {
  tool: ToolKind | null;
  dir: Dir;
  affordable: boolean;
  path: Cell[];
  selected: Tool | null;
  guide: Cell | null;
}

export class TownScene extends Phaser.Scene {
  world!: World;
  view: ViewState = { tool: null, dir: 0, affordable: true, path: [], selected: null, guide: null };
  hover: Cell | null = null;
  highContrast = false;
  calm = false;
  insets = { top: 0, right: 0, bottom: 0, left: 0 };
  onReady: () => void = () => {};
  onFrame: (dt: number) => void = () => {};
  onDown: (cell: Cell | null, secondary: boolean) => void = () => {};
  onMove: (cell: Cell | null) => void = () => {};
  onUp: () => void = () => {};

  private town!: Painter;
  private over!: Painter;
  private sky!: Painter;
  private clock = 0;
  private drops: Drop[] = [];
  private rings: Ring[] = [];
  private bolts: Bolt[] = [];
  private seen = new Map<number, Seen>();
  private strain = new Map<number, number>();
  private colour = 0.1;

  constructor() {
    super('town');
  }

  create(): void {
    makeCloudTextures(this);
    this.town = new Painter(this.add.graphics());
    this.over = new Painter(this.add.graphics().setDepth(10));
    this.sky = new Painter(this.add.graphics().setDepth(30));
    this.input.mouse?.disableContextMenu();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.hover = this.pick(p);
      this.onMove(this.hover);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.hover = this.pick(p);
      this.onDown(this.hover, p.rightButtonDown());
    });
    this.input.on('pointerup', () => this.onUp());
    this.input.on('pointerupoutside', () => this.onUp());
    this.input.on('gameout', () => (this.hover = null));
    this.onReady();
  }

  show(world: World): void {
    this.world = world;
    this.drops = [];
    this.rings = [];
    this.bolts = [];
    for (const s of this.seen.values()) s.img.destroy();
    this.seen.clear();
    this.strain.clear();
    this.colour = 0.1;
    this.fit();
  }

  /** Frame the town inside whatever space the interface leaves free. */
  fit(): void {
    if (!this.world || !this.cameras?.main) return;
    const { w, h } = this.world;
    const dpr = window.devicePixelRatio || 1;
    const cam = this.cameras.main;
    const free = {
      w: Math.max(120, cam.width - (this.insets.left + this.insets.right) * dpr),
      h: Math.max(120, cam.height - (this.insets.top + this.insets.bottom) * dpr),
    };
    const x0 = -h * HW - 12;
    const x1 = w * HW + 12;
    const y0 = -HH - 5.6 * ZH;
    const y1 = (w + h - 1) * HH + 1.6 * ZH;
    const zoom = Math.min(free.w / (x1 - x0), free.h / (y1 - y0), 2.1 * dpr);
    cam.setZoom(zoom);
    const cx = this.insets.left * dpr + free.w / 2;
    const cy = this.insets.top * dpr + free.h / 2;
    cam.centerOn((x0 + x1) / 2 - (cx - cam.width / 2) / zoom, (y0 + y1) / 2 - (cy - cam.height / 2) / zoom);
  }

  pick(ptr: Phaser.Input.Pointer): Cell | null {
    const q = this.cameras.main.getWorldPoint(ptr.x, ptr.y);
    let best: Cell | null = null;
    for (let y = 0; y < this.world.h; y++)
      for (let x = 0; x < this.world.w; x++) {
        const c = iso(x, y, this.world.height[this.world.at(x, y)]!);
        if (Math.abs(q.x - c.x) / HW + Math.abs(q.y - c.y) / HH <= 1 && (!best || x + y >= best[0] + best[1])) best = [x, y];
      }
    return best;
  }

  /** Position of a tile in CSS pixels, for lining up interface elements. */
  toPage(x: number, y: number, lift = 0): P {
    const cam = this.cameras.main;
    const p = iso(x, y, this.world.height[this.world.at(x, y)]! + lift);
    const dpr = window.devicePixelRatio || 1;
    return { x: ((p.x - cam.worldView.x) * cam.zoom) / dpr, y: ((p.y - cam.worldView.y) * cam.zoom) / dpr };
  }

  private surface(i: number): number {
    return this.world.bed(i) + this.world.water[i]!;
  }

  // ---- effects ----

  effect(e: SimEvent): void {
    if (e.type === 'end' || e.type === 'clear' || e.type === 'storm') return;
    const z = this.world.height[this.world.at(e.x, e.y)]!;
    const p = iso(e.x, e.y, z + 0.3);
    const ring = (size: number, color: number, n = 1): void => {
      for (let i = 0; i < n; i++) this.rings.push({ p, age: -i * 0.09, life: 0.6, size, color });
    };
    if (e.type === 'place') ring(34, 0xfff3dc);
    else if (e.type === 'bank') {
      ring(28, 0x5fc3ea, 2);
      this.float(p, `+${e.amount}`, '#bdeaff');
    } else if (e.type === 'grow') ring(40, 0xffc94d, 2);
    else if (e.type === 'burst') {
      ring(100, 0x5fc3ea, 4);
      this.float(p, 'Burst!', '#ffb09c');
      this.shake(0.006);
    } else if (e.type === 'break' || e.type === 'drown') {
      ring(46, 0xff8d6b, 2);
      this.float(p, e.type === 'drown' ? 'Drowned' : 'Broken', '#ffb09c');
    } else if (e.type === 'lost') {
      ring(80, 0xff6b4a, 3);
      this.float(p, 'Flooded out', '#ffb09c');
      this.shake(0.008);
    } else if (e.type === 'strike') {
      const start = iso(e.x, e.y, CLOUD_Z - 0.6);
      const points: P[] = [];
      for (let i = 0; i <= 9; i++) {
        const k = i / 9;
        const jag = i === 0 || i === 9 ? 0 : (Math.random() - 0.5) * 34;
        points.push({ x: start.x + (p.x - start.x) * k + jag, y: start.y + (p.y - start.y) * k });
      }
      this.bolts.push({ points, cells: e.cells, age: 0 });
      this.shake(0.007);
    }
  }

  private shake(amount: number): void {
    if (!this.calm) this.cameras.main.shake(180, amount);
  }

  private float(p: P, text: string, color: string): void {
    const t = this.add
      .text(p.x, p.y - 34, text, { fontFamily: '"Bricolage Grotesque Variable", sans-serif', fontSize: '20px', fontStyle: '700', color, stroke: '#1b2338', strokeThickness: 5, resolution: 3 })
      .setOrigin(0.5)
      .setDepth(40);
    this.tweens.add({ targets: t, y: p.y - 72, alpha: 0, duration: 1300, ease: 'Cubic.out', onComplete: () => t.destroy() });
  }

  // ---- frame ----

  override update(_t: number, ms: number): void {
    if (!this.world) return;
    const dt = Math.min(0.05, ms / 1000);
    this.clock += dt;
    this.onFrame(dt);
    const w = this.world;
    const won = w.phase === 'won';
    const blooms = w.tools.filter((t) => t.kind === 'garden' && t.store >= 2).length;
    const progress = (w.day + (won ? 1 : 0)) / w.level.days.length;
    const goal = won ? 1 : Math.min(1, 0.12 + progress * 0.75 * (w.dryness / 100) + blooms * 0.05);
    this.colour += (goal - this.colour) * Math.min(1, dt * 0.8);
    this.syncClouds(dt);
    this.spawnRain(dt);
    this.drawTown();
    this.drawOver(dt);
    this.drawSky(dt);
  }

  private syncClouds(dt: number): void {
    const live = new Set<number>();
    for (const c of this.world.clouds) {
      live.add(c.id);
      let s = this.seen.get(c.id);
      if (!s) {
        s = { x: c.x, y: c.y, r: c.radius, img: this.add.image(0, 0, `cloud-${c.kind}`).setDepth(20).setAlpha(0) };
        this.seen.set(c.id, s);
      }
      const k = Math.min(1, dt * 12);
      s.x += (c.x - s.x) * k;
      s.y += (c.y - s.y) * k;
      s.r += (c.radius - s.r) * Math.min(1, dt * 3);
      const p = iso(s.x, s.y, CLOUD_Z);
      const bob = Math.sin(this.clock * 1.8 + c.id) * 3;
      const squash = c.raining ? Math.sin(this.clock * 9 + c.id) * 0.015 : 0;
      const size = (s.r / 1.8) * 0.34 * (0.78 + 0.22 * Math.min(1, c.payload / c.startPayload));
      s.img.setPosition(p.x, p.y + bob).setScale(size * (1 + squash), size * (1 - squash));
      s.img.setAlpha(Math.min(this.view.tool ? 0.6 : 0.92, s.img.alpha + dt * 2));
    }
    for (const [id, s] of this.seen) {
      if (live.has(id)) continue;
      s.img.alpha -= dt * 2;
      s.img.scaleX *= 1 + dt;
      if (s.img.alpha <= 0) {
        s.img.destroy();
        this.seen.delete(id);
      }
    }
  }

  private spawnRain(dt: number): void {
    const w = this.world;
    for (const [id, v] of this.strain) this.strain.set(id, Math.max(0, v - dt * 1.5));
    for (const c of w.clouds) {
      if (!c.raining) continue;
      const s = this.seen.get(c.id);
      if (!s) continue;
      const want = CLOUDS[c.kind].rate * 62 * dt * (this.calm ? 0.35 : 1);
      let n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
      while (n-- > 0 && this.drops.length < 700) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * s.r;
        const x = s.x + Math.cos(a) * r;
        const y = s.y + Math.sin(a) * r;
        const tx = Math.round(x);
        const ty = Math.round(y);
        if (!w.inside(tx, ty)) continue;
        const i = w.at(tx, ty);
        const cover = w.coverAt[i];
        let end = this.surface(i) + (w.buildingAt[i] ? 1.6 : 0);
        let drip: Cell | null = null;
        if (cover) {
          end = w.height[w.at(cover.x, cover.y)]! + canopyHeight(cover) + 0.5;
          this.strain.set(cover.id, Math.min(1, (this.strain.get(cover.id) ?? 0) + 0.05));
          const rim = runoffCells(cover.kind, cover.x, cover.y, cover.dir).filter(([p, q]) => w.inside(p, q));
          if (rim.length && Math.random() < 0.6) drip = rim[Math.floor(Math.random() * rim.length)]!;
        }
        this.drops.push({ x, y, z: CLOUD_Z - 0.8 + Math.random() * 0.4, end, hail: c.kind === 'hail', drip });
      }
    }
  }

  private wetness(c: Cloud, x: number, y: number): number {
    const s = this.seen.get(c.id) ?? { x: c.x, y: c.y, r: c.radius };
    return Math.max(0, Math.min(1, (s.r + 0.6 - Math.hypot(x - s.x, y - s.y)) * 1.2));
  }

  private drawTown(): void {
    const w = this.world;
    const p = this.town;
    const t = this.clock;
    p.g.clear();
    const W = w.w - 1;
    const H = w.h - 1;
    p.quad(iso(-0.9, -0.9, BASE - 0.5), iso(W + 1.5, -0.9, BASE - 0.5), iso(W + 1.5, H + 1.5, BASE - 0.5), iso(-0.9, H + 1.5, BASE - 0.5), 0x0e1526, 0.28);
    for (let sum = 0; sum <= W + H; sum++) {
      for (let x = Math.max(0, sum - H); x <= Math.min(W, sum); x++) this.drawTile(p, x, sum - x, t);
    }
  }

  private drawTile(p: Painter, x: number, y: number, t: number): void {
    const w = this.world;
    const i = w.at(x, y);
    const z = w.height[i]!;
    const g = w.ground[i]!;
    let sat = this.colour;
    for (const o of w.tools) if (o.kind === 'garden' && o.store >= 2) sat = Math.max(sat, 1 - Math.hypot(o.x - x, o.y - y) * 0.28);
    let dark = 0;
    for (const c of w.clouds) dark = Math.max(dark, this.wetness(c, x, y));

    const speck = ((x * 7 + y * 13) % 5) * 0.012;
    const base = g === 'street' || g === 'drain' ? 0xcdbf9f : g === 'river' ? 0x3f7f96 : 0x8fbf62;
    const col = shade(tint(base, sat), -0.05 - speck - dark * 0.26);
    p.top(x - 0.5, y - 0.5, x + 0.5, y + 0.5, z, col);

    const south = y + 1 < w.h ? w.height[w.at(x, y + 1)]! : BASE;
    const east = x + 1 < w.w ? w.height[w.at(x + 1, y)]! : BASE;
    const earth = tint(0xa9744f, Math.max(0.3, sat));
    if (south < z) {
      p.left(x - 0.5, x + 0.5, y + 0.5, south, z, shade(earth, -0.12));
      p.left(x - 0.5, x + 0.5, y + 0.5, z - 0.14, z, shade(col, -0.14));
    }
    if (east < z) {
      p.right(x + 0.5, y - 0.5, y + 0.5, east, z, shade(earth, -0.36));
      p.right(x + 0.5, y - 0.5, y + 0.5, z - 0.14, z, shade(col, -0.32));
    }
    if (g === 'street') {
      for (const [a, b] of [[-0.22, -0.2], [0.2, 0.18]] as const) p.top(x + a - 0.1, y + b - 0.06, x + a + 0.1, y + b + 0.06, z, shade(col, -0.07));
    } else if (g === 'grass' && (x * 5 + y * 3) % 4 === 0 && !w.buildingAt[i] && !w.toolAt[i]) {
      const q = iso(x + 0.15, y - 0.1, z);
      p.line(q, { x: q.x - 2, y: q.y - 5 }, 1.5, shade(col, 0.18));
      p.line(q, { x: q.x + 3, y: q.y - 4 }, 1.5, shade(col, 0.18));
    }

    const tool = w.toolAt[i];
    if (tool?.kind === 'gutter') drawTool(p, tool, z, t);
    this.drawWater(p, x, y, i, t);
    if (g === 'drain') {
      p.top(x - 0.3, y - 0.3, x + 0.3, y + 0.3, z + 0.02, 0x2b3347);
      for (let k = -2; k <= 2; k++) p.line(iso(x - 0.3, y + k * 0.12, z + 0.03), iso(x + 0.3, y + k * 0.12, z + 0.03), 1.6, 0x8d97aa);
    }
    const depth = w.water[i]!;
    const b = w.buildingAt[i];
    if (b) {
      drawBuilding(p, b, z, this.colour, t);
      if (depth > 0.05 && g !== 'river') {
        // Water laps against the walls, so a flooded building reads at a glance.
        const s = z + Math.min(1.2, depth);
        const c = this.waterColour(depth);
        p.left(x - 0.46, x + 0.46, y + 0.44, z, s, c, 0.6);
        p.right(x + 0.46, y - 0.44, y + 0.44, z, s, shade(c, -0.15), 0.6);
      }
      drawResident(p, b, z, depth, dark > 0.2, w.phase === 'won', t);
    } else if (g === 'tree') drawTree(p, x, y, z, Math.max(sat, 0.2), t);
    else if (tool && tool.kind !== 'gutter') drawTool(p, tool, z, t);
  }

  private waterColour(depth: number): number {
    const k = Math.min(1, depth / 0.9);
    return this.highContrast ? mix(0x9fe8ff, 0x0b2fa8, k) : mix(0x7fd0ea, 0x23669f, k);
  }

  private drawWater(p: Painter, x: number, y: number, i: number, t: number): void {
    const w = this.world;
    const river = w.ground[i] === 'river';
    const depth = river ? 0.3 : w.water[i]!;
    if (depth < 0.012) return;
    const s = river ? w.height[i]! + 0.02 : this.surface(i);
    const z = Math.max(s, w.height[i]! + 0.02);
    const col = this.waterColour(depth);
    const a = Math.min(0.88, 0.28 + depth * 1.6);
    if (w.toolAt[i]?.kind === 'gutter' && s < w.height[i]!) {
      p.oval(iso(x, y, z), 10, 5, col, a);
      return;
    }
    p.top(x - 0.5, y - 0.5, x + 0.5, y + 0.5, z, col, a);
    const next = (nx: number, ny: number): number => {
      if (!w.inside(nx, ny)) return w.height[i]!;
      const j = w.at(nx, ny);
      return Math.max(w.height[i]!, w.water[j]! > 0.012 ? this.surface(j) : w.height[j]!);
    };
    const south = next(x, y + 1);
    const east = next(x + 1, y);
    if (south < z - 0.03) p.left(x - 0.5, x + 0.5, y + 0.5, south, z, shade(col, -0.08), a);
    if (east < z - 0.03) p.right(x + 0.5, y - 0.5, y + 0.5, east, z, shade(col, -0.2), a);
    // Water spilling over a ledge.
    if (!river) {
      for (const d of [0, 1] as const) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (!w.inside(nx, ny)) continue;
        const j = w.at(nx, ny);
        if (w.height[j]! >= w.height[i]! || depth < 0.03) continue;
        for (let k = 0; k < 3; k++) {
          const f = (t * 1.6 + k / 3 + x * 0.3) % 1;
          const side = (k - 1) * 0.28;
          const top = w.height[i]! + (w.height[j]! - w.height[i]!) * f;
          const q = d === 0 ? iso(x + 0.51, y + side, top) : iso(x + side, y + 0.51, top);
          p.line(q, { x: q.x, y: q.y + 6 }, 2.4, 0xd8f4ff, Math.min(0.9, depth * 3));
        }
      }
    }
    const glint = (t * 0.35 + x * 0.37 + y * 0.61) % 1;
    if (depth > 0.05) p.line(iso(x - 0.3 + glint * 0.4, y - 0.1, z), iso(x - 0.1 + glint * 0.4, y - 0.1, z), 1.6, 0xffffff, 0.5 * Math.sin(glint * Math.PI));
    // Dangerous depth carries a pattern as well as a colour.
    if (depth > 0.16 && !river && (this.highContrast || w.buildingAt[i])) {
      const c = this.highContrast ? 0xffffff : 0xffd06b;
      for (const k of [-0.25, 0, 0.25]) p.line(iso(x - 0.42, y + k, z), iso(x + 0.42, y + k, z), 1.8, c, 0.65);
    }
  }

  private mark(p: Painter, x: number, y: number, color: number, alpha: number, line = true): void {
    if (!this.world.inside(x, y)) return;
    const z = Math.max(this.world.height[this.world.at(x, y)]!, this.surface(this.world.at(x, y))) + 0.03;
    p.top(x - 0.46, y - 0.46, x + 0.46, y + 0.46, z, color, alpha);
    if (line) p.outline(x - 0.46, y - 0.46, x + 0.46, y + 0.46, z, 2, color, Math.min(1, alpha * 2.4));
  }

  /** Show what a cover shelters, where it sheds, and where that water will run. */
  private preview(p: Painter, kind: ToolKind, x: number, y: number, dir: Dir): void {
    const w = this.world;
    for (const [a, b] of coverCells(kind, x, y, dir)) this.mark(p, a, b, 0xfff3dc, 0.24);
    const rim = runoffCells(kind, x, y, dir).filter(([a, b]) => w.inside(a, b));
    const drawn = new Set<string>();
    rim.forEach(([a, b], n) => {
      this.mark(p, a, b, 0x5fc3ea, 0.3, false);
      const c = iso(a, b, w.height[w.at(a, b)]! + 0.05);
      const bob = ((this.clock * 1.4 + n * 0.13) % 1) * 12;
      p.dot({ x: c.x, y: c.y - 12 + bob }, 3.4, 0xffffff, 0.95);
      const path = downhill(w, a, b);
      for (let k = 1; k < path.length; k++) {
        const key = `${path[k - 1]}>${path[k]}`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        const q0 = path[k - 1]!;
        const q1 = path[k]!;
        const from = iso(q0[0], q0[1], w.height[w.at(q0[0], q0[1])]! + 0.08);
        const to = iso(q1[0], q1[1], w.height[w.at(q1[0], q1[1])]! + 0.08);
        p.line(from, to, 2, 0x1b2338, 0.55);
        const f = (this.clock * 1.6 + k * 0.4) % 1;
        p.dot({ x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f }, 2.8, 0xbdeaff);
      }
      const end = path[path.length - 1]!;
      const j = w.at(end[0], end[1]);
      if (w.buildingAt[j]) this.mark(p, end[0], end[1], 0xff6b4a, 0.4);
    });
    if (kind === 'fan') this.arrow(p, x, y, dir, 3.4, 0xffd06b, 0.85);
    if (kind === 'gutter') this.arrow(p, x, y, dir, 0.9, 0xffffff, 0.9);
  }

  private arrow(p: Painter, x: number, y: number, dir: Dir, len: number, color: number, alpha: number): void {
    const cx = Math.max(0, Math.min(this.world.w - 1, Math.round(x)));
    const cy = Math.max(0, Math.min(this.world.h - 1, Math.round(y)));
    const z = this.world.height[this.world.at(cx, cy)]! + 0.4;
    const s = turn(dir);
    const at = (f: number, k: number): P => iso(x + DX[dir] * f + DX[s] * k, y + DY[dir] * f + DY[s] * k, z);
    p.line(at(0.2, 0), at(len, 0), 4, color, alpha);
    p.tri(at(len + 0.45, 0), at(len - 0.05, -0.32), at(len - 0.05, 0.32), color, alpha);
  }

  private drawOver(dt: number): void {
    const w = this.world;
    const p = this.over;
    const v = this.view;
    p.g.clear();

    // Where the storm may come from. Likelier directions draw stronger arrows.
    if (w.phase === 'plan') {
      const edge = [0, 0, 0, 0];
      w.forecast.forEach((o, i) => (edge[o.from]! += w.odds[i]!));
      edge.forEach((chance, d) => {
        if (chance < 0.01) return;
        const from = d as Dir;
        const slide = (Math.sin(this.clock * 2.4) + 1) * 0.12;
        const mx = from === 0 ? w.w + 0.9 - slide : from === 2 ? -1.9 + slide : (w.w - 1) / 2;
        const my = from === 1 ? w.h + 0.9 - slide : from === 3 ? -1.9 + slide : (w.h - 1) / 2;
        for (const k of [-3, 0, 3]) this.arrow(p, mx + DX[turn(from)] * k, my + DY[turn(from)] * k, turn(from, 2), 0.75, 0xffd06b, 0.2 + chance * 0.8);
      });
    }

    for (const t of [...w.tools].sort((a, b) => a.x + a.y - b.x - b.y)) {
      if (t.kind !== 'umbrella' && t.kind !== 'awning') continue;
      const near = v.tool !== null || v.selected !== null || (this.hover && Math.hypot(this.hover[0] - t.x, this.hover[1] - t.y) < 2.3);
      drawCanopy(p, t, w.height[w.at(t.x, t.y)]!, this.clock, near ? 0.38 : 0.9, this.strain.get(t.id) ?? 0);
    }

    for (const b of w.buildings) {
      if (b.hp >= 99.5 || b.hp <= 0) continue;
      const q = iso(b.x, b.y, w.height[w.at(b.x, b.y)]! + 2.3);
      p.g.fillStyle(0x1b2338, 0.85).fillRoundedRect(q.x - 19, q.y - 4, 38, 8, 4);
      p.g.fillStyle(b.hp > 60 ? 0xffd98a : b.hp > 30 ? 0xffa64d : 0xff6b4a, 1).fillRoundedRect(q.x - 17, q.y - 2, Math.max(4, 34 * (b.hp / 100)), 4, 2);
    }
    for (const t of w.tools) {
      if (t.hp >= t.maxHp * 0.99) continue;
      const q = iso(t.x, t.y, w.height[w.at(t.x, t.y)]! - 0.35);
      p.g.fillStyle(0x1b2338, 0.8).fillRect(q.x - 13, q.y, 26, 5);
      p.g.fillStyle(0xd8dfec, 1).fillRect(q.x - 12, q.y + 1, 24 * Math.max(0, t.hp / t.maxHp), 3);
    }

    if (v.selected) {
      const s = v.selected;
      this.mark(p, s.x, s.y, 0xffd06b, 0.3);
      this.preview(p, s.kind, s.x, s.y, s.dir);
    }
    if (v.path.length) {
      v.path.forEach(([x, y], n) => {
        const q = v.path[n + 1];
        const dir = q ? dirBetween([x, y], q) : n ? dirBetween(v.path[n - 1]!, [x, y]) : v.dir;
        const ok = w.canPlace('gutter', x, y) || w.toolAt[w.at(x, y)]?.kind === 'gutter';
        this.mark(p, x, y, ok ? 0xffd06b : 0xff6b4a, 0.35);
        if (ok) this.arrow(p, x, y, dir, 0.3, 0xffffff, 0.95);
      });
    } else if (v.tool && this.hover) {
      const [x, y] = this.hover;
      const ok = w.canPlace(v.tool, x, y) && v.affordable;
      this.mark(p, x, y, ok ? 0xffd06b : 0xff6b4a, 0.45);
      if (ok) {
        const z = w.height[w.at(x, y)]!;
        const ghost: Tool = { id: 0, kind: v.tool, x, y, dir: v.dir, hp: 1, maxHp: 1, store: 0, stress: 0, active: false };
        this.preview(p, v.tool, x, y, v.dir);
        drawTool(p, ghost, z, this.clock, 0.75);
        drawCanopy(p, ghost, z, this.clock, 0.35, 0);
      } else {
        const c = iso(x, y, w.height[w.at(x, y)]! + 0.05);
        p.line({ x: c.x - 8, y: c.y - 5 }, { x: c.x + 8, y: c.y + 5 }, 4, 0xffffff, 0.95);
        p.line({ x: c.x + 8, y: c.y - 5 }, { x: c.x - 8, y: c.y + 5 }, 4, 0xffffff, 0.95);
      }
    } else if (this.hover && w.phase !== 'won' && w.phase !== 'lost') this.mark(p, this.hover[0], this.hover[1], 0xffffff, 0.12);

    if (v.guide) {
      const k = (this.clock * 1.2) % 1;
      this.mark(p, v.guide[0], v.guide[1], 0xffd06b, 0.35 + 0.25 * Math.sin(this.clock * 5));
      const c = iso(v.guide[0], v.guide[1], w.height[w.at(v.guide[0], v.guide[1])]!);
      p.g.lineStyle(3, 0xffd06b, 1 - k).strokeEllipse(c.x, c.y, 60 + k * 50, 30 + k * 25);
    }

    for (const t of w.tools) {
      if (t.kind !== 'barrel' || t.store < 4.4) continue;
      const c = iso(t.x, t.y, w.height[w.at(t.x, t.y)]! + 2.5);
      const y = c.y + Math.sin(this.clock * 5 + t.id) * 3;
      const hot = t.stress > 0.5;
      p.dot({ x: c.x, y }, 11, hot ? 0xff6b4a : 0xfff3dc);
      p.dot({ x: c.x, y: y + 1.5 }, 4.6, hot ? 0xffffff : 0x2f86b5);
      p.tri({ x: c.x - 4, y }, { x: c.x + 4, y }, { x: c.x, y: y - 7 }, hot ? 0xffffff : 0x2f86b5);
    }

    this.rings = this.rings.filter((r) => (r.age += dt) < r.life);
    for (const r of this.rings) {
      if (r.age < 0) continue;
      const k = r.age / r.life;
      p.g.lineStyle(2.5 * (1 - k) + 0.5, r.color, 1 - k).strokeEllipse(r.p.x, r.p.y, r.size * k * 2, r.size * k);
    }
  }

  private drawSky(dt: number): void {
    const p = this.sky;
    const w = this.world;
    p.g.clear();
    const next: Drop[] = [];
    for (const d of this.drops) {
      d.z -= (d.hail ? 17 : 21) * dt;
      if (d.z > d.end) {
        const a = iso(d.x, d.y, d.z);
        if (d.hail) p.dot(a, 2.6, 0xffffff, 0.95);
        else p.line(a, { x: a.x, y: a.y - 9 }, 1.6, 0xc9ecfb, 0.75);
        next.push(d);
        continue;
      }
      const at = iso(d.x, d.y, d.end);
      if (Math.random() < 0.45) this.rings.push({ p: at, age: 0, life: 0.28, size: 7, color: 0xe6f7ff });
      if (d.drip) {
        const [x, y] = d.drip;
        const jx = x + Math.random() * 0.8 - 0.4;
        const jy = y + Math.random() * 0.8 - 0.4;
        next.push({ x: jx, y: jy, z: d.end - 0.4, end: this.surface(w.at(x, y)), hail: false, drip: null });
      }
    }
    this.drops = next;

    this.bolts = this.bolts.filter((b) => (b.age += dt) < 0.5);
    for (const b of this.bolts) {
      const a = 1 - b.age / 0.5;
      for (const i of b.cells) {
        const x = i % w.w;
        const y = Math.floor(i / w.w);
        this.mark(p, x, y, 0xffe98a, 0.55 * a);
      }
      for (let k = 1; k < b.points.length; k++) {
        p.line(b.points[k - 1]!, b.points[k]!, 9, 0xffe98a, 0.35 * a);
        p.line(b.points[k - 1]!, b.points[k]!, 3.5, 0xffffff, a);
      }
    }
  }
}

export function dirBetween(a: Cell, b: Cell): Dir {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return dx > 0 ? 0 : dx < 0 ? 2 : dy > 0 ? 1 : 3;
}
