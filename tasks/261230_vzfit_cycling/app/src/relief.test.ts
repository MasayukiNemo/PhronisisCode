import { describe, expect, it } from 'vitest';
import {
  RELIEF_EXAGGERATION,
  RELIEF_HILLSHADE_LAYER,
  RELIEF_KEY,
  RELIEF_SOURCE,
  RELIEF_TILE_MAXZOOM,
  RELIEF_TILES_URL,
  ReliefController,
  isReliefMode,
  loadRelief,
  pickHillshadeBeforeId,
  probeReliefTile,
  reliefHillshadeLayerSpec,
  reliefSourceSpec,
  reliefTileUrl,
  resolveRelief,
  saveRelief,
  type ReliefLayerInfo,
  type ReliefLayerSpec,
  type ReliefSourceSpec,
  type ReliefStorage,
  type ReliefTarget,
  type ReliefTerrain,
} from './relief';
import { isRideCulledLayer } from './quality';
import type { MapMode } from './scenery';

function memoryStorage(initial: Record<string, string> = {}): ReliefStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

interface FakeTarget extends ReliefTarget {
  calls: string[];
  sources: Map<string, ReliefSourceSpec>;
  layers: Map<string, ReliefLayerSpec>;
  terrain: ReliefTerrain | null;
  layerOrder: ReliefLayerInfo[];
}

function makeTarget(layers: ReliefLayerInfo[] = [{ id: 'background' }, { id: 'building' }]): FakeTarget {
  const calls: string[] = [];
  const sources = new Map<string, ReliefSourceSpec>();
  const layerMap = new Map<string, ReliefLayerSpec>();
  const target: FakeTarget = {
    calls,
    sources,
    layers: layerMap,
    terrain: null,
    layerOrder: [...layers],
    getLayers: () => [...target.layerOrder],
    hasSource: (id) => sources.has(id),
    addSource: (id, spec) => {
      calls.push(`addSource:${id}`);
      sources.set(id, spec);
    },
    removeSource: (id) => {
      calls.push(`removeSource:${id}`);
      sources.delete(id);
    },
    hasLayer: (id) => layerMap.has(id),
    addLayer: (spec, beforeId) => {
      calls.push(`addLayer:${spec.id}:${beforeId ?? 'top'}`);
      layerMap.set(spec.id, spec);
    },
    removeLayer: (id) => {
      calls.push(`removeLayer:${id}`);
      layerMap.delete(id);
    },
    getTerrain: () => target.terrain,
    setTerrain: (terrain) => {
      calls.push(`setTerrain:${terrain ? `${terrain.source}:${terrain.exaggeration}` : 'null'}`);
      target.terrain = terrain;
    },
  };
  return target;
}

describe('relief settings', () => {
  it('defaults to off and accepts only known modes', () => {
    const empty = memoryStorage();
    expect(loadRelief(empty)).toBe('off');
    expect(loadRelief(null)).toBe('off');
    expect(isReliefMode('hillshade')).toBe(true);
    expect(isReliefMode('terrain')).toBe(true);
    expect(isReliefMode('banana')).toBe(false);
    expect(loadRelief(memoryStorage({ [RELIEF_KEY]: 'terrain' }))).toBe('terrain');
    expect(loadRelief(memoryStorage({ [RELIEF_KEY]: 'TERRAIN' }))).toBe('off');
    expect(loadRelief(memoryStorage({ [RELIEF_KEY]: '' }))).toBe('off');
  });

  it('stays off when storage access throws', () => {
    const broken: ReliefStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadRelief(broken)).toBe('off');
    expect(() => saveRelief('terrain', broken)).not.toThrow();
  });

  it('saves under the dedicated key without touching existing keys', () => {
    const storage = memoryStorage({ 'vzfit.mapMode.v1': 'scenery' });
    saveRelief('hillshade', storage);
    expect(storage.data[RELIEF_KEY]).toBe('hillshade');
    expect(storage.data['vzfit.mapMode.v1']).toBe('scenery');
  });

  it('resolves off > failed > scenery > requested', () => {
    const ctx = (mapMode: MapMode, failed = false) => ({ mapMode, failed });
    expect(resolveRelief('off', ctx('scenery'))).toEqual({ effective: 'off', reason: null });
    expect(resolveRelief('terrain', ctx('scenery', true))).toEqual({
      effective: 'off',
      reason: 'failed',
    });
    expect(resolveRelief('hillshade', ctx('simple'))).toEqual({
      effective: 'off',
      reason: 'scenery',
    });
    expect(resolveRelief('terrain', ctx('scenery'))).toEqual({
      effective: 'terrain',
      reason: null,
    });
  });
});

describe('relief specs', () => {
  it('uses AWS Terrarium with explicit 256px tiles and maxzoom 14', () => {
    const spec = reliefSourceSpec();
    expect(spec.type).toBe('raster-dem');
    expect(spec.encoding).toBe('terrarium');
    expect(spec.tileSize).toBe(256);
    expect(spec.maxzoom).toBe(RELIEF_TILE_MAXZOOM);
    expect(spec.tiles).toEqual([RELIEF_TILES_URL]);
    expect(spec.attribution).toContain('Mapzen');
    const layer = reliefHillshadeLayerSpec();
    expect(layer.id).toBe(RELIEF_HILLSHADE_LAYER);
    expect(layer.type).toBe('hillshade');
    expect(layer.source).toBe(RELIEF_SOURCE);
    expect(layer.paint['hillshade-exaggeration']).toBeGreaterThan(0);
  });

  it('places hillshade before buildings/roads and falls back to top', () => {
    expect(
      pickHillshadeBeforeId([{ id: 'background' }, { id: 'water' }, { id: 'building' }]),
    ).toBe('building');
    expect(
      pickHillshadeBeforeId([{ id: 'background' }, { id: 'water' }, { id: 'road_minor_casing' }]),
    ).toBe('road_minor_casing');
    expect(pickHillshadeBeforeId([{ id: 'background' }, { id: 'water' }])).toBeUndefined();
  });

  it('keeps relief layers alive during ride culling', () => {
    expect(isRideCulledLayer({ id: 'relief-hillshade', type: 'hillshade' })).toBe(false);
    expect(isRideCulledLayer({ id: 'some-unknown', type: 'fill' })).toBe(true);
    expect(isRideCulledLayer({ id: 'route-line', type: 'line' })).toBe(false);
  });
});

