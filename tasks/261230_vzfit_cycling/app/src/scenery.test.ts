import { describe, expect, it, vi } from 'vitest';
import type { LightSpecification, SkySpecification } from 'maplibre-gl';
import {
  DEFAULT_LIGHT,
  isMapMode,
  loadMapMode,
  MAP_MODE_KEY,
  saveMapMode,
  SCENERY_BUILDING_COLOR,
  SCENERY_LIGHT,
  SCENERY_PAINT,
  SCENERY_SKY,
  SceneryController,
  type ModeStorage,
  type PaintProp,
  type PaintValue,
  type SceneryTarget,
} from './scenery';

function fakeStorage(initial: Record<string, string> = {}): ModeStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

class FakeMap implements SceneryTarget {
  readonly layers: Set<string>;
  readonly paint = new Map<string, PaintValue>();
  readonly missingPaint = new Set<string>();
  readonly throwingPaint = new Set<string>();
  sky: SkySpecification | undefined;
  light: LightSpecification | undefined;
  readonly skyCalls: Array<SkySpecification | undefined> = [];
  readonly lightCalls: LightSpecification[] = [];
  setPaintCalls = 0;

  constructor(layers?: Iterable<string>) {
    this.layers = new Set(layers ?? SCENERY_PAINT.map((o) => o.layer));
    for (const o of SCENERY_PAINT) {
      const key = `${o.layer}\u0000${o.prop}`;
      if (!this.layers.has(o.layer) || this.missingPaint.has(key) || this.throwingPaint.has(key)) continue;
      this.paint.set(key, `orig:${o.layer}:${o.prop}`);
    }
  }

  hasLayer(id: string): boolean {
    return this.layers.has(id);
  }

  getPaint(layer: string, prop: PaintProp): PaintValue | undefined {
    const key = `${layer}\u0000${prop}`;
    if (this.throwingPaint.has(key)) throw new Error(`invalid paint ${layer}.${prop}`);
    if (this.missingPaint.has(key)) return undefined;
    return this.paint.get(key);
  }

  setPaint(layer: string, prop: PaintProp, value: PaintValue): void {
    this.setPaintCalls++;
    this.paint.set(`${layer}\u0000${prop}`, value);
  }

  getSky(): SkySpecification | undefined {
    return this.sky;
  }

  setSky(sky: SkySpecification | undefined): void {
    this.skyCalls.push(sky);
    this.sky = sky;
  }

  getLight(): LightSpecification | undefined {
    return this.light;
  }

  setLight(light: LightSpecification): void {
    this.lightCalls.push(light);
    this.light = { ...(this.light ?? {}), ...light };
  }
}

describe('map mode preference', () => {
  it('defaults to simple when nothing or an unknown value is stored', () => {
    expect(MAP_MODE_KEY).toBe('vzfit.mapMode.v1');
    expect(loadMapMode(null)).toBe('simple');
    expect(loadMapMode(fakeStorage())).toBe('simple');
    expect(loadMapMode(fakeStorage({ [MAP_MODE_KEY]: 'photo' }))).toBe('simple');
    expect(isMapMode('scenery')).toBe(true);
    expect(isMapMode('other')).toBe(false);
  });

  it('persists and restores the scenery mode', () => {
    const storage = fakeStorage();
    saveMapMode('scenery', storage);
    expect(storage.data[MAP_MODE_KEY]).toBe('scenery');
    expect(loadMapMode(storage)).toBe('scenery');
    saveMapMode('simple', storage);
    expect(loadMapMode(storage)).toBe('simple');
  });

  it('ignores storage failures', () => {
    const throwing: ModeStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadMapMode(throwing)).toBe('simple');
    expect(() => saveMapMode('scenery', throwing)).not.toThrow();
  });
});

