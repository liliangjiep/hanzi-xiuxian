import { RelicConfig } from '../core/types';

/** 局内每 5 波【仙缘三选一】18 套心法池（覆盖基础五灵、秘传神字、丹火淬阵与 1500 关无限叠层） */
export const RELIC_POOL: RelicConfig[] = [
  {
    id: 'relic_upgrade_lowest',
    name: '拔苗点化',
    desc: '立即使棋盘上随机 2 枚低阶字块免费升 1 阶，并获赠 1 支【朱砂灵笔】！',
    rarity: '仙',
    instantEffect: true,
    stackable: true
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
    desc: '【剑】【御】【诛】【斩】【戮】攻击速度提升 30%，暴击伤害额外 +0.4×。',
    rarity: '玄'
  },
  {
    id: 'relic_fire_blast',
    name: '离火燎原',
    desc: '【火】【焚】【炼】【龙】爆炸范围扩大 35%，灼烧真伤翻倍。',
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
    desc: '【聚】【仙】产灵加速 35%，且立即获得（160 + 当前波次×15）灵石！',
    rarity: '玄',
    instantEffect: true,
    stackable: true
  },
  {
    id: 'relic_idiom_amp',
    name: '言出法随',
    desc: '每次触发【四字神通】大招后，全队字块永久提升 8% 伤害（上限提升至 25 层）。',
    rarity: '仙'
  },
  {
    id: 'relic_furnace_nova',
    name: '真火护宗',
    desc: '护宗丹炉灵气获取速度 +40%，释放“丹气震天”额外造成全屏 500% 总攻真伤。',
    rarity: '灵'
  },
  {
    id: 'relic_ice_shatter',
    name: '玄冥碎玉',
    desc: '处于减速、冻结或中毒状态的妖兽，受到所有伤害额外增加 30%。',
    rarity: '灵'
  },
  {
    id: 'relic_zhen_master',
    name: '奇门遁甲',
    desc: '【阵】【仙】【圣】提供的九宫光环攻速与伤害加成效果额外提升 50%。',
    rarity: '玄'
  },
  {
    id: 'relic_poison_plague',
    name: '万毒蚀骨经',
    desc: '【毒】【魂】蚀骨百分比上限翻倍，中毒或噬魂妖魔阵亡时向周围传染毒雾！',
    rarity: '仙'
  },
  {
    id: 'relic_execute_edge',
    name: '断头斩仙诀',
    desc: '【斩】【戮】【帝】斩杀血线抬升至 38% 生命，对大 Boss 额外增伤 +35%！',
    rarity: '仙'
  },
  {
    id: 'relic_star_cosmos',
    name: '周天星斗图',
    desc: '【星】【宙】星陨数量 +2，且全盘所有字块穿甲率永久提升 20%。',
    rarity: '仙'
  },
  {
    id: 'relic_dragon_sovereign',
    name: '真龙圣域',
    desc: '【龙】【帝】【圣】最终伤害 +40%，且每波开局为丹炉披挂 25% 最大生命金盾。',
    rarity: '仙'
  },
  {
    id: 'relic_temper_surge',
    name: '洪炉淬道诀',
    desc: '立即免费提升 2 级【灵石淬阵】，且每级淬阵提供的全队伤害额外 +4%！',
    rarity: '仙',
    instantEffect: true,
    stackable: true
  },
  {
    id: 'relic_eternal_might',
    name: '万古战意',
    desc: '全盘所有字块最终伤害永久叠乘 +22%，护宗丹炉回复 35% 最大生命（可无限叠层）！',
    rarity: '玄',
    instantEffect: true,
    stackable: true
  },
  {
    id: 'relic_brush_fortune',
    name: '天机神笔',
    desc: '立即获赠 2 支【朱砂灵笔】，且棋盘随机 1 枚最高阶字块（<Lv.9）直升 1 阶！',
    rarity: '仙',
    instantEffect: true,
    stackable: true
  },
  {
    id: 'relic_five_elem_harmony',
    name: '混元五行诀',
    desc: '五灵克制增伤额外 +35%，且无视妖魔被克制时的护甲减免。',
    rarity: '玄',
    stackable: true
  }
];
