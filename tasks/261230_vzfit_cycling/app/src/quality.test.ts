import { describe, expect, it } from 'vitest';
import {
  isMapQuality,
  isRideCulledLayer,
  isRideFps,
  loadMapQuality,
  loadRideFps,
  MAP_QUALITY_KEY,
  pixelRatioForQuality,
  RIDE_FPS_KEY,
  saveMapQuality,
  saveRideFps,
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
  it('defaults to light and rejects unknown values', () => {
    expect(MAP_QUALITY_KEY).toBe('vzfit.mapQuality.v1');
    expect(loadMapQuality(null)).toBe('light');
    expect(loadMapQuality(fakeStorage())).toBe('light');
    expect(loadMapQuality(fakeStorage({ [MAP_QUALITY_KEY]: 'ultra' }))).toBe('light');
    expect(isMapQuality('light')).toBe(true);
    expect(isMapQuality('ultra')).toBe(false);
  });

  it('persists the chosen quality and ignores storage failures', () => {
    const storage = fakeStorage();
    saveMapQuality('standard', storage);
    expect(storage.data[MAP_QUALITY_KEY]).toBe('standard');
    expect(loadMapQuality(storage)).toBe('standard');
    saveMapQuality('high', storage);
    expect(loadMapQuality(storage)).toBe('high');
    const throwing: QualityStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMapQuality(throwing)).toBe('light');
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
  it('keeps the street-level base layers and our route layers', () => {
    const kept = [
      { id: 'background', type: 'background' },
      { id: 'water', type: 'fill' },
      { id: 'park', type: 'fill' },
      { id: 'building-3d', type: 'fill-extrusion' },
      { id: 'road_minor', type: 'line' },
      { id: 'road_motorway', type: 'line' },
      { id: 'bridge_motorway', type: 'line' },
      { id: 'route-line', type: 'line' },
      { id: 'route-casing', type: 'line' },
      { id: 'ride-transit-station-label', type: 'symbol' },
      { id: 'ride-transit-bus-dot', type: 'circle' },
    ];
    for (const layer of kept) expect(isRideCulledLayer(layer), String(layer.id)).toBe(false);
  });

  it('keeps anonymous layers untouched (no id to judge)', () => {
    expect(isRideCulledLayer({ type: 'symbol' })).toBe(false);
    expect(isRideCulledLayer({ type: 'line' })).toBe(false);
    expect(isRideCulledLayer({ id: 123, type: 'line' })).toBe(false);
  });

  it('culls labels, tunnels, minor land use, paths, rails and secondary bridge variants', () => {
    const culled = [
      { id: 'poi_r20', type: 'symbol' },
      { id: 'generic_label', type: 'symbol' },
      { id: 'highway-name-minor', type: 'symbol' },
      { id: 'tunnel_minor', type: 'line' },
      { id: 'boundary_2', type: 'line' },
      { id: 'aeroway_runway', type: 'line' },
      { id: 'road_major_rail', type: 'line' },
      { id: 'road_path_pedestrian', type: 'line' },
      { id: 'road_service_track', type: 'line' },
      { id: 'road_link', type: 'line' },
      { id: 'bridge_path_pedestrian', type: 'line' },
      { id: 'landuse_school', type: 'fill' },
      { id: 'landcover_sand', type: 'fill' },
      { id: 'natural_earth', type: 'raster' },
      { id: 'waterway_other', type: 'line' },
      { id: 'unknown_future_layer', type: 'line' },
    ];
    for (const layer of culled) expect(isRideCulledLayer(layer), String(layer.id)).toBe(true);
  });
});

describe('ride frame rate', () => {
  it('defaults to 30fps and accepts 60/30/20/15/10', () => {
    expect(RIDE_FPS_KEY).toBe('vzfit.rideFps.v1');
    expect(loadRideFps(null)).toBe(30);
    expect(loadRideFps(fakeStorage())).toBe(30);
    expect(loadRideFps(fakeStorage({ [RIDE_FPS_KEY]: '45' }))).toBe(30);
    expect(loadRideFps(fakeStorage({ [RIDE_FPS_KEY]: 'abc' }))).toBe(30);
    for (const fps of [60, 30, 20, 15, 10] as const) {
      expect(loadRideFps(fakeStorage({ [RIDE_FPS_KEY]: String(fps) }))).toBe(fps);
      expect(isRideFps(fps)).toBe(true);
    }
    expect(isRideFps(45)).toBe(false);
    expect(isRideFps(120)).toBe(false);
  });

  it('persists the chosen fps and ignores storage failures', () => {
    const storage = fakeStorage();
    for (const fps of [60, 20, 15, 10, 30] as const) {
      saveRideFps(fps, storage);
      expect(storage.data[RIDE_FPS_KEY]).toBe(String(fps));
      expect(loadRideFps(storage)).toBe(fps);
    }
    const throwing: QualityStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadRideFps(throwing)).toBe(30);
    expect(() => saveRideFps(60, throwing)).not.toThrow();
  });
});
