import { sampleAt, type RouteData } from './route';

export interface ProfileHandle {
  update(s: number): void;
}

/** Draws the elevation silhouette and a moving dot for the current position. */
export function createProfile(svg: SVGSVGElement, route: RouteData): ProfileHandle {
  const W = Math.max(320, Math.round(svg.clientWidth || 1000));
  const H = Math.max(60, Math.round(svg.clientHeight || 108));
  const padX = 10;
  const padY = 12;

  let min = Infinity;
  let max = -Infinity;
  for (const p of route.points) {
    if (p.ele < min) min = p.ele;
    if (p.ele > max) max = p.ele;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 10;
  }
  if (max - min < 5) {
    const mid = (max + min) / 2;
    min = mid - 2.5;
    max = mid + 2.5;
  }
  const span = Math.max(1e-6, route.total);
  const x = (s: number): number =>
    padX + (Math.max(0, Math.min(route.total, s)) / span) * (W - padX * 2);
  const y = (e: number): number => H - padY - ((e - min) / (max - min)) * (H - padY * 2);
  const pts = route.points
    .map((p, i) => `${x(route.cum[i]).toFixed(1)},${y(p.ele).toFixed(1)}`)
    .join(' ');

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML =
    `<polygon class="profile-area" points="${padX},${H - padY} ${pts} ${W - padX},${H - padY}"/>` +
    `<polyline class="profile-line" points="${pts}"/>` +
    `<line class="profile-done" x1="${padX}" y1="0" x2="${padX}" y2="${H}"/>` +
    `<circle class="profile-dot" r="6" cx="${padX}" cy="${H - padY}"/>`;

  const done = svg.querySelector<SVGLineElement>('.profile-done');
  const dot = svg.querySelector<SVGCircleElement>('.profile-dot');
  let lastS = -1;
  return {
    update(s: number) {
      if (s === lastS) return;
      lastS = s;
      const d = Math.max(0, Math.min(route.total, s));
      const e = sampleAt(route, d).ele;
      const cx = x(d).toFixed(1);
      const cy = y(e).toFixed(1);
      done?.setAttribute('x2', cx);
      dot?.setAttribute('cx', cx);
      dot?.setAttribute('cy', cy);
    },
  };
}
