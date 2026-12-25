import { buildWave, CLOUDS } from './clouds.ts';
import type { Spawn } from './clouds.ts';
import { payout, radar, RADAR_COST, sample, STAKE } from './forecast.ts';
import { Rng } from './rng.ts';
import { barrelValue, BARREL_CAPACITY, coverCells, FAN_RANGE, gardenStage, runoffCells, TOOLS } from './tools.ts';
import { DX, DY, turn } from './types.ts';
import type { Building, BuildingKind, Cloud, Dir, Ground, Level, Outcome, SimEvent, Tool, ToolKind } from './types.ts';

export const TICK = 1 / 20;

const FLOW = 0.12;
const WET = 0.12;
const FLOOD_DEPTH = 0.16;
const STIPEND = 24;
const BUILDING: Record<string, BuildingKind> = { H: 'house', B: 'bakery', S: 'school', L: 'library' };
const GROUND: Record<string, Ground> = { '#': 'street', D: 'drain', '~': 'river', T: 'tree' };

export type Phase = 'plan' | 'storm' | 'won' | 'lost';

/** What the rain landed on since the last read. Drives the generative soundtrack. */
export interface Hits {
  ground: number;
  roof: number;
  umbrella: number;
  awning: number;
  barrel: number;
  garden: number;
}
const noHits = (): Hits => ({ ground: 0, roof: 0, umbrella: 0, awning: 0, barrel: 0, garden: 0 });

/** Where every unit of water has gone. The books must always balance. */
export interface Ledger {
  rained: number;
  drained: number;
  soaked: number;
  banked: number;
  drunk: number;
}

/** The whole game, with no rendering, no clock and no DOM. */
export class World {
  readonly level: Level;
  readonly w: number;
  readonly h: number;
  readonly height: Float64Array;
  readonly water: Float64Array;
  readonly ground: Ground[];
  readonly buildings: Building[] = [];
  readonly buildingAt: (Building | null)[];
  readonly toolAt: (Tool | null)[];
  readonly coverAt: (Tool | null)[];
  tools: Tool[] = [];
  clouds: Cloud[] = [];
  phase: Phase = 'plan';
  day = 0;
  drops: number;
  time = 0;
  score = 0;
  odds: number[] = [];
  scans = 0;
  call: number | null = null;
  callsHit = 0;
  callsMade = 0;
  events: SimEvent[] = [];
  hits: Hits = noHits();
  ledger: Ledger = { rained: 0, drained: 0, soaked: 0, banked: 0, drunk: 0 };

  private readonly truth: number[];
  private readonly stormRng: Rng;
  private readonly radarRng: Rng;
  private readonly delta: Float64Array;
  private queue: Spawn[] = [];
  private stormTime = 0;
  private nextId = 1;

