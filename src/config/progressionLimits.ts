/**
 * 统一养成与关卡扩展配置中心（v4.2）
 * 集中管理 1~1500 关上限、三纪元平滑难度曲线、主动仙法与法宝红队保险栓，
 * 未来扩展至 3000 关 / 鸿蒙圣品 Lv.12 / 创世境时仅需修改此配置文件，零侵入战斗引擎！
 */

export interface EraCurveSegment {
  id: string;
  name: string;
  startWave: number;
  endWave: number;
  /** 每关复利增长因子 */
  growthRate: number;
  /** v4.2 蓝队配合四大仙法与境界威压的温和难度系数 */
  v42DifficultyMult: number;
}

export const PROGRESSION_CONFIG = {
  /** 当前开放最高关卡（预留扩展至 3000+） */
  maxStage: 1500,
  /** 当前最高字块品阶（Lv.1 凡品 ~ Lv.9 鸿蒙） */
  maxTileTier: 9,
  /** 本命主动仙法最大槽位数 */
  maxSpellSlots: 4,
  /** 本命仙法最高研习重数 */
  maxSpellLevel: 20,
  /** 主动仙法公共施法间隔（秒），防 1 帧四键齐按秒屏 */
  spellGlobalCooldownSec: 1.2,
  /** 主动仙法最短冷却硬下限（秒） */
  spellMinCooldownSec: 12,
  /** 单字块实战攻速倍率硬封顶（红队防乘区膨胀保险栓） */
  maxAttackSpeedMult: 3.8,
  /** 局内最多生效的地脉阵眼格数量 */
  maxSpiritVeinsPerRun: 3,
  /** 单局主动法宝使用次数上限（防止后期无限砸雷符/神石逃课） */
  maxThunderTalismanPerRun: 3,
  maxAscendStonePerRun: 2,
  /** 每日万宝仙阁单种法宝限购次数（老商品永不涨价） */
  maxDailyShopPurchasePerItem: 6
} as const;

/** 三纪元关卡数值段配置（末尾预留第四纪元创世段，未来扩展只需追加即可） */
export const ERA_CURVE_SEGMENTS: EraCurveSegment[] = [
  {
    id: 'mortal_early',
    name: '凡尘初阶',
    startWave: 1,
    endWave: 50,
    growthRate: 1.0,
    v42DifficultyMult: 1.0
  },
  {
    id: 'mortal_late',
    name: '凡尘飞升',
    startWave: 51,
    endWave: 100,
    growthRate: 1.0,
    v42DifficultyMult: 1.12
  },
  {
    id: 'ascension',
    name: '大乘破界',
    startWave: 101,
    endWave: 300,
    growthRate: 1.012,
    v42DifficultyMult: 1.18
  },
  {
    id: 'immortal',
    name: '仙界真魔',
    startWave: 301,
    endWave: 750,
    growthRate: 1.0065,
    v42DifficultyMult: 1.26
  },
  {
    id: 'hongmeng',
    name: '洪荒道祖',
    startWave: 751,
    endWave: 1500,
    growthRate: 1.0038,
    v42DifficultyMult: 1.34
  }
];

/**
 * 1v1 万仙论道四档匹配难度配置
 * - 低修为选简单照样稳赢刷修为；
 * - 冲阶高榜分层锁定难度，防止用简单模式白嫖 1500 阶天骄榜！
 */
export type PvpDifficultyId = 'easy' | 'normal' | 'hard' | 'master';

export interface PvpDifficultyConfig {
  id: PvpDifficultyId;
  name: string;
  subLabel: string;
  unlockRealmIndex: number;
  enemyStatMult: number;
  cultivationMult: number;
  /** 允许推进的最高阶数上限（超过此阶需选更高难度才能冲阶，但仍可获胜拿修为） */
  maxRankAdvanceStage: number;
  aiSpellEnabled: boolean;
  tagColor: string;
}

export const PVP_DIFFICULTIES: PvpDifficultyConfig[] = [
  {
    id: 'easy',
    name: '简单',
    subLabel: '演武切磋',
    unlockRealmIndex: 0,
    enemyStatMult: 0.72,
    cultivationMult: 1.0,
    maxRankAdvanceStage: 100,
    aiSpellEnabled: false,
    tagColor: '#2F9E77'
  },
  {
    id: 'normal',
    name: '普通',
    subLabel: '宗门论道',
    unlockRealmIndex: 0,
    enemyStatMult: 1.0,
    cultivationMult: 1.5,
    maxRankAdvanceStage: 300,
    aiSpellEnabled: true,
    tagColor: '#2F6FD0'
  },
  {
    id: 'hard',
    name: '困难',
    subLabel: '生死血战',
    unlockRealmIndex: 1, // 筑基解锁
    enemyStatMult: 1.38,
    cultivationMult: 2.3,
    maxRankAdvanceStage: 750,
    aiSpellEnabled: true,
    tagColor: '#D97706'
  },
  {
    id: 'master',
    name: '宗师',
    subLabel: '天骄争锋',
    unlockRealmIndex: 2, // 金丹解锁
    enemyStatMult: 1.85,
    cultivationMult: 3.4,
    maxRankAdvanceStage: 1500,
    aiSpellEnabled: true,
    tagColor: '#C83E37'
  }
];

export function getPvpDifficultyConfig(id: PvpDifficultyId): PvpDifficultyConfig {
  return PVP_DIFFICULTIES.find((d) => d.id === id) ?? PVP_DIFFICULTIES[1];
}

/** 根据当前关卡计算推荐境界索引（用于局内“境界威压”计算） */
export function getRecommendedRealmIndexForWave(wave: number): number {
  if (wave < 10) return 0;
  if (wave < 25) return 1;
  if (wave < 50) return 2;
  if (wave < 80) return 3;
  if (wave < 120) return 4;
  if (wave < 160) return 5;
  if (wave < 210) return 6;
  if (wave < 260) return 7;
  if (wave < 300) return 8;
  if (wave < 360) return 9;
  if (wave < 430) return 10;
  if (wave < 520) return 11;
  if (wave < 620) return 12;
  if (wave < 750) return 13;
  if (wave < 900) return 14;
  if (wave < 1200) return 15;
  if (wave < 1500) return 16;
  return 17;
}
