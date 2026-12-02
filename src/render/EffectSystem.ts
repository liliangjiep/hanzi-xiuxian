import { VisualEvent } from '../core/BattleSession';
import { PALETTE } from '../data/palette';
import { BRUSH_FONT, drawRoundedRect, SERIF_FONT } from './TileCache';

interface FloatingLabel {
  x: number;
  y: number;
  minY: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  isBoardLabel: boolean;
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

interface UltStreak {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
}

/**
 * 水墨粒子、双层紫白闪电链、全屏神通飞剑洗地与侧翼防遮挡伤害飘字系统
 */
export class EffectSystem {
  private labels: FloatingLabel[] = [];
  private rings: InkRing[] = [];
  private arcs: LightningArc[] = [];
  private ultStreaks: UltStreak[] = [];
  private banner: IdiomBannerAnim | null = null;
  private flankSide: 1 | -1 = 1;
  public screenShakeTimer = 0;

  /** 清空所有瞬时特效对象（用于切换场景或响应微信内存告警） */
  clear(): void {
    this.labels.length = 0;
    this.rings.length = 0;
    this.arcs.length = 0;
    this.ultStreaks.length = 0;
    this.banner = null;
    this.screenShakeTimer = 0;
  }

  consumeEvents(
    events: VisualEvent[],
    arenaRect: { x: number; y: number; w: number; h: number },
    boardRect: { x: number; y: number; w: number; h: number }
  ): void {
    while (events.length > 0) {
      const ev = events.shift()!;
      if (ev.kind === 'float_text') {
        const inBoard = ev.y > 1.0;
        const txt = ev.text ?? '';
        let px = inBoard
          ? boardRect.x + ev.x * boardRect.w
          : arenaRect.x + ev.x * arenaRect.w;
        let py = inBoard
          ? boardRect.y + (ev.y - 1.0) * boardRect.h
          : arenaRect.y + ev.y * arenaRect.h;

        let vx = 0;
        let vy = -34;
        const minY = inBoard ? 8 : arenaRect.y + 13;

        if (!inBoard) {
          // 判断是否为高频战斗受击跳字：自动移至目标左右两侧翼或斜上方，彻底让出中央 Boss 立绘视野且严禁越过战场顶边遮挡按钮！
          const isCombatHit =
            txt.includes('暴') ||
            txt.includes('克') ||
            txt.includes('闪避') ||
            txt.includes('-') ||
            /^\d/.test(txt);

          if (isCombatHit) {
            this.flankSide = this.flankSide === 1 ? -1 : 1;
            // 若目标靠左边界则固定往右抛，靠右边界则往左抛；居中 Boss 则左右双翼对称外抛（偏移 54~66px 避开立绘本体）
            let side: 1 | -1 = this.flankSide;
            if (ev.x < 0.24) side = 1;
            else if (ev.x > 0.76) side = -1;

            const nearTopEdge = ev.y < 0.2;
            const flankOffset = (nearTopEdge ? 58 : 54) + Math.random() * 14;
            px = Math.max(
              arenaRect.x + 36,
              Math.min(arenaRect.x + arenaRect.w - 36, px + side * flankOffset)
            );
            py = Math.max(minY, py - (nearTopEdge ? 6 : 20));
            vx = side * (nearTopEdge ? 28 : 22);
            vy = nearTopEdge ? -12 : -36;

            // 同侧飘字自动错行且严守顶边安全界，杜绝数字飞出战场盖住上方【合凡/淬阵】按钮！
            for (const existing of this.labels) {
              if (!existing.isBoardLabel && Math.abs(existing.x - px) < 42 && Math.abs(existing.y - py) < 17) {
                existing.y = Math.max(existing.minY, existing.y - 15);
              }
            }

            // 限制同屏最大战斗跳字数量为 8 条，淘汰最旧条目保持清爽
            const combatCount = this.labels.filter((l) => !l.isBoardLabel).length;
            if (combatCount >= 8) {
              const oldestIdx = this.labels.findIndex((l) => !l.isBoardLabel);
              if (oldestIdx >= 0) this.labels.splice(oldestIdx, 1);
            }
          } else {
            py = Math.max(minY, py);
            if (ev.y < 0.2) vy = -12;
          }
        }

        this.labels.push({
          x: px,
          y: py,
          minY,
          vx,
          vy,
          text: txt,
          color: ev.color ?? PALETTE.inkChar,
          isBoardLabel: inBoard,
          life: inBoard ? 0.75 : 0.64,
          maxLife: inBoard ? 0.75 : 0.64
        });
      } else if (ev.kind === 'explosion') {
        const rx = arenaRect.x + ev.x * arenaRect.w;
        const ry = arenaRect.y + ev.y * arenaRect.h;
        // 同一坐标附近已有光环时不再重复堆叠红圈，防止盖住 Boss 与丹炉！
        const duplicateRing = this.rings.some(
          (r) => Math.hypot(r.x - rx, r.y - ry) < 28 && r.life > 0.14
        );
        if (!duplicateRing && this.rings.length < 4) {
          this.rings.push({
            x: rx,
            y: ry,
            maxRadius: Math.min(48, (ev.radius ?? 0.12) * arenaRect.w),
            color: ev.color ?? PALETTE.cinnabar,
            life: 0.28,
            maxLife: 0.28
          });
        }
      } else if (ev.kind === 'merge_burst') {
        const px = boardRect.x + ev.x * boardRect.w;
        const py = boardRect.y + ev.y * boardRect.h;
        this.rings.push({
          x: px,
          y: py,
          maxRadius: boardRect.w * 0.16,
          color: ev.color ?? PALETTE.gold,
          life: 0.38,
          maxLife: 0.38
        });
        if (ev.text) {
          this.labels.push({
            x: px,
            y: py - 18,
            minY: 8,
            vx: 0,
            vy: -26,
            text: ev.text,
            color: ev.color ?? PALETTE.cinnabar,
            isBoardLabel: true,
            life: 0.9,
            maxLife: 0.9
          });
        }
      } else if (ev.kind === 'lightning_chain' && ev.points) {
        if (this.arcs.length < 4) {
          this.arcs.push({
            points: ev.points.map((pt) => ({
              x: arenaRect.x + pt.x * arenaRect.w,
              y: arenaRect.y + pt.y * arenaRect.h
            })),
            color: ev.color ?? '#7C3AED',
            life: 0.18,
            maxLife: 0.18
          });
        }
      } else if (ev.kind === 'furnace_nova') {
        const px = arenaRect.x + arenaRect.w * 0.5;
        const py = arenaRect.y + arenaRect.h * 0.96;
        this.rings.push({
          x: px,
          y: py,
          maxRadius: arenaRect.w * 0.45,
          color: ev.color ?? PALETTE.gold,
          life: 0.45,
          maxLife: 0.45
        });
        this.screenShakeTimer = 0.2;
        if (ev.text) {
          this.labels.push({
            x: px,
            y: arenaRect.y + 24, // 移至战场上方横条空域提示，不挡丹炉与Boss
            minY: arenaRect.y + 14,
            vx: 0,
            vy: -14,
            text: ev.text,
            color: ev.color ?? PALETTE.cinnabar,
            isBoardLabel: true,
            life: 1.15,
            maxLife: 1.15
          });
        }
      } else if (ev.kind === 'idiom_cast' && ev.idiomName) {
        const col = ev.color ?? PALETTE.cinnabar;
        this.banner = {
          name: ev.idiomName,
          color: col,
          life: 1.25,
          maxLife: 1.25
        };
        this.screenShakeTimer = 0.24;
        // v5.0 对标《赵云与阿斗》全屏神兵洗地演出：天际降下 12 道凌厉剑虹横扫战场！
        for (let k = 0; k < 12; k++) {
          const sx = arenaRect.x + (k / 11) * arenaRect.w * 0.92;
          const sy = arenaRect.y - 10 - (k % 3) * 28;
          this.ultStreaks.push({
            x: sx,
            y: sy,
            vx: 95,
            vy: 360 + (k % 4) * 45,
            color: col,
            life: 0.55 + (k % 3) * 0.08,
            maxLife: 0.62
          });
        }
      }
    }
  }

