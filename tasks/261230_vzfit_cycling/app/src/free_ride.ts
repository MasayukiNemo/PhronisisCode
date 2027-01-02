/**
 * Free ride (main-road auto tour) pure logic: local road graph built from loaded OpenMapTiles
 * transportation features, auto/branch path planning, route extension/replanning and
 * pad-optional cruise/cadence helpers.
 */
import { FREE_RIDE } from './config';
import {
  appendRoutePoints,
  bearingDeg,
  buildRoute,
  haversine,
  truncateRouteAt,
  type LonLat,
  type RouteData,
  type TrackPoint,
} from './route';

export interface RoadTileRef {
  z: number;
  x: number;
  y: number;
}

export type RoadFeatureLike = {
  id?: string | number;
  geometry?: { type?: string; coordinates?: unknown } | null;
  properties?: Record<string, unknown> | null;
  tile?: { z?: number; x?: number; y?: number } | null;
};

export type ElevationAt = (lon: number, lat: number) => number | null;

export interface GraphNode {
  id: number;
  lon: number;
  lat: number;
  /** Terrain elevation in meters (DEM) when free-ride DEM elevation is enabled; otherwise 0. */
  ele: number;
  /** False when DEM was unavailable at node creation (coordinate fallback is used instead of 0 m). */
  eleKnown: boolean;
  layer: number;
  brunnel: string;
  /** True when this node was a first/last point of at least one road line. */
  endpoint: boolean;
  edges: GraphEdge[];
}

export interface GraphEdge {
  key: string;
  from: number;
  to: number;
  /** Bearing when travelling from -> to. */
  bearing: number;
  lengthM: number;
  roadClass: string;
  classWeight: number;
  /** Reverse of a one-way edge: only usable as a last-resort turnaround. */
  restricted: boolean;
}

export type BranchDirection = 'auto' | 'left' | 'straight' | 'right';
export type TurnDirection = 'left' | 'straight' | 'right';

export interface BranchCandidate {
  edge: GraphEdge;
  deltaDeg: number;
  score: number;
  direction: TurnDirection;
}

export interface BranchOptions {
  candidates: BranchCandidate[];
  auto: BranchCandidate;
  left?: BranchCandidate;
  straight?: BranchCandidate;
  right?: BranchCandidate;
}

export interface BranchInfo extends BranchOptions {
  nodeId: number;
  s: number;
  distanceM: number;
  incomingBearing: number;
  chosenEdge: GraphEdge;
  chosenDirection: TurnDirection;
  chosenDeltaDeg: number;
  preference: BranchDirection;
}

export interface PlannedEdge {
  edge: GraphEdge;
  fromNode: number;
  toNode: number;
  startS: number;
  endS: number;
}

export type FreeExtendStatus =
  | 'ok'
  | 'waiting-tiles'
  | 'dead-end-uturn'
  | 'uturn-limit'
  | 'no-road'
  | 'not-started';

export interface FreeExtendResult {
  extended: boolean;
  edgesAdded: number;
  status: FreeExtendStatus;
  usedUturn: boolean;
}

export interface BranchChoiceResult {
  ok: boolean;
  changed: boolean;
  reason?: 'none' | 'locked' | 'no-route';
}

const CELL_LAT = 0.00005;
const CELL_LON = 0.00006;
const EDGE_CELL_LAT = 0.0008;
const EDGE_CELL_LON = 0.001;

interface Projection {
  t: number;
  lon: number;
  lat: number;
  distM: number;
}

function projectPointToSegment(
  lon: number,
  lat: number,
  aLon: number,
  aLat: number,
  bLon: number,
  bLat: number,
): Projection {
  const latRef = ((aLat + bLat) / 2) * (Math.PI / 180);
  const kx = 111320 * Math.max(0.05, Math.cos(latRef));
  const ky = 111320;
  const ax = aLon * kx;
  const ay = aLat * ky;
  const bx = bLon * kx;
  const by = bLat * ky;
  const px = lon * kx;
  const py = lat * ky;
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;
  const projLon = aLon + (bLon - aLon) * t;
  const projLat = aLat + (bLat - aLat) * t;
  return {
    t,
    lon: projLon,
    lat: projLat,
    distM: haversine(lon, lat, projLon, projLat),
  };
}

interface SegmentHit {
  t: number;
  u: number;
  lon: number;
  lat: number;
}

function segmentIntersection(
  aLon: number,
  aLat: number,
  bLon: number,
  bLat: number,
  cLon: number,
  cLat: number,
  dLon: number,
  dLat: number,
): SegmentHit | null {
  const rLon = bLon - aLon;
  const rLat = bLat - aLat;
  const sLon = dLon - cLon;
  const sLat = dLat - cLat;
  const denom = rLon * sLat - rLat * sLon;
  if (Math.abs(denom) < 1e-20) return null;
  const qLon = cLon - aLon;
  const qLat = cLat - aLat;
  const t = (qLon * sLat - qLat * sLon) / denom;
  const u = (qLon * rLat - qLat * rLon) / denom;
  if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
  return { t, u, lon: aLon + t * rLon, lat: aLat + t * rLat };
}

export function normalizeAngle(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function angleDeltaDeg(bearing: number, reference: number): number {
  // Positive = right (clockwise), negative = left.
  return normalizeAngle(bearing - reference);
}

export function turnDirection(deltaDeg: number): TurnDirection {
  if (deltaDeg < -10) return 'left';
  if (deltaDeg > 10) return 'right';
  return 'straight';
}

function normalizeLower(v: unknown): string {
  return typeof v === 'string' ? v.trim().toLowerCase() : '';
}

function parseNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function isNoValue(v: unknown): boolean {
  if (v === false || v === 0) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'no' || s === 'false' || s === '0';
  }
  return false;
}

function isTruthyFlag(v: unknown): boolean {
  if (v === true || v === 1) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes';
  }
  return false;
}

function nodePoint(node: GraphNode, fallbackEle = 0): TrackPoint {
  return { lon: node.lon, lat: node.lat, ele: node.eleKnown ? node.ele : fallbackEle };
}

