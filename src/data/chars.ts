import { CharConfig, FusionRecipe } from '../core/types';
import { TIER_STYLES } from './palette';

/** 开局默认拥有的 8 大凡尘基础真言（平常仅出基础字，高阶秘传字需修为参悟或跨模式通关解锁！） */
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
    colorAccent: '#2E3844',
    unlockSource: 'default'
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
    colorAccent: '#C83E37',
    unlockSource: 'default'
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
    colorAccent: '#7C3AED',
    unlockSource: 'default'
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
    colorAccent: '#2F6FD0',
    unlockSource: 'default'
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
    colorAccent: '#2F9E77',
    unlockSource: 'default'
  },
  {
    key: 'dun',
    hanzi: '盾',
    kind: 'basic',
    element: 'support',
    roleLabel: '辅·前排叠盾',
    desc: '置于前排每4秒为丹炉叠盾，塔防中化身玄甲重卫拦截妖潮。',
    baseAtk: 10,
    atkInterval: 4.0,
    projectileSpeed: 0,
    critRate: 0,
    critMult: 1.5,
    armorPen: 0,
    trueStrike: true,
    colorAccent: '#C98A2B',
    unlockSource: 'default'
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
    colorAccent: '#B69B72',
    unlockSource: 'default'
  },
  {
    key: 'ju',
    hanzi: '聚',
    kind: 'basic',
    element: 'support',
    roleLabel: '辅·产矿经济',
    desc: '每3秒自动产灵石(可供丹火无限淬阵升攻!) + 邻格击杀多掉30%灵石。',
    baseAtk: 7,
    atkInterval: 1.35,
    projectileSpeed: 480,
    critRate: 0.1,
    critMult: 1.6,
    armorPen: 0,
    trueStrike: false,
    colorAccent: '#D97706',
    unlockSource: 'default'
  }
];

/**
 * 7 大高追求【秘传真言 & 镇关古字】：
 * - 4 枚需达到指定修仙境界并在【万宝仙阁·秘传字阁】消耗修为参悟购买；
 * - 3 枚需分别在【下山镇妖 / 太荒九曲阵 / 万仙论道】通关指定里程碑方可破封觉醒！
 * 解锁后自动编入抽字灵池（亦可在万宝仙阁随时开关上阵，绝不污染卡池！）
 */