  update(dt: number): void {
    if (this.screenShakeTimer > 0) {
      this.screenShakeTimer = Math.max(0, this.screenShakeTimer - dt);
    }

    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.x += l.vx * dt;
      l.y = Math.max(l.minY, l.y + l.vy * dt);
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

    for (let i = this.ultStreaks.length - 1; i >= 0; i--) {
      const s = this.ultStreaks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) this.ultStreaks.splice(i, 1);
    }

    if (this.banner) {
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    }
  }

  render(ctx: CanvasRenderingContext2D, screenW: number, screenH: number): void {
    ctx.save();

    // 1. 双层爆裂冲击波与十字火花星芒
    for (const r of this.rings) {
      const p = 1 - r.life / r.maxLife;
      const radius = r.maxRadius * (0.28 + 0.72 * p);
      ctx.globalAlpha = Math.max(0, (1 - p) * 0.48);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.2, 3.2 * (1 - p));
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (p < 0.55) {
        ctx.strokeStyle = '#FFFBEB';
        ctx.lineWidth = 1.6;
        const spLen = radius * 0.45 * (1 - p);
        ctx.beginPath();
        ctx.moveTo(r.x - spLen, r.y);
        ctx.lineTo(r.x + spLen, r.y);
        ctx.moveTo(r.x, r.y - spLen);
        ctx.lineTo(r.x, r.y + spLen);
        ctx.stroke();
      }
    }

