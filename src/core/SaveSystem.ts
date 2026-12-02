import { BALANCE_CONSTANTS, CLOUD_CONFIG, FEATURE_FLAGS } from '../config/featureFlags';
import { BountyTaskType, getTodayBounties } from '../data/bounties';
import { ALL_CHARS_MAP, SECRET_UNLOCK_CHARS } from '../data/chars';
import { getPvpArenaConfig, PvpArenaId } from '../data/pvpArenas';
import { SHOP_ITEMS, ShopItemId } from '../data/shop';
import {
  DIFFICULTY_TIERS,
  getRealmStage,
  REALM_STAGES,
  SECT_TALENTS,
  SEVEN_DAY_REWARDS,
  SignDayReward,
  TalentDefinition,
  TalentId
} from '../data/talents';
import { CloudSaveEnvelope, IPlatformAdapter } from '../platform/IPlatformAdapter';
import { SeededRng } from './rng';
import { BattleSnapshot } from './types';

const SAVE_KEY = 'hx_player_save_v2';
const SNAPSHOT_KEY = 'hx_battle_snapshot_v2';

export interface PlayerSaveData {
  cultivation: number; // 全模式唯一核心养成与仙阁通用货币【修为】
  realmIndex: number; // 0..17 炼气 -> 道祖 18 重境界
  bestWave: number; // 模式一：下山镇妖最高关 (1..1500)
  bestEndlessWave: number; // 万劫无尽天梯最高层数
  pvpStage: number; // 模式二：万仙个人论道当前阶位 (1..1500)
  taihuangStage: number; // 模式三：太荒九曲塔防当前关卡 (1..1500)
  bestTaihuangWave: number; // 模式三历史最高通关记录
  selectedArenaId: PvpArenaId; // 个人对战当前选择的修仙古战场
  selectedDifficulty: number; // 0..4 五阶秘境难度
  dailyBestMap: Record<string, number>;
  lastDailyLoginRewardDate: string;
  signTotalDays: number;
  lastSignDate: string;
  bonusBrushPool: number;
  shopItems: Record<ShopItemId, number>;
  lastFreeShopGiftDate: string;

  /**
   * 一期无广告福利预留计数（按今日日期重置）：
   * - settleDoubleUsed: 结算额外修为赐福已领次数（一期每日免费3次培养习惯，二期开流量主转无限激励视频）
   * - supplyDropUsed: 局内仙鹤灵石补给已领次数（一期每日免费3次，二期转激励视频）
   * - extraShopChestUsed: 仙阁额外秘匣已领次数（一期每日免费1次，二期转激励视频）
   */
  welfareDateKey: string;
  settleWelfareUsedToday: number;
  supplyWelfareUsedToday: number;
  extraShopChestUsedToday: number;

  /** 每日宗门悬赏令进度 */
  bountyDateKey: string;
  bountyProgress: Record<BountyTaskType, number>;
  bountyClaimedIds: string[];

  tutorialCompleted: boolean;
  talents: Record<TalentId, number>;
  unlockedChars: string[];
  disabledSecretChars: string[]; // 玩家可在仙阁自由开关已参悟的秘传字是否进入抽卡池
  unlockedIdioms: string[];
  totalRuns: number;
  totalShares: number;
  muted: boolean;
  /** 单调递增版本号与更新时间戳（用于多端与清缓存后的云同步冲突裁决） */
  saveRevision: number;
  updatedAt: number;
}

const DEFAULT_TALENTS: Record<TalentId, number> = {
  juling: 0,
  hulu: 0,
  zaohua: 0,
  danhuo: 0,
  jianxin: 0,
  tiangang: 0,
  pomo: 0,
  liuyun: 0,
  xuanjia: 0,
  jianta: 0,
  zhoutian: 0,
  jindi: 0,
  yanchu: 0,
  wanfa: 0,
  ziqi: 0,
  wudao: 0
};

