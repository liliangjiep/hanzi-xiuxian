import { SeededRng } from '../core/rng';
import { CloudRankPeer } from '../platform/IPlatformAdapter';
import { getRealmStage } from './talents';

export type LeaderboardTab = 'endless' | 'taihuang' | 'pvp' | 'daily' | 'realm';
export type LeaderboardScope = 'friends' | 'region' | 'national';

export interface RegionOption {
  code: string;
  shortName: string;
  fullName: string;
  sectPrefix: string;
}

/** 十二九州修仙地域（免GPS隐私弹窗，玩家可一键切换家乡地域参与同省争锋） */
export const REGIONS: ReadonlyArray<RegionOption> = [
  { code: 'lingnan', shortName: '广东·岭南', fullName: '岭南罗浮境', sectPrefix: '罗浮' },
  { code: 'jiangzhe', shortName: '江浙·东海', fullName: '东海蓬莱境', sectPrefix: '蓬莱' },
  { code: 'bashu', shortName: '川渝·巴蜀', fullName: '巴蜀青城境', sectPrefix: '蜀山' },
  { code: 'jingji', shortName: '京津冀·燕赵', fullName: '紫禁燕赵境', sectPrefix: '凌霄' },
  { code: 'jingchu', shortName: '湖北·荆楚', fullName: '云梦武当境', sectPrefix: '太和' },
  { code: 'xiangnan', shortName: '湖南·潇湘', fullName: '衡岳潇湘境', sectPrefix: '祝融' },
  { code: 'qilu', shortName: '山东·齐鲁', fullName: '泰岳东皇境', sectPrefix: '岱宗' },
  { code: 'zhongyuan', shortName: '河南·中原', fullName: '嵩阳中州境', sectPrefix: '轩辕' },
  { code: 'guanzhong', shortName: '陕西·关中', fullName: '终南太华境', sectPrefix: '太华' },
  { code: 'minyue', shortName: '福建·闽越', fullName: '武夷沧海境', sectPrefix: '慢亭' },
  { code: 'sanjin', shortName: '山西·三晋', fullName: '太行五台境', sectPrefix: '清凉' },
  { code: 'guandong', shortName: '东北·北冥', fullName: '长白北冥境', sectPrefix: '玄冥' }
];

export function getRegionOption(code?: string): RegionOption {
  return REGIONS.find((r) => r.code === code) ?? REGIONS[0];
}

export interface RankEntry {
  rank: number;
  name: string;
  sect: string;
  realmBadge: string;
  scoreWave: number;
  isPlayer: boolean;
}

const NATIONAL_RIVALS: ReadonlyArray<{
  name: string;
  sect: string;
  baseWave: number;
  taihuangWave: number;
  pvpWave: number;
  realmIdx: number;
  regionCode: string;
}> = [
  { name: '鸿蒙钧天祖师', sect: '紫霄宫', baseWave: 1500, taihuangWave: 1480, pvpWave: 1492, realmIdx: 17, regionCode: 'zhongyuan' },
  { name: '荒天帝·石玄', sect: '上苍之上', baseWave: 1280, taihuangWave: 1210, pvpWave: 1265, realmIdx: 16, regionCode: 'bashu' },
  { name: '叶天帝·遮天', sect: '天庭圣域', baseWave: 980, taihuangWave: 935, pvpWave: 960, realmIdx: 15, regionCode: 'jingji' },
  { name: '太清无为道君', sect: '八景洞天', baseWave: 790, taihuangWave: 755, pvpWave: 740, realmIdx: 14, regionCode: 'guanzhong' },
  { name: '东皇太乙圣君', sect: '太阳神宫', baseWave: 648, taihuangWave: 620, pvpWave: 615, realmIdx: 13, regionCode: 'qilu' },
  { name: '北溟不朽金仙', sect: '昆仑玉虚', baseWave: 540, taihuangWave: 515, pvpWave: 508, realmIdx: 12, regionCode: 'guandong' },
  { name: '紫微玄仙子', sect: '瑶池仙宗', baseWave: 452, taihuangWave: 430, pvpWave: 445, realmIdx: 11, regionCode: 'jiangzhe' },
  { name: '青莲谪仙人', sect: '太白剑派', baseWave: 378, taihuangWave: 356, pvpWave: 368, realmIdx: 10, regionCode: 'jingchu' },
  { name: '白虹破界尊者', sect: '蜀山剑冢', baseWave: 312, taihuangWave: 298, pvpWave: 305, realmIdx: 9, regionCode: 'bashu' },
  { name: '罗浮丹霞老祖', sect: '罗浮仙宗', baseWave: 268, taihuangWave: 255, pvpWave: 248, realmIdx: 8, regionCode: 'lingnan' },
  { name: '浩然大乘剑首', sect: '稷下学宫', baseWave: 218, taihuangWave: 204, pvpWave: 210, realmIdx: 7, regionCode: 'qilu' },
  { name: '武夷慢亭真君', sect: '沧海剑阁', baseWave: 168, taihuangWave: 162, pvpWave: 155, realmIdx: 6, regionCode: 'minyue' },
  { name: '祝融赤明真人', sect: '离火神殿', baseWave: 128, taihuangWave: 120, pvpWave: 118, realmIdx: 5, regionCode: 'xiangnan' },
  { name: '青云凌虚道长', sect: '青云门', baseWave: 88, taihuangWave: 82, pvpWave: 79, realmIdx: 4, regionCode: 'jiangzhe' },
  { name: '南越采药长老', sect: '百草谷', baseWave: 64, taihuangWave: 58, pvpWave: 54, realmIdx: 3, regionCode: 'lingnan' },
  { name: '紫霞元婴剑侍', sect: '落霞峰', baseWave: 50, taihuangWave: 46, pvpWave: 44, realmIdx: 3, regionCode: 'sanjin' },
  { name: '金丹伏虎禅师', sect: '烂柯寺', baseWave: 32, taihuangWave: 28, pvpWave: 26, realmIdx: 2, regionCode: 'jiangzhe' },
  { name: '松溪筑基剑客', sect: '听松阁', baseWave: 16, taihuangWave: 14, pvpWave: 12, realmIdx: 1, regionCode: 'lingnan' },
  { name: '山门扫地剑童', sect: '护炉宗', baseWave: 6, taihuangWave: 5, pvpWave: 4, realmIdx: 0, regionCode: 'lingnan' }
];

