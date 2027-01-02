import './style.css';
import { setWorkerUrl } from 'maplibre-gl';
import { CAM_LIMITS, DEFAULT_START, FREE_RIDE, MAP, MODEL } from './config';
import {
  flatSpeedKmh,
  loadDevelopment,
  normalizeDevelopment,
  saveDevelopment,
} from './development';
import { RideEngine } from './engine';
import {
  GRADE_FEEL,
  gradePitchFor,
  gradeZoomFor,
  horizonOffsetForGrade,
} from './gradefeel';
import {
  entryToRoute,
  historyDistanceM,
  loadHistory,
  saveHistory,
  upsertHistory,
  type HistoryEntry,
} from './history';
import { MapView } from './map';
import { DemTileCache, demTilesAroundPoint, densifyRouteWithDem } from './dem_tiles';
import {
  FREE_TURN_MIN_DEG,
  freeProfileWindowAt,
  initialFreeProfileWindow,
  nextFreeProfileWindow,
  type FreeProfileWindow,
} from './free_profile';
import {
  cachedMapTileCount,
  loadMapCacheStatus,
  precacheNagoya,
} from './mapcache';
import { MiniMap, type MiniMapSize } from './minimap';
import {
  clampMiniRouteOffset,
  clampMiniZoom,
  MINI_ZOOM_STEP,
  normalizeMiniView,
  stepMiniZoom,
  type MiniMapView,
} from './minimap_model';
import { createProfile, type ProfileHandle, type ProfileOptions } from './profile';
import { loadStaticRoute, routeBetween } from './routing';
import {
  DEFAULT_ROUTE_NAMES,
  SOURCE_LABEL,
  buildPauseRideInfo,
  type RideOrigin,
} from './ride_info';
import { SCENARIOS, scenarioViaText, scenariosForKm, type ScenarioDef } from './scenarios';
import {
  activeCue,
  buildRouteCues,
  compassLabel,
  cueInstruction,
  cueSide,
  formatCueDistance,
  GOAL_NOTICE_M,
  turnOntoRoad,
  type RouteCue,
} from './guidance';
import {
  sampleAt,
  haversine,
  sliceRouteWindow,
  type LonLat,
  type RouteData,
  type RoutePoint,
} from './route';
import {
  FreeRider,
  createPadControlMemory,
  freeBranchAutoLabel,
  freeHintText as formatFreeHint,
  readFreePad,
  resolveFreeCadence,
  type FreeCadenceMode,
} from './free_ride';
import { isMapMode, loadMapMode, saveMapMode, type MapMode } from './scenery';
import {
  RELIEF_EXAGGERATION_MAX,
  RELIEF_EXAGGERATION_MIN,
  RELIEF_EXAGGERATION_STEP,
  isReliefMode,
  loadRelief,
  loadReliefExaggeration,
  normalizeReliefExaggeration,
  probeReliefTile,
  resolveRelief,
  saveRelief,
  saveReliefExaggeration,
  type ReliefMode,
} from './relief';
import {
  isMapQuality,
  isRideFps,
  loadMapQuality,
  loadRideFps,
  pixelRatioForQuality,
  saveMapQuality,
  saveRideFps,
  type MapQuality,
  type RideFps,
} from './quality';
import { ScreenWakeLock } from './wakelock';
import { BleCadenceSensor, type SensorState } from './ble';
import {
  busGuideText,
  stationGuideText,
  transitGuidanceAt,
  type TransitGuidance,
} from './transit';
import {
  loadQuickSave,
  makeQuickSave,
  quickSaveSummary,
  quickSaveToRoute,
  saveQuickSave,
  type QuickSave,
} from './quicksave';
import {
  connectedGamepads,
  KeyboardCadenceSource,
  pressedButtonIndices,
} from './sensors';

// Serve the vendored worker from public/ so production builds with base './' can find it.
setWorkerUrl(new URL('maplibre-gl-worker.mjs', document.baseURI).toString());

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`要素が見つかりません: #${id}`);
  return el as T;
}

const els = {
  setup: $('screen-setup'),
  ride: $('screen-ride'),
  result: $('screen-result'),
  setupHint: $('setup-hint'),
  preview: $('route-preview'),
  previewName: $('preview-name'),
  previewSource: $('preview-source'),
  previewStats: $('preview-stats'),
  previewWarning: $('preview-warning'),
  btnSeed: $<HTMLButtonElement>('btn-seed'),
  btnFreeRide: $<HTMLButtonElement>('btn-free-ride'),
  btnClear: $<HTMLButtonElement>('btn-clear'),
  btnQuickLoad: $<HTMLButtonElement>('btn-quick-load'),
  quickStatus: $('quick-status'),
  btnConnect: $<HTMLButtonElement>('btn-connect'),
  btnMapCache: $<HTMLButtonElement>('btn-map-cache'),
  mapCacheStatus: $('map-cache-status'),
  devInput: $<HTMLInputElement>('dev-m'),
  devHint: $('dev-hint'),
  btnBleScan: $<HTMLButtonElement>('btn-ble-scan'),
  btnBleCancel: $<HTMLButtonElement>('btn-ble-cancel'),
  btnBleStop: $<HTMLButtonElement>('btn-ble-stop'),
  bleGuide: $('ble-guide'),
  bleWait: $('ble-wait'),
  scenarioPanel: $('scenario-panel'),
  scenarioTabs: $('scenario-tabs'),
  scenarioList: $('scenario-list'),
  btnScenarioClose: $<HTMLButtonElement>('btn-scenario-close'),
  bleStatus: $('ble-status'),
  historyList: $('history-list'),
  btnHistoryClear: $<HTMLButtonElement>('btn-history-clear'),
  padStatus: $('pad-status'),
  btnRide: $<HTMLButtonElement>('btn-ride'),
  hudSpeed: $('hud-speed'),
  hudCad: $('hud-cad'),
  hudPower: $('hud-power'),
  hudDist: $('hud-dist'),
  hudRem: $('hud-rem'),
  hudRemLabel: $('hud-rem-label'),
  hudRemUnit: $('hud-rem-unit'),
  hudGrade: $('hud-grade'),
  hudTime: $('hud-time'),
  hudBearing: $('hud-bearing'),
  hudBearingDeg: $('hud-bearing-deg'),
  compassSvg: document.getElementById('compass-svg') as unknown as SVGSVGElement,
  hudRoad: $('hud-road'),
  hudArea: $('hud-area'),
  rideGuide: $('ride-guide'),
  guideIcon: $('guide-icon'),
  guideMain: $('guide-main'),
  guideSub: $('guide-sub'),
  guideAnnounce: $('guide-announce'),
  rideSource: $('ride-source'),
  btnRideBle: $<HTMLButtonElement>('btn-ride-ble'),
  btnQuickSave: $<HTMLButtonElement>('btn-quick-save'),
  quickAnnounce: $('quick-announce'),
  sbBearing: $('sb-bearing'),
  sbArea: $('sb-area'),
  sbRoad: $('sb-road'),
  sbStation: $('sb-station'),
  sbBus: $('sb-bus'),
  sbEle: $('sb-ele'),
  sbGrade: $('sb-grade'),
  sbRem: $('sb-rem'),
  sbProgress: $('sb-progress'),
  btnMinimap: $<HTMLButtonElement>('btn-minimap'),
  btnCam: $<HTMLButtonElement>('btn-cam'),
  mmSmallW: $<HTMLInputElement>('mm-small-w'),
  mmSmallH: $<HTMLInputElement>('mm-small-h'),
  mmSmallZ: $<HTMLInputElement>('mm-small-z'),
  mmLargeW: $<HTMLInputElement>('mm-large-w'),
  mmLargeH: $<HTMLInputElement>('mm-large-h'),
  mmLargeZ: $<HTMLInputElement>('mm-large-z'),
  mmViewRoute: $<HTMLButtonElement>('mm-view-route'),
  mmViewFollow: $<HTMLButtonElement>('mm-view-follow'),
  mmZoomOut: $<HTMLButtonElement>('mm-zoom-out'),
  mmZoomIn: $<HTMLButtonElement>('mm-zoom-in'),
  mmZoomLabel: $('mm-zoom-label'),
  btnInfo: $<HTMLButtonElement>('btn-info'),
  btnQuit: $<HTMLButtonElement>('btn-quit'),
  freePause: $('free-pause'),
  freePauseBackdrop: $('free-pause-backdrop'),
  reliefStatus: $('relief-status'),
  reliefExagg: $<HTMLInputElement>('relief-exagg'),
  reliefExaggVal: $('relief-exagg-val'),
  btnFreeResume: $<HTMLButtonElement>('btn-free-resume'),
  btnFreeEnd: $<HTMLButtonElement>('btn-free-end'),
  btnFreeCruise: $<HTMLButtonElement>('btn-free-cruise'),
  freePauseCruise: $('free-pause-cruise'),
  freePauseDesc: $('free-pause-desc'),
  pauseRouteKind: $('pause-route-kind'),
  pauseRouteName: $('pause-route-name'),
  pauseRouteMeta: $('pause-route-meta'),
  profileRange: $('profile-range'),
  resTitle: $('res-title'),
  resAscentLabel: $('res-ascent-label'),
  resultHint: $('result-hint'),
  modelInfo: $('model-info'),
  camPanel: $('cam-panel'),
  camPitch: $<HTMLInputElement>('cam-pitch'),
  camZoom: $<HTMLInputElement>('cam-zoom'),
  camLook: $<HTMLInputElement>('cam-look'),
  camPad: $<HTMLInputElement>('cam-pad'),
  camPitchVal: $('cam-pitch-val'),
  camZoomVal: $('cam-zoom-val'),
  camLookVal: $('cam-look-val'),
  camPadVal: $('cam-pad-val'),
  btnCamReset: $<HTMLButtonElement>('btn-cam-reset'),
  profile: document.getElementById('profile') as unknown as SVGSVGElement,
  demoHint: $('demo-hint'),
  resDist: $('res-dist'),
  resTime: $('res-time'),
  resAvg: $('res-avg'),
  resMax: $('res-max'),
  resCad: $('res-cad'),
  resAscent: $('res-ascent'),
  btnAgain: $<HTMLButtonElement>('btn-again'),
  btnBack: $<HTMLButtonElement>('btn-back'),
};

type Screen = 'setup' | 'ride' | 'result';

const DEFAULT_START_POINT: LonLat = { lon: DEFAULT_START.lon, lat: DEFAULT_START.lat };
const DEFAULT_HINT = '終点をクリック（始点: 田辺通四丁目17付近）';

let screen: Screen = 'setup';
let start: LonLat | null = { ...DEFAULT_START_POINT };
let end: LonLat | null = null;
let route: RouteData | null = null;
let routeWarning: string | null = null;
let routeSeq = 0;
let pickMode: 'start' | 'end' = 'end';
let historyEntries: HistoryEntry[] = loadHistory();

let engine: RideEngine | null = null;
let demoSource: KeyboardCadenceSource | null = null;
let profileHandle: ProfileHandle | null = null;
let currentAbort: AbortController | null = null;

// Free ride (main-road auto tour).
let freeMode = false;
let ridePaused = false;
let freeRider: FreeRider | null = null;
let freeCruiseEnabled: boolean = FREE_RIDE.autoCruiseDefault;
let freeCadenceMode: FreeCadenceMode = 'off';
let freeLastTileFetchAt = 0;
let freePadMemory = createPadControlMemory();
let freePadBrake = false;
let freeKeyBrake = false;
let freePadHasStandard = false;
let freePadHasPad = false;
let freeLastPadPoll = -Infinity;
let freeWaitSince = 0;
let freeWaitHint = '';
let freeHintText = '';
let freeHintUntil = 0;
let freeLastMiniFrom = -1;
let freeLastMiniTotal = -1;
let profileBaseS = 0;
let freeProfileWindow: FreeProfileWindow | null = null;
let frameErrorNotified = false;
let rideOrigin: RideOrigin = { kind: 'generated' };
let freePrevSetup: {
  route: RouteData | null;
  routeWarning: string | null;
  start: LonLat | null;
  end: LonLat | null;
  origin: RideOrigin;
} | null = null;
let lastRideWasFree = false;
let freeStarting = false;
let freeStartToken = 0;
let freePauseReturnFocus: Element | null = null;
let freeUsesDem = false;
let freeStartPoint: LonLat | null = null;
const freeRideDemCache = new DemTileCache();

// Ride navigation state (compass / current place / turn-by-turn guide).
let routeCues: RouteCue[] = [];
/** Resolved 'turn onto' road per cue index ('' = confirmed no distinct road to name). */
const cueRoadNames = new Map<number, string>();
const cueRoadAttempts = new Map<number, number>();
const CUE_ROAD_MAX_ATTEMPTS = 6;
let lastCueLookupAt = 0;
let lastLocAt = 0;
let lastLocPos: LonLat | null = null;
let lastLocMissing = false;
let lastLocRoadResolved = false;
let lastLocAreaResolved = false;
let locFailStreak = 0;
let locAreaFailStreak = 0;
let lastLocRoadText = '';
let lastLocAreaText = '';
let lastTransitTickAt = 0;
let transitGuide: TransitGuidance = {
  nextStation: null,
  nextBus: null,
  nearestStation: null,
  nearestBus: null,
};
let lastSbProgress = -1;
let quickSave: QuickSave | null = loadQuickSave();
let quickSaveFlashTimer: number | null = null;
let lastBearingKey = '';
let lastNeedleRot = '';
let lastGuideKey = '';
let guideSvgKey = '';
let lastAnnounceKey = '';
let announceNonce = false;

let acc = 0;
let lastFrameAt = performance.now();
let lastHudAt = 0;
let lastPadCheck = 0;
let lastPadText = '';
interface CamValues {
  pitch: number;
  zoom: number;
  lookAhead: number;
  topPad: number;
  /** 1 = normal buildings, 0.35 = low, 0 = hidden (to keep the way ahead visible) */
  building: number;
}

const DEFAULT_CAM: CamValues = {
  pitch: MAP.ridePitch,
  zoom: MAP.rideZoom,
  lookAhead: MAP.lookAheadM,
  topPad: MAP.rideTopPad,
  building: 1,
};
const FALLBACK_PRESETS: CamValues[] = [
  { ...DEFAULT_CAM },
  { pitch: 85, zoom: 21.0, lookAhead: 13, topPad: 130, building: 1 },
  { pitch: 79, zoom: 20.4, lookAhead: 13, topPad: 130, building: 1 },
];
const PRESET_KEY = 'vzfit.camPresets.v1';

function numOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clampNumber(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeBuilding(v: unknown): number {
  const n = numOr(v, 1);
  if (n <= 0) return 0;
  if (n < 1) return 0.35;
  return 1;
}

function normalizePreset(p: unknown, fallback: CamValues): CamValues {
  if (!p || typeof p !== 'object') return { ...fallback };
  const c = p as Record<string, unknown>;
  return {
    pitch: clampNumber(numOr(c.pitch, fallback.pitch), CAM_LIMITS.pitch.min, CAM_LIMITS.pitch.max),
    zoom: clampNumber(numOr(c.zoom, fallback.zoom), CAM_LIMITS.zoom.min, CAM_LIMITS.zoom.max),
    lookAhead: clampNumber(
      numOr(c.lookAhead, fallback.lookAhead),
      CAM_LIMITS.lookAhead.min,
      CAM_LIMITS.lookAhead.max,
    ),
    topPad: clampNumber(numOr(c.topPad, fallback.topPad), CAM_LIMITS.topPad.min, CAM_LIMITS.topPad.max),
    building: normalizeBuilding(c.building),
  };
}

function loadPresets(): CamValues[] {
  try {
    const raw = localStorage.getItem(PRESET_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 3) {
        return parsed.map((p, i) => normalizePreset(p, FALLBACK_PRESETS[i]));
      }
    }
  } catch {
    /* ignore malformed storage */
  }
  return FALLBACK_PRESETS.map((p) => ({ ...p }));
}

const presets: CamValues[] = loadPresets();

/** Startup camera = P1 (saved preset 1, or the default P1 values). */
const cam: CamValues = { ...presets[0] };
/** Smoothed camera actually rendered each frame (approaches cam when presets/sliders change). */
const camNow: CamValues = { ...cam };
let lastAppliedBuilding = -1;
/** Which preset is currently selected (null = custom via sliders). */
let activePreset: number | null = 0;
const presetRows = Array.from(document.querySelectorAll<HTMLElement>('.preset'));

function renderPresetRows(): void {
  document.querySelectorAll<HTMLElement>('[data-preset-val]').forEach((el) => {
    const i = Number(el.dataset.presetVal);
    const preset = presets[i];
    el.textContent = preset ? camSummary(preset) : '';
  });
  presetRows.forEach((row, i) => {
    row.classList.toggle('active', activePreset === i);
  });
}

type MiniMapMode = 'none' | 'small' | 'large';

interface MiniMapSettings {
  mode: MiniMapMode;
  view: MiniMapView;
  small: MiniMapSize;
  large: MiniMapSize;
}

const MINIMAP_KEY = 'vzfit.minimap.v1';
const DEFAULT_MINIMAP: MiniMapSettings = {
  mode: 'small',
  view: 'route',
  small: { width: 220, height: 160, zoom: 15.2 },
  large: { width: 380, height: 280, zoom: 16.0 },
};

function normalizeMiniSize(v: unknown, fallback: MiniMapSize): MiniMapSize {
  if (!v || typeof v !== 'object') return { ...fallback };
  const c = v as Record<string, unknown>;
  return {
    width: Math.round(clampNumber(numOr(c.width, fallback.width), 120, 700)),
    height: Math.round(clampNumber(numOr(c.height, fallback.height), 90, 600)),
    zoom: clampMiniZoom(numOr(c.zoom, fallback.zoom), fallback.zoom),
  };
}

function loadMiniSettings(): MiniMapSettings {
  try {
    const raw = localStorage.getItem(MINIMAP_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<MiniMapSettings> | null;
      const pm = p?.mode;
      const mode: MiniMapMode = pm === 'large' || pm === 'none' ? pm : 'small';
      return {
        mode,
        view: normalizeMiniView(p?.view),
        small: normalizeMiniSize(p?.small, DEFAULT_MINIMAP.small),
        large: normalizeMiniSize(p?.large, DEFAULT_MINIMAP.large),
      };
    }
  } catch {
    /* ignore malformed storage */
  }
  return {
    mode: DEFAULT_MINIMAP.mode,
    view: DEFAULT_MINIMAP.view,
    small: { ...DEFAULT_MINIMAP.small },
    large: { ...DEFAULT_MINIMAP.large },
  };
}

const miniSettings = loadMiniSettings();
/** Runtime zoom offset in whole-route overview mode (reset by the 全体 button). */
let miniRouteOffset = 0;
const mmModeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-mm-mode]'));

function saveMiniSettings(): void {
  try {
    localStorage.setItem(MINIMAP_KEY, JSON.stringify(miniSettings));
  } catch {
    /* ignore storage errors */
  }
}

function activeMiniSize(): MiniMapSize {
  return miniSettings.mode === 'large' ? miniSettings.large : miniSettings.small;
}

function syncMiniControls(): void {
  els.mmSmallW.value = String(miniSettings.small.width);
  els.mmSmallH.value = String(miniSettings.small.height);
  els.mmSmallZ.value = String(miniSettings.small.zoom);
  els.mmLargeW.value = String(miniSettings.large.width);
  els.mmLargeH.value = String(miniSettings.large.height);
  els.mmLargeZ.value = String(miniSettings.large.zoom);
  const label = miniSettings.mode === 'small' ? '小' : miniSettings.mode === 'large' ? '大' : 'なし';
  els.btnMinimap.textContent = `ミニ地図: ${label}`;
  for (const btn of mmModeButtons) {
    const active = btn.dataset.mmMode === miniSettings.mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
  const routeActive = miniSettings.view === 'route';
  els.mmViewRoute.classList.toggle('active', routeActive);
  els.mmViewRoute.setAttribute('aria-pressed', String(routeActive));
  els.mmViewFollow.classList.toggle('active', !routeActive);
  els.mmViewFollow.setAttribute('aria-pressed', String(!routeActive));
}

function applyMiniState(): void {
  minimap.setState({
    view: miniSettings.view,
    followZoom: activeMiniSize().zoom,
    routeOffset: miniRouteOffset,
  });
}

function setMiniView(view: MiniMapView): void {
  miniSettings.view = normalizeMiniView(view);
  if (miniSettings.view === 'route') miniRouteOffset = 0;
  saveMiniSettings();
  syncMiniControls();
  applyMiniState();
}

function adjustMiniZoom(delta: number): void {
  if (miniSettings.view === 'route') {
    miniRouteOffset = clampMiniRouteOffset(miniRouteOffset + delta);
    applyMiniState();
    return;
  }
  const target = miniSettings.mode === 'large' ? miniSettings.large : miniSettings.small;
  target.zoom = stepMiniZoom(target.zoom, delta, target.zoom);
  saveMiniSettings();
  syncMiniControls();
  applyMiniState();
}

function buildingLabel(v: number): string {
  return v <= 0 ? '建物なし' : v < 1 ? '建物低' : '建物通常';
}

function camSummary(v: CamValues): string {
  return `${v.pitch}° z${v.zoom.toFixed(1)} ${v.lookAhead}m ${v.topPad}px ${buildingLabel(v.building)}`;
}

const buildingButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('[data-building]'),
);

function applyBuilding(): void {
  for (const btn of buildingButtons) {
    const v = Number(btn.dataset.building);
    const active = Math.abs(v - normalizeBuilding(cam.building)) < 0.001;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function applyCameraLimitsToInputs(): void {
  const pairs: Array<[HTMLInputElement, { min: number; max: number }]> = [
    [els.camPitch, CAM_LIMITS.pitch],
    [els.camZoom, CAM_LIMITS.zoom],
    [els.camLook, CAM_LIMITS.lookAhead],
    [els.camPad, CAM_LIMITS.topPad],
  ];
  for (const [input, limits] of pairs) {
    input.min = String(limits.min);
    input.max = String(limits.max);
  }
}

function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

function beginRouteRequest(): AbortController {
  currentAbort?.abort();
  const controller = new AbortController();
  currentAbort = controller;
  return controller;
}

function syncCamInputs(): void {
  els.camPitch.value = String(Math.round(cam.pitch));
  els.camZoom.value = cam.zoom.toFixed(1);
  els.camLook.value = String(Math.round(cam.lookAhead));
  els.camPad.value = String(Math.round(cam.topPad));
  els.camPitchVal.textContent = `${Math.round(cam.pitch)}°`;
  els.camZoomVal.textContent = cam.zoom.toFixed(1);
  els.camLookVal.textContent = `${Math.round(cam.lookAhead)}m`;
  els.camPadVal.textContent = `${Math.round(cam.topPad)}px`;
}

function readCamInputs(): void {
  cam.pitch = Number(els.camPitch.value);
  cam.zoom = Number(els.camZoom.value);
  cam.lookAhead = Number(els.camLook.value);
  cam.topPad = Number(els.camPad.value);
  activePreset = null;
  syncCamInputs();
  renderPresetRows();
}

let mapMode: MapMode = loadMapMode();
let reliefRequested: ReliefMode = loadRelief();
if (mapMode !== 'scenery' && reliefRequested !== 'off') {
  reliefRequested = 'off';
  saveRelief('off');
}
let reliefFailed = false;
let reliefProbing = false;
let reliefProbeToken = 0;
let reliefExaggeration = loadReliefExaggeration();
let reliefExaggRaf = 0;
let mapQuality: MapQuality = loadMapQuality();
let developmentM: number = loadDevelopment();
/** Smoothed grade used for horizon/pitch/zoom cues. */
let gradeNow = 0;
/** Cached viewport height; avoids reading layout (window.innerHeight) every render frame. */
let viewportHeight = window.innerHeight;
window.addEventListener('resize', () => {
  viewportHeight = window.innerHeight;
});
let rideFps: RideFps = loadRideFps();
/** Timestamp of the last ride render; used to pace frames at rideFps (default 30fps). */
let lastRideRenderAt = 0;
const mapView = new MapView(
  $('map'),
  mapMode,
  pixelRatioForQuality(mapQuality, window.devicePixelRatio),
);
const minimap = new MiniMap($('minimap'), $('minimap-map'), (zoom) => {
  els.mmZoomLabel.textContent = `z${zoom.toFixed(1)}`;
});
const sensor = new BleCadenceSensor();
sensor.enableLocalBridge();
const wakeLock = new ScreenWakeLock();
let mapCaching = false;

async function initMapCacheStatus(): Promise<void> {
  if (mapCaching) return;
  const status = loadMapCacheStatus();
  try {
    const count = await cachedMapTileCount();
    if (count > 0) {
      const bytes = status && status.tiles === count ? status.bytes : 0;
      els.mapCacheStatus.textContent =
        bytes > 0
          ? `キャッシュ済み: ${count}タイル（${(bytes / 1048576).toFixed(1)}MB）`
          : `キャッシュ済み: ${count}タイル`;
      return;
    }
  } catch {
    /* ignore cache inspection errors */
  }
  els.mapCacheStatus.textContent = '未キャッシュ';
}
const pickButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pick]'));
const qualityButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-quality]'));

function updateQualityButtons(): void {
  for (const btn of qualityButtons) {
    const active = btn.dataset.quality === mapQuality;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function setMapQuality(quality: MapQuality): void {
  if (quality === mapQuality) return;
  mapQuality = quality;
  mapView.setPixelRatio(pixelRatioForQuality(quality, window.devicePixelRatio));
  saveMapQuality(quality);
  updateQualityButtons();
}

for (const btn of qualityButtons) {
  btn.addEventListener('click', () => {
    const q = btn.dataset.quality;
    if (isMapQuality(q)) setMapQuality(q);
  });
}

const fpsButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-fps]'));

function updateFpsButtons(): void {
  for (const btn of fpsButtons) {
    const active = Number(btn.dataset.fps) === rideFps;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function setRideFps(fps: RideFps): void {
  if (fps === rideFps) return;
  rideFps = fps;
  saveRideFps(fps);
  updateFpsButtons();
}

for (const btn of fpsButtons) {
  btn.addEventListener('click', () => {
    const n = Number(btn.dataset.fps);
    if (isRideFps(n)) setRideFps(n);
  });
}

const mapModeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-map-mode]'));

function updateMapModeButtons(): void {
  for (const btn of mapModeButtons) {
    const active = btn.dataset.mapMode === mapMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function setMapMode(mode: MapMode): void {
  if (mode === mapMode) return;
  mapMode = mode;
  mapView.setMode(mode);
  saveMapMode(mode);
  updateMapModeButtons();
  if (mapMode !== 'scenery') {
    reliefProbeToken++;
    reliefProbing = false;
    reliefFailed = false;
    if (reliefRequested !== 'off') {
      reliefRequested = 'off';
      saveRelief('off');
    }
  }
  syncReliefToMap();
  updateReliefButtons();
}

for (const btn of mapModeButtons) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mapMode;
    if (isMapMode(mode)) setMapMode(mode);
  });
}

const reliefButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-relief]'));

function effectiveRelief(): ReliefMode {
  return resolveRelief(reliefRequested, { mapMode, failed: reliefFailed }).effective;
}

function updateReliefButtons(): void {
  const effective = effectiveRelief();
  const disabled = mapMode !== 'scenery';
  for (const btn of reliefButtons) {
    const active = btn.dataset.relief === effective;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = disabled;
  }
  els.reliefExagg.value = reliefExaggeration.toFixed(2);
  els.reliefExaggVal.textContent = reliefExaggeration.toFixed(2);
  els.reliefExagg.disabled = disabled || effective !== 'terrain';
  els.reliefStatus.textContent =
    mapMode !== 'scenery'
      ? '情景モードで使えます'
      : reliefProbing
        ? '起伏データを読み込み中…'
        : reliefFailed
          ? '起伏データを取得できませんでした。地図はそのまま使えます（通信を確認してください）'
          : effective === 'hillshade'
            ? '陰影を表示中（実験）'
            : effective === 'terrain'
              ? '起伏を表示中（実験）'
              : '';
}

function syncReliefToMap(): void {
  mapView.setRelief(effectiveRelief(), reliefExaggeration);
  if (freeMode && screen === 'ride' && freeUsesDem && freeProfileWindow) {
    redrawFreeProfileSameBounds();
  }
}

function queueReliefExaggerationSync(): void {
  if (reliefExaggRaf) return;
  reliefExaggRaf = requestAnimationFrame(() => {
    reliefExaggRaf = 0;
    if (effectiveRelief() === 'terrain') syncReliefToMap();
  });
}

async function setReliefMode(mode: ReliefMode): Promise<void> {
  if (mapMode !== 'scenery') {
    updateReliefButtons();
    return;
  }
  reliefProbeToken++;
  const token = reliefProbeToken;
  reliefProbing = false;
  if (mode === 'off') {
    reliefFailed = false;
    reliefRequested = 'off';
    saveRelief('off');
    syncReliefToMap();
    updateReliefButtons();
    return;
  }
  if (mode === reliefRequested && !reliefFailed) {
    updateReliefButtons();
    return;
  }
  reliefFailed = false;
  reliefProbing = true;
  updateReliefButtons();
  const center = mapView.getCenter();
  const ok = await probeReliefTile(center.lon, center.lat);
  if (token !== reliefProbeToken) return;
  reliefProbing = false;
  if (!ok) {
    reliefFailed = true;
    reliefRequested = 'off';
    saveRelief('off');
    syncReliefToMap();
    updateReliefButtons();
    return;
  }
  reliefFailed = false;
  reliefRequested = mode;
  saveRelief(mode);
  syncReliefToMap();
  updateReliefButtons();
}

for (const btn of reliefButtons) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.relief;
    if (isReliefMode(mode)) void setReliefMode(mode);
  });
}

