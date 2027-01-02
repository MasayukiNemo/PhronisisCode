import { describe, expect, it } from 'vitest';
import {
  ROAD_WIDTH_SCALE,
  roadWidthFactor,
  scaleRoadWidthExpression,
} from './roadwidth';

describe('road width scaling', () => {
  it('widens every road class in ride view and keeps the hierarchy factors for major roads', () => {
    const all = ROAD_WIDTH_SCALE.allRoads;
    expect(all).toBe(3.5);
    expect(roadWidthFactor('road_trunk_primary')).toBeCloseTo(all * 1.7, 6);
    expect(roadWidthFactor('bridge_motorway')).toBeCloseTo(all * 1.7, 6);
    expect(roadWidthFactor('tunnel_trunk_primary_casing')).toBeCloseTo(all * 1.7, 6);
    expect(roadWidthFactor('road_secondary_tertiary')).toBeCloseTo(all * 1.6, 6);
    expect(roadWidthFactor('bridge_secondary_tertiary_casing')).toBeCloseTo(all * 1.6, 6);
    expect(roadWidthFactor('road_link')).toBeCloseTo(all * 1.4, 6);
    expect(roadWidthFactor('bridge_motorway_link_casing')).toBeCloseTo(all * 1.4, 6);
  });

  it('also doubles residential streets, service roads, paths and their casings', () => {
    expect(roadWidthFactor('road_minor')).toBe(ROAD_WIDTH_SCALE.allRoads);
    expect(roadWidthFactor('road_minor_casing')).toBe(ROAD_WIDTH_SCALE.allRoads);
    expect(roadWidthFactor('road_service_track')).toBe(ROAD_WIDTH_SCALE.allRoads);
    expect(roadWidthFactor('road_path_pedestrian')).toBe(ROAD_WIDTH_SCALE.allRoads);
    expect(roadWidthFactor('bridge_street')).toBe(ROAD_WIDTH_SCALE.allRoads);
    expect(roadWidthFactor('tunnel_minor')).toBe(ROAD_WIDTH_SCALE.allRoads);
  });

  it('leaves rail layers and non-road layers unchanged', () => {
    expect(roadWidthFactor('road_major_rail')).toBeNull();
    expect(roadWidthFactor('road_transit_rail_hatching')).toBeNull();
    expect(roadWidthFactor('bridge_major_rail')).toBeNull();
    expect(roadWidthFactor('route-line')).toBeNull();
    expect(roadWidthFactor('building-3d')).toBeNull();
  });

  it('scales only the zoom >= 18 stops of a Liberty line-width expression', () => {
    const expr = ['interpolate', ['exponential', 1.2], ['zoom'], 5, 0, 7, 1, 20, 18];
    const scaled = scaleRoadWidthExpression(expr, 3.4) as unknown[];
    expect(scaled[4]).toBe(0);
    expect(scaled[6]).toBe(1);
    expect(scaled[8]).toBe(61.2);
    expect(scaleRoadWidthExpression(expr, 3.4)).not.toBe(expr);
  });

  it('returns undefined for unsupported expressions or invalid factors', () => {
    expect(scaleRoadWidthExpression(18, 1.5)).toBeUndefined();
    expect(scaleRoadWidthExpression(['literal', 18], 1.5)).toBeUndefined();
    expect(scaleRoadWidthExpression(['interpolate', ['linear'], ['zoom'], 20, 18], 0)).toBeUndefined();
    expect(scaleRoadWidthExpression(['interpolate', ['linear'], ['zoom'], 20, 18], Number.NaN)).toBeUndefined();
  });
});
