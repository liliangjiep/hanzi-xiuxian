import { ElementType } from '../core/types';
import { getRealmStage } from './talents';

export type PvpArenaId =
  | 'qingyun'
  | 'shushan'
  | 'lihuo'
  | 'beiming'
  | 'jiuxiao'
  | 'hongmeng';

export interface PvpArenaConfig {
  id: PvpArenaId;
  name: string;
  unlockRealmIndex: number;
  cultivationMult: number;
  tintOverlay: string; // 水墨宣纸环境氛围滤镜色
  accentColor: string;
  lawName: string;
  lawDesc: string;
  favoredElement?: ElementType;
  terrainSkillName: string;
  terrainSkillDesc: string;
  terrainSkillCd: number;
}

/**
 * 六大修仙古战场（按玩家修为境界解锁，自由切换！不同战场拥有独立天地法则与场景机关特技）
 */
export const PVP_ARENAS: PvpArenaConfig[] = [
  {
    id: 'qingyun',
    name: '青云演武坪',
    unlockRealmIndex: 0,
    cultivationMult: 1.0,
    tintOverlay: 'rgba(243, 237, 226, 0.14)',
    accentColor: '#2F9E77',
    lawName: '清风聚气',
    lawDesc: '风平浪静，双方自然回灵速度 +18%，最稳健的入门仙坪',
    terrainSkillName: '灵泉涌动',
    terrainSkillDesc: '引动青云灵泉，立得 +38 灵石并小幅修复我方护山大阵',
    terrainSkillCd: 22
  },
  {
    id: 'shushan',
    name: '蜀山万剑冢',
    unlockRealmIndex: 2, // 金丹境解锁
    cultivationMult: 1.4,
    tintOverlay: 'rgba(182, 140, 82, 0.14)',
    accentColor: '#9A6B16',
    lawName: '万剑共鸣',
    lawDesc: '【金/剑系】暴击率 +15%、攻速 +20%；每22s天降残剑雨刺伤无盾单位',
    favoredElement: 'metal',
    terrainSkillName: '拔剑惊鸿',
    terrainSkillDesc: '唤醒冢中古剑，使全场我方修士立刻齐射一道穿透剑罡！',
    terrainSkillCd: 24
  },
  {
    id: 'lihuo',
    name: '离火焚天谷',
    unlockRealmIndex: 4, // 化神境解锁
    cultivationMult: 1.8,
    tintOverlay: 'rgba(200, 62, 55, 0.12)',
    accentColor: '#C83E37',
    lawName: '地脉业火',
    lawDesc: '【火/焚/炼】伤害 +30%；中场熔岩裂隙持续灼烧过往单位',
    favoredElement: 'fire',
    terrainSkillName: '地火喷发',
    terrainSkillDesc: '引爆敌方半场岩浆裂缝，重创敌军并融化 40% 护甲！',
    terrainSkillCd: 25
  },
  {
    id: 'beiming',
    name: '北冥玄冰渊',
    unlockRealmIndex: 6, // 合体境解锁
    cultivationMult: 2.4,
    tintOverlay: 'rgba(47, 111, 208, 0.13)',
    accentColor: '#1D58B8',
    lawName: '极寒冰魄',
    lawDesc: '全场行军移速再降 20%（超慢速阵地拉锯），【冰/劫】冻结翻倍',
    favoredElement: 'ice',
    terrainSkillName: '寒潮冰封',
    terrainSkillDesc: '卷起北冥暴雪，将冲在最前方的 5 名敌军原地冰封 2.6 秒！',
    terrainSkillCd: 26
  },
  {
    id: 'jiuxiao',
    name: '九霄雷劫台',
    unlockRealmIndex: 10, // 真仙境解锁
    cultivationMult: 3.5,
    tintOverlay: 'rgba(124, 58, 237, 0.12)',
    accentColor: '#7C3AED',
    lawName: '天威禁闪',
    lawDesc: '天威浩荡全场无法闪避！【雷/诛】伤害 +35%，每18s劈落天劫雷',
    favoredElement: 'thunder',
    terrainSkillName: '引雷破阵',
    terrainSkillDesc: '引导紫霄劫雷直轰敌方飞剑外塔与护山大阵，击碎敌方护盾！',
    terrainSkillCd: 26
  },
  {
    id: 'hongmeng',
    name: '鸿蒙紫霄宫',
    unlockRealmIndex: 14, // 大罗/道祖境解锁
    cultivationMult: 5.0,
    tintOverlay: 'rgba(217, 119, 6, 0.13)',
    accentColor: '#D97706',
    lawName: '大道轮转',
    lawDesc: '每20s轮转当令五灵(+55%伤)，且双方太上老祖在 42% 血提前显圣！',
    terrainSkillName: '鸿蒙道莲',
    terrainSkillDesc: '绽放造化金莲，全军回血 35% 且立即赠送 1 枚高阶灵字！',
    terrainSkillCd: 28
  }
];

export function getPvpArenaConfig(id: PvpArenaId): PvpArenaConfig {
  return PVP_ARENAS.find((a) => a.id === id) ?? PVP_ARENAS[0];
}

