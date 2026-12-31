// Generates 6 fixed scenario courses (via-point routes) for each distance 5/10/20/30/40/50 km.
// Usage: node tools/generate-scenarios.mjs
// Outputs public/scenarios/<km>_<n>.json and src/scenarios.ts
import fs from 'node:fs';
import path from 'node:path';

const START = { name: '田辺通四丁目', lon: 136.9468, lat: 35.1245 };
const POOL = [
  ['熱田神宮', 136.9085, 35.128, 'shrine'],
  ['白鳥庭園', 136.901, 35.121, 'garden'],
  ['名古屋国際会議場', 136.892, 35.123, 'culture'],
  ['名古屋港水族館', 136.878, 35.089, 'water'],
  ['ガーデンふ頭', 136.879, 35.094, 'water'],
  ['名古屋駅', 136.882, 35.17, 'town'],
  ['ノリタケの森', 136.891, 35.179, 'culture'],
  ['名古屋城', 136.8993, 35.1856, 'castle'],
  ['名城公園', 136.908, 35.193, 'park'],
  ['徳川園', 136.933, 35.185, 'garden'],
  ['大須観音', 136.9008, 35.1593, 'shrine'],
  ['鶴舞公園', 136.917, 35.155, 'park'],
  ['金山駅', 136.901, 35.143, 'town'],
  ['東山動植物園', 136.976, 35.1545, 'park'],
  ['平和公園', 136.934, 35.19, 'park'],
  ['庄内緑地', 136.887, 35.215, 'park'],
  ['一宮真清田神社', 136.8023, 35.3035, 'shrine'],
  ['犬山城', 136.953, 35.3883, 'castle'],
  ['岐阜城', 136.782, 35.424, 'castle'],
  ['岡崎城', 137.159, 34.956, 'castle'],
  ['豊田スタジアム', 137.17, 35.083, 'culture'],
  ['モリコロパーク', 137.088, 35.176, 'park'],
  ['瀬戸陶祖公園', 137.084, 35.225, 'culture'],
  ['小牧山', 136.917, 35.29, 'castle'],
  ['落合公園', 136.972, 35.247, 'park'],
  ['津島神社', 136.718, 35.177, 'shrine'],
  ['桑名城', 136.684, 35.065, 'castle'],
  ['中部国際空港', 136.805, 34.858, 'water'],
  ['常滑やきもの散歩道', 136.862, 34.887, 'town'],
  ['新舞子', 136.826, 34.948, 'water'],
  ['知立神社', 137.056, 35.005, 'shrine'],
  ['桶狭間古戦場', 136.995, 35.055, 'history'],
  ['有松', 136.965, 35.065, 'town'],
  ['笠覆寺', 136.925, 35.105, 'shrine'],
  ['山崎川', 136.953, 35.125, 'park'],
  ['瑞穂公園', 136.9436, 35.119, 'park'],
  ['名古屋市博物館', 136.9325, 35.1255, 'culture'],
  ['桜山', 136.9335, 35.1395, 'town'],
  ['御器所', 136.9242, 35.1362, 'town'],
  ['新瑞橋', 136.936, 35.1165, 'town'],
];

const SUFFIX = {
  shrine: '参詣ライド',
  castle: '登城ライド',
  water: '水辺ライド',
  park: '公園めぐり',
  garden: '庭園めぐり',
  town: '街あるき',
  culture: '文化探訪',
  history: '歴史さんぽ',
};

const DISTANCES = process.argv[2] ? process.argv[2].split(',').map(Number) : [5, 10, 20, 30, 40, 50];
const OUT_ROOT = process.env.SCEN_OUT || 'public/scenarios';
const TS_OUT = process.env.SCEN_TS || 'src/scenarios.ts';
const R = 6371008.8;
const rad = Math.PI / 180;
const haversine = (a, b) => {
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const x =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
};

