import { SoundEngine } from '../audio/SoundEngine';
import { PvpDuelSession, FieldFighterArchetype } from '../core/PvpDuelSession';
import { SaveSystem } from '../core/SaveSystem';
import { getTaihuangUnitSpec, TaihuangCell, TaihuangSession } from '../core/TaihuangSession';
import { BoardCell } from '../core/types';
import { PALETTE } from '../data/palette';
import { SHOP_ITEMS } from '../data/shop';
import { AdManager } from '../platform/AdManager';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { AssetKey, AssetLoader } from './AssetLoader';
import { EffectSystem } from './EffectSystem';
import { BRUSH_FONT, drawRoundedRect, SERIF_FONT, TileCache } from './TileCache';

export type RegisterBtnFn = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  onClick: () => void
) => void;

export class ExtraModesRenderer {
  // 1v1 斗法棋盘与拖拽状态
  public pvpBoardRect = { x: 20, y: 360, w: 335, h: 300 };
  public pvpMeltRect = { x: 290, y: 680, w: 72, h: 72 };
  public pvpDraggingCell: BoardCell | null = null;
  public pvpDragX = 0;
  public pvpDragY = 0;

  // 太荒灵数阵中央 4×4 台与外围环形古道
  public thTrackRect = { x: 14, y: 92, w: 347, h: 347 };
  public thGridRect = { x: 74, y: 152, w: 227, h: 227 };
  public thMeltRect = { x: 290, y: 680, w: 72, h: 72 };
  public thDraggingCell: TaihuangCell | null = null;
  public thDragStart = { x: 0, y: 0 };
  public thDragX = 0;
  public thDragY = 0;

  private readonly pvpEffects = new EffectSystem();
  private readonly thEffects = new EffectSystem();

  constructor(
    private readonly platform: IPlatformAdapter,
    private readonly assets: AssetLoader,
    private readonly save: SaveSystem,
    private readonly sound: SoundEngine,
    private readonly adManager: AdManager,
    private readonly tileCache: TileCache,
    private readonly pvp: PvpDuelSession,
    private readonly taihuang: TaihuangSession,
    private readonly onNavigateHome: () => void,
    private readonly showToast: (msg: string) => void
  ) {}

  update(screen: string, dt: number): void {
    if (screen === 'pvp_battle') {
      this.pvp.update(dt);
      this.pvpEffects.consumeEvents(
        this.pvp.visualEvents,
        { x: 16, y: 120, w: 340, h: 200 },
        this.pvpBoardRect
      );
      this.pvpEffects.update(dt);
    } else if (screen === 'taihuang_battle') {
      this.taihuang.update(dt);
      this.thEffects.consumeEvents(
        this.taihuang.visualEvents,
        this.thTrackRect,
        this.thGridRect
      );
      this.thEffects.update(dt);
    }
  }

  private getArchetypeAssetKey(arch: FieldFighterArchetype): AssetKey {
    if (arch === 'guard') return 'unit_melee_guard';
    if (arch === 'sword') return 'unit_ranged_sword';
    if (arch === 'qilin') return 'unit_summon_qilin';
    return 'unit_ranged_mage';
  }

