import { BARREL_CAPACITY, gardenStage } from '../sim/tools.ts';
import { DX, DY, turn } from '../sim/types.ts';
import type { Building, Tool } from '../sim/types.ts';
import { iso, Painter, shade, tint } from './paint.ts';

const WALL = { house: 0xf3e0bd, bakery: 0xf6c9a0, school: 0xf0d27c, library: 0xc9d8e8 } as const;
const ROOF = { house: 0xd9583b, bakery: 0xb8433f, school: 0x2f7d8c, library: 0x5b5fa8 } as const;
const SHIRTS = [0xe4572e, 0x2e86ab, 0xf2b134, 0x6a994e, 0xa44a8b];

export function drawBuilding(p: Painter, b: Building, z: number, sat: number, time: number): void {
  const gone = b.hp <= 0;
  const s = gone ? 0 : 0.25 + 0.75 * Math.max(sat, 0.35) * (b.hp / 100);
  const wall = shade(tint(WALL[b.kind], s), gone ? -0.4 : 0);
  const roof = shade(tint(ROOF[b.kind], s), gone ? -0.4 : 0);
  const x0 = b.x - 0.4;
  const x1 = b.x + 0.4;
  const y0 = b.y - 0.36;
  const y1 = b.y + 0.36;
  const tall = b.kind === 'library' ? 1.35 : 1.05;
  const zt = z + tall;
  const zr = zt + (gone ? 0.35 : 0.75);
  p.box(x0, y0, x1, y1, z, zt, wall);

  const glass = gone ? 0x1d2538 : 0xffd98a;
  for (const k of b.kind === 'library' ? [0.12, 0.42, 0.72] : [0.12, 0.66]) {
    const a = x0 + 0.8 * k;
    p.left(a, a + 0.15, y1, z + 0.5, z + 0.85, glass);
  }
  p.left(b.x - 0.1, b.x + 0.09, y1, z, z + 0.56, shade(roof, -0.35));
  p.right(x1, b.y - 0.12, b.y + 0.14, z + 0.45, z + 0.82, shade(glass, -0.12));

  const e = 0.09;
  const ridge = [iso(x0 - e, b.y, zr), iso(x1 + e, b.y, zr)] as const;
  p.quad(ridge[0], ridge[1], iso(x1 + e, y0 - e, zt), iso(x0 - e, y0 - e, zt), shade(roof, -0.4));
  p.tri(iso(x1, y0, zt), iso(x1, y1, zt), iso(x1, b.y, zr), shade(wall, -0.34));
  p.quad(ridge[0], ridge[1], iso(x1 + e, y1 + e, zt - 0.05), iso(x0 - e, y1 + e, zt - 0.05), shade(roof, 0.06));
  p.line(ridge[0], ridge[1], 2, shade(roof, 0.35));

  if (b.kind === 'bakery') {
    p.box(b.x + 0.12, b.y - 0.24, b.x + 0.28, b.y - 0.08, zr - 0.3, zr + 0.35, shade(wall, -0.2));
    if (!gone)
      for (let i = 0; i < 3; i++) {
        const k = (time * 0.35 + i / 3) % 1;
        const q = iso(b.x + 0.2, b.y - 0.16, zr + 0.4 + k * 1.3);
        p.dot({ x: q.x + Math.sin(k * 5) * 4, y: q.y }, 3 + k * 5, 0xffffff, 0.35 * (1 - k));
      }
    for (let i = 0; i < 4; i++) p.left(x0 + i * 0.2, x0 + i * 0.2 + 0.2, y1 + 0.03, z + 0.86, z + 1.0, i % 2 ? 0xffffff : roof);
  } else if (b.kind === 'school') {
    const f = iso(b.x - 0.3, b.y, zr + 1);
    p.line(iso(b.x - 0.3, b.y, zr), f, 2, 0xe8e4d8);
    const wave = Math.sin(time * 4) * 2;
    p.tri(f, { x: f.x + 15, y: f.y + 5 + wave }, { x: f.x, y: f.y + 10 }, tint(0xe4572e, s));
  }
}

/** A small neighbour who shelters, panics or cheers. */
export function drawResident(p: Painter, b: Building, z: number, depth: number, rainy: boolean, happy: boolean, time: number): void {
  if (b.hp <= 0) return;
  const worried = depth > 0.12;
  const hop = happy ? Math.abs(Math.sin(time * 6 + b.id)) * 0.4 : worried ? Math.abs(Math.sin(time * 11 + b.id)) * 0.14 : 0;
  const stroll = rainy || worried ? 0 : Math.sin(time * 0.5 + b.id * 2) * 0.18;
  const q = iso(b.x + 0.12 + stroll, b.y + 0.47, z + hop);
  const shirt = SHIRTS[b.id % SHIRTS.length]!;
  p.oval({ x: q.x, y: q.y }, 4.5, 2.2, 0x141c30, 0.25);
  p.g.fillStyle(shirt, 1).fillRoundedRect(q.x - 3.5, q.y - 10, 7, 10, 3);
  p.dot({ x: q.x, y: q.y - 13 }, 3.6, 0xf0c8a0);
  if (rainy) {
    p.line({ x: q.x + 3, y: q.y - 8 }, { x: q.x + 3, y: q.y - 21 }, 1.2, 0x3a3340);
    p.tri({ x: q.x - 6, y: q.y - 19 }, { x: q.x + 12, y: q.y - 19 }, { x: q.x + 3, y: q.y - 26 }, shade(shirt, 0.2));
  } else if (happy || worried) {
    p.line({ x: q.x - 3, y: q.y - 8 }, { x: q.x - 7, y: q.y - 14 }, 2, shirt);
    p.line({ x: q.x + 3, y: q.y - 8 }, { x: q.x + 7, y: q.y - 14 }, 2, shirt);
  }
}

