import { describe, expect, it } from 'vitest';
import { nagoyaTileCount } from './mapcache';

describe('mapcache', () => {
  it('keeps the Nagoya offline tile set within OpenFreeMap limits', () => {
    const count = nagoyaTileCount();
    expect(count).toBeGreaterThan(50);
    expect(count).toBeLessThanOrEqual(3000);
  });
});
