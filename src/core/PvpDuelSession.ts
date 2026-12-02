import { SoundEngine } from '../audio/SoundEngine';
import { BALANCE_CONSTANTS } from '../config/featureFlags';
import { PROGRESSION_CONFIG, PvpDifficultyConfig } from '../config/progressionLimits';
import { ALL_CHARS_MAP, BASIC_CHARS, FUSION_RECIPES, getActiveDrawPool, getCharPanelAtk } from '../data/chars';
import { ELEMENT_META, getElementCounterResult } from '../data/elements';
import { getLitIdioms } from '../data/idioms';
import { MAX_TILE_TIER } from '../data/palette';
import {
  getPvpArenaConfig,
  getRivalSectProfile,
  PvpArenaConfig,
  PvpArenaId,
  RivalSectProfile
} from '../data/pvpArenas';
import { getPvpFormation, PvpFormationConfig } from '../data/stageMaps';
import {
  getSpellCooldownSec,
  getSpellLevelMult,
  IMMORTAL_SPELLS,
  IMMORTAL_SPELLS_MAP,
  resolveSpellEvolution,
  SpellEvolutionStage,
  SpellId
} from '../data/spells';
import { AvatarPowerConfig, getRealmAvatarPower, getRealmStage } from '../data/talents';
import { applyArmorDamage } from '../data/waves';
import { AssetKey, getCharFigurineKey } from '../render/AssetLoader';
import { VisualEvent } from './BattleSession';
import { FurnaceSystem } from './FurnaceSystem';
import { createTileUid, GridBoard } from './GridBoard';
import { buildSmartBrushChoices, HanziMergeRule } from './MergeSystem';
import { SeededRng } from './rng';
import { SaveSystem } from './SaveSystem';
import { BoardCell, BossSpriteKey, ElementType, FactionId, IdiomConfig, TileInstance } from './types';

export interface SectOuterTower {
  id: string;
  faction: FactionId;
  lane: 0 | 2; // 左翼外塔 (0) 与 右翼外塔 (2)
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  atkCd: number;
  armor: number;
  destroyed: boolean;
  hitFlash: number;
}

export interface DuelFighter {
  id: string;
  faction: FactionId;
  spriteKey: AssetKey;
  bossSprite?: BossSpriteKey;
  isPatriarch?: boolean; // 是否为禁地太上老祖 / 本尊三清道影
  isBossBeast?: boolean;
  charKey: string;
  hanzi: string;
  element: ElementType;
  isMelee: boolean;
  lane: number; // 0, 1, 2 三路演武战线
  x: number;
  y: number; // 0.10 (敌宗主殿前) .. 0.90 (我宗主殿前)
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  atkInterval: number;
  atkCd: number;
  range: number; // 近战约 0.085，远程约 0.34
  speed: number; // 慢节奏稳步推进 (0.038 ~ 0.056)
  armor: number;
  critRate: number;
  critMult: number;
  armorPen: number;
  dodgeRate: number;
  trueStrike: boolean;
  immortalWard: boolean; // 真仙境以上 Lv.4+ 修士自带一次仙衣免死金光
  tintColor: string;
  tier: number;
  castAnimTimer: number;
  stunTimer: number;
  freezeTimer: number;
  slowTimer: number;
  burnTimer: number;
  burnDps: number;
  hitFlash: number;
}

export interface DuelShot {
  style: 'sword' | 'fire' | 'thunder' | 'ice' | 'wind' | 'cleave';
  x: number;
  y: number;
  tx: number;
  ty: number;
  progress: number;
  color: string;
}

let duelSeq = 1;

/**
 * 模式二 V3.1 王牌升级：【万仙论道 · 个人境界天梯对战（1 ~ 1500 阶）】
 * 1. 微缩 3D 玉雕小人 + 慢移速厚血量拉锯战（还原《赵云与阿斗》百人斗法爽感）；
 * 2. 100% 复用八字 + 六大融合 + 四字神通 + 五灵克制(+50%伤) + 暴击/闪避/穿甲；
 * 3. 完整宗门防线：左右【诛邪飞剑外塔】+ 中路【护山八卦大阵】+ 中场【仙晶灵脉争夺】+ 30%残血【禁地太上老祖出关】；
 * 4. 18 重修为境界觉醒不同【本尊被动法则 + 主动本命仙术】；
 * 5. 按修为自由切换【六大修仙古战场】（独立天地法则 + 场景机关特技 + 修为倍率）！
 */
export class PvpDuelSession {
  public stage = 1;
  public rivalProfile!: RivalSectProfile;
  public arenaConfig!: PvpArenaConfig;
  public currentFormation: PvpFormationConfig = getPvpFormation(1);
  public difficultyConfig!: PvpDifficultyConfig;
  public avatarPower!: AvatarPowerConfig;
  public isBossStage = false;
  public bossRankTag = '';
  public spellCooldowns: Record<SpellId, number> = {
    spell_thunder: 0,
    spell_frost: 0,
    spell_aegis: 0,
    spell_domain: 0
  };
  public spellGcdTimer = 0;
  public thunderUsedInRun = 0;
  private aiSpellTimer = 24;

  public rng = new SeededRng(Date.now());
  public playerBoard = new GridBoard();
  public mergeRule = new HanziMergeRule();
  public playerFurnace = new FurnaceSystem(); // 我方镇宗紫金主殿
  public enemyFurnace = new FurnaceSystem();  // 敌方镇宗紫金主殿

  public outerTowers: SectOuterTower[] = [];
  public crystalOwner: 'neutral' | FactionId = 'neutral'; // 中场太初仙晶矿归属
  public activeElementCycle: ElementType = 'metal'; // 鸿蒙紫霄宫轮转当令五灵
  private envHazardTimer = 20;
  private baguaPulseTimer = 7.5;
  private swordPillTimer = 9.0; // 金丹境本尊剑丸计时

  // 本尊主动仙术 & 古战场机关技冷却
  public avatarSkillCd = 4;
  public avatarSkillMaxCd = 22;
  public terrainSkillCd = 6;
  public terrainSkillMaxCd = 24;
  public hasteBuffTimer = 0; // 虚空踏界 / 老祖鼓舞加速计时
  public enemyBoardFreezeTimer = 0; // 道祖紫霄鸿蒙印封盘计时

  // 双方禁地太上老祖是否已出关
  public playerPatriarchSummoned = false;
  public enemyPatriarchSummoned = false;

  // 敌方 10 格宗门阵盘
  public enemyTiles: Array<TileInstance | null> = Array(10).fill(null);
  private aiSpirit = 100;
  private aiActionTimer = 1.6;
  private bossSummonTimer = 14;
  private bossSummoned = false;

  public activeIdioms: IdiomConfig[] = [];
  public idiomCooldown = 14;

  public spiritStones = 140;
  public drawCount = 0;
  public meltProgress = 0;
  public brushCount = 1;
  public temperLevel = 0; // 局内【灵石淬阵】无限成长等级
  public soulHarvestStacks = 0; // 【魂】字本局噬魂增伤层数
  public matchElapsedSec = 0; // 对局时长（满90秒触发【决战天威】全局增伤破盾防膀胱局！）
  public isSuddenDeath = false;
  public inspectedCell: BoardCell | null = null;
  public supplyUsedInRun = false;
  public speedScale: 1 | 2 = 1;
  public paused = false;

  public fighters: DuelFighter[] = [];
  public shots: DuelShot[] = [];
  public visualEvents: VisualEvent[] = [];

  public brushTargetCell: BoardCell | null = null;
  public brushChoices: string[] | null = null;
  public selectingBrushTarget = false;

  public pendingRevivePrompt = false;
  public reviveUsed = false;
  public ended = false;
  public victory = false;
  public earnedCultivation = 0;
  public welfareBonusClaimed = false;
  public summaryText = '';

  constructor(
    private readonly save: SaveSystem,
    private readonly sound: SoundEngine
  ) {}

  /** 切换对战修仙古战场（满足境界要求即可实时切换并重开当前阶对局） */
  switchArena(arenaId: PvpArenaId): boolean {
    if (!this.save.selectPvpArena(arenaId)) return false;
    this.startMatch(this.stage);
    return true;
  }

