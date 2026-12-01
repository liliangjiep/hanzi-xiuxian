import { SoundEngine } from '../audio/SoundEngine';
import { BALANCE_CONSTANTS } from '../config/featureFlags';
import { ALL_CHARS_MAP, BASIC_CHARS } from '../data/chars';
import { getRealmStage } from '../data/talents';
import { VisualEvent } from './BattleSession';
import { FurnaceSystem } from './FurnaceSystem';
import { createTileUid, GridBoard } from './GridBoard';
import { buildSmartBrushChoices, HanziMergeRule } from './MergeSystem';
import { SeededRng } from './rng';
import { SaveSystem } from './SaveSystem';
import { BoardCell, BossSpriteKey, FactionId, TileInstance } from './types';

export type FieldFighterArchetype = 'guard' | 'sword' | 'mage' | 'qilin' | 'boss_beast';

export interface DuelFighter {
  id: string;
  faction: FactionId;
  archetype: FieldFighterArchetype;
  bossSprite?: BossSpriteKey;
  title: string;
  isMelee: boolean;
  lane: number; // 0, 1, 2 三条战线
  x: number;
  y: number; // 0.08 (敌方丹炉前) .. 0.92 (我方丹炉前)
  hp: number;
  maxHp: number;
  atk: number;
  atkInterval: number;
  atkCd: number;
  range: number; // 近战约 0.11，远程约 0.46
  speed: number;
  armor: number;
  tintColor: string;
  tier: number;
  stunTimer: number;
  hitFlash: number;
}

export interface DuelShot {
  x: number;
  y: number;
  tx: number;
  ty: number;
  progress: number;
  color: string;
}

const RIVAL_NAMES = [
  '青云门·凌虚剑客',
  '百草谷·丹尘子',
  '天雷阁·紫电真人',
  '北冥宫·寒月仙子',
  '离火殿·赤阳尊者',
  '蜀山派·御风长老',
  '昆仑墟·玉虚首座',
  '瑶池宗·玄女真君'
];

let duelSeq = 1;

/**
 * 模式二：【1v1 宗门斗法 · 人机近远程对推引擎】
 * 对标并超越《赵云与阿斗》对战爽感：
 * - 我方下方 5×5 棋盘抽字合成（盾/剑/炼/御 召唤近战立体战偶顶前排卡位；火/雷/冰/诛/焚/劫 召唤远程剑仙/法修越阵轰炸）；
 * - 上方敌方宗门 AI 拥有 2×5 灵阵真实抽卡合成派兵；
 * - 每 10 阶首座召唤镇派小 Boss 妖兽，第 50 阶焚天魔宗宗主，第 100 阶九幽太古帝君！
 * - 统一产出【修为】，支持分享道友助阵复活与 V2 激励视频预留。
 */
export class PvpDuelSession {
  public stage = 1;
  public rivalName = '青云门·凌虚剑客';
  public rivalRealmBadge = '炼气';
  public isBossStage = false;
  public bossRankTag = '';

  public rng = new SeededRng(Date.now());
  public playerBoard = new GridBoard();
  public mergeRule = new HanziMergeRule();
  public playerFurnace = new FurnaceSystem();
  public enemyFurnace = new FurnaceSystem();

  // 敌方 10 格精简宗门阵盘
  public enemyTiles: Array<TileInstance | null> = Array(10).fill(null);
  private aiSpirit = 100;
  private aiActionTimer = 1.6;
  private bossSummonTimer = 12;
  private bossSummoned = false;

  public spiritStones = 130;
  public drawCount = 0;
  public meltProgress = 0;
  public brushCount = 1;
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
  public summaryText = '';

  constructor(
    private readonly save: SaveSystem,
    private readonly sound: SoundEngine
  ) {}

