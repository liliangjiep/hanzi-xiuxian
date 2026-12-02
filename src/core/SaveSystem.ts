import { BALANCE_CONSTANTS, CLOUD_CONFIG, FEATURE_FLAGS } from '../config/featureFlags';
import {
  getPvpDifficultyConfig,
  PROGRESSION_CONFIG,
  PvpDifficultyConfig,
  PvpDifficultyId
} from '../config/progressionLimits';
import { BountyTaskType, getTodayBounties } from '../data/bounties';
import { ALL_CHARS_MAP, SECRET_UNLOCK_CHARS } from '../data/chars';
import { getPvpArenaConfig, PvpArenaId } from '../data/pvpArenas';
import { SHOP_ITEMS, ShopItemId } from '../data/shop';
import { getSpellUpgradeCost, IMMORTAL_SPELLS_MAP, SpellId } from '../data/spells';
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
  pvpDifficulty: PvpDifficultyId; // v4.2 个人匹配四档难度（简单/普通/困难/宗师）
  taihuangSelectedStage: number; // v4.2 太荒手动选关（0 表示默认最高关，>0 表示手动降关刷修为）
  selectedDifficulty: number; // 0..4 五阶秘境难度
  regionCode: string; // 天骄排行榜所属九州地域代号（免定位权限，玩家可自由切换）
  dailyBestMap: Record<string, number>;
  lastDailyLoginRewardDate: string;
  signTotalDays: number;
  lastSignDate: string;
  bonusBrushPool: number;
  shopItems: Record<ShopItemId, number>;
  shopDailyDateKey: string;
  shopDailyBought: Record<string, number>;
  lastFreeShopGiftDate: string;
  /** v4.2 四大本命仙法研习重数（0=未解锁，1..20=已习得重数） */
  spells: Record<SpellId, number>;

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

const DEFAULT_SPELLS: Record<SpellId, number> = {
  spell_thunder: 1, // 炼气境初始免费送 Lv.1《引雷诀》
  spell_frost: 0,
  spell_aegis: 0,
  spell_domain: 0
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
  pvpDifficulty: 'normal',
  taihuangSelectedStage: 0,
  selectedDifficulty: 0,
  regionCode: 'lingnan',
  dailyBestMap: {},
  lastDailyLoginRewardDate: '',
  signTotalDays: 0,
  lastSignDate: '',
  bonusBrushPool: 1,
  shopItems: {
    item_brush: 0,
    item_thunder_talisman: 1,
    item_dao_seed: 0,
    item_furnace_pill: 0,
    item_unlock_grid: 0,
    item_ascend_stone: 0,
    item_extra_aegis: 0
  },
  shopDailyDateKey: '',
  shopDailyBought: {},
  lastFreeShopGiftDate: '',
  spells: { ...DEFAULT_SPELLS },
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
  muted: false,
  saveRevision: 0,
  updatedAt: 0
};

export class SaveSystem {
  public data: PlayerSaveData;
  /** 启动时本地是否已有存档（若无本地存档，说明新装或清理了微信缓存，云端存档无条件优先恢复） */
  private hadLocalSaveOnBoot = false;
  /** 首次云端拉取完成前暂缓上云覆盖，防止空白新档覆盖老玩家云端高阶仙籍 */
  private initialCloudResolved = false;
  private pendingCloudPush = false;
  private cloudSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private lastCloudPushTs = 0;
  private cloudPushing = false;

  constructor(private readonly platform: IPlatformAdapter) {
    this.data = this.load();
    this.ensureDailyCyclesFresh();
    this.checkAndGrantMilestoneUnlocks();
  }

