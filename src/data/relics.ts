import { RelicConfig } from '../core/types';

/** 局内每 5 波【仙缘三选一】心法池（覆盖雷剑、火海、产矿农民流、熔炉流、丹炉流） */
export const RELIC_POOL: RelicConfig[] = [
  {
    id: 'relic_upgrade_lowest',
    name: '拔苗点化',
    desc: '立即使棋盘上随机 2 枚最低阶字块免费升 1 阶，并获赠 1 支【朱砂灵笔】！',
    rarity: '仙',
    instantEffect: true
  },
  {
    id: 'relic_thunder_chain',
    name: '九天引雷诀',
    desc: '【雷】【诛】【劫】连锁弹射次数 +2，且天雷暴击率提升 15%。',
    rarity: '玄'
  },
  {
    id: 'relic_sword_haste',
    name: '青莲剑歌',
    desc: '【剑】【御】【诛】攻击速度提升 30%，暴击伤害额外 +0.4×。',
    rarity: '玄'
  },
  {
    id: 'relic_fire_blast',
    name: '离火燎原',
    desc: '【火】【焚】【炼】爆炸范围扩大 35%，灼烧伤害翻倍。',
    rarity: '灵'
  },
  {
    id: 'relic_melt_master',
    name: '紫金丹火',
    desc: '【炼丹熔炉】融字返还比例提升至 100%，且每融 4 次即可获得万能【道】字。',
    rarity: '仙'
  },
  {
    id: 'relic_ju_wealth',
    name: '日进斗金',
    desc: '【聚】【仙】自动产灵石速度加快 35%，且立即获得 120 灵石！',
    rarity: '玄',
    instantEffect: true
  },
  {
    id: 'relic_idiom_amp',
    name: '言出法随',
    desc: '每次触发【四字神通】大招后，全队字块永久提升 8% 伤害（本局可叠 8 层）。',
    rarity: '仙'
  },
  {
    id: 'relic_furnace_nova',
    name: '真火护宗',
    desc: '护宗丹炉灵气获取速度 +40%，释放“丹气震天”额外造成全屏高额真伤。',
    rarity: '灵'
  },
  {
    id: 'relic_ice_shatter',
    name: '玄冥碎玉',
    desc: '处于减速或冻结状态的妖兽，受到所有伤害额外增加 28%。',
    rarity: '灵'
  },
  {
    id: 'relic_zhen_master',
    name: '奇门遁甲',
    desc: '【阵】【仙】提供的光环攻速与伤害加成效果额外提升 50%。',
    rarity: '玄'
  }
];