  startMatch(stageOverride?: number): void {
    this.stage = stageOverride ?? Math.max(1, this.save.data.pvpStage);
    this.rng = new SeededRng((Date.now() ^ (this.stage * 2654435761)) >>> 0);

    const rivalRealmIdx = Math.min(17, Math.floor((this.stage - 1) / 8));
    this.rivalRealmBadge = getRealmStage(rivalRealmIdx).badge;
    this.isBossStage = this.stage % 10 === 0;
    if (this.stage % 100 === 0) {
      this.rivalName = '九幽帝宫·太古妖皇';
      this.bossRankTag = '百阶帝劫大Boss';
    } else if (this.stage % 50 === 0) {
      this.rivalName = '焚天魔宗·赤焰魔尊';
      this.bossRankTag = '五十阶魔主大Boss';
    } else if (this.isBossStage) {
      this.rivalName = `镇阶首座·第${this.stage}阶护法`;
      this.bossRankTag = '十阶镇关首座';
    } else {
      this.rivalName = RIVAL_NAMES[(this.stage - 1) % RIVAL_NAMES.length];
      this.bossRankTag = '';
    }

    const tal = this.save.data.talents;
    const myRealm = getRealmStage(this.save.data.realmIndex);
    const preBuffs = this.save.consumePreRunShopBuffs();

    this.playerBoard.reset();
    this.playerFurnace.reset(120 + tal.hulu * 18 + myRealm.hpBonusFlat);
    if (preBuffs.hasFurnacePill) {
      this.playerFurnace.addShield(Math.round(this.playerFurnace.maxHp * 0.6));
    }

    const enemyHp = Math.round(
      (130 + this.stage * 32 + Math.pow(this.stage, 1.55) * 8) *
        (this.stage % 100 === 0 ? 2.4 : this.stage % 50 === 0 ? 1.9 : this.isBossStage ? 1.45 : 1)
    );
    this.enemyFurnace.reset(enemyHp);
    this.enemyFurnace.goldenBodyAvailable = false; // 敌方无免费金身

    this.spiritStones = 130 + tal.juling * 12;
    this.drawCount = 0;
    this.meltProgress = 0;
    this.brushCount = 1 + Math.floor(tal.danhuo / 10) + preBuffs.extraBrushes;
    this.speedScale = 1;
    this.paused = false;

    this.enemyTiles = Array(10).fill(null);
    this.aiSpirit = 90 + this.stage * 8;
    this.aiActionTimer = 1.2;
    this.bossSummonTimer = this.isBossStage ? 7.0 : 22.0;
    this.bossSummoned = false;

    this.fighters = [];
    this.shots = [];
    this.visualEvents = [];
    this.brushTargetCell = null;
    this.brushChoices = null;
    this.selectingBrushTarget = false;
    this.pendingRevivePrompt = false;
    this.reviveUsed = false;
    this.ended = false;
    this.victory = false;

    // 双方开局各放置 2 枚基础护阵棋子，立刻展开短兵相接！
    this.playerBoard.spawnTileAtEmpty('dun', 1, 2);
    this.playerBoard.spawnTileAtEmpty('jian', 1, 7);
    if (preBuffs.hasDaoSeed) {
      this.playerBoard.spawnTileAtEmpty('wildcard_dao', 3, 0);
    }

    this.spawnAiTile();
    this.spawnAiTile();
  }

  getCurrentDrawCost(): number {
    return Math.min(60, 20 + 2 * this.drawCount);
  }

  summonPlayerTile(): boolean {
    if (this.ended || this.pendingRevivePrompt) return false;
    const cost = this.getCurrentDrawCost();
    if (this.spiritStones < cost) return false;
    const empties = this.playerBoard.getUnlockedEmptyCells();
    if (empties.length === 0) return false;

    this.spiritStones -= cost;
    this.drawCount += 1;
    const zaohua = this.save.data.talents.zaohua * 0.015;
    const tier = this.rng.next() < zaohua ? 2 : 1;
    const picked = this.rng.pick(BASIC_CHARS);
    const cell = this.playerBoard.spawnTileAtEmpty(
      picked.key,
      tier,
      this.rng.nextInt(0, empties.length - 1)
    );
    if (cell) {
      cell.tile!.attackCooldown = 0.6;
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
    const prev = this.mergeRule.previewMerge(from.tile, to.tile);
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
      attackCooldown: 0.4,
      produceTimer: 0,
      mergeAnimTimer: 0.35,
      blessSpeedBonus: 0
    };
    from.tile = null;
    this.sound.playMerge(Boolean(prev.isFusion));
    return true;
  }

