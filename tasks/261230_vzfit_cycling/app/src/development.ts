import { DEVELOPMENT } from './config';

/** localStorage key for the "meters traveled per pedal revolution" setting. */
export const DEVELOPMENT_KEY = 'vzfit.development.v1';

export type DevelopmentStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): DevelopmentStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Clamp to 1.5..15.0 m/rev and round to 0.1 m. Invalid input falls back to the default. */
export function normalizeDevelopment(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return DEVELOPMENT.defaultM;
  const clamped = Math.max(DEVELOPMENT.minM, Math.min(DEVELOPMENT.maxM, n));
  return Math.round(clamped * 10) / 10;
}

export function loadDevelopment(storage: DevelopmentStorage | null = defaultStorage()): number {
  if (!storage) return DEVELOPMENT.defaultM;
  try {
    const raw = storage.getItem(DEVELOPMENT_KEY);
    if (raw === null || raw.trim() === '') return DEVELOPMENT.defaultM;
    return normalizeDevelopment(raw);
  } catch {
    return DEVELOPMENT.defaultM;
  }
}

export function saveDevelopment(
  metersPerRev: number,
  storage: DevelopmentStorage | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(DEVELOPMENT_KEY, String(normalizeDevelopment(metersPerRev)));
  } catch {
    /* ignore storage errors */
  }
}

/** Flat-road speed in km/h for a cadence, when one pedal revolution advances `developmentM` meters. */
export function flatSpeedKmh(cadenceRpm: number, developmentM: number): number {
  return (cadenceRpm / 60) * developmentM * 3.6;
}
