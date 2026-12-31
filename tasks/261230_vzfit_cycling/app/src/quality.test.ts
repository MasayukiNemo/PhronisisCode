import { describe, expect, it } from 'vitest';
import {
  isMapQuality,
  isRideCulledLayer,
  loadMapQuality,
  MAP_QUALITY_KEY,
  pixelRatioForQuality,
  saveMapQuality,
  type QualityStorage,
} from './quality';

function fakeStorage(initial: Record<string, string> = {}): QualityStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('map quality preference', () => {
  it('defaults to standard and rejects unknown values', () => {
    expect(MAP_QUALITY_KEY).toBe('vzfit.mapQuality.v1');
    expect(loadMapQuality(null)).toBe('standard');
    expect(loadMapQuality(fakeStorage())).toBe('standard');
    expect(loadMapQuality(fakeStorage({ [MAP_QUALITY_KEY]: 'ultra' }))).toBe('standard');
    expect(isMapQuality('light')).toBe(true);
    expect(isMapQuality('ultra')).toBe(false);
  });

  it('persists the chosen quality and ignores storage failures', () => {
    const storage = fakeStorage();
    saveMapQuality('light', storage);
    expect(storage.data[MAP_QUALITY_KEY]).toBe('light');
    expect(loadMapQuality(storage)).toBe('light');
    const throwing: QualityStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMapQuality(throwing)).toBe('standard');
    expect(() => saveMapQuality('high', throwing)).not.toThrow();
  });

  it('caps the canvas pixel ratio without ever upscaling', () => {
    expect(pixelRatioForQuality('high', 1.5)).toBe(1.5);
    expect(pixelRatioForQuality('high', 3)).toBe(2);
    expect(pixelRatioForQuality('standard', 1.5)).toBe(1);
    expect(pixelRatioForQuality('standard', 1)).toBe(1);
    expect(pixelRatioForQuality('standard', 0.8)).toBe(0.8);
    expect(pixelRatioForQuality('light', 1.5)).toBe(0.75);
    expect(pixelRatioForQuality('light', 1)).toBe(0.75);
    expect(pixelRatioForQuality('standard', 0)).toBe(1);
  });
});

describe('isRideCulledLayer', () => {
  it('culls labels, tunnels, boundaries, airfields, rail hatching and absent landcover during rides', () => {
    const culled = [
      { id: 'poi_r20', type: 'symbol' },
      { id: 'highway-name-minor', type: 'symbol' },
      { id: 'tunnel_minor', type: 'line' },
      { id: 'boundary_2', type: 'line' },
      { id: 'aeroway_runway', type: 'line' },
      { id: 'road_major_rail_hatching', type: 'line' },
      { id: 'bridge_transit_rail_hatching', type: 'line' },
      { id: 'waterway_tunnel', type: 'line' },
      { id: 'landcover_ice', type: 'fill' },
      { id: 'landcover_wetland', type: 'fill' },
    ];
    for (const layer of culled) expect(isRideCulledLayer(layer), layer.id).toBe(true);
  });

  it('keeps the street-level base layers', () => {
    const kept = [
      { id: 'background', type: 'background' },
      { id: 'water', type: 'fill' },
      { id: 'park', type: 'fill' },
      { id: 'building-3d', type: 'fill-extrusion' },
      { id: 'road_minor', type: 'line' },
      { id: 'road_major_rail', type: 'line' },
      { id: 'road_motorway', type: 'line' },
      { id: 'bridge_motorway', type: 'line' },
      { id: 'route-line', type: 'line' },
      { type: 'line' },
    ];
    for (const layer of kept) expect(isRideCulledLayer(layer), String(layer.id)).toBe(false);
  });
});