  private normalizeSaveObject(parsed: any): PlayerSaveData {
    return {
      ...cloneObj(DEFAULT_SAVE),
      ...parsed,
      taihuangStage: Math.max(
        1,
        parsed?.taihuangStage ?? (parsed?.bestTaihuangWave ? parsed.bestTaihuangWave + 1 : 1)
      ),
      shopItems: {
        ...DEFAULT_SAVE.shopItems,
        ...(parsed?.shopItems ?? {})
      },
      shopDailyDateKey: String(parsed?.shopDailyDateKey ?? ''),
      shopDailyBought: {
        ...(parsed?.shopDailyBought ?? {})
      },
      pvpDifficulty: (['easy', 'normal', 'hard', 'master'].includes(parsed?.pvpDifficulty)
        ? parsed.pvpDifficulty
        : 'normal') as PvpDifficultyId,
      taihuangSelectedStage: Math.max(0, Number(parsed?.taihuangSelectedStage ?? 0)),
      spells: {
        ...DEFAULT_SPELLS,
        ...(parsed?.spells ?? {}),
        spell_thunder: Math.max(1, Number(parsed?.spells?.spell_thunder ?? 1))
      },
      talents: {
        ...DEFAULT_TALENTS,
        ...(parsed?.talents ?? {})
      },
      bountyProgress: {
        ...DEFAULT_BOUNTY_PROGRESS,
        ...(parsed?.bountyProgress ?? {})
      },
      disabledSecretChars: Array.isArray(parsed?.disabledSecretChars)
        ? parsed.disabledSecretChars
        : [],
      unlockedIdioms: Array.isArray(parsed?.unlockedIdioms) ? parsed.unlockedIdioms : [],
      unlockedChars: Array.from(
        new Set([
          ...DEFAULT_SAVE.unlockedChars,
          ...(Array.isArray(parsed?.unlockedChars) ? parsed.unlockedChars : [])
        ])
      ),
      saveRevision: Number(parsed?.saveRevision ?? 0),
      updatedAt: Number(parsed?.updatedAt ?? 0)
    };
  }

  private load(): PlayerSaveData {
    const raw = this.platform.getStorage(SAVE_KEY);
    if (!raw) {
      this.hadLocalSaveOnBoot = false;
      return cloneObj(DEFAULT_SAVE);
    }
    try {
      const parsed = JSON.parse(raw);
      this.hadLocalSaveOnBoot = true;
      return this.normalizeSaveObject(parsed);
    } catch {
      this.hadLocalSaveOnBoot = false;
      return cloneObj(DEFAULT_SAVE);
    }
  }

  persist(flushCloudNow = false): void {
    this.pruneDailyBestMap();
    this.data.saveRevision = (this.data.saveRevision ?? 0) + 1;
    this.data.updatedAt = Date.now();
    this.platform.setStorage(SAVE_KEY, JSON.stringify(this.data));
    this.scheduleCloudPush(flushCloudNow);
  }

  /** 仅保留最近 14 天的每日最佳记录，保证云端单文档体积恒定 < 2KB */
  private pruneDailyBestMap(): void {
    const keys = Object.keys(this.data.dailyBestMap ?? {});
    if (keys.length <= 14) return;
    keys.sort();
    const dropCount = keys.length - 14;
    for (let i = 0; i < dropCount; i++) {
      delete this.data.dailyBestMap[keys[i]];
    }
  }

  /** 计算存档综合养成权重，用于清缓存或跨设备同步时识别高进度仙籍 */
  private computeProgressWeight(s: PlayerSaveData): number {
    const talentSum = Object.values(s.talents ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);
    const maxWave = Math.max(
      s.bestWave ?? 0,
      s.bestEndlessWave ?? 0,
      s.bestTaihuangWave ?? 0,
      (s.pvpStage ?? 1) - 1
    );
    return (
      (s.realmIndex ?? 0) * 1_000_000 +
      talentSum * 5_000 +
      (s.unlockedChars?.length ?? 0) * 800 +
      maxWave * 150 +
      (s.totalRuns ?? 0) * 100
    );
  }

