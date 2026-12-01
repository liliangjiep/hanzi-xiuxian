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
