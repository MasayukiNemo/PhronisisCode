import { sampleAt, type RouteData } from './route';

export const PROFILE_VERTICAL_GAIN = 1;

export interface ProfileOptions {
  /** Horizontal span in meters. Defaults to the route's own total. */
  spanM?: number;
  /**
   * When set, use a fixed vertical scale linked to the 3D terrain exaggeration instead of
   * auto-stretching min..max to the full height. Used by the free-ride DEM profile so the
   * shape and steepness match the map and follow the exaggeration slider.
   */
  terrainExaggeration?: number;
  /** Base vertical gain for the linked scale (higher = more readable, same exaggeration link). */
  verticalGain?: number;
}

export interface ProfileHandle {
  update(s: number): void;
  /** Actual elevation range shown in this profile (meters). */
  minEle: number;
  maxEle: number;
}

/** Draws the elevation silhouette and a moving dot for the current position. */
export function createProfile(
  svg: SVGSVGElement,
  route: RouteData,
  options: ProfileOptions = {},
): ProfileHandle {
  const W = Math.max(320, Math.round(svg.clientWidth || 1000));
  const H = Math.max(60, Math.round(svg.clientHeight || 108));
  const padX = 10;
  const padY = 12;
  const span = Math.max(1, options.spanM ?? route.total);

  let min = Infinity;
  let max = -Infinity;
  for (const p of route.points) {
    if (!Number.isFinite(p.ele)) continue;
    if (p.ele < min) min = p.ele;
    if (p.ele > max) max = p.ele;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 10;
  }
  const actualMin = min;
  const actualMax = max;

  const x = (s: number): number =>
    padX + (Math.max(0, Math.min(span, s)) / span) * (W - padX * 2);

  let y: (e: number) => number;
  if (options.terrainExaggeration !== undefined) {
    const available = H - padY * 2;
    const mid = (max + min) / 2;
    const pxPerMh = (W - padX * 2) / span;
    const exaggeration = Number.isFinite(options.terrainExaggeration)
      ? Math.max(0.05, options.terrainExaggeration)
      : 0.5;
    const gain =
      options.verticalGain !== undefined && Number.isFinite(options.verticalGain)
        ? Math.max(0.1, options.verticalGain)
        : PROFILE_VERTICAL_GAIN;
    let pxPerMv = pxPerMh * exaggeration * gain;
    const range = max - min;
    // Only scale down when the window would overflow; otherwise keep a stable height scale.
    if (range > 0 && range * pxPerMv > available * 0.95) {
      pxPerMv = (available * 0.95) / range;
    }
    y = (e: number): number => H / 2 - (e - mid) * pxPerMv;
  } else {
    if (max - min < 5) {
      const mid = (max + min) / 2;
      min = mid - 2.5;
      max = mid + 2.5;
    }
    y = (e: number): number =>
      H - padY - ((e - min) / (max - min)) * (H - padY * 2);
  }

  const pts = route.points
    .map((p, i) => `${x(route.cum[i]).toFixed(1)},${y(p.ele).toFixed(1)}`)
    .join(' ');

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const minLabel = Math.round(actualMin);
  const maxLabel = Math.round(actualMax);
  svg.setAttribute('aria-label', `標高プロファイル（${minLabel}〜${maxLabel}m）`);
  svg.innerHTML =
    `<polygon class="profile-area" points="${padX},${H - padY} ${pts} ${W - padX},${H - padY}"/>` +
    `<polyline class="profile-line" points="${pts}"/>` +
    `<line class="profile-done" x1="${padX}" y1="0" x2="${padX}" y2="${H}"/>` +
    `<circle class="profile-dot" r="6" cx="${padX}" cy="${H - padY}"/>`;

  const done = svg.querySelector<SVGLineElement>('.profile-done');
  const dot = svg.querySelector<SVGCircleElement>('.profile-dot');
  let lastS = -1;
  return {
    minEle: actualMin,
    maxEle: actualMax,
    update(s: number) {
      if (s === lastS) return;
      lastS = s;
      const d = Math.max(0, Math.min(span, s));
      const e = sampleAt(route, Math.min(route.total, d)).ele;
      const cx = x(d).toFixed(1);
      const cy = y(e).toFixed(1);
      done?.setAttribute('x2', cx);
      dot?.setAttribute('cx', cx);
      dot?.setAttribute('cy', cy);
    },
  };
}
