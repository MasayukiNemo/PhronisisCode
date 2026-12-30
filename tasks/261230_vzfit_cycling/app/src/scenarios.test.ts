import { describe, expect, it } from 'vitest';
import { SCENARIOS, scenarioViaText } from './scenarios';

describe('SCENARIOS', () => {
  it('defines 6 fixed distances from 5 km to 50 km', () => {
    expect(SCENARIOS.map((s) => s.km)).toEqual([5, 10, 20, 30, 40, 50]);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(6);
    expect(new Set(SCENARIOS.map((s) => s.file)).size).toBe(6);
  });

  it('has named start/goal and via points for the longer scenarios', () => {
    for (const s of SCENARIOS) {
      expect(s.title.length).toBeGreaterThan(0);
      expect(s.startName.length).toBeGreaterThan(0);
      expect(s.endName.length).toBeGreaterThan(0);
      expect(s.file).toBe(`scenarios/${s.id}.json`);
    }
    expect(SCENARIOS.find((s) => s.km === 20)?.viaNames).toEqual(['徳川園', '名古屋城']);
    expect(SCENARIOS.find((s) => s.km === 40)?.viaNames).toEqual(['名古屋城']);
    expect(SCENARIOS.find((s) => s.km === 50)?.viaNames).toEqual(['岡崎城']);
  });

  it('renders start, via points and goal as an arrow text', () => {
    const s20 = SCENARIOS.find((s) => s.km === 20)!;
    expect(scenarioViaText(s20)).toBe('田辺通四丁目 → 徳川園 → 名古屋城 → 熱田神宮');
    const s05 = SCENARIOS.find((s) => s.km === 5)!;
    expect(scenarioViaText(s05)).toBe('田辺通四丁目 → 熱田神宮');
  });
});
