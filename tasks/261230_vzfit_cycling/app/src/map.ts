import {
  LngLatBounds,
  Map as MlMap,
  Marker,
  type FilterSpecification,
  type GeoJSONSource,
  type LightSpecification,
  type SkySpecification,
} from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { FREE_RIDE, MAP } from './config';
import type { RoadFeatureLike, RoadTileRef } from './free_ride';
import { fetchRoadTile, RoadTileHttpError } from './road_tiles';
import {
  ReliefController,
  isReliefSource,
  type ReliefMode,
  type ReliefTarget,
} from './relief';
import { haversine, type LonLat, type RouteData } from './route';
import { SceneryController, type MapMode } from './scenery';
import { isRideCulledLayer } from './quality';
import { roadWidthFactor, scaleRoadWidthExpression } from './roadwidth';
import {
  nearestAreaName,
  nearestRoadName,
  placesFromFeatures,
  roadsFromFeatures,
  type LocationInfo,
  type NamedPlace,
  type NamedRoad,
} from './location';
import {
  addTransitStops,
  combineRouteTransit,
  routeBoundingBox,
  routeTransitStops,
  transitFromFeatures,
  transitGeoJson,
  transitInBox,
  type TransitFeatureLike,
  type TransitStop,
  type TransitStopAtRoute,
} from './transit';

export interface RoadTileBatch {
  features: RoadFeatureLike[];
  loadedTiles: RoadTileRef[];
}

interface RoadTileOutcome {
  ok: boolean;
  tile: RoadTileRef;
  features: RoadFeatureLike[];
}

const ROUTE_SOURCE = 'planned-route';
const TRANSIT_SOURCE = 'ride-transit';
/** Layer ids touched by show/hide (label order: station is last, so it wins collisions). */
const TRANSIT_LAYER_IDS = [
  'ride-transit-station-dot',
  'ride-transit-bus-dot',
  'ride-transit-bus-label',
  'ride-transit-station-label',
] as const;
const TRANSIT_EMPTY_RETRY_MAX = 3;
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

function lineFeature(route: RouteData): Feature<LineString> {
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: route.points.map((p) => [p.lon, p.lat]),
    },
  };
}

function pinElement(label: string, kind: 'start' | 'end'): HTMLElement {
  const el = document.createElement('div');
  el.className = `pin pin-${kind}`;
  el.textContent = label;
  return el;
}

/** Owns the MapLibre map: setup view (route preview) and ride view (camera follow). */
export class MapView {
  readonly map: MlMap;
  private startMarker: Marker | null = null;
  private endMarker: Marker | null = null;
  private riderMarker: Marker | null = null;
  private riderSvg: SVGElement | null = null;
  private lastRiderOffsetPx: number | null = null;
  /** Last applied ride-camera state; identical frames skip jumpTo/redraw (idle CPU saving). */
  private hasRideState = false;
  private lastRideLon = 0;
  private lastRideLat = 0;
  private lastRideHeading = 0;
  private lastCenterLon = 0;
  private lastCenterLat = 0;
  private lastRidePitch = 0;
  private lastRideZoom = 0;
  private lastRideTop = 0;
  private lastRideOffset = 0;
  private lastFeatureQueryAt = 0;
  private styleReady = false;
  private pendingRoute: RouteData | null = null;
  private clickHandler: ((p: LonLat) => void) | null = null;
  private clickEnabled = true;
  private extrusionLayerIds: string[] = [];
  /** Original Liberty line-width expressions for road layers, restored outside ride view. */
  private roadBaseLineWidths = new Map<string, unknown>();
  private rideRoadWidthApplied = false;
  private requestedBuildingScale: number | null = null;
  private appliedBuildingScale: number | null = null;
  private readonly container: HTMLElement;
  private mode: MapMode;
  private readonly scenery: SceneryController;
  private readonly relief: ReliefController;
  private requestedRelief: ReliefMode = 'off';
  private reliefErrorHandler: ((e: unknown) => void) | null = null;
  private reliefErrorWarned = false;
  private locateWarned = false;
  /** Cached named features from loaded tiles; refreshed only after moving far enough to need new tiles. */
  private cachedRoads: NamedRoad[] = [];
  private cachedPlaces: NamedPlace[] = [];
  private featuresDirty = true;
  private cacheCenter: LonLat | null = null;
  private static readonly CACHE_REFRESH_M = 250;
  /** Layer visibilities saved when ride-only layer culling was applied. */
  private rideHiddenLayers: Array<{ id: string; visibility: 'visible' | 'none' }> = [];
  private rideLayersHidden = false;
  /** Culling request made before the style finished loading; applied on load. */
  private pendingRideCulling: boolean | null = null;
  /** Transit stops accumulated from already-loaded POI tiles for the current ride. */
  private rideRoute: RouteData | null = null;
  private transitStops: TransitStop[] = [];
  private routeTransit: TransitStopAtRoute[] = [];
  private transitSig = '';
  private transitNeedsQuery = false;
  private transitEmptyTries = 0;
  private lastTransitRefreshAt = 0;
  private styleWaiters: Array<(ok: boolean) => void> = [];