const FRIEND_NAMES = [
  '大师兄·慕容剑',
  '小师妹·苏灵儿',
  '炼丹狂人·老张',
  '御剑阿凯',
  '摸鱼散仙·子轩',
  '渡劫锦鲤·清欢',
  '青梅煮酒·陆兄',
  '护炉小道童'
];

export function buildLeaderboard(
  tab: LeaderboardTab,
  scope: LeaderboardScope,
  regionCode: string,
  playerStats: {
    bestMainWave: number;
    bestEndlessWave: number;
    bestTaihuangWave: number;
    pvpWave: number;
    realmIndex: number;
    todayDailyWave: number;
  },
  cloudPeers: CloudRankPeer[] = []
): { list: RankEntry[]; playerRank: RankEntry; nextTarget?: RankEntry } {
  const playerRealm = getRealmStage(playerStats.realmIndex);
  const regOpt = getRegionOption(regionCode);
  const entries: Omit<RankEntry, 'rank'>[] = [];
  const dailyRng = SeededRng.fromDateKey();

  const myEndless = Math.max(playerStats.bestEndlessWave, playerStats.bestMainWave);
  const myOverallBest = Math.max(
    myEndless,
    playerStats.bestTaihuangWave,
    playerStats.pvpWave
  );

  const pickTabScore = (
    endlessW: number,
    thW: number,
    pvpW: number,
    dailyW: number,
    rIdx: number
  ): number => {
    if (tab === 'taihuang') return thW;
    if (tab === 'pvp') return pvpW;
    if (tab === 'daily') return dailyW;
    if (tab === 'realm') return rIdx * 10000 + Math.max(endlessW, thW, pvpW);
    return endlessW;
  };

  if (scope === 'friends') {
    // 微信好友圈排行（H5与未授权开放域时展示贴近玩家进度的同门道友，微信真机同步开放数据域KV）
    const anchor = Math.max(
      8,
      tab === 'taihuang'
        ? playerStats.bestTaihuangWave
        : tab === 'pvp'
          ? playerStats.pvpWave
          : tab === 'daily'
            ? playerStats.todayDailyWave
            : myEndless
    );
    const friendMultipliers = [1.42, 1.22, 1.08, 0.92, 0.78, 0.62, 0.45, 0.25];
    FRIEND_NAMES.forEach((fn, idx) => {
      const fWave = Math.min(1500, Math.max(2, Math.round(anchor * friendMultipliers[idx] + (7 - idx) * 2)));
      const fDaily = Math.min(180, Math.max(2, Math.round((playerStats.todayDailyWave || 12) * friendMultipliers[idx] + idx)));
      const fRealm = Math.max(0, Math.min(17, Math.round(playerStats.realmIndex * friendMultipliers[idx]) + (idx < 2 ? 1 : 0)));
      entries.push({
        name: fn,
        sect: '微信同门好友',
        realmBadge: getRealmStage(fRealm).badge,
        scoreWave: pickTabScore(fWave, fWave, fWave, fDaily, fRealm),
        isPlayer: false
      });
    });
  } else if (scope === 'region') {
    // 本省地域天骄榜（12九州地域独立镇守天骄 + 同省云端真实道友）
    let seed = 0;
    for (let i = 0; i < regOpt.code.length; i++) seed = (seed * 31 + regOpt.code.charCodeAt(i)) >>> 0;
    const regRng = new SeededRng(seed ^ 0x5f3759df);
    const titles = ['剑首', '丹尊', '雷帝', '玄仙', '真君', '长老', '散人', '道童', '剑侍', '禅师'];
    const tiers = [1180, 860, 580, 390, 265, 175, 112, 68, 36, 14];
    tiers.forEach((baseW, idx) => {
      const jitter = regRng.nextInt(-8, 12);
      const wVal = Math.max(4, baseW + jitter);
      const thVal = Math.max(3, Math.round(wVal * 0.94));
      const pvpVal = Math.max(3, Math.round(wVal * 0.91));
      const dVal = Math.max(4, Math.min(120, Math.round(wVal * 0.16 + dailyRng.nextInt(1, 10))));
      const rIdx = Math.max(0, Math.min(16, 16 - Math.floor(idx * 1.6)));
      entries.push({
        name: `${regOpt.sectPrefix}·${titles[idx]}`,
        sect: regOpt.fullName,
        realmBadge: getRealmStage(rIdx).badge,
        scoreWave: pickTabScore(wVal, thVal, pvpVal, dVal, rIdx),
        isPlayer: false
      });
    });

    for (const peer of cloudPeers) {
      if (peer.regionCode && peer.regionCode !== regOpt.code) continue;
      const sc = pickTabScore(
        peer.bestWave,
        peer.taihuangWave ?? 0,
        peer.pvpWave ?? 0,
        peer.dailyWave,
        peer.realmIdx
      );
      if (sc > 0) {
        entries.push({
          name: peer.name,
          sect: regOpt.shortName,
          realmBadge: getRealmStage(peer.realmIdx).badge,
          scoreWave: sc,
          isPlayer: false
        });
      }
    }
  } else {
    // 全国全服总榜（1~1500关道祖天榜 + 云端全服真实道友）
    const pool = tab === 'daily' ? NATIONAL_RIVALS.slice(5) : NATIONAL_RIVALS;
    for (const r of pool) {
      const dVal = Math.max(5, Math.min(135, Math.round(r.baseWave * 0.14 + dailyRng.nextInt(2, 15))));
      entries.push({
        name: r.name,
        sect: r.sect,
        realmBadge: getRealmStage(r.realmIdx).badge,
        scoreWave: pickTabScore(r.baseWave, r.taihuangWave, r.pvpWave, dVal, r.realmIdx),
        isPlayer: false
      });
    }
    for (const peer of cloudPeers) {
      const sc = pickTabScore(
        peer.bestWave,
        peer.taihuangWave ?? 0,
        peer.pvpWave ?? 0,
        peer.dailyWave,
        peer.realmIdx
      );
      if (sc > 0) {
        entries.push({
          name: peer.name,
          sect: peer.sect,
          realmBadge: getRealmStage(peer.realmIdx).badge,
          scoreWave: sc,
          isPlayer: false
        });
      }
    }
  }

  const myScore = pickTabScore(
    myEndless,
    playerStats.bestTaihuangWave,
    playerStats.pvpWave,
    playerStats.todayDailyWave,
    playerStats.realmIndex
  );

  entries.push({
    name: '道友本人（我）',
    sect: scope === 'region' ? regOpt.shortName : '护炉本宗',
    realmBadge: playerRealm.badge,
    scoreWave: myScore,
    isPlayer: true
  });

  entries.sort((a, b) => {
    if (b.scoreWave !== a.scoreWave) return b.scoreWave - a.scoreWave;
    return a.isPlayer ? -1 : 1;
  });

  const ranked: RankEntry[] = entries.map((e, idx) => ({
    ...e,
    scoreWave: tab === 'realm' ? (e.isPlayer ? myOverallBest : e.scoreWave % 10000) : e.scoreWave,
    rank: idx + 1
  }));

  const playerRank = ranked.find((r) => r.isPlayer)!;
  const nextTarget = playerRank.rank > 1 ? ranked[playerRank.rank - 2] : undefined;

  return { list: ranked, playerRank, nextTarget };
}
