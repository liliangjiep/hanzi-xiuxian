import { SoundEngine } from '../audio/SoundEngine';
import { BALANCE_CONSTANTS } from '../config/featureFlags';
import {
  getRecommendedRealmIndexForWave,
  PROGRESSION_CONFIG
} from '../config/progressionLimits';
import { ALL_CHARS_MAP, getActiveDrawPool, getCharPanelAtk } from '../data/chars';
import {
  computeElementResonances,
  ELEMENT_META,
  ElementResonanceBonus,
  getElementCounterResult,
  getWeaknessHint
} from '../data/elements';
import { getLitIdioms, isProtectedFromAutoMerge } from '../data/idioms';
import { TIER_STYLES, MAX_TILE_TIER } from '../data/palette';
import {
  getSpellCooldownSec,
  getSpellLevelMult,
  IMMORTAL_SPELLS,
  IMMORTAL_SPELLS_MAP,
  resolveSpellEvolution,
  SpellEvolutionStage,
  SpellId
} from '../data/spells';
import {
  getStageBiome,
  getTaihuangTopology,
  samplePolylinePath,
  StageBiomeConfig,
  TaihuangMapTopology
} from '../data/stageMaps';
import { getRealmStage } from '../data/talents';
import { applyArmorDamage, getWaveDefinition, WaveEnemyEntry } from '../data/waves';
import { resolveMobSpriteKey } from '../render/AssetLoader';
import { VisualEvent } from './BattleSession';
import { FurnaceSystem } from './FurnaceSystem';
import { createTileUid } from './GridBoard';
import { buildSmartBrushChoices, HanziMergeRule } from './MergeSystem';
import { SeededRng } from './rng';
import { SaveSystem } from './SaveSystem';
import { BoardCell, BossRank, BossSpriteKey, ElementType, IdiomConfig, MobSpriteKey, TileInstance } from './types';

/**
 * 九曲盘山古道 8 个关键折点（归一化战场坐标 0..1）：
 * 起点 [0] 北冥魔渊裂隙 (0.09, 0.08) -> 三折蜿蜒盘山路 -> 终点 [7] 护宗山门紫金炉 (0.14, 0.90)
 */
export const TAIHUANG_PATH_POINTS: ReadonlyArray<[number, number]> = [
  [0.09, 0.08], // [0] 魔渊出生点
  [0.89, 0.08], // [1] 第一折东崖
  [0.89, 0.35], // [2] 咽喉隘口一
  [0.11, 0.35], // [3] 第二折盘龙西湾
  [0.11, 0.62], // [4] 咽喉隘口二
  [0.89, 0.62], // [5] 第三折诛邪东台
  [0.89, 0.90], // [6] 咽喉隘口三
  [0.15, 0.90]  // [7] 护宗山门终点（漏怪撞击此处扣血！）
];

const SEGMENT_LENGTHS: number[] = [];
let TOTAL_PATH_LEN = 0;
for (let i = 0; i < TAIHUANG_PATH_POINTS.length - 1; i++) {
  const [x1, y1] = TAIHUANG_PATH_POINTS[i];
  const [x2, y2] = TAIHUANG_PATH_POINTS[i + 1];
  const len = Math.hypot(x2 - x1, y2 - y1);
  SEGMENT_LENGTHS.push(len);
  TOTAL_PATH_LEN += len;
}

/** 将归一化路程 0..1 转换为战场坐标 [x, y] */
export function sampleTaihuangPath(dist01: number): [number, number] {
  const clamped = Math.max(0, Math.min(1, dist01));
  let target = clamped * TOTAL_PATH_LEN;
  for (let i = 0; i < SEGMENT_LENGTHS.length; i++) {
    const seg = SEGMENT_LENGTHS[i];
    if (target <= seg || i === SEGMENT_LENGTHS.length - 1) {
      const t = seg > 0 ? target / seg : 0;
      const [x1, y1] = TAIHUANG_PATH_POINTS[i];
      const [x2, y2] = TAIHUANG_PATH_POINTS[i + 1];
      return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    }
    target -= seg;
  }
  return TAIHUANG_PATH_POINTS[TAIHUANG_PATH_POINTS.length - 1];
}

export interface TaihuangPad {
  index: number;
  row: number; // 0, 1, 2 三条高台夹道带 (y = 0.215, 0.485, 0.760)
  col: number; // 0..5 共 6 列 -> 18 座灵脉阵台
  x: number;
  y: number;
  unlocked: boolean;
  isChokepoint: boolean; // 靠近左右弯道咽喉的近战黄金拦截位（拦截+1 & 顺劈+20%）
  isHighland: boolean; // 中路高台灵峰（远程射程+25% & 攻速+15%）
  veinBuff?: 'speed' | 'power'; // 乾坤灵铲挖出的聚灵阵眼
  tile: TileInstance | null;
  castAnimTimer: number;
  slowDebuffTimer: number; // 受玄冰冥龟寒雾影响时攻速降低
  stunDebuffTimer: number; // 受裂山熊王咆哮影响时短暂眩晕
}

export type BossSpecialKind =
  | 'none'
  | 'roar_stun'     // 撼地熊王：重甲 + 周期震晕周围近战阵台
  | 'shadow_split'  // 魅影妖狐/鲲鹏：高闪避 + 半血分裂3只高速魅影偷家
  | 'frost_aura'    // 玄冰冥龟：寒域降低周围阵台攻速 + 冰甲
  | 'blood_regen'   // 赤焰魔尊：高频业火回血（需冰/劫/魂封疗）
  | 'sword_seal'    // 紫微堕仙剑帝：周期剑气封印1座阵台1.8秒
  | 'five_phase';   // 太古妖皇/鸿蒙魔祖：每12秒轮转五灵护体弱点

export interface PathMonster {
  id: string;
  name: string;
  hanzi: string;
  element: ElementType;
  isBoss: boolean;
  bossRank: BossRank;
  bossSprite?: BossSpriteKey;
  mobSpriteKey?: MobSpriteKey;
  bossSpecial: BossSpecialKind;
  specialTimer: number;
  splitTriggered: boolean;
  abilityTag: string;

  pathIdx: number; // v5.0 所属路线索引（支持双魔渊夹击或双龙分流守双门！）
  dirX: number; // 实时水平朝向，用于怪物立绘左右翻转
  isFlying: boolean; // 御风冥蝠低空飞掠特性（无视普通地面近战阻挡，逼迫配置远程防空！）
  dist: number; // 0 (魔渊起点) -> 1.0 (撞击护宗山门终点！)
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number; // 归一化每秒行进路程 (如 0.042 代表约24秒走完全程)
  armor: number;
  dodgeRate: number;
  regenPerSec: number;
  bounty: number;
  gateDmgRatio: number; // 按山门最大血量百分比结算撞门伤害

  blockedByPadIdx: number | null; // 被哪座阵台的近战弟子正面截停肉搏中！
  bossBlockTimer: number; // Boss 与当前近战阵台交锋累计时长（满阈值即震退破障继续推进，杜绝单阵台无限卡死）
  brokenPadIds: number[]; // 本次行进已被该 Boss 震破过阻挡的阵台索引，需后续弯道近战接力阻截
  ccImmuneTimer: number; // 控制霸体冷却，防止劫字出生点无限永冻死锁！
  stunTimer: number;
  freezeTimer: number;
  slowTimer: number;
  burnTimer: number;
  burnDps: number;
  hitFlash: number;
}

export interface TaihuangSpellFx {
  kind: 'melee_cleave' | 'sword_beam' | 'fire_orb' | 'ice_shard' | 'wind_arrow' | 'ground_fire' | 'shockwave';
  x: number;
  y: number;
  tx: number;
  ty: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

let thMonsterSeq = 1;

/**
 * 判断某汉字角色在太荒九曲阵中是否属于【近战下场阻挡+顺劈】定位
 */
export function isTaihuangMeleeChar(charKey: string): boolean {
  return (
    charKey === 'dun' ||
    charKey === 'jian' ||
    charKey === 'zhan' ||
    charKey === 'fusion_lu' ||
    charKey === 'fusion_lian' ||
    charKey === 'wildcard_dao'
  );
}

/**
 * 模式三 V3.1 彻底重做：【太荒迷阵 · 1500 关九曲仙途塔防】
 * - 废除无限跑圈：北冥魔渊起点 -> 九曲盘山道 -> 护宗山门终点（漏怪撞击山门扣血，归零破阵！）；
 * - 100% 复用《下山镇妖》八字 + 六大融合 + 四字神通 + 五灵克制 + 暴击/闪避/穿甲 + 属性图鉴；
 * - 18 座灵脉阵台具象为微缩 3D 玉雕小人：近战驻守弯道【真截停阻挡 2~5 怪 + 半月刀光顺劈】，远程高台跨弯道施法；
 * - 1~1500 关差异化五灵词缀妖王，支持仙鹤补给福利、传书复活与结算双倍修为预留！
 */
export class TaihuangSession {
  public stage = 1;
  public waveTitle = '太荒迷阵 · 第 1 关';
  public waveElementHint = '';
  public bossWarningText = '';
  public isBossStage = false;

  public rng = new SeededRng(Date.now());
  public mergeRule = new HanziMergeRule();
  public furnace = new FurnaceSystem(); // 终点护宗山门丹炉（含护盾、金身兜底）

  public pads: TaihuangPad[] = [];
  public monsters: PathMonster[] = [];
  public spellFx: TaihuangSpellFx[] = [];
  public visualEvents: VisualEvent[] = [];

  private spawnQueue: Array<WaveEnemyEntry & { bossSpecial: BossSpecialKind }> = [];
  private spawnTimer = 0.4;
  private spawnInterval = 0.65;

  public activeIdioms: IdiomConfig[] = [];
  public idiomCooldown = 12;

  public spiritStones = 140;
  public drawCount = 0;
  public meltProgress = 0;
  public brushCount = 1;
  public temperLevel = 0; // 局内【灵石淬阵】无限成长等级
  public soulHarvestStacks = 0; // 【魂】字本局噬魂增伤层数
  public waveElapsedSec = 0;
  public isWaveEnraged = false;
  public supplyUsedInRun = false; // 局内仙鹤福利补给（每局可选领1次）

  public speedScale: 1 | 2 = 1;
  public paused = false;

  // 灵笔改字三选一状态
  public selectingBrushTarget = false;
  public brushTargetPad: TaihuangPad | null = null;
  public brushChoices: string[] | null = null;
  public inspectedPad: TaihuangPad | null = null;

  public pendingRevivePrompt = false;
  public reviveUsed = false;
  public ended = false;
  public victory = false;
  public stagesClearedThisRun = 0;
  public earnedCultivation = 0;
  public welfareBonusClaimed = false;
  public summaryText = '';

  constructor(
    private readonly save: SaveSystem,
    private readonly sound: SoundEngine
  ) {}

