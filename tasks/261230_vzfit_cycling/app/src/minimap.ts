import { Map as MlMap, Marker, type GeoJSONSource } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import { MAP } from './config';
import { isRideCulledLayer } from './quality';
import type { RouteData } from './route';

export interface MiniMapSize {
  width: number;
  height: number;
  zoom: number;
}

const ROUTE_SOURCE = 'mini-route';
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

function routeLine(route: RouteData): Feature<LineString> {
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: route.points.map((p) => [p.lon, p.lat]),
    },
  };
}

/** Small overview map (second MapLibre instance) shown on the right during a ride. */
export class MiniMap {
  private map: MlMap | null = null;
  private marker: Marker | null = null;
  private route: RouteData | null = null;
  private ready = false;
  private visible = false;
  private zoom = 15;
  private lastCenter: [number, number] | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly mapEl: HTMLElement,
  ) {}

  private ensure(): void {
    if (this.map) return;
    this.map = new MlMap({
      container: this.mapEl,
      style: MAP.styleUrl,
      center: this.lastCenter ?? MAP.initialCenter,
      zoom: this.zoom,
      pitch: 0,
      bearing: 0,
      interactive: false,
      attributionControl: false,
      // Small overview map: cap resolution and skip fades to keep it cheap next to the main map.
      pixelRatio: 1,
      fadeDuration: 0,
    });
    this.map.on('load', () => {
      const map = this.map;
      if (!map) return;
      this.ready = true;
      // Keep the overview clean and cheap: no labels/icons/buildings and only the basic
      // ride layers (the full Liberty style is far too heavy to repaint every few hundred ms).
      for (const layer of map.getStyle().layers ?? []) {
        if (typeof layer.id !== 'string') continue;
        if (
          layer.type === 'symbol' ||
          layer.id === 'building' ||
          layer.id === 'building-3d' ||
          isRideCulledLayer(layer)
        ) {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      }
      map.addSource(ROUTE_SOURCE, { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'mini-route-casing',
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0a0f1e', 'line-width': 7, 'line-opacity': 0.75 },
      });
      map.addLayer({
        id: 'mini-route-line',
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#3df5c0', 'line-width': 4 },
      });
      const el = document.createElement('div');
      el.className = 'minimap-rider';
      this.marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat(this.lastCenter ?? MAP.initialCenter)
        .addTo(map);
      this.drawRoute();
      map.resize();
      if (this.lastCenter) map.jumpTo({ center: this.lastCenter, zoom: this.zoom });
    });
  }

  private drawRoute(): void {
    if (!this.map || !this.route) return;
    const src = this.map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined;
    src?.setData(routeLine(this.route));
  }

  setRoute(route: RouteData): void {
    this.route = route;
    if (this.ready) this.drawRoute();
  }

  applySize(size: MiniMapSize): void {
    this.zoom = size.zoom;
    this.container.style.width = `${size.width}px`;
    this.container.style.height = `${size.height}px`;
    if (this.map) this.map.resize();
    if (this.map && this.ready && this.lastCenter) {
      this.map.jumpTo({ center: this.lastCenter, zoom: size.zoom });
    }
  }

  show(size: MiniMapSize, center: [number, number]): void {
    this.visible = true;
    this.lastCenter = center;
    this.zoom = size.zoom;
    this.container.classList.remove('hidden');
    this.container.style.width = `${size.width}px`;
    this.container.style.height = `${size.height}px`;
    this.ensure();
    if (this.map) {
      this.map.resize();
      if (this.ready) this.map.jumpTo({ center, zoom: size.zoom });
    }
  }

  hide(): void {
    this.visible = false;
    this.container.classList.add('hidden');
  }

  update(lon: number, lat: number, zoom: number): void {
    const same =
      this.lastCenter !== null &&
      this.lastCenter[0] === lon &&
      this.lastCenter[1] === lat &&
      this.zoom === zoom;
    this.lastCenter = [lon, lat];
    this.zoom = zoom;
    if (!this.visible || !this.map || !this.ready || same) return;
    this.marker?.setLngLat([lon, lat]);
    this.map.jumpTo({ center: [lon, lat], zoom });
  }
}
