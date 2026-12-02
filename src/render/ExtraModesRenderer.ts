import { SoundEngine } from '../audio/SoundEngine';
import { PvpDuelSession } from '../core/PvpDuelSession';
import { SaveSystem } from '../core/SaveSystem';
import {
  isTaihuangMeleeChar,
  TaihuangPad,
  TAIHUANG_PATH_POINTS,
  TaihuangSession
} from '../core/TaihuangSession';
import { BoardCell } from '../core/types';
import { getTodayBounties } from '../data/bounties';
import { ALL_CHARS_MAP, getCharPanelAtk, SECRET_UNLOCK_CHARS } from '../data/chars';
import { ELEMENT_META } from '../data/elements';
import { formatCompactNum, PALETTE, TIER_STYLES } from '../data/palette';
import { PVP_ARENAS } from '../data/pvpArenas';
import { SHOP_ITEMS } from '../data/shop';
import { IMMORTAL_SPELLS } from '../data/spells';
import { DIFFICULTY_TIERS, getRealmStage } from '../data/talents';
import { AdManager } from '../platform/AdManager';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { AssetLoader, getCharFigurineKey } from './AssetLoader';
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

export type DrawPlaqueFn = (
  ctx: CanvasRenderingContext2D,
  variant: 'primary' | 'secondary',
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  sub?: string
) => void;

export class ExtraModesRenderer {
  private shopTab: 'items' | 'secret_chars' = 'secret_chars';
  private shopPage = 0;

  // 个人论道 1v1 棋盘与拖拽状态
  public pvpArenaRect = { x: 12, y: 112, w: 351, h: 220 };
  public pvpBoardRect = { x: 20, y: 380, w: 335, h: 270 };
  public pvpMeltRect = { x: 292, y: 685, w: 68, h: 68 };
  public pvpDraggingCell: BoardCell | null = null;
  public pvpDragX = 0;
  public pvpDragY = 0;

  // 太荒迷阵九曲山道战场与拖拽状态
  public thArenaRect = { x: 10, y: 82, w: 355, h: 460 };
  public thMeltRect = { x: 292, y: 685, w: 68, h: 68 };
  public thDraggingPad: TaihuangPad | null = null;
  public thDragStart = { x: 0, y: 0 };
  public thDragX = 0;
  public thDragY = 0;

