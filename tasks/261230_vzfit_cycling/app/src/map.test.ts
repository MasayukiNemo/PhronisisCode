import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildRoute } from './route';
import { ROAD_WIDTH_SCALE } from './roadwidth';

const fakeState = vi.hoisted(() => ({ maps: [] as any[], markers: [] as any[] }));
const roadTileFetch = vi.hoisted(() => vi.fn());

vi.mock('./road_tiles', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./road_tiles')>();
  return { ...actual, fetchRoadTile: roadTileFetch };
});

vi.mock('maplibre-gl', () => {
  class FakeBounds {
    points: [number, number][] = [];
    extend(p: [number, number]) {
      this.points.push(p);
      return this;
    }
    getCenter() {
      return { lng: 136.9, lat: 35.12 };
    }
  }
  class FakeMarker {
    element: unknown;
    lngLat: [number, number] | null = null;
    removed = false;
    constructor(options: { element?: unknown }) {
      this.element = options.element;
      fakeState.markers.push(this);
    }
    setLngLat(p: [number, number]) {
      this.lngLat = p;
      return this;
    }
    setRotation() {
      return this;
    }
    addTo() {
      return this;
    }
    remove() {
      this.removed = true;
      return this;
    }
  }
  class FakeMap {
    handlers: Record<string, Array<(e: any) => void>> = {};
    styleLoaded = false;
    layers: any[] = [
      { id: 'background', type: 'background' },
      { id: 'building-3d', type: 'fill-extrusion' },
      { id: 'road_minor', type: 'line' },
      { id: 'label_city', type: 'symbol' },
    ];
    sources = new Map<string, any>();
    layout = new Map<string, unknown>();
    paint = new Map<string, unknown>();
    canvas = { style: { cursor: '' } };
    dragPan = { enable() {}, disable() {} };
    scrollZoom = { enable() {}, disable() {} };
    boxZoom = { enable() {}, disable() {} };
    doubleClickZoom = { enable() {}, disable() {} };
    dragRotate = { enable() {}, disable() {} };
    touchZoomRotate = { enable() {}, disable() {} };
    keyboard = { enable() {}, disable() {} };

    constructor(options: unknown) {
      fakeState.maps.push(this);
      void options;
    }
    on(type: string, fn: (e: any) => void) {
      (this.handlers[type] ||= []).push(fn);
      return this;
    }
    emit(type: string, event: any = {}) {
      for (const fn of [...(this.handlers[type] || [])]) fn(event);
    }
    getStyle(): any {
      // Matches MapLibre Style.serialize() returning undefined before style load.
      if (!this.styleLoaded) return undefined;
      return { layers: this.layers };
    }
    getLayer(id: string) {
      return this.layers.find((l) => l.id === id);
    }
    getLayoutProperty(id: string, prop: string) {
      return this.layout.get(`${id}:${prop}`);
    }
    setLayoutProperty(id: string, prop: string, value: unknown) {
      this.layout.set(`${id}:${prop}`, value);
    }
    getPaintProperty(id: string, prop: string) {
      return this.paint.get(`${id}:${prop}`);
    }
    setPaintProperty(id: string, prop: string, value: unknown) {
      this.paint.set(`${id}:${prop}`, value);
    }
    setFilter() {}
    addSource(id: string, spec: unknown) {
      const source = {
        id,
        spec,
        setDataCalls: [] as any[],
        setData(data: any) {
          this.setDataCalls.push(data);
        },
      };
      this.sources.set(id, source);
    }
    getSource(id: string) {
      return this.sources.get(id);
    }
    addLayer(layer: any) {
      this.layers.push(layer);
    }
    querySourceFeatures(_source: string, options?: { sourceLayer?: string }) {
      if (options?.sourceLayer === 'transportation') {
        return [
          {
            id: 1,
            properties: { class: 'primary' },
            geometry: { type: 'LineString', coordinates: [[136.9, 35.12], [136.91, 35.13]] },
          },
        ];
      }
      return [];
    }
    getSky() {
      return undefined;
    }
    setSky() {}
    getLight() {
      return undefined;
    }
    setLight() {}
    fitBounds() {}
    jumpTo() {}
    redraw() {}
    resize() {}
    setPixelRatio() {}
    getCanvas() {
      return this.canvas;
    }
  }
  return { Map: FakeMap, Marker: FakeMarker, LngLatBounds: FakeBounds };
});

import { MapView } from './map';