function geometryLines(geometry: RoadFeatureLike['geometry']): Array<Array<[number, number]>> | null {
  if (!geometry) return null;
  if (geometry.type === 'LineString') {
    const coords = geometry.coordinates;
    if (!Array.isArray(coords)) return null;
    return [coords.map((c) => [Number(c?.[0]), Number(c?.[1])] as [number, number])];
  }
  if (geometry.type === 'MultiLineString') {
    const multi = geometry.coordinates;
    if (!Array.isArray(multi)) return null;
    const lines: Array<Array<[number, number]>> = [];
    for (const line of multi) {
      if (!Array.isArray(line)) continue;
      lines.push(line.map((c) => [Number(c?.[0]), Number(c?.[1])] as [number, number]));
    }
    return lines;
  }
  return null;
}

function featureSignature(f: RoadFeatureLike): string {
  const tile = f.tile;
  const tilePart =
    tile && typeof tile.z === 'number' && typeof tile.x === 'number' && typeof tile.y === 'number'
      ? `${tile.z}/${tile.x}/${tile.y}`
      : '';
  const idPart = f.id !== undefined && f.id !== null ? String(f.id) : '';
  const lines = geometryLines(f.geometry);
  if (!lines || lines.length === 0) return `${tilePart}|${idPart}|nogeom`;
  const first = lines[0]?.[0];
  const lastLine = lines[lines.length - 1];
  const last = lastLine?.[lastLine.length - 1];
  const count = lines.reduce((sum, line) => sum + line.length, 0);
  return `${tilePart}|${idPart}|${f.geometry?.type ?? ''}|${count}|${first?.[0]},${first?.[1]}|${last?.[0]},${last?.[1]}`;
}

/** Local graph of major roads (primary/secondary/tertiary/trunk), built incrementally. */
export class MainRoadGraph {
  constructor(private readonly elevationAt: ElevationAt | null = null) {}

  readonly nodes: GraphNode[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly edgeGrid = new Map<string, Set<GraphEdge>>();
  private readonly edgeByKey = new Map<string, GraphEdge>();
  private readonly processed = new Set<string>();
  private readonly tilesByZoom = new Map<number, Set<string>>();
  private edgeCountValue = 0;

  get edgeCount(): number {
    return this.edgeCountValue;
  }

  node(id: number): GraphNode {
    const n = this.nodes[id];
    if (!n) throw new Error(`グラフノードがありません: ${id}`);
    return n;
  }

  private markTile(tile: RoadTileRef): void {
    let set = this.tilesByZoom.get(tile.z);
    if (!set) {
      set = new Set<string>();
      this.tilesByZoom.set(tile.z, set);
    }
    set.add(`${tile.x}/${tile.y}`);
  }

  /** Mark fetched tiles as loaded even when they contain no major roads. */
  markTilesLoaded(tiles: readonly RoadTileRef[]): void {
    for (const tile of tiles) {
      if (
        tile &&
        Number.isFinite(tile.z) &&
        Number.isFinite(tile.x) &&
        Number.isFinite(tile.y)
      ) {
        this.markTile({ z: tile.z, x: tile.x, y: tile.y });
      }
    }
  }

  hasTile(z: number, x: number, y: number): boolean {
    return this.tilesByZoom.get(z)?.has(`${x}/${y}`) ?? false;
  }

  addFeatures(features: readonly RoadFeatureLike[]): number {
    const before = this.edgeCountValue;
    for (const f of features) {
      if (!f || !f.properties || !f.geometry) continue;
      const tile = f.tile;
      if (
        tile &&
        typeof tile.z === 'number' &&
        typeof tile.x === 'number' &&
        typeof tile.y === 'number'
      ) {
        this.markTile({ z: tile.z, x: tile.x, y: tile.y });
      }
      const sig = featureSignature(f);
      if (this.processed.has(sig)) continue;
      this.processed.add(sig);

      const lines = geometryLines(f.geometry);
      if (!lines) continue;
      const p = f.properties;
      const roadClass = normalizeLower(p.class);
      if (!FREE_RIDE.allowedClasses.includes(roadClass)) continue;
      if (isTruthyFlag(p.ramp)) continue;
      if (isNoValue(p.access) || isNoValue(p.bicycle)) continue;
      const brunnel = normalizeLower(p.brunnel);
      const layer = parseNum(p.layer, 0);
      let oneway = 0;
      if (isTruthyFlag(p.oneway)) oneway = 1;
      else if (p.oneway === -1 || p.oneway === '-1') oneway = -1;
      const weight = FREE_RIDE.classWeights[roadClass] ?? 1;

      for (const line of lines) {
        if (line.length < 2) continue;
        this.addLine(line, layer, brunnel, roadClass, weight, oneway);
      }
    }
    return this.edgeCountValue - before;
  }

  private addLine(
    line: Array<[number, number]>,
    layer: number,
    brunnel: string,
    roadClass: string,
    weight: number,
    oneway: number,
  ): void {
    let run: number[] = [];
    const flush = (): void => {
      if (run.length >= 2) {
        for (let i = 0; i + 1 < run.length; i++) {
          this.addSegmentWithSplits(run[i], run[i + 1], layer, brunnel, roadClass, weight, oneway);
        }
      }
      run = [];
    };
    for (let idx = 0; idx < line.length; idx++) {
      const lon = line[idx][0];
      const lat = line[idx][1];
      if (
        !Number.isFinite(lon) ||
        !Number.isFinite(lat) ||
        lon < -180 ||
        lon > 180 ||
        lat < -90 ||
        lat > 90
      ) {
        flush();
        continue;
      }
      const isEndpoint = idx === 0 || idx === line.length - 1;
      const id = this.resolveVertex(lon, lat, layer, brunnel, isEndpoint);
      if (run.length > 0 && run[run.length - 1] === id) continue;
      run.push(id);
    }
    flush();
  }

  private addSegmentWithSplits(
    startNode: number,
    endNode: number,
    layer: number,
    brunnel: string,
    roadClass: string,
    weight: number,
    oneway: number,
  ): void {
    if (startNode === endNode) return;
    const a = this.nodes[startNode];
    const b = this.nodes[endNode];
    if (haversine(a.lon, a.lat, b.lon, b.lat) < 0.1) return;
    const latPad = FREE_RIDE.nodeSnapM / 111320;
    const lonPad =
      FREE_RIDE.nodeSnapM / Math.max(1, 111320 * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));
    const candidates = this.edgesInBox(
      Math.min(a.lon, b.lon) - lonPad,
      Math.min(a.lat, b.lat) - latPad,
      Math.max(a.lon, b.lon) + lonPad,
      Math.max(a.lat, b.lat) + latPad,
    );
    const splits: Array<{ t: number; nodeId: number }> = [
      { t: 0, nodeId: startNode },
      { t: 1, nodeId: endNode },
    ];
    const existingNodeIds = new Set<number>();
    for (const edge of candidates) {
      if (this.edgeByKey.get(edge.key) !== edge) continue;
      existingNodeIds.add(edge.from);
      existingNodeIds.add(edge.to);
    }
    for (const id of existingNodeIds) {
      if (id === startNode || id === endNode) continue;
      const n = this.nodes[id];
      if (n.layer !== layer || n.brunnel !== brunnel) continue;
      const proj = projectPointToSegment(n.lon, n.lat, a.lon, a.lat, b.lon, b.lat);
      if (proj.t > 1e-5 && proj.t < 1 - 1e-5 && proj.distM <= FREE_RIDE.nodeSnapM) {
        splits.push({ t: proj.t, nodeId: id });
      }
    }
    for (const edge of candidates) {
      if (this.edgeByKey.get(edge.key) !== edge) continue;
      if (
        edge.from === startNode ||
        edge.to === startNode ||
        edge.from === endNode ||
        edge.to === endNode
      ) {
        continue;
      }
      const c = this.nodes[edge.from];
      const d = this.nodes[edge.to];
      if (
        c.layer !== layer ||
        d.layer !== layer ||
        c.brunnel !== brunnel ||
        d.brunnel !== brunnel
      ) {
        continue;
      }
      const hit = segmentIntersection(a.lon, a.lat, b.lon, b.lat, c.lon, c.lat, d.lon, d.lat);
      if (!hit) continue;
      const m = this.findOrCreateNode(hit.lon, hit.lat, layer, brunnel, false);
      if (m === startNode || m === endNode) continue;
      splits.push({ t: hit.t, nodeId: m });
      this.splitDirectedEdge(edge, m);
    }
    splits.sort((x, y) => x.t - y.t);
    const ordered: Array<{ t: number; nodeId: number }> = [];
    for (const s of splits) {
      const prev = ordered[ordered.length - 1];
      if (prev && (prev.nodeId === s.nodeId || Math.abs(prev.t - s.t) < 1e-7)) continue;
      ordered.push(s);
    }
    for (let i = 0; i + 1 < ordered.length; i++) {
      const from = ordered[i].nodeId;
      const to = ordered[i + 1].nodeId;
      if (from === to) continue;
      const na = this.nodes[from];
      const nb = this.nodes[to];
      const dist = haversine(na.lon, na.lat, nb.lon, nb.lat);
      if (dist < 0.1) continue;
      const br = bearingDeg(na.lon, na.lat, nb.lon, nb.lat);
      const back = (br + 180) % 360;
      if (oneway === 0) {
        this.addEdge(from, to, br, dist, roadClass, weight, false);
        this.addEdge(to, from, back, dist, roadClass, weight, false);
      } else if (oneway === 1) {
        this.addEdge(from, to, br, dist, roadClass, weight, false);
        this.addEdge(to, from, back, dist, roadClass, weight, true);
      } else {
        this.addEdge(to, from, back, dist, roadClass, weight, false);
        this.addEdge(from, to, br, dist, roadClass, weight, true);
      }
    }
  }