const DEFAULT_BOUNTY_PROGRESS: Record<BountyTaskType, number> = {
  play_any_waves: 0,
  fusion_craft: 0,
  pvp_win_or_tower: 0,
  taihuang_clear: 0,
  idiom_trigger: 0
};

const DEFAULT_SAVE: PlayerSaveData = {
  cultivation: 0,
  realmIndex: 0,
  bestWave: 0,
  bestEndlessWave: 0,
  pvpStage: 1,
  taihuangStage: 1,
  bestTaihuangWave: 0,
  selectedArenaId: 'qingyun',
  selectedDifficulty: 0,
  dailyBestMap: {},
  lastDailyLoginRewardDate: '',
  signTotalDays: 0,
  lastSignDate: '',
  bonusBrushPool: 1,
  shopItems: {
    item_brush: 0,
    item_thunder_talisman: 1,
    item_dao_seed: 0,
    item_furnace_pill: 0
  },
  lastFreeShopGiftDate: '',
  welfareDateKey: '',
  settleWelfareUsedToday: 0,
  supplyWelfareUsedToday: 0,
  extraShopChestUsedToday: 0,
  bountyDateKey: '',
  bountyProgress: { ...DEFAULT_BOUNTY_PROGRESS },
  bountyClaimedIds: [],
  tutorialCompleted: false,
  talents: { ...DEFAULT_TALENTS },
  unlockedChars: [
    'jian',
    'huo',
    'lei',
    'bing',
    'feng',
    'dun',
    'zhen',
    'ju',
    'fusion_zhu',
    'fusion_fen'
  ],
  disabledSecretChars: [],
  unlockedIdioms: [],
  totalRuns: 0,
  totalShares: 0,
  muted: false
};

export class SaveSystem {
  public data: PlayerSaveData;

  constructor(private readonly platform: IPlatformAdapter) {
    this.data = this.load();
    this.ensureDailyCyclesFresh();
    this.checkAndGrantMilestoneUnlocks();
  }

  private load(): PlayerSaveData {
    const raw = this.platform.getStorage(SAVE_KEY);
    if (!raw) return cloneObj(DEFAULT_SAVE);
    try {
      const parsed = JSON.parse(raw);
      return {
        ...cloneObj(DEFAULT_SAVE),
        ...parsed,
        taihuangStage: Math.max(1, parsed.taihuangStage ?? (parsed.bestTaihuangWave ? parsed.bestTaihuangWave + 1 : 1)),
        shopItems: {
          ...DEFAULT_SAVE.shopItems,
          ...(parsed.shopItems ?? {})
        },
        talents: {
          ...DEFAULT_TALENTS,
          ...(parsed.talents ?? {})
        },
        bountyProgress: {
          ...DEFAULT_BOUNTY_PROGRESS,
          ...(parsed.bountyProgress ?? {})
        },
        disabledSecretChars: Array.isArray(parsed.disabledSecretChars)
          ? parsed.disabledSecretChars
          : [],
        unlockedChars: Array.from(
          new Set([
            ...DEFAULT_SAVE.unlockedChars,
            ...(Array.isArray(parsed.unlockedChars) ? parsed.unlockedChars : [])
          ])
        )
      };
    } catch {
      return cloneObj(DEFAULT_SAVE);
    }
  }

  persist(): void {
    this.platform.setStorage(SAVE_KEY, JSON.stringify(this.data));
  }

  /** 跨天自动重置每日宗门悬赏令与一期免费福利次数 */
  ensureDailyCyclesFresh(): void {
    const today = SeededRng.getTodayKey();
    let dirty = false;
    if (this.data.welfareDateKey !== today) {
      this.data.welfareDateKey = today;
      this.data.settleWelfareUsedToday = 0;
      this.data.supplyWelfareUsedToday = 0;
      this.data.extraShopChestUsedToday = 0;
      dirty = true;
    }
    if (this.data.bountyDateKey !== today) {
      this.data.bountyDateKey = today;
      this.data.bountyProgress = { ...DEFAULT_BOUNTY_PROGRESS };
      this.data.bountyClaimedIds = [];
      dirty = true;
    }
    if (dirty) this.persist();
  }