    // 1.5 全屏大招漫天飞剑/神虹洗地特效
    for (const s of this.ultStreaks) {
      const alpha = Math.min(0.88, (s.life / s.maxLife) * 1.3);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(s.x, s.y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.strokeStyle = '#FFFDF7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(12, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 2. 双层高亮锯齿闪电链 + 落雷光闪
    for (const a of this.arcs) {
      const alpha = (a.life / a.maxLife) * 0.88;
      const jags: Array<{ x: number; y: number }> = [];
      a.points.forEach((pt, idx) => {
        if (idx === 0) jags.push(pt);
        else {
          const prev = a.points[idx - 1];
          jags.push({
            x: (prev.x + pt.x) / 2 + (Math.random() - 0.5) * 14,
            y: (prev.y + pt.y) / 2 + (Math.random() - 0.5) * 10
          });
          jags.push(pt);
        }
      });
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      jags.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.stroke();

      ctx.strokeStyle = '#FAF5FF';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 3. 侧翼精巧飘字（缩小描边与字号，干净利落）
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const l of this.labels) {
      const alpha = Math.min(0.94, (l.life / l.maxLife) * 1.35);
      ctx.globalAlpha = alpha;
      ctx.font = `bold ${l.isBoardLabel ? 13 : 12}px ${SERIF_FONT}`;
      ctx.lineWidth = 2.0;
      ctx.strokeStyle = 'rgba(243, 237, 226, 0.85)';
      ctx.strokeText(l.text, l.x, l.y);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y);
    }

    // 4. 四字神通顶部流光横幅（上移至屏幕顶部 13% 区域且半透明，不挡战场中央 Boss！）
    if (this.banner) {
      const progress = 1 - this.banner.life / this.banner.maxLife;
      const fade =
        progress < 0.15
          ? progress / 0.15
          : progress > 0.78
            ? (1 - progress) / 0.22
            : 1;

      ctx.globalAlpha = fade * 0.92;
      const bw = screenW * 0.78;
      const bh = 54;
      const bx = (screenW - bw) / 2;
      const by = screenH * 0.085;

      drawRoundedRect(ctx, bx, by, bw, bh, 10);
      ctx.fillStyle = 'rgba(250, 246, 238, 0.92)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();

      ctx.font = `30px ${BRUSH_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(this.banner.name, screenW * 0.45, by + bh / 2 + 1);

      const sealSize = 32;
      const sx = bx + bw - sealSize - 14;
      const sy = by + (bh - sealSize) / 2;
      drawRoundedRect(ctx, sx, sy, sealSize, sealSize, 5);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText('神通', sx + sealSize / 2, sy + sealSize / 2);
    }

    ctx.restore();
  }
}