export const SECRET_UNLOCK_CHARS: CharConfig[] = [
  {
    key: 'du',
    hanzi: '毒',
    subtitle: '万蛊蚀骨',
    kind: 'basic',
    element: 'wind',
    roleLabel: '风·百分比剧毒',
    desc: '穿透毒瘴！除基础伤害外每秒附加目标最大生命1.6%蚀骨毒伤(对厚血怪奇效)！',
    baseAtk: 21,
    atkInterval: 0.88,
    projectileSpeed: 580,
    critRate: 0.18,
    critMult: 1.85,
    armorPen: 0.35,
    trueStrike: false,
    colorAccent: '#15803D',
    unlockSource: 'shop_cultivation',
    unlockRealmIndex: 1, // 筑基境可买
    unlockCostCultivation: 380,
    unlockRequirementText: '达【筑基】境 · 仙阁 380 修为参悟'
  },
  {
    key: 'zhan',
    hanzi: '斩',
    subtitle: '庚金斩魄',
    kind: 'basic',
    element: 'metal',
    roleLabel: '金·残血处决',
    desc: '庚金斩魄刀！对生命<30%的小怪直接一刀秒杀，对残血Boss造成2.2倍处决暴击！',
    baseAtk: 26,
    atkInterval: 0.72,
    projectileSpeed: 760,
    critRate: 0.3,
    critMult: 2.1,
    armorPen: 0.28,
    trueStrike: true,
    colorAccent: '#991B1B',
    unlockSource: 'shop_cultivation',
    unlockRealmIndex: 2, // 金丹境可买
    unlockCostCultivation: 960,
    unlockRequirementText: '达【金丹】境 · 仙阁 960 修为参悟'
  },
  {
    key: 'xing',
    hanzi: '星',
    subtitle: '周天星落',
    kind: 'basic',
    element: 'thunder',
    roleLabel: '雷·全屏流星',
    desc: '引周天星辰必中轰击场上4名目标，并使上下左右友军攻速额外+22%！',
    baseAtk: 24,
    atkInterval: 0.9,
    projectileSpeed: 1100,
    critRate: 0.24,
    critMult: 1.95,
    armorPen: 0.25,
    trueStrike: true,
    colorAccent: '#6D28D9',
    unlockSource: 'shop_cultivation',
    unlockRealmIndex: 4, // 化神境可买
    unlockCostCultivation: 2600,
    unlockRequirementText: '达【化神】境 · 仙阁 2600 修为参悟'
  },
  {
    key: 'sheng',
    hanzi: '圣',
    subtitle: '功德圣莲',
    kind: 'basic',
    element: 'support',
    roleLabel: '辅·九宫圣光',
    desc: '真仙秘传！攻击同时为丹炉叠盾，且使周围九宫8格友军最终伤害+35%！',
    baseAtk: 30,
    atkInterval: 0.92,
    projectileSpeed: 720,
    critRate: 0.25,
    critMult: 2.0,
    armorPen: 0.3,
    trueStrike: true,
    colorAccent: '#D97706',
    unlockSource: 'shop_cultivation',
    unlockRealmIndex: 10, // 真仙境可买
    unlockCostCultivation: 15000,
    unlockRequirementText: '达【真仙】境 · 仙阁 15000 修为参悟'
  },
  {
    key: 'hun',
    hanzi: '魂',
    subtitle: '九幽摄魂',
    kind: 'basic',
    element: 'ice',
    roleLabel: '冰·杀敌成长',
    desc: '镇妖秘宝！幽冥寒魂封死Boss回血，每次参与击杀汲魂提升本局伤害！',
    baseAtk: 25,
    atkInterval: 0.85,
    projectileSpeed: 640,
    critRate: 0.22,
    critMult: 1.95,
    armorPen: 0.25,
    trueStrike: true,
    colorAccent: '#1D4ED8',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【下山镇妖】通关第 30 关破封解锁'
  },
  {
    key: 'long',
    hanzi: '龙',
    subtitle: '太古龙炎',
    kind: 'basic',
    element: 'fire',
    roleLabel: '火·贯通真龙',
    desc: '太荒圣灵！喷吐赤金龙息直线贯通5敌，无视45%护甲并引燃烈焰！',
    baseAtk: 31,
    atkInterval: 0.94,
    projectileSpeed: 680,
    critRate: 0.24,
    critMult: 2.05,
    armorPen: 0.45,
    trueStrike: false,
    colorAccent: '#B91C1C',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【太荒九曲阵】通关第 20 关破封解锁'
  },
  {
    key: 'di',
    hanzi: '帝',
    subtitle: '紫微帝剑',
    kind: 'basic',
    element: 'metal',
    roleLabel: '金·帝剑双发',
    desc: '论道至尊！每次攻击齐射2道紫微帝剑(必中穿甲)，对战中直召金甲帝卫！',
    baseAtk: 28,
    atkInterval: 0.7,
    projectileSpeed: 860,
    critRate: 0.3,
    critMult: 2.1,
    armorPen: 0.35,
    trueStrike: true,
    colorAccent: '#9333EA',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【万仙论道 1v1】打通第 15 阶破封解锁'
  }
];

