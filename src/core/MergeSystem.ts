import {
  ALL_CHARS_MAP,
  BASIC_CHARS,
  findFusionRecipe,
  getActiveDrawPool
} from '../data/chars';
import { getAlmostLitIdioms } from '../data/idioms';
import { MAX_TILE_TIER } from '../data/palette';
import { SeededRng } from './rng';
import { BoardCell, MergePreviewResult, MergeRule, TileInstance } from './types';

/**
 * 汉字三层化学反应合成规则（升级支持 Lv.1 ~ Lv.9 鸿蒙神品 & 秘传解锁字谱校验）
 */
export class HanziMergeRule implements MergeRule {
  readonly id = 'hanzi_three_layer';

  previewMerge(
    source: TileInstance,
    target: TileInstance,
    unlockedChars?: readonly string[]
  ): MergePreviewResult {
    if (source.uid === target.uid) return { canMerge: false };

    // 1. 万能【道】字点化升阶（最高升至 Lv.9 鸿蒙神品！）
    if (source.charKey === 'wildcard_dao' && target.charKey !== 'wildcard_dao') {
      if (target.tier >= MAX_TILE_TIER) return { canMerge: false };
      const targetCfg = ALL_CHARS_MAP[target.charKey];
      return {
        canMerge: true,
        resultCharKey: target.charKey,
        resultTier: target.tier + 1,
        label: `大道点化：${targetCfg?.hanzi ?? ''} 升至 Lv.${target.tier + 1}`,
        isFusion: false
      };
    }
    if (target.charKey === 'wildcard_dao' && source.charKey !== 'wildcard_dao') {
      if (source.tier >= MAX_TILE_TIER) return { canMerge: false };
      const srcCfg = ALL_CHARS_MAP[source.charKey];
      return {
        canMerge: true,
        resultCharKey: source.charKey,
        resultTier: source.tier + 1,
        label: `大道点化：${srcCfg?.hanzi ?? ''} 升至 Lv.${source.tier + 1}`,
        isFusion: false
      };
    }

    // 2. 同字同品阶二合升阶（现开放至 Lv.9 鸿蒙神品！）
    if (
      source.charKey === target.charKey &&
      source.tier === target.tier &&
      target.tier < MAX_TILE_TIER
    ) {
      const cfg = ALL_CHARS_MAP[target.charKey];
      return {
        canMerge: true,
        resultCharKey: target.charKey,
        resultTier: target.tier + 1,
        label: `二合突破：${cfg?.hanzi ?? ''} · Lv.${target.tier + 1}`,
        isFusion: false
      };
    }

    // 3. 跨字五行融合（同品阶 >=2 阶，且已解锁对应融合秘谱）
    const srcCfg = ALL_CHARS_MAP[source.charKey];
    const dstCfg = ALL_CHARS_MAP[target.charKey];
    if (srcCfg?.kind === 'basic' && dstCfg?.kind === 'basic' && source.tier === target.tier) {
      const recipe = findFusionRecipe(source.charKey, target.charKey, unlockedChars);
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

export function buildSmartBrushChoices(
  targetTile: TileInstance,
  allCells: readonly BoardCell[],
  rng: SeededRng,
  unlockedChars?: readonly string[],
  disabledSecrets?: readonly string[]
): string[] {
  const pool = unlockedChars
    ? getActiveDrawPool(unlockedChars, disabledSecrets)
    : BASIC_CHARS;
  const excludeKey = targetTile.charKey;
  const priorityKeys: string[] = [];

  const almost = getAlmostLitIdioms(allCells);
  for (const item of almost) {
    const basicMatch = pool.find((b) => b.hanzi === item.missingHanzi);
    if (basicMatch && basicMatch.key !== excludeKey && !priorityKeys.includes(basicMatch.key)) {
      priorityKeys.push(basicMatch.key);
    }
  }

  if (targetTile.tier >= 2) {
    for (const c of allCells) {
      if (!c.tile || c.tile.uid === targetTile.uid) continue;
      if (c.tile.tier === targetTile.tier) {
        for (const cand of pool) {
          if (cand.key === excludeKey) continue;
          if (findFusionRecipe(c.tile.charKey, cand.key, unlockedChars)) {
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
    pool.map((b) => b.key).filter((k) => k !== excludeKey && !chosen.includes(k))
  );
  while (chosen.length < 3 && remaining.length > 0) {
    chosen.push(remaining.shift()!);
  }

  return chosen;
}
