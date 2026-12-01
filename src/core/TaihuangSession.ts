import { SoundEngine } from '../audio/SoundEngine';
import { getRealmStage } from '../data/talents';
import { applyArmorDamage, getWaveDefinition, WaveEnemyEntry } from '../data/waves';
import { VisualEvent } from './BattleSession';
import { FieldFighterArchetype } from './PvpDuelSession';
import { SeededRng } from './rng';
import { SaveSystem } from './SaveSystem';
import { BossSpriteKey, ElementType } from './types';

export interface TaihuangUnitSpec {
  numValue: number; // 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048...
  name: string;
  archetype: FieldFighterArchetype;
  isMelee: boolean; // 近战内圈顺劈眩晕 vs 远程全图御剑/雷法
  element: ElementType;
  weaponTag: string;
  auraColor: string;
  baseAtk: number;
  atkInterval: number;
  rangeNorm: number; // 归一化攻击半径 (近战约 0.34，远程约 0.75)
}

/**
 * 复用 4 套立体 3D 雕刻国风战偶，随灵数倍增切换尊号、本命神兵颜色光环与近战/远程定位！
 */
export function getTaihuangUnitSpec(num: number): TaihuangUnitSpec {
  const step = Math.max(1, Math.round(Math.log2(num)));
  const power = Math.pow(2.28, step - 1);

  if (num === 2) {
    return {
      numValue: 2,
      name: '外门剑侍',
      archetype: 'sword',
      isMelee: false,
      element: 'metal',
      weaponTag: '青钢剑',
      auraColor: '#9C8B72',
      baseAtk: Math.round(16 * power),
      atkInterval: 0.9,
      rangeNorm: 0.58
    };
  }
  if (num === 4) {
    return {
      numValue: 4,
      name: '玄甲力士',
      archetype: 'guard',
      isMelee: true,
      element: 'metal',
      weaponTag: '近战·重盾震击',
      auraColor: '#2F9E77',
      baseAtk: Math.round(22 * power),
      atkInterval: 0.95,
      rangeNorm: 0.38
    };
  }
  if (num === 8) {
    return {
      numValue: 8,
      name: '青云剑仙',
      archetype: 'sword',
      isMelee: false,
      element: 'wind',
      weaponTag: '远程·双剑穿透',
      auraColor: '#2F6FD0',
      baseAtk: Math.round(18 * power),
      atkInterval: 0.75,
      rangeNorm: 0.68
    };
  }
  if (num === 16) {
    return {
      numValue: 16,
      name: '紫霄雷师',
      archetype: 'mage',
      isMelee: false,
      element: 'thunder',
      weaponTag: '远程·必中天雷',
      auraColor: '#7C3AED',
      baseAtk: Math.round(19 * power),
      atkInterval: 0.85,
      rangeNorm: 0.72
    };
  }
  if (num === 32) {
    return {
      numValue: 32,
      name: '镇岳金甲将',
      archetype: 'guard',
      isMelee: true,
      element: 'fire',
      weaponTag: '近战·熔岩重锤',
      auraColor: '#D97706',
      baseAtk: Math.round(24 * power),
      atkInterval: 0.88,
      rangeNorm: 0.42
    };
  }
  if (num === 64) {
    return {
      numValue: 64,
      name: '焚天炎尊',
      archetype: 'mage',
      isMelee: false,
      element: 'fire',
      weaponTag: '远程·业火流星',
      auraColor: '#C83E37',
      baseAtk: Math.round(21 * power),
      atkInterval: 0.8,
      rangeNorm: 0.78
    };
  }
  if (num === 128) {
    return {
      numValue: 128,
      name: '太荒玉麒麟',
      archetype: 'qilin',
      isMelee: true,
      element: 'ice',
      weaponTag: '神话近战·冰封践踏',
      auraColor: '#0EA5E9',
      baseAtk: Math.round(25 * power),
      atkInterval: 0.78,
      rangeNorm: 0.48
    };
  }
  if (num === 256) {
    return {
      numValue: 256,
      name: '诛仙剑帝',
      archetype: 'sword',
      isMelee: false,
      element: 'thunder',
      weaponTag: '神话远程·诛仙剑阵',
      auraColor: '#9333EA',
      baseAtk: Math.round(23 * power),
      atkInterval: 0.65,
      rangeNorm: 0.88
    };
  }
  return {
    numValue: num,
    name: num >= 1024 ? '鸿蒙道祖化身' : '赤金圣麒麟',
    archetype: num >= 1024 ? 'sword' : 'qilin',
    isMelee: false,
    element: 'thunder',
    weaponTag: '至尊全屏天罚',
    auraColor: '#C83E37',
    baseAtk: Math.round(26 * power),
    atkInterval: 0.6,
    rangeNorm: 1.0
  };
}

