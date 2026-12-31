// Curated 54 scenario courses (9 per distance 5/10/20/30/40/50 km: 6 one-way + 3 round-trip).
// Each course uses distinct landmarks; no landmark repeats within a distance.
// Routing: Valhalla bicycle with use_roads=0.9 / use_living_streets=0.1 (fewer narrow-alley turns),
// elevation from Valhalla /height.
// Usage: node tools/generate-scenarios.mjs
// Outputs public/scenarios/<id>.json and src/scenarios.ts
import fs from 'node:fs';
import path from 'node:path';

const VALHALLA_URL = 'https://valhalla1.openstreetmap.de/route';
const HEIGHT_URL = 'https://valhalla1.openstreetmap.de/height';
const OUT_ROOT = process.env.SCEN_OUT || 'public/scenarios';
const TS_OUT = process.env.SCEN_TS || 'src/scenarios.ts';

const P = {
  熱田神宮: [136.9085, 35.128],
  白鳥庭園: [136.901, 35.121],
  名古屋国際会議場: [136.892, 35.123],
  名古屋港水族館: [136.878, 35.089],
  ガーデンふ頭: [136.879, 35.094],
  名古屋駅: [136.882, 35.17],
  ノリタケの森: [136.891, 35.179],
  名古屋城: [136.8993, 35.1856],
  名城公園: [136.908, 35.193],
  徳川園: [136.933, 35.185],
  大須観音: [136.9008, 35.1593],
  鶴舞公園: [136.917, 35.155],
  金山駅: [136.901, 35.143],
  東山動植物園: [136.976, 35.1545],
  平和公園: [136.934, 35.19],
  庄内緑地: [136.887, 35.215],
  一宮真清田神社: [136.8023, 35.3035],
  犬山城: [136.953, 35.3883],
  岐阜城: [136.782, 35.424],
  岡崎城: [137.159, 34.956],
  豊田スタジアム: [137.17, 35.083],
  モリコロパーク: [137.088, 35.176],
  瀬戸陶祖公園: [137.084, 35.225],
  小牧山: [136.917, 35.29],
  落合公園: [136.972, 35.247],
  津島神社: [136.718, 35.177],
  桑名城: [136.684, 35.065],
  中部国際空港: [136.805, 34.858],
  常滑やきもの散歩道: [136.862, 34.887],
  新舞子: [136.826, 34.948],
  知立神社: [137.056, 35.005],
  桶狭間古戦場: [136.995, 35.055],
  有松: [136.965, 35.065],
  笠覆寺: [136.925, 35.105],
  山崎川: [136.953, 35.125],
  瑞穂公園: [136.9436, 35.119],
  名古屋市博物館: [136.9325, 35.1255],
  桜山: [136.9335, 35.1395],
  御器所: [136.9242, 35.1362],
  新瑞橋: [136.936, 35.1165],
  栄: [136.908, 35.168],
  久屋大通公園: [136.908, 35.174],
  覚王山: [136.955, 35.167],
  八事: [136.963, 35.137],
  天白公園: [136.977, 35.123],
  徳重: [136.999, 35.094],
  中村公園: [136.855, 35.159],
  小幡緑地: [136.99, 35.205],
  東谷山フルーツパーク: [137.03, 35.235],
  定光寺: [137.08, 35.28],
  大垣城: [136.612, 35.361],
  関ヶ原古戦場: [136.47, 35.37],
  多治見: [137.12, 35.33],
  美濃加茂: [137.0, 35.44],
  可児: [137.06, 35.42],
  各務原: [136.85, 35.4],
  西尾: [137.06, 34.87],
  碧南: [136.99, 34.88],
  高浜: [136.99, 34.92],
  刈谷: [136.99, 35.0],
  安城: [137.08, 34.96],
  知多半田: [136.91, 34.92],
  半田: [136.93, 34.89],
  武豊: [136.92, 34.85],
  美浜: [136.9, 34.78],
  南知多: [136.9, 34.72],
  尾張旭: [137.04, 35.21],
  長久手: [137.05, 35.18],
  春日井: [136.97, 35.25],
  高蔵寺: [137.04, 35.26],
  稲沢: [136.8, 35.25],
  愛西: [136.72, 35.15],
  弥富: [136.72, 35.1],
  四日市: [136.62, 34.97],
  鈴鹿: [136.58, 34.88],
  関: [136.92, 35.48],
  美濃: [136.88, 35.54],
  土岐: [137.16, 35.35],
  瑞浪: [137.25, 35.36],
  江南: [136.87, 35.33],
  岩倉: [136.92, 35.32],
  扶桑: [136.9, 35.3],
  大口: [136.91, 35.33],
  東海: [136.94, 35.04],
  大府: [136.95, 35.01],
  豊明: [137.0, 35.05],
};

