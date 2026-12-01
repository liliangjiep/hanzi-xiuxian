export type TalentCategory = 'root' | 'sword' | 'immortal';

export type TalentId =
  | 'juling'
  | 'hulu'
  | 'zaohua'
  | 'danhuo'
  | 'jianxin'
  | 'tiangang'
  | 'pomo'
  | 'yanchu'
  | 'zhoutian'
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
 * 三大秘卷 · 10 项长线永久道基（随 18 重境界逐步抬升等级上限，支撑数周长线追求）
 */
export const SECT_TALENTS: TalentDefinition[] = [
  // 一、先天灵根（凡尘根基）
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
    shortDesc: '开局初始灵石 +12 / 级'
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
    shortDesc: '护宗丹炉最大血量 +18 / 级'
  },
  {
    id: 'zaohua',
    category: 'root',
    name: '造化根',
    iconCharKey: 'wildcard_dao',
    maxLevel: 30,
    unlockRealmIndex: 0,
    baseCost: 45,
    costStep: 35,
    costCurvePow: 1.25,
    shortDesc: '抽字直出 Lv.2 灵字率 +1.5% / 级'
  },
  {
    id: 'danhuo',
    category: 'root',
    name: '丹火根',
    iconCharKey: 'huo',
    maxLevel: 30,
    unlockRealmIndex: 0,
    baseCost: 40,
    costStep: 30,
    costCurvePow: 1.22,
    shortDesc: '熔炉返灵 +1% / 级，每10级开局灵笔+1'
  },

  // 二、无上剑心（筑基境解锁 · 暴击破甲专精）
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
    shortDesc: '全局字块基础攻击 +5% / 级'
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

  // 三、仙界法则（金丹境解锁 · 神通与修为倍增）
  {
    id: 'yanchu',
    category: 'immortal',
    name: '言出法随',
    iconCharKey: 'fusion_yu',
    maxLevel: 40,
    unlockRealmIndex: 2,
    baseCost: 70,
    costStep: 45,
    costCurvePow: 1.24,
    shortDesc: '四字神通全屏大招伤害 +8% / 级'
  },
  {
    id: 'zhoutian',
    category: 'immortal',
    name: '周天聚气',
    iconCharKey: 'fusion_lian',
    maxLevel: 40,
    unlockRealmIndex: 3,
    baseCost: 65,
    costStep: 42,
    costCurvePow: 1.22,
    shortDesc: '丹炉聚气 +3% / 级，过关回血 +2 / 级'
  },
  {
    id: 'wudao',
    category: 'immortal',
    name: '悟道天书',
    iconCharKey: 'fusion_xian',
    maxLevel: 50,
    unlockRealmIndex: 2,
    baseCost: 80,
    costStep: 50,
    costCurvePow: 1.25,
    shortDesc: '每局结算获取修为加成 +6% / 级'
  }
];

export interface RealmStage {
  index: number;
  era: '凡尘十境' | '仙界八境';
  badge: string; // 2~4字境界简称
  title: string; // 完整敕封尊号
  reqWave: number; // 渡劫所需最高关卡数
  breakthroughCost: number; // 突破境界所需修为
  talentCap: number; // 当前境界允许的道基最高等级上限
  atkBonusRatio: number; // 境界威压永久全局攻击加成
  hpBonusFlat: number; // 境界永久丹炉生命加成
}

/**
 * 正统 18 大境界完整晋升链：
 * 凡尘十境：炼气→筑基→金丹→元婴→化神→炼虚→合体→大乘→渡劫→飞升
 * 仙界八境：真仙→玄仙→金仙→太乙金仙→大罗金仙→混元大罗金仙→仙帝→道祖
 */
