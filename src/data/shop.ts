export type ShopItemId =
  | 'item_brush'
  | 'item_thunder_talisman'
  | 'item_dao_seed'
  | 'item_furnace_pill'
  | 'item_unlock_grid'
  | 'item_ascend_stone'
  | 'item_extra_aegis';

export interface ShopItemConfig {
  id: ShopItemId;
  name: string;
  badge: string;
  unlockRealmIndex: number;
  costCultivation: number;
  maxStack: number;
  usageTag: string;
  desc: string;
}

/**
 * 【万宝仙阁 · 护道法宝丹符】（全面对齐 1 ~ 1500 关道祖数值体系，无过期30关固定值）
 */
export const SHOP_ITEMS: ShopItemConfig[] = [
  {
    id: 'item_brush',
    name: '朱砂改命灵笔',
    badge: '定向改字',
    unlockRealmIndex: 0,
    costCultivation: 90,
    maxStack: 20,
    usageTag: '三模式通用 · 智能点化',
    desc: '在镇妖、九曲塔防与个人论道中定向三选一改写字块，精准凑齐绝世融合与四字神通！'
  },
  {
    id: 'item_thunder_talisman',
    name: '紫霄神雷符',
    badge: '百分比雷罚',
    unlockRealmIndex: 0,
    costCultivation: 140,
    maxStack: 20,
    usageTag: '三模式主动 · 破狂暴神器',
    desc: '直接轰去全场小妖 35% 最大生命（Boss 15%）+ 500%全队总攻并麻痹 3 秒，1500关依然强劲！'
  },
  {
    id: 'item_dao_seed',
    name: '先天大道金种',
    badge: '开局麒麟',
    unlockRealmIndex: 0,
    costCultivation: 160,
    maxStack: 10,
    usageTag: '下局自动生效 · 赢在起点',
    desc: '下局开战自动消耗1枚：在镇妖/九曲塔防/个人论道开局直接赐下高阶万能【道】麒麟！'
  },
  {
    id: 'item_furnace_pill',
    name: '九转金钟护炉丹',
    badge: '60%巨盾',
    unlockRealmIndex: 0,
    costCultivation: 120,
    maxStack: 10,
    usageTag: '下局自动生效 · 稳守山门',
    desc: '下局开战自动消耗1枚：开局为护宗丹炉/山门直接加持 60% 最大生命的浑厚金钟护盾！'
  },
  {
    id: 'item_unlock_grid',
    name: '九天开阵玉圭',
    badge: '满格开局',
    unlockRealmIndex: 2, // 金丹境解锁
    costCultivation: 320,
    maxStack: 10,
    usageTag: '金丹境至宝 · 下局满阵',
    desc: '下局开战直接免费解封全部外围锁定阵格（25格八卦盘 / 18座九曲阵台开局全开）！'
  },
  {
    id: 'item_ascend_stone',
    name: '鸿蒙升阶神石',
    badge: '直冲Lv.9',
    unlockRealmIndex: 4, // 化神境解锁
    costCultivation: 680,
    maxStack: 15,
    usageTag: '化神境至宝 · 局内破境',
    desc: '战斗内点击神雷符旁按钮或自动加持：令场上最高阶字块直接无条件突破 +1 阶（可冲Lv.9鸿蒙）！'
  },
  {
    id: 'item_extra_aegis',
    name: '太上替劫金莲',
    badge: '额外免死',
    unlockRealmIndex: 10, // 真仙境解锁
    costCultivation: 1800,
    maxStack: 8,
    usageTag: '真仙境圣物 · 双重金身',
    desc: '下局自动护体：使丹炉/山门额外多 1 次【满血替劫金身】免死震退机会，硬撼百关魔祖！'
  }
];
