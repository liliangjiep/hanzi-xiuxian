import { ERA_CURVE_SEGMENTS } from '../config/progressionLimits';
import { BossRank, BossSpriteKey, ElementType, EnemyTrait } from '../core/types';
import { ELEMENT_META, getWeaknessHint } from './elements';

export interface WaveEnemyEntry {
  name: string;
  hanzi: string;
  element: ElementType;
  trait: EnemyTrait;
  bossRank: BossRank;
  bossSpriteKey?: BossSpriteKey;
  abilityTag?: string;
  count: number;
  baseHp: number;
  speed: number;
  armor: number;
  dodgeRate: number;
  regenPerSec: number;
  bounty: number;
  radius: number;
}

export interface WaveDefinition {
  wave: number;
  title: string;
  waveElementHint: string;
  isBossWave: boolean;
  bossRank: BossRank;
  spawnInterval: number;
  groups: WaveEnemyEntry[];
}

export interface CodexBossEntry {
  spriteKey: BossSpriteKey;
  stageBadge: string;
  name: string;
  element: ElementType;
  desc: string;
}

/** 图鉴完整 9 尊纪元大妖与魔祖名录（1 ~ 1500 关全模式共享） */
export const CODEX_BOSS_ROSTER: CodexBossEntry[] = [
  { spriteKey: 'boss_bear', stageBadge: '10关轮替', name: '黑风裂山熊妖', element: 'wind', desc: '厚皮28甲 · 闪避8%（金系飞剑克制+50%）' },
  { spriteKey: 'boss_fox', stageBadge: '20关轮替', name: '九尾幻月妖狐', element: 'ice', desc: '高闪避28% · 微回血（雷系必中克制+50%）' },
  { spriteKey: 'boss_tortoise', stageBadge: '30关轮替', name: '玄冥重甲魔龟', element: 'metal', desc: '玄铁重甲75（火系爆裂融甲+50%）' },
  { spriteKey: 'boss_tiger', stageBadge: '40关轮替', name: '雷牙插翼穷奇', element: 'thunder', desc: '疾速突袭 · 闪避18%（风系割裂克制+50%）' },
  { spriteKey: 'boss_demon50', stageBadge: '50~250大劫', name: '赤焰焚天魔尊', element: 'fire', desc: '赤甲50 · 业火回血（玄冰克制封回血+50%）' },
  { spriteKey: 'boss_emperor100', stageBadge: '100~300妖皇', name: '九幽太古妖皇', element: 'ice', desc: '帝威65甲 · 太古回血（天雷必中克制+50%）' },
  { spriteKey: 'boss_kunpeng', stageBadge: '350~750仙劫', name: '北冥鲲鹏妖师', element: 'wind', desc: '扶摇32%高闪避 · 北冥疾掠（金系斩仙克制！）' },
  { spriteKey: 'boss_sword_emp', stageBadge: '400~1450帝劫', name: '紫微堕仙剑帝', element: 'metal', desc: '帝剑85重甲 · 周期剑气封锁棋盘1格1.8秒！' },
  { spriteKey: 'boss_chaos1500', stageBadge: '800~1500道祖劫', name: '鸿蒙天道魔祖', element: 'thunder', desc: '混元万劫圣躯 · 高额护甲与回血 · 终极道祖试炼！' }
];

/** 护甲减伤公式（支持攻击方穿甲率 armorPen 0..1） */
export function applyArmorDamage(rawAtk: number, armor: number, armorPen = 0): number {
  const effectiveArmor = Math.max(0, armor * (1 - Math.min(0.88, armorPen)));
  if (effectiveArmor <= 0) return rawAtk;
  return (rawAtk * 100) / (100 + effectiveArmor);
}

interface MiniBossTemplate {
  name: string;
  hanzi: string;
  element: ElementType;
  spriteKey: BossSpriteKey;
  armor: number;
  dodgeRate: number;
  regenRatio: number;
  speed: number;
  abilityTag: string;
}

