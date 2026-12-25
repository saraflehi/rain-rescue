import type Phaser from 'phaser';

export const HW = 32;
export const HH = 16;
export const ZH = 18;

export interface P {
  x: number;
  y: number;
}
export const iso = (x: number, y: number, z: number): P => ({ x: (x - y) * HW, y: (x + y) * HH - z * ZH });

export function mix(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
export const shade = (c: number, k: number): number => (k < 0 ? mix(c, 0x141c30, -k) : mix(c, 0xffffff, k));

/** Drain the colour out of something. 0 is a rainy-day grey, 1 is full colour. */
export function tint(c: number, sat: number): number {
  const l = ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.55 + (c & 255) * 0.15;
  const g = Math.round(l * 0.8 + 24);
  return mix((Math.round(g * 0.93) << 16) | (g << 8) | Math.min(255, Math.round(g * 1.1)), c, sat);
}

/** Flat-shaded isometric shapes on a Phaser Graphics object. */
export class Painter {
  readonly g: Phaser.GameObjects.Graphics;
  constructor(g: Phaser.GameObjects.Graphics) {
    this.g = g;
  }
  tri(a: P, b: P, c: P, color: number, alpha = 1): void {
    this.g.fillStyle(color, alpha).fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  }
  quad(a: P, b: P, c: P, d: P, color: number, alpha = 1): void {
    this.g.fillStyle(color, alpha);
    this.g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    this.g.fillTriangle(a.x, a.y, c.x, c.y, d.x, d.y);
  }
  line(a: P, b: P, width: number, color: number, alpha = 1): void {
    this.g.lineStyle(width, color, alpha).lineBetween(a.x, a.y, b.x, b.y);
  }
  dot(p: P, r: number, color: number, alpha = 1): void {
    this.g.fillStyle(color, alpha).fillCircle(p.x, p.y, r);
  }
  oval(p: P, rx: number, ry: number, color: number, alpha = 1): void {
    this.g.fillStyle(color, alpha).fillEllipse(p.x, p.y, rx * 2, ry * 2, 20);
  }
  /** Horizontal rectangle at height z. */
  top(x0: number, y0: number, x1: number, y1: number, z: number, color: number, alpha = 1): void {
    this.quad(iso(x0, y0, z), iso(x1, y0, z), iso(x1, y1, z), iso(x0, y1, z), color, alpha);
  }
  outline(x0: number, y0: number, x1: number, y1: number, z: number, width: number, color: number, alpha = 1): void {
    const c = [iso(x0, y0, z), iso(x1, y0, z), iso(x1, y1, z), iso(x0, y1, z)] as const;
    for (let i = 0; i < 4; i++) this.line(c[i]!, c[(i + 1) % 4]!, width, color, alpha);
  }
  /** Vertical face looking toward +y (down-left on screen). */
  left(x0: number, x1: number, y: number, z0: number, z1: number, color: number, alpha = 1): void {
    this.quad(iso(x0, y, z1), iso(x1, y, z1), iso(x1, y, z0), iso(x0, y, z0), color, alpha);
  }
  /** Vertical face looking toward +x (down-right on screen). */
  right(x: number, y0: number, y1: number, z0: number, z1: number, color: number, alpha = 1): void {
    this.quad(iso(x, y0, z1), iso(x, y1, z1), iso(x, y1, z0), iso(x, y0, z0), color, alpha);
  }
  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, color: number): void {
    this.left(x0, x1, y1, z0, z1, shade(color, -0.12));
    this.right(x1, y0, y1, z0, z1, shade(color, -0.34));
    this.top(x0, y0, x1, y1, z1, shade(color, 0.1));
  }
}
