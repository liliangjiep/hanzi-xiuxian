export interface OffscreenSurfaceResult {
  canvas: HTMLCanvasElement | OffscreenCanvas | any;
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | any;
}

export interface SharePayload {
  title: string;
  query?: string;
  posterCanvas?: HTMLCanvasElement | any;
}

/** 云端存档信封结构（存储在微信云开发数据库 hx_player_saves 集合） */
export interface CloudSaveEnvelope {
  saveData: Record<string, any>;
  saveRevision: number;
  updatedAt: number;
  /** 便于云数据库控制台直观查看与天骄榜索引的摘要字段 */
  summary: {
    bestWaveOverall: number;
    endlessWave?: number;
    taihuangWave?: number;
    pvpWave?: number;
    realmIndex: number;
    cultivation: number;
    dailyWave: number;
    dailyDateKey: string;
    regionCode?: string;
  };
  openidTag?: string;
}

/** 云端全服真实道友排行摘要 */
export interface CloudRankPeer {
  id: string;
  name: string;
  sect: string;
  regionCode?: string;
  realmIdx: number;
  bestWave: number;
  taihuangWave?: number;
  pvpWave?: number;
  dailyWave: number;
  dailyDateKey: string;
}

export type CloudSyncStatus = 'disabled' | 'syncing' | 'synced' | 'offline';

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
  /** 同步五大模式成绩至微信开放数据域云托管 */
  reportCloudRank?(
    endlessWave: number,
    realmIndex: number,
    dailyWave: number,
    taihuangWave?: number,
    pvpWave?: number
  ): void;
  /** 微信云开发（CloudBase）：拉取当前微信号云端仙籍存档 */
  loadCloudSave?(): Promise<CloudSaveEnvelope | null>;
  /** 微信云开发（CloudBase）：保存当前微信号仙籍存档至云端 */
  saveCloudSave?(envelope: CloudSaveEnvelope): Promise<boolean>;
  /** 微信云开发（CloudBase）：拉取全服/同省真实玩家天骄榜前 20 名 */
  fetchCloudPeers?(
    tab: 'endless' | 'taihuang' | 'pvp' | 'realm' | 'daily',
    todayKey: string,
    regionCode?: string
  ): Promise<CloudRankPeer[]>;
  /** 查询当前云存档连接状态 */
  getCloudStatus?(): CloudSyncStatus;
  /** V2 流量主激励视频底层接口 */
  showRewardedVideoAd(adUnitId: string): Promise<boolean>;
}