els.reliefExagg.min = String(RELIEF_EXAGGERATION_MIN);
els.reliefExagg.max = String(RELIEF_EXAGGERATION_MAX);
els.reliefExagg.step = String(RELIEF_EXAGGERATION_STEP);
els.reliefExagg.addEventListener('input', () => {
  reliefExaggeration = normalizeReliefExaggeration(els.reliefExagg.value);
  els.reliefExaggVal.textContent = reliefExaggeration.toFixed(2);
  saveReliefExaggeration(reliefExaggeration);
  queueReliefExaggerationSync();
});

mapView.onReliefError(() => {
  reliefProbeToken++;
  reliefProbing = false;
  reliefFailed = true;
  reliefRequested = 'off';
  saveRelief('off');
  syncReliefToMap();
  updateReliefButtons();
});

function updatePickButtons(): void {
  for (const btn of pickButtons) {
    const active = btn.dataset.pick === pickMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

function isDefaultStart(): boolean {
  return (
    !!start &&
    Math.abs(start.lon - DEFAULT_START_POINT.lon) < 1e-6 &&
    Math.abs(start.lat - DEFAULT_START_POINT.lat) < 1e-6
  );
}

function setPickMode(mode: 'start' | 'end'): void {
  pickMode = mode;
  updatePickButtons();
  if (mode === 'start') {
    els.setupHint.textContent = '地図をクリックして始点を指定';
  } else if (start && end) {
    els.setupHint.textContent = '地図をクリックして終点を変更（始点は「始点」ボタンで変更）';
  } else if (start && !end) {
    els.setupHint.textContent = isDefaultStart() ? DEFAULT_HINT : '終点をクリック';
  } else {
    els.setupHint.textContent = '地図をクリックして終点を指定';
  }
}

function historyLabel(entry: HistoryEntry): string {
  const km = (historyDistanceM(entry) / 1000).toFixed(2);
  const named = entry.name && !DEFAULT_ROUTE_NAMES.has(entry.name) ? `${entry.name} ・ ` : '';
  return `${named}${entry.start.lat.toFixed(4)}, ${entry.start.lon.toFixed(4)} → ${entry.end.lat.toFixed(4)}, ${entry.end.lon.toFixed(4)} ・ ${km}km`;
}

function renderHistory(): void {
  els.historyList.innerHTML = '';
  if (historyEntries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'tiny';
    empty.textContent = '履歴はまだない';
    els.historyList.appendChild(empty);
    return;
  }
  for (const entry of historyEntries) {
    const row = document.createElement('div');
    row.className = 'history-item';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'history-open';
    open.textContent = historyLabel(entry);
    open.title = 'この始点・終点のルートを開く';
    open.addEventListener('click', () => loadHistoryEntry(entry));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'history-del ghost';
    del.textContent = '×';
    del.title = '履歴から削除';
    del.setAttribute('aria-label', '履歴から削除');
    del.addEventListener('click', () => {
      historyEntries = historyEntries.filter((e) => e.id !== entry.id);
      const saved = saveHistory(historyEntries);
      if (saved) historyEntries = saved;
      renderHistory();
    });
    row.append(open, del);
    els.historyList.appendChild(row);
  }
}

function recordHistory(): void {
  if (!route || !start || !end || route.source === 'fallback') return;
  let next: HistoryEntry[];
  try {
    next = upsertHistory(historyEntries, { route, start, end });
  } catch (e) {
    console.warn('履歴を作成できませんでした', e);
    return;
  }
  const saved = saveHistory(next);
  if (saved) {
    historyEntries = saved;
  } else {
    console.warn('履歴を保存できませんでした（ストレージ容量不足の可能性）');
  }
  renderHistory();
}

function loadHistoryEntry(entry: HistoryEntry): void {
  cancelFreeStartPending();
  routeSeq++;
  currentAbort?.abort();
  currentAbort = null;
  try {
    route = entryToRoute(entry);
  } catch {
    els.setupHint.textContent = '履歴のルートを読み込めません';
    return;
  }
  routeWarning = null;
  rideOrigin = { kind: 'history' };
  els.scenarioPanel.classList.add('hidden');
  syncPanelAria();
  start = { lon: entry.start.lon, lat: entry.start.lat };
  end = { lon: entry.end.lon, lat: entry.end.lat };
  pickMode = 'end';
  updatePickButtons();
  mapView.setMarkers(start, end);
  mapView.drawRoute(route);
  showPreview(route, null);
  els.setupHint.textContent = '履歴から読込完了（地図クリックで終点変更／「始点」で始点変更）';
}

let lastMiniAt = 0;
let rideBleNotice: string | null = null;
let selectedScenarioKm = 5;
const SCENARIO_DISTANCES = Array.from(new Set(SCENARIOS.map((s) => s.km)));
const MERCATOR_M_PER_PX_Z0 = 78271.543;
const LOOKAHEAD_SCREEN_FRACTION = 0.28;

function isEditableTargetForRide(target: EventTarget | null): boolean {
  const el = target as { closest?: (selector: string) => unknown } | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'),
  );
}

function isInteractiveTargetForRide(target: EventTarget | null): boolean {
  const el = target as { closest?: (selector: string) => unknown } | null;
  if (!el || typeof el.closest !== 'function') return false;
  return Boolean(el.closest('button, a[href], summary, [role="button"], [role="link"]'));
}

function freeDisplayWindow(r: RouteData, s: number): { route: RouteData; fromS: number } {
  const fromS = Math.max(0, Math.min(r.total, s - FREE_RIDE.displayBeforeM));
  const toS = Math.min(r.total, Math.max(fromS + 1, s + FREE_RIDE.displayAfterM));
  try {
    return { route: sliceRouteWindow(r, fromS, toS), fromS };
  } catch {
    return { route: r, fromS: 0 };
  }
}

function profileOptionsFor(spanM: number, linkedToTerrain: boolean): ProfileOptions {
  return linkedToTerrain
    ? { spanM, terrainExaggeration: reliefExaggeration }
    : { spanM };
}

function updateProfileRangeLabel(handle: ProfileHandle | null): void {
  if (!handle) {
    els.profileRange.textContent = '';
    return;
  }
  const range = `標高 ${Math.round(handle.minEle)}〜${Math.round(handle.maxEle)} m`;
  els.profileRange.textContent =
    freeMode && freeUsesDem && effectiveRelief() === 'terrain'
      ? `${range} ／ 起伏×${reliefExaggeration.toFixed(2)}`
      : range;
}

/** Builds the fixed-span free-ride elevation profile (DEM-resampled when terrain is active). */
function paintFreeProfileWindow(r: RouteData, fromS: number, toS: number): void {
  const s = engine ? engine.s : 0;
  const spanM = Math.max(1, toS - fromS);
  try {
    let win = sliceRouteWindow(r, fromS, toS);
    if (freeUsesDem) {
      win = densifyRouteWithDem(win, (lon, lat) => freeRideDemCache.elevationAt(lon, lat));
    }
    profileBaseS = fromS;
    profileHandle = createProfile(els.profile, win, profileOptionsFor(spanM, freeUsesDem));
    profileHandle.update(Math.max(0, s - fromS));
    freeProfileWindow = { fromS, toS };
  } catch {
    profileBaseS = 0;
    profileHandle = createProfile(els.profile, r, profileOptionsFor(r.total, freeUsesDem));
    profileHandle.update(s);
    freeProfileWindow = { fromS: 0, toS: r.total };
  }
  els.profile.dataset.fromS = profileBaseS.toFixed(1);
  els.profile.dataset.toS = (freeProfileWindow?.toS ?? r.total).toFixed(1);
  updateProfileRangeLabel(profileHandle);
}

function anchorFreeProfileWindow(requireFullSpan = false): void {
  if (!freeRider?.route || !engine) return;
  const r = freeRider.route;
  const win =
    freeProfileWindowAt(r.total, engine.s, requireFullSpan) ??
    (requireFullSpan ? null : initialFreeProfileWindow(r.total, engine.s));
  if (!win) {
    if (!freeProfileWindow) paintFreeProfileWindow(r, 0, r.total);
    return;
  }
  paintFreeProfileWindow(r, win.fromS, win.toS);
}

function redrawFreeProfileSameBounds(): void {
  if (!freeRider?.route || !engine || !freeProfileWindow) {
    anchorFreeProfileWindow();
    return;
  }
  const r = freeRider.route;
  const fromS = Math.max(0, Math.min(r.total, freeProfileWindow.fromS));
  const toS = Math.max(fromS + 1, Math.min(r.total, freeProfileWindow.toS));
  if (fromS >= toS) {
    anchorFreeProfileWindow();
    return;
  }
  paintFreeProfileWindow(r, fromS, toS);
}

/** Advances the profile page only once the cursor reaches the right edge. */
function maybeAdvanceFreeProfile(): void {
  if (!freeMode || !freeRider?.route || !engine || !freeProfileWindow) return;
  const r = freeRider.route;
  const next = nextFreeProfileWindow(freeProfileWindow, r.total, engine.s);
  if (!next) return;
  paintFreeProfileWindow(r, next.fromS, next.toS);
}

function setFreeHint(text: string, durationMs = 2200): void {
  freeHintText = text;
  freeHintUntil = performance.now() + durationMs;
}

function freeModeLabel(): string {
  switch (freeCadenceMode) {
    case 'cruise':
      return 'オートクルーズ';
    case 'manual':
      return '手動';
    case 'sensor':
      return '実測';
    case 'brake':
      return 'ブレーキ';
    default:
      return '手動（OFF）';
  }
}

function freeDemoHint(now: number): string {
  if (!freeRider || !engine) {
    return ridePaused ? '一時停止中' : 'フリー走行';
  }
  const branch = freeRider.nextBranch(engine.s);
  const remaining = route ? route.total - engine.s : Infinity;
  const waitVisible =
    Boolean(freeWaitHint) &&
    (remaining <= FREE_RIDE.waitHintNearM || engine.v < FREE_RIDE.waitHintSpeedMps);
  return formatFreeHint({
    paused: ridePaused,
    flashText: freeHintUntil > now ? freeHintText : '',
    branch,
    waitHint: freeWaitHint,
    waitVisible,
    sensorConnected: sensor.connected,
    hasStandardPad: freePadHasStandard,
    hasPad: freePadHasPad,
    cruiseEnabled: freeCruiseEnabled,
  });
}

function refreshFreeRouteViews(replan: boolean): void {
  if (!freeMode || !freeRider || !freeRider.route || !engine) return;
  const r = freeRider.route;
  route = r;
  const display = freeDisplayWindow(r, engine.s);
  mapView.updateRideRoute(r, display.route);
  if (replan) mapView.reprojectRideTransit(r);
  routeCues = [];
  if (replan) {
    cueRoadNames.clear();
    cueRoadAttempts.clear();
    lastCueLookupAt = 0;
  }
  lastGuideKey = '';
  freeLastMiniFrom = -1;
  freeLastMiniTotal = -1;
  if (screen === 'ride') syncMiniVisibility();
}

function tickFreeRide(now: number, prevS?: number): void {
  if (!freeMode || ridePaused || !freeRider || !engine || !freeRider.route) return;
  const r = freeRider.route;
  // Right-edge page turn happens even around the extendBelowM boundary (early return below).
  maybeAdvanceFreeProfile();
  if (
    prevS !== undefined &&
    prevS < engine.s &&
    freeRider.crossedTurnBetween(prevS, engine.s, FREE_TURN_MIN_DEG)
  ) {
    anchorFreeProfileWindow(true);
  }
  const remaining = r.total - engine.s;
  if (remaining >= FREE_RIDE.extendBelowM && freeWaitSince === 0) return;
  if (now - freeLastTileFetchAt >= 1000) {
    freeLastTileFetchAt = now;
    const pos = engine.position();
    const riderRef = freeRider;
    const useDem = freeUsesDem;
    void mapView
      .prefetchMainRoadTilesAround(pos.lon, pos.lat, 1)
      .then(async (batch) => {
        if (useDem) {
          await freeRideDemCache.ensureTilesWithin(batch.loadedTiles, 2000);
        }
        if (freeMode && freeRider === riderRef) {
          riderRef.addRoadFeatures(batch.features, batch.loadedTiles);
        }
      })
      .catch(() => {
        /* wait-tiles hint handles network errors */
      });
  }
  const res = freeRider.extendIfNeeded(engine.s, FREE_RIDE.planAheadM);
  if (res.extended) {
    refreshFreeRouteViews(false);
    // If the cursor was parked at the right edge, the new road may now allow the next page.
    maybeAdvanceFreeProfile();
    if (res.usedUturn) setFreeHint('行き止まりのため折り返します', 2600);
    if (res.status === 'waiting-tiles') {
      if (freeWaitSince === 0) freeWaitSince = now;
      freeWaitHint = '地図データを読み込み中…';
    } else if (res.status === 'uturn-limit') {
      if (freeWaitSince === 0) freeWaitSince = now;
      freeWaitHint = 'この先に大きな道がないため待機中（一時停止から終了できます）';
    } else {
      freeWaitSince = 0;
      freeWaitHint = '';
    }
    return;
  }
  if (res.status === 'waiting-tiles') {
    if (freeWaitSince === 0) freeWaitSince = now;
    freeWaitHint =
      now - freeWaitSince >= FREE_RIDE.frontierWaitMs
        ? '地図データを読み込めません（通信を確認してください）'
        : '地図データを読み込み中…';
  } else if (res.status === 'uturn-limit' || res.status === 'no-road') {
    if (freeWaitSince === 0) freeWaitSince = now;
    freeWaitHint = 'この先に大きな道がないため待機中（一時停止から終了できます）';
  } else {
    freeWaitSince = 0;
    freeWaitHint = '';
  }
}

function updateFreeMinimapWindow(): void {
  if (!freeMode || !freeRider || !freeRider.route || !engine) return;
  if (
    miniSettings.mode === 'none' ||
    !els.camPanel.classList.contains('hidden') ||
    !els.modelInfo.classList.contains('hidden')
  ) {
    return;
  }
  const r = freeRider.route;
  const fromS = Math.max(0, Math.min(r.total, engine.s - FREE_RIDE.displayBeforeM));
  const needs =
    freeLastMiniFrom < 0 ||
    Math.abs(fromS - freeLastMiniFrom) >= FREE_RIDE.miniRefreshM ||
    freeLastMiniTotal !== r.total;
  if (needs) {
    const display = freeDisplayWindow(r, engine.s);
    minimap.setRoute(display.route);
    minimap.setTransitStops(mapView.transitAlongRoute());
    applyMiniState();
    freeLastMiniFrom = display.fromS;
    freeLastMiniTotal = r.total;
  }
  const pos = engine.position();
  const actualFrom = freeLastMiniFrom >= 0 ? freeLastMiniFrom : fromS;
  minimap.update(pos.lon, pos.lat, pos.heading, Math.max(0, engine.s - actualFrom));
}

function syncMiniVisibility(): void {
  const r = route;
  const show =
    screen === 'ride' &&
    r !== null &&
    miniSettings.mode !== 'none' &&
    els.camPanel.classList.contains('hidden') &&
    els.modelInfo.classList.contains('hidden');
  if (!show || !r) {
    minimap.hide();
    return;
  }
  let center: [number, number];
  if (engine) {
    const pos = engine.position();
    center = [pos.lon, pos.lat];
  } else {
    center = [r.points[0].lon, r.points[0].lat];
  }
  let displayRoute = r;
  let offsetS = 0;
  if (freeMode) {
    const display = freeDisplayWindow(r, engine ? engine.s : 0);
    displayRoute = display.route;
    offsetS = display.fromS;
    freeLastMiniFrom = display.fromS;
    freeLastMiniTotal = r.total;
  }
  minimap.setRoute(displayRoute);
  minimap.setTransitStops(mapView.transitAlongRoute());
  applyMiniState();
  minimap.show(activeMiniSize(), center);
  if (engine) {
    const pos = engine.position();
    minimap.update(pos.lon, pos.lat, pos.heading, Math.max(0, engine.s - offsetS));
  }
}

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function renderModelInfo(): void {
  const m = MODEL;
  els.modelInfo.innerHTML =
    `<h3>推定モデル（実測はケイデンスと時間のみ）</h3>` +
    `<p>1漕ぎの進み: ${developmentM.toFixed(1)} m/回転（設定で変更可）。平坦時の速度 = ケイデンス/60 × ${developmentM.toFixed(1)} m/秒換算（60rpm ${flatSpeedKmh(60, developmentM).toFixed(1)}km/h、90rpm ${flatSpeedKmh(90, developmentM).toFixed(1)}km/h、上限 ${Math.round(m.maxEqSpeedMps * 3.6)}km/h）</p>` +
    `<p>勾配: パワー仮定の抵抗比（下の F）で平坦時速度を補正（登りは抵抗比の ${m.uphillGradeExponent} 乗で緩和、下りはそのまま速く）</p>` +
    `<p>推定パワー（参考値）: P = ${m.pRefW}W × min(ケイデンス, ${m.maxCadenceRpm}) / ${m.refCadenceRpm}</p>` +
    `<p>抵抗: F = m g sinθ + Crr m g cosθ + ½ ρ CdA v²</p>` +
    `<p>慣性: 平衡速度へ時定数 τ で追従（加速 ${m.tauAccelSec}秒 / 惰性 ${m.tauCoastSec}秒）</p>` +
    `<p>定数: m=${m.massKg}kg, Crr=${m.crr}, CdA=${m.cda}, ρ=${m.rho}, g=${m.g}` +
    `／勾配は ±${Math.round(m.gradeClamp * 100)}% クランプ、前方 ${m.gradeWindowM}m 平均</p>` +
    `<p>センサー: 通知が ${m.cadenceTimeoutMs / 1000} 秒途切れたら 0rpm、ケイデンス平滑 τ=${m.cadenceEmaTauSec}秒</p>`;
}

function syncDevelopment(): void {
  els.devInput.value = developmentM.toFixed(1);
  els.devHint.textContent =
    `60rpm≒${flatSpeedKmh(60, developmentM).toFixed(1)}km/h` +
    ` / 90rpm≒${flatSpeedKmh(90, developmentM).toFixed(1)}km/h`;
}

function readDevelopment(): void {
  developmentM = normalizeDevelopment(els.devInput.value);
  saveDevelopment(developmentM);
  syncDevelopment();
  if (engine) engine.developmentM = developmentM;
  renderModelInfo();
}

els.devInput.addEventListener('change', readDevelopment);

function renderQuickStatus(): void {
  if (quickSave) {
    els.btnQuickLoad.disabled = false;
    els.quickStatus.textContent = `保存済み: ${quickSaveSummary(quickSave)}`;
  } else {
    els.btnQuickLoad.disabled = true;
    els.quickStatus.textContent = 'クイック保存なし';
  }
}

function saveQuickNow(): void {
  if (screen !== 'ride' || !engine || !route || freeMode) return;
  let ok = false;
  try {
    const snap = makeQuickSave({
      route,
      ride: engine.snapshot(),
      cam,
      activePreset,
      developmentM,
      mapMode,
      mapQuality,
      rideFps,
    });
    ok = saveQuickSave(snap);
    if (ok) {
      quickSave = snap;
      renderQuickStatus();
    }
  } catch {
    ok = false;
  }
  els.btnQuickSave.textContent = ok ? '保存しました' : '保存できません';
  els.btnQuickSave.classList.toggle('saved', ok);
  els.quickAnnounce.textContent = ok ? 'クイック保存しました' : 'クイック保存に失敗しました';
  if (quickSaveFlashTimer !== null) window.clearTimeout(quickSaveFlashTimer);
  quickSaveFlashTimer = window.setTimeout(() => {
    quickSaveFlashTimer = null;
    els.btnQuickSave.textContent = 'クイック保存';
    els.btnQuickSave.classList.remove('saved');
  }, 1500);
}

function loadQuickNow(): void {
  cancelFreeStartPending();
  const fresh = loadQuickSave();
  if (!fresh) {
    quickSave = null;
    renderQuickStatus();
    els.setupHint.textContent = 'クイック保存がありません';
    return;
  }
  let savedRoute: RouteData;
  try {
    savedRoute = quickSaveToRoute(fresh);
  } catch {
    els.setupHint.textContent = 'クイック保存のルートを読み込めません';
    return;
  }
  quickSave = fresh;
  setMapMode(fresh.mapMode);
  setMapQuality(fresh.mapQuality);
  setRideFps(fresh.rideFps);
  developmentM = fresh.developmentM;
  saveDevelopment(developmentM);
  syncDevelopment();
  renderModelInfo();
  Object.assign(cam, fresh.cam);
  activePreset = fresh.activePreset;
  syncCamInputs();
  renderPresetRows();
  applyBuilding();
  routeSeq++;
  currentAbort?.abort();
  currentAbort = null;
  route = savedRoute;
  routeWarning = null;
  rideOrigin = { kind: 'quick' };
  els.scenarioPanel.classList.add('hidden');
  syncPanelAria();
  start = { lon: savedRoute.points[0].lon, lat: savedRoute.points[0].lat };
  const last = savedRoute.points[savedRoute.points.length - 1];
  end = { lon: last.lon, lat: last.lat };
  pickMode = 'end';
  updatePickButtons();
  mapView.setMarkers(start, end);
  mapView.drawRoute(savedRoute);
  // Quick load resumes the saved ride directly (it does not re-record history).
  startRide();
  if (engine) {
    engine.restore(fresh.ride);
    Object.assign(camNow, cam);
    gradeNow = engine.grade;
    profileHandle?.update(engine.s);
    // startRide() ran updateHudNow() at s=0 before restore; force location/transit/minimap
    // to refresh immediately from the restored position instead of waiting up to 1s.
    lastLocAt = 0;
    lastLocPos = null;
    lastLocMissing = false;
    lastLocRoadResolved = false;
    lastLocAreaResolved = false;
    lastTransitTickAt = 0;
    lastMiniAt = 0;
    lastHudAt = 0;
    updateHudNow();
    updateCamera();
    const pos = engine.position();
    if (miniSettings.mode !== 'none' && els.camPanel.classList.contains('hidden')) {
      minimap.setTransitStops(mapView.transitAlongRoute());
      minimap.update(pos.lon, pos.lat, pos.heading, engine.s);
    }
  }
  els.quickAnnounce.textContent = 'クイック保存から再開しました';
  renderQuickStatus();
}

function showPreview(r: RouteData, warning: string | null): void {
  els.previewName.textContent = r.name;
  els.previewSource.textContent = SOURCE_LABEL[r.source];
  const km = (r.total / 1000).toFixed(2);
  const estMin = Math.max(1, Math.round((r.total / 1000 / 18) * 60));
  els.previewStats.textContent =
    `距離 ${km} km ／ 獲得標高 ${Math.round(r.ascent)} m ／ 推定所要 ${estMin} 分（18km/h想定）`;
  if (warning) {
    els.previewWarning.textContent = warning;
    els.previewWarning.classList.remove('hidden');
  } else {
    els.previewWarning.textContent = '';
    els.previewWarning.classList.add('hidden');
  }
  els.preview.classList.remove('hidden');
}

mapView.onClick((p) => {
  if (screen !== 'setup') return;
  if (pickMode === 'start') {
    start = p;
    mapView.setMarkers(start, end);
    if (end) {
      void buildRouteFromSelection();
    } else {
      setPickMode('end');
    }
    return;
  }
  if (!start) {
    start = p;
    mapView.setMarkers(start, null);
    els.setupHint.textContent = '終点をクリック';
    return;
  }
  end = p;
  mapView.setMarkers(start, end);
  void buildRouteFromSelection();
});

async function buildRouteFromSelection(): Promise<void> {
  if (!start || !end) return;
  cancelFreeStartPending();
  const seq = ++routeSeq;
  const controller = beginRouteRequest();
  els.setupHint.textContent = 'ルート生成中...';
  els.preview.classList.add('hidden');
  try {
    const result = await routeBetween(start, end, controller.signal);
    if (seq !== routeSeq) return;
    if (!result.route) {
      route = null;
      routeWarning = null;
      mapView.clearRoute();
      els.preview.classList.add('hidden');
      els.setupHint.textContent = result.error ?? 'ルートを生成できませんでした';
      return;
    }
    route = result.route;
    if (result.adjustedStart) {
      start = result.adjustedStart;
      mapView.setMarkers(start, end);
    }
    rideOrigin = { kind: 'generated' };
    routeWarning = result.warning ?? null;
    mapView.drawRoute(route);
    showPreview(route, routeWarning);
    recordHistory();
    pickMode = 'end';
    updatePickButtons();
    els.setupHint.textContent = routeWarning
      ? 'ルート生成完了（警告あり）。地図クリックで終点変更／「始点」で始点変更'
      : 'ルート生成完了（地図クリックで終点変更／「始点」で始点変更）';
  } catch (e) {
    if (seq !== routeSeq || isAbortError(e)) return;
    route = null;
    routeWarning = null;
    mapView.clearRoute();
    els.preview.classList.add('hidden');
    els.setupHint.textContent =
      e instanceof Error ? `ルート生成に失敗: ${e.message}` : 'ルート生成に失敗しました';
  }
}

function renderScenarioList(): void {
  els.scenarioTabs.innerHTML = '';
  for (const km of SCENARIO_DISTANCES) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'scenario-tab';
    tab.dataset.scenarioKm = String(km);
    tab.textContent = `${km}km`;
    tab.classList.toggle('active', km === selectedScenarioKm);
    tab.setAttribute('aria-pressed', String(km === selectedScenarioKm));
    tab.addEventListener('click', () => {
      selectedScenarioKm = km;
      renderScenarioList();
    });
    els.scenarioTabs.appendChild(tab);
  }
  els.scenarioList.innerHTML = '';
  for (const def of scenariosForKm(selectedScenarioKm)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scenario-item';
    btn.dataset.scenario = def.id;
    const km = document.createElement('span');
    km.className = 'scenario-km';
    km.textContent = `${def.lengthKm.toFixed(1)}km`;
    const body = document.createElement('span');
    const title = document.createElement('span');
    title.className = 'scenario-title';
    title.textContent = def.title;
    const desc = document.createElement('span');
    desc.className = 'scenario-desc';
    desc.textContent = `${scenarioViaText(def)} ／ ${def.description}`;
    body.append(title, desc);
    btn.append(km, body);
    btn.addEventListener('click', () => {
      void loadScenario(def);
    });
    els.scenarioList.appendChild(btn);
  }
}