export interface TaihuangCell {
  index: number;
  row: number; // 0..3 (4×4 中央聚灵台)
  col: number; // 0..3
  numValue: number; // 0 表示空位，2/4/8/16...
  cd: number;
  animTimer: number;
}

export interface LoopEnemy {
  id: string;
  name: string;
  hanzi: string;
  isBoss: boolean;
  bossRank: 'none' | 'mini' | 'major50' | 'final100';
  bossSprite?: BossSpriteKey;
  progress: number; // 0..4 沿顺时针方形外环跑道循环 (0~1上边, 1~2右边, 2~3下边, 3~4左边)
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  armor: number;
  bounty: number;
  stunTimer: number;
  slowTimer: number;
  hitFlash: number;
}

export interface TaihuangSlashFx {
  x: number;
  y: number;
  tx: number;
  ty: number;
  isMeleeCleave: boolean;
  color: string;
  life: number;
}

let thSeq = 1;

/**
 * 模式三：【太荒灵数阵 · 数字倍增召唤环形塔防引擎】
 * - 外围方形回廊古道顺时针绕圈刷怪（同时存活超上限或 Boss 超时则破阵）；
 * - 中央 4×4 阵台抽 `[2]` 合成 `4 -> 8 -> 16 -> 32 -> 64 -> 128 -> 256 -> 512 -> 1024...`；
 * - 近战玄甲/麒麟内圈顺劈震晕控场，远程剑仙/雷师全环御剑点杀；
 * - 每 10 关小 Boss、50 关赤焰魔尊、100 关九幽妖皇，支持分享复活与统一产出【修为】！
 */
export class TaihuangSession {
  public wave = 1;
  public waveTitle = '太荒第 1 关';
  public isBossWave = false;
  public bossTimer = 45;

  public rng = new SeededRng(Date.now());
  public cells: TaihuangCell[] = [];
  public enemies: LoopEnemy[] = [];
  public fxList: TaihuangSlashFx[] = [];
  public visualEvents: VisualEvent[] = [];

  private spawnQueue: WaveEnemyEntry[] = [];
  private spawnTimer = 0.5;
  private spawnInterval = 0.85;

  public maxEnemyCap = 55;
  public goldenBellAvailable = true;
  public spiritStones = 120;
  public summonCount = 0;
  public meltProgress = 0;
  public brushCount = 1;
  public highestNumUnlocked = 2;

  public speedScale: 1 | 2 = 1;
  public paused = false;
  public selectingBrush = false;
  public inspectedCell: TaihuangCell | null = null;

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

