import { PROGRESSION_CONFIG } from '../config/progressionLimits';
import { ElementType } from '../core/types';

export type SpellId = 'spell_thunder' | 'spell_frost' | 'spell_aegis' | 'spell_domain';

export interface SpellEvolutionStage {
  /** 进化阶位 1..6（预留 7+ 创世纪元无缝扩展） */
  stage: number;
  /** 达到该境界索引自动进化换名与换特效 */
  minRealmIndex: number;
  name: string;
  shortBadge: string;
  color: string;
  accentColor: string;
  /** 基础倍率（法诀一/二为全队总攻百分比，法诀三为丹炉回血比例，法诀四为攻速增幅比例） */
  powerScale: number;
  /** 附加数值（破甲/冻结秒数/护盾比例/全伤增幅） */
  secondaryValue: number;
  /** 高阶额外真伤或增益时长 */
  extraValue: number;
  desc: string;
}

export interface ImmortalSpellConfig {
  id: SpellId;
  slotIndex: number; // 0..3
  element: ElementType;
  unlockRealmIndex: number;
  unlockCostCultivation: number;
  baseCooldownSec: number;
  /** 每日渡劫公平榜是否开放（仅前两诀开放 Lv.1 公平版） */
  dailyFairEnabled: boolean;
  evolutions: SpellEvolutionStage[];
}

/**
 * 四大本命仙法 × 6 阶完整进化全景表（炼气 -> 鸿蒙道祖 1500 关，预留第 7 阶扩展槽）
 */
