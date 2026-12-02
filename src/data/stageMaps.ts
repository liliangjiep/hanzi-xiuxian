import { ElementType } from '../core/types';

/**
 * v5.0 全模式 1 ~ 1500 关【十关一变阵 · 三十关一换大地图】与【阿斗式多方位动态护炉】配置中心
 */

export type WeatherParticleKind =
  | 'leaf'
  | 'wind'
  | 'ember'
  | 'snow'
  | 'sword_spark'
  | 'spore'
  | 'lightning'
  | 'star';

export interface StageBiomeConfig {
  id: string;
  chapterIndex: number; // 第几重三十关秘境 (1..50)
  name: string;
  eraLabel: string;
  skyTint: string;
  groundTint: string;
  roadOuterColor: string;
  roadInnerColor: string;
  accentColor: string;
  particleKind: WeatherParticleKind;
  particleColor: string;
  lawTitle: string;
  lawDesc: string;
  favoredElement?: ElementType;
  elemDmgBonus: number;
  enemySpeedMult: number;
  enemyDodgeMult: number;
}

interface BaseBiomeTemplate {
  id: string;
  baseName: string;
  skyTint: string;
  groundTint: string;
  roadOuterColor: string;
  roadInnerColor: string;
  accentColor: string;
  particleKind: WeatherParticleKind;
  particleColor: string;
  lawTitle: string;
  lawDesc: string;
  favoredElement?: ElementType;
  elemDmgBonus: number;
  enemySpeedMult: number;
  enemyDodgeMult: number;
}

