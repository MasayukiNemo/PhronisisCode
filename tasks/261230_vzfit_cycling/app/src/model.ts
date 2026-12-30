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
