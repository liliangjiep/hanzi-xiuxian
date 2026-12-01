import { FEATURE_FLAGS } from '../config/featureFlags';
import { AdSlotId } from '../core/types';
import { IPlatformAdapter } from './IPlatformAdapter';

/**
 * 微信流量主激励视频广告位 ID 映射表
 * 一期流量主未开通时保持 enableAds = false，不弹任何广告，福利位自动切换为「宗门每日限免赐福 / 道友传书」；
 * 二期流量主开通后：在微信后台新建激励视频广告位，将 adUnitId 粘贴至下方并将 featureFlags.enableAds 改为 true 即可一键变现！
 */
export const AD_UNIT_IDS: Record<AdSlotId, string> = {
  /** 仙缘三选一：全都要 / 免费额外重绘词条 */
  RELIC_TAKE_ALL: '',
  /** 开局仙鹤赐福：额外获赠高阶灵字种子 */
  BLESS_HIGH_TIER: '',
  /** 局内仙鹤紧急空投灵石包（不挡界面，自愿点击领灵石救场） */
  BOSS_SPIRIT_PACK: '',
  /** 绝境护宗复活（丹炉/山门破损时满状态清场复活） */
  REVIVE_FURNACE: '',
  /** 三大模式结算：修为双倍加持（核心高收益激励位） */
  DOUBLE_CULTIVATION: '',
  /** 万宝仙阁：每日仙尊秘匣额外加领（神雷符+灵笔） */
  SHOP_DAILY_GIFT: '',
  /** 每日宗门悬赏令：悬赏修为双倍领取 / 刷新高星悬赏 */
  BOUNTY_BONUS: ''
};

/**
 * 双回调商业化广告与一期福利预留管理器
 */
export class AdManager {
  constructor(private readonly platform: IPlatformAdapter) {}

  isEnabled(): boolean {
    return FEATURE_FLAGS.enableAds || FEATURE_FLAGS.mockAdsGrantInDev;
  }

  /** 返回当前按钮应展示的前缀角标文案（一期显示「仙缘赐福」，流量主开启后自动显示「看视频领」） */
  getWelfareBadgeText(phase1FreeText = '仙宗赐福'): string {
    return this.isEnabled() ? '看视频领' : phase1FreeText;
  }

  async reward(
    slot: AdSlotId,
    onGranted: () => void,
    onFallback?: () => void
  ): Promise<boolean> {
    if (FEATURE_FLAGS.mockAdsGrantInDev) {
      onGranted();
      return true;
    }

    if (!FEATURE_FLAGS.enableAds) {
      onFallback?.();
      return false;
    }

    const unitId = AD_UNIT_IDS[slot];
    const ok = await this.platform.showRewardedVideoAd(unitId);
    if (ok) {
      onGranted();
      return true;
    }
    onFallback?.();
    return false;
  }
}
