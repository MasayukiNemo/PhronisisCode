import type { RouteData } from './route';

export type SourceLabel = Record<RouteData['source'], string>;

export const SOURCE_LABEL: SourceLabel = {
  valhalla: 'Valhalla',
  brouter: 'BRouter',
  osrm: 'OSRM',
  seed: 'サンプル',
  scenario: 'シナリオ',
  fallback: '簡易（直線）',
  free: 'フリー走行',
};

export const DEFAULT_ROUTE_NAMES = new Set([
  'BRouter ルート',
  'Valhalla 自転車ルート',
  'OSRM 自転車ルート',
  '簡易コース（直線・坂なし）',
  'シナリオコース',
]);

export type RideOrigin =
  | { kind: 'scenario'; km: number; title: string }
  | { kind: 'history' }
  | { kind: 'quick' }
  | { kind: 'generated' };

export interface PauseRideInfo {
  kind: string;
  name: string;
  meta: string;
}

export interface PauseRideInfoInput {
  freeMode: boolean;
  origin: RideOrigin;
  routeName: string;
  routeSource: RouteData['source'];
  totalM: number;
  ascentM: number;
  freeUsesDem: boolean;
  freeStartArea?: string | null;
  freeStart?: { lon: number; lat: number } | null;
  freeDistanceM?: number;
}

/** Builds the "currently riding" block shown in the pause dialog (pure). */
export function buildPauseRideInfo(input: PauseRideInfoInput): PauseRideInfo {
  const totalM = Number.isFinite(input.totalM) ? input.totalM : 0;
  const ascentM = Number.isFinite(input.ascentM) ? input.ascentM : 0;
  if (input.freeMode) {
    const area = input.freeStartArea?.trim() ?? '';
    const usableArea = area && !area.includes('取得中') && area !== '—' ? area : '';
    const p = input.freeStart;
    const hasCoords =
      p !== null &&
      p !== undefined &&
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lon);
    const name = usableArea
      ? `${usableArea} から`
      : hasCoords
        ? `開始地点 ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`
        : 'フリー走行';
    const relief = input.freeUsesDem
      ? '起伏: DEM（3D起伏ONで開始）'
      : '起伏: 平坦（3D起伏OFFで開始）';
    const dist =
      input.freeDistanceM !== undefined && Number.isFinite(input.freeDistanceM)
        ? ` ・ いま ${Math.max(0, Math.round(input.freeDistanceM))} m`
        : '';
    return { kind: 'フリー走行', name, meta: `終点なし ・ ${relief}${dist}` };
  }

  if (input.origin.kind === 'scenario') {
    const name = input.origin.title.trim() || input.routeName.trim() || 'シナリオ';
    return {
      kind: `シナリオ ${input.origin.km}km`,
      name,
      meta: `${(totalM / 1000).toFixed(1)} km ・ 獲得標高 ${Math.round(ascentM)} m`,
    };
  }

  const source = SOURCE_LABEL[input.routeSource] ?? 'ルート';
  const kind =
    input.origin.kind === 'history'
      ? '履歴'
      : input.origin.kind === 'quick'
        ? 'クイック読込'
        : '地図で作ったルート';
  const trimmed = input.routeName.trim();
  const name =
    trimmed && !DEFAULT_ROUTE_NAMES.has(trimmed)
      ? trimmed
      : input.origin.kind === 'quick'
        ? '保存したルート'
        : input.origin.kind === 'history'
          ? '履歴のルート'
          : source;
  return {
    kind,
    name,
    meta: `${(totalM / 1000).toFixed(1)} km ・ 獲得標高 ${Math.round(ascentM)} m ・ ${source}`,
  };
}
