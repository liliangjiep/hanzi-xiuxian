export type TalentCategory = 'root' | 'sword' | 'sect' | 'immortal';

export type TalentId =
  | 'juling'
  | 'hulu'
  | 'zaohua'
  | 'danhuo'
  | 'jianxin'
  | 'tiangang'
  | 'pomo'
  | 'liuyun'
  | 'xuanjia'
  | 'jianta'
  | 'zhoutian'
  | 'jindi'
  | 'yanchu'
  | 'wanfa'
  | 'ziqi'
  | 'wudao';

export interface TalentDefinition {
  id: TalentId;
  category: TalentCategory;
  name: string;
  iconCharKey: string;
  maxLevel: number;
  unlockRealmIndex: number; // 需达到第几重境界解锁
  baseCost: number;
  costStep: number;
  costCurvePow: number;
  shortDesc: string;
}

/**
 * 四大天书秘卷 · 16 项长线永久道基（随炼气→道祖 18 重境界逐级抬升上限，覆盖镇妖/塔防/个人论道全模式）
 */
export const SECT_TALENTS: TalentDefinition[] = [
  // 一、凡尘筑基卷（炼气~元婴 · 经济与护宗根基）
  {
    id: 'juling',
    category: 'root',
    name: '聚灵根',
    iconCharKey: 'ju',
    maxLevel: 50,
    unlockRealmIndex: 0,
    baseCost: 30,
    costStep: 22,
    costCurvePow: 1.18,
    shortDesc: '开局灵石 +15/级，妖兽灵石赏金 +1.5%/级'
  },
  {
    id: 'hulu',
    category: 'root',
    name: '护炉根',
    iconCharKey: 'dun',
    maxLevel: 50,
    unlockRealmIndex: 0,
    baseCost: 30,
    costStep: 22,
    costCurvePow: 1.18,
    shortDesc: '山门/丹炉血量 +20 且最大生命 +2.5% / 级'
  },
  {
    id: 'zaohua',
    category: 'root',
    name: '造化根',
    iconCharKey: 'wildcard_dao',
    maxLevel: 35,
    unlockRealmIndex: 0,
    baseCost: 45,
    costStep: 35,
    costCurvePow: 1.24,
    shortDesc: '抽字直出 Lv.2 灵品概率 +1.4% / 级'
  },
  {
    id: 'danhuo',
    category: 'root',
    name: '丹火根',
    iconCharKey: 'huo',
    maxLevel: 35,
    unlockRealmIndex: 0,
    baseCost: 40,
    costStep: 30,
    costCurvePow: 1.22,
    shortDesc: '熔炉返灵 +1% / 级，每10级开局灵笔+1'
  },

  // 二、五灵杀伐卷（筑基~化神 · 全模式输出与身法）
  {
    id: 'jianxin',
    category: 'sword',
    name: '剑心通明',
    iconCharKey: 'jian',
    maxLevel: 50,
    unlockRealmIndex: 1,
    baseCost: 45,
    costStep: 28,
    costCurvePow: 1.2,
    shortDesc: '全局修士与字块攻击 +5% / 级'
  },
  {
    id: 'tiangang',
    category: 'sword',
    name: '天罡暴击',
    iconCharKey: 'fusion_zhu',
    maxLevel: 40,
    unlockRealmIndex: 1,
    baseCost: 55,
    costStep: 36,
    costCurvePow: 1.22,
    shortDesc: '暴击率 +0.8%、暴伤 +2% / 级'
  },
  {
    id: 'pomo',
    category: 'sword',
    name: '破魔穿甲',
    iconCharKey: 'fusion_fen',
    maxLevel: 40,
    unlockRealmIndex: 2,
    baseCost: 60,
    costStep: 40,
    costCurvePow: 1.23,
    shortDesc: '穿甲 +1%、五灵克制增伤 +1.5% / 级'
  },
  {
    id: 'liuyun',
    category: 'sword',
    name: '流云身法',
    iconCharKey: 'feng',
    maxLevel: 35,
    unlockRealmIndex: 3,
    baseCost: 65,
    costStep: 42,
    costCurvePow: 1.23,
    shortDesc: '战偶闪避 +0.7%、施法攻速 +1.2% / 级'
  },

  // 三、护宗兵阵卷（化神~真仙 · 专为塔防阻挡/飞剑外塔/老祖神通赋能）
  {
    id: 'xuanjia',
    category: 'sect',
    name: '玄甲演武',
    iconCharKey: 'fusion_lian',
    maxLevel: 45,
    unlockRealmIndex: 2,
    baseCost: 65,
    costStep: 42,
    costCurvePow: 1.22,
    shortDesc: '弟子血量 +6%/级，每12级塔防阻挡数+1'
  },
  {
    id: 'jianta',
    category: 'sect',
    name: '诛邪剑塔',
    iconCharKey: 'fusion_yu',
    maxLevel: 40,
    unlockRealmIndex: 3,
    baseCost: 70,
    costStep: 45,
    costCurvePow: 1.23,
    shortDesc: '宗门双外塔血量与飞剑火力 +8% / 级'
  },
  {
    id: 'zhoutian',
    category: 'sect',
    name: '周天护山阵',
    iconCharKey: 'zhen',
    maxLevel: 40,
    unlockRealmIndex: 3,
    baseCost: 65,
    costStep: 42,
    costCurvePow: 1.22,
    shortDesc: '八卦大阵护盾 +7%/级，过关回复 +2%最大血量'
  },
  {
    id: 'jindi',
    category: 'sect',
    name: '禁地底蕴',
    iconCharKey: 'wildcard_dao',
    maxLevel: 45,
    unlockRealmIndex: 4,
    baseCost: 85,
    costStep: 52,
    costCurvePow: 1.24,
    shortDesc: '太上老祖战力 +9%/级，本尊仙术减CD'
  },

  // 四、鸿蒙道祖卷（金丹~道祖 · 神通法则与修为倍增）
  {
    id: 'yanchu',
    category: 'immortal',
    name: '言出法随',
    iconCharKey: 'lei',
    maxLevel: 45,
    unlockRealmIndex: 2,
    baseCost: 75,
    costStep: 48,
    costCurvePow: 1.24,
    shortDesc: '四字神通全屏大招威力 +8% / 级'
  },
  {
    id: 'wanfa',
    category: 'immortal',
    name: '万法归宗',
    iconCharKey: 'fusion_jie',
    maxLevel: 45,
    unlockRealmIndex: 5,
    baseCost: 95,
    costStep: 58,
    costCurvePow: 1.25,
    shortDesc: '跨字融合绝世仙将最终伤害 +5% / 级'
  },
  {
    id: 'ziqi',
    category: 'immortal',
    name: '紫气天成',
    iconCharKey: 'bing',
    maxLevel: 35,
    unlockRealmIndex: 6,
    baseCost: 110,
    costStep: 68,
    costCurvePow: 1.26,
    shortDesc: '仙品仙缘概率提升，开局额外携灵石+15/级'
  },
  {
    id: 'wudao',
    category: 'immortal',
    name: '大道造化',
    iconCharKey: 'fusion_xian',
    maxLevel: 50,
    unlockRealmIndex: 2,
    baseCost: 80,
    costStep: 50,
    costCurvePow: 1.25,
    shortDesc: '全模式结算修为额外加成 +6% / 级'
  }
];