  public spellCooldowns: Record<SpellId, number> = {
    spell_thunder: 0,
    spell_frost: 0,
    spell_aegis: 0,
    spell_domain: 0
  };
  public spellGcdTimer = 0;
  public domainBuffTimer = 0;
  public domainSpeedBonus = 0;
  public domainDmgBonus = 0;
  public shovelCount = 1;
  public wavePreviewTimer = 0;
  public wavePreviewElement: ElementType = 'metal';
  public elementResonance: ElementResonanceBonus = computeElementResonances([]);

  // v5.0 1~1500 关每 10 关切换地图拓扑 + 每 30 关切换秘境地貌 + 弯道【断龙落石闸】机关
  public currentTopology: TaihuangMapTopology = getTaihuangTopology(1);
  public currentBiome: StageBiomeConfig = getStageBiome(1);
  public trapCooldown = 0;
  public readonly trapMaxCd = 16;
  public stageShiftBannerTimer = 0;
  public stageShiftBannerText = '';
  private spawnPathCursor = 0;

  startRun(startStageOverride?: number): void {
    const startStage = Math.max(
      1,
      Math.min(PROGRESSION_CONFIG.maxStage, startStageOverride ?? this.save.getTaihuangStartStage())
    );
    this.rng = new SeededRng((Date.now() ^ (startStage * 0x9e3779b9)) >>> 0);
    this.spellCooldowns = {
      spell_thunder: 0,
      spell_frost: 0,
      spell_aegis: 0,
      spell_domain: 0
    };
    this.spellGcdTimer = 0;
    this.domainBuffTimer = 0;
    this.domainSpeedBonus = 0;
    this.domainDmgBonus = 0;
    this.shovelCount = 1;
    this.trapCooldown = 0;
    this.stageShiftBannerTimer = 0;
    this.spawnPathCursor = 0;

    const tal = this.save.data.talents;
    const realm = getRealmStage(this.save.data.realmIndex);
    const preBuffs = this.save.consumePreRunShopBuffs();

    this.currentTopology = getTaihuangTopology(startStage);
    this.currentBiome = getStageBiome(startStage);

    // v5.0 第 1 关仅解锁 6 座核心关隘石台（还原《赵云与阿斗》谨慎扩建防线乐趣！高关起跳自动按关数补开）
    const extraUnlocks = startStage > 1 ? Math.min(12, Math.floor((startStage - 1) / 4)) : 0;
    const initSet = new Set<number>(this.currentTopology.initialUnlockedIndices);
    for (let idx = 0; idx < 18 && initSet.size < 6 + extraUnlocks; idx++) {
      initSet.add(idx);
    }

    this.pads = this.currentTopology.pads.map((bp, idx) => ({
      index: idx,
      row: Math.floor(idx / 6),
      col: idx % 6,
      x: bp.x,
      y: bp.y,
      unlocked: preBuffs.hasUnlockGrid || initSet.has(idx),
      isChokepoint: bp.isChokepoint,
      isHighland: bp.isHighland,
      tile: null,
      castAnimTimer: 0,
      slowDebuffTimer: 0,
      stunDebuffTimer: 0
    }));

    const maxGateHp = Math.round(
      (110 + tal.hulu * 20 + realm.hpBonusFlat) * (1 + tal.hulu * 0.025)
    );
    this.furnace.reset(maxGateHp, preBuffs.extraAegis);
    if (preBuffs.hasFurnacePill) {
      this.furnace.addShield(Math.round(maxGateHp * 0.6));
    }

    const stageBonusSpirit = startStage > 1 ? Math.min(5200, (startStage - 1) * 14) : 0;
    // 第 1 关开局灵石收紧为 82（可抽 3~4 次，配合杀怪赏金与落石剑闸步步为营）
    this.spiritStones =
      (startStage > 1 ? 130 : 82) + tal.juling * 12 + tal.ziqi * 12 + stageBonusSpirit;
    this.drawCount = 0;
    this.meltProgress = 0;
    this.brushCount = 1 + Math.floor(tal.danhuo / 10) + preBuffs.extraBrushes;
    this.temperLevel = startStage > 1 ? Math.min(20, Math.floor(startStage / 55)) : 0;
    this.soulHarvestStacks = 0;
    this.waveElapsedSec = 0;
    this.isWaveEnraged = false;
    this.supplyUsedInRun = false;

    this.monsters = [];
    this.spellFx = [];
    this.visualEvents = [];
    this.activeIdioms = [];
    this.idiomCooldown = BALANCE_CONSTANTS.IDIOM_GLOBAL_CD;

    this.speedScale = 1;
    this.paused = false;
    this.selectingBrushTarget = false;
    this.brushTargetPad = null;
    this.brushChoices = null;

    this.pendingRevivePrompt = false;
    this.reviveUsed = false;
    this.ended = false;
    this.victory = false;
    this.stagesClearedThisRun = 0;
    this.earnedCultivation = 0;
    this.welfareBonusClaimed = false;

    const unlockedPads = this.pads.filter((p) => p.unlocked);
    const initTier = startStage <= 15 ? 1 : Math.min(8, 1 + Math.floor(startStage / 95) + (startStage >= 30 ? 1 : 0));
    if (unlockedPads[0]) {
      this.spawnTileOnPad(unlockedPads[0], startStage >= 60 ? 'fusion_zhu' : 'jian', initTier);
    }
    if (unlockedPads[1]) {
      this.spawnTileOnPad(unlockedPads[1], startStage >= 60 ? 'fusion_jie' : 'lei', initTier);
    }
    if (startStage >= 30 && unlockedPads[2]) {
      this.spawnTileOnPad(unlockedPads[2], 'huo', Math.max(2, initTier - 1));
    }
    if (startStage >= 100 && unlockedPads[3]) {
      this.spawnTileOnPad(unlockedPads[3], 'zhen', Math.max(2, initTier - 1));
    }
    if (preBuffs.hasDaoSeed && unlockedPads[4]) {
      this.spawnTileOnPad(unlockedPads[4], 'wildcard_dao', 3);
    }
    this.inspectedPad = null;
    this.refreshIdioms();

    this.setupStage(startStage);
  }

  private spawnTileOnPad(pad: TaihuangPad, charKey: string, tier: number): void {
    pad.tile = {
      uid: createTileUid(),
      charKey,
      tier,
      attackCooldown: 0.35,
      produceTimer: 0,
      mergeAnimTimer: 0.3,
      blessSpeedBonus: 0
    };
  }

  /** 将 18 座阵台适配为 BoardCell[] 以无缝复用成语神通与灵笔智能推荐算法 */
  private asBoardCells(): BoardCell[] {
    return this.pads.map((p) => ({
      row: p.row,
      col: p.col,
      unlocked: p.unlocked,
      isFrontRow: p.isChokepoint,
      tile: p.tile
    }));
  }

  private refreshIdioms(): void {
    const prevIds = new Set(this.activeIdioms.map((i) => i.id));
    this.activeIdioms = getLitIdioms(this.asBoardCells());
    for (const idm of this.activeIdioms) {
      this.save.unlockEntry('idiom', idm.id);
      if (!prevIds.has(idm.id)) {
        this.save.addBountyProgress('idiom_trigger', 1);
      }
    }
    const elems: ElementType[] = [];
    for (const p of this.pads) {
      if (p.tile && ALL_CHARS_MAP[p.tile.charKey]) {
        elems.push(ALL_CHARS_MAP[p.tile.charKey].element);
      }
    }
    this.elementResonance = computeElementResonances(elems);
  }

  /** v4.2 太荒境界威压（高境压低境 +12%/境，上限 +100%） */
  getRealmSuppressionRatio(): number {
    const rec = getRecommendedRealmIndexForWave(this.stage);
    const diff = this.save.data.realmIndex - rec;
    return diff > 0 ? Math.min(1.0, diff * 0.12) : 0;
  }

  /** v4.2 太荒四大本命仙法实时状态 */
  getSpellRuntimeState(id: SpellId): {
    unlocked: boolean;
    level: number;
    evo: SpellEvolutionStage;
    cdLeft: number;
    maxCd: number;
    ready: boolean;
  } {
    const level = this.save.getSpellLevel(id);
    const evo = resolveSpellEvolution(id, this.save.data.realmIndex);
    const maxCd = getSpellCooldownSec(id, Math.max(1, level));
    const cdLeft = Math.max(0, this.spellCooldowns[id] ?? 0);
    return {
      unlocked: level > 0,
      level,
      evo,
      cdLeft,
      maxCd,
      ready: level > 0 && cdLeft <= 0 && this.spellGcdTimer <= 0
    };
  }

