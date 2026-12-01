import { VisualEvent } from '../core/BattleSession';
import { PALETTE } from '../data/palette';
import { BRUSH_FONT, drawRoundedRect, SERIF_FONT } from './TileCache';

interface FloatingLabel {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface InkRing {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface LightningArc {
  points: Array<{ x: number; y: number }>;
  color: string;
  life: number;
  maxLife: number;
}

interface IdiomBannerAnim {
  name: string;
  color: string;
  life: number;
  maxLife: number;
}

/**
 * 水墨粒子、天雷折线、飘字与四字神通全屏大招演出系统
 */
export class EffectSystem {
  private labels: FloatingLabel[] = [];
  private rings: InkRing[] = [];
  private arcs: LightningArc[] = [];
  private banner: IdiomBannerAnim | null = null;
  public screenShakeTimer = 0;

  consumeEvents(
    events: VisualEvent[],
    arenaRect: { x: number; y: number; w: number; h: number },
    boardRect: { x: number; y: number; w: number; h: number }
  ): void {
    while (events.length > 0) {
      const ev = events.shift()!;
      if (ev.kind === 'float_text') {
        const inBoard = ev.y > 1.0;
        const px = inBoard
          ? boardRect.x + ev.x * boardRect.w
          : arenaRect.x + ev.x * arenaRect.w;
        const py = inBoard
          ? boardRect.y + (ev.y - 1.0) * boardRect.h
          : arenaRect.y + ev.y * arenaRect.h;
        this.labels.push({
          x: px,
          y: py,
          vy: -36,
          text: ev.text ?? '',
          color: ev.color ?? PALETTE.inkChar,
          life: 0.78,
          maxLife: 0.78
        });
      } else if (ev.kind === 'explosion') {
        this.rings.push({
          x: arenaRect.x + ev.x * arenaRect.w,
          y: arenaRect.y + ev.y * arenaRect.h,
          maxRadius: (ev.radius ?? 0.14) * arenaRect.w,
          color: ev.color ?? PALETTE.cinnabar,
          life: 0.34,
          maxLife: 0.34
        });
      } else if (ev.kind === 'merge_burst') {
        const px = boardRect.x + ev.x * boardRect.w;
        const py = boardRect.y + ev.y * boardRect.h;
        this.rings.push({
          x: px,
          y: py,
          maxRadius: boardRect.w * 0.18,
          color: ev.color ?? PALETTE.gold,
          life: 0.42,
          maxLife: 0.42
        });
        if (ev.text) {
          this.labels.push({
            x: px,
            y: py - 18,
            vy: -28,
            text: ev.text,
            color: ev.color ?? PALETTE.cinnabar,
            life: 0.95,
            maxLife: 0.95
          });
        }
      } else if (ev.kind === 'lightning_chain' && ev.points) {
        this.arcs.push({
          points: ev.points.map((pt) => ({
            x: arenaRect.x + pt.x * arenaRect.w,
            y: arenaRect.y + pt.y * arenaRect.h
          })),
          color: ev.color ?? '#7C3AED',
          life: 0.22,
          maxLife: 0.22
        });
      } else if (ev.kind === 'furnace_nova') {
        const px = arenaRect.x + arenaRect.w * 0.5;
        const py = arenaRect.y + arenaRect.h * 0.98;
        this.rings.push({
          x: px,
          y: py,
          maxRadius: arenaRect.w * 0.65,
          color: ev.color ?? PALETTE.gold,
          life: 0.55,
          maxLife: 0.55
        });
        this.screenShakeTimer = 0.24;
        if (ev.text) {
          this.labels.push({
            x: px,
            y: py - 26,
            vy: -24,
            text: ev.text,
            color: ev.color ?? PALETTE.cinnabar,
            life: 1.25,
            maxLife: 1.25
          });
        }
      } else if (ev.kind === 'idiom_cast' && ev.idiomName) {
        this.banner = {
          name: ev.idiomName,
          color: ev.color ?? PALETTE.cinnabar,
          life: 1.35,
          maxLife: 1.35
        };
        this.screenShakeTimer = 0.28;
      }
    }
  }

  update(dt: number): void {
    if (this.screenShakeTimer > 0) {
      this.screenShakeTimer = Math.max(0, this.screenShakeTimer - dt);
    }

    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.y += l.vy * dt;
      l.life -= dt;
      if (l.life <= 0) this.labels.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const a = this.arcs[i];
      a.life -= dt;
      if (a.life <= 0) this.arcs.splice(i, 1);
    }

    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }
  }

  render(ctx: CanvasRenderingContext2D, screenW: number, screenH: number): void {
    ctx.save();

    // 1. 水墨扩散光环
    for (const r of this.rings) {
      const p = 1 - r.life / r.maxLife;
      const radius = r.maxRadius * (0.25 + 0.75 * p);
      ctx.globalAlpha = Math.max(0, (1 - p) * 0.65);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.5, 5 * (1 - p));
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2. 天雷锯齿闪电链
    for (const a of this.arcs) {
      const alpha = a.life / a.maxLife;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      a.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else {
          const prev = a.points[idx - 1];
          const midX = (prev.x + pt.x) / 2 + (Math.random() - 0.5) * 14;
          const midY = (prev.y + pt.y) / 2 + (Math.random() - 0.5) * 10;
          ctx.lineTo(midX, midY);
          ctx.lineTo(pt.x, pt.y);
        }
      });
      ctx.stroke();
    }

    // 3. 伤害/产矿飘字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const l of this.labels) {
      const alpha = Math.min(1, (l.life / l.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(243, 237, 226, 0.92)';
      ctx.strokeText(l.text, l.x, l.y);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y);
    }

    // 4. 四字神通全屏水墨横幅演出
    if (this.banner) {
      const progress = 1 - this.banner.life / this.banner.maxLife;
      const fade =
        progress < 0.15
          ? progress / 0.15
          : progress > 0.78
            ? (1 - progress) / 0.22
            : 1;

      ctx.globalAlpha = fade * 0.36;
      ctx.fillStyle = '#1F1B18';
      ctx.fillRect(0, 0, screenW, screenH);

      ctx.globalAlpha = fade;
      const bw = screenW * 0.82;
      const bh = 78;
      const bx = (screenW - bw) / 2;
      const by = screenH * 0.27;

      drawRoundedRect(ctx, bx, by, bw, bh, 12);
      ctx.fillStyle = PALETTE.paperLight;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();

      ctx.font = `42px ${BRUSH_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(this.banner.name, screenW * 0.46, by + bh / 2 + 2);

      // 朱砂神通印章砸落
      const sealSize = 42;
      const sx = bx + bw - sealSize - 18;
      const sy = by + (bh - sealSize) / 2;
      drawRoundedRect(ctx, sx, sy, sealSize, sealSize, 6);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText('神通', sx + sealSize / 2, sy + sealSize / 2);
    }

    ctx.restore();
  }
}
