/**
 * 全局特性开关与锁定参数（严格对应 V2.1 最终定稿）
 */
export const FEATURE_FLAGS = {
  /** V1 流量主未开通，设为 false（UI 完全隐藏，双回调走 onFallback）；V2 开通改为 true */
  enableAds: false,
  /** 开发调试专用：设为 true 可在不接真广告时测试全部 5 个广告位的 onGranted 分支 */
  mockAdsGrantInDev: false,
  /** V1 启用微信纯内容转发（右上角分享、水墨战报海报、每日同题分享） */
  enableShare: true,
  /** #16 锁定：每日同题模式冻结局外宗门灵根加成，确保抽牌与起点一致 */
  dailySeedFreezeTalents: true,
  /** 模式二（1v1 宗门斗法人机对推）已全面启用 */
  enablePvpMode: true,
  /** 模式三（太荒灵数召唤塔防）已全面启用 */
  enableTaihuangMode: true,
  /** V1 先关闭微信云开发（0成本纯本地存档，二期开通套餐后改回 true 即可一键启用） */
  enableCloudSync: false
};

/**
 * 微信云开发（CloudBase）配置项
 * - cloudEnvId 留空 '' 时自动连接当前 AppID 默认云开发环境（wx.cloud.DYNAMIC_CURRENT_ENV）；
 *   若账号下有多个云环境，可填入具体环境 ID（形如 'cloud1-xxxxxxxx'）。
 * - wechatAppId 留空时保留 minigame/project.config.json 中已配置的 AppID。
 */
export const CLOUD_CONFIG = {
  wechatAppId: 'wxfed11bea276b9665',
  cloudEnvId: '',
  collectionName: 'hx_player_saves',
  cloudFunctionName: 'hxSyncSave',
  /** 普通操作防抖上云延迟（毫秒），合并连续点击升级/购买 */
  syncDebounceMs: 2200,
  /** 非关键节点两次上云最小间隔（毫秒），节省云数据库写配额 */
  minSyncIntervalMs: 10000
};

/** 经济与神通防反噬常量（一行即可回退） */
export const BALANCE_CONSTANTS = {
  /** #05 抽字初始消耗 */
  DRAW_COST_BASE: 20,
  /** #05 每次抽字递增消耗（回退设 0） */
  DRAW_COST_STEP: 2,
  /** #05 抽字消耗封顶 */
  DRAW_COST_MAX: 60,
  /** #05 场上全额产矿的【聚】字上限，超出部分产矿减半（回退设 99） */
  MAX_ACTIVE_JU: 3,
  /** #01 提前付费解封单格消耗 */
  UNLOCK_CELL_COST: 40,
  /** 炼丹熔炉回收返还灵石比例 */
  MELT_REFUND_RATIO: 0.8,
  /** 炼丹熔炉积攒多少次送 1 枚万能【道】字 */
  MELT_DAO_THRESHOLD: 5,
  /** #08 四字神通全局共享冷却（秒） */
  IDIOM_GLOBAL_CD: 15,
  /** #08 同时最多激活几枚四字神通印 */
  IDIOM_MAX_ACTIVE: 2,
  /** #08 四字神通对 Boss 的伤害修正系数 */
  IDIOM_BOSS_DMG_MULT: 0.5,
  /** #06 一键合凡撤销窗口（秒） */
  AUTO_MERGE_UNDO_SEC: 1.5,
  /** #09 每日首次登录奖励修为点（已与分享彻底解耦） */
  DAILY_LOGIN_CULTIVATION: 50
};