describe('ReliefController', () => {
  it('off on a clean map makes zero MapLibre calls', () => {
    const target = makeTarget();
    const controller = new ReliefController(target);
    controller.apply('off');
    expect(target.calls).toEqual([]);
    expect(controller.appliedMode).toBe('off');
  });

  it('applies hillshade with source then layer, idempotently, without terrain', () => {
    const target = makeTarget();
    const controller = new ReliefController(target);
    controller.apply('hillshade');
    expect(target.calls).toEqual([
      `addSource:${RELIEF_SOURCE}`,
      `addLayer:${RELIEF_HILLSHADE_LAYER}:building`,
    ]);
    expect(target.terrain).toBeNull();
    const before = [...target.calls];
    controller.apply('hillshade');
    expect(target.calls).toEqual(before);
  });

  it('switches hillshade to terrain by removing the layer and setting terrain', () => {
    const target = makeTarget();
    const controller = new ReliefController(target);
    controller.apply('hillshade');
    target.calls.length = 0;
    controller.apply('terrain');
    expect(target.calls).toEqual([
      `removeLayer:${RELIEF_HILLSHADE_LAYER}`,
      `setTerrain:${RELIEF_SOURCE}:${RELIEF_EXAGGERATION}`,
    ]);
    expect(target.sources.has(RELIEF_SOURCE)).toBe(true);
    expect(target.layers.size).toBe(0);
    expect(target.terrain).toEqual({ source: RELIEF_SOURCE, exaggeration: RELIEF_EXAGGERATION });
  });

  it('switches terrain back to hillshade by clearing terrain before adding the layer', () => {
    const target = makeTarget();
    const controller = new ReliefController(target);
    controller.apply('terrain');
    target.calls.length = 0;
    controller.apply('hillshade');
    expect(target.calls).toEqual([
      'setTerrain:null',
      `addLayer:${RELIEF_HILLSHADE_LAYER}:building`,
    ]);
    expect(target.terrain).toBeNull();
    expect(target.sources.has(RELIEF_SOURCE)).toBe(true);
  });

  it('clears terrain, layer and source in safe order when turning off', () => {
    const target = makeTarget();
    const controller = new ReliefController(target);
    controller.apply('hillshade');
    target.calls.length = 0;
    controller.apply('off');
    expect(target.calls).toEqual([
      `removeLayer:${RELIEF_HILLSHADE_LAYER}`,
      `removeSource:${RELIEF_SOURCE}`,
    ]);
    expect(target.sources.size).toBe(0);
    expect(target.layers.size).toBe(0);

    const target2 = makeTarget();
    const controller2 = new ReliefController(target2);
    controller2.apply('terrain');
    target2.calls.length = 0;
    controller2.apply('off');
    expect(target2.calls).toEqual([
      'setTerrain:null',
      `removeSource:${RELIEF_SOURCE}`,
    ]);
    expect(controller2.appliedMode).toBe('off');
  });

  it('ignores a terrain owned by something else when clearing', () => {
    const target = makeTarget();
    target.terrain = { source: 'other-terrain', exaggeration: 1 };
    const controller = new ReliefController(target);
    controller.apply('hillshade');
    controller.apply('off');
    expect(target.terrain).toEqual({ source: 'other-terrain', exaggeration: 1 });
  });

  it('rolls back to off when MapLibre throws during apply', () => {
    const target = makeTarget();
    target.addLayer = () => {
      throw new Error('addLayer failed');
    };
    const controller = new ReliefController(target);
    expect(() => controller.apply('hillshade')).toThrow('addLayer failed');
    expect(controller.appliedMode).toBe('off');
    expect(target.sources.size).toBe(0);
  });
});

describe('relief probe helpers', () => {
  it('builds a maxzoom Terrarium tile URL around Nagoya', () => {
    const url = reliefTileUrl(136.9468, 35.1245);
    expect(url).toBe(
      `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/14424/6482.png`,
    );
    expect(reliefTileUrl(0, 90)).toBeNull();
    expect(reliefTileUrl(0, 0, 15)).toBeNull();
  });

  it('accepts only a real PNG response from the probe', async () => {
    const ok = await probeReliefTile(136.9468, 35.1245, {
      fetchImpl: (async () =>
        new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })) as typeof fetch,
    });
    expect(ok).toBe(true);
    const html = await probeReliefTile(136.9468, 35.1245, {
      fetchImpl: (async () =>
        new Response('<html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })) as typeof fetch,
    });
    expect(html).toBe(false);
    const empty = await probeReliefTile(136.9468, 35.1245, {
      fetchImpl: (async () =>
        new Response(new Uint8Array(), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        })) as typeof fetch,
    });
    expect(empty).toBe(false);
  });
});