  private resolveVertex(
    lon: number,
    lat: number,
    layer: number,
    brunnel: string,
    isEndpoint: boolean,
  ): number {
    const existing = this.findNodeNear(lon, lat, layer, brunnel, isEndpoint);
    if (existing >= 0) {
      if (isEndpoint) this.nodes[existing].endpoint = true;
      return existing;
    }
    const edgeSnap = this.findEdgeSnapNode(lon, lat, layer, brunnel, isEndpoint);
    if (edgeSnap >= 0) return edgeSnap;
    return this.createNode(lon, lat, layer, brunnel, isEndpoint);
  }

  private findEdgeSnapNode(
    lon: number,
    lat: number,
    layer: number,
    brunnel: string,
    isEndpoint: boolean,
  ): number {
    const latPad = FREE_RIDE.nodeSnapM / 111320;
    const lonPad =
      FREE_RIDE.nodeSnapM / Math.max(0.05, 111320 * Math.cos((lat * Math.PI) / 180));
    const candidates = this.edgesInBox(
      lon - lonPad,
      lat - latPad,
      lon + lonPad,
      lat + latPad,
    );
    let best: { proj: Projection; edge: GraphEdge } | null = null;
    for (const edge of candidates) {
      if (this.edgeByKey.get(edge.key) !== edge) continue;
      const a = this.nodes[edge.from];
      const b = this.nodes[edge.to];
      if (a.layer !== layer || b.layer !== layer || a.brunnel !== brunnel || b.brunnel !== brunnel) {
        continue;
      }
      const proj = projectPointToSegment(lon, lat, a.lon, a.lat, b.lon, b.lat);
      if (proj.t <= 0.001 || proj.t >= 0.999) continue;
      if (proj.distM > FREE_RIDE.nodeSnapM) continue;
      if (!best || proj.distM < best.proj.distM) best = { proj, edge };
    }
    if (!best) return -1;
    const nodeId = this.findOrCreateNode(best.proj.lon, best.proj.lat, layer, brunnel, isEndpoint);
    this.splitDirectedEdge(best.edge, nodeId);
    const node = this.nodes[nodeId];
    const tinyLat = 0.5 / 111320;
    const tinyLon = 0.5 / Math.max(0.05, 111320 * Math.cos((node.lat * Math.PI) / 180));
    const nearEdges = this.edgesInBox(
      node.lon - tinyLon,
      node.lat - tinyLat,
      node.lon + tinyLon,
      node.lat + tinyLat,
    );
    for (const edge of nearEdges) {
      if (this.edgeByKey.get(edge.key) !== edge) continue;
      if (edge.from === nodeId || edge.to === nodeId) continue;
      const a = this.nodes[edge.from];
      const b = this.nodes[edge.to];
      if (a.layer !== layer || b.layer !== layer || a.brunnel !== brunnel || b.brunnel !== brunnel) {
        continue;
      }
      const proj = projectPointToSegment(node.lon, node.lat, a.lon, a.lat, b.lon, b.lat);
      if (proj.t <= 0.001 || proj.t >= 0.999) continue;
      if (proj.distM <= 0.5) this.splitDirectedEdge(edge, nodeId);
    }
    return nodeId;
  }