export const IMMORTAL_SPELLS: ImmortalSpellConfig[] = [
  {
    id: 'spell_thunder',
    slotIndex: 0,
    element: 'thunder',
    unlockRealmIndex: 0, // 炼气境初始免费送 Lv.1
    unlockCostCultivation: 0,
    baseCooldownSec: 20,
    dailyFairEnabled: true,
    evolutions: [
      {
        stage: 1,
        minRealmIndex: 0,
        name: '引雷诀',
        shortBadge: '引雷',
        color: '#3B82F6',
        accentColor: '#93C5FD',
        powerScale: 2.2,
        secondaryValue: 0.1,
        extraValue: 0,
        desc: '降下青色天雷，对全场造成220%总攻雷伤并击碎Boss护体罡气盾'
      },
      {
        stage: 2,
        minRealmIndex: 2, // 金丹
        name: '紫霄神雷',
        shortBadge: '紫霄',
        color: '#7C3AED',
        accentColor: '#C4B5FD',
        powerScale: 3.4,
        secondaryValue: 0.25,
        extraValue: 0,
        desc: '6道紫霄雷弧链跳，造成340%总攻雷伤并融甲25%'
      },
      {
        stage: 3,
        minRealmIndex: 4, // 化神
        name: '太虚劫雷',
        shortBadge: '太虚',
        color: '#6D28D9',
        accentColor: '#DDD6FE',
        powerScale: 4.8,
        secondaryValue: 0.35,
        extraValue: 0.02,
        desc: '9道劫雷必暴轰顶，造成480%总攻并破除Boss罡气盾'
      },
      {
        stage: 4,
        minRealmIndex: 7, // 大乘
        name: '九霄灭魔雷',
        shortBadge: '九霄',
        color: '#D97706',
        accentColor: '#FDE68A',
        powerScale: 6.5,
        secondaryValue: 0.45,
        extraValue: 0.04,
        desc: '满屏金雷轰击650%总攻，附带4%Boss当前血真伤与1.2s麻痹'
      },
      {
        stage: 5,
        minRealmIndex: 10, // 真仙
        name: '紫微天罚雷',
        shortBadge: '天罚',
        color: '#B91C1C',
        accentColor: '#FCA5A5',
        powerScale: 8.6,
        secondaryValue: 0.55,
        extraValue: 0.06,
        desc: '五色天罚降世，860%总攻+无视半甲+6%Boss当前血真伤'
      },
      {
        stage: 6,
        minRealmIndex: 14, // 大罗~道祖
        name: '鸿蒙灭世雷',
        shortBadge: '灭世',
        color: '#991B1B',
        accentColor: '#F59E0B',
        powerScale: 11.5,
        secondaryValue: 0.7,
        extraValue: 0.08,
        desc: '混沌紫金雷柱贯屏，1150%总攻+瞬碎罡气盾+8%Boss当前血真伤'
      }
    ]
  },
  {
    id: 'spell_frost',
    slotIndex: 1,
    element: 'ice',
    unlockRealmIndex: 1, // 筑基境解锁
    unlockCostCultivation: 180,
    baseCooldownSec: 22,
    dailyFairEnabled: true,
    evolutions: [
      {
        stage: 1,
        minRealmIndex: 0,
        name: '寒冰咒',
        shortBadge: '寒冰',
        color: '#2563EB',
        accentColor: '#93C5FD',
        powerScale: 1.0,
        secondaryValue: 0.9,
        extraValue: 3.0,
        desc: '全场减速40%持续3秒并冰冻0.9秒，可打断Boss蓄力读条'
      },
      {
        stage: 2,
        minRealmIndex: 2, // 金丹
        name: '玄冰封界',
        shortBadge: '封界',
        color: '#1D4ED8',
        accentColor: '#BFDBFE',
        powerScale: 1.6,
        secondaryValue: 1.5,
        extraValue: 4.0,
        desc: '全屏强冻1.5秒+压制Boss回血，造成160%总攻冰伤'
      },
      {
        stage: 3,
        minRealmIndex: 4, // 化神
        name: '太阴冻天',
        shortBadge: '太阴',
        color: '#0369A1',
        accentColor: '#BAE6FD',
        powerScale: 2.4,
        secondaryValue: 1.8,
        extraValue: 4.5,
        desc: '水墨雪莲强冻1.8秒+全场减速易伤，造成240%总攻冰伤'
      },
      {
        stage: 4,
        minRealmIndex: 7, // 大乘
        name: '北冥冰狱',
        shortBadge: '北冥',
        color: '#1E3A8A',
        accentColor: '#60A5FA',
        powerScale: 3.4,
        secondaryValue: 2.0,
        extraValue: 5.0,
        desc: '冰锥坠落强冻2.0秒+碎冰340%总攻伤，瞬断天魔绝技'
      },
      {
        stage: 5,
        minRealmIndex: 10, // 真仙
        name: '定海时锁',
        shortBadge: '时锁',
        color: '#0F766E',
        accentColor: '#5EEAD4',
        powerScale: 4.6,
        secondaryValue: 2.1,
        extraValue: 5.5,
        desc: '时空定格2.1秒+清空敌方闪避，造成460%必中冰伤'
      },
      {
        stage: 6,
        minRealmIndex: 14, // 大罗~道祖
        name: '鸿蒙时空止',
        shortBadge: '时止',
        color: '#312E81',
        accentColor: '#FDE68A',
        powerScale: 6.2,
        secondaryValue: 2.3,
        extraValue: 6.0,
        desc: '全屏时停2.3秒+清空护甲闪避+620%必中时空寒劫'
      }
    ]
  },
  {
    id: 'spell_aegis',
    slotIndex: 2,
    element: 'support',
    unlockRealmIndex: 2, // 金丹境解锁
    unlockCostCultivation: 450,
    baseCooldownSec: 26,
    dailyFairEnabled: false,
    evolutions: [
      {
        stage: 1,
        minRealmIndex: 0,
        name: '青木回春',
        shortBadge: '回春',
        color: '#15803D',
        accentColor: '#86EFAC',
        powerScale: 0.15,
        secondaryValue: 0.12,
        extraValue: 0,
        desc: '护宗丹炉回复15%最大生命并加持12%护盾'
      },
      {
        stage: 2,
        minRealmIndex: 4, // 化神
        name: '金钟护体',
        shortBadge: '金钟',
        color: '#B45309',
        accentColor: '#FDE68A',
        powerScale: 0.2,
        secondaryValue: 0.22,
        extraValue: 0.18,
        desc: '回血20%+护盾22%+金钟震退近身妖兽'
      },
      {
        stage: 3,
        minRealmIndex: 7, // 大乘
        name: '九转金莲',
        shortBadge: '金莲',
        color: '#D97706',
        accentColor: '#FEF08A',
        powerScale: 0.24,
        secondaryValue: 0.32,
        extraValue: 0.24,
        desc: '回血24%+护盾32%+震退妖潮并清除阵格封锁'
      },
      {
        stage: 4,
        minRealmIndex: 10, // 真仙
        name: '紫府圣光',
        shortBadge: '圣光',
        color: '#7C3AED',
        accentColor: '#DDD6FE',
        powerScale: 0.28,
        secondaryValue: 0.4,
        extraValue: 0.28,
        desc: '回血28%+护盾40%+全屏震退并净化一切减益'
      },
      {
        stage: 5,
        minRealmIndex: 12, // 金仙
        name: '不朽金身',
        shortBadge: '金身',
        color: '#B91C1C',
        accentColor: '#FDE68A',
        powerScale: 0.32,
        secondaryValue: 0.48,
        extraValue: 3.0,
        desc: '回血32%+护盾48%+强力反震全场300%总攻真伤'
      },
      {
        stage: 6,
        minRealmIndex: 14, // 大罗~道祖
        name: '鸿蒙不灭体',
        shortBadge: '不灭',
        color: '#991B1B',
        accentColor: '#F59E0B',
        powerScale: 0.38,
        secondaryValue: 0.6,
        extraValue: 5.0,
        desc: '回血38%+护盾60%+鸿蒙反震500%总攻并清除全部封格'
      }
    ]
  },
  {
    id: 'spell_domain',
    slotIndex: 3,
    element: 'metal',
    unlockRealmIndex: 3, // 元婴境解锁
    unlockCostCultivation: 900,
    baseCooldownSec: 28,
    dailyFairEnabled: false,
    evolutions: [
      {
        stage: 1,
        minRealmIndex: 0,
        name: '聚灵剑诀',
        shortBadge: '聚灵',
        color: '#9A6B16',
        accentColor: '#FDE68A',
        powerScale: 0.25,
        secondaryValue: 0.15,
        extraValue: 6.0,
        desc: '6秒内全盘攻速+25%、全伤+15%'
      },
      {
        stage: 2,
        minRealmIndex: 4, // 化神
        name: '万剑朝宗',
        shortBadge: '万剑',
        color: '#B45309',
        accentColor: '#FCD34D',
        powerScale: 0.38,
        secondaryValue: 0.25,
        extraValue: 7.0,
        desc: '7秒内全盘攻速+38%、全伤+25%'
      },
      {
        stage: 3,
        minRealmIndex: 7, // 大乘
        name: '剑域天开',
        shortBadge: '剑域',
        color: '#047857',
        accentColor: '#6EE7B7',
        powerScale: 0.5,
        secondaryValue: 0.35,
        extraValue: 8.0,
        desc: '8秒内攻速+50%、全伤+35%且攻击无视闪避'
      },
      {
        stage: 4,
        minRealmIndex: 10, // 真仙
        name: '诛仙剑阵',
        shortBadge: '诛仙',
        color: '#7C3AED',
        accentColor: '#C4B5FD',
        powerScale: 0.6,
        secondaryValue: 0.5,
        extraValue: 8.5,
        desc: '8.5秒内攻速+60%、全伤+50%且攻击必中'
      },
      {
        stage: 5,
        minRealmIndex: 12, // 金仙
        name: '太乙道域',
        shortBadge: '太乙',
        color: '#B91C1C',
        accentColor: '#FCA5A5',
        powerScale: 0.7,
        secondaryValue: 0.65,
        extraValue: 9.0,
        desc: '9秒内攻速+70%、全伤+65%且缩短成语冷却'
      },
      {
        stage: 6,
        minRealmIndex: 14, // 大罗~道祖
        name: '鸿蒙道祖域',
        shortBadge: '道域',
        color: '#7F1D1D',
        accentColor: '#F59E0B',
        powerScale: 0.8,
        secondaryValue: 0.85,
        extraValue: 10.0,
        desc: '10秒内攻速+80%、全伤+85%、无视闪避并赐灵石雨'
      }
    ]
  }
];

