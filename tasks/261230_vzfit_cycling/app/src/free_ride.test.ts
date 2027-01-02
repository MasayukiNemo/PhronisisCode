import { describe, expect, it, vi } from 'vitest';
import { FREE_RIDE } from './config';
import {
  FreeRider,
  MainRoadGraph,
  createPadControlMemory,
  freeHintText,
  readFreePad,
  resolveFreeCadence,
  type RoadFeatureLike,
} from './free_ride';
import { bearingDeg, haversine } from './route';
import {
  decodeRoadTile,
  fetchRoadTile,
  isVectorTileContentType,
  roadTileUrl,
  RoadTileHttpError,
} from './road_tiles';

const LAT0 = 35.12;
const LON0 = 136.94;
const M_PER_LAT = 111320;
const M_PER_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);

function xy(east: number, north: number): [number, number] {
  return [LON0 + east / M_PER_LON, LAT0 + north / M_PER_LAT];
}

let seq = 1;
function line(
  coords: [number, number][],
  props: Record<string, unknown> = {},
  extra: Partial<RoadFeatureLike> = {},
): RoadFeatureLike {
  return {
    id: extra.id ?? seq++,
    geometry: { type: 'LineString', coordinates: coords },
    properties: { class: 'primary', ...props },
    ...(extra.tile ? { tile: extra.tile } : {}),
  };
}

function tileFor(lon: number, lat: number, z = 14): { z: number; x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return { z, x, y };
}

function largeGridFeatures(): RoadFeatureLike[] {
  return [
    line(
      [xy(-400, 0), xy(-200, 0), xy(0, 0), xy(200, 0), xy(400, 0), xy(600, 0), xy(800, 0)],
      { class: 'primary' },
    ),
    line([xy(-200, -300), xy(-200, 0), xy(-200, 300)], { class: 'secondary' }),
    line([xy(200, -300), xy(200, 0), xy(200, 300)], { class: 'tertiary' }),
    line([xy(400, -300), xy(400, 0), xy(400, 300)], { class: 'secondary' }),
  ];
}

function fakePad(options: {
  axis?: number;
  axisY?: number;
  pressed?: number[];
  mapping?: string;
  buttonCount?: number;
}): Gamepad {
  const pressedSet = new Set(options.pressed ?? []);
  const buttonCount = options.buttonCount ?? 16;
  const buttons = Array.from({ length: buttonCount }, (_, i) => ({
    pressed: pressedSet.has(i),
    touched: pressedSet.has(i),
    value: pressedSet.has(i) ? 1 : 0,
  }));
  return {
    id: 'fake',
    mapping: options.mapping ?? 'standard',
    axes: [options.axis ?? 0, options.axisY ?? 0],
    buttons,
  } as unknown as Gamepad;
}

