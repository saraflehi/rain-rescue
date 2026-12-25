import type { Dir, Level, Outcome, OutcomeKind } from './types.ts';

const E: Dir = 0;
const S: Dir = 1;
const W: Dir = 2;
const N: Dir = 3;

const o = (p: number, kind: OutcomeKind, from: Dir, strength = 1): Outcome => ({ p, kind, from, strength });

/**
 * heights: one digit per tile.
 * objects: . grass  # street  T tree  D drain  ~ river
 *          H house  B bakery  S school  L library
 */
export const LEVELS: Level[] = [
  {
    id: 'bakers-hill',
    name: "Baker's Hill",
    blurb: 'Everything the bakery sheds rolls down to the school.',
    heights: [
      '3333322222',
      '3333322222',
      '3332222221',
      '2222222211',
      '2222211111',
      '2222111111',
      '1111111100',
      '1111110000',
      '1111100000',
      '1111000000',
    ],
    objects: [
      'T...#....T',
      '..B.#..H..',
      '....#.....',
      '.H..#...T.',
      '#########.',
      '....#.....',
      '.T..#..H..',
      '..H.#.....',
      '....###S..',
      'T...#...D.',
    ],
    drops: 95,
    rain: 1.45,
    tools: ['umbrella', 'gutter', 'barrel', 'garden'],
    days: [
      [o(1, 'drizzle', W)],
      [o(0.7, 'drizzle', W, 1.5), o(0.3, 'showers', N)],
      [o(0.6, 'showers', N, 1.5), o(0.4, 'downpour', W)],
      [o(0.5, 'downpour', W, 1.4), o(0.3, 'hail', N), o(0.2, 'showers', E, 2)],
    ],
  },
  {
    id: 'market-steps',
    name: 'Market Steps',
    blurb: 'Three terraces, two drains, and gravity never takes a day off.',
    heights: [
      '444444333333',
      '444444333333',
      '444433333333',
      '333333333222',
      '333333222222',
      '333222222222',
      '222222222211',
      '222222111111',
      '222211111111',
      '111111111110',
      '111111110000',
      '111111000000',
    ],
    objects: [
      'T....#.....T',
      '..H..#..L...',
      '.....#......',
      '.....#...H..',
      '############',
      '..B..#......',
      '.....#..H..T',
      'T....#......',
      '..H..#######',
      '.....#...H..',
      '.S...D......',
      'T..........D',
    ],
    drops: 125,
    rain: 1.75,
    tools: ['umbrella', 'gutter', 'barrel', 'garden', 'awning', 'fan'],
    days: [
      [o(0.75, 'drizzle', N, 1.5), o(0.25, 'showers', W)],
      [o(0.6, 'downpour', W), o(0.4, 'hail', N)],
      [o(0.55, 'hail', N, 1.5), o(0.45, 'showers', E, 2)],
      [o(0.5, 'thunder', W), o(0.3, 'downpour', N, 1.4), o(0.2, 'hail', E, 1.5)],
      [o(0.6, 'thunder', N, 1.5), o(0.4, 'downpour', W, 1.7)],
    ],
  },
  {
    id: 'old-harbour',
    name: 'Old Harbour',
    blurb: 'A town in a bowl. The sea is close, but the quay is in the way.',
    heights: [
      '333333333333',
      '322222222223',
      '322222222223',
      '322111111223',
      '322111111122',
      '321111111122',
      '321110001112',
      '321100000112',
      '221100000111',
      '221110001111',
      '222211111110',
      '222222111100',
    ],
    objects: [
      'T....#.....T',
      '..H..#..H...',
      '.....#......',
      '...B.#...L..',
      '.....#......',
      '############',
      '..H..#......',
      '.....#.S..H.',
      '.....D......',
      '...H.#......',
      'T....#.H...~',
      'T....#....~~',
    ],
    drops: 150,
    rain: 1.5,
    tools: ['umbrella', 'gutter', 'barrel', 'garden', 'awning', 'fan'],
    days: [
      [o(0.65, 'downpour', W), o(0.35, 'showers', N, 1.5)],
      [o(0.5, 'thunder', N), o(0.5, 'hail', W, 1.5)],
      [o(0.5, 'downpour', E, 1.6), o(0.3, 'showers', S, 2), o(0.2, 'thunder', W, 1.5)],
      [o(0.6, 'hail', N, 2), o(0.4, 'thunder', E, 1.5)],
      [o(0.7, 'mother', W), o(0.3, 'mother', N, 1.4)],
    ],
  },
];
