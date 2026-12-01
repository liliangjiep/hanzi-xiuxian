import { BALANCE_CONSTANTS } from '../config/featureFlags';
import { SECT_TALENTS, TalentDefinition } from '../data/talents';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { SeededRng } from './rng';
import { BattleSnapshot } from './types';

const SAVE_KEY = 'hx_player_save_v2';
const SNAPSHOT_KEY = 'hx_battle_snapshot_v2';

export interface PlayerSaveData {
  cultivation: number; // 修为点
  bestWave: number;
  dailyBestMap: Record<string, number>; // YYYYMMDD -> 最高波次
  lastDailyLoginRewardDate: string; // #09 每日首次登录发放 50 修为记录
  tutorialCompleted: boolean; // 是否已完成首次新手实操引导
  talents: Record<'juling' | 'hulu' | 'zaohua' | 'jianxin', number>;
  unlockedChars: string[];
  unlockedIdioms: string[];
  totalRuns: number;
  totalShares: number;
  muted: boolean;
}

const DEFAULT_SAVE: PlayerSaveData = {
  cultivation: 0,
  bestWave: 0,
  dailyBestMap: {},
  lastDailyLoginRewardDate: '',
  tutorialCompleted: false,
  talents: {
    juling: 0,
    hulu: 0,
    zaohua: 0,
    jianxin: 0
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
    if (!raw) return structuredCloneFallback(DEFAULT_SAVE);
    try {
      const parsed = JSON.parse(raw);
      return {
        ...structuredCloneFallback(DEFAULT_SAVE),
        ...parsed,
        talents: {
          ...DEFAULT_SAVE.talents,
          ...(parsed.talents ?? {})
        }
      };
    } catch {
      return structuredCloneFallback(DEFAULT_SAVE);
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

  /** #09 锁定：每日首次登录发放 50 修为点（与分享彻底解耦，100% 微信提审合规） */
  claimDailyLoginBonusIfEligible(): number {
    const today = SeededRng.getTodayKey();
    if (this.data.lastDailyLoginRewardDate === today) return 0;
    this.data.lastDailyLoginRewardDate = today;
    this.data.cultivation += BALANCE_CONSTANTS.DAILY_LOGIN_CULTIVATION;
    this.persist();
    return BALANCE_CONSTANTS.DAILY_LOGIN_CULTIVATION;
  }

  getTalentUpgradeCost(def: TalentDefinition): number {
    const lv = this.data.talents[def.id] ?? 0;
    return def.baseCost + lv * def.costStep;
  }

  upgradeTalent(id: 'juling' | 'hulu' | 'zaohua' | 'jianxin'): boolean {
    const def = SECT_TALENTS.find((t) => t.id === id);
    if (!def) return false;
    const lv = this.data.talents[id] ?? 0;
    if (lv >= def.maxLevel) return false;
    const cost = this.getTalentUpgradeCost(def);
    if (this.data.cultivation < cost) return false;
    this.data.cultivation -= cost;
    this.data.talents[id] = lv + 1;
    this.persist();
    return true;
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

  recordRunEnd(waveReached: number, isDailySeed: boolean): number {
    this.data.totalRuns += 1;
    if (waveReached > this.data.bestWave) {
      this.data.bestWave = waveReached;
    }
    if (isDailySeed) {
      const today = SeededRng.getTodayKey();
      const prev = this.data.dailyBestMap[today] ?? 0;
      if (waveReached > prev) {
        this.data.dailyBestMap[today] = waveReached;
      }
    }
    const earned = Math.max(12, Math.round(waveReached * 8 + Math.pow(waveReached, 1.35) * 2));
    this.data.cultivation += earned;
    this.persist();
    return earned;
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

function structuredCloneFallback<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}
