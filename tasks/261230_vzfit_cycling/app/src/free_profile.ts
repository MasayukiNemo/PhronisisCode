import { FREE_RIDE } from './config';

/** A free-ride elevation-profile window in absolute route distance (meters). */
export interface FreeProfileWindow {
  fromS: number;
  toS: number;
}

export const FREE_PROFILE_SPAN_M = FREE_RIDE.displayBeforeM + FREE_RIDE.profileAfterM;
/** Bearing change (degrees) that counts as a turn for profile re-centering. */
export const FREE_TURN_MIN_DEG = 35;

/**
 * Window anchored at the rider: [s - behind, s + ahead], clipped to the planned route.
 * When requireFullSpan is true, returns null if the planned route does not reach the fixed
 * right edge yet (so callers can keep the old window instead of rescaling it).
 */
export function freeProfileWindowAt(
  routeTotal: number,
  s: number,
  requireFullSpan = true,
): FreeProfileWindow | null {
  if (!Number.isFinite(routeTotal) || routeTotal <= 1) return null;
  if (!Number.isFinite(s)) return null;
  const clampedS = Math.max(0, Math.min(routeTotal, s));
  const fromS = Math.max(0, Math.min(routeTotal, clampedS - FREE_RIDE.displayBeforeM));
  const desiredTo = fromS + FREE_PROFILE_SPAN_M;
  if (requireFullSpan && routeTotal + 0.5 < desiredTo) return null;
  const toS = Math.min(routeTotal, desiredTo);
  if (toS <= fromS + 0.5) return null;
  return { fromS, toS };
}

/** Initial window at ride start (clipped if the first planned route is shorter than a span). */
export function initialFreeProfileWindow(routeTotal: number, s = 0): FreeProfileWindow | null {
  return freeProfileWindowAt(routeTotal, s, false);
}

/**
 * Returns the next fixed-span window only when the cursor reaches the right edge and the
 * route has enough planned distance for it; otherwise null (keep the current window).
 */
export function nextFreeProfileWindow(
  current: FreeProfileWindow,
  routeTotal: number,
  s: number,
  marginM = FREE_RIDE.profileRedrawMarginM,
): FreeProfileWindow | null {
  if (!(s >= current.toS - marginM)) return null;
  const next = freeProfileWindowAt(routeTotal, s, true);
  if (!next) return null;
  if (next.toS <= current.toS + 0.5) return null;
  return next;
}
