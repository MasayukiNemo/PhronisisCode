import { describe, expect, it } from 'vitest';
import { buildPauseRideInfo } from './ride_info';

const base = {
  freeMode: false,
  origin: { kind: 'generated' as const },
  routeName: 'Valhalla 自転車ルート',
  routeSource: 'valhalla' as const,
  totalM: 7400,
  ascentM: 62.4,
  freeUsesDem: false,
};

describe('buildPauseRideInfo', () => {
  it('shows the active scenario title, km chip and measured stats', () => {
    const info = buildPauseRideInfo({
      ...base,
      origin: { kind: 'scenario', km: 5, title: 'ガーデンふ頭から笠覆寺 港と寺町ライド' },
      routeName: '5km ガーデンふ頭から笠覆寺 港と寺町ライド',
      routeSource: 'scenario',
      totalM: 5622,
      ascentM: 59,
    });
    expect(info).toEqual({
      kind: 'シナリオ 5km',
      name: 'ガーデンふ頭から笠覆寺 港と寺町ライド',
      meta: '5.6 km ・ 獲得標高 59 m',
    });
  });

  it('falls back cleanly when a scenario title is empty', () => {
    const info = buildPauseRideInfo({
      ...base,
      origin: { kind: 'scenario', km: 5, title: '  ' },
      routeName: '5km 名前',
      routeSource: 'scenario',
    });
    expect(info.name).toBe('5km 名前');
  });

  it('distinguishes history, quick-save and generated routes', () => {
    const history = buildPauseRideInfo({
      ...base,
      origin: { kind: 'history' },
      routeName: '川沿いライド',
    });
    expect(history.kind).toBe('履歴');
    expect(history.name).toBe('川沿いライド');
    expect(history.meta).toContain('7.4 km');
    expect(history.meta).toContain('Valhalla');

    const quick = buildPauseRideInfo({
      ...base,
      origin: { kind: 'quick' },
      routeName: 'Valhalla 自転車ルート',
    });
    expect(quick.kind).toBe('クイック読込');
    expect(quick.name).toBe('保存したルート');

    const generated = buildPauseRideInfo({
      ...base,
      origin: { kind: 'generated' },
      routeName: 'Valhalla 自転車ルート',
    });
    expect(generated.kind).toBe('地図で作ったルート');
    expect(generated.name).toBe('Valhalla');
  });

  it('shows free ride start area and DEM state, with coordinate fallback', () => {
    const free = buildPauseRideInfo({
      ...base,
      freeMode: true,
      freeUsesDem: true,
      freeStartArea: '港区 入船二丁目 付近',
      freeStart: { lon: 136.9468, lat: 35.1243 },
      freeDistanceM: 512.4,
      totalM: 500,
      ascentM: 0,
    });
    expect(free.kind).toBe('フリー走行');
    expect(free.name).toBe('港区 入船二丁目 付近 から');
    expect(free.meta).toContain('DEM');
    expect(free.meta).toContain('512 m');

    const fallback = buildPauseRideInfo({
      ...base,
      freeMode: true,
      freeUsesDem: false,
      freeStartArea: '位置情報を取得中…',
      freeStart: { lon: 136.9468, lat: 35.1243 },
    });
    expect(fallback.name).toBe('開始地点 35.1243, 136.9468');
    expect(fallback.meta).toContain('平坦');
  });

  it('never throws on empty or missing-ish values', () => {
    const info = buildPauseRideInfo({
      ...base,
      routeName: '',
      routeSource: 'fallback',
      totalM: Number.NaN,
      ascentM: Number.NaN,
    });
    expect(info.kind).toBe('地図で作ったルート');
    expect(info.name).toBe('簡易（直線）');
    // Non-finite stats still format as 0 instead of producing broken labels.
    expect(info.meta).toBe('0.0 km ・ 獲得標高 0 m ・ 簡易（直線）');
  });
});
