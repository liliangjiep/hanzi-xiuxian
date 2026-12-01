export interface TalentDefinition {
  id: 'juling' | 'hulu' | 'zaohua' | 'jianxin';
  name: string;
  hanzi: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  descPerLevel: string;
}

export const SECT_TALENTS: TalentDefinition[] = [
  {
    id: 'juling',
    name: '聚灵根',
    hanzi: '灵',
    maxLevel: 10,
    baseCost: 30,
    costStep: 25,
    descPerLevel: '开局初始灵石 +15 / 级'
  },
  {
    id: 'hulu',
    name: '护炉根',
    hanzi: '炉',
    maxLevel: 10,
    baseCost: 30,
    costStep: 25,
    descPerLevel: '护宗丹炉最大血量 +15 / 级'
  },
  {
    id: 'zaohua',
    name: '造化根',
    hanzi: '造',
    maxLevel: 10,
    baseCost: 45,
    costStep: 35,
    descPerLevel: '聚灵抽字直接出 Lv.2 灵品字概率 +3% / 级'
  },
  {
    id: 'jianxin',
    name: '剑心根',
    hanzi: '剑',
    maxLevel: 10,
    baseCost: 40,
    costStep: 30,
    descPerLevel: '全局字块攻击力 +6%、暴击率 +1% / 级'
  }
];

export interface RealmTitle {
  minWave: number;
  title: string;
  badge: string;
}

/** 百关渡劫修仙境界道号评定（匹配 10小Boss / 50大Boss / 100终极大Boss） */
export const REALM_TITLES: RealmTitle[] = [
  { minWave: 0, title: '外门炼气童子', badge: '炼气' },
  { minWave: 10, title: '斩妖筑基剑修', badge: '筑基' },
  { minWave: 30, title: '金丹护法真人', badge: '金丹' },
  { minWave: 50, title: '降魔元婴老祖', badge: '元婴' },
  { minWave: 80, title: '化神镇宗道君', badge: '化神' },
  { minWave: 100, title: '百劫飞升剑仙', badge: '飞升' }
];

export function getRealmByBestWave(bestWave: number): RealmTitle {
  let matched = REALM_TITLES[0];
  for (const r of REALM_TITLES) {
    if (bestWave >= r.minWave) matched = r;
  }
  return matched;
}
