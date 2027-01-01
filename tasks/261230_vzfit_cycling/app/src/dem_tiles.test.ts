import { describe, expect, it } from 'vitest';
import {
  DEM_PROFILE_STEP_M,
  DEM_TILE_Z,
  DemTileCache,
  decodeTerrariumRgba,
  demTileUrl,
  demTilesAroundPoint,
  demTilesForRoadTiles,
  densifyRouteWithDem,
  lonLatToDemTile,
  sampleDemTile,
  type DemTile,
} from './dem_tiles';
import { buildRoute } from './route';

function makeTile(
  tile: { z: number; x: number; y: number },
  size: number,
  elevations: number[],
): DemTile {
  return {
    z: tile.z,
    x: tile.x,
    y: tile.y,
    size,
    elevations: Float32Array.from(elevations),
  };
}

describe('DEM tile helpers (AWS Terrarium)', () => {
  it('builds the Terrarium URL with z/x/y substituted', () => {
    expect(demTileUrl({ z: 14, x: 14424, y: 6482 })).toBe(
      'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/14424/6482.png',
    );
  });

  it('maps lon/lat to tiles and rejects invalid coordinates', () => {
    expect(lonLatToDemTile(0, 0, 0)).toEqual({ z: 0, x: 0, y: 0 });
    expect(lonLatToDemTile(139.7671, 35.6812)).toEqual(
      lonLatToDemTile(139.7671, 35.6812, DEM_TILE_Z),
    );
    expect(lonLatToDemTile(181, 35)).toBeNull();
    expect(lonLatToDemTile(139, 86)).toBeNull();
    expect(lonLatToDemTile(139, 35, 30)).toBeNull();
    expect(lonLatToDemTile(Number.NaN, 35)).toBeNull();
  });

  it('returns a 3x3 neighbourhood and wraps across the antimeridian', () => {
    const center = lonLatToDemTile(179.99, 0, 4)!;
    const tiles = demTilesAroundPoint(179.99, 0, 1, 4);
    expect(tiles).toHaveLength(9);
    const xs = new Set(tiles.map((t) => t.x));
    expect(xs.has(center.x)).toBe(true);
    expect(xs.has((center.x + 1) % 16)).toBe(true);
    expect(new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)).size).toBe(9);
    expect(demTilesAroundPoint(139.76, 0, 99, 4)).toHaveLength(25);
  });

  it('converts road tile refs to covering DEM zoom-14 tiles', () => {
    const parent = { z: 13, x: 7200, y: 3230 };
    const children = demTilesForRoadTiles([parent]);
    expect(children).toHaveLength(4);
    expect(new Set(children.map((t) => t.z))).toEqual(new Set([14]));
    expect(children.map((t) => `${t.x}/${t.y}`)).toEqual([
      '14400/6460',
      '14401/6460',
      '14400/6461',
      '14401/6461',
    ]);
    const finer = demTilesForRoadTiles([{ z: 15, x: 28801, y: 12922 }]);
    expect(finer).toEqual([{ z: 14, x: 14400, y: 6461 }]);
    const same = demTilesForRoadTiles([
      { z: 14, x: 3, y: 4 },
      { z: 14, x: 3, y: 4 },
    ]);
    expect(same).toEqual([{ z: 14, x: 3, y: 4 }]);
  });

  it('decodes Terrarium RGBA values into meters', () => {
    const rgba = new Uint8ClampedArray([
      128, 100, 0, 255, // 100 m
      127, 251, 0, 255, // -5 m
      128, 1, 128, 255, // 1.5 m
      0, 0, 0, 255, // -32768 m (no data / minimum)
    ]);
    const out = decodeTerrariumRgba(rgba, 2);
    expect(out[0]).toBeCloseTo(100, 5);
    expect(out[1]).toBeCloseTo(-5, 5);
    expect(out[2]).toBeCloseTo(1.5, 4);
    expect(out[3]).toBe(-32768);
  });

  it('samples a tile with bilinear interpolation and rejects points outside it', () => {
    const tile = makeTile({ z: 0, x: 0, y: 0 }, 2, [0, 10, 20, 30]);
    // (lon=-45, lat=0) sits at u=0.25, v=0.5 in the 2x2 tile.
    expect(sampleDemTile(tile, -45, 0)).toBeCloseTo(12.5, 5);
    // (lon=90, lat=0) clamps to the right column at v=0.5.
    expect(sampleDemTile(tile, 90, 0)).toBeCloseTo(20, 5);
    // z1 x0 covers only the western hemisphere, so a point at lon=90 is outside it.
    const westHalf = makeTile({ z: 1, x: 0, y: 0 }, 2, [0, 10, 20, 30]);
    expect(sampleDemTile(westHalf, 90, 0)).toBeNull();
    expect(sampleDemTile(makeTile({ z: 0, x: 0, y: 0 }, 0, []), 0, 0)).toBeNull();
  });

  it('densifies a route with DEM samples between road vertices while keeping distances', () => {
    const route = buildRoute(
      [
        { lon: 139.7, lat: 35.0, ele: 0 },
        { lon: 139.7, lat: 35.002, ele: 10 },
      ],
      'free',
      'フリー走行',
    );
    route.openEnded = true;
    route.elevationFetched = true;
    // A hill peaking between the two vertices, as the 3D terrain would display.
    const elevationAt = (_lon: number, lat: number): number =>
      40 * Math.sin(((lat - 35.0) / 0.002) * Math.PI);
    const dense = densifyRouteWithDem(route, elevationAt, 10);
    expect(dense.points.length).toBeGreaterThan(route.points.length);
    expect(dense.points.length).toBeGreaterThanOrEqual(
      Math.ceil(route.total / DEM_PROFILE_STEP_M),
    );
    expect(dense.total).toBeCloseTo(route.total, 6);
    expect(dense.cum[dense.cum.length - 1]).toBeCloseTo(route.total, 6);
    expect(dense.cum[0]).toBe(route.cum[0]);
    expect(dense.points[0]).toEqual(route.points[0]);
    expect(dense.points[dense.points.length - 1]).toEqual(route.points[route.points.length - 1]);
    expect(dense.points.some((p) => p.ele > 10)).toBe(true);
    expect(dense.openEnded).toBe(true);
    expect(dense.elevationFetched).toBe(true);
    expect(dense.ascent).toBeGreaterThan(0);
    // Strictly increasing cumulative distances even on long segments.
    for (let i = 1; i < dense.cum.length; i++) {
      expect(dense.cum[i]).toBeGreaterThanOrEqual(dense.cum[i - 1]);
    }
  });

  it('interpolates elevation when a DEM sample is missing and skips short/invalid routes', () => {
    const route = buildRoute(
      [
        { lon: 139.7, lat: 35.0, ele: 10 },
        { lon: 139.7, lat: 35.001, ele: 20 },
      ],
      'free',
      'フリー走行',
    );
    const dense = densifyRouteWithDem(route, () => null, 5);
    expect(dense.points.length).toBeGreaterThan(2);
    expect(Math.min(...dense.points.map((p) => p.ele))).toBeGreaterThanOrEqual(10);
    expect(Math.max(...dense.points.map((p) => p.ele))).toBeLessThanOrEqual(20);
    expect(densifyRouteWithDem(route, () => 99, 0).points.length).toBeGreaterThan(2);
    const broken = { ...route, points: [route.points[0]], cum: [0], total: 0 };
    expect(densifyRouteWithDem(broken, () => 99)).toBe(broken);
  });

  it('caches decoded tiles, dedupes in-flight loads, and backs off failures', async () => {
    const lon = 139.7671;
    const lat = 35.6812;
    const ref = lonLatToDemTile(lon, lat)!;
    let calls = 0;
    let fail = false;
    let now = 0;
    const cache = new DemTileCache(
      async (tile) => {
        calls++;
        if (fail) return null;
        return makeTile(tile, 1, [42]);
      },
      8,
      15000,
      () => now,
    );
    expect(cache.elevationAt(lon, lat)).toBeNull();
    await Promise.all([cache.ensureTiles([ref]), cache.ensureTiles([ref])]);
    expect(calls).toBe(1);
    expect(cache.elevationAt(lon, lat)).toBe(42);

    cache.clear();
    fail = true;
    await cache.ensureTiles([ref]);
    expect(calls).toBe(2);
    await cache.ensureTiles([ref]);
    expect(calls).toBe(2); // failure backoff suppresses immediate retries
    now += 15001;
    fail = false;
    await cache.ensureTiles([ref]);
    expect(calls).toBe(3);
    expect(cache.elevationAt(lon, lat)).toBe(42);
  });

  it('reports false when the loader fails instead of treating completion as ready', async () => {
    const lon = 139.7671;
    const lat = 35.6812;
    const ref = lonLatToDemTile(lon, lat)!;
    const cache = new DemTileCache(async () => null);
    expect(await cache.ensureTilesWithin([ref], 50)).toBe(false);
    expect(cache.elevationAt(lon, lat)).toBeNull();
  });

  it('bounds the wait without cancelling background loading', async () => {
    const lon = 139.7671;
    const lat = 35.6812;
    const ref = lonLatToDemTile(lon, lat)!;
    let release: ((tile: DemTile | null) => void) | null = null;
    const cache = new DemTileCache(
      (tile) =>
        new Promise<DemTile | null>((resolve) => {
          release = () => resolve(makeTile(tile, 1, [77]));
        }),
    );
    const timedOut = await cache.ensureTilesWithin([ref], 15);
    expect(timedOut).toBe(false);
    expect(cache.elevationAt(lon, lat)).toBeNull();
    // A second bounded wait must still wait for the in-flight tile instead of reporting ready.
    expect(await cache.ensureTilesWithin([ref], 10)).toBe(false);
    release!(null);
    await cache.ensureTiles([ref]);
    expect(cache.elevationAt(lon, lat)).toBe(77);
    expect(await cache.ensureTilesWithin([ref], 0)).toBe(true);
    expect(await cache.ensureTilesWithin([], 10)).toBe(true);
  });
});