  constructor(level: Level, seed: number) {
    this.level = level;
    this.h = level.heights.length;
    this.w = level.heights[0]!.length;
    const n = this.w * this.h;
    this.height = new Float64Array(n);
    this.water = new Float64Array(n);
    this.delta = new Float64Array(n);
    this.ground = new Array<Ground>(n).fill('grass');
    this.buildingAt = new Array<Building | null>(n).fill(null);
    this.toolAt = new Array<Tool | null>(n).fill(null);
    this.coverAt = new Array<Tool | null>(n).fill(null);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = this.at(x, y);
        const c = level.objects[y]![x]!;
        this.height[i] = Number(level.heights[y]![x]);
        if (GROUND[c]) this.ground[i] = GROUND[c];
        if (BUILDING[c]) {
          const b: Building = { id: this.nextId++, kind: BUILDING[c], x, y, hp: 100 };
          this.buildings.push(b);
          this.buildingAt[i] = b;
        }
      }
    }
    this.drops = level.drops;
    // Separate streams, so buying radar can never change the weather itself.
    const fate = new Rng(seed);
    this.truth = level.days.map((d) => sample(d, fate));
    this.stormRng = new Rng(seed ^ 0x9e3779b9);
    this.radarRng = new Rng(seed ^ 0x51ab7c3d);
    this.odds = this.forecast.map((x) => x.p);
  }

  at(x: number, y: number): number {
    return y * this.w + x;
  }
  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  get forecast(): Outcome[] {
    return this.level.days[Math.min(this.day, this.level.days.length - 1)]!;
  }
  /** The weather that actually arrives. Only shown once the storm has begun. */
  get actual(): Outcome {
    return this.forecast[this.truth[Math.min(this.day, this.truth.length - 1)]!]!;
  }
  get dryness(): number {
    return this.buildings.reduce((s, b) => s + b.hp, 0) / this.buildings.length;
  }
  get stars(): number {
    if (this.phase !== 'won') return 0;
    return this.dryness >= 80 ? 3 : this.dryness >= 55 ? 2 : 1;
  }
  get lostLimit(): number {
    return Math.ceil(this.buildings.length / 2);
  }
  get lostCount(): number {
    return this.buildings.filter((b) => b.hp <= 0).length;
  }
  get cloudsLeft(): number {
    return this.queue.length + this.clouds.length;
  }
  /** Height the water actually rests on. Gutters and barrels sit below ground level. */
  bed(i: number): number {
    const t = this.toolAt[i];
    return this.height[i]! - (t && (t.kind === 'gutter' || t.kind === 'barrel') ? 0.35 : 0);
  }
  totalWater(): number {
    let s = 0;
    for (const v of this.water) s += v;
    for (const t of this.tools) if (t.kind === 'barrel') s += t.store;
    return s;
  }

  // ---- player actions ----

  canPlace(kind: ToolKind, x: number, y: number): boolean {
    if (this.phase !== 'plan' && this.phase !== 'storm') return false;
    if (!this.inside(x, y) || !this.level.tools.includes(kind)) return false;
    const i = this.at(x, y);
    const g = this.ground[i]!;
    return !this.buildingAt[i] && !this.toolAt[i] && (g === 'grass' || g === 'street');
  }

  place(kind: ToolKind, x: number, y: number, dir: Dir = 0): Tool | null {
    const spec = TOOLS[kind];
    if (!this.canPlace(kind, x, y) || this.drops < spec.cost) return null;
    this.drops -= spec.cost;
    const t: Tool = { id: this.nextId++, kind, x, y, dir, hp: spec.hp, maxHp: spec.hp, store: 0, stress: 0, active: false };
    this.tools.push(t);
    this.toolAt[this.at(x, y)] = t;
    this.refreshCover();
    this.events.push({ type: 'place', x, y, kind });
    return t;
  }

  aim(t: Tool, dir: Dir): void {
    if (!TOOLS[t.kind].aimed) return;
    t.dir = dir;
    this.refreshCover();
  }

  sellValue(t: Tool): number {
    return Math.floor(TOOLS[t.kind].cost * 0.6 * (t.hp / t.maxHp));
  }
  sell(t: Tool): void {
    this.drops += this.sellValue(t);
    this.water[this.at(t.x, t.y)]! += t.kind === 'barrel' ? t.store : 0;
    this.remove(t);
    this.events.push({ type: 'sell', x: t.x, y: t.y, kind: t.kind });
  }

  repairCost(t: Tool): number {
    return Math.ceil(TOOLS[t.kind].cost * 0.5 * (1 - t.hp / t.maxHp));
  }
  repair(t: Tool): boolean {
    const cost = this.repairCost(t);
    if (cost <= 0 || this.drops < cost) return false;
    this.drops -= cost;
    t.hp = t.maxHp;
    this.events.push({ type: 'repair', x: t.x, y: t.y, kind: t.kind });
    return true;
  }

  bank(t: Tool): number {
    if (t.kind !== 'barrel') return 0;
    const amount = barrelValue(t.store);
    if (amount <= 0) return 0;
    this.ledger.banked += t.store;
    t.store = 0;
    t.stress = 0;
    this.drops += amount;
    this.events.push({ type: 'bank', x: t.x, y: t.y, amount });
    return amount;
  }

  get radarCost(): number | null {
    const open = this.odds.filter((p) => p > 0).length;
    return this.phase === 'plan' && open > 1 && this.scans < RADAR_COST.length ? RADAR_COST[this.scans]! : null;
  }
  scan(): boolean {
    const cost = this.radarCost;
    if (cost === null || this.drops < cost) return false;
    this.drops -= cost;
    this.scans++;
    this.odds = radar(this.forecast, this.odds, this.truth[this.day]!, this.radarRng);
    if (this.call !== null) this.setCall(null);
    return true;
  }

  canCall(i: number): boolean {
    const p = this.odds[i] ?? 0;
    return this.phase === 'plan' && p > 0 && p < 0.999 && (this.call !== null || this.drops >= STAKE);
  }
  /** Stake drops on an outcome. Pass null to take the stake back before the storm. */
  setCall(i: number | null): void {
    if (this.phase !== 'plan') return;
    if (this.call !== null) {
      this.drops += STAKE;
      this.call = null;
    }
    if (i !== null && this.canCall(i)) {
      this.drops -= STAKE;
      this.call = i;
    }
  }

  startStorm(): void {
    if (this.phase !== 'plan') return;
    this.phase = 'storm';
    this.stormTime = 0;
    this.queue = buildWave(this.actual, this.buildings, this.w, this.h, this.stormRng, this.level.rain);
    this.events.push({ type: 'storm', day: this.day });
  }

  // ---- simulation ----

  step(): void {
    this.time += TICK;
    if (this.phase === 'storm') {
      this.stormTime += TICK;
      while (this.queue.length && this.queue[0]!.at <= this.stormTime) {
        const c = this.queue.shift()!.cloud;
        c.id = this.nextId++;
        this.clouds.push(c);
      }
    }
    for (const t of this.tools) t.active = false;
    this.moveClouds();
    this.runTools();
    this.flow();
    this.sinks();
    if (this.phase === 'storm') {
      this.soakBuildings();
      if (this.lostCount >= this.lostLimit) this.finish(false);
      else if (!this.queue.length && !this.clouds.length) this.endDay();
    }
  }

  /** Rain landing on a tile, after any cover above it has had its say. */
  rainOn(x: number, y: number, amount: number, hail = false): void {
    if (!this.inside(x, y)) return;
    const i = this.at(x, y);
    this.ledger.rained += amount;
    const cover = this.coverAt[i];
    if (cover) {
      if (cover.kind === 'umbrella') this.hits.umbrella += amount;
      else this.hits.awning += amount;
      if (hail) this.hurt(cover, amount * 30);
      const cells = runoffCells(cover.kind, cover.x, cover.y, cover.dir).filter(([a, b]) => this.inside(a, b));
      if (!cells.length) this.water[this.at(cover.x, cover.y)]! += amount;
      for (const [a, b] of cells) this.water[this.at(a, b)]! += amount / cells.length;
      return;
    }
    this.water[i]! += amount;
    const b = this.buildingAt[i];
    const t = this.toolAt[i];
    if (b) {
      this.hits.roof += amount;
      this.damage(b, amount * (hail ? 13 : 9));
    } else if (t?.kind === 'barrel') this.hits.barrel += amount;
    else if (t?.kind === 'garden') this.hits.garden += amount;
    else this.hits.ground += amount;
  }

  private moveClouds(): void {
    for (const c of this.clouds) {
      const spec = CLOUDS[c.kind];
      c.age += TICK;
      let vx = c.vx;
      let vy = c.vy;
      // The Mother Cloud settles over the middle of town and stays until she is empty.
      if (c.kind === 'mother') {
        const dx = (this.w - 1) / 2 - c.x;
        const dy = (this.h - 1) / 2 - c.y;
        const d = Math.hypot(dx, dy);
        const sp = Math.min(spec.speed, d * 0.5);
        vx = d > 0.01 ? (dx / d) * sp : 0;
        vy = d > 0.01 ? (dy / d) * sp : 0;
      }
      for (const t of this.tools) {
        if (t.kind !== 'fan' || Math.hypot(t.x - c.x, t.y - c.y) > FAN_RANGE) continue;
        const cost = 0.7 * TICK;
        if (this.drops < cost) continue;
        if (!t.active) this.drops -= cost;
        t.active = true;
        const push = c.kind === 'mother' ? 0.25 : c.kind === 'thunder' ? 0.45 : 0.65;
        vx += DX[t.dir] * push;
        vy += DY[t.dir] * push;
      }
      c.x += vx * TICK;
      c.y += vy * TICK;

      const cells = this.cellsUnder(c);
      c.raining = cells.length > 0 && (c.kind !== 'sprinter' || c.age % 1.6 < 0.9);
      if (c.kind === 'mother') this.drink(c, cells);
      if (c.raining) {
        const amount = Math.min(c.payload, spec.rate * this.level.rain * TICK);
        c.payload -= amount;
        for (const i of cells) this.rainOn(i % this.w, Math.floor(i / this.w), amount / cells.length, c.kind === 'hail');
      }
      if (c.kind === 'sprinter') {
        const torn = new Set<Tool>();
        for (const i of cells) if (this.coverAt[i]?.kind === 'awning') torn.add(this.coverAt[i]!);
        for (const t of torn) this.hurt(t, 11 * TICK);
      }
      if (c.kind === 'thunder' && cells.length) {
        c.timer += TICK;
        if (c.timer >= 3.4) {
          c.timer = 0;
          this.strike(cells);
        }
      }
    }
    this.clouds = this.clouds.filter((c) => {
      const m = c.radius + 1.2;
      const gone = c.x < -m || c.y < -m || c.x > this.w - 1 + m || c.y > this.h - 1 + m;
      return c.payload > 0.001 && !(gone && c.age > 2);
    });
  }

  cellsUnder(c: Cloud): number[] {
    const out: number[] = [];
    const r = c.radius;
    for (let y = Math.max(0, Math.ceil(c.y - r)); y <= Math.min(this.h - 1, Math.floor(c.y + r)); y++)
      for (let x = Math.max(0, Math.ceil(c.x - r)); x <= Math.min(this.w - 1, Math.floor(c.x + r)); x++)
        if ((x - c.x) ** 2 + (y - c.y) ** 2 <= r * r) out.push(this.at(x, y));
    return out;
  }

  private drink(c: Cloud, cells: number[]): void {
    let room = 1.7 * this.level.rain * TICK;
    for (const i of cells) {
      const sip = Math.min(this.water[i]!, 0.25 * TICK, room);
      this.water[i]! -= sip;
      c.payload += sip;
      this.ledger.drunk += sip;
      room -= sip;
    }
    c.radius = Math.min(3.8, CLOUDS.mother.radius * Math.sqrt(Math.max(0.55, c.payload / c.startPayload)));
  }

  private strike(cells: number[]): void {
    // Lightning finds the deepest water beneath the cloud, then follows it.
    let best = cells[0]!;
    for (const i of cells) if (this.water[i]! > this.water[best]!) best = i;
    const seen = new Set([best]);
    const open = [best];
    while (open.length && seen.size < 18) {
      const i = open.shift()!;
      if (this.water[i]! < WET) continue;
      for (let d = 0; d < 4; d++) {
        const x = (i % this.w) + DX[d]!;
        const y = Math.floor(i / this.w) + DY[d]!;
        if (!this.inside(x, y)) continue;
        const j = this.at(x, y);
        if (!seen.has(j) && this.water[j]! >= WET) {
          seen.add(j);
          open.push(j);
        }
      }
    }
    for (const i of seen) {
      const t = this.toolAt[i];
      const b = this.buildingAt[i];
      if (t) this.hurt(t, 40);
      if (b) this.damage(b, 10);
    }
    this.events.push({ type: 'strike', x: best % this.w, y: Math.floor(best / this.w), cells: [...seen] });
  }

  private runTools(): void {
    for (const t of [...this.tools]) {
      const i = this.at(t.x, t.y);
      if (t.kind === 'gutter') {
        const nx = t.x + DX[t.dir];
        const ny = t.y + DY[t.dir];
        if (!this.inside(nx, ny)) continue;
        const j = this.at(nx, ny);
        if (this.height[j]! > this.height[i]!) continue;
        const move = Math.min(this.water[i]!, 1.8 * TICK);
        this.water[i]! -= move;
        this.water[j]! += move;
      } else if (t.kind === 'barrel') {
        const take = Math.min(this.water[i]!, 2 * TICK, BARREL_CAPACITY - t.store);
        this.water[i]! -= take;
        t.store += take;
        const pressed = t.store >= BARREL_CAPACITY - 0.01 && this.water[i]! > 0.05;
        t.stress = pressed ? t.stress + TICK : Math.max(0, t.stress - TICK);
        if (t.stress > 6) {
          this.water[i]! += t.store;
          this.remove(t);
          this.events.push({ type: 'burst', x: t.x, y: t.y, kind: t.kind });
        }
      } else if (t.kind === 'garden') {
        const before = gardenStage(t.store);
        this.sip(t, i, (0.12 + 0.06 * before) * TICK);
        if (before > 0) {
          for (let d = 0; d < 4; d++) {
            const x = t.x + DX[d]!;
            const y = t.y + DY[d]!;
            if (this.inside(x, y)) this.sip(t, this.at(x, y), 0.05 * before * TICK);
          }
        }
        if (gardenStage(t.store) > before) this.events.push({ type: 'grow', x: t.x, y: t.y, kind: t.kind });
        t.stress = this.water[i]! > 0.7 ? t.stress + TICK : Math.max(0, t.stress - TICK);
        if (t.stress > 4) {
          this.remove(t);
          this.events.push({ type: 'drown', x: t.x, y: t.y, kind: t.kind });
        }
      }
    }
  }

  private sip(t: Tool, i: number, max: number): void {
    const s = Math.min(this.water[i]!, max);
    this.water[i]! -= s;
    t.store += s;
    this.ledger.soaked += s;
  }

  /** Every tile shares water with lower neighbours. Nothing is created or destroyed here. */
  flow(): void {
    const { w, h, water, delta } = this;
    delta.fill(0);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const v = water[i]!;
        if (v < 0.0005) continue;
        const s = this.bed(i) + v;
        for (let d = 0; d < 4; d++) {
          const nx = x + DX[d]!;
          const ny = y + DY[d]!;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          const diff = s - (this.bed(j) + water[j]!);
          if (diff <= 0) continue;
          // At most FLOW of a tile's water leaves per side, so depth never goes negative.
          const move = Math.min(diff, v) * FLOW;
          delta[i]! -= move;
          delta[j]! += move;
        }
      }
    }
    for (let i = 0; i < delta.length; i++) water[i]! += delta[i]!;
  }

  private sinks(): void {
    const calm = this.phase === 'plan' ? 4 : 1;
    for (let i = 0; i < this.water.length; i++) {
      const v = this.water[i]!;
      if (v <= 0) continue;
      const g = this.ground[i]!;
      if (g === 'river') {
        this.ledger.drained += v;
        this.water[i] = 0;
        continue;
      }
      const drain = g === 'drain' ? Math.min(v, 0.5 * calm * TICK) : 0;
      const soak = Math.min(v - drain, (g === 'tree' ? 0.04 : g === 'grass' && !this.buildingAt[i] ? 0.007 : 0.002) * calm * TICK);
      this.water[i] = v - drain - soak;
      this.ledger.drained += drain;
      this.ledger.soaked += soak;
    }
  }

  private soakBuildings(): void {
    for (const b of this.buildings) {
      const deep = this.water[this.at(b.x, b.y)]! - FLOOD_DEPTH;
      if (deep > 0) this.damage(b, Math.min(6, 2 + deep * 9) * TICK);
    }
  }

  private damage(b: Building, amount: number): void {
    if (b.hp <= 0) return;
    b.hp = Math.max(0, b.hp - amount);
    if (b.hp === 0) this.events.push({ type: 'lost', x: b.x, y: b.y });
  }

  private hurt(t: Tool, amount: number): void {
    if (t.hp <= 0) return;
    t.hp -= amount;
    if (t.hp > 0) return;
    if (t.kind === 'barrel') this.water[this.at(t.x, t.y)]! += t.store;
    this.remove(t);
    this.events.push({ type: 'break', x: t.x, y: t.y, kind: t.kind });
  }

  private remove(t: Tool): void {
    this.tools = this.tools.filter((o) => o !== t);
    this.toolAt[this.at(t.x, t.y)] = null;
    this.refreshCover();
  }

  private refreshCover(): void {
    this.coverAt.fill(null);
    for (const t of this.tools)
      for (const [x, y] of coverCells(t.kind, t.x, t.y, t.dir))
        if (this.inside(x, y)) this.coverAt[this.at(x, y)] ??= t;
  }

  private endDay(): void {
    const hit = this.call !== null && this.call === this.truth[this.day];
    const pay = hit ? payout(this.odds[this.call!]!) : 0;
    if (this.call !== null) this.callsMade++;
    if (hit) this.callsHit++;
    this.drops += pay;
    this.events.push({ type: 'clear', day: this.day, call: this.call === null ? 'none' : hit ? 'hit' : 'miss', payout: pay });
    this.score += Math.round(this.dryness * 10) + (hit ? 150 : 0);
    this.call = null;
    if (this.day + 1 >= this.level.days.length) {
      this.score += Math.round(this.drops);
      this.finish(true);
      return;
    }
    this.day++;
    this.scans = 0;
    this.phase = 'plan';
    this.odds = this.forecast.map((x) => x.p);
    this.drops += STIPEND;
    for (const t of this.tools) if (t.kind === 'garden') this.drops += gardenStage(t.store) * 5;
    for (const b of this.buildings) if (b.hp > 0) b.hp = Math.min(100, b.hp + 6);
  }

  private finish(won: boolean): void {
    this.phase = won ? 'won' : 'lost';
    this.events.push({ type: 'end', won });
  }
}

/** Follow the ground downhill from a tile, for the placement preview. */
export function downhill(world: World, x: number, y: number, max = 14): [number, number][] {
  const path: [number, number][] = [[x, y]];
  for (let n = 0; n < max; n++) {
    const i = world.at(x, y);
    const t = world.toolAt[i];
    let best = -1;
    if (t?.kind === 'gutter') best = t.dir;
    else {
      let low = world.bed(i) + world.water[i]! - 0.05;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d]!;
        const ny = y + DY[d]!;
        if (!world.inside(nx, ny)) continue;
        const j = world.at(nx, ny);
        const s = world.bed(j) + world.water[j]!;
        if (s < low) {
          low = s;
          best = d;
        }
      }
    }
    if (best < 0) break;
    x += DX[best]!;
    y += DY[best]!;
    if (!world.inside(x, y) || path.some(([a, b]) => a === x && b === y)) break;
    path.push([x, y]);
  }
  return path;
}

export const opposite = (d: Dir): Dir => turn(d, 2);