export function drawTree(p: Painter, x: number, y: number, z: number, sat: number, time: number): void {
  const c = tint(0x4f9a54, sat);
  const sway = Math.sin(time * 1.2 + x * 3 + y) * 1.2;
  p.line(iso(x, y, z), iso(x, y, z + 0.8), 5, tint(0x7a5338, sat));
  const a = iso(x, y, z + 1.15);
  p.dot({ x: a.x + sway * 0.5, y: a.y }, 15, shade(c, -0.25));
  p.dot({ x: a.x - 3 + sway, y: a.y - 6 }, 12.5, c);
  p.dot({ x: a.x - 6 + sway, y: a.y - 11 }, 7, shade(c, 0.18));
}

/** Everything about a tool that sits on its own tile. */
export function drawTool(p: Painter, t: Tool, z: number, time: number, alpha = 1): void {
  const { x, y } = t;
  if (t.kind === 'gutter') {
    const s = turn(t.dir);
    const at = (f: number, w: number, h: number) => iso(x + DX[t.dir] * f + DX[s] * w, y + DY[t.dir] * f + DY[s] * w, z + h);
    p.quad(at(-0.5, -0.24, 0.02), at(0.5, -0.24, 0.02), at(0.5, 0.24, 0.02), at(-0.5, 0.24, 0.02), 0x39465e, alpha);
    p.line(at(-0.5, -0.27, 0.1), at(0.5, -0.27, 0.1), 3, 0xe39a5c, alpha);
    p.line(at(-0.5, 0.27, 0.1), at(0.5, 0.27, 0.1), 3, 0xc47a42, alpha);
    const k = ((time * 0.9) % 1) * 0.5 - 0.3;
    p.line(at(k, -0.13, 0.04), at(k + 0.16, 0, 0.04), 2.2, 0xffffff, 0.8 * alpha);
    p.line(at(k, 0.13, 0.04), at(k + 0.16, 0, 0.04), 2.2, 0xffffff, 0.8 * alpha);
  } else if (t.kind === 'barrel') {
    const fill = t.store / BARREL_CAPACITY;
    const shake = t.stress > 0.5 ? Math.sin(time * 40) * Math.min(3, t.stress * 0.6) : 0;
    const b = iso(x, y, z);
    b.x += shake;
    p.g.fillStyle(0x9c6236, alpha).fillRoundedRect(b.x - 13, b.y - 26, 26, 31, 7);
    p.g.fillStyle(0xbb7c48, alpha).fillRoundedRect(b.x - 13, b.y - 26, 11, 31, 7);
    p.g.fillStyle(0x4a4f5c, alpha).fillRect(b.x - 13, b.y - 19, 26, 3).fillRect(b.x - 13, b.y - 5, 26, 3);
    p.oval({ x: b.x, y: b.y - 26 }, 13, 6, 0x5a3a22, alpha);
    if (fill > 0.02) p.oval({ x: b.x, y: b.y - 25 }, 11 * Math.sqrt(fill), 5 * Math.sqrt(fill), 0x5fc3ea, alpha);
    p.g.fillStyle(0x1b2338, 0.8 * alpha).fillRect(b.x + 16, b.y - 25, 5, 28);
    p.g.fillStyle(fill > 0.95 ? 0xff6b4a : 0x5fc3ea, alpha).fillRect(b.x + 17, b.y + 2 - 26 * fill, 3, 26 * fill);
  } else if (t.kind === 'garden') {
    const stage = gardenStage(t.store);
    const sag = Math.min(1, t.stress / 4);
    p.box(x - 0.42, y - 0.42, x + 0.42, y + 0.42, z, z + 0.14, 0x8a5a3c);
    p.top(x - 0.34, y - 0.34, x + 0.34, y + 0.34, z + 0.15, 0x4b3528, alpha);
    const spots = [[-0.2, -0.2], [0.2, -0.18], [0, 0.02], [-0.2, 0.2], [0.2, 0.22]] as const;
    const petals = [0xff7a8a, 0xffc94d, 0xf4f1ff, 0xff9f5a, 0xb08cff];
    spots.forEach(([a, b], i) => {
      const tall = (0.25 + stage * 0.28) * (1 - sag * 0.6);
      const base = iso(x + a, y + b, z + 0.15);
      const head = iso(x + a, y + b, z + 0.15 + tall);
      head.x += Math.sin(time * 2 + i) * (1 + stage);
      p.line(base, head, 2.4, 0x5fae57, alpha);
      if (stage) p.dot(head, 2.6 + stage * 1.8, petals[i]!, alpha);
      if (stage === 2) p.dot(head, 2, 0x6b4a2a, alpha);
      else if (!stage) p.dot(head, 2.4, 0x86cf6c, alpha);
    });
  } else if (t.kind === 'fan') {
    const base = iso(x, y, z);
    p.oval(base, 11, 5.5, 0x39465e, alpha);
    const c = iso(x, y, z + 1.5);
    p.line(base, c, 4, 0xd7dce6, alpha);
    const s = turn(t.dir);
    const spin = time * (t.active ? 16 : 1.2);
    for (let i = 0; i < 3; i++) {
      const at = (ang: number, r: number) => iso(x + DX[s] * Math.cos(ang) * r, y + DY[s] * Math.cos(ang) * r, z + 1.5 + Math.sin(ang) * r * 1.5);
      const a = spin + (i * Math.PI * 2) / 3;
      p.tri(c, at(a - 0.35, 0.55), at(a + 0.35, 0.55), i ? 0xf2b134 : 0xffd06b, alpha);
    }
    p.dot(c, 4, 0x39465e, alpha);
    const n = iso(x + DX[t.dir] * 0.6, y + DY[t.dir] * 0.6, z + 1.5);
    p.line(c, n, 2, 0xffffff, 0.5 * alpha);
    if (t.active)
      for (let i = 0; i < 4; i++) {
        const k = (time * 1.8 + i / 4) % 1;
        const w = (i - 1.5) * 0.3;
        const from = iso(x + DX[t.dir] * k * 3 + DX[s] * w, y + DY[t.dir] * k * 3 + DY[s] * w, z + 1.6 + k * 2);
        const to = iso(x + DX[t.dir] * (k * 3 + 0.5) + DX[s] * w, y + DY[t.dir] * (k * 3 + 0.5) + DY[s] * w, z + 1.8 + k * 2);
        p.line(from, to, 2, 0xffffff, 0.55 * (1 - k));
      }
  } else {
    p.line(iso(x, y, z), iso(x, y, z + (t.kind === 'umbrella' ? 3.1 : 2.6)), 3.5, 0xe9e2d2, alpha);
  }
}

