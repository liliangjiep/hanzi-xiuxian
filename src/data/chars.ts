import { CharConfig, FusionRecipe } from '../core/types';
import { TIER_STYLES } from './palette';

/** 8 大基础字库（含完整攻击、攻速、暴击率、暴伤、穿甲、必中破闪与五灵属性） */
export const BASIC_CHARS: CharConfig[] = [
  {
    key: 'jian',
    hanzi: '剑',
    kind: 'basic',
    element: 'metal',
    roleLabel: '金·高暴单体',
    desc: '高速水墨剑气，高暴击单体点杀。克制【风】系妖兽(+50%伤)。',
    baseAtk: 19,
    atkInterval: 0.75,
    projectileSpeed: 680,
    critRate: 0.22,
    critMult: 1.85,
    armorPen: 0.15,
    trueStrike: false,
    colorAccent: '#2E3844'
  },
  {
    key: 'huo',
    hanzi: '火',
    kind: 'basic',
    element: 'fire',
    roleLabel: '火·破甲灼烧',
    desc: '范围爆炸+3秒灼烧，自带30%融甲。克制【金】系重甲妖(+50%伤)。',
    baseAtk: 15,
    atkInterval: 1.12,
    projectileSpeed: 460,
    critRate: 0.12,
    critMult: 1.75,
    armorPen: 0.3,
    trueStrike: false,
    colorAccent: '#C83E37'
  },
  {
    key: 'lei',
    hanzi: '雷',
    kind: 'basic',
    element: 'thunder',
    roleLabel: '雷·必中弹射',
    desc: '瞬发天雷3连跳，【天生必中】无视闪避！克制【冰】系妖兽(+50%伤)。',
    baseAtk: 16,
    atkInterval: 1.02,
    projectileSpeed: 1200,
    critRate: 0.18,
    critMult: 1.8,
    armorPen: 0.1,
    trueStrike: true,
    colorAccent: '#7C3AED'
  },
  {
    key: 'bing',
    hanzi: '冰',
    kind: 'basic',
    element: 'ice',
    roleLabel: '冰·寒霜控场',
    desc: '寒冰符减速40%并压制Boss回血。克制【火】系魔尊(+50%伤)。',
    baseAtk: 13,
    atkInterval: 0.98,
    projectileSpeed: 520,
    critRate: 0.14,
    critMult: 1.75,
    armorPen: 0.1,
    trueStrike: false,
    colorAccent: '#2F6FD0'
  },
  {
    key: 'feng',
    hanzi: '风',
    kind: 'basic',
    element: 'wind',
    roleLabel: '风·穿透击退',
    desc: '风刃直线穿透3敌并击退。克制【雷】系狂兽(+50%伤)。',
    baseAtk: 14,
    atkInterval: 0.92,
    projectileSpeed: 560,
    critRate: 0.16,
    critMult: 1.8,
    armorPen: 0.2,
    trueStrike: false,
    colorAccent: '#2F9E77'
  },
  {
    key: 'dun',
    hanzi: '盾',
    kind: 'basic',
    element: 'support',
    roleLabel: '辅·前排叠盾',
    desc: '置于前两排(row0/1)每4秒为丹炉叠盾，并反弹近身妖兽伤害。',
    baseAtk: 10,
    atkInterval: 4.0,
    projectileSpeed: 0,
    critRate: 0,
    critMult: 1.5,
    armorPen: 0,
    trueStrike: true,
    colorAccent: '#C98A2B'
  },
  {
    key: 'zhen',
    hanzi: '阵',
    kind: 'basic',
    element: 'support',
    roleLabel: '辅·十字增幅',
    desc: '使上下左右4格友军攻速+35%、伤害+25%、暴击率+8%。',
    baseAtk: 0,
    atkInterval: 0,
    projectileSpeed: 0,
    critRate: 0,
    critMult: 1,
    armorPen: 0,
    trueStrike: false,
    colorAccent: '#B69B72'
  },
  {
    key: 'ju',
    hanzi: '聚',
    kind: 'basic',
    element: 'support',
    roleLabel: '辅·产矿经济',
    desc: '每3秒自动产灵石(随等级暴涨) + 相邻4格击杀额外掉+30%灵石。',
    baseAtk: 7,
    atkInterval: 1.35,
    projectileSpeed: 480,
    critRate: 0.1,
    critMult: 1.6,
    armorPen: 0,
    trueStrike: false,
    colorAccent: '#D97706'
  }
];