export const REALM_STAGES: RealmStage[] = [
  { index: 0, era: '凡尘十境', badge: '炼气', title: '炼气·外门剑童', reqWave: 0, breakthroughCost: 0, talentCap: 8, atkBonusRatio: 0, hpBonusFlat: 0 },
  { index: 1, era: '凡尘十境', badge: '筑基', title: '筑基·内门执剑', reqWave: 10, breakthroughCost: 120, talentCap: 12, atkBonusRatio: 0.08, hpBonusFlat: 25 },
  { index: 2, era: '凡尘十境', badge: '金丹', title: '金丹·护法真人', reqWave: 25, breakthroughCost: 320, talentCap: 16, atkBonusRatio: 0.18, hpBonusFlat: 60 },
  { index: 3, era: '凡尘十境', badge: '元婴', title: '元婴·镇宗长老', reqWave: 50, breakthroughCost: 750, talentCap: 20, atkBonusRatio: 0.32, hpBonusFlat: 110 },
  { index: 4, era: '凡尘十境', badge: '化神', title: '化神·太上尊者', reqWave: 80, breakthroughCost: 1500, talentCap: 24, atkBonusRatio: 0.48, hpBonusFlat: 170 },
  { index: 5, era: '凡尘十境', badge: '炼虚', title: '炼虚·洞天老祖', reqWave: 120, breakthroughCost: 2800, talentCap: 28, atkBonusRatio: 0.68, hpBonusFlat: 250 },
  { index: 6, era: '凡尘十境', badge: '合体', title: '合体·万法道君', reqWave: 160, breakthroughCost: 4800, talentCap: 32, atkBonusRatio: 0.92, hpBonusFlat: 350 },
  { index: 7, era: '凡尘十境', badge: '大乘', title: '大乘·人间绝顶', reqWave: 210, breakthroughCost: 8000, talentCap: 36, atkBonusRatio: 1.2, hpBonusFlat: 480 },
  { index: 8, era: '凡尘十境', badge: '渡劫', title: '渡劫·九霄应劫', reqWave: 260, breakthroughCost: 13000, talentCap: 40, atkBonusRatio: 1.55, hpBonusFlat: 640 },
  { index: 9, era: '凡尘十境', badge: '飞升', title: '飞升·破界仙人', reqWave: 300, breakthroughCost: 20000, talentCap: 42, atkBonusRatio: 1.95, hpBonusFlat: 850 },

  // 仙界八境
  { index: 10, era: '仙界八境', badge: '真仙', title: '真仙·紫府上仙', reqWave: 360, breakthroughCost: 32000, talentCap: 44, atkBonusRatio: 2.45, hpBonusFlat: 1100 },
  { index: 11, era: '仙界八境', badge: '玄仙', title: '玄仙·北极玄尊', reqWave: 430, breakthroughCost: 50000, talentCap: 46, atkBonusRatio: 3.05, hpBonusFlat: 1400 },
  { index: 12, era: '仙界八境', badge: '金仙', title: '金仙·不朽金身', reqWave: 520, breakthroughCost: 78000, talentCap: 48, atkBonusRatio: 3.8, hpBonusFlat: 1800 },
  { index: 13, era: '仙界八境', badge: '太乙', title: '太乙金仙·东皇圣君', reqWave: 620, breakthroughCost: 120000, talentCap: 50, atkBonusRatio: 4.7, hpBonusFlat: 2300 },
  { index: 14, era: '仙界八境', badge: '大罗', title: '大罗金仙·万劫不磨', reqWave: 750, breakthroughCost: 185000, talentCap: 50, atkBonusRatio: 5.8, hpBonusFlat: 2900 },
  { index: 15, era: '仙界八境', badge: '混元', title: '混元大罗金仙·天道圣人', reqWave: 900, breakthroughCost: 280000, talentCap: 50, atkBonusRatio: 7.2, hpBonusFlat: 3600 },
  { index: 16, era: '仙界八境', badge: '仙帝', title: '仙帝·横压万古', reqWave: 1200, breakthroughCost: 450000, talentCap: 50, atkBonusRatio: 9.0, hpBonusFlat: 4600 },
  { index: 17, era: '仙界八境', badge: '道祖', title: '道祖·鸿蒙造化至尊', reqWave: 1500, breakthroughCost: 750000, talentCap: 50, atkBonusRatio: 12.0, hpBonusFlat: 6000 }
];

export function getRealmStage(realmIndex: number): RealmStage {
  const idx = Math.max(0, Math.min(REALM_STAGES.length - 1, realmIndex));
  return REALM_STAGES[idx];
}

export interface SignDayReward {
  day: number; // 1..7
  title: string;
  cultivation: number;
  bonusBrush: number;
  luckyBuffDesc?: string;
}

/** 七日仙缘轮回签到奖励表 */
export const SEVEN_DAY_REWARDS: SignDayReward[] = [
  { day: 1, title: '初踏仙途', cultivation: 80, bonusBrush: 0 },
  { day: 2, title: '朱砂赐笔', cultivation: 120, bonusBrush: 1, luckyBuffDesc: '下局额外携笔+1' },
  { day: 3, title: '灵泉灌顶', cultivation: 180, bonusBrush: 0 },
  { day: 4, title: '丹房妙悟', cultivation: 240, bonusBrush: 1, luckyBuffDesc: '下局额外携笔+1' },
  { day: 5, title: '剑冢听涛', cultivation: 320, bonusBrush: 0 },
  { day: 6, title: '紫气东来', cultivation: 450, bonusBrush: 1, luckyBuffDesc: '下局额外携笔+1' },
  { day: 7, title: '鸿蒙仙缘礼', cultivation: 720, bonusBrush: 2, luckyBuffDesc: '下局携笔+2 · 气运爆发' }
];