  /** v4.2 太荒施放四大本命仙法 */
  castImmortalSpell(id: SpellId): boolean {
    if (this.ended || this.paused || this.pendingRevivePrompt) return false;
    const st = this.getSpellRuntimeState(id);
    if (!st.ready) return false;
    this.spellCooldowns[id] = st.maxCd;
    this.spellGcdTimer = PROGRESSION_CONFIG.spellGlobalCooldownSec;

    const evo = st.evo;
    const lvMult = getSpellLevelMult(st.level);
    const realm = getRealmStage(this.save.data.realmIndex);
    const tal = this.save.data.talents;
    const globalAtk = (1 + realm.atkBonusRatio) * (1 + tal.jianxin * 0.04) * (1 + this.temperLevel * 0.18);
    let boardAtk = 45;
    for (const p of this.pads) {
      if (p.tile && ALL_CHARS_MAP[p.tile.charKey]) {
        boardAtk += getCharPanelAtk(p.tile.charKey, p.tile.tier) * globalAtk;
      }
    }
    this.sound.playUltimateChord();

    if (id === 'spell_thunder') {
      const cap = boardAtk * 18;
      for (const m of this.monsters) {
        const pct = m.isBoss && evo.extraValue > 0 ? Math.min(cap, m.hp * evo.extraValue) : 0;
        m.hp -= Math.round(boardAtk * evo.powerScale * lvMult + pct);
        m.hitFlash = 0.14;
        if (evo.stage >= 4) this.applyFreezeWithImmunity(m, 1.2);
      }
    } else if (id === 'spell_frost') {
      for (const m of this.monsters) {
        this.applyFreezeWithImmunity(m, evo.secondaryValue);
        m.slowTimer = Math.max(m.slowTimer, evo.extraValue);
        if (evo.stage >= 5) m.dodgeRate = 0;
        m.hp -= Math.round(boardAtk * evo.powerScale * lvMult);
        m.hitFlash = 0.12;
      }
    } else if (id === 'spell_aegis') {
      this.furnace.healByMaxRatio(Math.min(0.65, evo.powerScale));
      this.furnace.addShield(Math.round(this.furnace.maxHp * Math.min(0.85, evo.secondaryValue)));
      for (const p of this.pads) {
        p.stunDebuffTimer = 0;
        p.slowDebuffTimer = 0;
        if (p.tile) p.tile.sealedTimer = 0;
      }
      if (evo.stage >= 5) {
        for (const m of this.monsters) {
          m.hp -= Math.round(boardAtk * evo.extraValue * lvMult);
        }
      }
    } else if (id === 'spell_domain') {
      this.domainBuffTimer = evo.extraValue;
      this.domainSpeedBonus = evo.powerScale;
      this.domainDmgBonus = evo.secondaryValue;
      if (evo.stage >= 6) this.spiritStones += 90;
    }

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.45,
      idiomName: `仙法·${evo.name}`,
      color: evo.color
    });
    return true;
  }

  getDrawCost(): number {
    return Math.min(62, 20 + 2 * this.drawCount);
  }

  /** 获取当前【灵石淬阵】费用（彻底解决太荒后期百万溢出灵石无处可用的问题！） */
  getTemperCost(): number {
    return Math.round(220 * Math.pow(1.42, this.temperLevel));
  }

  temperArrayWithSpirit(): boolean {
    if (this.ended || this.pendingRevivePrompt) return false;
    const cost = this.getTemperCost();
    if (this.spiritStones < cost) return false;
    this.spiritStones -= cost;
    this.temperLevel += 1;
    this.furnace.addShield(Math.round(this.furnace.maxHp * 0.22));
    this.sound.playMerge(true);
    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.35,
      text: `灵石淬阵 Lv.${this.temperLevel} · 全阵伤+${this.temperLevel * 18}%！`,
      color: '#D97706'
    });
    return true;
  }

  /** 施放【鸿蒙升阶神石】：直升选中或最高阶 <Lv.9 阵台 1 阶！ */
  useAscendStone(): boolean {
    if (this.ended) return false;
    const candidates = this.pads
      .filter((p) => p.tile && p.tile.tier < MAX_TILE_TIER)
      .sort((a, b) => b.tile!.tier - a.tile!.tier);
    if (candidates.length === 0) return false;
    if (!this.save.consumeAscendStone()) return false;

    const target =
      this.inspectedPad?.tile && this.inspectedPad.tile.tier < MAX_TILE_TIER
        ? this.inspectedPad
        : candidates[0];
    target.tile!.tier += 1;
    target.tile!.mergeAnimTimer = 0.42;
    this.inspectedPad = target;
    this.sound.playUltimateChord();
    const cfg = ALL_CHARS_MAP[target.tile!.charKey];
    this.visualEvents.push({
      kind: 'float_text',
      x: target.x,
      y: Math.max(0.08, target.y - 0.05),
      text: `神石点化【${cfg?.hanzi ?? '字'}】升至 Lv.${target.tile!.tier}！`,
      color: '#D97706'
    });
    return true;
  }

  private applyFreezeWithImmunity(m: PathMonster, rawDur: number): void {
    if (this.isWaveEnraged) return;
    if (m.ccImmuneTimer > 0) {
      m.slowTimer = Math.max(m.slowTimer, 1.5);
      return;
    }
    const dur = m.isBoss ? rawDur * 0.45 : rawDur;
    m.freezeTimer = Math.max(m.freezeTimer, dur);
    m.ccImmuneTimer = dur + (m.isBoss ? 3.8 : 2.6);
  }

  unlockPadWithSpirit(pad: TaihuangPad): boolean {
    if (pad.unlocked) return false;
    // v4.2 优先消耗【乾坤灵铲】开阵台，并有 30% 概率挖出聚灵阵眼或灵石矿！
    if (this.shovelCount > 0) {
      this.shovelCount -= 1;
      pad.unlocked = true;
      const roll = this.rng.next();
      if (roll < 0.3) {
        pad.veinBuff = this.rng.next() < 0.5 ? 'power' : 'speed';
        this.visualEvents.push({
          kind: 'float_text',
          x: pad.x,
          y: pad.y - 0.04,
          text: pad.veinBuff === 'power' ? '挖出聚灵阵眼(+25%伤)!' : '挖出疾风阵眼(+25%速)!',
          color: '#D97706'
        });
      } else if (roll < 0.5) {
        this.spiritStones += 70;
        this.visualEvents.push({
          kind: 'float_text',
          x: pad.x,
          y: pad.y - 0.04,
          text: '挖出灵石矿 +70',
          color: '#D97706'
        });
      }
      this.sound.playMerge(false);
      return true;
    }
    if (this.spiritStones < BALANCE_CONSTANTS.UNLOCK_CELL_COST) return false;
    this.spiritStones -= BALANCE_CONSTANTS.UNLOCK_CELL_COST;
    pad.unlocked = true;
    this.sound.playMerge(false);
    return true;
  }

  summonDisciple(): boolean {
    if (this.ended || this.pendingRevivePrompt) return false;
    const cost = this.getDrawCost();
    if (this.spiritStones < cost) return false;
    const empties = this.pads.filter((p) => p.unlocked && !p.tile);
    if (empties.length === 0) return false;

    this.spiritStones -= cost;
    this.drawCount += 1;
    const zaohuaRate = this.save.data.talents.zaohua * 0.014;
    const tier = this.rng.next() < zaohuaRate ? 2 : 1;
    const pool = getActiveDrawPool(this.save.data.unlockedChars, this.save.data.disabledSecretChars);
    const picked = this.rng.pick(pool);
    const slot = this.rng.pick(empties);
    this.spawnTileOnPad(slot, picked.key, tier);
    this.inspectedPad = slot;
    this.refreshIdioms();
    this.sound.playJadePlace();
    return true;
  }

  moveOrMergePad(from: TaihuangPad, to: TaihuangPad): boolean {
    if (!from.tile || from === to || !to.unlocked) return false;

    // 释放原阵台正在拦截的妖兽，由新位置重新接管
    for (const m of this.monsters) {
      if (m.blockedByPadIdx === from.index || m.blockedByPadIdx === to.index) {
        m.blockedByPadIdx = null;
      }
    }

    if (!to.tile) {
      to.tile = from.tile;
      from.tile = null;
      this.inspectedPad = to;
      this.refreshIdioms();
      this.sound.playJadePlace();
      return true;
    }

    const prev = this.mergeRule.previewMerge(
      from.tile,
      to.tile,
      this.save.data.unlockedChars
    );
    if (!prev.canMerge || !prev.resultCharKey || !prev.resultTier) {
      const tmp = to.tile;
      to.tile = from.tile;
      from.tile = tmp;
      this.inspectedPad = to;
      this.refreshIdioms();
      this.sound.playJadePlace();
      return true;
    }

    to.tile = {
      uid: createTileUid(),
      charKey: prev.resultCharKey,
      tier: prev.resultTier,
      attackCooldown: 0.25,
      produceTimer: 0,
      mergeAnimTimer: 0.38,
      blessSpeedBonus: 0
    };
    from.tile = null;
    this.inspectedPad = to;

    this.save.unlockEntry('char', prev.resultCharKey);
    if (prev.isFusion) {
      this.save.addBountyProgress('fusion_craft', 1);
    }
    this.refreshIdioms();
    this.sound.playMerge(Boolean(prev.isFusion));

    const cfg = ALL_CHARS_MAP[prev.resultCharKey];
    this.visualEvents.push({
      kind: 'explosion',
      x: to.x,
      y: to.y,
      radius: 0.12,
      color: cfg?.colorAccent ?? '#D97706'
    });
    this.visualEvents.push({
      kind: 'float_text',
      x: to.x,
      y: Math.max(0.08, to.y - 0.05),
      text: prev.isFusion ? `绝世合道【${cfg?.hanzi}】!` : `晋升 Lv.${prev.resultTier}【${cfg?.hanzi}】`,
      color: '#C83E37'
    });
    return true;
  }

  autoMergeTier1(): number {
    const cells = this.asBoardCells();
    const candidates = this.pads.filter(
      (p, idx) => p.tile && p.tile.tier === 1 && !isProtectedFromAutoMerge(cells[idx], cells)
    );
    const byKey = new Map<string, TaihuangPad[]>();
    for (const p of candidates) {
      const k = p.tile!.charKey;
      const arr = byKey.get(k) ?? [];
      arr.push(p);
      byKey.set(k, arr);
    }
    let merged = 0;
    for (const [, list] of byKey.entries()) {
      while (list.length >= 2) {
        const dst = list.shift()!;
        const src = list.shift()!;
        this.moveOrMergePad(src, dst);
        merged++;
      }
    }
    return merged;
  }

  meltPadTile(pad: TaihuangPad): boolean {
    if (!pad.tile) return false;
    // 严格防止返灵率超过 100% 产生无限抽→融永动机漏洞
    const refundRatio = Math.min(0.9, BALANCE_CONSTANTS.MELT_REFUND_RATIO + this.save.data.talents.danhuo * 0.008);
    const prevDrawCost = Math.max(
      BALANCE_CONSTANTS.DRAW_COST_BASE,
      this.getDrawCost() - BALANCE_CONSTANTS.DRAW_COST_STEP
    );
    const refund = Math.max(
      14,
      Math.floor(prevDrawCost * Math.pow(1.55, pad.tile.tier - 1) * refundRatio)
    );
    for (const m of this.monsters) {
      if (m.blockedByPadIdx === pad.index) m.blockedByPadIdx = null;
    }
    pad.tile = null;
    this.spiritStones += refund;
    this.meltProgress += 1;
    this.refreshIdioms();
    this.sound.playMelt();

    if (this.meltProgress >= BALANCE_CONSTANTS.MELT_DAO_THRESHOLD) {
      this.meltProgress -= BALANCE_CONSTANTS.MELT_DAO_THRESHOLD;
      const empty = this.pads.find((p) => p.unlocked && !p.tile);
      if (empty) {
        this.spawnTileOnPad(empty, 'wildcard_dao', 3);
        this.visualEvents.push({
          kind: 'float_text',
          x: empty.x,
          y: empty.y - 0.04,
          text: '丹满赐瑞兽【Lv.3 道麒麟】!',
          color: '#D97706'
        });
      } else {
        this.spiritStones += 90;
      }
    }
    return true;
  }

  openBrushOnPad(pad: TaihuangPad): boolean {
    if (this.brushCount <= 0 || !pad.tile) return false;
    const cfg = ALL_CHARS_MAP[pad.tile.charKey];
    if (!cfg || cfg.kind === 'wildcard' || cfg.kind === 'fusion') return false;
    this.brushTargetPad = pad;
    this.brushChoices = buildSmartBrushChoices(
      pad.tile,
      this.asBoardCells(),
      this.rng,
      this.save.data.unlockedChars,
      this.save.data.disabledSecretChars
    );
    this.selectingBrushTarget = false;
    this.sound.playClick();
    return true;
  }

  applyBrushChoice(charKey: string): boolean {
    if (!this.brushTargetPad?.tile || this.brushCount <= 0) return false;
    this.brushTargetPad.tile.charKey = charKey;
    this.brushTargetPad.tile.mergeAnimTimer = 0.35;
    this.brushCount -= 1;
    this.brushTargetPad = null;
    this.brushChoices = null;
    this.refreshIdioms();
    this.sound.playMerge(false);
    return true;
  }

  /** 局内仙鹤赐灵福利（预留 BOSS_SPIRIT_PACK 广告位，每局自愿点1次救场） */
  grantSpiritSupplyWelfare(isAdVideo: boolean): void {
    if (this.supplyUsedInRun) return;
    this.supplyUsedInRun = true;
    const bonusSpirit = isAdVideo ? 150 : 95;
    this.spiritStones += bonusSpirit;
    const empty = this.pads.find((p) => p.unlocked && !p.tile);
    if (empty) {
      const pool = getActiveDrawPool(this.save.data.unlockedChars, this.save.data.disabledSecretChars);
      this.spawnTileOnPad(empty, isAdVideo ? 'wildcard_dao' : this.rng.pick(pool).key, 2);
      this.refreshIdioms();
    }
    this.sound.playUltimateChord();
    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.3,
      text: `仙鹤赐灵 +${bonusSpirit}灵石！`,
      color: '#D97706'
    });
  }

  castThunderTalisman(): boolean {
    if (this.ended || !this.save.consumeThunderTalisman()) return false;
    this.sound.playUltimateChord();
    let totalAtk = 50;
    for (const p of this.pads) {
      if (p.tile && ALL_CHARS_MAP[p.tile.charKey]) {
        totalAtk += getCharPanelAtk(p.tile.charKey, p.tile.tier);
      }
    }
    const mult = 1 + getRealmStage(this.save.data.realmIndex).atkBonusRatio + this.temperLevel * 0.18;
    for (const m of this.monsters) {
      const pct = m.maxHp * (m.isBoss ? 0.15 : 0.35);
      const raw = pct + totalAtk * mult * (m.isBoss ? 2.8 : 4.5);
      m.hp -= Math.round(raw);
      if (!this.isWaveEnraged) m.stunTimer = Math.max(m.stunTimer, 2.8);
      m.hitFlash = 0.15;
    }
    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.45,
      idiomName: '紫霄神雷破魔',
      color: '#7C3AED'
    });
    return true;
  }

  executeRevive(): void {
    if (!this.pendingRevivePrompt || this.reviveUsed) return;
    this.pendingRevivePrompt = false;
    this.reviveUsed = true;
    this.furnace.hp = Math.max(1, Math.round(this.furnace.maxHp * 0.65));
    this.furnace.addShield(Math.round(this.furnace.maxHp * 0.35));
    this.furnace.invulnTimer = 3.5;
    this.sound.playUltimateChord();

    // 震灭冲到山门附近的普通妖兽，并将存活妖王震退回盘山道中段冰封 3 秒！
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      m.blockedByPadIdx = null;
      if (!m.isBoss && m.dist > 0.52) {
        this.monsters.splice(i, 1);
      } else {
        m.dist = Math.max(0.15, m.dist - 0.38);
        const [nx, ny] = sampleTaihuangPath(m.dist);
        m.x = nx;
        m.y = ny;
        m.freezeTimer = 3.0;
      }
    }
    const empty = this.pads.find((p) => p.unlocked && !p.tile);
    if (empty) {
      this.spawnTileOnPad(empty, 'wildcard_dao', 3);
    } else {
      this.spiritStones += 110;
    }
    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.45,
      idiomName: '道友助阵·山门重铸',
      color: '#2F9E77'
    });
  }

  declineRevive(): void {
    this.pendingRevivePrompt = false;
    this.furnace.hp = 0;
    this.settleAndEnd(false, `太荒第 ${this.stage} 关妖潮破门，带回镇魔修为`);
  }

  /** 主动归宗结算（保留当前已推进的最高关卡进度并发放修为） */
  settleAndExitNow(): void {
    if (this.ended) return;
    this.settleAndEnd(this.stagesClearedThisRun > 0, `成功镇守至太荒第 ${this.stage} 关，凯旋归宗！`);
  }

  /** v5.0 触发弯道【断龙落石闸】机关：对所有咽喉陷阱点降下滚木巨剑，轰飞怪群并眩晕 1.6 秒！ */
  castRockfallTrap(): boolean {
    if (this.ended || this.trapCooldown > 0 || this.monsters.length === 0) return false;
    this.trapCooldown = this.trapMaxCd;
    this.sound.playCombatSfx('trap_boom');

    let hitCount = 0;
    for (const [tx, ty] of this.currentTopology.trapPoints) {
      this.spellFx.push({
        kind: 'shockwave',
        x: tx,
        y: ty,
        tx,
        ty,
        radius: 0.23,
        color: '#B45309',
        life: 0.42,
        maxLife: 0.42
      });
      this.visualEvents.push({
        kind: 'explosion',
        x: tx,
        y: ty,
        radius: 0.22,
        color: '#D97706'
      });

      for (let i = this.monsters.length - 1; i >= 0; i--) {
        const m = this.monsters[i];
        if (Math.hypot(m.x - tx, m.y - ty) <= 0.23) {
          hitCount++;
          const pctDmg = m.maxHp * (m.isBoss ? 0.1 : 0.38);
          const flatDmg = 115 + this.stage * 32;
          m.hp -= Math.round(pctDmg + flatDmg);
          m.stunTimer = Math.max(m.stunTimer, m.isBoss ? 1.1 : 1.7);
          m.hitFlash = 0.14;
          if (m.hp <= 0) {
            this.handleMonsterKilled(i);
          }
        }
      }
    }

    const [fx0, fy0] = this.currentTopology.trapPoints[0] ?? [0.5, 0.5];
    this.visualEvents.push({
      kind: 'float_text',
      x: fx0,
      y: fy0 - 0.04,
      text: hitCount > 0 ? `🪨断龙剑闸轰杀 ${hitCount} 妖!` : '🪨断龙剑闸落下!',
      color: '#D97706'
    });
    return true;
  }

  private settleAndEnd(won: boolean, reason: string): void {
    this.ended = true;
    this.victory = won;
    this.summaryText = reason;
    this.sound.setBgmMode('home');
    const effectiveReached = Math.max(1, this.stagesClearedThisRun > 0 ? this.stage - 1 : Math.max(1, this.stage - 1));
    const runScoreWave = Math.max(1, this.stagesClearedThisRun * 3 + Math.floor(effectiveReached * 0.45));
    if (effectiveReached >= this.save.data.taihuangStage && this.stagesClearedThisRun > 0) {
      this.save.data.taihuangStage = Math.min(1500, this.stage);
    }
    if (effectiveReached > this.save.data.bestTaihuangWave) {
      this.save.data.bestTaihuangWave = effectiveReached;
    }
    this.earnedCultivation = this.save.recordRunEnd(
      Math.max(effectiveReached, runScoreWave),
      'taihuang_num'
    );
    this.sound.playUltimateChord();
  }

  /** 配置第 1 ~ 1500 关三纪元妖潮、每 10 关路线图谱无损随迁与每 30 关大秘境地貌 */
  setupStage(stageNum: number): void {
    const prevTopoId = this.currentTopology?.id;
    const prevBiomeId = this.currentBiome?.id;
    this.stage = Math.max(1, Math.min(1500, stageNum));
    this.waveElapsedSec = 0;
    this.isWaveEnraged = false;

    const nextTopo = getTaihuangTopology(this.stage);
    const nextBiome = getStageBiome(this.stage);
    this.currentTopology = nextTopo;
    this.currentBiome = nextBiome;
    this.sound.setBiomeMusicalShift(nextBiome.chapterIndex);

    // 若跨越 10 关切换了新地图拓扑 -> 18 座阵台上的现有修士金光无损自动随迁至新山势坐标！
    if (this.stagesClearedThisRun > 0 && (nextTopo.id !== prevTopoId || nextBiome.id !== prevBiomeId)) {
      this.pads.forEach((p, idx) => {
        const bp = nextTopo.pads[idx];
        if (bp) {
          p.x = bp.x;
          p.y = bp.y;
          p.isChokepoint = bp.isChokepoint;
          p.isHighland = bp.isHighland;
          if (p.tile) p.tile.mergeAnimTimer = 0.4;
        }
      });
      this.stageShiftBannerTimer = 3.5;
      this.stageShiftBannerText = `换界移阵【${nextBiome.name} · ${nextTopo.name}】修士已无损随迁！`;
    }

    const diff = this.save.getActiveDifficultyConfig();
    const def = getWaveDefinition(this.stage);
    this.isBossStage = def.isBossWave;
    this.waveElementHint = `${def.waveElementHint} · [${nextTopo.name}]`;
    this.bossWarningText = '';
    this.sound.setBgmMode(def.isBossWave ? 'battle_boss' : 'battle_normal');
    if (def.isBossWave) {
      this.sound.playCombatSfx('boss_horn');
    }

    // 开波路线光带预告（换新地图时给足 2.6 秒整备缓冲期）
    this.wavePreviewTimer = this.stageShiftBannerTimer > 0 ? 2.8 : 2.0;
    this.wavePreviewElement = def.groups[0]?.element ?? 'metal';

    this.spawnInterval = Math.max(0.24, def.spawnInterval * 0.62);
    this.spawnTimer = this.stageShiftBannerTimer > 0 ? 2.2 : 0.45;
    this.spawnQueue = [];

    for (const g of def.groups) {
      const isBoss = g.trait === 'boss';
      let bossSpecial: BossSpecialKind = 'none';
      let customTag = g.abilityTag ?? '';

      if (isBoss) {
        if (g.bossSpriteKey === 'boss_sword_emp') {
          bossSpecial = 'sword_seal';
          customTag = '【帝剑封阵】重甲85 + 周期剑气封锁阵台1.8s(火系融甲克制!)';
        } else if (g.bossSpriteKey === 'boss_kunpeng') {
          bossSpecial = 'shadow_split';
          customTag = '【北冥扶摇】38%高闪避 + 半血分3鹏影偷家(金/雷必中克制!)';
        } else if (this.stage % 100 === 0) {
          bossSpecial = 'five_phase';
          customTag =
            g.bossSpriteKey === 'boss_chaos1500'
              ? '【混元万劫】每10s轮转五行弱点 + 天道圣躯回血!'
              : '【五灵轮转】每12s切换属性弱点+召唤冥卫';
        } else if (this.stage % 50 === 0) {
          bossSpecial = 'blood_regen';
          customTag = '【血海涅槃】每秒回血2.8%(需冰/劫/魂禁疗!)';
        } else {
          const mod = (Math.floor(this.stage / 10) - 1) % 4;
          if (mod === 0) {
            bossSpecial = 'roar_stun';
            customTag = '【震岳咆哮】重甲+每7.5s震晕近战拦截(火系融甲克制!)';
          } else if (mod === 1) {
            bossSpecial = 'shadow_split';
            customTag = '【幻影分身】40%闪避+半血分3影偷家(雷系必中克制!)';
          } else if (mod === 2) {
            bossSpecial = 'frost_aura';
            customTag = '【永冻寒域】降低周围阵台攻速35%(雷/诛破盾克制!)';
          } else {
            bossSpecial = 'roar_stun';
            customTag = '【狂雷突袭】高速冲卡+闪避22%(风系击退克制!)';
          }
        }
        this.bossWarningText = customTag;
      }

      // v5.0 矫正太荒长路径血量系数（由过脆的 0.85x 提升至 1.35x），搭配小队成群涌出更有塔防压迫感！
      const scaledCount = isBoss ? 1 : Math.min(44, Math.round(g.count * 1.15 + 2));
      const hpMult = diff.enemyHpMult * (isBoss ? 1.25 : 1.35);
      for (let i = 0; i < scaledCount; i++) {
        this.spawnQueue.push({
          ...g,
          abilityTag: customTag,
          baseHp: Math.max(18, Math.round(g.baseHp * hpMult)),
          dodgeRate: bossSpecial === 'shadow_split' ? 0.38 : g.dodgeRate,
          bossSpecial
        });
      }
    }

    this.waveTitle = this.isBossStage
      ? `太荒第 ${this.stage} 关 · Boss降临`
      : `太荒九曲阵 · 第 ${this.stage}/1500 关`;

    if (this.stagesClearedThisRun > 0 && this.stagesClearedThisRun % 4 === 0) {
      const locked = this.pads.find((p) => !p.unlocked);
      if (locked) {
        locked.unlocked = true;
        this.visualEvents.push({
          kind: 'float_text',
          x: locked.x,
          y: locked.y,
          text: '灵脉贯通 · 免费解封新阵台！',
          color: '#2F9E77'
        });
      }
    }
  }

  /** 计算指定阵台受十字相邻【阵】【星】【聚】与九宫【圣】【仙】的加成 */
  getPadBuffs(pad: TaihuangPad): { atkSpeed: number; dmg: number; crit: number; bountyBonus: number } {
    let atkSpeed = 0;
    let dmg = 0;
    let crit = 0;
    let bountyBonus = 0;
    for (const other of this.pads) {
      if (!other.tile || other === pad) continue;
      const dr = Math.abs(other.row - pad.row);
      const dc = Math.abs(other.col - pad.col);
      if (dr + dc === 1) {
        if (other.tile.charKey === 'zhen') {
          atkSpeed += 0.32 + other.tile.tier * 0.04;
          dmg += 0.22 + other.tile.tier * 0.04;
          crit += 0.08;
        } else if (other.tile.charKey === 'xing') {
          atkSpeed += 0.22;
        } else if (other.tile.charKey === 'ju') {
          bountyBonus += 0.3;
        }
      }
      if (dr <= 1 && dc <= 1) {
        if (other.tile.charKey === 'fusion_xian') {
          atkSpeed += 0.3;
          crit += 0.08;
          bountyBonus += 0.4;
        } else if (other.tile.charKey === 'sheng') {
          dmg += 0.35 + (other.tile.tier - 1) * 0.06;
        }
      }
    }
    return { atkSpeed: Math.min(2.4, atkSpeed), dmg, crit, bountyBonus };
  }

  /** 每座近战阵台可同时正面阻挡截停的妖兽数量 */
  getPadBlockCapacity(pad: TaihuangPad): number {
    if (!pad.tile || !isTaihuangMeleeChar(pad.tile.charKey)) return 0;
    if (pad.stunDebuffTimer > 0) return 0; // 被熊王震晕期间暂时失守！
    const xuanjiaBonus = Math.floor(this.save.data.talents.xuanjia / 12);
    const base = pad.tile.charKey === 'dun' || pad.tile.charKey === 'fusion_lian' ? 3 : 2;
    return base + Math.floor(pad.tile.tier / 2) + xuanjiaBonus;
  }

  update(rawDt: number): void {
    if (this.ended || this.paused || this.pendingRevivePrompt || this.brushChoices) return;
    const dt = Math.min(0.05, rawDt) * this.speedScale;

    this.furnace.update(dt);

    // 单波持续满 50 秒触发【天魔狂暴】：免控无视阻挡高速冲门，彻底杜绝出生点无限永冻死锁！
    if (this.monsters.length > 0 || this.spawnQueue.length > 0) {
      this.waveElapsedSec += dt;
      if (!this.isWaveEnraged && this.waveElapsedSec >= 50) {
        this.isWaveEnraged = true;
        this.sound.playUltimateChord();
        for (const m of this.monsters) {
          m.freezeTimer = 0;
          m.stunTimer = 0;
          m.blockedByPadIdx = null;
        }
        this.visualEvents.push({
          kind: 'idiom_cast',
          x: 0.5,
          y: 0.38,
          idiomName: '天魔狂暴·破阵冲门！',
          color: '#991B1B'
        });
      }
    }

    // 1. 魔渊起点按队列涌出妖潮 & v5.0 落石剑闸冷却 / 动态战鼓切换
    if (this.trapCooldown > 0) this.trapCooldown = Math.max(0, this.trapCooldown - dt);
    if (this.stageShiftBannerTimer > 0) {
      this.stageShiftBannerTimer = Math.max(0, this.stageShiftBannerTimer - dt);
    }
    const gateHpLow = this.furnace.hp / Math.max(1, this.furnace.maxHp) < 0.32;
    this.sound.setBgmMode(
      gateHpLow || this.isWaveEnraged
        ? 'battle_crisis'
        : this.isBossStage
          ? 'battle_boss'
          : 'battle_normal'
    );

    if (this.spellGcdTimer > 0) this.spellGcdTimer = Math.max(0, this.spellGcdTimer - dt);
    if (this.wavePreviewTimer > 0) this.wavePreviewTimer = Math.max(0, this.wavePreviewTimer - dt);
    if (this.domainBuffTimer > 0) {
      this.domainBuffTimer = Math.max(0, this.domainBuffTimer - dt);
      if (this.domainBuffTimer <= 0) {
        this.domainSpeedBonus = 0;
        this.domainDmgBonus = 0;
      }
    }
    for (const sp of IMMORTAL_SPELLS) {
      if (this.spellCooldowns[sp.id] > 0) {
        this.spellCooldowns[sp.id] = Math.max(0, this.spellCooldowns[sp.id] - dt);
      }
    }
    if (this.spawnQueue.length > 0 && this.monsters.length < 40) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this.spawnInterval;
        const burst =
          this.spawnQueue[0].trait !== 'boss' &&
          this.spawnQueue.length >= 2 &&
          this.monsters.length < 34
            ? 2
            : 1;
        for (let b = 0; b < burst && this.spawnQueue.length > 0; b++) {
          if (b > 0 && this.spawnQueue[0]?.trait === 'boss') break;
          const entry = this.spawnQueue.shift()!;
          const isBoss = entry.trait === 'boss';
          const pathCount = this.currentTopology.paths.length;
          const pathIdx = (this.spawnPathCursor++) % pathCount;
          const initDist = b === 1 ? 0.018 : 0;
          const sampled = samplePolylinePath(this.currentTopology.paths[pathIdx], initDist);
          const mobKey = isBoss
            ? undefined
            : resolveMobSpriteKey(entry.trait, entry.element, entry.hanzi, this.stage);
          const isFlying = !isBoss && mobKey === 'mob_bat' && this.stage >= 6;
          const baseSpd =
            (isBoss ? 0.032 : entry.trait === 'fast' ? 0.064 : 0.046) *
            this.currentBiome.enemySpeedMult;
          this.monsters.push({
            id: `tm_${thMonsterSeq++}`,
            name: entry.name,
            hanzi: entry.hanzi,
            element: entry.element,
            isBoss,
            bossRank: entry.bossRank,
            bossSprite: entry.bossSpriteKey,
            mobSpriteKey: mobKey,
            bossSpecial: entry.bossSpecial,
            specialTimer: 6.5,
            splitTriggered: false,
            abilityTag: entry.abilityTag ?? '',
            pathIdx,
            dirX: sampled.dirX,
            isFlying,
            dist: initDist,
            x: sampled.x,
            y: sampled.y,
            hp: entry.baseHp,
            maxHp: entry.baseHp,
            speed: baseSpd,
            armor: entry.armor,
            dodgeRate: entry.dodgeRate * this.currentBiome.enemyDodgeMult,
            regenPerSec:
              entry.bossSpecial === 'blood_regen'
                ? Math.round(entry.baseHp * 0.028)
                : entry.regenPerSec,
            bounty: Math.max(4, Math.round(entry.bounty * 0.85)),
            gateDmgRatio: isBoss ? 0.65 : entry.trait === 'armored' ? 0.22 : 0.14,
            blockedByPadIdx: null,
            bossBlockTimer: 0,
            brokenPadIds: [],
            ccImmuneTimer: 0,
            stunTimer: 0,
            freezeTimer: 0,
            slowTimer: 0,
            burnTimer: 0,
            burnDps: 0,
            hitFlash: 0
          });
        }
      }
    }

    // 2. 更新阵台状态 & 聚灵道童产矿 & 护宗叠盾
    let activeJuCount = 0;
    for (const p of this.pads) {
      if (p.castAnimTimer > 0) p.castAnimTimer = Math.max(0, p.castAnimTimer - dt);
      if (p.slowDebuffTimer > 0) p.slowDebuffTimer = Math.max(0, p.slowDebuffTimer - dt);
      if (p.stunDebuffTimer > 0) p.stunDebuffTimer = Math.max(0, p.stunDebuffTimer - dt);
      if (!p.tile) continue;
      if (p.tile.mergeAnimTimer > 0) {
        p.tile.mergeAnimTimer = Math.max(0, p.tile.mergeAnimTimer - dt);
      }

      if (p.tile.charKey === 'ju' || p.tile.charKey === 'fusion_xian') {
        activeJuCount++;
        p.tile.produceTimer += dt;
        if (p.tile.produceTimer >= 3.0) {
          p.tile.produceTimer -= 3.0;
          const base = TIER_STYLES[p.tile.tier]?.juProducePer3s ?? 6;
          const softMult = activeJuCount > BALANCE_CONSTANTS.MAX_ACTIVE_JU ? 0.5 : 1.0;
          const xianMult = p.tile.charKey === 'fusion_xian' ? 1.8 : 1.0;
          const gain = Math.max(2, Math.round(base * softMult * xianMult));
          this.spiritStones += gain;
          p.castAnimTimer = 0.28;
          this.visualEvents.push({
            kind: 'float_text',
            x: p.x,
            y: p.y - 0.03,
            text: `+${gain}灵`,
            color: '#D97706'
          });
        }
      } else if (
        p.tile.charKey === 'dun' ||
        p.tile.charKey === 'fusion_lian' ||
        p.tile.charKey === 'sheng'
      ) {
        p.tile.produceTimer += dt;
        if (p.tile.produceTimer >= 4.5) {
          p.tile.produceTimer -= 4.5;
          const tierMult = TIER_STYLES[p.tile.tier]?.powerMult ?? 1;
          const shieldAmt = 10 * tierMult * (1 + this.save.data.talents.zhoutian * 0.07);
          this.furnace.addShield(Math.round(shieldAmt));
        }
      }
    }

    const enrageSpeedMult = this.isWaveEnraged
      ? 1.65 + Math.min(2.2, (this.waveElapsedSec - 50) * 0.1)
      : 1.0;

    // 3. 更新九曲山道上的妖兽推进、Boss专属词缀特技、近战截停与终点撞门判定！
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
      if (m.slowTimer > 0) m.slowTimer = Math.max(0, m.slowTimer - dt);
      if (m.ccImmuneTimer > 0) m.ccImmuneTimer = Math.max(0, m.ccImmuneTimer - dt);

      // 持续灼烧伤害
      if (m.burnTimer > 0) {
        m.burnTimer = Math.max(0, m.burnTimer - dt);
        m.hp -= m.burnDps * dt;
      }

      // Boss 回血词条（若处于冰/劫/魂寒霜减速或冰封中则禁疗！）
      if (m.regenPerSec > 0 && m.hp > 0 && m.freezeTimer <= 0 && m.slowTimer <= 0) {
        m.hp = Math.min(m.maxHp, m.hp + m.regenPerSec * dt);
      }

      // Boss 专属破阵机制触发
      if (m.isBoss && m.hp > 0) {
        this.updateBossSpecialSkill(m, dt);
      }

      if (m.hp <= 0) {
        this.handleMonsterKilled(i);
        continue;
      }

      if (!this.isWaveEnraged && m.freezeTimer > 0) {
        m.freezeTimer = Math.max(0, m.freezeTimer - dt);
        continue;
      }
      if (!this.isWaveEnraged && m.stunTimer > 0) {
        m.stunTimer = Math.max(0, m.stunTimer - dt);
        continue;
      }

      // 检查是否正在被近战修士正面阻挡截停！（天魔狂暴状态下无视阻挡；巨型妖王交锋满阈值将震退单座阵台继续推进）
      if (this.isWaveEnraged) {
        m.blockedByPadIdx = null;
        m.bossBlockTimer = 0;
      } else if (m.blockedByPadIdx !== null) {
        const blocker = this.pads[m.blockedByPadIdx];
        if (
          !blocker ||
          !blocker.tile ||
          !isTaihuangMeleeChar(blocker.tile.charKey) ||
          blocker.stunDebuffTimer > 0 ||
          (m.isBoss && m.brokenPadIds.includes(blocker.index)) ||
          Math.hypot(m.x - blocker.x, m.y - blocker.y) > 0.27
        ) {
          m.blockedByPadIdx = null;
          m.bossBlockTimer = 0;
        } else if (m.isBoss) {
          m.bossBlockTimer += dt;
          const isHeavyTank =
            blocker.tile.charKey === 'dun' ||
            blocker.tile.charKey === 'fusion_lian' ||
            blocker.tile.charKey === 'wildcard_dao';
          const maxHoldSec = isHeavyTank ? 4.8 : 3.5;
          if (m.bossBlockTimer >= maxHoldSec) {
            m.brokenPadIds.push(blocker.index);
            m.blockedByPadIdx = null;
            m.bossBlockTimer = 0;
            this.spellFx.push({
              kind: 'shockwave',
              x: m.x,
              y: m.y,
              tx: m.x,
              ty: m.y,
              radius: 0.18,
              color: '#D97706',
              life: 0.32,
              maxLife: 0.32
            });
            this.visualEvents.push({
              kind: 'float_text',
              x: m.x,
              y: m.y - 0.03,
              text: '破障推进!',
              color: '#D97706'
            });
          }
        }
      }

      if (!this.isWaveEnraged && m.blockedByPadIdx === null && !m.isFlying) {
        // 寻找沿途是否有尚有阻挡余量且未被该 Boss 震破过的近战修士接力拦截！（低空冥蝠无视地面普通阻挡）
        for (const pad of this.pads) {
          if (m.isBoss && m.brokenPadIds.includes(pad.index)) continue;
          const cap = this.getPadBlockCapacity(pad);
          if (cap <= 0) continue;
          if (Math.hypot(m.x - pad.x, m.y - pad.y) <= 0.21) {
            const curBlocked = this.monsters.filter((o) => o.blockedByPadIdx === pad.index).length;
            if (curBlocked < cap) {
              m.blockedByPadIdx = pad.index;
              m.bossBlockTimer = 0;
              break;
            }
          }
        }
      }

      // 普通小怪被截停时原地肉搏；巨型 Boss 被近战纠缠时仍以 25% 缓速压境，绝不原地死锁！
      const canAdvance = m.blockedByPadIdx === null || m.isBoss;
      if (canAdvance) {
        const clashFactor = m.blockedByPadIdx !== null && m.isBoss ? 0.25 : 1.0;
        const slowFactor = m.slowTimer > 0 && !this.isWaveEnraged ? 0.55 : 1.0;
        m.dist += m.speed * clashFactor * slowFactor * enrageSpeedMult * dt;
        const pathPts =
          this.currentTopology.paths[Math.min(this.currentTopology.paths.length - 1, m.pathIdx)] ??
          this.currentTopology.paths[0];
        const sampled = samplePolylinePath(pathPts, m.dist);
        m.x = sampled.x;
        m.y = sampled.y;
        if (Math.abs(sampled.dirX) > 0.001) m.dirX = sampled.dirX;

        if (m.dist >= 1.0) {
          this.sound.playCombatSfx('furnace_hit');
          const [gx, gy] =
            this.currentTopology.gates[Math.min(this.currentTopology.gates.length - 1, m.pathIdx)] ??
            this.currentTopology.gates[0];
          // 妖兽撞击终点护宗山门丹炉（按山门最大血量百分比结算，高层绝不刮痧不死！）
          const dmg = Math.max(
            12,
            Math.round(
              this.furnace.maxHp *
                m.gateDmgRatio *
                this.save.getActiveDifficultyConfig().enemyAtkMult *
                (this.isWaveEnraged ? 1.75 : 1.0)
            )
          );
          this.monsters.splice(i, 1);
          const status = this.furnace.takeDamage(dmg);
          this.visualEvents.push({
            kind: 'explosion',
            x: gx,
            y: gy,
            radius: 0.16,
            color: '#C83E37'
          });
          this.visualEvents.push({
            kind: 'float_text',
            x: gx,
            y: Math.max(0.14, gy - 0.04),
            text: `山门受袭 -${dmg}!`,
            color: '#C83E37'
          });

          if (status === 'golden_body') {
            this.sound.playUltimateChord();
            for (const other of this.monsters) {
              other.dist = Math.max(0, other.dist - 0.18);
              other.stunTimer = 2.0;
            }
            this.visualEvents.push({
              kind: 'idiom_cast',
              x: 0.5,
              y: 0.5,
              idiomName: '护宗金钟罩·震退万妖',
              color: '#D97706'
            });
          } else if (status === 'dead') {
            if (!this.reviveUsed) {
              this.pendingRevivePrompt = true;
            } else {
              this.settleAndEnd(false, `太荒第 ${this.stage} 关护宗山门失守，结算修为归宗`);
            }
            return;
          }
        }
      }
    }

    // 4. 18 座阵台 3D 修士施法与近战顺劈索敌！
    this.updatePadCombat(dt);

    // 5. 四字神通全屏自动轰炸
    if (this.activeIdioms.length > 0 && this.monsters.length > 0) {
      this.idiomCooldown -= dt;
      if (this.idiomCooldown <= 0) {
        this.idiomCooldown = BALANCE_CONSTANTS.IDIOM_GLOBAL_CD;
        this.castActiveIdioms();
      }
    }

    // 6. 法术光效生命周期更新
    for (let i = this.spellFx.length - 1; i >= 0; i--) {
      this.spellFx[i].life -= dt;
      if (this.spellFx[i].life <= 0) this.spellFx.splice(i, 1);
    }

    // 7. 当前关卡妖潮全部肃清 -> 通关奖励修为 & 自动迈入下一关！
    if (this.spawnQueue.length === 0 && this.monsters.length === 0) {
      this.onStageCleared();
    }
  }

  private updateBossSpecialSkill(boss: PathMonster, dt: number): void {
    // 半血妖狐瞬分 3 只极速魅影偷家！
    if (boss.bossSpecial === 'shadow_split' && !boss.splitTriggered && boss.hp <= boss.maxHp * 0.55) {
      boss.splitTriggered = true;
      const bPath =
        this.currentTopology.paths[Math.min(this.currentTopology.paths.length - 1, boss.pathIdx)] ??
        this.currentTopology.paths[0];
      for (let k = 0; k < 3; k++) {
        const d = Math.min(0.95, boss.dist + 0.03 * (k + 1));
        const sp = samplePolylinePath(bPath, d);
        this.monsters.push({
          id: `tm_${thMonsterSeq++}`,
          name: '幻月狐影',
          hanzi: '魅',
          element: 'wind',
          isBoss: false,
          bossRank: 'none',
          mobSpriteKey: 'mob_bat',
          bossSpecial: 'none',
          specialTimer: 99,
          splitTriggered: true,
          abilityTag: '极速分身',
          pathIdx: boss.pathIdx,
          dirX: sp.dirX,
          isFlying: true,
          dist: d,
          x: sp.x,
          y: sp.y,
          hp: Math.round(boss.maxHp * 0.14),
          maxHp: Math.round(boss.maxHp * 0.14),
          speed: 0.072,
          armor: 10,
          dodgeRate: 0.35,
          regenPerSec: 0,
          bounty: 15,
          gateDmgRatio: 0.16,
          blockedByPadIdx: null,
          bossBlockTimer: 0,
          brokenPadIds: [],
          ccImmuneTimer: 0,
          stunTimer: 0,
          freezeTimer: 0,
          slowTimer: 0,
          burnTimer: 0,
          burnDps: 0,
          hitFlash: 0
        });
      }
      this.visualEvents.push({
        kind: 'float_text',
        x: boss.x,
        y: boss.y - 0.05,
        text: '妖狐秘术·三影偷家！',
        color: '#C83E37'
      });
    }

    // 玄冰冥龟持续散发寒雾降低周围阵台攻速
    if (boss.bossSpecial === 'frost_aura') {
      for (const p of this.pads) {
        if (p.tile && Math.hypot(p.x - boss.x, p.y - boss.y) <= 0.3) {
          p.slowDebuffTimer = 0.5;
        }
      }
    }

    boss.specialTimer -= dt;
    if (boss.specialTimer > 0) return;

    if (boss.bossSpecial === 'roar_stun') {
      boss.specialTimer = 7.5;
      for (const p of this.pads) {
        if (p.tile && isTaihuangMeleeChar(p.tile.charKey) && Math.hypot(p.x - boss.x, p.y - boss.y) <= 0.28) {
          p.stunDebuffTimer = 1.4;
        }
      }
      boss.blockedByPadIdx = null;
      this.spellFx.push({
        kind: 'shockwave',
        x: boss.x,
        y: boss.y,
        tx: boss.x,
        ty: boss.y,
        radius: 0.24,
        color: '#C83E37',
        life: 0.35,
        maxLife: 0.35
      });
      this.visualEvents.push({
        kind: 'float_text',
        x: boss.x,
        y: boss.y - 0.05,
        text: '震岳咆哮·冲破近战！',
        color: '#C83E37'
      });
    } else if (boss.bossSpecial === 'sword_seal') {
      boss.specialTimer = 6.5;
      const activePads = this.pads.filter((p) => p.tile && p.stunDebuffTimer <= 0);
      if (activePads.length > 0) {
        const sealedPad = this.rng.pick(activePads);
        sealedPad.stunDebuffTimer = 1.8;
        if (sealedPad.tile) sealedPad.tile.sealedTimer = 1.8;
        this.visualEvents.push({
          kind: 'float_text',
          x: sealedPad.x,
          y: sealedPad.y - 0.04,
          text: '帝剑封台1.8s!',
          color: '#991B1B'
        });
      }
    } else if (boss.bossSpecial === 'five_phase') {
      boss.specialTimer = boss.bossSprite === 'boss_chaos1500' ? 10.0 : 12.0;
      const order: ElementType[] = ['ice', 'fire', 'metal', 'wind', 'thunder'];
      const nextElem = order[(order.indexOf(boss.element) + 1) % order.length];
      boss.element = nextElem;
      this.waveElementHint = `主宰转相：${ELEMENT_META[nextElem].name} · ${getWeaknessHint(nextElem)}`;
      this.visualEvents.push({
        kind: 'float_text',
        x: boss.x,
        y: boss.y - 0.06,
        text: `五灵轮转 -> ${ELEMENT_META[nextElem].name}!`,
        color: ELEMENT_META[nextElem].color
      });
    } else {
      boss.specialTimer = 10.0;
    }
  }

  private updatePadCombat(dt: number): void {
    const tal = this.save.data.talents;
    const realm = getRealmStage(this.save.data.realmIndex);
    const globalAtkMult =
      1 +
      realm.atkBonusRatio +
      tal.jianxin * 0.05 +
      this.temperLevel * 0.18 +
      this.soulHarvestStacks * 0.015;
    const extraCritRate = tal.tiangang * 0.008;
    const extraCritMult = tal.tiangang * 0.02;
    const extraArmorPen = tal.pomo * 0.01;
    const extraElemBonus = tal.pomo * 0.015;
    const fusionBonus = 1 + tal.wanfa * 0.05;
    const castHaste = 1 + tal.liuyun * 0.012 + this.temperLevel * 0.025;

    for (const pad of this.pads) {
      const t = pad.tile;
      if (t && (t.sealedTimer ?? 0) > 0) {
        t.sealedTimer = Math.max(0, (t.sealedTimer ?? 0) - dt);
      }
      if (!t || this.monsters.length === 0 || pad.stunDebuffTimer > 0) continue;
      if (t.charKey === 'zhen' || t.charKey === 'ju' || t.charKey === 'fusion_xian') continue;

      const cfg = ALL_CHARS_MAP[t.charKey];
      if (!cfg) continue;

      const buffs = this.getPadBuffs(pad);
      const slowPenalty = pad.slowDebuffTimer > 0 ? 0.65 : 1.0;
      const isMelee = isTaihuangMeleeChar(t.charKey);
      // v4.2 地形特质（高台灵峰远程+25%射程/+15%攻速；弯道隘口近战顺劈+20%范围）+ 地脉阵眼 + 共鸣 + 剑域统一加法池且硬封顶 3.8×
      const highlandSpeed = !isMelee && pad.isHighland ? 0.15 : 0;
      const veinSpeed = pad.veinBuff === 'speed' ? 0.25 : 0;
      const veinPower = pad.veinBuff === 'power' ? 0.25 : 0;
      const effectiveSpeed = Math.min(
        PROGRESSION_CONFIG.maxAttackSpeedMult,
        (1 +
          buffs.atkSpeed +
          highlandSpeed +
          veinSpeed +
          this.elementResonance.atkSpeedBonus +
          (this.domainBuffTimer > 0 ? this.domainSpeedBonus : 0)) *
          castHaste *
          slowPenalty
      );
      t.attackCooldown -= dt * effectiveSpeed;
      if (t.attackCooldown > 0) continue;

      // v5.0 严格收紧太荒远程射程（由离谱隔山全图 0.48~0.80 矫正为真实相邻弯道射程 0.25~0.40，恢复塔防纵深排兵博弈！）
      const baseRange = isMelee
        ? pad.isChokepoint
          ? 0.25
          : 0.21
        : cfg.kind === 'fusion' || t.charKey === 'xing' || t.charKey === 'long' || t.charKey === 'di'
          ? 0.33
          : 0.25;
      const range = !isMelee && pad.isHighland ? baseRange * 1.22 : baseRange;

      const inRange = this.monsters.filter(
        (m) => m.hp > 0 && Math.hypot(m.x - pad.x, m.y - pad.y) <= range
      );
      if (inRange.length === 0) continue;

      t.attackCooldown = Math.max(0.28, cfg.atkInterval);
      pad.castAnimTimer = 0.24;
      if (isMelee) this.sound.playCombatSfx('melee_clash');
      else if (cfg.element === 'thunder') this.sound.playCombatSfx('thunder');
      else if (cfg.element === 'fire') this.sound.playCombatSfx('fire');
      else if (cfg.element === 'ice') this.sound.playCombatSfx('ice');
      else this.sound.playCombatSfx('sword');

      const suppressMult = 1 + this.getRealmSuppressionRatio();
      const domainDmgMult = this.domainBuffTimer > 0 ? 1 + this.domainDmgBonus : 1.0;
      const panelAtk =
        getCharPanelAtk(t.charKey, t.tier) *
        globalAtkMult *
        (1 + buffs.dmg + veinPower) *
        suppressMult *
        domainDmgMult *
        (cfg.kind === 'fusion' ? fusionBonus : 1);
      const critRate = Math.min(
        0.95,
        cfg.critRate + extraCritRate + buffs.crit + this.elementResonance.critRateBonus
      );
      const critMult = cfg.critMult + extraCritMult;
      const armorPen = Math.min(0.92, cfg.armorPen + extraArmorPen + this.elementResonance.armorPenBonus);

      if (isMelee) {
        inRange.sort((a, b) => {
          const aBlk = a.blockedByPadIdx === pad.index ? 1 : 0;
          const bBlk = b.blockedByPadIdx === pad.index ? 1 : 0;
          if (aBlk !== bBlk) return bBlk - aBlk;
          return b.dist - a.dist;
        });
        const targets = inRange.slice(0, t.charKey === 'wildcard_dao' ? 5 : 4);
        for (const tgt of targets) {
          this.applyHitToMonster(pad, cfg.element, tgt, panelAtk * 1.15, critRate, critMult, armorPen, true, extraElemBonus);
          if (t.charKey === 'dun' || t.charKey === 'fusion_lian') {
            tgt.slowTimer = Math.max(tgt.slowTimer, 1.5);
            if (t.charKey === 'fusion_lian') {
              tgt.burnTimer = 3.0;
              tgt.burnDps = Math.max(tgt.burnDps, panelAtk * 0.35);
            }
          } else if (t.charKey === 'fusion_lu') {
            tgt.burnTimer = 3.0;
            tgt.burnDps = Math.max(tgt.burnDps, panelAtk * 0.55);
          } else if (t.charKey === 'wildcard_dao' && !this.isWaveEnraged && this.rng.next() < 0.3) {
            tgt.stunTimer = Math.max(tgt.stunTimer, 0.65);
          }
        }
        this.spellFx.push({
          kind: t.charKey === 'dun' || t.charKey === 'fusion_lian' ? 'shockwave' : 'melee_cleave',
          x: pad.x,
          y: pad.y,
          tx: targets[0].x,
          ty: targets[0].y,
          radius: 0.2,
          color: cfg.colorAccent,
          life: 0.25,
          maxLife: 0.25
        });
      } else {
        inRange.sort((a, b) => (a.isBoss !== b.isBoss ? (a.isBoss ? -1 : 1) : b.dist - a.dist));
        const primary = inRange[0];

        if (
          t.charKey === 'lei' ||
          t.charKey === 'fusion_zhu' ||
          t.charKey === 'fusion_jie' ||
          t.charKey === 'xing' ||
          t.charKey === 'fusion_zhou'
        ) {
          const jumps =
            t.charKey === 'fusion_zhou' ? 5 : t.charKey === 'fusion_zhu' || t.charKey === 'xing' ? 4 : 3;
          const chainTargets = inRange.slice(0, jumps);
          const pts: Array<{ x: number; y: number }> = [{ x: pad.x, y: pad.y }];
          chainTargets.forEach((tgt, idx) => {
            pts.push({ x: tgt.x, y: tgt.y });
            const bossBonus =
              (t.charKey === 'fusion_zhu' || t.charKey === 'fusion_zhou') && tgt.isBoss ? 1.6 : 1.0;
            const decay = idx === 0 ? 1.0 : 0.78;
            this.applyHitToMonster(pad, cfg.element, tgt, panelAtk * bossBonus * decay, critRate, critMult, armorPen, true, extraElemBonus);
            if (t.charKey === 'fusion_jie') {
              this.applyFreezeWithImmunity(tgt, 1.35);
              tgt.slowTimer = 3.0;
            }
          });
          this.visualEvents.push({
            kind: 'lightning_chain',
            x: primary.x,
            y: primary.y,
            points: pts,
            color: t.charKey === 'fusion_jie' ? '#2F6FD0' : '#7C3AED'
          });
        } else if (t.charKey === 'huo' || t.charKey === 'fusion_fen' || t.charKey === 'long') {
          const splashR = t.charKey === 'long' ? 0.22 : t.charKey === 'fusion_fen' ? 0.19 : 0.13;
          const burnRatio = t.charKey === 'long' ? 0.55 : 0.32;
          for (const m of this.monsters) {
            if (Math.hypot(m.x - primary.x, m.y - primary.y) <= splashR) {
              this.applyHitToMonster(pad, 'fire', m, panelAtk, critRate, critMult, armorPen, cfg.trueStrike, extraElemBonus);
              m.burnTimer = 3.0;
              m.burnDps = Math.max(m.burnDps, panelAtk * burnRatio);
            }
          }
          this.spellFx.push({
            kind: 'fire_orb',
            x: pad.x,
            y: pad.y,
            tx: primary.x,
            ty: primary.y,
            radius: splashR,
            color: '#C83E37',
            life: 0.28,
            maxLife: 0.28
          });
        } else if (t.charKey === 'bing' || t.charKey === 'hun') {
          const hits = inRange.slice(0, t.charKey === 'hun' ? 3 : 2);
          for (const tgt of hits) {
            this.applyHitToMonster(pad, 'ice', tgt, panelAtk, critRate, critMult, armorPen, t.charKey === 'hun', extraElemBonus);
            tgt.slowTimer = t.charKey === 'hun' ? 3.4 : 2.8;
          }
          this.spellFx.push({
            kind: 'ice_shard',
            x: pad.x,
            y: pad.y,
            tx: primary.x,
            ty: primary.y,
            radius: 0.1,
            color: t.charKey === 'hun' ? '#1D4ED8' : '#2F6FD0',
            life: 0.24,
            maxLife: 0.24
          });
        } else if (t.charKey === 'fusion_yu' || t.charKey === 'di' || t.charKey === 'sheng') {
          const salvo = t.charKey === 'fusion_yu' ? 3 : t.charKey === 'di' ? 2 : 1;
          for (let s = 0; s < salvo; s++) {
            const tgt = inRange[s % inRange.length];
            this.applyHitToMonster(pad, cfg.element, tgt, panelAtk, critRate, critMult, armorPen, cfg.trueStrike, extraElemBonus);
            this.spellFx.push({
              kind: 'sword_beam',
              x: pad.x,
              y: pad.y,
              tx: tgt.x,
              ty: tgt.y,
              radius: 0.06,
              color: t.charKey === 'di' ? '#9333EA' : '#D97706',
              life: 0.22,
              maxLife: 0.22
            });
          }
        } else if (t.charKey === 'du') {
          const hits = inRange.slice(0, 3);
          for (const tgt of hits) {
            this.applyHitToMonster(pad, 'wind', tgt, panelAtk, critRate, critMult, armorPen, false, extraElemBonus);
            tgt.slowTimer = Math.max(tgt.slowTimer, 2.0);
            tgt.burnTimer = 3.2;
            tgt.burnDps = Math.max(tgt.burnDps, Math.max(panelAtk * 0.45, tgt.maxHp * 0.015));
          }
          this.spellFx.push({
            kind: 'wind_arrow',
            x: pad.x,
            y: pad.y,
            tx: primary.x,
            ty: primary.y,
            radius: 0.1,
            color: '#15803D',
            life: 0.22,
            maxLife: 0.22
          });
        } else {
          const hits = inRange.slice(0, 3);
          for (const tgt of hits) {
            const landed = this.applyHitToMonster(pad, 'wind', tgt, panelAtk, critRate, critMult, armorPen, false, extraElemBonus);
            if (landed && !tgt.isBoss && !this.isWaveEnraged && tgt.ccImmuneTimer <= 0) {
              tgt.dist = Math.max(0, tgt.dist - 0.022);
              tgt.ccImmuneTimer = 1.2;
              const tPath =
                this.currentTopology.paths[Math.min(this.currentTopology.paths.length - 1, tgt.pathIdx)] ??
                this.currentTopology.paths[0];
              const sp = samplePolylinePath(tPath, tgt.dist);
              tgt.x = sp.x;
              tgt.y = sp.y;
            }
          }
          this.spellFx.push({
            kind: 'wind_arrow',
            x: pad.x,
            y: pad.y,
            tx: primary.x,
            ty: primary.y,
            radius: 0.08,
            color: '#2F9E77',
            life: 0.22,
            maxLife: 0.22
          });
        }
      }
    }
  }

  private applyHitToMonster(
    pad: TaihuangPad,
    atkElem: ElementType,
    m: PathMonster,
    baseDmg: number,
    critRate: number,
    critMult: number,
    armorPen: number,
    trueStrike: boolean,
    extraElemBonus: number
  ): boolean {
    if (!trueStrike && m.dodgeRate > 0 && m.freezeTimer <= 0 && this.rng.next() < m.dodgeRate) {
      this.visualEvents.push({
        kind: 'float_text',
        x: m.x,
        y: m.y - 0.03,
        text: '闪避',
        color: '#6B5B45'
      });
      return false;
    }

    const isCrit = this.rng.next() < critRate;
    const elemRes = getElementCounterResult(atkElem, m.element);
    const elemMult =
      elemRes.relation === 'counter' ? elemRes.mult + extraElemBonus : elemRes.mult;
    const freezeVuln = m.freezeTimer > 0 ? 1.35 : 1.0;
    const raw = baseDmg * (isCrit ? critMult : 1) * elemMult * freezeVuln;
    let finalDmg = Math.max(1, Math.round(applyArmorDamage(raw, m.armor, armorPen)));

    // 【斩 / 戮】庚金斩魄：残血 32% 直接处决小怪、Boss 承受 2.2 倍斩杀暴击！
    if (
      pad.tile &&
      (pad.tile.charKey === 'zhan' || pad.tile.charKey === 'fusion_lu') &&
      m.hp / m.maxHp <= 0.32
    ) {
      finalDmg = m.isBoss ? Math.round(finalDmg * 2.2) : Math.max(finalDmg, Math.ceil(m.hp));
    }

    m.hp -= finalDmg;
    m.hitFlash = 0.08;

    if (isCrit || elemRes.relation === 'counter') {
      this.visualEvents.push({
        kind: 'float_text',
        x: m.x,
        y: m.y - 0.035,
        text: `${elemRes.relation === 'counter' ? '克!' : '暴!'}-${finalDmg}`,
        color: elemRes.relation === 'counter' ? '#C83E37' : '#D97706'
      });
    }
    return true;
  }

  private castActiveIdioms(): void {
    const realm = getRealmStage(this.save.data.realmIndex);
    const tal = this.save.data.talents;
    const yanchuMult = 1 + tal.yanchu * 0.08;
    const globalAtkMult =
      (1 + realm.atkBonusRatio) * (1 + tal.jianxin * 0.03) * (1 + this.temperLevel * 0.18);
    let totalBoardAtk = 40;
    for (const p of this.pads) {
      if (p.tile && ALL_CHARS_MAP[p.tile.charKey]) {
        totalBoardAtk += getCharPanelAtk(p.tile.charKey, p.tile.tier) * globalAtkMult;
      }
    }

    for (const idm of this.activeIdioms.slice(0, BALANCE_CONSTANTS.IDIOM_MAX_ACTIVE)) {
      this.sound.playUltimateChord();
      this.save.addBountyProgress('idiom_trigger', 1);
      if (idm.id === 'tong_qiang_tie_bi') {
        this.furnace.healByMaxRatio(0.2);
        this.furnace.addShield(Math.round(this.furnace.maxHp * 0.25));
      } else {
        if (idm.id === 'dian_shi_cheng_jin') {
          this.spiritStones += 180 + this.stage * 15;
          // v4.2 补齐【点石成金】在太荒的随机 2 座低阶阵台升 1 阶
          const lows = this.pads
            .filter((p) => p.tile && p.tile.tier < MAX_TILE_TIER)
            .sort((a, b) => a.tile!.tier - b.tile!.tier);
          for (let k = 0; k < Math.min(2, lows.length); k++) {
            lows[k].tile!.tier += 1;
            lows[k].tile!.mergeAnimTimer = 0.35;
          }
        }
        const dmg =
          (idm.flatBaseDmg * Math.max(1, Math.floor(this.stage * 0.5)) +
            totalBoardAtk * (idm.atkScalePercent / 100)) *
          yanchuMult;
        for (const m of this.monsters) {
          const mult = m.isBoss ? BALANCE_CONSTANTS.IDIOM_BOSS_DMG_MULT : 1.0;
          m.hp -= Math.round(dmg * mult);
          m.hitFlash = 0.14;
          if (idm.id === 'bing_huo_liang_chong') this.applyFreezeWithImmunity(m, 1.8);
        }
      }
      this.visualEvents.push({
        kind: 'idiom_cast',
        x: 0.5,
        y: 0.45,
        idiomName: idm.name,
        color: idm.accentColor
      });
    }
  }

  private handleMonsterKilled(idx: number): void {
    const m = this.monsters[idx];
    this.sound.playCombatSfx('mob_kill');
    let bountyMult = 1 + this.save.data.talents.juling * 0.015;
    for (const p of this.pads) {
      if (p.tile && (p.tile.charKey === 'ju' || p.tile.charKey === 'fusion_xian')) {
        if (Math.hypot(p.x - m.x, p.y - m.y) <= 0.35) {
          bountyMult += 0.3;
          break;
        }
      }
    }
    if (
      this.soulHarvestStacks < 120 &&
      this.pads.some((p) => p.tile?.charKey === 'hun' || p.tile?.charKey === 'fusion_lu')
    ) {
      this.soulHarvestStacks += 1;
    }
    this.spiritStones += Math.round(m.bounty * bountyMult);
    if (m.isBoss) {
      this.brushCount = Math.min(12, this.brushCount + (m.bossRank === 'major50' || m.bossRank === 'final100' ? 2 : 1));
    }
    this.monsters.splice(idx, 1);
  }

  private onStageCleared(): void {
    this.stagesClearedThisRun += 1;
    this.save.addBountyProgress('taihuang_clear', 1);

    if (this.stage >= this.save.data.taihuangStage) {
      this.save.data.taihuangStage = Math.min(1500, this.stage + 1);
    }
    if (this.stage > this.save.data.bestTaihuangWave) {
      this.save.data.bestTaihuangWave = this.stage;
    }

    // 过关周天百分比回血与灵石犒赏（适配 1500 关高血量！）
    const zhoutianLv = this.save.data.talents.zhoutian;
    if (zhoutianLv > 0) {
      this.furnace.healByMaxRatio(Math.min(0.45, zhoutianLv * 0.02));
    } else {
      this.furnace.healByMaxRatio(0.05);
    }
    this.sound.playCombatSfx('victory');
    this.spiritStones += 28 + Math.min(180, Math.floor(this.stage * 1.5));
    if (this.pads.some((p) => !p.unlocked) && this.stagesClearedThisRun % 2 === 0) {
      this.shovelCount += 1;
    }
    // 每 5 关赐【镇渊补给金匣】：随机升阶 1 座低阶阵台并送灵笔，建立短周期留存爽感！
    if (this.stage % 5 === 0) {
      this.brushCount = Math.min(12, this.brushCount + 1);
      const lowPad = this.pads
        .filter((p) => p.tile && p.tile.tier < MAX_TILE_TIER)
        .sort((a, b) => a.tile!.tier - b.tile!.tier)[0];
      if (lowPad?.tile) {
        lowPad.tile.tier += 1;
        lowPad.tile.mergeAnimTimer = 0.4;
      }
      this.visualEvents.push({
        kind: 'float_text',
        x: 0.5,
        y: 0.36,
        text: '🎁五关镇渊秘匣：赐灵笔×1 & 随机阵台直升1阶！',
        color: '#D97706'
      });
    }
    this.save.persist();

    if (this.stage >= 1500) {
      this.settleAndEnd(true, '功德圆满！彻底荡平太荒 1500 重九曲魔渊，证道鸿蒙！');
      return;
    }

    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.48,
      text: `第 ${this.stage} 关告捷！进军第 ${this.stage + 1} 关`,
      color: '#2F9E77'
    });
    this.setupStage(this.stage + 1);
  }
}