async function loadScenario(def: ScenarioDef): Promise<void> {
  cancelFreeStartPending();
  const seq = ++routeSeq;
  const controller = beginRouteRequest();
  els.scenarioPanel.classList.add('hidden');
  syncPanelAria();
  els.setupHint.textContent = `シナリオ「${def.title}」を読み込み中...`;
  els.preview.classList.add('hidden');
  try {
    const r = await loadStaticRoute(def.file, 'scenario', controller.signal);
    if (seq !== routeSeq) return;
    route = r;
    routeWarning = null;
    rideOrigin = { kind: 'scenario', km: def.km, title: def.title };
    start = { lon: r.points[0].lon, lat: r.points[0].lat };
    end = { lon: r.points[r.points.length - 1].lon, lat: r.points[r.points.length - 1].lat };
    mapView.setMarkers(start, end);
    mapView.drawRoute(r);
    showPreview(r, null);
    recordHistory();
    pickMode = 'end';
    updatePickButtons();
    els.setupHint.textContent = `シナリオ「${def.km}km ${def.title}」読込完了（地図クリックで終点変更／「始点」で始点変更）`;
  } catch (e) {
    if (seq !== routeSeq || isAbortError(e)) return;
    els.setupHint.textContent = e instanceof Error ? e.message : 'シナリオを読み込めません';
  }
}

function clearSelection(): void {
  cancelFreeStartPending();
  routeSeq++;
  currentAbort?.abort();
  currentAbort = null;
  start = { ...DEFAULT_START_POINT };
  end = null;
  route = null;
  routeWarning = null;
  rideOrigin = { kind: 'generated' };
  mapView.clearRoute();
  mapView.setMarkers(start, null);
  els.preview.classList.add('hidden');
  els.scenarioPanel.classList.add('hidden');
  syncPanelAria();
  pickMode = 'end';
  updatePickButtons();
  els.setupHint.textContent = DEFAULT_HINT;
}

function disposeDemoSource(): void {
  demoSource?.dispose();
  demoSource = null;
}

function startRide(): void {
  routeSeq++;
  currentAbort?.abort();
  currentAbort = null;
  freeStartToken++;
  freeStarting = false;
  els.btnFreeRide.disabled = false;
  els.btnFreeRide.textContent = 'フリー走行';
  els.btnAgain.disabled = false;
  freeMode = false;
  ridePaused = false;
  freeRider = null;
  freePrevSetup = null;
  freeLastTileFetchAt = 0;
  lastRideWasFree = false;
  freeWaitSince = 0;
  freeWaitHint = '';
  freeHintUntil = 0;
  freeCadenceMode = 'off';
  freeKeyBrake = false;
  freePadBrake = false;
  freePadMemory = createPadControlMemory();
  freePadHasStandard = false;
  freePadHasPad = false;
  freeLastPadPoll = -Infinity;
  freePauseReturnFocus = null;
  freeUsesDem = false;
  freeProfileWindow = null;
  freeStartPoint = null;
  if (!route) return;
  engine = new RideEngine(route, developmentM);
  disposeDemoSource();
  demoSource = new KeyboardCadenceSource(90);

  screen = 'ride';
  els.setup.classList.add('hidden');
  els.result.classList.add('hidden');
  els.ride.classList.remove('hidden');
  els.modelInfo.classList.add('hidden');
  els.camPanel.classList.add('hidden');
  els.scenarioPanel.classList.add('hidden');
  els.freePause.classList.add('hidden');
  els.freePauseBackdrop.classList.add('hidden');
  els.btnQuit.textContent = '一時停止';
  els.btnQuickSave.classList.remove('hidden');
  els.sbProgress.style.display = '';
  els.hudRemLabel.textContent = '残り';
  els.hudRemUnit.textContent = 'km';
  els.resTitle.textContent = 'ゴール';
  els.resAscentLabel.textContent = '獲得標高';
  els.resultHint.textContent = '';
  els.demoHint.textContent = '';
  syncPanelAria();
  syncCamInputs();
  renderPresetRows();
  els.demoHint.classList.remove('hidden');
  rideBleNotice = null;
  updateRideSourceDisplay();
  refreshRideBleButton();
  syncBlePanels();

  mapView.enterRide(route);
  void wakeLock.enable();
  miniRouteOffset = 0;
  minimap.setRoute(route, true);
  syncMiniVisibility();
  // Start from a flatter, wider camera and glide into the ride view instead of cutting.
  Object.assign(camNow, cam);
  camNow.pitch = Math.min(cam.pitch, 40);
  camNow.zoom = Math.min(cam.zoom, 16);
  camNow.lookAhead = 0;
  camNow.topPad = 0;
  profileBaseS = 0;
  profileHandle = createProfile(els.profile, route, { spanM: route.total });
  profileHandle.update(0);
  els.profile.dataset.fromS = '0';
  els.profile.dataset.toS = route.total.toFixed(1);
  updateProfileRangeLabel(profileHandle);
  resetRideGuidance(route);
  gradeNow = 0;
  acc = 0;
  frameErrorNotified = false;
  lastFrameAt = performance.now();
  lastHudAt = 0;
  lastRideRenderAt = 0;
  updateHudNow();
  updateCamera();
}

