import type { LightSpecification, Map as MlMap, SkySpecification } from 'maplibre-gl';

export type PaintProp = Parameters<MlMap['setPaintProperty']>[1];
export type PaintValue = Parameters<MlMap['setPaintProperty']>[2];

/** Map presentation mode. `simple` is the original Liberty look; `scenery` adds sky/light/natural colors. */
export type MapMode = 'simple' | 'scenery';

export const MAP_MODE_KEY = 'vzfit.mapMode.v1';

export type ModeStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function isMapMode(v: unknown): v is MapMode {
  return v === 'simple' || v === 'scenery';
}

function defaultStorage(): ModeStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadMapMode(storage: ModeStorage | null = defaultStorage()): MapMode {
  if (!storage) return 'simple';
  try {
    const v = storage.getItem(MAP_MODE_KEY);
    return isMapMode(v) ? v : 'simple';
  } catch {
    return 'simple';
  }
}

export function saveMapMode(mode: MapMode, storage: ModeStorage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(MAP_MODE_KEY, mode);
  } catch {
    /* ignore storage errors (private mode / quota) */
  }
}

/** MapLibre's implicit default light (used to restore the untouched Liberty look). */
export const DEFAULT_LIGHT: LightSpecification = {
  anchor: 'viewport',
  color: '#ffffff',
  intensity: 0.5,
  position: [1.15, 210, 30],
};

/** Afternoon sun with a warm tint; mild intensity keeps facades readable. */
export const SCENERY_LIGHT: LightSpecification = {
  anchor: 'viewport',
  color: '#fff1dc',
  intensity: 0.4,
  position: [1.5, 210, 35],
};

export const SCENERY_SKY: SkySpecification = {
  'sky-color': '#5f9fd6',
  'sky-horizon-blend': 0.7,
  'horizon-color': '#e6edf2',
  'horizon-fog-blend': 0.6,
  'fog-color': '#dfe8ee',
  'fog-ground-blend': 0.55,
  'atmosphere-blend': 1,
};

/** Facade color: height band x a stable per-building variant from osm_id. */
const height = ['coalesce', ['get', 'render_height'], 0];
const variant = ['%', ['abs', ['to-number', ['get', 'osm_id'], 0]], 3];
function facade(c0: string, c1: string, c2: unknown): unknown {
  return ['match', variant, 0, c0, 1, c1, c2];
}

export const SCENERY_BUILDING_COLOR = [
  'case',
  ['<', height, 7],
  facade('#e3d3bb', '#d9c2a3', '#cdbfae'),
  ['<', height, 16],
  facade('#c9b49a', '#c2a58a', '#b9b2a8'),
  ['<', height, 35],
  facade('#b9a48e', '#a98f7c', '#a6a4a0'),
  facade('#9fb2c2', '#b7c3cf', '#a9b0b6'),
] as PaintValue;

export interface PaintOverride {
  layer: string;
  prop: PaintProp;
  value: PaintValue;
}

function p(layer: string, prop: PaintProp, value: PaintValue): PaintOverride {
  return { layer, prop, value };
}

function group(
  layers: string[],
  prop: PaintProp,
  value: PaintValue,
  out: PaintOverride[],
): PaintOverride[] {
  for (const layer of layers) out.push(p(layer, prop, value));
  return out;
}

/** Paint values applied only in scenery mode. Original values are snapshotted before applying.
 * Layer ids/properties target the current OpenFreeMap Liberty style; missing entries are skipped
 * (and warned about once) so a future Liberty update degrades gracefully instead of breaking. */