/** 8 套跨字五行融合绝世神字（开局仅开放诛/焚，其余需跨模式通关或解锁秘传字后领悟！） */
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
    colorAccent: '#7C3AED',
    unlockSource: 'default',
    unlockRequirementText: '宗门入门传承（默认领悟）'
  },
  {
    key: 'fusion_fen',
    hanzi: '焚',
    subtitle: '三昧风火',
    kind: 'fusion',
    element: 'fire',
    roleLabel: '火·融甲火海',
    desc: '【火+风】无视50%护甲！大范围扇形烈焰风暴持续灼烧并击退小妖。',
    baseAtk: 35,
    atkInterval: 0.94,
    projectileSpeed: 540,
    critRate: 0.22,
    critMult: 1.95,
    armorPen: 0.5,
    trueStrike: false,
    colorAccent: '#C83E37',
    unlockSource: 'default',
    unlockRequirementText: '宗门入门传承（默认领悟）'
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
    trueStrike: false,
    colorAccent: '#2F9E77',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【下山镇妖】通关第 10 关领悟秘谱'
  },
  {
    key: 'fusion_lian',
    hanzi: '炼',
    subtitle: '乾坤丹盾',
    kind: 'fusion',
    element: 'fire',
    roleLabel: '火·熔岩护盾',
    desc: '【盾+火】每4秒巨量叠盾，并对靠近防线的妖兽降下熔岩火环融甲灼烧！',
    baseAtk: 22,
    atkInterval: 3.8,
    projectileSpeed: 0,
    critRate: 0.1,
    critMult: 1.6,
    armorPen: 0.4,
    trueStrike: true,
    colorAccent: '#D97706',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【太荒九曲阵】通关第 8 关或达【筑基】境领悟'
  },
  {
    key: 'fusion_jie',
    hanzi: '劫',
    subtitle: '玄冰天劫',
    kind: 'fusion',
    element: 'ice',
    roleLabel: '冰·必中冰封',
    desc: '【冰+雷】必中落雷短暂冻结妖兽(解冻后怪获免控韧性)，易伤+40%并封死回血！',
    baseAtk: 34,
    atkInterval: 0.98,
    projectileSpeed: 1200,
    critRate: 0.24,
    critMult: 1.95,
    armorPen: 0.25,
    trueStrike: true,
    colorAccent: '#2F6FD0',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【下山镇妖】通关第 20 关领悟秘谱'
  },
  {
    key: 'fusion_xian',
    hanzi: '仙',
    subtitle: '聚仙大阵',
    kind: 'fusion',
    element: 'support',
    roleLabel: '辅·九宫暴富',
    desc: '【阵+聚】九宫8格攻速+45%、暴击+10%，产矿提升供丹火无限淬阵！',
    baseAtk: 14,
    atkInterval: 1.25,
    projectileSpeed: 540,
    critRate: 0.15,
    critMult: 1.8,
    armorPen: 0.2,
    trueStrike: true,
    colorAccent: '#D97706',
    unlockSource: 'stage_clear',
    unlockRequirementText: '【万仙论道】打通第 8 阶或达【元婴】境领悟'
  },
  {
    key: 'fusion_lu',
    hanzi: '戮',
    subtitle: '修罗血戮',
    kind: 'fusion',
    element: 'metal',
    roleLabel: '金·斩杀毒爆',
    desc: '【斩+毒 / 斩+魂】无上杀伐神字！必中斩杀35%残血敌并引发蚀骨毒爆！',
    baseAtk: 56,
    atkInterval: 0.66,
    projectileSpeed: 880,
    critRate: 0.38,
    critMult: 2.35,
    armorPen: 0.5,
    trueStrike: true,
    colorAccent: '#991B1B',
    unlockSource: 'stage_clear',
    unlockRequirementText: '解锁秘传字【斩】与【毒/魂】后自动领悟'
  },
  {
    key: 'fusion_zhou',
    hanzi: '宙',
    subtitle: '鸿蒙星龙',
    kind: 'fusion',
    element: 'thunder',
    roleLabel: '雷·破界星龙',
    desc: '【星+龙 / 星+帝】太古破界神字！全屏星河龙雷轰击5敌，对Boss伤害+65%！',
    baseAtk: 62,
    atkInterval: 0.78,
    projectileSpeed: 1200,
    critRate: 0.35,
    critMult: 2.3,
    armorPen: 0.55,
    trueStrike: true,
    colorAccent: '#6D28D9',
    unlockSource: 'stage_clear',
    unlockRequirementText: '解锁秘传字【星】与【龙/帝】后自动领悟'
  }
];

