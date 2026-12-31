import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasStartUturn, routeHasElevation } from './route';
import {
  decodePolyline6,
  loadStaticRoute,
  ROUTE_TOTAL_BUDGET_MS,
  routeBetween,
} from './routing';

const UTURN = [
  [136.946948, 35.124515, 23.75],
  [136.946792, 35.124932, 24.25],
  [136.9468, 35.124943, 24.25],
  [136.946771, 35.124929, 24.25],
  [136.946976, 35.124373, 23.75],
  [136.946998, 35.124343, 23.75],
  [136.947024, 35.12433, 23.75],
  [136.947027, 35.124323, 23.75],
  [136.947039, 35.124293, 23.5],
  [136.946936, 35.124272, 23.5],
];

// Starts near the U-turn route's closest approach to the start and heads away (~180 m).
const CLEAN = [
  [136.946976, 35.124373, 23.75],
  [136.9458, 35.12432, 22],
  [136.945, 35.1243, 21],
];

function encodePolyline6(coords: number[][]): string {
  let out = '';
  let prevLat = 0;
  let prevLon = 0;
  for (const [lon, lat] of coords) {
    const latE = Math.round(lat * 1e6);
    const lonE = Math.round(lon * 1e6);
    for (const v of [latE - prevLat, lonE - prevLon]) {
      let z = v < 0 ? ~(v << 1) : v << 1;
      while (z >= 0x20) {
        out += String.fromCharCode((0x20 | (z & 0x1f)) + 63);
        z >>>= 5;
      }
      out += String.fromCharCode(z + 63);
    }
    prevLat = latE;
    prevLon = lonE;
  }
  return out;
}

function valhallaRouteResponse(coords: number[][]): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({ trip: { legs: [{ shape: encodePolyline6(coords) }] } }),
  } as unknown as Response;
}

function valhallaHeightResponse(count: number): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({ shape: [], height: Array.from({ length: count }, (_, i) => 10 + i) }),
  } as unknown as Response;
}

function brouterResponse(coords: number[][]): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { 'track-length': '1', 'filtered ascend': 0 },
          geometry: { type: 'LineString', coordinates: coords },
        },
      ],
    }),
  } as unknown as Response;
}

function osrmResponse(coords: number[][]): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 'Ok',
      routes: [
        {
          distance: 420,
          geometry: { type: 'LineString', coordinates: coords },
        },
      ],
    }),
  } as unknown as Response;
}

const START = { lon: 136.946948, lat: 35.124515 };
const END = { lon: 136.9, lat: 35.128 };

interface ServiceMocks {
  valhalla?: 'fail' | ((body: { locations: Array<{ lat: number; lon: number }> }) => number[][]);
  brouter?: 'fail' | number[][];
  osrm?: 'fail' | number[][];
  heightFail?: boolean;
}