const DEFS = [
  // 5 km
  { km: 5, start: '名城公園', end: '鶴舞公園', title: '名城公園から鶴舞公園 都心の公園めぐり', suffix: '公園めぐり' },
  { km: 5, start: '久屋大通公園', end: '覚王山', title: '久屋大通から覚王山 寺町さんぽ', suffix: '寺町さんぽ' },
  { km: 5, start: 'ノリタケの森', end: '平和公園', title: 'ノリタケの森と平和公園 公園めぐり', suffix: '公園めぐり' },
  { km: 5, start: 'ガーデンふ頭', end: '笠覆寺', title: 'ガーデンふ頭から笠覆寺 港と寺町ライド', suffix: '参詣ライド' },
  { km: 5, start: '多治見', end: '土岐', title: '多治見から土岐 やきものの里ライド', suffix: 'やきものライド' },
  { km: 5, start: '定光寺', end: '高蔵寺', title: '定光寺から高蔵寺 渓谷と古刹ライド', suffix: '渓谷ライド' },
  // 10 km
  { km: 10, start: '名古屋駅', end: '東山動植物園', title: '名古屋駅から東山動植物園 都心から緑へ', suffix: '緑道ライド' },
  { km: 10, start: 'ガーデンふ頭', end: '栄', title: 'ガーデンふ頭から栄 港と都心めぐり', suffix: '街あるき' },
  { km: 10, start: '庄内緑地', end: '小牧山', title: '庄内緑地から小牧山 北西の城と公園', suffix: '公園めぐり' },
  { km: 10, start: '美濃加茂', end: '関', title: '美濃加茂から関 美濃路ライド', suffix: '美濃路ライド' },
  { km: 10, start: '津島神社', end: '弥富', title: '津島神社から弥富 尾張西部の水郷ライド', suffix: '水郷ライド' },
  { km: 10, start: '有松', end: '桜山', title: '有松から桜山 絞りと街並みライド', suffix: '街あるき' },
  // 20 km
  { km: 20, start: '名古屋港水族館', end: '津島神社', title: '名古屋港水族館から津島神社 港から西へ', suffix: 'ロングライド' },
  { km: 20, start: '岡崎城', end: '碧南', title: '岡崎城から碧南 三河の城と海辺', suffix: '海辺ライド' },
  { km: 20, start: '名古屋城', end: '豊明', title: '名古屋城から豊明 城下から東へ', suffix: 'ロングライド' },
  { km: 20, start: '小幡緑地', end: '江南', title: '小幡緑地から江南 北東から北へ', suffix: 'ロングライド' },
  { km: 20, start: '豊田スタジアム', end: '瀬戸陶祖公園', title: '豊田スタジアムから瀬戸陶祖公園 三河からやきものの里', suffix: 'やきものライド' },
  { km: 20, start: '美濃加茂', end: '土岐', title: '美濃加茂から土岐 東美濃ライド', suffix: '東美濃ライド' },
  // 30 km
  { km: 30, start: '熱田神宮', end: '半田', title: '熱田神宮から半田 知多半島ライド', suffix: '半島ライド' },
  { km: 30, start: 'ガーデンふ頭', end: '大口', title: 'ガーデンふ頭から大口 名古屋港から北へ', suffix: 'ロングライド' },
  { km: 30, start: '東谷山フルーツパーク', end: '刈谷', title: '東谷山フルーツパークから刈谷 北東から三河へ', suffix: 'ロングライド' },
  { km: 30, start: '栄', end: '各務原', title: '栄から各務原 都心から北へ', suffix: 'ロングライド' },
  { km: 30, start: '鶴舞公園', end: '安城', title: '鶴舞公園から安城 都心から三河へ', suffix: 'ロングライド' },
  { km: 30, start: '徳川園', end: '桑名城', title: '徳川園から桑名城 尾張から伊勢湾岸へ', suffix: '城めぐり' },
  // 40 km
  { km: 40, start: '熱田神宮', end: '可児', title: '熱田神宮から可児 東へ長距離ライド', suffix: 'ロングライド' },
  { km: 40, start: '徳川園', end: '大垣城', title: '徳川園から大垣城 城めぐりライド', suffix: '城めぐり' },
  { km: 40, start: '津島神社', end: '鈴鹿', title: '津島神社から鈴鹿 西から南西へ', suffix: 'ロングライド' },
  { km: 40, start: '新舞子', end: '尾張旭', title: '新舞子から尾張旭 海辺から北東へ', suffix: 'ロングライド' },
  { km: 40, start: '名古屋国際会議場', end: '土岐', title: '名古屋国際会議場から土岐 港から東美濃へ', suffix: 'やきものライド' },
  { km: 40, start: '栄', end: '武豊', title: '栄から武豊 都心から知多半島へ', suffix: '半島ライド' },
  // 50 km
  { km: 50, start: '名古屋城', end: '関ヶ原古戦場', title: '名古屋城から関ヶ原古戦場 東西歴史ライド', suffix: '歴史ライド' },
  { km: 50, start: '新瑞橋', end: '南知多', title: '新瑞橋から南知多 知多半島縦断', suffix: '半島縦断' },
  { km: 50, start: '一宮真清田神社', end: '知多半田', title: '一宮真清田神社から知多半田 尾張を縦断', suffix: '縦断ライド' },
  { km: 50, start: '豊田スタジアム', end: '桑名城', title: '豊田スタジアムから桑名城 三河から伊勢湾岸へ', suffix: 'ロングライド' },
  { km: 50, start: '各務原', end: '大府', title: '各務原から大府 北から知多半島へ', suffix: 'ロングライド' },
  { km: 50, start: '可児', end: '東海', title: '可児から東海 東美濃から海辺へ', suffix: 'ロングライド' },
];

