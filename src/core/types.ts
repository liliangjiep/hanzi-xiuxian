/**
 * 核心数据结构与三模式兼容接口（含五灵相克、暴击/闪避/穿甲与 100 关大小 Boss 体系）
 */

export type FactionId = 'player' | 'enemy';

export type GameMode =
  | 'defense'
  | 'endless_tower'
  | 'daily_seed'
  | 'pvp_duel'
  | 'taihuang_num';

export type AppScreen =
  | 'home'
  | 'battle'
  | 'pvp_battle'
  | 'taihuang_battle'
  | 'talents'
  | 'shop'
  | 'codex'
  | 'achievements'
  | 'signin'
  | 'bounty'
  | 'leaderboard';

export type AdSlotId =
  | 'RELIC_TAKE_ALL'
  | 'BLESS_HIGH_TIER'
  | 'BOSS_SPIRIT_PACK'
  | 'REVIVE_FURNACE'
  | 'DOUBLE_CULTIVATION'
  | 'SHOP_DAILY_GIFT'
  | 'BOUNTY_BONUS';

export type CharKind = 'basic' | 'fusion' | 'wildcard';

/** 五灵相克属性：金 -> 风 -> 雷 -> 冰 -> 火 -> 金（辅为无属性光环/经济） */
export type ElementType = 'metal' | 'wind' | 'thunder' | 'ice' | 'fire' | 'support';

export type BossSpriteKey =
  | 'boss_bear'
  | 'boss_fox'
  | 'boss_tortoise'
  | 'boss_tiger'
  | 'boss_demon50'
  | 'boss_emperor100'
  | 'boss_kunpeng'
  | 'boss_sword_emp'
  | 'boss_chaos1500';

export type MobSpriteKey =
  | 'mob_wolf'
  | 'mob_bat'
  | 'mob_armor_guard'
  | 'mob_gu_slime'
  | 'mob_flame_imp'
  | 'mob_sword_puppet';

export type PropSpriteKey = 'prop_fire_barrel' | 'prop_barricade';

export type BossRank = 'none' | 'mini' | 'major50' | 'final100';

export interface CharConfig {
  key: string;
  hanzi: string;
  subtitle?: string;
  kind: CharKind;
  element: ElementType;
  roleLabel: string;
  desc: string;
  baseAtk: number;
  atkInterval: number;
  projectileSpeed: number;
  critRate: number; // 0..1 暴击率
  critMult: number; // 暴击伤害倍率 (如 1.8)
  armorPen: number; // 0..1 护甲穿透率
  trueStrike: boolean; // 是否必中（无视闪避）
  colorAccent: string;
  /** 解锁途径：默认基础字 / 修为参悟购买 / 指定模式通关觉醒 */
  unlockSource?: 'default' | 'shop_cultivation' | 'stage_clear';
  unlockRealmIndex?: number;
  unlockCostCultivation?: number;
  unlockRequirementText?: string;
}

export interface FusionRecipe {
  a: string;
  b: string;
  resultKey: string;
  minTier: number;
}

export interface IdiomConfig {
  id: string;
  name: string;
  element: ElementType;
  requiredHanzi: [string, string, string, string];
  atkScalePercent: number; // 全队总攻百分比（如 420 代表 420%）
  flatBaseDmg: number; // 基础附加固伤
  cooldownSec: number;
  counterTip: string;
  desc: string;
  accentColor: string;
}

/** 棋盘上的单枚玉石字块实例 */
export interface TileInstance {
  uid: string;
  charKey: string;
  tier: number; // 1..9 (Lv.1 凡品 ~ Lv.9 鸿蒙神品)
  attackCooldown: number;
  produceTimer: number;
  mergeAnimTimer: number;
  blessSpeedBonus: number;
  sealedTimer?: number; // 受仙界Boss【紫微堕仙剑帝】剑气封印短暂休眠计时
  recoilTimer?: number; // v5.0 玉字开火瞬间蓄力弹射微动作计时
  recoilAngle?: number; // v5.0 玉字朝目标弹射弧度
}

export type SpiritVeinKind = 'speed' | 'crit' | 'power';

export interface BoardCell {
  row: number;
  col: number;
  unlocked: boolean;
  isFrontRow: boolean;
  tile: TileInstance | null;
  /** 由乾坤灵铲挖出的地脉阵眼格（单局最多 3 个，走加法增益池） */
  veinBuff?: SpiritVeinKind;
}

export interface CellBuffSummary {
  atkSpeedBonus: number;
  dmgBonus: number;
  critRateBonus: number;
  dropSpiritBonus: number;
  produceMult: number;
}

