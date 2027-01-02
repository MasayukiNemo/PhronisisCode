/**
 * Ride-view (3D camera) road hierarchy: Liberty's line widths stop at zoom 20, where
 * residential streets (18px) end up as wide as trunk/primary roads (18px). Only the
 * ride view applies this scale; normal 2D map/setup roads keep the original widths.
 * Every road is widened, and major roads keep their hierarchy factor so arterials stay wider.
 */
export const ROAD_WIDTH_SCALE = {
  /** Every road/bridge/tunnel width is multiplied from the Liberty defaults (ride view only). */
  allRoads: 3.5,
  motorwayTrunkPrimary: 1.7,
  secondaryTertiary: 1.6,
  linkRamp: 1.4,
} as const;

/** Width multiplier for a road/bridge/tunnel line layer id, or null when not a road. */
export function roadWidthFactor(layerId: string): number | null {
  if (!/^(road|bridge|tunnel)_/.test(layerId) || /rail/.test(layerId)) return null;
  let classFactor = 1;
  if (/^(road|bridge|tunnel)_(motorway|trunk_primary)(_casing)?$/.test(layerId)) {
    classFactor = ROAD_WIDTH_SCALE.motorwayTrunkPrimary;
  } else if (/^(road|bridge|tunnel)_secondary_tertiary(_casing)?$/.test(layerId)) {
    classFactor = ROAD_WIDTH_SCALE.secondaryTertiary;
  } else if (/^(road|bridge|tunnel)_(link|motorway_link)(_casing)?$/.test(layerId)) {
    classFactor = ROAD_WIDTH_SCALE.linkRamp;
  }
  return ROAD_WIDTH_SCALE.allRoads * classFactor;
}

/**
 * Scale the numeric outputs of a zoom-interpolate line-width expression for stops at
 * zoom >= 18 (the ride view), leaving lower-zoom framing and the stop structure intact.
 * Returns undefined when the value is not a zoom-interpolate expression we understand.
 */
export function scaleRoadWidthExpression(expr: unknown, factor: number): unknown {
  if (!Array.isArray(expr) || expr[0] !== 'interpolate') return undefined;
  if (!Array.isArray(expr[2]) || expr[2][0] !== 'zoom') return undefined;
  if (!Number.isFinite(factor) || factor <= 0) return undefined;
  const out = [...expr];
  for (let i = 3; i + 1 < out.length; i += 2) {
    const zoom = out[i];
    const value = out[i + 1];
    if (typeof zoom !== 'number' || zoom < 18) continue;
    if (typeof value === 'number') {
      out[i + 1] = Math.round(value * factor * 10) / 10;
    } else if (Array.isArray(value)) {
      out[i + 1] = ['*', value, factor];
    }
  }
  return out;
}