  constructor(container: HTMLElement, initialMode: MapMode = 'simple', pixelRatio?: number) {
    this.container = container;
    this.mode = initialMode;
    container.classList.toggle('map-scenery', initialMode === 'scenery');
    this.map = new MlMap({
      container,
      style: MAP.styleUrl,
      center: MAP.initialCenter,
      zoom: MAP.initialZoom,
      pitch: 0,
      bearing: 0,
      maxPitch: 89,
      maxZoom: 25,
      attributionControl: { compact: true },
      // No tile/label fade animations: avoids extra repaint frames between camera updates.
      fadeDuration: 0,
      ...(pixelRatio !== undefined && pixelRatio > 0 ? { pixelRatio } : {}),
      // Single-city ride view: skip world copies and style validation overhead.
      renderWorldCopies: false,
      validateStyle: false,
      // Expired tiles are not refetched mid-ride (avoids surprise parse bursts).
      refreshExpiredTiles: false,
      // Liberty's 300ms paint/sky/light transitions keep repainting after UI toggles.
      transformStyle: (_previous, next) => ({
        ...next,
        transition: { duration: 0, delay: 0 },
      }),
    });
    this.scenery = new SceneryController({
      hasLayer: (id) => Boolean(this.map.getLayer(id)),
      getPaint: (layer, prop) => this.map.getPaintProperty(layer, prop),
      setPaint: (layer, prop, value) => this.map.setPaintProperty(layer, prop, value),
      // getSky/getLight can return undefined before any sky/light is set (getSky is typed non-optional),
      // and map.setSky(undefined) resets to the transparent default at runtime.
      getSky: () => this.map.getSky() as SkySpecification | undefined,
      setSky: (sky) => this.map.setSky(sky as SkySpecification),
      getLight: () => this.map.getLight() as LightSpecification | undefined,
      setLight: (light) => this.map.setLight(light),
    });
    const reliefTarget: ReliefTarget = {
      getLayers: () => {
        const style = this.map.getStyle();
        return (style?.layers ?? []).map((layer) => ({
          id: typeof layer.id === 'string' ? layer.id : undefined,
          type: layer.type,
        }));
      },
      hasSource: (id) => Boolean(this.map.getSource(id)),
      addSource: (id, spec) =>
        this.map.addSource(id, spec as unknown as Parameters<MlMap['addSource']>[1]),
      removeSource: (id) => this.map.removeSource(id),
      hasLayer: (id) => Boolean(this.map.getLayer(id)),
      addLayer: (spec, beforeId) =>
        this.map.addLayer(
          spec as unknown as Parameters<MlMap['addLayer']>[0],
          beforeId,
        ),
      removeLayer: (id) => this.map.removeLayer(id),
      getTerrain: () => {
        const terrain = this.map.getTerrain();
        if (!terrain) return null;
        return {
          source: terrain.source,
          exaggeration: terrain.exaggeration ?? 1,
        };
      },
      setTerrain: (terrain) =>
        this.map.setTerrain(
          terrain as unknown as Parameters<MlMap['setTerrain']>[0],
        ),
    };
    this.relief = new ReliefController(reliefTarget);
    this.map.on('load', () => {
      this.styleReady = true;
      this.polishStyle();
      if (this.requestedBuildingScale !== null) {
        this.applyBuildingScale(this.requestedBuildingScale);
      }
      this.scenery.apply(this.mode);
      this.applyRelief();
      if (this.rideRoute) {
        // enterRide() may run before the style is ready (slow network / quick load).
        // Sync the ride route, culling and transit layers now that style layers exist.
        this.pendingRoute = null;
        this.setRideLayerCulling(true);
        this.ensureRouteLayers();
        this.setRouteData(lineFeature(this.rideRoute));
        this.ensureTransitLayers();
        this.setTransitVisibility(true);
        this.refreshTransitIfNeeded(true);
      } else {
        if (this.pendingRoute) {
          const route = this.pendingRoute;
          this.pendingRoute = null;
          this.drawRoute(route);
        }
        if (this.pendingRideCulling !== null) {
          const wanted = this.pendingRideCulling;
          this.setRideLayerCulling(wanted);
        }
      }
      const waiters = this.styleWaiters;
      this.styleWaiters = [];
      for (const resolve of waiters) resolve(true);
    });
    this.map.on('error', (e) => {
      const sourceId = (e as { sourceId?: string }).sourceId;
      if (isReliefSource(sourceId)) {
        if (!this.reliefErrorWarned) {
          this.reliefErrorWarned = true;
          console.warn('[relief] DEM error', e.error ?? e);
        }
        this.reliefErrorHandler?.(e);
        return;
      }
      console.warn('[map] error', e.error ?? e);
    });
    this.map.on('sourcedata', (e) => {
      if (e.sourceId === 'openmaptiles') {
        this.featuresDirty = true;
        this.transitNeedsQuery = true;
      }
    });
    this.map.on('click', (e) => {
      if (!this.clickEnabled || !this.clickHandler) return;
      this.clickHandler({ lon: e.lngLat.lng, lat: e.lngLat.lat });
    });
  }

  onClick(handler: (p: LonLat) => void): void {
    this.clickHandler = handler;
  }

  setClickEnabled(enabled: boolean): void {
    this.clickEnabled = enabled;
  }