// Same heuristic as app/src/route.ts removeTouchAndReturnLoops: remove BRouter routes that
// touch a point and come back (out-and-back spurs, block loops, via-point backtracking).
const LOOP_RADIUS_M = 15;
const MIN_LOOP_M = 30;
function trimLoops(coords) {
  let pts = coords.map((c) => [c[0], c[1], Number.isFinite(Number(c[2])) ? Number(c[2]) : 0]);
  let loops = 0;
  for (let pass = 0; pass < 24; pass++) {
    const n = pts.length;
    if (n < 4) break;
    const cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
    let bi = -1;
    let bj = -1;
    let bl = 0;
    for (let i = 0; i < n - 2; i++) {
      for (let j = i + 2; j < n; j++) {
        const len = cum[j] - cum[i];
        if (len < MIN_LOOP_M || len <= bl) continue;
        if (Math.abs(pts[j][1] - pts[i][1]) > 0.0002) continue;
        if (Math.abs(pts[j][0] - pts[i][0]) > 0.0003) continue;
        if (haversine(pts[i], pts[j]) <= LOOP_RADIUS_M) {
          bi = i;
          bj = j;
          bl = len;
        }
      }
    }
    if (bi < 0) break;
    const next = bj === n - 1 ? pts.slice(0, bi + 1) : pts.slice(0, bi + 1).concat(pts.slice(bj));
    if (next.length < 2) break;
    pts = next;
    loops++;
  }
  let lengthM = 0;
  let ascent = 0;
  for (let i = 1; i < pts.length; i++) {
    lengthM += haversine(pts[i - 1], pts[i]);
    ascent += Math.max(0, pts[i][2] - pts[i - 1][2]);
  }
  return { coords: pts, loops, lengthM, ascent };
}

/** True when the point (lon,lat) lies within maxM of any vertex of the route (routes are dense). */
function nearRoute(coords, lon, lat, maxM = 120) {
  const p = [lon, lat];
  for (const c of coords) if (haversine(p, c) <= maxM) return true;
  return false;
}

const startPt = [START.lon, START.lat];
const cache = new Map();
let active = 0;
const waiters = [];
async function withSlot(fn) {
  if (active >= 4) await new Promise((r) => waiters.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    const next = waiters.shift();
    if (next) next();
  }
}

async function osrmRoute(points) {
  const ll = points.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const url =
    `https://routing.openstreetmap.de/routed-bike/route/v1/bike/${ll}` +
    '?overview=full&geometries=geojson&alternatives=false&steps=false';
  if (cache.has(url)) return cache.get(url);
  const result = await withSlot(async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'PhronisisCycleSkeleton/0.1 (scenario generator)' },
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        const json = await res.json();
        const route = json.routes?.[0];
        if (!route?.geometry?.coordinates?.length) continue;
        return {
          geometry: {
            type: 'LineString',
            coordinates: route.geometry.coordinates.map((c) => [c[0], c[1], 0]),
          },
          length: Number(route.distance),
          ascent: 0,
          engine: 'osrm',
        };
      } catch {
        await new Promise((r) => setTimeout(r, 800));
      }
    }
    return null;
  });
  cache.set(url, result);
  return result;
}

async function brouter(points) {
  const ll = points.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|');
  const url = `https://brouter.de/brouter?lonlats=${ll}&profile=trekking&alternativeidx=0&format=geojson`;
  if (cache.has(url)) return cache.get(url);
  const result = await withSlot(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'PhronisisCycleSkeleton/0.1 (scenario generator)' },
          signal: AbortSignal.timeout(8000),
        });
        if (res.status === 403 || res.status === 429) return null;
        if (!res.ok) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        const json = await res.json();
        const f = json.features?.[0];
        if (!f) continue;
        return {
          geometry: f.geometry,
          length: Number(f.properties['track-length']),
          ascent: Number(f.properties['filtered ascend']) || 0,
          engine: 'brouter',
        };
      } catch {
        await new Promise((r) => setTimeout(r, 800));
      }
    }
    return null;
  });
  cache.set(url, result);
  if (result) return result;
  // BRouter public server can be rate-limited (403) or slow: use FOSSGIS OSRM bike as fallback.
  return osrmRoute(points);
}

