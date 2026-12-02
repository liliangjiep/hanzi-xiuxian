import { BoardCell, IdiomConfig } from '../core/types';
import { ALL_CHARS_MAP, findFusionRecipe } from './chars';

/** 4 套四字神通成语羁绊（补齐明确伤害倍率、基础固伤、五行属性与克制说明） */
export const IDIOMS: IdiomConfig[] = [
  {
    id: 'wan_jian_gui_zong',
    name: '万剑归宗',
    element: 'metal',
    requiredHanzi: ['剑', '御', '诛', '阵'],
    atkScalePercent: 450,
    flatBaseDmg: 180,
    cooldownSec: 15,
    counterTip: '【金系必中】克制【风】系Boss额外+50%伤，无视35%护甲',
    desc: '天降剑雨必中全场，造成 450%全队总攻 + 180×波次 巨额金系剑伤！',
    accentColor: '#2E3844'
  },
  {
    id: 'bing_huo_liang_chong',
    name: '冰火两重',
    element: 'ice',
    requiredHanzi: ['火', '冰', '焚', '劫'],
    atkScalePercent: 360,
    flatBaseDmg: 150,
    cooldownSec: 15,
    counterTip: '【玄冰系】克制第50关【火】系赤焰魔尊额外+50%伤，全屏强冻2.2秒',
    desc: '冰火对撞全屏强冻 2.2 秒，造成 360%全队总攻 + 150×波次 破甲融化伤！',
    accentColor: '#2F6FD0'
  },
  {
    id: 'tong_qiang_tie_bi',
    name: '铜墙铁壁',
    element: 'fire',
    requiredHanzi: ['盾', '炼', '阵', '冰'],
    atkScalePercent: 220,
    flatBaseDmg: 100,
    cooldownSec: 15,
    counterTip: '【赤炎护山】回血20%最大生命+立6秒八卦金墙，反震全场【金】系重甲+50%',
    desc: '丹炉回复 20%最大生命，立起 6 秒阻挡金墙并震击全场 220%全队总攻伤害！',
    accentColor: '#C98A2B'
  },
  {
    id: 'dian_shi_cheng_jin',
    name: '点石成金',
    element: 'thunder',
    requiredHanzi: ['聚', '仙', '风', '雷'],
    atkScalePercent: 260,
    flatBaseDmg: 120,
    cooldownSec: 15,
    counterTip: '【天雷财运】直得(220+波次×18)灵石+随机2字升1级，落雷克制【冰】系+50%',
    desc: '直得高额灵石 + 随机2枚低阶字升1级，并降下 320%全队总攻必中财运天雷！',
    accentColor: '#D97706'
  }
];

export function countBoardHanzi(cells: readonly BoardCell[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of cells) {
    if (!c.tile) continue;
    const cfg = ALL_CHARS_MAP[c.tile.charKey];
    if (!cfg) continue;
    counts.set(cfg.hanzi, (counts.get(cfg.hanzi) ?? 0) + 1);
  }
  return counts;
}

export function getLitIdioms(cells: readonly BoardCell[]): IdiomConfig[] {
  const counts = countBoardHanzi(cells);
  return IDIOMS.filter((idiom) => idiom.requiredHanzi.every((hz) => (counts.get(hz) ?? 0) >= 1));
}

export function getAlmostLitIdioms(
  cells: readonly BoardCell[]
): Array<{ idiom: IdiomConfig; missingHanzi: string }> {
  const counts = countBoardHanzi(cells);
  const res: Array<{ idiom: IdiomConfig; missingHanzi: string }> = [];
  for (const idiom of IDIOMS) {
    const missing = idiom.requiredHanzi.filter((hz) => (counts.get(hz) ?? 0) === 0);
    if (missing.length === 1) {
      res.push({ idiom, missingHanzi: missing[0] });
    }
  }
  return res;
}

export function isProtectedFromAutoMerge(
  cell: BoardCell,
  allCells: readonly BoardCell[]
): boolean {
  const tile = cell.tile;
  if (!tile) return true;
  const cfg = ALL_CHARS_MAP[tile.charKey];
  if (!cfg) return true;

  const counts = countBoardHanzi(allCells);
  const myCount = counts.get(cfg.hanzi) ?? 0;

  for (const idiom of IDIOMS) {
    const missing = idiom.requiredHanzi.filter((hz) => (counts.get(hz) ?? 0) === 0);
    if (missing.length <= 1 && idiom.requiredHanzi.includes(cfg.hanzi) && myCount <= 1) {
      return true;
    }
  }

  if (tile.tier >= 2) {
    for (const other of allCells) {
      if (other === cell || !other.tile) continue;
      if (
        other.tile.tier === tile.tier &&
        findFusionRecipe(tile.charKey, other.tile.charKey) !== undefined
      ) {
        return true;
      }
    }
  }

  return false;
}
