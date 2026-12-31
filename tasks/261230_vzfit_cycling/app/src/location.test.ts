import { describe, expect, it } from 'vitest';
import {
  nearestAreaName,
  nearestRoadName,
  placesFromFeatures,
  pointSegmentMeters,
  roadsFromFeatures,
  type NamedPlace,
  type NamedRoad,
  type SourceFeatureLike,
} from './location';

const LAT = 35.12;
const LON = 136.94;
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180);

function at(eastM: number, northM: number): [number, number] {
  return [LON + eastM / M_PER_DEG_LON, LAT + northM / M_PER_DEG_LAT];
}

function road(name: string, clazz: string, a: [number, number], b: [number, number]): NamedRoad {
  return { name, clazz, lines: [[a, b]] };
}

describe('pointSegmentMeters', () => {
  it('measures perpendicular distance and endpoint distance', () => {
    const a: [number, number] = at(-20, 0);
    const b: [number, number] = at(20, 0);
    expect(pointSegmentMeters(LON, LAT, a, b)).toBeLessThan(0.5);
    const north = at(0, 10);
    expect(pointSegmentMeters(north[0], north[1], a, b)).toBeGreaterThan(9);
    expect(pointSegmentMeters(north[0], north[1], a, b)).toBeLessThan(11);
    const beyond = at(30, 0);
    expect(pointSegmentMeters(beyond[0], beyond[1], a, b)).toBeGreaterThan(9);
    expect(pointSegmentMeters(beyond[0], beyond[1], a, b)).toBeLessThan(11);
  });
});

describe('nearestRoadName', () => {
  it('returns the closest named line within 25m', () => {
    const roads = [
      road('遠い通り', 'primary', at(0, 30), at(100, 30)),
      road('近い通り', 'minor', at(0, 5), at(100, 5)),
    ];
    expect(nearestRoadName(roads, LON, LAT)).toBe('近い通り');
  });

  it('falls back to the second closest when the nearest is too far', () => {
    const roads = [
      road('遠い通り', 'primary', at(0, 60), at(100, 60)),
      road('少し先の通り', 'tertiary', at(0, 20), at(100, 20)),
    ];
    expect(nearestRoadName(roads, LON, LAT)).toBe('少し先の通り');
  });

  it('returns null when nothing named is within range or the line is rail', () => {
    expect(nearestRoadName([], LON, LAT)).toBeNull();
    expect(nearestRoadName([road('遠い', 'primary', at(0, 30), at(100, 30))], LON, LAT)).toBeNull();
    expect(nearestRoadName([road('遠い', 'primary', at(0, 26), at(100, 26))], LON, LAT)).toBeNull();
    expect(nearestRoadName([road('線路', 'rail', at(-20, 0), at(20, 0))], LON, LAT)).toBeNull();
    expect(nearestRoadName([road('フェリー', 'ferry', at(-20, 0), at(20, 0))], LON, LAT)).toBeNull();
    expect(nearestRoadName([road('', 'minor', at(-20, 0), at(20, 0))], LON, LAT)).toBeNull();
  });
});

describe('nearestAreaName', () => {
  function place(name: string, clazz: string, eastM: number, northM: number): NamedPlace {
    const p = at(eastM, northM);
    return { name, clazz, lon: p[0], lat: p[1] };
  }

  it('combines the nearest ward with the nearest local neighbourhood', () => {
    const places = [
      place('瑞穂区', 'suburb', 1000, -300),
      place('田辺通四丁目', 'neighbourhood', 200, 100),
      place('下山町', 'quarter', -230, 80),
    ];
    expect(nearestAreaName(places, LON, LAT)).toBe('瑞穂区 田辺通四丁目');
  });

  it('prefers a neighbourhood over a slightly closer quarter and collapses duplicates', () => {
    const places = [
      place('田辺通四丁目', 'neighbourhood', 250, 0),
      place('田辺通四丁目', 'neighbourhood', 250, 0),
      place('下山町', 'quarter', -280, 0),
    ];
    expect(nearestAreaName(places, LON, LAT)).toBe('田辺通四丁目');
  });

  it('allows a much closer quarter to win', () => {
    const places = [
      place('田辺通四丁目', 'neighbourhood', 250, 0),
      place('下山町', 'quarter', 40, 0),
    ];
    expect(nearestAreaName(places, LON, LAT)).toBe('下山町');
  });

  it('falls back to the ward alone, and returns null when everything is out of range', () => {
    expect(nearestAreaName([place('瑞穂区', 'suburb', 1200, 0)], LON, LAT)).toBe('瑞穂区');
    expect(
      nearestAreaName(
        [place('瑞穂区', 'suburb', 6000, 0), place('遠い町', 'neighbourhood', 2000, 0)],
        LON,
        LAT,
      ),
    ).toBeNull();
    expect(nearestAreaName([], LON, LAT)).toBeNull();
  });

  it('ignores irrelevant place classes such as city or locality', () => {
    const places = [
      place('名古屋市', 'city', 10, 0),
      place('どこか', 'locality', 20, 0),
      place('田辺通四丁目', 'neighbourhood', 300, 0),
    ];
    expect(nearestAreaName(places, LON, LAT)).toBe('田辺通四丁目');
  });
});

describe('feature extraction', () => {
  it('reads named LineString / MultiLineString roads and skips invalid entries', () => {
    const [a, b, c] = [at(-20, 0), at(20, 0), at(20, 30)];
    const features: SourceFeatureLike[] = [
      {
        properties: { name: '関田名古屋線', class: 'primary' },
        geometry: { type: 'LineString', coordinates: [a, b] },
      },
      {
        properties: { name: '山手グリーンロード', class: 'tertiary' },
        geometry: { type: 'MultiLineString', coordinates: [[a, b], [b, c]] },
      },
      { properties: { name: '' }, geometry: { type: 'LineString', coordinates: [a, b] } },
      { properties: { name: '壊れた線' }, geometry: { type: 'LineString', coordinates: [[1, 2]] } },
      { properties: { name: '点' }, geometry: { type: 'Point', coordinates: a } },
      { properties: { name: '座標なし' }, geometry: null },
      { properties: { name: 'NaN線' }, geometry: { type: 'LineString', coordinates: [[Number.NaN, 35], a] } },
    ];
    const roads = roadsFromFeatures(features);
    expect(roads.map((r) => r.name)).toEqual(['関田名古屋線', '山手グリーンロード']);
    expect(roads[0].clazz).toBe('primary');
    expect(roads[1].lines).toHaveLength(2);
    expect(roads[0].bbox).toBeDefined();
    expect(nearestRoadName(roads, LON, LAT)).toBe('関田名古屋線');
  });

  it('reads named Point places and ignores lines / missing names / invalid coords', () => {
    const features: SourceFeatureLike[] = [
      { properties: { name: '瑞穂区', class: 'suburb' }, geometry: { type: 'Point', coordinates: [LON, LAT] } },
      { properties: { name: '線の名前', class: 'suburb' }, geometry: { type: 'LineString', coordinates: [[LON, LAT], [LON, LAT + 0.01]] } },
      { properties: { name: '座標なし', class: 'suburb' }, geometry: { type: 'Point', coordinates: [LON] } },
      { properties: {}, geometry: { type: 'Point', coordinates: [LON, LAT] } },
    ];
    const places = placesFromFeatures(features);
    expect(places).toEqual([{ name: '瑞穂区', clazz: 'suburb', lon: LON, lat: LAT }]);
  });
});