function setFreePrepareMessage(text: string): void {
  if (!freeStarting) return;
  if (screen === 'result') els.resultHint.textContent = text;
  else els.setupHint.textContent = text;
}

function setFreeStartingUi(starting: boolean): void {
  freeStarting = starting;
  els.btnFreeRide.disabled = false;
  els.btnFreeRide.textContent = starting ? '中止' : 'フリー走行';
  els.btnAgain.disabled = starting;
}

function cancelFreeStartPending(): void {
  if (!freeStarting) return;
  freeStartToken++;
  setFreeStartingUi(false);
  if (screen === 'result') els.resultHint.textContent = 'フリー走行を中止しました';
  else els.setupHint.textContent = 'フリー走行を中止しました';
}

function startFreeRide(): void {
  if (freeMode) return;
  if (freeStarting) {
    cancelFreeStartPending();
    return;
  }
  if (!(screen === 'setup' || (screen === 'result' && lastRideWasFree))) return;
  if (screen === 'setup') {
    freePrevSetup = {
      route,
      routeWarning,
      start: start ? { ...start } : null,
      end: end ? { ...end } : null,
      origin: rideOrigin,
    };
  }
  freeStartToken++;
  const requestId = freeStartToken;
  setFreeStartingUi(true);
  setFreePrepareMessage(
    screen === 'result'
      ? 'フリー走行を準備中…（Esc または「中止」でキャンセルできます）'
      : 'フリー走行の準備中（主要道路を探しています）… Esc または「中止」でキャンセルできます',
  );
  const startPoint = start ? { ...start } : { ...DEFAULT_START_POINT };
  const deadline = performance.now() + FREE_RIDE.startDeadlineMs;
  // Only 3D terrain gives free riding an elevation profile/grade; hillshade and OFF stay flat.
  let useDem = effectiveRelief() === 'terrain';
  void (async () => {
    try {
      // Keep preparation bounded: DEM is an experiment, so a slow DEM server must not eat the
      // whole start deadline. Tiles keep loading in the background after the wait budget.
      let demWaitMs = useDem ? Math.min(3000, FREE_RIDE.startDeadlineMs / 3) : 0;
      const waitDem = async (
        tiles: readonly { z: number; x: number; y: number }[],
      ): Promise<boolean> => {
        if (!useDem || tiles.length === 0) return true;
        if (demWaitMs <= 0) return false;
        const started = performance.now();
        const ok = await freeRideDemCache.ensureTilesWithin(tiles, demWaitMs);
        demWaitMs = Math.max(0, demWaitMs - (performance.now() - started));
        return ok;
      };
      if (useDem) {
        const ok = await waitDem(demTilesAroundPoint(startPoint.lon, startPoint.lat, 1));
        if (requestId !== freeStartToken) return;
        // If DEM is not ready in time, keep this ride flat and consistent (same fallback idea
        // as relief auto-OFF) rather than mixing a partially elevated route.
        if (!ok) useDem = false;
      }
      const elevationAt = useDem
        ? (lon: number, lat: number): number | null => freeRideDemCache.elevationAt(lon, lat)
        : null;
      const rider = new FreeRider(startPoint, FREE_RIDE.startSnapM, elevationAt);
      let ready = false;
      let sawTileSuccess = false;
      let sawAnyRoad = false;
      let attempts = 0;
      while (requestId === freeStartToken && performance.now() < deadline) {
        const queried = mapView.queryMainRoads();
        if (queried.length > 0) sawAnyRoad = true;
        rider.addRoadFeatures(queried);
        if (rider.start(FREE_RIDE.planAheadM, FREE_RIDE.minStartRouteM)) {
          ready = true;
          break;
        }
        if (!mapView.isStyleReady()) {
          const remaining = deadline - performance.now();
          if (remaining <= 0) break;
          await mapView.waitForStyleReady(Math.min(remaining, 1000));
          continue;
        }
        const remaining = deadline - performance.now();
        if (remaining <= 0) break;
        const batch = await mapView.prefetchMainRoadTilesAround(
          startPoint.lon,
          startPoint.lat,
          attempts === 0 ? 0 : 1,
          { timeoutMs: Math.min(FREE_RIDE.tileFetchTimeoutMs, Math.max(1000, remaining)) },
        );
        if (requestId !== freeStartToken) return;
        await waitDem(batch.loadedTiles);
        if (requestId !== freeStartToken) return;
        if (batch.loadedTiles.length > 0) sawTileSuccess = true;
        if (batch.features.length > 0) sawAnyRoad = true;
        rider.addRoadFeatures(batch.features, batch.loadedTiles);
        if (rider.start(FREE_RIDE.planAheadM, FREE_RIDE.minStartRouteM)) {
          ready = true;
          break;
        }
        attempts++;
        await new Promise<void>((resolve) => setTimeout(resolve, 200));
      }
      if (requestId !== freeStartToken) return;
      if (!ready || !rider.route) {
        setFreePrepareMessage(
          sawTileSuccess || sawAnyRoad
            ? '近くに走行できる主要道路が見つかりませんでした。始点を大通り沿いに変えてからもう一度お試しください'
            : '主要道路の地図データを読み込めませんでした。通信と地図の読み込みを確認してもう一度お試しください',
        );
        return;
      }
      routeSeq++;
      currentAbort?.abort();
      currentAbort = null;
      freeRider = rider;
      freeMode = true;
      ridePaused = false;
      freeCruiseEnabled = FREE_RIDE.autoCruiseDefault;
      freeLastTileFetchAt = 0;
      freePadMemory = createPadControlMemory();
      freePadBrake = false;
      freeKeyBrake = false;
      freePadHasStandard = false;
      freePadHasPad = false;
      freeLastPadPoll = -Infinity;
      freeCadenceMode = sensor.connected ? 'sensor' : 'off';
      freeWaitSince = 0;
      freeWaitHint = '';
      freeHintText = '';
      freeHintUntil = 0;
      freeLastMiniFrom = -1;
      freeLastMiniTotal = -1;
      freeUsesDem = useDem;
      freeStartPoint = { ...startPoint };
      lastRideWasFree = false;
      const r = rider.route;
      route = r;
      routeWarning = null;
      end = null;
      start = { lon: r.points[0].lon, lat: r.points[0].lat };
      els.preview.classList.add('hidden');
      els.scenarioPanel.classList.add('hidden');
      els.bleGuide.classList.add('hidden');
      els.bleWait.classList.add('hidden');
      syncPanelAria();
      beginFreeRideScreen(r);
      void mapView
        .prefetchMainRoadTilesAround(startPoint.lon, startPoint.lat, 1)
        .then(async (batch) => {
          if (useDem) {
            await freeRideDemCache.ensureTilesWithin(batch.loadedTiles, 2000);
          }
          if (freeMode && freeRider === rider) {
            rider.addRoadFeatures(batch.features, batch.loadedTiles);
          }
        })
        .catch(() => {
          /* retry happens from tickFreeRide */
        });
    } catch (e) {
      console.warn('[free] 開始準備でエラー', e);
      if (requestId === freeStartToken) {
        setFreePrepareMessage('フリー走行を開始できませんでした。もう一度お試しください');
      }
    } finally {
      if (requestId === freeStartToken) setFreeStartingUi(false);
    }
  })();
}

function beginFreeRideScreen(r: RouteData): void {
  els.resultHint.textContent = '';
  route = r;
  engine = new RideEngine(r, developmentM);
  // Free ride with DEM may start at sea level (all elevations 0); force grade evaluation on so
  // later climbs are not disabled just because the initial samples happened to be flat.
  if (freeUsesDem) engine.setElevationAvailable(true);
  disposeDemoSource();
  demoSource = new KeyboardCadenceSource(90);

  screen = 'ride';
  els.setupHint.textContent = DEFAULT_HINT;
  els.setup.classList.add('hidden');
  els.result.classList.add('hidden');
  els.ride.classList.remove('hidden');
  els.modelInfo.classList.add('hidden');
  els.camPanel.classList.add('hidden');
  els.scenarioPanel.classList.add('hidden');
  els.freePause.classList.add('hidden');
  els.freePauseBackdrop.classList.add('hidden');
  els.btnQuit.textContent = '一時停止';
  els.btnQuickSave.classList.add('hidden');
  els.sbProgress.style.display = 'none';
  els.sbRem.textContent = '—';
  syncPanelAria();
  syncCamInputs();
  renderPresetRows();
  els.demoHint.classList.remove('hidden');
  rideBleNotice = null;
  updateRideSourceDisplay();
  refreshRideBleButton();
  syncBlePanels();

  mapView.enterRide(r);
  void wakeLock.enable();
  miniRouteOffset = 0;
  Object.assign(camNow, cam);
  camNow.pitch = Math.min(cam.pitch, 40);
  camNow.zoom = Math.min(cam.zoom, 16);
  camNow.lookAhead = 0;
  camNow.topPad = 0;
  freeLastMiniFrom = -1;
  freeLastMiniTotal = -1;
  syncMiniVisibility();
  freeProfileWindow = null;
  anchorFreeProfileWindow();
  resetRideGuidance(r);
  els.sbRem.textContent = '—';
  els.sbProgress.style.transform = 'scaleX(0)';
  gradeNow = 0;
  acc = 0;
  frameErrorNotified = false;
  lastFrameAt = performance.now();
  lastHudAt = 0;
  lastRideRenderAt = 0;
  lastMiniAt = 0;
  lastPadCheck = 0;
  els.demoHint.textContent = freeDemoHint(performance.now());
  updateHudNow();
  updateCamera();
}

function updateFreePauseState(): void {
  if (sensor.connected) {
    els.freePauseCruise.textContent = '実測（CAD70接続中）';
    els.btnFreeCruise.disabled = true;
  } else {
    els.freePauseCruise.textContent = freeCruiseEnabled ? 'ON' : 'OFF（手動）';
    els.btnFreeCruise.disabled = false;
  }
}

function updatePauseDialog(): void {
  const isFree = freeMode;
  for (const el of els.freePause.querySelectorAll<HTMLElement>('[data-free-only]')) {
    el.classList.toggle('hidden', !isFree);
  }
  const r = route;
  const startInfo = freeStartPoint
    ? mapView.locate(freeStartPoint.lon, freeStartPoint.lat).area
    : null;
  const info = buildPauseRideInfo({
    freeMode: isFree,
    origin: rideOrigin,
    routeName: r?.name ?? '',
    routeSource: r?.source ?? 'free',
    totalM: r?.total ?? 0,
    ascentM: r?.ascent ?? 0,
    freeUsesDem,
    freeStartArea: startInfo,
    freeStart: freeStartPoint,
    freeDistanceM: engine?.s,
  });
  els.pauseRouteKind.textContent = info.kind;
  els.pauseRouteName.textContent = info.name;
  els.pauseRouteMeta.textContent = info.meta;
  els.freePauseDesc.textContent = isFree
    ? '一時停止中です。再開すると続きから走ります。'
    : '一時停止中です。「再開」で続きから走ります。「走行を終える」で設定画面に戻ります（続きは「クイック保存」で保存できます）。';
  if (isFree) updateFreePauseState();
}

function openPause(): void {
  if (screen !== 'ride' || !route || !engine || ridePaused) return;
  els.modelInfo.classList.add('hidden');
  els.camPanel.classList.add('hidden');
  syncPanelAria();
  syncMiniVisibility();
  ridePaused = true;
  freePauseReturnFocus = document.activeElement;
  updatePauseDialog();
  els.freePause.classList.remove('hidden');
  els.freePauseBackdrop.classList.remove('hidden');
  freeKeyBrake = false;
  freePadBrake = false;
  updateRideSourceDisplay();
  els.demoHint.textContent = '一時停止中';
  els.btnFreeResume.focus();
}

function closePause(): void {
  if (!ridePaused) return;
  els.freePause.classList.add('hidden');
  els.freePauseBackdrop.classList.add('hidden');
  ridePaused = false;
  freeKeyBrake = false;
  freePadBrake = false;
  lastFrameAt = performance.now();
  if (!freeMode) els.demoHint.textContent = '';
  updateRideSourceDisplay();
  if (freePauseReturnFocus instanceof HTMLElement && freePauseReturnFocus.isConnected) {
    freePauseReturnFocus.focus();
  }
  freePauseReturnFocus = null;
}

function togglePause(): void {
  if (screen !== 'ride' || !route || !engine) return;
  if (ridePaused) closePause();
  else openPause();
}

function toggleFreeCruise(): void {
  if (!freeMode || screen !== 'ride') return;
  if (sensor.connected) {
    setFreeHint('CAD70接続中は実測で進みます');
    return;
  }
  freeCruiseEnabled = !freeCruiseEnabled;
  setFreeHint(freeCruiseEnabled ? 'オートクルーズON' : 'オートクルーズOFF（手動）', 1800);
  updateFreePauseState();
  updateRideSourceDisplay();
}

function handleFreeBranch(direction: 'left' | 'straight' | 'right' | 'auto'): void {
  if (!freeMode || ridePaused || !freeRider || !engine) return;
  const branch = freeRider.nextBranch(engine.s);
  if (!branch) {
    setFreeHint('今のルートに選べる分岐はありません', 1600);
    return;
  }
  const result = freeRider.chooseBranch(engine.s, direction);
  if (!result.ok) {
    if (result.reason === 'locked') {
      setFreeHint('まもなく交差点です。次の分岐で選べます', 1800);
    } else if (result.reason === 'no-route') {
      setFreeHint(
        direction === 'left'
          ? '左に大きな道はありません'
          : direction === 'right'
            ? '右に大きな道はありません'
            : '直進できる大きな道はありません',
        1800,
      );
    } else {
      setFreeHint('分岐を変更できませんでした', 1600);
    }
    return;
  }
  const label =
    direction === 'left'
      ? '左折'
      : direction === 'right'
        ? '右折'
        : direction === 'straight'
          ? '直進'
          : 'おまかせ';
  if (result.changed) {
    refreshFreeRouteViews(true);
    // Replanning only changes the visible tail if the branch is inside the current page.
    if (!freeProfileWindow || branch.s <= freeProfileWindow.toS + 0.5) {
      redrawFreeProfileSameBounds();
    }
    lastGuideKey = '';
    updateHudNow();
    setFreeHint(
      direction === 'auto'
        ? 'おまかせに戻しました'
        : `${label}を選択しました（次の交差点）｜変更は ← → / ↑`,
      2200,
    );
  } else {
    setFreeHint(direction === 'auto' ? 'すでにおまかせです' : `すでに${label}を選択中です`, 1600);
  }
}

