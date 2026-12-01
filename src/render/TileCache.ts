import { ALL_CHARS_MAP, getCharPanelAtk } from '../data/chars';
import { ELEMENT_META } from '../data/elements';
import { PALETTE, TIER_STYLES } from '../data/palette';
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
 * 立体温润玉石书法字块离屏缓存器（三重直观等级与属性辨识升级版）：
 * 1. 左上角高对比胶囊角标：直接显示 `Lv.1` ~ `Lv.6`；
 * 2. 右上角五灵属性小色印：直接显示 `金/火/雷/冰/风/辅`；
 * 3. 底部点亮品阶星芒 `★` ~ `★★★★★★` + 直观攻击/产矿简标！
 */
export class TileCache {
  private cache = new Map<string, any>();

  constructor(private readonly platform: IPlatformAdapter) {}

  clear(): void {
    this.cache.clear();
  }

  getTileSurface(charKey: string, tier: number, pixelSize: number): any {
    const sz = Math.max(36, Math.round(pixelSize));
    const cacheKey = `v3_${charKey}_${tier}_${sz}`;
    const hit = this.cache.get(cacheKey);
    if (hit) return hit;

    const { canvas, ctx } = this.platform.createOffscreenSurface(sz, sz);
    const cfg = ALL_CHARS_MAP[charKey];
    const style = TIER_STYLES[tier] ?? TIER_STYLES[1];
    const elemMeta = ELEMENT_META[cfg?.element ?? 'support'];

    const pad = Math.max(2, Math.round(sz * 0.04));
    const cardW = sz - pad * 2;
    const cardH = sz - pad * 2 - Math.round(sz * 0.045);
    const radius = Math.round(sz * 0.17);

    ctx.save();

    // 1. 底部立体玉牌厚度底座（随等级加深发光感）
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

    // 3. 外边框（高等级双层金线描边）
    ctx.lineWidth = tier >= 4 ? Math.max(2.2, sz * 0.036) : Math.max(1.5, sz * 0.025);
    ctx.strokeStyle = style.border;
    ctx.stroke();

    if (cfg?.kind === 'fusion' || cfg?.kind === 'wildcard' || tier >= 3) {
      drawRoundedRect(ctx, pad + 3, pad + 3, cardW - 6, cardH - 6, Math.max(4, radius - 3));
      ctx.lineWidth = 1;
      ctx.strokeStyle =
        cfg?.kind === 'fusion' ? 'rgba(200, 62, 55, 0.52)' : 'rgba(201, 138, 43, 0.55)';
      ctx.stroke();
    }

    // 4. 【核心升级】左上角高对比等级胶囊标：`Lv.1` ~ `Lv.6`
    const lvW = Math.max(24, Math.round(sz * 0.39));
    const lvH = Math.max(12, Math.round(sz * 0.19));
    const lvX = pad + Math.round(sz * 0.045);
    const lvY = pad + Math.round(sz * 0.045);
    drawRoundedRect(ctx, lvX, lvY, lvW, lvH, Math.round(lvH * 0.42));
    ctx.fillStyle = tier >= 5 ? PALETTE.cinnabar : tier >= 3 ? '#1F2937' : 'rgba(31, 27, 24, 0.82)';
    ctx.fill();

    ctx.fillStyle = tier >= 4 ? '#FDE68A' : '#FAF6EE';
    ctx.font = `bold ${Math.max(8, Math.round(lvH * 0.72))}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Lv.${tier}`, lvX + lvW / 2, lvY + lvH / 2 + 0.5);

    // 5. 右上角五灵属性色印：`金/火/雷/冰/风/辅`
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
    ctx.strokeStyle = 'rgba(255, 252, 245, 0.84)';
    ctx.strokeText(cfg?.hanzi ?? '道', sz / 2, centerY);

    ctx.fillStyle = cfg?.kind === 'wildcard' ? '#B45309' : style.textColor;
    ctx.fillText(cfg?.hanzi ?? '道', sz / 2, centerY);

    // 7. 底部直观战力/功能数值条 + 星级圆点（1~6颗星一眼辨等级）
    const statFont = Math.max(8, Math.round(sz * 0.135));
    ctx.font = `bold ${statFont}px sans-serif`;
    let bottomLabel = '';
    if (charKey === 'zhen') {
      bottomLabel = '十字增伤';
    } else if (charKey === 'ju') {
      bottomLabel = `+${style.juProducePer3s}灵`;
    } else if (charKey === 'fusion_xian') {
      bottomLabel = `+${style.juProducePer3s * 2}灵`;
    } else if (charKey === 'dun' || charKey === 'fusion_lian') {
      bottomLabel = `盾+${Math.round((charKey === 'fusion_lian' ? 22 : 12) * style.powerMult)}`;
    } else if (charKey === 'wildcard_dao') {
      bottomLabel = '万能+1级';
    } else {
      const panelAtk = getCharPanelAtk(charKey, tier);
      bottomLabel = `攻${panelAtk}`;
    }

    ctx.fillStyle = cfg?.kind === 'fusion' ? PALETTE.cinnabarDark : '#3B332B';
    ctx.fillText(bottomLabel, sz / 2, pad + cardH * 0.78);

    // 最底部 1~6 颗品阶金星圆豆
    const dotR = Math.max(1.6, sz * 0.026);
    const dotGap = dotR * 2.6;
    const totalDotsW = (tier - 1) * dotGap;
    const dotStartX = sz / 2 - totalDotsW / 2;
    const dotY = pad + cardH * 0.91;
    for (let i = 0; i < tier; i++) {
      ctx.beginPath();
      ctx.arc(dotStartX + i * dotGap, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = tier >= 5 ? PALETTE.cinnabar : '#D97706';
      ctx.fill();
    }

    ctx.restore();
    this.cache.set(cacheKey, canvas);
    return canvas;
  }
}
