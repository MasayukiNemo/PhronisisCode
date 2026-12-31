import { describe, expect, it } from 'vitest';
import { buildRoute } from './route';
import {
  addTransitStops,
  busGuideText,
  combineRouteTransit,
  formatTransitDistance,
  mergeTransitStops,
  routeBoundingBox,
  routeTransitStops,
  stationGuideText,
  transitFromFeatures,
  transitGeoJson,
  transitGuidanceAt,
  transitInBox,
  type TransitStop,
} from './transit';

const point = (x: number, y: number) => ({
  type: 'Point',
  coordinates: [136.9 + x, 35.12 + y],
});

function feature(properties: Record<string, unknown>, x = 0, y = 0) {
  return { properties, geometry: point(x, y) };
}

// ~111m per 0.001 deg lat; ~91m per 0.001 deg lon at lat 35.12.
function routeNorth(lengthSteps: number) {
  const pts = [];
  for (let i = 0; i <= lengthSteps; i++) {
    pts.push({ lon: 136.9, lat: 35.12 + i * 0.001, ele: 10 });
  }
  return buildRoute(pts, 'scenario', 'テスト');
}

describe('transitFromFeatures', () => {
  it('extracts named stations (railway/rail) and bus stops and ignores other POIs', () => {
    const stops = transitFromFeatures([
      feature({ class: 'railway', subclass: 'subway', name: '桜山' }),
      feature({ class: 'railway', subclass: 'station', name: '金山' }),
      feature({ class: 'bus', subclass: 'bus_stop', name: '桜山' }),
      feature({ class: 'bus', subclass: 'bus_station', name: '名古屋駅前' }),
      feature({ class: 'rail', subclass: 'station', name: '旧タイル駅' }),
      feature({ class: 'railway', subclass: '', name: '種別なし駅' }),
      feature({ class: 'shop', subclass: 'stationery', name: '文具店' }),
      feature({ class: 'railway', subclass: 'station', name: '' }),
      feature({ class: 'railway', subclass: 'subway' }),
      { properties: { class: 'railway', subclass: 'station', name: '線' }, geometry: { type: 'LineString', coordinates: [] } },
    ]);
    expect(stops).toEqual([
      { name: '桜山', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.12 },
      { name: '金山', kind: 'station', detail: 'station', lon: 136.9, lat: 35.12 },
      { name: '桜山', kind: 'bus', detail: 'bus_stop', lon: 136.9, lat: 35.12 },
      { name: '名古屋駅前', kind: 'bus', detail: 'bus_station', lon: 136.9, lat: 35.12 },
      { name: '旧タイル駅', kind: 'station', detail: 'station', lon: 136.9, lat: 35.12 },
      { name: '種別なし駅', kind: 'station', detail: '', lon: 136.9, lat: 35.12 },
    ]);
  });
});

describe('mergeTransitStops', () => {
  it('dedupes same kind+name nearby (platforms/opposite sides) but keeps same name elsewhere and different kinds', () => {
    const a: TransitStop = { name: '桜山', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.12 };
    const busNear: TransitStop = { name: '桜山', kind: 'bus', detail: 'bus_stop', lon: 136.9003, lat: 35.1202 };
    const busDuplicate: TransitStop = { name: '桜山', kind: 'bus', detail: 'bus_stop', lon: 136.9005, lat: 35.1204 };
    const busFar: TransitStop = { name: '桜山', kind: 'bus', detail: 'bus_stop', lon: 136.92, lat: 35.12 };
    const merged = mergeTransitStops([a, busNear], [busDuplicate, busFar]);
    expect(merged.length).toBe(3);
    expect(merged.filter((s) => s.kind === 'bus').length).toBe(2);
  });

  it('reports only newly added stops (incremental projection) and buckets by kind+name', () => {
    const existing: TransitStop[] = [
      { name: '桜山', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.12 },
      { name: '桜山', kind: 'bus', detail: 'bus_stop', lon: 136.9, lat: 35.12 },
    ];
    const result = addTransitStops(existing, [
      { name: '桜山', kind: 'station', detail: 'station', lon: 136.9004, lat: 35.1202 }, // dup
      { name: '桜山', kind: 'bus', detail: 'bus_stop', lon: 136.9004, lat: 35.1202 }, // dup
      { name: '御器所', kind: 'station', detail: 'subway', lon: 136.925, lat: 35.136 },
      { name: '御器所', kind: 'bus', detail: 'bus_stop', lon: 136.9251, lat: 35.1361 },
    ]);
    expect(result.added.map((s) => `${s.kind}|${s.name}`)).toEqual([
      'station|御器所',
      'bus|御器所',
    ]);
    expect(result.stops.length).toBe(4);
    expect(result.stops[0]).toBe(existing[0]);
  });

  it('does not mutate the existing array and respects maxStops', () => {
    const existing = [{ name: 'A', kind: 'bus' as const, detail: '', lon: 136.9, lat: 35.12 }];
    const merged = mergeTransitStops(existing, [
      { name: 'B', kind: 'bus', detail: '', lon: 136.91, lat: 35.12 },
    ], 150, 1);
    expect(existing.length).toBe(1);
    expect(merged.length).toBe(1);
  });
});

