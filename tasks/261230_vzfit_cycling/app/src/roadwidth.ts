/**
 * Ride-view road hierarchy: Liberty's line widths stop at zoom 20, where residential
 * streets (18px) end up as wide as trunk/primary roads (18px). Scale only the major-road
 * widths at high zoom so arterial roads read clearly while minor streets stay unchanged.
 */
export const ROAD_WIDTH_SCALE = {
  motorwayTrunkPrimary: 1.7,
  secondaryTertiary: 1.6,
  linkRamp: 1.4,
} as const;

/** Scale factor for a major road layer id, or null when the layer should keep its width. */
export function majorRoadWidthFactor(layerId: string): number | null {
  if (/^(road|bridge|tunnel)_(motorway|trunk_primary)(_casing)?$/.test(layerId)) {
    return ROAD_WIDTH_SCALE.motorwayTrunkPrimary;
  }
  if (/^(road|bridge|tunnel)_secondary_tertiary(_casing)?$/.test(layerId)) {
    return ROAD_WIDTH_SCALE.secondaryTertiary;
  }
  if (/^(road|bridge|tunnel)_(link|motorway_link)(_casing)?$/.test(layerId)) {
    return ROAD_WIDTH_SCALE.linkRamp;
  }
  return null;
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
