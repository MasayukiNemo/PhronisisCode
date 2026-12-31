import { LngLat, LngLatBounds, Map as MlMap, Marker, type GeoJSONSource } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import { MAP } from './config';
import { isRideCulledLayer } from './quality';
import type { RouteData } from './route';
import {
  clampMiniRouteOffset,
  clampMiniZoom,
  miniViewZoom,
  normalizeMiniView,
  splitRouteAt,
  type MiniMapView,
} from './minimap_model';
import { transitGeoJson, type TransitStopAtRoute } from './transit';

export interface MiniMapSize {
  width: number;
  height: number;
  zoom: number;
}

export type { MiniMapView } from './minimap_model';

const ROUTE_FULL_SOURCE = 'mini-route-full';
const ROUTE_PROGRESS_SOURCE = 'mini-route-progress';
const TRANSIT_SOURCE = 'mini-transit';
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Text layers kept on the minimap (town names, major road names); everything else is hidden. */
const MINIMAP_LABELS: Record<string, number> = {
  label_city: 12,
  label_city_capital: 12,
  label_town: 11,
  label_village: 11,
  label_other: 10,
  'highway-name-major': 10,
};

const JP_NAME_FIELD = ['coalesce', ['get', 'name:nonlatin'], ['get', 'name']];

function routeLine(route: RouteData): Feature<LineString> {
  return {
    type: 'Feature',
    properties: { part: 'full' },
    geometry: {
      type: 'LineString',
      coordinates: route.points.map((p) => [p.lon, p.lat]),
    },
  };
}

