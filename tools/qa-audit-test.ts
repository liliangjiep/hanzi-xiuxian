import { SoundEngine } from '../src/audio/SoundEngine';
import { BattleSession } from '../src/core/BattleSession';
import { PvpDuelSession } from '../src/core/PvpDuelSession';
import { SaveSystem } from '../src/core/SaveSystem';
import { TaihuangSession } from '../src/core/TaihuangSession';
import { Telemetry } from '../src/core/Telemetry';
import { getWaveDefinition } from '../src/data/waves';
import { IPlatformAdapter } from '../src/platform/IPlatformAdapter';
import { TileCache } from '../src/render/TileCache';

/**
 * 上线前核心逻辑与 1~1500 关数值曲线自动化回归测试
 */
class MockPlatform implements IPlatformAdapter {
  private kv = new Map<string, string>();
  getPlatformName(): 'web' | 'wechat' {
    return 'web';
  }
  getStorage(key: string): string | null {
    return this.kv.get(key) ?? null;
  }
  setStorage(key: string, value: string): void {
    this.kv.set(key, value);
  }
  removeStorage(key: string): void {
    this.kv.delete(key);
  }
  loadStorage(key: string): string | null {
    return this.kv.get(key) ?? null;
  }
  saveStorage(key: string, value: string): void {
    this.kv.set(key, value);
  }
  vibrateShort(): void {}
  shareContent(): Promise<boolean> {
    return Promise.resolve(true);
  }
  createOffscreenSurface(w: number, h: number): { canvas: any; ctx: any } {
    const noop = () => {};
    const ctx = new Proxy(
      {
        createRadialGradient: () => ({ addColorStop: noop }),
        createLinearGradient: () => ({ addColorStop: noop }),
        measureText: () => ({ width: 20 })
      },
      {
        get(target: any, prop: string) {
          if (prop in target) return target[prop];
          return noop;
        },
        set() {
          return true;
        }
      }
    );
    return { canvas: { width: w, height: h }, ctx };
  }
  onHide(): void {}
}

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    throw new Error(`断言失败: ${msg}`);
  }
}

