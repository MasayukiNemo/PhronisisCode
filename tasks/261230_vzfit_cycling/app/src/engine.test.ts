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