describe('routeTransitStops', () => {
  it('projects stops onto the route, keeps stations within 350m and bus stops within 70m, and sorts by s', () => {
    const route = routeNorth(10); // ~1111m north
    const stops: TransitStop[] = [
      { name: '駅A', kind: 'station', detail: 'station', lon: 136.902, lat: 35.123 }, // ~182m east, ~333m along
      { name: '駅B', kind: 'station', detail: 'station', lon: 136.906, lat: 35.125 }, // ~546m east -> out
      { name: 'バスA', kind: 'bus', detail: 'bus_stop', lon: 136.9003, lat: 35.125 }, // ~27m east, ~555m along
      { name: 'バスB', kind: 'bus', detail: 'bus_stop', lon: 136.903, lat: 35.126 }, // ~273m east -> out
      { name: 'バスC', kind: 'bus', detail: 'bus_stop', lon: 136.9, lat: 35.128 }, // on route near 890m
    ];
    const along = routeTransitStops(stops, route);
    expect(along.map((s) => s.name)).toEqual(['駅A', 'バスA', 'バスC']);
    const station = along[0];
    expect(station.s).toBeGreaterThan(320);
    expect(station.s).toBeLessThan(350);
    expect(station.lateralM).toBeGreaterThan(170);
    expect(station.lateralM).toBeLessThan(200);
    const busA = along[1];
    expect(busA.lateralM).toBeLessThan(35);
    expect(along[2].s).toBeGreaterThan(850);
    expect(along[2].s).toBeLessThan(920);
  });

  it('records both passes of a loop route so a stop at the start/end is found near s=0 as well', () => {
    const route = buildRoute(
      [
        { lon: 136.9, lat: 35.12, ele: 0 },
        { lon: 136.9, lat: 35.124, ele: 0 },
        { lon: 136.903, lat: 35.124, ele: 0 },
        { lon: 136.903, lat: 35.12, ele: 0 },
        { lon: 136.9, lat: 35.12, ele: 0 },
      ],
      'scenario',
      'ループ',
    );
    const stop: TransitStop = { name: '桜山', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.12 };
    const along = routeTransitStops([stop], route);
    expect(along.length).toBe(2);
    expect(along[0].s).toBeLessThan(10);
    expect(along[1].s).toBeGreaterThan(route.total - 10);
    // Map labels show the stop only once even though guidance sees both passes.
    const geo = transitGeoJson(along);
    expect(geo.features.length).toBe(1);
    const guidance = transitGuidanceAt(along, 0);
    expect(guidance.nextStation?.name).toBe('桜山');
    expect(guidance.nextStation?.aheadM).toBeLessThan(10);
  });

  it('returns empty for a route without points or stops far away', () => {
    const route = routeNorth(5);
    expect(routeTransitStops([], route)).toEqual([]);
    expect(
      routeTransitStops(
        [{ name: '遠い', kind: 'station', detail: '', lon: 140, lat: 36 }],
        route,
      ),
    ).toEqual([]);
  });

  it('filters incoming stops by padded route bbox, sorts incrementally merged passes, and caps output', () => {
    const route = routeNorth(10);
    const box = routeBoundingBox(route, 350)!;
    const near: TransitStop = { name: '近い', kind: 'bus', detail: '', lon: 136.901, lat: 35.125 };
    const far: TransitStop = { name: '遠い', kind: 'bus', detail: '', lon: 136.95, lat: 35.125 };
    expect(transitInBox([near, far], box)).toEqual([near]);
    expect(transitInBox([near], null)).toEqual([]);
    expect(routeBoundingBox({ ...route, points: [] })).toBeNull();

    const a = { ...near, s: 400, lateralM: 5 };
    const b = { ...near, name: '前', s: 100, lateralM: 5 };
    const merged = combineRouteTransit([a], [b]);
    expect(merged.map((x) => x.s)).toEqual([100, 400]);
    expect(combineRouteTransit([a], [b], 1).map((x) => x.s)).toEqual([100]);
    // maxStopsOut cap on direct projection.
    const many: TransitStop[] = Array.from({ length: 5 }, (_, i) => ({
      name: `停留所${i}`,
      kind: 'bus' as const,
      detail: '',
      lon: 136.9,
      lat: 35.12 + i * 0.001,
    }));
    expect(routeTransitStops(many, route, undefined, 2).length).toBe(2);
  });
});