  private splitDirectedEdge(edge: GraphEdge, nodeId: number): boolean {
    if (this.edgeByKey.get(edge.key) !== edge) return false;
    if (edge.from === nodeId || edge.to === nodeId) return false;
    const a = this.nodes[edge.from];
    const m = this.nodes[nodeId];
    const b = this.nodes[edge.to];
    const l1 = haversine(a.lon, a.lat, m.lon, m.lat);
    const l2 = haversine(m.lon, m.lat, b.lon, b.lat);
    if (l1 < 0.1 || l2 < 0.1) return false;
    this.removeEdgeReference(edge);
    this.addEdge(
      edge.from,
      nodeId,
      bearingDeg(a.lon, a.lat, m.lon, m.lat),
      l1,
      edge.roadClass,
      edge.classWeight,
      edge.restricted,
    );
    this.addEdge(
      nodeId,
      edge.to,
      bearingDeg(m.lon, m.lat, b.lon, b.lat),
      l2,
      edge.roadClass,
      edge.classWeight,
      edge.restricted,
    );
    return true;
  }

  private removeEdgeReference(edge: GraphEdge): void {
    const fromNode = this.nodes[edge.from];
    const index = fromNode ? fromNode.edges.indexOf(edge) : -1;
    if (index >= 0) fromNode.edges.splice(index, 1);
    if (this.edgeByKey.get(edge.key) === edge) {
      this.edgeByKey.delete(edge.key);
      this.edgeCountValue--;
    }
    this.removeEdgeFromSpatial(edge);
  }