/** 十关轮替镇关妖将（随凡尘/仙界/洪荒三纪元冠以妖王、仙尊、混元前缀） */
const MINI_BOSS_ROSTER: MiniBossTemplate[] = [
  {
    name: '黑风裂山熊妖',
    hanzi: '熊',
    element: 'wind',
    spriteKey: 'boss_bear',
    armor: 28,
    dodgeRate: 0.08,
    regenRatio: 0,
    speed: 0.042,
    abilityTag: '厚皮重甲 · 轻微闪避8%(金系克制!)'
  },
  {
    name: '九尾幻月妖狐',
    hanzi: '狐',
    element: 'ice',
    spriteKey: 'boss_fox',
    armor: 16,
    dodgeRate: 0.28,
    regenRatio: 0.008,
    speed: 0.052,
    abilityTag: '高闪避28%(雷系必中克制!) · 幻月微回血'
  },
  {
    name: '玄冥重甲魔龟',
    hanzi: '鳌',
    element: 'metal',
    spriteKey: 'boss_tortoise',
    armor: 75,
    dodgeRate: 0,
    regenRatio: 0.006,
    speed: 0.035,
    abilityTag: '玄铁重甲75(火系融甲克制!) · 稳步压境'
  },
  {
    name: '雷牙插翼穷奇',
    hanzi: '穷',
    element: 'thunder',
    spriteKey: 'boss_tiger',
    armor: 36,
    dodgeRate: 0.18,
    regenRatio: 0,
    speed: 0.056,
    abilityTag: '疾速突袭 · 闪避18%(风系割裂克制!)'
  }
];

const CYCLE_ELEMENTS: ElementType[] = ['wind', 'metal', 'ice', 'fire', 'thunder'];

/**
 * 1 ~ 1500 关三纪元渡劫波次生成器：
 * - 纪元一（1~300 凡尘十境）：50 关【赤焰焚天魔尊】、100 关【九幽太古妖皇】
 * - 纪元二（301~750 仙界真魔）：50 关【北冥鲲鹏妖师】、100 关【紫微堕仙剑帝】（周期封格！）
 * - 纪元三（751~1500 洪荒道祖）：50 关【太古堕仙剑帝】、100 关及 1500 终焉【鸿蒙天道魔祖】
 */
