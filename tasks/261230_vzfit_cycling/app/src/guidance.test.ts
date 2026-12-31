import { describe, expect, it } from 'vitest';
import { buildRoute, type RouteData, type TrackPoint } from './route';
import {
  activeCue,
  buildRouteCues,
  classifyTurn,
  compassLabel,
  cueInstruction,
  cueSide,
  formatCueDistance,
  normalizeDeg,
  turnOntoRoad,
} from './guidance';

const LAT0 = 35.12;
const LON0 = 136.94;
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180);

interface Segment {
  bearing: number;
  length: number;
}

/** Dense synthetic route from bearing/length segments (4m steps) around the origin. */
function routeFromSegments(segments: Segment[], step = 4): RouteData {
  const pts: TrackPoint[] = [];
  let x = 0;
  let y = 0;
  const push = () => {
    pts.push({ lon: LON0 + x / M_PER_DEG_LON, lat: LAT0 + y / M_PER_DEG_LAT, ele: 0 });
  };
  push();
  for (const seg of segments) {
    const rad = (seg.bearing * Math.PI) / 180;
    const n = Math.max(1, Math.round(seg.length / step));
    for (let i = 0; i < n; i++) {
      const d = seg.length / n;
      x += Math.sin(rad) * d;
      y += Math.cos(rad) * d;
      push();
    }
  }
  return buildRoute(pts, 'scenario', 'test');
}

describe('compassLabel / bearing helpers', () => {
  it('maps bearings to 16 Japanese compass points', () => {
    expect(compassLabel(0)).toBe('北');
    expect(compassLabel(22.5)).toBe('北北東');
    expect(compassLabel(45)).toBe('北東');
    expect(compassLabel(90)).toBe('東');
    expect(compassLabel(135)).toBe('南東');
    expect(compassLabel(180)).toBe('南');
    expect(compassLabel(225)).toBe('南西');
    expect(compassLabel(270)).toBe('西');
    expect(compassLabel(315)).toBe('北西');
    expect(compassLabel(350)).toBe('北');
    expect(compassLabel(-45)).toBe('北西');
    expect(compassLabel(720 + 90)).toBe('東');
  });

  it('normalizes angle differences to (-180, 180]', () => {
    expect(normalizeDeg(370)).toBe(10);
    expect(normalizeDeg(-370)).toBe(-10);
    expect(normalizeDeg(180)).toBe(180);
    expect(normalizeDeg(-180)).toBe(180);
  });
});

describe('turn classification and labels', () => {
  it('classifies turns with 40 degree threshold and side', () => {
    expect(classifyTurn(39)).toBeNull();
    expect(classifyTurn(-39)).toBeNull();
    expect(classifyTurn(40)).toBe('slight-right');
    expect(classifyTurn(-54)).toBe('slight-left');
    expect(classifyTurn(55)).toBe('right');
    expect(classifyTurn(-100)).toBe('left');
    expect(classifyTurn(140)).toBe('sharp-right');
    expect(classifyTurn(-165)).toBe('sharp-left');
  });

  it('gives Japanese instructions and sides', () => {
    expect(cueInstruction('left')).toBe('左折');
    expect(cueInstruction('right')).toBe('右折');
    expect(cueInstruction('slight-left')).toBe('斜め左');
    expect(cueInstruction('sharp-right')).toBe('急な右折');
    expect(cueSide('left')).toBe('left');
    expect(cueSide('sharp-left')).toBe('left');
    expect(cueSide('right')).toBe('right');
    expect(cueSide('slight-right')).toBe('right');
  });

  it('formats distances in navigation style', () => {
    expect(formatCueDistance(0)).toBe('まもなく');
    expect(formatCueDistance(19.9)).toBe('まもなく');
    expect(formatCueDistance(20)).toBe('20m先');
    expect(formatCueDistance(46)).toBe('50m先');
    expect(formatCueDistance(100)).toBe('100m先');
    expect(formatCueDistance(140)).toBe('150m先');
    expect(formatCueDistance(224)).toBe('200m先');
    expect(formatCueDistance(250)).toBe('250m先');
  });
});

