// AUTO-GENERATED from public/scenarios by tools/rebuild-scenarios-index.mjs (loop-free routes).
export interface ScenarioDef {
  id: string;
  km: number;
  title: string;
  startName: string;
  viaNames: string[];
  endName: string;
  description: string;
  /** Path relative to the site root (baked route with via points). */
  file: string;
  /** Actual measured route length in km. */
  lengthKm: number;
}

export const SCENARIOS: ScenarioDef[] = [
  {
    "id": "05_1",
    "km": 5,
    "title": "桜山と瑞穂公園・新瑞橋 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [
      "瑞穂公園",
      "新瑞橋"
    ],
    "endName": "桜山",
    "description": "田辺通四丁目から瑞穂公園・新瑞橋・桜山へ。実測5.0kmの街あるき。",
    "file": "scenarios/05_1.json",
    "lengthKm": 4.98
  },
  {
    "id": "05_2",
    "km": 5,
    "title": "笠覆寺 参詣ライド",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "笠覆寺",
    "description": "田辺通四丁目から笠覆寺へ。実測5.0kmの参詣ライド。",
    "file": "scenarios/05_2.json",
    "lengthKm": 4.96
  },
  {
    "id": "05_3",
    "km": 5,
    "title": "笠覆寺と瑞穂公園 参詣ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "瑞穂公園"
    ],
    "endName": "笠覆寺",
    "description": "田辺通四丁目から瑞穂公園・笠覆寺へ。実測4.9kmの参詣ライド。",
    "file": "scenarios/05_3.json",
    "lengthKm": 4.93
  },
  {
    "id": "05_4",
    "km": 5,
    "title": "笠覆寺と新瑞橋 参詣ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "新瑞橋"
    ],
    "endName": "笠覆寺",
    "description": "田辺通四丁目から新瑞橋・笠覆寺へ。実測5.2kmの参詣ライド。",
    "file": "scenarios/05_4.json",
    "lengthKm": 5.19
  },
  {
    "id": "05_5",
    "km": 5,
    "title": "御器所と瑞穂公園 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [
      "瑞穂公園"
    ],
    "endName": "御器所",
    "description": "田辺通四丁目から瑞穂公園・御器所へ。実測4.6kmの街あるき。",
    "file": "scenarios/05_5.json",
    "lengthKm": 4.55
  },
  {
    "id": "05_6",
    "km": 5,
    "title": "桜山と新瑞橋・名古屋市博物館 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [
      "新瑞橋",
      "名古屋市博物館"
    ],
    "endName": "桜山",
    "description": "田辺通四丁目から新瑞橋・名古屋市博物館・桜山へ。実測5.5kmの街あるき。",
    "file": "scenarios/05_6.json",
    "lengthKm": 5.49
  },
  {
    "id": "10_1",
    "km": 10,
    "title": "名古屋駅と鶴舞公園 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [
      "鶴舞公園"
    ],
    "endName": "名古屋駅",
    "description": "田辺通四丁目から鶴舞公園・名古屋駅へ。実測10.1kmの街あるき。",
    "file": "scenarios/10_1.json",
    "lengthKm": 10.13
  },
  {
    "id": "10_2",
    "km": 10,
    "title": "平和公園と山崎川 公園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [
      "山崎川"
    ],
    "endName": "平和公園",
    "description": "田辺通四丁目から山崎川・平和公園へ。実測10.2kmの公園めぐり。",
    "file": "scenarios/10_2.json",
    "lengthKm": 10.19
  },
  {
    "id": "10_3",
    "km": 10,
    "title": "鶴舞公園と金山駅 公園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [
      "金山駅"
    ],
    "endName": "鶴舞公園",
    "description": "田辺通四丁目から金山駅・鶴舞公園へ。実測9.4kmの公園めぐり。",
    "file": "scenarios/10_3.json",
    "lengthKm": 9.41
  },
  {
    "id": "10_4",
    "km": 10,
    "title": "徳川園と鶴舞公園 庭園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [
      "鶴舞公園"
    ],
    "endName": "徳川園",
    "description": "田辺通四丁目から鶴舞公園・徳川園へ。実測9.4kmの庭園めぐり。",
    "file": "scenarios/10_4.json",
    "lengthKm": 9.36
  },
  {
    "id": "10_5",
    "km": 10,
    "title": "瑞穂公園と熱田神宮 公園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [
      "熱田神宮"
    ],
    "endName": "瑞穂公園",
    "description": "田辺通四丁目から熱田神宮・瑞穂公園へ。実測10.7kmの公園めぐり。",
    "file": "scenarios/10_5.json",
    "lengthKm": 10.66
  },
  {
    "id": "10_6",
    "km": 10,
    "title": "名古屋国際会議場と新瑞橋・金山駅 文化探訪",
    "startName": "田辺通四丁目",
    "viaNames": [
      "新瑞橋",
      "金山駅"
    ],
    "endName": "名古屋国際会議場",
    "description": "田辺通四丁目から新瑞橋・金山駅・名古屋国際会議場へ。実測10.8kmの文化探訪。",
    "file": "scenarios/10_6.json",
    "lengthKm": 10.77
  },
  {
    "id": "20_1",
    "km": 20,
    "title": "熱田神宮と名城公園・名古屋城 参詣ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "名城公園",
      "名古屋城"
    ],
    "endName": "熱田神宮",
    "description": "田辺通四丁目から名城公園・名古屋城・熱田神宮へ。実測20.3kmの参詣ライド。",
    "file": "scenarios/20_1.json",
    "lengthKm": 20.32
  },
  {
    "id": "20_2",
    "km": 20,
    "title": "有松と名古屋国際会議場 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [
      "名古屋国際会議場"
    ],
    "endName": "有松",
    "description": "田辺通四丁目から名古屋国際会議場・有松へ。実測20.5kmの街あるき。",
    "file": "scenarios/20_2.json",
    "lengthKm": 20.5
  },
  {
    "id": "20_3",
    "km": 20,
    "title": "山崎川と名古屋国際会議場 公園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [
      "名古屋国際会議場"
    ],
    "endName": "山崎川",
    "description": "田辺通四丁目から名古屋国際会議場・山崎川へ。実測21.1kmの公園めぐり。",
    "file": "scenarios/20_3.json",
    "lengthKm": 21.14
  },
  {
    "id": "20_4",
    "km": 20,
    "title": "名古屋市博物館 文化探訪",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "名古屋市博物館",
    "description": "田辺通四丁目から名古屋市博物館へ。実測18.6kmの文化探訪。",
    "file": "scenarios/20_4.json",
    "lengthKm": 18.61
  },
  {
    "id": "20_5",
    "km": 20,
    "title": "御器所と瑞穂公園 街あるき 2",
    "startName": "田辺通四丁目",
    "viaNames": [
      "瑞穂公園"
    ],
    "endName": "御器所",
    "description": "田辺通四丁目から瑞穂公園・御器所へ。実測18.1kmの街あるき。",
    "file": "scenarios/20_5.json",
    "lengthKm": 18.07
  },
  {
    "id": "20_6",
    "km": 20,
    "title": "名古屋駅と熱田神宮 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [
      "熱田神宮"
    ],
    "endName": "名古屋駅",
    "description": "田辺通四丁目から熱田神宮・名古屋駅へ。実測18.0kmの街あるき。",
    "file": "scenarios/20_6.json",
    "lengthKm": 18.03
  },
  {
    "id": "30_1",
    "km": 30,
    "title": "一宮真清田神社と名古屋城・庄内緑地 参詣ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "名古屋城",
      "庄内緑地"
    ],
    "endName": "一宮真清田神社",
    "description": "田辺通四丁目から名古屋城・庄内緑地・一宮真清田神社へ。実測30.3kmの参詣ライド。",
    "file": "scenarios/30_1.json",
    "lengthKm": 30.3
  },
  {
    "id": "30_2",
    "km": 30,
    "title": "豊田スタジアム 文化探訪",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "豊田スタジアム",
    "description": "田辺通四丁目から豊田スタジアムへ。実測28.9kmの文化探訪。",
    "file": "scenarios/30_2.json",
    "lengthKm": 28.89
  },
  {
    "id": "30_3",
    "km": 30,
    "title": "名城公園 公園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "名城公園",
    "description": "田辺通四丁目から名城公園へ。実測28.5kmの公園めぐり。",
    "file": "scenarios/30_3.json",
    "lengthKm": 28.54
  },
  {
    "id": "30_4",
    "km": 30,
    "title": "名城公園と落合公園 公園めぐり",
    "startName": "田辺通四丁目",
    "viaNames": [
      "落合公園"
    ],
    "endName": "名城公園",
    "description": "田辺通四丁目から落合公園・名城公園へ。実測28.2kmの公園めぐり。",
    "file": "scenarios/30_4.json",
    "lengthKm": 28.16
  },
  {
    "id": "30_5",
    "km": 30,
    "title": "瀬戸陶祖公園 文化探訪",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "瀬戸陶祖公園",
    "description": "田辺通四丁目から瀬戸陶祖公園へ。実測27.2kmの文化探訪。",
    "file": "scenarios/30_5.json",
    "lengthKm": 27.18
  },
  {
    "id": "30_6",
    "km": 30,
    "title": "小牧山 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "小牧山",
    "description": "田辺通四丁目から小牧山へ。実測27.2kmの登城ライド。",
    "file": "scenarios/30_6.json",
    "lengthKm": 27.16
  },
  {
    "id": "40_1",
    "km": 40,
    "title": "犬山城と落合公園 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "落合公園"
    ],
    "endName": "犬山城",
    "description": "田辺通四丁目から落合公園・犬山城へ。実測39.9kmの登城ライド。",
    "file": "scenarios/40_1.json",
    "lengthKm": 39.87
  },
  {
    "id": "40_2",
    "km": 40,
    "title": "犬山城と御器所・庄内緑地 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "御器所",
      "庄内緑地"
    ],
    "endName": "犬山城",
    "description": "田辺通四丁目から御器所・庄内緑地・犬山城へ。実測41.5kmの登城ライド。",
    "file": "scenarios/40_2.json",
    "lengthKm": 41.54
  },
  {
    "id": "40_3",
    "km": 40,
    "title": "豊田スタジアムと名古屋市博物館・大須観音 文化探訪",
    "startName": "田辺通四丁目",
    "viaNames": [
      "名古屋市博物館",
      "大須観音"
    ],
    "endName": "豊田スタジアム",
    "description": "田辺通四丁目から名古屋市博物館・大須観音・豊田スタジアムへ。実測38.1kmの文化探訪。",
    "file": "scenarios/40_3.json",
    "lengthKm": 38.09
  },
  {
    "id": "40_4",
    "km": 40,
    "title": "常滑やきもの散歩道 街あるき",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "常滑やきもの散歩道",
    "description": "田辺通四丁目から常滑やきもの散歩道へ。実測38.0kmの街あるき。",
    "file": "scenarios/40_4.json",
    "lengthKm": 38.03
  },
  {
    "id": "40_5",
    "km": 40,
    "title": "犬山城と大須観音・ノリタケの森 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "大須観音",
      "ノリタケの森"
    ],
    "endName": "犬山城",
    "description": "田辺通四丁目から大須観音・ノリタケの森・犬山城へ。実測37.1kmの登城ライド。",
    "file": "scenarios/40_5.json",
    "lengthKm": 37.1
  },
  {
    "id": "40_6",
    "km": 40,
    "title": "一宮真清田神社 参詣ライド",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "一宮真清田神社",
    "description": "田辺通四丁目から一宮真清田神社へ。実測36.5kmの参詣ライド。",
    "file": "scenarios/40_6.json",
    "lengthKm": 36.51
  },
  {
    "id": "50_1",
    "km": 50,
    "title": "岐阜城 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "岐阜城",
    "description": "田辺通四丁目から岐阜城へ。実測49.8kmの登城ライド。",
    "file": "scenarios/50_1.json",
    "lengthKm": 49.84
  },
  {
    "id": "50_2",
    "km": 50,
    "title": "桑名城 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "桑名城",
    "description": "田辺通四丁目から桑名城へ。実測48.4kmの登城ライド。",
    "file": "scenarios/50_2.json",
    "lengthKm": 48.35
  },
  {
    "id": "50_3",
    "km": 50,
    "title": "桑名城 登城ライド 2",
    "startName": "田辺通四丁目",
    "viaNames": [],
    "endName": "桑名城",
    "description": "田辺通四丁目から桑名城へ。実測51.7kmの登城ライド。",
    "file": "scenarios/50_3.json",
    "lengthKm": 51.72
  },
  {
    "id": "50_4",
    "km": 50,
    "title": "岐阜城と落合公園・小牧山 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "落合公園",
      "小牧山"
    ],
    "endName": "岐阜城",
    "description": "田辺通四丁目から落合公園・小牧山・岐阜城へ。実測46.8kmの登城ライド。",
    "file": "scenarios/50_4.json",
    "lengthKm": 46.8
  },
  {
    "id": "50_5",
    "km": 50,
    "title": "岡崎城と東山動植物園 登城ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "東山動植物園"
    ],
    "endName": "岡崎城",
    "description": "田辺通四丁目から東山動植物園・岡崎城へ。実測46.4kmの登城ライド。",
    "file": "scenarios/50_5.json",
    "lengthKm": 46.39
  },
  {
    "id": "50_6",
    "km": 50,
    "title": "新舞子と平和公園 水辺ライド",
    "startName": "田辺通四丁目",
    "viaNames": [
      "平和公園"
    ],
    "endName": "新舞子",
    "description": "田辺通四丁目から平和公園・新舞子へ。実測45.1kmの水辺ライド。",
    "file": "scenarios/50_6.json",
    "lengthKm": 45.12
  }
];

export function scenarioViaText(s: ScenarioDef): string {
  return [s.startName, ...s.viaNames, s.endName].join(' → ');
}

export function scenariosForKm(km: number): ScenarioDef[] {
  return SCENARIOS.filter((s) => s.km === km);
}