  setInteractive(enabled: boolean): void {
    const m = this.map;
    const handlers = [
      m.dragPan,
      m.scrollZoom,
      m.boxZoom,
      m.doubleClickZoom,
      m.dragRotate,
      m.touchZoomRotate,
      m.keyboard,
    ];
    for (const h of handlers) {
      if (enabled) h.enable();
      else h.disable();
    }
  }

  /** Map polish: hide parking P icons and road-number shields, make 3D buildings solid. */
  private polishStyle(): void {
    const layers = this.map.getStyle().layers ?? [];
    this.extrusionLayerIds = [];
    this.roadBaseLineWidths.clear();
    this.rideRoadWidthApplied = false;
    this.appliedBuildingScale = null;
    const excludeParking: FilterSpecification = [
      '!',
      [
        'match',
        ['get', 'class'],
        'parking',
        true,
        'parking_entrance',
        true,
        'parking_garage',
        true,
        'bicycle_parking',
        true,
        false,
      ],
    ];
    for (const layer of layers) {
      if (typeof layer.id !== 'string') continue;
      const sourceLayer = (layer as { 'source-layer'?: string })['source-layer'];
      if (layer.type === 'symbol' && sourceLayer === 'poi') {
        const filter = layer.filter
          ? (['all', layer.filter, excludeParking] as FilterSpecification)
          : excludeParking;
        this.map.setFilter(layer.id, filter);
      }
      // Road number shields ("30", "221" ...) clutter the ride view.
      if (layer.type === 'symbol' && /shield/i.test(layer.id)) {
        this.map.setLayoutProperty(layer.id, 'visibility', 'none');
      }
      // Liberty style uses 0.8 extrusion opacity, which makes distant buildings look ghosted.
      if (layer.type === 'fill-extrusion') {
        this.extrusionLayerIds.push(layer.id);
        this.map.setPaintProperty(layer.id, 'fill-extrusion-opacity', 1);
      }
      // Remember original road widths; only the 3D ride view applies the ride scale.
      if (layer.type === 'line' && roadWidthFactor(layer.id) !== null) {
        const width = this.map.getPaintProperty(layer.id, 'line-width');
        if (width !== undefined) this.roadBaseLineWidths.set(layer.id, width);
      }
    }
    if (this.rideRoute) this.applyRideRoadWidths(true);
  }

  /** Thicken roads only in the 3D ride view; restore the stock widths on the normal map. */
  private applyRideRoadWidths(active: boolean): void {
    if (!this.styleReady || this.rideRoadWidthApplied === active) return;
    for (const [id, base] of this.roadBaseLineWidths) {
      if (active) {
        const factor = roadWidthFactor(id);
        if (factor === null) continue;
        const scaled = scaleRoadWidthExpression(base, factor);
        if (scaled !== undefined) {
          // MapLibre accepts the interpolate expression array at runtime; its TS overload
          // for a literal property name expects the narrower property value type.
          this.map.setPaintProperty(id, 'line-width', scaled as unknown as number);
        }
      } else {
        this.map.setPaintProperty(id, 'line-width', base as unknown as number);
      }
    }
    this.rideRoadWidthApplied = active;
  }

  /** Switch between the original simple map and the richer scenery look without reloading the style. */
  setMode(mode: MapMode): void {
    this.mode = mode;
    this.container.classList.toggle('map-scenery', mode === 'scenery');
    if (this.styleReady) this.scenery.apply(mode);
  }

  /** Experimental relief overlay. The caller passes the already resolved effective mode. */
  setRelief(mode: ReliefMode, exaggeration: number): void {
    if (mode !== this.requestedRelief) this.reliefErrorWarned = false;
    this.requestedRelief = mode;
    try {
      this.relief.setExaggeration(exaggeration);
    } catch (e) {
      console.warn('[relief] exaggeration update failed', e);
      this.reliefErrorHandler?.(e);
    }
    if (this.styleReady) this.applyRelief();
  }

  getRequestedRelief(): ReliefMode {
    return this.requestedRelief;
  }

  getAppliedRelief(): ReliefMode {
    return this.relief.appliedMode;
  }

  onReliefError(handler: (e: unknown) => void): void {
    this.reliefErrorHandler = handler;
  }

  getCenter(): LonLat {
    const center = this.map.getCenter();
    return { lon: center.lng, lat: center.lat };
  }

  private applyRelief(): void {
    if (!this.styleReady) return;
    if (this.requestedRelief === 'off' && this.relief.appliedMode === 'off') return;
    try {
      this.relief.apply(this.requestedRelief);
      // updateRide skips identical state; force the next frame to re-evaluate after a toggle.
      this.hasRideState = false;
      this.map.redraw();
    } catch (e) {
      this.reliefErrorWarned = true;
      this.requestedRelief = 'off';
      console.warn('[relief] apply error', e);
      this.reliefErrorHandler?.(e);
    }
  }

  /** Override the map canvas resolution (devicePixelRatio) to trade sharpness for frame rate. */
  setPixelRatio(ratio: number): void {
    this.map.setPixelRatio(ratio);
  }