export type AvatarSkillTier = 1 | 2 | 3 | 4 | 5 | 6;

export interface AvatarPowerConfig {
  tier: AvatarSkillTier;
  passiveName: string;
  passiveDesc: string;
  activeName: string;
  activeDesc: string;
  cooldownSec: number;
}

export const AVATAR_POWERS: Record<AvatarSkillTier, AvatarPowerConfig> = {
  1: {
    tier: 1,
    passiveName: '灵泉润脉',
    passiveDesc: '山门每秒缓回血，初始灵石+15',
    activeName: '御气护体',
    activeDesc: '全场友军披挂30%生命金盾并修复我方外塔',
    cooldownSec: 20
  },
  2: {
    tier: 2,
    passiveName: '金丹剑丸',
    passiveDesc: '每9秒本尊自动射出贯穿中路的金丹剑气',
    activeName: '元婴奇袭',
    activeDesc: '空投2尊元婴剑卫直切敌方后排脆皮并眩晕1.5s',
    cooldownSec: 24
  },
  3: {
    tier: 3,
    passiveName: '化神五灵域',
    passiveDesc: '我方五灵克制增伤额外+25%，弟子移速+10%',
    activeName: '虚空踏界',
    activeDesc: '开启虚空加速6秒，全军攻速+45%且无视减速',
    cooldownSec: 26
  },
  4: {
    tier: 4,
    passiveName: '法相双生',
    passiveDesc: '棋盘跨字融合时35%概率瞬间双倍派兵出征',
    activeName: '九霄渡劫雷',
    activeDesc: '引天劫雷暴重创敌群麻痹2.2s，碎裂敌塔护甲',
    cooldownSec: 26
  },
  5: {
    tier: 5,
    passiveName: '点兵成仙',
    passiveDesc: 'Lv.4+字块派出的修士披挂仙衣（免死护体1次）',
    activeName: '一气化三清',
    activeDesc: '本尊化出3尊金身仙影沿左中右三路同步平推！',
    cooldownSec: 30
  },
  6: {
    tier: 6,
    passiveName: '鸿蒙帝域',
    passiveDesc: '敌军入我半场攻速-18%，开局赐高阶道麒麟镇盘',
    activeName: '紫霄鸿蒙印',
    activeDesc: '全屏五色神雷轰顶，并封印敌宗派兵与外塔4秒！',
    cooldownSec: 34
  }
};