export type EnemyTrait = 'normal' | 'fast' | 'splitter' | 'armored' | 'boss' | 'mini_split';

export interface EnemyUnit {
  id: string;
  faction: FactionId;
  name: string;
  hanzi: string;
  element: ElementType;
  trait: EnemyTrait;
  bossRank: BossRank;
  bossSpriteKey?: BossSpriteKey;
  mobSpriteKey?: MobSpriteKey;
  abilityTag?: string;
  lane: number;
  x: number;
  y: number;
  vxDir?: number; // v5.0 实时水平移动朝向，用于妖兽左右翻转与步态颠簸
  targetCoreIdx?: number; // v5.0 双生炉模式下锁定的目标丹炉索引 (0 或 1)
  isSideFlanker?: boolean; // v5.0 长坂困阵从左右山谷横向包抄的奇兵
  hp: number;
  maxHp: number;
  speed: number;
  armor: number;
  dodgeRate: number; // 0..0.45 闪避率
  regenPerSec: number; // Boss 回血词条
  bounty: number;
  radius: number;
  slowTimer: number;
  slowRatio: number;
  freezeTimer: number;
  ccImmuneTimer?: number; // 解冻后免控霸体冷却（根治永冻死锁Bug！）
  floatTextCd?: number;   // 高频受击飘字节流计时（防止出怪口文字糊屏）
  burnTimer: number;
  burnDps: number;
  hitFlashTimer: number;
  knockbackVel: number;
  /** v4.2 Boss 护体罡气盾（需雷法/破甲击碎） */
  aegisShield?: number;
  aegisMaxShield?: number;
  aegisCooldown?: number;
  /** v4.2 301+ 关纪元 Boss 2 秒天魔蓄力读条（可用冰/时空仙法打断） */
  chargeTimer?: number;
  chargeDuration?: number;
  chargeCooldown?: number;
}

export interface Projectile {
  id: string;
  owner: FactionId;
  targetFaction: FactionId;
  dir: 1 | -1;
  element: ElementType;
  style: 'sword' | 'fire' | 'ice' | 'wind' | 'spirit' | 'zhu_sword' | 'yu_blade' | 'fen_wave';
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetEnemyId?: string;
  damage: number;
  isCrit: boolean;
  armorPen: number;
  trueStrike: boolean;
  splashRadius: number;
  pierceLeft: number;
  knockback: number;
  slowDuration: number;
  burnDps: number;
  bossExtraMult: number;
  color: string;
  hitIds: string[];
  sourceCell?: BoardCell;
}

export interface PathStrategy {
  id: string;
  advanceEnemy(enemy: EnemyUnit, dt: number, blockedByWall: boolean): boolean;
}

export interface MergePreviewResult {
  canMerge: boolean;
  resultCharKey?: string;
  resultTier?: number;
  label?: string;
  isFusion?: boolean;
}

export interface MergeRule {
  id: string;
  previewMerge(source: TileInstance, target: TileInstance): MergePreviewResult;
}

export interface WinConditionResult {
  ended: boolean;
  victory: boolean;
  reason?: string;
}

export interface WinCondition<TState = unknown> {
  id: string;
  evaluate(state: TState): WinConditionResult;
}

export interface RelicConfig {
  id: string;
  name: string;
  desc: string;
  rarity: '灵' | '玄' | '仙';
  instantEffect?: boolean;
  stackable?: boolean; // 支持1500关长线重复叠加选取，永不枯竭
}

export interface BattleSnapshot {
  version: number;
  timestamp: number;
  mode: GameMode;
  rngState: number;
  wave: number;
  endlessUnlockedInRun: boolean;
  spiritStones: number;
  drawCount: number;
  meltProgress: number;
  brushCount: number;
  furnaceHp: number;
  furnaceMaxHp: number;
  furnaceShield: number;
  furnaceQi: number;
  goldenBodyUsed: boolean;
  reviveUsed?: boolean;
  temperLevel?: number;
  activeRelics: string[];
  relicStacks?: Record<string, number>;
  soulHarvestStacks?: number;
  idiomAmpStacks?: number;
  extraAegisCharges?: number;
  supplyUsedInRun?: boolean;
  shovelCount?: number;
  thunderUsedInRun?: number;
  ascendUsedInRun?: number;
  spellCooldowns?: Record<string, number>;
  cells: Array<{
    row: number;
    col: number;
    unlocked: boolean;
    tile: TileInstance | null;
    veinBuff?: SpiritVeinKind;
  }>;
}
