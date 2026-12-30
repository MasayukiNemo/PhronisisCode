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
  tauCoastSec: 2.5,
  stopSpeedMps: 0.14,
  gradeClamp: 0.15,
  gradeWindowM: 60,
  maxEqSpeedMps: 25,
  cadenceEmaTauSec: 0.8,
  cadenceTimeoutMs: 2500,
  stepSec: 1 / 30,
} as const;

export const CSC = {
  service: '00001816-0000-1000-8000-00805f9b34fb',
  measurement: '00002a5b-0000-1000-8000-00805f9b34fb',
} as const;

export const ROUTING = {
  brouterUrl: 'https://brouter.de/brouter',
  profile: 'trekking',
  seedUrl: 'seed/minatomirai.json',
} as const;

export const MAP = {
  styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  initialCenter: [139.639, 35.4485] as [number, number],
  initialZoom: 14.0,
  rideZoom: 16.2,
  ridePitch: 58,
  lookAheadM: 45,
} as const;