  private readonly pvpEffects = new EffectSystem();
  private readonly thEffects = new EffectSystem();
  private safeArea = { top: 0, bottom: 0, capsuleLeft: 9999, capsuleBottom: 0 };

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
    private readonly onOpenCodexModal: () => void,
    private readonly showToast: (msg: string) => void
  ) {}

  setSafeArea(insets: { top: number; bottom: number; capsuleLeft: number; capsuleBottom: number }): void {
    this.safeArea = { ...insets };
  }

  clearEffects(): void {
    this.pvpEffects.clear();
    this.thEffects.clear();
  }

  update(screen: string, dt: number): void {
    if (screen === 'pvp_battle') {
      this.pvp.update(dt);
      this.pvpEffects.consumeEvents(
        this.pvp.visualEvents,
        this.pvpArenaRect,
        this.pvpBoardRect
      );
      this.pvpEffects.update(dt);
    } else if (screen === 'taihuang_battle') {
      this.taihuang.update(dt);
      this.thEffects.consumeEvents(
        this.taihuang.visualEvents,
        this.thArenaRect,
        this.thArenaRect
      );
      this.thEffects.update(dt);
    }
  }

  /** 根据像素点命中测试太荒九曲山道上的 18 座灵脉阵台 */
  hitTestTaihuangPad(px: number, py: number): TaihuangPad | null {
    const ar = this.thArenaRect;
    if (px < ar.x || px > ar.x + ar.w || py < ar.y || py > ar.y + ar.h) return null;
    let best: TaihuangPad | null = null;
    let minDist = 28;
    for (const p of this.taihuang.pads) {
      const cx = ar.x + p.x * ar.w;
      const cy = ar.y + p.y * ar.h;
      const d = Math.hypot(px - cx, py - cy);
      if (d <= minDist) {
        minDist = d;
        best = p;
      }
    }
    return best;
  }

  // ==================== 一、万宝仙阁（统一修为商城 + 流量主秘匣福利位） ====================
  renderShopScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    regBtn: RegisterBtnFn,
    _drawPlaque: DrawPlaqueFn
  ): void {
    ctx.save();
    this.drawTopSubHeader(
      ctx,
      w,
      '万宝仙阁 · 修为参悟',
      `当前可用修为：${formatCompactNum(this.save.data.cultivation)}（境界达标可参悟新真言）`,
      regBtn
    );

    // 顶部双页签切换：【秘传真言字阁(7)】 vs 【护道法宝丹符(7)】
    const tabY = 100;
    const tabGap = 8;
    const tabW = (w - 32 - tabGap) / 2;
    const shopTabs: Array<{ id: 'secret_chars' | 'items'; label: string }> = [
      { id: 'secret_chars', label: '秘传真言字阁 (7)' },
      { id: 'items', label: `护道法宝丹符 (${SHOP_ITEMS.length})` }
    ];
    shopTabs.forEach((t, idx) => {
      const tx = 16 + idx * (tabW + tabGap);
      const active = this.shopTab === t.id;
      drawRoundedRect(ctx, tx, tabY, tabW, 32, 8);
      ctx.fillStyle = active ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(t.label, tx + tabW / 2, tabY + 16);
      regBtn(`shop_tab_${t.id}`, tx, tabY, tabW, 32, () => {
        this.sound.playClick();
        this.shopTab = t.id;
        this.shopPage = 0;
      });
    });

    if (this.shopTab === 'secret_chars') {
      this.renderSecretCharShopTab(ctx, w, h, tabY + 38, regBtn);
      ctx.restore();
      return;
    }

    // 顶部双福利并列卡：① 每日免费福袋 + ② 仙尊赐福秘匣（预留 SHOP_DAILY_GIFT 激励广告位）
    const giftY = tabY + 38;
    const giftH = 68;
    const halfW = (w - 38) / 2;

    // 左卡：每日免费补给
    const canFree = this.save.canClaimDailyShopGift();
    drawRoundedRect(ctx, 16, giftY, halfW, giftH, 11);
    ctx.fillStyle = canFree ? '#FFF5F2' : 'rgba(221, 209, 188, 0.72)';
    ctx.fill();
    ctx.strokeStyle = canFree ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabarDark;
    ctx.fillText('每日免费福袋', 16 + halfW / 2, giftY + 18, halfW - 12);
    ctx.font = `10.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('神雷符×1 + 灵笔×1', 16 + halfW / 2, giftY + 35, halfW - 12);

    drawRoundedRect(ctx, 16 + (halfW - 88) / 2, giftY + 44, 88, 20, 10);
    ctx.fillStyle = canFree ? PALETTE.cinnabar : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = canFree ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(canFree ? '免费领取' : '今日已领', 16 + halfW / 2, giftY + 54);
    regBtn('shop_daily_free', 16, giftY, halfW, giftH, () => {
      const msg = this.save.claimDailyShopGift();
      if (msg) {
        this.sound.playUltimateChord();
        this.showToast(msg);
      } else {
        this.sound.playClick();
        this.showToast('今日免费福袋已领，明日再来！');
      }
    });

    // 右卡：仙尊秘匣（一期每日限免1次培养点击习惯，二期开流量主自动切为激励视频领丰厚修为+符箓！）
    const rx = 16 + halfW + 6;
    const useAd = this.adManager.isEnabled();
    const canChest = useAd || this.save.canClaimExtraShopChest();
    drawRoundedRect(ctx, rx, giftY, halfW, giftH, 11);
    ctx.fillStyle = canChest ? '#FEF9E7' : 'rgba(221, 209, 188, 0.72)';
    ctx.fill();
    ctx.strokeStyle = canChest ? PALETTE.gold : PALETTE.boardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = '#9A6B16';
    ctx.fillText(useAd ? '🎬 仙尊视频秘匣' : '🎁 宗门赐福秘匣', rx + halfW / 2, giftY + 18, halfW - 12);
    ctx.font = `10.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(
      useAd ? '+160修为 · 神雷符×1' : '+90修为 · 神雷符×1',
      rx + halfW / 2,
      giftY + 35,
      halfW - 12
    );

    drawRoundedRect(ctx, rx + (halfW - 96) / 2, giftY + 44, 96, 20, 10);
    ctx.fillStyle = canChest ? PALETTE.gold : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = canChest ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(
      canChest ? (useAd ? '看视频开启' : '免费加领(1/1)') : '今日已加领',
      rx + halfW / 2,
      giftY + 54
    );
    regBtn('shop_welfare_chest', rx, giftY, halfW, giftH, async () => {
      if (!canChest) {
        this.sound.playClick();
        this.showToast('今日秘匣已开启，明日重置！');
        return;
      }
      if (useAd) {
        await this.adManager.reward('SHOP_DAILY_GIFT', () => {
          const msg = this.save.claimExtraShopChest(true);
          if (msg) {
            this.sound.playUltimateChord();
            this.showToast(msg);
          }
        });
      } else {
        const msg = this.save.claimExtraShopChest(false);
        if (msg) {
          this.sound.playUltimateChord();
          this.showToast(msg);
        }
      }
    });

    // 7 件全模式通用核心法宝与高阶奇珍商品卡（分页大卡片 + 双行清晰折行，杜绝文字横向压扁）
    const startY = giftY + giftH + 8;
    const bottomSafe = Math.max(12, this.safeArea.bottom + 8);
    const pagerH = 42;
    const pageSize = 4;
    const totalPages = Math.ceil(SHOP_ITEMS.length / pageSize);
    const page = Math.min(this.shopPage, totalPages - 1);
    const slice = SHOP_ITEMS.slice(page * pageSize, (page + 1) * pageSize);

    const listH = h - startY - bottomSafe - pagerH - 6;
    const gap = 8;
    const cardH = Math.min(102, Math.floor((listH - gap * 3) / 4));

    slice.forEach((item, idx) => {
      const cy = startY + idx * (cardH + gap);
      const owned =
        item.id === 'item_brush'
          ? this.save.data.bonusBrushPool
          : this.save.data.shopItems[item.id] ?? 0;
      const reqRealm = item.unlockRealmIndex ?? 0;
      const realmMet = this.save.data.realmIndex >= reqRealm;
      const isFull = owned >= item.maxStack;
      const canBuy = realmMet && !isFull && this.save.data.cultivation >= item.costCultivation;

      drawRoundedRect(ctx, 14, cy, w - 28, cardH, 10);
      ctx.fillStyle = realmMet ? 'rgba(250, 246, 238, 0.96)' : 'rgba(235, 226, 211, 0.9)';
      ctx.fill();
      ctx.strokeStyle = canBuy ? PALETTE.gold : PALETTE.boardLine;
      ctx.lineWidth = canBuy ? 1.5 : 1.1;
      ctx.stroke();

      const iconSz = Math.min(54, cardH - 16);
      const ix = 20;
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
              : item.id === 'item_unlock_grid'
                ? 'zhen'
                : item.id === 'item_ascend_stone'
                  ? 'xing'
                  : item.id === 'item_extra_aegis'
                    ? 'sheng'
                    : 'dun';
        const surf = this.tileCache.getTileSurface(charKey, reqRealm >= 10 ? 8 : reqRealm >= 2 ? 6 : 5, iconSz);
        ctx.drawImage(surf, ix, iy, iconSz, iconSz);
      }

      const btnW = 86;
      const btnH = 36;
      const bx = w - 22 - btnW;
      const by = cy + (cardH - btnH) / 2;
      const tx = ix + iconSz + 10;
      const maxTextW = bx - tx - 10;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 13.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(
        `${item.name} (${owned}/${item.maxStack})`,
        tx,
        cy + 22,
        maxTextW
      );

      ctx.font = `12px ${SERIF_FONT}`;
      ctx.fillStyle = realmMet ? '#332C26' : '#7C2D12';
      this.drawClampedTwoLines(
        ctx,
        realmMet ? item.desc : `需【${getRealmStage(reqRealm).badge}】境开启 · ${item.desc}`,
        tx,
        cy + 46,
        maxTextW,
        16
      );

      drawRoundedRect(ctx, bx, by, btnW, btnH, 8);
      ctx.fillStyle = !realmMet || isFull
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
      const btnText = !realmMet
        ? `${getRealmStage(reqRealm).badge}境开`
        : isFull
          ? '已满匣'
          : `${formatCompactNum(item.costCultivation)}修为`;
      ctx.fillText(btnText, bx + btnW / 2, by + btnH / 2, btnW - 6);

      regBtn(`buy_${item.id}`, bx, by, btnW, btnH, () => {
        const res = this.save.buyShopItem(item.id);
        if (res === 'ok') {
          this.sound.playMerge(false);
          this.showToast(`购入【${item.name}】×1！`);
        } else if (res === 'locked_realm') {
          this.sound.playClick();
          this.showToast(`突破至【${getRealmStage(reqRealm).badge}】境即可解锁【${item.name}】！`);
        } else if (res === 'max_stack') {
          this.showToast('该法宝储物匣已达上限');
        } else if (res === 'daily_limit') {
          this.showToast('今日限购已满（每日限购 6 件，明日重置）');
        } else {
          this.showToast(`修为不足 ${item.costCultivation}，闯任意模式均可赚取修为`);
        }
      });
    });

    this.renderShopPager(ctx, w, h - bottomSafe - 36, totalPages, regBtn);
    ctx.restore();
  }

  /** 渲染【秘传真言字阁】：每页 4 张高辨识度大卡片 + 双行自动折行介绍 */
  private renderSecretCharShopTab(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    startY: number,
    regBtn: RegisterBtnFn
  ): void {
    const bottomSafe = Math.max(12, this.safeArea.bottom + 8);
    const pagerH = 42;
    const pageSize = 4;
    const totalPages = Math.ceil(SECRET_UNLOCK_CHARS.length / pageSize);
    const page = Math.min(this.shopPage, totalPages - 1);
    const slice = SECRET_UNLOCK_CHARS.slice(page * pageSize, (page + 1) * pageSize);

    const listH = h - startY - bottomSafe - pagerH - 6;
    const cardH = Math.min(122, Math.floor((listH - 3 * 8) / 4));

    slice.forEach((cfg, idx) => {
      const cy = startY + idx * (cardH + 8);
      const unlocked = this.save.data.unlockedChars.includes(cfg.key);
      const disabledInPool = this.save.data.disabledSecretChars.includes(cfg.key);
      const isShopBuy = cfg.unlockSource === 'shop_cultivation';
      const realmMet = this.save.data.realmIndex >= (cfg.unlockRealmIndex ?? 0);
      const canBuy =
        !unlocked &&
        isShopBuy &&
        realmMet &&
        this.save.data.cultivation >= (cfg.unlockCostCultivation ?? 0);

      drawRoundedRect(ctx, 14, cy, w - 28, cardH, 10);
      ctx.fillStyle = unlocked ? '#FFFDF8' : 'rgba(243, 237, 226, 0.95)';
      ctx.fill();
      ctx.strokeStyle = unlocked
        ? PALETTE.jadeGreen
        : canBuy
          ? PALETTE.cinnabar
          : PALETTE.boardLine;
      ctx.lineWidth = unlocked || canBuy ? 1.6 : 1.2;
      ctx.stroke();

      const iconSz = Math.min(60, cardH - 20);
      const ix = 20;
      const iy = cy + (cardH - iconSz) / 2;
      const surf = this.tileCache.getTileSurface(cfg.key, unlocked ? 6 : 2, iconSz);
      ctx.save();
      if (!unlocked) ctx.globalAlpha = 0.85;
      ctx.drawImage(surf, ix, iy, iconSz, iconSz);
      ctx.restore();

      const btnW = 86;
      const btnH = 36;
      const bx = w - 22 - btnW;
      const by = cy + (cardH - btnH) / 2;
      const tx = ix + iconSz + 10;
      const maxTextW = bx - tx - 8;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 14px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(
        `【${cfg.hanzi}·${cfg.subtitle}】${cfg.roleLabel}`,
        tx,
        cy + 20,
        maxTextW
      );

      ctx.font = `11.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#332C26';
      this.drawClampedTwoLines(ctx, cfg.desc, tx, cy + 43, maxTextW, 15.5);

      ctx.font = `bold 11.5px ${SERIF_FONT}`;
      ctx.fillStyle = unlocked ? '#065F46' : '#7C2D12';
      ctx.fillText(
        unlocked
          ? disabledInPool
            ? '已领悟（暂歇，点右侧启用）'
            : '✓ 已领悟并编入抽字灵池'
          : `${cfg.unlockRequirementText ?? ''}`,
        tx,
        cy + cardH - 17,
        maxTextW
      );

      drawRoundedRect(ctx, bx, by, btnW, btnH, 9);
      ctx.fillStyle = unlocked
        ? disabledInPool
          ? PALETTE.boardSlotLocked
          : '#E1F6ED'
        : canBuy
          ? PALETTE.cinnabar
          : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = unlocked ? PALETTE.jadeGreen : PALETTE.boardLine;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = canBuy ? '#FAF6EE' : unlocked ? '#065F46' : PALETTE.inkChar;

      let btnLabel = '';
      if (unlocked) {
        btnLabel = disabledInPool ? '点击上阵' : '✓ 上阵中';
      } else if (isShopBuy) {
        btnLabel = !realmMet
          ? `${getRealmStage(cfg.unlockRealmIndex ?? 0).badge}境开`
          : `${cfg.unlockCostCultivation}修为`;
      } else {
        btnLabel = '闯关破封';
      }
      ctx.fillText(btnLabel, bx + btnW / 2, by + btnH / 2, btnW - 6);

      regBtn(`sec_char_${cfg.key}`, bx, by, btnW, btnH, () => {
        if (unlocked) {
          const activeNow = this.save.toggleSecretCharInPool(cfg.key);
          this.sound.playClick();
          this.showToast(
            activeNow
              ? `【${cfg.hanzi}】已重新编入三模式抽字池！`
              : `【${cfg.hanzi}】已暂歇移出抽字池（可随时开启）`
          );
          return;
        }
        if (!isShopBuy) {
          this.sound.playClick();
          this.showToast(`通关要求：${cfg.unlockRequirementText}`);
          return;
        }
        const res = this.save.buySecretChar(cfg.key);
        if (res === 'ok') {
          this.sound.playUltimateChord();
          this.showToast(`恭贺领悟秘传真言【${cfg.hanzi}·${cfg.subtitle}】，已加入抽字池！`);
        } else if (res === 'locked_realm') {
          this.sound.playClick();
          this.showToast(`需先渡劫突破至【${getRealmStage(cfg.unlockRealmIndex ?? 0).badge}】境方可参悟！`);
        } else {
          this.sound.playClick();
          this.showToast(`修为不足 ${cfg.unlockCostCultivation}，闯三大模式或领悬赏可快速积累`);
        }
      });
    });

    this.renderShopPager(ctx, w, h - bottomSafe - 36, totalPages, regBtn);
  }

  private drawClampedTwoLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    firstLineY: number,
    maxWidth: number,
    lineHeight: number
  ): void {
    let line1 = '';
    let restIdx = text.length;
    for (let i = 0; i < text.length; i++) {
      const test = line1 + text[i];
      if (ctx.measureText(test).width > maxWidth && line1.length > 0) {
        restIdx = i;
        break;
      }
      line1 = test;
    }
    ctx.fillText(line1, x, firstLineY);
    if (restIdx < text.length) {
      let line2 = text.slice(restIdx);
      while (line2.length > 1 && ctx.measureText(`${line2}…`).width > maxWidth) {
        line2 = line2.slice(0, -1);
      }
      if (line2.length < text.length - restIdx) line2 += '…';
      ctx.fillText(line2, x, firstLineY + lineHeight);
    }
  }

  private renderShopPager(
    ctx: CanvasRenderingContext2D,
    w: number,
    pageY: number,
    totalPages: number,
    regBtn: RegisterBtnFn
  ): void {
    if (totalPages <= 1) return;
    const curPage = Math.min(this.shopPage, totalPages - 1);
    const btnW = 88;
    const btnH = 34;
    const prevX = w / 2 - 126;
    const nextX = w / 2 + 38;

    drawRoundedRect(ctx, prevX, pageY, btnW, btnH, 8);
    ctx.fillStyle = curPage > 0 ? PALETTE.boardSlotBg : 'rgba(221, 209, 188, 0.55)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12.5px ${SERIF_FONT}`;
    ctx.fillStyle = curPage > 0 ? PALETTE.inkChar : PALETTE.inkSubtle;
    ctx.fillText('◀ 上一页', prevX + btnW / 2, pageY + btnH / 2);
    regBtn('shop_prev_page', prevX, pageY, btnW, btnH, () => {
      if (curPage > 0) {
        this.sound.playClick();
        this.shopPage = curPage - 1;
      }
    });

    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`${curPage + 1} / ${totalPages}`, w / 2, pageY + btnH / 2);

    drawRoundedRect(ctx, nextX, pageY, btnW, btnH, 8);
    ctx.fillStyle = curPage < totalPages - 1 ? PALETTE.cinnabar : 'rgba(221, 209, 188, 0.55)';
    ctx.fill();
    ctx.strokeStyle = curPage < totalPages - 1 ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = `bold 12.5px ${SERIF_FONT}`;
    ctx.fillStyle = curPage < totalPages - 1 ? '#FAF6EE' : PALETTE.inkSubtle;
    ctx.fillText('下一页 ▶', nextX + btnW / 2, pageY + btnH / 2);
    regBtn('shop_next_page', nextX, pageY, btnW, btnH, () => {
      if (curPage < totalPages - 1) {
        this.sound.playClick();
        this.shopPage = curPage + 1;
      }
    });
  }

  // ==================== 二、每日宗门悬赏令 & 五阶秘境难度大殿 ====================
  renderBountyScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    regBtn: RegisterBtnFn
  ): void {
    ctx.save();
    this.save.ensureDailyCyclesFresh();
    this.drawTopSubHeader(
      ctx,
      w,
      '宗门悬赏 · 秘境试炼',
      '每日零点刷新三道悬赏令 · 高阶境界可切换秘境倍率',
      regBtn
    );

    // 1. 顶部：五阶秘境难度选择器（随境界开启，平衡不卡死且高难度修为暴涨！）
    const diffBoxY = 104;
    const diffBoxH = 88;
    drawRoundedRect(ctx, 16, diffBoxY, w - 32, diffBoxH, 12);
    ctx.fillStyle = 'rgba(250, 246, 238, 0.96)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const activeDiff = this.save.getActiveDifficultyConfig();
    ctx.textAlign = 'center';
    ctx.font = `bold 12.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(
      `当前镇妖/塔防秘境：【${activeDiff.name}】（修为产出 ×${activeDiff.cultivationMult}）`,
      w / 2,
      diffBoxY + 20,
      w - 48
    );

    const pillGap = 5;
    const pillW = (w - 48 - pillGap * 4) / 5;
    DIFFICULTY_TIERS.forEach((d, idx) => {
      const px = 24 + idx * (pillW + pillGap);
      const py = diffBoxY + 38;
      const unlocked = this.save.data.realmIndex >= d.unlockRealmIndex;
      const selected = activeDiff.tier === d.tier;
      drawRoundedRect(ctx, px, py, pillW, 38, 8);
      ctx.fillStyle = selected
        ? d.tagColor
        : unlocked
          ? PALETTE.boardSlotBg
          : PALETTE.boardSlotLocked;
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.stroke();

      ctx.font = `bold 10.5px ${SERIF_FONT}`;
      ctx.fillStyle = selected ? '#FAF6EE' : unlocked ? PALETTE.inkChar : PALETTE.inkSubtle;
      ctx.fillText(d.name.slice(0, 4), px + pillW / 2, py + 13, pillW - 4);
      ctx.font = `9.5px sans-serif`;
      ctx.fillStyle = selected ? '#FDE68A' : PALETTE.inkMuted;
      ctx.fillText(
        unlocked ? `×${d.cultivationMult}修为` : `${getRealmStage(d.unlockRealmIndex).badge}开`,
        px + pillW / 2,
        py + 28,
        pillW - 4
      );

      regBtn(`sel_diff_${d.tier}`, px, py, pillW, 38, () => {
        if (!unlocked) {
          this.sound.playClick();
          this.showToast(`突破至【${getRealmStage(d.unlockRealmIndex).badge}】境即可开启${d.name}！`);
          return;
        }
        this.save.selectDifficulty(d.tier);
        this.sound.playMerge(false);
        this.showToast(`已切换秘境难度：【${d.name}】（修为产出 ×${d.cultivationMult}）`);
      });
    });

    // 2. 今日三张宗门悬赏令（预留 BOUNTY_BONUS 福利加赏按钮）
    const quests = getTodayBounties(this.save.data.bountyDateKey);
    const listTop = diffBoxY + diffBoxH + 12;
    const availH = h - listTop - 16;
    const cardH = Math.min(132, Math.floor((availH - 20) / 3));
    const useAd = this.adManager.isEnabled();

    quests.forEach((q, i) => {
      const cy = listTop + i * (cardH + 10);
      const prog = Math.min(q.target, this.save.data.bountyProgress[q.type] ?? 0);
      const done = prog >= q.target;
      const claimed = this.save.data.bountyClaimedIds.includes(q.id);

      drawRoundedRect(ctx, 16, cy, w - 32, cardH, 12);
      ctx.fillStyle = done && !claimed ? '#FFF5F2' : 'rgba(250, 246, 238, 0.95)';
      ctx.fill();
      ctx.strokeStyle = done && !claimed ? PALETTE.cinnabar : PALETTE.boardLine;
      ctx.lineWidth = done && !claimed ? 1.8 : 1.3;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(`【悬赏 ${i + 1}】${q.title}（${prog}/${q.target}）`, 28, cy + 24, w - 150);

      ctx.font = `12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(q.desc, 28, cy + 48, w - 150);

      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.gold;
      const rwText = `赏格：+${q.rewardCultivation}修为${q.rewardTalisman ? ' · 神雷符×1' : ''}${q.rewardBrush ? ' · 灵笔×1' : ''}`;
      ctx.fillText(rwText, 28, cy + 72, w - 150);

      // 进度条
      const barW = w - 168;
      drawRoundedRect(ctx, 28, cy + 90, barW, 10, 5);
      ctx.fillStyle = PALETTE.boardSlotBg;
      ctx.fill();
      if (prog > 0) {
        drawRoundedRect(ctx, 28, cy + 90, Math.max(10, barW * (prog / q.target)), 10, 5);
        ctx.fillStyle = PALETTE.jadeGreen;
        ctx.fill();
      }

      // 右侧普通领赏 & 福利加赏按钮（预留流量主 BOUNTY_BONUS）
      const bx = w - 118;
      if (claimed) {
        drawRoundedRect(ctx, bx, cy + (cardH - 36) / 2, 90, 36, 10);
        ctx.fillStyle = PALETTE.boardSlotLocked;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = `bold 12px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.fillText('✓ 已领赏', bx + 45, cy + cardH / 2);
      } else if (done) {
        // 上按钮：直接领取
        drawRoundedRect(ctx, bx, cy + 20, 92, 34, 9);
        ctx.fillStyle = PALETTE.boardSlotBg;
        ctx.fill();
        ctx.strokeStyle = PALETTE.boardLine;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = `bold 11.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText('直接领赏', bx + 46, cy + 37);
        regBtn(`bounty_claim_${q.id}`, bx, cy + 20, 92, 34, () => {
          const msg = this.save.claimBounty(q.id, 1.0);
          if (msg) {
            this.sound.playMerge(false);
            this.showToast(msg);
          }
        });

        // 下按钮：福利1.5倍/视频双倍领赏
        drawRoundedRect(ctx, bx, cy + 62, 92, 42, 9);
        ctx.fillStyle = PALETTE.cinnabar;
        ctx.fill();
        ctx.font = `bold 11px ${SERIF_FONT}`;
        ctx.fillStyle = '#FAF6EE';
        ctx.fillText(useAd ? '🎬 双倍领赏' : '🎁 赐福1.5倍', bx + 46, cy + 77);
        ctx.font = `9.5px ${SERIF_FONT}`;
        ctx.fillStyle = '#FDE68A';
        ctx.fillText(useAd ? '看视频×2' : '宗门赐福加赏', bx + 46, cy + 93);
        regBtn(`bounty_double_${q.id}`, bx, cy + 62, 92, 42, async () => {
          if (useAd) {
            await this.adManager.reward('BOUNTY_BONUS', () => {
              const msg = this.save.claimBounty(q.id, 2.0);
              if (msg) {
                this.sound.playUltimateChord();
                this.showToast(msg);
              }
            });
          } else {
            const msg = this.save.claimBounty(q.id, 1.5);
            if (msg) {
              this.sound.playUltimateChord();
              this.showToast(msg);
            }
          }
        });
      } else {
        drawRoundedRect(ctx, bx, cy + (cardH - 36) / 2, 90, 36, 10);
        ctx.fillStyle = PALETTE.boardSlotBg;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = `bold 11.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.fillText('修行中', bx + 45, cy + cardH / 2);
      }
    });

    ctx.restore();
  }

  // ==================== 三、万仙论道 · 个人境界天梯对战（1~1500阶 + 六大古战场 + 本尊仙术） ====================
  renderPvpScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    animTime: number,
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn
  ): void {
    const topSafeOffset = Math.max(
      this.safeArea.top,
      this.safeArea.capsuleBottom > 0 ? this.safeArea.capsuleBottom : 0
    );
    const barContentH = 44;
    const topH = topSafeOffset + barContentH;
    const spellStripH = 25;
    const skillStripH = 28;
    const bottomH = 80 + this.safeArea.bottom;

    // v5.0 进一步精简下方棋盘占比至 h * 0.256，为中央三路千人演武古战场再腾出 +28px 舒展视野！
    const boardSz = Math.min(w - 58, Math.round(h * 0.256));
    const boardX = Math.round((w - boardSz) / 2);
    const boardY = h - bottomH - boardSz - 4;
    this.pvpBoardRect = { x: boardX, y: boardY, w: boardSz, h: boardSz };

    const enemyStripY = topH + 3;
    const enemyStripH = 32;
    const arenaY = enemyStripY + enemyStripH + 2;
    const skillStripY = boardY - skillStripH - 3;
    const spellStripY = skillStripY - spellStripH - 3;
    const arenaH = Math.max(132, spellStripY - arenaY - 3);
    const arenaRect = { x: 12, y: arenaY, w: w - 24, h: arenaH };
    this.pvpArenaRect = arenaRect;

    ctx.save();

    // 1. 顶部栏（暂歇弹窗 + 对手门派/当前难度 + 图鉴 + 倍速，完整避开胶囊与刘海）
    ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
    ctx.fillRect(0, 0, w, topH);
    this.drawMiniTopBtn(ctx, 8, topSafeOffset + 6, 48, barContentH - 12, '暂歇', () => {
      this.sound.playClick();
      this.pvp.paused = !this.pvp.paused;
    }, 'pvp_pause', regBtn);

    const headerCenterX = (58 + (w - 96)) / 2;
    const headerMaxW = Math.max(120, w - 168);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = this.pvp.isBossStage ? PALETTE.cinnabar : PALETTE.inkChar;
    const diffTag = this.pvp.difficultyConfig?.name ?? '普通';
    ctx.fillText(
      `万仙论道·${diffTag} 第${this.pvp.stage}阶 ${this.pvp.bossRankTag ? `【${this.pvp.bossRankTag}】` : ''}`,
      headerCenterX,
      topSafeOffset + barContentH * 0.34,
      headerMaxW
    );
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = '#5C2D16';
    ctx.fillText(
      `【${this.pvp.arenaConfig.name.slice(0, 4)}】${this.pvp.rivalProfile.masterName} · ${this.pvp.rivalProfile.counterTip}`,
      headerCenterX,
      topSafeOffset + barContentH * 0.74,
      headerMaxW
    );

    this.drawMiniTopBtn(ctx, w - 96, topSafeOffset + 6, 42, barContentH - 12, '图鉴', () => {
      this.sound.playClick();
      this.onOpenCodexModal();
    }, 'pvp_codex', regBtn);

    this.drawMiniTopBtn(
      ctx,
      w - 50,
      topSafeOffset + 6,
      42,
      barContentH - 12,
      `${this.pvp.speedScale}x`,
      () => {
        this.pvp.speedScale = this.pvp.speedScale === 1 ? 2 : 1;
        this.sound.playClick();
      },
      'pvp_spd',
      regBtn,
      this.pvp.speedScale === 2
    );

    // 2. 四大本命仙法玉符快捷条（位于战场正下方、战术条正上方，PvP 伤害 0.55x 平衡）
    this.renderMiniSpellBar(
      ctx,
      10,
      spellStripY,
      w - 20,
      spellStripH,
      (id) => this.pvp.getSpellRuntimeState(id),
      (id) => this.pvp.castImmortalSpell(id),
      'pvp',
      regBtn
    );

    // 3. 敌宗 10 格阵盘与主殿血条浓缩条
    drawRoundedRect(ctx, 12, enemyStripY, w - 24, enemyStripH, 8);
    ctx.fillStyle = 'rgba(235, 226, 211, 0.92)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();

    const eHpRatio = Math.max(0, this.pvp.enemyFurnace.hp / this.pvp.enemyFurnace.maxHp);
    drawRoundedRect(ctx, 18, enemyStripY + 5, 118, 11, 5);
    ctx.fillStyle = '#3B2F2A';
    ctx.fill();
    if (eHpRatio > 0) {
      drawRoundedRect(ctx, 18, enemyStripY + 5, Math.max(6, 118 * eHpRatio), 11, 5);
      ctx.fillStyle = '#C83E37';
      ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.font = `bold 9.5px sans-serif`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(
      `敌殿 ${Math.ceil(this.pvp.enemyFurnace.hp)}/${this.pvp.enemyFurnace.maxHp}${this.pvp.enemyBoardFreezeTimer > 0 ? ' [鸿蒙封盘!]' : ''}`,
      18,
      enemyStripY + 25,
      124
    );

    // 右侧微缩展示敌方 10 枚实时合成玉字
    const miniSz = 20;
    this.pvp.enemyTiles.forEach((t, idx) => {
      const mx = 144 + idx * (miniSz + 1.5);
      const my = enemyStripY + 7;
      drawRoundedRect(ctx, mx, my, miniSz, miniSz, 4);
      ctx.fillStyle = PALETTE.boardSlotBg;
      ctx.fill();
      if (t) {
        const surf = this.tileCache.getTileSurface(t.charKey, t.tier, miniSz);
        ctx.drawImage(surf, mx, my, miniSz, miniSz);
      }
    });

    // 4. 中央修仙古战场（含场景天地景观、双外塔、护山八卦阵、中场仙晶、微缩3D百人慢推与太上老祖！）
    this.renderPvpBattlefieldArena(ctx, arenaRect, animTime);

    // 5. 我方本尊境界主动仙术 & 古战场机关技 & 仙鹤福利快捷栏
    this.renderPvpTacticalStrip(ctx, 12, skillStripY, w - 24, skillStripH, regBtn);

    // 6. 我方下方 5×5 八卦棋盘
    this.renderPvpPlayerBoard(ctx, regBtn);

    // 7. 底部操作区（灵笔 + 召请门人 + 炼丹熔炉）
    this.renderPvpBottomControls(ctx, w, h, bottomH, regBtn, drawPlaque);

    this.pvpEffects.render(ctx, w, h);

    // 拖拽预览浮层
    if (this.pvpDraggingCell?.tile) {
      const surf = this.tileCache.getTileSurface(
        this.pvpDraggingCell.tile.charKey,
        this.pvpDraggingCell.tile.tier,
        56
      );
      ctx.globalAlpha = 0.9;
      ctx.drawImage(surf, this.pvpDragX - 28, this.pvpDragY - 28, 56, 56);
      ctx.globalAlpha = 1;
    }

    if (this.pvp.brushChoices) {
      this.renderBrushChoicePopup(
        ctx,
        w,
        h,
        '朱砂灵笔 · 论道改字',
        this.pvp.brushChoices,
        this.pvp.brushTargetCell?.tile?.tier ?? 1,
        (k) => this.pvp.applyBrushChoice(k),
        () => {
          this.pvp.brushChoices = null;
          this.pvp.brushTargetCell = null;
        },
        regBtn
      );
    } else if (this.pvp.pendingRevivePrompt) {
      this.renderSharedReviveModal(
        ctx,
        w,
        h,
        `万仙论道第 ${this.pvp.stage} 阶`,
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
        this.pvp.victory ? '论道大捷 · 宗门扬威' : '论道惜败 · 砥砺再战',
        `第 ${this.pvp.stage} 阶`,
        this.pvp.earnedCultivation,
        this.pvp.welfareBonusClaimed,
        this.pvp.summaryText,
        this.pvp.victory ? '征战下一阶对手' : '重整旗鼓再战本阶',
        regBtn,
        drawPlaque,
        (extra) => {
          this.pvp.earnedCultivation += extra;
          this.pvp.welfareBonusClaimed = true;
        },
        () => {
          this.sound.playUltimateChord();
          this.pvp.startMatch();
        }
      );
    } else if (this.pvp.paused && !this.pvp.ended && !this.pvp.pendingRevivePrompt) {
      this.renderSubModePauseModal(ctx, w, h, 'pvp', regBtn, drawPlaque);
    }

    ctx.restore();
  }

  private renderPvpBattlefieldArena(
    ctx: CanvasRenderingContext2D,
    ar: { x: number; y: number; w: number; h: number },
    animTime: number
  ): void {
    ctx.save();
    drawRoundedRect(ctx, ar.x, ar.y, ar.w, ar.h, 12);
    ctx.fillStyle = 'rgba(246, 240, 228, 0.84)';
    ctx.fill();
    ctx.clip();

    // 古战场专属宣纸矿物环境染色与地标绘制
    ctx.fillStyle = this.pvp.arenaConfig.tintOverlay;
    ctx.fillRect(ar.x, ar.y, ar.w, ar.h);

    // 三条演武古道石板线（随每 10 阶动态主殿阵型智能连接敌我大殿！）
    const eHallX = ar.x + this.pvp.currentFormation.enemyHallX * ar.w;
    const pHallX = ar.x + this.pvp.currentFormation.playerHallX * ar.w;
    for (const lane of [0, 1, 2]) {
      const lx = ar.x + (0.2 + lane * 0.3) * ar.w;
      ctx.strokeStyle = 'rgba(182, 155, 114, 0.36)';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(eHallX, ar.y + ar.h * 0.09);
      ctx.lineTo(lx, ar.y + ar.h * 0.24);
      ctx.lineTo(lx, ar.y + ar.h * 0.76);
      ctx.lineTo(pHallX, ar.y + ar.h * 0.91);
      ctx.stroke();
    }

    // 左上角显示当前 10 阶轮换阵型铭牌
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `bold 9px ${SERIF_FONT}`;
    ctx.fillStyle = this.pvp.arenaConfig.accentColor;
    ctx.fillText(`⚔ ${this.pvp.currentFormation.name}`, ar.x + 8, ar.y + 5);

    // 不同修仙古战场的独特国风实体地貌奇观
    const aid = this.pvp.arenaConfig.id;
    const midY = ar.y + ar.h * 0.5;
    if (aid === 'shushan') {
      // 蜀山万剑冢：两侧斜插发光残剑碑阵
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.52)';
      ctx.lineWidth = 2.6;
      for (const sx of [0.08, 0.35, 0.65, 0.92]) {
        const px = ar.x + sx * ar.w;
        ctx.beginPath();
        ctx.moveTo(px - 6, midY + 20);
        ctx.lineTo(px + 5, midY - 18);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px - 7, midY - 7);
        ctx.lineTo(px + 7, midY - 3);
        ctx.stroke();
      }
    } else if (aid === 'lihuo') {
      // 离火焚天谷：中线翻滚岩浆裂隙
      ctx.fillStyle = 'rgba(200, 62, 55, 0.22)';
      ctx.fillRect(ar.x + 10, midY - 10, ar.w - 20, 20);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ar.x + 16, midY);
      ctx.lineTo(ar.x + ar.w * 0.35, midY - 5);
      ctx.lineTo(ar.x + ar.w * 0.65, midY + 5);
      ctx.lineTo(ar.x + ar.w - 16, midY);
      ctx.stroke();
    } else if (aid === 'beiming') {
      // 北冥玄冰渊：寒霜冰晶河道横贯中场
      ctx.fillStyle = 'rgba(47, 111, 208, 0.20)';
      ctx.fillRect(ar.x + 8, midY - 10, ar.w - 16, 20);
    } else if (aid === 'jiuxiao') {
      // 九霄雷劫台：左右紫霄引雷铜柱
      for (const sx of [0.09, 0.91]) {
        const px = ar.x + sx * ar.w;
        ctx.fillStyle = 'rgba(109, 40, 217, 0.32)';
        ctx.fillRect(px - 5, midY - 18, 10, 36);
        ctx.strokeStyle = '#7C3AED';
        ctx.strokeRect(px - 5, midY - 18, 10, 36);
      }
    } else if (aid === 'hongmeng') {
      // 鸿蒙紫霄宫：中央旋转太极道纹
      ctx.save();
      ctx.translate(ar.x + ar.w / 2, midY);
      ctx.rotate(animTime * 0.5);
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 中场实体【太初仙晶矿簇】（双方小人争夺占领喷灵石！）
    const cryColor =
      this.pvp.crystalOwner === 'player'
        ? '#10B981'
        : this.pvp.crystalOwner === 'enemy'
          ? '#8B5CF6'
          : '#D97706';
    ctx.strokeStyle = cryColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ar.x + 12, midY);
    ctx.lineTo(ar.x + ar.w - 12, midY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 绘制中场菱形发光仙晶簇实体
    const mxMid = ar.x + ar.w / 2;
    const cryPulse = 1 + Math.sin(animTime * 5) * 0.08;
    ctx.save();
    ctx.translate(mxMid, midY - 14);
    ctx.scale(cryPulse, cryPulse);
    ctx.fillStyle = cryColor;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#FFFBEB';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    drawRoundedRect(ctx, mxMid - 48, midY - 3, 96, 16, 8);
    ctx.fillStyle = 'rgba(250, 246, 238, 0.96)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = cryColor;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 8.5px ${SERIF_FONT}`;
    ctx.fillStyle = cryColor;
    const cryText =
      this.pvp.crystalOwner === 'player'
        ? '✦我宗占领仙晶+灵'
        : this.pvp.crystalOwner === 'enemy'
          ? '⚠️敌占中场仙晶'
          : `争夺仙晶·${this.pvp.arenaConfig.lawName}`;
    ctx.fillText(cryText, mxMid, midY + 5);

    // 双方镇宗主殿 & 护山八卦大阵光环（按每 10 阶动态阵型偏置！）
    const fImg = this.assets.get('furnace_jade');
    const drawMainHall = (fxNorm: number, fyNorm: number, isPlayer: boolean) => {
      const cx = ar.x + ar.w * fxNorm;
      const cy = ar.y + fyNorm * ar.h;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(animTime * (isPlayer ? 0.6 : -0.6));
      ctx.strokeStyle = isPlayer ? 'rgba(47, 158, 119, 0.48)' : 'rgba(124, 58, 237, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (fImg) ctx.drawImage(fImg, cx - 18, cy - 18, 36, 36);
    };
    drawMainHall(this.pvp.currentFormation.enemyHallX, 0.09, false);
    drawMainHall(this.pvp.currentFormation.playerHallX, 0.91, true);

    // 左右四座 3D【诛邪飞剑外塔】
    const twImg = this.assets.get('sect_sword_tower');
    for (const tw of this.pvp.outerTowers) {
      const tx = ar.x + tw.x * ar.w;
      const ty = ar.y + tw.y * ar.h;
      if (tw.destroyed) {
        ctx.fillStyle = 'rgba(92, 83, 72, 0.4)';
        ctx.beginPath();
        ctx.arc(tx, ty, 10, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (twImg) {
        ctx.drawImage(twImg, tx - 17, ty - 20, 34, 38);
      }
      // 外塔血条与护盾条
      const bw = 30;
      ctx.fillStyle = '#2B2520';
      ctx.fillRect(tx - bw / 2, ty - 24, bw, 3.5);
      ctx.fillStyle = tw.faction === 'player' ? '#2F9E77' : '#C83E37';
      ctx.fillRect(tx - bw / 2, ty - 24, bw * Math.max(0, tw.hp / tw.maxHp), 3.5);
      if (tw.shield > 0) {
        ctx.fillStyle = '#60A5FA';
        ctx.fillRect(tx - bw / 2, ty - 26, Math.min(bw, bw * (tw.shield / tw.maxHp)), 2);
      }
    }

    // 绘制双方微缩 3D 玉雕修士、护宗灵兽与禁地太上老祖！（按 y 深度排序呈现立体遮挡）
    const sorted = [...this.pvp.fighters].sort((a, b) => a.y - b.y);
    sorted.forEach((f, idx) => {
      const fx = ar.x + f.x * ar.w;
      const bob = f.freezeTimer > 0 || f.castAnimTimer > 0 ? 0 : Math.sin(animTime * 10 + idx * 1.9) * 1.8;
      const lungeY = f.castAnimTimer > 0 ? (f.faction === 'player' ? -6 : 6) : 0;
      const fy = ar.y + f.y * ar.h + bob + lungeY;
      const baseSz = f.isPatriarch ? 48 : f.isBossBeast ? 42 : f.tier >= 4 ? 30 : 25;
      const castScale = f.castAnimTimer > 0 ? 1.15 : 1.0;
      const sz = baseSz * castScale;

      // 阵营灵环底座
      ctx.fillStyle =
        f.faction === 'player' ? 'rgba(47, 158, 119, 0.34)' : 'rgba(200, 62, 55, 0.34)';
      ctx.beginPath();
      ctx.ellipse(fx, fy + sz * 0.36, sz * 0.42, sz * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      const img = f.bossSprite ? this.assets.get(f.bossSprite) : this.assets.get(f.spriteKey);
      if (img) {
        ctx.save();
        if (f.freezeTimer > 0) ctx.globalAlpha = 0.72;
        ctx.drawImage(img, fx - sz / 2, fy - sz * 0.55, sz, sz);
        ctx.restore();
      }

      // 纤细血条 + 护盾 + 右侧五灵色点（清爽不遮挡小人！）
      const hpW = f.isPatriarch || f.isBossBeast ? 38 : 22;
      const hpY = fy - sz * 0.62;
      ctx.fillStyle = 'rgba(31, 27, 24, 0.78)';
      ctx.fillRect(fx - hpW / 2, hpY, hpW, 3);
      ctx.fillStyle = f.faction === 'player' ? '#2F9E77' : '#E11D48';
      ctx.fillRect(fx - hpW / 2, hpY, hpW * Math.max(0, f.hp / f.maxHp), 3);
      if (f.shield > 0) {
        ctx.fillStyle = '#93C5FD';
        ctx.fillRect(fx - hpW / 2, hpY - 2, Math.min(hpW, hpW * (f.shield / f.maxHp)), 2);
      }

      if (f.isPatriarch) {
        ctx.font = `bold 9.5px ${SERIF_FONT}`;
        ctx.fillStyle = '#D97706';
        ctx.fillText(f.faction === 'player' ? '太上老祖' : '敌宗老祖', fx, hpY - 6);
      }
    });

    // 绘制飞剑、火球、紫电、冰晶与近战半月刀光特效！
    for (const s of this.pvp.shots) {
      const cx = ar.x + (s.x + (s.tx - s.x) * s.progress) * ar.w;
      const cy = ar.y + (s.y + (s.ty - s.y) * s.progress) * ar.h;
      ctx.save();
      if (s.style === 'cleave') {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(ar.x + s.tx * ar.w, ar.y + s.ty * ar.h, 13, 0, Math.PI * 1.3);
        ctx.stroke();
      } else if (s.style === 'thunder') {
        ctx.strokeStyle = '#7C3AED';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(ar.x + s.x * ar.w, ar.y + s.y * ar.h);
        ctx.lineTo((ar.x + s.x * ar.w + cx) / 2 + 5, (ar.y + s.y * ar.h + cy) / 2);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      } else {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(cx, cy, s.style === 'fire' ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 我方主殿血量浮标（贴底清晰可见）
    const pRatio = Math.max(0, this.pvp.playerFurnace.hp / this.pvp.playerFurnace.maxHp);
    const pbW = 148;
    const pbX = ar.x + (ar.w - pbW) / 2;
    const pbY = ar.y + ar.h - 14;
    drawRoundedRect(ctx, pbX, pbY, pbW, 11, 5.5);
    ctx.fillStyle = 'rgba(31,27,24,0.82)';
    ctx.fill();
    if (pRatio > 0) {
      drawRoundedRect(ctx, pbX, pbY, Math.max(6, pbW * pRatio), 11, 5.5);
      ctx.fillStyle = '#2F9E77';
      ctx.fill();
    }
    ctx.font = `bold 8.5px sans-serif`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText(
      `我宗大殿 ${Math.ceil(this.pvp.playerFurnace.hp)}/${this.pvp.playerFurnace.maxHp}${this.pvp.playerFurnace.shield > 0 ? ` +盾${Math.ceil(this.pvp.playerFurnace.shield)}` : ''}`,
      ar.x + ar.w / 2,
      pbY + 5.5
    );

    ctx.restore();
    drawRoundedRect(ctx, ar.x, ar.y, ar.w, ar.h, 12);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  private renderPvpTacticalStrip(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    regBtn: RegisterBtnFn
  ): void {
    const gap = 3;
    // 5 枚紧凑战术按钮：[本尊仙术] [战场机关] [🔥淬阵Lv.X] [合凡] [神石/神雷/赐灵]
    const w1 = Math.floor(w * 0.25);
    const w2 = Math.floor(w * 0.22);
    const w3 = Math.floor(w * 0.22);
    const w4 = Math.floor(w * 0.13);
    const w5 = w - w1 - w2 - w3 - w4 - gap * 4;

    // 1. 本尊境界主动仙术按钮
    const avReady = this.pvp.avatarSkillCd <= 0;
    drawRoundedRect(ctx, x, y, w1, h, 7);
    ctx.fillStyle = avReady ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = avReady ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = avReady ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(
      avReady
        ? `⚡${this.pvp.avatarPower.activeName}`
        : `${this.pvp.avatarPower.activeName}(${Math.ceil(this.pvp.avatarSkillCd)}s)`,
      x + w1 / 2,
      y + h / 2,
      w1 - 4
    );
    regBtn('pvp_cast_avatar', x, y, w1, h, () => {
      if (this.pvp.castAvatarSkill()) {
        this.showToast(`本尊显圣：【${this.pvp.avatarPower.activeName}】！`);
      } else {
        this.sound.playClick();
        this.showToast(`本尊仙术【${this.pvp.avatarPower.activeName}】调息中：${this.pvp.avatarPower.activeDesc}`);
      }
    });

    // 2. 当前古战场专属机关特技
    const x2 = x + w1 + gap;
    const trReady = this.pvp.terrainSkillCd <= 0;
    drawRoundedRect(ctx, x2, y, w2, h, 7);
    ctx.fillStyle = trReady ? this.pvp.arenaConfig.accentColor : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = trReady ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(
      trReady
        ? `⛰️${this.pvp.arenaConfig.terrainSkillName}`
        : `${this.pvp.arenaConfig.terrainSkillName}(${Math.ceil(this.pvp.terrainSkillCd)}s)`,
      x2 + w2 / 2,
      y + h / 2,
      w2 - 4
    );
    regBtn('pvp_cast_terrain', x2, y, w2, h, () => {
      if (!this.pvp.castTerrainSkill()) {
        this.sound.playClick();
        this.showToast(`战场秘术调息中：${this.pvp.arenaConfig.terrainSkillDesc}`);
      }
    });

    // 3. 灵石淬阵（无限消耗溢出灵石提升全军伤害！）
    const x3 = x2 + w2 + gap;
    const tpCost = this.pvp.getTemperCost();
    const canTp = this.pvp.spiritStones >= tpCost;
    drawRoundedRect(ctx, x3, y, w3, h, 7);
    ctx.fillStyle = canTp ? '#C83E37' : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = canTp ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 9.5px ${SERIF_FONT}`;
    ctx.fillStyle = canTp ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(
      `🔥淬${this.pvp.temperLevel}(${formatCompactNum(tpCost)})`,
      x3 + w3 / 2,
      y + h / 2,
      w3 - 4
    );
    regBtn('pvp_temper', x3, y, w3, h, () => {
      if (!this.pvp.temperArrayWithSpirit()) {
        this.sound.playClick();
        this.showToast(`灵石淬阵需 ${formatCompactNum(tpCost)} 灵石：永久提升派兵战力+18%并叠盾！`);
      }
    });

    // 4. 一键合凡
    const x4 = x3 + w3 + gap;
    drawRoundedRect(ctx, x4, y, w4, h, 7);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('合凡', x4 + w4 / 2, y + h / 2, w4 - 2);
    regBtn('pvp_auto_merge', x4, y, w4, h, () => {
      const n = this.pvp.triggerAutoMerge();
      this.showToast(n > 0 ? `已合并 ${n} 对凡字` : '暂无可安全合并的凡字');
    });

    // 5. 升阶神石 / 神雷符 / 仙鹤赐灵福利
    const x5 = x4 + w4 + gap;
    const stoneCnt = this.save.getAscendStoneCount();
    const talismanCnt = this.save.getThunderTalismanCount();
    if (stoneCnt > 0) {
      drawRoundedRect(ctx, x5, y, w5, h, 7);
      ctx.fillStyle = '#FEF3C7';
      ctx.fill();
      ctx.strokeStyle = '#D97706';
      ctx.stroke();
      ctx.font = `bold 9.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#92400E';
      ctx.fillText(`神石×${stoneCnt}`, x5 + w5 / 2, y + h / 2, w5 - 2);
      regBtn('pvp_ascend_stone', x5, y, w5, h, () => {
        if (!this.pvp.useAscendStone()) {
          this.showToast('当前无可继续升阶的字块');
        }
      });
    } else if (talismanCnt > 0) {
      drawRoundedRect(ctx, x5, y, w5, h, 7);
      ctx.fillStyle = '#EFE7FE';
      ctx.fill();
      ctx.strokeStyle = '#7C3AED';
      ctx.stroke();
      ctx.font = `bold 9.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#6D28D9';
      ctx.fillText(`雷×${talismanCnt}`, x5 + w5 / 2, y + h / 2, w5 - 2);
      regBtn('pvp_thunder_tal', x5, y, w5, h, () => {
        this.pvp.castThunderTalisman();
      });
    } else {
      const canSupply =
        !this.pvp.supplyUsedInRun &&
        (this.adManager.isEnabled() || this.save.getRemainingSupplyWelfare() > 0);
      drawRoundedRect(ctx, x5, y, w5, h, 7);
      ctx.fillStyle = canSupply ? '#FEF9E7' : PALETTE.boardSlotLocked;
      ctx.fill();
      ctx.strokeStyle = canSupply ? PALETTE.gold : PALETTE.boardLine;
      ctx.stroke();
      ctx.font = `bold 9.5px ${SERIF_FONT}`;
      ctx.fillStyle = canSupply ? '#9A6B16' : PALETTE.inkSubtle;
      ctx.fillText(canSupply ? '🎁赐灵' : '已赐灵', x5 + w5 / 2, y + h / 2, w5 - 2);
      regBtn('pvp_welfare_supply', x5, y, w5, h, async () => {
        if (!canSupply) {
          this.showToast('本局仙鹤补给已领，可前往万宝仙阁备置神雷符');
          return;
        }
        if (this.adManager.isEnabled()) {
          await this.adManager.reward('BOSS_SPIRIT_PACK', () => {
            this.pvp.grantSpiritSupplyWelfare(true);
          });
        } else if (this.save.consumeSupplyWelfare(false)) {
          this.pvp.grantSpiritSupplyWelfare(false);
        }
      });
    }
  }

  private renderPvpPlayerBoard(ctx: CanvasRenderingContext2D, regBtn: RegisterBtnFn): void {
    const r = this.pvpBoardRect;
    drawRoundedRect(ctx, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 12);
    ctx.fillStyle = 'rgba(235, 226, 211, 0.94)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const cw = r.w / 5;
    const ch = r.h / 5;
    const tileSz = Math.min(cw, ch) - 6;

    for (const cell of this.pvp.playerBoard.cells) {
      const cx = r.x + cell.col * cw;
      const cy = r.y + cell.row * ch;
      drawRoundedRect(ctx, cx + 2, cy + 2, cw - 4, ch - 4, 7);
      ctx.fillStyle = cell.unlocked ? PALETTE.boardSlotBg : PALETTE.boardSlotLocked;
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!cell.unlocked) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 9.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkSubtle;
        ctx.fillText('40灵开', cx + cw / 2, cy + ch / 2);
        regBtn(`pvp_unlock_${cell.row}_${cell.col}`, cx, cy, cw, ch, () => {
          if (this.pvp.spiritStones >= 40) {
            this.pvp.spiritStones -= 40;
            cell.unlocked = true;
            this.sound.playMerge(false);
          } else {
            this.showToast('灵石不足 40');
          }
        });
        continue;
      }

      if (cell.tile && this.pvpDraggingCell !== cell) {
        const surf = this.tileCache.getTileSurface(cell.tile.charKey, cell.tile.tier, tileSz);
        ctx.drawImage(surf, cx + (cw - tileSz) / 2, cy + (ch - tileSz) / 2, tileSz, tileSz);

        const cfg = ALL_CHARS_MAP[cell.tile.charKey];
        const brushEligible =
          this.pvp.selectingBrushTarget &&
          Boolean(cfg && cfg.kind !== 'wildcard' && cfg.kind !== 'fusion');
        if (brushEligible || this.pvp.inspectedCell === cell) {
          drawRoundedRect(
            ctx,
            cx + (cw - tileSz) / 2 - 1.5,
            cy + (ch - tileSz) / 2 - 1.5,
            tileSz + 3,
            tileSz + 3,
            8
          );
          ctx.strokeStyle = brushEligible ? PALETTE.cinnabar : PALETTE.goldBright;
          ctx.lineWidth = brushEligible ? 2.2 : 1.8;
          ctx.stroke();
        }
      }
    }
  }

  private renderPvpBottomControls(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    bottomH: number,
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn
  ): void {
    const by = h - bottomH + 8;

    // 左：朱砂灵笔
    const bx = 14;
    const bw = 70;
    const bh = 68;
    drawRoundedRect(ctx, bx, by, bw, bh, 12);
    ctx.fillStyle = this.pvp.selectingBrushTarget ? '#FFF5F2' : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = this.pvp.selectingBrushTarget ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.stroke();
    const bImg = this.assets.get('spirit_brush');
    if (bImg) ctx.drawImage(bImg, bx + 15, by + 4, 40, 40);
    ctx.textAlign = 'center';
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`灵笔×${this.pvp.brushCount}`, bx + bw / 2, by + 55);
    regBtn('pvp_brush_btn', bx, by, bw, bh, () => {
      if (this.pvp.brushCount <= 0) {
        this.showToast('灵笔已尽，可在万宝仙阁兑换');
        return;
      }
      this.pvp.selectingBrushTarget = !this.pvp.selectingBrushTarget;
      this.showToast(this.pvp.selectingBrushTarget ? '请点击棋盘中要改写的玉字' : '已收起灵笔');
    });

    // 中：召请门人（抽字派兵）
    const sx = 94;
    const sw = w - 94 - 88;
    const cost = this.pvp.getCurrentDrawCost();
    drawPlaque(
      ctx,
      'primary',
      sx,
      by + 2,
      sw,
      64,
      '聚灵唤兵',
      `消耗 ${cost} / 灵石 ${Math.floor(this.pvp.spiritStones)}`
    );
    regBtn('pvp_summon', sx, by + 2, sw, 64, () => {
      if (!this.pvp.summonPlayerTile()) {
        this.sound.playClick();
        this.showToast(this.pvp.spiritStones < cost ? `灵石不足 ${cost}` : '棋盘已满，请先合成！');
      }
    });

    // 右：炼丹熔炉
    const mx = w - 80;
    this.pvpMeltRect = { x: mx, y: by, w: 66, h: 68 };
    drawRoundedRect(ctx, mx, by, 66, 68, 12);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    const mImg = this.assets.get('furnace_melt');
    if (mImg) ctx.drawImage(mImg, mx + 13, by + 4, 40, 40);
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(`熔炉 ${this.pvp.meltProgress}/5`, mx + 33, by + 55);
  }

  // ==================== 四、太荒迷阵 · 1500关九曲盘山道真塔防界面 ====================
  renderTaihuangScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    animTime: number,
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn
  ): void {
    const topSafeOffset = Math.max(
      this.safeArea.top,
      this.safeArea.capsuleBottom > 0 ? this.safeArea.capsuleBottom : 0
    );
    const barContentH = 46;
    const topH = topSafeOffset + barContentH;
    const warnBarH = 26;
    const inspectH = 62;
    const bottomH = 88 + this.safeArea.bottom;

    const warnY = topH + 2;
    const arenaY = warnY + warnBarH + 3;
    const inspectY = h - bottomH - inspectH - 4;
    const arenaH = Math.max(240, inspectY - arenaY - 4);
    this.thArenaRect = { x: 10, y: arenaY, w: w - 20, h: arenaH };

    ctx.save();

    // 1. 顶部栏（完整避开微信胶囊与全面屏刘海，左上改为【暂歇】防误触退局）
    ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
    ctx.fillRect(0, 0, w, topH);
    this.drawMiniTopBtn(ctx, 8, topSafeOffset + 7, 54, barContentH - 14, '暂歇/选关', () => {
      this.sound.playClick();
      this.taihuang.paused = !this.taihuang.paused;
    }, 'th_pause_menu', regBtn);

    const thHeaderCenterX = (62 + (w - 96)) / 2;
    const thHeaderMaxW = Math.max(120, w - 172);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13.5px ${SERIF_FONT}`;
    ctx.fillStyle = this.taihuang.isBossStage ? PALETTE.cinnabar : PALETTE.inkChar;
    ctx.fillText(this.taihuang.waveTitle, thHeaderCenterX, topSafeOffset + barContentH * 0.35, thHeaderMaxW);

    const activeDiff = this.save.getActiveDifficultyConfig();
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = activeDiff.tagColor;
    ctx.fillText(
      `【${activeDiff.name} ×${activeDiff.cultivationMult}】${this.taihuang.waveElementHint}`,
      thHeaderCenterX,
      topSafeOffset + barContentH * 0.74,
      thHeaderMaxW
    );

    this.drawMiniTopBtn(ctx, w - 96, topSafeOffset + 7, 42, barContentH - 14, '图鉴', () => {
      this.sound.playClick();
      this.onOpenCodexModal();
    }, 'th_codex', regBtn);

    this.drawMiniTopBtn(
      ctx,
      w - 50,
      topSafeOffset + 7,
      42,
      barContentH - 14,
      `${this.taihuang.speedScale}x`,
      () => {
        this.taihuang.speedScale = this.taihuang.speedScale === 1 ? 2 : 1;
        this.sound.playClick();
      },
      'th_spd',
      regBtn,
      this.taihuang.speedScale === 2
    );

    // 2. 妖潮预警与快捷战术条（合凡 / 神雷符 / 仙鹤赐灵福利）
    drawRoundedRect(ctx, 10, warnY, w - 20, warnBarH, 7);
    ctx.fillStyle = this.taihuang.bossWarningText ? '#FFF5F2' : 'rgba(235, 226, 211, 0.9)';
    ctx.fill();
    ctx.strokeStyle = this.taihuang.bossWarningText ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = `bold 9px ${SERIF_FONT}`;
    ctx.fillStyle = this.taihuang.bossWarningText ? PALETTE.cinnabar : PALETTE.inkMuted;
    ctx.fillText(
      this.taihuang.bossWarningText || `${this.taihuang.currentBiome.name} · ${this.taihuang.currentTopology.bannerTip}`,
      14,
      warnY + warnBarH / 2,
      w - 256
    );

    // 右侧快捷：[🪨剑闸] + [🔥淬阵Lv.X] + [合凡] + [神石/雷符/🎁赐灵]
    const trapReady = this.taihuang.trapCooldown <= 0;
    this.drawMiniTopBtn(
      ctx,
      w - 238,
      warnY + 2,
      54,
      warnBarH - 4,
      trapReady ? '🪨剑闸' : `🪨${Math.ceil(this.taihuang.trapCooldown)}s`,
      () => {
        if (!this.taihuang.castRockfallTrap()) {
          this.sound.playClick();
          this.showToast(
            this.taihuang.trapCooldown > 0
              ? `断龙落石闸装填中，余 ${Math.ceil(this.taihuang.trapCooldown)} 秒`
              : '请待妖兽踏入咽喉弯道再落闸轰杀！'
          );
        }
      },
      'th_rock_trap_btn',
      regBtn,
      trapReady && this.taihuang.monsters.length > 0
    );

    const tpCost = this.taihuang.getTemperCost();
    const canTp = this.taihuang.spiritStones >= tpCost;
    this.drawMiniTopBtn(
      ctx,
      w - 180,
      warnY + 2,
      68,
      warnBarH - 4,
      `🔥淬${this.taihuang.temperLevel}(${formatCompactNum(tpCost)})`,
      () => {
        if (!this.taihuang.temperArrayWithSpirit()) {
          this.sound.playClick();
          this.showToast(`灵石淬阵需 ${formatCompactNum(tpCost)} 灵石：全阵永久伤+18%并修复山门盾！`);
        }
      },
      'th_temper',
      regBtn,
      canTp
    );

    this.drawMiniTopBtn(ctx, w - 108, warnY + 2, 40, warnBarH - 4, '合凡', () => {
      const n = this.taihuang.autoMergeTier1();
      this.showToast(n > 0 ? `已合并 ${n} 对凡品修士` : '暂无可安全合并的凡品');
    }, 'th_auto_merge', regBtn);

    const stoneCnt = this.save.getAscendStoneCount();
    const talCnt = this.save.getThunderTalismanCount();
    if (stoneCnt > 0) {
      this.drawMiniTopBtn(ctx, w - 64, warnY + 2, 52, warnBarH - 4, `神石×${stoneCnt}`, () => {
        if (!this.taihuang.useAscendStone()) {
          this.showToast('暂无可升阶阵台');
        }
      }, 'th_ascend_stone', regBtn, true);
    } else if (talCnt > 0) {
      this.drawMiniTopBtn(ctx, w - 64, warnY + 2, 52, warnBarH - 4, `⚡雷×${talCnt}`, () => {
        this.taihuang.castThunderTalisman();
      }, 'th_thunder', regBtn, true);
    } else {
      const canSup =
        !this.taihuang.supplyUsedInRun &&
        (this.adManager.isEnabled() || this.save.getRemainingSupplyWelfare() > 0);
      this.drawMiniTopBtn(
        ctx,
        w - 64,
        warnY + 2,
        52,
        warnBarH - 4,
        canSup ? '🎁赐灵' : '已赐灵',
        async () => {
          if (!canSup) {
            this.showToast('本局仙鹤赐灵已用，可在万宝仙阁兑换神雷符');
            return;
          }
          if (this.adManager.isEnabled()) {
            await this.adManager.reward('BOSS_SPIRIT_PACK', () => {
              this.taihuang.grantSpiritSupplyWelfare(true);
            });
          } else if (this.save.consumeSupplyWelfare(false)) {
            this.taihuang.grantSpiritSupplyWelfare(false);
          }
        },
        'th_supply_welfare',
        regBtn,
        canSup
      );
    }

    // 3. 九曲盘山古道核心战场（起点魔渊 -> 三折盘山古道 -> 18座3D修士阵台 -> 终点护宗山门）
    this.renderTaihuangWindingMap(ctx, animTime, regBtn);

    // 4. 四大本命仙法玉符条 + 选中阵台属性速览
    const spellBarH = 26;
    this.renderMiniSpellBar(
      ctx,
      10,
      inspectY,
      w - 20,
      spellBarH,
      (id) => this.taihuang.getSpellRuntimeState(id),
      (id) => this.taihuang.castImmortalSpell(id),
      'th',
      regBtn
    );
    this.renderTaihuangInspectorBar(ctx, 10, inspectY + spellBarH + 2, w - 20, inspectH - spellBarH - 2);

    // 5. 底部操作栏（灵笔 + 召请修士 + 炼丹熔炉）
    this.renderTaihuangBottomBar(ctx, w, h, bottomH, regBtn, drawPlaque);

    this.thEffects.render(ctx, w, h);

    if (this.taihuang.paused && !this.taihuang.ended && !this.taihuang.pendingRevivePrompt) {
      this.renderSubModePauseModal(ctx, w, h, 'taihuang', regBtn, drawPlaque);
    }

    // 拖拽中 3D 玉牌浮层
    if (this.thDraggingPad?.tile) {
      const surf = this.tileCache.getTileSurface(
        this.thDraggingPad.tile.charKey,
        this.thDraggingPad.tile.tier,
        54
      );
      ctx.globalAlpha = 0.9;
      ctx.drawImage(surf, this.thDragX - 27, this.thDragY - 27, 54, 54);
      ctx.globalAlpha = 1;
    }

    if (this.taihuang.brushChoices) {
      this.renderBrushChoicePopup(
        ctx,
        w,
        h,
        '朱砂灵笔 · 阵台改命',
        this.taihuang.brushChoices,
        this.taihuang.brushTargetPad?.tile?.tier ?? 1,
        (k) => this.taihuang.applyBrushChoice(k),
        () => {
          this.taihuang.brushChoices = null;
          this.taihuang.brushTargetPad = null;
        },
        regBtn
      );
    } else if (this.taihuang.pendingRevivePrompt) {
      this.renderSharedReviveModal(
        ctx,
        w,
        h,
        `太荒九曲阵第 ${this.taihuang.stage} 关`,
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
        this.taihuang.victory ? '荡平魔渊 · 凯旋归宗' : '山门告破 · 结算修为',
        `第 ${this.taihuang.stage} 关`,
        this.taihuang.earnedCultivation,
        this.taihuang.welfareBonusClaimed,
        this.taihuang.summaryText,
        `从第 ${this.save.data.taihuangStage} 关继续镇魔`,
        regBtn,
        drawPlaque,
        (extra) => {
          this.taihuang.earnedCultivation += extra;
          this.taihuang.welfareBonusClaimed = true;
        },
        () => {
          this.sound.playUltimateChord();
          this.taihuang.startRun();
        }
      );
    }

    ctx.restore();
  }

  private renderTaihuangWindingMap(
    ctx: CanvasRenderingContext2D,
    animTime: number,
    regBtn: RegisterBtnFn
  ): void {
    const ar = this.thArenaRect;
    const topo = this.taihuang.currentTopology;
    const biome = this.taihuang.currentBiome;

    ctx.save();
    drawRoundedRect(ctx, ar.x, ar.y, ar.w, ar.h, 12);
    ctx.fillStyle = biome.groundTint;
    ctx.fill();
    ctx.clip();

    // 0. 秘境天光水墨染色与天气微粒
    ctx.fillStyle = biome.skyTint;
    ctx.fillRect(ar.x, ar.y, ar.w, ar.h);
    ctx.fillStyle = biome.particleColor;
    for (let i = 0; i < 10; i++) {
      const seed = i * 89.3;
      const px = ar.x + (((seed + animTime * 24) % ar.w) + ar.w) % ar.w;
      const py = ar.y + (((seed * 1.7 + animTime * (biome.particleKind === 'ember' ? -28 : 22)) % ar.h) + ar.h) % ar.h;
      ctx.beginPath();
      ctx.arc(px, py, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 1. 绘制多路线立体青石悬崖栈道（底层岩壁阴影 + 青石路缘 + 古道沙砾 + 行军流光虚线）
    const previewActive = this.taihuang.wavePreviewTimer > 0;
    const previewColor = ELEMENT_META[this.taihuang.wavePreviewElement]?.color ?? '#C83E37';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const pathPts of topo.paths) {
      // 悬崖岩壁厚度立面阴影
      ctx.strokeStyle = 'rgba(78, 64, 50, 0.34)';
      ctx.lineWidth = 30;
      ctx.beginPath();
      pathPts.forEach(([nx, ny], idx) => {
        const px = ar.x + nx * ar.w;
        const py = ar.y + ny * ar.h + 4.5;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // 外层青石崖边
      ctx.strokeStyle = biome.roadOuterColor;
      ctx.lineWidth = 27;
      ctx.beginPath();
      pathPts.forEach(([nx, ny], idx) => {
        const px = ar.x + nx * ar.w;
        const py = ar.y + ny * ar.h;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // 内层古道石板
      ctx.strokeStyle = biome.roadInnerColor;
      ctx.lineWidth = 20;
      ctx.stroke();

      // 动态行军方向虚线指引
      ctx.strokeStyle = previewActive ? previewColor : 'rgba(200, 62, 55, 0.26)';
      ctx.lineWidth = previewActive ? 4.5 : 2.6;
      ctx.setLineDash(previewActive ? [12, 8] : [8, 12]);
      ctx.lineDashOffset = -animTime * (previewActive ? 68 : 28);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 1.5 绘制咽喉弯道【断龙落石剑闸】可点击机关阵眼！
    const trapReady = this.taihuang.trapCooldown <= 0;
    topo.trapPoints.forEach(([txNorm, tyNorm], tIdx) => {
      const tx = ar.x + txNorm * ar.w;
      const ty = ar.y + tyNorm * ar.h;
      const pulse = trapReady ? 1 + Math.sin(animTime * 6) * 0.1 : 0.92;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = trapReady ? 'rgba(217, 119, 6, 0.22)' : 'rgba(107, 91, 69, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = trapReady ? '#D97706' : 'rgba(107, 91, 69, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 8.5px ${SERIF_FONT}`;
      ctx.fillStyle = trapReady ? '#92400E' : PALETTE.inkMuted;
      ctx.fillText(trapReady ? '🪨点落闸' : `${Math.ceil(this.taihuang.trapCooldown)}s`, 0, 0);
      ctx.restore();
      regBtn(`th_map_trap_${tIdx}`, tx - 20, ty - 20, 40, 40, () => {
        if (!this.taihuang.castRockfallTrap()) {
          this.sound.playClick();
          this.showToast(
            this.taihuang.trapCooldown > 0
              ? `断龙剑闸冷却中（余 ${Math.ceil(this.taihuang.trapCooldown)}s）`
              : '待妖潮经过此咽喉时点击落闸轰杀！'
          );
        }
      });
    });

    // 2. 绘制所有【魔渊裂隙出生点】漩涡 & 所有【护宗山门丹炉终点】（支持中心回字阵、双山门、右下断崖！）
    const drawnSpawns = new Set<string>();
    for (const pathPts of topo.paths) {
      const [sx0, sy0] = pathPts[0];
      const key = `${sx0.toFixed(2)}_${sy0.toFixed(2)}`;
      if (drawnSpawns.has(key)) continue;
      drawnSpawns.add(key);
      const spawnX = ar.x + sx0 * ar.w;
      const spawnY = ar.y + sy0 * ar.h;
      ctx.save();
      ctx.translate(spawnX, spawnY);
      ctx.rotate(animTime * 1.8);
      ctx.fillStyle = 'rgba(109, 40, 217, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7C3AED';
      ctx.lineWidth = 2;
      ctx.strokeRect(-10, -10, 20, 20);
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 9px ${SERIF_FONT}`;
      ctx.fillStyle = '#6D28D9';
      ctx.fillText('魔渊', spawnX, spawnY - 17);
    }

    const fImg = this.assets.get('furnace_jade');
    const gRatio = Math.max(0, this.taihuang.furnace.hp / this.taihuang.furnace.maxHp);
    topo.gates.forEach(([ex0, ey0], gIdx) => {
      const endX = ar.x + ex0 * ar.w;
      const endY = ar.y + ey0 * ar.h;
      if (gRatio < 0.35) {
        ctx.beginPath();
        ctx.arc(endX, endY, 24 + Math.sin(animTime * 10) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.72)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (fImg) {
        ctx.drawImage(fImg, endX - 20, endY - 22, 40, 40);
      }
      if (gIdx === 0 || topo.gates.length > 1) {
        const barW = topo.gates.length > 1 ? 66 : 84;
        const barX = Math.max(ar.x + 4, Math.min(ar.x + ar.w - barW - 4, endX - barW / 2));
        const barY = Math.min(ar.y + ar.h - 14, endY + 17);
        drawRoundedRect(ctx, barX, barY, barW, 11, 5);
        ctx.fillStyle = 'rgba(31,27,24,0.85)';
        ctx.fill();
        if (gRatio > 0) {
          drawRoundedRect(ctx, barX, barY, Math.max(6, barW * gRatio), 11, 5);
          ctx.fillStyle = gRatio > 0.35 ? '#2F9E77' : '#C83E37';
          ctx.fill();
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 8px sans-serif`;
        ctx.fillStyle = '#FAF6EE';
        ctx.fillText(
          topo.gates.length > 1
            ? `山门${Math.ceil(this.taihuang.furnace.hp)}`
            : `山门 ${Math.ceil(this.taihuang.furnace.hp)}/${this.taihuang.furnace.maxHp}`,
          barX + barW / 2,
          barY + 5.5
        );
      }
    });

    // 3. 绘制【阵】字十字增幅金线
    for (const p of this.taihuang.pads) {
      if (p.tile?.charKey === 'zhen') {
        const px = ar.x + p.x * ar.w;
        const py = ar.y + p.y * ar.h;
        for (const nb of this.taihuang.pads) {
          if (nb.tile && Math.abs(nb.row - p.row) + Math.abs(nb.col - p.col) === 1) {
            ctx.strokeStyle = 'rgba(217, 119, 6, 0.42)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(ar.x + nb.x * ar.w, ar.y + nb.y * ar.h);
            ctx.stroke();
          }
        }
      }
    }

    // 3.5 绘制近战阵台正面跨道拦截剑气锁链（清晰反馈高台近战正在交锋阻截道路上的妖王/妖兽！）
    const badgedPads = new Set<number>();
    for (const m of this.taihuang.monsters) {
      if (m.blockedByPadIdx === null) continue;
      const blocker = this.taihuang.pads[m.blockedByPadIdx];
      if (!blocker || !blocker.tile) continue;
      const px = ar.x + blocker.x * ar.w;
      const py = ar.y + blocker.y * ar.h;
      const mx = ar.x + m.x * ar.w;
      const my = ar.y + m.y * ar.h;

      ctx.save();
      ctx.strokeStyle = m.isBoss ? 'rgba(200, 62, 55, 0.78)' : 'rgba(217, 119, 6, 0.65)';
      ctx.lineWidth = m.isBoss ? 2.2 : 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px, py - 4);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.setLineDash([]);

      if (!badgedPads.has(blocker.index)) {
        badgedPads.add(blocker.index);
        const midX = (px + mx) * 0.5;
        const midY = (py - 4 + my) * 0.5;
        drawRoundedRect(ctx, midX - 18, midY - 7, 36, 14, 5);
        ctx.fillStyle = m.isBoss ? 'rgba(153, 27, 27, 0.88)' : 'rgba(180, 83, 9, 0.86)';
        ctx.fill();
        ctx.font = `bold 8.5px ${SERIF_FONT}`;
        ctx.fillStyle = '#FAF6EE';
        ctx.fillText(m.isBoss ? '⚔缠斗' : '⚔阻截', midX, midY);
      }
      ctx.restore();
    }

    // 4. 绘制 18 座灵脉阵台与微缩 3D 玉雕施法修士！
    for (const pad of this.taihuang.pads) {
      const px = ar.x + pad.x * ar.w;
      const py = ar.y + pad.y * ar.h;
      const selected = this.taihuang.inspectedPad === pad;

      // 阵台青玉石座（v4.2 略微收紧底座，清晰展示地脉阵眼与地形特质）
      ctx.beginPath();
      ctx.ellipse(px, py + 7, 19, 9.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = !pad.unlocked
        ? 'rgba(180, 170, 155, 0.55)'
        : pad.veinBuff
          ? 'rgba(254, 243, 199, 0.92)'
          : selected
            ? 'rgba(200, 62, 55, 0.24)'
            : pad.isChokepoint
              ? 'rgba(201, 138, 43, 0.22)'
              : 'rgba(235, 226, 211, 0.85)';
      ctx.fill();
      ctx.strokeStyle = pad.veinBuff ? '#D97706' : selected ? PALETTE.cinnabar : PALETTE.boardLine;
      ctx.lineWidth = pad.veinBuff || selected ? 1.9 : 1.1;
      ctx.stroke();

      // 拖拽时可合成目标阵台绿/金高亮环！
      if (this.thDraggingPad?.tile && pad.tile && pad !== this.thDraggingPad) {
        const prev = this.taihuang.mergeRule.previewMerge(this.thDraggingPad.tile, pad.tile);
        if (prev.canMerge) {
          ctx.beginPath();
          ctx.arc(px, py, 20, 0, Math.PI * 2);
          ctx.strokeStyle = prev.isFusion ? PALETTE.cinnabar : '#16A34A';
          ctx.lineWidth = 2.6;
          ctx.stroke();
        }
      }

      if (!pad.unlocked) {
        ctx.font = `bold 8.5px ${SERIF_FONT}`;
        ctx.fillStyle = this.taihuang.shovelCount > 0 ? '#B45309' : PALETTE.inkMuted;
        ctx.fillText(this.taihuang.shovelCount > 0 ? `⛏铲开` : '40灵开', px, py + 6);
        regBtn(`th_unlock_${pad.index}`, px - 22, py - 16, 44, 34, () => {
          if (!this.taihuang.unlockPadWithSpirit(pad)) {
            this.showToast('暂无乾坤灵铲且灵石不足 40');
          }
        });
        continue;
      }

      if (!pad.tile) {
        ctx.font = `8px ${SERIF_FONT}`;
        ctx.fillStyle = pad.veinBuff ? '#B45309' : 'rgba(107, 91, 69, 0.6)';
        ctx.fillText(
          pad.veinBuff
            ? '✦阵眼'
            : pad.isChokepoint
              ? '🛡隘口'
              : '⛰高台',
          px,
          py + 7
        );
        continue;
      }

      if (this.thDraggingPad === pad) continue;

      const t = pad.tile;
      const cfg = ALL_CHARS_MAP[t.charKey];
      const tierStyle = TIER_STYLES[Math.min(9, t.tier)] ?? TIER_STYLES[6];
      const figKey = getCharFigurineKey(t.charKey);
      const figImg = this.assets.get(figKey);

      // 品阶灵环（v4.2 缩小 12% 防止遮挡弯道妖兽与血条）
      ctx.strokeStyle = tierStyle.border;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px, py + 7, 16, 8, 0, 0, Math.PI * 2);
      ctx.stroke();

      const scale = pad.castAnimTimer > 0 ? 1.16 : 1 + t.mergeAnimTimer * 0.36;
      const sz = 31 * scale;
      if (figImg) {
        ctx.drawImage(figImg, px - sz / 2, py - sz * 0.68, sz, sz);
      }

      // 角色脚下精巧铭牌：`Lv.X 剑`
      drawRoundedRect(ctx, px - 20, py + 10, 40, 13, 5);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.86)';
      ctx.fill();
      ctx.font = `bold 8.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(`Lv.${t.tier}${cfg?.hanzi ?? ''}`, px, py + 16.5);

      if (pad.stunDebuffTimer > 0) {
        ctx.font = `bold 9px ${SERIF_FONT}`;
        ctx.fillStyle = '#C83E37';
        ctx.fillText((t.sealedTimer ?? 0) > 0 ? '剑封!' : '震晕!', px, py - 24);
      }
    }

    // 5. 绘制盘山道上的浩荡水墨妖兽立绘与五灵词缀妖王（彻底淘汰简陋纯色小圆片！）
    const sortedMonsters = [...this.taihuang.monsters].sort((a, b) => a.dist - b.dist);
    sortedMonsters.forEach((m, idx) => {
      const mx = ar.x + m.x * ar.w;
      const my = ar.y + m.y * ar.h;
      const elemMeta = ELEMENT_META[m.element];

      if (m.isBoss && m.bossSprite) {
        const bImg = this.assets.get(m.bossSprite);
        const bSz = m.bossRank === 'final100' ? 50 : m.bossRank === 'major50' ? 46 : 42;
        const bob = m.freezeTimer > 0 ? 0 : Math.sin(animTime * 8) * 1.8;
        if (bImg) {
          ctx.save();
          ctx.translate(mx, my + bob);
          if (m.dirX > 0.002) ctx.scale(-1, 1);
          if (m.hitFlash > 0) ctx.globalAlpha = 0.72;
          ctx.drawImage(bImg, -bSz / 2, -bSz * 0.6, bSz, bSz);
          ctx.restore();
        }

        // 妖王血条与五灵印
        const bw = 46;
        ctx.fillStyle = '#1F1B18';
        ctx.fillRect(mx - bw / 2, my - bSz * 0.65, bw, 4.5);
        ctx.fillStyle = '#C83E37';
        ctx.fillRect(mx - bw / 2, my - bSz * 0.65, bw * Math.max(0, m.hp / m.maxHp), 4.5);
        ctx.font = `bold 9.5px ${SERIF_FONT}`;
        ctx.fillStyle = elemMeta.color;
        ctx.fillText(`[${elemMeta.short}]${m.name}`, mx, my - bSz * 0.65 - 7);
      } else {
        const mobImg = m.mobSpriteKey ? this.assets.get(m.mobSpriteKey) : undefined;
        const bob =
          m.freezeTimer > 0
            ? 0
            : Math.sin(animTime * (m.isFlying ? 15 : 11) + idx * 1.6) * (m.isFlying ? 3.0 : 1.8);

        if (mobImg && mobImg.width) {
          const mSz = m.blockedByPadIdx !== null ? 28 : 25;
          // 脚底阴影与交锋金环
          ctx.beginPath();
          ctx.ellipse(mx, my + 8, 9, 4, 0, 0, Math.PI * 2);
          ctx.fillStyle = m.blockedByPadIdx !== null ? 'rgba(217, 119, 6, 0.35)' : 'rgba(31, 27, 24, 0.22)';
          ctx.fill();

          ctx.save();
          ctx.translate(mx, my - 2 + bob);
          if (m.dirX > 0.002) ctx.scale(-1, 1);
          if (m.hitFlash > 0) ctx.globalAlpha = 0.7;
          ctx.drawImage(mobImg, -mSz / 2, -mSz / 2, mSz, mSz);
          ctx.restore();
        } else {
          const r = m.blockedByPadIdx !== null ? 10.5 : 9.5;
          ctx.beginPath();
          ctx.arc(mx, my, r, 0, Math.PI * 2);
          ctx.fillStyle = m.freezeTimer > 0 ? '#DBEAFE' : elemMeta.bg;
          ctx.fill();
          ctx.strokeStyle = m.blockedByPadIdx !== null ? '#D97706' : elemMeta.color;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.font = `bold 10px ${SERIF_FONT}`;
          ctx.fillStyle = PALETTE.inkChar;
          ctx.fillText(m.hanzi, mx, my + 0.5);
        }

        // 小怪血条
        ctx.fillStyle = 'rgba(31,27,24,0.78)';
        ctx.fillRect(mx - 11, my - 16, 22, 2.6);
        ctx.fillStyle = m.isFlying ? '#8B5CF6' : '#E11D48';
        ctx.fillRect(mx - 11, my - 16, 22 * Math.max(0, m.hp / m.maxHp), 2.6);
      }
    });

    // 换界移阵 3 秒水墨卷轴横幅提示
    if (this.taihuang.stageShiftBannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.94, this.taihuang.stageShiftBannerTimer * 0.75);
      const sw = Math.min(ar.w - 16, 336);
      const sx = ar.x + (ar.w - sw) / 2;
      const sy = ar.y + 34;
      drawRoundedRect(ctx, sx, sy, sw, 32, 8);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.88)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.goldBright;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 10.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(this.taihuang.stageShiftBannerText, sx + sw / 2, sy + 16, sw - 14);
      ctx.restore();
    }

    // 6. 绘制近战顺劈半月刀弧、震地金波与远程五灵飞剑火球特效！
    for (const fx of this.taihuang.spellFx) {
      const p = 1 - fx.life / fx.maxLife;
      const sx = ar.x + fx.x * ar.w;
      const sy = ar.y + fx.y * ar.h;
      const tx = ar.x + fx.tx * ar.w;
      const ty = ar.y + fx.ty * ar.h;

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p * 0.85);
      if (fx.kind === 'melee_cleave') {
        const ang = Math.atan2(ty - sy, tx - sx);
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 4.5 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(sx, sy, 22 + p * 26, ang - 0.95, ang + 0.95);
        ctx.stroke();
      } else if (fx.kind === 'shockwave') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 3.5 * (1 - p);
        ctx.beginPath();
        ctx.arc(sx, sy, fx.radius * ar.w * (0.3 + 0.7 * p), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'fire_orb') {
        const cx = sx + (tx - sx) * Math.min(1, p * 1.8);
        const cy = sy + (ty - sy) * Math.min(1, p * 1.8);
        ctx.fillStyle = 'rgba(200, 62, 55, 0.32)';
        ctx.beginPath();
        ctx.arc(tx, ty, fx.radius * ar.w * p, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C83E37';
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const cx = sx + (tx - sx) * p;
        const cy = sy + (ty - sy) * p;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(sx + (tx - sx) * Math.max(0, p - 0.35), sy + (ty - sy) * Math.max(0, p - 0.35));
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
    drawRoundedRect(ctx, ar.x, ar.y, ar.w, ar.h, 12);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  private renderTaihuangInspectorBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(250, 246, 238, 0.95)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();

    const pad = this.taihuang.inspectedPad;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    if (pad?.tile) {
      const cfg = ALL_CHARS_MAP[pad.tile.charKey];
      if (cfg) {
        const atk = getCharPanelAtk(pad.tile.charKey, pad.tile.tier);
        const isMelee = isTaihuangMeleeChar(pad.tile.charKey);
        const blkCap = this.taihuang.getPadBlockCapacity(pad);
        ctx.font = `bold 10.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText(
          `Lv.${pad.tile.tier}【${cfg.hanzi}】${cfg.roleLabel} · 面板攻 ${atk} · ${isMelee ? `近战阻挡 ${blkCap} 妖+顺劈` : '高台跨道远程施法'}`,
          x + 10,
          y + 11,
          w - 20
        );
        ctx.font = `9.5px ${SERIF_FONT}`;
        ctx.fillStyle = ELEMENT_META[cfg.element].color;
        const idiomStr =
          this.taihuang.activeIdioms.length > 0
            ? ` | 神通：${this.taihuang.activeIdioms.map((i) => i.name).join('·')}`
            : '';
        ctx.fillText(`${cfg.desc}${idiomStr}`, x + 10, y + 24.5, w - 20);
        return;
      }
    }

    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(
      '点击任意阵台查看3D修士属性；同阶同字二合升阶，Lv.2+异字可跨系融合（如剑+雷=诛）！',
      x + 10,
      y + h / 2,
      w - 20
    );
  }

  private renderTaihuangBottomBar(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    bottomH: number,
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn
  ): void {
    const by = h - bottomH + 8;

    const bx = 14;
    const bw = 70;
    const bh = 68;
    drawRoundedRect(ctx, bx, by, bw, bh, 12);
    ctx.fillStyle = this.taihuang.selectingBrushTarget ? '#FFF5F2' : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = this.taihuang.selectingBrushTarget ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.stroke();
    const bImg = this.assets.get('spirit_brush');
    if (bImg) ctx.drawImage(bImg, bx + 15, by + 4, 40, 40);
    ctx.textAlign = 'center';
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`灵笔×${this.taihuang.brushCount}`, bx + bw / 2, by + 55);
    regBtn('th_brush_btn', bx, by, bw, bh, () => {
      if (this.taihuang.brushCount <= 0) {
        this.showToast('灵笔不足，击败妖王或前往万宝仙阁可得');
        return;
      }
      this.taihuang.selectingBrushTarget = !this.taihuang.selectingBrushTarget;
      this.showToast(this.taihuang.selectingBrushTarget ? '请点击阵台上要改命的修士' : '已收起灵笔');
    });

    const sx = 94;
    const sw = w - 94 - 88;
    const cost = this.taihuang.getDrawCost();
    drawPlaque(
      ctx,
      'primary',
      sx,
      by + 2,
      sw,
      64,
      '召请修士',
      `消耗 ${cost} / 灵石 ${Math.floor(this.taihuang.spiritStones)}`
    );
    regBtn('th_summon', sx, by + 2, sw, 64, () => {
      if (!this.taihuang.summonDisciple()) {
        this.sound.playClick();
        this.showToast(this.taihuang.spiritStones < cost ? `灵石不足 ${cost}` : '阵台已满，请拖拽合成升阶！');
      }
    });

    const mx = w - 80;
    this.thMeltRect = { x: mx, y: by, w: 66, h: 68 };
    drawRoundedRect(ctx, mx, by, 66, 68, 12);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    const mImg = this.assets.get('furnace_melt');
    if (mImg) ctx.drawImage(mImg, mx + 13, by + 4, 40, 40);
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(`熔炉 ${this.taihuang.meltProgress}/5`, mx + 33, by + 55);
  }

  // ==================== 五、公共弹窗（灵笔改字 / 助阵复活 / 带流量主双倍修为福利的结算弹窗） ====================
  private renderBrushChoicePopup(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    title: string,
    keys: string[],
    tier: number,
    onPick: (k: string) => void,
    onCancel: () => void,
    regBtn: RegisterBtnFn
  ): void {
    ctx.fillStyle = 'rgba(24,20,17,0.62)';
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
    ctx.textBaseline = 'middle';
    ctx.font = `24px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(title, w / 2, my + 34);

    const cardW = (mw - 52) / 3;
    keys.forEach((k, idx) => {
      const cx = mx + 16 + idx * (cardW + 10);
      const cy = my + 66;
      drawRoundedRect(ctx, cx, cy, cardW, 112, 10);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();
      const surf = this.tileCache.getTileSurface(k, tier, 60);
      ctx.drawImage(surf, cx + (cardW - 60) / 2, cy + 12, 60, 60);
      const cfg = ALL_CHARS_MAP[k];
      ctx.font = `bold 10.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(cfg?.roleLabel ?? '', cx + cardW / 2, cy + 90, cardW - 8);
      regBtn(`ext_bp_${k}`, cx, cy, cardW, 112, () => onPick(k));
    });

    drawRoundedRect(ctx, w / 2 - 50, my + mh - 42, 100, 30, 15);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('取消', w / 2, my + mh - 27);
    regBtn('ext_bp_cancel', w / 2 - 50, my + mh - 42, 100, 30, onCancel);
  }

  private renderSharedReviveModal(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sceneTitle: string,
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn,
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
    ctx.textBaseline = 'middle';
    ctx.font = `26px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText('山门告急 · 助阵续命', w / 2, my + 40);

    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`${sceneTitle}千钧一发，激活护道大阵即可清场翻盘！`, w / 2, my + 84, mw - 28);

    const useAd = this.adManager.isEnabled();
    const b1Y = my + 122;
    drawPlaque(
      ctx,
      'primary',
      mx + 22,
      b1Y,
      mw - 44,
      56,
      useAd ? '🎬 观仙影 · 逆天续命' : '宗门护道 · 免费续命',
      '每局限 1 次 · 立即震退敌潮并赐高阶战字'
    );
    regBtn('shared_revive_ok', mx + 22, b1Y, mw - 44, 56, async () => {
      this.sound.playClick();
      if (useAd) {
        await this.adManager.reward('REVIVE_FURNACE', onConfirm);
      } else {
        // 零诱导合规：无广告模式直接免费触发每局限1次护道续命，不强制分享
        onConfirm();
      }
    });

    const b2Y = b1Y + 68;
    const halfBtnW = (mw - 54) / 2;
    drawRoundedRect(ctx, mx + 22, b2Y, halfBtnW, 34, 17);
    ctx.fillStyle = '#FEF9E7';
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.stroke();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = '#9A6B16';
    ctx.fillText('分享给好友', mx + 22 + halfBtnW / 2, b2Y + 17);
    regBtn('shared_revive_share_opt', mx + 22, b2Y, halfBtnW, 34, async () => {
      this.sound.playClick();
      await this.platform.shareContent({
        title: `我在《汉字修仙》${sceneTitle}激战正酣，一起来切磋阵法！`
      });
    });

    const declineX = mx + 22 + halfBtnW + 10;
    drawRoundedRect(ctx, declineX, b2Y, halfBtnW, 34, 17);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('直接结算修为', declineX + halfBtnW / 2, b2Y + 17);
    regBtn('shared_revive_no', declineX, b2Y, halfBtnW, 34, onDecline);
  }

  private renderModeEndModal(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    header: string,
    recordTitle: string,
    cultivation: number,
    welfareClaimed: boolean,
    desc: string,
    retryLabel: string,
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn,
    onWelfareGranted: (extra: number) => void,
    onRetry: () => void
  ): void {
    ctx.fillStyle = 'rgba(24,20,17,0.62)';
    ctx.fillRect(0, 0, w, h);
    const mw = w - 34;
    const mh = 392;
    const mx = 17;
    const my = (h - mh) / 2;

    drawRoundedRect(ctx, mx, my, mw, mh, 14);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `26px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(header, w / 2, my + 36);

    ctx.font = `40px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(recordTitle, w / 2, my + 86);

    ctx.font = `bold 15px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`本局入账修为：+${cultivation}`, w / 2, my + 126);

    ctx.font = `12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(desc, w / 2, my + 154, mw - 32);

    // 【核心流量主变现预留位 DOUBLE_CULTIVATION】：不挡正常操作，玩家自愿点击额外拿修为福利！
    const useAd = this.adManager.isEnabled();
    const freeLeft = this.save.getRemainingSettleWelfare();
    const canWelfare = !welfareClaimed && (useAd || freeLeft > 0);
    const wfY = my + 178;
    drawRoundedRect(ctx, mx + 24, wfY, mw - 48, 42, 10);
    ctx.fillStyle = canWelfare ? '#FEF9E7' : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.strokeStyle = canWelfare ? PALETTE.gold : PALETTE.boardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.font = `bold 12.5px ${SERIF_FONT}`;
    ctx.fillStyle = canWelfare ? '#9A6B16' : PALETTE.inkMuted;
    const wfText = welfareClaimed
      ? '✓ 本局鸿蒙赐福修为已加领'
      : useAd
        ? `🎬 观仙影赐福 · 额外再领 +${cultivation} 双倍修为！`
        : freeLeft > 0
          ? `🎁 宗门赐福 · 免费加领 +50% 修为 (今日余 ${freeLeft}/3 次)`
          : '今日免费赐福已满（明日重置）';
    ctx.fillText(wfText, w / 2, wfY + 21, mw - 60);
    regBtn('mode_end_welfare', mx + 24, wfY, mw - 48, 42, async () => {
      if (!canWelfare) return;
      if (useAd) {
        await this.adManager.reward('DOUBLE_CULTIVATION', () => {
          const extra = this.save.consumeSettleWelfareBonus(cultivation, true);
          if (extra > 0) {
            onWelfareGranted(extra);
            this.sound.playUltimateChord();
            this.showToast(`仙影赐福！额外入账 +${extra} 修为！`);
          }
        });
      } else {
        const extra = this.save.consumeSettleWelfareBonus(cultivation, false);
        if (extra > 0) {
          onWelfareGranted(extra);
          this.sound.playUltimateChord();
          this.showToast(`宗门赐福！额外获赠 +${extra} 修为！`);
        }
      }
    });

    const b1Y = wfY + 52;
    drawPlaque(ctx, 'primary', mx + 24, b1Y, mw - 48, 50, retryLabel, '修为已入库 · 可随时升道基');
    regBtn('mode_end_retry', mx + 24, b1Y, mw - 48, 50, onRetry);

    const b2Y = b1Y + 58;
    drawPlaque(ctx, 'secondary', mx + 24, b2Y, mw - 48, 44, '归返山门', '前往万宝仙阁或升四卷道基');
    regBtn('mode_end_home', mx + 24, b2Y, mw - 48, 44, () => {
      this.sound.playClick();
      this.onNavigateHome();
    });
  }

  private drawTopSubHeader(
    ctx: CanvasRenderingContext2D,
    w: number,
    title: string,
    sub: string,
    regBtn: RegisterBtnFn
  ): void {
    const backY = Math.max(20, Math.min(34, this.safeArea.top + 4));
    ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
    ctx.fillRect(0, 0, w, 94);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.beginPath();
    ctx.moveTo(0, 94);
    ctx.lineTo(w, 94);
    ctx.stroke();

    this.drawMiniTopBtn(ctx, 14, backY, 62, 32, '◀ 归宗', () => {
      this.sound.playClick();
      this.onNavigateHome();
    }, 'sub_back_home', regBtn);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `24px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(title, w / 2 + 22, backY + 16, w - 104);

    ctx.font = `bold 11.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(sub, w / 2, Math.max(74, backY + 46), w - 28);
  }

  private drawMiniTopBtn(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    onClick: () => void,
    id: string,
    regBtn: RegisterBtnFn,
    highlight = false
  ): void {
    drawRoundedRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = highlight ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = highlight ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = highlight ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(label, x + w / 2, y + h / 2, w - 6);
    regBtn(id, x, y, w, h, onClick);
  }

  /** v4.2 副模式通用四大本命仙法玉符快捷条 */
  private renderMiniSpellBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    getState: (id: any) => { unlocked: boolean; evo: any; cdLeft: number; maxCd: number; ready: boolean },
    onCast: (id: any) => boolean,
    prefix: string,
    regBtn: RegisterBtnFn
  ): void {
    const gap = 5;
    const btnW = (w - gap * 3) / 4;
    IMMORTAL_SPELLS.forEach((sp, idx) => {
      const st = getState(sp.id);
      const bx = x + idx * (btnW + gap);
      drawRoundedRect(ctx, bx, y, btnW, h, 7);
      if (!st.unlocked) {
        const reqBadge = getRealmStage(sp.unlockRealmIndex).badge;
        ctx.fillStyle = 'rgba(207, 193, 168, 0.72)';
        ctx.fill();
        ctx.strokeStyle = PALETTE.boardLine;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 9px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkSubtle;
        ctx.fillText(`🔒${reqBadge}`, bx + btnW / 2, y + h / 2);
        regBtn(`${prefix}_spell_lock_${sp.id}`, bx, y, btnW, h, () => {
          this.showToast(`突破至【${reqBadge}】境并在主页【仙途境界-本命仙法】研习解锁！`);
        });
        return;
      }
      ctx.fillStyle = st.ready ? st.evo.color : 'rgba(65, 58, 52, 0.8)';
      ctx.fill();
      ctx.strokeStyle = st.ready ? st.evo.accentColor : PALETTE.boardLine;
      ctx.lineWidth = st.ready ? 1.5 : 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 10px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(
        st.cdLeft > 0 ? `${st.evo.shortBadge} ${Math.ceil(st.cdLeft)}s` : `✦${st.evo.shortBadge}`,
        bx + btnW / 2,
        y + h / 2,
        btnW - 4
      );
      regBtn(`${prefix}_spell_${sp.id}`, bx, y, btnW, h, () => {
        if (!onCast(sp.id) && st.cdLeft > 0) {
          this.showToast(`【${st.evo.name}】调息中，余 ${Math.ceil(st.cdLeft)} 秒`);
        }
      });
    });
  }

  /** v4.2 副模式（PvP / 太荒）统一暂停弹窗（含静音切换、太荒手动降关刷修为、确认归宗防误触） */
  private renderSubModePauseModal(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    mode: 'pvp' | 'taihuang',
    regBtn: RegisterBtnFn,
    drawPlaque: DrawPlaqueFn
  ): void {
    ctx.fillStyle = 'rgba(24,20,17,0.62)';
    ctx.fillRect(0, 0, w, h);
    const mw = w - 54;
    const mh = mode === 'taihuang' ? 360 : 300;
    const mx = 27;
    const my = (h - mh) / 2;
    drawRoundedRect(ctx, mx, my, mw, mh, 14);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `24px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(mode === 'pvp' ? '论道暂歇' : '太荒暂歇 · 选关', w / 2, my + 34);

    let curY = my + 66;
    drawPlaque(ctx, 'primary', mx + 20, curY, mw - 40, 46, '继续征战', '返回当前战局');
    regBtn(`sub_pause_resume_${mode}`, mx + 20, curY, mw - 40, 46, () => {
      this.sound.playClick();
      if (mode === 'pvp') this.pvp.paused = false;
      else this.taihuang.paused = false;
    });
    curY += 56;

    drawPlaque(
      ctx,
      'secondary',
      mx + 20,
      curY,
      mw - 40,
      44,
      this.save.data.muted ? '仙乐音效：已静音' : '仙乐音效：已开启',
      '随时切换古筝国风音效'
    );
    regBtn(`sub_pause_mute_${mode}`, mx + 20, curY, mw - 40, 44, () => {
      this.save.data.muted = !this.save.data.muted;
      this.sound.setMuted(this.save.data.muted);
      this.save.persist();
      if (!this.save.data.muted) this.sound.playClick();
    });
    curY += 54;

    if (mode === 'taihuang') {
      const maxSt = this.save.data.taihuangStage;
      const selSt = this.save.getTaihuangStartStage();
      ctx.font = `bold 11.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(`手动选关刷修为（当前选中第 ${selSt} / 最高 ${maxSt} 关）`, w / 2, curY + 8);
      curY += 22;
      const bw = (mw - 52) / 3;
      this.drawMiniTopBtn(ctx, mx + 20, curY, bw, 32, '-10关', () => {
        this.sound.playClick();
        const next = Math.max(1, selSt - 10);
        this.save.setTaihuangSelectedStage(next);
        this.taihuang.paused = false;
        this.taihuang.startRun(next);
        this.showToast(`已切换至太荒第 ${next} 关出战！`);
      }, 'th_stage_minus', regBtn);
      this.drawMiniTopBtn(ctx, mx + 26 + bw, curY, bw, 32, '+10关', () => {
        this.sound.playClick();
        const next = Math.min(maxSt, selSt + 10);
        this.save.setTaihuangSelectedStage(next);
        this.taihuang.paused = false;
        this.taihuang.startRun(next);
        this.showToast(`已切换至太荒第 ${next} 关出战！`);
      }, 'th_stage_plus', regBtn);
      this.drawMiniTopBtn(ctx, mx + 32 + bw * 2, curY, bw, 32, '冲最高关', () => {
        this.sound.playClick();
        this.save.setTaihuangSelectedStage(0);
        this.taihuang.paused = false;
        this.taihuang.startRun(maxSt);
        this.showToast(`已切回最高第 ${maxSt} 关冲刺！`);
      }, 'th_stage_max', regBtn, true);
      curY += 44;
    }

    drawPlaque(
      ctx,
      'secondary',
      mx + 20,
      curY,
      mw - 40,
      46,
      mode === 'pvp' ? '确认退出归宗' : '确认结算并归宗',
      mode === 'pvp' ? '放弃本场论道返回山门' : '结算已通关修为并返回山门'
    );
    regBtn(`sub_pause_exit_${mode}`, mx + 20, curY, mw - 40, 46, () => {
      this.sound.playClick();
      if (mode === 'pvp') {
        this.pvp.paused = false;
        this.onNavigateHome();
      } else {
        this.taihuang.paused = false;
        this.taihuang.settleAndExitNow();
      }
    });
  }
}
