export interface ScenarioDef {
  id: string;
  km: number;
  title: string;
  startName: string;
  viaNames: string[];
  endName: string;
  description: string;
  /** Path relative to the site root (baked BRouter route with via points). */
  file: string;
}

/** Fixed scenario courses (5/10/20/30/40/50 km). Routes are generated with via points and baked. */
export const SCENARIOS: ScenarioDef[] = [
  {
    id: '05',
    km: 5,
    title: '熱田神宮 初詣ライド',
    startName: '田辺通四丁目',
    viaNames: [],
    endName: '熱田神宮',
    description: '瑞穂区から熱田神宮へ。5kmの肩慣らしコース。',
    file: 'scenarios/05.json',
  },
  {
    id: '10',
    km: 10,
    title: '名古屋城 登城ライド',
    startName: '田辺通四丁目',
    viaNames: [],
    endName: '名古屋城',
    description: '市街地を抜けて名古屋城へ。約10kmの街なかコース。',
    file: 'scenarios/10.json',
  },
  {
    id: '20',
    km: 20,
    title: '徳川園・名古屋城・熱田神宮 尾張三名所巡り',
    startName: '田辺通四丁目',
    viaNames: ['徳川園', '名古屋城'],
    endName: '熱田神宮',
    description: '徳川園から名古屋城、熱田神宮へ。尾張の名所を巡る約20km。',
    file: 'scenarios/20.json',
  },
  {
    id: '30',
    km: 30,
    title: '一宮・真清田神社 織田家ゆかりの地へ',
    startName: '田辺通四丁目',
    viaNames: [],
    endName: '一宮・真清田神社',
    description: '尾張一宮の真清田神社を目指す約30kmコース。',
    file: 'scenarios/30.json',
  },
  {
    id: '40',
    km: 40,
    title: '名古屋城から犬山城へ 城めぐり',
    startName: '田辺通四丁目',
    viaNames: ['名古屋城'],
    endName: '犬山城',
    description: '名古屋城を経由して犬山城へ。城を2つ巡る約40km。',
    file: 'scenarios/40.json',
  },
  {
    id: '50',
    km: 50,
    title: '岡崎城・豊田スタジアム 家康ゆかりを巡る',
    startName: '田辺通四丁目',
    viaNames: ['岡崎城'],
    endName: '豊田スタジアム',
    description: '岡崎城から豊田スタジアムへ。約50kmのロングライド。',
    file: 'scenarios/50.json',
  },
];

export function scenarioViaText(s: ScenarioDef): string {
  return [s.startName, ...s.viaNames, s.endName].join(' → ');
}