const BIOME_TEMPLATES: ReadonlyArray<BaseBiomeTemplate> = [
  {
    id: 'bamboo',
    baseName: '青云竹海',
    skyTint: 'rgba(218, 238, 224, 0.20)',
    groundTint: 'rgba(236, 232, 217, 0.82)',
    roadOuterColor: '#B8AB92',
    roadInnerColor: '#EDE4D3',
    accentColor: '#2F9E77',
    particleKind: 'leaf',
    particleColor: 'rgba(47, 158, 119, 0.55)',
    lawTitle: '清风竹韵',
    lawDesc: '灵气充沛，战场刷新【赤阳丹火桶】与【天罡拒马桩】助阵',
    favoredElement: 'wind',
    elemDmgBonus: 0.08,
    enemySpeedMult: 1.0,
    enemyDodgeMult: 1.0
  },
  {
    id: 'gale_canyon',
    baseName: '黑风断魂涧',
    skyTint: 'rgba(198, 214, 218, 0.26)',
    groundTint: 'rgba(222, 218, 208, 0.84)',
    roadOuterColor: '#9A8F80',
    roadInnerColor: '#E3DACB',
    accentColor: '#0F766E',
    particleKind: 'wind',
    particleColor: 'rgba(15, 118, 110, 0.42)',
    lawTitle: '顺风险峡',
    lawDesc: '峡谷劲风使妖潮移速+10%，【金/剑】破风增伤+15%',
    favoredElement: 'metal',
    elemDmgBonus: 0.15,
    enemySpeedMult: 1.1,
    enemyDodgeMult: 1.05
  },
  {
    id: 'lava_cavern',
    baseName: '赤炎焚天窟',
    skyTint: 'rgba(225, 145, 122, 0.24)',
    groundTint: 'rgba(236, 214, 198, 0.85)',
    roadOuterColor: '#9E5847',
    roadInnerColor: '#EED6C4',
    accentColor: '#C83E37',
    particleKind: 'ember',
    particleColor: 'rgba(220, 62, 55, 0.65)',
    lawTitle: '地火熔脉',
    lawDesc: '火窟燥热，丹火桶爆炸范围扩大，【冰/火】伤害+15%',
    favoredElement: 'ice',
    elemDmgBonus: 0.15,
    enemySpeedMult: 1.04,
    enemyDodgeMult: 1.0
  },
  {
    id: 'frost_tundra',
    baseName: '玄冥万里雪原',
    skyTint: 'rgba(186, 216, 248, 0.28)',
    groundTint: 'rgba(228, 236, 245, 0.86)',
    roadOuterColor: '#8CA4BD',
    roadInnerColor: '#E8F1FA',
    accentColor: '#2563EB',
    particleKind: 'snow',
    particleColor: 'rgba(255, 255, 255, 0.82)',
    lawTitle: '极寒凝霜',
    lawDesc: '凛冬冻土使全场妖兽移速-8%，【雷/火】破冰伤害+18%',
    favoredElement: 'thunder',
    elemDmgBonus: 0.18,
    enemySpeedMult: 0.92,
    enemyDodgeMult: 0.9
  },
  {
    id: 'sword_grave',
    baseName: '蜀山古剑冢',
    skyTint: 'rgba(232, 198, 142, 0.25)',
    groundTint: 'rgba(238, 226, 204, 0.84)',
    roadOuterColor: '#A68859',
    roadInnerColor: '#EFE2C9',
    accentColor: '#B45309',
    particleKind: 'sword_spark',
    particleColor: 'rgba(217, 119, 6, 0.62)',
    lawTitle: '万剑铮鸣',
    lawDesc: '残剑共鸣，全场字块暴击伤害提升，【金/火】伤害+15%',
    favoredElement: 'fire',
    elemDmgBonus: 0.15,
    enemySpeedMult: 1.05,
    enemyDodgeMult: 1.0
  },
  {
    id: 'venom_marsh',
    baseName: '万蛊毒瘴泽',
    skyTint: 'rgba(184, 162, 224, 0.24)',
    groundTint: 'rgba(225, 220, 232, 0.85)',
    roadOuterColor: '#7E6F94',
    roadInnerColor: '#E2DCEB',
    accentColor: '#7C3AED',
    particleKind: 'spore',
    particleColor: 'rgba(124, 58, 237, 0.50)',
    lawTitle: '百蛊迷瘴',
    lawDesc: '毒雾蚀甲（妖兽护甲降低10%，移速+8%），【风/毒/火】增伤+16%',
    favoredElement: 'wind',
    elemDmgBonus: 0.16,
    enemySpeedMult: 1.08,
    enemyDodgeMult: 1.05
  },
  {
    id: 'thunder_ruins',
    baseName: '九霄紫电雷墟',
    skyTint: 'rgba(168, 148, 238, 0.26)',
    groundTint: 'rgba(226, 222, 240, 0.85)',
    roadOuterColor: '#6D5B98',
    roadInnerColor: '#E4DFF2',
    accentColor: '#6D28D9',
    particleKind: 'lightning',
    particleColor: 'rgba(139, 92, 246, 0.65)',
    lawTitle: '天威禁闪',
    lawDesc: '雷威浩荡压制闪避（妖兽闪避减半），【雷/诛】伤害+20%',
    favoredElement: 'thunder',
    elemDmgBonus: 0.2,
    enemySpeedMult: 1.04,
    enemyDodgeMult: 0.5
  },
  {
    id: 'star_palace',
    baseName: '鸿蒙紫霄星阙',
    skyTint: 'rgba(235, 198, 125, 0.26)',
    groundTint: 'rgba(242, 234, 214, 0.85)',
    roadOuterColor: '#B5945B',
    roadInnerColor: '#F4EBDA',
    accentColor: '#D97706',
    particleKind: 'star',
    particleColor: 'rgba(245, 158, 11, 0.68)',
    lawTitle: '周天星斗',
    lawDesc: '大道法则加持，全属性克制伤害额外+18%',
    elemDmgBonus: 0.18,
    enemySpeedMult: 1.06,
    enemyDodgeMult: 0.95
  }
];