  /** 记录每日悬赏进度 */
  addBountyProgress(type: BountyTaskType, amount = 1): void {
    this.ensureDailyCyclesFresh();
    this.data.bountyProgress[type] = (this.data.bountyProgress[type] ?? 0) + amount;
    this.persist();
  }

  hasUnclaimedBounty(): boolean {
    this.ensureDailyCyclesFresh();
    const list = getTodayBounties(this.data.bountyDateKey);
    return list.some(
      (q) =>
        (this.data.bountyProgress[q.type] ?? 0) >= q.target &&
        !this.data.bountyClaimedIds.includes(q.id)
    );
  }

  claimBounty(questId: string, mult = 1): string | null {
    this.ensureDailyCyclesFresh();
    const q = getTodayBounties(this.data.bountyDateKey).find((x) => x.id === questId);
    if (!q) return null;
    if ((this.data.bountyProgress[q.type] ?? 0) < q.target) return null;
    if (this.data.bountyClaimedIds.includes(q.id)) return null;

    this.data.bountyClaimedIds.push(q.id);
    const cult = Math.round(q.rewardCultivation * mult);
    this.data.cultivation += cult;
    if (q.rewardTalisman > 0) {
      this.data.shopItems.item_thunder_talisman =
        (this.data.shopItems.item_thunder_talisman ?? 0) + q.rewardTalisman;
    }
    if (q.rewardBrush > 0) {
      this.data.bonusBrushPool += q.rewardBrush;
    }
    this.persist();
    return `悬赏达成！获 +${cult} 修为${q.rewardTalisman ? ' · 神雷符+1' : ''}${q.rewardBrush ? ' · 灵笔+1' : ''}`;
  }

  /** 一期免费结算赐福剩余次数（每日 3 次） */
  getRemainingSettleWelfare(): number {
    this.ensureDailyCyclesFresh();
    return Math.max(0, 3 - this.data.settleWelfareUsedToday);
  }

  consumeSettleWelfareBonus(baseEarned: number, isAdVideo: boolean): number {
    this.ensureDailyCyclesFresh();
    if (!isAdVideo && this.getRemainingSettleWelfare() <= 0) return 0;
    if (!isAdVideo) this.data.settleWelfareUsedToday += 1;
    const extra = Math.max(15, Math.round(baseEarned * (isAdVideo ? 1.0 : 0.5)));
    this.data.cultivation += extra;
    this.persist();
    return extra;
  }

  /** 一期局内仙鹤补给剩余次数（每日 3 次） */
  getRemainingSupplyWelfare(): number {
    this.ensureDailyCyclesFresh();
    return Math.max(0, 3 - this.data.supplyWelfareUsedToday);
  }

  consumeSupplyWelfare(isAdVideo: boolean): boolean {
    this.ensureDailyCyclesFresh();
    if (!isAdVideo && this.getRemainingSupplyWelfare() <= 0) return false;
    if (!isAdVideo) this.data.supplyWelfareUsedToday += 1;
    this.persist();
    return true;
  }

  /** 选择个人对战古战场（需达到对应境界） */
  selectPvpArena(arenaId: PvpArenaId): boolean {
    const cfg = getPvpArenaConfig(arenaId);
    if (this.data.realmIndex < cfg.unlockRealmIndex) return false;
    this.data.selectedArenaId = arenaId;
    this.persist();
    return true;
  }

  /** 选择秘境难度（0..4，需达到对应境界） */
  selectDifficulty(tier: number): boolean {
    const cfg = DIFFICULTY_TIERS[tier];
    if (!cfg || this.data.realmIndex < cfg.unlockRealmIndex) return false;
    this.data.selectedDifficulty = tier;
    this.persist();
    return true;
  }

