export const MODEL = {
  pRefW: 200,
  refCadenceRpm: 100,
  maxCadenceRpm: 160,
  massKg: 85,
  crr: 0.005,
  cda: 0.4,
  rho: 1.2,
  g: 9.81,
  tauAccelSec: 1.2,
  tauCoastSec: 1.2,
  stopSpeedMps: 0.14,
  gradeClamp: 0.15,
  gradeWindowM: 60,
  /** Uphill slowdown softening: uphill grade factor is raised to this power (<1 = less drop). */
  uphillGradeExponent: 0.5,
  maxEqSpeedMps: 25,
  cadenceEmaTauSec: 0.8,
  cadenceDropTauSec: 0.35,
  cadenceTimeoutMs: 2500,
  stepSec: 1 / 30,
} as const;

export const CSC = {
  service: '00001816-0000-1000-8000-00805f9b34fb',
  measurement: '00002a5b-0000-1000-8000-00805f9b34fb',
} as const;

export const ROUTING = {
  valhallaUrl: 'https://valhalla1.openstreetmap.de/route',
  valhallaHeightUrl: 'https://valhalla1.openstreetmap.de/height',
  /** Prefer ordinary roads/living-street avoidance to reduce narrow-alley turns. */
  valhallaUseRoads: 0.9,
  valhallaUseLivingStreets: 0.1,
  brouterUrl: 'https://brouter.de/brouter',
  profile: 'trekking',
  osrmBikeUrl: 'https://routing.openstreetmap.de/routed-bike/route/v1/bike',
} as const;

/** Default drivetrain feel: meters traveled per pedal revolution on flat ground. */
export const DEVELOPMENT = {
  defaultM: 5.6,
  minM: 1.5,
  maxM: 15,
} as const;

/** Default start: 名古屋市瑞穂区田辺通四丁目17番地付近。
 * 住所検索の代表点（136.947083, 35.12455）だと BRouter が開始直後にUターンするため、
 * 同じ街区の西約25m（136.9468, 35.1245）を始点にしてUターンを避けている。 */
export const DEFAULT_START = {
  lon: 136.9468,
  lat: 35.1245,
  label: '名古屋市瑞穂区田辺通四丁目17付近',
} as const;

export const MAP = {
  styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  initialCenter: [DEFAULT_START.lon, DEFAULT_START.lat] as [number, number],
  initialZoom: 14.6,
  rideZoom: 24.7,
  ridePitch: 88,
  lookAheadM: 13,
  /** Top padding shifts the vanishing point down, putting the rider in the lower part of the screen. */
  rideTopPad: 250,
} as const;

/** Single source of truth for camera slider / preset bounds (UI, normalizer, README). */
export const CAM_LIMITS = {
  pitch: { min: 60, max: 89 },
  /** Wide enough to pull back and see the neighbourhood (ride view can also use 14-16). */
  zoom: { min: 14, max: 25 },
  lookAhead: { min: 0, max: 40 },
  topPad: { min: 0, max: 600 },
} as const;

/** Free ride (main-road auto tour, pad-optional). */
export const FREE_RIDE = {
  /** Free ride starts in manual pedaling; auto-cruise is an optional toggle (Y / C). */
  autoCruiseDefault: false,
  autoCadenceRpm: 70,
  manualThresholdRpm: 5,
  branchPromptM: 150,
  branchLockM: 15,
  planAheadM: 500,
  extendBelowM: 380,
  /** Overall deadline for entering free ride (tile/style wait + start snap). */
  startDeadlineMs: 12000,
  /** Minimum planned initial route; shorter spurs retry as tiles arrive. */
  minStartRouteM: 60,
  /** Wait hint replaces the guide/operation hint only near the route end or while stopped. */
  waitHintNearM: 35,
  waitHintSpeedMps: 0.5,
  /** Display/minimap/profile window around the rider (metres). */
  displayBeforeM: 150,
  displayAfterM: 900,
  /** Free-ride elevation profile: fixed 500 m span, redrawn at right edge or on turn. */
  profileAfterM: 350,
  profileRedrawMarginM: 3,
  miniRefreshM: 100,
  /** Tile prefetch concurrency / cache / retry policy. */
  tileConcurrency: 4,
  tileCacheMaxEntries: 64,
  tileBackoffBaseMs: 1000,
  tileBackoffMaxMs: 30000,
  tileFetchTimeoutMs: 6000,
  startSnapM: 300,
  nodeSnapM: 2.5,
  exactSnapM: 0.5,
  frontierMarginM: 120,
  frontierWaitMs: 2500,
  /** Consecutive unproductive U-turns allowed before parking (one turnaround attempt). */
  uturnCap: 1,
  /** Hard cap on turnarounds at the same dead-end node, even across long detours. */
  uturnNodeCap: 2,
  maxEdgesPerExtend: 1200,
  classWeights: { primary: 4, secondary: 3, tertiary: 2, trunk: 3.5 } as Record<string, number>,
  straightWeight: 1.5,
  allowedClasses: ['primary', 'secondary', 'tertiary', 'trunk'] as readonly string[],
} as const;
