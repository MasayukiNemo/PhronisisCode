import { describe, expect, it } from 'vitest';
import { FREE_RIDE } from './config';
import {
  FREE_PROFILE_SPAN_M,
  freeProfileWindowAt,
  initialFreeProfileWindow,
  nextFreeProfileWindow,
} from './free_profile';

describe('free-ride profile window', () => {
  it('uses a fixed 500 m span in the steady state', () => {
    expect(FREE_PROFILE_SPAN_M).toBe(500);
    expect(freeProfileWindowAt(1200, 600)).toEqual({ fromS: 450, toS: 950 });
    expect(freeProfileWindowAt(1200, 100)).toEqual({ fromS: 0, toS: 500 });
  });

  it('clips the initial window when the planned route is still short', () => {
    const start = initialFreeProfileWindow(620, 0);
    expect(start).toEqual({ fromS: 0, toS: 500 });
    const short = initialFreeProfileWindow(250, 0);
    expect(short).toEqual({ fromS: 0, toS: 250 });
    expect(initialFreeProfileWindow(0, 0)).toBeNull();
    expect(freeProfileWindowAt(400, 0, true)).toBeNull();
  });

  it('advances only when the cursor reaches the right edge and enough route is planned', () => {
    const current = { fromS: 0, toS: 500 };
    // well before the right edge: keep the same window
    expect(nextFreeProfileWindow(current, 1000, 300)).toBeNull();
    // at the right edge but not enough planned road ahead: keep it
    expect(nextFreeProfileWindow(current, 700, 497)).toBeNull();
    // at the right edge with enough road: fixed-span window anchored to the rider
    expect(nextFreeProfileWindow(current, 900, 497)).toEqual({ fromS: 347, toS: 847 });
    // moving further inside the newly anchored window: no repeated redraw
    const next = { fromS: 347, toS: 847 };
    expect(nextFreeProfileWindow(next, 1300, 600)).toBeNull();
    expect(nextFreeProfileWindow(next, 1300, 846)).toEqual({ fromS: 696, toS: 1196 });
  });

  it('keeps the window within the route at the far end and clamps at start', () => {
    const nearEnd = freeProfileWindowAt(1400, 1250, false);
    expect(nearEnd).toEqual({ fromS: 1100, toS: 1400 });
    expect(freeProfileWindowAt(1400, 2000, false)).toEqual({ fromS: 1250, toS: 1400 });
    expect(freeProfileWindowAt(1400, -50, false)).toEqual({ fromS: 0, toS: 500 });
    expect(FREE_RIDE.profileAfterM).toBe(350);
  });
});