function progressCollection(route: RouteData, s: number): FeatureCollection {
  const { done, remaining } = splitRouteAt(route, s);
  const features: Feature<LineString>[] = [];
  if (done.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { part: 'done' },
      geometry: { type: 'LineString', coordinates: done },
    });
  }
  if (remaining.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { part: 'remaining' },
      geometry: { type: 'LineString', coordinates: remaining },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Small overview map (second MapLibre instance) shown on the right during a ride. */
export class MiniMap {
  private map: MlMap | null = null;
  private marker: Marker | null = null;
  private route: RouteData | null = null;
  private routeBounds: LngLatBounds | null = null;
  private fitCenter: [number, number] | null = null;
  private fitZoom = 15;
  private ready = false;
  private visible = false;
  private lastPos: [number, number] | null = null;
  private heading = 0;
  private progressS = 0;
  private lastProgressS = -1;
  private view: MiniMapView = 'route';
  private followZoom = 15.2;
  private routeOffset = 0;
  private appliedZoom = 15.2;
  private lastCamCenter: [number, number] | null = null;
  private lastCamZoom: number | null = null;
  private transitSig = '';
  private transitData: FeatureCollection = EMPTY;

  constructor(
    private readonly container: HTMLElement,
    private readonly mapEl: HTMLElement,
    private readonly onZoom?: (zoom: number) => void,
  ) {}

  private ensure(): void {
    if (this.map) return;
    this.map = new MlMap({
      container: this.mapEl,
      style: MAP.styleUrl,
      center: this.lastPos ?? [MAP.initialCenter[0], MAP.initialCenter[1]],
      zoom: this.followZoom,
      pitch: 0,
      bearing: 0,
      interactive: false,
      attributionControl: false,
      // Small overview map: cap resolution and skip fades to keep it cheap next to the main map.
      pixelRatio: 1,
      fadeDuration: 0,
      renderWorldCopies: false,
      refreshExpiredTiles: false,
    });
    this.map.on('load', () => {
      const map = this.map;
      if (!map) return;
      this.ready = true;
      // Keep only a few place/road label layers; hide POI icons, shields, buildings and
      // secondary layers so the tiny map stays cheap. Labels use Japanese names only.
      for (const layer of map.getStyle().layers ?? []) {
        if (typeof layer.id !== 'string') continue;
        if (layer.type === 'symbol') {
          const size = MINIMAP_LABELS[layer.id];
          if (size === undefined) {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          } else {
            map.setLayoutProperty(layer.id, 'text-field', JP_NAME_FIELD as unknown as string);
            map.setLayoutProperty(layer.id, 'text-size', size as unknown as number);
          }
        } else if (
          layer.id === 'building' ||
          layer.id === 'building-3d' ||
          isRideCulledLayer(layer)
        ) {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      }
      map.addSource(ROUTE_FULL_SOURCE, { type: 'geojson', data: EMPTY });
      map.addSource(ROUTE_PROGRESS_SOURCE, { type: 'geojson', data: EMPTY });
      map.addSource(TRANSIT_SOURCE, { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'mini-route-casing',
        type: 'line',
        source: ROUTE_FULL_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0a0f1e', 'line-width': 7, 'line-opacity': 0.75 },
      });
      map.addLayer({
        id: 'mini-route-done',
        type: 'line',
        source: ROUTE_PROGRESS_SOURCE,
        filter: ['==', ['get', 'part'], 'done'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#8ea4bd', 'line-width': 4, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'mini-route-remaining',
        type: 'line',
        source: ROUTE_PROGRESS_SOURCE,
        filter: ['==', ['get', 'part'], 'remaining'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#3df5c0', 'line-width': 4 },
      });
      map.addLayer({
        id: 'mini-transit-station-dot',
        type: 'circle',
        source: TRANSIT_SOURCE,
        paint: {
          'circle-radius': 3,
          'circle-color': '#ffd166',
          'circle-stroke-color': '#081426',
          'circle-stroke-width': 1,
        },
      });
      map.addLayer({
        id: 'mini-transit-station-label',
        type: 'symbol',
        source: TRANSIT_SOURCE,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 10,
          'text-max-width': 8,
          'text-anchor': 'top',
          'text-offset': [0, 0.5],
          'text-padding': 1,
          'symbol-sort-key': ['get', 'priority'],
        },
        paint: {
          'text-color': '#163c6b',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
          'text-halo-blur': 0.2,
        },
      });
      const el = document.createElement('div');
      el.className = 'minimap-rider';
      // Orange cursor + white glow so it stands out from the mint route line.
      el.innerHTML =
        '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
        '<path d="M12 2 L20 22 L12 17.5 L4 22 Z" fill="#ff9f1c" stroke="#081426" ' +
        'stroke-width="2" stroke-linejoin="round"/></svg>';
      this.marker = new Marker({
        element: el,
        anchor: 'center',
        rotationAlignment: 'map',
      })
        .setLngLat(this.lastPos ?? [MAP.initialCenter[0], MAP.initialCenter[1]])
        .addTo(map);
      this.drawRouteSources();
      this.drawProgress(true);
      this.drawTransit();
      map.resize();
      this.computeFit();
      this.applyCamera(true);
      this.updateMarker();
    });
  }

  private drawRouteSources(): void {
    if (!this.map || !this.ready) return;
    const src = this.map.getSource(ROUTE_FULL_SOURCE) as GeoJSONSource | undefined;
    src?.setData(this.route ? routeLine(this.route) : EMPTY);
  }

  private drawProgress(force = false): void {
    if (!this.map || !this.ready || !this.route) return;
    const s = Math.max(0, Math.min(this.route.total, this.progressS));
    const threshold = Math.max(5, this.route.total * 0.002);
    if (!force && this.lastProgressS >= 0 && Math.abs(s - this.lastProgressS) < threshold) {
      return;
    }
    this.lastProgressS = s;
    const src = this.map.getSource(ROUTE_PROGRESS_SOURCE) as GeoJSONSource | undefined;
    src?.setData(progressCollection(this.route, s));
  }

  private drawTransit(): void {
    if (!this.map || !this.ready) return;
    const src = this.map.getSource(TRANSIT_SOURCE) as GeoJSONSource | undefined;
    src?.setData(this.transitData);
  }

  private computeFit(): void {
    if (!this.map || !this.ready || !this.routeBounds) return;
    try {
      const cam = this.map.cameraForBounds(this.routeBounds, {
        padding: { top: 10, bottom: 27, left: 10, right: 10 },
      });
      if (cam && cam.center && typeof cam.zoom === 'number') {
        const center = LngLat.convert(cam.center);
        this.fitCenter = [center.lng, center.lat];
        this.fitZoom = clampMiniZoom(cam.zoom, this.followZoom);
        return;
      }
    } catch {
      /* fall through to simple center */
    }
    const c = this.routeBounds.getCenter();
    this.fitCenter = [c.lng, c.lat];
    this.fitZoom = clampMiniZoom(15, this.followZoom);
  }

  private desiredCamera(): { center: [number, number]; zoom: number } {
    const fallback: [number, number] = [MAP.initialCenter[0], MAP.initialCenter[1]];
    if (this.view === 'follow') {
      return {
        center: this.lastPos ?? this.fitCenter ?? fallback,
        zoom: clampMiniZoom(this.followZoom),
      };
    }
    if (!this.fitCenter) this.computeFit();
    let center = this.fitCenter ?? this.lastPos ?? fallback;
    // Zooming in from the whole-route view keeps the rider centered; offset <= 0 shows
    // the full route around its bounds center.
    if (this.routeOffset > 0 && this.lastPos) center = this.lastPos;
    return {
      center,
      zoom: miniViewZoom('route', this.followZoom, this.fitZoom, this.routeOffset),
    };
  }

  private applyCamera(force = false): void {
    if (!this.map || !this.ready) return;
    const { center, zoom } = this.desiredCamera();
    this.appliedZoom = zoom;
    this.onZoom?.(zoom);
    const same =
      !force &&
      this.lastCamCenter !== null &&
      this.lastCamZoom === zoom &&
      this.lastCamCenter[0] === center[0] &&
      this.lastCamCenter[1] === center[1];
    if (same) return;
    this.lastCamCenter = [center[0], center[1]];
    this.lastCamZoom = zoom;
    this.map.jumpTo({ center, zoom });
  }

  private updateMarker(): void {
    if (!this.marker) return;
    const pos: [number, number] = this.lastPos ?? [MAP.initialCenter[0], MAP.initialCenter[1]];
    this.marker.setLngLat(pos);
    this.marker.setRotation(this.heading);
  }

  setRoute(route: RouteData, force = false): void {
    if (this.route === route && !force) return;
    this.route = route;
    const bounds = new LngLatBounds();
    for (const p of route.points) bounds.extend([p.lon, p.lat]);
    this.routeBounds = bounds;
    this.progressS = 0;
    this.lastProgressS = -1;
    if (this.ready) {
      this.drawRouteSources();
      this.drawProgress(true);
      this.computeFit();
      this.applyCamera(true);
    }
  }

  setTransitStops(stops: TransitStopAtRoute[]): void {
    const stations = stops.filter((s) => s.kind === 'station');
    const sig = stations
      .map((s) => `${s.name}|${s.lon.toFixed(5)},${s.lat.toFixed(5)}`)
      .join(';');
    if (sig === this.transitSig) return;
    this.transitSig = sig;
    this.transitData = transitGeoJson(stations) as unknown as FeatureCollection;
    this.drawTransit();
  }

  /** Update the view mode / zoom settings (main keeps the persisted settings). */
  setState(state: Partial<{ view: MiniMapView; followZoom: number; routeOffset: number }>): void {
    if (state.view !== undefined) this.view = normalizeMiniView(state.view);
    if (state.followZoom !== undefined) this.followZoom = clampMiniZoom(state.followZoom);
    if (state.routeOffset !== undefined) {
      this.routeOffset = clampMiniRouteOffset(state.routeOffset);
    }
    this.applyCamera();
  }

  currentZoom(): number {
    return this.appliedZoom;
  }

  private clampSizeToViewport(size: MiniMapSize): MiniMapSize {
    if (typeof window === 'undefined') return size;
    return {
      width: Math.min(size.width, Math.max(120, window.innerWidth - 32)),
      height: size.height,
      zoom: size.zoom,
    };
  }

  applySize(size: MiniMapSize): void {
    const fitted = this.clampSizeToViewport(size);
    this.followZoom = clampMiniZoom(fitted.zoom);
    this.container.style.width = `${fitted.width}px`;
    this.container.style.height = `${fitted.height}px`;
    if (this.map) this.map.resize();
    if (this.map && this.ready) {
      this.computeFit();
      this.applyCamera(true);
    }
  }

  show(size: MiniMapSize, center: [number, number]): void {
    const fitted = this.clampSizeToViewport(size);
    this.visible = true;
    this.lastPos = center;
    this.followZoom = clampMiniZoom(fitted.zoom);
    this.container.classList.remove('hidden');
    this.container.style.width = `${fitted.width}px`;
    this.container.style.height = `${fitted.height}px`;
    this.ensure();
    if (this.map) {
      this.map.resize();
      if (this.ready) {
        this.computeFit();
        this.applyCamera(true);
        this.drawTransit();
        this.drawProgress(true);
        this.updateMarker();
      }
    }
  }

  hide(): void {
    this.visible = false;
    this.container.classList.add('hidden');
  }

  update(lon: number, lat: number, heading: number, s: number): void {
    this.lastPos = [lon, lat];
    this.heading = heading;
    this.progressS = s;
    if (!this.visible) return;
    this.drawProgress();
    this.updateMarker();
    if (!this.map || !this.ready) return;
    this.applyCamera();
  }
}