/** 按 30 关一大章获取 1 ~ 1500 关当前秘境大地图配置（共 50 重秘境） */
export function getStageBiome(wave: number): StageBiomeConfig {
  const safeWave = Math.max(1, Math.min(1500, wave));
  const chapterIndex = Math.floor((safeWave - 1) / 30) + 1; // 1..50
  const tpl = BIOME_TEMPLATES[(chapterIndex - 1) % BIOME_TEMPLATES.length];
  const eraPrefix =
    safeWave > 750 ? '洪荒·' : safeWave > 300 ? '仙界·' : safeWave > 120 ? '灵域·' : '';
  const eraLabel =
    safeWave > 750 ? '洪荒道祖界' : safeWave > 300 ? '仙界九重天' : '凡尘十境';
  return {
    id: tpl.id,
    chapterIndex,
    name: `${eraPrefix}${tpl.baseName}`,
    eraLabel,
    skyTint: tpl.skyTint,
    groundTint: tpl.groundTint,
    roadOuterColor: tpl.roadOuterColor,
    roadInnerColor: tpl.roadInnerColor,
    accentColor: tpl.accentColor,
    particleKind: tpl.particleKind,
    particleColor: tpl.particleColor,
    lawTitle: tpl.lawTitle,
    lawDesc: tpl.lawDesc,
    favoredElement: tpl.favoredElement,
    elemDmgBonus: tpl.elemDmgBonus,
    enemySpeedMult: tpl.enemySpeedMult,
    enemyDodgeMult: tpl.enemyDodgeMult
  };
}

// ==================== 二、主线/无尽/每日：阿斗式 6 大动态护炉阵位（每 10 关切换！） ====================

export type DefenseFormationId =
  | 'center_fort'
  | 'left_cliff'
  | 'right_bridge'
  | 'twin_furnaces'
  | 'changban_siege'
  | 'cloud_patrol';

export interface DefenseFormationConfig {
  id: DefenseFormationId;
  name: string;
  shortBadge: string;
  bannerTip: string;
  /** 场上需要保护的丹炉坐标列表（1 尊或双生炉 2 尊，x 为 0..1 归一化坐标） */
  coreXs: number[];
  /** 棋盘上获得【护炉近卫光环：攻速+20%】的列号 (0..4) */
  vanguardCols: number[];
  /** 是否开启左右山谷侧翼奇兵包抄 */
  hasSideFlankers: boolean;
  /** 是否为流云仙辇动态巡游丹炉 */
  isPatrolling: boolean;
}

const DEFENSE_FORMATIONS: ReadonlyArray<DefenseFormationConfig> = [
  {
    id: 'center_fort',
    name: '中宫镇岳阵',
    shortBadge: '中宫护炉',
    bannerTip: '三路妖潮向心合围 · 棋盘中三列获【近卫攻速+15%】',
    coreXs: [0.5],
    vanguardCols: [1, 2, 3],
    hasSideFlankers: false,
    isPatrolling: false
  },
  {
    id: 'left_cliff',
    name: '左翼孤崖阵',
    shortBadge: '丹炉居左',
    bannerTip: '⚠️ 丹炉移守左翼孤崖！左路极短防突袭，棋盘左两列【近卫攻速+22%】',
    coreXs: [0.22],
    vanguardCols: [0, 1],
    hasSideFlankers: false,
    isPatrolling: false
  },
  {
    id: 'right_bridge',
    name: '右翼断桥阵',
    shortBadge: '丹炉居右',
    bannerTip: '⚠️ 丹炉移守右翼断桥！右路短兵相接，棋盘右两列【近卫攻速+22%】',
    coreXs: [0.78],
    vanguardCols: [3, 4],
    hasSideFlankers: false,
    isPatrolling: false
  },
  {
    id: 'twin_furnaces',
    name: '阴阳双生炉',
    shortBadge: '双炉并立',
    bannerTip: '⚠️ 阴阳双生炉同命相连！左右双炉均需设防，首尾两列【近卫攻速+22%】',
    coreXs: [0.24, 0.76],
    vanguardCols: [0, 4],
    hasSideFlankers: false,
    isPatrolling: false
  },
  {
    id: 'changban_siege',
    name: '长坂三面围',
    shortBadge: '三面合围',
    bannerTip: '⚠️ 长坂困阵！左右山谷将涌出包抄奇兵，善用群攻与丹火桶破局！',
    coreXs: [0.5],
    vanguardCols: [1, 2, 3],
    hasSideFlankers: true,
    isPatrolling: false
  },
  {
    id: 'cloud_patrol',
    name: '移星云辇阵',
    shortBadge: '云辇巡行',
    bannerTip: '⚠️ 丹炉乘流云仙辇往返巡游！推荐弹射/穿透字块全幅护航！',
    coreXs: [0.5],
    vanguardCols: [1, 2, 3],
    hasSideFlankers: true,
    isPatrolling: true
  }
];

