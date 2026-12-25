import type { Dir, Level, Outcome, OutcomeKind } from '../sim/types.ts';
import { LEVELS } from '../sim/levels.ts';
import { hashSeed, Rng } from '../sim/rng.ts';

/** One day of the Open-Meteo daily forecast, in the units it returns. */
export interface WeatherDay {
  code: number;
  rainMm: number;
  /** Chance of rain, 0..100. */
  chance: number;
  windKmh: number;
  /** Degrees the wind blows from: 0 is north, 90 is east. */
  windFrom: number;
}

export interface Place {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
}

/** Hand-written storms, used when there is no connection. They are not real records. */
export const SAVED_STORMS: { name: string; days: WeatherDay[] }[] = [
  {
    name: 'Autumn front',
    days: [
      { code: 61, rainMm: 4, chance: 70, windKmh: 22, windFrom: 250 },
      { code: 63, rainMm: 11, chance: 85, windKmh: 34, windFrom: 265 },
      { code: 80, rainMm: 7, chance: 60, windKmh: 40, windFrom: 300 },
      { code: 65, rainMm: 22, chance: 90, windKmh: 38, windFrom: 240 },
      { code: 95, rainMm: 26, chance: 80, windKmh: 45, windFrom: 270 },
    ],
  },
  {
    name: 'Summer thunder',
    days: [
      { code: 51, rainMm: 1, chance: 35, windKmh: 9, windFrom: 180 },
      { code: 80, rainMm: 9, chance: 55, windKmh: 18, windFrom: 170 },
      { code: 95, rainMm: 19, chance: 65, windKmh: 26, windFrom: 200 },
      { code: 96, rainMm: 24, chance: 70, windKmh: 31, windFrom: 220 },
      { code: 99, rainMm: 34, chance: 75, windKmh: 42, windFrom: 190 },
    ],
  },
  {
    name: 'Monsoon week',
    days: [
      { code: 63, rainMm: 16, chance: 88, windKmh: 20, windFrom: 210 },
      { code: 65, rainMm: 30, chance: 94, windKmh: 24, windFrom: 200 },
      { code: 82, rainMm: 38, chance: 95, windKmh: 30, windFrom: 190 },
      { code: 65, rainMm: 41, chance: 97, windKmh: 27, windFrom: 220 },
      { code: 95, rainMm: 55, chance: 96, windKmh: 36, windFrom: 205 },
    ],
  },
];

/** Compass bearing to map edge. North is -y and east is +x. */
export function edgeFromBearing(deg: number): Dir {
  const quarter = Math.round((((deg % 360) + 360) % 360) / 90) % 4;
  return ([3, 0, 1, 2] as const)[quarter]!;
}

/** The kind of storm a WMO weather code most resembles. */
export function kindFromCode(d: WeatherDay): OutcomeKind {
  if (d.code >= 96) return 'hail';
  if (d.code === 95) return 'thunder';
  if (d.code >= 80 && d.code <= 82) return 'showers';
  if (d.rainMm >= 10 || d.code === 65 || d.code === 63) return 'downpour';
  return 'drizzle';
}

/**
 * Turn real weather into playable odds. Chance of rain becomes the chance of the
 * forecast storm. The rest goes to milder weather, or to wind-driven showers on
 * blustery days. Even a dry week keeps a light drizzle so there is a game to play.
 */
export function daysFromWeather(days: WeatherDay[]): Outcome[][] {
  return days.map((d, i) => {
    const from = edgeFromBearing(d.windFrom);
    const ramp = 0.9 + i * 0.12;
    const strength = Math.min(2, (0.75 + Math.sqrt(Math.max(0, d.rainMm)) * 0.14) * ramp);
    const p = Math.round(Math.min(90, Math.max(50, d.chance)) / 5) / 20;
    const main = kindFromCode(d);
    const other: OutcomeKind = main === 'drizzle' ? 'showers' : d.windKmh >= 30 && main !== 'showers' ? 'showers' : 'drizzle';
    return [
      { kind: main, from, strength, p },
      { kind: other, from: d.windKmh >= 30 ? from : (((from + 1) % 4) as Dir), strength: Math.max(1, strength * 0.8), p: Math.round((1 - p) * 100) / 100 },
    ];
  });
}

export function weatherLevel(name: string, blurb: string, days: WeatherDay[], id: string): Level {
  const base = LEVELS[hashSeed(id) % LEVELS.length]!;
  return { ...base, id, name, blurb, drops: 135, rain: 1.45, tools: LEVELS[2]!.tools, days: daysFromWeather(days.slice(0, 5)) };
}

/** Everyone who plays on the same UTC date gets the same town and the same weather. */
export function dailyLevel(date = new Date()): { level: Level; seed: number; key: string } {
  const key = date.toISOString().slice(0, 10);
  const seed = hashSeed(`rain-rescue:${key}`);
  const rng = new Rng(seed);
  const codes = [61, 63, 65, 80, 95, 96];
  const wind = rng.range(0, 360);
  const days = Array.from({ length: 5 }, (_, i) => ({
    code: i === 0 ? 61 : rng.pick(codes),
    rainMm: rng.range(2, 8 + i * 6),
    chance: rng.range(50, 90),
    windKmh: rng.range(8, 45),
    windFrom: wind + rng.range(-100, 100),
  }));
  return { level: weatherLevel(`Daily storm, ${key}`, 'One storm a day, the same for everyone.', days, `daily-${key}`), seed, key };
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
  return res.json();
}

export async function findPlaces(query: string): Promise<Place[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(query)}`;
  const data = (await getJson(url)) as { results?: Partial<Place>[] };
  return (data.results ?? []).map((r) => ({
    name: r.name ?? query,
    country: r.country ?? '',
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
  }));
}

export function parseForecast(raw: unknown): WeatherDay[] {
  const d = (raw as { daily?: Record<string, (number | null)[]> }).daily;
  const codes = d?.weather_code;
  if (!d || !codes?.length) throw new Error('The forecast came back empty');
  const num = (key: string, i: number): number => Number(d[key]?.[i] ?? 0);
  return codes.map((c, i) => ({
    code: Number(c ?? 0),
    rainMm: num('precipitation_sum', i),
    chance: num('precipitation_probability_max', i),
    windKmh: num('wind_speed_10m_max', i),
    windFrom: num('wind_direction_10m_dominant', i),
  }));
}

export async function fetchForecast(p: Place): Promise<WeatherDay[]> {
  const daily = 'weather_code,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant';
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&daily=${daily}&forecast_days=5&timezone=auto`;
  return parseForecast(await getJson(url));
}