export const IMMORTAL_SPELLS_MAP: Record<SpellId, ImmortalSpellConfig> = {
  spell_thunder: IMMORTAL_SPELLS[0],
  spell_frost: IMMORTAL_SPELLS[1],
  spell_aegis: IMMORTAL_SPELLS[2],
  spell_domain: IMMORTAL_SPELLS[3]
};

/** 按当前境界自动解析仙法的当前进化形态（换名 + 换特效 + 新词条） */
export function resolveSpellEvolution(spellId: SpellId, realmIndex: number): SpellEvolutionStage {
  const cfg = IMMORTAL_SPELLS_MAP[spellId];
  let best = cfg.evolutions[0];
  for (const evo of cfg.evolutions) {
    if (realmIndex >= evo.minRealmIndex) {
      best = evo;
    }
  }
  return best;
}

/** 计算本命仙法在指定研习等级下的冷却时间（硬下限 12 秒） */
export function getSpellCooldownSec(spellId: SpellId, spellLevel: number): number {
  const cfg = IMMORTAL_SPELLS_MAP[spellId];
  const lv = Math.max(1, Math.min(PROGRESSION_CONFIG.maxSpellLevel, spellLevel));
  return Math.max(
    PROGRESSION_CONFIG.spellMinCooldownSec,
    Number((cfg.baseCooldownSec - (lv - 1) * 0.35).toFixed(1))
  );
}

/** 计算本命仙法研习下一重所需修为（承接中后期健康修为回收） */
export function getSpellUpgradeCost(spellId: SpellId, currentLevel: number): number {
  const cfg = IMMORTAL_SPELLS_MAP[spellId];
  if (currentLevel <= 0) return cfg.unlockCostCultivation;
  const base = Math.max(120, cfg.unlockCostCultivation || 150);
  return Math.round(base * Math.pow(1.42, currentLevel));
}

/** 仙法等级倍率加成：每重 +8% */
export function getSpellLevelMult(spellLevel: number): number {
  return 1 + Math.max(0, spellLevel - 1) * 0.08;
}