// Round-trip loops: start -> destination -> returnVia -> start. The return uses a different
// route via another landmark (not simply the outbound road in reverse).
const LOOP_DEFS = [
  // 5 km
  { km: 5, start: '桜山', dest: '御器所', returnVia: '名古屋市博物館', title: '桜山・御器所・名古屋市博物館 往復さんぽ', suffix: '往復さんぽ' },
  { km: 5, start: '瑞穂公園', dest: '山崎川', returnVia: '新瑞橋', title: '瑞穂公園・山崎川・新瑞橋 往復ライド', suffix: '往復ライド' },
  { km: 5, start: '熱田神宮', dest: '白鳥庭園', returnVia: '名古屋国際会議場', title: '熱田神宮・白鳥庭園・国際会議場 往復ライド', suffix: '往復ライド' },
  // 10 km
  { km: 10, start: '山崎川', dest: '新瑞橋', returnVia: '天白公園', title: '山崎川・新瑞橋・天白公園 往復ライド', suffix: '往復ライド' },
  { km: 10, start: '鶴舞公園', dest: '金山駅', returnVia: '久屋大通公園', title: '鶴舞公園・金山・久屋大通 往復さんぽ', suffix: '往復さんぽ' },
  { km: 10, start: '熱田神宮', dest: '笠覆寺', returnVia: '瑞穂公園', title: '熱田神宮・笠覆寺・瑞穂公園 往復参詣ライド', suffix: '往復参詣ライド' },
  // 20 km
  { km: 20, start: '徳川園', dest: '覚王山', returnVia: '熱田神宮', title: '徳川園・覚王山・熱田神宮 往復ライド', suffix: '往復ライド' },
  { km: 20, start: '名古屋国際会議場', dest: '栄', returnVia: '中村公園', title: '国際会議場・栄・中村公園 往復ライド', suffix: '往復ライド' },
  { km: 20, start: '半田', dest: '武豊', returnVia: '常滑やきもの散歩道', title: '半田・武豊・常滑 往復知多半島ライド', suffix: '往復ライド' },
  // 30 km
  { km: 30, start: 'ノリタケの森', dest: '小幡緑地', returnVia: '東山動植物園', title: 'ノリタケの森・小幡緑地・東山 往復ライド', suffix: '往復ライド' },
  { km: 30, start: '知立神社', dest: '徳重', returnVia: '豊明', title: '知立神社・徳重・豊明 往復ライド', suffix: '往復ライド' },
  { km: 30, start: '庄内緑地', dest: '覚王山', returnVia: '名古屋市博物館', title: '庄内緑地・覚王山・市博物館 往復ライド', suffix: '往復ライド' },
  // 40 km
  { km: 40, start: '御器所', dest: '春日井', returnVia: '庄内緑地', title: '御器所・春日井・庄内緑地 往復ライド', suffix: '往復ライド' },
  { km: 40, start: '名古屋市博物館', dest: '小幡緑地', returnVia: '中村公園', title: '市博物館・小幡緑地・中村公園 往復ライド', suffix: '往復ライド' },
  { km: 40, start: '覚王山', dest: '豊明', returnVia: '笠覆寺', title: '覚王山・豊明・笠覆寺 往復ライド', suffix: '往復ライド' },
  // 50 km
  { km: 50, start: 'ガーデンふ頭', dest: 'ノリタケの森', returnVia: '豊明', title: 'ガーデンふ頭・ノリタケの森・豊明 往復ロングライド', suffix: '往復ロングライド' },
  { km: 50, start: '平和公園', dest: '長久手', returnVia: '定光寺', title: '平和公園・長久手・定光寺 往復ロングライド', suffix: '往復ロングライド' },
  { km: 50, start: '栄', dest: '岩倉', returnVia: '小幡緑地', title: '栄・岩倉・小幡緑地 往復ロングライド', suffix: '往復ロングライド' },
];