  /** 合并本地与云端存档：永久记录取并集/最大值，消耗型资产以最新/更高进度端为准 */
  private mergeWithCloud(local: PlayerSaveData, cloud: PlayerSaveData): {
    merged: PlayerSaveData;
    restoredFromCloud: boolean;
  } {
    const localWeight = this.computeProgressWeight(local);
    const cloudWeight = this.computeProgressWeight(cloud);
    const preferCloudBase =
      !this.hadLocalSaveOnBoot ||
      cloudWeight > localWeight ||
      (cloudWeight === localWeight &&
        ((cloud.saveRevision ?? 0) > (local.saveRevision ?? 0) ||
          ((cloud.saveRevision ?? 0) === (local.saveRevision ?? 0) &&
            (cloud.updatedAt ?? 0) > (local.updatedAt ?? 0))));

    const base = preferCloudBase ? cloneObj(cloud) : cloneObj(local);
    const other = preferCloudBase ? local : cloud;

    const mergedTalents = { ...DEFAULT_TALENTS };
    for (const k of Object.keys(DEFAULT_TALENTS) as TalentId[]) {
      mergedTalents[k] = Math.max(base.talents?.[k] ?? 0, other.talents?.[k] ?? 0);
    }

    const mergedDailyMap: Record<string, number> = { ...(other.dailyBestMap ?? {}) };
    for (const [k, v] of Object.entries(base.dailyBestMap ?? {})) {
      mergedDailyMap[k] = Math.max(mergedDailyMap[k] ?? 0, Number(v) || 0);
    }

    const merged: PlayerSaveData = {
      ...base,
      realmIndex: Math.max(base.realmIndex, other.realmIndex),
      bestWave: Math.max(base.bestWave, other.bestWave),
      bestEndlessWave: Math.max(base.bestEndlessWave, other.bestEndlessWave),
      bestTaihuangWave: Math.max(base.bestTaihuangWave, other.bestTaihuangWave),
      pvpStage: Math.max(base.pvpStage, other.pvpStage),
      taihuangStage: Math.max(base.taihuangStage, other.taihuangStage),
      signTotalDays: Math.max(base.signTotalDays, other.signTotalDays),
      totalRuns: Math.max(base.totalRuns, other.totalRuns),
      totalShares: Math.max(base.totalShares, other.totalShares),
      tutorialCompleted: Boolean(base.tutorialCompleted || other.tutorialCompleted),
      talents: mergedTalents,
      dailyBestMap: mergedDailyMap,
      unlockedChars: Array.from(
        new Set([...(base.unlockedChars ?? []), ...(other.unlockedChars ?? [])])
      ),
      unlockedIdioms: Array.from(
        new Set([...(base.unlockedIdioms ?? []), ...(other.unlockedIdioms ?? [])])
      ),
      saveRevision: Math.max(local.saveRevision ?? 0, cloud.saveRevision ?? 0),
      updatedAt: Math.max(local.updatedAt ?? 0, cloud.updatedAt ?? 0, Date.now())
    };

    const restoredFromCloud =
      preferCloudBase &&
      (cloud.realmIndex > local.realmIndex ||
        cloudWeight > localWeight ||
        (!this.hadLocalSaveOnBoot && (cloud.cultivation > 0 || cloud.totalRuns > 0)));

    return { merged, restoredFromCloud };
  }

