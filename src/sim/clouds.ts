import { Rng } from './rng.ts';
import { DX, DY, turn } from './types.ts';
import type { Building, Cloud, CloudKind, Outcome, OutcomeKind } from './types.ts';

export interface CloudSpec {
  name: string;
  payload: number;
  /** Water released per second while raining. */
  rate: number;
  radius: number;
  speed: number;
  trait: string;
}

export const CLOUDS: Record<CloudKind, CloudSpec> = {
  drizzle: { name: 'Drizzle', payload: 14, rate: 1.0, radius: 1.8, speed: 0.6, trait: 'Weak but constant' },
  sprinter: { name: 'Sprinter', payload: 12, rate: 3.4, radius: 1.5, speed: 1.35, trait: 'Fast bursts, tears awnings' },
  hail: { name: 'Hail', payload: 12, rate: 1.2, radius: 1.8, speed: 0.65, trait: 'Breaks covers' },
  thunder: { name: 'Thunderhead', payload: 20, rate: 1.6, radius: 2.1, speed: 0.5, trait: 'Lightning runs through connected water' },
  mother: { name: 'Mother Cloud', payload: 42, rate: 3.0, radius: 2.7, speed: 0.45, trait: 'Drinks puddles to grow' },
};

export const OUTCOMES: Record<OutcomeKind, { name: string; clouds: CloudKind[] }> = {
  drizzle: { name: 'Steady drizzle', clouds: ['drizzle', 'drizzle'] },
  showers: { name: 'Fast showers', clouds: ['sprinter', 'sprinter'] },
  downpour: { name: 'Heavy rain', clouds: ['drizzle', 'sprinter', 'drizzle'] },
  hail: { name: 'Hail', clouds: ['hail', 'drizzle'] },
  thunder: { name: 'Thunderstorm', clouds: ['thunder', 'drizzle'] },
  mother: { name: 'Mother Cloud', clouds: ['mother'] },
};

export interface Spawn {
  at: number;
  cloud: Cloud;
}

/** The clouds an outcome sends: strength adds clouds first, then makes each one heavier. */
export function cloudList(o: Outcome): CloudKind[] {
  const base = OUTCOMES[o.kind].clouds;
  if (o.kind === 'mother') return o.strength > 1.3 ? ['drizzle', 'mother', 'drizzle'] : ['mother'];
  const n = Math.max(1, Math.round(base.length * o.strength));
  return Array.from({ length: n }, (_, i) => base[i % base.length]!);
}

export function buildWave(o: Outcome, buildings: Building[], w: number, h: number, rng: Rng, rain = 1): Spawn[] {
  const kinds = cloudList(o);
  const weight = (0.85 + 0.15 * o.strength) * rain;
  const dir = turn(o.from, 2);
  const standing = buildings.filter((b) => b.hp > 0);
  return kinds.map((kind, i) => {
    const spec = CLOUDS[kind];
    const target = rng.pick(standing.length ? standing : buildings);
    const side = turn(dir);
    const wobble = rng.range(-0.8, 0.8);
    const tx = target.x + DX[side] * wobble;
    const ty = target.y + DY[side] * wobble;
    const span = DX[dir] !== 0 ? w : h;
    const along = DX[dir] !== 0 ? tx : ty;
    const forward = DX[dir] + DY[dir] > 0;
    const back = (forward ? along : span - 1 - along) + 1 + spec.radius;
    const speed = spec.speed * rng.range(0.92, 1.08);
    return {
      at: i * (o.strength > 1.4 ? 4.5 : 6),
      cloud: {
        id: 0,
        kind,
        x: tx - DX[dir] * back,
        y: ty - DY[dir] * back,
        vx: DX[dir] * speed,
        vy: DY[dir] * speed,
        radius: spec.radius,
        payload: spec.payload * weight,
        startPayload: spec.payload * weight,
        age: 0,
        timer: 0,
        raining: false,
      },
    };
  });
}