  startMatch(stageOverride?: number): void {
    this.stage = Math.max(1, Math.min(1500, stageOverride ?? this.save.data.pvpStage));
    this.rng = new SeededRng((Date.now() ^ (this.stage * 2654435761)) >>> 0);

    this.rivalProfile = getRivalSectProfile(this.stage);
    this.currentFormation = getPvpFormation(this.stage);
    this.arenaConfig = getPvpArenaConfig(this.save.data.selectedArenaId);
    this.sound.setBgmMode('battle_boss');
    if (this.save.data.realmIndex < this.arenaConfig.unlockRealmIndex) {
      this.arenaConfig = getPvpArenaConfig('qingyun');
    }

    const myRealmIdx = this.save.data.realmIndex;
    const myRealm = getRealmStage(myRealmIdx);
    this.avatarPower = getRealmAvatarPower(myRealmIdx);

    this.isBossStage = this.stage % 10 === 0;
    this.bossRankTag =
      this.stage % 100 === 0
        ? '百阶帝劫大Boss'
        : this.stage % 50 === 0
          ? '五十阶魔主大Boss'
          : this.isBossStage
            ? '十阶护宗首座'
            : '';

    const tal = this.save.data.talents;
    const preBuffs = this.save.consumePreRunShopBuffs();

    this.playerBoard.reset();
    if (preBuffs.hasUnlockGrid) {
      this.playerBoard.unlockNextCells(25);
    }
    // 主殿厚血设计（叠加境界仙躯增幅 + 护炉根百分比成长），确保 1~1500 阶全程攻防拉锯，绝不被高阶小兵 1 刀秒杀！
    const realmBodyScale = 1 + myRealmIdx * 0.45 + Math.pow(myRealmIdx, 1.85) * 0.12;
    const myMainHp = Math.round(
      (280 + tal.hulu * 28 + myRealm.hpBonusFlat * 1.6) * (1 + tal.hulu * 0.03) * realmBodyScale
    );
    this.playerFurnace.reset(myMainHp, preBuffs.extraAegis);
    if (preBuffs.hasFurnacePill) {
      this.playerFurnace.addShield(Math.round(myMainHp * 0.55));
    }

    // 敌方主殿血量随 1~1500 阶由简入难平滑抬升（乘以 v4.2 匹配难度系数）
    this.difficultyConfig = this.save.getPvpDifficultyConfig();
    this.spellCooldowns = {
      spell_thunder: 0,
      spell_frost: 0,
      spell_aegis: 0,
      spell_domain: 0
    };
    this.spellGcdTimer = 0;
    this.thunderUsedInRun = 0;
    this.aiSpellTimer = 24;

    const diffStat = this.difficultyConfig.enemyStatMult;
    const stageCurve =
      (this.stage <= 25
        ? 180 + this.stage * 22
        : 730 + (this.stage - 25) * 55 + Math.pow(this.stage - 25, 1.52) * 8) * diffStat;
    const bossHpMult =
      this.stage % 100 === 0 ? 2.1 : this.stage % 50 === 0 ? 1.7 : this.isBossStage ? 1.35 : 1.0;
    this.enemyFurnace.reset(Math.round(stageCurve * bossHpMult));
    this.enemyFurnace.goldenBodyAvailable = false;

    // 初始化双方左/右【诛邪飞剑外塔】
    const playerTowerHp = Math.round(
      (140 + myRealm.hpBonusFlat * 0.65) * (1 + tal.jianta * 0.08) * realmBodyScale
    );
    const playerTowerAtk = Math.round(
      (18 + myRealmIdx * 10) * (1 + myRealm.atkBonusRatio * 0.45) * (1 + tal.jianta * 0.08)
    );
    const enemyTowerHp = Math.round(stageCurve * 0.42);
    const enemyTowerAtk = Math.round((14 + this.stage * 1.45) * diffStat);

    this.outerTowers = [
      {
        id: 'pt_L',
        faction: 'player',
        lane: 0,
        x: 0.19,
        y: 0.77,
        hp: playerTowerHp,
        maxHp: playerTowerHp,
        shield: Math.round(playerTowerHp * 0.2),
        atk: playerTowerAtk,
        atkCd: 0.8,
        armor: 25,
        destroyed: false,
        hitFlash: 0
      },
      {
        id: 'pt_R',
        faction: 'player',
        lane: 2,
        x: 0.81,
        y: 0.77,
        hp: playerTowerHp,
        maxHp: playerTowerHp,
        shield: Math.round(playerTowerHp * 0.2),
        atk: playerTowerAtk,
        atkCd: 1.1,
        armor: 25,
        destroyed: false,
        hitFlash: 0
      },
      {
        id: 'et_L',
        faction: 'enemy',
        lane: 0,
        x: 0.19,
        y: 0.23,
        hp: enemyTowerHp,
        maxHp: enemyTowerHp,
        shield: this.stage > 30 ? Math.round(enemyTowerHp * 0.18) : 0,
        atk: enemyTowerAtk,
        atkCd: 1.0,
        armor: 20,
        destroyed: false,
        hitFlash: 0
      },
      {
        id: 'et_R',
        faction: 'enemy',
        lane: 2,
        x: 0.81,
        y: 0.23,
        hp: enemyTowerHp,
        maxHp: enemyTowerHp,
        shield: this.stage > 30 ? Math.round(enemyTowerHp * 0.18) : 0,
        atk: enemyTowerAtk,
        atkCd: 1.3,
        armor: 20,
        destroyed: false,
        hitFlash: 0
      }
    ];

    this.spiritStones = 145 + tal.juling * 15 + tal.ziqi * 15 + (this.avatarPower.tier >= 1 ? 15 : 0);
    this.drawCount = 0;
    this.meltProgress = 0;
    this.brushCount = 1 + Math.floor(tal.danhuo / 10) + preBuffs.extraBrushes;
    this.temperLevel = 0;
    this.soulHarvestStacks = 0;
    this.matchElapsedSec = 0;
    this.isSuddenDeath = false;
    this.inspectedCell = null;
    this.supplyUsedInRun = false;
    this.speedScale = 1;
    this.paused = false;

    const cdReduce = Math.min(0.35, tal.jindi * 0.008);
    this.avatarSkillMaxCd = Math.round(this.avatarPower.cooldownSec * (1 - cdReduce));
    this.avatarSkillCd = 4.0;
    this.terrainSkillMaxCd = this.arenaConfig.terrainSkillCd;
    this.terrainSkillCd = 6.0;
    this.hasteBuffTimer = 0;
    this.enemyBoardFreezeTimer = 0;
    this.playerPatriarchSummoned = false;
    this.enemyPatriarchSummoned = false;
    this.crystalOwner = 'neutral';
    this.activeElementCycle = 'metal';
    this.envHazardTimer = 18;
    this.baguaPulseTimer = 7.0;
    this.swordPillTimer = 8.5;

    this.enemyTiles = Array(10).fill(null);
    this.aiSpirit = 80 + Math.min(180, this.stage * 5);
    this.aiActionTimer = this.stage <= 15 ? 2.4 : 1.5;
    this.bossSummonTimer = this.isBossStage ? 9.0 : 28.0;
    this.bossSummoned = false;

    this.fighters = [];
    this.shots = [];
    this.visualEvents = [];
    this.activeIdioms = [];
    this.idiomCooldown = BALANCE_CONSTANTS.IDIOM_GLOBAL_CD;

    this.brushTargetCell = null;
    this.brushChoices = null;
    this.selectingBrushTarget = false;
    this.pendingRevivePrompt = false;
    this.reviveUsed = false;
    this.ended = false;
    this.victory = false;
    this.earnedCultivation = 0;
    this.welfareBonusClaimed = false;

    // 开局赐予我方基础前排盾卫与剑修；大罗/道祖境额外赐高阶【道】麒麟镇盘！
    this.playerBoard.spawnTileAtEmpty('dun', 1, 2);
    this.playerBoard.spawnTileAtEmpty('jian', 1, 7);
    if (preBuffs.hasDaoSeed || this.avatarPower.tier >= 6) {
      this.playerBoard.spawnTileAtEmpty('wildcard_dao', 3, 0);
    }
    this.refreshIdioms();

    this.spawnAiTile();
    if (this.stage > 10) this.spawnAiTile();
  }

  private refreshIdioms(): void {
    const prevIds = new Set(this.activeIdioms.map((i) => i.id));
    this.activeIdioms = getLitIdioms(this.playerBoard.cells);
    for (const idm of this.activeIdioms) {
      this.save.unlockEntry('idiom', idm.id);
      if (!prevIds.has(idm.id)) {
        this.save.addBountyProgress('idiom_trigger', 1);
      }
    }
  }

  getCurrentDrawCost(): number {
    return Math.min(60, 20 + 2 * this.drawCount);
  }

  /** 获取当前【灵石淬阵】费用（后期溢出灵石转化为全军派兵战力与主殿金盾！） */
  getTemperCost(): number {
    return Math.round(220 * Math.pow(1.42, this.temperLevel));
  }