  getActiveDifficultyConfig() {
    const cfg = DIFFICULTY_TIERS[this.data.selectedDifficulty] ?? DIFFICULTY_TIERS[0];
    if (this.data.realmIndex < cfg.unlockRealmIndex) return DIFFICULTY_TIERS[0];
    return cfg;
  }

  markTutorialCompleted(): void {
    if (!this.data.tutorialCompleted) {
      this.data.tutorialCompleted = true;
      this.persist();
    }
  }

  /** 三模式最高综合闯关层数（1~1500关均可推进 18 重境界渡劫条件！） */
  getHighestWaveOverall(): number {
    return Math.max(
      this.data.bestWave,
      this.data.bestEndlessWave,
      this.data.bestTaihuangWave,
      this.data.pvpStage - 1
    );
  }

  getUnlockedChapterStartWave(): number {
    const tens = Math.floor(this.data.bestWave / 10) * 10;
    if (tens < 10) return 1;
    return tens + 1;
  }

  canSignToday(): boolean {
    return this.data.lastSignDate !== SeededRng.getTodayKey();
  }

  getCurrentSignCycleDay(): number {
    if (this.canSignToday()) {
      return (this.data.signTotalDays % 7) + 1;
    }
    const d = this.data.signTotalDays % 7;
    return d === 0 ? 7 : d;
  }

  claimSevenDaySign(): SignDayReward | null {
    if (!this.canSignToday()) return null;
    const dayIdx = this.data.signTotalDays % 7;
    const reward = SEVEN_DAY_REWARDS[dayIdx];
    this.data.lastSignDate = SeededRng.getTodayKey();
    this.data.signTotalDays += 1;
    this.data.cultivation += reward.cultivation;
    this.data.bonusBrushPool += reward.bonusBrush;
    this.persist();
    return reward;
  }

  /** 万宝仙阁参悟购买秘传真言（需满足对应修仙大境界 + 修为） */
  buySecretChar(
    charKey: string
  ): 'ok' | 'already_owned' | 'locked_realm' | 'no_cultivation' {
    const cfg = SECRET_UNLOCK_CHARS.find(
      (c) => c.key === charKey && c.unlockSource === 'shop_cultivation'
    );
    if (!cfg) return 'already_owned';
    if (this.data.unlockedChars.includes(charKey)) return 'already_owned';
    if (this.data.realmIndex < (cfg.unlockRealmIndex ?? 0)) return 'locked_realm';
    const cost = cfg.unlockCostCultivation ?? 999999;
    if (this.data.cultivation < cost) return 'no_cultivation';

    this.data.cultivation -= cost;
    this.data.unlockedChars.push(charKey);
    this.checkAndGrantMilestoneUnlocks();
    this.persist();
    return 'ok';
  }

  /** 切换已解锁的秘传字是否编入上阵抽卡池（防止玩家觉得卡池太杂） */
  toggleSecretCharInPool(charKey: string): boolean {
    const idx = this.data.disabledSecretChars.indexOf(charKey);
    if (idx >= 0) {
      this.data.disabledSecretChars.splice(idx, 1);
      this.persist();
      return true;
    }
    this.data.disabledSecretChars.push(charKey);
    this.persist();
    return false;
  }