  /**
   * 启动后异步拉取微信云开发存档并自动合并恢复（不阻塞首屏秒开）
   */
  async syncFromCloudOnBoot(
    onRestored?: (summaryText: string, muted: boolean) => void
  ): Promise<void> {
    if (!FEATURE_FLAGS.enableCloudSync || !this.platform.loadCloudSave) {
      this.initialCloudResolved = true;
      return;
    }

    try {
      const cloudEnv = await this.platform.loadCloudSave();
      if (cloudEnv && cloudEnv.saveData) {
        const cloudData = this.normalizeSaveObject({
          ...cloudEnv.saveData,
          saveRevision: cloudEnv.saveData.saveRevision ?? cloudEnv.saveRevision,
          updatedAt: cloudEnv.saveData.updatedAt ?? cloudEnv.updatedAt
        });
        const { merged, restoredFromCloud } = this.mergeWithCloud(this.data, cloudData);
        this.data = merged;
        this.ensureDailyCyclesFresh();
        this.checkAndGrantMilestoneUnlocks();
        // 若清缓存重进前云端今日尚未领登录修为，合并后补发今日入山修为
        this.claimDailyLoginBonusIfEligible();
        this.hadLocalSaveOnBoot = true;
        this.platform.setStorage(SAVE_KEY, JSON.stringify(this.data));

        if (restoredFromCloud && onRestored) {
          const realm = getRealmStage(this.data.realmIndex);
          const wave = this.getHighestWaveOverall();
          onRestored(
            `☁️ 云端仙籍已自动找回：${realm.title}${wave > 0 ? ` · 最高第 ${wave} 关` : ''}`,
            this.data.muted
          );
        }
        this.initialCloudResolved = true;
        if (this.pendingCloudPush) {
          this.scheduleCloudPush(false);
        }
      } else {
        // 云端尚无此微信号的存档：首次将本地仙籍建档备份至云数据库
        this.initialCloudResolved = true;
        await this.flushCloudSync();
      }
    } catch {
      this.initialCloudResolved = true;
    }
  }

  private buildCloudEnvelope(): CloudSaveEnvelope {
    const today = SeededRng.getTodayKey();
    return {
      saveData: cloneObj(this.data),
      saveRevision: this.data.saveRevision ?? 1,
      updatedAt: this.data.updatedAt || Date.now(),
      summary: {
        bestWaveOverall: this.getHighestWaveOverall(),
        endlessWave: Math.max(this.data.bestWave, this.data.bestEndlessWave),
        taihuangWave: Math.max(this.data.bestTaihuangWave, this.data.taihuangStage - 1),
        pvpWave: Math.max(0, this.data.pvpStage - 1),
        realmIndex: this.data.realmIndex,
        cultivation: this.data.cultivation,
        dailyWave: this.data.dailyBestMap[today] ?? 0,
        dailyDateKey: today,
        regionCode: this.data.regionCode || 'lingnan'
      }
    };
  }

  private scheduleCloudPush(immediate: boolean): void {
    if (!FEATURE_FLAGS.enableCloudSync || !this.platform.saveCloudSave) return;
    this.pendingCloudPush = true;
    if (!this.initialCloudResolved) return;

    if (immediate) {
      void this.flushCloudSync();
      return;
    }

    if (this.cloudSyncTimer) {
      clearTimeout(this.cloudSyncTimer);
    }
    const elapsed = Date.now() - this.lastCloudPushTs;
    const waitMs = Math.max(
      CLOUD_CONFIG.syncDebounceMs,
      CLOUD_CONFIG.minSyncIntervalMs - elapsed
    );
    this.cloudSyncTimer = setTimeout(() => {
      this.cloudSyncTimer = null;
      void this.flushCloudSync();
    }, waitMs);
  }