const R = 6371008.8;
const rad = Math.PI / 180;
const haversine = (a, b) => {
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
};

function decodePolyline6(shape) {
  const out = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  const next = () => {
    if (index >= shape.length) return null;
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      if (index >= shape.length) return null;
      byte = shape.charCodeAt(index++) - 63;
      if (byte < 0) return null;
      result += (byte & 0x1f) * 2 ** shift;
      shift += 5;
    } while (byte >= 0x20);
    return result % 2 === 1 ? Math.floor(result / 2) * -1 - 1 : Math.floor(result / 2);
  };
  while (index < shape.length) {
    const dLat = next();
    if (dLat === null) break;
    const dLon = next();
    if (dLon === null) break;
    lat += dLat;
    lon += dLon;
    out.push([lon / 1e6, lat / 1e6]);
  }
  return out;
}

async function fetchJson(url, body) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'PhronisisCycleSkeleton/0.1 (scenario generator)' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      return await res.json();
    } catch {
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw new Error(`request failed: ${url}`);
}

async function buildRoute(def) {
  const names = def.returnVia
    ? [def.start, def.dest, def.returnVia, def.start]
    : [def.start, def.end];
  const lonlatByName = names.map((n) => {
    const pt = P[n];
    if (!pt) throw new Error(`unknown landmark: ${n}`);
    return pt;
  });
  const routeJson = await fetchJson(VALHALLA_URL, {
    locations: lonlatByName.map(([lon, lat]) => ({ lat, lon })),
    costing: 'bicycle',
    costing_options: { bicycle: { use_roads: 0.9, use_living_streets: 0.1 } },
    directions_options: { units: 'kilometers' },
  });
  const legs = routeJson.trip?.legs;
  if (!Array.isArray(legs) || legs.length === 0) throw new Error('no legs');
  let lonlat = [];
  for (const leg of legs) {
    if (typeof leg.shape !== 'string' || !leg.shape) throw new Error('no shape');
    const pts = decodePolyline6(leg.shape);
    if (lonlat.length > 0 && pts.length > 0) pts.shift();
    lonlat = lonlat.concat(pts);
  }
  if (lonlat.length < 2) throw new Error('too few points');
  const heightJson = await fetchJson(HEIGHT_URL, {
    shape: lonlat.map(([lon, lat]) => ({ lat, lon })),
  });
  const hs = Array.isArray(heightJson.height) ? heightJson.height : [];
  const coords = lonlat.map(([lon, lat], i) => [lon, lat, Number.isFinite(hs[i]) ? hs[i] : 0]);
  let length = 0;
  let ascent = 0;
  for (let i = 1; i < coords.length; i++) {
    length += haversine(coords[i - 1], coords[i]);
    ascent += Math.max(0, coords[i][2] - coords[i - 1][2]);
  }
  return { coords, length, ascent };
}