  meltCellTile(cell: BoardCell): boolean {
    if (!cell.tile) return false;
    const refund = Math.max(
      14,
      Math.round(this.getCurrentDrawCost() * Math.pow(1.6, cell.tile.tier - 1) * 0.8)
    );
    cell.tile = null;
    this.spiritStones += refund;
    this.meltProgress += 1;
    this.sound.playMelt();
    if (this.meltProgress >= BALANCE_CONSTANTS.MELT_DAO_THRESHOLD) {
      this.meltProgress -= BALANCE_CONSTANTS.MELT_DAO_THRESHOLD;
      if (!this.playerBoard.spawnTileAtEmpty('wildcard_dao', 3, 0)) {
        this.spiritStones += 65;
      }
    }
    return true;
  }

  triggerAutoMerge(): number {
    const pairs = this.playerBoard.autoMergeTier1();
    if (pairs > 0) this.sound.playMerge(false);
    return pairs;
  }

  openBrushOnCell(cell: BoardCell): boolean {
    if (this.brushCount <= 0 || !cell.tile || cell.tile.charKey === 'wildcard_dao') return false;
    this.brushTargetCell = cell;
    this.brushChoices = buildSmartBrushChoices(cell.tile, this.playerBoard.cells, this.rng);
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
    this.sound.playMerge(false);
    return true;
  }