function smoothCamera(dt: number): void {
  const k = 1 - Math.exp(-dt / 0.22);
  for (const key of ['pitch', 'zoom', 'lookAhead', 'topPad'] as const) {
    const diff = cam[key] - camNow[key];
    camNow[key] = Math.abs(diff) < 0.01 ? cam[key] : camNow[key] + diff * k;
  }
  const bDiff = cam.building - camNow.building;
  camNow.building = Math.abs(bDiff) < 0.01 ? cam.building : camNow.building + bDiff * k;
  if (Math.abs(camNow.building - lastAppliedBuilding) > 0.01) {
    lastAppliedBuilding = camNow.building;
    mapView.setBuildingScale(camNow.building);
  }
}

function updateCamera(): void {
  if (!engine || !route) return;
  const pos = engine.position();
  // Grade cues: pitch + horizon padding + zoom work together so ~2-4% city grades read clearly.
  const pitch = gradePitchFor(gradeNow, camNow.pitch);
  const zoom = gradeZoomFor(gradeNow, camNow.zoom);
  // At very high zoom, a large look-ahead would push the rider marker off screen.
  // Clamp the effective look-ahead so the rider stays visible above the profile bar.
  const metersPerPx =
    (MERCATOR_M_PER_PX_Z0 * Math.cos((pos.lat * Math.PI) / 180)) / Math.pow(2, zoom);
  const maxLookAhead = Math.max(0.2, viewportHeight * LOOKAHEAD_SCREEN_FRACTION * metersPerPx);
  const effectiveLook = Math.min(camNow.lookAhead, maxLookAhead);
  const look = sampleAt(route, Math.min(route.total, engine.s + effectiveLook));
  const basePad = camNow.topPad;
  const horizonShift = horizonOffsetForGrade(gradeNow);
  // Integer top padding: sub-pixel grade changes do not need a new camera state.
  const topPad = Math.round(Math.max(0, Math.min(740, basePad + horizonShift)));
  // Padding shifts map content (and the rider) by shift/2; counter-shift the rider icon so
  // only the horizon/scene moves vertically with the slope.
  const appliedShift = topPad - basePad;
  mapView.updateRide(pos, pos.heading, look, pitch, zoom, topPad, -appliedShift / 2);
}

const GUIDE_ICON_LEFT =
  '<svg viewBox="0 0 24 24"><path d="M16 21v-8a4 4 0 0 0-4-4H7"/><path d="M11 5 7 9l4 4"/></svg>';
const GUIDE_ICON_RIGHT =
  '<svg viewBox="0 0 24 24"><path d="M8 21v-8a4 4 0 0 1 4-4h5"/><path d="M13 5l4 4-4 4"/></svg>';
const GUIDE_ICON_GOAL =
  '<svg viewBox="0 0 24 24"><path d="M6 21V4"/><path d="M6 5h11l-2 4 2 4H6"/></svg>';
const GUIDE_ICON_STRAIGHT =
  '<svg viewBox="0 0 24 24"><path d="M12 21V5"/><path d="M7 10l5-5 5 5"/></svg>';
const GUIDE_ICON_STOP =
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M9 12h6"/></svg>';

function resetRideGuidance(r: RouteData): void {
  routeCues = freeMode ? [] : buildRouteCues(r);
  cueRoadNames.clear();
  cueRoadAttempts.clear();
  lastCueLookupAt = 0;
  lastLocAt = 0;
  lastLocPos = null;
  lastLocMissing = false;
  lastLocRoadResolved = false;
  lastLocAreaResolved = false;
  locFailStreak = 0;
  locAreaFailStreak = 0;
  lastLocRoadText = '';
  lastLocAreaText = '';
  lastTransitTickAt = 0;
  transitGuide = { nextStation: null, nextBus: null, nearestStation: null, nearestBus: null };
  lastSbProgress = -1;
  lastBearingKey = '';
  lastNeedleRot = '';
  lastGuideKey = '';
  guideSvgKey = '';
  lastAnnounceKey = '';
  els.rideGuide.classList.add('hidden');
  els.rideGuide.classList.remove('approach');
  els.guideIcon.innerHTML = '';
  els.guideMain.textContent = '';
  els.guideSub.textContent = '';
  els.guideSub.classList.add('hidden');
  els.guideAnnounce.textContent = '';
  els.hudBearing.textContent = '北';
  els.hudBearingDeg.textContent = '0°';
  els.compassSvg.style.transform = 'rotate(0deg)';
  els.hudRoad.textContent = '位置情報を取得中…';
  els.hudArea.textContent = '';
  setText(els.sbBearing, '北 0°');
  setText(els.sbArea, '位置情報を取得中…');
  setText(els.sbRoad, '—');
  setText(els.sbStation, '—');
  setText(els.sbBus, '—');
  setText(els.sbEle, '—');
  setText(els.sbGrade, '—');
  els.sbGrade.classList.remove('grade-up', 'grade-down');
  setText(els.sbRem, `${(r.total / 1000).toFixed(2)} km`);
  els.sbProgress.style.transform = 'scaleX(0)';
}

/** Rotate the compass via CSS transform (compositor-friendly) every frame, matching the map rotation. */
function updateCompassNeedle(heading: number): void {
  const rot = `${(-heading).toFixed(1)}deg`;
  if (rot === lastNeedleRot) return;
  lastNeedleRot = rot;
  els.compassSvg.style.transform = `rotate(${rot})`;
}

function updateNavigationHud(pos: RoutePoint): void {
  if (!route || !engine) return;
  const heading = ((pos.heading % 360) + 360) % 360;
  const bearingKey = `${compassLabel(heading)}|${Math.round(heading) % 360}`;
  if (bearingKey !== lastBearingKey) {
    lastBearingKey = bearingKey;
    els.hudBearing.textContent = compassLabel(heading);
    els.hudBearingDeg.textContent = `${Math.round(heading) % 360}°`;
    setText(els.sbBearing, `${compassLabel(heading)} ${Math.round(heading) % 360}°`);
  }

  const now = performance.now();
  if (now - lastLocAt >= 1000) {
    const moved =
      !lastLocPos || haversine(lastLocPos.lon, lastLocPos.lat, pos.lon, pos.lat) >= 8;
    // While nothing is resolved yet, keep retrying every second even when stopped.
    if (moved || lastLocAt === 0 || lastLocMissing) {
      lastLocAt = now;
      lastLocPos = { lon: pos.lon, lat: pos.lat };
      // Each attempt is evaluated fresh; a field missing now must stay unresolved until
      // it is found again (or fails 3 times), even if the previous position had it.
      lastLocRoadResolved = false;
      lastLocAreaResolved = false;
      const loc = mapView.locate(pos.lon, pos.lat);
      if (loc.road) {
        locFailStreak = 0;
        lastLocRoadText = loc.road;
        lastLocRoadResolved = true;
      } else {
        locFailStreak++;
        if (locFailStreak >= 3) {
          lastLocRoadText = '道路名なし';
          lastLocRoadResolved = true;
        }
      }
      if (loc.road || locFailStreak >= 3) {
        setText(els.hudRoad, lastLocRoadText);
        setText(els.sbRoad, lastLocRoadText);
      }
      if (loc.area) {
        locAreaFailStreak = 0;
        lastLocAreaText = `${loc.area} 付近`;
        lastLocAreaResolved = true;
      } else {
        locAreaFailStreak++;
        if (locAreaFailStreak >= 3) {
          lastLocAreaText = `${pos.lat.toFixed(4)}, ${pos.lon.toFixed(4)}`;
          lastLocAreaResolved = true;
        }
      }
      if (loc.area || locAreaFailStreak >= 3) {
        setText(els.hudArea, lastLocAreaText);
        setText(els.sbArea, lastLocAreaText);
      }
      // Keep retrying while stopped until both road and area resolve (or hit 3 failures).
      lastLocMissing = !lastLocRoadResolved || !lastLocAreaResolved;
    }
  }
  // Transit (station / bus stop) guidance: refresh from loaded POI tiles at most once a second.
  if (now - lastTransitTickAt >= 1000) {
    lastTransitTickAt = now;
    mapView.refreshTransitIfNeeded();
    const transitStops = mapView.transitAlongRoute();
    transitGuide = transitGuidanceAt(transitStops, engine.s);
    setText(els.sbStation, stationGuideText(transitGuide));
    setText(els.sbBus, busGuideText(transitGuide));
    minimap.setTransitStops(transitStops);
  }

  const s = engine.s;
  const active = freeMode ? null : activeCue(routeCues, s);
  const freeBranch = freeMode && freeRider ? freeRider.nextBranch(s) : null;
  const branchActive =
    freeBranch !== null && freeBranch.distanceM <= FREE_RIDE.branchPromptM;
  const freeWaitVisible =
    freeMode &&
    Boolean(freeWaitHint) &&
    (route.total - s <= FREE_RIDE.waitHintNearM || engine.v < FREE_RIDE.waitHintSpeedMps);
  let main = '';
  let sub = '';
  let svg = '';
  let approach = false;
  let announce = '';
  let announceKey = '';
  if (freeWaitVisible) {
    main = freeWaitHint;
    svg = GUIDE_ICON_STOP;
    announce = freeWaitHint;
    announceKey = `free-wait:${freeWaitHint}`;
  } else if (branchActive && freeBranch) {
    const dir = freeBranch.chosenDirection;
    const dirLabel = dir === 'left' ? '左へ' : dir === 'right' ? '右へ' : '直進';
    const distLabel = formatCueDistance(freeBranch.distanceM);
    const selected = freeBranch.preference !== 'auto';
    main = `${distLabel} ${dirLabel}${selected ? '（選択中）' : ''}`;
    sub = selected
      ? '選択中｜← → / ↑ で変更 / ↓・X でおまかせ'
      : `おまかせ（${freeBranchAutoLabel(freeBranch)}）｜← → / ↑ 直進 / スティックで変更`;
    svg =
      dir === 'left'
        ? GUIDE_ICON_LEFT
        : dir === 'right'
          ? GUIDE_ICON_RIGHT
          : GUIDE_ICON_STRAIGHT;
    approach = freeBranch.distanceM < 20;
    announce = `${distLabel} ${dirLabel}`;
    announceKey = `free:${freeBranch.nodeId}:${dir}:${freeBranch.preference}`;
  } else if (active) {
    const instruction = cueInstruction(active.cue.kind);
    main = `${formatCueDistance(active.distanceM)} ${instruction}`;
    approach = active.distanceM < 20;
    svg = cueSide(active.cue.kind) === 'left' ? GUIDE_ICON_LEFT : GUIDE_ICON_RIGHT;
    let road = cueRoadNames.get(active.index);
    if (road === undefined) {
      const attempts = cueRoadAttempts.get(active.index) ?? 0;
      if (attempts < CUE_ROAD_MAX_ATTEMPTS && now - lastCueLookupAt >= 700) {
        lastCueLookupAt = now;
        cueRoadAttempts.set(active.index, attempts + 1);
        const before = sampleAt(route, Math.max(0, active.cue.s - 15));
        const after = sampleAt(route, Math.min(route.total, active.cue.s + 15));
        const beforeRoad = mapView.locateRoad(before.lon, before.lat);
        const afterRoad = mapView.locateRoad(after.lon, after.lat);
        const onto = turnOntoRoad(beforeRoad, afterRoad);
        if (onto) {
          road = onto;
          cueRoadNames.set(active.index, road);
        } else if (afterRoad !== null || attempts + 1 >= CUE_ROAD_MAX_ATTEMPTS) {
          // Same named road before/after (nothing to name) or retries exhausted.
          cueRoadNames.set(active.index, '');
        }
      }
    }
    if (road) sub = `→ ${road}`;
    announce = `${instruction}${road ? `、${road}` : ''}`;
    announceKey = `cue:${active.index}:${announce}`;
  } else if (!freeMode && route.total - s <= GOAL_NOTICE_M) {
    main = 'まもなくゴール';
    sub = `残り ${Math.max(0, Math.round(route.total - s))}m`;
    svg = GUIDE_ICON_GOAL;
    announce = 'まもなくゴール';
    announceKey = 'goal';
  }
  els.rideGuide.classList.toggle(
    'branch-selected',
    freeMode && branchActive && freeBranch !== null && freeBranch.preference !== 'auto',
  );
  const guideKey = `${svg}|${main}|${sub}|${approach ? '1' : '0'}`;
  if (guideKey !== lastGuideKey) {
    lastGuideKey = guideKey;
    if (!main) {
      els.rideGuide.classList.add('hidden');
      els.rideGuide.classList.remove('approach');
    } else {
      if (guideSvgKey !== svg) {
        guideSvgKey = svg;
        els.guideIcon.innerHTML = svg;
      }
      els.rideGuide.classList.remove('hidden');
      els.rideGuide.classList.toggle('approach', approach);
      els.guideMain.textContent = main;
      els.guideSub.textContent = sub;
      els.guideSub.classList.toggle('hidden', !sub);
    }
  }
  // Announce only when the maneuver changes (not every distance tick). A zero-width
  // suffix makes consecutive same-direction turns read as a new announcement.
  if (announceKey !== lastAnnounceKey) {
    lastAnnounceKey = announceKey;
    if (!announce) {
      els.guideAnnounce.textContent = '';
    } else {
      announceNonce = !announceNonce;
      els.guideAnnounce.textContent = announce + (announceNonce ? '\u200b' : '');
    }
  }
}

function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/** HUD text updates are throttled to 5Hz so DOM/layout work does not run every render frame. */
const HUD_INTERVAL_MS = 200;