  temperArrayWithSpirit(): boolean {
    if (this.ended || this.pendingRevivePrompt) return false;
    const cost = this.getTemperCost();
    if (this.spiritStones < cost) return false;
    this.spiritStones -= cost;
    this.temperLevel += 1;
    if (!this.isSuddenDeath) {
      this.playerFurnace.addShield(Math.round(this.playerFurnace.maxHp * 0.2));
    }
    this.sound.playMerge(true);
    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.64,
      text: `灵石淬阵 Lv.${this.temperLevel} · 弟子战力+${this.temperLevel * 18}%！`,
      color: '#D97706'
    });
    return true;
  }

  /** 施放【鸿蒙升阶神石】：使棋盘最高阶（<Lv.9）字块直升 1 阶！ */
  useAscendStone(): boolean {
    if (this.ended) return false;
    const candidates = this.playerBoard.cells
      .filter((c) => c.tile && c.tile.tier < MAX_TILE_TIER)
      .sort((a, b) => b.tile!.tier - a.tile!.tier);
    if (candidates.length === 0) return false;
    if (!this.save.consumeAscendStone()) return false;

    const target =
      this.inspectedCell?.tile && this.inspectedCell.tile.tier < MAX_TILE_TIER
        ? this.inspectedCell
        : candidates[0];
    target.tile!.tier += 1;
    target.tile!.mergeAnimTimer = 0.42;
    this.inspectedCell = target;
    this.sound.playUltimateChord();
    const cfg = ALL_CHARS_MAP[target.tile!.charKey];
    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.68,
      text: `神石点化【${cfg?.hanzi ?? '字'}】直升 Lv.${target.tile!.tier}！`,
      color: '#D97706'
    });
    return true;
  }

  summonPlayerTile(): boolean {
    if (this.ended || this.pendingRevivePrompt) return false;
    const cost = this.getCurrentDrawCost();
    if (this.spiritStones < cost) return false;
    const empties = this.playerBoard.getUnlockedEmptyCells();
    if (empties.length === 0) return false;

    this.spiritStones -= cost;
    this.drawCount += 1;
    const zaohua = this.save.data.talents.zaohua * 0.014;
    const tier = this.rng.next() < zaohua ? 2 : 1;
    const pool = getActiveDrawPool(this.save.data.unlockedChars, this.save.data.disabledSecretChars);
    const picked = this.rng.pick(pool);
    const cell = this.playerBoard.spawnTileAtEmpty(
      picked.key,
      tier,
      this.rng.nextInt(0, empties.length - 1)
    );
    if (cell) {
      cell.tile!.attackCooldown = 0.5;
      this.refreshIdioms();
      this.sound.playJadePlace();
    }
    return true;
  }

  moveOrMergeCell(from: BoardCell, to: BoardCell): boolean {
    if (!from.tile || from === to || !to.unlocked) return false;
    if (!to.tile) {
      to.tile = from.tile;
      from.tile = null;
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
      this.sound.playJadePlace();
      return true;
    }

    to.tile = {
      uid: createTileUid(),
      charKey: prev.resultCharKey,
      tier: prev.resultTier,
      attackCooldown: 0.3,
      produceTimer: 0,
      mergeAnimTimer: 0.35,
      blessSpeedBonus: 0
    };
    from.tile = null;
    this.save.unlockEntry('char', prev.resultCharKey);
    this.refreshIdioms();
    this.sound.playMerge(Boolean(prev.isFusion));

    if (prev.isFusion) {
      this.save.addBountyProgress('fusion_craft', 1);
      // 合体~道祖境本尊被动【法相双生】：跨字融合立即双倍派兵奇袭！
      const lane = Math.min(2, Math.floor((to.col / 5) * 3));
      const mult = 1 + getRealmStage(this.save.data.realmIndex).atkBonusRatio + this.save.data.talents.jianxin * 0.05;
      this.spawnFighterFromTile('player', to.tile, lane, mult);
      if (this.avatarPower.tier >= 4 && this.rng.next() < 0.45) {
        this.spawnFighterFromTile('player', to.tile, (lane + 1) % 3, mult);
        this.visualEvents.push({
          kind: 'float_text',
          x: 0.5,
          y: 0.66,
          text: '法相双生 · 双路精锐出征！',
          color: '#D97706'
        });
      }
    }
    return true;
  }

  meltCellTile(cell: BoardCell): boolean {
    if (!cell.tile) return false;
    // 接入丹火根道基加成，并硬封顶 0.90 杜绝刷灵石漏洞
    const refundRatio = Math.min(
      0.9,
      BALANCE_CONSTANTS.MELT_REFUND_RATIO + this.save.data.talents.danhuo * 0.008
    );
    const prevDrawCost = Math.max(
      BALANCE_CONSTANTS.DRAW_COST_BASE,
      this.getCurrentDrawCost() - BALANCE_CONSTANTS.DRAW_COST_STEP
    );
    const refund = Math.max(
      14,
      Math.floor(prevDrawCost * Math.pow(1.55, cell.tile.tier - 1) * refundRatio)
    );
    cell.tile = null;
    this.spiritStones += refund;
    this.meltProgress += 1;
    this.refreshIdioms();
    this.sound.playMelt();
    if (this.meltProgress >= BALANCE_CONSTANTS.MELT_DAO_THRESHOLD) {
      this.meltProgress -= BALANCE_CONSTANTS.MELT_DAO_THRESHOLD;
      if (!this.playerBoard.spawnTileAtEmpty('wildcard_dao', 3, 0)) {
        this.spiritStones += 85;
      }
      this.refreshIdioms();
    }
    return true;
  }

  triggerAutoMerge(): number {
    const pairs = this.playerBoard.autoMergeTier1();
    if (pairs > 0) {
      this.refreshIdioms();
      this.sound.playMerge(false);
    }
    return pairs;
  }

  openBrushOnCell(cell: BoardCell): boolean {
    if (this.brushCount <= 0 || !cell.tile) return false;
    const cfg = ALL_CHARS_MAP[cell.tile.charKey];
    if (!cfg || cfg.kind === 'wildcard' || cfg.kind === 'fusion') return false;
    this.brushTargetCell = cell;
    this.brushChoices = buildSmartBrushChoices(
      cell.tile,
      this.playerBoard.cells,
      this.rng,
      this.save.data.unlockedChars,
      this.save.data.disabledSecretChars
    );
    this.selectingBrushTarget = false;
    this.sound.playClick();
    return true;
  }

  applyBrushChoice(key: string): boolean {
    if (!this.brushTargetCell?.tile || this.brushCount <= 0) return false;
    this.brushTargetCell.tile.charKey = key;
    this.brushTargetCell.tile.mergeAnimTimer = 0.32;
    this.brushCount -= 1;
    this.brushTargetCell = null;
    this.brushChoices = null;
    this.refreshIdioms();
    this.sound.playMerge(false);
    return true;
  }

  /** 施放【掌门本尊境界专属主动仙术】（炼气→道祖 6 大阶位完全不同体验！） */
  castAvatarSkill(): boolean {
    if (this.ended || this.avatarSkillCd > 0) return false;
    this.avatarSkillCd = this.avatarSkillMaxCd;
    this.sound.playUltimateChord();

    const tier = this.avatarPower.tier;
    const realm = getRealmStage(this.save.data.realmIndex);
    const powerScale = (1 + realm.atkBonusRatio) * (1 + this.save.data.talents.jindi * 0.09);

    if (tier === 1) {
      // 【御气护体】：全体友军套 30% 最大血护盾 + 修复我方外塔
      for (const f of this.fighters) {
        if (f.faction === 'player') f.shield += Math.round(f.maxHp * 0.32);
      }
      for (const tw of this.outerTowers) {
        if (tw.faction === 'player' && !tw.destroyed) {
          tw.hp = Math.min(tw.maxHp, tw.hp + Math.round(tw.maxHp * 0.18));
          tw.shield += Math.round(tw.maxHp * 0.2);
        }
      }
    } else if (tier === 2) {
      // 【元婴奇袭】：空投 2 尊高暴元婴剑卫直切敌方后排脆皮！
      for (const lane of [0, 2]) {
        this.spawnSpecialAvatarUnit('player', lane, 0.28, '元婴剑卫', 'unit_melee_blade', 'metal', 190 * powerScale, 42 * powerScale, true);
      }
      for (const f of this.fighters) {
        if (f.faction === 'enemy' && f.y < 0.38) f.stunTimer = Math.max(f.stunTimer, 1.5);
      }
    } else if (tier === 3) {
      // 【虚空踏界】：全军虚空加速 6 秒，移速攻速暴增并净化减速冰封！
      this.hasteBuffTimer = 6.0;
      for (const f of this.fighters) {
        if (f.faction === 'player') {
          f.freezeTimer = 0;
          f.slowTimer = 0;
          f.shield += Math.round(f.maxHp * 0.2);
        }
      }
    } else if (tier === 4) {
      // 【九霄渡劫雷】：天雷轰击敌群麻痹 2.2s 并碎裂敌方外塔护甲！
      const dmg = Math.round(135 * powerScale);
      for (const f of this.fighters) {
        if (f.faction === 'enemy') {
          f.hp -= dmg;
          f.stunTimer = Math.max(f.stunTimer, 2.2);
          f.hitFlash = 0.15;
        }
      }
      for (const tw of this.outerTowers) {
        if (tw.faction === 'enemy' && !tw.destroyed) {
          tw.shield = 0;
          tw.armor = 0;
          tw.hp -= Math.round(dmg * 0.7);
        }
      }
    } else if (tier === 5) {
      // 【一气化三清】：本尊化出 3 尊仙尊道影沿左中右三路同步出征！
      for (const lane of [0, 1, 2]) {
        this.spawnSpecialAvatarUnit('player', lane, 0.78, '三清道影', 'unit_patriarch', 'thunder', 340 * powerScale, 55 * powerScale, false);
      }
    } else {
      // 【紫霄鸿蒙印】（道祖级终极仙术）：全屏五色神雷 + 封印敌方棋盘派兵与外塔 4 秒！
      this.enemyBoardFreezeTimer = 4.2;
      const dmg = Math.round(210 * powerScale);
      for (const f of this.fighters) {
        if (f.faction === 'enemy') {
          f.hp -= dmg;
          f.stunTimer = Math.max(f.stunTimer, 2.5);
          f.hitFlash = 0.18;
        }
      }
      this.enemyFurnace.takeDamage(Math.round(dmg * 0.4));
    }

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.45,
      idiomName: `本尊仙术·${this.avatarPower.activeName}`,
      color: '#D97706'
    });
    return true;
  }

  /** 施放【当前修仙古战场专属天地机关特技】 */
  castTerrainSkill(): boolean {
    if (this.ended || this.terrainSkillCd > 0) return false;
    this.terrainSkillCd = this.terrainSkillMaxCd;
    this.sound.playMerge(true);

    const id = this.arenaConfig.id;
    const realmMult = 1 + getRealmStage(this.save.data.realmIndex).atkBonusRatio;

    if (id === 'qingyun') {
      this.spiritStones += 40;
      this.playerFurnace.addShield(Math.round(this.playerFurnace.maxHp * 0.15));
    } else if (id === 'shushan') {
      // 拔剑惊鸿：我方全体存活修士立刻向最近敌军齐射一道穿透剑气！
      const enemies = this.fighters.filter((e) => e.faction === 'enemy' && e.hp > 0);
      for (const ally of this.fighters) {
        if (ally.faction !== 'player') continue;
        const tgt = enemies[0];
        if (tgt) {
          tgt.hp -= Math.round(ally.atk * 1.15);
          tgt.hitFlash = 0.1;
          this.shots.push({
            style: 'sword',
            x: ally.x,
            y: ally.y,
            tx: tgt.x,
            ty: tgt.y,
            progress: 0,
            color: '#9A6B16'
          });
        }
      }
    } else if (id === 'lihuo') {
      const dmg = Math.round(95 * realmMult);
      for (const e of this.fighters) {
        if (e.faction === 'enemy') {
          e.hp -= dmg;
          e.armor = Math.max(0, Math.round(e.armor * 0.6));
          e.burnTimer = 4.0;
          e.burnDps = Math.round(28 * realmMult);
        }
      }
    } else if (id === 'beiming') {
      const enemies = this.fighters
        .filter((e) => e.faction === 'enemy' && e.hp > 0)
        .sort((a, b) => b.y - a.y)
        .slice(0, 5);
      for (const e of enemies) {
        e.freezeTimer = 2.8;
      }
    } else if (id === 'jiuxiao') {
      const dmg = Math.round(130 * realmMult);
      for (const tw of this.outerTowers) {
        if (tw.faction === 'enemy' && !tw.destroyed) {
          tw.shield = 0;
          tw.hp -= dmg;
          tw.hitFlash = 0.18;
        }
      }
      this.enemyFurnace.shield = 0;
      this.enemyFurnace.takeDamage(Math.round(dmg * 0.5));
    } else if (id === 'hongmeng') {
      for (const ally of this.fighters) {
        if (ally.faction === 'player') {
          ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * 0.35));
        }
      }
      this.playerBoard.spawnTileAtEmpty(this.rng.pick(BASIC_CHARS).key, 3, 0);
    }

    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.48,
      text: `战场秘术【${this.arenaConfig.terrainSkillName}】!`,
      color: this.arenaConfig.accentColor
    });
    return true;
  }

  /** 局内仙鹤赐灵福利（预留 BOSS_SPIRIT_PACK 激励位） */
  grantSpiritSupplyWelfare(isAdVideo: boolean): void {
    if (this.supplyUsedInRun) return;
    this.supplyUsedInRun = true;
    const bonus = isAdVideo ? 145 : 90;
    this.spiritStones += bonus;
    this.playerBoard.spawnTileAtEmpty(isAdVideo ? 'wildcard_dao' : 'jian', 2, 0);
    this.refreshIdioms();
    this.sound.playUltimateChord();
    this.visualEvents.push({
      kind: 'float_text',
      x: 0.5,
      y: 0.62,
      text: `仙鹤空投 +${bonus}灵石！`,
      color: '#D97706'
    });
  }

  castThunderTalisman(): boolean {
    if (
      this.ended ||
      this.thunderUsedInRun >= PROGRESSION_CONFIG.maxThunderTalismanPerRun ||
      !this.save.consumeThunderTalisman()
    ) {
      return false;
    }
    this.thunderUsedInRun += 1;
    this.sound.playUltimateChord();
    let boardAtk = 50;
    for (const c of this.playerBoard.cells) {
      if (c.tile && ALL_CHARS_MAP[c.tile.charKey]) {
        boardAtk += getCharPanelAtk(c.tile.charKey, c.tile.tier);
      }
    }
    const mult = 1 + getRealmStage(this.save.data.realmIndex).atkBonusRatio + this.temperLevel * 0.18;
    for (const f of this.fighters) {
      if (f.faction === 'enemy') {
        const pct = f.maxHp * (f.isBossBeast || f.isPatriarch ? 0.2 : 0.35);
        f.hp -= Math.round(pct + boardAtk * mult * 1.8);
        f.stunTimer = 2.8;
        f.hitFlash = 0.15;
      }
    }
    this.enemyFurnace.takeDamage(
      Math.round(this.enemyFurnace.maxHp * 0.15 + boardAtk * mult * 1.2)
    );
    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.38,
      idiomName: '紫霄神雷轰顶',
      color: '#7C3AED'
    });
    return true;
  }

  /** v4.2 获取 PvP 模式本命仙法实时状态 */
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

  /** v4.2 PvP 施放四大本命仙法（统一乘 0.55 PvP 平衡系数，杜绝一发秒主殿） */
  castImmortalSpell(id: SpellId): boolean {
    if (this.ended || this.paused || this.pendingRevivePrompt) return false;
    const st = this.getSpellRuntimeState(id);
    if (!st.ready) return false;
    this.spellCooldowns[id] = st.maxCd;
    this.spellGcdTimer = PROGRESSION_CONFIG.spellGlobalCooldownSec;

    const lvMult = getSpellLevelMult(st.level);
    const evo = st.evo;
    const realm = getRealmStage(this.save.data.realmIndex);
    let boardAtk = 50;
    for (const c of this.playerBoard.cells) {
      if (c.tile && ALL_CHARS_MAP[c.tile.charKey]) {
        boardAtk += getCharPanelAtk(c.tile.charKey, c.tile.tier);
      }
    }
    const power = boardAtk * (1 + realm.atkBonusRatio) * (1 + this.temperLevel * 0.18) * lvMult * 0.55;
    this.sound.playUltimateChord();

    if (id === 'spell_thunder') {
      const dmg = Math.round(power * evo.powerScale);
      for (const f of this.fighters) {
        if (f.faction === 'enemy') {
          f.hp -= dmg;
          f.hitFlash = 0.14;
          if (evo.stage >= 4) f.stunTimer = Math.max(f.stunTimer, 1.1);
        }
      }
      this.enemyFurnace.takeDamage(Math.round(dmg * 0.25));
    } else if (id === 'spell_frost') {
      const dmg = Math.round(power * evo.powerScale);
      for (const f of this.fighters) {
        if (f.faction === 'enemy') {
          f.hp -= dmg;
          f.freezeTimer = Math.max(f.freezeTimer, Math.min(2.0, evo.secondaryValue));
          f.slowTimer = Math.max(f.slowTimer, evo.extraValue);
        }
      }
    } else if (id === 'spell_aegis') {
      this.playerFurnace.healByMaxRatio(Math.min(0.45, evo.powerScale));
      this.playerFurnace.addShield(Math.round(this.playerFurnace.maxHp * Math.min(0.55, evo.secondaryValue)));
      for (const f of this.fighters) {
        if (f.faction === 'player') {
          f.shield += Math.round(f.maxHp * 0.25);
        }
      }
    } else if (id === 'spell_domain') {
      this.hasteBuffTimer = Math.max(this.hasteBuffTimer, evo.extraValue);
      this.spiritStones += 45 + evo.stage * 10;
    }

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.42,
      idiomName: `仙法·${evo.name}`,
      color: evo.color
    });
    return true;
  }

  executeRevive(): void {
    if (!this.pendingRevivePrompt || this.reviveUsed) return;
    this.pendingRevivePrompt = false;
    this.reviveUsed = true;
    this.playerFurnace.hp = Math.max(1, Math.round(this.playerFurnace.maxHp * 0.65));
    this.playerFurnace.addShield(Math.round(this.playerFurnace.maxHp * 0.35));
    this.playerFurnace.invulnTimer = 3.5;
    this.sound.playUltimateChord();

    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i];
      if (f.faction === 'enemy' && f.y > 0.46) {
        if (f.isBossBeast || f.isPatriarch) {
          f.y = 0.28;
          f.stunTimer = 2.6;
        } else {
          this.fighters.splice(i, 1);
        }
      }
    }
    if (!this.playerBoard.spawnTileAtEmpty('wildcard_dao', 3, 0)) {
      this.spiritStones += 100;
    }
    this.refreshIdioms();
  }

  declineRevive(): void {
    this.pendingRevivePrompt = false;
    this.playerFurnace.hp = 0;
    this.finishMatch(false);
  }

  update(rawDt: number): void {
    if (this.ended || this.paused || this.pendingRevivePrompt || this.brushChoices) return;
    const dt = Math.min(0.05, rawDt) * this.speedScale;

    this.playerFurnace.update(dt);
    this.enemyFurnace.update(dt);

    // 90 秒【决战天威】机制：全局伤害每秒 +15% 且清空新生成护盾，彻底杜绝双肉盾无限膀胱死局！
    this.matchElapsedSec += dt;
    if (!this.isSuddenDeath && this.matchElapsedSec >= 90) {
      this.isSuddenDeath = true;
      this.playerFurnace.shield = 0;
      this.enemyFurnace.shield = 0;
      this.sound.playUltimateChord();
      this.visualEvents.push({
        kind: 'idiom_cast',
        x: 0.5,
        y: 0.45,
        idiomName: '决战天威·破盾增伤！',
        color: '#991B1B'
      });
    }

    if (this.avatarSkillCd > 0) this.avatarSkillCd = Math.max(0, this.avatarSkillCd - dt);
    if (this.terrainSkillCd > 0) this.terrainSkillCd = Math.max(0, this.terrainSkillCd - dt);
    if (this.spellGcdTimer > 0) this.spellGcdTimer = Math.max(0, this.spellGcdTimer - dt);
    for (const sp of IMMORTAL_SPELLS) {
      if (this.spellCooldowns[sp.id] > 0) {
        this.spellCooldowns[sp.id] = Math.max(0, this.spellCooldowns[sp.id] - dt);
      }
    }
    // 困难/宗师敌宗 AI 定时施放敌方仙法反制（保证攻防有来有回）
    if (this.difficultyConfig?.aiSpellEnabled && this.enemyBoardFreezeTimer <= 0) {
      this.aiSpellTimer -= dt;
      if (this.aiSpellTimer <= 0) {
        this.aiSpellTimer = this.difficultyConfig.id === 'master' ? 22 : 28;
        const aiDmg = Math.round((30 + this.stage * 2.2) * this.difficultyConfig.enemyStatMult);
        for (const f of this.fighters) {
          if (f.faction === 'player') {
            f.hp -= aiDmg;
            f.hitFlash = 0.12;
          }
        }
        this.visualEvents.push({
          kind: 'float_text',
          x: 0.5,
          y: 0.3,
          text: `${this.rivalProfile.masterName}·敌宗仙法！`,
          color: '#7C3AED'
        });
      }
    }
    if (this.hasteBuffTimer > 0) this.hasteBuffTimer = Math.max(0, this.hasteBuffTimer - dt);
    if (this.enemyBoardFreezeTimer > 0) {
      this.enemyBoardFreezeTimer = Math.max(0, this.enemyBoardFreezeTimer - dt);
    }

    // 本尊炼气被动回血 & 金丹剑丸自动贯穿
    if (this.avatarPower.tier >= 1) {
      this.playerFurnace.hp = Math.min(this.playerFurnace.maxHp, this.playerFurnace.hp + dt * 1.8);
    }
    if (this.avatarPower.tier >= 2) {
      this.swordPillTimer -= dt;
      if (this.swordPillTimer <= 0) {
        this.swordPillTimer = 9.0;
        const enemies = this.fighters.filter((e) => e.faction === 'enemy' && e.hp > 0);
        if (enemies.length > 0) {
          const tgt = enemies[0];
          const pillDmg = Math.round(55 * (1 + getRealmStage(this.save.data.realmIndex).atkBonusRatio));
          tgt.hp -= pillDmg;
          tgt.hitFlash = 0.1;
          this.shots.push({
            style: 'sword',
            x: 0.5,
            y: 0.88,
            tx: tgt.x,
            ty: tgt.y,
            progress: 0,
            color: '#D97706'
          });
        }
      }
    }

    // 1. 中场仙晶灵脉占领判定 & 自然回灵
    const arenaRegenBonus = this.arenaConfig.id === 'qingyun' ? 1.18 : 1.0;
    let pMid = 0;
    let eMid = 0;
    for (const f of this.fighters) {
      if (f.y >= 0.35 && f.y <= 0.65) {
        if (f.faction === 'player') pMid++;
        else eMid++;
      }
    }
    this.crystalOwner = pMid > eMid ? 'player' : eMid > pMid ? 'enemy' : 'neutral';

    const crystalBonusP = this.crystalOwner === 'player' ? 4.5 : 0;
    const crystalBonusE = this.crystalOwner === 'enemy' ? 4.0 : 0;
    this.spiritStones += dt * (4.4 * arenaRegenBonus + crystalBonusP);
    if (this.enemyBoardFreezeTimer <= 0) {
      const aiRate = this.stage <= 15 ? 3.1 : 4.0 + Math.min(9.5, this.stage * 0.12);
      this.aiSpirit += dt * (aiRate * arenaRegenBonus + crystalBonusE);
    }

    // 2. 古战场天地环境法则周期触发
    this.updateArenaEnvironmentLaws(dt);

    // 3. 双方【护山八卦大阵】周期套盾与回血（决战天威开启后禁止再叠盾）
    this.baguaPulseTimer -= dt;
    if (this.baguaPulseTimer <= 0 && !this.isSuddenDeath) {
      this.baguaPulseTimer = 8.0;
      const zhenDunCount = this.playerBoard.cells.filter(
        (c) => c.tile && (c.tile.charKey === 'zhen' || c.tile.charKey === 'dun')
      ).length;
      const shieldVal = Math.round(
        (16 + zhenDunCount * 14) * (1 + this.save.data.talents.zhoutian * 0.07)
      );
      this.playerFurnace.addShield(shieldVal);
      for (const f of this.fighters) {
        if (f.faction === 'player' && f.y > 0.58) {
          f.shield += Math.round(shieldVal * 0.65);
        } else if (f.faction === 'enemy' && f.y < 0.42 && this.stage > 25) {
          f.shield += Math.round(12 + this.stage * 1.2);
        }
      }
    }

    // 4. 敌宗 AI 门派流派抽字与合成（封盘期间暂停）
    if (this.enemyBoardFreezeTimer <= 0) {
      this.aiActionTimer -= dt;
      if (this.aiActionTimer <= 0) {
        this.aiActionTimer = this.stage <= 20 ? 2.1 : Math.max(0.95, 1.75 - this.stage * 0.004);
        this.stepAiBoard();
      }
    }

    // 5. 十阶/五十阶/百阶护宗神兽助阵
    if (!this.bossSummoned && this.isBossStage) {
      this.bossSummonTimer -= dt;
      if (this.bossSummonTimer <= 0) {
        this.bossSummoned = true;
        this.summonEnemyBossBeast();
      }
    }

    // 6. 检查双方 30%（紫霄宫为 42%）残血高潮【禁地太上老祖出关！】
    const patriarchRatio = this.arenaConfig.id === 'hongmeng' ? 0.42 : 0.32;
    if (
      !this.playerPatriarchSummoned &&
      this.playerFurnace.hp > 0 &&
      this.playerFurnace.hp <= this.playerFurnace.maxHp * patriarchRatio
    ) {
      this.playerPatriarchSummoned = true;
      this.summonGrandPatriarch('player');
    }
    if (
      !this.enemyPatriarchSummoned &&
      this.stage >= 15 &&
      this.enemyFurnace.hp > 0 &&
      this.enemyFurnace.hp <= this.enemyFurnace.maxHp * patriarchRatio
    ) {
      this.enemyPatriarchSummoned = true;
      this.summonGrandPatriarch('enemy');
    }

    // 7. 棋盘派兵 + 诛邪外塔射击 + 战场小人慢推交锋 + 四字神通
    this.updateSpawnerBoard(dt);
    this.updateOuterTowers(dt);
    this.updateFieldFighters(dt);
    this.updateShots(dt);

    if (this.activeIdioms.length > 0 && this.fighters.some((f) => f.faction === 'enemy')) {
      this.idiomCooldown -= dt;
      if (this.idiomCooldown <= 0) {
        this.idiomCooldown = BALANCE_CONSTANTS.IDIOM_GLOBAL_CD;
        this.castActiveIdioms();
      }
    }

    // 8. 胜负结算
    if (this.enemyFurnace.hp <= 0) {
      this.finishMatch(true);
    } else if (this.playerFurnace.hp <= 0 && !this.pendingRevivePrompt) {
      this.finishMatch(false);
    }
  }

  private updateArenaEnvironmentLaws(dt: number): void {
    // 离火焚天谷中场熔岩微灼烧
    if (this.arenaConfig.id === 'lihuo') {
      for (const f of this.fighters) {
        if (f.y > 0.44 && f.y < 0.56 && f.shield <= 0) {
          f.hp -= dt * (4 + this.stage * 0.4);
        }
      }
    }

    this.envHazardTimer -= dt;
    if (this.envHazardTimer > 0) return;
    this.envHazardTimer = 20;

    if (this.arenaConfig.id === 'shushan') {
      // 蜀山残剑雨刺伤无护盾单位
      for (const f of this.fighters) {
        if (f.shield <= 0) {
          f.hp -= Math.round(f.maxHp * 0.08);
          f.hitFlash = 0.08;
        }
      }
      this.visualEvents.push({
        kind: 'float_text',
        x: 0.5,
        y: 0.5,
        text: '蜀山残剑雨（有护盾免伤）',
        color: '#9A6B16'
      });
    } else if (this.arenaConfig.id === 'jiuxiao') {
      // 九霄雷劫劈向全场当前血最高单位
      const tankiest = [...this.fighters].sort((a, b) => b.hp - a.hp)[0];
      if (tankiest) {
        tankiest.hp -= Math.round(tankiest.maxHp * 0.16);
        tankiest.stunTimer = 1.0;
        this.visualEvents.push({
          kind: 'lightning_chain',
          x: tankiest.x,
          y: tankiest.y,
          points: [
            { x: tankiest.x, y: 0.02 },
            { x: tankiest.x, y: tankiest.y }
          ],
          color: '#7C3AED'
        });
      }
    } else if (this.arenaConfig.id === 'hongmeng') {
      const elems: ElementType[] = ['metal', 'wind', 'thunder', 'ice', 'fire'];
      this.activeElementCycle =
        elems[(elems.indexOf(this.activeElementCycle) + 1) % elems.length];
      this.visualEvents.push({
        kind: 'float_text',
        x: 0.5,
        y: 0.5,
        text: `鸿蒙天时轮转：【${ELEMENT_META[this.activeElementCycle].name}】+55%伤!`,
        color: ELEMENT_META[this.activeElementCycle].color
      });
    }
  }

  /** 禁地太上老祖破关显圣！（双方绝境高潮场面） */
  private summonGrandPatriarch(faction: FactionId): void {
    this.sound.playUltimateChord();
    const isPlayer = faction === 'player';
    const realm = getRealmStage(this.save.data.realmIndex);
    const jindiBonus = 1 + this.save.data.talents.jindi * 0.09;

    const realmIdx = this.save.data.realmIndex;
    const realmBodyScale = 1 + realmIdx * 0.45 + Math.pow(realmIdx, 1.85) * 0.12;
    const hp = isPlayer
      ? Math.round((560 + realm.hpBonusFlat * 2.0) * jindiBonus * realmBodyScale)
      : Math.round(this.enemyFurnace.maxHp * 0.52);
    const atk = isPlayer
      ? Math.round(68 * (1 + realm.atkBonusRatio) * jindiBonus)
      : Math.round(32 + this.stage * 2.6);

    // 震退敌军并鼓舞本宗弟子！
    for (const f of this.fighters) {
      if (f.faction !== faction) {
        if ((isPlayer && f.y > 0.42) || (!isPlayer && f.y < 0.58)) {
          f.y = Math.max(0.14, Math.min(0.86, f.y + (isPlayer ? -0.18 : 0.18)));
          f.stunTimer = Math.max(f.stunTimer, 2.0);
        }
      }
    }
    if (isPlayer) this.hasteBuffTimer = Math.max(this.hasteBuffTimer, 8.0);

    this.fighters.push({
      id: `df_${duelSeq++}`,
      faction,
      spriteKey: 'unit_patriarch',
      isPatriarch: true,
      charKey: 'fusion_zhu',
      hanzi: '祖',
      element: isPlayer ? 'thunder' : this.rivalProfile.mainElement,
      isMelee: false,
      lane: 1,
      x: 0.5,
      y: isPlayer ? 0.84 : 0.16,
      hp,
      maxHp: hp,
      shield: Math.round(hp * 0.3),
      atk,
      atkInterval: 0.95,
      atkCd: 0.3,
      range: 0.34,
      speed: 0.036,
      armor: 55,
      critRate: 0.35,
      critMult: 2.1,
      armorPen: 0.4,
      dodgeRate: 0.12,
      trueStrike: true,
      immortalWard: true,
      tintColor: isPlayer ? '#D97706' : '#9333EA',
      tier: 6,
      castAnimTimer: 0.35,
      stunTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      hitFlash: 0
    });

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: isPlayer ? 0.65 : 0.28,
      idiomName: isPlayer ? '本宗禁地·太上老祖出关！' : `${this.rivalProfile.sectTitle}·护宗老祖降临！`,
      color: isPlayer ? '#C83E37' : '#7C3AED'
    });
  }

  private spawnSpecialAvatarUnit(
    faction: FactionId,
    lane: number,
    spawnY: number,
    label: string,
    spriteKey: AssetKey,
    element: ElementType,
    hp: number,
    atk: number,
    isMelee: boolean
  ): void {
    this.fighters.push({
      id: `df_${duelSeq++}`,
      faction,
      spriteKey,
      isPatriarch: spriteKey === 'unit_patriarch',
      charKey: 'fusion_yu',
      hanzi: label.slice(0, 1),
      element,
      isMelee,
      lane,
      x: 0.2 + lane * 0.3,
      y: spawnY,
      hp: Math.round(hp),
      maxHp: Math.round(hp),
      shield: Math.round(hp * 0.2),
      atk: Math.round(atk),
      atkInterval: 0.85,
      atkCd: 0.2,
      range: isMelee ? 0.095 : 0.32,
      speed: 0.052,
      armor: 35,
      critRate: 0.3,
      critMult: 2.0,
      armorPen: 0.3,
      dodgeRate: 0.1,
      trueStrike: true,
      immortalWard: false,
      tintColor: '#D97706',
      tier: 5,
      castAnimTimer: 0.25,
      stunTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      hitFlash: 0
    });
  }

  private stepAiBoard(): void {
    // 30阶以上宗门首座懂得同字升阶与跨字融合！
    const allowFusion = this.stage > 28;
    for (let i = 0; i < this.enemyTiles.length; i++) {
      const a = this.enemyTiles[i];
      if (!a) continue;
      for (let j = i + 1; j < this.enemyTiles.length; j++) {
        const b = this.enemyTiles[j];
        if (!b) continue;
        const prev = this.mergeRule.previewMerge(a, b);
        if (prev.canMerge && prev.resultCharKey && prev.resultTier) {
          if (prev.isFusion && !allowFusion) continue;
          this.enemyTiles[i] = {
            uid: createTileUid(),
            charKey: prev.resultCharKey,
            tier: prev.resultTier,
            attackCooldown: 1.1,
            produceTimer: 0,
            mergeAnimTimer: 0.3,
            blessSpeedBonus: 0
          };
          this.enemyTiles[j] = null;
          return;
        }
      }
    }

    if (this.aiSpirit >= 24) {
      if (this.spawnAiTile()) {
        this.aiSpirit -= 24;
      }
    }
  }

  private spawnAiTile(): boolean {
    const emptyIdx: number[] = [];
    this.enemyTiles.forEach((t, idx) => {
      if (!t) emptyIdx.push(idx);
    });
    if (emptyIdx.length === 0) return false;
    const slot = this.rng.pick(emptyIdx);
    const baseStageTier = 1 + Math.min(4, Math.floor(this.stage / 320));
    const highChance = this.stage <= 15 ? 0.05 : Math.min(0.55, this.stage * 0.005);
    const tier = Math.min(MAX_TILE_TIER, baseStageTier + (this.rng.next() < highChance ? 1 : 0));

    // 72% 概率抽取该门派擅长的本命字，仙界高阶 AI 更会驱使镇派秘传神字！
    const secretPool = ['zhan', 'du', 'xing', 'long', 'di', 'sheng', 'hun'];
    let charKey = this.rng.pick(BASIC_CHARS).key;
    if (this.stage > 140 && this.rng.next() < 0.28) {
      charKey = this.rng.pick(secretPool);
    } else if (this.rng.next() < 0.72 && this.rivalProfile.favoredCharKeys.length > 0) {
      const candidate = this.rng.pick(this.rivalProfile.favoredCharKeys);
      if (!candidate.startsWith('fusion_') || this.stage > 80) {
        charKey = candidate;
      }
    }
    void FUSION_RECIPES;

    this.enemyTiles[slot] = {
      uid: createTileUid(),
      charKey,
      tier: charKey.startsWith('fusion_') ? Math.max(2, tier) : tier,
      attackCooldown: 1.3,
      produceTimer: 0,
      mergeAnimTimer: 0.25,
      blessSpeedBonus: 0
    };
    return true;
  }

  private summonEnemyBossBeast(): void {
    const sprites: BossSpriteKey[] = ['boss_bear', 'boss_fox', 'boss_tortoise', 'boss_tiger'];
    let sprite: BossSpriteKey;
    if (this.stage % 100 === 0) {
      sprite =
        this.stage >= 800
          ? 'boss_chaos1500'
          : this.stage > 300
            ? 'boss_sword_emp'
            : 'boss_emperor100';
    } else if (this.stage % 50 === 0) {
      sprite =
        this.stage > 750
          ? 'boss_sword_emp'
          : this.stage > 300
            ? 'boss_kunpeng'
            : 'boss_demon50';
    } else {
      sprite = sprites[Math.floor(this.stage / 10) % sprites.length];
    }

    const hp = Math.round(this.enemyFurnace.maxHp * 0.45);
    this.fighters.push({
      id: `df_${duelSeq++}`,
      faction: 'enemy',
      spriteKey: 'unit_summon_qilin',
      bossSprite: sprite,
      isBossBeast: true,
      charKey: 'dun',
      hanzi: '兽',
      element: this.rivalProfile.mainElement,
      isMelee: true,
      lane: 1,
      x: 0.5,
      y: 0.16,
      hp,
      maxHp: hp,
      shield: 0,
      atk: Math.round(28 + this.stage * 3.2),
      atkInterval: 1.2,
      atkCd: 0.4,
      range: 0.11,
      speed: 0.036,
      armor: 38,
      critRate: 0.18,
      critMult: 1.8,
      armorPen: 0.2,
      dodgeRate: 0.08,
      trueStrike: false,
      immortalWard: false,
      tintColor: '#C83E37',
      tier: 5,
      castAnimTimer: 0,
      stunTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      hitFlash: 0
    });
    this.sound.playUltimateChord();
  }

  private updateSpawnerBoard(dt: number): void {
    const tal = this.save.data.talents;
    const realm = getRealmStage(this.save.data.realmIndex);
    const playerMult =
      1 +
      realm.atkBonusRatio +
      tal.jianxin * 0.05 +
      this.temperLevel * 0.18 +
      this.soulHarvestStacks * 0.015;

    let activeJu = 0;
    for (const cell of this.playerBoard.cells) {
      const t = cell.tile;
      if (!t) continue;
      if (t.mergeAnimTimer > 0) t.mergeAnimTimer = Math.max(0, t.mergeAnimTimer - dt);

      if (t.charKey === 'ju' || t.charKey === 'fusion_xian') {
        activeJu++;
        t.produceTimer += dt;
        if (t.produceTimer >= 3.0) {
          t.produceTimer -= 3.0;
          const soft = activeJu > BALANCE_CONSTANTS.MAX_ACTIVE_JU ? 0.5 : 1.0;
          const gain = Math.round((t.charKey === 'fusion_xian' ? 15 : 7) * t.tier * soft);
          this.spiritStones += gain;
        }
        continue;
      }
      if (t.charKey === 'zhen') continue;

      const buffs = this.playerBoard.getCellBuffs(cell.row, cell.col, false);
      const spawnEvery = Math.max(2.1, 4.4 - t.tier * 0.22) / (1 + buffs.atkSpeedBonus * 0.45);
      t.attackCooldown -= dt;
      if (t.attackCooldown <= 0) {
        t.attackCooldown = spawnEvery;
        const lane = Math.min(2, Math.floor((cell.col / 5) * 3));
        this.spawnFighterFromTile('player', t, lane, playerMult * (1 + buffs.dmgBonus));
      }
    }

    if (this.enemyBoardFreezeTimer > 0) return;

    // 敌宗按 1~1500 阶平滑难度曲线派兵（乘以四档匹配难度系数）
    const enemyMult =
      (this.stage <= 15
        ? 0.68 + this.stage * 0.05
        : 1.45 + (this.stage - 15) * 0.025 + Math.pow(this.stage - 15, 1.08) * 0.008) *
      (this.difficultyConfig?.enemyStatMult ?? 1.0);

    this.enemyTiles.forEach((t, idx) => {
      if (!t) return;
      if (t.charKey === 'zhen' || t.charKey === 'ju') {
        this.aiSpirit += dt * 1.5 * t.tier;
        return;
      }
      t.attackCooldown -= dt;
      const spawnEvery = this.stage <= 15 ? 5.2 : Math.max(2.5, 4.8 - t.tier * 0.2);
      if (t.attackCooldown <= 0) {
        t.attackCooldown = spawnEvery;
        const lane = idx % 3;
        this.spawnFighterFromTile('enemy', t, lane, enemyMult);
      }
    });
  }

  private spawnFighterFromTile(
    faction: FactionId,
    tile: TileInstance,
    lane: number,
    statMult: number
  ): void {
    const count = this.fighters.filter((f) => f.faction === faction).length;
    if (count >= 30) return;

    const cfg = ALL_CHARS_MAP[tile.charKey];
    if (!cfg) return;

    const tal = this.save.data.talents;
    const isTankMelee = tile.charKey === 'dun' || tile.charKey === 'fusion_lian';
    const isBladeMelee =
      tile.charKey === 'jian' ||
      tile.charKey === 'zhan' ||
      tile.charKey === 'fusion_lu' ||
      tile.charKey === 'wildcard_dao';
    const isMelee = isTankMelee || isBladeMelee;
    const isSecretPower =
      cfg.kind === 'fusion' ||
      tile.charKey === 'long' ||
      tile.charKey === 'di' ||
      tile.charKey === 'sheng';

    const tierScale = Math.pow(1.88, tile.tier - 1) * (isSecretPower ? 1.88 : 1.0);
    // 厚血慢推模型：前排重盾血量丰厚能顶几十刀，远程后排脆但法术猛！
    const baseHp = isTankMelee ? 260 : isMelee ? 175 : 96;
    const baseAtk = isTankMelee ? 15 : isMelee ? 23 : 27;

    const hpTalentMult = faction === 'player' ? 1 + tal.xuanjia * 0.06 : 1.0;
    const fusionTalentMult =
      faction === 'player' && cfg.kind === 'fusion' ? 1 + tal.wanfa * 0.05 : 1.0;

    const hp = Math.round(baseHp * tierScale * statMult * hpTalentMult);
    const atk = Math.round(baseAtk * tierScale * statMult * fusionTalentMult);

    // 若已拔掉敌方对应侧外塔，出兵阵线自动前推！
    const enemyLaneTowerDestroyed = this.outerTowers.some(
      (tw) => tw.faction !== faction && tw.lane === lane && tw.destroyed
    );
    const startY =
      faction === 'player'
        ? enemyLaneTowerDestroyed
          ? 0.78
          : 0.86
        : enemyLaneTowerDestroyed
          ? 0.22
          : 0.14;

    const laneX = 0.2 + lane * 0.3 + (this.rng.next() - 0.5) * 0.06;
    const baseSpd = isTankMelee ? 0.038 : isMelee ? 0.052 : 0.041;
    const arenaSpdMod = this.arenaConfig.id === 'beiming' ? 0.8 : 1.0;

    this.fighters.push({
      id: `df_${duelSeq++}`,
      faction,
      spriteKey: getCharFigurineKey(tile.charKey),
      charKey: tile.charKey,
      hanzi: cfg.hanzi,
      element: cfg.element,
      isMelee,
      lane,
      x: laneX,
      y: startY,
      hp,
      maxHp: hp,
      shield: isTankMelee ? Math.round(hp * 0.18) : 0,
      atk,
      atkInterval: isMelee ? 0.92 : 1.12,
      atkCd: 0.25,
      range: isMelee ? 0.088 : 0.33,
      speed: baseSpd * arenaSpdMod * (faction === 'player' && this.avatarPower.tier >= 3 ? 1.1 : 1.0),
      armor: isTankMelee ? 42 : isMelee ? 20 : 5,
      critRate:
        cfg.critRate +
        (faction === 'player' ? tal.tiangang * 0.008 : 0) +
        (this.arenaConfig.id === 'shushan' && cfg.element === 'metal' ? 0.15 : 0),
      critMult: cfg.critMult + (faction === 'player' ? tal.tiangang * 0.02 : 0),
      armorPen: cfg.armorPen + (faction === 'player' ? tal.pomo * 0.01 : 0),
      dodgeRate:
        this.arenaConfig.id === 'jiuxiao'
          ? 0
          : (tile.charKey === 'feng' ? 0.18 : 0.05) +
            (faction === 'player' ? tal.liuyun * 0.007 : 0),
      trueStrike: cfg.trueStrike || this.arenaConfig.id === 'jiuxiao',
      immortalWard: faction === 'player' && this.avatarPower.tier >= 5 && tile.tier >= 4,
      tintColor: cfg.colorAccent,
      tier: tile.tier,
      castAnimTimer: 0,
      stunTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      hitFlash: 0
    });
  }

  private updateOuterTowers(dt: number): void {
    for (const tw of this.outerTowers) {
      if (tw.destroyed) continue;
      if (tw.hitFlash > 0) tw.hitFlash = Math.max(0, tw.hitFlash - dt);
      if (tw.faction === 'enemy' && this.enemyBoardFreezeTimer > 0) continue;

      tw.atkCd -= dt;
      if (tw.atkCd > 0) continue;

      const target = this.fighters
        .filter(
          (f) =>
            f.faction !== tw.faction &&
            f.hp > 0 &&
            Math.hypot(f.x - tw.x, f.y - tw.y) <= 0.34
        )
        .sort((a, b) => Math.hypot(a.x - tw.x, a.y - tw.y) - Math.hypot(b.x - tw.x, b.y - tw.y))[0];

      if (target) {
        tw.atkCd = 1.05;
        this.dealDamageToFighter(target, tw.atk, 'metal', 0.15, 1.6, 0.2, true);
        this.shots.push({
          style: 'sword',
          x: tw.x,
          y: tw.y,
          tx: target.x,
          ty: target.y,
          progress: 0,
          color: tw.faction === 'player' ? '#D97706' : '#7C3AED'
        });
      }
    }
  }

  private updateFieldFighters(dt: number): void {
    const playerElemBonus =
      this.save.data.talents.pomo * 0.015 + (this.avatarPower.tier >= 3 ? 0.25 : 0);

    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i];
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
      if (f.castAnimTimer > 0) f.castAnimTimer = Math.max(0, f.castAnimTimer - dt);
      if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
      if (f.burnTimer > 0) {
        f.burnTimer = Math.max(0, f.burnTimer - dt);
        f.hp -= f.burnDps * dt;
      }

      if (f.freezeTimer > 0) {
        f.freezeTimer = Math.max(0, f.freezeTimer - dt);
        continue;
      }
      if (f.stunTimer > 0) {
        f.stunTimer = Math.max(0, f.stunTimer - dt);
        continue;
      }

      const dir = f.faction === 'player' ? -1 : 1;
      const enemyFurnaceY = f.faction === 'player' ? 0.09 : 0.91;

      // 1. 索敌：寻找射程内敌方修士
      let nearestEnemy: DuelFighter | null = null;
      let minDist = Infinity;
      for (const other of this.fighters) {
        if (other.faction === f.faction || other.hp <= 0) continue;
        if (Math.abs(other.lane - f.lane) > (f.isMelee ? 0 : 1)) continue;
        const forwardDist = (other.y - f.y) * dir;
        if (forwardDist >= -0.06 && forwardDist < minDist) {
          minDist = forwardDist;
          nearestEnemy = other;
        }
      }

      // 2. 寻找本战线尚未摧毁的敌方【诛邪飞剑外塔】
      const enemyTower = this.outerTowers.find(
        (tw) =>
          tw.faction !== f.faction &&
          !tw.destroyed &&
          tw.lane === f.lane &&
          (tw.y - f.y) * dir >= -0.05
      );
      const distToTower = enemyTower ? Math.abs(enemyTower.y - f.y) : Infinity;
      const targetHallX =
        f.faction === 'player' ? this.currentFormation.enemyHallX : this.currentFormation.playerHallX;
      const distToFurnace = Math.hypot(targetHallX - f.x, enemyFurnaceY - f.y);

      // 计算古战场与道祖帝域攻速加成
      let hasteMult = 1.0;
      if (f.faction === 'player') {
        hasteMult += this.save.data.talents.liuyun * 0.012;
        if (this.hasteBuffTimer > 0) hasteMult += 0.42;
      } else if (this.avatarPower.tier >= 6 && f.y > 0.5) {
        hasteMult *= 0.82; // 鸿蒙帝域压制入侵敌军攻速
      }
      if (this.arenaConfig.id === 'shushan' && f.element === 'metal') hasteMult += 0.2;
      if (f.slowTimer > 0) hasteMult *= 0.65;

      // 计算古战场与决战天威环境增伤
      const suddenDeathMult = this.isSuddenDeath
        ? 1 + Math.min(6.0, (this.matchElapsedSec - 90) * 0.15)
        : 1.0;
      let arenaDmgMult = suddenDeathMult;
      if (this.arenaConfig.id === 'lihuo' && f.element === 'fire') arenaDmgMult += 0.3;
      if (this.arenaConfig.id === 'jiuxiao' && f.element === 'thunder') arenaDmgMult += 0.35;
      if (this.arenaConfig.id === 'hongmeng' && f.element === this.activeElementCycle) {
        arenaDmgMult += 0.55;
      }

      if (nearestEnemy && minDist <= f.range) {
        f.atkCd -= dt * hasteMult;
        if (f.atkCd <= 0) {
          f.atkCd = f.atkInterval;
          f.castAnimTimer = 0.22;
          const elemRes = getElementCounterResult(f.element, nearestEnemy.element);
          const elemMult =
            elemRes.relation === 'counter'
              ? elemRes.mult + (f.faction === 'player' ? playerElemBonus : 0)
              : elemRes.mult;

          // 【斩 / 戮】庚金斩魄：对生命低于 32% 的敌修造成 2.2 倍斩杀重击！
          const execMult =
            (f.charKey === 'zhan' || f.charKey === 'fusion_lu') &&
            nearestEnemy.hp / nearestEnemy.maxHp <= 0.32
              ? 2.2
              : 1.0;

          const landed = this.dealDamageToFighter(
            nearestEnemy,
            f.atk * arenaDmgMult * elemMult * execMult,
            f.element,
            f.critRate,
            f.critMult,
            f.armorPen,
            f.trueStrike
          );

          if (landed) {
            if (f.charKey === 'sheng') {
              // 【圣】鸿蒙圣君：每次出手为同路友军回复 12% 生命！
              for (const ally of this.fighters) {
                if (ally.faction === f.faction && Math.abs(ally.y - f.y) <= 0.16) {
                  ally.hp = Math.min(ally.maxHp, ally.hp + Math.round(ally.maxHp * 0.12));
                }
              }
            }
            if (f.charKey === 'du') {
              nearestEnemy.slowTimer = 2.0;
              nearestEnemy.burnTimer = 3.2;
              nearestEnemy.burnDps = Math.max(
                nearestEnemy.burnDps,
                Math.max(f.atk * 0.38, nearestEnemy.maxHp * 0.018)
              );
            } else if (f.element === 'ice') {
              nearestEnemy.slowTimer = f.charKey === 'hun' ? 3.2 : 2.4;
              if (f.charKey === 'fusion_jie') {
                nearestEnemy.freezeTimer = this.arenaConfig.id === 'beiming' ? 2.0 : 1.1;
              }
            } else if (f.element === 'fire' || f.charKey === 'fusion_lu') {
              nearestEnemy.burnTimer = 2.8;
              nearestEnemy.burnDps = f.atk * (f.charKey === 'long' ? 0.45 : 0.25);
            }
          }

          this.emitAttackVisual(f, nearestEnemy.x, nearestEnemy.y);
        }
      } else if (enemyTower && distToTower <= f.range) {
        // 集火拔除敌方左右翼飞剑外塔！
        f.atkCd -= dt * hasteMult;
        if (f.atkCd <= 0) {
          f.atkCd = f.atkInterval;
          f.castAnimTimer = 0.22;
          const dmg = Math.max(4, Math.round(applyArmorDamage(f.atk * 0.72, enemyTower.armor, f.armorPen)));
          if (enemyTower.shield > 0) {
            const absorb = Math.min(enemyTower.shield, dmg);
            enemyTower.shield -= absorb;
            enemyTower.hp -= dmg - absorb;
          } else {
            enemyTower.hp -= dmg;
          }
          enemyTower.hitFlash = 0.1;
          this.emitAttackVisual(f, enemyTower.x, enemyTower.y);

          if (enemyTower.hp <= 0 && !enemyTower.destroyed) {
            enemyTower.destroyed = true;
            this.sound.playMerge(true);
            if (f.faction === 'player') {
              this.spiritStones += 75;
              this.save.addBountyProgress('pvp_win_or_tower', 1);
              this.visualEvents.push({
                kind: 'float_text',
                x: enemyTower.x,
                y: enemyTower.y,
                text: '击破敌宗外塔 +75灵石！',
                color: '#D97706'
              });
            }
          }
        }
      } else if (distToFurnace <= Math.max(0.11, f.range)) {
        // 攻打敌宗镇派紫金大殿！
        f.atkCd -= dt * hasteMult;
        if (f.atkCd <= 0) {
          f.atkCd = f.atkInterval;
          f.castAnimTimer = 0.22;
          this.sound.playCombatSfx('furnace_hit');
          this.emitAttackVisual(f, targetHallX, enemyFurnaceY);
          const furnaceDmg = Math.max(4, Math.round(f.atk * 0.36 * suddenDeathMult));
          if (f.faction === 'player') {
            this.enemyFurnace.takeDamage(furnaceDmg);
          } else {
            const st = this.playerFurnace.takeDamage(furnaceDmg);
            if (st === 'golden_body') {
              this.sound.playUltimateChord();
              for (const ef of this.fighters) {
                if (ef.faction === 'enemy') ef.stunTimer = 2.0;
              }
            } else if (st === 'dead' && !this.reviveUsed) {
              this.pendingRevivePrompt = true;
            }
          }
        }
      } else {
        // 稳步向前推进战线（接近敌殿底线区域时自动向敌殿方位斜切包抄！）
        const moveSpd =
          f.speed *
          (f.slowTimer > 0 ? 0.6 : 1.0) *
          (f.faction === 'player' && this.hasteBuffTimer > 0 ? 1.35 : 1.0);
        f.y = Math.max(0.1, Math.min(0.9, f.y + dir * moveSpd * dt));
        if (Math.abs(enemyFurnaceY - f.y) < 0.26) {
          const dx = targetHallX - f.x;
          if (Math.abs(dx) > 0.01) {
            f.x += Math.sign(dx) * Math.min(Math.abs(dx), moveSpd * 1.15 * dt);
          }
        }
      }
    }

    // 清理阵亡战偶（处理真仙境仙衣免死一次！）
    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const unit = this.fighters[i];
      if (unit.hp <= 0) {
        if (unit.immortalWard) {
          unit.immortalWard = false;
          unit.hp = Math.round(unit.maxHp * 0.35);
          unit.shield = Math.round(unit.maxHp * 0.25);
          this.visualEvents.push({
            kind: 'float_text',
            x: unit.x,
            y: unit.y - 0.03,
            text: '仙衣护体！',
            color: '#D97706'
          });
          continue;
        }
        if (unit.faction === 'enemy') {
          const julingMult = 1 + this.save.data.talents.juling * 0.015;
          const rawBounty = unit.isBossBeast || unit.isPatriarch ? 85 : 6 + unit.tier * 3;
          this.spiritStones += Math.round(rawBounty * julingMult);
          if (
            this.soulHarvestStacks < 120 &&
            this.playerBoard.cells.some(
              (c) => c.tile?.charKey === 'hun' || c.tile?.charKey === 'fusion_lu'
            )
          ) {
            this.soulHarvestStacks += 1;
          }
        } else {
          this.aiSpirit += 6 + unit.tier * 2;
        }
        this.fighters.splice(i, 1);
      }
    }
  }

  private dealDamageToFighter(
    target: DuelFighter,
    rawAtk: number,
    atkElem: ElementType,
    critRate: number,
    critMult: number,
    armorPen: number,
    trueStrike: boolean
  ): boolean {
    if (!trueStrike && target.dodgeRate > 0 && target.freezeTimer <= 0 && this.rng.next() < target.dodgeRate) {
      return false;
    }
    const isCrit = this.rng.next() < critRate;
    const dmg = Math.max(
      1,
      Math.round(applyArmorDamage(rawAtk * (isCrit ? critMult : 1), target.armor, armorPen))
    );
    if (target.shield > 0) {
      const absorb = Math.min(target.shield, dmg);
      target.shield -= absorb;
      target.hp -= dmg - absorb;
    } else {
      target.hp -= dmg;
    }
    target.hitFlash = 0.08;
    void atkElem;
    return true;
  }

  private emitAttackVisual(f: DuelFighter, tx: number, ty: number): void {
    if (f.isMelee) {
      if (f.faction === 'player') this.sound.playCombatSfx('melee_clash');
      this.shots.push({
        style: 'cleave',
        x: f.x,
        y: f.y,
        tx,
        ty,
        progress: 0.3,
        color: f.tintColor
      });
      return;
    }
    if (f.faction === 'player') {
      if (f.element === 'thunder') this.sound.playCombatSfx('thunder');
      else if (f.element === 'fire') this.sound.playCombatSfx('fire');
      else if (f.element === 'ice') this.sound.playCombatSfx('ice');
      else this.sound.playCombatSfx('sword');
    }
    const style: DuelShot['style'] =
      f.element === 'thunder'
        ? 'thunder'
        : f.element === 'fire'
          ? 'fire'
          : f.element === 'ice'
            ? 'ice'
            : f.element === 'wind'
              ? 'wind'
              : 'sword';
    this.shots.push({
      style,
      x: f.x,
      y: f.y,
      tx,
      ty,
      progress: 0,
      color: f.faction === 'player' ? f.tintColor : '#7C3AED'
    });
  }

  private castActiveIdioms(): void {
    const realm = getRealmStage(this.save.data.realmIndex);
    const tal = this.save.data.talents;
    const yanchuMult = 1 + tal.yanchu * 0.08;
    const globalAtkMult =
      (1 + realm.atkBonusRatio) * (1 + tal.jianxin * 0.03) * (1 + this.temperLevel * 0.18);
    let boardAtk = 50;
    for (const c of this.playerBoard.cells) {
      if (c.tile && ALL_CHARS_MAP[c.tile.charKey]) {
        boardAtk += getCharPanelAtk(c.tile.charKey, c.tile.tier) * globalAtkMult;
      }
    }
    for (const idm of this.activeIdioms.slice(0, BALANCE_CONSTANTS.IDIOM_MAX_ACTIVE)) {
      this.sound.playUltimateChord();
      this.save.addBountyProgress('idiom_trigger', 1);
      if (idm.id === 'tong_qiang_tie_bi') {
        this.playerFurnace.healByMaxRatio(0.2);
        this.playerFurnace.addShield(Math.round(this.playerFurnace.maxHp * 0.25));
      } else {
        // v4.2 补齐【点石成金】在 PvP 的随机升阶 2 枚低阶字 + 灵石奖励
        if (idm.id === 'dian_shi_cheng_jin') {
          this.spiritStones += 140 + this.stage * 8;
          const lows = this.playerBoard.cells
            .filter((c) => c.tile && c.tile.tier < MAX_TILE_TIER)
            .sort((a, b) => a.tile!.tier - b.tile!.tier);
          for (let k = 0; k < Math.min(2, lows.length); k++) {
            lows[k].tile!.tier += 1;
            lows[k].tile!.mergeAnimTimer = 0.35;
          }
        }
        const dmg = Math.round((idm.flatBaseDmg + boardAtk * (idm.atkScalePercent / 100)) * yanchuMult * 0.65);
        for (const e of this.fighters) {
          if (e.faction === 'enemy') {
            e.hp -= dmg;
            e.hitFlash = 0.14;
            if (idm.id === 'bing_huo_liang_chong') e.freezeTimer = Math.max(e.freezeTimer, 1.6);
          }
        }
      }
      this.visualEvents.push({
        kind: 'idiom_cast',
        x: 0.5,
        y: 0.42,
        idiomName: idm.name,
        color: idm.accentColor
      });
    }
  }

  private updateShots(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      this.shots[i].progress += dt * 4.2;
      if (this.shots[i].progress >= 1) {
        this.shots.splice(i, 1);
      }
    }
  }

  private finishMatch(won: boolean): void {
    this.ended = true;
    this.victory = won;
    this.sound.setBgmMode('home');
    if (won) this.sound.playCombatSfx('victory');
    const diffCfg = this.difficultyConfig ?? this.save.getPvpDifficultyConfig();
    const totalMult = this.arenaConfig.cultivationMult * diffCfg.cultivationMult;
    const prevStage = this.save.data.pvpStage;
    this.earnedCultivation = this.save.recordRunEnd(
      this.stage,
      'pvp_duel',
      won,
      totalMult
    );
    const advanced = won && this.save.data.pvpStage > prevStage;
    this.summaryText = won
      ? advanced
        ? `于【${this.arenaConfig.name}·${diffCfg.name}】击破山门，晋升第 ${this.save.data.pvpStage} 阶！`
        : `【${diffCfg.name}】胜场修为已全额入账！（冲破 ${diffCfg.maxRankAdvanceStage} 阶需切换更高难度）`
      : `惜败于【${this.rivalProfile.masterName}】，带回论道修为精进道基再战！`;
    this.sound.playUltimateChord();
  }
}