export interface RivalSectProfile {
  sectTitle: string;
  masterName: string;
  realmIndex: number;
  realmBadge: string;
  favoredCharKeys: string[];
  mainElement: ElementType;
  styleTag: string;
  counterTip: string;
  tierBracket: 'novice' | 'sect_master' | 'grandmaster' | 'immortal_lord';
}

const SECT_ARCHETYPES: ReadonlyArray<{
  sect: string;
  master: string;
  element: ElementType;
  chars: string[];
  styleTag: string;
  counterTip: string;
}> = [
  {
    sect: '青云剑宗',
    master: '凌虚执剑使',
    element: 'metal',
    chars: ['jian', 'dun', 'zhen', 'feng'],
    styleTag: '金系快剑 · 高暴突击',
    counterTip: '荐【火/焚】克金(+50%伤)'
  },
  {
    sect: '离火魔殿',
    master: '赤阳焚天客',
    element: 'fire',
    chars: ['huo', 'feng', 'dun', 'ju'],
    styleTag: '业火融甲 · 范围爆破',
    counterTip: '荐【冰/劫】克火控场'
  },
  {
    sect: '北冥寒宫',
    master: '寒月凝霜仙',
    element: 'ice',
    chars: ['bing', 'dun', 'zhen', 'lei'],
    styleTag: '玄冰重盾 · 减速铁桶',
    counterTip: '荐【雷/诛】破冰必中'
  },
  {
    sect: '天雷神阁',
    master: '紫电引雷真君',
    element: 'thunder',
    chars: ['lei', 'jian', 'ju', 'bing'],
    styleTag: '必中天雷 · 越线狙杀',
    counterTip: '荐【风】克雷击退拉扯'
  },
  {
    sect: '逍遥风谷',
    master: '御风神弓子',
    element: 'wind',
    chars: ['feng', 'jian', 'zhen', 'huo'],
    styleTag: '灵弓闪避 · 疾风穿杨',
    counterTip: '荐【剑/御】克风或【雷】必中'
  },
  {
    sect: '百草丹宗',
    master: '乾坤炼丹师',
    element: 'support',
    chars: ['ju', 'dun', 'huo', 'zhen'],
    styleTag: '双聚暴富 · 重甲海潮',
    counterTip: '速抢中场仙晶压制前排'
  }
];

/**
 * 1 ~ 1500 阶个人论道对手生成器（由简入难，不同阶段呈现鲜明门派流派与境界压迫感）
 */
export function getRivalSectProfile(stage: number): RivalSectProfile {
  const realmIndex = Math.min(17, Math.floor((stage - 1) / 85));
  const realm = getRealmStage(realmIndex);

  let tierBracket: RivalSectProfile['tierBracket'] = 'novice';
  if (stage > 500) tierBracket = 'immortal_lord';
  else if (stage > 120) tierBracket = 'grandmaster';
  else if (stage > 30) tierBracket = 'sect_master';

  if (stage % 100 === 0) {
    return {
      sectTitle: '九幽帝宫',
      masterName: `第${stage}阶·太古妖皇本尊`,
      realmIndex: Math.min(17, realmIndex + 2),
      realmBadge: getRealmStage(Math.min(17, realmIndex + 2)).badge,
      favoredCharKeys: ['fusion_zhu', 'fusion_jie', 'dun', 'lei', 'bing'],
      mainElement: 'ice',
      styleTag: '百阶帝君 · 双塔护阵+妖皇亲征',
      counterTip: '荐【雷/诛】+老祖助阵破局',
      tierBracket: 'immortal_lord'
    };
  }

  if (stage % 50 === 0) {
    return {
      sectTitle: '焚天圣教',
      masterName: `第${stage}阶·赤焰魔尊`,
      realmIndex: Math.min(17, realmIndex + 1),
      realmBadge: getRealmStage(Math.min(17, realmIndex + 1)).badge,
      favoredCharKeys: ['fusion_fen', 'huo', 'dun', 'feng'],
      mainElement: 'fire',
      styleTag: '五十阶魔主 · 狂暴火海攻城',
      counterTip: '荐【冰/劫】克制业火(+50%伤)',
      tierBracket: stage > 120 ? 'grandmaster' : 'sect_master'
    };
  }

  const arch = SECT_ARCHETYPES[(stage - 1) % SECT_ARCHETYPES.length];
  if (stage <= 15) {
    return {
      sectTitle: '外门试剑堂',
      masterName: `${arch.sect}·记名弟子`,
      realmIndex: 0,
      realmBadge: '炼气',
      favoredCharKeys: arch.chars.slice(0, 3),
      mainElement: arch.element,
      styleTag: '新手试炼 · 慢速基础兵线',
      counterTip: arch.counterTip,
      tierBracket: 'novice'
    };
  }

  return {
    sectTitle: arch.sect,
    masterName: `${arch.sect}·${arch.master}`,
    realmIndex,
    realmBadge: realm.badge,
    favoredCharKeys: arch.chars,
    mainElement: arch.element,
    styleTag: arch.styleTag,
    counterTip: arch.counterTip,
    tierBracket
  };
}
