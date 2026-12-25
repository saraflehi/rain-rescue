/**
 * Plays every level many times with simple bots and prints the results.
 *
 *   node scripts/balance.ts [level-id] [rain,rain,...]
 *
 * Pass a level id to test one level, so levels can run side by side.
 * A fair level is lost by doing nothing and won by ordinary, sensible play.
 */
import { LEVELS } from '../src/sim/levels.ts';
import { BARREL_CAPACITY, coverCells, TOOLS } from '../src/sim/tools.ts';
import { World } from '../src/sim/world.ts';
import type { Level } from '../src/sim/types.ts';

type Bot = (w: World) => void;

const covers: Bot = (w) => {
  for (const t of w.tools) if (t.hp < t.maxHp * 0.6) w.repair(t);
  while (w.drops >= TOOLS.umbrella.cost) {
    let best: [number, number, number] = [0, 0, 0];
    for (let y = 0; y < w.h; y++)
      for (let x = 0; x < w.w; x++) {
        if (!w.canPlace('umbrella', x, y)) continue;
        let gain = 0;
        for (const [a, b] of coverCells('umbrella', x, y, 0)) {
          if (!w.inside(a, b)) continue;
          const i = w.at(a, b);
          const home = w.buildingAt[i];
          if (home && home.hp > 0 && !w.coverAt[i]) gain += 200 - home.hp;
        }
        if (gain > best[0]) best = [gain, x, y];
      }
    if (!best[0]) return;
    w.place('umbrella', best[1], best[2]);
  }
};

/** Barrels go where water has gathered. */
const barrels = (w: World, limit: number): void => {
  while (w.drops >= TOOLS.barrel.cost && w.tools.filter((t) => t.kind === 'barrel').length < limit) {
    let best = -1;
    let depth = 0.1;
    for (let i = 0; i < w.water.length; i++) {
      const x = i % w.w;
      const y = Math.floor(i / w.w);
      if (w.canPlace('barrel', x, y) && w.water[i]! > depth) {
        depth = w.water[i]!;
        best = i;
      }
    }
    if (best < 0) return;
    w.place('barrel', best % w.w, Math.floor(best / w.w));
  }
};

const bots: Record<string, Bot> = {
  nothing: () => {},
  'covers only': covers,
  balanced: (w) => {
    for (const t of w.tools) if (t.kind === 'barrel' && t.store > BARREL_CAPACITY * 0.9) w.bank(t);
    if (w.phase === 'storm') barrels(w, 5);
    covers(w);
  },
};

export function play(level: Level, seed: number, bot: Bot): World {
  const w = new World(level, seed);
  for (let guard = 0; guard < 40000 && (w.phase === 'plan' || w.phase === 'storm'); guard++) {
    if (guard % 20 === 0) bot(w);
    if (w.phase === 'plan') {
      for (let i = 0; i < 100; i++) w.step();
      w.startStorm();
    }
    w.step();
  }
  return w;
}

const RUNS = 24;
const [only, scales] = process.argv.slice(2);
const cases = LEVELS.filter((l) => !only || l.id === only).flatMap((l) =>
  scales ? scales.split(',').map((r) => ({ ...l, rain: Number(r) })) : [l],
);
for (const level of cases) {
  console.log(`\n${level.name}  rain ×${level.rain}`);
  for (const [name, bot] of Object.entries(bots)) {
    let wins = 0;
    let dry = 0;
    let stars = 0;
    let days = 0;
    let time = 0;
    for (let s = 0; s < RUNS; s++) {
      const w = play(level, s * 7919 + 1, bot);
      wins += Number(w.phase === 'won');
      dry += w.dryness;
      stars += w.stars;
      days += w.day + 1;
      time += w.time;
    }
    const f = (n: number): string => (n / RUNS).toFixed(1).padStart(6);
    console.log(`  ${name.padEnd(12)} wins ${String(Math.round((wins / RUNS) * 100)).padStart(3)}%  dryness ${f(dry)}  stars ${f(stars)}  days ${f(days)}  seconds ${f(time)}`);
  }
}
