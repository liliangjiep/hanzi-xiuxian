import { ALL_CHARS_MAP, getCharPanelAtk } from '../data/chars';
import { ELEMENT_META } from '../data/elements';
import { formatCompactNum, PALETTE, TIER_STYLES } from '../data/palette';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';

export const BRUSH_FONT = `"Ma Shan Zheng", "XiuxianBrush", "STKaiti", "KaiTi", serif`;
export const SERIF_FONT = `"Noto Serif SC", "Songti SC", "SimSun", serif`;

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D | any,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * 立体温润玉石书法字块离屏缓存器（支持 Lv.1 凡品 ~ Lv.9 鸿蒙神品 & 大数值精简防溢出）
 */
export class TileCache {
  private static readonly MAX_CACHE_ENTRIES = 96;
  private cache = new Map<string, any>();

  constructor(private readonly platform: IPlatformAdapter) {}

  clear(): void {
    this.cache.clear();
  }

  getTileSurface(charKey: string, tier: number, pixelSize: number): any {
    const isMini = pixelSize < 34;
    // 按 4px 量化逻辑尺寸，并采用 2.5 倍超采样离屏绘制，根治 Retina 屏与微信重压缩下的字块模糊
    const sz = isMini ? 28 : Math.max(36, Math.round(pixelSize / 4) * 4);
    const tileDpr = 2.5;
    const physSz = Math.round(sz * tileDpr);
    const clampedTier = Math.max(1, Math.min(9, tier));
    const cacheKey = `v5_${charKey}_${clampedTier}_${sz}_${isMini ? 'm' : 'f'}`;
    const hit = this.cache.get(cacheKey);
    if (hit) {
      // LRU 刷新访问顺序
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, hit);
      return hit;
    }

    const { canvas, ctx } = this.platform.createOffscreenSurface(physSz, physSz);
    const cfg = ALL_CHARS_MAP[charKey];
    const style = TIER_STYLES[clampedTier] ?? TIER_STYLES[1];
    const elemMeta = ELEMENT_META[cfg?.element ?? 'support'];

    ctx.save();
    ctx.scale(tileDpr, tileDpr);