/** 每 10 关切换主线护炉阵位（1~10中宫 -> 11~20左崖 -> 21~30右桥 -> 31~40双生炉 -> 41~50长坂 -> 51~60云辇循环） */
export function getDefenseFormation(wave: number): DefenseFormationConfig {
  const block = Math.floor((Math.max(1, wave) - 1) / 10);
  return DEFENSE_FORMATIONS[block % DEFENSE_FORMATIONS.length];
}

// ==================== 三、太荒九曲阵：6 套迷阵拓扑与山门多点移位（每 10 关切换！） ====================

export interface TaihuangPadBlueprint {
  x: number;
  y: number;
  isChokepoint: boolean;
  isHighland: boolean;
}

export interface TaihuangMapTopology {
  id: string;
  name: string;
  bannerTip: string;
  /** 支持 1 条或 2 条独立行军路线（如双魔渊夹击、双龙分流守双门） */
  paths: ReadonlyArray<ReadonlyArray<[number, number]>>;
  /** 1 座或 2 座护宗山门坐标（归一化 0..1） */
  gates: ReadonlyArray<[number, number]>;
  /** 18 座顺应山势错落排布的阵台坐标 */
  pads: ReadonlyArray<TaihuangPadBlueprint>;
  /** 初始默认点亮的 6 座核心关隘阵台索引（其余 12 座靠灵铲/灵石扩建！） */
  initialUnlockedIndices: ReadonlyArray<number>;
  /** 弯道【断龙落石闸】轰炸落点坐标 */
  trapPoints: ReadonlyArray<[number, number]>;
}

function buildGridPads(rowYs: [number, number, number], xMin = 0.16, xSpan = 0.68): TaihuangPadBlueprint[] {
  const list: TaihuangPadBlueprint[] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 6; c++) {
      // 微量山势错落偏移，打破死板棋盘感但绝不压道
      const yJitter = (c % 2 === 0 ? -0.008 : 0.008);
      list.push({
        x: xMin + (c / 5) * xSpan,
        y: rowYs[r] + yJitter,
        isChokepoint: c === 0 || c === 1 || c === 4 || c === 5,
        isHighland: c === 2 || c === 3
      });
    }
  }
  return list;
}

