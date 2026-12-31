import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenarioViaText, scenariosForKm } from './scenarios';

describe('SCENARIOS', () => {
  it('has 6 one-way and 3 round-trip scenarios for each distance (54 total)', () => {
    expect(SCENARIOS.length).toBe(54);
    for (const km of [5, 10, 20, 30, 40, 50]) {
      const list = scenariosForKm(km);
      expect(list.length).toBe(9);
      expect(list.filter((s) => !s.roundTrip).length).toBe(6);
      expect(list.filter((s) => s.roundTrip).length).toBe(3);
    }
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(54);
    expect(new Set(SCENARIOS.map((s) => s.file)).size).toBe(54);
  });

  it('baked lengths stay within ±15% of the target distance', () => {
    for (const s of SCENARIOS) {
      expect(s.lengthKm).toBeGreaterThan(0);
      expect(Math.abs(s.lengthKm - s.km)).toBeLessThanOrEqual(s.km * 0.15);
    }
  });

  it('has named start/goal, round-trip loops, and distinct landmarks within each distance', () => {
    for (const s of SCENARIOS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.startName.length).toBeGreaterThan(0);
      expect(s.endName.length).toBeGreaterThan(0);
      expect(s.file).toBe(`scenarios/${s.id}.json`);
      if (s.roundTrip) {
        expect(s.startName).toBe(s.endName);
        expect(s.viaNames.length).toBe(2);
        expect(new Set([s.startName, ...s.viaNames]).size).toBe(3);
      } else {
        expect(s.startName).not.toBe(s.endName);
        expect(s.viaNames.length).toBe(0);
      }
    }
    // Per distance: 6 one-way pairs (12 landmarks) + 3 loops (3 landmarks each)
    // = 21 distinct landmarks and no reuse between one-way and loop courses.
    for (const km of [5, 10, 20, 30, 40, 50]) {
      const list = scenariosForKm(km);
      const names = list.flatMap((s) =>
        s.roundTrip ? [s.startName, ...s.viaNames] : [s.startName, s.endName],
      );
      expect(names.length).toBe(21);
      expect(new Set(names).size).toBe(21);
    }
    const oneWay = SCENARIOS.filter((s) => !s.roundTrip);
    expect(new Set(oneWay.map((s) => `${s.startName}→${s.endName}`)).size).toBe(36);
    const loops = SCENARIOS.filter((s) => s.roundTrip);
    expect(new Set(loops.map((s) => `${s.startName}|${s.viaNames.join('|')}`)).size).toBe(18);
  });

  it('renders start, via points and goal as an arrow text', () => {
    const oneWay = SCENARIOS.find((s) => !s.roundTrip)!;
    expect(scenarioViaText(oneWay)).toBe(`${oneWay.startName} → ${oneWay.endName}`);
    const loop = SCENARIOS.find((s) => s.roundTrip)!;
    expect(scenarioViaText(loop)).toBe(
      [loop.startName, ...loop.viaNames, loop.endName].join(' → '),
    );
  });
});