export const SCENERY_PAINT: PaintOverride[] = (() => {
  const out: PaintOverride[] = [
    // Ground and vegetation
    p('background', 'background-color', '#d8d2c6'),
    p('park', 'fill-color', '#9ecb82'),
    p('park', 'fill-opacity', 0.72),
    p('park', 'fill-outline-color', 'rgba(96, 150, 84, 0.9)'),
    p('landuse_residential', 'fill-color', [
      'interpolate',
      ['linear'],
      ['zoom'],
      9,
      'hsla(30, 10%, 82%, 0.8)',
      12,
      'hsla(34, 14%, 78%, 0.55)',
    ]),
    p('landcover_wood', 'fill-color', 'hsl(110, 35%, 58%)'),
    p('landcover_wood', 'fill-opacity', 0.55),
    p('landcover_grass', 'fill-color', 'rgb(154, 196, 128)'),
    p('landcover_grass', 'fill-opacity', 0.38),
    // Water
    p('water', 'fill-color', '#5c93c4'),
    p('waterway_river', 'line-color', '#6b9cc9'),
    p('waterway_other', 'line-color', '#6b9cc9'),
    // Buildings
    p('building', 'fill-color', '#d8c7ae'),
    p('building', 'fill-outline-color', [
      'interpolate',
      ['linear'],
      ['zoom'],
      13,
      'hsla(34, 18%, 66%, 0.35)',
      14,
      'hsl(34, 18%, 66%)',
    ]),
    p('building-3d', 'fill-extrusion-color', SCENERY_BUILDING_COLOR),
  ];
  // Roads: warm asphalt for residential streets, ochre for arterials (surface, bridge and tunnel variants).
  const lineColor = (ids: string[], value: string) => group(ids, 'line-color', value, out);
  lineColor(['road_minor', 'bridge_street', 'tunnel_minor'], '#efe9dd');
  lineColor(['road_minor_casing', 'bridge_street_casing', 'tunnel_street_casing'], '#b3a999');
  lineColor(['road_service_track', 'bridge_service_track', 'tunnel_service_track'], '#e7e0d2');
  lineColor(
    ['road_service_track_casing', 'bridge_service_track_casing', 'tunnel_service_track_casing'],
    '#b9af9e',
  );
  lineColor(['road_path_pedestrian', 'bridge_path_pedestrian', 'tunnel_path_pedestrian'], '#e8dfd0');
  lineColor(['bridge_path_pedestrian_casing'], '#c7bcaa');
  lineColor(
    ['road_secondary_tertiary', 'bridge_secondary_tertiary', 'tunnel_secondary_tertiary'],
    '#edd9ae',
  );
  lineColor(
    [
      'road_secondary_tertiary_casing',
      'bridge_secondary_tertiary_casing',
      'tunnel_secondary_tertiary_casing',
    ],
    '#b59264',
  );
  lineColor(
    [
      'road_trunk_primary',
      'bridge_trunk_primary',
      'tunnel_trunk_primary',
      'road_link',
      'bridge_link',
      'tunnel_link',
    ],
    '#efc58a',
  );
  lineColor(
    [
      'road_trunk_primary_casing',
      'bridge_trunk_primary_casing',
      'tunnel_trunk_primary_casing',
      'road_link_casing',
      'bridge_link_casing',
      'tunnel_link_casing',
      'road_motorway_link_casing',
      'tunnel_motorway_link_casing',
    ],
    '#b08a5c',
  );
  lineColor(
    [
      'road_motorway',
      'bridge_motorway',
      'tunnel_motorway',
      'road_motorway_link',
      'bridge_motorway_link',
      'tunnel_motorway_link',
    ],
    '#e7a05f',
  );
  lineColor(
    ['road_motorway_casing', 'bridge_motorway_casing', 'tunnel_motorway_casing'],
    '#ad7a49',
  );
  return out;
})();

/** Minimal facade of a MapLibre map used by SceneryController (makes the apply/restore logic unit-testable). */
export interface SceneryTarget {
  hasLayer(id: string): boolean;
  getPaint(layer: string, prop: PaintProp): PaintValue | undefined;
  setPaint(layer: string, prop: PaintProp, value: PaintValue): void;
  getSky(): SkySpecification | undefined;
  setSky(sky: SkySpecification | undefined): void;
  getLight(): LightSpecification | undefined;
  setLight(light: LightSpecification): void;
}

/** Applies the scenery overlay on top of the loaded Liberty style and restores the exact original on exit. */
export class SceneryController {
  private applied: MapMode | null = null;
  private readonly savedPaint = new Map<string, { layer: string; prop: PaintProp; value: PaintValue }>();
  private savedSky: SkySpecification | undefined;
  private savedLight: LightSpecification | null = null;
  private warned = false;

  constructor(private readonly target: SceneryTarget) {}

  get appliedMode(): MapMode | null {
    return this.applied;
  }

  apply(mode: MapMode): void {
    if (mode === this.applied) return;
    if (mode === 'scenery') this.applyScenery();
    else if (this.applied === 'scenery') this.restoreSimple();
    this.applied = mode;
  }

  private applyScenery(): void {
    if (this.savedLight === null) {
      this.savedSky = this.target.getSky();
      this.savedLight = this.target.getLight() ?? {};
    }
    const skipped: string[] = [];
    for (const o of SCENERY_PAINT) {
      if (!this.target.hasLayer(o.layer)) {
        skipped.push(o.layer);
        continue;
      }
      const key = `${o.layer}\u0000${o.prop}`;
      let original: PaintValue | undefined;
      if (this.savedPaint.has(key)) {
        original = this.savedPaint.get(key)!.value;
      } else {
        try {
          original = this.target.getPaint(o.layer, o.prop);
        } catch {
          original = undefined;
        }
        if (original === undefined) {
          skipped.push(`${o.layer}.${o.prop}`);
          continue;
        }
        this.savedPaint.set(key, { layer: o.layer, prop: o.prop, value: original });
      }
      try {
        this.target.setPaint(o.layer, o.prop, o.value);
      } catch {
        skipped.push(`${o.layer}.${o.prop}`);
      }
    }
    if (skipped.length > 0 && !this.warned) {
      this.warned = true;
      console.warn('[scenery] 未対応のレイヤ/プロパティをスキップ:', skipped.join(', '));
    }
    this.target.setSky(SCENERY_SKY);
    this.target.setLight(SCENERY_LIGHT);
  }

  private restoreSimple(): void {
    for (const { layer, prop, value } of this.savedPaint.values()) {
      if (this.target.hasLayer(layer)) this.target.setPaint(layer, prop, value);
    }
    this.savedPaint.clear();
    // Reset to defaults first so keys only present in the scenery sky/light do not linger,
    // then re-apply the original values when the base style defined them.
    this.target.setSky(undefined);
    if (this.savedSky) this.target.setSky(this.savedSky);
    this.target.setLight(DEFAULT_LIGHT);
    if (this.savedLight && Object.keys(this.savedLight).length > 0) {
      this.target.setLight(this.savedLight);
    }
    this.savedSky = undefined;
    this.savedLight = null;
  }
}
