/**
 * Grade sensation (uphill / downhill feel) without 3D terrain.
 *
 * Real city grades on the scenario routes are mostly gentle (median ~1.2%, p90 ~3.8%),
 * so the strength saturates with tanh after a small deadband and combines several cues:
 *  - horizon shift (camera top padding; uphill raises it, downhill lowers it)
 *  - camera pitch (uphill only: the road looms and the horizon rises; downhill keeps the
 *    base pitch because P1 at 88deg has almost no room up to maxPitch 89)
 *  - zoom breathing (uphill narrows in, downhill widens out)
 *  - speed-line overlay opacity (downhill and fast only)
 */
import { CAM_LIMITS } from './config';

export interface GradeFeelParams {
  /** tanh scale (after deadband): at this grade the effect reaches ~76% of its maximum. */
  gradeRef: number;
  /** Grades within +/- this fraction are treated as flat (deadband against DEM wobble). */
  deadband: number;
  /** Top-padding shift in px at full strength (the horizon itself moves half of this). */
  horizonMaxPx: number;
  /** Pitch degrees subtracted at full uphill strength (downhill keeps the base pitch). */
  pitchUpDeg: number;
  /** Zoom-in delta at full uphill strength. */
  zoomUp: number;
  /** Zoom-out magnitude at full downhill strength. */
  zoomDown: number;
  /** Smoothing time constant for the grade tracker. */
  tauSec: number;
  speedLineMinKmh: number;
  speedLineFullKmh: number;
  speedLineMaxOpacity: number;
  minPitch: number;
  maxPitch: number;
  minZoom: number;
  maxZoom: number;
}

export const GRADE_FEEL: GradeFeelParams = {
  gradeRef: 0.025,
  deadband: 0.004,
  horizonMaxPx: 160,
  pitchUpDeg: 4,
  zoomUp: 0.12,
  zoomDown: 0.25,
  tauSec: 0.5,
  speedLineMinKmh: 24,
  speedLineFullKmh: 36,
  speedLineMaxOpacity: 0.32,
  minPitch: CAM_LIMITS.pitch.min,
  maxPitch: CAM_LIMITS.pitch.max,
  minZoom: CAM_LIMITS.zoom.min,
  maxZoom: CAM_LIMITS.zoom.max,
};

/** Smooth signed strength in [-1, 1] for a grade (rise/run). 0 within the deadband or invalid input. */
export function gradeStrength(
  grade: number,
  refGrade: number = GRADE_FEEL.gradeRef,
  deadband: number = GRADE_FEEL.deadband,
): number {
  if (!Number.isFinite(grade) || !Number.isFinite(refGrade) || refGrade <= 0) return 0;
  if (!Number.isFinite(deadband)) return 0;
  const abs = Math.abs(grade);
  const db = Math.max(0, deadband);
  if (abs <= db) return 0;
  const mag = Math.tanh((abs - db) / refGrade);
  return grade < 0 ? -mag : mag;
}

function noNegZero(v: number): number {
  return v === 0 ? 0 : v;
}

/**
 * Top-padding offset for a grade: uphill raises the horizon (negative = less top padding),
 * downhill lowers it (positive = more top padding). 0 on flat ground.
 */
export function horizonOffsetForGrade(
  grade: number,
  p: GradeFeelParams = GRADE_FEEL,
): number {
  return noNegZero(-gradeStrength(grade, p.gradeRef, p.deadband) * p.horizonMaxPx);
}

/**
 * Effective camera pitch for a grade: uphill lowers pitch; downhill keeps the base pitch.
 * The grade delta is clamped inside CAM_LIMITS; a base already outside the limits (for example
 * the pitch-40 overview during the ride-start glide) passes through unchanged.
 */
export function gradePitchFor(
  grade: number,
  basePitch: number,
  p: GradeFeelParams = GRADE_FEEL,
): number {
  if (!Number.isFinite(basePitch) || basePitch < p.minPitch || basePitch > p.maxPitch) {
    return basePitch;
  }
  const s = gradeStrength(grade, p.gradeRef, p.deadband);
  if (s <= 0) return basePitch;
  const room = Math.max(0, basePitch - p.minPitch);
  return basePitch - Math.min(s * p.pitchUpDeg, room);
}

/**
 * Effective zoom for a grade: uphill zooms in slightly, downhill zooms out (wider, faster).
 * The grade delta is clamped inside CAM_LIMITS; a base outside the limits (zoom-16 glide start)
 * passes through unchanged.
 */
export function gradeZoomFor(
  grade: number,
  baseZoom: number,
  p: GradeFeelParams = GRADE_FEEL,
): number {
  if (!Number.isFinite(baseZoom) || baseZoom < p.minZoom || baseZoom > p.maxZoom) {
    return baseZoom;
  }
  const s = gradeStrength(grade, p.gradeRef, p.deadband);
  const delta =
    s >= 0
      ? Math.min(s * p.zoomUp, Math.max(0, p.maxZoom - baseZoom))
      : -Math.min(-s * p.zoomDown, Math.max(0, baseZoom - p.minZoom));
  return baseZoom + delta;
}

/** Opacity (0..max) of the downhill speed-line overlay for a grade and speed. */
export function speedLineOpacity(
  grade: number,
  speedKmh: number,
  p: GradeFeelParams = GRADE_FEEL,
): number {
  if (!Number.isFinite(speedKmh)) return 0;
  const s = gradeStrength(grade, p.gradeRef, p.deadband);
  if (s >= 0) return 0;
  const span = p.speedLineFullKmh - p.speedLineMinKmh;
  if (span <= 0) return 0;
  const speedT = Math.max(0, Math.min(1, (speedKmh - p.speedLineMinKmh) / span));
  return Math.max(0, Math.min(1, -s)) * speedT * p.speedLineMaxOpacity;
}
