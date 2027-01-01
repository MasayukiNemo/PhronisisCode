import { describe, expect, it } from 'vitest';
import { MODEL } from './config';
import { RideEngine } from './engine';
import { buildRoute } from './route';

function shortRoute() {
  return buildRoute(
    [
      { lon: 139.7, lat: 35.0, ele: 0 },
      { lon: 139.7, lat: 35.003, ele: 0 },
    ],
    'brouter',
    'test',
  );
}

describe('RideEngine', () => {
  it('stays at rest without cadence', () => {
    const e = new RideEngine(shortRoute());
    for (let i = 0; i < 300; i++) e.update(MODEL.stepSec, 0);
    expect(e.v).toBe(0);
    expect(e.s).toBe(0);
    expect(e.finished).toBe(false);
  });

  it('accelerates with cadence, then finishes at the goal with stats', () => {
    const e = new RideEngine(shortRoute());
    for (let i = 0; i < 600; i++) e.update(MODEL.stepSec, 90);
    expect(e.cadence).toBeCloseTo(90, 0);
    expect(e.powerW).toBeCloseTo(180, 0);
    expect(e.v * 3.6).toBeGreaterThan(20);
    let guard = 0;
    while (!e.finished && guard < 4000) {
      e.update(MODEL.stepSec, 90);
      guard++;
    }
    expect(e.finished).toBe(true);
    expect(e.s).toBeCloseTo(e.route.total, 3);
    expect(e.averageSpeedKmh).toBeGreaterThan(20);
    expect(e.averageCadence).toBeGreaterThan(80);
    expect(e.maxSpeedKmh).toBeGreaterThanOrEqual(e.averageSpeedKmh * 0.9);
  });

  it('coasts down to a stop when cadence stops', () => {
    const e = new RideEngine(shortRoute());
    for (let i = 0; i < 300; i++) e.update(MODEL.stepSec, 90);
    const v0 = e.v;
    expect(v0).toBeGreaterThan(3);
    for (let i = 0; i < 400; i++) e.update(MODEL.stepSec, 0);
    expect(e.v).toBeLessThan(0.2);
  });

  it('uses the configured meters-per-revolution to scale flat speed', () => {
    const slow = new RideEngine(shortRoute(), 4.0);
    const fast = new RideEngine(shortRoute(), 8.0);
    for (let i = 0; i < 300; i++) {
      slow.update(MODEL.stepSec, 90);
      fast.update(MODEL.stepSec, 90);
    }
    // Flat equilibrium: 90rpm = 1.5 rev/s -> 6.0 m/s and 12.0 m/s.
    expect(slow.v).toBeCloseTo(6.0, 1);
    expect(fast.v).toBeCloseTo(12.0, 1);
  });

  it('drops cadence quickly and slows noticeably within a few seconds after pedaling stops', () => {
    const e = new RideEngine(shortRoute());
    for (let i = 0; i < 300; i++) e.update(MODEL.stepSec, 90);
    const v0 = e.v;
    for (let i = 0; i < 90; i++) e.update(MODEL.stepSec, 0); // 3 s of coasting
    expect(e.cadence).toBeLessThan(1);
    expect(e.v).toBeLessThan(v0 * 0.3);
  });

  it('snapshots and restores ride progress, refreshing derived state and cached position', () => {
    const route = shortRoute();
    const e = new RideEngine(route);
    for (let i = 0; i < 300; i++) e.update(MODEL.stepSec, 90);
    const state = e.snapshot();
    const p0 = e.position();
    expect(state.s).toBeGreaterThan(10);
    expect(state.v).toBeGreaterThan(3);
    expect(state.elapsed).toBeCloseTo(300 * MODEL.stepSec, 6);
    expect(state.maxV).toBeGreaterThanOrEqual(state.v);

    const r = new RideEngine(route);
    r.restore(state);
    expect(r.s).toBeCloseTo(state.s, 6);
    expect(r.v).toBeCloseTo(state.v, 6);
    expect(r.cadence).toBeCloseTo(state.cadence, 6);
    expect(r.elapsed).toBeCloseTo(state.elapsed, 6);
    expect(r.maxV).toBeCloseTo(state.maxV, 6);
    expect(r.finished).toBe(false);
    expect(r.powerW).toBeCloseTo(e.powerW, 6);
    expect(r.grade).toBeCloseTo(e.grade, 6);
    const restoredPos = r.position();
    expect(restoredPos.lat).toBeCloseTo(p0.lat, 6);
    expect(restoredPos.lon).toBeCloseTo(p0.lon, 6);
    expect(restoredPos).not.toBe(p0);

    // Out-of-range values are clamped rather than corrupting the engine.
    r.restore({ s: -50, v: 999, cadence: 9999, elapsed: -1, maxV: -5, cadenceSum: -3 });
    expect(r.s).toBe(0);
    expect(r.v).toBeLessThanOrEqual(MODEL.maxEqSpeedMps);
    expect(r.cadence).toBeLessThanOrEqual(240);
    expect(r.elapsed).toBe(0);
    expect(r.maxV).toBeGreaterThanOrEqual(r.v);
    expect(r.snapshot().cadenceSum).toBe(0);
    // Null/undefined snapshots are ignored safely (back to the start).
    r.restore(undefined);
    expect(r.s).toBe(0);
    expect(r.v).toBe(0);
    r.restore(null);
    expect(r.s).toBe(0);
    // Restoring exactly at the goal finishes on the next update.
    r.restore({ s: route.total, v: 0, cadence: 0, elapsed: 10, maxV: 5, cadenceSum: 100 });
    expect(r.finished).toBe(false);
    r.update(MODEL.stepSec, 0);
    expect(r.finished).toBe(true);
    expect(r.s).toBeCloseTo(route.total, 6);
  });

  it('does not finish an open-ended free-ride route at its current end', () => {
    const route = shortRoute();
    route.openEnded = true;
    const e = new RideEngine(route);
    for (let i = 0; i < 1500; i++) e.update(MODEL.stepSec, 90);
    expect(e.s).toBeCloseTo(route.total, 6);
    expect(e.finished).toBe(false);
    expect(e.v).toBe(0);
    // While parked at the end waiting for the next extension, keep time/cadence stats frozen.
    const elapsed = e.elapsed;
    const cadenceSum = e.snapshot().cadenceSum;
    const avgCadence = e.averageCadence;
    for (let i = 0; i < 300; i++) e.update(MODEL.stepSec, 90);
    expect(e.elapsed).toBeCloseTo(elapsed, 6);
    expect(e.snapshot().cadenceSum).toBeCloseTo(cadenceSum, 6);
    expect(e.averageCadence).toBeCloseTo(avgCadence, 6);
  });

  it('enables grade for free rides whose initial route is all at sea level', () => {
    const gradeRoute = buildRoute(
      [
        { lon: 139.7, lat: 35.0, ele: 0 },
        { lon: 139.7, lat: 35.003, ele: 0 },
      ],
      'free',
      'free',
    );
    const flat = new RideEngine(gradeRoute);
    const free = new RideEngine(gradeRoute);
    flat.update(MODEL.stepSec, 0);
    expect(flat.grade).toBe(0);
    free.setElevationAvailable(true);
    // Later route data (shared in place by free-ride extension) gains a hill.
    gradeRoute.points[1].ele = 30;
    free.update(MODEL.stepSec, 0);
    flat.update(MODEL.stepSec, 0);
    expect(free.grade).toBeGreaterThan(0);
    expect(flat.grade).toBe(0);
  });

  it('reuses the sampled position while s is unchanged and refreshes it after moving/reset', () => {
    const e = new RideEngine(shortRoute());
    const p0 = e.position();
    expect(e.position()).toBe(p0);
    for (let i = 0; i < 90; i++) e.update(MODEL.stepSec, 90);
    const p1 = e.position();
    expect(p1).not.toBe(p0);
    expect(p1.lat).toBeGreaterThan(p0.lat);
    e.reset();
    expect(e.position().lat).toBeCloseTo(p0.lat, 6);
  });
});