export interface RealmStage {
  index: number;
  era: '凡尘十境' | '仙界八境';
  badge: string;
  title: string;
  reqWave: number;
  breakthroughCost: number;
  talentCap: number;
  atkBonusRatio: number;
  hpBonusFlat: number;
  avatarTier: AvatarSkillTier;
}

/**
 * 正统 18 大境界完整晋升链（炼气 -> 道祖 1500 关，每跨大境界觉醒全新本尊对战神通）
 */
export const REALM_STAGES: RealmStage[] = [
  { index: 0, era: '凡尘十境', badge: '炼气', title: '炼气·外门剑童', reqWave: 0, breakthroughCost: 0, talentCap: 8, atkBonusRatio: 0, hpBonusFlat: 0, avatarTier: 1 },
  { index: 1, era: '凡尘十境', badge: '筑基', title: '筑基·内门执剑', reqWave: 10, breakthroughCost: 120, talentCap: 12, atkBonusRatio: 0.08, hpBonusFlat: 30, avatarTier: 1 },
  { index: 2, era: '凡尘十境', badge: '金丹', title: '金丹·护法真人', reqWave: 25, breakthroughCost: 320, talentCap: 16, atkBonusRatio: 0.18, hpBonusFlat: 70, avatarTier: 2 },
  { index: 3, era: '凡尘十境', badge: '元婴', title: '元婴·镇宗长老', reqWave: 50, breakthroughCost: 750, talentCap: 20, atkBonusRatio: 0.32, hpBonusFlat: 130, avatarTier: 2 },
  { index: 4, era: '凡尘十境', badge: '化神', title: '化神·太上尊者', reqWave: 80, breakthroughCost: 1500, talentCap: 24, atkBonusRatio: 0.48, hpBonusFlat: 200, avatarTier: 3 },
  { index: 5, era: '凡尘十境', badge: '炼虚', title: '炼虚·洞天老祖', reqWave: 120, breakthroughCost: 2800, talentCap: 28, atkBonusRatio: 0.68, hpBonusFlat: 300, avatarTier: 3 },
  { index: 6, era: '凡尘十境', badge: '合体', title: '合体·万法道君', reqWave: 160, breakthroughCost: 4800, talentCap: 32, atkBonusRatio: 0.92, hpBonusFlat: 420, avatarTier: 4 },
  { index: 7, era: '凡尘十境', badge: '大乘', title: '大乘·人间绝顶', reqWave: 210, breakthroughCost: 8000, talentCap: 36, atkBonusRatio: 1.2, hpBonusFlat: 580, avatarTier: 4 },
  { index: 8, era: '凡尘十境', badge: '渡劫', title: '渡劫·九霄应劫', reqWave: 260, breakthroughCost: 13000, talentCap: 40, atkBonusRatio: 1.55, hpBonusFlat: 760, avatarTier: 4 },
  { index: 9, era: '凡尘十境', badge: '飞升', title: '飞升·破界仙人', reqWave: 300, breakthroughCost: 20000, talentCap: 42, atkBonusRatio: 1.95, hpBonusFlat: 1000, avatarTier: 4 },

  // 仙界八境
  { index: 10, era: '仙界八境', badge: '真仙', title: '真仙·紫府上仙', reqWave: 360, breakthroughCost: 32000, talentCap: 44, atkBonusRatio: 2.45, hpBonusFlat: 1300, avatarTier: 5 },
  { index: 11, era: '仙界八境', badge: '玄仙', title: '玄仙·北极玄尊', reqWave: 430, breakthroughCost: 50000, talentCap: 46, atkBonusRatio: 3.05, hpBonusFlat: 1650, avatarTier: 5 },
  { index: 12, era: '仙界八境', badge: '金仙', title: '金仙·不朽金身', reqWave: 520, breakthroughCost: 78000, talentCap: 48, atkBonusRatio: 3.8, hpBonusFlat: 2100, avatarTier: 5 },
  { index: 13, era: '仙界八境', badge: '太乙', title: '太乙金仙·东皇圣君', reqWave: 620, breakthroughCost: 120000, talentCap: 50, atkBonusRatio: 4.7, hpBonusFlat: 2700, avatarTier: 5 },
  { index: 14, era: '仙界八境', badge: '大罗', title: '大罗金仙·万劫不磨', reqWave: 750, breakthroughCost: 185000, talentCap: 50, atkBonusRatio: 5.8, hpBonusFlat: 3400, avatarTier: 6 },
  { index: 15, era: '仙界八境', badge: '混元', title: '混元大罗金仙·天道圣人', reqWave: 900, breakthroughCost: 280000, talentCap: 50, atkBonusRatio: 7.2, hpBonusFlat: 4300, avatarTier: 6 },
  { index: 16, era: '仙界八境', badge: '仙帝', title: '仙帝·横压万古', reqWave: 1200, breakthroughCost: 450000, talentCap: 50, atkBonusRatio: 9.0, hpBonusFlat: 5500, avatarTier: 6 },
  { index: 17, era: '仙界八境', badge: '道祖', title: '道祖·鸿蒙造化至尊', reqWave: 1500, breakthroughCost: 750000, talentCap: 50, atkBonusRatio: 12.0, hpBonusFlat: 7200, avatarTier: 6 }
];

