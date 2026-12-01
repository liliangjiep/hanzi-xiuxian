export type ShopItemId =
  | 'item_brush'
  | 'item_thunder_talisman'
  | 'item_dao_seed'
  | 'item_furnace_pill';

export interface ShopItemConfig {
  id: ShopItemId;
  name: string;
  badge: string;
  costCultivation: number;
  maxStack: number;
  usageTag: string;
  desc: string;
}

/**
 * 【万宝仙阁】全模式通用修为商城配置
 * 坚持单一货币原则：所有模式统一产出【修为】，修为既可升永久道基/渡劫，也可在万宝仙阁采买破关法宝！
 */
export const SHOP_ITEMS: ShopItemConfig[] = [
  {
    id: 'item_brush',
    name: '朱砂改命灵笔',
    badge: '改字/翻倍',
    costCultivation: 90,
    maxStack: 20,
    usageTag: '三模式通用 · 主动点化',
    desc: '守炉/斗法中定向三选一改字；太荒灵数阵中可直接将任意灵数仙将×2翻倍升阶！'
  },
  {
    id: 'item_thunder_talisman',
    name: '紫霄神雷符',
    badge: '全屏救场',
    costCultivation: 130,
    maxStack: 15,
    usageTag: '三模式通用 · 绝境清屏',
    desc: '局内点击释放九天神雷：对全场敌军/妖兽造成巨额必中雷伤并强制麻痹眩晕 3 秒！'
  },
  {
    id: 'item_dao_seed',
    name: '先天大道金种',
    badge: '开局神字',
    costCultivation: 160,
    maxStack: 10,
    usageTag: '下局自动生效 · 赢在起点',
    desc: '下局开战自动消耗1枚：守炉/斗法开局直赠 Lv.3【道】字；太荒塔防开局直赠【16阶】仙将！'
  },
  {
    id: 'item_furnace_pill',
    name: '九转金钟护炉丹',
    badge: '巨量护盾',
    costCultivation: 110,
    maxStack: 10,
    usageTag: '下局自动生效 · 稳如泰山',
    desc: '下局开战自动消耗1枚：开局护宗丹炉额外加持 60% 最大生命的金钟护盾（太荒容量上限+15）！'
  }
];