export const WILDCARD_DAO: CharConfig = {
  key: 'wildcard_dao',
  hanzi: '道',
  subtitle: '大道合一',
  kind: 'wildcard',
  element: 'thunder',
  roleLabel: '万能升阶神字',
  desc: '拖到任意未满级(Lv.1~8)字块上，无视品阶直接助其升 1 级(最高至Lv.9鸿蒙)！',
  baseAtk: 24,
  atkInterval: 0.85,
  projectileSpeed: 640,
  critRate: 0.25,
  critMult: 2.0,
  armorPen: 0.3,
  trueStrike: true,
  colorAccent: '#C98A2B',
  unlockSource: 'default'
};

export const ALL_DRAWABLE_CANDIDATES: CharConfig[] = [
  ...BASIC_CHARS,
  ...SECRET_UNLOCK_CHARS
];

export const ALL_CHARS_MAP: Record<string, CharConfig> = Object.fromEntries(
  [...BASIC_CHARS, ...SECRET_UNLOCK_CHARS, ...FUSION_CHARS, WILDCARD_DAO].map((c) => [c.key, c])
);

export const FUSION_RECIPES: FusionRecipe[] = [
  { a: 'jian', b: 'lei', resultKey: 'fusion_zhu', minTier: 2 },
  { a: 'huo', b: 'feng', resultKey: 'fusion_fen', minTier: 2 },
  { a: 'bing', b: 'lei', resultKey: 'fusion_jie', minTier: 2 },
  { a: 'jian', b: 'feng', resultKey: 'fusion_yu', minTier: 2 },
  { a: 'dun', b: 'huo', resultKey: 'fusion_lian', minTier: 2 },
  { a: 'zhen', b: 'ju', resultKey: 'fusion_xian', minTier: 2 },
  // 秘传新神字融合秘谱
  { a: 'zhan', b: 'du', resultKey: 'fusion_lu', minTier: 2 },
  { a: 'zhan', b: 'hun', resultKey: 'fusion_lu', minTier: 2 },
  { a: 'xing', b: 'long', resultKey: 'fusion_zhou', minTier: 2 },
  { a: 'xing', b: 'di', resultKey: 'fusion_zhou', minTier: 2 }
];

export function findFusionRecipe(
  keyA: string,
  keyB: string,
  unlockedList?: readonly string[]
): FusionRecipe | undefined {
  const recipe = FUSION_RECIPES.find(
    (r) => (r.a === keyA && r.b === keyB) || (r.a === keyB && r.b === keyA)
  );
  if (!recipe) return undefined;
  if (unlockedList && !isFusionRecipeUnlocked(recipe.resultKey, unlockedList)) {
    return undefined;
  }
  return recipe;
}

/** 判断某跨字融合秘谱是否已解锁 */
export function isFusionRecipeUnlocked(
  resultKey: string,
  unlockedChars: readonly string[]
): boolean {
  if (resultKey === 'fusion_zhu' || resultKey === 'fusion_fen') return true;
  if (resultKey === 'fusion_lu') {
    return (
      unlockedChars.includes('zhan') &&
      (unlockedChars.includes('du') || unlockedChars.includes('hun'))
    );
  }
  if (resultKey === 'fusion_zhou') {
    return (
      unlockedChars.includes('xing') &&
      (unlockedChars.includes('long') || unlockedChars.includes('di'))
    );
  }
  return unlockedChars.includes(resultKey);
}

/** 获取当前玩家已解锁且启用上阵的抽字池（平常仅8基础字，解锁秘传字后加入灵池！） */
export function getActiveDrawPool(
  unlockedChars: readonly string[],
  disabledSecretKeys: readonly string[] = []
): CharConfig[] {
  const extras = SECRET_UNLOCK_CHARS.filter(
    (c) => unlockedChars.includes(c.key) && !disabledSecretKeys.includes(c.key)
  );
  return [...BASIC_CHARS, ...extras];
}

/** 计算指定字块在指定等级(1..9)下的面板单次攻击力 */
export function getCharPanelAtk(charKey: string, tier: number): number {
  const cfg = ALL_CHARS_MAP[charKey];
  if (!cfg) return 0;
  const mult = TIER_STYLES[tier]?.powerMult ?? 1;
  const salvo = charKey === 'fusion_yu' ? 3 : charKey === 'di' ? 2 : 1;
  return Math.round(cfg.baseAtk * mult * salvo);
}