export const TAIHUANG_TOPOLOGIES: ReadonlyArray<TaihuangMapTopology> = [
  // 1~10 关：经典盘龙三折道（左上魔渊 -> 左下山门）
  {
    id: 'winding_serpent',
    name: '盘龙三折道',
    bannerTip: '左上魔渊盘山而下 · 近战驻守弯道隘口，远程据中路高台！',
    paths: [
      [
        [0.09, 0.08],
        [0.89, 0.08],
        [0.89, 0.35],
        [0.11, 0.35],
        [0.11, 0.62],
        [0.89, 0.62],
        [0.89, 0.90],
        [0.15, 0.90]
      ]
    ],
    gates: [[0.15, 0.90]],
    pads: buildGridPads([0.215, 0.485, 0.76]),
    initialUnlockedIndices: [2, 4, 7, 9, 13, 15],
    trapPoints: [
      [0.80, 0.08],
      [0.20, 0.35],
      [0.80, 0.62]
    ]
  },
  // 11~20 关：长坂回字阵（山门坐镇正中央 0.50, 0.50！外圈螺旋合围护主！）
  {
    id: 'changban_spiral',
    name: '长坂回字阵',
    bannerTip: '⚠️ 山门移驻战场正中心！妖潮螺旋合围，内外圈协同死守少主丹炉！',
    paths: [
      [
        [0.08, 0.08],
        [0.92, 0.08],
        [0.92, 0.90],
        [0.08, 0.90],
        [0.08, 0.31],
        [0.74, 0.31],
        [0.74, 0.69],
        [0.30, 0.69],
        [0.30, 0.50],
        [0.50, 0.50]
      ]
    ],
    gates: [[0.50, 0.50]],
    pads: [
      // 顶层夹道 6 台 (y=0.195)
      { x: 0.18, y: 0.195, isChokepoint: true, isHighland: false },
      { x: 0.32, y: 0.195, isChokepoint: false, isHighland: true },
      { x: 0.46, y: 0.195, isChokepoint: false, isHighland: true },
      { x: 0.60, y: 0.195, isChokepoint: false, isHighland: true },
      { x: 0.74, y: 0.195, isChokepoint: true, isHighland: false },
      { x: 0.84, y: 0.195, isChokepoint: true, isHighland: false },
      // 中腹护炉核心环 6 台
      { x: 0.19, y: 0.44, isChokepoint: true, isHighland: false },
      { x: 0.42, y: 0.41, isChokepoint: false, isHighland: true },
      { x: 0.61, y: 0.41, isChokepoint: false, isHighland: true },
      { x: 0.61, y: 0.58, isChokepoint: true, isHighland: false },
      { x: 0.83, y: 0.50, isChokepoint: true, isHighland: false },
      { x: 0.19, y: 0.62, isChokepoint: true, isHighland: false },
      // 底层夹道 6 台 (y=0.80)
      { x: 0.18, y: 0.80, isChokepoint: true, isHighland: false },
      { x: 0.32, y: 0.80, isChokepoint: false, isHighland: true },
      { x: 0.46, y: 0.80, isChokepoint: false, isHighland: true },
      { x: 0.60, y: 0.80, isChokepoint: false, isHighland: true },
      { x: 0.74, y: 0.80, isChokepoint: true, isHighland: false },
      { x: 0.84, y: 0.80, isChokepoint: true, isHighland: false }
    ],
    initialUnlockedIndices: [2, 4, 7, 8, 9, 14],
    trapPoints: [
      [0.50, 0.08],
      [0.50, 0.90]
    ]
  },
  // 21~30 关：双龙戏珠 · 左右双山门（顶中魔渊分兵两路，同时冲击左下、右下双山门！）
  {
    id: 'twin_dragon_gates',
    name: '双龙分兵阵',
    bannerTip: '⚠️ 魔渊分兵左右两路冲击【双山门】！切忌单堆一边，中脊高台可兼顾两翼！',
    paths: [
      [
        [0.50, 0.07],
        [0.10, 0.07],
        [0.10, 0.35],
        [0.40, 0.35],
        [0.40, 0.63],
        [0.10, 0.63],
        [0.10, 0.90],
        [0.18, 0.90]
      ],
      [
        [0.50, 0.07],
        [0.90, 0.07],
        [0.90, 0.35],
        [0.60, 0.35],
        [0.60, 0.63],
        [0.90, 0.63],
        [0.90, 0.90],
        [0.82, 0.90]
      ]
    ],
    gates: [
      [0.18, 0.90],
      [0.82, 0.90]
    ],
    pads: [
      { x: 0.19, y: 0.21, isChokepoint: true, isHighland: false },
      { x: 0.32, y: 0.21, isChokepoint: true, isHighland: false },
      { x: 0.50, y: 0.21, isChokepoint: false, isHighland: true },
      { x: 0.50, y: 0.35, isChokepoint: false, isHighland: true },
      { x: 0.68, y: 0.21, isChokepoint: true, isHighland: false },
      { x: 0.81, y: 0.21, isChokepoint: true, isHighland: false },

      { x: 0.19, y: 0.49, isChokepoint: true, isHighland: false },
      { x: 0.29, y: 0.49, isChokepoint: false, isHighland: true },
      { x: 0.50, y: 0.50, isChokepoint: false, isHighland: true },
      { x: 0.50, y: 0.64, isChokepoint: false, isHighland: true },
      { x: 0.71, y: 0.49, isChokepoint: false, isHighland: true },
      { x: 0.81, y: 0.49, isChokepoint: true, isHighland: false },

      { x: 0.22, y: 0.77, isChokepoint: true, isHighland: false },
      { x: 0.35, y: 0.77, isChokepoint: false, isHighland: true },
      { x: 0.46, y: 0.82, isChokepoint: false, isHighland: true },
      { x: 0.54, y: 0.82, isChokepoint: false, isHighland: true },
      { x: 0.65, y: 0.77, isChokepoint: false, isHighland: true },
      { x: 0.78, y: 0.77, isChokepoint: true, isHighland: false }
    ],
    initialUnlockedIndices: [1, 2, 4, 8, 12, 17],
    trapPoints: [
      [0.25, 0.35],
      [0.75, 0.35]
    ]
  },
  // 31~40 关：一线天反折峡（右上起 -> 镜像急折 -> 右下山门）
  {
    id: 'canyon_reverse',
    name: '断崖一线天',
    bannerTip: '⚠️ 山门移至右下断崖！东起西折急弯凶险，抓准西侧咽喉落石轰炸！',
    paths: [
      [
        [0.91, 0.08],
        [0.11, 0.08],
        [0.11, 0.35],
        [0.89, 0.35],
        [0.89, 0.62],
        [0.11, 0.62],
        [0.11, 0.90],
        [0.85, 0.90]
      ]
    ],
    gates: [[0.85, 0.90]],
    pads: buildGridPads([0.215, 0.485, 0.76]),
    initialUnlockedIndices: [1, 3, 8, 10, 14, 16],
    trapPoints: [
      [0.20, 0.08],
      [0.80, 0.35],
      [0.20, 0.62]
    ]
  },
  // 41~50 关+：十面埋伏 · 双渊十字交汇（左上+右上双裂隙同时出兵，汇入中路十字死地！）
  {
    id: 'crossroad_ambush',
    name: '十面埋伏阵',
    bannerTip: '⚠️ 东西双魔渊同时出兵汇入中腹十字死地！一发落石剑闸可双路齐轰！',
    paths: [
      [
        [0.09, 0.08],
        [0.09, 0.34],
        [0.50, 0.34],
        [0.50, 0.63],
        [0.13, 0.63],
        [0.13, 0.90],
        [0.50, 0.90]
      ],
      [
        [0.91, 0.08],
        [0.91, 0.34],
        [0.50, 0.34],
        [0.50, 0.63],
        [0.87, 0.63],
        [0.87, 0.90],
        [0.50, 0.90]
      ]
    ],
    gates: [[0.50, 0.90]],
    pads: [
      { x: 0.22, y: 0.19, isChokepoint: true, isHighland: false },
      { x: 0.36, y: 0.21, isChokepoint: false, isHighland: true },
      { x: 0.50, y: 0.19, isChokepoint: false, isHighland: true },
      { x: 0.64, y: 0.21, isChokepoint: false, isHighland: true },
      { x: 0.78, y: 0.19, isChokepoint: true, isHighland: false },
      { x: 0.36, y: 0.48, isChokepoint: true, isHighland: false },

      { x: 0.18, y: 0.48, isChokepoint: false, isHighland: true },
      { x: 0.64, y: 0.48, isChokepoint: true, isHighland: false },
      { x: 0.82, y: 0.48, isChokepoint: false, isHighland: true },
      { x: 0.27, y: 0.76, isChokepoint: true, isHighland: false },
      { x: 0.39, y: 0.76, isChokepoint: false, isHighland: true },
      { x: 0.61, y: 0.76, isChokepoint: false, isHighland: true },

      { x: 0.73, y: 0.76, isChokepoint: true, isHighland: false },
      { x: 0.25, y: 0.34 - 0.13, isChokepoint: true, isHighland: false },
      { x: 0.75, y: 0.34 - 0.13, isChokepoint: true, isHighland: false },
      { x: 0.26, y: 0.50, isChokepoint: false, isHighland: true },
      { x: 0.74, y: 0.50, isChokepoint: false, isHighland: true },
      { x: 0.50, y: 0.77, isChokepoint: true, isHighland: false }
    ],
    initialUnlockedIndices: [1, 3, 5, 7, 10, 17],
    trapPoints: [
      [0.50, 0.34],
      [0.50, 0.63]
    ]
  }
];

