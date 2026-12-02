import { ElementType } from '../core/types';

export interface ElementMeta {
  id: ElementType;
  name: string;
  short: string;
  color: string;
  bg: string;
  counters?: ElementType;
  weakTo?: ElementType;
}

/**
 * 五灵循环相克表：
 * 【金】克【风】 -> 【风】克【雷】 -> 【雷】克【冰】 -> 【冰】克【火】 -> 【火】克【金】
 * 克制时伤害 +50% (1.5x)，被克制时伤害 -25% (0.75x)！
 */
export const ELEMENT_META: Record<ElementType, ElementMeta> = {
  metal: {
    id: 'metal',
    name: '金剑系',
    short: '金',
    color: '#9A6B16',
    bg: '#FDF3D7',
    counters: 'wind',
    weakTo: 'fire'
  },
  wind: {
    id: 'wind',
    name: '青风系',
    short: '风',
    color: '#1E825E',
    bg: '#E1F6ED',
    counters: 'thunder',
    weakTo: 'metal'
  },
  thunder: {
    id: 'thunder',
    name: '天雷系',
    short: '雷',
    color: '#6D28D9',
    bg: '#EFE7FE',
    counters: 'ice',
    weakTo: 'wind'
  },
  ice: {
    id: 'ice',
    name: '玄冰系',
    short: '冰',
    color: '#1D58B8',
    bg: '#E3EEFD',
    counters: 'fire',
    weakTo: 'thunder'
  },
  fire: {
    id: 'fire',
    name: '赤炎系',
    short: '火',
    color: '#B92B24',
    bg: '#FDE8E6',
    counters: 'metal',
    weakTo: 'ice'
  },
  support: {
    id: 'support',
    name: '玄阵辅',
    short: '辅',
    color: '#6B5B45',
    bg: '#EFE8DC'
  }
};

export function getElementCounterResult(
  atkElem: ElementType,
  defElem: ElementType
): { mult: number; relation: 'counter' | 'resisted' | 'normal' } {
  if (atkElem === 'support' || defElem === 'support') {
    return { mult: 1.0, relation: 'normal' };
  }
  const meta = ELEMENT_META[atkElem];
  if (meta.counters === defElem) {
    return { mult: 1.5, relation: 'counter' };
  }
  if (meta.weakTo === defElem) {
    return { mult: 0.75, relation: 'resisted' };
  }
  return { mult: 1.0, relation: 'normal' };
}

/** 根据敌方属性返回我方克制它的推荐属性文案 */
export function getWeaknessHint(enemyElem: ElementType): string {
  const meta = ELEMENT_META[enemyElem];
  if (!meta.weakTo) return '无属性';
  const counterMeta = ELEMENT_META[meta.weakTo];
  return `弱【${counterMeta.short}】+50%`;
}

export interface ElementResonanceActive {
  element: ElementType;
  tier: 3 | 5;
  count: number;
  label: string;
  color: string;
}

export interface ElementResonanceBonus {
  critRateBonus: number;
  armorPenBonus: number;
  burnDmgMult: number;
  thunderProcChance: number;
  slowedDmgBonus: number;
  atkSpeedBonus: number;
  actives: ElementResonanceActive[];
}

/**
 * 五行 3/5 同源共鸣（源自经典自走棋/背包塔防前期羁绊）：
 * 与地脉阵眼、阵字光环走同一加法池，让第 3~8 关未凑齐四字成语前也能秒出流派爽感！
 */
export function computeElementResonances(elementsOnBoard: ElementType[]): ElementResonanceBonus {
  const counts: Record<ElementType, number> = {
    metal: 0,
    fire: 0,
    thunder: 0,
    ice: 0,
    wind: 0,
    support: 0
  };
  for (const el of elementsOnBoard) {
    counts[el] = (counts[el] ?? 0) + 1;
  }

  const res: ElementResonanceBonus = {
    critRateBonus: 0,
    armorPenBonus: 0,
    burnDmgMult: 1,
    thunderProcChance: 0,
    slowedDmgBonus: 0,
    atkSpeedBonus: 0,
    actives: []
  };

  if (counts.metal >= 3) {
    const t: 3 | 5 = counts.metal >= 5 ? 5 : 3;
    res.critRateBonus += t === 5 ? 0.2 : 0.1;
    res.armorPenBonus += t === 5 ? 0.15 : 0.08;
    res.actives.push({ element: 'metal', tier: t, count: counts.metal, label: `${t}金锐剑`, color: ELEMENT_META.metal.color });
  }
  if (counts.fire >= 3) {
    const t: 3 | 5 = counts.fire >= 5 ? 5 : 3;
    res.burnDmgMult += t === 5 ? 0.75 : 0.35;
    res.actives.push({ element: 'fire', tier: t, count: counts.fire, label: `${t}火焚天`, color: ELEMENT_META.fire.color });
  }
  if (counts.thunder >= 3) {
    const t: 3 | 5 = counts.thunder >= 5 ? 5 : 3;
    res.thunderProcChance = t === 5 ? 0.28 : 0.15;
    res.actives.push({ element: 'thunder', tier: t, count: counts.thunder, label: `${t}雷引劫`, color: ELEMENT_META.thunder.color });
  }
  if (counts.ice >= 3) {
    const t: 3 | 5 = counts.ice >= 5 ? 5 : 3;
    res.slowedDmgBonus += t === 5 ? 0.3 : 0.15;
    res.actives.push({ element: 'ice', tier: t, count: counts.ice, label: `${t}冰霜域`, color: ELEMENT_META.ice.color });
  }
  if (counts.wind >= 3) {
    const t: 3 | 5 = counts.wind >= 5 ? 5 : 3;
    res.atkSpeedBonus += t === 5 ? 0.25 : 0.12;
    res.actives.push({ element: 'wind', tier: t, count: counts.wind, label: `${t}风疾影`, color: ELEMENT_META.wind.color });
  }
  return res;
}
