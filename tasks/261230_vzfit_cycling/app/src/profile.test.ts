import { describe, expect, it } from 'vitest';
import { createProfile, PROFILE_VERTICAL_GAIN } from './profile';
import { buildRoute } from './route';

function fakeSvg() {
  const attrs: Record<string, string> = {};
  let inner = '';
  const done = { setAttribute: (k: string, v: string) => void (attrs[`done.${k}`] = v) };
  const dot = { setAttribute: (k: string, v: string) => void (attrs[`dot.${k}`] = v) };
  const svg = {
    clientWidth: 1020,
    clientHeight: 100,
    setAttribute: (k: string, v: string) => void (attrs[k] = v),
    get innerHTML() {
      return inner;
    },
    set innerHTML(v: string) {
      inner = v;
    },
    querySelector: (sel: string) => (sel === '.profile-done' ? done : dot),
  };
  return { svg: svg as unknown as SVGSVGElement, attrs, getInner: () => inner };
}

function hillRoute() {
  return buildRoute(
    [
      { lon: 139.7, lat: 35.0, ele: 10 },
      { lon: 139.7, lat: 35.002, ele: 30 },
      { lon: 139.7, lat: 35.004, ele: 10 },
    ],
    'free',
    'フリー走行',
  );
}

function yOf(pts: string, idx: number): number {
  const token = pts.split(' ')[idx];
  return Number(token.split(',')[1]);
}

describe('createProfile', () => {
  it('keeps the legacy auto-fit when no terrain exaggeration is given', () => {
    const { svg, attrs, getInner } = fakeSvg();
    const route = hillRoute();
    const handle = createProfile(svg, route);
    expect(handle.minEle).toBe(10);
    expect(handle.maxEle).toBe(30);
    expect(attrs['aria-label']).toContain('10〜30m');
    expect(getInner()).toContain('profile-line');
    // Auto-fit stretches 10..30m across the padded chart height.
    const line = getInner().match(/profile-line" points="([^"]+)"/)?.[1] ?? '';
    expect(yOf(line, 0)).toBeCloseTo(88, 1);
    expect(yOf(line, 1)).toBeCloseTo(12, 1);
    expect(yOf(line, 2)).toBeCloseTo(88, 1);
  });

  it('links the free profile height to terrain exaggeration with a fixed span', () => {
    const route = hillRoute();
    const a = fakeSvg();
    const b = fakeSvg();
    const h05 = createProfile(a.svg, route, { spanM: route.total, terrainExaggeration: 0.5 });
    const h10 = createProfile(b.svg, route, { spanM: route.total, terrainExaggeration: 1.0 });
    expect(PROFILE_VERTICAL_GAIN).toBe(1);
    const lineA = a.getInner().match(/profile-line" points="([^"]+)"/)?.[1] ?? '';
    const lineB = b.getInner().match(/profile-line" points="([^"]+)"/)?.[1] ?? '';
    const ampA = Math.abs(yOf(lineA, 0) - yOf(lineA, 1));
    const ampB = Math.abs(yOf(lineB, 0) - yOf(lineB, 1));
    expect(ampA).toBeGreaterThan(0);
    expect(ampB).toBeCloseTo(ampA * 2, 0);
    expect(h05.minEle).toBe(10);
    expect(h10.maxEle).toBe(30);
  });

  it('shrinks only when the window would overflow the chart height', () => {
    const route = buildRoute(
      [
        { lon: 139.7, lat: 35.0, ele: 0 },
        { lon: 139.7, lat: 35.01, ele: 300 },
      ],
      'free',
      'フリー走行',
    );
    const { svg, getInner } = fakeSvg();
    const handle = createProfile(svg, route, { spanM: 500, terrainExaggeration: 1 });
    expect(handle.maxEle).toBe(300);
    const line = getInner().match(/profile-line" points="([^"]+)"/)?.[1] ?? '';
    const ys = line.trim().split(' ').map((p) => Number(p.split(',')[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(11.5);
    expect(Math.max(...ys)).toBeLessThanOrEqual(88.5);
  });

  it('moves the dot using the window span and clamps at both edges', () => {
    const route = hillRoute();
    const { svg, attrs } = fakeSvg();
    const handle = createProfile(svg, route, { spanM: 500, terrainExaggeration: 0.5 });
    handle.update(250);
    const cx = Number(attrs['dot.cx']);
    expect(cx).toBeGreaterThan(10);
    expect(cx).toBeLessThan(1010);
    handle.update(-50);
    expect(Number(attrs['dot.cx'])).toBe(10);
    handle.update(999);
    expect(Number(attrs['dot.cx'])).toBe(1010);
  });
});