describe('road tile prefetch helpers', () => {
  it('substitutes z/x/y into the tile template', () => {
    expect(
      roadTileUrl('https://tiles.example/planet/{z}/{x}/{y}.pbf', 14, 14424, 6482),
    ).toBe('https://tiles.example/planet/14/14424/6482.pbf');
  });

  it('returns no features for empty or malformed tile data', () => {
    expect(decodeRoadTile(new Uint8Array(), 14, 1, 1)).toEqual([]);
    expect(decodeRoadTile(new Uint8Array([0xff, 0xff, 0xff]), 14, 1, 1)).toEqual([]);
  });

  it('rejects HTTP errors and malformed bodies so failed tiles are not cached forever', async () => {
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({ ok: false, status: 503 }) as Response),
      );
      await expect(
        fetchRoadTile('https://tiles.example/{z}/{x}/{y}.pbf', 14, 1, 1),
      ).rejects.toThrow('503');
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          status: 200,
          arrayBuffer: async () => new Uint8Array([0xff, 0xff]).buffer,
        }) as unknown as Response),
      );
      await expect(
        fetchRoadTile('https://tiles.example/{z}/{x}/{y}.pbf', 14, 1, 1),
      ).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('detects vector-tile vs captive-portal content types', () => {
    expect(isVectorTileContentType('application/vnd.mapbox-vector-tile')).toBe(true);
    expect(isVectorTileContentType('application/x-protobuf; charset=binary')).toBe(true);
    expect(isVectorTileContentType(null)).toBe(true);
    expect(isVectorTileContentType('text/html; charset=utf-8')).toBe(false);
    expect(isVectorTileContentType('application/json')).toBe(false);
  });

  it('rejects HTML/empty HTTP 200 responses and preserves Retry-After on 429', async () => {
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          status: 200,
          headers: { get: () => 'text/html' },
          arrayBuffer: async () => new Uint8Array([60, 104, 116, 109, 108, 62]).buffer,
        }) as unknown as Response),
      );
      await expect(
        fetchRoadTile('https://tiles.example/{z}/{x}/{y}.pbf', 14, 1, 1),
      ).rejects.toThrow('content-type');

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          status: 200,
          headers: { get: () => 'application/vnd.mapbox-vector-tile' },
          arrayBuffer: async () => new ArrayBuffer(0),
        }) as unknown as Response),
      );
      await expect(
        fetchRoadTile('https://tiles.example/{z}/{x}/{y}.pbf', 14, 1, 1),
      ).rejects.toThrow('empty body');

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 429,
          headers: { get: (name: string) => (name === 'retry-after' ? '7' : null) },
        }) as unknown as Response),
      );
      await expect(
        fetchRoadTile('https://tiles.example/{z}/{x}/{y}.pbf', 14, 1, 1),
      ).rejects.toMatchObject({ status: 429, retryAfterMs: 7000 } as Partial<RoadTileHttpError>);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('MainRoadGraph filtering and construction', () => {
  it('keeps only major-road line classes and filters access/bicycle/ramp/polygons', () => {
    const g = new MainRoadGraph();
    const accepted = [
      line([xy(0, 0), xy(100, 0)], { class: 'primary' }),
      line([xy(0, 100), xy(100, 100)], { class: 'trunk' }),
      line([xy(0, 200), xy(100, 200)], { class: 'secondary', access: 'yes', bicycle: 'designated' }),
      line([xy(0, 300), xy(100, 300)], { class: 'tertiary', access: 'yes', ramp: '0' }),
    ];
    const rejected = [
      line([xy(0, 400), xy(100, 400)], { class: 'minor' }),
      line([xy(0, 500), xy(100, 500)], { class: 'service' }),
      line([xy(0, 600), xy(100, 600)], { class: 'track' }),
      line([xy(0, 700), xy(100, 700)], { class: 'path' }),
      line([xy(0, 800), xy(100, 800)], { class: 'motorway' }),
      line([xy(0, 900), xy(100, 900)], { class: 'primary', ramp: 1 }),
      line([xy(0, 1000), xy(100, 1000)], { class: 'primary', access: 'no' }),
      line([xy(0, 1100), xy(100, 1100)], { class: 'primary', bicycle: 'no' }),
      line([xy(0, 1200), xy(100, 1200)], { class: 'trunk', bicycle: false }),
      line([xy(0, 1300), xy(100, 1300)], { class: 'primary', access: false }),
      {
        id: 999,
        geometry: {
          type: 'Polygon',
          coordinates: [
            [xy(0, 1400), xy(100, 1400), xy(100, 1500), xy(0, 1400)],
          ],
        },
        properties: { class: 'primary' },
      } as unknown as RoadFeatureLike,
    ];
    const added = g.addFeatures([...accepted, ...rejected]);
    expect(added).toBe(8); // 4 accepted lines x 2 directions
    expect(g.edgeCount).toBe(8);
    expect(g.stats().nodes).toBeGreaterThanOrEqual(8);
    const classes = new Set(g.nodes.flatMap((n) => n.edges.map((e) => e.roadClass)));
    expect(classes).toEqual(new Set(['primary', 'trunk', 'secondary', 'tertiary']));
  });

  it('dedupes duplicate tile features and handles one-way fallback edges', () => {
    const g = new MainRoadGraph();
    const coords = [xy(0, 0), xy(120, 0)];
    const f1 = line(coords, { class: 'primary', oneway: 1 }, { id: 42, tile: { z: 14, x: 1, y: 1 } });
    const f2 = line(coords, { class: 'primary', oneway: 1 }, { id: 42, tile: { z: 14, x: 2, y: 1 } });
    g.addFeatures([f1, f2]);
    expect(g.edgeCount).toBe(2);
    const west = g.nearestNode(xy(0, 0)[0], xy(0, 0)[1])!;
    const east = g.nearestNode(xy(120, 0)[0], xy(120, 0)[1])!;
    expect(g.chooseForward(west, null, null, 'auto')?.to).toBe(east);
    expect(g.chooseForward(east, west, 90, 'auto')).toBeNull();
    const back = g.uturnEdge(east, west);
    expect(back?.to).toBe(west);
    expect(back?.restricted).toBe(true);
  });

  it('does not connect grade-separated crossings mid-way, but joins shared endpoints', () => {
    const g = new MainRoadGraph();
    g.addFeatures([
      line([xy(-100, 0), xy(0, 0), xy(100, 0)], { class: 'primary', layer: 0 }),
      line([xy(0, -100), xy(0, 0), xy(0, 100)], {
        class: 'primary',
        brunnel: 'bridge',
        layer: 1,
      }),
    ]);
    expect(g.stats().nodes).toBe(6);
    expect(g.edgeCount).toBe(8);
    const atCenter = g.nodes.filter((n) => Math.abs(n.lon - LON0) < 1e-6 && Math.abs(n.lat - LAT0) < 1e-6);
    expect(atCenter.length).toBe(2);

    const g2 = new MainRoadGraph();
    g2.addFeatures([
      line([xy(-100, 0), xy(0, 0)], { class: 'primary', layer: 0 }),
      line([xy(0, 0), xy(100, 0)], { class: 'primary', brunnel: 'bridge', layer: 1 }),
    ]);
    expect(g2.stats().nodes).toBe(3);
    expect(g2.edgeCount).toBe(4);

    // Tile geometry can offset a bridge endpoint ~2m from the approach road endpoint;
    // shared endpoints within the normal snap tolerance must still connect.
    const g3 = new MainRoadGraph();
    g3.addFeatures([
      line([xy(-100, 0), xy(2, 0)], { class: 'tertiary', layer: 0 }),
      line([xy(0, 0), xy(100, 0)], { class: 'tertiary', brunnel: 'bridge', layer: 1 }),
    ]);
    expect(g3.stats().nodes).toBe(3);
    expect(g3.edgeCount).toBe(4);
    const bridgeApproach = g3.nearestNode(xy(0, 0)[0], xy(0, 0)[1])!;
    expect(g3.node(bridgeApproach).edges.length).toBeGreaterThanOrEqual(2);
  });

  it('picks main-road straight as auto and exposes left/right branch options', () => {
    const g = new MainRoadGraph();
    g.addFeatures([
      line([xy(-100, 0), xy(0, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(100, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(0, 100)], { class: 'tertiary' }),
      line([xy(0, 0), xy(0, -100)], { class: 'secondary' }),
    ]);
    const center = g.nearestNode(xy(0, 0)[0], xy(0, 0)[1])!;
    const west = g.nearestNode(xy(-100, 0)[0], xy(-100, 0)[1])!;
    const east = g.nearestNode(xy(100, 0)[0], xy(100, 0)[1])!;
    const north = g.nearestNode(xy(0, 100)[0], xy(0, 100)[1])!;
    const south = g.nearestNode(xy(0, -100)[0], xy(0, -100)[1])!;
    const incoming = bearingDeg(xy(-100, 0)[0], xy(-100, 0)[1], xy(0, 0)[0], xy(0, 0)[1]);
    const opts = g.branchOptions(center, west, incoming)!;
    expect(opts.candidates.length).toBe(3);
    expect(opts.auto.direction).toBe('straight');
    expect(opts.auto.edge.to).toBe(east);
    expect(opts.straight?.edge.to).toBe(east);
    expect(g.chooseForward(center, west, incoming, 'straight')?.to).toBe(east);
    expect(opts.left?.edge.to).toBe(north);
    expect(opts.right?.edge.to).toBe(south);
    expect(g.chooseForward(center, west, incoming, 'left')?.to).toBe(north);
    expect(g.chooseForward(center, west, incoming, 'right')?.to).toBe(south);
    expect(g.chooseForward(center, west, incoming, 'auto')?.to).toBe(east);
  });

  it('connects roads that cross in their interiors (simplified tile geometry without shared vertices)', () => {
    const g = new MainRoadGraph();
    g.addFeatures([
      line([xy(-100, 0), xy(100, 0)], { class: 'primary' }),
      line([xy(0, -100), xy(0, 100)], { class: 'secondary' }),
    ]);
    const center = g.nearestNode(xy(0, 0)[0], xy(0, 0)[1]);
    expect(center).not.toBeNull();
    const west = g.nearestNode(xy(-100, 0)[0], xy(-100, 0)[1])!;
    const north = g.nearestNode(xy(0, 100)[0], xy(0, 100)[1])!;
    const south = g.nearestNode(xy(0, -100)[0], xy(0, -100)[1])!;
    const incoming = bearingDeg(xy(-100, 0)[0], xy(-100, 0)[1], xy(0, 0)[0], xy(0, 0)[1]);
    const opts = g.branchOptions(center!, west, incoming);
    expect(opts).not.toBeNull();
    expect(opts!.left?.edge.to).toBe(north);
    expect(opts!.right?.edge.to).toBe(south);
    expect(opts!.auto.edge.to).toBe(g.nearestNode(xy(100, 0)[0], xy(100, 0)[1]));
  });

  it('splits a road when another road ends on its interior (T-junction)', () => {
    const g = new MainRoadGraph();
    g.addFeatures([
      line([xy(-100, 0), xy(100, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(0, 100)], { class: 'tertiary' }),
    ]);
    const center = g.nearestNode(xy(0, 0)[0], xy(0, 0)[1]);
    expect(center).not.toBeNull();
    const north = g.nearestNode(xy(0, 100)[0], xy(0, 100)[1])!;
    const incomingFromNorth = bearingDeg(
      xy(0, 100)[0],
      xy(0, 100)[1],
      xy(0, 0)[0],
      xy(0, 0)[1],
    );
    const opts = g.branchOptions(center!, north, incomingFromNorth)!;
    expect(opts.left).toBeDefined();
    expect(opts.right).toBeDefined();
    expect(g.chooseForward(center!, north, incomingFromNorth, 'left')).not.toBeNull();
  });

  it('keeps interior crossings at different layers/brunnels grade-separated', () => {
    const g = new MainRoadGraph();
    g.addFeatures([
      line([xy(-100, 0), xy(100, 0)], { class: 'primary', layer: 0 }),
      line([xy(0, -100), xy(0, 100)], { class: 'primary', layer: 1, brunnel: 'bridge' }),
    ]);
    const center = xy(0, 0);
    expect(
      g.nodes.filter((n) => haversine(center[0], center[1], n.lon, n.lat) < 3),
    ).toHaveLength(0);
    expect(g.edgeCount).toBe(4);
  });
});

describe('FreeRider route planning and branch replanning', () => {
  it('attaches DEM elevation to route points and keeps it through extension and replanning', () => {
    // A gentle hill rising to the east: about 1 m per 10 m east.
    const elevationAt = (lon: number, _lat: number): number => (lon - LON0) * 9000;
    const rider = new FreeRider({ lon: LON0, lat: LAT0 }, FREE_RIDE.startSnapM, elevationAt);
    rider.addRoadFeatures(largeGridFeatures());
    expect(rider.start()).toBe(true);
    const route = rider.route!;
    expect(route.elevationFetched).toBe(true);
    expect(route.points.some((p) => Math.abs(p.ele) > 0.01)).toBe(true);
    const north = route.points.reduce((m, p) => Math.max(m, p.ele), -Infinity);
    expect(north).toBeGreaterThan(0);

    // Turning replans the unridden tail; new points still carry DEM elevation.
    const info = rider.nextBranch(0);
    expect(info).not.toBeNull();
    expect(rider.chooseBranch(0, info!.left ? 'left' : 'right').ok).toBe(true);
    expect(route.points.some((p) => Math.abs(p.ele) > 0.01)).toBe(true);

    // Extension appends points using graph node elevations.
    rider.extendIfNeeded(0, FREE_RIDE.planAheadM + 500);
    expect(route.points.some((p) => Math.abs(p.ele) > 0.01)).toBe(true);
    expect(route.elevationFetched).toBe(true);
  });

  it('uses the previous elevation instead of a 0 m cliff when a DEM sample is missing', () => {
    const middleLon = xy(0, 0)[0];
    const elevationAt = (lon: number, _lat: number): number | null => {
      // The middle vertex has no DEM yet; the endpoints are known at 10 m.
      if (Math.abs(lon - middleLon) < 1e-6) return null;
      return 10;
    };
    const rider = new FreeRider({ lon: xy(-200, 0)[0], lat: LAT0 }, undefined, elevationAt);
    rider.addRoadFeatures([line([xy(-200, 0), xy(0, 0), xy(200, 0)], { class: 'primary' })]);
    expect(rider.start()).toBe(true);
    const ele = rider.route!.points.map((p) => p.ele);
    expect(ele).toContain(10);
    expect(Math.min(...ele)).toBeGreaterThan(5);
    const unknown = rider.graph.nodes.find((n) => Math.abs(n.lon - middleLon) < 1e-6);
    expect(unknown?.eleKnown).toBe(false);
  });

  it('detects turns crossed between two route positions', () => {
    // An L-shaped road: south along the vertical leg, then east at the corner.
    const rider = new FreeRider({ lon: xy(0, 200)[0], lat: xy(0, 200)[1] });
    rider.addRoadFeatures([
      line([xy(0, 200), xy(0, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(200, 0)], { class: 'primary' }),
    ]);
    expect(rider.start()).toBe(true);
    const first = rider.plannedEdges[0];
    const cornerS = first.endS;
    expect(rider.plannedEdges.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(cornerS - 200)).toBeLessThan(5);
    expect(rider.crossedTurnBetween(0, cornerS - 1, 35)).toBe(false);
    expect(rider.crossedTurnBetween(0, cornerS + 0.5, 35)).toBe(true);
    expect(rider.crossedTurnBetween(cornerS + 0.5, cornerS + 10, 35)).toBe(false);
    expect(rider.crossedTurnBetween(0, cornerS + 0.5, 100)).toBe(false);
  });

  it('keeps zero elevation when no DEM resolver is supplied', () => {
    const rider = new FreeRider({ lon: LON0, lat: LAT0 });
    rider.addRoadFeatures(largeGridFeatures());
    expect(rider.start()).toBe(true);
    expect(rider.route!.points.every((p) => p.ele === 0)).toBe(true);
    expect(rider.route!.elevationFetched).toBe(false);
  });

  it('switches back to straight after a left/right choice and rejects straight without one', () => {
    const rider = new FreeRider({ lon: xy(-200, 0)[0], lat: xy(-200, 0)[1] });
    rider.addRoadFeatures([
      line([xy(-200, 0), xy(0, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(200, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(0, -200)], { class: 'secondary' }),
    ]);
    expect(rider.start()).toBe(true);
    const info = rider.nextBranch(0)!;
    expect(info.straight).toBeDefined();
    expect(info.right).toBeDefined();

    const right = rider.chooseBranch(0, 'right');
    expect(right.ok).toBe(true);
    expect(right.changed).toBe(true);
    expect(rider.route!.points.some((p) => Math.abs(p.lon - xy(0, -200)[0]) < 1e-7 && Math.abs(p.lat - xy(0, -200)[1]) < 1e-7)).toBe(true);

    const straight = rider.chooseBranch(0, 'straight');
    expect(straight.ok).toBe(true);
    expect(straight.changed).toBe(true);
    const route = rider.route!;
    expect(route.points.some((p) => Math.abs(p.lon - xy(200, 0)[0]) < 1e-7 && Math.abs(p.lat - xy(200, 0)[1]) < 1e-7)).toBe(true);
    expect(route.points.some((p) => Math.abs(p.lon - xy(0, -200)[0]) < 1e-7 && Math.abs(p.lat - xy(0, -200)[1]) < 1e-7)).toBe(false);
    expect(rider.nextBranch(0)?.preference).toBe('straight');
    expect(rider.chooseBranch(0, 'straight').changed).toBe(false);

    // A fork with left/right but no straight continuation rejects the straight choice cleanly.
    const tRider = new FreeRider({ lon: xy(-200, 0)[0], lat: xy(-200, 0)[1] });
    tRider.addRoadFeatures([
      line([xy(-200, 0), xy(0, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(0, 200)], { class: 'primary' }),
      line([xy(0, 0), xy(0, -200)], { class: 'secondary' }),
    ]);
    expect(tRider.start()).toBe(true);
    expect(tRider.chooseBranch(0, 'straight')).toMatchObject({ ok: false, reason: 'no-route' });
  });

  it('starts an open-ended route on major roads and plans ahead', () => {
    const rider = new FreeRider({ lon: LON0, lat: LAT0 });
    rider.addRoadFeatures(largeGridFeatures());
    expect(rider.start()).toBe(true);
    const route = rider.route!;
    expect(route.source).toBe('free');
    expect(route.openEnded).toBe(true);
    expect(route.total).toBeGreaterThan(300);
    expect(rider.plannedEdges.length).toBeGreaterThan(0);
  });

  it('locks a branch when close, replans the unridden tail on left, and preserves the prefix', () => {
    const rider = new FreeRider({ lon: LON0, lat: LAT0 });
    rider.addRoadFeatures(largeGridFeatures());
    expect(rider.start()).toBe(true);
    const route = rider.route!;
    const info = rider.nextBranch(0);
    expect(info).not.toBeNull();
    expect(info!.left).toBeDefined();
    expect(info!.candidates.length).toBeGreaterThanOrEqual(2);
    const branchIndex = route.cum.findIndex((c) => Math.abs(c - info!.s) < 0.05);

    const locked = rider.chooseBranch(info!.s - 5, 'right');
    expect(locked.ok).toBe(false);
    expect(locked.reason).toBe('locked');

    const prefix = route.points.slice(0, branchIndex + 1).map((p) => ({ ...p }));
    const leftDest = rider.graph.node(info!.left!.edge.to);
    const result = rider.chooseBranch(0, 'left');
    expect(result.ok).toBe(true);
    expect(result.changed).toBe(true);
    expect(route.points.slice(0, branchIndex + 1)).toEqual(prefix);
    expect(
      route.points
        .slice(branchIndex + 1)
        .some((p) => Math.abs(p.lon - leftDest.lon) < 1e-7 && Math.abs(p.lat - leftDest.lat) < 1e-7),
    ).toBe(true);
    expect(rider.nextBranch(0)?.preference).toBe('left');
    // Choosing the same preference again is a no-op.
    expect(rider.chooseBranch(0, 'left').changed).toBe(false);
    // Returning to auto restores an auto-planned tail.
    expect(rider.chooseBranch(0, 'auto').ok).toBe(true);
    expect(rider.nextBranch(0)?.preference).toBe('auto');
  });

  it('waits at a tile frontier (never auto-turns) and resumes when the missing tile arrives', () => {
    const lat = 1;
    const a: [number, number] = [0.0002, lat];
    const b: [number, number] = [0.0001, lat];
    const c: [number, number] = [-0.0001, lat];
    const tileA = tileFor(a[0], a[1]);
    const feature1 = line([a, b], { class: 'primary' }, { tile: tileA });
    const rider = new FreeRider({ lon: a[0], lat: a[1] });
    rider.addRoadFeatures([feature1]);
    expect(rider.start()).toBe(true);
    const before = rider.route!.total;
    const wait = rider.extendIfNeeded(0, 500);
    expect(wait.extended).toBe(false);
    expect(wait.status).toBe('waiting-tiles');
    const stillWaiting = rider.extendIfNeeded(0, 500);
    expect(stillWaiting.extended).toBe(false);
    expect(stillWaiting.status).toBe('waiting-tiles');

    const tileC = tileFor(c[0], c[1]);
    expect(tileC.x).not.toBe(tileA.x);
    rider.addRoadFeatures([line([b, c], { class: 'primary' }, { tile: tileC })]);
    const resumed = rider.extendIfNeeded(0, before + 5);
    expect(resumed.extended).toBe(true);
    expect(resumed.usedUturn).toBe(false);
    expect(resumed.status).toBe('ok');
    expect(rider.route!.total).toBeGreaterThan(before);
  });

  it('caps repeated back-and-forth U-turns on a multi-edge dead end', () => {
    const rider = new FreeRider({ lon: xy(0, 0)[0], lat: xy(0, 0)[1] });
    rider.addRoadFeatures([line([xy(0, 0), xy(100, 0), xy(200, 0)], { class: 'primary' })]);
    expect(rider.start()).toBe(true);
    const first = rider.extendIfNeeded(0, 5000);
    expect(first.extended).toBe(true);
    expect(first.usedUturn).toBe(true);
    expect(first.status).toBe('uturn-limit');
    expect(first.edgesAdded).toBeLessThan(20);
    const totalAfterCap = rider.route!.total;
    const again = rider.extendIfNeeded(0, 5000);
    expect(again.extended).toBe(false);
    expect(again.status).toBe('uturn-limit');
    expect(rider.route!.total).toBeCloseTo(totalAfterCap, 6);
  });

  it('runs a 10-minute synthetic loop without starving or excessive branch prompts', () => {
    const features: RoadFeatureLike[] = [
      line([xy(0, 0), xy(100, 0), xy(200, 0), xy(300, 0), xy(400, 0), xy(500, 0), xy(600, 0)]),
      line([xy(600, 0), xy(600, 100), xy(600, 200), xy(600, 300), xy(600, 400), xy(600, 500), xy(600, 600)]),
      line([xy(600, 600), xy(500, 600), xy(400, 600), xy(300, 600), xy(200, 600), xy(100, 600), xy(0, 600)]),
      line([xy(0, 600), xy(0, 500), xy(0, 400), xy(0, 300), xy(0, 200), xy(0, 100), xy(0, 0)]),
    ];
    const rider = new FreeRider({ lon: xy(50, 0)[0], lat: xy(50, 0)[1] });
    rider.addRoadFeatures(features);
    expect(rider.start()).toBe(true);
    const route = rider.route!;
    const speedMps = (FREE_RIDE.autoCadenceRpm / 60) * 5.6;
    let s = 0;
    let starved = 0;
    let branchPrompts = 0;
    let uturns = 0;
    for (let step = 0; step < 1200; step++) {
      s += (speedMps * 0.5);
      if (route.total - s < FREE_RIDE.extendBelowM) {
        const res = rider.extendIfNeeded(s, FREE_RIDE.planAheadM);
        if (res.usedUturn) uturns++;
        if (!res.extended && res.status !== 'ok') starved++;
      }
      if (route.total - s < 0) starved++;
      if (rider.nextBranch(s)) branchPrompts++;
    }
    expect(s).toBeGreaterThan(3500);
    expect(starved).toBe(0);
    expect(uturns).toBe(0);
    expect(branchPrompts).toBe(0);
    expect(route.total).toBeGreaterThan(s);
    expect(route.points.length).toBeGreaterThan(20);
  });

  it('treats a fetched but road-empty tile as loaded so the rider turns back instead of waiting forever', () => {
    const lat = 1;
    const a: [number, number] = [0.0002, lat];
    const b: [number, number] = [0.0001, lat];
    const c: [number, number] = [-0.0001, lat];
    const tileA = tileFor(a[0], a[1]);
    const tileC = tileFor(c[0], c[1]);
    expect(tileC.x).not.toBe(tileA.x);
    const rider = new FreeRider({ lon: a[0], lat: a[1] });
    rider.addRoadFeatures([line([a, b], { class: 'primary' }, { tile: tileA })]);
    expect(rider.start()).toBe(true);
    const waiting = rider.extendIfNeeded(0, 500);
    expect(waiting.status).toBe('waiting-tiles');
    // The neighboring tile was fetched successfully but has zero major roads.
    rider.addRoadFeatures([], [tileC]);
    expect(rider.graph.hasTile(tileC.z, tileC.x, tileC.y)).toBe(true);
    const resumed = rider.extendIfNeeded(0, 500);
    expect(resumed.extended).toBe(true);
    expect(resumed.usedUturn).toBe(true);
    expect(resumed.status).not.toBe('waiting-tiles');
  });

  it('resumes after uturn-limit when a new road is added at the dead end', () => {
    const rider = new FreeRider({ lon: xy(0, 0)[0], lat: xy(0, 0)[1] });
    rider.addRoadFeatures([line([xy(0, 0), xy(100, 0), xy(200, 0)], { class: 'primary' })]);
    expect(rider.start()).toBe(true);
    const first = rider.extendIfNeeded(0, 5000);
    expect(first.status).toBe('uturn-limit');
    const totalAfterCap = rider.route!.total;
    // A new tile arrives with a road extending from the eastern dead end.
    rider.addRoadFeatures([line([xy(200, 0), xy(300, 0)], { class: 'primary' })]);
    const resumed = rider.extendIfNeeded(0, 5000);
    expect(resumed.extended).toBe(true);
    expect(resumed.edgesAdded).toBeGreaterThan(0);
    expect(rider.route!.total).toBeGreaterThan(totalAfterCap);
  });

  it('fires uturn-limit instead of looping forever among several dead-end branches', () => {
    const rider = new FreeRider({ lon: xy(-200, 0)[0], lat: xy(-200, 0)[1] });
    rider.addRoadFeatures([
      line([xy(-200, 0), xy(0, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(200, 0)], { class: 'primary' }),
      line([xy(0, 0), xy(0, 200)], { class: 'primary' }),
    ]);
    expect(rider.start(100, 0)).toBe(true);
    const res = rider.extendIfNeeded(0, 1e9);
    expect(res.status).toBe('uturn-limit');
    expect(res.extended).toBe(true);
    expect(res.usedUturn).toBe(true);
    expect(rider.route!.total).toBeLessThan(5000);
    const again = rider.extendIfNeeded(0, 1e9);
    expect(again.extended).toBe(false);
    expect(again.status).toBe('uturn-limit');
  });

  it('handles oneway=-1 and its string form as reverse-only', () => {
    const g = new MainRoadGraph();
    g.addFeatures([
      line([xy(0, 0), xy(100, 0)], { class: 'primary', oneway: '-1' }),
      line([xy(100, 0), xy(200, 0)], { class: 'primary', oneway: 1 }),
    ]);
    const west = g.nearestNode(xy(0, 0)[0], xy(0, 0)[1])!;
    const mid = g.nearestNode(xy(100, 0)[0], xy(100, 0)[1])!;
    const east = g.nearestNode(xy(200, 0)[0], xy(200, 0)[1])!;
    expect(g.chooseForward(west, null, null, 'auto')).toBeNull();
    const midToWest = g.node(mid).edges.find((e) => e.to === west);
    expect(midToWest?.restricted).toBe(false);
    expect(g.chooseForward(mid, west, 90, 'auto')?.to).toBe(east);
    expect(g.uturnEdge(west, mid)?.restricted).toBe(true);
    expect(g.uturnEdge(east, mid)?.restricted).toBe(true);
  });
});

describe('Free ride hint formatting', () => {
  const base = {
    paused: false,
    flashText: '',
    branch: null,
    waitHint: '',
    waitVisible: false,
    sensorConnected: false,
    hasStandardPad: false,
    hasPad: false,
    cruiseEnabled: false,
  };

  it('shows keyboard fallback controls for a non-standard pad even while cruise is ON', () => {
    const text = freeHintText({ ...base, hasPad: true, cruiseEnabled: true });
    expect(text).toContain('オートクルーズ中');
    expect(text).toContain('C 切替');
    expect(text).toContain('Space 一時停止');
  });

  it('keeps operation hints while waitHint is not yet relevant, and shows it when stopped', () => {
    expect(freeHintText({ ...base, waitHint: '地図データを読み込み中…', waitVisible: false })).toContain(
      '↑ でペダル',
    );
    expect(
      freeHintText({ ...base, waitHint: '地図データを読み込み中…', waitVisible: true }),
    ).toBe('地図データを読み込み中…');
  });

  it('formats branch prompts with keyboard and pad hints', () => {
    const branch = {
      distanceM: 80,
      preference: 'left',
      auto: { direction: 'straight' },
      left: {},
      right: {},
    } as never;
    const selected = freeHintText({ ...base, branch });
    expect(selected).toContain('左へ（選択中）');
    expect(selected).toContain('↓ / X でおまかせ');
    const auto = freeHintText({
      ...base,
      branch: {
        distanceM: 80,
        preference: 'auto',
        auto: { direction: 'right' },
        left: {},
        right: {},
      } as never,
    });
    expect(auto).toContain('おまかせ（右へ）');
    expect(auto).toContain('← 左 / → 右');

    const straightBranch = {
      distanceM: 80,
      preference: 'straight',
      auto: { direction: 'right' },
      left: {},
      straight: {},
      right: {},
    } as never;
    expect(freeHintText({ ...base, branch: straightBranch })).toContain('直進（選択中）');
    expect(
      freeHintText({
        ...base,
        branch: { ...(straightBranch as object), preference: 'auto' } as never,
      }),
    ).toContain('← 左 / ↑ 直進 / → 右');
  });

  it('keeps a selected future branch visible before the 150m prompt window', () => {
    const text = freeHintText({
      ...base,
      branch: {
        distanceM: 320,
        preference: 'right',
        auto: { direction: 'straight' },
        left: {},
        right: {},
      } as never,
    });
    expect(text).toBe('次の分岐は右を選択中（あと320m）');
    expect(
      freeHintText({
        ...base,
        branch: {
          distanceM: 320,
          preference: 'straight',
          auto: { direction: 'right' },
          left: {},
          straight: {},
          right: {},
        } as never,
      }),
    ).toBe('次の分岐は直進を選択中（あと320m）');
    // An automatic preference far away shows normal operation hints instead.
    expect(
      freeHintText({
        ...base,
        branch: {
          distanceM: 320,
          preference: 'auto',
          auto: { direction: 'straight' },
          left: {},
          right: {},
        } as never,
      }),
    ).toContain('↑ でペダル');
  });
});

describe('Free ride cadence and pad controls', () => {
  it('resolves cruise, manual override, brake, off and sensor priority', () => {
    expect(FREE_RIDE.autoCruiseDefault).toBe(false);
    expect(
      resolveFreeCadence({ rawRpm: 0, sensorConnected: false, cruiseEnabled: true, brake: false }),
    ).toEqual({ cadence: FREE_RIDE.autoCadenceRpm, mode: 'cruise' });
    expect(
      resolveFreeCadence({ rawRpm: 90, sensorConnected: false, cruiseEnabled: true, brake: false }),
    ).toEqual({ cadence: 90, mode: 'manual' });
    expect(
      resolveFreeCadence({ rawRpm: 90, sensorConnected: false, cruiseEnabled: true, brake: true }),
    ).toEqual({ cadence: 0, mode: 'brake' });
    expect(
      resolveFreeCadence({ rawRpm: 0, sensorConnected: false, cruiseEnabled: false, brake: false }),
    ).toEqual({ cadence: 0, mode: 'off' });
    expect(
      resolveFreeCadence({ rawRpm: 0, sensorConnected: true, cruiseEnabled: true, brake: false }),
    ).toEqual({ cadence: 0, mode: 'sensor' });
    expect(
      resolveFreeCadence({ rawRpm: 63, sensorConnected: true, cruiseEnabled: true, brake: false }),
    ).toEqual({ cadence: 63, mode: 'sensor' });
  });

  it('reads standard pad edges with deadzone, neutral re-arm and brake hold', () => {
    const memory = createPadControlMemory();
    const none = readFreePad([null, undefined], memory);
    expect(none.hasPad).toBe(false);
    expect(none.left).toBe(false);
    expect(none.straight).toBe(false);

    const light = readFreePad([fakePad({ axis: -0.3 })], memory);
    expect(light.left).toBe(false);

    const left = readFreePad([fakePad({ axis: -0.8 })], memory);
    expect(left.left).toBe(true);
    expect(readFreePad([fakePad({ axis: -0.8 })], memory).left).toBe(false);
    expect(readFreePad([fakePad({ axis: -0.1 })], memory).left).toBe(false);
    expect(readFreePad([fakePad({ axis: -0.8 })], memory).left).toBe(true);

    const right = readFreePad([fakePad({ axis: 0.9 })], memory);
    expect(right.right).toBe(true);
    expect(readFreePad([fakePad({ axis: 0.9 })], memory).right).toBe(false);

    const stickUp = readFreePad([fakePad({ axisY: -0.8 })], memory);
    expect(stickUp.straight).toBe(true);
    expect(readFreePad([fakePad({ axisY: -0.8 })], memory).straight).toBe(false);
    expect(readFreePad([fakePad({ axisY: -0.1 })], memory).straight).toBe(false);
    expect(readFreePad([fakePad({ pressed: [12] })], memory).straight).toBe(true);
    expect(readFreePad([fakePad({ pressed: [12] })], memory).straight).toBe(false);
    // Diagonal stick: left/right takes priority over straight.
    const diagLeft = readFreePad([fakePad({ axis: -0.8, axisY: -0.8 })], memory);
    expect(diagLeft.left).toBe(true);
    expect(diagLeft.straight).toBe(false);
    const diagRight = readFreePad([fakePad({ axis: 0.8, axisY: -0.8 })], memory);
    expect(diagRight.right).toBe(true);
    expect(diagRight.straight).toBe(false);

    const actions = readFreePad(
      [fakePad({ pressed: [1, 2, 3, 9] })],
      memory,
    );
    expect(actions.auto).toBe(true);
    expect(actions.cruiseToggle).toBe(true);
    expect(actions.pause).toBe(true);
    expect(actions.brake).toBe(true);
    const held = readFreePad([fakePad({ pressed: [1, 2, 3, 9] })], memory);
    expect(held.auto).toBe(false);
    expect(held.cruiseToggle).toBe(false);
    expect(held.pause).toBe(false);
    expect(held.brake).toBe(true);
  });

  it('ignores non-standard pads for free controls but still reports presence', () => {
    const memory = createPadControlMemory();
    const reading = readFreePad(
      [fakePad({ mapping: '', axis: -1, pressed: [2, 3, 9] })],
      memory,
    );
    expect(reading.hasPad).toBe(true);
    expect(reading.hasStandard).toBe(false);
    expect(reading.left).toBe(false);
    expect(reading.auto).toBe(false);
    expect(reading.brake).toBe(false);
    const short = readFreePad([fakePad({ buttonCount: 4, axis: -1 })], memory);
    expect(short.hasStandard).toBe(false);
  });
});