function updateHudNow(): void {
  if (!engine || !route) return;
  setText(els.hudSpeed, (engine.v * 3.6).toFixed(1));
  setText(els.hudCad, String(Math.round(engine.cadence)));
  setText(els.hudPower, String(Math.round(engine.powerW)));
  setText(els.hudDist, (engine.s / 1000).toFixed(2));
  if (freeMode) {
    setText(els.hudRemLabel, 'モード');
    setText(els.hudRemUnit, '');
    setText(els.hudRem, freeModeLabel());
  } else {
    setText(els.hudRemLabel, '残り');
    setText(els.hudRemUnit, 'km');
    setText(els.hudRem, ((route.total - engine.s) / 1000).toFixed(2));
  }
  const gradePct = engine.grade * 100;
  const gradeText = `${gradePct >= 0 ? '+' : ''}${gradePct.toFixed(1)}`;
  setText(els.hudGrade, gradeText);
  els.hudGrade.classList.toggle('grade-up', gradeNow > GRADE_FEEL.deadband);
  els.hudGrade.classList.toggle('grade-down', gradeNow < -GRADE_FEEL.deadband);
  setText(els.hudTime, fmtTime(engine.elapsed));
  const posNow = engine.position();
  updateNavigationHud(posNow);
  setText(els.sbGrade, `${gradeText}%`);
  els.sbGrade.classList.toggle('grade-up', gradeNow > GRADE_FEEL.deadband);
  els.sbGrade.classList.toggle('grade-down', gradeNow < -GRADE_FEEL.deadband);
  setText(els.sbEle, `${Math.round(posNow.ele)} m`);
  if (freeMode) {
    setText(els.sbRem, '—');
    els.sbProgress.style.transform = 'scaleX(0)';
  } else {
    setText(els.sbRem, `${Math.max(0, (route.total - engine.s) / 1000).toFixed(2)} km`);
    const ratio = route.total > 0 ? Math.max(0, Math.min(1, engine.s / route.total)) : 0;
    if (Math.abs(ratio - lastSbProgress) >= 0.002) {
      lastSbProgress = ratio;
      els.sbProgress.style.transform = `scaleX(${ratio.toFixed(3)})`;
    }
  }
  profileHandle?.update(freeMode ? Math.max(0, engine.s - profileBaseS) : engine.s);
}

function finishRide(): void {
  if (!engine || !route || screen !== 'ride') return;
  screen = 'result';
  void wakeLock.disable();
  updateHudNow();
  disposeDemoSource();
  lastRideWasFree = false;
  els.resultHint.textContent = '';
  els.resTitle.textContent = 'ゴール';
  els.resDist.textContent = (route.total / 1000).toFixed(2);
  els.resTime.textContent = fmtTime(engine.elapsed);
  els.resAvg.textContent = engine.averageSpeedKmh.toFixed(1);
  els.resMax.textContent = engine.maxSpeedKmh.toFixed(1);
  els.resCad.textContent = String(Math.round(engine.averageCadence));
  els.resAscent.textContent = String(Math.round(route.ascent));
  els.ride.classList.add('hidden');
  els.setup.classList.add('hidden');
  els.result.classList.remove('hidden');
  syncMiniVisibility();
  syncBlePanels();
}

function finishFreeRide(): void {
  if (!freeMode || !engine || !route || screen !== 'ride') return;
  const r = route;
  const e = engine;
  screen = 'result';
  void wakeLock.disable();
  disposeDemoSource();
  els.freePause.classList.add('hidden');
  els.freePauseBackdrop.classList.add('hidden');
  els.btnQuit.textContent = '終了';
  ridePaused = false;
  freePauseReturnFocus = null;
  freeProfileWindow = null;
  freeStartPoint = null;
  lastRideWasFree = true;
  els.resultHint.textContent = '';
  els.resTitle.textContent = 'おつかれさま（フリー走行）';
  els.resAscentLabel.textContent = freeUsesDem ? '獲得標高（DEM）' : '獲得標高（平坦）';
  els.resDist.textContent = (e.s / 1000).toFixed(2);
  els.resTime.textContent = fmtTime(e.elapsed);
  els.resAvg.textContent = (e.elapsed > 0 ? (e.s / e.elapsed) * 3.6 : 0).toFixed(1);
  els.resMax.textContent = e.maxSpeedKmh.toFixed(1);
  els.resCad.textContent = String(Math.round(e.averageCadence));
  els.resAscent.textContent = String(Math.round(r.ascent));
  els.ride.classList.add('hidden');
  els.setup.classList.add('hidden');
  els.result.classList.remove('hidden');
  freeRider = null;
  freeMode = false;
  freeWaitSince = 0;
  freeWaitHint = '';
  freeHintText = '';
  freeHintUntil = 0;
  freeCadenceMode = 'off';
  freeKeyBrake = false;
  freePadBrake = false;
  freePadMemory = createPadControlMemory();
  freePadHasStandard = false;
  freePadHasPad = false;
  freeLastPadPoll = -Infinity;
  freeLastTileFetchAt = 0;
  freeUsesDem = false;
  els.btnQuickSave.classList.remove('hidden');
  els.btnAgain.disabled = false;
  els.sbProgress.style.display = '';
  els.hudRemLabel.textContent = '残り';
  els.hudRemUnit.textContent = 'km';
  syncMiniVisibility();
  syncBlePanels();
  els.resTitle.focus();
}

function backToSetup(): void {
  const fromFree = freeMode || lastRideWasFree;
  screen = 'setup';
  void wakeLock.disable();
  rideBleNotice = null;
  disposeDemoSource();
  els.ride.classList.add('hidden');
  els.result.classList.add('hidden');
  els.setup.classList.remove('hidden');
  els.freePause.classList.add('hidden');
  els.freePauseBackdrop.classList.add('hidden');
  els.btnQuit.textContent = '終了';
  els.resAscentLabel.textContent = '獲得標高';
  ridePaused = false;
  freePauseReturnFocus = null;
  freeProfileWindow = null;
  freeStartPoint = null;
  els.profileRange.textContent = '';
  els.btnQuickSave.classList.remove('hidden');
  els.sbProgress.style.display = '';
  els.hudRemLabel.textContent = '残り';
  els.hudRemUnit.textContent = 'km';
  mapView.leaveRide();
  syncMiniVisibility();
  syncBlePanels();
  if (fromFree) {
    freeStartToken++;
    freeStarting = false;
    els.btnFreeRide.disabled = false;
    els.btnFreeRide.textContent = 'フリー走行';
    els.btnAgain.disabled = false;
    freeRider = null;
    freeMode = false;
    lastRideWasFree = false;
    freeWaitSince = 0;
    freeWaitHint = '';
    freeHintText = '';
    freeHintUntil = 0;
    freeCadenceMode = 'off';
    freeKeyBrake = false;
    freePadBrake = false;
    freePadMemory = createPadControlMemory();
    freePadHasStandard = false;
    freePadHasPad = false;
    freeLastPadPoll = -Infinity;
    freeLastTileFetchAt = 0;
    const prev = freePrevSetup;
    freePrevSetup = null;
    route = prev?.route ?? null;
    routeWarning = prev?.routeWarning ?? null;
    rideOrigin = prev?.origin ?? { kind: 'generated' };
    start = prev?.start ?? { ...DEFAULT_START_POINT };
    end = prev?.end ?? null;
    mapView.clearRoute();
    mapView.setMarkers(start, end);
    if (route) {
      mapView.drawRoute(route);
      showPreview(route, routeWarning);
      els.setupHint.textContent =
        '設定に戻りました（地図クリックで終点変更／「始点」で始点変更）';
    } else {
      mapView.resetSetupView(start ?? DEFAULT_START_POINT);
      els.preview.classList.add('hidden');
      els.setupHint.textContent = DEFAULT_HINT;
    }
    els.scenarioPanel.classList.add('hidden');
    pickMode = 'end';
    updatePickButtons();
    syncPanelAria();
    return;
  }
  if (route) {
    if (start) mapView.setMarkers(start, end);
    mapView.drawRoute(route);
    showPreview(route, routeWarning);
  }
}

function updatePadStatus(): void {
  if (typeof navigator.getGamepads !== 'function') {
    if (lastPadText !== 'no-gamepad-api') {
      lastPadText = 'no-gamepad-api';
      els.padStatus.textContent = 'ゲームパッド: このブラウザはGamepad API未対応';
    }
    if (screen === 'ride' && freeMode) {
      const freeText = freeDemoHint(performance.now());
      if (els.demoHint.textContent !== freeText) els.demoHint.textContent = freeText;
    }
    return;
  }
  const connected = connectedGamepads();
  const pressed = connected.flatMap((p) => pressedButtonIndices(p));
  let text: string;
  if (connected.length === 0) {
    text = 'ゲームパッド: 未接続（接続してページ上でどれかボタンを押すと認識。↑キーでも回せる）';
  } else {
    const pad = connected[0];
    const id = pad.id.slice(0, 40) || 'ゲームパッド';
    const btn = pressed.length > 0 ? ` 押下中: ボタン${pressed.join(',')}` : '';
    text = `ゲームパッド: ${id}（${pad.mapping || 'non-standard'}）${btn}`;
  }
  if (text !== lastPadText) {
    lastPadText = text;
    els.padStatus.textContent = text;
  }
  if (screen === 'ride') {
    if (freeMode) {
      const freeText = freeDemoHint(performance.now());
      if (els.demoHint.textContent !== freeText) els.demoHint.textContent = freeText;
      return;
    }
    let hint: string;
    if (sensor.connected) {
      const rpm = Math.round(sensor.read());
      hint =
        rpm > 0
          ? `CAD70 実測: ケイデンス ${rpm} rpm`
          : sensor.usingBridge
            ? sensor.detail
            : 'CAD70 接続済み: ペダルを回すとケイデンスが入ります';
    } else if (sensor.bridgeWaiting) {
      hint = 'デモ入力（ブリッジ待機中）: ↑ / パッドA で漕ぐ（CAD70を起こすと自動で実測へ）';
    } else if (sensor.state === 'connecting') {
      hint = 'CAD70 再接続待機中: ペダルを回して起こして';
    } else if (rideBleNotice) {
      hint = rideBleNotice;
    } else if (demoSource && demoSource.currentMode === 'hold') {
      hint = `長押し入力: ${Math.round(demoSource.currentRpm)}rpm`;
    } else if (demoSource && demoSource.currentMode === 'tap') {
      hint = `タップ入力: ${Math.round(demoSource.currentRpm)}rpm（一定リズムで ↑ / A）`;
    } else if (connected.length > 0) {
      hint = '↑ / A を一定リズムでタップ（1秒に1回で60rpm）。長押しで90rpm';
    } else {
      hint = 'パッド未検出: ↑を一定リズムでタップ、または長押し（接続後はAも可）';
    }
    if (els.demoHint.textContent !== hint) els.demoHint.textContent = hint;
  }
}

function frame(now: number): void {
  // Schedule the next frame first so one exception can never freeze the ride loop forever.
  requestAnimationFrame(frame);
  try {
    frameStep(now);
  } catch (e) {
    if (!frameErrorNotified) {
      frameErrorNotified = true;
      console.error('[ride] frame error', e);
      els.demoHint.textContent =
        '走行表示でエラーが発生しました。一時停止メニューから終了して再開してください';
    }
  }
}

function frameStep(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - lastFrameAt) / 1000));
  lastFrameAt = now;
  smoothCamera(dt);
  if (freeMode && screen === 'ride' && now - freeLastPadPoll >= 50) {
    freeLastPadPoll = now;
    const pads =
      typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const reading = readFreePad(pads, freePadMemory);
    freePadHasPad = reading.hasPad;
    freePadHasStandard = reading.hasStandard;
    freePadBrake = reading.brake;
    if (reading.pause) togglePause();
    if (!ridePaused) {
      if (reading.cruiseToggle) toggleFreeCruise();
      if (reading.left) handleFreeBranch('left');
      if (reading.straight) handleFreeBranch('straight');
      if (reading.right) handleFreeBranch('right');
      if (reading.auto) handleFreeBranch('auto');
    }
  }
  if (now - lastPadCheck > 200) {
    lastPadCheck = now;
    updatePadStatus();
  }
  if (screen === 'ride' && engine && route && !ridePaused) {
    const raw = sensor.connected ? sensor.read() : (demoSource?.read() ?? 0);
    let effectiveCadence = raw;
    if (freeMode) {
      const resolved = resolveFreeCadence({
        rawRpm: raw,
        sensorConnected: sensor.connected,
        cruiseEnabled: freeCruiseEnabled,
        brake: freePadBrake || freeKeyBrake,
      });
      effectiveCadence = resolved.cadence;
      if (resolved.mode !== freeCadenceMode) {
        freeCadenceMode = resolved.mode;
        updateRideSourceDisplay();
      }
    }
    acc += dt;
    // Pace ride rendering to a steady cadence (30fps by default) instead of rendering
    // on every display refresh. Skipping a display frame keeps frame times evenly spaced
    // and roughly halves CPU/GPU load, avoiding 60/30/45fps oscillation.
    const minGap = 1000 / rideFps - 6;
    if (lastRideRenderAt === 0 || now - lastRideRenderAt >= minGap) {
      const renderDt =
        lastRideRenderAt === 0 ? 1000 / rideFps : Math.min(200, now - lastRideRenderAt);
      lastRideRenderAt = now;
      const prevS = engine.s;
      let guard = 0;
      while (acc >= MODEL.stepSec && guard < 8) {
        engine.update(MODEL.stepSec, effectiveCadence);
        acc -= MODEL.stepSec;
        guard++;
      }
      if (guard >= 8) acc = 0;
      if (freeMode) tickFreeRide(now, prevS);
      // Uphill: horizon up + lower pitch + narrow in. Downhill: horizon down + wide view.
      const kGrade = 1 - Math.exp(-(renderDt / 1000) / GRADE_FEEL.tauSec);
      gradeNow += (engine.grade - gradeNow) * kGrade;
      if (Math.abs(engine.grade - gradeNow) < 0.0002) gradeNow = engine.grade;
      updateCamera();
      updateCompassNeedle(engine.position().heading);
      if (now - lastMiniAt >= 1000) {
        lastMiniAt = now;
        if (freeMode) {
          updateFreeMinimapWindow();
        } else {
          const pos = engine.position();
          minimap.update(pos.lon, pos.lat, pos.heading, engine.s);
        }
      }
      if (now - lastHudAt >= HUD_INTERVAL_MS) {
        lastHudAt = now;
        updateHudNow();
      }
      if (!freeMode && engine.finished) finishRide();
    }
  }
}

function refreshRideBleButton(): void {
  const btn = els.btnRideBle;
  if (sensor.usingBridge) {
    btn.classList.add('hidden');
    return;
  }
  const relevant =
    sensor.connected || sensor.state === 'connecting' || sensor.hasRememberedDevice;
  btn.classList.toggle('hidden', !relevant);
  if (!relevant) return;
  if (sensor.connected) btn.textContent = 'CAD70切断';
  else if (sensor.state === 'connecting') btn.textContent = '待機停止';
  else btn.textContent = 'CAD70再接続';
}

