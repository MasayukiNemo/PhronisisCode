import { describe, expect, it, vi } from 'vitest';
import {
  entryToRoute,
  historyDistanceM,
  HISTORY_MAX_POINTS,
  MAX_HISTORY,
  parseHistory,
  saveHistory,
  toHistoryEntry,
  upsertHistory,
  type HistoryEntry,
} from './history';
import { buildRoute } from './route';

function fakeRoute(latOffset = 0) {
  return buildRoute(
    [
      { lon: 136.9, lat: 35.12 + latOffset, ele: 10 },
      { lon: 136.9, lat: 35.125 + latOffset, ele: 15 },
      { lon: 136.905, lat: 35.13 + latOffset, ele: 12 },
    ],
    'brouter',
    'BRouter ルート',
  );
}

const START = { lon: 136.9, lat: 35.12 };
const END = { lon: 136.905, lat: 35.13 };

describe('history', () => {
  it('creates an entry with rounded points and reconstructs the route', () => {
    const route = fakeRoute();
    const entry = toHistoryEntry({ route, start: START, end: END }, 123);
    expect(entry.savedAt).toBe(123);
    expect(entry.source).toBe('brouter');
    expect(entry.ascent).toBe(route.ascent);
    expect(entry.points.length).toBe(route.points.length);

    const rebuilt = entryToRoute(entry);
    expect(rebuilt.total).toBeCloseTo(route.total, 1);
    expect(rebuilt.ascent).toBe(entry.ascent);
    expect(historyDistanceM(entry)).toBeCloseTo(route.total, 1);
  });

  it('preserves intentional round-trip loops through storage and restore', () => {
    const loopCoords = [
      { lon: 136.9, lat: 35.12, ele: 10 },
      { lon: 136.9, lat: 35.122, ele: 12 },
      { lon: 136.902, lat: 35.122, ele: 14 },
      { lon: 136.902, lat: 35.12, ele: 11 },
      { lon: 136.9, lat: 35.12, ele: 10 },
    ];
    const route = buildRoute(loopCoords, 'scenario', '往復テスト');
    route.roundTrip = true;
    const entry = toHistoryEntry({ route, start: START, end: START }, 456);
    expect(entry.roundTrip).toBe(true);
    const parsed = parseHistory(JSON.stringify([entry]));
    expect(parsed.length).toBe(1);
    expect(parsed[0].roundTrip).toBe(true);
    const rebuilt = entryToRoute(parsed[0]);
    expect(rebuilt.roundTrip).toBe(true);
    expect(rebuilt.total).toBeCloseTo(route.total, 1);
  });

  it('dedupes identical start/end and moves the latest to the front', () => {
    let list: HistoryEntry[] = [];
    list = upsertHistory(list, { route: fakeRoute(0), start: START, end: END }, 1);
    list = upsertHistory(
      list,
      { route: fakeRoute(0.01), start: { lon: 136.91, lat: 35.13 }, end: END },
      2,
    );
    expect(list.length).toBe(2);
    list = upsertHistory(list, { route: fakeRoute(0), start: START, end: END }, 3);
    expect(list.length).toBe(2);
    expect(list[0].savedAt).toBe(3);
    expect(list[1].savedAt).toBe(2);
  });

  it('caps the history length', () => {
    let list: HistoryEntry[] = [];
    for (let i = 0; i < MAX_HISTORY + 4; i++) {
      list = upsertHistory(
        list,
        {
          route: fakeRoute(i * 0.001),
          start: { lon: 136.9, lat: 35.12 + i * 0.001 },
          end: END,
        },
        i,
      );
    }
    expect(list.length).toBe(MAX_HISTORY);
    expect(list[0].savedAt).toBe(MAX_HISTORY + 3);
  });

  it('parses saved JSON and drops invalid entries', () => {
    const route = fakeRoute();
    const entry = toHistoryEntry({ route, start: START, end: END }, 50);
    const parsed = parseHistory(JSON.stringify([entry, { broken: true }, null, 7]));
    expect(parsed.length).toBe(1);
    expect(parsed[0].id).toBe(entry.id);
    expect(parsed[0].points[0].lon).toBeCloseTo(136.9, 5);
  });

  it('returns an empty list for malformed or missing data', () => {
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory('not json')).toEqual([]);
    expect(parseHistory('{"a":1}')).toEqual([]);
  });

  it('drops out-of-range coordinates while parsing', () => {
    const entry = toHistoryEntry({ route: fakeRoute(), start: START, end: END }, 10);
    entry.points[0] = { lon: 999, lat: 35.12, ele: 10 };
    const parsed = parseHistory(JSON.stringify([entry]));
    expect(parsed.length).toBe(1);
    expect(parsed[0].points.length).toBe(entry.points.length - 1);
    expect(parsed[0].points.every((p) => Math.abs(p.lon) <= 180)).toBe(true);
  });

  it('validates start/end ranges, ascent, elevation and point-count instead of truncating', () => {
    const base = toHistoryEntry({ route: fakeRoute(), start: START, end: END }, 10);

    const badStart = { ...base, start: { lon: 200, lat: 35.12 } };
    expect(parseHistory(JSON.stringify([badStart]))).toEqual([]);

    const badEnd = { ...base, end: { lon: 136.9, lat: 91 } };
    expect(parseHistory(JSON.stringify([badEnd]))).toEqual([]);

    const badAscent = { ...base, ascent: -5 };
    expect(parseHistory(JSON.stringify([badAscent]))).toEqual([]);

    const hugeEle = {
      ...base,
      points: base.points.map((p, i) => (i === 0 ? { ...p, ele: 99999 } : p)),
    };
    const parsedEle = parseHistory(JSON.stringify([hugeEle]));
    expect(parsedEle[0].points[0].ele).toBe(10000);

    const tooMany = {
      ...base,
      points: Array.from({ length: HISTORY_MAX_POINTS + 1 }, () => ({
        lon: 136.9,
        lat: 35.12,
        ele: 0,
      })),
    };
    expect(parseHistory(JSON.stringify([tooMany]))).toEqual([]);

    const overLimitRoute = buildRoute(
      Array.from({ length: HISTORY_MAX_POINTS + 1 }, (_, i) => ({
        lon: 136.9 + i * 0.000001,
        lat: 35.12,
        ele: 0,
      })),
      'brouter',
      'too many',
    );
    expect(() => toHistoryEntry({ route: overLimitRoute, start: START, end: END })).toThrow();
  });

  it('drops the oldest entries when localStorage quota is exceeded', () => {
    const e1 = toHistoryEntry({ route: fakeRoute(), start: START, end: END }, 1);
    const e2 = toHistoryEntry({ route: fakeRoute(0.01), start: START, end: END }, 2);
    const e3 = toHistoryEntry({ route: fakeRoute(0.02), start: START, end: END }, 3);
    let calls = 0;
    vi.stubGlobal('localStorage', {
      setItem: () => {
        calls++;
        if (calls === 1) throw new DOMException('quota', 'QuotaExceededError');
      },
    });
    const saved = saveHistory([e3, e2, e1]);
    expect(saved?.length).toBe(2);
    expect(saved?.[0].id).toBe(e3.id);
    vi.unstubAllGlobals();
  });

  it('returns null when nothing can be stored', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new DOMException('quota', 'QuotaExceededError');
      },
    });
    expect(saveHistory([])).toBeNull();
    vi.unstubAllGlobals();
  });

  it('rejects free-ride and open-ended routes from history', () => {
    const free = fakeRoute();
    free.source = 'free';
    expect(() => toHistoryEntry({ route: free, start: START, end: END })).toThrow();
    const open = fakeRoute();
    open.openEnded = true;
    expect(() => toHistoryEntry({ route: open, start: START, end: END })).toThrow();
  });
});
