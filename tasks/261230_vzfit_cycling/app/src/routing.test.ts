import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasStartUturn } from './route';
import { loadStaticRoute, routeBetween } from './routing';

const UTURN = [
  [136.946948, 35.124515, 23.75],
  [136.946792, 35.124932, 24.25],
  [136.9468, 35.124943, 24.25],
  [136.946771, 35.12493, 24.25],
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

const START = { lon: 136.946948, lat: 35.124515 };
const END = { lon: 136.9, lat: 35.128 };

describe('routeBetween start U-turn auto adjustment', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('nudges the start and retries when BRouter returns a start U-turn', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('136.946948')) return brouterResponse(UTURN);
      return brouterResponse(CLEAN);
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await routeBetween(START, END);
    expect(result.adjustedStart).toBeDefined();
    expect(result.adjustedStart?.lon).toBeCloseTo(136.946976, 5);
    expect(result.warning).toContain('自動調整');
    expect(result.route).not.toBeNull();
    expect(hasStartUturn(result.route!.points)).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('warns when no candidate removes the U-turn', async () => {
    const fetchMock = vi.fn(async () => brouterResponse(UTURN));
    vi.stubGlobal('fetch', fetchMock);

    const result = await routeBetween(START, END);
    expect(result.route).not.toBeNull();
    expect(result.warning).toContain('Uターン');
    expect(result.adjustedStart).toBeUndefined();
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
  });

  it('leaves a clean route untouched (single request)', async () => {
    const fetchMock = vi.fn(async () => brouterResponse(CLEAN));
    vi.stubGlobal('fetch', fetchMock);

    const result = await routeBetween(START, END);
    expect(result.adjustedStart).toBeUndefined();
    expect(result.warning).toBeUndefined();
    expect(result.route).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('removes a start-return loop from the BRouter route and warns', async () => {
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

    const result = await routeBetween(START, END);
    expect(result.route).not.toBeNull();
    expect(result.warning).toContain('行って戻るループ');
    expect(result.route!.total).toBeLessThan(400);
    expect(result.route!.points[0].lon).toBeCloseTo(136.9469, 4);
  });

  it('falls back to a straight line when BRouter fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 }) as unknown as Response),
    );

    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('fallback');
    expect(result.warning).toContain('直線');
  });

  it('rejects start and end that are too close without calling BRouter', async () => {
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

  it('falls back to the straight course after the 20 s timeout', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_input: unknown, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')),
              );
            }),
        ),
      );
      const pending = routeBetween(START, END);
      await vi.advanceTimersByTimeAsync(40000);
      const result = await pending;
      expect(result.route?.source).toBe('fallback');
      expect(result.warning).toContain('タイムアウト');
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to OSRM bike when BRouter returns 403', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('brouter.de')) {
        return { ok: false, status: 403 } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          code: 'Ok',
          routes: [
            {
              distance: 420,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [136.9469, 35.1245],
                  [136.946, 35.125],
                  [136.944, 35.1255],
                ],
              },
            },
          ],
        }),
      } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await routeBetween(START, END);
    expect(result.route?.source).toBe('osrm');
    expect(result.warning).toContain('OSRM');
    expect(result.warning).not.toContain('直線');
    expect(result.route!.total).toBeGreaterThan(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('routing.openstreetmap.de');
  });

  it('propagates a caller abort instead of falling back', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: unknown, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(init.signal?.reason ?? new DOMException('aborted', 'AbortError')),
            );
          }),
      ),
    );
    const controller = new AbortController();
    const pending = routeBetween(START, END, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('loadStaticRoute loop safety net', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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