describe('buildRouteCues', () => {
  it('returns no cues for a straight route', () => {
    expect(buildRouteCues(routeFromSegments([{ bearing: 0, length: 200 }]))).toEqual([]);
  });

  it('detects a right angle right turn', () => {
    const cues = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 100 },
        { bearing: 90, length: 100 },
      ]),
    );
    expect(cues.length).toBe(1);
    expect(cues[0].kind).toBe('right');
    expect(cues[0].s).toBeGreaterThan(90);
    expect(cues[0].s).toBeLessThan(110);
    expect(cues[0].deltaDeg).toBeGreaterThan(75);
  });

  it('detects a left turn and a sharp turn', () => {
    const left = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 100 },
        { bearing: -90, length: 100 },
      ]),
    );
    expect(left.map((c) => c.kind)).toEqual(['left']);
    const sharp = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 100 },
        { bearing: 165, length: 100 },
      ]),
    );
    expect(sharp.map((c) => c.kind)).toEqual(['sharp-right']);
  });

  it('labels shallow diagonal turns as slight', () => {
    const cues = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 100 },
        { bearing: 45, length: 100 },
      ]),
    );
    expect(cues.map((c) => c.kind)).toEqual(['slight-right']);
  });

  it('ignores gentle bends and small wiggles', () => {
    const gentle = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 100 },
        { bearing: 20, length: 60 },
        { bearing: 40, length: 100 },
      ]),
    );
    expect(gentle).toEqual([]);
    const wiggle = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 80 },
        { bearing: 12, length: 30 },
        { bearing: 0, length: 80 },
      ]),
    );
    expect(wiggle).toEqual([]);
  });

  it('does not flag a smooth R30 curve as an intersection', () => {
    // 90 degrees around a 30m radius: 2m steps -> ~3.82 degrees per step.
    const segments: Segment[] = [];
    for (let i = 0; i < 24; i++) segments.push({ bearing: i * 3.82, length: 1.96 });
    segments.push({ bearing: 90, length: 60 });
    expect(buildRouteCues(routeFromSegments(segments, 2))).toEqual([]);
  });

  it('ignores turns too close to start or goal', () => {
    const startTurn = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 10 },
        { bearing: 90, length: 150 },
      ]),
    );
    expect(startTurn).toEqual([]);
    const goalTurn = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 150 },
        { bearing: 90, length: 12 },
      ]),
    );
    expect(goalTurn).toEqual([]);
  });

  it('keeps two opposite-direction turns 15m apart (staircase intersection)', () => {
    const cues = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 60 },
        { bearing: 90, length: 15 },
        { bearing: 0, length: 80 },
      ]),
    );
    expect(cues.map((c) => c.kind)).toEqual(['right', 'left']);
    expect(cues[0].s).toBeLessThan(cues[1].s);
    expect(cues[1].s - cues[0].s).toBeGreaterThan(8);
  });

  it('merges two same-direction corners closer than 12m into one maneuver', () => {
    const cues = buildRouteCues(
      routeFromSegments([
        { bearing: 0, length: 60 },
        { bearing: 90, length: 8 },
        { bearing: 180, length: 80 },
      ]),
    );
    expect(cues.length).toBe(1);
    expect(cues[0].kind).toBe('right');
  });
});

describe('turnOntoRoad', () => {
  it('names the road after the turn only when it differs from the one before', () => {
    expect(turnOntoRoad('関田名古屋線', '山手グリーンロード')).toBe('山手グリーンロード');
    expect(turnOntoRoad(null, '山手グリーンロード')).toBe('山手グリーンロード');
    expect(turnOntoRoad('関田名古屋線', '関田名古屋線')).toBeNull();
    expect(turnOntoRoad('関田名古屋線', null)).toBeNull();
    expect(turnOntoRoad(null, null)).toBeNull();
  });
});

describe('activeCue', () => {
  const cues = [
    { s: 100, deltaDeg: -90, kind: 'left' as const },
    { s: 400, deltaDeg: 90, kind: 'right' as const },
  ];

  it('returns the upcoming cue with distance along the route', () => {
    expect(activeCue(cues, 0)?.distanceM).toBe(100);
    expect(activeCue(cues, 0)?.index).toBe(0);
    expect(activeCue(cues, 60)?.distanceM).toBe(40);
    expect(activeCue(cues, 100)?.distanceM).toBe(0);
  });

  it('keeps the cue briefly after passing and then moves on', () => {
    expect(activeCue(cues, 103)?.index).toBe(0);
    expect(activeCue(cues, 105)).toBeNull();
  });

  it('respects the lookahead window', () => {
    expect(activeCue(cues, 120, 250)).toBeNull();
    expect(activeCue(cues, 120, 300)?.index).toBe(1);
    expect(activeCue([], 0)).toBeNull();
  });
});