  /** 检查并自动解锁满足跨模式闯关或境界条件的镇派古字与高阶融合秘谱 */
  checkAndGrantMilestoneUnlocks(): string[] {
    const newlyUnlocked: string[] = [];
    const grant = (key: string) => {
      if (!this.data.unlockedChars.includes(key)) {
        this.data.unlockedChars.push(key);
        const cfg = ALL_CHARS_MAP[key];
        if (cfg) newlyUnlocked.push(`【${cfg.hanzi}·${cfg.subtitle ?? cfg.roleLabel}】`);
      }
    };

    const bestMain = Math.max(this.data.bestWave, this.data.bestEndlessWave);
    const bestTh = Math.max(this.data.bestTaihuangWave, this.data.taihuangStage - 1);
    const bestPvp = this.data.pvpStage - 1;

    // 跨模式通关破封古字 & 进阶融合秘谱
    if (bestMain >= 10) grant('fusion_yu');
    if (bestMain >= 20) grant('fusion_jie');
    if (bestMain >= 30) grant('hun');

    if (bestTh >= 8 || this.data.realmIndex >= 1) grant('fusion_lian');
    if (bestTh >= 20) grant('long');

    if (bestPvp >= 8 || this.data.realmIndex >= 3) grant('fusion_xian');
    if (bestPvp >= 15) grant('di');

    // 集齐秘传字自动领悟无上双神融合【戮】【宙】
    if (
      this.data.unlockedChars.includes('zhan') &&
      (this.data.unlockedChars.includes('du') || this.data.unlockedChars.includes('hun'))
    ) {
      grant('fusion_lu');
    }
    if (
      this.data.unlockedChars.includes('xing') &&
      (this.data.unlockedChars.includes('long') || this.data.unlockedChars.includes('di'))
    ) {
      grant('fusion_zhou');
    }

    if (newlyUnlocked.length > 0) this.persist();
    return newlyUnlocked;
  }

  buyShopItem(itemId: ShopItemId): 'ok' | 'max_stack' | 'no_cultivation' {
    const cfg = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!cfg) return 'max_stack';

    const curCount =
      itemId === 'item_brush'
        ? this.data.bonusBrushPool
        : this.data.shopItems[itemId] ?? 0;

    if (curCount >= cfg.maxStack) return 'max_stack';
    if (this.data.cultivation < cfg.costCultivation) return 'no_cultivation';

