import { MODEL } from './config';

export type ModelParams = typeof MODEL;

export function powerFromCadence(cadenceRpm: number, m: ModelParams = MODEL): number {
  const c = Math.max(0, Math.min(m.maxCadenceRpm, cadenceRpm));
  return m.pRefW * (c / m.refCadenceRpm);
}

export function clampGrade(grade: number, m: ModelParams = MODEL): number {
  return Math.max(-m.gradeClamp, Math.min(m.gradeClamp, grade));
}

/** Resistive force (N) at speed v: gravity slope + rolling + aerodynamic drag. */
export function resistanceForce(speedMps: number, grade: number, m: ModelParams = MODEL): number {
  const theta = Math.atan(clampGrade(grade, m));
  return (
    m.massKg * m.g * Math.sin(theta) +
    m.crr * m.massKg * m.g * Math.cos(theta) +
    0.5 * m.rho * m.cda * speedMps * speedMps
  );
}

/** Speed where assumed power balances resistance. 0 when there is no power. */
export function equilibriumSpeed(powerW: number, grade: number, m: ModelParams = MODEL): number {
  if (powerW <= 0) return 0;
  const g = clampGrade(grade, m);
  const f = (v: number) => powerW - resistanceForce(v, g, m) * v;
  let lo = 0.01;
  let hi = 40;
  if (f(lo) <= 0) return 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return Math.min(hi, m.maxEqSpeedMps);
}

/**
 * Equilibrium speed with a user-set drivetrain development (meters per pedal revolution).
 * On flat ground speed is exactly cadence/60 * development. Slopes keep the resistance ratio
 * of the power model: uphill is slower, downhill is faster, capped at maxEqSpeedMps.
 */
export function equilibriumSpeedWithDevelopment(
  cadenceRpm: number,
  grade: number,
  developmentM: number,
  m: ModelParams = MODEL,
): number {
  const cad = Math.max(0, Math.min(m.maxCadenceRpm, cadenceRpm));
  if (cad <= 0 || developmentM <= 0) return 0;
  const flatSpeed = (cad / 60) * developmentM;
  const power = powerFromCadence(cad, m);
  const flatEq = equilibriumSpeed(power, 0, m);
  if (flatEq <= 0) return Math.min(flatSpeed, m.maxEqSpeedMps);
  const gradeFactor = equilibriumSpeed(power, grade, m) / flatEq;
  return Math.min(m.maxEqSpeedMps, flatSpeed * gradeFactor);
}

/** Simple visual slope cue: move the horizon line by shifting the ride camera's top padding. */
export const HORIZON_GRADE = {
  /** Pixel top-padding shift at the clamped grade (the horizon moves by half of this). */
  maxOffsetPx: 160,
  /** Grades beyond +/- this fraction show the full offset. */
  clampGrade: 0.12,
  /** Smoothing time constant for the horizon shift. */
  tauSec: 0.5,
} as const;

/**
 * Horizon offset in pixels for a grade (rise/run): uphill raises the horizon (negative = less top
 * padding), downhill lowers it (positive = more top padding). 0 on flat ground.
 */
export function horizonOffsetForGrade(
  grade: number,
  maxOffsetPx: number = HORIZON_GRADE.maxOffsetPx,
  clampGrade: number = HORIZON_GRADE.clampGrade,
): number {
  if (!Number.isFinite(grade) || clampGrade <= 0) return 0;
  const norm = Math.max(-1, Math.min(1, grade / clampGrade));
  const offset = -norm * maxOffsetPx;
  return offset === 0 ? 0 : offset;
}

/** Approach the equilibrium speed with a time constant (virtual inertia). */
export function advanceSpeed(
  speedMps: number,
  eqSpeedMps: number,
  dt: number,
  m: ModelParams = MODEL,
): number {
  const tau = eqSpeedMps >= speedMps ? m.tauAccelSec : m.tauCoastSec;
  const k = Math.exp(-dt / tau);
  return eqSpeedMps + (speedMps - eqSpeedMps) * k;
}
