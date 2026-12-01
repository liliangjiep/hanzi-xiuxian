import { BALANCE_CONSTANTS } from '../config/featureFlags';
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
  cultivation: number;
  realmIndex: number; // 0..17 对应炼气 -> 道祖 18 重境界
  bestWave: number; // 主线最高关卡
  bestEndlessWave: number; // 万劫无尽天梯最高层数
  dailyBestMap: Record<string, number>;
  lastDailyLoginRewardDate: string;
  // 七日轮回签到存档
  signTotalDays: number;
  lastSignDate: string;
  bonusBrushPool: number; // 签到赠送的额外开局灵笔储备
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
  dailyBestMap: {},
  lastDailyLoginRewardDate: '',
  signTotalDays: 0,
  lastSignDate: '',
  bonusBrushPool: 0,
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

  /** 最高历史通关层数（主线与无尽取高） */
  getHighestWaveOverall(): number {
    return Math.max(this.data.bestWave, this.data.bestEndlessWave);
  }

  /** 主线已解锁的最高整十关传送阵锚点（如打过 34 关，可选择直接从 31 关带资进组） */
  getUnlockedChapterStartWave(): number {
    const tens = Math.floor(this.data.bestWave / 10) * 10;
    if (tens < 10) return 1;
    return tens + 1;
  }

  /** 今日七日仙缘签到是否可领 */
  canSignToday(): boolean {
    return this.data.lastSignDate !== SeededRng.getTodayKey();
  }

  /** 当前处于 7 日轮回签到的第几天 (1..7) */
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

  /** 检查是否满足下一重修仙境界渡劫突破条件 */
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

  /** 当前境界允许该道基升到的等级上限 */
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

  recordRunEnd(
    waveReached: number,
    mode: 'defense' | 'endless_tower' | 'daily_seed' | 'pvp_duel' | 'taihuang_num'
  ): number {
    this.data.totalRuns += 1;
    if (mode === 'endless_tower') {
      if (waveReached > this.data.bestEndlessWave) {
        this.data.bestEndlessWave = waveReached;
      }
    } else if (mode === 'daily_seed') {
      const today = SeededRng.getTodayKey();
      const prev = this.data.dailyBestMap[today] ?? 0;
      if (waveReached > prev) {
        this.data.dailyBestMap[today] = waveReached;
      }
    } else {
      if (waveReached > this.data.bestWave) {
        this.data.bestWave = waveReached;
      }
    }

    // 结算修为公式：叠加【悟道天书 (+6%/级)】与境界修为增幅
    const wudaoMult = 1 + (this.data.talents.wudao ?? 0) * 0.06 + this.data.realmIndex * 0.08;
    const raw = Math.max(15, waveReached * 8 + Math.pow(waveReached, 1.38) * 2.2);
    const earned = Math.round(raw * wudaoMult);
    this.data.cultivation += earned;
    this.persist();
    this.syncCloudLeaderboard();
    return earned;
  }

  syncCloudLeaderboard(): void {
    const today = SeededRng.getTodayKey();
    this.platform.reportCloudRank?.(
      Math.max(this.data.bestEndlessWave, this.data.bestWave),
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
