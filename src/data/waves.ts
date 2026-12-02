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

/** 护甲减伤公式（支持攻击方穿甲率 armorPen 0..1） */
export function applyArmorDamage(rawAtk: number, armor: number, armorPen = 0): number {
  const effectiveArmor = Math.max(0, armor * (1 - Math.min(0.85, armorPen)));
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

/** 4 大十关轮替镇关妖将（10/20/30/40 及 60/70/80/90 关复用进阶） */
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
    abilityTag: '厚皮28甲 · 轻微闪避8%'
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
    abilityTag: '疾速突袭 · 闪避18% · 护甲36'
  }
];

const CYCLE_ELEMENTS: ElementType[] = ['wind', 'metal', 'ice', 'fire', 'thunder'];

/**
 * 百关渡劫波次生成器：
 * - 每 10 关（10/20/30/40/60/70/80/90...）登场一只【镇关小 Boss】
 * - 第 50 关登场大 Boss【赤焰焚天魔尊】
 * - 第 100 关登场终极大 Boss【九幽太古妖皇】（100 关后每 50 关轮回太古大劫）
 */
export function getWaveDefinition(wave: number): WaveDefinition {
  // 三段式平滑修仙难度曲线（精准匹配 Lv.1~9 鸿蒙神字 + 18 重境界 + 丹火淬阵，告别 200 关后天文数字锁死！）
  let stageMult = 1;
  if (wave > 100 && wave <= 300) {
    stageMult = Math.pow(1.036, wave - 100);
  } else if (wave > 300) {
    stageMult = Math.pow(1.036, 200) * Math.pow(1.011, Math.min(1200, wave - 300));
  }
  const speedCapMult = wave > 50 ? Math.min(1.65, 1 + (wave - 50) * 0.006) : 1;
  const effWave = Math.min(120, wave);
  const hpBase = Math.round((28 + effWave * 16 + Math.pow(effWave, 1.78) * 2.7) * stageMult);

  // ==================== 1. 第 100 关（及 200/300...）终极大 Boss ====================
  if (wave % 100 === 0) {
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
          bounty: 14,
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
          bounty: 360,
          radius: 36
        }
      ]
    };
  }

  // ==================== 2. 第 50 关（及 150/250...）五十重天劫大 Boss ====================
  if (wave % 50 === 0) {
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
          bounty: 11,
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
          bounty: 240,
          radius: 34
        }
      ]
    };
  }

  // ==================== 3. 每 10 关（10/20/30/40/60/70/80/90）镇关小 Boss ====================
  if (wave % 10 === 0) {
    const idx = (Math.floor(wave / 10) - 1) % MINI_BOSS_ROSTER.length;
    const tpl = MINI_BOSS_ROSTER[idx];
    const tierScale = 1 + Math.floor(wave / 50) * 0.25;
    const bossHp = Math.round(hpBase * 10.5 * tierScale);
    const bossArmor = Math.round(tpl.armor + wave * 0.4);

    return {
      wave,
      title: `第 ${wave} 关 · 妖将【${tpl.name}】`,
      waveElementHint: `${ELEMENT_META[tpl.element].name} · ${getWeaknessHint(tpl.element)}`,
      isBossWave: true,
      bossRank: 'mini',
      spawnInterval: 0.88,
      groups: [
        {
          name: '护卫妖兵',
          hanzi: '卫',
          element: tpl.element,
          trait: 'normal',
          bossRank: 'none',
          count: Math.min(12, 6 + Math.floor(wave / 10)),
          baseHp: Math.round(hpBase * 0.88),
          speed: 0.075 * speedCapMult,
          armor: Math.round(wave * 0.4),
          dodgeRate: tpl.dodgeRate * 0.5,
          regenPerSec: 0,
          bounty: 8,
          radius: 15
        },
        {
          name: wave > 50 ? `真·${tpl.name}` : tpl.name,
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
          bounty: 95 + wave,
          radius: 29
        }
      ]
    };
  }

  // ==================== 4. 常规关卡（带明确五灵属性与闪避/护甲词条） ====================
  const waveElem = CYCLE_ELEMENTS[(wave - 1) % CYCLE_ELEMENTS.length];
  const groups: WaveEnemyEntry[] = [];
  const totalCount = Math.min(26, 6 + Math.floor(wave * 0.45));

  if (wave <= 5) {
    groups.push({
      name: '山野小妖',
      hanzi: '妖',
      element: waveElem,
      trait: 'normal',
      bossRank: 'none',
      count: totalCount,
      baseHp: hpBase,
      speed: 0.068,
      armor: 0,
      dodgeRate: 0,
      regenPerSec: 0,
      bounty: 6,
      radius: 16
    });
  } else if (wave % 3 === 1) {
    // 疾风高闪避波次
    groups.push(
      {
        name: '幻影风魅',
        hanzi: '魅',
        element: 'wind',
        trait: 'fast',
        bossRank: 'none',
        count: Math.ceil(totalCount * 0.55),
        baseHp: Math.round(hpBase * 0.75),
        speed: 0.115 * speedCapMult,
        armor: 6,
        dodgeRate: Math.min(0.24, 0.1 + wave * 0.002),
        regenPerSec: 0,
        bounty: 7,
        radius: 15
      },
      {
        name: '巡山妖卒',
        hanzi: '卒',
        element: waveElem,
        trait: 'normal',
        bossRank: 'none',
        count: Math.floor(totalCount * 0.45),
        baseHp: hpBase,
        speed: 0.072 * speedCapMult,
        armor: Math.round(wave * 0.5),
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: 6,
        radius: 16
      }
    );
  } else if (wave % 3 === 2) {
    // 重甲抗暴波次
    groups.push(
      {
        name: '玄甲尸卫',
        hanzi: '甲',
        element: 'metal',
        trait: 'armored',
        bossRank: 'none',
        count: Math.ceil(totalCount * 0.55),
        baseHp: Math.round(hpBase * 1.25),
        speed: 0.056 * speedCapMult,
        armor: Math.min(80, 22 + Math.round(wave * 0.7)),
        dodgeRate: 0,
        regenPerSec: 0,
        bounty: 8,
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
        armor: 10,
        dodgeRate: 0.05,
        regenPerSec: 0,
        bounty: 7,
        radius: 17
      }
    );
  } else {
    // 混合精锐波次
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
        armor: Math.round(wave * 0.55),
        dodgeRate: 0.06,
        regenPerSec: 0,
        bounty: 8,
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
        armor: 12,
        dodgeRate: Math.min(0.25, 0.12 + wave * 0.002),
        regenPerSec: 0,
        bounty: 8,
        radius: 15
      }
    );
  }

  return {
    wave,
    title:
      wave <= 300
        ? `凡界天劫 · 第 ${wave} 关`
        : `仙界无尽 · 第 ${wave} 重天`,
    waveElementHint:
      wave <= 5
        ? `妖潮属性：${ELEMENT_META[waveElem].short} · 合成升阶备战第10关妖将`
        : `本关主属【${ELEMENT_META[waveElem].short}】· ${getWeaknessHint(waveElem)}`,
    isBossWave: false,
    bossRank: 'none',
    spawnInterval: Math.max(0.36, 1.04 - Math.min(60, wave) * 0.009),
    groups
  };
}