export function getRealmStage(realmIndex: number): RealmStage {
  const idx = Math.max(0, Math.min(REALM_STAGES.length - 1, realmIndex));
  return REALM_STAGES[idx];
}

export function getRealmAvatarPower(realmIndex: number): AvatarPowerConfig {
  return AVATAR_POWERS[getRealmStage(realmIndex).avatarTier];
}

/** 五阶秘境难度配置（按修为境界开启，动态平衡不卡死且高难度修为倍增） */
export interface DifficultyTierConfig {
  tier: number; // 0..4
  name: string;
  unlockRealmIndex: number;
  enemyHpMult: number;
  enemyAtkMult: number;
  cultivationMult: number;
  tagColor: string;
}

export const DIFFICULTY_TIERS: DifficultyTierConfig[] = [
  { tier: 0, name: '凡尘试炼', unlockRealmIndex: 0, enemyHpMult: 1.0, enemyAtkMult: 1.0, cultivationMult: 1.0, tagColor: '#5C5348' },
  { tier: 1, name: '洞天凶境', unlockRealmIndex: 3, enemyHpMult: 1.65, enemyAtkMult: 1.3, cultivationMult: 1.6, tagColor: '#1E825E' },
  { tier: 2, name: '九霄魔劫', unlockRealmIndex: 7, enemyHpMult: 2.65, enemyAtkMult: 1.65, cultivationMult: 2.5, tagColor: '#2F6FD0' },
  { tier: 3, name: '太古仙墟', unlockRealmIndex: 12, enemyHpMult: 4.2, enemyAtkMult: 2.1, cultivationMult: 4.0, tagColor: '#7C3AED' },
  { tier: 4, name: '鸿蒙绝域', unlockRealmIndex: 16, enemyHpMult: 6.5, enemyAtkMult: 2.7, cultivationMult: 6.5, tagColor: '#C83E37' }
];

export interface SignDayReward {
  day: number;
  title: string;
  cultivation: number;
  bonusBrush: number;
  luckyBuffDesc?: string;
}

export const SEVEN_DAY_REWARDS: SignDayReward[] = [
  { day: 1, title: '初踏仙途', cultivation: 80, bonusBrush: 0 },
  { day: 2, title: '朱砂赐笔', cultivation: 120, bonusBrush: 1, luckyBuffDesc: '下局额外携笔+1' },
  { day: 3, title: '灵泉灌顶', cultivation: 180, bonusBrush: 0 },
  { day: 4, title: '丹房妙悟', cultivation: 240, bonusBrush: 1, luckyBuffDesc: '下局额外携笔+1' },
  { day: 5, title: '剑冢听涛', cultivation: 320, bonusBrush: 0 },
  { day: 6, title: '紫气东来', cultivation: 450, bonusBrush: 1, luckyBuffDesc: '下局额外携笔+1' },
  { day: 7, title: '鸿蒙仙缘礼', cultivation: 720, bonusBrush: 2, luckyBuffDesc: '下局携笔+2 · 气运爆发' }
];
