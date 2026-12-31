import { describe, expect, it } from 'vitest';
import {
  GRADE_FEEL,
  gradePitchFor,
  gradeStrength,
  gradeZoomFor,
  horizonOffsetForGrade,
  speedLineOpacity,
} from './gradefeel';

describe('grade feel', () => {
  it('is neutral on flat ground, inside the deadband, and for invalid input', () => {
    expect(gradeStrength(0)).toBe(0);
    expect(gradeStrength(Number.NaN)).toBe(0);
    expect(gradeStrength(0.003)).toBe(0);
    expect(gradeStrength(-0.004)).toBe(0);
    expect(horizonOffsetForGrade(0)).toBe(0);
    expect(Object.is(horizonOffsetForGrade(0), -0)).toBe(false);
    expect(horizonOffsetForGrade(0.003)).toBe(0);
    expect(gradePitchFor(0, 88)).toBe(88);
    expect(gradePitchFor(0.003, 88)).toBe(88);
    expect(gradeZoomFor(0, 24.7)).toBe(24.7);
    expect(gradeZoomFor(-0.003, 24.7)).toBe(24.7);
    expect(speedLineOpacity(0, 40)).toBe(0);
    expect(speedLineOpacity(-0.003, 40)).toBe(0);
    expect(speedLineOpacity(0.03, 40)).toBe(0);
    // Invalid speed / parameters never produce NaN.
    expect(speedLineOpacity(-0.05, Number.NaN)).toBe(0);
    expect(gradeStrength(0.03, Number.NaN)).toBe(0);
    expect(gradeStrength(0.03, 0.025, Number.NaN)).toBe(0);
    // Just past the deadband the effect starts from zero smoothly.
    expect(Math.abs(horizonOffsetForGrade(0.0041))).toBeLessThan(1);
  });

  it('responds at typical city grades (1-4%) and saturates smoothly', () => {
    // tanh((0.012 - 0.004) / 0.025) = 0.3095 -> ~49.5px top padding (~25px horizon shift)
    expect(horizonOffsetForGrade(0.012)).toBeCloseTo(-49.5, 0);
    expect(horizonOffsetForGrade(-0.012)).toBeCloseTo(49.5, 0);
    expect(gradeStrength(0.012)).toBeGreaterThan(0.25);
    expect(gradeStrength(0.012)).toBeLessThan(0.4);
    const s3 = gradeStrength(0.03);
    expect(s3).toBeGreaterThan(0.7);
    expect(s3).toBeLessThan(0.85);
    // Saturation: 5% and 50% differ by only a few pixels.
    expect(horizonOffsetForGrade(0.05)).toBeCloseTo(-GRADE_FEEL.horizonMaxPx * 0.9508, 0);
    expect(horizonOffsetForGrade(0.5)).toBeCloseTo(-GRADE_FEEL.horizonMaxPx, 1);
    // Uphill raises the horizon (negative padding offset), downhill lowers it.
    expect(horizonOffsetForGrade(0.02)).toBeLessThan(0);
    expect(horizonOffsetForGrade(-0.02)).toBeGreaterThan(0);
  });

  it('lowers pitch on climbs and keeps the base pitch on descents', () => {
    expect(gradePitchFor(0.012, 88)).toBeCloseTo(86.76, 1);
    expect(gradePitchFor(0.03, 88)).toBeLessThan(88);
    expect(gradePitchFor(0.03, 88)).toBeGreaterThan(84);
    // Downhill does not pretend to tilt pitch: P1 at 88 has no room under maxPitch 89.
    expect(gradePitchFor(-0.03, 88)).toBe(88);
    expect(gradePitchFor(-0.03, 80)).toBe(80);
    // Clamped to min pitch on extreme climbs.
    expect(gradePitchFor(0.5, 62)).toBe(GRADE_FEEL.minPitch);
    // A base outside the camera limits (ride-start glide) passes through unchanged.
    expect(gradePitchFor(0.03, 40)).toBe(40);
    expect(gradePitchFor(0, 40)).toBe(40);
  });

  it('breathes zoom: uphill narrows in, downhill widens out, clamped', () => {
    expect(gradeZoomFor(0.03, 24.7)).toBeGreaterThan(24.7);
    expect(gradeZoomFor(0.03, 24.7)).toBeLessThan(24.9);
    expect(gradeZoomFor(-0.03, 24.7)).toBeLessThan(24.7);
    expect(gradeZoomFor(-0.03, 24.7)).toBeGreaterThan(24.4);
    expect(gradeZoomFor(0.5, 25)).toBe(GRADE_FEEL.maxZoom);
    expect(gradeZoomFor(-0.5, 17.5)).toBe(GRADE_FEEL.minZoom);
    // A base outside the camera limits (ride-start glide) passes through unchanged.
    expect(gradeZoomFor(0.03, 16)).toBe(16);
    expect(gradeZoomFor(-0.03, 16)).toBe(16);
  });

  it('shows speed lines only when downhill and fast', () => {
    expect(speedLineOpacity(-0.03, 20)).toBe(0);
    expect(speedLineOpacity(-0.03, 24)).toBe(0);
    expect(speedLineOpacity(-0.03, 30)).toBeGreaterThan(0.1);
    expect(speedLineOpacity(-0.03, 40)).toBeGreaterThan(speedLineOpacity(-0.03, 30));
    // tanh strength saturates: a steep downhill and fast speed reach the cap.
    expect(speedLineOpacity(-0.5, 60)).toBeCloseTo(GRADE_FEEL.speedLineMaxOpacity, 2);
    // A moderate city descent already reads at normal riding speed.
    expect(speedLineOpacity(-0.03, 32)).toBeGreaterThan(0.15);
    // Steeper downhill gives stronger lines at the same speed.
    expect(speedLineOpacity(-0.04, 35)).toBeGreaterThan(speedLineOpacity(-0.01, 35));
  });
});
