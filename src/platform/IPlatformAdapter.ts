export interface OffscreenSurfaceResult {
  canvas: HTMLCanvasElement | OffscreenCanvas | any;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | any;
}

export interface SharePayload {
  title: string;
  query?: string;
  posterCanvas?: HTMLCanvasElement | any;
}

/**
 * 多端统一平台适配接口（严格隔离 window / wx.* 直接调用）
 */
export interface IPlatformAdapter {
  readonly platformName: 'web' | 'wechat';
  getStorage(key: string): string | null;
  setStorage(key: string, value: string): void;
  removeStorage(key: string): void;
  vibrateShort(type?: 'light' | 'medium' | 'heavy'): void;
  /** #12 屏蔽 H5 OffscreenCanvas 与微信 createOffscreenCanvas 差异 */
  createOffscreenSurface(width: number, height: number): OffscreenSurfaceResult;
  onHide(cb: () => void): void;
  onShow(cb: () => void): void;
  /** #09 纯内容分享（微信拉起好友转发卡片/战报图，H5 自动导出战报 PNG） */
  shareContent(payload: SharePayload): Promise<boolean>;
  /** 同步最高无尽层数与境界至微信开放数据域云托管 */
  reportCloudRank?(endlessWave: number, realmIndex: number, dailyWave: number): void;
  /** V2 流量主激励视频底层接口 */
  showRewardedVideoAd(adUnitId: string): Promise<boolean>;
}