export function getWaveDefinition(wave: number): WaveDefinition {
  // 三纪元平滑指数曲线（由 progressionLimits.ts 统一配置驱动，配合 v4.2 四大仙法温和上调中后期难度）
  let stageMult = 1;
  if (wave > 100 && wave <= 300) {
    stageMult = Math.pow(1.012, wave - 100);
  } else if (wave > 300 && wave <= 750) {
    stageMult = Math.pow(1.012, 200) * Math.pow(1.0065, wave - 300);
  } else if (wave > 750) {
    stageMult =
      Math.pow(1.012, 200) *
      Math.pow(1.0065, 450) *
      Math.pow(1.0038, Math.min(750, wave - 750));
  }
  const seg =
    ERA_CURVE_SEGMENTS.find((s) => wave >= s.startWave && wave <= s.endWave) ??
    ERA_CURVE_SEGMENTS[ERA_CURVE_SEGMENTS.length - 1];
  const v42Mult = seg ? seg.v42DifficultyMult : 1.0;

  const speedCapMult = wave > 50 ? Math.min(1.65, 1 + (wave - 50) * 0.006) : 1;
  const effWave = Math.min(120, wave);
  // v5.0 抬升前 15 关基础血量底盘（第 1 关小怪由过脆的 47HP 提升至 ~74HP，配合小队集群出怪与紧凑灵石，第 1 关即有真实护炉压迫感！）
  const earlyFirmBoost = wave <= 15 ? 26 - wave * 1.2 : 0;
  const hpBase = Math.round(
    (28 + earlyFirmBoost + effWave * 16 + Math.pow(effWave, 1.78) * 2.7) * stageMult * v42Mult
  );
  const bountyScale = 1 + Math.floor(wave / 40) * 0.35;

  // ==================== 1. 每 100 关（100/200...1500）纪元主宰大 Boss ====================
  if (wave % 100 === 0) {
    if (wave >= 800) {
      // 纪元三主宰：鸿蒙天道魔祖（800 ~ 1500 关，每百关五行轮转）
      const elem = CYCLE_ELEMENTS[Math.floor(wave / 100) % CYCLE_ELEMENTS.length];
      const bossHp = Math.round(hpBase * (wave >= 1500 ? 28 : 24));
      const bossTitle = wave === 1500 ? '道祖终焉【鸿蒙天道魔祖】' : `洪荒圣劫【鸿蒙天道魔祖】`;
      return {
        wave,
        title: `第 ${wave} 关 · ${bossTitle}`,
        waveElementHint: `魔祖本源：${ELEMENT_META[elem].name} · ${getWeaknessHint(elem)}`,
        isBossWave: true,
        bossRank: 'final100',
        spawnInterval: 0.68,
        groups: [
          {
            name: '鸿蒙道卫',
            hanzi: '道',
            element: elem,
            trait: 'armored',
            bossRank: 'none',
            count: 16,
            baseHp: Math.round(hpBase * 1.38),
            speed: 0.072 * speedCapMult,
            armor: 75,
            dodgeRate: 0.16,
            regenPerSec: 0,
            bounty: Math.round(18 * bountyScale),
            radius: 17
          },
          {
            name: '鸿蒙天道魔祖',
            hanzi: '祖',
            element: elem,
            trait: 'boss',
            bossRank: 'final100',
            bossSpriteKey: 'boss_chaos1500',
            abilityTag: '混元90甲 · 闪避22% · 天道回血 · 镇压万古!',
            count: 1,
            baseHp: bossHp,
            speed: 0.036 * speedCapMult,
            armor: 90,
            dodgeRate: 0.22,
            regenPerSec: Math.round(bossHp * 0.011),
            bounty: Math.round(520 * bountyScale),
            radius: 38
          }
        ]
      };
    }

    if (wave > 300) {
      // 纪元二主宰：紫微堕仙剑帝（400/500/600/700 关）
      const elem: ElementType = 'metal';
      const bossHp = Math.round(hpBase * 23);
      return {
        wave,
        title: `第 ${wave} 关 · 仙帝大劫【紫微堕仙剑帝】`,
        waveElementHint: `剑帝属性：${ELEMENT_META[elem].name} · ${getWeaknessHint(elem)}`,
        isBossWave: true,
        bossRank: 'final100',
        spawnInterval: 0.7,
        groups: [
          {
            name: '紫微剑侍',
            hanzi: '侍',
            element: elem,
            trait: 'fast',
            bossRank: 'none',
            count: 15,
            baseHp: Math.round(hpBase * 1.32),
            speed: 0.078 * speedCapMult,
            armor: 68,
            dodgeRate: 0.15,
            regenPerSec: 0,
            bounty: Math.round(16 * bountyScale),
            radius: 17
          },
          {
            name: '紫微堕仙剑帝',
            hanzi: '帝',
            element: elem,
            trait: 'boss',
            bossRank: 'final100',
            bossSpriteKey: 'boss_sword_emp',
            abilityTag: '帝剑85甲 · 周期剑气封印1枚字块1.8秒(火系融甲克制!)',
            count: 1,
            baseHp: bossHp,
            speed: 0.037 * speedCapMult,
            armor: 85,
            dodgeRate: 0.16,
            regenPerSec: Math.round(bossHp * 0.009),
            bounty: Math.round(440 * bountyScale),
            radius: 36
          }
        ]
      };
    }

    // 纪元一主宰：九幽太古妖皇（100/200/300 关）
    const elem: ElementType = 'ice';
    const bossHp = Math.round(hpBase * 22);
    return {
      wave,
      title: `第 ${wave} 关 · 终极大劫【九幽太古妖皇】`,
      waveElementHint: `妖皇属性：${ELEMENT_META[elem].name} · ${getWeaknessHint(elem)}`,
      isBossWave: true,
      bossRank: 'final100',
      spawnInterval: 0.72,
      groups: [
        {
          name: '九幽冥卫',
          hanzi: '冥',
          element: elem,
          trait: 'armored',
          bossRank: 'none',
          count: 14,
          baseHp: Math.round(hpBase * 1.3),
          speed: 0.068 * speedCapMult,
          armor: 55,
          dodgeRate: 0.12,
          regenPerSec: 0,
          bounty: Math.round(14 * bountyScale),
          radius: 17
        },
        {
          name: '九幽太古妖皇',
          hanzi: '皇',
          element: elem,
          trait: 'boss',
          bossRank: 'final100',
          bossSpriteKey: 'boss_emperor100',
          abilityTag: '帝威65甲 · 闪避18% · 太古回血(雷系必中克制!)',
          count: 1,
          baseHp: bossHp,
          speed: 0.036 * speedCapMult,
          armor: 65,
          dodgeRate: 0.18,
          regenPerSec: Math.round(bossHp * 0.01),
          bounty: Math.round(360 * bountyScale),
          radius: 36
        }
      ]
    };
  }

  // ==================== 2. 每 50 关（50/150...1450）纪元大天劫 Boss ====================
  if (wave % 50 === 0) {
    if (wave > 750) {
      // 纪元三 50 关守门：太古堕仙剑帝
      const elem: ElementType = 'metal';
      const bossHp = Math.round(hpBase * 19.5);
      return {
        wave,
        title: `第 ${wave} 关 · 洪荒剑劫【紫微堕仙剑帝】`,
        waveElementHint: `剑帝属性：${ELEMENT_META[elem].name} · ${getWeaknessHint(elem)}`,
        isBossWave: true,
        bossRank: 'major50',
        spawnInterval: 0.74,
        groups: [
          {
            name: '诛仙剑傀',
            hanzi: '傀',
            element: elem,
            trait: 'armored',
            bossRank: 'none',
            count: 14,
            baseHp: Math.round(hpBase * 1.15),
            speed: 0.088 * speedCapMult,
            armor: 65,
            dodgeRate: 0.12,
            regenPerSec: 0,
            bounty: Math.round(15 * bountyScale),
            radius: 16
          },
          {
            name: '紫微堕仙剑帝',
            hanzi: '帝',
            element: elem,
            trait: 'boss',
            bossRank: 'major50',
            bossSpriteKey: 'boss_sword_emp',
            abilityTag: '帝剑80甲 · 周期剑气封格1.8s(火系融甲克制!)',
            count: 1,
            baseHp: bossHp,
            speed: 0.039 * speedCapMult,
            armor: 80,
            dodgeRate: 0.15,
            regenPerSec: Math.round(bossHp * 0.009),
            bounty: Math.round(320 * bountyScale),
            radius: 35
          }
        ]
      };
    }

    if (wave > 300) {
      // 纪元二 50 关（350/450/550/650/750）：北冥鲲鹏妖师
      const elem: ElementType = 'wind';
      const bossHp = Math.round(hpBase * 18.5);
      return {
        wave,
        title: `第 ${wave} 关 · 仙界大劫【北冥鲲鹏妖师】`,
        waveElementHint: `妖师属性：${ELEMENT_META[elem].name} · ${getWeaknessHint(elem)}`,
        isBossWave: true,
        bossRank: 'major50',
        spawnInterval: 0.75,
        groups: [
          {
            name: '扶摇鹏卫',
            hanzi: '鹏',
            element: 'wind',
            trait: 'fast',
            bossRank: 'none',
            count: 13,
            baseHp: Math.round(hpBase * 1.08),
            speed: 0.105 * speedCapMult,
            armor: 42,
            dodgeRate: 0.24,
            regenPerSec: 0,
            bounty: Math.round(13 * bountyScale),
            radius: 16
          },
          {
            name: '北冥鲲鹏妖师',
            hanzi: '鲲',
            element: elem,
            trait: 'boss',
            bossRank: 'major50',
            bossSpriteKey: 'boss_kunpeng',
            abilityTag: '扶摇32%高闪避 · 北冥疾速(金系与雷系必中克制!)',
            count: 1,
            baseHp: bossHp,
            speed: 0.044 * speedCapMult,
            armor: 48,
            dodgeRate: 0.32,
            regenPerSec: Math.round(bossHp * 0.009),
            bounty: Math.round(280 * bountyScale),
            radius: 35
          }
        ]
      };
    }

    // 纪元一 50/150/250 关：赤焰焚天魔尊
    const elem: ElementType = 'fire';
    const bossHp = Math.round(hpBase * 17.5);
    return {
      wave,
      title: `第 ${wave} 关 · 大天劫【赤焰焚天魔尊】`,
      waveElementHint: `魔尊属性：${ELEMENT_META[elem].name} · ${getWeaknessHint(elem)}`,
      isBossWave: true,
      bossRank: 'major50',
      spawnInterval: 0.78,
      groups: [
        {
          name: '赤甲炎卒',
          hanzi: '炎',
          element: 'fire',
          trait: 'fast',
          bossRank: 'none',
          count: 12,
          baseHp: Math.round(hpBase * 1.05),
          speed: 0.095 * speedCapMult,
          armor: 35,
          dodgeRate: 0.1,
          regenPerSec: 0,
          bounty: Math.round(11 * bountyScale),
          radius: 16
        },
        {
          name: '赤焰焚天魔尊',
          hanzi: '魔',
          element: elem,
          trait: 'boss',
          bossRank: 'major50',
          bossSpriteKey: 'boss_demon50',
          abilityTag: '赤甲50 · 闪避12% · 业火回血(冰系克制封回血!)',
          count: 1,
          baseHp: bossHp,
          speed: 0.039 * speedCapMult,
          armor: 50,
          dodgeRate: 0.12,
          regenPerSec: Math.round(bossHp * 0.012),
          bounty: Math.round(240 * bountyScale),
          radius: 34
        }
      ]
    };
  }

  // ==================== 3. 每 10 关镇关小 Boss（三纪元阶梯进化） ====================
  if (wave % 10 === 0) {
    const idx = (Math.floor(wave / 10) - 1) % MINI_BOSS_ROSTER.length;
    const tpl = MINI_BOSS_ROSTER[idx];
    const tierScale = 1 + Math.min(3.2, Math.floor(wave / 50) * 0.16);
    const bossHp = Math.round(hpBase * 10.5 * tierScale);
    // 前 40 关新手过渡期平滑重甲妖将护甲（第 30 关魔龟由 79 甲平滑至 52 甲，既凸显火系融甲优势又不至于刮痧卡死）
    const baseBossArmor = wave <= 40 && tpl.armor > 50 ? 48 : tpl.armor;
    const bossArmor = Math.min(110, Math.round(baseBossArmor + wave * 0.12));
    const eraPrefix = wave > 750 ? '混元·' : wave > 300 ? '仙魔·' : wave > 50 ? '真·' : '';

    return {
      wave,
      title: `第 ${wave} 关 · 妖将【${eraPrefix}${tpl.name}】`,
      waveElementHint: `${ELEMENT_META[tpl.element].name} · ${getWeaknessHint(tpl.element)}`,
      isBossWave: true,
      bossRank: 'mini',
      spawnInterval: 0.86,
      groups: [
        {
          name: wave > 300 ? '仙墟魔卫' : '护卫妖兵',
          hanzi: '卫',
          element: tpl.element,
          trait: 'normal',
          bossRank: 'none',
          count: Math.min(14, 6 + Math.floor(wave / 15)),
          baseHp: Math.round(hpBase * 0.88),
          speed: 0.075 * speedCapMult,
          armor: Math.min(75, Math.round(wave * 0.15)),
          dodgeRate: tpl.dodgeRate * 0.5,
          regenPerSec: 0,
          bounty: Math.round(8 * bountyScale),
          radius: 15
        },
        {
          name: `${eraPrefix}${tpl.name}`,
          hanzi: tpl.hanzi,
          element: tpl.element,
          trait: 'boss',
          bossRank: 'mini',
          bossSpriteKey: tpl.spriteKey,
          abilityTag: tpl.abilityTag,
          count: 1,
          baseHp: bossHp,
          speed: tpl.speed * speedCapMult,
          armor: bossArmor,
          dodgeRate: tpl.dodgeRate,
          regenPerSec: Math.round(bossHp * tpl.regenRatio),
          bounty: Math.round((95 + Math.min(300, wave)) * bountyScale),
          radius: 29
        }
      ]
    };
  }

  // ==================== 3.5 每逢 5/15/25... 关：五关先锋统领潮（破除前几关流失，提前制造小高潮与秘宝掉落！） ====================
  if (wave % 10 === 5) {
    const waveElem = CYCLE_ELEMENTS[(wave - 1) % CYCLE_ELEMENTS.length];
    const swarmCnt = Math.min(36, 16 + Math.floor(wave * 0.55));
    return {
      wave,
      title: `第 ${wave} 关 · 先锋统领【裂甲铁背狼骑】`,
      waveElementHint: `统领压阵【${ELEMENT_META[waveElem].short}】· 击破必赐镇妖秘宝！(${getWeaknessHint(waveElem)})`,
      isBossWave: false,
      bossRank: 'none',
      spawnInterval: 0.54,
      groups: [
        {
          name: '急先锋狼卒',
          hanzi: '狼',
          element: waveElem,
          trait: 'fast',
          bossRank: 'none',
          count: Math.ceil(swarmCnt * 0.6),
          baseHp: Math.round(hpBase * 0.88),
          speed: 0.088 * speedCapMult,
          armor: Math.min(55, 8 + Math.floor(wave * 0.14)),
          dodgeRate: 0.08,
          regenPerSec: 0,
          bounty: Math.round(6 * bountyScale),
          radius: 15
        },
        {
          name: '玄甲护卫',
          hanzi: '卫',
          element: 'metal',
          trait: 'armored',
          bossRank: 'none',
          count: Math.floor(swarmCnt * 0.4),
          baseHp: Math.round(hpBase * 1.25),
          speed: 0.064 * speedCapMult,
          armor: Math.min(78, 22 + Math.floor(wave * 0.16)),
          dodgeRate: 0,
          regenPerSec: 0,
          bounty: Math.round(7 * bountyScale),
          radius: 17
        },
        {
          name: '裂甲铁背统领',
          hanzi: '统',
          element: waveElem,
          trait: 'armored',
          bossRank: 'none',
          abilityTag: '五关先锋统领 · 击破赐秘宝',
          count: wave >= 35 ? 2 : 1,
          baseHp: Math.round(hpBase * 4.6),
          speed: 0.052 * speedCapMult,
          armor: Math.min(82, 26 + Math.floor(wave * 0.18)),
          dodgeRate: 0.06,
          regenPerSec: 0,
          bounty: Math.round(38 * bountyScale),
          radius: 23
        }
      ]
    };
  }

  // ==================== 4. 常规关卡（v5.0 浩荡集群妖潮，告别零星几个怪无割草爽感！） ====================
  const waveElem = CYCLE_ELEMENTS[(wave - 1) % CYCLE_ELEMENTS.length];
  const groups: WaveEnemyEntry[] = [];
  const totalCount = Math.min(52, 16 + Math.floor(wave * 0.72));

  if (wave === 1) {
    // 第 1 关三段式压迫感：前锋狼群(7) + 双翼疾蝠(8) + 巡山铁背狼头目(1+2护卫) = 18只！
    groups.push(
      {
        name: '巡山狼妖',
        hanzi: '狼',
        element: 'wind',
        trait: 'normal',
        bossRank: 'none',
        count: 7,
        baseHp: hpBase,
        speed: 0.068,
        armor: 0,
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: 5,
        radius: 16
      },
      {
        name: '紫翼风蝠',
        hanzi: '蝠',
        element: 'wind',
        trait: 'fast',
        bossRank: 'none',
        count: 8,
        baseHp: Math.round(hpBase * 0.82),
        speed: 0.088,
        armor: 0,
        dodgeRate: 0.05,
        regenPerSec: 0,
        bounty: 5,
        radius: 15
      },
      {
        name: '铁背狼头目',
        hanzi: '头',
        element: 'wind',
        trait: 'armored',
        bossRank: 'none',
        count: 2,
        baseHp: Math.round(hpBase * 2.8),
        speed: 0.055,
        armor: 12,
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: 14,
        radius: 21
      }
    );
  } else if (wave <= 4) {
    groups.push(
      {
        name: '巡山狼群',
        hanzi: '狼',
        element: waveElem,
        trait: 'normal',
        bossRank: 'none',
        count: Math.ceil(totalCount * 0.55),
        baseHp: hpBase,
        speed: 0.072,
        armor: wave * 4,
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: 5,
        radius: 16
      },
      {
        name: wave === 2 ? '玄甲尸卒' : '幻影风蝠',
        hanzi: wave === 2 ? '甲' : '蝠',
        element: wave === 2 ? 'metal' : 'wind',
        trait: wave === 2 ? 'armored' : 'fast',
        bossRank: 'none',
        count: Math.floor(totalCount * 0.45),
        baseHp: Math.round(hpBase * (wave === 2 ? 1.25 : 0.85)),
        speed: wave === 2 ? 0.058 : 0.096,
        armor: wave === 2 ? 18 : 4,
        dodgeRate: wave === 2 ? 0 : 0.1,
        regenPerSec: 0,
        bounty: 6,
        radius: wave === 2 ? 18 : 15
      }
    );
  } else if (wave % 3 === 1) {
    groups.push(
      {
        name: wave > 300 ? '太虚风魔' : '幻影风魅',
        hanzi: '魅',
        element: 'wind',
        trait: 'fast',
        bossRank: 'none',
        count: Math.ceil(totalCount * 0.55),
        baseHp: Math.round(hpBase * 0.75),
        speed: 0.115 * speedCapMult,
        armor: Math.min(45, 6 + Math.floor(wave * 0.06)),
        dodgeRate: Math.min(0.26, 0.1 + wave * 0.0015),
        regenPerSec: 0,
        bounty: Math.round(7 * bountyScale),
        radius: 15
      },
      {
        name: wave > 300 ? '仙陨魔卒' : '巡山妖卒',
        hanzi: '卒',
        element: waveElem,
        trait: 'normal',
        bossRank: 'none',
        count: Math.floor(totalCount * 0.45),
        baseHp: hpBase,
        speed: 0.072 * speedCapMult,
        armor: Math.min(65, Math.round(wave * 0.15)),
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: Math.round(6 * bountyScale),
        radius: 16
      }
    );
  } else if (wave % 3 === 2) {
    groups.push(
      {
        name: wave > 300 ? '不朽金甲卫' : '玄甲尸卫',
        hanzi: '甲',
        element: 'metal',
        trait: 'armored',
        bossRank: 'none',
        count: Math.ceil(totalCount * 0.55),
        baseHp: Math.round(hpBase * 1.25),
        speed: 0.056 * speedCapMult,
        armor: Math.min(90, 22 + Math.round(wave * 0.18)),
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: Math.round(8 * bountyScale),
        radius: 18
      },
      {
        name: '分裂蛊妖',
        hanzi: '蛊',
        element: waveElem,
        trait: 'splitter',
        bossRank: 'none',
        count: Math.floor(totalCount * 0.45),
        baseHp: Math.round(hpBase * 0.9),
        speed: 0.074 * speedCapMult,
        armor: Math.min(45, 10 + Math.floor(wave * 0.08)),
        dodgeRate: 0.05,
        regenPerSec: 0,
        bounty: Math.round(7 * bountyScale),
        radius: 17
      }
    );
  } else {
    groups.push(
      {
        name: '子母妖魔',
        hanzi: '孽',
        element: waveElem,
        trait: 'splitter',
        bossRank: 'none',
        count: Math.ceil(totalCount * 0.5),
        baseHp: hpBase,
        speed: 0.078 * speedCapMult,
        armor: Math.min(68, Math.round(wave * 0.16)),
        dodgeRate: 0.06,
        regenPerSec: 0,
        bounty: Math.round(8 * bountyScale),
        radius: 17
      },
      {
        name: '疾风剑魅',
        hanzi: '影',
        element: waveElem,
        trait: 'fast',
        bossRank: 'none',
        count: Math.floor(totalCount * 0.5),
        baseHp: Math.round(hpBase * 0.82),
        speed: 0.118 * speedCapMult,
        armor: Math.min(48, 12 + Math.floor(wave * 0.08)),
        dodgeRate: Math.min(0.26, 0.12 + wave * 0.0015),
        regenPerSec: 0,
        bounty: Math.round(8 * bountyScale),
        radius: 15
      }
    );
  }

  return {
    wave,
    title:
      wave <= 300
        ? `凡界天劫 · 第 ${wave} 关`
        : wave <= 750
          ? `仙界天劫 · 第 ${wave} 重天`
          : `洪荒圣劫 · 第 ${wave} 纪元`,
    waveElementHint:
      wave <= 5
        ? `妖潮属性：${ELEMENT_META[waveElem].short} · 合成升阶备战第10关妖将`
        : `本关主属【${ELEMENT_META[waveElem].short}】· ${getWeaknessHint(waveElem)}`,
    isBossWave: false,
    bossRank: 'none',
    spawnInterval: Math.max(0.24, 0.68 - Math.min(60, wave) * 0.006),
    groups
  };
}