function updateRideSourceDisplay(): void {
  if (screen !== 'ride') return;
  if (ridePaused) {
    els.rideSource.textContent = '一時停止中';
    els.rideSource.dataset.state = 'idle';
    return;
  }
  if (freeMode) {
    if (sensor.connected) {
      els.rideSource.textContent = sensor.usingBridge
        ? 'CAD70 接続中（ブリッジ）'
        : 'CAD70 接続中';
      els.rideSource.dataset.state = 'connected';
    } else if (freeCadenceMode === 'cruise') {
      els.rideSource.textContent = 'フリー走行・オートクルーズ';
      els.rideSource.dataset.state = 'connected';
    } else if (freeCadenceMode === 'manual') {
      els.rideSource.textContent = 'フリー走行・手動ペダル';
      els.rideSource.dataset.state = 'idle';
    } else if (freeCadenceMode === 'brake') {
      els.rideSource.textContent = 'フリー走行・ブレーキ';
      els.rideSource.dataset.state = 'idle';
    } else if (freeCadenceMode === 'off') {
      els.rideSource.textContent = 'フリー走行・手動（オートクルーズOFF）';
      els.rideSource.dataset.state = 'idle';
    } else {
      els.rideSource.textContent = 'フリー走行・手動ペダル';
      els.rideSource.dataset.state = 'idle';
    }
    return;
  }
  if (sensor.connected) {
    els.rideSource.textContent = sensor.usingBridge ? 'CAD70 接続中（ブリッジ）' : 'CAD70 接続中';
    els.rideSource.dataset.state = 'connected';
  } else if (sensor.bridgeWaiting) {
    els.rideSource.textContent = 'ローカルブリッジ待機中（デモ走行可）';
    els.rideSource.dataset.state = 'idle';
  } else if (sensor.state === 'connecting') {
    els.rideSource.textContent = 'CAD70 再接続待機中...';
    els.rideSource.dataset.state = 'connecting';
  } else {
    els.rideSource.textContent = 'デモ走行（↑ / パッドA）';
    els.rideSource.dataset.state = 'idle';
  }
}

function syncBlePanels(): void {
  if (sensor.state === 'connected') {
    els.bleGuide.classList.add('hidden');
    els.bleWait.classList.add('hidden');
  } else if (sensor.state === 'connecting') {
    els.bleGuide.classList.add('hidden');
    els.bleWait.classList.toggle('hidden', screen !== 'setup');
  } else {
    els.bleWait.classList.add('hidden');
  }
}

sensor.onState = (state: SensorState, detail: string) => {
  els.bleStatus.textContent = detail;
  els.bleStatus.dataset.state = state;
  els.btnConnect.textContent = sensor.usingBridge
    ? 'ローカルブリッジ使用中'
    : sensor.bridgeWaiting
      ? 'Web Bluetoothを接続'
      : state === 'connected'
        ? 'CAD70を切断'
        : state === 'connecting'
          ? '待機中...'
          : 'CAD70を接続';
  els.btnConnect.disabled = state === 'connecting' || sensor.usingBridge;
  if (state === 'connected' || state === 'connecting') rideBleNotice = null;
  if (state === 'connected' && freeCruiseEnabled) {
    // CAD70 takes over as measured cadence; do not silently resume auto-cruise after it disconnects.
    freeCruiseEnabled = false;
    updateFreePauseState();
  }
  syncBlePanels();
  refreshRideBleButton();
  updateRideSourceDisplay();
};

els.btnRideBle.addEventListener('click', () => {
  if (sensor.usingBridge) return;
  if (sensor.connected) {
    sensor.disconnect();
    return;
  }
  if (sensor.state === 'connecting') {
    sensor.cancelWait();
    return;
  }
  void (async () => {
    const mode = await sensor.startWait();
    if (mode === 'pair') {
      rideBleNotice = 'CAD70を再接続するには設定画面の「CAD70を接続」から選び直してください';
      els.demoHint.textContent = rideBleNotice;
    }
  })();
});

els.btnSeed.addEventListener('click', () => {
  renderScenarioList();
  els.scenarioPanel.classList.remove('hidden');
  syncPanelAria();
});

els.btnScenarioClose.addEventListener('click', () => {
  els.scenarioPanel.classList.add('hidden');
  syncPanelAria();
});

els.btnClear.addEventListener('click', () => {
  clearSelection();
});

els.btnQuickLoad.addEventListener('click', () => {
  loadQuickNow();
});

els.btnQuickSave.addEventListener('click', () => {
  saveQuickNow();
});

els.btnConnect.addEventListener('click', () => {
  if (sensor.usingBridge) return;
  if (sensor.connected) {
    sensor.disconnect();
    return;
  }
  void (async () => {
    const mode = await sensor.startWait();
    if (mode === 'pair') {
      els.bleWait.classList.add('hidden');
      els.bleGuide.classList.remove('hidden');
    }
  })();
});

els.btnBleScan.addEventListener('click', () => {
  els.bleGuide.classList.add('hidden');
  void sensor.connect();
});

els.btnMapCache.addEventListener('click', () => {
  if (mapCaching) return;
  mapCaching = true;
  els.btnMapCache.disabled = true;
  els.mapCacheStatus.textContent = 'キャッシュ中...';
  void precacheNagoya((done, total, bytes) => {
    els.mapCacheStatus.textContent = `キャッシュ中 ${done}/${total}（${(bytes / 1048576).toFixed(1)}MB）`;
  })
    .then((status) => {
      els.mapCacheStatus.textContent =
        status.tiles > 0
          ? `キャッシュ済み: ${status.tiles}タイル（${(status.bytes / 1048576).toFixed(1)}MB）`
          : 'キャッシュできませんでした';
    })
    .catch((e: unknown) => {
      els.mapCacheStatus.textContent =
        e instanceof Error ? `キャッシュ失敗: ${e.message}` : 'キャッシュ失敗';
    })
    .finally(() => {
      mapCaching = false;
      els.btnMapCache.disabled = false;
    });
});

els.btnBleCancel.addEventListener('click', () => {
  els.bleGuide.classList.add('hidden');
});

els.btnBleStop.addEventListener('click', () => {
  sensor.cancelWait();
  els.bleWait.classList.add('hidden');
});

for (const btn of pickButtons) {
  btn.addEventListener('click', () => {
    const m = btn.dataset.pick;
    if (m === 'start' || m === 'end') setPickMode(m);
  });
}

els.btnHistoryClear.addEventListener('click', () => {
  if (historyEntries.length === 0) return;
  if (!window.confirm('履歴をすべて削除しますか？')) return;
  historyEntries = [];
  saveHistory(historyEntries);
  renderHistory();
});

els.btnRide.addEventListener('click', () => {
  startRide();
});

function syncPanelAria(): void {
  const camOpen = !els.camPanel.classList.contains('hidden');
  const infoOpen = !els.modelInfo.classList.contains('hidden');
  const scenarioOpen = !els.scenarioPanel.classList.contains('hidden');
  els.btnCam.setAttribute('aria-expanded', String(camOpen));
  els.btnInfo.setAttribute('aria-expanded', String(infoOpen));
  els.btnSeed.setAttribute('aria-expanded', String(scenarioOpen));
}

els.btnInfo.addEventListener('click', () => {
  els.modelInfo.classList.toggle('hidden');
  els.camPanel.classList.add('hidden');
  syncPanelAria();
  syncMiniVisibility();
});

els.btnCam.addEventListener('click', () => {
  const willShow = els.camPanel.classList.contains('hidden');
  els.camPanel.classList.toggle('hidden');
  if (willShow) {
    els.modelInfo.classList.add('hidden');
    syncCamInputs();
    renderPresetRows();
    applyBuilding();
  }
  syncPanelAria();
  syncMiniVisibility();
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.repeat) return;
  if (freeStarting) {
    e.preventDefault();
    cancelFreeStartPending();
    return;
  }
  let closed = false;
  for (const panel of [els.modelInfo, els.camPanel, els.scenarioPanel, els.bleGuide]) {
    if (!panel.classList.contains('hidden')) {
      panel.classList.add('hidden');
      closed = true;
    }
  }
  if (closed) {
    syncPanelAria();
    syncMiniVisibility();
    return;
  }
  if (screen === 'ride' && route && engine && !isEditableTargetForRide(e.target)) {
    e.preventDefault();
    togglePause();
  }
});

document.addEventListener('keydown', (e) => {
  if (!ridePaused || e.key !== 'Tab') return;
  const focusables = Array.from(
    els.freePause.querySelectorAll<HTMLButtonElement>('button'),
  ).filter(
    (el) =>
      !el.disabled &&
      !el.closest('.hidden') &&
      (el.getClientRects().length > 0 || document.activeElement === el),
  );
  if (focusables.length === 0) return;
  const current = focusables.indexOf(document.activeElement as HTMLButtonElement);
  const nextIndex = e.shiftKey
    ? current <= 0
      ? focusables.length - 1
      : current - 1
    : current < 0 || current >= focusables.length - 1
      ? 0
      : current + 1;
  e.preventDefault();
  focusables[nextIndex].focus();
});

els.btnMinimap.addEventListener('click', () => {
  miniSettings.mode =
    miniSettings.mode === 'small' ? 'large' : miniSettings.mode === 'large' ? 'none' : 'small';
  saveMiniSettings();
  syncMiniControls();
  syncMiniVisibility();
});

els.mmViewRoute.addEventListener('click', () => {
  setMiniView('route');
});

els.mmViewFollow.addEventListener('click', () => {
  setMiniView('follow');
});

els.mmZoomOut.addEventListener('click', () => {
  adjustMiniZoom(-MINI_ZOOM_STEP);
});

els.mmZoomIn.addEventListener('click', () => {
  adjustMiniZoom(MINI_ZOOM_STEP);
});

for (const btn of mmModeButtons) {
  btn.addEventListener('click', () => {
    const m = btn.dataset.mmMode;
    if (m !== 'small' && m !== 'large' && m !== 'none') return;
    miniSettings.mode = m;
    saveMiniSettings();
    syncMiniControls();
    syncMiniVisibility();
  });
}

function readMiniSizeInputs(): void {
  miniSettings.small = normalizeMiniSize(
    {
      width: Number(els.mmSmallW.value),
      height: Number(els.mmSmallH.value),
      zoom: Number(els.mmSmallZ.value),
    },
    miniSettings.small,
  );
  miniSettings.large = normalizeMiniSize(
    {
      width: Number(els.mmLargeW.value),
      height: Number(els.mmLargeH.value),
      zoom: Number(els.mmLargeZ.value),
    },
    miniSettings.large,
  );
  saveMiniSettings();
  syncMiniControls();
  if (
    screen === 'ride' &&
    miniSettings.mode !== 'none' &&
    els.camPanel.classList.contains('hidden') &&
    els.modelInfo.classList.contains('hidden')
  ) {
    minimap.applySize(activeMiniSize());
    applyMiniState();
  }
}

for (const input of [
  els.mmSmallW,
  els.mmSmallH,
  els.mmSmallZ,
  els.mmLargeW,
  els.mmLargeH,
  els.mmLargeZ,
]) {
  input.addEventListener('change', () => {
    readMiniSizeInputs();
  });
}

for (const input of [els.camPitch, els.camZoom, els.camLook, els.camPad]) {
  input.addEventListener('input', () => {
    readCamInputs();
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-preset-apply]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const i = Number(btn.dataset.presetApply);
    const preset = presets[i];
    if (!preset) return;
    Object.assign(cam, preset);
    activePreset = i;
    syncCamInputs();
    renderPresetRows();
    applyBuilding();
  });
});

for (const btn of buildingButtons) {
  btn.addEventListener('click', () => {
    cam.building = Number(btn.dataset.building);
    activePreset = null;
    renderPresetRows();
    applyBuilding();
  });
}

document.querySelectorAll<HTMLButtonElement>('[data-preset-save]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const i = Number(btn.dataset.presetSave);
    if (!(i >= 0 && i < presets.length)) return;
    presets[i] = { ...cam };
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
    } catch {
      /* ignore storage errors */
    }
    renderPresetRows();
  });
});

els.btnCamReset.addEventListener('click', () => {
  Object.assign(cam, DEFAULT_CAM);
  // Reset is a custom camera state; keep the saved P1 preset untouched and unhighlighted.
  activePreset = null;
  syncCamInputs();
  renderPresetRows();
  applyBuilding();
});

els.btnFreeRide.addEventListener('click', () => {
  if (freeStarting) cancelFreeStartPending();
  else startFreeRide();
});

els.btnFreeResume.addEventListener('click', () => {
  closePause();
});

els.btnFreeEnd.addEventListener('click', () => {
  if (freeMode) finishFreeRide();
  else {
    closePause();
    backToSetup();
  }
});

els.btnFreeCruise.addEventListener('click', () => {
  toggleFreeCruise();
});

window.addEventListener('keydown', (e) => {
  if (screen !== 'ride' || !route || !engine || isEditableTargetForRide(e.target)) return;
  if (e.code === 'Space') {
    if (e.repeat) return;
    if (isInteractiveTargetForRide(e.target)) return;
    e.preventDefault();
    togglePause();
    return;
  }
  if (ridePaused || !freeMode) return;
  if (e.code === 'ArrowUp' && sensor.connected) {
    if (e.repeat) return;
    e.preventDefault();
    handleFreeBranch('straight');
    return;
  }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'ArrowDown') {
    if (e.repeat) return;
    e.preventDefault();
    handleFreeBranch(
      e.code === 'ArrowLeft' ? 'left' : e.code === 'ArrowRight' ? 'right' : 'auto',
    );
    return;
  }
  if (e.code === 'KeyC') {
    if (e.repeat) return;
    e.preventDefault();
    toggleFreeCruise();
    return;
  }
  if (e.code === 'KeyB') {
    e.preventDefault();
    freeKeyBrake = true;
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyB') freeKeyBrake = false;
});

window.addEventListener('blur', () => {
  freeKeyBrake = false;
});

els.btnQuit.addEventListener('click', () => {
  if (screen !== 'ride') {
    backToSetup();
    return;
  }
  if (ridePaused) {
    if (freeMode) finishFreeRide();
    else {
      closePause();
      backToSetup();
    }
    return;
  }
  openPause();
});

els.btnAgain.addEventListener('click', () => {
  if (lastRideWasFree) startFreeRide();
  else startRide();
});

els.btnBack.addEventListener('click', () => {
  backToSetup();
});

renderModelInfo();
syncDevelopment();
renderQuickStatus();
applyCameraLimitsToInputs();
syncCamInputs();
renderPresetRows();
syncMiniControls();
updatePickButtons();
updateMapModeButtons();
updateQualityButtons();
updateFpsButtons();
updateReliefButtons();
syncReliefToMap();
renderScenarioList();
renderHistory();
applyBuilding();
window.addEventListener('resize', () => {
  if (screen === 'ride' && miniSettings.mode !== 'none') {
    minimap.applySize(activeMiniSize());
  }
});
mapView.setMarkers(start, null);
els.setupHint.textContent = DEFAULT_HINT;
if (import.meta.env.DEV) {
  (window as unknown as { __vz?: unknown }).__vz = {
    map: mapView.map,
    mapView,
    minimap,
    cam,
    camNow,
    relief: {
      getState: () => ({
        requested: reliefRequested,
        effective: effectiveRelief(),
        failed: reliefFailed,
        probing: reliefProbing,
        exaggeration: reliefExaggeration,
      }),
      setMode: (mode: ReliefMode) => setReliefMode(mode),
      setExaggeration: (value: number) => {
        reliefExaggeration = normalizeReliefExaggeration(value);
        saveReliefExaggeration(reliefExaggeration);
        updateReliefButtons();
        queueReliefExaggerationSync();
      },
    },
  };
}
window.addEventListener('pagehide', () => {
  sensor.dispose();
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e: unknown) => {
      console.warn('service worker 登録失敗', e);
    });
  });
}
void initMapCacheStatus();
requestAnimationFrame(frame);
