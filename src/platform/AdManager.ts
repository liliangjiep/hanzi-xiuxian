import { FEATURE_FLAGS } from '../config/featureFlags';
import { AdSlotId } from '../core/types';
import { IPlatformAdapter } from './IPlatformAdapter';

/** 微信流量主激励视频广告位 ID 映射（V2 流量主开通后直接填入此处） */
const AD_UNIT_IDS: Record<AdSlotId, string> = {
  RELIC_TAKE_ALL: '',
  BLESS_HIGH_TIER: '',
  BOSS_SPIRIT_PACK: '',
  REVIVE_FURNACE: '',
  DOUBLE_CULTIVATION: '',
  SHOP_DAILY_GIFT: ''
};

/**
 * #13 锁定：双回调广告管理器
 * V1 enableAds=false 时 UI 彻底隐藏，调用直接走 onFallback；
 * 开发期可将 mockAdsGrantInDev=true 一键验证全部 5 个 onGranted 奖励链路。
 */
export class AdManager {
  constructor(private readonly platform: IPlatformAdapter) {}

  isEnabled(): boolean {
    return FEATURE_FLAGS.enableAds || FEATURE_FLAGS.mockAdsGrantInDev;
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
