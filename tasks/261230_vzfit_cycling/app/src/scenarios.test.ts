import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenarioViaText, scenariosForKm } from './scenarios';

describe('SCENARIOS', () => {
  it('has 6 scenarios for each distance 5/10/20/30/40/50 km (36 total)', () => {
    expect(SCENARIOS.length).toBe(36);
    for (const km of [5, 10, 20, 30, 40, 50]) {
      expect(scenariosForKm(km).length).toBe(6);
    }
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(36);
    expect(new Set(SCENARIOS.map((s) => s.file)).size).toBe(36);
  });

  it('baked lengths stay near the target distance', () => {
    for (const s of SCENARIOS) {
      expect(s.lengthKm).toBeGreaterThan(0);
      expect(Math.abs(s.lengthKm - s.km)).toBeLessThanOrEqual(Math.max(0.9, s.km * 0.15));
    }
  });

  it('has named start/goal and via points for some scenarios', () => {
    for (const s of SCENARIOS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.startName.length).toBeGreaterThan(0);
      expect(s.endName.length).toBeGreaterThan(0);
      expect(s.file).toBe(`scenarios/${s.id}.json`);
    }
    expect(SCENARIOS.some((s) => s.viaNames.length >= 2)).toBe(true);
    expect(SCENARIOS.some((s) => s.viaNames.length === 1)).toBe(true);
    expect(SCENARIOS.some((s) => s.viaNames.length === 0)).toBe(true);
  });

  it('renders start, via points and goal as an arrow text', () => {
    const withVia = SCENARIOS.find((s) => s.viaNames.length > 0)!;
    expect(scenarioViaText(withVia)).toBe(
      [withVia.startName, ...withVia.viaNames, withVia.endName].join(' → '),
    );
  });
});