  /** 施放【紫霄神雷符】：轰炸全场敌方战偶并直伤敌方丹炉！ */
  castThunderTalisman(): boolean {
    if (this.ended || !this.save.consumeThunderTalisman()) return false;
    this.sound.playUltimateChord();
    const dmg = 140 + this.stage * 45 + this.save.data.realmIndex * 80;
    for (const f of this.fighters) {
      if (f.faction === 'enemy') {
        f.hp -= dmg;
        f.stunTimer = 3.0;
        f.hitFlash = 0.15;
      }
    }
    this.enemyFurnace.takeDamage(Math.round(dmg * 0.45));
    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.35,
      idiomName: '紫霄神雷破阵',
      color: '#7C3AED'
    });
    return true;
  }

  executeRevive(): void {
    if (!this.pendingRevivePrompt || this.reviveUsed) return;
    this.pendingRevivePrompt = false;
    this.reviveUsed = true;
    this.playerFurnace.hp = Math.max(1, Math.round(this.playerFurnace.maxHp * 0.65));
    this.playerFurnace.invulnTimer = 3.0;
    this.sound.playUltimateChord();

    // 清扫冲过中线的敌军并赠送万能道字反攻
    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i];
      if (f.faction === 'enemy' && f.y > 0.45) {
        if (f.archetype === 'boss_beast') {
          f.y = 0.25;
          f.stunTimer = 2.5;
        } else {
          this.fighters.splice(i, 1);
        }
      }
    }
    if (!this.playerBoard.spawnTileAtEmpty('wildcard_dao', 3, 0)) {
      this.spiritStones += 90;
    }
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

    // 基础自然回灵石 + AI 回灵石（按阶位平滑成长，不作弊救 AI）
    this.spiritStones += dt * 4.5;
    this.aiSpirit += dt * (4.2 + Math.min(10, this.stage * 0.28));

    // 1. 敌方宗门 AI 真实抽字与合成
    this.aiActionTimer -= dt;
    if (this.aiActionTimer <= 0) {
      this.aiActionTimer = Math.max(0.85, 1.75 - this.stage * 0.015);
      this.stepAiBoard();
    }

    // 2. 首座/大Boss阶位定时召唤镇派巨兽助阵
    if (!this.bossSummoned) {
      this.bossSummonTimer -= dt;
      if (this.bossSummonTimer <= 0) {
        this.bossSummoned = true;
        this.summonEnemyBossBeast();
      }
    }

    // 3. 双方棋盘单位驱动：召唤近战/远程立体战偶进场对推！
    this.updateSpawnerBoard(dt);

    // 4. 演武场近战肉搏卡位 & 远程飞剑射击步进
    this.updateFieldFighters(dt);
    this.updateShots(dt);

    // 5. 判定胜负
    if (this.enemyFurnace.hp <= 0) {
      this.finishMatch(true);
    } else if (this.playerFurnace.hp <= 0 && !this.pendingRevivePrompt) {
      this.finishMatch(false);
    }
  }

  private stepAiBoard(): void {
    // 优先尝试合成已有同字同级牌
    for (let i = 0; i < this.enemyTiles.length; i++) {
      const a = this.enemyTiles[i];
      if (!a) continue;
      for (let j = i + 1; j < this.enemyTiles.length; j++) {
        const b = this.enemyTiles[j];
        if (!b) continue;
        const prev = this.mergeRule.previewMerge(a, b);
        if (prev.canMerge && prev.resultCharKey && prev.resultTier) {
          this.enemyTiles[i] = {
            uid: createTileUid(),
            charKey: prev.resultCharKey,
            tier: prev.resultTier,
            attackCooldown: 1.0,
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
    const highChance = Math.min(0.45, this.stage * 0.012);
    const tier = this.rng.next() < highChance ? 2 : 1;
    const picked = this.rng.pick(BASIC_CHARS);
    this.enemyTiles[slot] = {
      uid: createTileUid(),
      charKey: picked.key,
      tier,
      attackCooldown: 1.2,
      produceTimer: 0,
      mergeAnimTimer: 0.25,
      blessSpeedBonus: 0
    };
    return true;
  }

  private summonEnemyBossBeast(): void {
    const sprites: BossSpriteKey[] = [
      'boss_bear',
      'boss_fox',
      'boss_tortoise',
      'boss_tiger'
    ];
    const sprite: BossSpriteKey =
      this.stage % 100 === 0
        ? 'boss_emperor100'
        : this.stage % 50 === 0
          ? 'boss_demon50'
          : sprites[Math.floor(this.stage / 10) % sprites.length];

    const hp = Math.round(
      (220 + this.stage * 55 + Math.pow(this.stage, 1.6) * 10) *
        (this.stage % 50 === 0 ? 1.6 : 1)
    );
    this.fighters.push({
      id: `df_${duelSeq++}`,
      faction: 'enemy',
      archetype: 'boss_beast',
      bossSprite: sprite,
      title: this.isBossStage ? this.bossRankTag : '护宗灵兽',
      isMelee: true,
      lane: 1,
      x: 0.5,
      y: 0.14,
      hp,
      maxHp: hp,
      atk: Math.round(28 + this.stage * 4.5),
      atkInterval: 1.15,
      atkCd: 0.5,
      range: 0.13,
      speed: 0.065,
      armor: 30,
      tintColor: '#C83E37',
      tier: 5,
      stunTimer: 0,
      hitFlash: 0
    });
    this.sound.playUltimateChord();
  }

  private updateSpawnerBoard(dt: number): void {
    const tal = this.save.data.talents;
    const realm = getRealmStage(this.save.data.realmIndex);
    const playerMult = 1 + realm.atkBonusRatio + tal.jianxin * 0.05;

    // 玩家棋盘：聚字产灵石，战斗字按冷却派出立体近战/远程战偶！
    for (const cell of this.playerBoard.cells) {
      const t = cell.tile;
      if (!t) continue;
      if (t.mergeAnimTimer > 0) t.mergeAnimTimer = Math.max(0, t.mergeAnimTimer - dt);

      if (t.charKey === 'ju' || t.charKey === 'fusion_xian') {
        t.produceTimer += dt;
        if (t.produceTimer >= 3.0) {
          t.produceTimer -= 3.0;
          const gain = (t.charKey === 'fusion_xian' ? 14 : 6) * t.tier;
          this.spiritStones += gain;
        }
        continue;
      }
      if (t.charKey === 'zhen') continue;

      const buffs = this.playerBoard.getCellBuffs(cell.row, cell.col, false);
      const spawnEvery = Math.max(2.2, 4.6 - t.tier * 0.25) / (1 + buffs.atkSpeedBonus * 0.5);
      t.attackCooldown -= dt;
      if (t.attackCooldown <= 0) {
        t.attackCooldown = spawnEvery;
        const lane = Math.min(2, Math.floor((cell.col / 5) * 3));
        this.spawnFighterFromTile('player', t, lane, playerMult * (1 + buffs.dmgBonus));
      }
    }

    // 敌方棋盘派兵
    const enemyMult = 0.88 + this.stage * 0.14 + Math.pow(this.stage, 1.25) * 0.04;
    this.enemyTiles.forEach((t, idx) => {
      if (!t) return;
      if (t.charKey === 'zhen' || t.charKey === 'ju') {
        this.aiSpirit += dt * 1.8 * t.tier;
        return;
      }
      t.attackCooldown -= dt;
      const spawnEvery = Math.max(2.6, 5.0 - t.tier * 0.22);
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
    // 限制场上同阵营最大战偶数防卡顿
    const count = this.fighters.filter((f) => f.faction === faction).length;
    if (count >= 18) return;

    const cfg = ALL_CHARS_MAP[tile.charKey];
    if (!cfg) return;

    // 区分近战前排 vs 远程后排输出！
    const isTankMelee = tile.charKey === 'dun' || tile.charKey === 'fusion_lian';
    const isAssassMelee = tile.charKey === 'feng' || tile.charKey === 'jian';
    const isQilin = cfg.kind === 'fusion' && tile.tier >= 3 && (isTankMelee || tile.charKey === 'fusion_yu');
    const isSwordRanged = tile.charKey === 'fusion_yu' || tile.charKey === 'fusion_zhu' || tile.charKey === 'wildcard_dao';

    let archetype: FieldFighterArchetype = 'mage';
    let isMelee = false;
    if (isQilin) {
      archetype = 'qilin';
      isMelee = true;
    } else if (isTankMelee || isAssassMelee) {
      archetype = 'guard';
      isMelee = true;
    } else if (isSwordRanged) {
      archetype = 'sword';
      isMelee = false;
    } else {
      archetype = 'mage';
      isMelee = false;
    }

    const tierScale = Math.pow(1.95, tile.tier - 1) * (cfg.kind === 'fusion' ? 1.85 : 1.0);
    const baseHp = isTankMelee ? 135 : isMelee ? 88 : 54;
    const baseAtk = isTankMelee ? 12 : isMelee ? 19 : 24;

    const hp = Math.round(baseHp * tierScale * statMult);
    const atk = Math.round(baseAtk * tierScale * statMult);
    const laneX = 0.2 + lane * 0.3 + (this.rng.next() - 0.5) * 0.05;

    this.fighters.push({
      id: `df_${duelSeq++}`,
      faction,
      archetype,
      title: `Lv.${tile.tier}${cfg.hanzi}`,
      isMelee,
      lane,
      x: laneX,
      y: faction === 'player' ? 0.88 : 0.12,
      hp,
      maxHp: hp,
      atk,
      atkInterval: isMelee ? 0.85 : 1.05,
      atkCd: 0.2,
      range: isMelee ? 0.11 : 0.38,
      speed: isTankMelee ? 0.085 : isMelee ? 0.12 : 0.075,
      armor: isTankMelee ? 35 : isMelee ? 15 : 0,
      tintColor: cfg.colorAccent,
      tier: tile.tier,
      stunTimer: 0,
      hitFlash: 0
    });
  }

  private updateFieldFighters(dt: number): void {
    for (let i = this.fighters.length - 1; i >= 0; i--) {
      const f = this.fighters[i];
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
      if (f.stunTimer > 0) {
        f.stunTimer = Math.max(0, f.stunTimer - dt);
        continue;
      }

      const dir = f.faction === 'player' ? -1 : 1; // 玩家向上推(-1)，AI向下推(+1)
      const enemyFurnaceY = f.faction === 'player' ? 0.08 : 0.92;

      // 寻找同战线或邻近射程内最近的敌方单位
      let nearestEnemy: DuelFighter | null = null;
      let minDist = Infinity;
      for (const other of this.fighters) {
        if (other.faction === f.faction || other.hp <= 0) continue;
        if (Math.abs(other.lane - f.lane) > (f.isMelee ? 0 : 1)) continue;
        const forwardDist = (other.y - f.y) * dir;
        if (forwardDist >= -0.05 && forwardDist < minDist) {
          minDist = forwardDist;
          nearestEnemy = other;
        }
      }

      const distToFurnace = Math.abs(enemyFurnaceY - f.y);

      if (nearestEnemy && minDist <= f.range) {
        // 射程内交火（近战正面顶盾挥砍，远程发射灵弹）
        f.atkCd -= dt;
        if (f.atkCd <= 0) {
          f.atkCd = f.atkInterval;
          const mitigated = Math.max(1, Math.round((f.atk * 100) / (100 + nearestEnemy.armor)));
          nearestEnemy.hp -= mitigated;
          nearestEnemy.hitFlash = 0.08;
          if (!f.isMelee) {
            this.shots.push({
              x: f.x,
              y: f.y,
              tx: nearestEnemy.x,
              ty: nearestEnemy.y,
              progress: 0,
              color: f.faction === 'player' ? f.tintColor : '#9333EA'
            });
          }
        }
      } else if (distToFurnace <= f.range) {
        // 直接攻击对方宗门丹炉！
        f.atkCd -= dt;
        if (f.atkCd <= 0) {
          f.atkCd = f.atkInterval;
          if (!f.isMelee) {
            this.shots.push({
              x: f.x,
              y: f.y,
              tx: 0.5,
              ty: enemyFurnaceY,
              progress: 0,
              color: f.faction === 'player' ? '#C83E37' : '#7C3AED'
            });
          }
          const furnaceDmg = Math.max(4, Math.round(f.atk * 0.42));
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
        // 向前推进兵线
        f.y = Math.max(0.08, Math.min(0.92, f.y + dir * f.speed * dt));
      }
    }

    // 清理阵亡战偶并给击杀方奖励灵石
    for (let i = this.fighters.length - 1; i >= 0; i--) {
      if (this.fighters[i].hp <= 0) {
        const dead = this.fighters[i];
        if (dead.faction === 'enemy') {
          this.spiritStones += dead.archetype === 'boss_beast' ? 85 : 8 + dead.tier * 3;
        } else {
          this.aiSpirit += 8 + dead.tier * 2;
        }
        this.fighters.splice(i, 1);
      }
    }
  }

  private updateShots(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      this.shots[i].progress += dt * 4.5;
      if (this.shots[i].progress >= 1) {
        this.shots.splice(i, 1);
      }
    }
  }

  private finishMatch(won: boolean): void {
    this.ended = true;
    this.victory = won;
    this.earnedCultivation = this.save.recordRunEnd(this.stage, 'pvp_duel', won);
    this.summaryText = won
      ? `成功击破【${this.rivalName}】护宗丹炉，晋升斗法第 ${this.stage + 1} 阶！`
      : `惜败于【${this.rivalName}】，带回斗法修为精进道基再战！`;
    this.sound.playUltimateChord();
  }
}
