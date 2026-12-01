import { BALANCE_CONSTANTS } from '../config/featureFlags';
import { SHOP_ITEMS, ShopItemId } from '../data/shop';
import {
  getRealmStage,
  REALM_STAGES,
  SECT_TALENTS,
  SEVEN_DAY_REWARDS,
  SignDayReward,
  TalentDefinition,
  TalentId
} from '../data/talents';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { SeededRng } from './rng';
import { BattleSnapshot } from './types';

const SAVE_KEY = 'hx_player_save_v2';
const SNAPSHOT_KEY = 'hx_battle_snapshot_v2';

export interface PlayerSaveData {
  cultivation: number; // 三模式唯一核心养成与商城通用货币【修为】
  realmIndex: number; // 0..17 炼气 -> 道祖 18 重境界
  bestWave: number; // 模式一：主线最高关卡
  bestEndlessWave: number; // 万劫无尽天梯最高层数
  pvpStage: number; // 模式二：1v1 宗门斗法当前阶位 (1 -> 100+，每10阶宗主小Boss，50/100阶仙帝大Boss)
  bestTaihuangWave: number; // 模式三：太荒灵数阵最高镇守波次
  dailyBestMap: Record<string, number>;
  lastDailyLoginRewardDate: string;
  signTotalDays: number;
  lastSignDate: string;
  bonusBrushPool: number; // 灵笔库存
  shopItems: Record<ShopItemId, number>; // 万宝仙阁购买的通用法宝库存
  lastFreeShopGiftDate: string; // 万宝仙阁每日免费福袋记录
  tutorialCompleted: boolean;
  talents: Record<TalentId, number>;
  unlockedChars: string[];
  unlockedIdioms: string[];
  totalRuns: number;
  totalShares: number;
  muted: boolean;
}

const DEFAULT_SAVE: PlayerSaveData = {
  cultivation: 0,
  realmIndex: 0,
  bestWave: 0,
  bestEndlessWave: 0,
  pvpStage: 1,
  bestTaihuangWave: 0,
  dailyBestMap: {},
  lastDailyLoginRewardDate: '',
  signTotalDays: 0,
  lastSignDate: '',
  bonusBrushPool: 0,
  shopItems: {
    item_brush: 0,
    item_thunder_talisman: 1, // 初入山门赠 1 张紫霄神雷符体验清屏救场
    item_dao_seed: 0,
    item_furnace_pill: 0
  },
  lastFreeShopGiftDate: '',
  tutorialCompleted: false,
  talents: {
    juling: 0,
    hulu: 0,
    zaohua: 0,
    danhuo: 0,
    jianxin: 0,
    tiangang: 0,
    pomo: 0,
    yanchu: 0,
    zhoutian: 0,
    wudao: 0
  },
  unlockedChars: ['jian', 'huo', 'lei', 'bing', 'feng', 'dun', 'zhen', 'ju'],
  unlockedIdioms: [],
  totalRuns: 0,
  totalShares: 0,
  muted: false
};

export class SaveSystem {
  public data: PlayerSaveData;

  constructor(private readonly platform: IPlatformAdapter) {
    this.data = this.load();
  }

  private load(): PlayerSaveData {
    const raw = this.platform.getStorage(SAVE_KEY);
    if (!raw) return cloneObj(DEFAULT_SAVE);
    try {
      const parsed = JSON.parse(raw);
      return {
        ...cloneObj(DEFAULT_SAVE),
        ...parsed,
        shopItems: {
          ...DEFAULT_SAVE.shopItems,
          ...(parsed.shopItems ?? {})
        },
        talents: {
          ...DEFAULT_SAVE.talents,
          ...(parsed.talents ?? {})
        }
      };
    } catch {
      return cloneObj(DEFAULT_SAVE);
    }
  }

  persist(): void {
    this.platform.setStorage(SAVE_KEY, JSON.stringify(this.data));
  }

  markTutorialCompleted(): void {
    if (!this.data.tutorialCompleted) {
      this.data.tutorialCompleted = true;
      this.persist();
    }
  }

  /** 三模式最高综合闯关层数（均可推进 18 重境界渡劫条件！） */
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

  /** 万宝仙阁购买法宝（消耗修为） */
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

  /** 开局自动消耗已备好的下局增益法宝（先天道种 & 护炉金钟丹） */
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
    this.persist();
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

  unlockChar(charKey: string): boolean {
    if (this.data.unlockedChars.includes(charKey)) return false;
    this.data.unlockedChars.push(charKey);
    this.persist();
    return true;
  }

  unlockIdiom(idiomId: string): boolean {
    if (this.data.unlockedIdioms.includes(idiomId)) return false;
    this.data.unlockedIdioms.push(idiomId);
    this.persist();
    return true;
  }

  /** 三模式统一产出修为结算（守炉 / 无尽 / 同题 / 1v1斗法 / 太荒灵数阵） */
  recordRunEnd(
    waveOrStageReached: number,
    mode: 'defense' | 'endless_tower' | 'daily_seed' | 'pvp_duel' | 'taihuang_num',
    pvpWon = false
  ): number {
    this.data.totalRuns += 1;
    if (mode === 'endless_tower') {
      if (waveOrStageReached > this.data.bestEndlessWave) {
        this.data.bestEndlessWave = waveOrStageReached;
      }
    } else if (mode === 'daily_seed') {
      const today = SeededRng.getTodayKey();
      const prev = this.data.dailyBestMap[today] ?? 0;
      if (waveOrStageReached > prev) {
        this.data.dailyBestMap[today] = waveOrStageReached;
      }
    } else if (mode === 'pvp_duel') {
      if (pvpWon && waveOrStageReached >= this.data.pvpStage) {
        this.data.pvpStage = waveOrStageReached + 1;
      }
    } else if (mode === 'taihuang_num') {
      if (waveOrStageReached > this.data.bestTaihuangWave) {
        this.data.bestTaihuangWave = waveOrStageReached;
      }
    } else {
      if (waveOrStageReached > this.data.bestWave) {
        this.data.bestWave = waveOrStageReached;
      }
    }

    const wudaoMult = 1 + (this.data.talents.wudao ?? 0) * 0.06 + this.data.realmIndex * 0.08;
    const baseBonus = mode === 'pvp_duel' ? (pvpWon ? 48 + waveOrStageReached * 14 : 18 + waveOrStageReached * 5) : 0;
    const raw =
      mode === 'pvp_duel'
        ? baseBonus
        : Math.max(15, waveOrStageReached * 8 + Math.pow(waveOrStageReached, 1.38) * 2.2);
    const earned = Math.round(raw * wudaoMult);
    this.data.cultivation += earned;
    this.persist();
    this.syncCloudLeaderboard();
    return earned;
  }

  syncCloudLeaderboard(): void {
    const today = SeededRng.getTodayKey();
    this.platform.reportCloudRank?.(
      this.getHighestWaveOverall(),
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
      const parsed = JSON.parse(raw) as BattleSnapshot;
      if (parsed && parsed.version === 2 && Array.isArray(parsed.cells)) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  clearBattleSnapshot(): void {
    this.platform.removeStorage(SNAPSHOT_KEY);
  }
}

function cloneObj<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}