  startRun(): void {
    this.rng = new SeededRng(Date.now() ^ 0x517cc1b7);
    const tal = this.save.data.talents;
    const preBuffs = this.save.consumePreRunShopBuffs();

    this.cells = [];
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        this.cells.push({
          index: r * 4 + c,
          row: r,
          col: c,
          numValue: 0,
          cd: 0.2,
          animTimer: 0
        });
      }
    }

    this.maxEnemyCap = 55 + (preBuffs.hasFurnacePill ? 15 : 0) + Math.floor(tal.hulu / 2);
    this.goldenBellAvailable = true;
    this.spiritStones = 120 + tal.juling * 12;
    this.summonCount = 0;
    this.meltProgress = 0;
    this.brushCount = 1 + Math.floor(tal.danhuo / 10) + preBuffs.extraBrushes;
    this.highestNumUnlocked = preBuffs.hasDaoSeed ? 16 : 4;

    this.enemies = [];
    this.fxList = [];
    this.visualEvents = [];
    this.speedScale = 1;
    this.paused = false;
    this.selectingBrush = false;
    this.pendingRevivePrompt = false;
    this.reviveUsed = false;
    this.ended = false;
    this.victory = false;

    // 开局赠送 1 名近战玄甲力士 [4] 与 1 名外门剑侍 [2]
    this.cells[5].numValue = 4;
    this.cells[6].numValue = 2;
    if (preBuffs.hasDaoSeed) {
      this.cells[9].numValue = 16;
    }
    this.inspectedCell = this.cells[5];

    this.setupWave(1);
  }

  getSummonCost(): number {
    return Math.min(68, 18 + 2 * this.summonCount);
  }

  summonUnit(): boolean {
    if (this.ended || this.pendingRevivePrompt) return false;
    const cost = this.getSummonCost();
    if (this.spiritStones < cost) return false;
    const empties = this.cells.filter((c) => c.numValue === 0);
    if (empties.length === 0) return false;

    this.spiritStones -= cost;
    this.summonCount += 1;
    const zaohua = this.save.data.talents.zaohua * 0.015;
    const val = this.rng.next() < zaohua ? 4 : 2;
    const slot = this.rng.pick(empties);
    slot.numValue = val;
    slot.animTimer = 0.3;
    this.inspectedCell = slot;
    this.sound.playJadePlace();
    return true;
  }

  moveOrMerge(from: TaihuangCell, to: TaihuangCell): boolean {
    if (from.numValue === 0 || from === to) return false;
    if (to.numValue === 0) {
      to.numValue = from.numValue;
      from.numValue = 0;
      this.inspectedCell = to;
      this.sound.playJadePlace();
      return true;
    }
    if (from.numValue !== to.numValue) {
      // 异数直接互换站位（方便把近战调去外沿、远程放中心！）
      const tmp = to.numValue;
      to.numValue = from.numValue;
      from.numValue = tmp;
      this.inspectedCell = to;
      this.sound.playJadePlace();
      return true;
    }

    // 同数倍增合成召唤高阶仙将！
    const nextVal = to.numValue * 2;
    to.numValue = nextVal;
    to.animTimer = 0.38;
    from.numValue = 0;
    this.inspectedCell = to;

    const isMilestone = nextVal >= 64 && nextVal > this.highestNumUnlocked;
    if (nextVal > this.highestNumUnlocked) {
      this.highestNumUnlocked = nextVal;
    }

    this.sound.playMerge(nextVal >= 32);
    const spec = getTaihuangUnitSpec(nextVal);
    this.visualEvents.push({
      kind: 'merge_burst',
      x: (to.col + 0.5) / 4,
      y: (to.row + 0.5) / 4,
      text: `召唤【${nextVal}·${spec.name}】`,
      color: spec.auraColor
    });

    if (isMilestone) {
      // 首次突破 64/128/256... 触发【神将降世】全屏天威震击！
      this.sound.playUltimateChord();
      for (const e of this.enemies) {
        e.hp -= spec.baseAtk * 2.5;
        e.stunTimer = 1.6;
      }
      this.visualEvents.push({
        kind: 'idiom_cast',
        x: 0.5,
        y: 0.4,
        idiomName: `${spec.name}降世`,
        color: spec.auraColor
      });
    }
    return true;
  }

  autoMergeLowNumbers(): number {
    let pairs = 0;
    for (const targetNum of [2, 4]) {
      const list = this.cells.filter((c) => c.numValue === targetNum);
      while (list.length >= 2) {
        const dst = list.shift()!;
        const src = list.shift()!;
        dst.numValue = targetNum * 2;
        dst.animTimer = 0.32;
        src.numValue = 0;
        pairs++;
      }
    }
    if (pairs > 0) this.sound.playMerge(false);
    return pairs;
  }

  meltCell(cell: TaihuangCell): boolean {
    if (cell.numValue === 0) return false;
    const step = Math.round(Math.log2(cell.numValue));
    const refund = Math.max(14, Math.round(this.getSummonCost() * Math.pow(1.45, step - 1) * 0.8));
    cell.numValue = 0;
    this.spiritStones += refund;
    this.meltProgress += 1;
    this.sound.playMelt();

    if (this.meltProgress >= 5) {
      this.meltProgress -= 5;
      // 满 5 次直接使场上最低阶仙将免费 ×2 翻倍！
      const lowest = this.cells
        .filter((c) => c.numValue > 0)
        .sort((a, b) => a.numValue - b.numValue)[0];
      if (lowest) {
        lowest.numValue *= 2;
        lowest.animTimer = 0.36;
      } else {
        this.spiritStones += 80;
      }
    }
    return true;
  }

  /** 使用【朱砂灵笔】直接将选中的灵数仙将 ×2 翻倍进化！ */
  applyBrushDouble(cell: TaihuangCell): boolean {
    if (this.brushCount <= 0 || cell.numValue === 0) return false;
    cell.numValue *= 2;
    cell.animTimer = 0.38;
    this.brushCount -= 1;
    this.selectingBrush = false;
    this.inspectedCell = cell;
    this.sound.playMerge(true);
    return true;
  }

  castThunderTalisman(): boolean {
    if (this.ended || !this.save.consumeThunderTalisman()) return false;
    this.sound.playUltimateChord();
    const dmg = 180 + this.wave * 70 + this.save.data.realmIndex * 100;
    for (const e of this.enemies) {
      e.hp -= e.isBoss ? dmg * 0.75 : dmg;
      e.stunTimer = 3.0;
      e.hitFlash = 0.15;
    }
    this.visualEvents.push({
      kind: 'idiom_cast',
      x: 0.5,
      y: 0.42,
      idiomName: '紫霄雷罚清场',
      color: '#7C3AED'
    });
    return true;
  }

  executeRevive(): void {
    if (!this.pendingRevivePrompt || this.reviveUsed) return;
    this.pendingRevivePrompt = false;
    this.reviveUsed = true;
    this.bossTimer = Math.max(this.bossTimer, 30);
    this.sound.playUltimateChord();

    // 直接斩灭场上 60% 普通小妖并冰封全场 3 秒，同时随机将 1 名最高仙将 ×2 翻倍助阵！
    let removed = 0;
    const targetRemove = Math.ceil(this.enemies.length * 0.6);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (!this.enemies[i].isBoss && removed < targetRemove) {
        this.enemies.splice(i, 1);
        removed++;
      } else {
        this.enemies[i].stunTimer = 3.0;
      }
    }
    const topUnit = this.cells
      .filter((c) => c.numValue > 0)
      .sort((a, b) => b.numValue - a.numValue)[0];
    if (topUnit) {
      topUnit.numValue *= 2;
      topUnit.animTimer = 0.4;
    }
  }

  declineRevive(): void {
    this.pendingRevivePrompt = false;
    this.finishRun(false, '环形妖潮满溢破阵，归宗结算修为');
  }

  setupWave(waveNum: number): void {
    this.wave = waveNum;
    const def = getWaveDefinition(waveNum);
    this.isBossWave = def.isBossWave;
    this.waveTitle = def.isBossWave
      ? `太荒第 ${waveNum} 关 · Boss战`
      : `太荒灵数阵 · 第 ${waveNum} 关`;
    this.bossTimer = 45;
    this.spawnInterval = Math.max(0.28, def.spawnInterval * 0.68);
    this.spawnTimer = 0.3;
    this.spawnQueue = [];
    for (const g of def.groups) {
      for (let i = 0; i < g.count; i++) {
        this.spawnQueue.push({ ...g });
      }
    }
  }

  /** 将跑道进度 0..4 映射为归一化战场坐标 (外圈跑道中心在 0.08 ~ 0.92，内嵌 4×4 棋盘在 0.20 ~ 0.80) */
  static progressToCoord(progress: number): [number, number] {
    const p = ((progress % 4) + 4) % 4;
    const min = 0.085;
    const max = 0.915;
    const span = max - min;
    if (p < 1) return [min + p * span, min];
    if (p < 2) return [max, min + (p - 1) * span];
    if (p < 3) return [max - (p - 2) * span, max];
    return [min, max - (p - 3) * span];
  }

  update(rawDt: number): void {
    if (this.ended || this.paused || this.pendingRevivePrompt) return;
    const dt = Math.min(0.05, rawDt) * this.speedScale;

    // 1. 环形跑道刷怪
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = this.spawnInterval;
        const entry = this.spawnQueue.shift()!;
        const [sx, sy] = TaihuangSession.progressToCoord(0);
        this.enemies.push({
          id: `te_${thSeq++}`,
          name: entry.name,
          hanzi: entry.hanzi,
          isBoss: entry.trait === 'boss',
          bossRank: entry.bossRank,
          bossSprite: entry.bossSpriteKey,
          progress: 0,
          x: sx,
          y: sy,
          hp: Math.round(entry.baseHp * 0.92),
          maxHp: Math.round(entry.baseHp * 0.92),
          speed: entry.trait === 'boss' ? 0.24 : 0.36 + Math.min(0.25, entry.speed * 1.4),
          armor: entry.armor,
          bounty: entry.bounty,
          stunTimer: 0,
          slowTimer: 0,
          hitFlash: 0
        });
      }
    }

    // Boss 限时倒计时检测
    if (this.isBossWave && this.enemies.some((e) => e.isBoss)) {
      this.bossTimer -= dt;
      if (this.bossTimer <= 0) {
        this.triggerNearDefeat();
        return;
      }
    }

    // 2. 妖兽沿方形外环顺时针绕圈奔跑
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
      } else {
        const slowMod = e.slowTimer > 0 ? 0.55 : 1.0;
        e.progress = (e.progress + e.speed * slowMod * dt) % 4;
        const [nx, ny] = TaihuangSession.progressToCoord(e.progress);
        e.x = nx;
        e.y = ny;
      }

      if (e.hp <= 0) {
        this.spiritStones += e.bounty;
        if (e.isBoss) {
          this.brushCount += e.bossRank === 'major50' || e.bossRank === 'final100' ? 2 : 1;
        }
        this.enemies.splice(i, 1);
      }
    }

    // 3. 检查活怪上限是否爆表
    if (this.enemies.length > this.maxEnemyCap) {
      if (this.goldenBellAvailable) {
        this.goldenBellAvailable = false;
        this.sound.playUltimateChord();
        // 免费太荒金钟：震灭前 40% 小怪救场一次
        const cut = Math.ceil(this.enemies.length * 0.4);
        let c = 0;
        for (let i = this.enemies.length - 1; i >= 0 && c < cut; i--) {
          if (!this.enemies[i].isBoss) {
            this.enemies.splice(i, 1);
            c++;
          }
        }
      } else {
        this.triggerNearDefeat();
        return;
      }
    }

    // 4. 中央 4×4 立体近战/远程仙将索敌攻击
    const tal = this.save.data.talents;
    const realm = getRealmStage(this.save.data.realmIndex);
    const globalAtkMult = 1 + realm.atkBonusRatio + tal.jianxin * 0.05;
    const critRate = 0.16 + tal.tiangang * 0.008;
    const critMult = 1.85 + tal.tiangang * 0.02;
    const armorPen = 0.15 + tal.pomo * 0.01;

    for (const cell of this.cells) {
      if (cell.animTimer > 0) cell.animTimer = Math.max(0, cell.animTimer - dt);
      if (cell.numValue === 0 || this.enemies.length === 0) continue;

      const spec = getTaihuangUnitSpec(cell.numValue);
      const ux = 0.23 + (cell.col / 3) * 0.54;
      const uy = 0.23 + (cell.row / 3) * 0.54;

      cell.cd -= dt;
      if (cell.cd <= 0) {
        // 寻找射程内目标
        const inRange = this.enemies.filter(
          (e) => Math.hypot(e.x - ux, e.y - uy) <= spec.rangeNorm
        );
        if (inRange.length === 0) continue;

        cell.cd = spec.atkInterval;
        const isCrit = this.rng.next() < critRate;
        const rawDmg = spec.baseAtk * globalAtkMult * (isCrit ? critMult : 1);

        if (spec.isMelee) {
          // 近战顺劈：同时重击射程内最多 3 只贴近内圈的妖兽，并附带减速/微眩晕！
          const targets = inRange.slice(0, 3);
          for (const tgt of targets) {
            const d = Math.max(1, Math.round(applyArmorDamage(rawDmg, tgt.armor, armorPen + 0.25)));
            tgt.hp -= d;
            tgt.hitFlash = 0.08;
            tgt.slowTimer = 1.8;
            if (cell.numValue >= 32 && this.rng.next() < 0.28) {
              tgt.stunTimer = Math.max(tgt.stunTimer, 0.55);
            }
          }
          this.fxList.push({
            x: ux,
            y: uy,
            tx: targets[0].x,
            ty: targets[0].y,
            isMeleeCleave: true,
            color: spec.auraColor,
            life: 0.22
          });
        } else {
          // 远程御剑/天雷：优先狙击 Boss 或血最高精锐，高阶自带弹射爆炸
          const mainTgt =
            inRange.find((e) => e.isBoss) ?? inRange.sort((a, b) => b.hp - a.hp)[0];
          const jumps = cell.numValue >= 64 ? 3 : cell.numValue >= 16 ? 2 : 1;
          for (let j = 0; j < Math.min(jumps, inRange.length); j++) {
            const t = j === 0 ? mainTgt : inRange[j];
            const d = Math.max(
              1,
              Math.round(applyArmorDamage(rawDmg * (j === 0 ? 1 : 0.65), t.armor, armorPen))
            );
            t.hp -= d;
            t.hitFlash = 0.07;
          }
          this.fxList.push({
            x: ux,
            y: uy,
            tx: mainTgt.x,
            ty: mainTgt.y,
            isMeleeCleave: false,
            color: spec.auraColor,
            life: 0.2
          });
        }
      }
    }

    for (let i = this.fxList.length - 1; i >= 0; i--) {
      this.fxList[i].life -= dt;
      if (this.fxList[i].life <= 0) this.fxList.splice(i, 1);
    }

    // 波次肃清自动进入下一波（不卡节奏，越合越爽！）
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      if (this.wave % 5 === 0) {
        this.brushCount += 1;
        this.spiritStones += 40;
      }
      this.setupWave(this.wave + 1);
    }
  }

  private triggerNearDefeat(): void {
    if (!this.reviveUsed) {
      this.pendingRevivePrompt = true;
    } else {
      this.finishRun(false, '太荒妖潮越界，结算修为归宗');
    }
  }

  private finishRun(won: boolean, reason: string): void {
    this.ended = true;
    this.victory = won;
    this.summaryText = reason;
    this.earnedCultivation = this.save.recordRunEnd(this.wave, 'taihuang_num');
    this.sound.playUltimateChord();
  }
}
