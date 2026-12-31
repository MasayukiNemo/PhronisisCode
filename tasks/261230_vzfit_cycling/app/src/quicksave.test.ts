import { describe, expect, it } from 'vitest';
import { CAM_LIMITS } from './config';
import {
  makeQuickSave,
  parseQuickSave,
  QUICK_SAVE_KEY,
  quickSaveSummary,
  quickSaveToRoute,
  saveQuickSave,
  loadQuickSave,
  type QuickSaveInput,
  type QuickSaveStorage,
} from './quicksave';
import { buildRoute } from './route';

function sampleRoute(roundTrip = false) {
  const route = buildRoute(
    [
      { lon: 136.9, lat: 35.12, ele: 10 },
      { lon: 136.9, lat: 35.125, ele: 20 },
      { lon: 136.902, lat: 35.125, ele: 15 },
      { lon: 136.902, lat: 35.12, ele: 12 },
      { lon: 136.9, lat: 35.12, ele: 10 },
    ],
    'scenario',
    '往復テスト',
  );
  route.ascent = 42;
  if (roundTrip) route.roundTrip = true;
  return route;
}

function sampleInput(overrides: Partial<QuickSaveInput> = {}): QuickSaveInput {
  return {
    route: sampleRoute(true),
    ride: { s: 250, v: 4.2, cadence: 72, elapsed: 125, maxV: 7.5, cadenceSum: 8500 },
    cam: { pitch: 86, zoom: 21.5, lookAhead: 20, topPad: 140, building: 0.35 },
    activePreset: 1,
    developmentM: 6.4,
    mapMode: 'scenery',
    mapQuality: 'standard',
    rideFps: 20,
    ...overrides,
  };
}