  // ==================== 一、万宝仙阁（统一修为商城页） ====================
  renderShopScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    regBtn: RegisterBtnFn,
    drawPlaque: (
      ctx: CanvasRenderingContext2D,
      variant: 'primary' | 'secondary',
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub?: string
    ) => void
  ): void {
    // 顶部栏
    ctx.save();
    ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
    ctx.fillRect(0, 0, w, 96);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.beginPath();
    ctx.moveTo(0, 96);
    ctx.lineTo(w, 96);
    ctx.stroke();

    drawRoundedRect(ctx, 14, 20, 62, 34, 9);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('◀ 归宗', 45, 37);
    regBtn('shop_back', 14, 20, 62, 34, () => {
      this.sound.playClick();
      this.onNavigateHome();
    });

    ctx.font = `26px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('万宝仙阁 · 修为易物', w / 2 + 22, 36, w - 104);

    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(
      `当前可用修为：${this.save.data.cultivation}（三模式闯关统一产出）`,
      w / 2,
      72,
      w - 28
    );

    // 每日免费仙阁福袋横条（预留 V2 激励视频双领钩子）
    const canFree = this.save.canClaimDailyShopGift();
    const giftY = 108;
    const giftH = 62;
    drawRoundedRect(ctx, 16, giftY, w - 32, giftH, 12);
    ctx.fillStyle = canFree ? '#FFF5F2' : 'rgba(221, 209, 188, 0.7)';
    ctx.fill();
    ctx.strokeStyle = canFree ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.lineWidth = canFree ? 1.8 : 1.2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabarDark;
    ctx.fillText('每日宗门补给福袋', 28, giftY + 22, w - 156);
    ctx.font = `11.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('免费领【紫霄神雷符×1 + 朱砂灵笔×1】', 28, giftY + 44, w - 156);

    const gBtnW = 92;
    const gBtnX = w - 28 - gBtnW;
    drawRoundedRect(ctx, gBtnX, giftY + 13, gBtnW, 36, 18);
    ctx.fillStyle = canFree ? PALETTE.cinnabar : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = canFree ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(canFree ? '免费领取' : '今日已领', gBtnX + gBtnW / 2, giftY + 31);
    regBtn('shop_daily_free', gBtnX, giftY + 13, gBtnW, 36, () => {
      const msg = this.save.claimDailyShopGift();
      if (msg) {
        this.sound.playUltimateChord();
        this.showToast(msg);
      } else {
        this.sound.playClick();
        this.showToast('今日仙阁免费福袋已领，明日再来！');
      }
    });

    // 4 件全模式通用核心法宝商品卡
    const startY = giftY + giftH + 12;
    const availH = h - startY - 16;
    const cardH = Math.min(116, Math.floor((availH - 30) / 4));

    SHOP_ITEMS.forEach((item, idx) => {
      const cy = startY + idx * (cardH + 8);
      const owned =
        item.id === 'item_brush'
          ? this.save.data.bonusBrushPool
          : this.save.data.shopItems[item.id] ?? 0;
      const isFull = owned >= item.maxStack;
      const canBuy = !isFull && this.save.data.cultivation >= item.costCultivation;

      drawRoundedRect(ctx, 16, cy, w - 32, cardH, 12);
      ctx.fillStyle = 'rgba(250, 246, 238, 0.95)';
      ctx.fill();
      ctx.strokeStyle = canBuy ? PALETTE.gold : PALETTE.boardLine;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // 左侧图标
      const iconSz = Math.min(54, cardH - 22);
      const ix = 26;
      const iy = cy + (cardH - iconSz) / 2;
      if (item.id === 'item_brush') {
        const bImg = this.assets.get('spirit_brush');
        if (bImg) ctx.drawImage(bImg, ix, iy, iconSz, iconSz);
      } else {
        const charKey =
          item.id === 'item_thunder_talisman'
            ? 'lei'
            : item.id === 'item_dao_seed'
              ? 'wildcard_dao'
              : 'dun';
        const surf = this.tileCache.getTileSurface(charKey, 5, iconSz);
        ctx.drawImage(surf, ix, iy, iconSz, iconSz);
      }

      const btnW = 88;
      const btnH = 40;
      const bx = w - 26 - btnW;
      const by = cy + (cardH - btnH) / 2;

      const tx = ix + iconSz + 10;
      const maxTextW = bx - tx - 10;

      ctx.textAlign = 'left';
      ctx.font = `bold 14px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(
        `${item.name}（持有 ${owned}/${item.maxStack}）`,
        tx,
        cy + cardH * 0.24,
        maxTextW
      );

      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText(item.usageTag, tx, cy + cardH * 0.48, maxTextW);

      ctx.font = `11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      this.drawClampedTwoLines(ctx, item.desc, tx, cy + cardH * 0.68, maxTextW, 14);

      drawRoundedRect(ctx, bx, by, btnW, btnH, 10);
      ctx.fillStyle = isFull
        ? PALETTE.boardSlotLocked
        : canBuy
          ? PALETTE.cinnabar
          : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = canBuy ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(
        isFull ? '已满匣' : `${item.costCultivation} 修为`,
        bx + btnW / 2,
        by + btnH / 2,
        btnW - 8
      );

      regBtn(`buy_${item.id}`, bx, by, btnW, btnH, () => {
        const res = this.save.buyShopItem(item.id);
        if (res === 'ok') {
          this.sound.playMerge(false);
          this.showToast(`购入【${item.name}】×1！`);
        } else if (res === 'max_stack') {
          this.showToast('该法宝储物匣已达上限');
        } else {
          this.showToast(`修为不足 ${item.costCultivation}，闯任意模式均可赚取修为`);
        }
      });
    });

    void drawPlaque;
    ctx.restore();
  }

  // ==================== 二、模式二：1v1 宗门斗法人机近远程对推界面 ====================
  renderPvpScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    animTime: number,
    regBtn: RegisterBtnFn,
    drawPlaque: (
      ctx: CanvasRenderingContext2D,
      variant: 'primary' | 'secondary',
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub?: string
    ) => void
  ): void {
    const topH = 46;
    const bottomH = 98;

    // 我方下方 5×5 棋盘（略紧凑以留足中央近远程对推演武场！）
    const boardSz = Math.min(w - 32, Math.round(h * 0.355));
    const boardX = Math.round((w - boardSz) / 2);
    const boardY = h - bottomH - boardSz - 4;
    this.pvpBoardRect = { x: boardX, y: boardY, w: boardSz, h: boardSz };

    // 敌方顶部信息与 2×5 灵阵条
    const enemyHeaderY = topH + 4;
    const enemyBoardH = 54;
    const arenaY = enemyHeaderY + enemyBoardH + 4;
    const arenaH = Math.max(110, boardY - 30 - arenaY);
    const arenaRect = { x: 14, y: arenaY, w: w - 28, h: arenaH };

    // 1. 顶部栏
    ctx.save();
    ctx.fillStyle = 'rgba(243, 237, 226, 0.92)';
    ctx.fillRect(0, 0, w, topH);
    drawRoundedRect(ctx, 10, 7, 52, topH - 14, 8);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('归宗', 36, topH / 2);
    regBtn('pvp_back', 10, 7, 52, topH - 14, () => {
      this.sound.playClick();
      this.onNavigateHome();
    });

    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = this.pvp.isBossStage ? PALETTE.cinnabar : PALETTE.inkChar;
    ctx.fillText(
      `宗门斗法 · 第 ${this.pvp.stage} 阶 ${this.pvp.bossRankTag ? `【${this.pvp.bossRankTag}】` : ''}`,
      w * 0.48,
      topH * 0.35,
      w - 140
    );
    ctx.font = `11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(
      `对手：【${this.pvp.rivalRealmBadge}】${this.pvp.rivalName}`,
      w * 0.48,
      topH * 0.74,
      w - 140
    );

    const spdX = w - 64;
    drawRoundedRect(ctx, spdX, 7, 54, topH - 14, 8);
    ctx.fillStyle = this.pvp.speedScale === 2 ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = this.pvp.speedScale === 2 ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(`${this.pvp.speedScale}× 速`, spdX + 27, topH / 2);
    regBtn('pvp_speed', spdX, 7, 54, topH - 14, () => {
      this.sound.playClick();
      this.pvp.speedScale = this.pvp.speedScale === 1 ? 2 : 1;
    });

    // 2. 敌方宗门阵盘预览 + 敌方丹炉血条
    drawRoundedRect(ctx, 14, enemyHeaderY, w - 28, enemyBoardH, 10);
    ctx.fillStyle = 'rgba(46, 56, 68, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 155, 114, 0.6)';
    ctx.stroke();

    // 左侧敌方丹炉图标与血量
    const fImg = this.assets.get('furnace_jade');
    if (fImg) ctx.drawImage(fImg, 20, enemyHeaderY + 6, 42, 42);
    const eHpPct = Math.max(0, this.pvp.enemyFurnace.hp / this.pvp.enemyFurnace.maxHp);
    ctx.textAlign = 'left';
    ctx.font = `bold 11px sans-serif`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(
      `敌方丹炉 ${this.pvp.enemyFurnace.hp}/${this.pvp.enemyFurnace.maxHp}`,
      68,
      enemyHeaderY + 15
    );
    drawRoundedRect(ctx, 68, enemyHeaderY + 23, 108, 7, 3.5);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fill();
    if (eHpPct > 0) {
      drawRoundedRect(ctx, 68, enemyHeaderY + 23, 108 * eHpPct, 7, 3.5);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
    }
    ctx.font = `10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('盾/剑=近战卡位 · 火/雷/冰=远程越阵', 68, enemyHeaderY + 41);

    // 右侧微缩展示敌方 AI 当前合出的前 5 强字块
    const topAi = this.pvp.enemyTiles
      .filter((t) => t !== null)
      .sort((a, b) => b!.tier - a!.tier)
      .slice(0, 4);
    topAi.forEach((t, idx) => {
      if (!t) return;
      const surf = this.tileCache.getTileSurface(t.charKey, t.tier, 34);
      ctx.drawImage(surf, w - 22 - (idx + 1) * 38, enemyHeaderY + 10, 34, 34);
    });

    // 3. 中央近远程立体战偶对推演武场
    drawRoundedRect(ctx, arenaRect.x, arenaRect.y, arenaRect.w, arenaRect.h, 12);
    ctx.strokeStyle = 'rgba(201, 138, 43, 0.35)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 中线楚河太极虚线
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(arenaRect.x + 10, arenaRect.y + arenaRect.h / 2);
    ctx.lineTo(arenaRect.x + arenaRect.w - 10, arenaRect.y + arenaRect.h / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 绘制所有近战/远程立体 3D 战偶与首座 Boss 兽
    for (const f of this.pvp.fighters) {
      const fx = arenaRect.x + f.x * arenaRect.w;
      const fy = arenaRect.y + f.y * arenaRect.h;
      const isEnemy = f.faction === 'enemy';
      const sz = f.archetype === 'boss_beast' ? 58 : f.archetype === 'qilin' ? 46 : 38;

      // 脚下阵营光环（我方翠玉鎏金，敌方绛紫赤煞，复用同一立体模型但敌我泾渭分明！）
      ctx.beginPath();
      ctx.ellipse(fx, fy + sz * 0.32, sz * 0.42, sz * 0.18, 0, 0, Math.PI * 2);
      ctx.fillStyle = isEnemy ? 'rgba(147, 51, 234, 0.34)' : 'rgba(47, 158, 119, 0.34)';
      ctx.fill();
      ctx.strokeStyle = isEnemy ? '#9333EA' : PALETTE.goldBright;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const imgKey =
        f.archetype === 'boss_beast' && f.bossSprite
          ? f.bossSprite
          : this.getArchetypeAssetKey(f.archetype);
      const uImg = this.assets.get(imgKey);
      if (uImg && uImg.width) {
        ctx.save();
        if (f.hitFlash > 0) ctx.globalAlpha = 0.6;
        ctx.drawImage(uImg, fx - sz / 2, fy - sz / 2, sz, sz);
        ctx.restore();
      }

      // 头顶血条与近/远品阶微标
      const bw = sz * 0.95;
      const bx = fx - bw / 2;
      const by = fy - sz / 2 - 6;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(bx, by, bw, 4);
      ctx.fillStyle = isEnemy ? '#A855F7' : '#10B981';
      ctx.fillRect(bx, by, bw * Math.max(0, f.hp / f.maxHp), 4);

      ctx.textAlign = 'center';
      ctx.font = `bold 9px sans-serif`;
      ctx.fillStyle = isEnemy ? '#6B21A8' : PALETTE.inkChar;
      ctx.fillText(f.title, fx, by - 5);
    }

    // 绘制远程飞剑与灵弹轨迹
    for (const s of this.pvp.shots) {
      const cx = arenaRect.x + (s.x + (s.tx - s.x) * s.progress) * arenaRect.w;
      const cy = arenaRect.y + (s.y + (s.ty - s.y) * s.progress) * arenaRect.h;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. 我方丹炉血条 + 紫霄神雷符按钮 + 一键合凡
    const midBarY = boardY - 26;
    const pHpPct = Math.max(0, this.pvp.playerFurnace.hp / this.pvp.playerFurnace.maxHp);
    ctx.textAlign = 'left';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.jadeGreen;
    ctx.fillText(
      `我方丹炉 ${this.pvp.playerFurnace.hp}/${this.pvp.playerFurnace.maxHp}${this.pvp.playerFurnace.shield > 0 ? `+盾${this.pvp.playerFurnace.shield}` : ''}`,
      boardX,
      midBarY + 10
    );
    drawRoundedRect(ctx, boardX, midBarY + 17, 108, 6, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fill();
    if (pHpPct > 0) {
      drawRoundedRect(ctx, boardX, midBarY + 17, 108 * pHpPct, 6, 3);
      ctx.fillStyle = PALETTE.jadeGreen;
      ctx.fill();
    }

    // 中间【紫霄神雷符】主动救场键
    const talCnt = this.save.getThunderTalismanCount();
    const talX = w / 2 - 42;
    drawRoundedRect(ctx, talX, midBarY + 1, 88, 22, 11);
    ctx.fillStyle = talCnt > 0 ? '#6D28D9' : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText(`⚡神雷符×${talCnt}`, talX + 44, midBarY + 12);
    regBtn('pvp_thunder_item', talX, midBarY + 1, 88, 22, () => {
      if (!this.pvp.castThunderTalisman()) {
        this.showToast('暂无【紫霄神雷符】，可在主页【万宝仙阁】用修为兑取！');
      }
    });

    // 右侧【一键合凡】
    const amX = boardX + boardSz - 74;
    drawRoundedRect(ctx, amX, midBarY + 1, 74, 22, 7);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('一键合凡', amX + 37, midBarY + 12);
    regBtn('pvp_auto_merge', amX, midBarY + 1, 74, 22, () => {
      const m = this.pvp.triggerAutoMerge();
      if (m === 0) this.showToast('无可合并的 Lv.1 凡字');
    });

    // 5. 我方 5×5 棋盘
    const cellSz = boardSz / 5;
    drawRoundedRect(ctx, boardX - 4, boardY - 4, boardSz + 8, boardSz + 8, 12);
    ctx.fillStyle = 'rgba(221, 209, 188, 0.78)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();

    const nextUnlock = this.pvp.playerBoard.getNextLockedCell();
    for (const cell of this.pvp.playerBoard.cells) {
      const cx = boardX + cell.col * cellSz + 2.5;
      const cy = boardY + cell.row * cellSz + 2.5;
      const cw = cellSz - 5;

      drawRoundedRect(ctx, cx, cy, cw, cw, 8);
      if (!cell.unlocked) {
        ctx.fillStyle = PALETTE.boardSlotLocked;
        ctx.fill();
        ctx.font = `bold 10px ${SERIF_FONT}`;
        ctx.fillStyle = nextUnlock === cell ? PALETTE.gold : PALETTE.inkSubtle;
        ctx.fillText(nextUnlock === cell ? '40解封' : '封', cx + cw / 2, cy + cw / 2);
        if (nextUnlock === cell) {
          regBtn(`pvp_ul_${cell.row}_${cell.col}`, cx, cy, cw, cw, () => {
            if (this.pvp.spiritStones >= 40) {
              this.pvp.spiritStones -= 40;
              cell.unlocked = true;
              this.sound.playJadePlace();
            }
          });
        }
        continue;
      }

      ctx.fillStyle = PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (cell.tile) {
        ctx.save();
        if (this.pvpDraggingCell === cell) ctx.globalAlpha = 0.35;
        const surf = this.tileCache.getTileSurface(cell.tile.charKey, cell.tile.tier, cw);
        ctx.drawImage(surf, cx, cy, cw, cw);
        ctx.restore();
      }
    }

    // 6. 底部操作栏（灵笔 + 聚灵抽字 + 炼丹熔炉）
    const deckY = h - bottomH;
    this.renderCommonBottomDeck(
      ctx,
      w,
      deckY,
      bottomH,
      this.pvp.brushCount,
      this.pvp.selectingBrushTarget,
      Math.floor(this.pvp.spiritStones),
      this.pvp.getCurrentDrawCost(),
      this.pvp.meltProgress,
      5,
      '聚灵派兵',
      regBtn,
      drawPlaque,
      () => {
        if (this.pvp.brushCount <= 0) {
          this.showToast('灵笔不足，可在万宝仙阁用修为兑换');
          return;
        }
        this.pvp.selectingBrushTarget = !this.pvp.selectingBrushTarget;
      },
      () => {
        this.pvp.summonPlayerTile();
      },
      (r) => {
        this.pvpMeltRect = r;
      }
    );

    this.pvpEffects.render(ctx, w, h);

    if (this.pvpDraggingCell?.tile) {
      const sz = cellSz * 1.12;
      const surf = this.tileCache.getTileSurface(
        this.pvpDraggingCell.tile.charKey,
        this.pvpDraggingCell.tile.tier,
        sz
      );
      ctx.drawImage(surf, this.pvpDragX - sz / 2, this.pvpDragY - sz / 2, sz, sz);
    }

    // 灵笔三选一 / 助阵复活 / 结算弹窗
    if (this.pvp.brushChoices) {
      this.renderPvpBrushModal(ctx, w, h, regBtn);
    } else if (this.pvp.pendingRevivePrompt) {
      this.renderSharedReviveModal(
        ctx,
        w,
        h,
        `第 ${this.pvp.stage} 阶宗门斗法`,
        regBtn,
        drawPlaque,
        () => this.pvp.executeRevive(),
        () => this.pvp.declineRevive()
      );
    } else if (this.pvp.ended) {
      this.renderModeEndModal(
        ctx,
        w,
        h,
        this.pvp.victory ? '宗门斗法 · 破阵大捷' : '宗门斗法 · 虽败犹荣',
        `第 ${this.pvp.stage} 阶对决`,
        this.pvp.earnedCultivation,
        this.pvp.summaryText,
        this.pvp.victory ? `挑战第 ${this.save.data.pvpStage} 阶对手` : '重整旗鼓再战本阶',
        regBtn,
        drawPlaque,
        () => this.pvp.startMatch()
      );
    }

    void animTime;
    ctx.restore();
  }

  // ==================== 三、模式三：太荒灵数倍增召唤环形塔防界面 ====================
  renderTaihuangScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    animTime: number,
    regBtn: RegisterBtnFn,
    drawPlaque: (
      ctx: CanvasRenderingContext2D,
      variant: 'primary' | 'secondary',
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub?: string
    ) => void
  ): void {
    const topH = 48;
    const bottomH = 100;

    // 顶部活怪拥挤度警戒条高度
    const capBarY = topH + 6;
    const capBarH = 34;

    // 中央正方形环形古道演武场
    const trackSize = Math.min(w - 24, h - capBarY - capBarH - bottomH - 64);
    const trackX = Math.round((w - trackSize) / 2);
    const trackY = capBarY + capBarH + 8;
    this.thTrackRect = { x: trackX, y: trackY, w: trackSize, h: trackSize };

    // 内嵌 4×4 聚灵阵盘 (位于环形跑道正中心 0.18 ~ 0.82 区域)
    const gridMargin = Math.round(trackSize * 0.175);
    this.thGridRect = {
      x: trackX + gridMargin,
      y: trackY + gridMargin,
      w: trackSize - gridMargin * 2,
      h: trackSize - gridMargin * 2
    };

    ctx.save();
    // 1. 顶部栏
    ctx.fillStyle = 'rgba(243, 237, 226, 0.92)';
    ctx.fillRect(0, 0, w, topH);
    drawRoundedRect(ctx, 10, 7, 52, topH - 14, 8);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('归宗', 36, topH / 2);
    regBtn('th_back', 10, 7, 52, topH - 14, () => {
      this.sound.playClick();
      this.onNavigateHome();
    });

    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = this.taihuang.isBossWave ? PALETTE.cinnabar : PALETTE.inkChar;
    ctx.fillText(this.taihuang.waveTitle, w * 0.48, topH * 0.35, w - 140);
    ctx.font = `11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(
      this.taihuang.isBossWave
        ? `妖王限时斩杀：剩余 ${Math.ceil(this.taihuang.bossTimer)} 秒`
        : '同数相拖翻倍召唤近战/远程立体仙将！',
      w * 0.48,
      topH * 0.74,
      w - 140
    );

    const spdX = w - 64;
    drawRoundedRect(ctx, spdX, 7, 54, topH - 14, 8);
    ctx.fillStyle = this.taihuang.speedScale === 2 ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = this.taihuang.speedScale === 2 ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(`${this.taihuang.speedScale}× 速`, spdX + 27, topH / 2);
    regBtn('th_speed', spdX, 7, 54, topH - 14, () => {
      this.sound.playClick();
      this.taihuang.speedScale = this.taihuang.speedScale === 1 ? 2 : 1;
    });

    // 2. 环形妖潮容量进度条 + 神雷符 + 一键合低数
    const curCnt = this.taihuang.enemies.length;
    const capPct = Math.min(1, curCnt / this.taihuang.maxEnemyCap);
    drawRoundedRect(ctx, 14, capBarY, w - 204, capBarH, 9);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.9)';
    ctx.fill();
    ctx.strokeStyle = curCnt > this.taihuang.maxEnemyCap * 0.75 ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `bold 11px sans-serif`;
    ctx.fillStyle = curCnt > this.taihuang.maxEnemyCap * 0.75 ? PALETTE.cinnabar : PALETTE.inkChar;
    ctx.fillText(`环道妖数 ${curCnt} / ${this.taihuang.maxEnemyCap}`, 22, capBarY + 11);

    drawRoundedRect(ctx, 22, capBarY + 20, w - 220, 7, 3.5);
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fill();
    if (capPct > 0) {
      drawRoundedRect(ctx, 22, capBarY + 20, (w - 220) * capPct, 7, 3.5);
      ctx.fillStyle = capPct > 0.75 ? PALETTE.cinnabar : PALETTE.gold;
      ctx.fill();
    }

    const talCnt = this.save.getThunderTalismanCount();
    const talX = w - 184;
    drawRoundedRect(ctx, talX, capBarY + 4, 84, 26, 13);
    ctx.fillStyle = talCnt > 0 ? '#6D28D9' : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText(`⚡雷符×${talCnt}`, talX + 42, capBarY + 17);
    regBtn('th_thunder', talX, capBarY + 4, 84, 26, () => {
      if (!this.taihuang.castThunderTalisman()) {
        this.showToast('暂无【紫霄神雷符】，可在主页【万宝仙阁】兑取！');
      }
    });

    const amX = w - 94;
    drawRoundedRect(ctx, amX, capBarY + 4, 80, 26, 8);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('合低阶数', amX + 40, capBarY + 17);
    regBtn('th_auto_merge', amX, capBarY + 4, 80, 26, () => {
      const m = this.taihuang.autoMergeLowNumbers();
      if (m === 0) this.showToast('当前无可合并的 [2] / [4] 阶仙侍');
    });

    // 3. 环形回廊妖道底盘 + 中央 4×4 太荒立体战偶台
    drawRoundedRect(ctx, trackX, trackY, trackSize, trackSize, 18);
    ctx.fillStyle = 'rgba(46, 56, 68, 0.14)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 环形跑道中轴金色流向虚线
    const rPad = Math.round(trackSize * 0.085);
    drawRoundedRect(
      ctx,
      trackX + rPad,
      trackY + rPad,
      trackSize - rPad * 2,
      trackSize - rPad * 2,
      10
    );
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -animTime * 22;
    ctx.strokeStyle = 'rgba(201, 138, 43, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    // 内嵌 4×4 聚灵阵盘
    const gx = this.thGridRect.x;
    const gy = this.thGridRect.y;
    const gw = this.thGridRect.w;
    const cellSz = gw / 4;

    drawRoundedRect(ctx, gx - 4, gy - 4, gw + 8, gw + 8, 12);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    for (const cell of this.taihuang.cells) {
      const cx = gx + cell.col * cellSz + 3;
      const cy = gy + cell.row * cellSz + 3;
      const cw = cellSz - 6;

      drawRoundedRect(ctx, cx, cy, cw, cw, 9);
      ctx.fillStyle = PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle =
        this.taihuang.inspectedCell === cell ? PALETTE.cinnabar : PALETTE.boardLine;
      ctx.lineWidth = this.taihuang.inspectedCell === cell ? 2 : 1;
      ctx.stroke();

      if (cell.numValue > 0) {
        this.drawTaihuangUnitTile(
          ctx,
          cell.numValue,
          cx,
          cy,
          cw,
          this.thDraggingCell === cell ? 0.35 : 1.0
        );
      }
    }

    // 绘制环形跑道上的妖兽与 10/50/100 关水墨大小 Boss！
    for (const e of this.taihuang.enemies) {
      const ex = trackX + e.x * trackSize;
      const ey = trackY + e.y * trackSize;
      const bossImg = e.bossSprite ? this.assets.get(e.bossSprite) : undefined;

      if (e.isBoss && bossImg && bossImg.width) {
        const bSz = 56;
        ctx.drawImage(bossImg, ex - bSz / 2, ey - bSz / 2, bSz, bSz);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(ex - 26, ey - 32, 52, 5);
        ctx.fillStyle = PALETTE.cinnabar;
        ctx.fillRect(ex - 26, ey - 32, 52 * Math.max(0, e.hp / e.maxHp), 5);
      } else {
        const r = 13;
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, Math.PI * 2);
        ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : '#262320';
        ctx.fill();
        ctx.strokeStyle = e.stunTimer > 0 ? '#60A5FA' : PALETTE.gold;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = `14px ${BRUSH_FONT}`;
        ctx.fillStyle = e.hitFlash > 0 ? PALETTE.inkChar : '#FAF6EE';
        ctx.fillText(e.hanzi, ex, ey + 1);

        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(ex - 12, ey - 18, 24, 3);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(ex - 12, ey - 18, 24 * Math.max(0, e.hp / e.maxHp), 3);
      }
    }

    // 绘制近战顺劈圆弧与远程飞剑激光特效
    for (const fx of this.taihuang.fxList) {
      const sx = trackX + fx.x * trackSize;
      const sy = trackY + fx.y * trackSize;
      const tx = trackX + fx.tx * trackSize;
      const ty = trackY + fx.ty * trackSize;
      ctx.save();
      ctx.globalAlpha = fx.life / 0.22;
      ctx.strokeStyle = fx.color;
      if (fx.isMeleeCleave) {
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(tx, ty, 24, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. 选中仙将详情栏（展示灵数、近战/远程定位、本命神兵与实时攻击力！）
    const infoY = trackY + trackSize + 6;
    drawRoundedRect(ctx, 14, infoY, w - 28, 28, 8);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.93)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold 11.5px ${SERIF_FONT}`;
    if (this.taihuang.selectingBrush) {
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText('请轻点阵上任意仙将，消耗灵笔直接使其灵数 ×2 翻倍进化！', w / 2, infoY + 14);
    } else if (this.taihuang.inspectedCell && this.taihuang.inspectedCell.numValue > 0) {
      const sp = getTaihuangUnitSpec(this.taihuang.inspectedCell.numValue);
      ctx.fillStyle = sp.auraColor;
      ctx.fillText(
        `【${sp.numValue}阶·${sp.name}】${sp.weaponTag} | 基础攻 ${sp.baseAtk} | 速 ${(1 / sp.atkInterval).toFixed(2)}/s`,
        w / 2,
        infoY + 14,
        w - 40
      );
    } else {
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText('4/32/128为近战顺劈控场 · 8/16/64/256为远程全环狙杀', w / 2, infoY + 14);
    }

    // 5. 底部操作台
    const deckY = h - bottomH;
    this.renderCommonBottomDeck(
      ctx,
      w,
      deckY,
      bottomH,
      this.taihuang.brushCount,
      this.taihuang.selectingBrush,
      Math.floor(this.taihuang.spiritStones),
      this.taihuang.getSummonCost(),
      this.taihuang.meltProgress,
      5,
      '太荒唤灵',
      regBtn,
      drawPlaque,
      () => {
        if (this.taihuang.brushCount <= 0) {
          this.showToast('灵笔不足，可在万宝仙阁用修为兑取');
          return;
        }
        this.taihuang.selectingBrush = !this.taihuang.selectingBrush;
      },
      () => {
        if (!this.taihuang.summonUnit()) {
          this.showToast('灵石不足或 4×4 仙阵已满（可合成同数或拖入右下熔炉）');
        }
      },
      (r) => {
        this.thMeltRect = r;
      }
    );

    this.thEffects.render(ctx, w, h);

    if (this.thDraggingCell && this.thDraggingCell.numValue > 0) {
      const sz = cellSz * 1.12;
      this.drawTaihuangUnitTile(
        ctx,
        this.thDraggingCell.numValue,
        this.thDragX - sz / 2,
        this.thDragY - sz / 2,
        sz,
        1.0
      );
    }

    if (this.taihuang.pendingRevivePrompt) {
      this.renderSharedReviveModal(
        ctx,
        w,
        h,
        `太荒灵数阵第 ${this.taihuang.wave} 关`,
        regBtn,
        drawPlaque,
        () => this.taihuang.executeRevive(),
        () => this.taihuang.declineRevive()
      );
    } else if (this.taihuang.ended) {
      this.renderModeEndModal(
        ctx,
        w,
        h,
        '太荒演武 · 结算修为',
        `镇守至第 ${this.taihuang.wave} 关`,
        this.taihuang.earnedCultivation,
        this.taihuang.summaryText,
        '重开太荒灵数阵',
        regBtn,
        drawPlaque,
        () => this.taihuang.startRun()
      );
    }

    ctx.restore();
  }

  /** 绘制太荒阵格上的立体 3D 雕刻国风战偶 + 灵数徽标 + 本命神兵色环 */
  private drawTaihuangUnitTile(
    ctx: CanvasRenderingContext2D,
    numValue: number,
    x: number,
    y: number,
    size: number,
    alpha: number
  ): void {
    const spec = getTaihuangUnitSpec(numValue);
    ctx.save();
    ctx.globalAlpha = alpha;

    // 脚下品阶灵气底座圈（复用同一模型，通过颜色、星环、武器标完全区分阶位！）
    ctx.beginPath();
    ctx.ellipse(x + size / 2, y + size * 0.76, size * 0.38, size * 0.14, 0, 0, Math.PI * 2);
    ctx.fillStyle = `${spec.auraColor}33`;
    ctx.fill();
    ctx.strokeStyle = spec.auraColor;
    ctx.lineWidth = numValue >= 64 ? 2.4 : 1.5;
    ctx.stroke();

    const img = this.assets.get(this.getArchetypeAssetKey(spec.archetype));
    const uSz = size * 0.82;
    if (img && img.width) {
      ctx.drawImage(img, x + (size - uSz) / 2, y + size * 0.04, uSz, uSz);
    }

    // 左上角醒目灵数角标 `[2] ~ [2048]`
    const tagW = Math.max(20, String(numValue).length * 7 + 10);
    drawRoundedRect(ctx, x + 2, y + 2, tagW, 14, 5);
    ctx.fillStyle = spec.auraColor;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 9.5px sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(String(numValue), x + 2 + tagW / 2, y + 9);

    // 右上角【近/远】定位小字
    ctx.font = `bold 8.5px ${SERIF_FONT}`;
    ctx.fillStyle = spec.isMelee ? PALETTE.cinnabar : '#1D4ED8';
    ctx.fillText(spec.isMelee ? '近' : '远', x + size - 8, y + 9);

    // 底部角色简称
    ctx.font = `bold 9px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(spec.name, x + size / 2, y + size - 7, size - 4);

    ctx.restore();
  }

  private renderCommonBottomDeck(
    ctx: CanvasRenderingContext2D,
    w: number,
    topY: number,
    deckH: number,
    brushCnt: number,
    brushActive: boolean,
    spirit: number,
    cost: number,
    meltProg: number,
    meltMax: number,
    mainTitle: string,
    regBtn: RegisterBtnFn,
    drawPlaque: (
      ctx: CanvasRenderingContext2D,
      variant: 'primary' | 'secondary',
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub?: string
    ) => void,
    onBrush: () => void,
    onSummon: () => void,
    setMeltRect: (r: { x: number; y: number; w: number; h: number }) => void
  ): void {
    const bx = 14;
    const by = topY + 10;
    const bw = 74;
    const bh = deckH - 20;

    drawRoundedRect(ctx, bx, by, bw, bh, 12);
    ctx.fillStyle = brushActive ? 'rgba(200,62,55,0.2)' : 'rgba(221,209,188,0.88)';
    ctx.fill();
    ctx.strokeStyle = brushActive ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.stroke();

    const bImg = this.assets.get('spirit_brush');
    if (bImg) ctx.drawImage(bImg, bx + 16, by + 6, 42, 42);
    ctx.textAlign = 'center';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`灵笔×${brushCnt}`, bx + bw / 2, by + bh - 14);
    regBtn('common_brush', bx, by, bw, bh, onBrush);

    const mw = 76;
    const mx = w - mw - 14;
    setMeltRect({ x: mx, y: by, w: mw, h: bh });
    drawRoundedRect(ctx, mx, by, mw, bh, 12);
    ctx.fillStyle = 'rgba(221,209,188,0.88)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();

    const mImg = this.assets.get('furnace_melt');
    if (mImg) ctx.drawImage(mImg, mx + 16, by + 4, 44, 44);
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('拖此化丹', mx + mw / 2, by + bh - 22);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(`赐福 ${meltProg}/${meltMax}`, mx + mw / 2, by + bh - 9);

    const sx = bx + bw + 10;
    const sw = mx - sx - 10;
    drawPlaque(
      ctx,
      spirit >= cost ? 'primary' : 'secondary',
      sx,
      by + 2,
      sw,
      bh - 4,
      mainTitle,
      `灵石 ${spirit} · 耗 ${cost}`
    );
    regBtn('common_summon', sx, by + 2, sw, bh - 4, onSummon);
  }

  private renderPvpBrushModal(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    regBtn: RegisterBtnFn
  ): void {
    const keys = this.pvp.brushChoices!;
    ctx.fillStyle = 'rgba(24,20,17,0.6)';
    ctx.fillRect(0, 0, w, h);

    const mw = w - 36;
    const mh = 250;
    const mx = 18;
    const my = (h - mh) / 2;
    drawRoundedRect(ctx, mx, my, mw, mh, 14);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `24px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('朱砂灵笔 · 斗法改字', w / 2, my + 34);

    const cardW = (mw - 52) / 3;
    const tier = this.pvp.brushTargetCell?.tile?.tier ?? 1;
    keys.forEach((k, idx) => {
      const cx = mx + 16 + idx * (cardW + 10);
      const cy = my + 66;
      drawRoundedRect(ctx, cx, cy, cardW, 108, 10);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();
      const surf = this.tileCache.getTileSurface(k, tier, 62);
      ctx.drawImage(surf, cx + (cardW - 62) / 2, cy + 16, 62, 62);
      regBtn(`pvp_bp_${k}`, cx, cy, cardW, 108, () => {
        this.pvp.applyBrushChoice(k);
      });
    });

    drawRoundedRect(ctx, w / 2 - 50, my + mh - 42, 100, 30, 15);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('取消', w / 2, my + mh - 27);
    regBtn('pvp_bp_cancel', w / 2 - 50, my + mh - 42, 100, 30, () => {
      this.pvp.brushChoices = null;
      this.pvp.brushTargetCell = null;
    });
  }

  private renderSharedReviveModal(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sceneTitle: string,
    regBtn: RegisterBtnFn,
    drawPlaque: (
      ctx: CanvasRenderingContext2D,
      variant: 'primary' | 'secondary',
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub?: string
    ) => void,
    onConfirm: () => void,
    onDecline: () => void
  ): void {
    ctx.fillStyle = 'rgba(24,20,17,0.62)';
    ctx.fillRect(0, 0, w, h);
    const mw = w - 36;
    const mh = 290;
    const mx = 18;
    const my = (h - mh) / 2;
    drawRoundedRect(ctx, mx, my, mw, mh, 14);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.cinnabar;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `26px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText('战局告急 · 助阵续命', w / 2, my + 40);

    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`${sceneTitle}千钧一发，唤道友助阵即可清场翻盘！`, w / 2, my + 84, mw - 28);

    const useAd = this.adManager.isEnabled();
    const b1Y = my + 122;
    drawPlaque(
      ctx,
      'primary',
      mx + 22,
      b1Y,
      mw - 44,
      56,
      useAd ? '观仙影 · 逆天续命' : '传书道友 · 助阵复活',
      '每局限 1 次 · 立即清扫敌潮并赐高阶神力'
    );
    regBtn('shared_revive_ok', mx + 22, b1Y, mw - 44, 56, async () => {
      this.sound.playClick();
      if (useAd) {
        await this.adManager.reward('REVIVE_FURNACE', onConfirm);
      } else {
        await this.platform.shareContent({
          title: `我在《汉字修仙》${sceneTitle}激战正酣，速来助我破阵！`
        });
        onConfirm();
      }
    });

    const b2Y = b1Y + 68;
    drawRoundedRect(ctx, w / 2 - 76, b2Y, 152, 34, 17);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('直接结算修为', w / 2, b2Y + 17);
    regBtn('shared_revive_no', w / 2 - 76, b2Y, 152, 34, onDecline);
  }

  private renderModeEndModal(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    header: string,
    recordTitle: string,
    cultivation: number,
    desc: string,
    retryLabel: string,
    regBtn: RegisterBtnFn,
    drawPlaque: (
      ctx: CanvasRenderingContext2D,
      variant: 'primary' | 'secondary',
      x: number,
      y: number,
      w: number,
      h: number,
      title: string,
      sub?: string
    ) => void,
    onRetry: () => void
  ): void {
    ctx.fillStyle = 'rgba(24,20,17,0.62)';
    ctx.fillRect(0, 0, w, h);
    const mw = w - 34;
    const mh = 340;
    const mx = 17;
    const my = (h - mh) / 2;

    drawRoundedRect(ctx, mx, my, mw, mh, 14);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `28px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(header, w / 2, my + 40);

    ctx.font = `42px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(recordTitle, w / 2, my + 96);

    ctx.font = `bold 15px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`统一产出修为：+${cultivation}`, w / 2, my + 138);

    ctx.font = `12.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(desc, w / 2, my + 168, mw - 32);

    const b1Y = my + 202;
    drawPlaque(ctx, 'primary', mx + 24, b1Y, mw - 48, 52, retryLabel, '修为已入库 · 可随时升道基');
    regBtn('mode_end_retry', mx + 24, b1Y, mw - 48, 52, onRetry);

    const b2Y = b1Y + 62;
    drawPlaque(ctx, 'secondary', mx + 24, b2Y, mw - 48, 46, '归返山门', '前往万宝仙阁或升道基');
    regBtn('mode_end_home', mx + 24, b2Y, mw - 48, 46, () => {
      this.sound.playClick();
      this.onNavigateHome();
    });
  }

  private drawClampedTwoLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxW: number,
    lineH: number
  ): void {
    let l1 = '';
    let idx = 0;
    for (; idx < text.length; idx++) {
      const test = l1 + text[idx];
      if (ctx.measureText(test).width > maxW && l1.length > 0) break;
      l1 = test;
    }
    ctx.fillText(l1, x, y, maxW);
    const rem = text.slice(idx);
    if (rem) {
      ctx.fillText(rem, x, y + lineH, maxW);
    }
  }
}
