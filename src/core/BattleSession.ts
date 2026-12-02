import { BALANCE_CONSTANTS, FEATURE_FLAGS } from '../config/featureFlags';
import {
  getRecommendedRealmIndexForWave,
  PROGRESSION_CONFIG
} from '../config/progressionLimits';
import { ALL_CHARS_MAP, BASIC_CHARS, getActiveDrawPool } from '../data/chars';
import {
  computeElementResonances,
  ElementResonanceBonus,
  getElementCounterResult
} from '../data/elements';
import { getAlmostLitIdioms, getLitIdioms } from '../data/idioms';
import { formatCompactNum, MAX_TILE_TIER, TIER_STYLES } from '../data/palette';
import { RELIC_POOL } from '../data/relics';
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
  DefenseFormationConfig,
  getDefenseFormation,
  getStageBiome,
  StageBiomeConfig
} from '../data/stageMaps';
import { getRealmStage } from '../data/talents';
import { applyArmorDamage, getWaveDefinition, WaveEnemyEntry } from '../data/waves';
import { resolveMobSpriteKey } from '../render/AssetLoader';
import { SoundEngine } from '../audio/SoundEngine';
import { FurnaceSystem } from './FurnaceSystem';
import { createTileUid, GridBoard } from './GridBoard';
import { buildSmartBrushChoices, HanziMergeRule } from './MergeSystem';
import { SeededRng } from './rng';
import { SaveSystem } from './SaveSystem';
import { Telemetry } from './Telemetry';
import {
  BattleSnapshot,
  BoardCell,
  ElementType,
  EnemyUnit,
  GameMode,
  IdiomConfig,
  PathStrategy,
  Projectile,
  RelicConfig,
  TileInstance,
  WinCondition
} from './types';

export interface VisualEvent {
  kind:
    | 'float_text'
    | 'lightning_chain'
    | 'explosion'
    | 'idiom_cast'
    | 'furnace_nova'
    | 'merge_burst';
  x: number;
  y: number;
  text?: string;
  color?: string;
  radius?: number;
  points?: Array<{ x: number; y: number }>;
  idiomName?: string;
}

export interface BattleProp {
  id: string;
  kind: 'fire_barrel' | 'barricade';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  exploded: boolean;
  hitFlash: number;
}

export class ThreeLanePathStrategy implements PathStrategy {
  readonly id = 'three_lane_vertical';

  advanceEnemy(enemy: EnemyUnit, dt: number, blockedByWall: boolean): boolean {
    if (enemy.freezeTimer > 0) return false;
    if (enemy.knockbackVel !== 0) {
      enemy.y = Math.max(0.02, enemy.y - enemy.knockbackVel * dt);
      enemy.knockbackVel *= Math.pow(0.04, dt);
      if (Math.abs(enemy.knockbackVel) < 0.01) enemy.knockbackVel = 0;
    }
    const slowMult = enemy.slowTimer > 0 ? 1 - enemy.slowRatio : 1;
    let nextY = enemy.y + enemy.speed * slowMult * dt;
    if (blockedByWall && nextY > 0.84) {
      nextY = 0.84;
    }
    enemy.y = nextY;
    return enemy.y >= 0.98;
  }
}

/** 胜负判定：万劫无尽榜不封顶直至兵解；主线凡界 300 关破界飞升后亦可继续仙界 1500+ 关 */
export class SurvivalWinCondition implements WinCondition<BattleSession> {
  readonly id = 'survival_long_progression';

  evaluate(session: BattleSession) {
    if (session.furnace.hp <= 0 && !session.pendingRevivePrompt) {
      return { ended: true, victory: false, reason: '丹炉破损，兵解归山结算修为' };
    }
    if (
      session.mode === 'defense' &&
      session.wave === 300 &&
      !session.endlessMode &&
      session.spawnQueue.length === 0 &&
      session.enemies.length === 0
    ) {
      return { ended: true, victory: true, reason: '破开三百重凡尘天劫，白日飞升仙界！' };
    }
    return { ended: false, victory: false };
  }
}

let entitySeq = 1;

export class BattleSession {
  public mode: GameMode = 'defense';
  public rng: SeededRng = new SeededRng(Date.now());
  public board = new GridBoard();
  public furnace = new FurnaceSystem();
  public mergeRule = new HanziMergeRule();
  public pathStrategy: PathStrategy = new ThreeLanePathStrategy();
  public winCondition: WinCondition<BattleSession> = new SurvivalWinCondition();

  public wave = 1;
  public waveTitle = '凡界天劫 · 第 1 关';
  public waveElementHint = '';
  public isBossWave = false;
  public endlessMode = false;
  public speedScale: 1 | 2 = 1;
  public paused = false;

  public spiritStones = 120;
  public drawCount = 0;
  public meltProgress = 0;
  public brushCount = 1;
  /** 局内【丹火淬阵】等级：无限消耗溢出灵石，永久强化本局全体字块伤害与攻速！ */
  public temperLevel = 0;
  /** 【魂】字本局汲取妖魂层数 */
  public soulHarvestStacks = 0;
  /** 当前波次已持续时间（满 45 秒触发【天魔狂暴】免控冲锋，彻底杜绝打不动也死不了的永动机！） */
  public waveElapsedSec = 0;
  public isWaveEnraged = false;

  public enemies: EnemyUnit[] = [];
  public projectiles: Projectile[] = [];
  public props: BattleProp[] = [];
  public visualEvents: VisualEvent[] = [];
  public spawnQueue: WaveEnemyEntry[] = [];
  private spawnTimer = 0.6;
  private spawnInterval = 1.0;
  private waveClearDelay = 0;

  // v5.0 1~1500 关动态大地图秘境 + 阿斗式 6 大动态丹炉阵位 + 炉前本命护法灵将
  public currentBiome: StageBiomeConfig = getStageBiome(1);
  public currentFormation: DefenseFormationConfig = getDefenseFormation(1);
  public activeCoreXs: number[] = [0.5];
  public guardianSlashCd = 0;
  public guardianSlashAnim = 0;
  public waveTookFurnaceHit = false;
  public stageShiftBannerTimer = 0;
  public stageShiftBannerTitle = '';
  public stageShiftBannerSub = '';

  public inspectedCell: BoardCell | null = null;

  public activeIdioms: IdiomConfig[] = [];
  public idiomCooldown = 7.5;
  public idiomCursor = 0;
  public wallBarrierTimer = 0;
  public idiomAmpStacks = 0;

  // v4.2 四大本命仙法 + 乾坤灵铲 + 五行 3/5 共鸣 + 云游散仙奇遇 + 单局法宝限次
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
  public domainTrueStrike = false;
  public shovelCount = 1;
  public thunderUsedInRun = 0;
  public ascendUsedInRun = 0;
  public elementResonance: ElementResonanceBonus = computeElementResonances([]);
  public pendingEncounterChoices: Array<{
    id: string;
    title: string;
    desc: string;
    tag: string;
  }> | null = null;

  // 弹窗、新手引导与【转发/激励助阵复活】状态
  public tutorialStep: 0 | 1 | 2 | 3 | 4 = 0;
  public pendingRelicChoices: RelicConfig[] | null = null;
  public pendingRevivePrompt = false;
  public reviveUsed = false;
  public activeRelics: string[] = [];
  public relicStacks: Record<string, number> = {};
  private bossSealTimer = 6.5;
  public brushTargetCell: BoardCell | null = null;
  public brushChoices: string[] | null = null;
  public selectingBrushTarget = false;

  // 结算状态
  public runEnded = false;
  public victory = false;
  public endSummaryText = '';
  public earnedCultivation = 0;
  public welfareBonusClaimed = false;
  public supplyUsedInRun = false;
  public almostIdiomHint = '';
  private runStartTime = 0;
  private deadlockReportedInWave = false;

  constructor(
    private readonly save: SaveSystem,
    private readonly sound: SoundEngine,
    private readonly telemetry: Telemetry
  ) {}

  public isTalentsFrozen(): boolean {
    return this.mode === 'daily_seed' && FEATURE_FLAGS.dailySeedFreezeTalents;
  }

  startNewRun(mode: GameMode, forceTutorial = false, startWave = 1): void {
    this.mode = mode;
    const isDaily = mode === 'daily_seed';
    this.rng = isDaily ? SeededRng.fromDateKey() : new SeededRng(Date.now() ^ 0x9e3779b9);

    const freeze = this.isTalentsFrozen();
    const tal = this.save.data.talents;
    const realm = freeze ? getRealmStage(0) : getRealmStage(this.save.data.realmIndex);

    const julingLv = freeze ? 0 : tal.juling;
    const huluLv = freeze ? 0 : tal.hulu;
    const danhuoLv = freeze ? 0 : tal.danhuo;
    const ziqiLv = freeze ? 0 : tal.ziqi;
    const preBuffs = freeze
      ? { extraBrushes: 0, hasDaoSeed: false, hasFurnacePill: false, hasUnlockGrid: false, extraAegis: 0 }
      : this.save.consumePreRunShopBuffs();

    this.board.reset();
    if (preBuffs.hasUnlockGrid) {
      this.board.unlockNextCells(25);
    }
    const maxFurnaceHp = Math.round(
      (100 + huluLv * 20 + realm.hpBonusFlat) * (1 + huluLv * 0.025)
    );
    this.furnace.reset(maxFurnaceHp, preBuffs.extraAegis);
    if (preBuffs.hasFurnacePill) {
      this.furnace.addShield(Math.round(this.furnace.maxHp * 0.6));
    }

    const safeStartWave = isDaily ? 1 : Math.max(1, Math.min(1500, startWave));
    const chapterBonusSpirit = safeStartWave > 1 ? Math.min(6000, (safeStartWave - 1) * 16) : 0;
    // v5.0 第 1 关收紧初始灵石为 68（以战养战紧凑刺激，告别开局乱抽无脑躺过）
    this.spiritStones =
      (safeStartWave > 1 ? 120 : 68) + julingLv * 12 + ziqiLv * 12 + chapterBonusSpirit;
    this.drawCount = 0;
    this.meltProgress = 0;
    this.brushCount = Math.min(10, 1 + Math.floor(danhuoLv / 10) + preBuffs.extraBrushes);
    // 传送阵跳高关时补偿对应初始淬阵层数，避免无局内叠层落地被秒
    this.temperLevel = safeStartWave > 1 ? Math.min(24, Math.floor(safeStartWave / 45)) : 0;
    this.soulHarvestStacks = 0;
    this.waveElapsedSec = 0;
    this.isWaveEnraged = false;
    this.bossSealTimer = 6.5;

    this.wave = safeStartWave;
    this.endlessMode = mode === 'endless_tower';
    this.speedScale = 1;
    this.paused = false;
    this.inspectedCell = null;

    this.enemies = [];
    this.projectiles = [];
    this.props = [];
    this.visualEvents = [];
    this.guardianSlashCd = 0;
    this.guardianSlashAnim = 0;
    this.stageShiftBannerTimer = 0;
    this.activeRelics = [];
    this.relicStacks = {};
    this.pendingRelicChoices = null;
    this.pendingRevivePrompt = false;
    this.reviveUsed = false;
    this.brushTargetCell = null;
    this.brushChoices = null;
    this.selectingBrushTarget = false;

    this.idiomCooldown = 8.0;
    this.idiomCursor = 0;
    this.wallBarrierTimer = 0;
    this.idiomAmpStacks = 0;

    // v4.2 重置本命仙法、乾坤灵铲、单局法宝限次与云游散仙奇遇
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
    this.domainTrueStrike = false;
    this.shovelCount = 1;
    this.thunderUsedInRun = 0;
    this.ascendUsedInRun = 0;
    this.pendingEncounterChoices = null;

    this.runEnded = false;
    this.victory = false;
    this.earnedCultivation = 0;
    this.welfareBonusClaimed = false;
    this.supplyUsedInRun = false;
    this.almostIdiomHint = '';
    this.runStartTime = Date.now();
    this.save.clearBattleSnapshot();

    const shouldStartTutorial =
      forceTutorial ||
      (mode === 'defense' && safeStartWave === 1 && !this.save.data.tutorialCompleted);

    if (shouldStartTutorial) {
      this.tutorialStep = 1;
      const leftCell = this.board.getCell(2, 1);
      if (leftCell) {
        leftCell.tile = {
          uid: createTileUid(),
          charKey: 'jian',
          tier: 1,
          attackCooldown: 0.2,
          produceTimer: 0,
          mergeAnimTimer: 0.28,
          blessSpeedBonus: 0
        };
        this.inspectedCell = leftCell;
      }
    } else {
      this.tutorialStep = 0;
      if (safeStartWave > 1) {
        const autoUnlocks = Math.min(10, Math.floor((safeStartWave - 1) / 5) * 2);
        this.board.unlockNextCells(autoUnlocks);
        const startTier = Math.min(8, 2 + Math.floor(safeStartWave / 120));
        this.board.spawnTileAtEmpty('fusion_zhu', Math.max(2, startTier), 2);
        this.board.spawnTileAtEmpty('huo', startTier, 4);
        this.board.spawnTileAtEmpty('ju', Math.max(2, startTier - 1), 6);
        if (safeStartWave >= 100) {
          this.board.spawnTileAtEmpty('zhen', Math.max(2, startTier - 1), 1);
        }
      } else {
        // v5.0 第 1 关仅预置 1 枚 Lv.1【剑】，配合 68 灵石与狼潮杀怪爆石，前 10 秒就必须动手抽卡合成！
        this.board.spawnTileAtEmpty('jian', 1, 2);
      }
      if (preBuffs.hasDaoSeed) {
        this.board.spawnTileAtEmpty('wildcard_dao', 3, 0);
      }
    }

    this.refreshIdioms();
    this.setupWave(safeStartWave);
  }

