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
    // 按 4px 量化尺寸，避免拖拽缩放/屏幕微差产生海量碎片离屏画布
    const sz = Math.max(36, Math.round(pixelSize / 4) * 4);
    const clampedTier = Math.max(1, Math.min(9, tier));
    const cacheKey = `v4_${charKey}_${clampedTier}_${sz}`;
    const hit = this.cache.get(cacheKey);
    if (hit) {
      // LRU 刷新访问顺序
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, hit);
      return hit;
    }

    const { canvas, ctx } = this.platform.createOffscreenSurface(sz, sz);
    const cfg = ALL_CHARS_MAP[charKey];
    const style = TIER_STYLES[clampedTier] ?? TIER_STYLES[1];
    const elemMeta = ELEMENT_META[cfg?.element ?? 'support'];

    const pad = Math.max(2, Math.round(sz * 0.04));
    const cardW = sz - pad * 2;
    const cardH = sz - pad * 2 - Math.round(sz * 0.045);
    const radius = Math.round(sz * 0.17);

    ctx.save();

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

    // 4. 左上角高对比等级胶囊标：`Lv.1` ~ `Lv.9`
    const lvW = Math.max(24, Math.round(sz * 0.41));
    const lvH = Math.max(12, Math.round(sz * 0.19));
    const lvX = pad + Math.round(sz * 0.045);
    const lvY = pad + Math.round(sz * 0.045);
    drawRoundedRect(ctx, lvX, lvY, lvW, lvH, Math.round(lvH * 0.42));
    ctx.fillStyle =
      clampedTier >= 7
        ? '#7F1D1D'
        : clampedTier >= 5
          ? PALETTE.cinnabar
          : clampedTier >= 3
            ? '#1F2937'
            : 'rgba(31, 27, 24, 0.82)';
    ctx.fill();

    ctx.fillStyle = clampedTier >= 4 ? '#FDE68A' : '#FAF6EE';
    ctx.font = `bold ${Math.max(8, Math.round(lvH * 0.72))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Lv.${clampedTier}`, lvX + lvW / 2, lvY + lvH / 2 + 0.5);

    // 5. 右上角五灵属性色印
    const sealSz = Math.max(12, Math.round(sz * 0.2));
    const sealX = pad + cardW - sealSz - Math.round(sz * 0.045);
    const sealY = lvY;
    drawRoundedRect(ctx, sealX, sealY, sealSz, sealSz, 4);
    ctx.fillStyle = elemMeta.color;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${Math.max(8, Math.round(sealSz * 0.7))}px ${SERIF_FONT}`;
    ctx.fillText(elemMeta.short, sealX + sealSz / 2, sealY + sealSz / 2 + 0.5);

    // 6. 居中毛笔书法大字
    const mainFontPx = Math.round(sz * 0.42);
    ctx.font = `${mainFontPx}px ${BRUSH_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerY = pad + cardH * 0.48;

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

    ctx.fillStyle = cfg?.kind === 'fusion' ? PALETTE.cinnabarDark : '#3B332B';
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
      ctx.font = `bold ${Math.max(7, Math.round(sz * 0.115))}px ${SERIF_FONT}`;
      ctx.fillStyle = clampedTier === 9 ? '#991B1B' : clampedTier === 8 ? '#6B21A8' : '#047857';
      ctx.fillText(`★${style.name}★`, sz / 2, dotY);
    }

    ctx.restore();
    if (this.cache.size >= TileCache.MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(cacheKey, canvas);
    return canvas;
  }
}
