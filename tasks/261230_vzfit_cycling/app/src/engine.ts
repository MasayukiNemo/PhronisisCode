import { DEVELOPMENT, MODEL } from './config';
import {
  advanceSpeed,
  equilibriumSpeedWithDevelopment,
  powerFromCadence,
} from './model';
import { gradeAt, pointAt, routeHasElevation, type RouteData, type RoutePoint } from './route';

/** Mutable ride progress needed to resume a saved ride exactly where it was. */
export interface RideEngineState {
  s: number;
  v: number;
  cadence: number;
  elapsed: number;
  maxV: number;
  cadenceSum: number;
}

/** Ride simulation: cadence in, distance along the route out. */
export class RideEngine {
  readonly route: RouteData;
  private hasElevation: boolean;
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
  private cachedPosRevision = -1;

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
    this.cachedPosRevision = -1;
    this.grade = gradeAt(this.route, 0, MODEL.gradeWindowM, MODEL.gradeClamp, this.hasElevation);
  }

  /** Enable/disable grade from route elevation (free ride with DEM can start at 0 m). */
  setElevationAvailable(available: boolean): void {
    if (this.hasElevation === available) return;
    this.hasElevation = available;
    this.grade = gradeAt(
      this.route,
      this.s,
      MODEL.gradeWindowM,
      MODEL.gradeClamp,
      this.hasElevation,
    );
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

    const prevS = this.s;
    this.s = Math.min(this.route.total, this.s + v * dt);
    const parkedOpenEnded =
      this.route.openEnded === true &&
      prevS >= this.route.total - 1e-6 &&
      this.s >= this.route.total - 1e-6;
    if (!parkedOpenEnded) {
      this.elapsed += dt;
      this.maxV = Math.max(this.maxV, v);
      this.cadenceSum += this.cadence * dt;
    }
    if (this.s >= this.route.total - 1e-6) {
      this.s = this.route.total;
      if (this.route.openEnded) {
        // Wait for the next free-ride extension; do not pretend to keep a speed while parked.
        this.v = 0;
      } else {
        this.finished = true;
      }
    }
  }

  /** Current ride progress for quick save (does not include derived/cached fields). */
  snapshot(): RideEngineState {
    return {
      s: this.s,
      v: this.v,
      cadence: this.cadence,
      elapsed: this.elapsed,
      maxV: this.maxV,
      cadenceSum: this.cadenceSum,
    };
  }

  /**
   * Resume from a saved snapshot. Invalid values are ignored/clamped; the route is never
   * replaced here. Speed and cadence are restored as-is so the next update continues naturally.
   * The route and developmentM are owned by the caller (this.route / this.developmentM);
   * restore() only restores ride progress and leaves those two as set by the caller.
   */
  restore(state?: Partial<RideEngineState> | null): void {
    const st = state && typeof state === 'object' ? state : {};
    const num = (v: unknown, fallback: number, lo: number, hi: number): number => {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
      return Math.max(lo, Math.min(hi, n));
    };
    this.s = num(st.s, 0, 0, this.route.total);
    this.v = num(st.v, 0, 0, MODEL.maxEqSpeedMps);
    this.cadence = num(st.cadence, 0, 0, 240);
    this.elapsed = num(st.elapsed, 0, 0, 1e9);
    this.maxV = Math.max(this.v, num(st.maxV, 0, 0, MODEL.maxEqSpeedMps));
    this.cadenceSum = num(st.cadenceSum, 0, 0, 1e12);
    this.powerW = powerFromCadence(this.cadence);
    this.grade = gradeAt(
      this.route,
      this.s,
      MODEL.gradeWindowM,
      MODEL.gradeClamp,
      this.hasElevation,
    );
    this.finished = false;
    this.cachedPos = null;
    this.cachedPosS = -1;
    this.cachedPosRevision = -1;
  }

  /** Cached per s while stopped/same frame: callers must treat the returned object as read-only. */
  position(): RoutePoint {
    const revision = this.route.revision ?? 0;
    if (this.cachedPos && this.cachedPosS === this.s && this.cachedPosRevision === revision) {
      return this.cachedPos;
    }
    this.cachedPosS = this.s;
    this.cachedPosRevision = revision;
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