/** 6 套跨字五行融合绝世字（数值显著跃迁，附专属破甲/必中/斩首词条） */
export const FUSION_CHARS: CharConfig[] = [
  {
    key: 'fusion_zhu',
    hanzi: '诛',
    subtitle: '诛仙雷剑',
    kind: 'fusion',
    element: 'thunder',
    roleLabel: '雷·必中斩首',
    desc: '【剑+雷】必中无视闪避+35%穿甲，对所有Boss额外造成+50%斩首伤害！',
    baseAtk: 42,
    atkInterval: 0.7,
    projectileSpeed: 780,
    critRate: 0.32,
    critMult: 2.15,
    armorPen: 0.35,
    trueStrike: true,
    colorAccent: '#7C3AED'
  },
  {
    key: 'fusion_fen',
    hanzi: '焚',
    subtitle: '三昧风火',
    kind: 'fusion',
    element: 'fire',
    roleLabel: '火·融甲火海',
    desc: '【火+风】无视50%护甲！大范围扇形烈焰风暴持续灼烧并强力击退。',
    baseAtk: 35,
    atkInterval: 0.94,
    projectileSpeed: 540,
    critRate: 0.22,
    critMult: 1.95,
    armorPen: 0.5,
    trueStrike: false,
    colorAccent: '#C83E37'
  },
  {
    key: 'fusion_jie',
    hanzi: '劫',
    subtitle: '玄冰天劫',
    kind: 'fusion',
    element: 'ice',
    roleLabel: '冰·必中冰封',
    desc: '【冰+雷】必中落雷冻结妖兽1.5秒，冻结期易伤+40%并封死Boss回血！',
    baseAtk: 33,
    atkInterval: 0.96,
    projectileSpeed: 1200,
    critRate: 0.24,
    critMult: 1.95,
    armorPen: 0.25,
    trueStrike: true,
    colorAccent: '#2F6FD0'
  },
  {
    key: 'fusion_yu',
    hanzi: '御',
    subtitle: '御剑穿梭',
    kind: 'fusion',
    element: 'metal',
    roleLabel: '金·三剑齐射',
    desc: '【剑+风】每次攻击齐射3把追踪飞剑(总伤×3)，高频暴击收割全场！',
    baseAtk: 20,
    atkInterval: 0.66,
    projectileSpeed: 840,
    critRate: 0.28,
    critMult: 2.0,
    armorPen: 0.25,
    trueStrike: true,
    colorAccent: '#2F9E77'
  },
  {
    key: 'fusion_lian',
    hanzi: '炼',
    subtitle: '业火金钟',
    kind: 'fusion',
    element: 'fire',
    roleLabel: '火·巨盾反伤',
    desc: '【盾+火】前排海量叠盾，反伤近战并令防线前妖兽每秒承受高额业火。',
    baseAtk: 28,
    atkInterval: 2.6,
    projectileSpeed: 0,
    critRate: 0.15,
    critMult: 1.8,
    armorPen: 0.4,
    trueStrike: true,
    colorAccent: '#C83E37'
  },
  {
    key: 'fusion_xian',
    hanzi: '仙',
    subtitle: '聚仙大阵',
    kind: 'fusion',
    element: 'support',
    roleLabel: '辅·九宫神阵',
    desc: '【阵+聚】九宫8格攻速+50%、暴击+12%，自身产矿翻倍且周围掉落翻倍！',
    baseAtk: 14,
    atkInterval: 1.25,
    projectileSpeed: 540,
    critRate: 0.15,
    critMult: 1.8,
    armorPen: 0.2,
    trueStrike: true,
    colorAccent: '#D97706'
  }
];

export const WILDCARD_DAO: CharConfig = {
  key: 'wildcard_dao',
  hanzi: '道',
  subtitle: '大道合一',
  kind: 'wildcard',
  element: 'thunder',
  roleLabel: '万能升阶神字',
  desc: '拖到任意未满级(Lv.1~5)字块上，无视品阶直接助其升 1 级！',
  baseAtk: 22,
  atkInterval: 0.85,
  projectileSpeed: 640,
  critRate: 0.25,
  critMult: 2.0,
  armorPen: 0.3,
  trueStrike: true,
  colorAccent: '#C98A2B'
};

export const ALL_CHARS_MAP: Record<string, CharConfig> = Object.fromEntries(
  [...BASIC_CHARS, ...FUSION_CHARS, WILDCARD_DAO].map((c) => [c.key, c])
);

export const FUSION_RECIPES: FusionRecipe[] = [
  { a: 'jian', b: 'lei', resultKey: 'fusion_zhu', minTier: 2 },
  { a: 'huo', b: 'feng', resultKey: 'fusion_fen', minTier: 2 },
  { a: 'bing', b: 'lei', resultKey: 'fusion_jie', minTier: 2 },
  { a: 'jian', b: 'feng', resultKey: 'fusion_yu', minTier: 2 },
  { a: 'dun', b: 'huo', resultKey: 'fusion_lian', minTier: 2 },
  { a: 'zhen', b: 'ju', resultKey: 'fusion_xian', minTier: 2 }
];

export function findFusionRecipe(keyA: string, keyB: string): FusionRecipe | undefined {
  return FUSION_RECIPES.find(
    (r) => (r.a === keyA && r.b === keyB) || (r.a === keyB && r.b === keyA)
  );
}

/** 计算指定字块在指定等级(1..6)下的面板单次攻击力 */
export function getCharPanelAtk(charKey: string, tier: number): number {
  const cfg = ALL_CHARS_MAP[charKey];
  if (!cfg) return 0;
  const mult = TIER_STYLES[tier]?.powerMult ?? 1;
  // 【御】字单发齐射3剑，面板展示单轮总伤方便直观对比
  const salvo = charKey === 'fusion_yu' ? 3 : 1;
  return Math.round(cfg.baseAtk * mult * salvo);
}
