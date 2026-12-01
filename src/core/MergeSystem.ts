import {
  ALL_CHARS_MAP,
  BASIC_CHARS,
  findFusionRecipe
} from '../data/chars';
import { getAlmostLitIdioms } from '../data/idioms';
import { SeededRng } from './rng';
import { BoardCell, MergePreviewResult, MergeRule, TileInstance } from './types';

/**
 * 汉字三层化学反应合成规则（实现 MergeRule 接口，模式三可平滑替换为灵数倍增规则）
 * 严格落实 #03 口径锁定：
 * 1. 同字同品阶 (<6 阶) 二合升 1 阶（含 fusion_* 绝世字同字二合升至 6 阶）；
 * 2. 跨字五行融合：两枚同品阶 (>=2 阶) 基础字融合为 fusion_*，tierPolicy = inheritMax（继承品阶），绝世字不可二次跨字融合；
 * 3. 万能【道】字 (wildcard_dao)：拖至任意 <6 阶非道字上直接助其升 1 阶。
 */
export class HanziMergeRule implements MergeRule {
  readonly id = 'hanzi_three_layer';

  previewMerge(source: TileInstance, target: TileInstance): MergePreviewResult {
    if (source.uid === target.uid) return { canMerge: false };

    // 1. 万能【道】字点化升阶
    if (source.charKey === 'wildcard_dao' && target.charKey !== 'wildcard_dao') {
      if (target.tier >= 6) return { canMerge: false };
      const targetCfg = ALL_CHARS_MAP[target.charKey];
      return {
        canMerge: true,
        resultCharKey: target.charKey,
        resultTier: target.tier + 1,
        label: `大道点化：${targetCfg?.hanzi ?? ''} 升至 ${target.tier + 1} 阶`,
        isFusion: false
      };
    }
    if (target.charKey === 'wildcard_dao' && source.charKey !== 'wildcard_dao') {
      if (source.tier >= 6) return { canMerge: false };
      const srcCfg = ALL_CHARS_MAP[source.charKey];
      return {
        canMerge: true,
        resultCharKey: source.charKey,
        resultTier: source.tier + 1,
        label: `大道点化：${srcCfg?.hanzi ?? ''} 升至 ${source.tier + 1} 阶`,
        isFusion: false
      };
    }

    // 2. 同字同品阶二合升阶
    if (source.charKey === target.charKey && source.tier === target.tier && target.tier < 6) {
      const cfg = ALL_CHARS_MAP[target.charKey];
      return {
        canMerge: true,
        resultCharKey: target.charKey,
        resultTier: target.tier + 1,
        label: `二合升阶：${cfg?.hanzi ?? ''} · ${target.tier + 1}阶`,
        isFusion: false
      };
    }

    // 3. 跨字五行融合（同品阶 >=2 阶，且双方均为 basic 基础字，inheritMax 继承品阶）
    const srcCfg = ALL_CHARS_MAP[source.charKey];
    const dstCfg = ALL_CHARS_MAP[target.charKey];
    if (srcCfg?.kind === 'basic' && dstCfg?.kind === 'basic' && source.tier === target.tier) {
      const recipe = findFusionRecipe(source.charKey, target.charKey);
      if (recipe && source.tier >= recipe.minTier) {
        const resCfg = ALL_CHARS_MAP[recipe.resultKey];
        const inheritedTier = Math.max(source.tier, target.tier);
        return {
          canMerge: true,
          resultCharKey: recipe.resultKey,
          resultTier: inheritedTier,
          label: `五行融合：【${resCfg?.hanzi}】${resCfg?.subtitle ?? ''}`,
          isFusion: true
        };
      }
    }

    return { canMerge: false };
  }
}

/**
 * 反杀《赵云与阿斗》玄学改字槽点：【朱砂灵笔】智能定向三选一候选生成
 * 优先检索场上仅差 1 字的四字神通所需基础字 & 当前同阶可跨字融合缺字
 */
export function buildSmartBrushChoices(
  targetTile: TileInstance,
  allCells: readonly BoardCell[],
  rng: SeededRng
): string[] {
  const excludeKey = targetTile.charKey;
  const priorityKeys: string[] = [];

  // 1. 检查仅差 1 枚即可凑齐四字神通的基础字
  const almost = getAlmostLitIdioms(allCells);
  for (const item of almost) {
    const basicMatch = BASIC_CHARS.find((b) => b.hanzi === item.missingHanzi);
    if (basicMatch && basicMatch.key !== excludeKey && !priorityKeys.includes(basicMatch.key)) {
      priorityKeys.push(basicMatch.key);
    }
  }

  // 2. 检查与场上已有 >=2 阶字块同阶可跨字融合的配对缺字
  if (targetTile.tier >= 2) {
    for (const c of allCells) {
      if (!c.tile || c.tile.uid === targetTile.uid) continue;
      if (c.tile.tier === targetTile.tier) {
        for (const cand of BASIC_CHARS) {
          if (cand.key === excludeKey) continue;
          if (findFusionRecipe(c.tile.charKey, cand.key)) {
            if (!priorityKeys.includes(cand.key)) {
              priorityKeys.push(cand.key);
            }
          }
        }
      }
    }
  }

  const chosen: string[] = [];
  for (const pk of priorityKeys) {
    if (chosen.length < 2) chosen.push(pk);
  }

  const remaining = rng.shuffle(
    BASIC_CHARS.map((b) => b.key).filter((k) => k !== excludeKey && !chosen.includes(k))
  );
  while (chosen.length < 3 && remaining.length > 0) {
    chosen.push(remaining.shift()!);
  }

  return chosen;
}
