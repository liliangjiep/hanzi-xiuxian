import { SeededRng } from '../core/rng';

export type BountyTaskType =
  | 'play_any_waves'
  | 'fusion_craft'
  | 'pvp_win_or_tower'
  | 'taihuang_clear'
  | 'idiom_trigger';

export interface DailyBountyQuest {
  id: string;
  type: BountyTaskType;
  title: string;
  desc: string;
  target: number;
  rewardCultivation: number;
  rewardTalisman: number;
  rewardBrush: number;
}

const BOUNTY_POOL: ReadonlyArray<Omit<DailyBountyQuest, 'id'>> = [
  {
    type: 'taihuang_clear',
    title: '九曲镇魔',
    desc: '在【太荒九曲塔防】累计镇守通过 3 关',
    target: 3,
    rewardCultivation: 160,
    rewardTalisman: 1,
    rewardBrush: 0
  },
  {
    type: 'pvp_win_or_tower',
    title: '论道破塔',
    desc: '在【万仙个人对战】击毁敌宗外塔或获胜 2 次',
    target: 2,
    rewardCultivation: 180,
    rewardTalisman: 0,
    rewardBrush: 1
  },
  {
    type: 'fusion_craft',
    title: '五行合道',
    desc: '在任意模式跨字融合出 2 尊绝世字/仙将（诛/焚/劫/御/炼/仙）',
    target: 2,
    rewardCultivation: 150,
    rewardTalisman: 0,
    rewardBrush: 1
  },
  {
    type: 'play_any_waves',
    title: '勤修不辍',
    desc: '在任意模式累计击退 10 波妖潮或对手',
    target: 10,
    rewardCultivation: 200,
    rewardTalisman: 1,
    rewardBrush: 0
  },
  {
    type: 'idiom_trigger',
    title: '言出神通',
    desc: '在任意模式点亮或释放 1 次四字神通大招',
    target: 1,
    rewardCultivation: 220,
    rewardTalisman: 1,
    rewardBrush: 1
  }
];

/** 根据今日日期确定性生成 3 张宗门悬赏令 */
export function getTodayBounties(dateKey = SeededRng.getTodayKey()): DailyBountyQuest[] {
  const rng = SeededRng.fromDateKey(`${dateKey}_bounty`);
  const copy = [...BOUNTY_POOL];
  const chosen: DailyBountyQuest[] = [];
  for (let i = 0; i < 3 && copy.length > 0; i++) {
    const idx = rng.nextInt(0, copy.length - 1);
    const tpl = copy.splice(idx, 1)[0];
    chosen.push({
      ...tpl,
      id: `${dateKey}_q${i}`
    });
  }
  return chosen;
}