  completeTutorial(giveReward = true): void {
    const wasFirstTime = !this.save.data.tutorialCompleted;
    this.tutorialStep = 0;
    this.save.markTutorialCompleted();
    if (giveReward && wasFirstTime) {
      this.spiritStones += 40;
      this.visualEvents.push({
        kind: 'furnace_nova',
        x: 0.5,
        y: 0.9,
        text: '领悟仙法出师 · 获赠 40 灵石！',
        color: '#C98A2B'
      });
    }
    this.sound.playUltimateChord();
  }

  /** 执行【传书道友助阵 · 逆天续命】复活：清场震退 + 回血 60% 最大生命 + 送万能【道】字 */
  executeRevive(): void {
    if (!this.pendingRevivePrompt || this.reviveUsed) return;
    this.pendingRevivePrompt = false;
    this.reviveUsed = true;
    this.furnace.hp = Math.max(1, Math.round(this.furnace.maxHp * 0.6));
    this.furnace.invulnTimer = 3.0;
    this.sound.playUltimateChord();

    // 清空防线近身小妖，Boss 强力震退冰封
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.trait !== 'boss' && e.y > 0.45) {
        this.enemies.splice(i, 1);
      } else {
        e.knockbackVel = 0.55;
        e.freezeTimer = 2.5;
      }
    }

    const spawned = this.board.spawnTileAtEmpty('wildcard_dao', 3, 0);
    if (!spawned) {
      this.spiritStones += 100;
    }

    this.visualEvents.push({
      kind: 'furnace_nova',
      x: 0.5,
      y: 0.88,
      text: '道友传书助阵 · 丹炉回血60% + 赐【道】字！',
      color: '#C83E37'
    });
    this.refreshIdioms();
  }

  /** 放弃复活，坦然兵解进入结算拿修为 */
  declineReviveAndFinish(): void {
    this.pendingRevivePrompt = false;
    this.furnace.hp = 0;
    this.finishRun(false, '妖潮破阵，兵解归宗结算修为');
  }

  /** 局内仙鹤赐灵福利（预留 BOSS_SPIRIT_PACK 激励视频位） */
  grantSpiritSupplyWelfare(isAdVideo: boolean): void {
    if (this.supplyUsedInRun) return;
    this.supplyUsedInRun = true;
    const bonus = isAdVideo ? 150 : 90;
    this.spiritStones += bonus;
    this.board.spawnTileAtEmpty(isAdVideo ? 'wildcard_dao' : 'jian', 2, 0);
    this.refreshIdioms();
    this.sound.playUltimateChord();
    this.visualEvents.push({
      kind: 'furnace_nova',
      x: 0.5,
      y: 0.85,
      text: `仙鹤赐灵 +${bonus}灵石！`,
      color: '#D97706'
    });
  }

  private checkTutorialProgressAfterMerge(): void {
    if (this.tutorialStep === 2) {
      const hasLv2Jian = this.board.cells.some(
        (c) => c.tile && c.tile.charKey === 'jian' && c.tile.tier >= 2
      );
      if (hasLv2Jian) {
        const prefCell = this.board.getCell(2, 3);
        let spawned: BoardCell | null = null;
        if (prefCell && prefCell.unlocked && !prefCell.tile) {
          prefCell.tile = {
            uid: createTileUid(),
            charKey: 'lei',
            tier: 2,
            attackCooldown: 0.15,
            produceTimer: 0,
            mergeAnimTimer: 0.36,
            blessSpeedBonus: 0
          };
          spawned = prefCell;
        } else {
          spawned = this.board.spawnTileAtEmpty('lei', 2, 0);
        }
        if (spawned) {
          this.visualEvents.push({
            kind: 'merge_burst',
            x: (spawned.col + 0.5) / 5,
            y: (spawned.row + 0.5) / 5,
            text: '仙师赐宝：Lv.2【雷】',
            color: '#7C3AED'
          });
        }
        this.tutorialStep = 3;
      }
    } else if (this.tutorialStep === 3) {
      const hasFusion = this.board.cells.some(
        (c) => c.tile && ALL_CHARS_MAP[c.tile.charKey]?.kind === 'fusion'
      );
      if (hasFusion) {
        this.tutorialStep = 4;
      }
    }
  }

  getCurrentDrawCost(): number {
    return Math.min(
      BALANCE_CONSTANTS.DRAW_COST_MAX,
      BALANCE_CONSTANTS.DRAW_COST_BASE + BALANCE_CONSTANTS.DRAW_COST_STEP * this.drawCount
    );
  }

  /** 获取当前【丹火淬阵】消耗灵石（后期百万溢出灵石的核心战力转化出口！） */
  getTemperCost(): number {
    return Math.round(240 * Math.pow(1.42, this.temperLevel));
  }

  /** 消耗灵石执行【丹火淬阵】：全盘永久增伤 +18%、攻速 +2.5%，并立即修复丹炉护盾！ */
  temperArrayWithSpirit(): boolean {
    if (this.runEnded || this.pendingRevivePrompt) return false;
    const cost = this.getTemperCost();
    if (this.spiritStones < cost) return false;
    this.spiritStones -= cost;
    this.temperLevel += 1;
    this.furnace.addShield(Math.round(this.furnace.maxHp * 0.22));
    this.sound.playMerge(true);
    this.visualEvents.push({
      kind: 'furnace_nova',
      x: 0.5,
      y: 0.9,
      text: `丹火淬阵 Lv.${this.temperLevel} · 全军伤+${this.temperLevel * 18}%！`,
      color: '#D97706'
    });
    return true;
  }

  private getUnlockedDrawPool() {
    if (this.isTalentsFrozen()) return BASIC_CHARS;
    return getActiveDrawPool(this.save.data.unlockedChars, this.save.data.disabledSecretChars);
  }

  /** 安全施加冰封（内置免控霸体韧性冷却，彻底根治无限永冻死锁Bug！） */
  private applyFreezeWithImmunity(e: EnemyUnit, rawDuration: number): void {
    if (this.isWaveEnraged) return;
    if ((e.ccImmuneTimer ?? 0) > 0) {
      e.slowTimer = Math.max(e.slowTimer, 1.5);
      e.slowRatio = Math.max(e.slowRatio, 0.35);
      return;
    }
    const dur = e.trait === 'boss' ? rawDuration * 0.45 : rawDuration;
    e.freezeTimer = Math.max(e.freezeTimer, dur);
    e.ccImmuneTimer = dur + (e.trait === 'boss' ? 3.8 : 2.6);
  }

  getMeltThreshold(): number {
    return this.activeRelics.includes('relic_melt_master')
      ? 4
      : BALANCE_CONSTANTS.MELT_DAO_THRESHOLD;
  }

  /** 计算指定格字块的实时完整战斗面板（叠加 18 重境界威压 + 10 项道基加成） */
  getTileLiveStats(cell: BoardCell) {
    const tile = cell.tile;
    if (!tile) return null;
    const cfg = ALL_CHARS_MAP[tile.charKey];
    if (!cfg) return null;

    const freeze = this.isTalentsFrozen();
    const tal = this.save.data.talents;
    const realm = freeze ? getRealmStage(0) : getRealmStage(this.save.data.realmIndex);

    const jianxinLv = freeze ? 0 : tal.jianxin;
    const tiangangLv = freeze ? 0 : tal.tiangang;
    const pomoLv = freeze ? 0 : tal.pomo;

    const temperPerLv = 0.18 + (this.relicStacks['relic_temper_surge'] ?? 0) * 0.04;
    const globalAtkBonus =
      realm.atkBonusRatio +
      jianxinLv * 0.05 +
      this.temperLevel * temperPerLv +
      this.soulHarvestStacks * 0.015 +
      (freeze ? 0 : this.save.data.unlockedIdioms.length * 0.03) +
      this.idiomAmpStacks * 0.08;

    const buffs = this.board.getCellBuffs(
      cell.row,
      cell.col,
      this.activeRelics.includes('relic_zhen_master')
    );
    const tierStyle = TIER_STYLES[tile.tier] ?? TIER_STYLES[MAX_TILE_TIER];
    const fusionTalentMult =
      !freeze && cfg.kind === 'fusion' ? 1 + tal.wanfa * 0.05 : 1.0;
    const eternalStacks = this.relicStacks['relic_eternal_might'] ?? 0;
    const eternalMult = eternalStacks > 0 ? Math.pow(1.22, eternalStacks) : 1.0;
    const dragonSovereignMult =
      this.activeRelics.includes('relic_dragon_sovereign') &&
      (tile.charKey === 'long' || tile.charKey === 'di' || tile.charKey === 'sheng')
        ? 1.4
        : 1.0;

    const finalAtk = Math.round(
      cfg.baseAtk *
        tierStyle.powerMult *
        (1 + globalAtkBonus + buffs.dmgBonus) *
        fusionTalentMult *
        eternalMult *
        dragonSovereignMult
    );

    let speedMult =
      1 +
      buffs.atkSpeedBonus +
      tile.blessSpeedBonus +
      this.temperLevel * 0.025 +
      (freeze ? 0 : tal.liuyun * 0.012);
    if (
      this.activeRelics.includes('relic_sword_haste') &&
      (tile.charKey === 'jian' ||
        tile.charKey === 'fusion_yu' ||
        tile.charKey === 'fusion_zhu' ||
        tile.charKey === 'zhan' ||
        tile.charKey === 'fusion_lu')
    ) {
      speedMult += 0.3;
    }
    const attacksPerSec = cfg.atkInterval > 0 ? +(speedMult / cfg.atkInterval).toFixed(2) : 0;

    let critRate = cfg.critRate + buffs.critRateBonus + tiangangLv * 0.008;
    if (
      this.activeRelics.includes('relic_thunder_chain') &&
      (tile.charKey === 'lei' || tile.charKey === 'fusion_zhu' || tile.charKey === 'fusion_jie')
    ) {
      critRate += 0.15;
    }
    critRate = Math.min(0.95, critRate);

    const critMult =
      cfg.critMult +
      tiangangLv * 0.02 +
      (this.activeRelics.includes('relic_sword_haste') &&
      (tile.charKey === 'jian' ||
        tile.charKey === 'fusion_yu' ||
        tile.charKey === 'fusion_zhu' ||
        tile.charKey === 'zhan' ||
        tile.charKey === 'fusion_lu')
        ? 0.4
        : 0);

    const starArmorPen = this.activeRelics.includes('relic_star_cosmos') ? 0.2 : 0;
    const armorPen = Math.min(0.88, cfg.armorPen + pomoLv * 0.01 + starArmorPen);

    return {
      cfg,
      tier: tile.tier,
      tierName: tierStyle.name,
      finalAtk,
      attacksPerSec,
      critRate,
      critMult,
      armorPen,
      trueStrike: cfg.trueStrike,
      buffs
    };
  }

  private getQiGainMult(): number {
    const zhoutianLv = this.isTalentsFrozen() ? 0 : this.save.data.talents.zhoutian;
    const relicMult = this.activeRelics.includes('relic_furnace_nova') ? 1.4 : 1.0;
    return (1 + zhoutianLv * 0.03) * relicMult;
  }

  summonTile(): boolean {
    if (this.runEnded || this.pendingRelicChoices || this.pendingRevivePrompt) return false;
    const cost = this.getCurrentDrawCost();
    if (this.spiritStones < cost) return false;
    const empties = this.board.getUnlockedEmptyCells();
    if (empties.length === 0) {
      this.checkBoardDeadlock();
      return false;
    }

    this.board.clearUndoBackup();
    this.spiritStones -= cost;
    this.drawCount += 1;

    let cell: BoardCell | null = null;
    if (this.tutorialStep === 1) {
      const targetCell = this.board.getCell(2, 3);
      if (targetCell && targetCell.unlocked && !targetCell.tile) {
        targetCell.tile = {
          uid: createTileUid(),
          charKey: 'jian',
          tier: 1,
          attackCooldown: 0.15,
          produceTimer: 0,
          mergeAnimTimer: 0.28,
          blessSpeedBonus: 0
        };
        cell = targetCell;
      } else {
        cell = this.board.spawnTileAtEmpty('jian', 1, 0);
      }
      this.tutorialStep = 2;
    } else {
      const zaohuaChance = this.isTalentsFrozen() ? 0 : this.save.data.talents.zaohua * 0.014;
      const tier = this.rng.next() < zaohuaChance ? 2 : 1;
      const picked = this.rng.pick(this.getUnlockedDrawPool());
      const idx = this.rng.nextInt(0, empties.length - 1);
      cell = this.board.spawnTileAtEmpty(picked.key, tier, idx);
    }

    if (cell) {
      this.inspectedCell = cell;
      this.sound.playJadePlace();
      this.furnace.addQi(4 * this.getQiGainMult());
      this.refreshIdioms();
    }
    return true;
  }

  moveOrMergeCell(fromCell: BoardCell, toCell: BoardCell): boolean {
    if (!fromCell.tile || fromCell === toCell || !toCell.unlocked) return false;
    this.board.clearUndoBackup();

    if (!toCell.tile) {
      toCell.tile = fromCell.tile;
      fromCell.tile = null;
      this.inspectedCell = toCell;
      this.sound.playJadePlace();
      return true;
    }

    const preview = this.mergeRule.previewMerge(
      fromCell.tile,
      toCell.tile,
      this.save.data.unlockedChars
    );
    if (!preview.canMerge || !preview.resultCharKey || !preview.resultTier) {
      const tmp = toCell.tile;
      toCell.tile = fromCell.tile;
      fromCell.tile = tmp;
      this.inspectedCell = toCell;
      this.sound.playJadePlace();
      return true;
    }

    toCell.tile = {
      uid: createTileUid(),
      charKey: preview.resultCharKey,
      tier: preview.resultTier,
      attackCooldown: 0.1,
      produceTimer: 0,
      mergeAnimTimer: 0.36,
      blessSpeedBonus: Math.max(fromCell.tile.blessSpeedBonus, toCell.tile.blessSpeedBonus)
    };
    fromCell.tile = null;
    this.inspectedCell = toCell;

    this.save.unlockChar(preview.resultCharKey);
    if (preview.isFusion) {
      this.save.addBountyProgress('fusion_craft', 1);
    }
    this.sound.playMerge(Boolean(preview.isFusion));
    this.furnace.addQi(10 * this.getQiGainMult());

    const cfg = ALL_CHARS_MAP[preview.resultCharKey];
    this.visualEvents.push({
      kind: 'merge_burst',
      x: (toCell.col + 0.5) / 5,
      y: (toCell.row + 0.5) / 5,
      text: preview.isFusion
        ? `绝世·${cfg?.subtitle ?? cfg?.hanzi} Lv.${preview.resultTier}`
        : `${cfg?.hanzi} 升至 Lv.${preview.resultTier}`,
      color: preview.isFusion ? '#C83E37' : '#C98A2B'
    });

    this.refreshIdioms();
    this.checkTutorialProgressAfterMerge();
    return true;
  }

  meltCellTile(cell: BoardCell): boolean {
    if (!cell.tile) return false;
    this.board.clearUndoBackup();
    const tile = cell.tile;
    const danhuoBonus = this.isTalentsFrozen() ? 0 : this.save.data.talents.danhuo * 0.008;
    // 严格防止返灵率超过 100% 产生“无限抽→融刷灵石与万能道字”永动机漏洞
    const ratio = this.activeRelics.includes('relic_melt_master')
      ? Math.min(0.94, 0.86 + danhuoBonus)
      : Math.min(0.9, BALANCE_CONSTANTS.MELT_REFUND_RATIO + danhuoBonus);
    const prevDrawCost = Math.max(
      BALANCE_CONSTANTS.DRAW_COST_BASE,
      this.getCurrentDrawCost() - BALANCE_CONSTANTS.DRAW_COST_STEP
    );
    const baseVal = prevDrawCost * Math.pow(1.65, tile.tier - 1);
    const refund = Math.max(12, Math.floor(baseVal * ratio));

    cell.tile = null;
    if (this.inspectedCell === cell) this.inspectedCell = null;
    this.spiritStones += refund;
    this.meltProgress += 1;
    this.furnace.addQi(8 * this.getQiGainMult());
    this.sound.playMelt();

    let daoSpawned = false;
    const threshold = this.getMeltThreshold();
    if (this.meltProgress >= threshold) {
      this.meltProgress -= threshold;
      const spawned = this.board.spawnTileAtEmpty('wildcard_dao', 3, 0);
      if (spawned) {
        daoSpawned = true;
      } else {
        this.spiritStones += 60;
      }
    }

    this.telemetry.track('furnace_melt', {
      tier: tile.tier,
      refund,
      daoSpawned
    });

    this.refreshIdioms();
    return true;
  }

  unlockNextBoardCellBySpirit(): boolean {
    const next = this.board.getNextLockedCell();
    if (!next) return false;
    // v4.2 优先消耗【乾坤灵铲】开格并触发挖格盲盒（地脉阵眼/灵石矿/上古残宝）
    if (this.shovelCount > 0) {
      return this.unlockCellWithShovel(next);
    }
    if (this.spiritStones < BALANCE_CONSTANTS.UNLOCK_CELL_COST) return false;
    this.board.clearUndoBackup();
    this.spiritStones -= BALANCE_CONSTANTS.UNLOCK_CELL_COST;
    next.unlocked = true;
    this.sound.playJadePlace();
    return true;
  }

  /** v4.2 乾坤灵铲破封锁格：62%常规 / 20%地脉阵眼 / 12%灵石矿 / 6%上古残宝（每日同题同种子完全公平） */
  unlockCellWithShovel(cell: BoardCell): boolean {
    if (cell.unlocked || this.shovelCount <= 0) return false;
    this.board.clearUndoBackup();
    this.shovelCount -= 1;
    cell.unlocked = true;
    this.sound.playMerge(false);

    const roll = this.rng.next();
    const veinCount = this.board.cells.filter((c) => Boolean(c.veinBuff)).length;
    const cx = (cell.col + 0.5) / 5;
    const cy = (cell.row + 0.5) / 5;

    if (roll < 0.2 && veinCount < PROGRESSION_CONFIG.maxSpiritVeinsPerRun) {
      const kinds: Array<'speed' | 'crit' | 'power'> = ['speed', 'crit', 'power'];
      const pickedVein = this.rng.pick(kinds);
      cell.veinBuff = pickedVein;
      const veinLabel =
        pickedVein === 'speed' ? '疾风阵眼(攻速+25%)' : pickedVein === 'crit' ? '破军阵眼(暴伤+35%)' : '灵脉阵眼(攻+25%)';
      this.visualEvents.push({
        kind: 'furnace_nova',
        x: 0.5,
        y: 0.88,
        text: `乾坤灵铲挖出【${veinLabel}】!`,
        color: '#D97706'
      });
    } else if (roll < 0.32) {
      const bonus = Math.round(60 + this.wave * 2.5);
      this.spiritStones += bonus;
      this.visualEvents.push({
        kind: 'float_text',
        x: cx,
        y: 1.05 + cy * 0.2,
        text: `挖出灵石矿 +${bonus}`,
        color: '#D97706'
      });
    } else if (roll < 0.38) {
      const charKey = this.rng.next() < 0.45 ? 'wildcard_dao' : this.rng.pick(BASIC_CHARS).key;
      cell.tile = {
        uid: createTileUid(),
        charKey,
        tier: 2,
        attackCooldown: 0.15,
        produceTimer: 0,
        mergeAnimTimer: 0.38,
        blessSpeedBonus: 0
      };
      this.visualEvents.push({
        kind: 'furnace_nova',
        x: 0.5,
        y: 0.88,
        text: `挖出上古残宝【Lv.2 ${ALL_CHARS_MAP[charKey]?.hanzi ?? '道'}】!`,
        color: '#C83E37'
      });
      this.refreshIdioms();
    }
    return true;
  }

  /** v4.2 局内「境界威压」：高境压低境 +12%/境（上限+100%），低境绝不硬锁 */
  getRealmSuppressionRatio(): number {
    if (this.isTalentsFrozen()) return 0;
    const recRealm = getRecommendedRealmIndexForWave(this.wave);
    const diff = this.save.data.realmIndex - recRealm;
    if (diff <= 0) return 0;
    return Math.min(1.0, diff * 0.12);
  }

  /** v4.2 获取四大本命仙法实时状态（每日渡劫公平榜强制锁定为全服统一 Lv.1 双基础诀） */
  getSpellRuntimeState(id: SpellId): {
    unlocked: boolean;
    level: number;
    evo: SpellEvolutionStage;
    cdLeft: number;
    maxCd: number;
    ready: boolean;
  } {
    const cfg = IMMORTAL_SPELLS_MAP[id];
    const frozen = this.isTalentsFrozen();
    const level = frozen ? (cfg.dailyFairEnabled ? 1 : 0) : this.save.getSpellLevel(id);
    const realmIdx = frozen ? 0 : this.save.data.realmIndex;
    const evo = resolveSpellEvolution(id, realmIdx);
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

  /** v4.2 施放四大本命仙法（1.2s 公共 GCD + 12s 冷却硬下限 + 真伤封顶 totalBoardAtk×18） */
  castImmortalSpell(id: SpellId): boolean {
    if (this.runEnded || this.paused || this.pendingRevivePrompt) return false;
    const st = this.getSpellRuntimeState(id);
    if (!st.ready) return false;

    this.spellCooldowns[id] = st.maxCd;
    this.spellGcdTimer = PROGRESSION_CONFIG.spellGlobalCooldownSec;
    const lvMult = getSpellLevelMult(st.level);
    const evo = st.evo;

    let totalBoardAtk = 40;
    for (const c of this.board.cells) {
      const live = this.getTileLiveStats(c);
      if (live) totalBoardAtk += live.finalAtk;
    }

    this.sound.playUltimateChord();

    if (id === 'spell_thunder') {
      const maxTrueDmgCap = totalBoardAtk * 18;
      for (const e of this.enemies) {
        // 雷法优先击碎 Boss 护体罡气盾
        if ((e.aegisShield ?? 0) > 0) {
          e.aegisShield = 0;
        }
        const pctTrue =
          e.trait === 'boss' && evo.extraValue > 0
            ? Math.min(maxTrueDmgCap, e.hp * evo.extraValue)
            : 0;
        const dmg = totalBoardAtk * evo.powerScale * lvMult + pctTrue;
        if (evo.stage >= 4) {
          this.applyFreezeWithImmunity(e, 1.2);
        }
        this.damageEnemy(e, dmg, 'thunder', evo.stage >= 3, evo.secondaryValue, true);
      }
    } else if (id === 'spell_frost') {
      let interrupted = false;
      for (const e of this.enemies) {
        this.applyFreezeWithImmunity(e, evo.secondaryValue);
        e.slowTimer = Math.max(e.slowTimer, evo.extraValue);
        e.slowRatio = 0.45;
        if (evo.stage >= 5) {
          e.dodgeRate = 0;
        }
        if (evo.stage >= 6) {
          e.armor = Math.round(e.armor * 0.2);
        }
        // 打断 301+ 关 Boss 2 秒天魔蓄力读条！
        if ((e.chargeTimer ?? 0) > 0) {
          e.chargeTimer = 0;
          interrupted = true;
        }
        const dmg = totalBoardAtk * evo.powerScale * lvMult;
        this.damageEnemy(e, dmg, 'ice', false, 0.25, evo.stage >= 5);
      }
      if (interrupted) {
        this.spiritStones += 60;
        this.visualEvents.push({
          kind: 'furnace_nova',
          x: 0.5,
          y: 0.42,
          text: '破招成功！打断天魔蓄力 +60灵石',
          color: '#2F6FD0'
        });
      }
    } else if (id === 'spell_aegis') {
      const healRatio = Math.min(0.65, evo.powerScale * (1 + (st.level - 1) * 0.03));
      const shieldRatio = Math.min(0.85, evo.secondaryValue * (1 + (st.level - 1) * 0.03));
      this.furnace.healByMaxRatio(healRatio);
      this.furnace.addShield(Math.round(this.furnace.maxHp * shieldRatio));
      // 清除封格与震退近身妖兽
      if (evo.stage >= 3) {
        for (const c of this.board.cells) {
          if (c.tile) c.tile.sealedTimer = 0;
        }
      }
      for (const e of this.enemies) {
        if (evo.stage >= 2 && !this.isWaveEnraged && e.trait !== 'boss') {
          e.knockbackVel = Math.max(e.knockbackVel, 0.24);
        }
        if (evo.stage >= 5 && evo.extraValue >= 3) {
          this.damageEnemy(e, totalBoardAtk * evo.extraValue * lvMult, 'metal', true, 0.4, true);
        }
      }
    } else if (id === 'spell_domain') {
      this.domainBuffTimer = evo.extraValue;
      this.domainSpeedBonus = evo.powerScale * (1 + (st.level - 1) * 0.025);
      this.domainDmgBonus = evo.secondaryValue * (1 + (st.level - 1) * 0.04);
      this.domainTrueStrike = evo.stage >= 3;
      if (evo.stage >= 5) {
        this.idiomCooldown = Math.max(1.5, this.idiomCooldown * 0.55);
      }
      if (evo.stage >= 6) {
        this.spiritStones += 80;
      }
    }

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.46,
      idiomName: `仙法·${evo.name}`,
      color: evo.color
    });
    return true;
  }

  /** v4.2 选择云游散仙奇遇（3选1，可跳过） */
  chooseEncounter(choiceId: string): void {
    if (!this.pendingEncounterChoices) return;
    if (choiceId === 'enc_blood_upgrade') {
      const costHp = Math.floor(this.furnace.hp * 0.15);
      if (this.furnace.hp > costHp + 5) {
        this.furnace.hp -= costHp;
        this.upgradeLowestTiles(2);
      }
    } else if (choiceId === 'enc_shovel_to_brush') {
      if (this.shovelCount > 0) {
        this.shovelCount -= 1;
        this.brushCount = Math.min(12, this.brushCount + 1);
        this.spiritStones += 80;
      } else {
        this.spiritStones += 60;
      }
    } else if (choiceId === 'enc_meditate') {
      this.shovelCount += 1;
      this.furnace.healByMaxRatio(0.2);
    }
    this.pendingEncounterChoices = null;
    this.sound.playMerge(true);
    this.refreshIdioms();
  }

  triggerAutoMergeBasic(): number {
    const merged = this.board.autoMergeTier1();
    if (merged > 0) {
      this.sound.playMerge(false);
      this.refreshIdioms();
      this.checkTutorialProgressAfterMerge();
      this.telemetry.track('auto_merge_basic', { action: 'merge', pairs: merged });
    }
    return merged;
  }

  undoAutoMergeBasic(): boolean {
    const ok = this.board.undoAutoMerge();
    if (ok) {
      this.sound.playClick();
      this.refreshIdioms();
      this.telemetry.track('auto_merge_basic', { action: 'undo', pairs: 0 });
    }
    return ok;
  }

  openBrushOnCell(cell: BoardCell): boolean {
    if (this.brushCount <= 0 || !cell.tile) return false;
    const cfg = ALL_CHARS_MAP[cell.tile.charKey];
    // 保护高阶融合神字与万能道字，避免玩家误触用灵笔洗毁神字
    if (!cfg || cfg.kind === 'wildcard' || cfg.kind === 'fusion') return false;
    this.brushTargetCell = cell;
    const frozen = this.isTalentsFrozen();
    this.brushChoices = buildSmartBrushChoices(
      cell.tile,
      this.board.cells,
      this.rng,
      frozen ? [] : this.save.data.unlockedChars,
      frozen ? [] : this.save.data.disabledSecretChars
    );
    this.selectingBrushTarget = false;
    this.sound.playClick();
    return true;
  }

  applyBrushChoice(chosenKey: string): boolean {
    if (!this.brushTargetCell?.tile || this.brushCount <= 0) return false;
    this.board.clearUndoBackup();
    this.brushTargetCell.tile.charKey = chosenKey;
    this.brushTargetCell.tile.mergeAnimTimer = 0.34;
    this.inspectedCell = this.brushTargetCell;
    this.brushCount -= 1;
    this.brushTargetCell = null;
    this.brushChoices = null;
    this.sound.playMerge(false);
    this.refreshIdioms();
    return true;
  }

  /** 施放万宝仙阁通用主动法宝：【紫霄神雷符】（每日同题公平模式禁用，单局限 3 次） */
  castThunderTalisman(): boolean {
    if (
      this.runEnded ||
      this.isTalentsFrozen() ||
      this.thunderUsedInRun >= PROGRESSION_CONFIG.maxThunderTalismanPerRun ||
      !this.save.consumeThunderTalisman()
    ) {
      return false;
    }
    this.thunderUsedInRun += 1;
    this.sound.playUltimateChord();

    let totalBoardAtk = 50;
    for (const c of this.board.cells) {
      const st = this.getTileLiveStats(c);
      if (st) totalBoardAtk += st.finalAtk;
    }
    for (const e of this.enemies) {
      this.applyFreezeWithImmunity(e, 3.0);
      const pctDmg = e.maxHp * (e.trait === 'boss' ? 0.15 : 0.35);
      const raw = pctDmg + totalBoardAtk * (e.trait === 'boss' ? 3.2 : 5.0);
      this.damageEnemy(e, raw, 'thunder', true, 0.75, true);
    }

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.42,
      idiomName: '紫霄神雷符',
      color: '#7C3AED'
    });
    return true;
  }

  /** 施放万宝仙阁高阶奇珍：【鸿蒙升阶神石】（每日同题公平模式禁用，单局限 2 次） */
  useAscendStone(): boolean {
    if (
      this.runEnded ||
      this.isTalentsFrozen() ||
      this.ascendUsedInRun >= PROGRESSION_CONFIG.maxAscendStonePerRun
    ) {
      return false;
    }
    this.board.clearUndoBackup();
    const candidates = this.board.cells
      .filter((c) => c.tile && c.tile.tier < MAX_TILE_TIER)
      .sort((a, b) => b.tile!.tier - a.tile!.tier);
    if (candidates.length === 0) return false;
    if (!this.save.consumeAscendStone()) return false;
    this.ascendUsedInRun += 1;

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
      kind: 'furnace_nova',
      x: 0.5,
      y: 0.88,
      text: `鸿蒙神石点化 ·【${cfg?.hanzi ?? '字'}】直升 Lv.${target.tile!.tier}！`,
      color: '#D97706'
    });
    return true;
  }

  castFurnaceNova(): boolean {
    if (this.furnace.qi < 100) return false;
    this.furnace.qi = 0;
    this.sound.playUltimateChord();

    let totalBoardAtk = 40;
    for (const c of this.board.cells) {
      const st = this.getTileLiveStats(c);
      if (st) totalBoardAtk += st.finalAtk;
    }
    const hasNovaRelic = this.activeRelics.includes('relic_furnace_nova');
    const novaMult = hasNovaRelic ? 5.0 : 2.6;
    for (const enemy of this.enemies) {
      this.applyFreezeWithImmunity(enemy, 1.8);
      if (!this.isWaveEnraged && enemy.trait !== 'boss') {
        enemy.knockbackVel = 0.38;
      }
      enemy.hp -= Math.round(totalBoardAtk * novaMult * (enemy.trait === 'boss' ? 0.55 : 1.0));
    }

    const picked = this.rng.pick(this.getUnlockedDrawPool());
    const spawnTier = Math.min(6, 2 + Math.floor(this.wave / 90));
    const spawned = this.board.spawnTileAtEmpty(picked.key, spawnTier, this.rng.nextInt(0, 14));
    let bonusHint = `喷出 Lv.${spawnTier}【${picked.hanzi}】`;
    if (!spawned) {
      const gain = 60 + this.getCurrentDrawCost() * 2;
      this.spiritStones += gain;
      this.meltProgress += 1;
      bonusHint = `阵满化灵 +${gain}灵石 · 熔炉+1`;
    }

    this.visualEvents.push({
      kind: 'furnace_nova',
      x: 0.5,
      y: 0.92,
      text: `丹气震天 · ${bonusHint}`,
      color: '#C98A2B'
    });
    this.refreshIdioms();
    return true;
  }

  chooseRelic(relic: RelicConfig): void {
    if (!this.activeRelics.includes(relic.id)) {
      this.activeRelics.push(relic.id);
    }
    this.relicStacks[relic.id] = (this.relicStacks[relic.id] ?? 0) + 1;

    if (relic.id === 'relic_upgrade_lowest') {
      this.upgradeLowestTiles(2);
      this.brushCount = Math.min(12, this.brushCount + 1);
    } else if (relic.id === 'relic_ju_wealth') {
      this.spiritStones += 160 + this.wave * 15;
    } else if (relic.id === 'relic_temper_surge') {
      this.temperLevel += 2;
      this.furnace.addShield(Math.round(this.furnace.maxHp * 0.3));
    } else if (relic.id === 'relic_eternal_might') {
      this.furnace.healByMaxRatio(0.35);
    } else if (relic.id === 'relic_brush_fortune') {
      this.brushCount = Math.min(12, this.brushCount + 2);
      const highest = this.board.cells
        .filter((c) => c.tile && c.tile.tier < MAX_TILE_TIER)
        .sort((a, b) => b.tile!.tier - a.tile!.tier)[0];
      if (highest?.tile) {
        highest.tile.tier += 1;
        highest.tile.mergeAnimTimer = 0.4;
      }
    } else if (relic.id === 'relic_dragon_sovereign') {
      this.furnace.addShield(Math.round(this.furnace.maxHp * 0.25));
    }
    this.pendingRelicChoices = null;
    this.sound.playMerge(true);
    this.refreshIdioms();
  }

  private upgradeLowestTiles(count: number): void {
    const candidates = this.board.cells
      .filter((c) => c.tile && c.tile.tier < MAX_TILE_TIER)
      .sort((a, b) => a.tile!.tier - b.tile!.tier);
    for (let i = 0; i < Math.min(count, candidates.length); i++) {
      candidates[i].tile!.tier += 1;
      candidates[i].tile!.mergeAnimTimer = 0.35;
    }
  }

  refreshIdioms(): void {
    const lit = getLitIdioms(this.board.cells);
    this.activeIdioms = lit.slice(0, BALANCE_CONSTANTS.IDIOM_MAX_ACTIVE);
    for (const idm of lit) {
      this.save.unlockIdiom(idm.id);
    }
    // v4.2 同步刷新五行 3/5 同源共鸣
    const elems: ElementType[] = [];
    for (const c of this.board.cells) {
      if (c.tile) {
        const cfg = ALL_CHARS_MAP[c.tile.charKey];
        if (cfg) elems.push(cfg.element);
      }
    }
    this.elementResonance = computeElementResonances(elems);
  }

  getActiveBoss(): EnemyUnit | undefined {
    return this.enemies.find((e) => e.trait === 'boss');
  }

  /** 获取棋盘上品阶最高的出战字块，用于投影至丹炉前方化身【本命护法灵将】（对标赵云贴身护阿斗） */
  getBestGuardianCell(): BoardCell | null {
    let best: BoardCell | null = null;
    for (const c of this.board.cells) {
      if (!c.tile) continue;
      if (c.tile.charKey === 'zhen' || c.tile.charKey === 'ju') continue;
      if (!best || !best.tile || c.tile.tier > best.tile.tier) {
        best = c;
      }
    }
    return best;
  }

  /** 点击或火/雷法擦中引爆【赤阳丹火桶】：大范围融甲爆破清屏！ */
  detonateFireBarrel(propId: string): boolean {
    const prop = this.props.find((p) => p.id === propId && p.kind === 'fire_barrel' && !p.exploded);
    if (!prop) return false;
    prop.exploded = true;
    this.sound.playCombatSfx('trap_boom');
    this.visualEvents.push({
      kind: 'explosion',
      x: prop.x,
      y: prop.y,
      radius: 0.28,
      color: '#C83E37'
    });
    this.visualEvents.push({
      kind: 'float_text',
      x: prop.x,
      y: prop.y - 0.04,
      text: '💥丹火桶轰爆·融甲清场！',
      color: '#C83E37'
    });

    const radius = this.currentBiome.id === 'lava_cavern' ? 0.34 : 0.27;
    for (const e of this.enemies) {
      if (Math.hypot(e.x - prop.x, e.y - prop.y) <= radius) {
        const pctDmg = e.maxHp * (e.trait === 'boss' ? 0.12 : 0.36);
        const flatDmg = 95 + this.wave * 24;
        this.damageEnemy(e, pctDmg + flatDmg, 'fire', true, 0.65, true);
        e.burnTimer = 3.5;
        e.burnDps = Math.max(e.burnDps, 25 + this.wave * 6);
        if (e.trait !== 'boss') {
          e.knockbackVel = Math.max(e.knockbackVel, 0.22);
        }
      }
    }
    this.props = this.props.filter((p) => !p.exploded);
    return true;
  }

  setupWave(waveNum: number): void {
    const prevBiomeId = this.currentBiome?.id;
    const prevFormId = this.currentFormation?.id;
    this.wave = waveNum;
    this.waveElapsedSec = 0;
    this.isWaveEnraged = false;
    this.deadlockReportedInWave = false;
    this.waveTookFurnaceHit = false;
    this.bossSealTimer = 6.5;

    // v5.0 更新 30 关秘境地貌与 10 关阿斗式动态丹炉阵位
    this.currentBiome = getStageBiome(waveNum);
    this.currentFormation = getDefenseFormation(waveNum);
    this.activeCoreXs = [...this.currentFormation.coreXs];
    this.sound.setBiomeMusicalShift(this.currentBiome.chapterIndex);

    if (waveNum > 1 && (this.currentBiome.id !== prevBiomeId || this.currentFormation.id !== prevFormId)) {
      this.stageShiftBannerTimer = 3.2;
      this.stageShiftBannerTitle =
        waveNum % 30 === 1
          ? `踏入新界【${this.currentBiome.name}】· ${this.currentFormation.name}`
          : `阵势流转 · 切换【${this.currentFormation.name}】`;
      this.stageShiftBannerSub = this.currentFormation.bannerTip;
    }

    if (this.activeRelics.includes('relic_dragon_sovereign')) {
      this.furnace.addShield(Math.round(this.furnace.maxHp * 0.25));
    }
    const def = getWaveDefinition(waveNum);
    const diffMult = this.isTalentsFrozen()
      ? 1.0
      : this.save.getActiveDifficultyConfig().enemyHpMult;
    this.waveTitle =
      this.mode === 'endless_tower'
        ? `万劫无尽榜 · 第 ${waveNum} 层【${this.currentBiome.name}】`
        : this.mode === 'daily_seed'
          ? `每日渡劫 · 第 ${waveNum} 关【${this.currentBiome.name}】`
          : `${def.title}`;
    this.waveElementHint = `${def.waveElementHint} · [${this.currentFormation.shortBadge}]`;
    this.isBossWave = def.isBossWave;
    this.sound.setBgmMode(def.isBossWave ? 'battle_boss' : 'battle_normal');
    if (def.isBossWave) {
      this.sound.playCombatSfx('boss_horn');
    }

    // 生成本波可交互战场机关：【赤阳丹火桶】（第2关起必刷1~2只爽快清群）+【天罡拒马桩】（第4关起护住炉前）
    this.props = [];
    if (waveNum >= 2) {
      const barrelCnt = this.currentBiome.id === 'lava_cavern' || waveNum % 3 === 0 ? 2 : 1;
      for (let b = 0; b < barrelCnt; b++) {
        const bx = barrelCnt === 1 ? 0.35 + this.rng.next() * 0.3 : b === 0 ? 0.26 : 0.74;
        const by = 0.42 + this.rng.next() * 0.16;
        this.props.push({
          id: `prop_barrel_${entitySeq++}`,
          kind: 'fire_barrel',
          x: bx,
          y: by,
          hp: 1,
          maxHp: 1,
          exploded: false,
          hitFlash: 0
        });
      }
    }
    if (waveNum >= 4) {
      for (const cx of this.activeCoreXs) {
        const barHp = Math.round(120 + waveNum * 28);
        this.props.push({
          id: `prop_bar_${entitySeq++}`,
          kind: 'barricade',
          x: Math.max(0.16, Math.min(0.84, cx + (this.rng.next() - 0.5) * 0.12)),
          y: 0.77,
          hp: barHp,
          maxHp: barHp,
          exploded: false,
          hitFlash: 0
        });
      }
    }

    this.spawnInterval = def.spawnInterval;
    this.spawnTimer = 0.4;
    this.spawnQueue = [];

    const minions: WaveEnemyEntry[] = [];
    const bosses: WaveEnemyEntry[] = [];
    for (const g of def.groups) {
      const scaledHp = Math.max(14, Math.round(g.baseHp * diffMult));
      for (let i = 0; i < g.count; i++) {
        const adjusted: WaveEnemyEntry = {
          ...g,
          baseHp: scaledHp,
          speed: g.speed * this.currentBiome.enemySpeedMult,
          dodgeRate: g.dodgeRate * this.currentBiome.enemyDodgeMult,
          armor:
            this.currentBiome.id === 'venom_marsh'
              ? Math.max(0, Math.round(g.armor * 0.9))
              : g.armor
        };
        if (g.trait === 'boss') bosses.push(adjusted);
        else minions.push(adjusted);
      }
    }
    const shuffledMinions = this.rng.shuffle(minions);
    const half = Math.floor(shuffledMinions.length * 0.45);
    this.spawnQueue = [
      ...shuffledMinions.slice(0, half),
      ...bosses,
      ...shuffledMinions.slice(half)
    ];
  }

  update(rawDt: number): void {
    if (
      this.runEnded ||
      this.paused ||
      this.pendingRelicChoices ||
      this.pendingEncounterChoices ||
      this.brushChoices ||
      this.pendingRevivePrompt
    ) {
      return;
    }

    const dt = Math.min(0.05, rawDt) * this.speedScale;
    this.furnace.update(dt);
    if (this.stageShiftBannerTimer > 0) {
      this.stageShiftBannerTimer = Math.max(0, this.stageShiftBannerTimer - dt);
    }
    if (this.guardianSlashCd > 0) {
      this.guardianSlashCd = Math.max(0, this.guardianSlashCd - dt);
    }
    if (this.guardianSlashAnim > 0) {
      this.guardianSlashAnim = Math.max(0, this.guardianSlashAnim - dt);
    }
    for (const p of this.props) {
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    }

    // 云辇巡天阵：丹炉沿防线平滑往返巡游
    if (this.currentFormation.isPatrolling && this.activeCoreXs.length === 1) {
      this.activeCoreXs[0] = 0.5 + Math.sin(this.waveElapsedSec * 0.65) * 0.28;
    }

    // 根据丹炉危急程度实时切换急促战鼓警报 BGM
    const hpLow = this.furnace.hp / Math.max(1, this.furnace.maxHp) < 0.32;
    this.sound.setBgmMode(
      hpLow || this.isWaveEnraged
        ? 'battle_crisis'
        : this.isBossWave
          ? 'battle_boss'
          : 'battle_normal'
    );
    if (this.wallBarrierTimer > 0) {
      this.wallBarrierTimer = Math.max(0, this.wallBarrierTimer - dt);
    }
    if (this.spellGcdTimer > 0) {
      this.spellGcdTimer = Math.max(0, this.spellGcdTimer - dt);
    }
    for (const sp of IMMORTAL_SPELLS) {
      if (this.spellCooldowns[sp.id] > 0) {
        this.spellCooldowns[sp.id] = Math.max(0, this.spellCooldowns[sp.id] - dt);
      }
    }
    if (this.domainBuffTimer > 0) {
      this.domainBuffTimer = Math.max(0, this.domainBuffTimer - dt);
      if (this.domainBuffTimer <= 0) {
        this.domainSpeedBonus = 0;
        this.domainDmgBonus = 0;
        this.domainTrueStrike = false;
      }
    }

    // 单波持续满 45 秒仍未肃清 -> 触发【天魔狂暴】（免控破墙高速冲炉，彻底根治永冻挂机不死循环！）
    if (this.tutorialStep === 0 && (this.enemies.length > 0 || this.spawnQueue.length > 0)) {
      this.waveElapsedSec += dt;
      if (!this.isWaveEnraged && this.waveElapsedSec >= 45) {
        this.isWaveEnraged = true;
        this.sound.playUltimateChord();
        for (const e of this.enemies) {
          e.freezeTimer = 0;
          e.knockbackVel = 0;
        }
        this.visualEvents.push({
          kind: 'idiom_cast',
          x: 0.5,
          y: 0.36,
          idiomName: '天魔狂暴·免控破阵！',
          color: '#991B1B'
        });
      }
    }

    // 小队集群刷怪（控制同屏上限 <= 40 稳保 60FPS，同时呈现黑压压妖潮压境爽感！）
    if (this.spawnQueue.length > 0 && this.enemies.length < 40) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this.spawnInterval;
        const burst =
          this.spawnQueue[0].trait !== 'boss' &&
          this.spawnQueue.length >= 2 &&
          this.enemies.length < 34
            ? 2
            : 1;
        for (let b = 0; b < burst && this.spawnQueue.length > 0; b++) {
          const entry = this.spawnQueue.shift()!;
          if (entry.trait !== 'boss' && b > 0 && this.spawnQueue[0]?.trait === 'boss') {
            break;
          }
          const coreCount = this.activeCoreXs.length;
          const targetCoreIdx = coreCount > 1 ? (entitySeq % coreCount) : 0;
          const isSideFlanker =
            entry.trait !== 'boss' &&
            this.currentFormation.hasSideFlankers &&
            this.rng.next() < 0.26;
          const lane = entry.trait === 'boss' ? 1 : this.rng.nextInt(0, 2);
          let sx =
            entry.trait === 'boss'
              ? this.activeCoreXs[0]
              : 0.16 + lane * 0.34 + (this.rng.next() - 0.5) * 0.12 + (b === 1 ? 0.05 : 0);
          let sy = 0.06 + (b === 1 ? 0.025 : 0);
          if (isSideFlanker) {
            sx = this.rng.next() < 0.5 ? 0.06 : 0.94;
            sy = 0.32 + this.rng.next() * 0.22;
          }
          this.enemies.push({
            id: `e_${entitySeq++}`,
            faction: 'enemy',
            name: entry.name,
            hanzi: entry.hanzi,
            element: entry.element,
            trait: entry.trait,
            bossRank: entry.bossRank,
            bossSpriteKey: entry.bossSpriteKey,
            mobSpriteKey:
              entry.trait === 'boss'
                ? undefined
                : resolveMobSpriteKey(entry.trait, entry.element, entry.hanzi, this.wave),
            abilityTag: entry.abilityTag,
            lane,
            x: Math.max(0.06, Math.min(0.94, sx)),
            y: sy,
            vxDir: 0,
            targetCoreIdx,
            isSideFlanker,
            hp: entry.baseHp,
            maxHp: entry.baseHp,
            speed: entry.speed,
            armor: entry.armor,
            dodgeRate: entry.dodgeRate,
            regenPerSec: entry.regenPerSec,
            bounty: entry.bounty,
            radius: entry.radius,
            slowTimer: 0,
            slowRatio: 0,
            freezeTimer: 0,
            burnTimer: 0,
            burnDps: 0,
            hitFlashTimer: 0,
            knockbackVel: 0,
            aegisShield: 0,
            aegisMaxShield: entry.trait === 'boss' && this.wave >= 51 ? Math.round(entry.baseHp * 0.12) : 0,
            aegisCooldown: entry.trait === 'boss' && this.wave >= 51 ? 8 : 999,
            chargeTimer: 0,
            chargeDuration: 2.0,
            chargeCooldown: entry.trait === 'boss' && this.wave >= 301 ? 13 : 999
          });
        }
      }
    }

    this.updateBoardTiles(dt);

    // 纪元大Boss【紫微堕仙剑帝】机制：每 6.5s 射出封神剑气短暂封印棋盘随机 1 格 1.8 秒！
    const activeSwordEmp = this.enemies.find((e) => e.bossSpriteKey === 'boss_sword_emp' && e.hp > 0);
    if (activeSwordEmp) {
      this.bossSealTimer -= dt;
      if (this.bossSealTimer <= 0) {
        this.bossSealTimer = 6.5;
        const candidates = this.board.cells.filter((c) => c.tile && (c.tile.sealedTimer ?? 0) <= 0);
        if (candidates.length > 0) {
          const pickedCell = this.rng.pick(candidates);
          pickedCell.tile!.sealedTimer = 1.8;
          this.visualEvents.push({
            kind: 'float_text',
            x: activeSwordEmp.x,
            y: activeSwordEmp.y + 0.04,
            text: '帝剑封阵!',
            color: '#991B1B'
          });
        }
      }
    }

    if (this.activeIdioms.length > 0 && this.enemies.length > 0) {
      this.idiomCooldown -= dt;
      if (this.idiomCooldown <= 0) {
        this.idiomCooldown = BALANCE_CONSTANTS.IDIOM_GLOBAL_CD;
        const idiom = this.activeIdioms[this.idiomCursor % this.activeIdioms.length];
        this.idiomCursor += 1;
        this.castIdiomUltimate(idiom);
      }
    }

    this.updateProjectiles(dt);
    const enemyDt = this.tutorialStep > 0 ? dt * 0.12 : dt;
    this.updateEnemies(enemyDt);
    if (this.tutorialStep > 0) {
      for (const e of this.enemies) {
        if (e.y > 0.52) e.y = 0.52;
      }
    }

    const winRes = this.winCondition.evaluate(this);
    if (winRes.ended) {
      this.finishRun(winRes.victory, winRes.reason ?? '');
      return;
    }

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveClearDelay += dt;
      if (this.waveClearDelay >= 0.65) {
        this.waveClearDelay = 0;
        this.onWaveCleared();
      }
    }
  }

  private updateBoardTiles(dt: number): void {
    const hasJuRelic = this.activeRelics.includes('relic_ju_wealth');

    const juTiles = this.board.cells
      .filter((c) => c.tile && (c.tile.charKey === 'ju' || c.tile.charKey === 'fusion_xian'))
      .sort((a, b) => b.tile!.tier - a.tile!.tier);

    for (const cell of this.board.cells) {
      const tile = cell.tile;
      if (!tile) continue;

      if (tile.mergeAnimTimer > 0) {
        tile.mergeAnimTimer = Math.max(0, tile.mergeAnimTimer - dt);
      }
      if ((tile.recoilTimer ?? 0) > 0) {
        tile.recoilTimer = Math.max(0, (tile.recoilTimer ?? 0) - dt);
      }
      if ((tile.sealedTimer ?? 0) > 0) {
        tile.sealedTimer = Math.max(0, (tile.sealedTimer ?? 0) - dt);
        continue;
      }

      const stats = this.getTileLiveStats(cell);
      if (!stats) continue;
      const { cfg, finalAtk, critRate, critMult, armorPen, trueStrike, buffs } = stats;
      const tierStyle = TIER_STYLES[tile.tier];

      if (tile.charKey === 'ju' || tile.charKey === 'fusion_xian') {
        const juRank = juTiles.indexOf(cell);
        const softCapMult = juRank >= BALANCE_CONSTANTS.MAX_ACTIVE_JU ? 0.5 : 1.0;
        const interval = hasJuRelic ? 3.0 / 1.35 : 3.0;
        tile.produceTimer += dt;
        if (tile.produceTimer >= interval) {
          tile.produceTimer -= interval;
          const amount = Math.max(
            1,
            Math.round(tierStyle.juProducePer3s * buffs.produceMult * softCapMult)
          );
          this.spiritStones += amount;
          this.visualEvents.push({
            kind: 'float_text',
            x: (cell.col + 0.5) / 5,
            y: 1.05 + cell.row * 0.08,
            text: `+${amount}灵`,
            color: '#D97706'
          });
        }
      }

      if (cfg.atkInterval <= 0) continue;

      if (tile.charKey === 'dun' || tile.charKey === 'fusion_lian') {
        if (!cell.isFrontRow) continue;
        tile.attackCooldown -= dt * (1 + buffs.atkSpeedBonus);
        if (tile.attackCooldown <= 0) {
          tile.attackCooldown = cfg.atkInterval;
          tile.recoilTimer = 0.15;
          tile.recoilAngle = -Math.PI / 2;
          const shieldAmt = (tile.charKey === 'fusion_lian' ? 22 : 12) * tierStyle.powerMult;
          this.furnace.addShield(shieldAmt);
          // 同步修复加固场上的【天罡拒马桩】
          for (const pr of this.props) {
            if (pr.kind === 'barricade' && pr.hp < pr.maxHp) {
              pr.hp = Math.min(pr.maxHp, pr.hp + shieldAmt * 1.4);
            }
          }
          if (tile.charKey === 'fusion_lian') {
            for (const e of this.enemies) {
              if (e.y > 0.58) {
                e.burnTimer = 3.0;
                e.burnDps = finalAtk * 0.5;
              }
            }
          }
        }
        continue;
      }

      if (this.enemies.length === 0) continue;

      const liuyunSpeedBonus = this.isTalentsFrozen() ? 0 : this.save.data.talents.liuyun * 0.012;
      const temperSpeedBonus = this.temperLevel * 0.025;
      // v5.0 近卫列加成：守护当前丹炉所在侧列的棋盘格额外获 +20% 攻速！
      const vanguardSpeed = this.currentFormation.vanguardCols.includes(cell.col) ? 0.2 : 0;
      const biomeElemMult =
        this.currentBiome.favoredElement === cfg.element ? 1 + this.currentBiome.elemDmgBonus : 1.0;
      // 红队保险栓：地脉阵眼 + 五行3/5共鸣 + 剑域仙法 + 近卫列 + 阵字统一进入加法池，并硬封顶 3.8× 攻速！
      const veinSpeed = cell.veinBuff === 'speed' ? 0.25 : 0;
      const veinDmgMult = cell.veinBuff === 'power' ? 1.25 : 1.0;
      const veinCritBonus = cell.veinBuff === 'crit' ? 0.35 : 0;
      const domainDmgMult = this.domainBuffTimer > 0 ? 1 + this.domainDmgBonus : 1.0;

      let speedMult =
        1 +
        buffs.atkSpeedBonus +
        tile.blessSpeedBonus +
        liuyunSpeedBonus +
        temperSpeedBonus +
        vanguardSpeed +
        veinSpeed +
        this.elementResonance.atkSpeedBonus +
        (this.domainBuffTimer > 0 ? this.domainSpeedBonus : 0);
      if (
        this.activeRelics.includes('relic_sword_haste') &&
        (tile.charKey === 'jian' ||
          tile.charKey === 'fusion_yu' ||
          tile.charKey === 'fusion_zhu' ||
          tile.charKey === 'zhan' ||
          tile.charKey === 'fusion_lu')
      ) {
        speedMult += 0.3;
      }
      speedMult = Math.min(PROGRESSION_CONFIG.maxAttackSpeedMult, speedMult);

      tile.attackCooldown -= dt * speedMult;
      if (tile.attackCooldown <= 0) {
        tile.attackCooldown = cfg.atkInterval;
        this.fireTileAttack(
          cell,
          tile,
          Math.round(finalAtk * veinDmgMult * domainDmgMult * biomeElemMult),
          Math.min(0.95, critRate + this.elementResonance.critRateBonus),
          critMult + veinCritBonus,
          Math.min(0.95, armorPen + this.elementResonance.armorPenBonus),
          trueStrike || this.domainTrueStrike
        );
      }
    }
  }

  private fireTileAttack(
    cell: BoardCell,
    tile: TileInstance,
    atk: number,
    critRate: number,
    critMult: number,
    armorPen: number,
    trueStrike: boolean
  ): void {
    if (this.enemies.length === 0) return;

    const cfg = ALL_CHARS_MAP[tile.charKey]!;
    // 优先集火离我方任一护宗丹炉最近的危急妖兽
    const frontTarget = [...this.enemies].sort((a, b) => b.y - a.y)[0];
    const startX = 0.12 + (cell.col / 4) * 0.76;
    const startY = 0.98;
    // v5.0 记录棋盘玉字朝目标开火弹射微动作 + 节流打击音效
    tile.recoilTimer = 0.16;
    tile.recoilAngle = Math.atan2(frontTarget.y - startY, frontTarget.x - startX);
    if (cfg.element === 'thunder') this.sound.playCombatSfx('thunder');
    else if (cfg.element === 'fire') this.sound.playCombatSfx('fire');
    else if (cfg.element === 'ice') this.sound.playCombatSfx('ice');
    else this.sound.playCombatSfx('sword');

    if (
      tile.charKey === 'lei' ||
      tile.charKey === 'fusion_jie' ||
      tile.charKey === 'xing' ||
      tile.charKey === 'fusion_zhou'
    ) {
      const hasChainRelic = this.activeRelics.includes('relic_thunder_chain');
      const starBonusJumps =
        this.activeRelics.includes('relic_star_cosmos') &&
        (tile.charKey === 'xing' || tile.charKey === 'fusion_zhou')
          ? 2
          : 0;
      const maxJumps =
        (tile.charKey === 'fusion_zhou' ? 5 : tile.charKey === 'fusion_jie' || tile.charKey === 'xing' ? 4 : 3) +
        (hasChainRelic ? 2 : 0) +
        starBonusJumps;
      const sorted = [...this.enemies].sort((a, b) => b.y - a.y).slice(0, maxJumps);
      const pts: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
      let curDmg = atk;

      for (const e of sorted) {
        pts.push({ x: e.x, y: e.y });
        const isCrit = this.rng.next() < critRate;
        const bossAmp = tile.charKey === 'fusion_zhou' && e.trait === 'boss' ? 1.65 : 1.0;
        this.damageEnemy(
          e,
          (isCrit ? curDmg * critMult : curDmg) * bossAmp,
          cfg.element,
          isCrit,
          armorPen,
          true,
          cell
        );
        if (tile.charKey === 'fusion_jie') {
          this.applyFreezeWithImmunity(e, 1.35);
        }
        curDmg *= 0.86;
      }
      this.visualEvents.push({
        kind: 'lightning_chain',
        x: frontTarget.x,
        y: frontTarget.y,
        color: tile.charKey === 'fusion_jie' ? '#2F6FD0' : '#7C3AED',
        points: pts
      });
      return;
    }

    if (tile.charKey === 'sheng') {
      const tierMult = (TIER_STYLES[tile.tier] ?? TIER_STYLES[6]).powerMult;
      this.furnace.addShield(Math.round(8 * tierMult));
    }

    if (tile.charKey === 'fusion_yu' || tile.charKey === 'di') {
      const salvoCnt = tile.charKey === 'fusion_yu' ? 3 : 2;
      const lowHpTargets = [...this.enemies].sort((a, b) => a.hp - b.hp);
      for (let i = 0; i < salvoCnt; i++) {
        const tgt = lowHpTargets[i % lowHpTargets.length];
        const isCrit = this.rng.next() < critRate;
        this.spawnProjectile(
          startX + (i - 0.5) * 0.03,
          startY,
          tgt,
          cfg.element,
          'yu_blade',
          isCrit ? atk * critMult : atk,
          isCrit,
          armorPen,
          trueStrike,
          0,
          1,
          0,
          0,
          0,
          1,
          tile.charKey === 'di' ? '#9333EA' : '#2F9E77'
        );
      }
      return;
    }

    const hasFireRelic = this.activeRelics.includes('relic_fire_blast');
    const isCrit = this.rng.next() < critRate;
    const hitDmg = isCrit ? atk * critMult : atk;

    if (tile.charKey === 'jian' || tile.charKey === 'wildcard_dao') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'sword',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        0,
        1,
        0,
        0,
        0,
        1,
        '#1F1B18',
        cell
      );
    } else if (tile.charKey === 'fusion_zhu') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'zhu_sword',
        hitDmg,
        isCrit,
        armorPen,
        true,
        0.11,
        2,
        0,
        0,
        0,
        1.5,
        '#7C3AED',
        cell
      );
    } else if (tile.charKey === 'huo') {
      const splash = 0.14 * (hasFireRelic ? 1.35 : 1);
      const burn = atk * 0.32 * (hasFireRelic ? 2 : 1);
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'fire',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        splash,
        1,
        0,
        0,
        burn,
        1,
        '#C83E37',
        cell
      );
    } else if (tile.charKey === 'fusion_fen') {
      const splash = 0.22 * (hasFireRelic ? 1.35 : 1);
      const burn = atk * 0.48 * (hasFireRelic ? 2 : 1);
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'fen_wave',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        splash,
        3,
        0.22,
        0,
        burn,
        1,
        '#C83E37',
        cell
      );
    } else if (tile.charKey === 'bing') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'ice',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        0.08,
        1,
        0,
        2.5,
        0,
        1,
        '#2F6FD0',
        cell
      );
    } else if (tile.charKey === 'zhan' || tile.charKey === 'fusion_lu') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'zhu_sword',
        hitDmg,
        isCrit,
        armorPen,
        true,
        tile.charKey === 'fusion_lu' ? 0.14 : 0,
        2,
        0,
        0,
        tile.charKey === 'fusion_lu' ? atk * 0.6 : 0,
        1.35,
        '#991B1B',
        cell
      );
    } else if (tile.charKey === 'du') {
      const hasPlague = this.activeRelics.includes('relic_poison_plague');
      const poisonPct = hasPlague ? 0.032 : 0.016;
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'wind',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        0.1,
        2,
        0,
        1.5,
        Math.max(atk * 0.45, frontTarget.maxHp * poisonPct),
        1,
        '#15803D',
        cell
      );
    } else if (tile.charKey === 'hun') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'ice',
        hitDmg,
        isCrit,
        armorPen,
        true,
        0.09,
        2,
        0,
        3.2,
        0,
        1.2,
        '#1D4ED8',
        cell
      );
    } else if (tile.charKey === 'long') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'fen_wave',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        0.16,
        5,
        0,
        0,
        atk * 0.55,
        1.25,
        '#B91C1C',
        cell
      );
    } else if (tile.charKey === 'feng') {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'wind',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        0,
        3,
        0.12,
        0,
        0,
        1,
        '#2F9E77',
        cell
      );
    } else {
      this.spawnProjectile(
        startX,
        startY,
        frontTarget,
        cfg.element,
        'spirit',
        hitDmg,
        isCrit,
        armorPen,
        trueStrike,
        0,
        1,
        0,
        0,
        0,
        1,
        '#D97706',
        cell
      );
    }
  }

  private spawnProjectile(
    sx: number,
    sy: number,
    target: EnemyUnit,
    element: ElementType,
    style: Projectile['style'],
    damage: number,
    isCrit: boolean,
    armorPen: number,
    trueStrike: boolean,
    splashRadius: number,
    pierceLeft: number,
    knockback: number,
    slowDuration: number,
    burnDps: number,
    bossExtraMult: number,
    color: string,
    sourceCell?: BoardCell
  ): void {
    const dx = target.x - sx;
    const dy = target.y - sy;
    const len = Math.hypot(dx, dy) || 0.001;
    const speedNorm = style === 'yu_blade' || style === 'zhu_sword' ? 1.55 : 1.22;

    this.projectiles.push({
      id: `p_${entitySeq++}`,
      owner: 'player',
      targetFaction: 'enemy',
      dir: -1,
      element,
      style,
      x: sx,
      y: sy,
      vx: (dx / len) * speedNorm,
      vy: (dy / len) * speedNorm,
      targetEnemyId: target.id,
      damage,
      isCrit,
      armorPen,
      trueStrike,
      splashRadius,
      pierceLeft,
      knockback,
      slowDuration,
      burnDps,
      bossExtraMult,
      color,
      hitIds: [],
      sourceCell
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < -0.1 || p.x > 1.1 || p.y < -0.12 || p.y > 1.15) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // 火/雷弹道擦中【赤阳丹火桶】直接引爆清场！
      if (p.element === 'fire' || p.element === 'thunder') {
        const hitBarrel = this.props.find(
          (pr) => pr.kind === 'fire_barrel' && !pr.exploded && Math.hypot(pr.x - p.x, pr.y - p.y) <= 0.085
        );
        if (hitBarrel) {
          this.detonateFireBarrel(hitBarrel.id);
        }
      }

      for (const e of this.enemies) {
        if (p.hitIds.includes(e.id)) continue;
        const dist = Math.hypot(e.x - p.x, e.y - p.y);
        if (dist <= 0.065 + e.radius * 0.0016) {
          p.hitIds.push(e.id);
          const bossMult = e.trait === 'boss' ? p.bossExtraMult : 1;
          const hitLanded = this.damageEnemy(
            e,
            p.damage * bossMult,
            p.element,
            p.isCrit,
            p.armorPen,
            p.trueStrike,
            p.sourceCell
          );

          if (hitLanded) {
            if (p.slowDuration > 0) {
              e.slowTimer = Math.max(e.slowTimer, p.slowDuration);
              e.slowRatio = 0.4;
            }
            if (p.burnDps > 0) {
              e.burnTimer = 3.0;
              e.burnDps = Math.max(e.burnDps, p.burnDps);
            }
            if (p.knockback > 0 && !this.isWaveEnraged && (e.ccImmuneTimer ?? 0) <= 0 && e.trait !== 'boss') {
              e.knockbackVel = Math.max(e.knockbackVel, p.knockback);
              e.ccImmuneTimer = 1.4;
            }

            if (p.splashRadius > 0) {
              this.visualEvents.push({
                kind: 'explosion',
                x: e.x,
                y: e.y,
                radius: p.splashRadius,
                color: p.color
              });
              for (const other of this.enemies) {
                if (other.id === e.id) continue;
                if (Math.hypot(other.x - e.x, other.y - e.y) <= p.splashRadius) {
                  this.damageEnemy(
                    other,
                    p.damage * 0.65,
                    p.element,
                    false,
                    p.armorPen,
                    p.trueStrike,
                    p.sourceCell
                  );
                  if (p.burnDps > 0) {
                    other.burnTimer = 3.0;
                    other.burnDps = Math.max(other.burnDps, p.burnDps * 0.7);
                  }
                }
              }
            }
          }

          p.pierceLeft -= 1;
          if (p.pierceLeft <= 0) {
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  private damageEnemy(
    e: EnemyUnit,
    rawDmg: number,
    atkElem: ElementType,
    isCrit: boolean,
    armorPen: number,
    trueStrike: boolean,
    sourceCell?: BoardCell
  ): boolean {
    if (!trueStrike && e.freezeTimer <= 0 && e.dodgeRate > 0) {
      if (this.rng.next() < e.dodgeRate) {
        this.visualEvents.push({
          kind: 'float_text',
          x: e.x + (this.rng.next() - 0.5) * 0.04,
          y: e.y - 0.03,
          text: '闪避!',
          color: '#2F9E77'
        });
        return false;
      }
    }

    const pomoCounterBonus = this.isTalentsFrozen() ? 0 : this.save.data.talents.pomo * 0.015;
    const harmonyStacks = this.relicStacks['relic_five_elem_harmony'] ?? 0;
    const counterRes = getElementCounterResult(atkElem, e.element);
    let mult =
      counterRes.relation === 'counter'
        ? counterRes.mult + pomoCounterBonus + harmonyStacks * 0.35
        : counterRes.mult;

    if (e.freezeTimer > 0) mult += 0.4;
    if (e.slowTimer > 0 && this.elementResonance.slowedDmgBonus > 0) {
      mult += this.elementResonance.slowedDmgBonus;
    }
    // v4.2 局内「境界威压」：高境压低境对非Boss/Boss分别生效（绝不对低境做硬锁减伤！）
    const suppressRatio = this.getRealmSuppressionRatio();
    if (suppressRatio > 0) {
      mult += e.trait === 'boss' ? suppressRatio * 0.45 : suppressRatio;
    }
    if (
      (e.slowTimer > 0 || e.freezeTimer > 0 || e.burnTimer > 0) &&
      this.activeRelics.includes('relic_ice_shatter')
    ) {
      mult += 0.3;
    }

    const extraPen =
      counterRes.relation === 'counter' ? (harmonyStacks > 0 ? 0.88 : 0.2) : 0;
    let finalDmg = Math.max(
      1,
      Math.round(applyArmorDamage(rawDmg * mult, e.armor, armorPen + extraPen))
    );

    // v4.2 Boss 护体罡气盾：优先吸收伤害，雷系/破甲可造成 2.2x 破盾！
    if ((e.aegisShield ?? 0) > 0) {
      const shieldBreakMult = atkElem === 'thunder' || armorPen >= 0.3 ? 2.2 : 1.0;
      const shieldHit = Math.round(finalDmg * shieldBreakMult);
      if (shieldHit >= (e.aegisShield ?? 0)) {
        const overflow = Math.round((shieldHit - (e.aegisShield ?? 0)) / shieldBreakMult);
        e.aegisShield = 0;
        finalDmg = overflow;
        this.visualEvents.push({
          kind: 'float_text',
          x: e.x,
          y: e.y - 0.04,
          text: '罡气破盾!',
          color: '#7C3AED'
        });
      } else {
        e.aegisShield = (e.aegisShield ?? 0) - shieldHit;
        e.hitFlashTimer = 0.06;
        return true;
      }
    }

    // 【斩 / 戮 / 帝】庚金斩魄：断头斩仙诀可抬升斩杀线至 38%，对残血 Boss 造成高额处决暴击！
    const hasExecRelic = this.activeRelics.includes('relic_execute_edge');
    const execRatio = hasExecRelic ? 0.38 : 0.32;
    if (
      sourceCell?.tile &&
      (sourceCell.tile.charKey === 'zhan' ||
        sourceCell.tile.charKey === 'fusion_lu' ||
        (hasExecRelic && sourceCell.tile.charKey === 'di')) &&
      e.hp / e.maxHp <= execRatio
    ) {
      if (e.trait !== 'boss') {
        finalDmg = Math.max(finalDmg, Math.ceil(e.hp));
      } else {
        finalDmg = Math.round(finalDmg * (hasExecRelic ? 2.6 : 2.2));
      }
    } else if (hasExecRelic && e.trait === 'boss' && sourceCell?.tile) {
      finalDmg = Math.round(finalDmg * 1.35);
    }

    e.hp -= finalDmg;
    e.hitFlashTimer = 0.07;

    // 飘字防糊屏优化：同一目标 0.2s 内节流高频跳字，并使用万/亿单位简写！
    const canPopText = (e.floatTextCd ?? 0) <= 0;
    const cdNext = e.trait === 'boss' ? 0.34 : 0.24;
    const dmgStr = formatCompactNum(finalDmg);
    if (counterRes.relation === 'counter' && isCrit && canPopText) {
      e.floatTextCd = cdNext;
      this.visualEvents.push({
        kind: 'float_text',
        x: e.x,
        y: e.y,
        text: `克暴!${dmgStr}`,
        color: '#C83E37'
      });
    } else if (counterRes.relation === 'counter' && canPopText) {
      e.floatTextCd = cdNext;
      this.visualEvents.push({
        kind: 'float_text',
        x: e.x,
        y: e.y,
        text: `克!${dmgStr}`,
        color: '#D97706'
      });
    } else if (isCrit && canPopText) {
      e.floatTextCd = cdNext;
      this.visualEvents.push({
        kind: 'float_text',
        x: e.x,
        y: e.y,
        text: `暴${dmgStr}`,
        color: '#C83E37'
      });
    }

    if (e.hp <= 0 && sourceCell) {
      const buffs = this.board.getCellBuffs(
        sourceCell.row,
        sourceCell.col,
        this.activeRelics.includes('relic_zhen_master')
      );
      if (buffs.dropSpiritBonus > 0) {
        this.spiritStones += Math.max(1, Math.round(e.bounty * buffs.dropSpiritBonus));
      }
    }

    return true;
  }

  private updateEnemies(dt: number): void {
    const blockedByWall = this.wallBarrierTimer > 0 && !this.isWaveEnraged;
    const enrageSpeedMult = this.isWaveEnraged
      ? 1.55 + Math.min(2.5, (this.waveElapsedSec - 45) * 0.12)
      : 1.0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.freezeTimer > 0) e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if ((e.ccImmuneTimer ?? 0) > 0) e.ccImmuneTimer = Math.max(0, (e.ccImmuneTimer ?? 0) - dt);
      if ((e.floatTextCd ?? 0) > 0) e.floatTextCd = Math.max(0, (e.floatTextCd ?? 0) - dt);

      if (e.regenPerSec > 0 && e.hp > 0 && e.hp < e.maxHp && e.freezeTimer <= 0) {
        const suppress = e.slowTimer > 0 || e.burnTimer > 0 ? 0.25 : 1.0;
        e.hp = Math.min(e.maxHp, e.hp + e.regenPerSec * suppress * dt);
      }

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        e.hp -= e.burnDps * this.elementResonance.burnDmgMult * dt;
      }

      // v4.2 51+ 关 Boss 护体罡气盾周期生成 + 301+ 关 2 秒天魔蓄力读条（红队保证不打断也不即死）
      if (e.trait === 'boss' && e.hp > 0 && e.freezeTimer <= 0) {
        if ((e.aegisMaxShield ?? 0) > 0 && (e.aegisShield ?? 0) <= 0) {
          e.aegisCooldown = (e.aegisCooldown ?? 18) - dt;
          if (e.aegisCooldown <= 0) {
            e.aegisCooldown = 18;
            e.aegisShield = e.aegisMaxShield;
            this.visualEvents.push({
              kind: 'float_text',
              x: e.x,
              y: e.y - 0.04,
              text: '护体罡气盾!',
              color: '#7C3AED'
            });
          }
        }
        if (this.wave >= 301) {
          if ((e.chargeTimer ?? 0) > 0) {
            e.chargeTimer = Math.max(0, (e.chargeTimer ?? 0) - dt);
            if (e.chargeTimer <= 0) {
              // 蓄力完成：对丹炉造成温和 22% 伤害（绝不即死），鼓励看红条用冰/时空打断
              const blastDmg = Math.max(15, Math.round(this.furnace.maxHp * 0.22));
              this.furnace.takeDamage(blastDmg);
              this.visualEvents.push({
                kind: 'furnace_nova',
                x: 0.5,
                y: 0.9,
                text: `天魔绝技命中 -${formatCompactNum(blastDmg)}`,
                color: '#C83E37'
              });
            }
          } else {
            e.chargeCooldown = (e.chargeCooldown ?? 16) - dt;
            if (e.chargeCooldown <= 0) {
              e.chargeCooldown = 16;
              e.chargeTimer = e.chargeDuration ?? 2.0;
              this.visualEvents.push({
                kind: 'float_text',
                x: e.x,
                y: e.y - 0.05,
                text: '⚠️蓄力中·速用冰/时打断!',
                color: '#C83E37'
              });
            }
          }
        }
      }

      if (e.hp <= 0) {
        this.onEnemyKilled(e);
        this.enemies.splice(i, 1);
        continue;
      }

      // v5.0 检测【天罡困妖拒马桩】物理阻挡与荆棘反伤
      let blockedByBarricade = false;
      if (!this.isWaveEnraged && e.freezeTimer <= 0) {
        for (const bar of this.props) {
          if (bar.kind === 'barricade' && bar.hp > 0 && Math.hypot(e.x - bar.x, e.y - bar.y) <= 0.1) {
            blockedByBarricade = true;
            bar.hp -= (e.trait === 'boss' ? 48 : 16) * dt;
            bar.hitFlash = 0.08;
            const hasShieldTile = this.board.cells.some(
              (c) => c.tile && (c.tile.charKey === 'dun' || c.tile.charKey === 'fusion_lian')
            );
            if (hasShieldTile) {
              e.hp -= (18 + this.wave * 4) * dt;
            }
            if (bar.hp <= 0) {
              this.sound.playCombatSfx('melee_clash');
              this.visualEvents.push({
                kind: 'float_text',
                x: bar.x,
                y: bar.y - 0.03,
                text: '拒马桩碎裂!',
                color: '#B45309'
              });
            }
            break;
          }
        }
        this.props = this.props.filter((pr) => pr.kind !== 'barricade' || pr.hp > 0);
      }

      // 朝当前锁定的动态丹炉阵位收拢冲锋（支持左崖/右桥/双生炉/云辇巡游/侧翼山谷包抄！）
      const targetCoreX =
        this.activeCoreXs[Math.min(this.activeCoreXs.length - 1, e.targetCoreIdx ?? 0)] ?? 0.5;
      if (!blockedByBarricade && e.freezeTimer <= 0) {
        const dx = targetCoreX - e.x;
        const steerSpeed = e.isSideFlanker ? e.speed * 1.15 : Math.min(0.18, Math.abs(dx) * 0.85 + 0.02);
        if (Math.abs(dx) > 0.01) {
          const stepX = Math.sign(dx) * Math.min(Math.abs(dx), steerSpeed * dt * enrageSpeedMult);
          e.x += stepX;
          e.vxDir = stepX;
        }
      }

      const reachedFurnace = blockedByBarricade
        ? false
        : this.pathStrategy.advanceEnemy(e, dt * enrageSpeedMult, blockedByWall);

      // v5.0 炉前【本命护法灵将】（对标赵云贴身护阿斗）：妖兽逼近丹炉警戒圈时自动拔剑横扫震退！
      if (!reachedFurnace && e.y >= 0.81 && this.guardianSlashCd <= 0) {
        const guardCell = this.getBestGuardianCell();
        if (guardCell?.tile) {
          const nearAnyCore = this.activeCoreXs.some((cx) => Math.hypot(e.x - cx, e.y - 0.92) <= 0.22);
          if (nearAnyCore) {
            this.guardianSlashCd = 3.6;
            this.guardianSlashAnim = 0.35;
            this.sound.playCombatSfx('melee_clash');
            const gStats = this.getTileLiveStats(guardCell);
            const sweepDmg = (gStats?.finalAtk ?? 45) * 2.2;
            const guardCfg = ALL_CHARS_MAP[guardCell.tile.charKey];
            for (const other of this.enemies) {
              if (this.activeCoreXs.some((cx) => Math.hypot(other.x - cx, other.y - 0.92) <= 0.26)) {
                this.damageEnemy(other, sweepDmg, guardCfg?.element ?? 'metal', true, 0.35, true);
                if (other.trait !== 'boss' && !this.isWaveEnraged) {
                  other.knockbackVel = Math.max(other.knockbackVel, 0.28);
                }
              }
            }
            this.visualEvents.push({
              kind: 'explosion',
              x: targetCoreX,
              y: 0.88,
              radius: 0.22,
              color: '#D97706'
            });
            this.visualEvents.push({
              kind: 'float_text',
              x: targetCoreX,
              y: 0.82,
              text: `⚔护法【${guardCfg?.hanzi ?? '剑'}】横扫救主！`,
              color: '#D97706'
            });
          }
        }
      }

      if (reachedFurnace) {
        this.waveTookFurnaceHit = true;
        this.sound.playCombatSfx('furnace_hit');
        const frontShieldTiles = this.board.cells.filter(
          (c) =>
            c.isFrontRow &&
            c.tile &&
            (c.tile.charKey === 'dun' || c.tile.charKey === 'fusion_lian')
        );
        if (frontShieldTiles.length > 0 && e.trait !== 'boss' && !this.isWaveEnraged) {
          e.hp -= 35 * frontShieldTiles.length;
        }

        // 修复高层固定撞击伤害过低导致不破盾不掉血的Bug：按丹炉最大血量百分比 + 狂暴翻倍结算！
        const maxHpRatio =
          e.bossRank === 'final100'
            ? 0.72
            : e.bossRank === 'major50'
              ? 0.56
              : e.trait === 'boss'
                ? 0.42
                : 0.14;
        const diffAtk = this.isTalentsFrozen()
          ? 1.0
          : this.save.getActiveDifficultyConfig().enemyAtkMult;
        const furnaceDmg = Math.max(
          12,
          Math.round(
            this.furnace.maxHp * maxHpRatio * diffAtk * (this.isWaveEnraged ? 1.85 : 1.0)
          )
        );
        const status = this.furnace.takeDamage(furnaceDmg);
        this.enemies.splice(i, 1);

        if (status === 'golden_body') {
          this.sound.playUltimateChord();
          for (const rem of this.enemies) {
            rem.knockbackVel = 0.45;
            rem.freezeTimer = 1.5;
          }
          this.visualEvents.push({
            kind: 'furnace_nova',
            x: 0.5,
            y: 0.92,
            text: '护炉金身显圣 · 回血30%',
            color: '#C83E37'
          });
        } else if (status === 'dead') {
          if (!this.reviveUsed) {
            // 触发【传书道友助阵 · 逆天复活】询问弹窗！
            this.pendingRevivePrompt = true;
            return;
          }
          this.finishRun(false, '妖潮破阵，护宗丹炉受损');
          return;
        }
      }
    }
  }

  private onEnemyKilled(e: EnemyUnit): void {
    this.sound.playCombatSfx('mob_kill');
    const julingBountyMult = this.isTalentsFrozen()
      ? 1.0
      : 1 + this.save.data.talents.juling * 0.015;
    this.spiritStones += Math.max(1, Math.round(e.bounty * julingBountyMult));
    this.furnace.addQi((e.trait === 'boss' ? 40 : 2.2) * this.getQiGainMult());

    // 万毒蚀骨经：中毒妖魔阵亡向周围传染蚀骨毒雾！
    if (e.burnTimer > 0 && this.activeRelics.includes('relic_poison_plague')) {
      for (const nb of this.enemies) {
        if (nb.id !== e.id && Math.hypot(nb.x - e.x, nb.y - e.y) <= 0.18) {
          nb.burnTimer = Math.max(nb.burnTimer, 3.5);
          nb.burnDps = Math.max(nb.burnDps, e.burnDps * 1.15);
        }
      }
    }

    // 若场上存在秘传字【魂】，每次杀敌汲魂叠加本局伤害（上限 120 层 = +180% 伤害）
    if (
      this.soulHarvestStacks < 120 &&
      this.board.cells.some((c) => c.tile?.charKey === 'hun' || c.tile?.charKey === 'fusion_lu')
    ) {
      this.soulHarvestStacks += 1;
    }

    if (e.trait === 'boss') {
      const addBrushes = e.bossRank === 'major50' || e.bossRank === 'final100' ? 2 : 1;
      if (this.brushCount < 10) {
        this.brushCount = Math.min(10, this.brushCount + addBrushes);
      } else {
        this.spiritStones += 120 * addBrushes;
      }
      if (e.bossRank === 'major50' || e.bossRank === 'final100') {
        const cell = this.board.spawnTileAtEmpty('wildcard_dao', 4, 0);
        if (!cell) this.spiritStones += 120;
        this.visualEvents.push({
          kind: 'furnace_nova',
          x: 0.5,
          y: 0.45,
          text: `斩灭大天劫Boss · 赐【道】字 + 灵笔×2！`,
          color: '#C83E37'
        });
      }
    }

    if (e.trait === 'splitter') {
      for (const offset of [-0.045, 0.045]) {
        this.enemies.push({
          id: `e_${entitySeq++}`,
          faction: 'enemy',
          name: '子妖',
          hanzi: '小',
          element: e.element,
          trait: 'mini_split',
          bossRank: 'none',
          mobSpriteKey: 'mob_gu_slime',
          lane: e.lane,
          x: Math.max(0.08, Math.min(0.92, e.x + offset)),
          y: Math.max(0.04, e.y - 0.03),
          hp: Math.max(8, Math.round(e.maxHp * 0.34)),
          maxHp: Math.max(8, Math.round(e.maxHp * 0.34)),
          speed: e.speed * 1.18,
          armor: 0,
          dodgeRate: 0.05,
          regenPerSec: 0,
          bounty: 2,
          radius: 12,
          slowTimer: 0,
          slowRatio: 0,
          freezeTimer: 0,
          burnTimer: 0,
          burnDps: 0,
          hitFlashTimer: 0,
          knockbackVel: 0
        });
      }
    }
  }

  private castIdiomUltimate(idiom: IdiomConfig): void {
    this.sound.playUltimateChord();
    if (this.activeRelics.includes('relic_idiom_amp') && this.idiomAmpStacks < 25) {
      this.idiomAmpStacks += 1;
    }

    let totalBoardAtk = 30;
    for (const c of this.board.cells) {
      const st = this.getTileLiveStats(c);
      if (st) totalBoardAtk += st.finalAtk;
    }

    const yanchuBonus = this.isTalentsFrozen() ? 0 : this.save.data.talents.yanchu * 0.08;
    const baseUltDmg =
      (totalBoardAtk * (idiom.atkScalePercent / 100) + idiom.flatBaseDmg * this.wave) *
      (1 + yanchuBonus);

    if (idiom.id === 'tong_qiang_tie_bi') {
      this.furnace.healByMaxRatio(0.2);
      this.wallBarrierTimer = 6.0;
    } else if (idiom.id === 'dian_shi_cheng_jin') {
      this.spiritStones += 220 + this.wave * 18;
      this.upgradeLowestTiles(2);
    }

    for (const e of this.enemies) {
      if (idiom.id === 'bing_huo_liang_chong') {
        this.applyFreezeWithImmunity(e, 1.8);
      }
      const bossMod = e.trait === 'boss' ? BALANCE_CONSTANTS.IDIOM_BOSS_DMG_MULT : 1.0;
      this.damageEnemy(e, baseUltDmg * bossMod, idiom.element, true, 0.35, true);
    }

    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.45,
      idiomName: idiom.name,
      color: idiom.accentColor
    });

    this.save.addBountyProgress('idiom_trigger', 1);
    this.telemetry.track('idiom_trigger', { idiom: idiom.id, wave: this.wave });
  }

  private onWaveCleared(): void {
    const clearedWave = this.wave;
    this.sound.playCombatSfx('victory');

    // v5.0 对标《赵云与阿斗》满血护阿斗奖励：每 10 关镇关战若丹炉未损分毫，额外爆【无伤护道金箱】！
    if (clearedWave % 10 === 0 && !this.waveTookFurnaceHit) {
      this.shovelCount += 1;
      const bonusStones = 85 + Math.min(260, clearedWave * 3);
      this.spiritStones += bonusStones;
      this.visualEvents.push({
        kind: 'furnace_nova',
        x: this.activeCoreXs[0] ?? 0.5,
        y: 0.76,
        text: `🏆无伤护炉金箱！赐灵铲×1 + ${bonusStones}灵石`,
        color: '#D97706'
      });
    }

    // 周天护山阵道基：每过一关按最大血量百分比回复丹炉生命（完美适配 1500 关高血量！）
    const zhoutianLv = this.isTalentsFrozen() ? 0 : this.save.data.talents.zhoutian;
    if (zhoutianLv > 0) {
      this.furnace.healByMaxRatio(Math.min(0.45, zhoutianLv * 0.02));
    }

    if ([5, 10, 15, 20, 25].includes(clearedWave)) {
      this.board.unlockNextCells(2);
    }

    // v4.2 乾坤灵铲掉落（前 10 关控量每 2 波掉 1 把，10 关后每 3 波掉 1 把，防过早挖满）
    const hasLocked = this.board.cells.some((c) => !c.unlocked);
    if (hasLocked && ((clearedWave <= 10 && clearedWave % 2 === 0) || (clearedWave > 10 && clearedWave % 3 === 0))) {
      this.shovelCount += 1;
      this.visualEvents.push({
        kind: 'float_text',
        x: 0.5,
        y: 0.86,
        text: '获得【乾坤灵铲×1】可点锁格挖宝！',
        color: '#D97706'
      });
    }

    if (clearedWave % 5 === 0) {
      if (this.brushCount < 10) {
        this.brushCount += 1;
      } else {
        this.spiritStones += 120 + clearedWave * 8;
      }
      const available = RELIC_POOL.filter(
        (r) => r.instantEffect || r.stackable || !this.activeRelics.includes(r.id)
      );
      this.pendingRelicChoices = this.rng.shuffle(available).slice(0, 3);
    } else if (clearedWave >= 8 && clearedWave % 10 === 8) {
      // v4.2 云游散仙奇遇（与 5 关仙缘错开，风险-收益 3 选 1）
      this.pendingEncounterChoices = [
        {
          id: 'enc_blood_upgrade',
          title: '以血祭剑',
          tag: '高风险高回报',
          desc: '献祭丹炉 15% 当前血量，令场上 2 枚低阶字块直接突破 +1 阶！'
        },
        {
          id: 'enc_shovel_to_brush',
          title: '以铲换笔',
          tag: '定向改命',
          desc: '消耗 1 把乾坤灵铲（无铲则获60灵石），换取【朱砂灵笔×1】+ 80 灵石'
        },
        {
          id: 'enc_meditate',
          title: '稳健打坐',
          tag: '稳中求进',
          desc: '无损获赠【乾坤灵铲×1】，并为护宗丹炉回复 20% 最大生命'
        }
      ];
    }

    this.setupWave(clearedWave + 1);
  }

  enterEndlessAfterVictory(): void {
    this.runEnded = false;
    this.endlessMode = true;
    this.setupWave(this.wave + 1);
  }

  private checkBoardDeadlock(): void {
    if (this.deadlockReportedInWave) return;
    if (this.board.getUnlockedEmptyCells().length > 0) return;

    let anyMerge = false;
    for (let i = 0; i < this.board.cells.length; i++) {
      const a = this.board.cells[i];
      if (!a.tile) continue;
      for (let j = i + 1; j < this.board.cells.length; j++) {
        const b = this.board.cells[j];
        if (!b.tile) continue;
        if (this.mergeRule.previewMerge(a.tile, b.tile).canMerge) {
          anyMerge = true;
          break;
        }
      }
      if (anyMerge) break;
    }

    if (!anyMerge) {
      this.deadlockReportedInWave = true;
      this.telemetry.track('board_deadlock', { wave: this.wave });
    }
  }

  private finishRun(victory: boolean, reason: string): void {
    this.runEnded = true;
    this.victory = victory;
    this.endSummaryText = reason;
    this.sound.setBgmMode('home');
    this.earnedCultivation = this.save.recordRunEnd(this.wave, this.mode);

    const almost = getAlmostLitIdioms(this.board.cells);
    if (almost.length > 0) {
      this.almostIdiomHint = `差一枚【${almost[0].missingHanzi}】即可觉醒神通「${almost[0].idiom.name}」！`;
    } else {
      this.almostIdiomHint = '';
    }

    this.save.clearBattleSnapshot();
    this.telemetry.track('run_end', {
      mode: this.mode,
      wave: this.wave,
      victory,
      durationSec: Math.round((Date.now() - this.runStartTime) / 1000),
      spiritLeft: this.spiritStones
    });
  }

  exportSnapshot(): BattleSnapshot {
    return {
      version: 2,
      timestamp: Date.now(),
      mode: this.mode,
      rngState: this.rng.getState(),
      wave: this.wave,
      endlessUnlockedInRun: this.endlessMode,
      spiritStones: this.spiritStones,
      drawCount: this.drawCount,
      meltProgress: this.meltProgress,
      brushCount: this.brushCount,
      furnaceHp: this.furnace.hp,
      furnaceMaxHp: this.furnace.maxHp,
      furnaceShield: this.furnace.shield,
      furnaceQi: this.furnace.qi,
      goldenBodyUsed: !this.furnace.goldenBodyAvailable,
      reviveUsed: this.reviveUsed,
      temperLevel: this.temperLevel,
      activeRelics: [...this.activeRelics],
      relicStacks: { ...this.relicStacks },
      soulHarvestStacks: this.soulHarvestStacks,
      idiomAmpStacks: this.idiomAmpStacks,
      extraAegisCharges: this.furnace.extraAegisCharges,
      supplyUsedInRun: this.supplyUsedInRun,
      shovelCount: this.shovelCount,
      thunderUsedInRun: this.thunderUsedInRun,
      ascendUsedInRun: this.ascendUsedInRun,
      spellCooldowns: { ...this.spellCooldowns },
      cells: this.board.cells.map((c) => ({
        row: c.row,
        col: c.col,
        unlocked: c.unlocked,
        tile: c.tile ? { ...c.tile } : null,
        veinBuff: c.veinBuff
      }))
    };
  }

  restoreSnapshot(snap: BattleSnapshot): void {
    this.mode = snap.mode;
    this.rng.setState(snap.rngState);
    this.endlessMode = snap.endlessUnlockedInRun;
    this.spiritStones = snap.spiritStones;
    this.drawCount = snap.drawCount;
    this.meltProgress = snap.meltProgress;
    this.brushCount = snap.brushCount;
    this.furnace.maxHp = snap.furnaceMaxHp;
    this.furnace.hp = snap.furnaceHp;
    this.furnace.shield = snap.furnaceShield;
    this.furnace.qi = snap.furnaceQi;
    this.furnace.goldenBodyAvailable = !snap.goldenBodyUsed;
    this.furnace.extraAegisCharges = snap.extraAegisCharges ?? 0;
    this.reviveUsed = Boolean(snap.reviveUsed);
    this.temperLevel = snap.temperLevel ?? 0;
    this.activeRelics = [...snap.activeRelics];
    this.relicStacks = snap.relicStacks ? { ...snap.relicStacks } : {};
    this.soulHarvestStacks = snap.soulHarvestStacks ?? 0;
    this.idiomAmpStacks = snap.idiomAmpStacks ?? 0;
    this.supplyUsedInRun = Boolean(snap.supplyUsedInRun);
    this.shovelCount = snap.shovelCount ?? 1;
    this.thunderUsedInRun = snap.thunderUsedInRun ?? 0;
    this.ascendUsedInRun = snap.ascendUsedInRun ?? 0;
    this.spellCooldowns = {
      spell_thunder: snap.spellCooldowns?.spell_thunder ?? 0,
      spell_frost: snap.spellCooldowns?.spell_frost ?? 0,
      spell_aegis: snap.spellCooldowns?.spell_aegis ?? 0,
      spell_domain: snap.spellCooldowns?.spell_domain ?? 0
    };

    this.board.reset();
    for (const savedCell of snap.cells) {
      const cell = this.board.getCell(savedCell.row, savedCell.col);
      if (cell) {
        cell.unlocked = savedCell.unlocked;
        cell.tile = savedCell.tile ? { ...savedCell.tile } : null;
        cell.veinBuff = savedCell.veinBuff;
      }
    }
    this.runEnded = false;
    this.pendingRevivePrompt = false;
    this.runStartTime = Date.now();
    this.refreshIdioms();
    this.setupWave(snap.wave);
  }
}
