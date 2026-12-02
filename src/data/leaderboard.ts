import { SeededRng } from '../core/rng';
import { CloudRankPeer } from '../platform/IPlatformAdapter';
import { getRealmStage } from './talents';

export type LeaderboardTab = 'endless' | 'realm' | 'daily';

export interface RankEntry {
  rank: number;
  name: string;
  sect: string;
  realmBadge: string;
  scoreWave: number;
  isPlayer: boolean;
}

const RIVAL_PROFILES: ReadonlyArray<{
  name: string;
  sect: string;
  baseWave: number;
  realmIdx: number;
}> = [
  { name: '鸿蒙钧天祖师', sect: '紫霄宫', baseWave: 1520, realmIdx: 17 },
  { name: '荒天帝·石玄', sect: '上苍之上', baseWave: 1260, realmIdx: 16 },
  { name: '叶天帝·遮天', sect: '天庭圣域', baseWave: 960, realmIdx: 15 },
  { name: '太清无为道君', sect: '八景洞天', baseWave: 785, realmIdx: 14 },
  { name: '东皇太乙圣君', sect: '太阳神宫', baseWave: 648, realmIdx: 13 },
  { name: '北溟不朽金仙', sect: '昆仑玉虚', baseWave: 540, realmIdx: 12 },
  { name: '紫微玄仙子', sect: '瑶池仙宗', baseWave: 452, realmIdx: 11 },
  { name: '青莲谪仙人', sect: '太白剑派', baseWave: 378, realmIdx: 10 },
  { name: '白虹破界尊者', sect: '蜀山剑冢', baseWave: 312, realmIdx: 9 },
  { name: '九霄应劫真君', sect: '天雷阁', baseWave: 268, realmIdx: 8 },
  { name: '浩然大乘剑首', sect: '稷下学宫', baseWave: 218, realmIdx: 7 },
  { name: '玄冥合体老祖', sect: '北冥寒宫', baseWave: 168, realmIdx: 6 },
  { name: '赤明炼虚真人', sect: '离火神殿', baseWave: 128, realmIdx: 5 },
  { name: '青云凌虚道长', sect: '青云门', baseWave: 88, realmIdx: 4 },
  { name: '南山采药长老', sect: '百草谷', baseWave: 64, realmIdx: 3 },
  { name: '紫霞元婴剑侍', sect: '落霞峰', baseWave: 52, realmIdx: 3 },
  { name: '金丹伏虎禅师', sect: '烂柯寺', baseWave: 36, realmIdx: 2 },
  { name: '御风金丹散人', sect: '逍遥津', baseWave: 28, realmIdx: 2 },
  { name: '松溪筑基剑客', sect: '听松阁', baseWave: 18, realmIdx: 1 },
  { name: '云梦小师妹', sect: '水月洞', baseWave: 12, realmIdx: 1 },
  { name: '山门扫地剑童', sect: '护炉宗', baseWave: 6, realmIdx: 0 }
];

export function buildLeaderboard(
  tab: LeaderboardTab,
  playerStats: {
    bestMainWave: number;
    bestEndlessWave: number;
    realmIndex: number;
    todayDailyWave: number;
  },
  cloudPeers: CloudRankPeer[] = []
): { list: RankEntry[]; playerRank: RankEntry; nextTarget?: RankEntry } {
  const playerRealm = getRealmStage(playerStats.realmIndex);
  const entries: Omit<RankEntry, 'rank'>[] = [];

  if (tab === 'daily') {
    const dailyRng = SeededRng.fromDateKey();
    for (const r of RIVAL_PROFILES.slice(6)) {
      const wave = Math.max(4, Math.min(96, Math.round(r.baseWave * 0.28 + dailyRng.nextInt(1, 14))));
      entries.push({
        name: r.name,
        sect: r.sect,
        realmBadge: getRealmStage(r.realmIdx).badge,
        scoreWave: wave,
        isPlayer: false
      });
    }
    for (const peer of cloudPeers) {
      if (peer.dailyWave > 0) {
        entries.push({
          name: peer.name,
          sect: peer.sect,
          realmBadge: getRealmStage(peer.realmIdx).badge,
          scoreWave: peer.dailyWave,
          isPlayer: false
        });
      }
    }
    entries.push({
      name: '道友本人（我）',
      sect: '护炉本宗',
      realmBadge: playerRealm.badge,
      scoreWave: playerStats.todayDailyWave,
      isPlayer: true
    });
  } else if (tab === 'endless') {
    const myScore = Math.max(playerStats.bestEndlessWave, playerStats.bestMainWave);
    for (const r of RIVAL_PROFILES) {
      entries.push({
        name: r.name,
        sect: r.sect,
        realmBadge: getRealmStage(r.realmIdx).badge,
        scoreWave: r.baseWave,
        isPlayer: false
      });
    }
    for (const peer of cloudPeers) {
      if (peer.bestWave > 0) {
        entries.push({
          name: peer.name,
          sect: peer.sect,
          realmBadge: getRealmStage(peer.realmIdx).badge,
          scoreWave: peer.bestWave,
          isPlayer: false
        });
      }
    }
    entries.push({
      name: '道友本人（我）',
      sect: '护炉本宗',
      realmBadge: playerRealm.badge,
      scoreWave: myScore,
      isPlayer: true
    });
  } else {
    // 仙途境界榜：先比境界，再比最高关卡
    const myBest = Math.max(playerStats.bestMainWave, playerStats.bestEndlessWave);
    for (const r of RIVAL_PROFILES) {
      entries.push({
        name: r.name,
        sect: r.sect,
        realmBadge: getRealmStage(r.realmIdx).badge,
        scoreWave: r.realmIdx * 10000 + r.baseWave,
        isPlayer: false
      });
    }
    for (const peer of cloudPeers) {
      if (peer.realmIdx > 0 || peer.bestWave > 0) {
        entries.push({
          name: peer.name,
          sect: peer.sect,
          realmBadge: getRealmStage(peer.realmIdx).badge,
          scoreWave: peer.realmIdx * 10000 + peer.bestWave,
          isPlayer: false
        });
      }
    }
    entries.push({
      name: '道友本人（我）',
      sect: '护炉本宗',
      realmBadge: playerRealm.badge,
      scoreWave: playerStats.realmIndex * 10000 + myBest,
      isPlayer: true
    });
  }

  entries.sort((a, b) => {
    if (b.scoreWave !== a.scoreWave) return b.scoreWave - a.scoreWave;
    return a.isPlayer ? -1 : 1;
  });

  const ranked: RankEntry[] = entries.map((e, idx) => ({
    ...e,
    scoreWave: tab === 'realm' ? e.scoreWave % 10000 : e.scoreWave,
    rank: idx + 1
  }));

  const playerRank = ranked.find((r) => r.isPlayer)!;
  const nextTarget = playerRank.rank > 1 ? ranked[playerRank.rank - 2] : undefined;

  return { list: ranked, playerRank, nextTarget };
}
