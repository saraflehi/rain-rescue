import { DX, DY, turn } from './types.ts';
import type { Dir, ToolKind } from './types.ts';

export interface ToolSpec {
  name: string;
  cost: number;
  hp: number;
  /** Can it be aimed? */
  aimed: boolean;
  job: string;
  catch: string;
}

export const TOOLS: Record<ToolKind, ToolSpec> = {
  umbrella: { name: 'Umbrella', cost: 30, hp: 100, aimed: false, job: 'Shelters a 3×3 area', catch: 'Sheds the water around its rim' },
  gutter: { name: 'Gutter', cost: 4, hp: 60, aimed: true, job: 'Carries water where you point it', catch: 'Overflows, and cannot climb' },
  barrel: { name: 'Rain barrel', cost: 20, hp: 70, aimed: false, job: 'Stores water to spend', catch: 'Bursts if left full' },
  garden: { name: 'Garden', cost: 18, hp: 50, aimed: false, job: 'Drinks water and grows', catch: 'Drowns in deep water' },
  awning: { name: 'Awning', cost: 22, hp: 80, aimed: true, job: 'Throws rain in one direction', catch: 'Fast clouds tear it' },
  fan: { name: 'Fan', cost: 32, hp: 70, aimed: true, job: 'Blows clouds off course', catch: 'Spends water while it runs' },
};

export const TOOL_ORDER: ToolKind[] = ['umbrella', 'gutter', 'barrel', 'garden', 'awning', 'fan'];

export const BARREL_CAPACITY = 6;
export const FAN_RANGE = 3.6;
export const GARDEN_STAGES = [2, 5] as const;

export type Cell = readonly [number, number];

/** Cells a cover shelters from falling rain. */
export function coverCells(kind: ToolKind, x: number, y: number, dir: Dir): Cell[] {
  const out: Cell[] = [];
  if (kind === 'umbrella') {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) out.push([x + i, y + j]);
  } else if (kind === 'awning') {
    const side = turn(dir);
    for (let f = 0; f <= 1; f++)
      for (let s = -1; s <= 1; s++) out.push([x + DX[dir] * f + DX[side] * s, y + DY[dir] * f + DY[side] * s]);
  }
  return out;
}

/** Cells where a cover drops the rain it caught. */
export function runoffCells(kind: ToolKind, x: number, y: number, dir: Dir): Cell[] {
  const out: Cell[] = [];
  if (kind === 'umbrella') {
    for (let s = -1; s <= 1; s++) out.push([x + s, y - 2], [x + s, y + 2], [x - 2, y + s], [x + 2, y + s]);
  } else if (kind === 'awning') {
    const side = turn(dir);
    for (let s = -1; s <= 1; s++) out.push([x + DX[dir] * 2 + DX[side] * s, y + DY[dir] * 2 + DY[side] * s]);
  }
  return out;
}

export const gardenStage = (store: number): 0 | 1 | 2 => (store >= GARDEN_STAGES[1] ? 2 : store >= GARDEN_STAGES[0] ? 1 : 0);

/** Holding out for a fuller barrel pays better, right up until it bursts. */
export const barrelValue = (store: number): number => Math.floor(store * 4 * (0.6 + 0.6 * (store / BARREL_CAPACITY)));