  private findNodeNear(
    lon: number,
    lat: number,
    layer: number,
    brunnel: string,
    isEndpoint: boolean,
  ): number {
    const cy = Math.floor(lat / CELL_LAT);
    const cx = Math.floor(lon / CELL_LON);
    let best = -1;
    let bestDist = Infinity;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.grid.get(`${cy + dy}:${cx + dx}`);
        if (!list) continue;
        for (const id of list) {
          const n = this.nodes[id];
          const dist = haversine(lon, lat, n.lon, n.lat);
          if (dist > FREE_RIDE.nodeSnapM) continue;
          const gradeSeparated = n.layer !== layer || n.brunnel !== brunnel;
          if (gradeSeparated) {
            // Only a shared endpoint (bridge approach etc.) may join across layers;
            // a crossing in the middle of two ways must stay grade-separated.
            // Tile geometry can offset a bridge endpoint from its approach by up to ~2.5m,
            // so use the normal vertex snap tolerance rather than the exact-only threshold.
            const sharedEndpoint = isEndpoint && n.endpoint && dist <= FREE_RIDE.nodeSnapM;
            if (!sharedEndpoint) continue;
          }
          if (dist < bestDist) {
            bestDist = dist;
            best = id;
          }
        }
      }
    }
    return best;
  }

  private createNode(
    lon: number,
    lat: number,
    layer: number,
    brunnel: string,
    isEndpoint: boolean,
  ): number {
    const cy = Math.floor(lat / CELL_LAT);
    const cx = Math.floor(lon / CELL_LON);
    const id = this.nodes.length;
    const sampled = this.elevationAt ? this.elevationAt(lon, lat) : 0;
    const eleKnown =
      !this.elevationAt || (sampled !== null && Number.isFinite(sampled));
    const node: GraphNode = {
      id,
      lon,
      lat,
      ele: eleKnown ? (sampled as number) : 0,
      eleKnown,
      layer,
      brunnel,
      endpoint: isEndpoint,
      edges: [],
    };
    this.nodes.push(node);
    const key = `${cy}:${cx}`;
    const list = this.grid.get(key);
    if (list) list.push(id);
    else this.grid.set(key, [id]);
    return id;
  }

  private findOrCreateNode(
    lon: number,
    lat: number,
    layer: number,
    brunnel: string,
    isEndpoint: boolean,
  ): number {
    const best = this.findNodeNear(lon, lat, layer, brunnel, isEndpoint);
    if (best >= 0) {
      if (isEndpoint) this.nodes[best].endpoint = true;
      return best;
    }
    return this.createNode(lon, lat, layer, brunnel, isEndpoint);
  }

  private addEdgeToSpatial(edge: GraphEdge): void {
    const a = this.nodes[edge.from];
    const b = this.nodes[edge.to];
    if (!a || !b) return;
    const minCy = Math.floor(Math.min(a.lat, b.lat) / EDGE_CELL_LAT);
    const maxCy = Math.floor(Math.max(a.lat, b.lat) / EDGE_CELL_LAT);
    const minCx = Math.floor(Math.min(a.lon, b.lon) / EDGE_CELL_LON);
    const maxCx = Math.floor(Math.max(a.lon, b.lon) / EDGE_CELL_LON);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cy}:${cx}`;
        let set = this.edgeGrid.get(key);
        if (!set) {
          set = new Set<GraphEdge>();
          this.edgeGrid.set(key, set);
        }
        set.add(edge);
      }
    }
  }

  private removeEdgeFromSpatial(edge: GraphEdge): void {
    const a = this.nodes[edge.from];
    const b = this.nodes[edge.to];
    if (!a || !b) return;
    const minCy = Math.floor(Math.min(a.lat, b.lat) / EDGE_CELL_LAT);
    const maxCy = Math.floor(Math.max(a.lat, b.lat) / EDGE_CELL_LAT);
    const minCx = Math.floor(Math.min(a.lon, b.lon) / EDGE_CELL_LON);
    const maxCx = Math.floor(Math.max(a.lon, b.lon) / EDGE_CELL_LON);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const key = `${cy}:${cx}`;
        const set = this.edgeGrid.get(key);
        if (!set) continue;
        set.delete(edge);
        if (set.size === 0) this.edgeGrid.delete(key);
      }
    }
  }

  private edgesInBox(
    minLon: number,
    minLat: number,
    maxLon: number,
    maxLat: number,
  ): GraphEdge[] {
    const out = new Set<GraphEdge>();
    const minCy = Math.floor(minLat / EDGE_CELL_LAT);
    const maxCy = Math.floor(maxLat / EDGE_CELL_LAT);
    const minCx = Math.floor(minLon / EDGE_CELL_LON);
    const maxCx = Math.floor(maxLon / EDGE_CELL_LON);
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const set = this.edgeGrid.get(`${cy}:${cx}`);
        if (!set) continue;
        for (const edge of set) out.add(edge);
      }
    }
    return Array.from(out);
  }

  private addEdge(
    from: number,
    to: number,
    bearing: number,
    lengthM: number,
    roadClass: string,
    classWeight: number,
    restricted: boolean,
  ): boolean {
    if (from === to) return false;
    const key = `${from}->${to}`;
    const existing = this.edgeByKey.get(key);
    if (existing) {
      if (existing.restricted && !restricted) existing.restricted = false;
      if (classWeight > existing.classWeight) {
        existing.classWeight = classWeight;
        existing.roadClass = roadClass;
      }
      return false;
    }
    const edge: GraphEdge = {
      key,
      from,
      to,
      bearing: normalizeAngle(bearing),
      lengthM,
      roadClass,
      classWeight,
      restricted,
    };
    this.edgeByKey.set(key, edge);
    this.nodes[from].edges.push(edge);
    this.edgeCountValue++;
    this.addEdgeToSpatial(edge);
    return true;
  }

  nearestNode(lon: number, lat: number, maxDistM = FREE_RIDE.startSnapM): number | null {
    let best: number | null = null;
    let bestDist = Infinity;
    for (const n of this.nodes) {
      const d = haversine(lon, lat, n.lon, n.lat);
      if (d > maxDistM || d >= bestDist) continue;
      if (n.edges.length === 0) continue;
      best = n.id;
      bestDist = d;
    }
    return best;
  }

  /** True when the node is close to an edge of the currently loaded tile set. */
  isAtFrontier(lon: number, lat: number): boolean {
    if (this.tilesByZoom.size === 0) return false;
    let zoom = -1;
    for (const z of this.tilesByZoom.keys()) if (z > zoom) zoom = z;
    const set = this.tilesByZoom.get(zoom);
    if (!set) return false;
    const n = 2 ** zoom;
    const fx = ((lon + 180) / 360) * n;
    const rad = (lat * Math.PI) / 180;
    const fy =
      ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return false;
    const tx = Math.floor(fx);
    const ty = Math.floor(fy);
    if (!set.has(`${tx}/${ty}`)) return true;
    const metersPerTile = (40075016.686 * Math.cos(rad)) / n;
    const margin = Math.max(
      0.02,
      Math.min(0.45, FREE_RIDE.frontierMarginM / Math.max(1, metersPerTile)),
    );
    const left = fx - tx;
    const right = tx + 1 - fx;
    const top = fy - ty;
    const bottom = ty + 1 - fy;
    if (left < margin && !set.has(`${tx - 1}/${ty}`)) return true;
    if (right < margin && !set.has(`${tx + 1}/${ty}`)) return true;
    if (top < margin && !set.has(`${tx}/${ty - 1}`)) return true;
    if (bottom < margin && !set.has(`${tx}/${ty + 1}`)) return true;
    return false;
  }

  private scoreCandidate(
    edge: GraphEdge,
    incomingBearing: number | null,
    deltaDeg: number,
  ): number {
    if (incomingBearing === null) {
      const northBias = 1 - Math.abs(normalizeAngle(edge.bearing)) / 180;
      return edge.classWeight + northBias * 0.2;
    }
    const straightness = Math.max(0, Math.cos((deltaDeg * Math.PI) / 180));
    const abs = Math.abs(deltaDeg);
    const penalty = abs > 120 ? -6 : abs > 90 ? -1.5 : 0;
    return edge.classWeight + straightness * FREE_RIDE.straightWeight + penalty;
  }

  forwardCandidates(
    nodeId: number,
    prevNodeId: number | null,
    incomingBearing: number | null,
  ): BranchCandidate[] {
    const node = this.node(nodeId);
    const out: BranchCandidate[] = [];
    for (const edge of node.edges) {
      if (edge.restricted) continue;
      if (prevNodeId !== null && edge.to === prevNodeId) continue;
      const delta =
        incomingBearing === null ? 0 : angleDeltaDeg(edge.bearing, incomingBearing);
      if (incomingBearing !== null && Math.abs(delta) > 150) continue;
      out.push({
        edge,
        deltaDeg: delta,
        score: this.scoreCandidate(edge, incomingBearing, delta),
        direction: turnDirection(delta),
      });
    }
    out.sort((a, b) => b.score - a.score || Math.abs(a.deltaDeg) - Math.abs(b.deltaDeg));
    return out;
  }

  branchOptions(
    nodeId: number,
    prevNodeId: number,
    incomingBearing: number,
  ): BranchOptions | null {
    const candidates = this.forwardCandidates(nodeId, prevNodeId, incomingBearing);
    if (candidates.length === 0) return null;
    const auto = candidates[0];
    const left = candidates.find((c) => c.direction === 'left');
    const straight = candidates.find((c) => c.direction === 'straight');
    const right = candidates.find((c) => c.direction === 'right');
    return { candidates, auto, left, straight, right };
  }

  /** Pick a normal forward edge according to auto or an explicit left/straight/right preference. */
  chooseForward(
    nodeId: number,
    prevNodeId: number | null,
    incomingBearing: number | null,
    preference: BranchDirection,
  ): GraphEdge | null {
    const candidates = this.forwardCandidates(nodeId, prevNodeId, incomingBearing);
    if (candidates.length === 0) return null;
    if (preference === 'left') {
      return candidates.find((c) => c.direction === 'left')?.edge ?? null;
    }
    if (preference === 'straight') {
      return candidates.find((c) => c.direction === 'straight')?.edge ?? null;
    }
    if (preference === 'right') {
      return candidates.find((c) => c.direction === 'right')?.edge ?? null;
    }
    return candidates[0].edge;
  }

  /** Edge back to the previous node (turnaround), including reverse of a one-way as fallback. */
  uturnEdge(nodeId: number, prevNodeId: number | null): GraphEdge | null {
    if (prevNodeId === null) return null;
    const node = this.node(nodeId);
    const back = node.edges.find((e) => e.to === prevNodeId);
    return back ?? null;
  }

  stats(): { nodes: number; edges: number } {
    return { nodes: this.nodes.length, edges: this.edgeCountValue };
  }
}

function segmentKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export class FreeRider {
  readonly graph: MainRoadGraph;
  private routeData: RouteData | null = null;
  private pathEdges: PlannedEdge[] = [];
  private readonly choiceByNode = new Map<number, BranchDirection>();
  /** Undirected road segments already present in the planned/ridden path. */
  private readonly traversedSegments = new Set<string>();
  /** Explicit tile fetches already merged into the graph (avoids re-processing 9 tiles/sec). */
  private readonly processedTileKeys = new Set<string>();
  /** Turnaround count per dead-end node; survives segment exploration resets. */
  private readonly uturnCountByNode = new Map<number, number>();
  private uturnStreak = 0;
  private uturnBlocked = false;

  private readonly elevationAt: ElevationAt | null;

  constructor(
    private readonly startPoint: LonLat,
    private readonly startSnapM = FREE_RIDE.startSnapM,
    elevationAt: ElevationAt | null = null,
  ) {
    this.elevationAt = elevationAt;
    this.graph = new MainRoadGraph(elevationAt);
  }

  get route(): RouteData | null {
    return this.routeData;
  }

  /** Resolve elevation at append time; missing DEM falls back to the previous point (no 0 m cliff). */
  private pointForNode(node: GraphNode, fallbackEle = 0): TrackPoint {
    if (this.elevationAt) {
      const sampled = this.elevationAt(node.lon, node.lat);
      if (sampled !== null && Number.isFinite(sampled)) {
        node.ele = sampled;
        node.eleKnown = true;
      }
    }
    return nodePoint(node, fallbackEle);
  }

  /** True when the planned path turns by at least minDeg at a vertex crossed in (fromS, toS]. */
  crossedTurnBetween(fromS: number, toS: number, minDeg = 35): boolean {
    if (this.pathEdges.length < 2 || !(toS > fromS)) return false;
    for (let i = 0; i + 1 < this.pathEdges.length; i++) {
      const a = this.pathEdges[i];
      const b = this.pathEdges[i + 1];
      if (a.toNode !== b.fromNode) continue;
      const at = a.endS;
      if (!(at > fromS + 1e-6 && at <= toS + 1e-6)) continue;
      let delta = Math.abs(b.edge.bearing - a.edge.bearing) % 360;
      if (delta > 180) delta = 360 - delta;
      if (delta >= minDeg) return true;
    }
    return false;
  }

  get plannedEdges(): readonly PlannedEdge[] {
    return this.pathEdges;
  }

  addRoadFeatures(
    features: readonly RoadFeatureLike[],
    loadedTiles: readonly RoadTileRef[] = [],
  ): number {
    this.graph.markTilesLoaded(loadedTiles);
    const fresh: RoadFeatureLike[] = [];
    const newTileKeys = new Set<string>();
    for (const f of features) {
      const tile = f?.tile;
      if (
        tile &&
        typeof tile.z === 'number' &&
        typeof tile.x === 'number' &&
        typeof tile.y === 'number'
      ) {
        const key = `${tile.z}/${tile.x}/${tile.y}`;
        if (this.processedTileKeys.has(key)) continue;
        newTileKeys.add(key);
      }
      fresh.push(f);
    }
    const added = this.graph.addFeatures(fresh);
    for (const key of newTileKeys) this.processedTileKeys.add(key);
    // Only resume a parked uturn-limit once new roads arrive; do not reset the cap while
    // the rider is actively bouncing between dead ends.
    if (added > 0 && this.uturnBlocked) {
      this.uturnStreak = 0;
      this.uturnCountByNode.clear();
      this.uturnBlocked = false;
    }
    return added;
  }

  /** Build the initial open-ended route from the nearest major-road node. */
  start(lookaheadM: number = FREE_RIDE.planAheadM, minDistanceM = 0): boolean {
    if (this.routeData) return true;
    const nodeId = this.graph.nearestNode(
      this.startPoint.lon,
      this.startPoint.lat,
      this.startSnapM,
    );
    if (nodeId === null) return false;

    const points: TrackPoint[] = [this.pointForNode(this.graph.node(nodeId))];
    const edges: Array<{ edge: GraphEdge; fromNode: number; toNode: number }> = [];
    let current = nodeId;
    let prevNode: number | null = null;
    let incomingBearing: number | null = null;
    let distance = 0;
    for (let step = 0; step < FREE_RIDE.maxEdgesPerExtend; step++) {
      const edge = this.graph.chooseForward(current, prevNode, incomingBearing, 'auto');
      if (!edge) break;
      const toNode = edge.to;
      const dest = this.graph.node(toNode);
      points.push(this.pointForNode(dest, points[points.length - 1].ele));
      edges.push({ edge, fromNode: current, toNode });
      distance += edge.lengthM;
      prevNode = current;
      incomingBearing = edge.bearing;
      current = toNode;
      if (distance >= lookaheadM) break;
    }
    if (edges.length === 0) return false;
    let route: RouteData;
    try {
      route = buildRoute(points, 'free', 'フリー走行');
    } catch {
      return false;
    }
    if (route.total < minDistanceM) return false;
    route.openEnded = true;
    route.elevationFetched = this.elevationAt !== null;
    this.routeData = route;
    this.traversedSegments.clear();
    this.pathEdges = edges.map((item, index) => {
      this.traversedSegments.add(segmentKey(item.fromNode, item.toNode));
      return {
        edge: item.edge,
        fromNode: item.fromNode,
        toNode: item.toNode,
        startS: route.cum[index],
        endS: route.cum[index + 1],
      };
    });
    this.uturnStreak = 0;
    this.uturnCountByNode.clear();
    this.uturnBlocked = false;
    return true;
  }

  private appendEdge(
    edge: GraphEdge,
    fromNode: number,
    toNode: number,
  ): { planned: PlannedEdge; newSegment: boolean } {
    const route = this.routeData;
    if (!route) throw new Error('フリー走行が開始されていません');
    const startS = route.total;
    const fallbackEle = route.points[route.points.length - 1]?.ele ?? 0;
    appendRoutePoints(route, [this.pointForNode(this.graph.node(toNode), fallbackEle)]);
    const endS = route.total;
    const planned: PlannedEdge = { edge, fromNode, toNode, startS, endS };
    this.pathEdges.push(planned);
    const key = segmentKey(fromNode, toNode);
    const newSegment = !this.traversedSegments.has(key);
    if (newSegment) {
      this.traversedSegments.add(key);
      this.uturnStreak = 0;
    }
    return { planned, newSegment };
  }

  extendIfNeeded(
    currentS: number,
    lookaheadM: number = FREE_RIDE.planAheadM,
  ): FreeExtendResult {
    const route = this.routeData;
    if (!route) return { extended: false, edgesAdded: 0, status: 'not-started', usedUturn: false };
    let edgesAdded = 0;
    let usedUturn = false;
    let status: FreeExtendStatus = 'ok';
    let steps = 0;
    while (route.total - currentS < lookaheadM) {
      if (this.pathEdges.length === 0) {
        status = 'no-road';
        break;
      }
      if (steps >= FREE_RIDE.maxEdgesPerExtend) break;
      steps++;
      const last = this.pathEdges[this.pathEdges.length - 1];
      const current = last.toNode;
      const prevNode = last.fromNode;
      const incomingBearing = last.edge.bearing;
      const preference = this.choiceByNode.get(current) ?? 'auto';
      const candidates = this.graph.forwardCandidates(current, prevNode, incomingBearing);
      let edge: GraphEdge | null = null;
      if (preference === 'left') edge = candidates.find((c) => c.direction === 'left')?.edge ?? null;
      else if (preference === 'straight') edge = candidates.find((c) => c.direction === 'straight')?.edge ?? null;
      else if (preference === 'right') edge = candidates.find((c) => c.direction === 'right')?.edge ?? null;
      if (!edge) edge = candidates[0]?.edge ?? null;
      let uturn = false;
      if (!edge) {
        const node = this.graph.node(current);
        // An unloaded tile edge is never turned around automatically: wait for map tiles.
        if (this.graph.isAtFrontier(node.lon, node.lat)) {
          status = edgesAdded > 0 ? 'ok' : 'waiting-tiles';
          break;
        }
        edge = this.graph.uturnEdge(current, prevNode);
        if (!edge) {
          status = 'no-road';
          break;
        }
        const nodeUturns = this.uturnCountByNode.get(current) ?? 0;
        if (this.uturnStreak >= FREE_RIDE.uturnCap || nodeUturns >= FREE_RIDE.uturnNodeCap) {
          status = 'uturn-limit';
          break;
        }
        this.uturnCountByNode.set(current, nodeUturns + 1);
        uturn = true;
      }
      if (uturn) usedUturn = true;
      const { newSegment } = this.appendEdge(edge, current, edge.to);
      if (uturn) {
        // A U-turn only counts when it retraces an already traversed segment. Arriving on
        // a fresh segment was progress and reset the streak in appendEdge.
        this.uturnStreak = newSegment ? 1 : this.uturnStreak + 1;
      }
      edgesAdded++;
    }
    if (usedUturn && edgesAdded > 0 && status === 'ok') status = 'dead-end-uturn';
    this.uturnBlocked = status === 'uturn-limit';
    return { extended: edgesAdded > 0, edgesAdded, status, usedUturn };
  }

  nextBranch(currentS: number): BranchInfo | null {
    const route = this.routeData;
    if (!route) return null;
    for (let i = 0; i + 1 < this.pathEdges.length; i++) {
      const incoming = this.pathEdges[i];
      const s = incoming.endS;
      if (s <= currentS + 0.5) continue;
      const options = this.graph.branchOptions(
        incoming.toNode,
        incoming.fromNode,
        incoming.edge.bearing,
      );
      if (!options || options.candidates.length < 2) continue;
      const nextEdge = this.pathEdges[i + 1].edge;
      const chosen =
        options.candidates.find((c) => c.edge.key === nextEdge.key) ?? options.auto;
      const preference = this.choiceByNode.get(incoming.toNode) ?? 'auto';
      return {
        ...options,
        nodeId: incoming.toNode,
        s,
        distanceM: Math.max(0, s - currentS),
        incomingBearing: incoming.edge.bearing,
        chosenEdge: chosen.edge,
        chosenDirection: chosen.direction,
        chosenDeltaDeg: chosen.deltaDeg,
        preference,
      };
    }
    return null;
  }

  chooseBranch(currentS: number, direction: BranchDirection): BranchChoiceResult {
    const route = this.routeData;
    if (!route) return { ok: false, changed: false, reason: 'none' };
    const info = this.nextBranch(currentS);
    if (!info) return { ok: false, changed: false, reason: 'none' };
    if (info.distanceM <= FREE_RIDE.branchLockM) {
      return { ok: false, changed: false, reason: 'locked' };
    }
    if (info.preference === direction) return { ok: true, changed: false };
    if (direction === 'left' && !info.left) {
      return { ok: false, changed: false, reason: 'no-route' };
    }
    if (direction === 'straight' && !info.straight) {
      return { ok: false, changed: false, reason: 'no-route' };
    }
    if (direction === 'right' && !info.right) {
      return { ok: false, changed: false, reason: 'no-route' };
    }
    const nextEdges = this.pathEdges.filter((e) => e.endS <= info.s + 0.05);
    if (
      nextEdges.length === 0 ||
      nextEdges[nextEdges.length - 1].toNode !== info.nodeId
    ) {
      return { ok: false, changed: false, reason: 'none' };
    }
    truncateRouteAt(route, info.s);
    if (direction === 'auto') this.choiceByNode.delete(info.nodeId);
    else this.choiceByNode.set(info.nodeId, direction);
    this.pathEdges = nextEdges;
    this.traversedSegments.clear();
    for (const planned of nextEdges) {
      this.traversedSegments.add(segmentKey(planned.fromNode, planned.toNode));
    }
    this.uturnStreak = 0;
    this.uturnCountByNode.clear();
    this.uturnBlocked = false;
    this.extendIfNeeded(currentS, FREE_RIDE.planAheadM);
    return { ok: true, changed: true };
  }
}

export type FreeCadenceMode = 'cruise' | 'manual' | 'sensor' | 'brake' | 'off';

export interface FreeCadenceResult {
  cadence: number;
  mode: FreeCadenceMode;
}

export function resolveFreeCadence(input: {
  rawRpm: number;
  sensorConnected: boolean;
  cruiseEnabled: boolean;
  brake: boolean;
}): FreeCadenceResult {
  const raw = Number.isFinite(input.rawRpm) ? Math.max(0, input.rawRpm) : 0;
  if (input.brake) return { cadence: 0, mode: 'brake' };
  if (input.sensorConnected) return { cadence: raw, mode: 'sensor' };
  if (raw > FREE_RIDE.manualThresholdRpm) return { cadence: raw, mode: 'manual' };
  if (input.cruiseEnabled) return { cadence: FREE_RIDE.autoCadenceRpm, mode: 'cruise' };
  return { cadence: 0, mode: 'off' };
}

export interface FreeHintInput {
  paused: boolean;
  flashText: string;
  branch: BranchInfo | null;
  waitHint: string;
  waitVisible: boolean;
  sensorConnected: boolean;
  hasStandardPad: boolean;
  hasPad: boolean;
  cruiseEnabled: boolean;
}

export function freeBranchAutoLabel(branch: Pick<BranchInfo, 'auto'>): string {
  if (branch.auto.direction === 'left') return '左へ';
  if (branch.auto.direction === 'right') return '右へ';
  return '直進';
}

/** Bottom hint text for free ride (pure so every input/pad state can be tested). */
export function freeHintText(input: FreeHintInput): string {
  if (input.paused) return '一時停止中';
  if (input.flashText) return input.flashText;
  const branch = input.branch;
  if (branch && branch.distanceM <= FREE_RIDE.branchPromptM) {
    const dist =
      branch.distanceM <= FREE_RIDE.branchLockM
        ? 'まもなく'
        : `あと${Math.max(10, Math.round(branch.distanceM / 10) * 10)}m`;
    if (branch.preference === 'left') return `${dist} 左へ（選択中）｜↓ / X でおまかせ`;
    if (branch.preference === 'straight') return `${dist} 直進（選択中）｜↓ / X でおまかせ`;
    if (branch.preference === 'right') return `${dist} 右へ（選択中）｜↓ / X でおまかせ`;
    const opts: string[] = [];
    if (branch.left) opts.push('← 左');
    if (branch.straight) opts.push('↑ 直進');
    if (branch.right) opts.push('→ 右');
    const optText = opts.length > 0 ? `｜${opts.join(' / ')}` : '';
    return `${dist} 分岐: おまかせ（${freeBranchAutoLabel(branch)}）${optText}`;
  }
  if (branch && branch.preference !== 'auto') {
    const label =
      branch.preference === 'left' ? '左' : branch.preference === 'right' ? '右' : '直進';
    return `次の分岐は${label}を選択中（あと${Math.max(10, Math.round(branch.distanceM / 10) * 10)}m）`;
  }
  if (input.waitVisible && input.waitHint) return input.waitHint;
  if (input.sensorConnected) {
    return `フリー走行｜← → 分岐｜↑ 直進｜${input.hasStandardPad ? 'Start 一時停止' : 'Space 一時停止'}`;
  }
  if (!input.cruiseEnabled) {
    if (input.hasStandardPad) {
      return '↑ / A でペダル｜← → 分岐｜十字上 直進｜X おまかせ｜Y オートクルーズ｜B ブレーキ｜Start 一時停止';
    }
    if (input.hasPad) {
      return '↑ でペダル｜← → 分岐｜C オートクルーズ｜Space 一時停止（パッドはキーボードで操作）';
    }
    return '↑ でペダル｜← → 分岐｜C オートクルーズ｜B ブレーキ｜Space 一時停止';
  }
  if (input.hasStandardPad) {
    return 'オートクルーズ中｜← → 分岐｜十字上 直進｜Y 切替｜B ブレーキ｜Start 一時停止';
  }
  if (input.hasPad) {
    return 'オートクルーズ中｜← → 分岐｜C 切替｜Space 一時停止（パッドはキーボードで操作）';
  }
  return 'オートクルーズ中｜← → 分岐｜C 切替｜B ブレーキ｜Space 一時停止';
}

export interface PadControlMemory {
  leftLatched: boolean;
  rightLatched: boolean;
  straightLatched: boolean;
  autoHeld: boolean;
  cruiseHeld: boolean;
  pauseHeld: boolean;
}

export function createPadControlMemory(): PadControlMemory {
  return {
    leftLatched: false,
    rightLatched: false,
    straightLatched: false,
    autoHeld: false,
    cruiseHeld: false,
    pauseHeld: false,
  };
}

export interface FreePadReading {
  left: boolean;
  straight: boolean;
  right: boolean;
  auto: boolean;
  cruiseToggle: boolean;
  brake: boolean;
  pause: boolean;
  hasPad: boolean;
  hasStandard: boolean;
}

/** Read optional free-ride controls from a standard-mapping gamepad (50ms poll by caller). */
export function readFreePad(
  pads: ArrayLike<Gamepad | null | undefined>,
  memory: PadControlMemory,
): FreePadReading {
  let standard: Gamepad | null = null;
  let hasPad = false;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (!pad) continue;
    hasPad = true;
    if (!standard && pad.mapping === 'standard' && pad.buttons.length >= 10) {
      standard = pad;
    }
  }
  if (!standard) {
    memory.leftLatched = false;
    memory.rightLatched = false;
    memory.straightLatched = false;
    memory.autoHeld = false;
    memory.cruiseHeld = false;
    memory.pauseHeld = false;
    return {
      left: false,
      straight: false,
      right: false,
      auto: false,
      cruiseToggle: false,
      brake: false,
      pause: false,
      hasPad,
      hasStandard: false,
    };
  }
  const pressed = (i: number): boolean => Boolean(standard.buttons[i]?.pressed);
  const axis = standard.axes[0] ?? 0;
  const axisY = standard.axes[1] ?? 0;
  const leftHeld = axis <= -0.6 || pressed(14);
  const rightHeld = axis >= 0.6 || pressed(15);
  // On diagonal stick input, left/right wins over up so steering is never read as straight.
  const straightHeld = !leftHeld && !rightHeld && (axisY <= -0.6 || pressed(12));
  let left = false;
  let straight = false;
  let right = false;
  if (leftHeld && !memory.leftLatched) {
    left = true;
    memory.leftLatched = true;
  } else if (axis > -0.25 && !pressed(14)) {
    memory.leftLatched = false;
  }
  if (straightHeld && !memory.straightLatched) {
    straight = true;
    memory.straightLatched = true;
  } else if (axisY > -0.25 && !pressed(12)) {
    memory.straightLatched = false;
  }
  if (rightHeld && !memory.rightLatched) {
    right = true;
    memory.rightLatched = true;
  } else if (axis < 0.25 && !pressed(15)) {
    memory.rightLatched = false;
  }
  const autoPressed = pressed(2) || pressed(13);
  const auto = autoPressed && !memory.autoHeld;
  memory.autoHeld = autoPressed;
  const cruisePressed = pressed(3);
  const cruiseToggle = cruisePressed && !memory.cruiseHeld;
  memory.cruiseHeld = cruisePressed;
  const pausePressed = pressed(9);
  const pause = pausePressed && !memory.pauseHeld;
  memory.pauseHeld = pausePressed;
  return {
    left,
    straight,
    right,
    auto,
    cruiseToggle,
    brake: pressed(1),
    pause,
    hasPad: true,
    hasStandard: true,
  };
}
