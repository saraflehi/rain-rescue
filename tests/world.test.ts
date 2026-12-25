import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/sim/levels.ts';
import { BARREL_CAPACITY, barrelValue } from '../src/sim/tools.ts';
import { downhill, World } from '../src/sim/world.ts';
import type { Level, Outcome } from '../src/sim/types.ts';

const flat = (rows: string[], heights = rows.map((r) => '1'.repeat(r.length)), days?: Outcome[][]): Level => ({
  id: 't', name: 't', blurb: '', heights, objects: rows, drops: 1000, rain: 1,
  tools: ['umbrella', 'gutter', 'barrel', 'garden', 'awning', 'fan'],
  days: days ?? [[{ kind: 'drizzle', from: 2, strength: 1, p: 1 }]],
});
const field = (n = 7): string[] => Array.from({ length: n }, () => '#'.repeat(n));
const sum = (w: World): number => w.water.reduce((a, b) => a + b, 0);
const run = (w: World, seconds: number): void => {
  for (let i = 0; i < seconds * 20; i++) w.step();
};

describe('water', () => {
  it('conserves volume and never goes negative while flowing', () => {
    const w = new World(LEVELS[1]!, 1);
    w.water[5] = 20;
    w.water[70] = 3;
    for (let i = 0; i < 500; i++) w.flow();
    expect(sum(w)).toBeCloseTo(23, 8);
    expect(Math.min(...w.water)).toBeGreaterThanOrEqual(0);
  });

  it('settles level on flat ground', () => {
    const w = new World(flat(field()), 1);
    w.water[0] = 4.9;
    for (let i = 0; i < 4000; i++) w.flow();
    expect(Math.max(...w.water) - Math.min(...w.water)).toBeLessThan(0.01);
  });

  it('runs downhill', () => {
    const w = new World(flat(['###'], ['210']), 1);
    w.water[0] = 0.9;
    for (let i = 0; i < 600; i++) w.flow();
    expect(w.water[2]).toBeGreaterThan(0.85);
    expect(downhill(w, 0, 0)[0]).toEqual([0, 0]);
  });

  it.each(LEVELS.map((l) => [l.id, l] as const))('accounts for every drop across a full game: %s', (_id, level) => {
    const w = new World(level, 42);
    w.place('umbrella', 3, 2);
    w.place('barrel', 1, 6);
    w.place('garden', 6, 7);
    for (let n = 0; n < 9000 && (w.phase === 'plan' || w.phase === 'storm'); n++) {
      if (w.phase === 'plan') w.startStorm();
      if (n % 100 === 0) for (const t of w.tools) w.bank(t);
      w.step();
    }
    const l = w.ledger;
    expect(l.rained).toBeGreaterThan(20);
    expect(w.totalWater() + l.drained + l.soaked + l.banked + l.drunk).toBeCloseTo(l.rained, 6);
  });
});

describe('covers', () => {
  it('an umbrella moves rain to its rim and keeps the volume', () => {
    const w = new World(flat(field()), 1);
    w.place('umbrella', 3, 3);
    w.rainOn(3, 3, 1.2);
    expect(w.water[w.at(3, 3)]).toBe(0);
    expect(w.water[w.at(3, 1)]).toBeCloseTo(0.1);
    expect(sum(w)).toBeCloseTo(1.2);
  });

  it('keeps the volume at the edge of the map', () => {
    const w = new World(flat(field()), 1);
    w.place('umbrella', 0, 0);
    w.rainOn(0, 0, 1);
    expect(sum(w)).toBeCloseTo(1);
  });

  it('an awning throws everything the way it faces', () => {
    const w = new World(flat(field()), 1);
    w.place('awning', 3, 3, 0);
    w.rainOn(3, 3, 0.9);
    expect(w.water[w.at(5, 3)]).toBeCloseTo(0.3);
    expect(w.water[w.at(1, 3)]).toBe(0);
  });

  it('shelters the building beneath it', () => {
    const rows = field();
    rows[3] = '##H####';
    const w = new World(flat(rows), 1);
    w.place('umbrella', 3, 3);
    w.rainOn(2, 3, 2);
    expect(w.buildings[0]!.hp).toBe(100);
  });
});

describe('tools', () => {
  it('a gutter carries water along its direction', () => {
    const w = new World(flat(['#####']), 1);
    for (let x = 0; x < 4; x++) w.place('gutter', x, 0, 0);
    w.water[0] = 1;
    run(w, 6);
    expect(w.water[4]).toBeGreaterThan(0.6);
  });

  it('a gutter cannot climb', () => {
    const w = new World(flat(['##'], ['12']), 1);
    w.place('gutter', 0, 0, 0);
    w.water[0] = 0.5;
    run(w, 1);
    expect(w.water[1]).toBe(0);
  });

  it('a barrel bursts when full and gives its water back to the street', () => {
    const w = new World(flat(field()), 1);
    w.place('barrel', 3, 3);
    for (let i = 0; i < 20 * 14 && w.tools.length; i++) {
      w.water[w.at(3, 3)] = Math.max(1, w.water[w.at(3, 3)]!);
      w.step();
    }
    expect(w.tools).toHaveLength(0);
    expect(w.water[w.at(3, 3)]).toBeGreaterThan(BARREL_CAPACITY * 0.5);
  });

  it('a fuller barrel pays more per unit', () => {
    expect(barrelValue(6) / 6).toBeGreaterThan(barrelValue(3) / 3);
  });

  it('a garden grows on a little water and drowns in a lot', () => {
    const w = new World(flat(['#']), 1);
    const g = w.place('garden', 0, 0)!;
    w.water[0] = 0.5;
    run(w, 2);
    expect(g.store).toBeGreaterThan(0.2);
    w.water[0] = 9;
    run(w, 6);
    expect(w.tools).toHaveLength(0);
  });

  it('refuses occupied tiles, buildings and empty pockets', () => {
    const w = new World(flat(['H#']), 1);
    expect(w.place('barrel', 0, 0)).toBeNull();
    expect(w.place('barrel', 1, 0)).not.toBeNull();
    expect(w.place('garden', 1, 0)).toBeNull();
    const poor = new World({ ...flat(['##']), drops: 3 }, 1);
    expect(poor.place('gutter', 0, 0)).toBeNull();
  });

  it('a fan pushes a cloud off its line and spends drops', () => {
    const rows = field(9);
    rows[4] = '####H####';
    const calm = new World(flat(rows), 3);
    const windy = new World(flat(rows), 3);
    windy.place('fan', 1, 4, 3);
    const before = windy.drops;
    for (const w of [calm, windy]) {
      w.startStorm();
      run(w, 6);
    }
    expect(windy.clouds[0]!.y).toBeLessThan(calm.clouds[0]!.y - 0.5);
    expect(windy.drops).toBeLessThan(before);
  });
});

describe('fairness', () => {
  it('the same seed and the same moves give the same game', () => {
    const go = (): string => {
      const w = new World(LEVELS[2]!, 77);
      w.place('umbrella', 3, 2);
      w.startStorm();
      run(w, 30);
      return JSON.stringify([w.dryness, w.phase, [...w.water]]);
    };
    expect(go()).toBe(go());
  });

  it('buying radar never changes the weather', () => {
    for (let s = 0; s < 40; s++) {
      const a = new World(LEVELS[0]!, s);
      const b = new World(LEVELS[0]!, s);
      a.day = b.day = 3;
      a.odds = b.odds = a.forecast.map((o) => o.p);
      b.scan();
      expect(b.actual).toBe(a.actual);
      expect(b.odds[b.forecast.indexOf(b.actual)]).toBeGreaterThan(0);
    }
  });
});