  private ensureFeatureCaches(lon: number, lat: number): void {
    // `sourcedata` fires repeatedly during a ride, and querySourceFeatures() clones every
    // loaded feature (~8ms per layer). Rebuild only after moving far enough for new z14 tiles
    // (or retry an empty result at most once per second while stationary).
    const moved =
      !this.cacheCenter ||
      haversine(this.cacheCenter.lon, this.cacheCenter.lat, lon, lat) >= MapView.CACHE_REFRESH_M;
    const now = performance.now();
    const empty =
      (this.cachedRoads.length === 0 || this.cachedPlaces.length === 0) &&
      now - this.lastFeatureQueryAt >= 1000;
    if (!this.featuresDirty || (!moved && !empty)) return;
    this.lastFeatureQueryAt = now;
    try {
      const hasName: FilterSpecification = ['has', 'name'];
      this.cachedRoads = roadsFromFeatures(
        this.map.querySourceFeatures('openmaptiles', {
          sourceLayer: 'transportation_name',
          filter: hasName,
        }),
      );
      this.cachedPlaces = placesFromFeatures(
        this.map.querySourceFeatures('openmaptiles', { sourceLayer: 'place', filter: hasName }),
      );
      this.featuresDirty = false;
      this.cacheCenter = { lon, lat };
    } catch (e) {
      this.warnLocateOnce(e);
    }
  }

  /** Nearest named road / area from the currently loaded vector tiles (no extra network requests). */
  locate(lon: number, lat: number): LocationInfo {
    this.ensureFeatureCaches(lon, lat);
    return {
      road: nearestRoadName(this.cachedRoads, lon, lat),
      area: nearestAreaName(this.cachedPlaces, lon, lat),
    };
  }

  /**
   * Stations / bus stops accumulated from loaded POI tiles for the current ride route.
   * Call refreshTransitIfNeeded() once per second while riding to pick up new tiles.
   */
  transitAlongRoute(): TransitStopAtRoute[] {
    return this.routeTransit;
  }

  /**
   * Refresh the transit cache from currently loaded tiles. Only queried when tiles change
   * (sourcedata) or on demand; zero extra network. Newly found stops are merged and projected
   * incrementally (existing stops are not merged/re-projected again).
   */
  refreshTransitIfNeeded(force = false): void {
    const route = this.rideRoute;
    if (!route || !this.styleReady) return;
    const now = performance.now();
    // If a query saw no POI features at all (tiles still loading), retry a few times every
    // 2s; once POIs arrive we rely on sourcedata instead of polling.
    const emptyRetry =
      this.transitEmptyTries > 0 &&
      this.transitEmptyTries <= TRANSIT_EMPTY_RETRY_MAX &&
      now - this.lastTransitRefreshAt >= 2000;
    if (!force && !this.transitNeedsQuery && !emptyRetry) return;
    if (!force && now - this.lastTransitRefreshAt < 500) return;
    this.lastTransitRefreshAt = now;
    this.transitNeedsQuery = false;
    let incoming: TransitStop[] = [];
    try {
      const filter: FilterSpecification = [
        'match',
        ['get', 'class'],
        ['railway', 'bus', 'rail', 'train'],
        true,
        false,
      ];
      const features = this.map.querySourceFeatures('openmaptiles', {
        sourceLayer: 'poi',
        filter,
      });
      incoming = transitFromFeatures(features as unknown as TransitFeatureLike[]);
    } catch (e) {
      this.warnLocateOnce(e);
      return;
    }
    this.transitEmptyTries = incoming.length === 0 ? this.transitEmptyTries + 1 : 0;
    if (incoming.length === 0) return;
    const nearby = transitInBox(incoming, routeBoundingBox(route));
    if (nearby.length === 0) return;
    const merged = addTransitStops(this.transitStops, nearby);
    if (merged.added.length === 0) return;
    this.transitStops = merged.stops;
    const projected = routeTransitStops(merged.added, route);
    if (projected.length === 0) return;
    this.routeTransit = combineRouteTransit(this.routeTransit, projected);
    this.applyTransitSource();
  }

  private ensureTransitLayers(): void {
    if (!this.styleReady || this.map.getSource(TRANSIT_SOURCE)) return;
    const map = this.map;
    map.addSource(TRANSIT_SOURCE, { type: 'geojson', data: EMPTY });
    const baseVisibility: 'none' = 'none';
    map.addLayer({
      id: 'ride-transit-station-dot',
      type: 'circle',
      source: TRANSIT_SOURCE,
      filter: ['==', ['get', 'kind'], 'station'],
      layout: { visibility: baseVisibility },
      paint: {
        'circle-radius': 6,
        'circle-color': '#ffd166',
        'circle-stroke-color': '#081426',
        'circle-stroke-width': 2,
      },
    });
    map.addLayer({
      id: 'ride-transit-bus-dot',
      type: 'circle',
      source: TRANSIT_SOURCE,
      filter: ['==', ['get', 'kind'], 'bus'],
      layout: { visibility: baseVisibility },
      paint: {
        'circle-radius': 4,
        'circle-color': '#4cc9ff',
        'circle-stroke-color': '#081426',
        'circle-stroke-width': 1.5,
      },
    });
    // MapLibre places symbols from the LAST style layer to the first (PauseablePlacement
    // iterates style order backwards), so the station label layer is added AFTER the bus
    // label layer: stations are placed first and keep their names when labels collide.
    map.addLayer({
      id: 'ride-transit-bus-label',
      type: 'symbol',
      source: TRANSIT_SOURCE,
      filter: ['==', ['get', 'kind'], 'bus'],
      layout: {
        visibility: baseVisibility,
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Regular'],
        'text-size': 12,
        'text-max-width': 10,
        'text-anchor': 'top',
        'text-offset': [0, 0.7],
        'text-padding': 2,
        'symbol-sort-key': ['get', 'priority'],
      },
      paint: {
        'text-color': '#0d3b4f',
        'text-halo-color': '#ffffff',
        'text-halo-width': 1.6,
        'text-halo-blur': 0.2,
      },
    });
    map.addLayer({
      id: 'ride-transit-station-label',
      type: 'symbol',
      source: TRANSIT_SOURCE,
      filter: ['==', ['get', 'kind'], 'station'],
      layout: {
        visibility: baseVisibility,
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Bold'],
        'text-size': 14,
        'text-max-width': 10,
        'text-anchor': 'top',
        'text-offset': [0, 0.85],
        'text-padding': 3,
        'symbol-sort-key': ['get', 'priority'],
      },
      paint: {
        'text-color': '#163c6b',
        'text-halo-color': '#ffffff',
        'text-halo-width': 2,
        'text-halo-blur': 0.2,
      },
    });
  }