  /** 立即将最新存档推送到微信云开发数据库（结算、渡劫、切入后台时调用） */
  async flushCloudSync(): Promise<boolean> {
    if (!FEATURE_FLAGS.enableCloudSync || !this.platform.saveCloudSave) return false;
    if (!this.initialCloudResolved || this.cloudPushing) return false;
    if (this.cloudSyncTimer) {
      clearTimeout(this.cloudSyncTimer);
      this.cloudSyncTimer = null;
    }
    this.cloudPushing = true;
    this.pendingCloudPush = false;
    try {
      const ok = await this.platform.saveCloudSave(this.buildCloudEnvelope());
      if (ok) {
        this.lastCloudPushTs = Date.now();
      } else {
        this.pendingCloudPush = true;
      }
      return ok;
    } catch {
      this.pendingCloudPush = true;
      return false;
    } finally {
      this.cloudPushing = false;
      if (this.pendingCloudPush && Date.now() - this.lastCloudPushTs >= CLOUD_CONFIG.minSyncIntervalMs) {
        this.scheduleCloudPush(false);
      }
    }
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
    if (this.data.shopDailyDateKey !== today) {
      this.data.shopDailyDateKey = today;
      this.data.shopDailyBought = {};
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
    const realmGrowth = 1 + this.data.realmIndex * 0.45;
    const cult = Math.round(q.rewardCultivation * mult * realmGrowth);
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
    return Math.min(1500, tens + 1);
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
    const realmGrowth = 1 + this.data.realmIndex * 0.45;
    const scaledCultivation = Math.round(reward.cultivation * realmGrowth);
    this.data.lastSignDate = SeededRng.getTodayKey();
    this.data.signTotalDays += 1;
    this.data.cultivation += scaledCultivation;
    this.data.bonusBrushPool += reward.bonusBrush;
    this.persist();
    return { ...reward, cultivation: scaledCultivation };
  }

  /** v4.2 本命仙法：查询重数、当前境界可研习上限、解锁/升重 */
  getSpellLevel(id: SpellId): number {
    return Math.max(0, this.data.spells?.[id] ?? 0);
  }

  getSpellLevelCap(): number {
    const realmCap = getRealmStage(this.data.realmIndex).talentCap;
    return Math.min(PROGRESSION_CONFIG.maxSpellLevel, Math.max(3, Math.floor(realmCap * 0.42)));
  }

  upgradeSpell(id: SpellId): 'ok' | 'locked_realm' | 'max_level' | 'no_cultivation' {
    const cfg = IMMORTAL_SPELLS_MAP[id];
    const curLv = this.getSpellLevel(id);
    if (curLv === 0 && this.data.realmIndex < cfg.unlockRealmIndex) return 'locked_realm';
    const cap = this.getSpellLevelCap();
    if (curLv >= cap) return 'max_level';
    const cost = getSpellUpgradeCost(id, curLv);
    if (this.data.cultivation < cost) return 'no_cultivation';
    this.data.cultivation -= cost;
    this.data.spells[id] = curLv + 1;
    this.persist();
    return 'ok';
  }

  /** v4.2 1v1 万仙论道四档匹配难度 */
  getPvpDifficultyConfig(): PvpDifficultyConfig {
    return getPvpDifficultyConfig(this.data.pvpDifficulty);
  }

  setPvpDifficulty(id: PvpDifficultyId): boolean {
    const cfg = getPvpDifficultyConfig(id);
    if (this.data.realmIndex < cfg.unlockRealmIndex) return false;
    this.data.pvpDifficulty = id;
    this.persist();
    return true;
  }

  /** v4.2 太荒手动降关选择（1 ~ taihuangStage，0 表示默认挑战当前最高关） */
  getTaihuangStartStage(): number {
    const maxUnlocked = Math.max(1, Math.min(PROGRESSION_CONFIG.maxStage, this.data.taihuangStage));
    if (this.data.taihuangSelectedStage <= 0) return maxUnlocked;
    return Math.max(1, Math.min(maxUnlocked, this.data.taihuangSelectedStage));
  }

  setTaihuangSelectedStage(stage: number): void {
    const maxUnlocked = Math.max(1, Math.min(PROGRESSION_CONFIG.maxStage, this.data.taihuangStage));
    this.data.taihuangSelectedStage = stage <= 0 || stage >= maxUnlocked ? 0 : Math.max(1, Math.min(maxUnlocked, stage));
    this.persist();
  }

  /** 每日万宝仙阁剩余限购次数（老商品永不涨价，防后期无限囤道具破坏策略） */
  getRemainingDailyShopBuy(itemId: ShopItemId): number {
    this.ensureDailyCyclesFresh();
    const bought = this.data.shopDailyBought?.[itemId] ?? 0;
    return Math.max(0, PROGRESSION_CONFIG.maxDailyShopPurchasePerItem - bought);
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

  buyShopItem(itemId: ShopItemId): 'ok' | 'locked_realm' | 'max_stack' | 'no_cultivation' | 'daily_limit' {
    this.ensureDailyCyclesFresh();
    const cfg = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!cfg) return 'max_stack';
    if (this.data.realmIndex < (cfg.unlockRealmIndex ?? 0)) return 'locked_realm';
    if (this.getRemainingDailyShopBuy(itemId) <= 0) return 'daily_limit';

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
    this.data.shopDailyBought[itemId] = (this.data.shopDailyBought[itemId] ?? 0) + 1;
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

  setRegionCode(code: string): void {
    this.data.regionCode = code;
    this.persist(true);
  }

  consumePreRunShopBuffs(): {
    extraBrushes: number;
    hasDaoSeed: boolean;
    hasFurnacePill: boolean;
    hasUnlockGrid: boolean;
    extraAegis: number;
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
    let hasUnlockGrid = false;
    if ((this.data.shopItems.item_unlock_grid ?? 0) > 0) {
      this.data.shopItems.item_unlock_grid -= 1;
      hasUnlockGrid = true;
    }
    let extraAegis = 0;
    if ((this.data.shopItems.item_extra_aegis ?? 0) > 0) {
      this.data.shopItems.item_extra_aegis -= 1;
      extraAegis = 1;
    }
    this.persist();
    return { extraBrushes, hasDaoSeed, hasFurnacePill, hasUnlockGrid, extraAegis };
  }

  consumeAscendStone(): boolean {
    const cnt = this.data.shopItems.item_ascend_stone ?? 0;
    if (cnt <= 0) return false;
    this.data.shopItems.item_ascend_stone = cnt - 1;
    this.persist();
    return true;
  }

  getAscendStoneCount(): number {
    return this.data.shopItems.item_ascend_stone ?? 0;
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
        // v4.2 冲阶分层锁：简单/普通/困难各自可冲至对应阶数上限；超上限仍可获胜拿全额修为但需切高难度方能继续冲榜！
        const pvpDiff = this.getPvpDifficultyConfig();
        if (reachedWave < pvpDiff.maxRankAdvanceStage) {
          this.data.pvpStage = Math.min(
            PROGRESSION_CONFIG.maxStage,
            Math.max(this.data.pvpStage, reachedWave + 1)
          );
        }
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

    // v4.2 修为经济防通胀曲线：大道造化边际平滑封顶 2.4x + 高关对数平滑，1000 关高难控制在 3~8 万修为
    const wudaoLv = this.data.talents.wudao ?? 0;
    const wudaoBonus = 1 + Math.min(1.4, Math.sqrt(wudaoLv) * 0.2);
    const diffMult = this.getActiveDifficultyConfig().cultivationMult;
    const modeMult =
      mode === 'endless_tower'
        ? 1.25 * diffMult
        : mode === 'pvp_duel'
          ? (pvpWon ? 1.45 : 0.65) * extraMult
          : mode === 'taihuang_num'
            ? 1.25 * diffMult * extraMult
            : 1.0 * diffMult;

    const effWave = Math.max(1, reachedWave);
    const baseGain =
      mode === 'pvp_duel'
        ? 34 + effWave * 6.5 + Math.pow(effWave, 0.86) * 14
        : 16 + effWave * 4.8 + Math.pow(effWave, 0.82) * 12;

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
      Math.max(this.data.bestWave, this.data.bestEndlessWave),
      this.data.realmIndex,
      this.data.dailyBestMap[today] ?? 0,
      Math.max(this.data.bestTaihuangWave, this.data.taihuangStage - 1),
      Math.max(0, this.data.pvpStage - 1)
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
