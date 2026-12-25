export interface Save {
  stars: Record<string, number>;
  best: Record<string, number>;
  muted: boolean;
  contrast: boolean;
  calm: boolean;
  tutored: boolean;
}

const KEY = 'rain-rescue';

export function readSave(): Save {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fresh: Save = { stars: {}, best: {}, muted: false, contrast: false, calm, tutored: false };
  try {
    return { ...fresh, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>) };
  } catch {
    return fresh;
  }
}

export function writeSave(s: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private windows may refuse storage. The game still plays, it just forgets.
  }
}