/** 按每 10 关切换获取太荒九曲阵当前地图拓扑 */
export function getTaihuangTopology(stage: number): TaihuangMapTopology {
  const block = Math.floor((Math.max(1, stage) - 1) / 10);
  return TAIHUANG_TOPOLOGIES[block % TAIHUANG_TOPOLOGIES.length];
}

/** 采样任意归一化折线路径 [x, y] */
export function samplePolylinePath(
  points: ReadonlyArray<[number, number]>,
  dist01: number
): { x: number; y: number; dirX: number } {
  const clamped = Math.max(0, Math.min(1, dist01));
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    segs.push(len);
    total += len;
  }
  let target = clamped * total;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (target <= seg || i === segs.length - 1) {
      const t = seg > 0 ? target / seg : 0;
      const [x1, y1] = points[i];
      const [x2, y2] = points[i + 1];
      return {
        x: x1 + (x2 - x1) * t,
        y: y1 + (y2 - y1) * t,
        dirX: x2 - x1
      };
    }
    target -= seg;
  }
  const last = points[points.length - 1];
  return { x: last[0], y: last[1], dirX: 0 };
}

// ==================== 四、万仙论道 1v1：四大主殿攻防阵型（每 10 阶轮换！） ====================

export interface PvpFormationConfig {
  id: 'standard' | 'diagonal_left' | 'diagonal_right' | 'altar_ring';
  name: string;
  tip: string;
  playerHallX: number;
  enemyHallX: number;
}

