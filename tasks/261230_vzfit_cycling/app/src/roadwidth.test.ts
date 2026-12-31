import { describe, expect, it } from 'vitest';
import {
  majorRoadWidthFactor,
  ROAD_WIDTH_SCALE,
  scaleRoadWidthExpression,
} from './roadwidth';

describe('major road width scaling', () => {
  it('targets motorway/trunk/primary, secondary and ramp/link layers on roads, bridges and tunnels', () => {
    expect(majorRoadWidthFactor('road_trunk_primary')).toBe(ROAD_WIDTH_SCALE.motorwayTrunkPrimary);
    expect(majorRoadWidthFactor('bridge_motorway')).toBe(ROAD_WIDTH_SCALE.motorwayTrunkPrimary);
    expect(majorRoadWidthFactor('tunnel_trunk_primary_casing')).toBe(
      ROAD_WIDTH_SCALE.motorwayTrunkPrimary,
    );
    expect(majorRoadWidthFactor('road_secondary_tertiary')).toBe(
      ROAD_WIDTH_SCALE.secondaryTertiary,
    );
    expect(majorRoadWidthFactor('bridge_secondary_tertiary_casing')).toBe(
      ROAD_WIDTH_SCALE.secondaryTertiary,
    );
    expect(majorRoadWidthFactor('road_link')).toBe(ROAD_WIDTH_SCALE.linkRamp);
    expect(majorRoadWidthFactor('bridge_motorway_link_casing')).toBe(ROAD_WIDTH_SCALE.linkRamp);
  });

  it('leaves residential and path layers, and unrelated layers, unchanged', () => {
    expect(majorRoadWidthFactor('road_minor')).toBeNull();
    expect(majorRoadWidthFactor('road_minor_casing')).toBeNull();
    expect(majorRoadWidthFactor('road_service_track')).toBeNull();
    expect(majorRoadWidthFactor('road_path_pedestrian')).toBeNull();
    expect(majorRoadWidthFactor('route-line')).toBeNull();
    expect(majorRoadWidthFactor('building-3d')).toBeNull();
  });

  it('scales only the zoom >= 18 stops of a Liberty line-width expression', () => {
    const expr = ['interpolate', ['exponential', 1.2], ['zoom'], 5, 0, 7, 1, 20, 18];
    const scaled = scaleRoadWidthExpression(expr, 1.7) as unknown[];
    expect(scaled[4]).toBe(0);
    expect(scaled[6]).toBe(1);
    expect(scaled[8]).toBe(30.6);
    expect(scaleRoadWidthExpression(expr, 1.7)).not.toBe(expr);
  });

  it('returns undefined for unsupported expressions or invalid factors', () => {
    expect(scaleRoadWidthExpression(18, 1.5)).toBeUndefined();
    expect(scaleRoadWidthExpression(['literal', 18], 1.5)).toBeUndefined();
    expect(scaleRoadWidthExpression(['interpolate', ['linear'], ['zoom'], 20, 18], 0)).toBeUndefined();
    expect(scaleRoadWidthExpression(['interpolate', ['linear'], ['zoom'], 20, 18], Number.NaN)).toBeUndefined();
  });
});
