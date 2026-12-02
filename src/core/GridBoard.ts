import { BALANCE_CONSTANTS } from '../config/featureFlags';
import { ALL_CHARS_MAP } from '../data/chars';
import { isProtectedFromAutoMerge } from '../data/idioms';
import { BoardCell, CellBuffSummary, TileInstance } from './types';

let uidSeq = 1;
export function createTileUid(): string {
  return `t_${Date.now().toString(36)}_${uidSeq++}`;
}

export const UNLOCK_ORDER: ReadonlyArray<[number, number]> = [
  [0, 2],
  [4, 2],
  [0, 1],
  [0, 3],
  [4, 1],
  [4, 3],
  [0, 0],
  [0, 4],
  [4, 0],
  [4, 4]
];

export class GridBoard {
  public readonly rows = 5;
  public readonly cols = 5;
  public cells: BoardCell[] = [];

  private undoBackup: {
    expiresAt: number;
    cellsClone: Array<TileInstance | null>;
  } | null = null;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.cells = [];
    this.undoBackup = null;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const unlocked = r >= 1 && r <= 3;
        this.cells.push({
          row: r,
          col: c,
          unlocked,
          isFrontRow: r === 0 || r === 1,
          tile: null
        });
      }
    }
  }

  getCell(row: number, col: number): BoardCell | undefined {
    if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) return undefined;
    return this.cells[row * this.cols + col];
  }

  getUnlockedEmptyCells(): BoardCell[] {
    return this.cells.filter((c) => c.unlocked && c.tile === null);
  }

  getNextLockedCell(): BoardCell | undefined {
    for (const [r, c] of UNLOCK_ORDER) {
      const cell = this.getCell(r, c);
      if (cell && !cell.unlocked) return cell;
    }
    return undefined;
  }

  unlockNextCells(count: number): number {
    let unlockedNow = 0;
    for (let i = 0; i < count; i++) {
      const next = this.getNextLockedCell();
      if (!next) break;
      next.unlocked = true;
      unlockedNow++;
    }
    return unlockedNow;
  }

  spawnTileAtEmpty(charKey: string, tier: number, pickIndex = 0): BoardCell | null {
    const empties = this.getUnlockedEmptyCells();
    if (empties.length === 0) return null;
    const target = empties[pickIndex % empties.length];
    target.tile = {
      uid: createTileUid(),
      charKey,
      tier,
      attackCooldown: 0.15,
      produceTimer: 0,
      mergeAnimTimer: 0.28,
      blessSpeedBonus: 0
    };
    return target;
  }

  /** 计算指定格受周围【阵】（十字4格）与【仙/聚仙大阵】（九宫8格）及【聚】的光环加成 */
  getCellBuffs(row: number, col: number, hasZhenMasterRelic: boolean): CellBuffSummary {
    const relicMult = hasZhenMasterRelic ? 1.5 : 1.0;
    let atkSpeedBonus = 0;
    let dmgBonus = 0;
    let critRateBonus = 0;
    let dropSpiritBonus = 0;
    let produceMult = 1;

    const dirs4 = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1]
    ];
    for (const [dr, dc] of dirs4) {
      const nb = this.getCell(row + dr, col + dc);
      if (!nb?.tile) continue;
      if (nb.tile.charKey === 'zhen') {
        const tierBoost = 1 + (nb.tile.tier - 1) * 0.16;
        atkSpeedBonus += 0.35 * tierBoost * relicMult;
        dmgBonus += 0.25 * tierBoost * relicMult;
        critRateBonus += 0.08 * relicMult;
      } else if (nb.tile.charKey === 'xing') {
        atkSpeedBonus += 0.22;
      } else if (nb.tile.charKey === 'ju') {
        dropSpiritBonus += 0.3;
      }
    }

    // 修复多个【仙】字指数连乘导致几百万灵石溢出的Bug：改为线性叠加上限 4.5 倍，并加入【圣】字九宫圣光增伤
    let extraProduceAdd = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nb = this.getCell(row + dr, col + dc);
        if (nb?.tile?.charKey === 'fusion_xian') {
          const tierBoost = 1 + (nb.tile.tier - 1) * 0.15;
          atkSpeedBonus += 0.35 * tierBoost * relicMult;
          critRateBonus += 0.08 * relicMult;
          dropSpiritBonus += 0.45;
          extraProduceAdd += 0.65;
        } else if (nb?.tile?.charKey === 'sheng') {
          dmgBonus += (0.35 + (nb.tile.tier - 1) * 0.06) * relicMult;
        }
      }
    }

    const selfTile = this.getCell(row, col)?.tile;
    if (selfTile?.charKey === 'fusion_xian') {
      extraProduceAdd += 0.8;
    }
    produceMult = Math.min(4.5, 1 + extraProduceAdd);

    return { atkSpeedBonus: Math.min(2.6, atkSpeedBonus), dmgBonus, critRateBonus, dropSpiritBonus, produceMult };
  }

  autoMergeTier1(): number {
    const snapshotBefore = this.cells.map((c) => (c.tile ? { ...c.tile } : null));

    const groups = new Map<string, BoardCell[]>();
    for (const cell of this.cells) {
      if (!cell.unlocked || !cell.tile) continue;
      if (cell.tile.tier !== 1) continue;
      const cfg = ALL_CHARS_MAP[cell.tile.charKey];
      if (!cfg || cfg.kind !== 'basic') continue;
      if (isProtectedFromAutoMerge(cell, this.cells)) continue;

      const list = groups.get(cell.tile.charKey) ?? [];
      list.push(cell);
      groups.set(cell.tile.charKey, list);
    }

    let mergedPairs = 0;
    for (const [, list] of groups) {
      while (list.length >= 2) {
        const target = list.shift()!;
        const source = list.shift()!;
        if (target.tile && source.tile) {
          target.tile.tier = 2;
          target.tile.mergeAnimTimer = 0.32;
          source.tile = null;
          mergedPairs++;
        }
      }
    }

    if (mergedPairs > 0) {
      this.undoBackup = {
        expiresAt: performance.now() + BALANCE_CONSTANTS.AUTO_MERGE_UNDO_SEC * 1000,
        cellsClone: snapshotBefore
      };
    }

    return mergedPairs;
  }

  clearUndoBackup(): void {
    this.undoBackup = null;
  }

  canUndoAutoMerge(nowMs = performance.now()): boolean {
    if (!this.undoBackup) return false;
    if (nowMs > this.undoBackup.expiresAt) {
      this.undoBackup = null;
      return false;
    }
    return true;
  }

  undoAutoMerge(): boolean {
    if (!this.canUndoAutoMerge()) return false;
    const backup = this.undoBackup!;
    for (let i = 0; i < this.cells.length; i++) {
      this.cells[i].tile = backup.cellsClone[i] ? { ...backup.cellsClone[i]! } : null;
    }
    this.undoBackup = null;
    return true;
  }
}
