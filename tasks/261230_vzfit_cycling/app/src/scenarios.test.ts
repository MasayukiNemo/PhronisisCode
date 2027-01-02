import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCENARIOS, scenarioViaText, scenariosForKm } from './scenarios';
import { haversine } from './route';
import { loadStaticRoute } from './routing';

interface BakedFeature {
  type: string;
  properties: {
    name: string;
    title: string;
    description: string;
    km: number;
    startName: string;
    viaNames: string[];
    endName: string;
    roundTrip?: boolean;
    ascent: number;
    trackLength: number;
    source?: string;
  };
  geometry: { type: string; coordinates: [number, number, number][] };
}

const bakedModules = import.meta.glob('../public/scenarios/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, BakedFeature>;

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

describe('baked scenario JSON files', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has all 54 files and matches SCENARIOS metadata, geometry and elevation', () => {
    const keys = Object.keys(bakedModules);
    expect(keys.length).toBe(54);
    expect(keys.filter((k) => k.endsWith('.json')).length).toBe(54);
    let roundTripCount = 0;
    for (const s of SCENARIOS) {
      const feature = bakedModules[`../public/${s.file}`];
      expect(feature, `missing ${s.file}`).toBeDefined();
      const p = feature.properties;
      expect(p.km).toBe(s.km);
      expect(p.title).toBe(s.title);
      expect(p.description).toBe(s.description);
      expect(p.startName).toBe(s.startName);
      expect(p.viaNames).toEqual(s.viaNames);
      expect(p.endName).toBe(s.endName);
      expect(p.roundTrip === true).toBe(s.roundTrip === true);
      expect(Math.abs(s.lengthKm - p.trackLength / 1000)).toBeLessThanOrEqual(0.01);

      expect(feature.geometry.type).toBe('LineString');
      const coords = feature.geometry.coordinates;
      expect(coords.length).toBeGreaterThanOrEqual(2);
      let distance = 0;
      let ascent = 0;
      for (let i = 0; i < coords.length; i++) {
        const [lon, lat, ele] = coords[i];
        expect(Number.isFinite(lon) && Math.abs(lon) <= 180).toBe(true);
        expect(Number.isFinite(lat) && Math.abs(lat) <= 90).toBe(true);
        expect(Number.isFinite(ele)).toBe(true);
        if (i === 0) continue;
        const prev = coords[i - 1];
        distance += haversine(prev[0], prev[1], lon, lat);
        ascent += Math.max(0, ele - prev[2]);
      }
      // recomputed geometry distance must match the baked trackLength (rounding only)
      expect(Math.abs(distance - p.trackLength)).toBeLessThan(Math.max(2, p.trackLength * 0.001));
      expect(ascent).toBeCloseTo(p.ascent, 0);
      expect(Math.abs(p.trackLength / 1000 - s.km)).toBeLessThanOrEqual(s.km * 0.15);

      if (s.roundTrip) {
        roundTripCount++;
        const first = coords[0];
        const last = coords[coords.length - 1];
        expect(haversine(first[0], first[1], last[0], last[1])).toBeLessThan(1);
      }
    }
    expect(roundTripCount).toBe(18);
    // Pure validation over all 54 baked routes: allow headroom under parallel test load.
  }, 15000);

  it('loadStaticRoute loads real round-trip JSON as a single Feature with roundTrip preserved', async () => {
    const feature = bakedModules['../public/scenarios/05_7.json'];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => feature,
      })),
    );
    const route = await loadStaticRoute('/scenarios/05_7.json', 'scenario');
    expect(route.roundTrip).toBe(true);
    expect(route.source).toBe('scenario');
    expect(route.name).toContain('桜山');
    expect(route.ascent).toBe(feature.properties.ascent);
    expect(route.total).toBeCloseTo(feature.properties.trackLength, 0);
    expect(route.points.length).toBe(feature.geometry.coordinates.length);
  });
});