function fakeStorage(initial: Record<string, string> = {}): QuickSaveStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('quick save', () => {
  it('round-trips a full ride state through storage and rebuilds the route', () => {
    const save = makeQuickSave(sampleInput(), 12345);
    expect(save.version).toBe(1);
    expect(save.savedAt).toBe(12345);
    expect(save.roundTrip).toBe(true);
    expect(save.name).toBe('往復テスト');
    const storage = fakeStorage();
    expect(saveQuickSave(save, storage)).toBe(true);
    expect(storage.data[QUICK_SAVE_KEY]).toContain('往復テスト');
    const loaded = loadQuickSave(storage);
    expect(loaded).not.toBeNull();
    expect(loaded!.ride).toEqual(save.ride);
    expect(loaded!.cam).toEqual(save.cam);
    expect(loaded!.activePreset).toBe(1);
    expect(loaded!.developmentM).toBeCloseTo(6.4, 6);
    expect(loaded!.mapMode).toBe('scenery');
    expect(loaded!.mapQuality).toBe('standard');
    expect(loaded!.rideFps).toBe(20);
    const route = quickSaveToRoute(loaded!);
    expect(route.name).toBe('往復テスト');
    expect(route.roundTrip).toBe(true);
    expect(route.ascent).toBe(42);
    expect(route.total).toBeGreaterThan(900);
    expect(route.points.length).toBe(save.points.length);
  });

  it('rejects malformed JSON, wrong versions, bad points and zero-length routes', () => {
    expect(parseQuickSave(null)).toBeNull();
    expect(parseQuickSave('')).toBeNull();
    expect(parseQuickSave('{')).toBeNull();
    expect(parseQuickSave(JSON.stringify({ version: 2 }))).toBeNull();
    const base = JSON.parse(JSON.stringify(makeQuickSave(sampleInput()))) as Record<string, unknown>;
    expect(parseQuickSave(JSON.stringify({ ...base, points: [] }))).toBeNull();
    expect(parseQuickSave(JSON.stringify({ ...base, points: [{ lon: 0, lat: 0, ele: 0 }] }))).toBeNull();
    expect(
      parseQuickSave(
        JSON.stringify({
          ...base,
          points: [
            { lon: 0, lat: 0, ele: 0 },
            { lon: 'x', lat: 1, ele: 0 },
          ],
        }),
      ),
    ).toBeNull();
    expect(
      parseQuickSave(
        JSON.stringify({
          ...base,
          points: [
            { lon: 0, lat: 0, ele: 0 },
            { lon: 0, lat: 0, ele: 0 },
          ],
        }),
      ),
    ).toBeNull();
  });

  it('sanitizes out-of-range values on parse (cam limits, development, settings, ride)', () => {
    const base = JSON.parse(JSON.stringify(makeQuickSave(sampleInput()))) as Record<string, any>;
    const parsed = parseQuickSave(
      JSON.stringify({
        ...base,
        source: 'bogus',
        cam: { pitch: 999, zoom: 1, lookAhead: -5, topPad: 9999, building: 0.7 },
        activePreset: 9,
        developmentM: 999,
        mapMode: 'x',
        mapQuality: 'x',
        rideFps: 47,
        ascent: -5,
        ride: { s: 1e9, v: -3, cadence: 9999, elapsed: -1, maxV: -1, cadenceSum: -9 },
      }),
    )!;
    expect(parsed).not.toBeNull();
    expect(parsed.source).toBe('fallback');
    expect(parsed.cam.pitch).toBe(CAM_LIMITS.pitch.max);
    expect(parsed.cam.zoom).toBe(CAM_LIMITS.zoom.min);
    expect(parsed.cam.lookAhead).toBe(CAM_LIMITS.lookAhead.min);
    expect(parsed.cam.topPad).toBe(CAM_LIMITS.topPad.max);
    expect(parsed.cam.building).toBe(0.35);
    expect(parsed.activePreset).toBeNull();
    expect(parsed.developmentM).toBe(15);
    expect(parsed.mapMode).toBe('simple');
    expect(parsed.mapQuality).toBe('light');
    expect(parsed.rideFps).toBe(30);
    expect(parsed.ascent).toBeGreaterThanOrEqual(0);
    const route = quickSaveToRoute(parsed);
    expect(parsed.ride.s).toBeCloseTo(route.total, 6);
    expect(parsed.ride.v).toBe(0);
    expect(parsed.ride.cadence).toBe(240);
    // Elapsed cannot be shorter than s / max speed (90km/h), and cadenceSum <= 240rpm * elapsed.
    expect(parsed.ride.elapsed).toBeGreaterThanOrEqual(parsed.ride.s / 25);
    expect(parsed.ride.maxV).toBeGreaterThanOrEqual(parsed.ride.v);
    expect(parsed.ride.cadenceSum).toBeGreaterThanOrEqual(0);
    expect(parsed.ride.cadenceSum).toBeLessThanOrEqual(240 * parsed.ride.elapsed);
  });

  it('rejects too many points (no silent truncation) and clamps extreme elevation', () => {
    const route = sampleRoute();
    const tooMany = {
      ...route,
      points: Array.from({ length: 30001 }, () => ({ lon: 136.9, lat: 35.12, ele: 0 })),
    };
    expect(() => makeQuickSave(sampleInput({ route: tooMany }))).toThrow(RangeError);

    const base = JSON.parse(JSON.stringify(makeQuickSave(sampleInput()))) as Record<string, any>;
    const tooManyRaw = JSON.parse(JSON.stringify(base));
    tooManyRaw.points = Array.from({ length: 30001 }, () => ({ lon: 136.9, lat: 35.12, ele: 0 }));
    expect(parseQuickSave(JSON.stringify(tooManyRaw))).toBeNull();

    const wildEle = JSON.parse(JSON.stringify(base));
    wildEle.points[0].ele = 999999;
    wildEle.points[1].ele = -999999;
    const parsed = parseQuickSave(JSON.stringify(wildEle))!;
    expect(parsed.points[0].ele).toBe(10000);
    expect(parsed.points[1].ele).toBe(-10000);
  });

  it('keeps a non-round-trip route flag off, clamps ride to route end on save, and handles storage failures', () => {
    const route = sampleRoute(false);
    const save = makeQuickSave(sampleInput({ route, ride: { s: route.total + 500, v: 0, cadence: 0, elapsed: 0, maxV: 0, cadenceSum: 0 } }));
    expect(save.roundTrip).toBe(false);
    expect(save.ride.s).toBeCloseTo(route.total, 6);
    expect(makeQuickSave(sampleInput({ activePreset: null })).activePreset).toBeNull();

    const failing: QuickSaveStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadQuickSave(failing)).toBeNull();
    expect(saveQuickSave(save, failing)).toBe(false);
    expect(loadQuickSave(null)).toBeNull();
    expect(saveQuickSave(save, null)).toBe(false);
  });

  it('formats a short summary with distance and elapsed time', () => {
    const save = makeQuickSave(sampleInput(), 1);
    expect(quickSaveSummary(save)).toBe('往復テスト ・ 0.25km地点 ・ 02:05');
    const longName = makeQuickSave(sampleInput({ route: { ...sampleRoute(), name: 'あ'.repeat(40) } }), 2);
    expect(quickSaveSummary(longName)).toContain('…');
    const hourly = makeQuickSave(
      sampleInput({ ride: { s: 0, v: 0, cadence: 0, elapsed: 3725, maxV: 0, cadenceSum: 0 } }),
      3,
    );
    expect(quickSaveSummary(hourly)).toContain('1:02:05');
  });

  it('rejects free-ride and open-ended routes from quick save', () => {
    const free = sampleRoute();
    free.source = 'free';
    expect(() => makeQuickSave(sampleInput({ route: free }))).toThrow();
    const open = sampleRoute();
    open.openEnded = true;
    expect(() => makeQuickSave(sampleInput({ route: open }))).toThrow();
  });
});
