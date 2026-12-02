// 汉字修仙：护炉成仙 - 微信云开发（CloudBase）仙籍同步与天骄榜云函数
const cloud = require('wx-server-sdk');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV
});

const db = cloud.database();
const COLLECTION_NAME = 'hx_player_saves';

let collectionEnsured = false;

/** 首次调用时自动创建 hx_player_saves 集合（已存在则静默忽略） */
async function ensureCollection() {
  if (collectionEnsured) return;
  try {
    await db.createCollection(COLLECTION_NAME);
  } catch (e) {
    // 集合已存在时忽略错误
  }
  collectionEnsured = true;
}

/** 根据微信号尾缀生成修仙门派称号，保护玩家隐私同时增强排行榜沉浸感 */
const SECT_POOL = [
  '青云剑宗',
  '紫霄仙宫',
  '蜀山剑冢',
  '北冥寒宫',
  '离火神殿',
  '昆仑玉虚',
  '太白剑派',
  '瑶池仙宗'
];

function hashCode(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

exports.main = async (event) => {
  await ensureCollection();

  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;
  if (!openid) {
    return { ok: false, error: 'NO_OPENID' };
  }

  const col = db.collection(COLLECTION_NAME);
  const action = event && event.action ? event.action : 'load';
  const openidTag = openid.slice(-4).toUpperCase();

  // 1. 读取当前微信号云端仙籍
  if (action === 'load') {
    try {
      const docRes = await col.doc(openid).get();
      if (docRes && docRes.data) {
        return {
          ok: true,
          record: {
            saveData: docRes.data.saveData,
            saveRevision: docRes.data.saveRevision || 0,
            updatedAt: docRes.data.updatedAt || 0,
            summary: docRes.data.summary || {},
            openidTag
          }
        };
      }
    } catch (e) {
      // 文档尚未创建，继续尝试兼容查询直连模式遗留记录
    }

    try {
      const legacy = await col
        .where({ _openid: openid })
        .orderBy('updatedAt', 'desc')
        .limit(1)
        .get();
      const first = legacy && legacy.data && legacy.data[0];
      if (first && first.saveData) {
        return {
          ok: true,
          record: {
            saveData: first.saveData,
            saveRevision: first.saveRevision || 0,
            updatedAt: first.updatedAt || 0,
            summary: first.summary || {},
            openidTag
          }
        };
      }
    } catch (e) {
      // ignore
    }

    return { ok: true, record: null };
  }

  // 2. 写入/覆盖当前微信号云端仙籍（以 OPENID 为唯一文档 _id，杜绝重复建档）
  if (action === 'save') {
    const envelope = event.envelope;
    if (!envelope || typeof envelope.saveData !== 'object') {
      return { ok: false, error: 'INVALID_PAYLOAD' };
    }

    const summary = envelope.summary || {};
    const safeSummary = {
      bestWaveOverall: Math.max(0, Number(summary.bestWaveOverall) || 0),
      endlessWave: Math.max(0, Number(summary.endlessWave || summary.bestWaveOverall) || 0),
      taihuangWave: Math.max(0, Number(summary.taihuangWave) || 0),
      pvpWave: Math.max(0, Number(summary.pvpWave) || 0),
      realmIndex: Math.max(0, Math.min(17, Number(summary.realmIndex) || 0)),
      cultivation: Math.max(0, Number(summary.cultivation) || 0),
      dailyWave: Math.max(0, Number(summary.dailyWave) || 0),
      dailyDateKey: String(summary.dailyDateKey || ''),
      regionCode: String(summary.regionCode || 'lingnan')
    };

    const now = Date.now();
    await col.doc(openid).set({
      data: {
        _openid: openid,
        openidTag,
        saveData: envelope.saveData,
        saveRevision: Number(envelope.saveRevision) || 1,
        updatedAt: now,
        summary: safeSummary,
        // 扁平化排序索引字段，加速全服/本省五大排行榜检索
        idxBestWave: safeSummary.endlessWave,
        idxTaihuangWave: safeSummary.taihuangWave,
        idxPvpWave: safeSummary.pvpWave,
        idxRealmScore: safeSummary.realmIndex * 10000 + safeSummary.bestWaveOverall,
        idxDailyKey: safeSummary.dailyDateKey,
        idxDailyWave: safeSummary.dailyWave,
        idxRegionCode: safeSummary.regionCode
      }
    });

    return { ok: true, updatedAt: now, openidTag };
  }

  // 3. 拉取全服或指定九州地域真实玩家天骄榜前 20 名（脱敏返回，不含私密 saveData）
  if (action === 'leaderboard') {
    const tab = event.tab || 'endless';
    const todayKey = String(event.todayKey || '');
    const regionCode = event.regionCode ? String(event.regionCode) : '';
    const whereCond = {};
    if (regionCode) {
      whereCond.idxRegionCode = regionCode;
    }
    if (tab === 'daily' && todayKey) {
      whereCond.idxDailyKey = todayKey;
    }

    let query = Object.keys(whereCond).length > 0 ? col.where(whereCond) : col;
    if (tab === 'daily' && todayKey) {
      query = query.orderBy('idxDailyWave', 'desc');
    } else if (tab === 'taihuang') {
      query = query.orderBy('idxTaihuangWave', 'desc');
    } else if (tab === 'pvp') {
      query = query.orderBy('idxPvpWave', 'desc');
    } else if (tab === 'realm') {
      query = query.orderBy('idxRealmScore', 'desc');
    } else {
      query = query.orderBy('idxBestWave', 'desc');
    }

    const listRes = await query
      .field({
        _openid: true,
        openidTag: true,
        summary: true
      })
      .limit(20)
      .get();

    const rows = (listRes && listRes.data) || [];
    const peers = [];
    for (const r of rows) {
      const rowOpenid = r._openid || r._id || '';
      if (!rowOpenid || rowOpenid === openid) continue;
      const tag = r.openidTag || String(rowOpenid).slice(-4).toUpperCase();
      const s = r.summary || {};
      const sect = SECT_POOL[hashCode(String(rowOpenid)) % SECT_POOL.length];
      peers.push({
        id: tag,
        name: `道友·${tag}`,
        sect,
        regionCode: String(s.regionCode || 'lingnan'),
        realmIdx: Number(s.realmIndex) || 0,
        bestWave: Number(s.endlessWave || s.bestWaveOverall) || 0,
        taihuangWave: Number(s.taihuangWave) || 0,
        pvpWave: Number(s.pvpWave) || 0,
        dailyWave: Number(s.dailyWave) || 0,
        dailyDateKey: String(s.dailyDateKey || '')
      });
    }

    return { ok: true, peers };
  }

  return { ok: false, error: 'UNKNOWN_ACTION' };
};
