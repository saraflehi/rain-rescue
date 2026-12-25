/** 0 = east (+x), 1 = south (+y), 2 = west, 3 = north. */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [1, 0, -1, 0] as const;
export const DY = [0, 1, 0, -1] as const;
export const turn = (d: Dir, n = 1): Dir => (((d + n) % 4 + 4) % 4) as Dir;

export type ToolKind = 'umbrella' | 'awning' | 'gutter' | 'barrel' | 'garden' | 'fan';
export type CloudKind = 'drizzle' | 'sprinter' | 'hail' | 'thunder' | 'mother';
export type Ground = 'grass' | 'street' | 'drain' | 'river' | 'tree';
export type BuildingKind = 'house' | 'bakery' | 'school' | 'library';

export interface Tool {
  id: number;
  kind: ToolKind;
  x: number;
  y: number;
  dir: Dir;
  hp: number;
  maxHp: number;
  /** Barrel contents, or water a garden has drunk so far. */
  store: number;
  /** Seconds spent in danger: a full barrel under pressure, or a drowning garden. */
  stress: number;
  /** Fan is currently pushing a cloud. */
  active: boolean;
}

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number;
  y: number;
  /** 100 is bone dry, 0 is washed out. */
  hp: number;
}

export interface Cloud {
  id: number;
  kind: CloudKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  payload: number;
  startPayload: number;
  age: number;
  timer: number;
  raining: boolean;
}

export type OutcomeKind = 'drizzle' | 'showers' | 'downpour' | 'hail' | 'thunder' | 'mother';

export interface Outcome {
  kind: OutcomeKind;
  /** The edge the clouds arrive from. */
  from: Dir;
  strength: number;
  /** Probability, 0..1. All outcomes of a day add up to 1. */
  p: number;
}

export interface Level {
  id: string;
  name: string;
  blurb: string;
  heights: string[];
  objects: string[];
  drops: number;
  /** Multiplies how much water every cloud carries. */
  rain: number;
  tools: ToolKind[];
  days: Outcome[][];
}

export type SimEvent =
  | { type: 'place' | 'break' | 'burst' | 'drown' | 'grow' | 'sell' | 'repair'; x: number; y: number; kind: ToolKind }
  | { type: 'bank'; x: number; y: number; amount: number }
  | { type: 'strike'; x: number; y: number; cells: number[] }
  | { type: 'lost'; x: number; y: number }
  | { type: 'storm'; day: number }
  | { type: 'clear'; day: number; call: 'hit' | 'miss' | 'none'; payout: number }
  | { type: 'end'; won: boolean };