function candidatesFor(target) {
  const tM = target * 1000;
  const out = [];
  for (const a of POOL) {
    const d = haversine(startPt, [a[1], a[2]]);
    if (d >= tM * 0.68 && d <= tM * 1.02) out.push({ pts: [a], straight: d, direct: d });
  }
  for (const a of POOL) {
    for (const b of POOL) {
      if (a[0] === b[0]) continue;
      const d = haversine(startPt, [a[1], a[2]]) + haversine([a[1], a[2]], [b[1], b[2]]);
      const direct = haversine(startPt, [b[1], b[2]]);
      if (d >= tM * 0.68 && d <= tM * 1.02 && direct >= tM * 0.42) {
        out.push({ pts: [a, b], straight: d, direct });
      }
    }
  }
  for (const a of POOL) {
    for (const b of POOL) {
      if (a[0] === b[0]) continue;
      const ab = haversine([a[1], a[2]], [b[1], b[2]]);
      for (const c of POOL) {
        if (c[0] === a[0] || c[0] === b[0]) continue;
        const d = haversine(startPt, [a[1], a[2]]) + ab + haversine([b[1], b[2]], [c[1], c[2]]);
        const direct = haversine(startPt, [c[1], c[2]]);
        if (d >= tM * 0.68 && d <= tM * 1.02 && direct >= tM * 0.42) {
          out.push({ pts: [a, b, c], straight: d, direct });
        }
      }
    }
  }
  return out
    .map((c) => ({
      ...c,
      // Routes whose waypoints double back toward the start usually trim down to a much
      // shorter loop-free path, so prefer candidates whose total is close to the direct goal.
      est: c.straight * 1.25 + Math.max(0, c.straight - c.direct * 1.6) * 1.5,
    }))
    .sort((x, y) => Math.abs(x.est - tM) - Math.abs(y.est - tM));
}

const usedTitles = new Set();
function makeMeta(viaNames, goal, actual) {
  let base;
  if (viaNames.length === 0) {
    base = `${goal[0]} ${SUFFIX[goal[3]] ?? 'ライド'}`;
  } else {
    base = `${goal[0]}と${viaNames.join('・')} ${SUFFIX[goal[3]] ?? 'ライド'}`;
  }
  let title = base;
  let n = 2;
  while (usedTitles.has(title)) {
    title = `${base} ${n}`;
    n++;
  }
  usedTitles.add(title);
  const routeText = [...viaNames, goal[0]].join('・');
  const description = `${START.name}から${routeText}へ。実測${actual.toFixed(1)}kmの${SUFFIX[goal[3]] ?? 'ライド'}。`;
  return { title, viaNames, endName: goal[0], description };
}