const PVP_FORMATIONS: ReadonlyArray<PvpFormationConfig> = [
  {
    id: 'standard',
    name: '三路正对阵',
    tip: '双方主殿居中对峙 · 争夺中路太初仙晶矿脉',
    playerHallX: 0.5,
    enemyHallX: 0.5
  },
  {
    id: 'diagonal_left',
    name: '斜角换家阵·守左攻右',
    tip: '⚠️ 我殿偏左、敌殿偏右！左路短促需重兵护殿，右路可奇袭换家！',
    playerHallX: 0.24,
    enemyHallX: 0.76
  },
  {
    id: 'diagonal_right',
    name: '斜角换家阵·守右攻左',
    tip: '⚠️ 我殿偏右、敌殿偏左！右路紧迫防偷家，左路直捣敌宗！',
    playerHallX: 0.76,
    enemyHallX: 0.24
  },
  {
    id: 'altar_ring',
    name: '灵坛拱卫阵',
    tip: '中枢仙晶暴涨 +40% 产灵！中路得仙晶者得天下！',
    playerHallX: 0.5,
    enemyHallX: 0.5
  }
];

export function getPvpFormation(stage: number): PvpFormationConfig {
  const block = Math.floor((Math.max(1, stage) - 1) / 10);
  return PVP_FORMATIONS[block % PVP_FORMATIONS.length];
}