  private setTransitVisibility(visible: boolean): void {
    if (!this.styleReady || !this.map.getSource(TRANSIT_SOURCE)) return;
    for (const id of TRANSIT_LAYER_IDS) {
      if (this.map.getLayer(id)) {
        this.map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
      }
    }
  }

  private applyTransitSource(): void {
    if (!this.styleReady) return;
    this.ensureTransitLayers();
    const src = this.map.getSource(TRANSIT_SOURCE) as GeoJSONSource | undefined;
    if (!src) return;
    const sig = this.routeTransit
      .map((t) => `${t.kind}|${t.name}|${t.lon.toFixed(5)},${t.lat.toFixed(5)}|${Math.round(t.s)}`)
      .join(';');
    if (sig === this.transitSig) return;
    this.transitSig = sig;
    src.setData(transitGeoJson(this.routeTransit) as unknown as FeatureCollection);
  }

  /** Nearest named road only (used for turn guidance). */
  locateRoad(lon: number, lat: number): string | null {
    this.ensureFeatureCaches(lon, lat);
    return nearestRoadName(this.cachedRoads, lon, lat);
  }

  private warnLocateOnce(e: unknown): void {
    if (this.locateWarned) return;
    this.locateWarned = true;
    console.warn('[map] 読み込み済みタイルのフィーチャを取得できません', e);
  }

  private readonly roadTileCache = new Map<string, Promise<RoadTileOutcome>>();
  private readonly roadTileFailures = new Map<
    string,
    { failures: number; nextRetryAt: number }
  >();
  private tileQueue: Array<() => void> = [];
  private activeTileFetches = 0;
  private roadTileConfig: { template: string; zoom: number } | null = null;
  private roadTileConfigFailedUntil = 0;

  isStyleReady(): boolean {
    return this.styleReady;
  }