function mockServices(mocks: ServiceMocks) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('valhalla1.openstreetmap.de/route')) {
      if (mocks.valhalla === 'fail' || !mocks.valhalla) {
        return { ok: false, status: 500 } as unknown as Response;
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        locations: Array<{ lat: number; lon: number }>;
      };
      return valhallaRouteResponse(mocks.valhalla(body));
    }
    if (url.includes('valhalla1.openstreetmap.de/height')) {
      if (mocks.heightFail) return { ok: false, status: 500 } as unknown as Response;
      const body = JSON.parse(String(init?.body ?? '{}')) as { shape: unknown[] };
      return valhallaHeightResponse(body.shape.length);
    }
    if (url.includes('brouter.de')) {
      if (mocks.brouter === 'fail' || !mocks.brouter) {
        return { ok: false, status: 403 } as unknown as Response;
      }
      return brouterResponse(mocks.brouter);
    }
    if (url.includes('routing.openstreetmap.de')) {
      if (mocks.osrm === 'fail' || !mocks.osrm) {
        return { ok: false, status: 500 } as unknown as Response;
      }
      return osrmResponse(mocks.osrm);
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function callsTo(fetchMock: ReturnType<typeof vi.fn>, fragment: string): number {
  return fetchMock.mock.calls.filter(([input]) => String(input).includes(fragment)).length;
}

describe('polyline6 decoding', () => {
  it('decodes valhalla polyline6 coordinates with positive/negative deltas', () => {
    const coords = [
      [136.9469, 35.1245],
      [136.94, 35.126],
      [136.93, 35.127],
    ];
    const pts = decodePolyline6(encodePolyline6(coords));
    expect(pts.length).toBe(3);
    expect(pts[0].lon).toBeCloseTo(136.9469, 5);
    expect(pts[0].lat).toBeCloseTo(35.1245, 5);
    expect(pts[2].lon).toBeCloseTo(136.93, 5);
    expect(pts[2].lat).toBeCloseTo(35.127, 5);
  });
});

describe('Valhalla primary routing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('requests bicycle routing with arterial preference and attaches elevation', async () => {
    const fetchMock = mockServices({
      valhalla: () => [
        [136.9469, 35.1245],
        [136.94, 35.126],
        [136.93, 35.127],
      ],
    });
    const result = await routeBetween(START, END);
    expect(result.error).toBeUndefined();
    expect(result.route?.source).toBe('valhalla');
    expect(result.warning).toBeUndefined();
    expect(routeHasElevation(result.route!)).toBe(true);
    const routeCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('valhalla1.openstreetmap.de/route'),
    )!;
    const body = JSON.parse(String(routeCall[1]?.body)) as {
      costing: string;
      costing_options: { bicycle: { use_roads: number; use_living_streets: number } };
      locations: unknown[];
    };
    expect(body.costing).toBe('bicycle');
    expect(body.costing_options.bicycle.use_roads).toBe(0.9);
    expect(body.costing_options.bicycle.use_living_streets).toBe(0.1);
    expect(callsTo(fetchMock, '/height')).toBe(1);
  });

  it('warns when Valhalla elevation could not be fetched but keeps the route', async () => {
    mockServices({
      valhalla: () => [
        [136.9469, 35.1245],
        [136.94, 35.126],
        [136.93, 35.127],
      ],
      heightFail: true,
    });
    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('valhalla');
    expect(result.warning).toContain('標高データ');
    expect(routeHasElevation(result.route!)).toBe(false);
  });

  it('nudges the start and retries when Valhalla returns a start U-turn', async () => {
    const fetchMock = mockServices({
      valhalla: (body) => (body.locations[0].lon === START.lon ? UTURN : CLEAN),
    });
    const result = await routeBetween(START, END);
    expect(result.adjustedStart).toBeDefined();
    expect(result.adjustedStart?.lon).toBeCloseTo(136.946976, 5);
    expect(result.warning).toContain('自動調整');
    expect(result.route).not.toBeNull();
    expect(hasStartUturn(result.route!.points)).toBe(false);
    expect(callsTo(fetchMock, 'valhalla1.openstreetmap.de/route')).toBe(2);
  });

  it('warns when no candidate removes the U-turn', async () => {
    const fetchMock = mockServices({ valhalla: () => UTURN });
    const result = await routeBetween(START, END);
    expect(result.route).not.toBeNull();
    expect(result.warning).toContain('Uターン');
    expect(result.adjustedStart).toBeUndefined();
    const routeCalls = callsTo(fetchMock, 'valhalla1.openstreetmap.de/route');
    expect(routeCalls).toBeGreaterThanOrEqual(2);
    expect(routeCalls).toBeLessThanOrEqual(4);
  });

  it('leaves a clean route untouched (single route request)', async () => {
    const fetchMock = mockServices({ valhalla: () => CLEAN });
    const result = await routeBetween(START, END);
    expect(result.adjustedStart).toBeUndefined();
    expect(result.warning).toBeUndefined();
    expect(result.route?.source).toBe('valhalla');
    expect(callsTo(fetchMock, 'valhalla1.openstreetmap.de/route')).toBe(1);
  });

  it('removes a start-return loop from the Valhalla route and warns', async () => {
    const LOOP = [
      [136.9469, 35.1245, 10],
      [136.9469, 35.126, 10],
      [136.9487, 35.126, 10],
      [136.9487, 35.1245, 10],
      [136.9469, 35.1245, 10],
      [136.9439, 35.1245, 10],
    ];
    mockServices({ valhalla: () => LOOP });
    const result = await routeBetween(START, END);
    expect(result.route).not.toBeNull();
    expect(result.warning).toContain('行って戻るループ');
    expect(result.route!.total).toBeLessThan(400);
    expect(result.route!.points[0].lon).toBeCloseTo(136.9469, 4);
  });

  it('falls back to a straight line when all routing services fail', async () => {
    mockServices({ valhalla: 'fail', brouter: 'fail', osrm: 'fail' });
    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('fallback');
    expect(result.warning).toContain('直線');
  });

  it('rejects start and end that are too close without calling the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const result = await routeBetween(
      { lon: 136.9, lat: 35.12 },
      { lon: 136.9, lat: 35.12001 },
    );
    expect(result.route).toBeNull();
    expect(result.error).toContain('近すぎます');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to the straight course within the total 9.5 s routing budget', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const pending = routeBetween(START, END);
    await vi.advanceTimersByTimeAsync(ROUTE_TOTAL_BUDGET_MS - 1);
    expect(fetchMock).toHaveBeenCalledTimes(3); // Valhalla/BRouter timed out, OSRM in flight
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.route?.source).toBe('fallback');
    expect(result.warning).toContain('タイムアウト');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('caps U-turn candidate retries by the total budget', async () => {
    vi.useFakeTimers();
    let routeCalls = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('valhalla1.openstreetmap.de/route')) {
        routeCalls++;
        if (routeCalls === 1) return Promise.resolve(valhallaRouteResponse(UTURN));
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')),
          );
        });
      }
      if (url.includes('valhalla1.openstreetmap.de/height')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { shape: unknown[] };
        return Promise.resolve(valhallaHeightResponse(body.shape.length));
      }
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')),
        );
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const startTime = Date.now();
    const pending = routeBetween(START, END);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(ROUTE_TOTAL_BUDGET_MS);
    const result = await pending;
    expect(Date.now() - startTime).toBeLessThanOrEqual(ROUTE_TOTAL_BUDGET_MS + 50);
    expect(result.route).not.toBeNull();
    expect(result.warning).toContain('Uターン');
    // Only the first retry candidate was attempted before the deadline expired.
    expect(routeCalls).toBe(2);
    expect(callsTo(fetchMock, 'brouter.de')).toBe(1);
    expect(callsTo(fetchMock, 'routing.openstreetmap.de')).toBe(1);
  });

  it('adopts partial Valhalla heights when a later chunk fails', async () => {
    const coords: number[][] = [];
    for (let i = 0; i < 2001; i++) {
      coords.push([136.9469 + i * 0.000001, 35.1245, 0]);
    }
    let heightCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/route')) return valhallaRouteResponse(coords);
      if (url.includes('/height')) {
        heightCalls++;
        if (heightCalls === 1) {
          const body = JSON.parse(String(init?.body ?? '{}')) as { shape: unknown[] };
          return {
            ok: true,
            status: 200,
            json: async () => ({
              shape: [],
              height: Array.from({ length: body.shape.length }, () => 25),
            }),
          } as unknown as Response;
        }
        return { ok: false, status: 500 } as unknown as Response;
      }
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await routeBetween(START, END);
    expect(heightCalls).toBe(2);
    expect(result.route?.source).toBe('valhalla');
    expect(result.route?.elevationFetched).toBe(true);
    expect(result.route?.points[0].ele).toBe(25);
    expect(result.route?.points[2000].ele).toBe(0);
    expect(result.warning).toBeUndefined();
  });

  it('does not warn when Valhalla succeeded with all-zero elevations (flat terrain)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/route')) {
        return valhallaRouteResponse([
          [136.9469, 35.1245],
          [136.94, 35.126],
          [136.93, 35.127],
        ]);
      }
      if (url.includes('/height')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { shape: unknown[] };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            shape: [],
            height: Array.from({ length: body.shape.length }, () => 0),
          }),
        } as unknown as Response;
      }
      throw new Error(`unexpected ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('valhalla');
    expect(routeHasElevation(result.route!)).toBe(false);
    expect(result.route?.elevationFetched).toBe(true);
    expect(result.warning).toBeUndefined();
  });

  it('rejects out-of-range coordinates from route responses', async () => {
    const fetchMock = mockServices({
      valhalla: () => [
        [200, 35.1245],
        [136.94, 95],
      ],
    });
    const result = await routeBetween(START, END);
    // Invalid geometry from a provider must not reach buildRoute; fallback path is used.
    expect(result.route?.source).toBe('fallback');
    expect(result.warning).toBeDefined();
    expect(callsTo(fetchMock, 'valhalla1.openstreetmap.de/route')).toBe(1);
  });

  it('falls back to OSRM bike when Valhalla and BRouter fail', async () => {
    const fetchMock = mockServices({
      valhalla: 'fail',
      brouter: 'fail',
      osrm: [
        [136.9469, 35.1245],
        [136.946, 35.125],
        [136.944, 35.1255],
      ],
    });
    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('osrm');
    expect(result.warning).toContain('OSRM');
    expect(result.warning).not.toContain('直線');
    expect(result.route!.total).toBeGreaterThan(100);
    expect(callsTo(fetchMock, 'valhalla1.openstreetmap.de/route')).toBe(1);
    expect(callsTo(fetchMock, 'brouter.de')).toBe(1);
    expect(callsTo(fetchMock, 'routing.openstreetmap.de')).toBe(1);
  });

  it('uses BRouter with a notice when Valhalla fails', async () => {
    const fetchMock = mockServices({
      valhalla: 'fail',
      brouter: [
        [136.9469, 35.1245],
        [136.946, 35.125],
        [136.944, 35.1255],
      ],
    });
    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('brouter');
    expect(result.warning).toContain('BRouter');
    expect(callsTo(fetchMock, 'brouter.de')).toBe(1);
    expect(callsTo(fetchMock, 'routing.openstreetmap.de')).toBe(0);
  });

  it('propagates a caller abort instead of falling back', async () => {
    const fetchMock = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const pending = routeBetween(START, END, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('propagates a caller abort with a non-DOMException reason', async () => {
    const fetchMock = vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const pending = routeBetween(START, END, controller.signal);
    controller.abort(new Error('ユーザーが中止'));
    await expect(pending).rejects.toThrow('ユーザーが中止');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('loadStaticRoute loop safety net', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps intentional roundTrip scenario loops intact', async () => {
    const LOOP = [
      [136.9469, 35.1245, 10],
      [136.9469, 35.126, 10],
      [136.9487, 35.126, 10],
      [136.9487, 35.1245, 10],
      [136.9469, 35.1245, 10],
      [136.9439, 35.1245, 10],
      [136.9469, 35.1245, 10],
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { name: '往復テスト', ascent: 12, roundTrip: true },
              geometry: { type: 'LineString', coordinates: LOOP },
            },
          ],
        }),
      })),
    );
    const route = await loadStaticRoute('/scenarios/loop.json', 'scenario');
    expect(route.roundTrip).toBe(true);
    expect(route.points.length).toBe(LOOP.length);
    expect(route.total).toBeGreaterThan(800);
    expect(route.points[0].lon).toBeCloseTo(route.points[route.points.length - 1].lon, 6);
  });

  it('strips touch-and-return loops from baked scenario routes', async () => {
    const LOOP = [
      [136.9469, 35.1245, 10],
      [136.9469, 35.126, 10],
      [136.9487, 35.126, 10],
      [136.9487, 35.1245, 10],
      [136.9469, 35.1245, 10],
      [136.9439, 35.1245, 10],
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => brouterResponse(LOOP)),
    );
    const route = await loadStaticRoute('/scenarios/test.json', 'scenario');
    expect(route.source).toBe('scenario');
    expect(route.total).toBeLessThan(400);
    expect(route.points[0].lon).toBeCloseTo(136.9469, 4);
  });
});