describe('scenery style overrides', () => {
  it('overrides each layer property at most once and never with undefined', () => {
    const seen = new Set<string>();
    for (const o of SCENERY_PAINT) {
      const key = `${o.layer}\u0000${o.prop}`;
      expect(seen.has(key), `duplicate override: ${o.layer}.${o.prop}`).toBe(false);
      seen.add(key);
      expect(o.value).toBeDefined();
    }
    expect(seen.has('building-3d\u0000fill-extrusion-color')).toBe(true);
    expect(seen.has('background\u0000background-color')).toBe(true);
    expect(seen.has('water\u0000fill-color')).toBe(true);
  });

  it('gives buildings 4 height bands x 3 per-building colors (12 colors)', () => {
    const expr = SCENERY_BUILDING_COLOR as unknown[];
    expect(expr[0]).toBe('case');
    expect(expr.length).toBe(8);
    expect((expr[1] as unknown[])[2]).toBe(7);
    expect((expr[3] as unknown[])[2]).toBe(16);
    expect((expr[5] as unknown[])[2]).toBe(35);
    for (const branch of [expr[2], expr[4], expr[6], expr[7]]) {
      const facade = branch as unknown[];
      expect(facade[0]).toBe('match');
      expect(facade.length).toBe(7);
    }
    const text = JSON.stringify(expr);
    expect(text).toContain('render_height');
    expect(text).toContain('osm_id');
    expect(text.match(/#[0-9a-f]{6}/g)?.length).toBe(12);
  });

  it('provides a sky gradient with horizon fog and a warm sun light', () => {
    expect(SCENERY_SKY['sky-color']).toBeTruthy();
    expect(SCENERY_SKY['horizon-color']).toBeTruthy();
    expect(SCENERY_SKY['fog-color']).toBeTruthy();
    expect(SCENERY_SKY['atmosphere-blend']).toBe(1);
    expect(SCENERY_LIGHT.intensity).toBeGreaterThan(0);
    expect(DEFAULT_LIGHT.intensity).toBe(0.5);
    expect(DEFAULT_LIGHT.color).toBe('#ffffff');
  });
});

describe('SceneryController', () => {
  it('applies scenery paint/sky/light and restores the exact original on simple', () => {
    const map = new FakeMap();
    const originals = new Map(map.paint);
    const controller = new SceneryController(map);

    controller.apply('simple');
    expect(map.setPaintCalls).toBe(0);
    expect(map.skyCalls).toHaveLength(0);
    expect(map.lightCalls).toHaveLength(0);
    expect(controller.appliedMode).toBe('simple');

    controller.apply('scenery');
    for (const o of SCENERY_PAINT) {
      expect(map.paint.get(`${o.layer}\u0000${o.prop}`)).toEqual(o.value);
    }
    expect(map.sky).toEqual(SCENERY_SKY);
    expect(map.light).toEqual(SCENERY_LIGHT);

    controller.apply('simple');
    expect(map.paint).toEqual(originals);
    expect(map.skyCalls.at(-1)).toBeUndefined();
    expect(map.lightCalls.at(-1)).toEqual(DEFAULT_LIGHT);
    expect(map.light).toEqual(DEFAULT_LIGHT);
    expect(controller.appliedMode).toBe('simple');

    // A second round re-snapshots the restored values and works the same way.
    controller.apply('scenery');
    controller.apply('simple');
    expect(map.paint).toEqual(originals);
  });

  it('does not re-apply when the mode does not change', () => {
    const map = new FakeMap();
    const controller = new SceneryController(map);
    controller.apply('scenery');
    const calls = map.setPaintCalls;
    const skyCalls = map.skyCalls.length;
    controller.apply('scenery');
    expect(map.setPaintCalls).toBe(calls);
    expect(map.skyCalls.length).toBe(skyCalls);
  });

  it('skips missing layers and unknown paint props, warning once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const map = new FakeMap(['background', 'water']);
      map.missingPaint.add('water\u0000fill-color');
      map.throwingPaint.add('background\u0000background-color');
      const controller = new SceneryController(map);
      controller.apply('scenery');
      expect(map.paint.get('water\u0000fill-color')).toBe('orig:water:fill-color');
      expect(map.paint.get('background\u0000background-color')).toBe('orig:background:background-color');
      expect(map.sky).toEqual(SCENERY_SKY);
      expect(warn).toHaveBeenCalledTimes(1);
      controller.apply('simple');
      controller.apply('scenery');
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('restores a partial original light/sky after resetting defaults first', () => {
    const map = new FakeMap();
    map.sky = { 'sky-color': '#123456' };
    map.light = { color: '#abcdef' };
    const controller = new SceneryController(map);
    controller.apply('scenery');
    controller.apply('simple');
    expect(map.skyCalls).toEqual([SCENERY_SKY, undefined, { 'sky-color': '#123456' }]);
    expect(map.lightCalls).toEqual([SCENERY_LIGHT, DEFAULT_LIGHT, { color: '#abcdef' }]);
  });
});
