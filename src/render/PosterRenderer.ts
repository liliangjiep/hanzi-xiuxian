import { BattleSession } from '../core/BattleSession';
import { SeededRng } from '../core/rng';
import { ALL_CHARS_MAP } from '../data/chars';
import { PALETTE } from '../data/palette';
import { getRealmByBestWave } from '../data/talents';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { AssetLoader } from './AssetLoader';
import { BRUSH_FONT, drawRoundedRect, SERIF_FONT, TileCache } from './TileCache';

/**
 * 离屏生成宋代宣纸水墨渡劫战报海报（供微信转发与 H5 保存分享）
 */
export class PosterRenderer {
  constructor(
    private readonly platform: IPlatformAdapter,
    private readonly assets: AssetLoader,
    private readonly tileCache: TileCache
  ) {}

  renderPoster(session: BattleSession, bestWaveOverall: number): any {
    const w = 600;
    const h = 820;
    const { canvas, ctx } = this.platform.createOffscreenSurface(w, h);

    // 1. 宣纸底图与古籍双线边框
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fillRect(0, 0, w, h);

    const bg = this.assets.get('bg_home');
    if (bg) {
      ctx.globalAlpha = 0.42;
      ctx.drawImage(bg, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    drawRoundedRect(ctx, 22, 22, w - 44, h - 44, 14);
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();

    drawRoundedRect(ctx, 30, 30, w - 60, h - 60, 10);
    ctx.lineWidth = 1;
    ctx.strokeStyle = PALETTE.gold;
    ctx.stroke();

    // 2. 顶部卷轴横眉与标题
    const orn = this.assets.get('scroll_ornament');
    if (orn) {
      ctx.drawImage(orn, (w - 360) / 2, 42, 360, 82);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `46px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('汉字修仙 · 渡劫战报', w / 2, 138);

    const isDaily = session.mode === 'daily_seed';
    const subTag = isDaily
      ? `每日同题擂台 · ${SeededRng.getTodayKey()}（同样的字牌你能过几波？）`
      : '镇妖守炉 · 宗门演武录';
    ctx.font = `bold 17px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(subTag, w / 2, 182);

    // 3. 核心战绩大数字与境界道号印
    const realm = getRealmByBestWave(Math.max(bestWaveOverall, session.wave));
    drawRoundedRect(ctx, 64, 214, w - 128, 156, 14);
    ctx.fillStyle = 'rgba(221, 209, 188, 0.55)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `bold 20px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('本次镇守天劫波次', w / 2, 250);

    ctx.font = `68px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(`第 ${session.wave} 波`, w / 2, 308);

    ctx.font = `bold 19px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`敕封道号：【${realm.title}】`, w / 2, 350);

    // 4. 终局棋盘前 5 强镇阵灵字展示
    ctx.font = `bold 19px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('—— 终局镇阵本命灵字 ——', w / 2, 412);

    const topTiles = session.board.cells
      .filter((c) => c.tile !== null)
      .map((c) => c.tile!)
      .sort((a, b) => {
        const aFusion = ALL_CHARS_MAP[a.charKey]?.kind === 'fusion' ? 0.5 : 0;
        const bFusion = ALL_CHARS_MAP[b.charKey]?.kind === 'fusion' ? 0.5 : 0;
        return b.tier + bFusion - (a.tier + aFusion);
      })
      .slice(0, 5);

    const tileSize = 78;
    const gap = 14;
    const rowWidth = Math.max(1, topTiles.length) * tileSize + Math.max(0, topTiles.length - 1) * gap;
    let startX = (w - rowWidth) / 2;
    for (const t of topTiles) {
      const surf = this.tileCache.getTileSurface(t.charKey, t.tier, tileSize);
      ctx.drawImage(surf, startX, 442, tileSize, tileSize);
      startX += tileSize + gap;
    }
    if (topTiles.length === 0) {
      ctx.font = `18px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkSubtle;
      ctx.fillText('丹炉初开，尚待布阵', w / 2, 480);
    }

    // 5. 点亮的四字神通与朱砂落款印
    const idiomText =
      session.activeIdioms.length > 0
        ? session.activeIdioms.map((i) => `【${i.name}】`).join('  ')
        : '暂未觉醒四字神通';
    ctx.font = `bold 20px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(`觉醒神通：${idiomText}`, w / 2, 578);

    // 底部宣纸寄语与朱砂方印
    ctx.font = `28px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('一字成阵 · 万剑归宗 · 邀道友共护仙炉', w / 2 - 28, 706);

    drawRoundedRect(ctx, w - 128, 666, 72, 72, 8);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fill();
    ctx.font = `bold 22px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText('护炉', w - 92, 690);
    ctx.fillText('仙印', w - 92, 718);

    return canvas;
  }
}
