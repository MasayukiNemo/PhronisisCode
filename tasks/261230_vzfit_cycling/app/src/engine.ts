import { DEVELOPMENT, MODEL } from './config';
import {
  advanceSpeed,
  equilibriumSpeedWithDevelopment,
  powerFromCadence,
} from './model';
import { gradeAt, pointAt, routeHasElevation, type RouteData, type RoutePoint } from './route';

/** Ride simulation: cadence in, distance along the route out. */
export class RideEngine {
  readonly route: RouteData;
  private readonly hasElevation: boolean;
  s = 0;
  v = 0;
  cadence = 0;
  powerW = 0;
  grade = 0;
  elapsed = 0;
  finished = false;
  maxV = 0;
  /** Meters advanced per pedal revolution on flat ground (user setting). */
  developmentM: number;
  private cadenceSum = 0;
  /** Cached position for the current s so repeated per-frame callers reuse one sample. */
  private cachedPos: RoutePoint | null = null;
  private cachedPosS = -1;

  constructor(route: RouteData, developmentM: number = DEVELOPMENT.defaultM) {
    this.route = route;
    this.developmentM = developmentM;
    this.hasElevation = routeHasElevation(route);
    this.reset();
  }

  reset(): void {
    this.s = 0;
    this.v = 0;
    this.cadence = 0;
    this.powerW = 0;
    this.elapsed = 0;
    this.finished = false;
    this.maxV = 0;
    this.cadenceSum = 0;
    this.cachedPos = null;
    this.cachedPosS = -1;
    this.grade = gradeAt(this.route, 0, MODEL.gradeWindowM, MODEL.gradeClamp, this.hasElevation);
  }

  update(dt: number, rawCadenceRpm: number): void {
    if (this.finished) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    const raw = Number.isFinite(rawCadenceRpm)
      ? Math.max(0, Math.min(240, rawCadenceRpm))
      : 0;
    // Rise smoothly while pedaling, but fall quickly when pedaling stops so the ride
    // responds promptly instead of holding speed like a motorcycle.
    const tau = raw < this.cadence ? MODEL.cadenceDropTauSec : MODEL.cadenceEmaTauSec;
    const k = 1 - Math.exp(-dt / tau);
    this.cadence += (raw - this.cadence) * k;
    if (this.cadence < 0.05) this.cadence = 0;

    this.powerW = powerFromCadence(this.cadence);
    this.grade = gradeAt(this.route, this.s, MODEL.gradeWindowM, MODEL.gradeClamp, this.hasElevation);
    const vEq = equilibriumSpeedWithDevelopment(this.cadence, this.grade, this.developmentM);
    let v = advanceSpeed(this.v, vEq, dt);
    if (this.cadence < 1 && v < MODEL.stopSpeedMps) v = 0;
    this.v = v;

    this.s = Math.min(this.route.total, this.s + v * dt);
    this.elapsed += dt;
    this.maxV = Math.max(this.maxV, v);
    this.cadenceSum += this.cadence * dt;
    if (this.s >= this.route.total - 1e-6) {
      this.s = this.route.total;
      this.finished = true;
    }
  }

  /** Cached per s while stopped/same frame: callers must treat the returned object as read-only. */
  position(): RoutePoint {
    if (this.cachedPos && this.cachedPosS === this.s) return this.cachedPos;
    this.cachedPosS = this.s;
    this.cachedPos = pointAt(this.route, this.s);
    return this.cachedPos;
  }

  get averageCadence(): number {
    return this.elapsed > 0 ? this.cadenceSum / this.elapsed : 0;
  }

  get averageSpeedKmh(): number {
    return this.elapsed > 0 ? (this.s / this.elapsed) * 3.6 : 0;
  }

  get maxSpeedKmh(): number {
    return this.maxV * 3.6;
  }
}