describe('transit guidance', () => {
  const route = routeNorth(20);
  const along = routeTransitStops(
    [
      { name: '桜山', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.128 },
      { name: '瑞穂区役所', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.138 },
      { name: '桜山一丁目', kind: 'bus', detail: 'bus_stop', lon: 136.9, lat: 35.123 },
      { name: '市立大学病院', kind: 'bus', detail: 'bus_stop', lon: 136.9, lat: 35.126 },
    ],
    route,
  );

  it('picks the next station/bus ahead and the nearest bus stop', () => {
    const g = transitGuidanceAt(along, 100);
    expect(g.nextStation?.name).toBe('桜山');
    expect(g.nextStation!.aheadM).toBeGreaterThan(700);
    expect(g.nextBus?.name).toBe('桜山一丁目');
    expect(g.nextBus!.aheadM).toBeGreaterThan(200);
    expect(g.nearestBus?.name).toBe('桜山一丁目');
    expect(g.nextStation && stationGuideText(g)).toBe('次の桜山駅 まで 790m');
    expect(busGuideText(g)).toBe('次のバス停 桜山一丁目 まで 230m');
  });

  it('handles passing a stop, nearest-behind, no upcoming bus within 500m, and no station ahead', () => {
    // Next station is ahead; the nearby bus stop has just been passed (behind within 300m).
    const gEnd = transitGuidanceAt(along, 750);
    expect(gEnd.nextStation?.name).toBe('桜山');
    expect(gEnd.nextBus).toBeNull();
    expect(gEnd.nearestBus?.name).toBe('市立大学病院');
    expect(gEnd.nearestBus?.ahead).toBe(false);
    expect(busGuideText(gEnd)).toContain('最寄りバス停 市立大学病院 バス停');
    expect(busGuideText(gEnd)).toContain('後方');

    const gStart = transitGuidanceAt(along, 0);
    expect(stationGuideText(gStart)).toBe('次の桜山駅 まで 890m');

    // Immediately alongside a stop counts as "まもなく"/"通過", not skipped.
    const atBus = along.find((s) => s.name === '桜山一丁目')!;
    const gAt = transitGuidanceAt(along, atBus.s + 2);
    expect(gAt.nextBus?.name).toBe('桜山一丁目');
    expect(busGuideText(gAt)).toBe('桜山一丁目 バス停 まもなく');
    const gPassed = transitGuidanceAt(along, atBus.s + 12);
    expect(gPassed.nextBus?.name).toBe('市立大学病院');
    const gJustPassed = transitGuidanceAt(along, atBus.s + 30);
    expect(busGuideText(gJustPassed)).toContain('市立大学病院');
  });

  it('formats distances and empty guidance', () => {
    expect(formatTransitDistance(-5)).toBe('まもなく');
    expect(formatTransitDistance(14)).toBe('まもなく');
    expect(formatTransitDistance(44)).toBe('40m');
    expect(formatTransitDistance(996)).toBe('1.0km');
    expect(formatTransitDistance(1240)).toBe('1.2km');
    const empty = transitGuidanceAt([], 0);
    expect(stationGuideText(empty)).toBe('前方に駅なし');
    expect(busGuideText(empty)).toBe('近くにバス停なし');
    expect(stationGuideText({ nextStation: { name: '新瑞橋', aheadM: 5 }, nextBus: null, nearestStation: null, nearestBus: null })).toBe('新瑞橋駅 まもなく');
    expect(busGuideText({ nextStation: null, nextBus: null, nearestStation: null, nearestBus: { name: '瑞穂運動場西', distanceM: 25, ahead: false } })).toBe('瑞穂運動場西 バス停 通過');
    // No upcoming station within 3km: show the nearest station behind within 500m.
    const station = along.find((s) => s.kind === 'station' && s.name === '桜山')!;
    const gBehind = transitGuidanceAt(along, station.s + 20);
    expect(gBehind.nextStation).not.toBeNull(); // 瑞穂区役所 is still within 3km
    const gOnlyBehind = transitGuidanceAt([station], station.s + 120);
    expect(gOnlyBehind.nextStation).toBeNull();
    expect(gOnlyBehind.nearestStation?.name).toBe('桜山');
    expect(stationGuideText(gOnlyBehind)).toBe('最寄り駅 桜山駅 まで 120m（後方）');
    const gPassedStation = transitGuidanceAt([station], station.s + 25);
    expect(stationGuideText(gPassedStation)).toBe('桜山駅 通過');
    const gFarBehind = transitGuidanceAt([station], station.s + 600);
    expect(gFarBehind.nearestStation).toBeNull();
    expect(stationGuideText(gFarBehind)).toBe('前方に駅なし');
    expect(
      stationGuideText({
        nextStation: null,
        nextBus: null,
        nearestStation: { name: '桜山', distanceM: 120, ahead: true },
        nearestBus: null,
      }),
    ).toBe('最寄り駅 桜山駅 まで 120m');
    // Names that already include 駅 / バス停 are not doubled.
    expect(
      stationGuideText({
        nextStation: { name: '名古屋駅', aheadM: 300 },
        nextBus: null,
        nearestStation: null,
        nearestBus: null,
      }),
    ).toBe('次の名古屋駅 まで 300m');
    expect(
      stationGuideText({
        nextStation: { name: '新幹線駅', aheadM: 5 },
        nextBus: null,
        nearestStation: null,
        nearestBus: null,
      }),
    ).toBe('新幹線駅 まもなく');
    expect(
      busGuideText({
        nextStation: null,
        nextBus: { name: '中央バス停', aheadM: 80 },
        nearestStation: null,
        nearestBus: null,
      }),
    ).toBe('次の中央バス停 まで 80m');
  });

  it('keeps sparse adjacent segments in one pass', () => {
    // A straight route with sparse 200m points: a stop near two adjacent segments is ONE pass.
    const sparse = buildRoute(
      [
        { lon: 136.9, lat: 35.12, ele: 0 },
        { lon: 136.9, lat: 35.1218, ele: 0 }, // ~200m
        { lon: 136.9, lat: 35.1236, ele: 0 }, // ~200m
      ],
      'scenario',
      'sparse',
    );
    const stop: TransitStop = { name: '沿道', kind: 'bus', detail: '', lon: 136.9002, lat: 35.1218 };
    const along = routeTransitStops([stop], sparse);
    expect(along.length).toBe(1);
    expect(along[0].s).toBeCloseTo(200, 0);
  });
});

describe('transitGeoJson', () => {
  it('builds labeled point features with station priority', () => {
    const fc = transitGeoJson([
      { name: '桜山', kind: 'station', detail: 'subway', lon: 136.9, lat: 35.12, s: 10, lateralM: 5 },
      { name: '桜山一丁目', kind: 'bus', detail: 'bus_stop', lon: 136.901, lat: 35.121, s: 20, lateralM: 5 },
    ]);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.map((f) => f.properties.label)).toEqual(['桜山駅', '桜山一丁目 バス停']);
    expect(fc.features.map((f) => f.properties.priority)).toEqual([0, 1]);
    expect(fc.features[0].geometry.coordinates).toEqual([136.9, 35.12]);
    const suffixed = transitGeoJson([
      { name: '名古屋駅', kind: 'station', detail: 'station', lon: 136.9, lat: 35.12, s: 0, lateralM: 0 },
      { name: '中央バス停', kind: 'bus', detail: 'bus_stop', lon: 136.9, lat: 35.12, s: 0, lateralM: 0 },
    ]);
    expect(suffixed.features.map((f) => f.properties.label)).toEqual(['名古屋駅', '中央バス停']);
  });
});
