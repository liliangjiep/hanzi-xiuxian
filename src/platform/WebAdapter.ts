import { IPlatformAdapter, OffscreenSurfaceResult, SharePayload } from './IPlatformAdapter';

export class WebAdapter implements IPlatformAdapter {
  readonly platformName = 'web' as const;

  getStorage(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setStorage(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // 忽略隐私模式配额限制
    }
  }

  removeStorage(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }

  vibrateShort(): void {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(12);
      }
    } catch {
      // ignore
    }
  }

  createOffscreenSurface(width: number, height: number): OffscreenSurfaceResult {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (typeof OffscreenCanvas !== 'undefined') {
      const oc = new OffscreenCanvas(w, h);
      const ctx = oc.getContext('2d');
      if (ctx) return { canvas: oc, ctx };
    }
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    return { canvas: c, ctx };
  }

  onHide(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') cb();
    });
    window.addEventListener('pagehide', cb);
  }

  onShow(cb: () => void): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') cb();
    });
  }

  async shareContent(payload: SharePayload): Promise<boolean> {
    // H5 端降级为自动保存水墨战报海报到本地相册/下载
    if (payload.posterCanvas && typeof payload.posterCanvas.toDataURL === 'function') {
      try {
        const dataUrl = payload.posterCanvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `汉字修仙_水墨战报_${Date.now()}.png`;
        link.href = dataUrl;
        link.click();
        return true;
      } catch {
        // ignore
      }
    }
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${payload.title} ——《汉字修仙：护炉成仙》`);
      } catch {
        // ignore
      }
    }
    return true;
  }

  async showRewardedVideoAd(_adUnitId: string): Promise<boolean> {
    return false;
  }
}
