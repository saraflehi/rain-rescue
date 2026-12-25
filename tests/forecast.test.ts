import { describe, expect, it } from 'vitest';
import { radar, sample } from '../src/sim/forecast.ts';
import { LEVELS } from '../src/sim/levels.ts';
import { Rng } from '../src/sim/rng.ts';
import { dailyLevel, daysFromWeather, edgeFromBearing, parseForecast, SAVED_STORMS } from '../src/net/weather.ts';

const total = (list: { p: number }[]): number => list.reduce((s, o) => s + o.p, 0);

describe('odds', () => {
  it('every day of every level adds up to 100%', () => {
    for (const l of LEVELS) for (const d of l.days) expect(total(d)).toBeCloseTo(1);
  });

  it('a 70% forecast comes true about 70% of the time', () => {
    const rng = new Rng(5);
    const day = LEVELS[0]!.days[1]!;
    let hits = 0;
    for (let i = 0; i < 20000; i++) hits += Number(sample(day, rng) === 0);
    expect(hits / 20000).toBeCloseTo(0.7, 1);
  });

  it('odds after a radar scan are still honest', () => {
    const rng = new Rng(9);
    const day = LEVELS[0]!.days[3]!;
    const base = day.map((o) => o.p);
    let shown = 0;
    let hits = 0;
    let n = 0;
    for (let i = 0; i < 40000; i++) {
      const actual = sample(day, rng);
      const after = radar(day, base, actual, rng);
      if (after[2] !== 0) continue;
      n++;
      shown = after[0]!;
      hits += Number(actual === 0);
    }
    expect(Math.abs(hits / n - shown)).toBeLessThan(0.015);
  });
});

describe('real weather', () => {
  it('maps wind bearings to map edges', () => {
    expect([0, 90, 180, 270, 359, -90].map(edgeFromBearing)).toEqual([3, 0, 1, 2, 3, 2]);
  });

  it('builds valid days from storms, dry weeks and missing numbers', () => {
    const dry = Array.from({ length: 5 }, () => ({ code: 0, rainMm: 0, chance: 0, windKmh: 0, windFrom: 0 }));
    const gaps = parseForecast({ daily: { weather_code: [61, null], precipitation_sum: [3, null] } });
    for (const src of [dry, gaps, ...SAVED_STORMS.map((s) => s.days)])
      for (const d of daysFromWeather(src)) {
        expect(total(d)).toBeCloseTo(1);
        for (const o of d) expect(o.strength).toBeGreaterThan(0.5);
      }
  });

  it('rejects an empty reply', () => {
    expect(() => parseForecast({})).toThrow();
  });

  it('gives everyone the same storm on the same UTC date', () => {
    const a = dailyLevel(new Date('2026-03-04T01:00:00Z'));
    const b = dailyLevel(new Date('2026-03-04T23:00:00Z'));
    expect(a).toEqual(b);
    expect(dailyLevel(new Date('2026-03-05T01:00:00Z')).seed).not.toBe(a.seed);
  });
});