    this.data.cultivation -= cfg.costCultivation;
    if (itemId === 'item_brush') {
      this.data.bonusBrushPool += 1;
    } else {
      this.data.shopItems[itemId] = curCount + 1;
    }
    this.persist();
    return 'ok';
  }

  canClaimDailyShopGift(): boolean {
    return this.data.lastFreeShopGiftDate !== SeededRng.getTodayKey();
  }

  claimDailyShopGift(): string | null {
    if (!this.canClaimDailyShopGift()) return null;
    this.data.lastFreeShopGiftDate = SeededRng.getTodayKey();
    this.data.shopItems.item_thunder_talisman =
      (this.data.shopItems.item_thunder_talisman ?? 0) + 1;
    this.data.bonusBrushPool += 1;
    this.persist();
    return '获赠【紫霄神雷符×1】+【朱砂灵笔×1】';
  }

  canClaimExtraShopChest(): boolean {
    this.ensureDailyCyclesFresh();
    return this.data.extraShopChestUsedToday < 1;
  }

  claimExtraShopChest(isAdVideo: boolean): string | null {
    this.ensureDailyCyclesFresh();
    if (!isAdVideo && this.data.extraShopChestUsedToday >= 1) return null;
    this.data.extraShopChestUsedToday += 1;
    const cult = isAdVideo ? 160 : 90;
    this.data.cultivation += cult;
    this.data.shopItems.item_thunder_talisman =
      (this.data.shopItems.item_thunder_talisman ?? 0) + 1;
    this.persist();
    return `仙尊秘匣开启！获 +${cult} 修为 +【紫霄神雷符×1】`;
  }

  consumePreRunShopBuffs(): {
    extraBrushes: number;
    hasDaoSeed: boolean;
    hasFurnacePill: boolean;
  } {
    let extraBrushes = 0;
    if (this.data.bonusBrushPool > 0) {
      extraBrushes = Math.min(2, this.data.bonusBrushPool);
      this.data.bonusBrushPool -= extraBrushes;
    }
    let hasDaoSeed = false;
    if ((this.data.shopItems.item_dao_seed ?? 0) > 0) {
      this.data.shopItems.item_dao_seed -= 1;
      hasDaoSeed = true;
    }
    let hasFurnacePill = false;
    if ((this.data.shopItems.item_furnace_pill ?? 0) > 0) {
      this.data.shopItems.item_furnace_pill -= 1;
      hasFurnacePill = true;
    }
    this.persist();
    return { extraBrushes, hasDaoSeed, hasFurnacePill };
  }

  consumeThunderTalisman(): boolean {
    const cnt = this.data.shopItems.item_thunder_talisman ?? 0;
    if (cnt <= 0) return false;
    this.data.shopItems.item_thunder_talisman = cnt - 1;
    this.persist();
    return true;
  }

  getThunderTalismanCount(): number {
    return this.data.shopItems.item_thunder_talisman ?? 0;
  }

  consumeBonusBrushForRun(): number {
    if (this.data.bonusBrushPool <= 0) return 0;
    const give = Math.min(2, this.data.bonusBrushPool);
    this.data.bonusBrushPool -= give;
    this.persist();
    return give;
  }

  claimDailyLoginBonusIfEligible(): number {
    const today = SeededRng.getTodayKey();
    if (this.data.lastDailyLoginRewardDate === today) return 0;
    this.data.lastDailyLoginRewardDate = today;
    this.data.cultivation += BALANCE_CONSTANTS.DAILY_LOGIN_CULTIVATION;
    this.persist();
    return BALANCE_CONSTANTS.DAILY_LOGIN_CULTIVATION;
  }

  canBreakthroughNextRealm(): {
    hasNext: boolean;
    waveMet: boolean;
    cultivationMet: boolean;
    nextStage?: (typeof REALM_STAGES)[number];
  } {
    const nextIdx = this.data.realmIndex + 1;
    if (nextIdx >= REALM_STAGES.length) {
      return { hasNext: false, waveMet: false, cultivationMet: false };
    }
    const nextStage = REALM_STAGES[nextIdx];
    const waveMet = this.getHighestWaveOverall() >= nextStage.reqWave;
    const cultivationMet = this.data.cultivation >= nextStage.breakthroughCost;
    return { hasNext: true, waveMet, cultivationMet, nextStage };
  }

  breakthroughNextRealm(): boolean {
    const check = this.canBreakthroughNextRealm();
    if (!check.hasNext || !check.waveMet || !check.cultivationMet || !check.nextStage) {
      return false;
    }
    this.data.cultivation -= check.nextStage.breakthroughCost;
    this.data.realmIndex += 1;
    this.checkAndGrantMilestoneUnlocks();
    this.persist(true);
    this.syncCloudLeaderboard();
    return true;
  }

  getEffectiveTalentCap(def: TalentDefinition): number {
    const realm = getRealmStage(this.data.realmIndex);
    return Math.min(def.maxLevel, realm.talentCap);
  }

  getTalentUpgradeCost(def: TalentDefinition): number {
    const lv = this.data.talents[def.id] ?? 0;
    return Math.round(def.baseCost + Math.pow(lv, def.costCurvePow) * def.costStep);
  }

  upgradeTalent(id: TalentId): 'ok' | 'locked_realm' | 'cap_by_realm' | 'maxed' | 'no_cultivation' {
    const def = SECT_TALENTS.find((t) => t.id === id);
    if (!def) return 'maxed';
    if (this.data.realmIndex < def.unlockRealmIndex) return 'locked_realm';

    const lv = this.data.talents[id] ?? 0;
    if (lv >= def.maxLevel) return 'maxed';
    const cap = this.getEffectiveTalentCap(def);
    if (lv >= cap) return 'cap_by_realm';

    const cost = this.getTalentUpgradeCost(def);
    if (this.data.cultivation < cost) return 'no_cultivation';

    this.data.cultivation -= cost;
    this.data.talents[id] = lv + 1;
    this.persist();
    return 'ok';
  }

  recordShare(): void {
    this.data.totalShares += 1;
    this.persist();
  }

  unlockChar(key: string): void {
    this.unlockEntry('char', key);
  }

  unlockIdiom(id: string): void {
    this.unlockEntry('idiom', id);
  }

  unlockEntry(kind: 'char' | 'idiom', key: string): void {
    const list = kind === 'char' ? this.data.unlockedChars : this.data.unlockedIdioms;
    if (!list.includes(key)) {
      list.push(key);
      if (kind === 'char' && key.startsWith('fusion_')) {
        this.addBountyProgress('fusion_craft', 1);
      } else if (kind === 'idiom') {
        this.addBountyProgress('idiom_trigger', 1);
      }
      this.persist();
    }
  }

  /**
   * 结算本局并统一发放【修为】（结合秘境难度倍率 / 古战场倍率 / 大道造化道基加成）
   */
  recordRunEnd(
    reachedWave: number,
    mode:
      | 'defense'
      | 'endless_tower'
      | 'daily_seed'
      | 'pvp_duel'
      | 'taihuang_num',
    pvpWon = false,
    extraMult = 1.0
  ): number {
    this.data.totalRuns += 1;
    this.addBountyProgress('play_any_waves', Math.max(1, Math.min(10, reachedWave)));

    if (mode === 'daily_seed') {
      const key = SeededRng.getTodayKey();
      const prev = this.data.dailyBestMap[key] ?? 0;
      if (reachedWave > prev) this.data.dailyBestMap[key] = reachedWave;
    } else if (mode === 'endless_tower') {
      if (reachedWave > this.data.bestEndlessWave) {
        this.data.bestEndlessWave = reachedWave;
      }
    } else if (mode === 'pvp_duel') {
      if (pvpWon) {
        this.data.pvpStage = Math.min(1500, Math.max(this.data.pvpStage, reachedWave + 1));
        this.addBountyProgress('pvp_win_or_tower', 1);
      }
    } else if (mode === 'taihuang_num') {
      if (reachedWave > this.data.bestTaihuangWave) {
        this.data.bestTaihuangWave = reachedWave;
      }
    } else {
      if (reachedWave > this.data.bestWave) {
        this.data.bestWave = reachedWave;
      }
      if (reachedWave > this.data.bestEndlessWave) {
        this.data.bestEndlessWave = reachedWave;
      }
    }

    const wudaoBonus = 1 + (this.data.talents.wudao ?? 0) * 0.06;
    const diffMult = this.getActiveDifficultyConfig().cultivationMult;
    const modeMult =
      mode === 'endless_tower'
        ? 1.25 * diffMult
        : mode === 'pvp_duel'
          ? (pvpWon ? 1.55 : 0.72) * extraMult
          : mode === 'taihuang_num'
            ? 1.3 * diffMult * extraMult
            : 1.0 * diffMult;

    const baseGain =
      mode === 'pvp_duel'
        ? 36 + reachedWave * 16 + Math.pow(reachedWave, 1.32) * 3.5
        : reachedWave * 9 + Math.floor(Math.pow(reachedWave, 1.35) * 1.9);

    const earned = Math.max(12, Math.round(baseGain * modeMult * wudaoBonus));
    this.data.cultivation += earned;
    this.lastMilestoneUnlocks = this.checkAndGrantMilestoneUnlocks();
    this.persist(true);
    this.syncCloudLeaderboard();
    return earned;
  }

  public lastMilestoneUnlocks: string[] = [];

  private syncCloudLeaderboard(): void {
    const today = SeededRng.getTodayKey();
    this.platform.reportCloudRank?.(
      Math.max(this.data.bestWave, this.data.bestEndlessWave, this.data.bestTaihuangWave),
      this.data.realmIndex,
      this.data.dailyBestMap[today] ?? 0
    );
  }

  saveBattleSnapshot(snap: BattleSnapshot): void {
    this.platform.setStorage(SNAPSHOT_KEY, JSON.stringify(snap));
  }

  loadBattleSnapshot(): BattleSnapshot | null {
    const raw = this.platform.getStorage(SNAPSHOT_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as BattleSnapshot;
    } catch {
      return null;
    }
  }

  clearBattleSnapshot(): void {
    this.platform.removeStorage(SNAPSHOT_KEY);
  }
}

function cloneObj<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}