export const canopyHeight = (t: Pick<Tool, 'kind'>): number => (t.kind === 'umbrella' ? 2.4 : 2.1);

/** The part of a cover that hangs over its neighbours, drawn after the town. */
export function drawCanopy(p: Painter, t: Tool, z: number, time: number, alpha: number, load: number): void {
  const { x, y } = t;
  const worn = 1 - t.hp / t.maxHp;
  if (t.kind === 'umbrella') {
    const n = 12;
    const bend = load * 0.18 + Math.sin(time * 2 + t.id) * 0.03;
    const rim = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + Math.PI / n;
      return { a, p: iso(x + Math.cos(a) * 1.55, y + Math.sin(a) * 1.55, z + 2.4 - bend + (i % 2) * 0.08) };
    });
    const apex = iso(x, y, z + 3.35 - bend * 0.5);
    const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => Math.sin(rim[i]!.a + 0.26 + Math.PI / 4) - Math.sin(rim[j]!.a + 0.26 + Math.PI / 4));
    for (const i of order) {
      const a = rim[i]!;
      const b = rim[(i + 1) % n]!;
      const light = Math.cos(a.a + 0.26 - Math.PI * 0.95) * 0.16;
      const torn = worn > 0.35 && i % 5 === 2;
      p.tri(apex, a.p, b.p, shade(i % 2 ? 0xfff3dc : 0xe4572e, light - 0.05), torn ? alpha * 0.25 : alpha);
    }
    p.dot(apex, 3, 0xfff3dc, alpha);
  } else if (t.kind === 'awning') {
    const s = turn(t.dir);
    const flap = Math.sin(time * 3 + t.id) * 0.04;
    const at = (f: number, w: number, h: number) => iso(x + DX[t.dir] * f + DX[s] * w, y + DY[t.dir] * f + DY[s] * w, z + h);
    for (let i = 0; i < 6; i++) {
      const a = -1.5 + i * 0.5;
      const torn = worn > 0.35 && i === 4;
      const c = shade(i % 2 ? 0xf6f2e6 : 0x2f9c95, t.dir === 0 || t.dir === 3 ? -0.12 : 0);
      p.quad(at(-0.5, a, 2.7), at(-0.5, a + 0.5, 2.7), at(1.5, a + 0.5, 1.95 + flap - load * 0.2), at(1.5, a, 1.95 + flap - load * 0.2), c, torn ? alpha * 0.25 : alpha);
    }
    p.line(at(-0.5, -1.5, 2.7), at(-0.5, 1.5, 2.7), 3, 0xe9e2d2, alpha);
  }
}