  /** Resolve when the map style is ready, or false after timeout. */
  waitForStyleReady(timeoutMs = 8000): Promise<boolean> {
    if (this.styleReady) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      let timer = 0;
      const finish = (ok: boolean): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const index = this.styleWaiters.indexOf(finish);
        if (index >= 0) this.styleWaiters.splice(index, 1);
        resolve(ok);
      };
      timer = setTimeout(() => finish(false), Math.max(0, timeoutMs)) as unknown as number;
      this.styleWaiters.push(finish);
    });
  }

  private async resolveRoadTileConfig(): Promise<{ template: string; zoom: number } | null> {
    if (this.roadTileConfig) return this.roadTileConfig;
    if (Date.now() < this.roadTileConfigFailedUntil) return null;
    const src = this.map.getSource('openmaptiles') as unknown as
      | { tiles?: unknown; maxzoom?: unknown }
      | undefined;
    const tiles = Array.isArray(src?.tiles)
      ? src.tiles.filter((t): t is string => typeof t === 'string' && t.includes('{z}'))
      : [];
    const zoom =
      typeof src?.maxzoom === 'number' && Number.isFinite(src.maxzoom)
        ? Math.max(0, Math.min(16, Math.floor(src.maxzoom)))
        : 14;
    if (tiles[0]) {
      this.roadTileConfig = { template: tiles[0], zoom };
      return this.roadTileConfig;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('https://tiles.openfreemap.org/planet', {
          signal: controller.signal,
        });
        if (res.ok) {
          const meta = (await res.json()) as { tiles?: unknown; maxzoom?: unknown };
          const arr = Array.isArray(meta.tiles)
            ? meta.tiles.filter((t): t is string => typeof t === 'string' && t.includes('{z}'))
            : [];
          if (arr[0]) {
            const z =
              typeof meta.maxzoom === 'number' && Number.isFinite(meta.maxzoom)
                ? Math.max(0, Math.min(16, Math.floor(meta.maxzoom)))
                : 14;
            this.roadTileConfig = { template: arr[0], zoom: z };
            return this.roadTileConfig;
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      /* fall through */
    }
    this.roadTileConfigFailedUntil = Date.now() + 5000;
    return null;
  }

  private scheduleTileTask<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = (): void => {
        this.activeTileFetches++;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.activeTileFetches--;
            const next = this.tileQueue.shift();
            if (next) next();
          });
      };
      if (this.activeTileFetches < FREE_RIDE.tileConcurrency) run();
      else this.tileQueue.push(run);
    });
  }

  private cacheRoadTile(key: string, promise: Promise<RoadTileOutcome>): void {
    this.roadTileCache.delete(key);
    this.roadTileCache.set(key, promise);
    while (this.roadTileCache.size > FREE_RIDE.tileCacheMaxEntries) {
      const oldest = this.roadTileCache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.roadTileCache.delete(oldest);
    }
  }

  /**
   * Fetch the z14 main-road tiles in a ring around a point via the same OpenFreeMap URL/SW
   * cache, independent of the current map viewport. Returns decoded features plus the set of
   * successfully loaded tiles (including road-empty tiles). Failed tiles use exponential backoff.
   */
  async prefetchMainRoadTilesAround(
    lon: number,
    lat: number,
    radius = 1,
    options: { timeoutMs?: number } = {},
  ): Promise<RoadTileBatch> {
    const empty: RoadTileBatch = { features: [], loadedTiles: [] };
    if (!this.styleReady) return empty;
    const cfg = await this.resolveRoadTileConfig();
    if (!cfg) return empty;
    const z = cfg.zoom;
    const n = 2 ** z;
    const fx = ((lon + 180) / 360) * n;
    const rad = (lat * Math.PI) / 180;
    const fy =
      ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return empty;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const r = Math.max(0, Math.min(2, Math.floor(radius)));
    const now = Date.now();
    const timeoutMs = Math.max(500, options.timeoutMs ?? FREE_RIDE.tileFetchTimeoutMs);
    const tasks: Array<Promise<RoadTileOutcome>> = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = ((x0 + dx) % n + n) % n;
        const y = y0 + dy;
        if (y < 0 || y >= n) continue;
        const key = `${z}/${x}/${y}`;
        let task = this.roadTileCache.get(key);
        if (task) {
          // Refresh LRU order on access.
          this.cacheRoadTile(key, task);
        } else {
          const failed = this.roadTileFailures.get(key);
          if (failed && now < failed.nextRetryAt) continue;
          const tile: RoadTileRef = { z, x, y };
          task = this.scheduleTileTask(async (): Promise<RoadTileOutcome> => {
            try {
              const features = await fetchRoadTile(cfg.template, z, x, y, timeoutMs);
              return { ok: true, tile, features };
            } catch (e) {
              const prev = this.roadTileFailures.get(key)?.failures ?? 0;
              let delay = Math.min(
                FREE_RIDE.tileBackoffMaxMs,
                FREE_RIDE.tileBackoffBaseMs * 2 ** prev,
              );
              if (e instanceof RoadTileHttpError && e.retryAfterMs !== undefined) {
                delay = Math.max(delay, e.retryAfterMs);
              }
              this.roadTileFailures.set(key, {
                failures: prev + 1,
                nextRetryAt: Date.now() + delay,
              });
              return { ok: false, tile, features: [] };
            }
          });
          const tracked = task.then((outcome) => {
            if (outcome.ok) this.roadTileFailures.delete(key);
            else this.roadTileCache.delete(key);
            return outcome;
          });
          this.cacheRoadTile(key, tracked);
          task = tracked;
        }
        tasks.push(task);
      }
    }
    try {
      const outcomes = await Promise.all(tasks);
      const features: RoadFeatureLike[] = [];
      const loadedTiles: RoadTileRef[] = [];
      for (const outcome of outcomes) {
        if (!outcome.ok) continue;
        loadedTiles.push(outcome.tile);
        if (outcome.features.length > 0) features.push(...outcome.features);
      }
      return { features, loadedTiles };
    } catch {
      return empty;
    }
  }

  /** Re-project cached transit stops onto a replanned route without discarding loaded stops. */
  reprojectRideTransit(route: RouteData): void {
    this.rideRoute = route;
    this.routeTransit = routeTransitStops(this.transitStops, route);
    this.transitSig = '';
    this.transitNeedsQuery = true;
    if (!this.styleReady) return;
    this.applyTransitSource();
  }

  /** Hide style layers that do not contribute to the street-level ride view (labels, tunnels, etc.). */
  private setRideLayerCulling(hidden: boolean): void {
    if (!this.styleReady) {
      this.pendingRideCulling = hidden;
      return;
    }
    this.pendingRideCulling = null;
    if (hidden === this.rideLayersHidden) return;
    if (hidden) {
      this.rideHiddenLayers = [];
      for (const layer of this.map.getStyle()?.layers ?? []) {
        if (!isRideCulledLayer(layer)) continue;
        const prev = this.map.getLayoutProperty(layer.id, 'visibility');
        this.rideHiddenLayers.push({
          id: layer.id,
          visibility: prev === 'none' ? 'none' : 'visible',
        });
        this.map.setLayoutProperty(layer.id, 'visibility', 'none');
      }
    } else {
      for (const { id, visibility } of this.rideHiddenLayers) {
        if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', visibility);
      }
      this.rideHiddenLayers = [];
    }
    this.rideLayersHidden = hidden;
  }

  /** Scale (or hide, when 0) 3D building heights so foreground blocks occlude less. */
  setBuildingScale(scale: number): void {
    const s = Math.max(0, Math.min(1, scale));
    this.requestedBuildingScale = s;
    if (!this.styleReady) return;
    this.applyBuildingScale(s);
  }

  private applyBuildingScale(s: number): void {
    if (this.appliedBuildingScale === s) return;
    this.appliedBuildingScale = s;
    for (const id of this.extrusionLayerIds) {
      if (s <= 0) {
        this.map.setLayoutProperty(id, 'visibility', 'none');
      } else {
        this.map.setLayoutProperty(id, 'visibility', 'visible');
        this.map.setPaintProperty(id, 'fill-extrusion-height', [
          '*',
          ['coalesce', ['get', 'render_height'], 0],
          s,
        ]);
        this.map.setPaintProperty(id, 'fill-extrusion-base', [
          '*',
          ['coalesce', ['get', 'render_min_height'], 0],
          s,
        ]);
      }
    }
  }

  private resetToOverview(): void {
    this.map.jumpTo({
      pitch: 0,
      bearing: 0,
      padding: { top: 0, bottom: 0, left: 0, right: 0 },
    });
  }

  private ensureRouteLayers(): void {
    if (!this.styleReady) return;
    const map = this.map;
    if (!map.getSource(ROUTE_SOURCE)) {
      map.addSource(ROUTE_SOURCE, { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0a0f1e', 'line-width': 9, 'line-opacity': 0.7 },
      });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#3df5c0', 'line-width': 4.5, 'line-opacity': 0.95 },
      });
    }
  }

  private setRouteData(data: Feature<LineString> | FeatureCollection): void {
    if (!this.styleReady) return;
    const src = this.map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined;
    src?.setData(data);
  }

  drawRoute(route: RouteData): void {
    if (!this.styleReady) {
      this.pendingRoute = route;
      return;
    }
    this.resetToOverview();
    this.ensureRouteLayers();
    this.setRouteData(lineFeature(route));
    const bounds = new LngLatBounds();
    for (const p of route.points) bounds.extend([p.lon, p.lat]);
    const leftPad = Math.min(400, Math.max(24, Math.round(window.innerWidth * 0.3)));
    this.map.fitBounds(bounds, {
      padding: { top: 90, bottom: 190, left: leftPad, right: 60 },
      maxZoom: 16,
      duration: 500,
    });
  }

  clearRoute(): void {
    this.pendingRoute = null;
    this.setRouteData(EMPTY);
  }

  setMarkers(start: LonLat | null, end: LonLat | null): void {
    this.startMarker?.remove();
    this.startMarker = null;
    this.endMarker?.remove();
    this.endMarker = null;
    if (start) {
      this.startMarker = new Marker({ element: pinElement('A', 'start'), anchor: 'center' })
        .setLngLat([start.lon, start.lat])
        .addTo(this.map);
    }
    if (end) {
      this.endMarker = new Marker({ element: pinElement('B', 'end'), anchor: 'center' })
        .setLngLat([end.lon, end.lat])
        .addTo(this.map);
    }
  }

  enterRide(route: RouteData): void {
    this.setClickEnabled(false);
    this.setInteractive(false);
    this.setRideLayerCulling(true);
    this.map.getCanvas().style.cursor = 'default';
    this.startMarker?.remove();
    this.startMarker = null;
    this.endMarker?.remove();
    this.endMarker = null;
    this.pendingRoute = null;
    this.hasRideState = false;
    this.rideRoute = route;
    this.transitStops = [];
    this.routeTransit = [];
    this.transitSig = '';
    this.transitNeedsQuery = true;
    this.transitEmptyTries = 0;
    this.lastTransitRefreshAt = 0;
    if (this.styleReady) {
      this.applyRideRoadWidths(true);
      this.ensureRouteLayers();
      this.setRouteData(lineFeature(route));
      const transitSrc = this.map.getSource(TRANSIT_SOURCE) as GeoJSONSource | undefined;
      transitSrc?.setData(EMPTY);
      this.ensureTransitLayers();
      this.setTransitVisibility(true);
      this.refreshTransitIfNeeded(true);
    }
    if (!this.riderMarker) {
      const el = document.createElement('div');
      el.className = 'rider';
      // Orange cursor (not mint like the route line) so the rider is easy to spot at a glance.
      el.innerHTML =
        '<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">' +
        '<path d="M12 2 L20 22 L12 17.5 L4 22 Z" fill="#ff9f1c" stroke="#081426" ' +
        'stroke-width="2" stroke-linejoin="round"/></svg>';
      this.riderMarker = new Marker({
        element: el,
        anchor: 'center',
        // Screen-aligned so the arrow stays crisp at high pitch (camera bearing = heading).
        rotationAlignment: 'viewport',
      })
        .setLngLat([route.points[0].lon, route.points[0].lat])
        .addTo(this.map);
      this.riderSvg = el.querySelector('svg');
      this.lastRiderOffsetPx = null;
    }
  }

  /** Loaded OpenMapTiles major-road features for the free-ride graph (no extra network). */
  queryMainRoads(): RoadFeatureLike[] {
    if (!this.styleReady) return [];
    try {
      const filter = [
        'match',
        ['get', 'class'],
        [...FREE_RIDE.allowedClasses],
        true,
        false,
      ] as unknown as FilterSpecification;
      return this.map.querySourceFeatures('openmaptiles', {
        sourceLayer: 'transportation',
        filter,
      }) as unknown as RoadFeatureLike[];
    } catch (e) {
      this.warnLocateOnce(e);
      return [];
    }
  }

  /** Put the setup map back to a neighbourhood overview centered on a point. */
  resetSetupView(center: LonLat, zoom = MAP.initialZoom): void {
    this.map.jumpTo({
      center: [center.lon, center.lat],
      zoom,
      pitch: 0,
      bearing: 0,
      padding: { top: 0, bottom: 0, left: 0, right: 0 },
    });
  }

  /** Update the ride line after a free-ride extension/replan (full route stays for transit). */
  updateRideRoute(fullRoute: RouteData, displayRoute: RouteData = fullRoute): void {
    this.rideRoute = fullRoute;
    this.transitNeedsQuery = true;
    if (!this.styleReady) return;
    this.ensureRouteLayers();
    this.setRouteData(lineFeature(displayRoute));
  }

  /** Clear future transit projections after a branch replan changed the unridden route tail. */
  resetRideTransit(): void {
    this.transitStops = [];
    this.routeTransit = [];
    this.transitSig = '';
    this.transitNeedsQuery = true;
    this.transitEmptyTries = 0;
    this.lastTransitRefreshAt = 0;
    if (!this.styleReady) return;
    const src = this.map.getSource(TRANSIT_SOURCE) as GeoJSONSource | undefined;
    src?.setData(EMPTY);
  }

  updateRide(
    rider: LonLat,
    heading: number,
    center: LonLat,
    pitch: number,
    zoom: number,
    topPaddingPx: number,
    /** Vertical pixel offset applied to the rider icon so it stays put while the horizon moves. */
    riderOffsetPx = 0,
  ): void {
    const top = Math.round(Math.max(0, topPaddingPx));
    // When stopped (or otherwise unchanged), skip MapLibre camera updates and the synchronous
    // redraw entirely: the biggest CPU cost in ride mode is the WebGL draw, which is wasted
    // when every projected pixel would be identical to the previous frame.
    if (
      this.styleReady &&
      this.hasRideState &&
      this.lastRideLon === rider.lon &&
      this.lastRideLat === rider.lat &&
      this.lastRideHeading === heading &&
      this.lastCenterLon === center.lon &&
      this.lastCenterLat === center.lat &&
      this.lastRidePitch === pitch &&
      this.lastRideZoom === zoom &&
      this.lastRideTop === top &&
      this.lastRideOffset === riderOffsetPx
    ) {
      return;
    }
    if (this.styleReady) {
      this.hasRideState = true;
      this.lastRideLon = rider.lon;
      this.lastRideLat = rider.lat;
      this.lastRideHeading = heading;
      this.lastCenterLon = center.lon;
      this.lastCenterLat = center.lat;
      this.lastRidePitch = pitch;
      this.lastRideZoom = zoom;
      this.lastRideTop = top;
      this.lastRideOffset = riderOffsetPx;
    }
    const terrainActive = this.map.getTerrain() !== null;
    this.riderMarker?.setLngLat([rider.lon, rider.lat]);
    // MapLibre's Marker already projects on the terrain surface. The grade-feel top-padding
    // counter-shift moves the icon relative to the road; with terrain that reads as floating
    // above downhill ground, so keep the icon attached to the surface while terrain is active.
    const iconOffset = terrainActive ? 0 : riderOffsetPx;
    if (this.riderSvg && iconOffset !== this.lastRiderOffsetPx) {
      this.lastRiderOffsetPx = iconOffset;
      this.riderSvg.style.transform =
        Math.abs(iconOffset) < 0.05 ? '' : `translateY(${iconOffset.toFixed(1)}px)`;
    }
    // Apply camera and top padding in one jumpTo so padding changes do not trigger two camera
    // applications/event bursts per frame.
    this.map.jumpTo({
      center: [center.lon, center.lat],
      bearing: heading,
      pitch,
      zoom,
      padding: { top, bottom: 0, left: 0, right: 0 },
    });
    // Render synchronously in the same animation frame as the camera update. Without this,
    // MapLibre schedules its paint on the *next* vsync, so a slow frame slips by 2 vsyncs
    // (50ms gap at 30fps). A synchronous redraw keeps rendered frames evenly spaced ~33ms.
    if (this.styleReady) this.map.redraw();
  }

  leaveRide(): void {
    this.setTransitVisibility(false);
    this.applyRideRoadWidths(false);
    this.rideRoute = null;
    this.roadTileCache.clear();
    this.roadTileFailures.clear();
    this.transitStops = [];
    this.routeTransit = [];
    this.transitSig = '';
    this.transitNeedsQuery = false;
    this.transitEmptyTries = 0;
    const transitSrc = this.styleReady
      ? (this.map.getSource(TRANSIT_SOURCE) as GeoJSONSource | undefined)
      : undefined;
    transitSrc?.setData(EMPTY);
    this.setRideLayerCulling(false);
    this.riderMarker?.remove();
    this.riderMarker = null;
    this.riderSvg = null;
    this.lastRiderOffsetPx = null;
    this.hasRideState = false;
    this.resetToOverview();
    this.map.getCanvas().style.cursor = 'crosshair';
    this.setInteractive(true);
    this.setClickEnabled(true);
  }
}