function runAllChecks(): void {
  const platform = new MockPlatform();
  const save = new SaveSystem(platform);
  const sound = new SoundEngine();
  sound.setMuted(true);
  const telemetry = new Telemetry(platform);

  // 1. 1~1500 关数值曲线平滑性验证（消除 101~300 断崖与万亿级死局）
  const w1 = getWaveDefinition(1);
  const w100 = getWaveDefinition(100);
  const w300 = getWaveDefinition(300);
  const w750 = getWaveDefinition(750);
  const w1500 = getWaveDefinition(1500);
  const boss100 = w100.groups.find((g) => g.trait === 'boss')!.baseHp;
  const boss300 = w300.groups.find((g) => g.trait === 'boss')!.baseHp;
  const boss1500 = w1500.groups.find((g) => g.trait === 'boss')!.baseHp;
  console.log(
    `[曲线校验] 1关=${w1.groups[0].baseHp}, 100Boss=${boss100}, 300Boss=${boss300}, 750小怪=${w750.groups[0].baseHp}, 1500Boss=${boss1500}`
  );
  assert(boss300 / boss100 < 25, `100->300 关 Boss 增幅过大: ${(boss300 / boss100).toFixed(1)}x`);
  assert(boss1500 < 3_000_000_000, `1500 关终焉 Boss 血量过高产生死局: ${boss1500}`);
  assert(boss1500 > boss300 * 50, `1500 关相对 300 关递进不足`);

  // 2. 传送阵 1500 关不越界
  save.data.bestWave = 1500;
  assert(save.getUnlockedChapterStartWave() === 1500, '1500 关传送阵越界');

  // 3. 熔炉无永动机漏洞（即使满级丹火根 + 紫金丹火心法，抽1融1净灵石必 < 0）
  save.data.talents.danhuo = 50;
  const battle = new BattleSession(save, sound, telemetry);
  battle.startNewRun('defense', false, 1);
  battle.activeRelics.push('relic_melt_master');
  battle.spiritStones = 500;
  const beforeDraw = battle.spiritStones;
  const drawCost = battle.getCurrentDrawCost();
  assert(battle.summonTile(), '抽字失败');
  const drawnCell = battle.inspectedCell!;
  assert(battle.meltCellTile(drawnCell), '融字失败');
  assert(
    battle.spiritStones < beforeDraw,
    `熔炉返灵产生永动机: drawCost=${drawCost}, before=${beforeDraw}, after=${battle.spiritStones}`
  );

  // 4. 续关快照 5 项遗漏字段完整存取
  battle.relicStacks['relic_eternal_might'] = 4;
  battle.soulHarvestStacks = 55;
  battle.idiomAmpStacks = 7;
  battle.furnace.extraAegisCharges = 2;
  battle.supplyUsedInRun = true;
  const snap = battle.exportSnapshot();
  const battle2 = new BattleSession(save, sound, telemetry);
  battle2.restoreSnapshot(snap);
  assert(battle2.relicStacks['relic_eternal_might'] === 4, '快照丢 relicStacks');
  assert(battle2.soulHarvestStacks === 55, '快照丢 soulHarvestStacks');
  assert(battle2.idiomAmpStacks === 7, '快照丢 idiomAmpStacks');
  assert(battle2.furnace.extraAegisCharges === 2, '快照丢 extraAegisCharges');
  assert(battle2.supplyUsedInRun === true, '快照丢 supplyUsedInRun');

  // 5. 每日同题公平性（禁雷符 & 禁神石）
  save.data.shopItems['thunder_talisman'] = 5;
  save.data.shopItems['ascend_stone'] = 5;
  const daily = new BattleSession(save, sound, telemetry);
  daily.startNewRun('daily_seed', false, 1);
  assert(daily.castThunderTalisman() === false, '每日同题未禁用雷符');
  assert(daily.useAscendStone() === false, '每日同题未禁用神石');

  // 6. 老玩家图鉴全解锁仍可推进融合悬赏
  save.data.unlockedChars.push('fusion_zhu');
  const fusionBounty = save.data.bountyProgress['fusion_craft'] ?? 0;
  battle.startNewRun('defense', false, 1);
  const c1 = battle.board.getCell(2, 1)!;
  const c2 = battle.board.getCell(2, 2)!;
  c1.unlocked = true;
  c2.unlocked = true;
  c1.tile = { uid: 't1', charKey: 'jian', tier: 2, attackCooldown: 0, produceTimer: 0, mergeAnimTimer: 0, blessSpeedBonus: 0 };
  c2.tile = { uid: 't2', charKey: 'lei', tier: 2, attackCooldown: 0, produceTimer: 0, mergeAnimTimer: 0, blessSpeedBonus: 0 };
  assert(battle.moveOrMergeCell(c1, c2), '剑+雷融合失败');
  assert(
    (save.data.bountyProgress['fusion_craft'] ?? 0) === fusionBounty + 1,
    '老玩家重复融合未推进悬赏进度'
  );

  // 7. 灵笔禁止覆盖融合神字
  battle.brushCount = 3;
  assert(battle.openBrushOnCell(c2) === false, '灵笔允许洗掉融合神字');

  // 8. 太荒九曲阵高关开局补偿与防永动机
  save.data.taihuangStage = 200;
  const th = new TaihuangSession(save, sound);
  th.startRun();
  assert(th.spiritStones > 1000, `太荒 200 关开局灵石不足: ${th.spiritStones}`);
  assert(th.pads[4].tile!.tier >= 3, `太荒 200 关开局字块品阶过低: Lv.${th.pads[4].tile!.tier}`);
  const thBefore = th.spiritStones;
  th.pads[0].unlocked = true;
  th.pads[0].tile = null;
  th.summonDisciple();
  const latestPad = th.inspectedPad!;
  th.meltPadTile(latestPad);
  assert(th.spiritStones < thBefore, '太荒熔炉仍存在永动机');

  // 9. 万仙论道 PvP 1500 阶主殿不 1 刀秒杀
  save.data.realmIndex = 17; // 鸿蒙道祖
  save.data.talents.hulu = 40;
  save.data.pvpStage = 1500;
  const pvp = new PvpDuelSession(save, sound);
  pvp.startMatch();
  console.log(
    `[PvP 1500阶] 我方主殿HP=${pvp.playerFurnace.maxHp}, 敌方主殿HP=${pvp.enemyFurnace.maxHp}`
  );
  assert(pvp.playerFurnace.maxHp > 300_000, `PvP 1500阶满级道祖主殿血量过低: ${pvp.playerFurnace.maxHp}`);

  // 10. TileCache LRU 上限校验
  const cache = new TileCache(platform);
  for (let i = 0; i < 150; i++) {
    cache.getTileSurface('jian', (i % 9) + 1, 40 + i * 4);
  }
  assert((cache as any).cache.size <= 96, `TileCache 超出 LRU 上限: ${(cache as any).cache.size}`);

  console.log('✅ 全部 10 项上线前核心回归校验 100% 通过！');
}

runAllChecks();