    // 极小预览槽位（如 1v1 敌方顶栏缩略格）仅绘制醒目大字与五行色框，不画 4px 微缩数字防止糊字
    if (isMini) {
      drawRoundedRect(ctx, 1.5, 1.5, sz - 3, sz - 3, 5);
      ctx.fillStyle = style.jadeTop;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = elemMeta.color;
      ctx.stroke();

      ctx.font = `bold ${Math.round(sz * 0.58)}px ${BRUSH_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = style.textColor;
      ctx.fillText(cfg?.hanzi ?? '道', sz / 2, sz / 2 + 1);
      ctx.restore();
      this.storeCache(cacheKey, canvas);
      return canvas;
    }

    const pad = Math.max(2, Math.round(sz * 0.04));
    const cardW = sz - pad * 2;
    const cardH = sz - pad * 2 - Math.round(sz * 0.045);
    const radius = Math.round(sz * 0.17);

    // 1. 底部立体玉牌厚度底座
    drawRoundedRect(ctx, pad, pad + Math.round(sz * 0.05), cardW, cardH, radius);
    ctx.fillStyle = style.border;
    ctx.fill();

    // 2. 玉牌主表面径向渐变
    const grad = ctx.createRadialGradient(
      sz * 0.38,
      sz * 0.32,
      sz * 0.05,
      sz * 0.5,
      sz * 0.52,
      sz * 0.66
    );
    grad.addColorStop(0, style.jadeTop);
    grad.addColorStop(1, style.jadeBottom);

    drawRoundedRect(ctx, pad, pad, cardW, cardH, radius);
    ctx.fillStyle = grad;
    ctx.fill();

    // 3. 外边框（Lv.7~9 神品双金边神辉）
    ctx.lineWidth = clampedTier >= 7 ? Math.max(2.6, sz * 0.042) : clampedTier >= 4 ? Math.max(2.2, sz * 0.036) : Math.max(1.5, sz * 0.025);
    ctx.strokeStyle = style.border;
    ctx.stroke();

    if (cfg?.kind === 'fusion' || cfg?.kind === 'wildcard' || clampedTier >= 3) {
      drawRoundedRect(ctx, pad + 3, pad + 3, cardW - 6, cardH - 6, Math.max(4, radius - 3));
      ctx.lineWidth = clampedTier >= 7 ? 1.5 : 1;
      ctx.strokeStyle =
        clampedTier >= 7
          ? '#F59E0B'
          : cfg?.kind === 'fusion'
            ? 'rgba(200, 62, 55, 0.52)'
            : 'rgba(201, 138, 43, 0.55)';
      ctx.stroke();
    }

    // 4. 左上角高对比等级胶囊标：`Lv.1` ~ `Lv.9`（严格按比例缩放，防止 44px 小格遮挡主汉字）
    const lvW = Math.round(sz * 0.38);
    const lvH = Math.round(sz * 0.165);
    const lvX = pad + Math.round(sz * 0.045);
    const lvY = pad + Math.round(sz * 0.042);
    drawRoundedRect(ctx, lvX, lvY, lvW, lvH, Math.round(lvH * 0.42));
    ctx.fillStyle =
      clampedTier >= 7
        ? '#7F1D1D'
        : clampedTier >= 5
          ? PALETTE.cinnabar
          : clampedTier >= 3
            ? '#1F2937'
            : 'rgba(31, 27, 24, 0.85)';
    ctx.fill();

    ctx.fillStyle = clampedTier >= 4 ? '#FDE68A' : '#FAF6EE';
    ctx.font = `bold ${Math.max(7, Math.round(lvH * 0.74))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Lv.${clampedTier}`, lvX + lvW / 2, lvY + lvH / 2 + 0.5);

    // 5. 右上角五灵属性色印
    const sealSz = Math.round(sz * 0.18);
    const sealX = pad + cardW - sealSz - Math.round(sz * 0.045);
    const sealY = lvY;
    drawRoundedRect(ctx, sealX, sealY, sealSz, sealSz, 3.5);
    ctx.fillStyle = elemMeta.color;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${Math.max(7, Math.round(sealSz * 0.72))}px ${SERIF_FONT}`;
    ctx.fillText(elemMeta.short, sealX + sealSz / 2, sealY + sealSz / 2 + 0.5);

    // 6. 居中毛笔书法大字（与顶部等级标、底部数值留足呼吸净空）
    const mainFontPx = Math.round(sz * 0.37);
    ctx.font = `${mainFontPx}px ${BRUSH_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerY = pad + cardH * 0.51;

    ctx.lineWidth = Math.max(2, sz * 0.032);
    ctx.strokeStyle = 'rgba(255, 252, 245, 0.86)';
    ctx.strokeText(cfg?.hanzi ?? '道', sz / 2, centerY);

    ctx.fillStyle = cfg?.kind === 'wildcard' ? '#B45309' : style.textColor;
    ctx.fillText(cfg?.hanzi ?? '道', sz / 2, centerY);

    // 7. 底部直观战力/功能数值条（支持万/亿单位简写，严控不溢出）
    const statFont = Math.max(8, Math.round(sz * 0.132));
    ctx.font = `bold ${statFont}px sans-serif`;
    let bottomLabel = '';
    if (charKey === 'zhen') {
      bottomLabel = '十字增伤';
    } else if (charKey === 'sheng') {
      bottomLabel = '九宫圣光';
    } else if (charKey === 'ju') {
      bottomLabel = `+${formatCompactNum(style.juProducePer3s)}灵`;
    } else if (charKey === 'fusion_xian') {
      bottomLabel = `+${formatCompactNum(style.juProducePer3s * 1.8)}灵`;
    } else if (charKey === 'dun' || charKey === 'fusion_lian') {
      bottomLabel = `盾+${formatCompactNum((charKey === 'fusion_lian' ? 22 : 12) * style.powerMult)}`;
    } else if (charKey === 'wildcard_dao') {
      bottomLabel = '万能+1级';
    } else {
      const panelAtk = getCharPanelAtk(charKey, clampedTier);
      bottomLabel = `攻${formatCompactNum(panelAtk)}`;
    }

    ctx.fillStyle = '#1F1B18';
    ctx.fillText(bottomLabel, sz / 2, pad + cardH * 0.78, cardW - 6);

    // 最底部星级圆豆（Lv.1~6 显示 1~6 圆星，Lv.7~9 显示圣冠双排/璀璨菱星）
    const dotY = pad + cardH * 0.91;
    if (clampedTier <= 6) {
      const dotR = Math.max(1.5, sz * 0.025);
      const dotGap = dotR * 2.5;
      const totalDotsW = (clampedTier - 1) * dotGap;
      const dotStartX = sz / 2 - totalDotsW / 2;
      for (let i = 0; i < clampedTier; i++) {
        ctx.beginPath();
        ctx.arc(dotStartX + i * dotGap, dotY, dotR, 0, Math.PI * 2);
        ctx.fillStyle = clampedTier >= 5 ? PALETTE.cinnabar : '#D97706';
        ctx.fill();
      }
    } else {
      ctx.font = `bold ${Math.max(7.5, Math.round(sz * 0.12))}px ${SERIF_FONT}`;
      ctx.fillStyle = clampedTier === 9 ? '#7F1D1D' : clampedTier === 8 ? '#581C87' : '#065F46';
      ctx.fillText(`★${style.name}★`, sz / 2, dotY);
    }

    ctx.restore();
    this.storeCache(cacheKey, canvas);
    return canvas;
  }

  private storeCache(cacheKey: string, canvas: any): void {
    if (this.cache.size >= TileCache.MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(cacheKey, canvas);
  }
}