const scenarios = [];
const report = [];
// Clear previous generated scenario files once (full runs only).
fs.mkdirSync(OUT_ROOT, { recursive: true });
if (!process.env.SCEN_OUT) {
  for (const f of fs.readdirSync(OUT_ROOT)) {
    if (/^\d+(_\d+)?\.json$/.test(f)) fs.rmSync(path.join(OUT_ROOT, f));
  }
}
for (const target of DISTANCES) {
  const cands = candidatesFor(target);
  const accepted = [];
  const rejected = [];
  const signatures = new Set();
  const routeSigs = new Set();
  const goalCounts = new Map();
  let idx = 0;
  const maxQueries = 90;
  let queries = 0;
  const buildItem = (c, r) => {
    const trimmed = trimLoops(r.geometry.coordinates);
    const actual = trimmed.lengthM / 1000;
    const sig = c.pts.map((p) => p[0]).sort().join('|');
    const goal = c.pts[c.pts.length - 1];
    // A via point only counts if the trimmed (loop-free) route still visits it.
    const viaVisited = c.pts
      .slice(0, -1)
      .filter((p) => nearRoute(trimmed.coords, p[1], p[2]))
      .map((p) => p[0]);
    const n = trimmed.coords.length;
    const sampleAt = (i) => trimmed.coords[Math.min(n - 1, Math.max(0, i))];
    const routeSig = [
      n,
      Math.round(trimmed.lengthM / 100),
      ...[0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1]
        .map((i) => sampleAt(i))
        .map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`),
    ].join('|');
    return { c, r, trimmed, actual, sig, goal: goal[0], viaVisited, routeSig };
  };
  while (accepted.length < 6 && idx < cands.length && queries < maxQueries) {
    // skip candidates whose signature is already used
    while (idx < cands.length) {
      const sig = cands[idx].pts.map((p) => p[0]).sort().join('|');
      const goal = cands[idx].pts[cands[idx].pts.length - 1][0];
      if (signatures.has(sig) || (goalCounts.get(goal) ?? 0) >= 2) idx++;
      else break;
    }
    if (idx >= cands.length) break;
    const batch = [];
    while (batch.length < 4 && idx < cands.length && queries < maxQueries) {
      const sig = cands[idx].pts.map((p) => p[0]).sort().join('|');
      const goal = cands[idx].pts[cands[idx].pts.length - 1][0];
      idx++;
      if (signatures.has(sig) || (goalCounts.get(goal) ?? 0) >= 2) continue;
      batch.push(cands[idx - 1]);
      queries++;
    }
    if (batch.length === 0) break;
    const results = await Promise.all(
      batch.map((c) => brouter([startPt, ...c.pts.map((p) => [p[1], p[2]])])),
    );
    for (let i = 0; i < batch.length; i++) {
      const c = batch[i];
      const r = results[i];
      if (!r) continue;
      const item = buildItem(c, r);
      const diff = Math.abs(item.actual - target);
      const tol = Math.max(0.6, target * 0.1);
      if (
        diff <= tol &&
        accepted.length < 6 &&
        !signatures.has(item.sig) &&
        !routeSigs.has(item.routeSig)
      ) {
        signatures.add(item.sig);
        routeSigs.add(item.routeSig);
        goalCounts.set(item.goal, (goalCounts.get(item.goal) ?? 0) + 1);
        accepted.push(item);
      } else {
        rejected.push(item);
      }
    }
    if (accepted.length >= 6) break;
  }
  // Relax tolerance if fewer than 6
  if (accepted.length < 6) {
    rejected.sort((a, b) => Math.abs(a.actual - target) - Math.abs(b.actual - target));
    for (const item of rejected) {
      if (accepted.length >= 6) break;
      if (Math.abs(item.actual - target) > Math.max(0.9, target * 0.15)) continue;
      if (signatures.has(item.sig) || routeSigs.has(item.routeSig)) continue;
      signatures.add(item.sig);
      routeSigs.add(item.routeSig);
      accepted.push(item);
    }
  }
  accepted.sort((a, b) => Math.abs(a.actual - target) - Math.abs(b.actual - target));
  const outDir = OUT_ROOT;
  fs.mkdirSync(outDir, { recursive: true });
  accepted.forEach((item, i) => {
    const { c, trimmed, actual, viaVisited } = item;
    const goal = c.pts[c.pts.length - 1];
    const meta = makeMeta(viaVisited, goal, actual);
    const id = `${String(target).padStart(2, '0')}_${i + 1}`;
    const file = `scenarios/${id}.json`;
    const feature = {
      type: 'Feature',
      properties: {
        name: `${target}km ${meta.title}`,
        title: meta.title,
        description: meta.description,
        km: target,
        startName: START.name,
        viaNames: meta.viaNames,
        endName: meta.endName,
        ascent: Math.round(trimmed.ascent),
        trackLength: Math.round(trimmed.lengthM),
        source:
          item.r.engine === 'osrm'
            ? 'OSRM (bike, via points)'
            : 'BRouter (trekking, via points)',
      },
      geometry: { type: 'LineString', coordinates: trimmed.coords },
    };
    fs.writeFileSync(path.join(outDir, `${id}.json`), JSON.stringify(feature));
    scenarios.push({
      id,
      km: target,
      title: meta.title,
      startName: START.name,
      viaNames: meta.viaNames,
      endName: meta.endName,
      description: meta.description,
      file,
      lengthKm: Number(actual.toFixed(2)),
    });
    report.push(
      `${target}km #${i + 1}: ${actual.toFixed(2)}km ${meta.title} [${meta.viaNames.join('→')}→${meta.endName}]` +
        (trimmed.loops > 0 ? ` (loops removed: ${trimmed.loops})` : ''),
    );
  });
}

const ts = `// AUTO-GENERATED by tools/generate-scenarios.mjs (BRouter via-point routes).\nexport interface ScenarioDef {\n  id: string;\n  km: number;\n  title: string;\n  startName: string;\n  viaNames: string[];\n  endName: string;\n  description: string;\n  /** Path relative to the site root (baked BRouter route with via points). */\n  file: string;\n  /** Actual measured route length in km. */\n  lengthKm: number;\n}\n\nexport const SCENARIOS: ScenarioDef[] = ${JSON.stringify(scenarios, null, 2)};\n\nexport function scenarioViaText(s: ScenarioDef): string {\n  return [s.startName, ...s.viaNames, s.endName].join(' → ');\n}\n\nexport function scenariosForKm(km: number): ScenarioDef[] {\n  return SCENARIOS.filter((s) => s.km === km);\n}\n`;
fs.writeFileSync(TS_OUT, ts);
console.log(report.join('\n'));
console.log(`total ${scenarios.length} scenarios`);
