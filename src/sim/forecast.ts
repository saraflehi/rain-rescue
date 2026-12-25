import type { Rng } from './rng.ts';
import type { Outcome } from './types.ts';

export const STAKE = 10;
export const RADAR_COST = [15, 30] as const;

/** Draw the real weather using exactly the odds shown to the player. */
export function sample(day: Outcome[], rng: Rng): number {
  let r = rng.next();
  for (let i = 0; i < day.length; i++) {
    r -= day[i]!.p;
    if (r < 0) return i;
  }
  return day.length - 1;
}

/**
 * Radar rules out one outcome that is not coming.
 *
 * The one to rule out is chosen evenly among the wrong answers, which makes
 * every remaining outcome equally likely to have survived. Rescaling the
 * remaining odds is therefore the correct Bayesian update for days of up to
 * three outcomes, so the numbers on screen stay honest.
 */
export function radar(day: Outcome[], odds: number[], actual: number, rng: Rng): number[] {
  const wrong = day.map((_, i) => i).filter((i) => i !== actual && odds[i]! > 0);
  if (!wrong.length) return odds;
  const out = rng.pick(wrong);
  const left = 1 - odds[out]!;
  return odds.map((p, i) => (i === out ? 0 : p / left));
}

/** Total returned on a correct call. Long shots pay more. */
export const payout = (p: number): number => Math.min(80, Math.round((STAKE / p) * 1.15));
