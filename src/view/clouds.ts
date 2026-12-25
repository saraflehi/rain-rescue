import type Phaser from 'phaser';
import type { CloudKind } from '../sim/types.ts';

const LOOK: Record<CloudKind, { light: string; dark: string; puffs: [number, number, number][] }> = {
  drizzle: { light: '#dfe6f1', dark: '#94a3bd', puffs: [[-52, 12, 32], [-20, -8, 40], [24, -4, 36], [56, 14, 28], [0, 18, 38]] },
  sprinter: { light: '#d6f0f3', dark: '#6fa9b8', puffs: [[-66, 14, 18], [-38, 8, 26], [0, 0, 34], [38, 2, 34], [62, 12, 22]] },
  hail: { light: '#eef3ff', dark: '#8c93c9', puffs: [[-48, 14, 32], [-24, -14, 32], [10, -22, 34], [40, -4, 34], [60, 16, 24], [4, 14, 40]] },
  thunder: { light: '#9a96b8', dark: '#3f3d63', puffs: [[-58, 14, 32], [-34, -14, 38], [6, -26, 42], [42, -8, 38], [62, 16, 28], [0, 14, 44]] },
  mother: { light: '#8397bd', dark: '#2c3a63', puffs: [[-66, 16, 32], [-46, -14, 38], [-8, -32, 46], [34, -20, 42], [64, 8, 34], [-20, 20, 42], [26, 20, 42]] },
};

/** Paint each cloud once into a texture: soft shading, and a face that shows its temper. */
export function makeCloudTextures(scene: Phaser.Scene): void {
  for (const [kind, look] of Object.entries(LOOK) as [CloudKind, (typeof LOOK)[CloudKind]][]) {
    const key = `cloud-${kind}`;
    if (scene.textures.exists(key)) continue;
    const tex = scene.textures.createCanvas(key, 440, 300)!;
    const c = tex.getContext();
    c.translate(220, 156);
    // The Mother Cloud is drawn a little smaller to leave room for her crown.
    const size = kind === 'mother' ? 1.68 : 2;
    c.scale(size, size);
    const shape = new Path2D();
    for (const [x, y, r] of look.puffs) {
      shape.moveTo(x + r, y);
      shape.arc(x, y, r, 0, Math.PI * 2);
    }
    const fill = c.createLinearGradient(0, -60, 0, 58);
    fill.addColorStop(0, look.light);
    fill.addColorStop(1, look.dark);
    c.fillStyle = fill;
    c.fill(shape);
    c.save();
    c.clip(shape);
    for (const [x, y, r] of look.puffs) {
      const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, 1, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.55)');
      g.addColorStop(0.7, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
    face(c, kind);
    tex.refresh();
  }
}

function face(c: CanvasRenderingContext2D, kind: CloudKind): void {
  const ink = '#1b2338';
  c.strokeStyle = c.fillStyle = kind === 'thunder' || kind === 'mother' ? '#f7f3e8' : ink;
  c.lineWidth = 3.4;
  c.lineCap = 'round';
  const eye = (x: number, y: number, rx: number, ry: number): void => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fill();
  };
  const curve = (a: number, b: number, d: number, e: number, f: number, g: number): void => {
    c.beginPath();
    c.moveTo(a, b);
    c.quadraticCurveTo(d, e, f, g);
    c.stroke();
  };
  if (kind === 'drizzle') {
    curve(-19, 6, -13, 11, -7, 6);
    curve(7, 6, 13, 11, 19, 6);
    curve(-5, 21, 0, 17, 5, 21);
  } else if (kind === 'sprinter') {
    eye(18, 4, 3.6, 5.5);
    eye(38, 4, 3.6, 5.5);
    curve(20, 17, 28, 25, 38, 16);
    for (const y of [-6, 6, 18]) curve(-92, y, -84, y, -74, y);
  } else if (kind === 'hail') {
    eye(-13, 5, 3.6, 4.4);
    eye(13, 5, 3.6, 4.4);
    curve(-21, -4, -14, -2, -7, 1);
    curve(21, -4, 14, -2, 7, 1);
    c.strokeRect(-8, 15, 16, 6);
  } else {
    const k = kind === 'mother' ? 1.25 : 1;
    eye(-16 * k, 5, 4.6 * k, 5.6 * k);
    eye(16 * k, 5, 4.6 * k, 5.6 * k);
    curve(-28 * k, -10, -18 * k, -4, -8 * k, -1);
    curve(28 * k, -10, 18 * k, -4, 8 * k, -1);
    if (kind === 'mother') {
      eye(0, 25, 9, 7);
      c.strokeStyle = '#f2b134';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(-26, -62);
      c.lineTo(-20, -84);
      c.lineTo(-8, -70);
      c.lineTo(2, -90);
      c.lineTo(12, -70);
      c.lineTo(24, -82);
      c.lineTo(28, -60);
      c.stroke();
    } else curve(-10, 23, 0, 15, 10, 23);
  }
}