const scenarios = [];
const report = [];
fs.mkdirSync(OUT_ROOT, { recursive: true });
for (const def of DEFS) {
  const idx = DEFS.filter((d) => d.km === def.km).indexOf(def) + 1;
  const id = `${String(def.km).padStart(2, '0')}_${idx}`;
  const built = await buildRoute(def);
  const actualKm = built.length / 1000;
  const description = `${def.start}から${def.end}へ。実測${actualKm.toFixed(1)}kmの${def.suffix}。`;
  const feature = {
    type: 'Feature',
    properties: {
      name: `${def.km}km ${def.title}`,
      title: def.title,
      description,
      km: def.km,
      startName: def.start,
      viaNames: [],
      endName: def.end,
      ascent: Math.round(built.ascent),
      trackLength: Math.round(built.length),
      source: 'Valhalla (bicycle, use_roads 0.9)',
    },
    geometry: { type: 'LineString', coordinates: built.coords },
  };
  fs.writeFileSync(path.join(OUT_ROOT, `${id}.json`), JSON.stringify(feature));
  scenarios.push({
    id,
    km: def.km,
    title: def.title,
    startName: def.start,
    viaNames: [],
    endName: def.end,
    description,
    file: `scenarios/${id}.json`,
    lengthKm: Number(actualKm.toFixed(2)),
  });
  report.push(`${id}: ${actualKm.toFixed(2)}km ${def.title} [${def.start}→${def.end}] ascent=${Math.round(built.ascent)}m`);
  console.log(report.at(-1));
}
// Round-trip loops are appended as #7..#9 per distance.
for (const def of LOOP_DEFS) {
  const idx = LOOP_DEFS.filter((d) => d.km === def.km).indexOf(def) + 7;
  const id = `${String(def.km).padStart(2, '0')}_${idx}`;
  const built = await buildRoute(def);
  const actualKm = built.length / 1000;
  const description = `${def.start}から${def.dest}へ行き、${def.returnVia}経由で${def.start}へ戻る。実測${actualKm.toFixed(1)}kmの${def.suffix}。`;
  const feature = {
    type: 'Feature',
    properties: {
      name: `${def.km}km ${def.title}`,
      title: def.title,
      description,
      km: def.km,
      startName: def.start,
      viaNames: [def.dest, def.returnVia],
      endName: def.start,
      roundTrip: true,
      ascent: Math.round(built.ascent),
      trackLength: Math.round(built.length),
      source: 'Valhalla (bicycle, use_roads 0.9, round trip)',
    },
    geometry: { type: 'LineString', coordinates: built.coords },
  };
  fs.writeFileSync(path.join(OUT_ROOT, `${id}.json`), JSON.stringify(feature));
  scenarios.push({
    id,
    km: def.km,
    title: def.title,
    startName: def.start,
    viaNames: [def.dest, def.returnVia],
    endName: def.start,
    roundTrip: true,
    description,
    file: `scenarios/${id}.json`,
    lengthKm: Number(actualKm.toFixed(2)),
  });
  report.push(`${id}: ${actualKm.toFixed(2)}km ${def.title} [${def.start}→${def.dest}→${def.returnVia}→${def.start}] ascent=${Math.round(built.ascent)}m`);
  console.log(report.at(-1));
}

const ts = `// AUTO-GENERATED by tools/generate-scenarios.mjs (curated Valhalla routes).\nexport interface ScenarioDef {\n  id: string;\n  km: number;\n  title: string;\n  startName: string;\n  viaNames: string[];\n  endName: string;\n  /** True for intentional round-trip loops (start === end; keep the loop intact). */\n  roundTrip?: boolean;\n  description: string;\n  /** Path relative to the site root (baked Valhalla route). */\n  file: string;\n  /** Actual measured route length in km. */\n  lengthKm: number;\n}\n\nexport const SCENARIOS: ScenarioDef[] = ${JSON.stringify(scenarios, null, 2)};\n\nexport function scenarioViaText(s: ScenarioDef): string {\n  return [s.startName, ...s.viaNames, s.endName].join(' → ');\n}\n\nexport function scenariosForKm(km: number): ScenarioDef[] {\n  return SCENARIOS.filter((s) => s.km === km);\n}\n`;
fs.writeFileSync(TS_OUT, ts);
console.log(`total ${scenarios.length} scenarios`);
