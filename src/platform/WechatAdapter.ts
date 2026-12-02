import { CLOUD_CONFIG, FEATURE_FLAGS } from '../config/featureFlags';
import {
  CloudRankPeer,
  CloudSaveEnvelope,
  CloudSyncStatus,
  IPlatformAdapter,
  OffscreenSurfaceResult,
  SharePayload
} from './IPlatformAdapter';

declare const wx: any;

const CLOUD_DOC_ID_KEY = 'hx_cloud_doc_id_v1';

export class WechatAdapter implements IPlatformAdapter {
  readonly platformName = 'wechat' as const;

  private cloudReady = false;
  private cloudStatus: CloudSyncStatus = 'disabled';
  /** 云函数是否可用：null=未探测，true=已部署可用，false=未部署自动降级直连云数据库 */
  private cloudFnAvailable: boolean | null = null;
  private cachedDocId: string | null = null;

  constructor() {
    this.initShareMenu();
    this.initCloudBase();
  }

  private initCloudBase(): void {
    if (!FEATURE_FLAGS.enableCloudSync) {
      this.cloudStatus = 'disabled';
      return;
    }
    if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.init !== 'function') {
      this.cloudStatus = 'disabled';
      return;
    }
    try {
      const envOption =
        CLOUD_CONFIG.cloudEnvId.trim() || wx.cloud.DYNAMIC_CURRENT_ENV || undefined;
      wx.cloud.init({
        ...(envOption ? { env: envOption } : {}),
        traceUser: true
      });
      this.cachedDocId = this.getStorage(CLOUD_DOC_ID_KEY);
      this.cloudReady = true;
      this.cloudStatus = 'syncing';
    } catch {
      this.cloudReady = false;
      this.cloudStatus = 'disabled';
    }
  }

  getCloudStatus(): CloudSyncStatus {
    return this.cloudStatus;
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

  reportCloudRank(
    endlessWave: number,
    realmIndex: number,
    dailyWave: number,
    taihuangWave = 0,
    pvpWave = 0
  ): void {
    if (typeof wx === 'undefined' || !wx.setUserCloudStorage) return;
    try {
      wx.setUserCloudStorage({
        KVDataList: [
          { key: 'endless_wave', value: String(endlessWave) },
          { key: 'taihuang_wave', value: String(taihuangWave) },
          { key: 'pvp_wave', value: String(pvpWave) },
          { key: 'realm_index', value: String(realmIndex) },
          { key: 'daily_wave', value: String(dailyWave) }
        ]
      });
    } catch {
      // ignore
    }
  }

  async loadCloudSave(): Promise<CloudSaveEnvelope | null> {
    if (!this.cloudReady) return null;
    this.cloudStatus = 'syncing';

    // 优先尝试云函数模式（以真实 OPENID 作为唯一主键，无惧集合权限变更）
    if (this.cloudFnAvailable !== false && typeof wx.cloud?.callFunction === 'function') {
      try {
        const res = await wx.cloud.callFunction({
          name: CLOUD_CONFIG.cloudFunctionName,
          data: { action: 'load' }
        });
        const result = res?.result;
        if (result && result.ok) {
          this.cloudFnAvailable = true;
          this.cloudStatus = 'synced';
          return (result.record as CloudSaveEnvelope) ?? null;
        }
      } catch (err: any) {
        const msg = String(err?.errMsg ?? err?.message ?? '');
        if (
          msg.includes('-501000') ||
          msg.includes('FunctionName') ||
          msg.includes('not found')
        ) {
          this.cloudFnAvailable = false;
        }
      }
    }

    // 自动降级：前端直连微信云数据库（只需在云开发控制台创建 hx_player_saves 集合，默认权限“仅创建者可读写”）
    try {
      const db = wx.cloud.database();
      const col = db.collection(CLOUD_CONFIG.collectionName);
      const res = await col.orderBy('updatedAt', 'desc').limit(1).get();
      const doc = res?.data?.[0];
      this.cloudStatus = 'synced';
      if (!doc || !doc.saveData) return null;
      if (doc._id) {
        this.cachedDocId = String(doc._id);
        this.setStorage(CLOUD_DOC_ID_KEY, this.cachedDocId);
      }
      return {
        saveData: doc.saveData,
        saveRevision: Number(doc.saveRevision ?? 0),
        updatedAt: Number(doc.updatedAt ?? 0),
        summary: doc.summary ?? {
          bestWaveOverall: 0,
          realmIndex: 0,
          cultivation: 0,
          dailyWave: 0,
          dailyDateKey: ''
        },
        openidTag: doc._openid ? String(doc._openid).slice(-4) : undefined
      };
    } catch {
      this.cloudStatus = 'offline';
      return null;
    }
  }

  async saveCloudSave(envelope: CloudSaveEnvelope): Promise<boolean> {
    if (!this.cloudReady) return false;
    this.cloudStatus = 'syncing';

    // 1. 若云函数可用，走云函数原子覆盖（_id = OPENID，单人严格唯一记录）
    if (this.cloudFnAvailable !== false && typeof wx.cloud?.callFunction === 'function') {
      try {
        const res = await wx.cloud.callFunction({
          name: CLOUD_CONFIG.cloudFunctionName,
          data: {
            action: 'save',
            envelope
          }
        });
        if (res?.result?.ok) {
          this.cloudFnAvailable = true;
          this.cloudStatus = 'synced';
          return true;
        }
      } catch (err: any) {
        const msg = String(err?.errMsg ?? err?.message ?? '');
        if (
          msg.includes('-501000') ||
          msg.includes('FunctionName') ||
          msg.includes('not found')
        ) {
          this.cloudFnAvailable = false;
        }
      }
    }

    // 2. 前端直连云数据库写入（使用 _.set 原子替换嵌套存档对象，避免旧数组/字典残留）
    try {
      const db = wx.cloud.database();
      const _ = db.command;
      const col = db.collection(CLOUD_CONFIG.collectionName);

      if (!this.cachedDocId) {
        const existing = await col.orderBy('updatedAt', 'desc').limit(1).get();
        if (existing?.data?.[0]?._id) {
          this.cachedDocId = String(existing.data[0]._id);
          this.setStorage(CLOUD_DOC_ID_KEY, this.cachedDocId);
        }
      }

      if (this.cachedDocId) {
        try {
          await col.doc(this.cachedDocId).update({
            data: {
              saveData: _.set(envelope.saveData),
              saveRevision: envelope.saveRevision,
              updatedAt: envelope.updatedAt,
              summary: _.set(envelope.summary)
            }
          });
          this.cloudStatus = 'synced';
          return true;
        } catch {
          // 若原记录在控制台被手动删除，清空缓存 ID 重新新增
          this.cachedDocId = null;
          this.removeStorage(CLOUD_DOC_ID_KEY);
        }
      }

      const addRes = await col.add({
        data: {
          saveData: envelope.saveData,
          saveRevision: envelope.saveRevision,
          updatedAt: envelope.updatedAt,
          summary: envelope.summary
        }
      });
      if (addRes?._id) {
        this.cachedDocId = String(addRes._id);
        this.setStorage(CLOUD_DOC_ID_KEY, this.cachedDocId);
      }
      this.cloudStatus = 'synced';
      return true;
    } catch {
      this.cloudStatus = 'offline';
      return false;
    }
  }

  async fetchCloudPeers(
    tab: 'endless' | 'taihuang' | 'pvp' | 'realm' | 'daily',
    todayKey: string,
    regionCode?: string
  ): Promise<CloudRankPeer[]> {
    if (!this.cloudReady) return [];
    // 全服/地区榜单跨用户查询需通过云函数进行（保护玩家私密存档字段不暴露给其他客户端）
    if (this.cloudFnAvailable === false || typeof wx.cloud?.callFunction !== 'function') {
      return [];
    }
    try {
      const res = await wx.cloud.callFunction({
        name: CLOUD_CONFIG.cloudFunctionName,
        data: {
          action: 'leaderboard',
          tab,
          todayKey,
          regionCode
        }
      });
      if (res?.result?.ok && Array.isArray(res.result.peers)) {
        this.cloudFnAvailable = true;
        return res.result.peers as CloudRankPeer[];
      }
    } catch {
      // 未部署云函数时静默回退至本地仙榜
    }
    return [];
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
