import { IPlatformAdapter, OffscreenSurfaceResult, SharePayload } from './IPlatformAdapter';

declare const wx: any;

export class WechatAdapter implements IPlatformAdapter {
  readonly platformName = 'wechat' as const;

  constructor() {
    this.initShareMenu();
  }

  private initShareMenu(): void {
    if (typeof wx === 'undefined') return;
    try {
      wx.showShareMenu?.({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      });
      wx.onShareAppMessage?.(() => ({
        title: '一字成阵，万剑归宗！看看你能护住丹炉几重天劫？',
        imageUrl: 'assets/share_card.webp'
      }));
      wx.onShareTimeline?.(() => ({
        title: '汉字修仙：护炉成仙 · 宋代水墨合成塔防',
        imageUrl: 'assets/share_card.webp'
      }));
    } catch {
      // ignore
    }
  }

  getStorage(key: string): string | null {
    try {
      const val = wx.getStorageSync(key);
      return val ? String(val) : null;
    } catch {
      return null;
    }
  }

  setStorage(key: string, value: string): void {
    try {
      wx.setStorageSync(key, value);
    } catch {
      // ignore
    }
  }

  removeStorage(key: string): void {
    try {
      wx.removeStorageSync(key);
    } catch {
      // ignore
    }
  }

  vibrateShort(type: 'light' | 'medium' | 'heavy' = 'light'): void {
    try {
      wx.vibrateShort?.({ type });
    } catch {
      // ignore
    }
  }

  createOffscreenSurface(width: number, height: number): OffscreenSurfaceResult {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    try {
      if (typeof wx.createOffscreenCanvas === 'function') {
        const oc = wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
        const ctx = oc?.getContext?.('2d');
        if (oc && ctx) {
          oc.width = w;
          oc.height = h;
          return { canvas: oc, ctx };
        }
      }
    } catch {
      // iOS 老机型兼容降级到 wx.createCanvas
    }
    const c = wx.createCanvas();
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    return { canvas: c, ctx };
  }

  onHide(cb: () => void): void {
    wx.onHide?.(cb);
  }

  onShow(cb: () => void): void {
    wx.onShow?.(cb);
  }

  async shareContent(payload: SharePayload): Promise<boolean> {
    if (typeof wx === 'undefined') return false;
    try {
      let imageUrl = 'assets/share_card.webp';
      if (payload.posterCanvas && typeof payload.posterCanvas.toTempFilePathSync === 'function') {
        imageUrl = payload.posterCanvas.toTempFilePathSync({
          fileType: 'jpg',
          quality: 0.86
        });
      }
      wx.shareAppMessage?.({
        title: payload.title,
        imageUrl,
        query: payload.query ?? ''
      });
      return true;
    } catch {
      return false;
    }
  }

  reportCloudRank(endlessWave: number, realmIndex: number, dailyWave: number): void {
    if (typeof wx === 'undefined' || !wx.setUserCloudStorage) return;
    try {
      wx.setUserCloudStorage({
        KVDataList: [
          { key: 'endless_wave', value: String(endlessWave) },
          { key: 'realm_index', value: String(realmIndex) },
          { key: 'daily_wave', value: String(dailyWave) }
        ]
      });
    } catch {
      // ignore
    }
  }

  async showRewardedVideoAd(adUnitId: string): Promise<boolean> {
    if (typeof wx === 'undefined' || !wx.createRewardedVideoAd || !adUnitId) return false;
    return new Promise((resolve) => {
      try {
        const videoAd = wx.createRewardedVideoAd({ adUnitId });
        const onClose = (res: any) => {
          videoAd.offClose?.(onClose);
          resolve(Boolean(!res || res.isEnded));
        };
        videoAd.onClose?.(onClose);
        videoAd.onError?.(() => {
          videoAd.offClose?.(onClose);
          resolve(false);
        });
        videoAd
          .show()
          .catch(() => videoAd.load().then(() => videoAd.show()))
          .catch(() => resolve(false));
      } catch {
        resolve(false);
      }
    });
  }
}