function sampleRoute() {
  return buildRoute(
    [
      { lon: 136.9, lat: 35.12, ele: 10 },
      { lon: 136.905, lat: 35.125, ele: 12 },
      { lon: 136.91, lat: 35.13, ele: 11 },
    ],
    'scenario',
    'test route',
  );
}

function makeView(): { view: MapView; map: any } {
  vi.stubGlobal('document', {
    createElement: () => ({
      className: '',
      innerHTML: '',
      querySelector: () => ({ style: { transform: '' } }),
    }),
  });
  vi.stubGlobal('window', { innerWidth: 1024, innerHeight: 768 });
  const container = { classList: { toggle() {} } };
  const view = new MapView(container as unknown as HTMLElement, 'simple');
  const map = fakeState.maps.at(-1);
  return { view, map };
}

describe('MapView style-load safety', () => {
  afterEach(() => {
    fakeState.maps.length = 0;
    fakeState.markers.length = 0;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('enterRide before style load does not throw and syncs route/culling on load', () => {
    const { view, map } = makeView();
    const route = sampleRoute();
    expect(() => view.enterRide(route)).not.toThrow();
    expect(map.sources.has('planned-route')).toBe(false);
    expect(map.layout.get('label_city:visibility')).toBeUndefined();

    map.styleLoaded = true;
    map.emit('load');

    const routeSource = map.sources.get('planned-route');
    expect(routeSource).toBeDefined();
    expect(routeSource.setDataCalls.length).toBeGreaterThan(0);
    expect(routeSource.setDataCalls.at(-1).geometry.type).toBe('LineString');
    expect(map.layout.get('label_city:visibility')).toBe('none');
    expect(map.layout.get('background:visibility')).toBeUndefined();
    expect(fakeState.markers.length).toBeGreaterThan(0);
    expect(map.sources.has('ride-transit')).toBe(true);
  });

  it('clearRoute before load cancels a pending preview route', () => {
    const { view, map } = makeView();
    const route = sampleRoute();
    view.drawRoute(route);
    view.clearRoute();
    map.styleLoaded = true;
    map.emit('load');
    expect(map.sources.has('planned-route')).toBe(false);
  });

  it('drawRoute before load still draws the pending route once loaded', () => {
    const { view, map } = makeView();
    const route = sampleRoute();
    view.drawRoute(route);
    map.styleLoaded = true;
    map.emit('load');
    const routeSource = map.sources.get('planned-route');
    expect(routeSource).toBeDefined();
    expect(routeSource.setDataCalls.at(-1).geometry.type).toBe('LineString');
  });

  it('returns main-road features only after the style is ready', () => {
    const { view, map } = makeView();
    expect(view.queryMainRoads()).toEqual([]);
    map.styleLoaded = true;
    map.emit('load');
    const roads = view.queryMainRoads();
    expect(roads.length).toBe(1);
    expect((roads[0].properties as { class?: string }).class).toBe('primary');
  });

  it('updates the ride line for a growing route and clears transit on replan', () => {
    const { view, map } = makeView();
    const route = sampleRoute();
    map.styleLoaded = true;
    map.emit('load');
    view.enterRide(route);
    const routeSource = map.sources.get('planned-route');
    const transit = map.sources.get('ride-transit');
    routeSource.setDataCalls.length = 0;
    transit.setDataCalls.length = 0;
    view.updateRideRoute(route, route);
    expect(routeSource.setDataCalls.length).toBe(1);
    expect(routeSource.setDataCalls[0].geometry.type).toBe('LineString');
    view.resetRideTransit();
    expect(transit.setDataCalls.at(-1)).toEqual({ type: 'FeatureCollection', features: [] });
  });

  it('applies thicker road widths only during the ride and restores the map widths on leave', () => {
    const { view, map } = makeView();
    const base = ['interpolate', ['exponential', 1.2], ['zoom'], 5, 0, 20, 18];
    map.paint.set('road_minor:line-width', base);
    map.styleLoaded = true;
    map.emit('load');
    // Normal 2D map keeps the stock Liberty widths.
    expect(map.paint.get('road_minor:line-width')).toBe(base);

    view.enterRide(sampleRoute());
    const rideWidth = map.paint.get('road_minor:line-width') as unknown[];
    expect(rideWidth).not.toBe(base);
    expect(rideWidth[6]).toBeCloseTo(18 * ROAD_WIDTH_SCALE.allRoads, 5);

    view.leaveRide();
    expect(map.paint.get('road_minor:line-width')).toBe(base);
  });

  it('applies ride road widths on style load when enterRide ran before load', () => {
    const { view, map } = makeView();
    const base = ['interpolate', ['linear'], ['zoom'], 20, 18];
    map.paint.set('road_minor:line-width', base);
    view.enterRide(sampleRoute());
    map.styleLoaded = true;
    map.emit('load');
    const rideWidth = map.paint.get('road_minor:line-width') as unknown[];
    expect(rideWidth).not.toBe(base);
    expect(rideWidth[4]).toBeCloseTo(18 * ROAD_WIDTH_SCALE.allRoads, 5);
    view.leaveRide();
    expect(map.paint.get('road_minor:line-width')).toBe(base);
  });

  it('enterRide clears an existing transit source before refreshing', () => {
    const { view, map } = makeView();
    const route = sampleRoute();
    map.styleLoaded = true;
    map.emit('load');
    view.enterRide(route);
    const transit = map.sources.get('ride-transit');
    expect(transit).toBeDefined();
    transit.setDataCalls.length = 0;
    view.enterRide(route);
    expect(
      transit.setDataCalls.some(
        (d: any) => d?.type === 'FeatureCollection' && d.features.length === 0,
      ),
    ).toBe(true);
  });
});

describe('MapView free-ride tile prefetch', () => {
  afterEach(() => {
    roadTileFetch.mockReset();
    fakeState.maps.length = 0;
    fakeState.markers.length = 0;
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function readyView() {
    const { view, map } = makeView();
    map.sources.set('openmaptiles', {
      tiles: ['https://tiles.example/{z}/{x}/{y}.pbf'],
      maxzoom: 14,
    });
    map.styleLoaded = true;
    map.emit('load');
    return { view, map };
  }

  it('returns empty before the style is ready and waits for load', async () => {
    const { view, map } = makeView();
    expect(await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 0)).toEqual({
      features: [],
      loadedTiles: [],
    });
    const waiting = view.waitForStyleReady(5000);
    map.styleLoaded = true;
    map.emit('load');
    await expect(waiting).resolves.toBe(true);
  });

  it('fetches the 3x3 ring once, caches it, and reports empty loaded tiles', async () => {
    roadTileFetch.mockResolvedValue([]);
    const { view } = readyView();
    const first = await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 1);
    expect(roadTileFetch).toHaveBeenCalledTimes(9);
    expect(first.features).toEqual([]);
    expect(first.loadedTiles.length).toBe(9);
    const second = await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 1);
    expect(roadTileFetch).toHaveBeenCalledTimes(9);
    expect(second.loadedTiles.length).toBe(9);
  });

  it('backs off failed tiles instead of refetching every call', async () => {
    roadTileFetch.mockRejectedValue(new Error('offline'));
    const { view } = readyView();
    let now = 100000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const first = await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 0);
    expect(first.loadedTiles).toEqual([]);
    expect(roadTileFetch).toHaveBeenCalledTimes(1);
    await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 0);
    expect(roadTileFetch).toHaveBeenCalledTimes(1);
    now += 1000;
    await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 0);
    expect(roadTileFetch).toHaveBeenCalledTimes(2);
    // Second failure doubles the wait to 2s.
    now += 1500;
    await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 0);
    expect(roadTileFetch).toHaveBeenCalledTimes(2);
    now += 600;
    await view.prefetchMainRoadTilesAround(136.9468, 35.1245, 0);
    expect(roadTileFetch).toHaveBeenCalledTimes(3);
  });

  it('limits concurrent tile fetches and completes all queued tiles', async () => {
    const resolvers: Array<(value: unknown[]) => void> = [];
    roadTileFetch.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const { view } = readyView();
    const pending = view.prefetchMainRoadTilesAround(136.9468, 35.1245, 1);
    for (let i = 0; i < 30; i++) await Promise.resolve();
    expect(roadTileFetch).toHaveBeenCalledTimes(4);
    let resolved = 0;
    for (let guard = 0; guard < 30 && resolved < 9; guard++) {
      for (let i = 0; i < 20; i++) await Promise.resolve();
      const batch = resolvers.splice(0);
      if (batch.length === 0) continue;
      for (const resolve of batch) {
        resolve([]);
        resolved++;
      }
    }
    const result = await pending;
    expect(roadTileFetch).toHaveBeenCalledTimes(9);
    expect(result.loadedTiles.length).toBe(9);
  });
});
