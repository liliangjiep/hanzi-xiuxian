import { SoundEngine } from '../audio/SoundEngine';
import { BALANCE_CONSTANTS, FEATURE_FLAGS } from '../config/featureFlags';
import { BattleSession } from '../core/BattleSession';
import { SeededRng } from '../core/rng';
import { SaveSystem } from '../core/SaveSystem';
import { Telemetry } from '../core/Telemetry';
import { AppScreen, BoardCell, EnemyUnit } from '../core/types';
import {
  ALL_CHARS_MAP,
  BASIC_CHARS,
  FUSION_CHARS,
  FUSION_RECIPES,
  getCharPanelAtk
} from '../data/chars';
import { ELEMENT_META, getWeaknessHint } from '../data/elements';
import { IDIOMS } from '../data/idioms';
import { PALETTE, TIER_STYLES } from '../data/palette';
import { getRealmByBestWave, REALM_TITLES, SECT_TALENTS } from '../data/talents';
import { AdManager } from '../platform/AdManager';
import { IPlatformAdapter } from '../platform/IPlatformAdapter';
import { AssetLoader } from './AssetLoader';
import { EffectSystem } from './EffectSystem';
import { PosterRenderer } from './PosterRenderer';
import { BRUSH_FONT, drawRoundedRect, SERIF_FONT, TileCache } from './TileCache';

interface HitButton {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

type CodexTab = 'fusion' | 'idiom' | 'basic' | 'counter_boss';

export class GameAppRenderer {
  public screen: AppScreen = 'home';
  private hitButtons: HitButton[] = [];
  private animTime = 0;
  private toastText = '';
  private toastTimer = 0;

  // 图鉴/属性速查当前激活的分页
  private codexTab: CodexTab = 'fusion';

  // 布局缓存（战斗页）
  private arenaRect = { x: 0, y: 0, w: 375, h: 200 };
  private furnaceCenter = { x: 187, y: 240, r: 32 };
  private boardRect = { x: 20, y: 280, w: 335, h: 335 };
  private summonRect = { x: 100, y: 630, w: 175, h: 72 };
  private brushBoxRect = { x: 14, y: 630, w: 76, h: 80 };
  private meltRect = { x: 290, y: 630, w: 72, h: 72 };

  // 拖拽状态
  private draggingCell: BoardCell | null = null;
  private dragStartPos = { x: 0, y: 0 };
  private dragX = 0;
  private dragY = 0;
  private hoverCell: BoardCell | null = null;
  private hoverMelt = false;

  // 战斗内全数值属性速查弹窗
  private inBattleGuideOpen = false;

  private readonly tileCache: TileCache;
  private readonly effects = new EffectSystem();
  private readonly posterRenderer: PosterRenderer;

  constructor(
    private readonly platform: IPlatformAdapter,
    private readonly assets: AssetLoader,
    private readonly save: SaveSystem,
    private readonly sound: SoundEngine,
    private readonly telemetry: Telemetry,
    private readonly adManager: AdManager,
    private readonly session: BattleSession
  ) {
    this.tileCache = new TileCache(this.platform);
    this.posterRenderer = new PosterRenderer(this.platform, this.assets, this.tileCache);

    const loginBonus = this.save.claimDailyLoginBonusIfEligible();
    if (loginBonus > 0) {
      this.showToast(`今日入山修道 · 获赠 ${loginBonus} 修为`);
    }
  }

  showToast(msg: string, duration = 2.2): void {
    this.toastText = msg;
    this.toastTimer = duration;
  }

  update(dt: number): void {
    this.animTime += dt;
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    if (this.screen === 'battle') {
      if (!this.inBattleGuideOpen) {
        this.session.update(dt);
      }
      this.effects.consumeEvents(this.session.visualEvents, this.arenaRect, this.boardRect);
      this.effects.update(dt);
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.hitButtons = [];
    ctx.save();

    if (this.screen === 'battle' && this.effects.screenShakeTimer > 0) {
      const mag = 4.5 * (this.effects.screenShakeTimer / 0.28);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    if (this.screen === 'home') {
      this.renderHomeScreen(ctx, w, h);
    } else if (this.screen === 'battle') {
      this.renderBattleScreen(ctx, w, h);
    } else if (this.screen === 'talents') {
      this.renderTalentsScreen(ctx, w, h);
    } else if (this.screen === 'codex') {
      this.renderCodexScreen(ctx, w, h, false);
    } else if (this.screen === 'achievements') {
      this.renderAchievementsScreen(ctx, w, h);
    }

    if (this.toastTimer > 0 && this.toastText) {
      const alpha = Math.min(1, this.toastTimer * 2.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      const tw = Math.min(w - 36, Math.max(210, this.toastText.length * 14 + 32));
      const tx = (w - tw) / 2;
      const ty =
        this.screen === 'home' ? h * 0.495 : Math.max(58, this.furnaceCenter.y - 68);
      drawRoundedRect(ctx, tx, ty, tw, 28, 14);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.92)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(this.toastText, w / 2, ty + 14, tw - 18);
      ctx.restore();
    }

    ctx.restore();
  }

  // ==================== 1. 宋代宣纸水墨主页 ====================
  private renderHomeScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);

    const realm = getRealmByBestWave(this.save.data.bestWave);
    const topY = Math.max(14, h * 0.022);

    drawRoundedRect(ctx, 16, topY, 206, 40, 20);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.88)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    drawRoundedRect(ctx, 22, topY + 6, 42, 28, 12);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fill();
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(realm.badge, 43, topY + 20);

    ctx.textAlign = 'left';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(realm.title, 72, topY + 14);
    ctx.font = `12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`修为：${this.save.data.cultivation}`, 72, topY + 29);

    const muteX = w - 54;
    drawRoundedRect(ctx, muteX, topY + 2, 38, 36, 10);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.88)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = this.save.data.muted ? PALETTE.inkSubtle : PALETTE.inkChar;
    ctx.fillText(this.save.data.muted ? '静音' : '仙乐', muteX + 19, topY + 20);
    this.registerButton('toggle_mute', muteX, topY + 2, 38, 36, () => {
      this.save.data.muted = !this.save.data.muted;
      this.sound.setMuted(this.save.data.muted);
      this.save.persist();
      if (!this.save.data.muted) this.sound.playClick();
    });

    const orn = this.assets.get('scroll_ornament');
    const titleBaseY = h * 0.125;
    if (orn) {
      const ow = Math.min(w * 0.72, 280);
      const oh = ow * 0.25;
      ctx.drawImage(orn, (w - ow) / 2, titleBaseY - oh * 0.65, ow, oh);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(Math.min(54, w * 0.138))}px ${BRUSH_FONT}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(243, 237, 226, 0.95)';
    ctx.strokeText('汉字修仙', w / 2 - 12, titleBaseY + 38);
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('汉字修仙', w / 2 - 12, titleBaseY + 38);

    const sealX = w / 2 + Math.min(108, w * 0.27);
    const sealY = titleBaseY + 12;
    drawRoundedRect(ctx, sealX, sealY, 34, 50, 6);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fill();
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText('护炉', sealX + 17, sealY + 16);
    ctx.fillText('成仙', sealX + 17, sealY + 35);

    const subTagW = Math.min(w - 48, 304);
    const subTagY = titleBaseY + 68;
    drawRoundedRect(ctx, (w - subTagW) / 2, subTagY, subTagW, 24, 12);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 155, 114, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('五灵相克 · 绝世融宝 · 百重天劫斩妖皇', w / 2, subTagY + 12);

    const centerY = h * 0.398;
    const bobOffset = Math.sin(this.animTime * 2.1) * 5;
    const auraRadius = Math.min(w * 0.24, 90);

    ctx.save();
    ctx.translate(w / 2, centerY + 14);
    ctx.rotate(this.animTime * 0.28);
    ctx.strokeStyle = 'rgba(201, 138, 43, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const furnaceImg = this.assets.get('furnace_jade');
    const fSize = Math.min(w * 0.4, h * 0.2, 162);
    if (furnaceImg) {
      ctx.drawImage(furnaceImg, (w - fSize) / 2, centerY - fSize / 2 + bobOffset, fSize, fSize);
    }

    if (this.save.data.bestWave > 0) {
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(`最高渡劫记录：第 ${this.save.data.bestWave} / 100 关`, w / 2, centerY + fSize * 0.55);
    }

    const savedSnap = this.save.loadBattleSnapshot();
    if (savedSnap) {
      const resumeW = 204;
      const resumeH = 30;
      const rx = (w - resumeW) / 2;
      const ry = centerY - fSize * 0.62;
      drawRoundedRect(ctx, rx, ry, resumeW, resumeH, 15);
      ctx.fillStyle = 'rgba(47, 158, 119, 0.92)';
      ctx.fill();
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(`继续第 ${savedSnap.wave} 关未竟天劫 ▶`, w / 2, ry + 15);
      this.registerButton('resume_snap', rx, ry, resumeW, resumeH, () => {
        this.sound.playClick();
        this.session.restoreSnapshot(savedSnap);
        this.screen = 'battle';
      });
    }

    const mainBtnW = Math.min(w * 0.82, 326);
    const mainBtnH = Math.round(mainBtnW * 0.295);
    const mainBtnX = (w - mainBtnW) / 2;
    const mainBtnY = h * 0.552;
    this.drawPlaqueButton(
      ctx,
      'primary',
      mainBtnX,
      mainBtnY,
      mainBtnW,
      mainBtnH,
      '下山镇妖',
      '百关天劫 · 10关妖将 · 50/100关魔尊'
    );
    this.registerButton('start_defense', mainBtnX, mainBtnY, mainBtnW, mainBtnH, () => {
      this.sound.playUltimateChord();
      this.session.startNewRun('defense');
      this.screen = 'battle';
    });

    const subGap = 10;
    const row1Y = mainBtnY + mainBtnH + 12;
    const subW = (w - 36 - subGap) / 2;
    const subH = 62;

    const todayKey = SeededRng.getTodayKey();
    const todayBest = this.save.data.dailyBestMap[todayKey] ?? 0;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      18,
      row1Y,
      subW,
      subH,
      '每日渡劫',
      todayBest > 0 ? `今日最佳：${todayBest}关` : '全服同题 · 公平牌序'
    );
    this.registerButton('start_daily', 18, row1Y, subW, subH, () => {
      this.sound.playUltimateChord();
      this.session.startNewRun('daily_seed');
      this.screen = 'battle';
    });

    const rightSubX = 18 + subW + subGap;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      rightSubX,
      row1Y,
      subW,
      subH,
      '宗门斗法',
      FEATURE_FLAGS.enablePvpMode ? '1v1 双阵对推' : '1v1对推 · 筑基将启'
    );
    this.registerButton('mode_pvp_preview', rightSubX, row1Y, subW, subH, () => {
      this.sound.playClick();
      this.showToast('【宗门斗法 1v1 对推】与【太荒灵数阵】将在下一阶段紧随解锁！');
    });

    const row2Y = row1Y + subH + 9;
    const wideSubW = w - 36;
    const wideSubH = 48;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      18,
      row2Y,
      wideSubW,
      wideSubH,
      '太荒灵数阵 · 秘境预告',
      '灵数倍增合成召唤上古神兽 · 路线塔防模式筹备中'
    );
    this.registerButton('mode_taihuang_preview', 18, row2Y, wideSubW, wideSubH, () => {
      this.sound.playClick();
      this.showToast('先闯百关镇妖积攒修为，【太荒灵数阵】即将开放！');
    });

    const navY = h - 72;
    const navGap = 8;
    const navW = (w - 32 - navGap * 3) / 4;
    const navH = 54;
    const canUpgradeAny = SECT_TALENTS.some(
      (t) =>
        (this.save.data.talents[t.id] ?? 0) < t.maxLevel &&
        this.save.data.cultivation >= this.save.getTalentUpgradeCost(t)
    );

    const navItems = [
      {
        id: 'nav_talents',
        title: '宗门灵根',
        sub: '永久养成',
        dot: canUpgradeAny,
        action: () => {
          this.sound.playClick();
          this.screen = 'talents';
        }
      },
      {
        id: 'nav_codex',
        title: '属性图鉴',
        sub: '数值/克制表',
        action: () => {
          this.sound.playClick();
          this.codexTab = 'fusion';
          this.screen = 'codex';
        }
      },
      {
        id: 'nav_ach',
        title: '仙途道号',
        sub: realm.badge,
        action: () => {
          this.sound.playClick();
          this.screen = 'achievements';
        }
      },
      {
        id: 'nav_share',
        title: '题词邀友',
        sub: '纯内容传书',
        action: () => {
          this.sound.playClick();
          this.shareCurrentHonor();
        }
      }
    ];

    navItems.forEach((item, idx) => {
      const nx = 16 + idx * (navW + navGap);
      drawRoundedRect(ctx, nx, navY, navW, navH, 10);
      ctx.fillStyle = 'rgba(243, 237, 226, 0.92)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(item.title, nx + navW / 2, navY + 20);

      ctx.font = `11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(item.sub, nx + navW / 2, navY + 38);

      if (item.dot) {
        ctx.beginPath();
        ctx.arc(nx + navW - 9, navY + 9, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.cinnabar;
        ctx.fill();
      }

      this.registerButton(item.id, nx, navY, navW, navH, item.action);
    });
  }

  // ==================== 2. 战斗演武场与 5×5 八卦丹阵页 ====================
  private renderBattleScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_battle', w, h);

    const topBarH = Math.max(48, Math.round(h * 0.07));
    const bottomBarH = Math.max(104, Math.round(h * 0.152));
    const inspectBarH = 26; // 棋盘正上方：选中字块的实时属性明细栏
    const furnaceZoneH = Math.max(54, Math.round(h * 0.078));

    const maxBoardSize = Math.min(w - 28, Math.round(h * 0.405));
    const boardX = Math.round((w - maxBoardSize) / 2);
    const boardY = h - bottomBarH - maxBoardSize - 4;
    this.boardRect = { x: boardX, y: boardY, w: maxBoardSize, h: maxBoardSize };

    const inspectBarY = boardY - inspectBarH - 5;
    const furnaceY = inspectBarY - furnaceZoneH * 0.48;
    this.furnaceCenter = { x: w / 2, y: furnaceY, r: Math.round(furnaceZoneH * 0.46) };

    const arenaTop = topBarH + 4;
    const arenaH = Math.max(96, furnaceY - this.furnaceCenter.r - 6 - arenaTop);
    this.arenaRect = { x: 12, y: arenaTop, w: w - 24, h: arenaH };

    // 1. 顶部关卡与属性克制预告栏
    this.renderBattleTopBar(ctx, w, topBarH);

    // 2. 演武场（含小妖属性角标、Boss 水墨原画立绘与顶部威压大血条）
    this.renderArenaBattlefield(ctx, w);

    // 3. 护宗丹炉防线 + 一键合凡
    this.renderFurnaceDefenseLine(ctx, w);

    // 4. 【新增】选中字块实时完整属性条（等级/五行克制/攻击/攻速/暴击/穿甲）
    this.renderInspectedTileBar(ctx, w, inspectBarY, inspectBarH);

    // 5. 5×5 八卦丹阵棋盘
    this.renderBaguaBoard(ctx, w);

    // 6. 底部单手操作台
    this.renderBattleBottomDeck(ctx, w, h, bottomBarH);

    // 7. 战斗特效与飘字
    this.effects.render(ctx, w, h);

    // 8. 悬空拖拽中的玉石字块
    if (this.draggingCell?.tile) {
      const cellPx = this.boardRect.w / 5;
      const liftSize = cellPx * 1.14;
      const surf = this.tileCache.getTileSurface(
        this.draggingCell.tile.charKey,
        this.draggingCell.tile.tier,
        liftSize
      );
      ctx.save();
      ctx.shadowColor = 'rgba(31, 27, 24, 0.36)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(surf, this.dragX - liftSize / 2, this.dragY - liftSize / 2, liftSize, liftSize);
      ctx.restore();
    }

    // 8.5 首次游玩 4 步实操交互式新手引导层
    if (
      this.session.tutorialStep > 0 &&
      !this.session.paused &&
      !this.inBattleGuideOpen &&
      !this.session.runEnded
    ) {
      this.renderTutorialOverlay(ctx, w, h);
    }

    // 9. 局内模态层（仙缘三选一 / 灵笔定向改字 / 4-Tab全数值属性速查 / 暂停 / 结算）
    if (this.session.pendingRelicChoices) {
      this.renderRelicModal(ctx, w, h);
    } else if (this.session.brushChoices) {
      this.renderBrushModal(ctx, w, h);
    } else if (this.inBattleGuideOpen) {
      this.renderCodexScreen(ctx, w, h, true);
    } else if (this.session.paused && !this.session.runEnded) {
      this.renderPauseModal(ctx, w, h);
    } else if (this.session.runEnded) {
      this.renderSettlementModal(ctx, w, h);
    }
  }

  private renderBattleTopBar(ctx: CanvasRenderingContext2D, w: number, barH: number): void {
    ctx.save();
    ctx.fillStyle = 'rgba(243, 237, 226, 0.9)';
    ctx.fillRect(0, 0, w, barH);
    ctx.strokeStyle = 'rgba(182, 155, 114, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, barH);
    ctx.lineTo(w, barH);
    ctx.stroke();

    drawRoundedRect(ctx, 10, 8, 50, barH - 16, 8);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('暂歇', 35, barH / 2);
    this.registerButton('btn_pause', 10, 8, 50, barH - 16, () => {
      this.sound.playClick();
      this.session.paused = !this.session.paused;
    });

    const centerX = w * 0.49;
    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = this.session.isBossWave ? PALETTE.cinnabar : PALETTE.inkChar;
    ctx.fillText(this.session.waveTitle, centerX, barH * 0.34, w - 138);

    // 第二行：实时展示已点亮神通印 或 当前关卡五行弱点提示！
    if (this.session.activeIdioms.length > 0) {
      const badgeStr = this.session.activeIdioms
        .map((i) => `印【${i.name}·${ELEMENT_META[i.element].short}】`)
        .join(' ');
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText(badgeStr, centerX, barH * 0.74, w - 138);
    } else {
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = this.session.isBossWave ? '#B45309' : PALETTE.inkMuted;
      ctx.fillText(this.session.waveElementHint, centerX, barH * 0.74, w - 138);
    }

    const spdW = 56;
    const spdX = w - spdW - 10;
    drawRoundedRect(ctx, spdX, 8, spdW, barH - 16, 8);
    ctx.fillStyle = this.session.speedScale === 2 ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = this.session.speedScale === 2 ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(`${this.session.speedScale}× 速`, spdX + spdW / 2, barH / 2);
    this.registerButton('btn_speed', spdX, 8, spdW, barH - 16, () => {
      this.sound.playClick();
      this.session.speedScale = this.session.speedScale === 1 ? 2 : 1;
    });

    ctx.restore();
  }

  private renderArenaBattlefield(ctx: CanvasRenderingContext2D, screenW: number): void {
    const { x, y, w, h } = this.arenaRect;
    ctx.save();

    ctx.strokeStyle = 'rgba(75, 89, 104, 0.14)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 6]);
    for (const lane of [0.2, 0.5, 0.8]) {
      ctx.beginPath();
      ctx.moveTo(x + w * lane, y + 6);
      ctx.lineTo(x + w * lane, y + h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    if (this.session.wallBarrierTimer > 0) {
      const wy = y + h * 0.85;
      ctx.strokeStyle = PALETTE.goldBright;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x + 12, wy);
      ctx.lineTo(x + w - 12, wy);
      ctx.stroke();

      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.textAlign = 'center';
      ctx.fillText(`铜墙铁壁 · ${this.session.wallBarrierTimer.toFixed(1)}s`, x + w / 2, wy - 8);
    }

    // 绘制小妖与水墨工笔大小 Boss
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const e of this.session.enemies) {
      const ex = x + e.x * w;
      const ey = y + e.y * h;
      const r = e.radius;
      const elemMeta = ELEMENT_META[e.element];

      if (e.freezeTimer > 0) {
        ctx.beginPath();
        ctx.arc(ex, ey, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = PALETTE.iceBlue;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (e.burnTimer > 0) {
        ctx.beginPath();
        ctx.arc(ex, ey, r + 4, 0, Math.PI * 2);
        ctx.strokeStyle = PALETTE.cinnabar;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 若是拥有宋代工笔原画的 10关/50关/100关 Boss，直接绘制威严立绘！
      const bossImg = e.bossSpriteKey ? this.assets.get(e.bossSpriteKey) : undefined;
      if (e.trait === 'boss' && bossImg && bossImg.width) {
        const drawSz = r * 2.55;
        // 脚下威压光盘
        ctx.beginPath();
        ctx.arc(ex, ey + 2, r * 1.12, 0, Math.PI * 2);
        ctx.fillStyle =
          e.bossRank === 'final100'
            ? 'rgba(109, 40, 217, 0.28)'
            : e.bossRank === 'major50'
              ? 'rgba(200, 62, 55, 0.28)'
              : 'rgba(201, 138, 43, 0.24)';
        ctx.fill();
        ctx.strokeStyle = elemMeta.color;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        if (e.hitFlashTimer > 0) ctx.globalAlpha = 0.68;
        ctx.drawImage(bossImg, ex - drawSz / 2, ey - drawSz / 2, drawSz, drawSz);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, Math.PI * 2);
        ctx.fillStyle =
          e.hitFlashTimer > 0 ? '#FFFFFF' : e.trait === 'armored' ? '#36414D' : '#262320';
        ctx.fill();

        ctx.lineWidth = 1.6;
        ctx.strokeStyle = elemMeta.color;
        ctx.stroke();

        ctx.font = `${Math.round(r * 1.12)}px ${BRUSH_FONT}`;
        ctx.fillStyle = e.hitFlashTimer > 0 ? PALETTE.inkChar : '#F5EFE4';
        ctx.fillText(e.hanzi, ex, ey + 1);
      }

      // 单位头顶血条 + 右侧迷你五灵属性豆
      const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
      const bw = r * 2.1;
      const bh = e.trait === 'boss' ? 5.5 : 3.5;
      const bx = ex - bw / 2;
      const by = ey - r - (e.trait === 'boss' ? 14 : 8);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.38)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = e.trait === 'boss' ? PALETTE.cinnabar : elemMeta.color;
      ctx.fillRect(bx, by, bw * hpRatio, bh);

      // 小妖五灵字角标（方便一眼看出拿什么字克制）
      if (e.trait !== 'boss') {
        ctx.font = `bold 9px ${SERIF_FONT}`;
        ctx.fillStyle = elemMeta.color;
        ctx.fillText(elemMeta.short, ex + r + 5, by + 2);
      }
    }

    // 绘制弹幕
    for (const p of this.session.projectiles) {
      const px = x + p.x * w;
      const py = y + p.y * h;
      const angle = Math.atan2(p.vy, p.vx);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      if (p.style === 'sword' || p.style === 'zhu_sword' || p.style === 'yu_blade') {
        const len = p.style === 'zhu_sword' ? 20 : 14;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.style === 'zhu_sword' ? 3.2 : 2.2;
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(len * 0.5, 0);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.style === 'fen_wave' ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 若场上有 Boss，在演武场顶部居中置顶绘制【妖王威压专属面板（含属性弱点与护甲/闪避词条）】
    const activeBoss = this.session.getActiveBoss();
    if (activeBoss) {
      this.renderActiveBossHud(ctx, screenW, y + 4, activeBoss);
    }

    ctx.restore();
  }

  private renderActiveBossHud(
    ctx: CanvasRenderingContext2D,
    screenW: number,
    topY: number,
    boss: EnemyUnit
  ): void {
    const bw = Math.min(screenW - 28, 344);
    const bh = 44;
    const bx = (screenW - bw) / 2;
    const elemMeta = ELEMENT_META[boss.element];

    ctx.save();
    drawRoundedRect(ctx, bx, topY, bw, bh, 10);
    ctx.fillStyle = 'rgba(28, 23, 20, 0.86)';
    ctx.fill();
    ctx.strokeStyle =
      boss.bossRank === 'final100'
        ? '#A855F7'
        : boss.bossRank === 'major50'
          ? PALETTE.cinnabar
          : PALETTE.gold;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const rankTag =
      boss.bossRank === 'final100'
        ? '百关妖皇'
        : boss.bossRank === 'major50'
          ? '五十关魔尊'
          : '镇关妖将';

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = '#FDE68A';
    ctx.fillText(
      `【${rankTag}】${boss.name} [${elemMeta.short}属·${getWeaknessHint(boss.element)}]`,
      bx + 10,
      topY + 13,
      bw - 90
    );

    ctx.textAlign = 'right';
    ctx.font = `bold 11px sans-serif`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText(`${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}`, bx + bw - 10, topY + 13);

    // 血条槽
    const barX = bx + 10;
    const barY = topY + 23;
    const barW = bw - 20;
    drawRoundedRect(ctx, barX, barY, barW, 6, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();

    const pct = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
    if (pct > 0) {
      drawRoundedRect(ctx, barX, barY, barW * pct, 6, 3);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
    }

    // 底部词条说明（护甲 / 闪避 / 回血）
    ctx.textAlign = 'left';
    ctx.font = `10px ${SERIF_FONT}`;
    ctx.fillStyle = '#E5DAC7';
    ctx.fillText(
      boss.abilityTag ?? `护甲${boss.armor} · 闪避${Math.round(boss.dodgeRate * 100)}%`,
      bx + 10,
      topY + 36,
      bw - 20
    );
    ctx.restore();
  }

  /** 棋盘正上方：当前选中字块的实时完整数值条（让每个字、每次升阶、每次融合的战力提升一目了然！） */
  private renderInspectedTileBar(
    ctx: CanvasRenderingContext2D,
    w: number,
    barY: number,
    barH: number
  ): void {
    const bx = this.boardRect.x;
    const bw = this.boardRect.w;

    ctx.save();
    drawRoundedRect(ctx, bx, barY, bw, barH, 8);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 155, 114, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    const cell = this.session.inspectedCell;
    const stats = cell ? this.session.getTileLiveStats(cell) : null;

    if (!stats) {
      ctx.textAlign = 'center';
      ctx.font = `11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(
        '轻点任意玉字可查看实时攻击/暴击/穿甲/克制属性 · 左下可查全配方表',
        bx + bw / 2,
        barY + barH / 2
      );
      ctx.restore();
      return;
    }

    const { cfg, tier, tierName, finalAtk, attacksPerSec, critRate, critMult, armorPen, trueStrike } =
      stats;
    const elem = ELEMENT_META[cfg.element];
    const counterText = elem.counters
      ? `克【${ELEMENT_META[elem.counters].short}】+50%`
      : '辅助增益';

    let detail = '';
    if (cfg.key === 'zhen') {
      detail = `十字4格攻速+35% · 伤害+25% · 暴击+8%`;
    } else if (cfg.key === 'ju' || cfg.key === 'fusion_xian') {
      const per3s =
        TIER_STYLES[tier].juProducePer3s * (cfg.key === 'fusion_xian' ? 2 : 1);
      detail = `每3秒+${per3s}灵石 | 攻${finalAtk} | 暴击${Math.round(critRate * 100)}%`;
    } else if (cfg.key === 'dun' || cfg.key === 'fusion_lian') {
      detail = `前排每${cfg.atkInterval}s叠盾 · 反伤近战妖兽`;
    } else {
      const hitTag = trueStrike ? '·必中' : '';
      const penTag = armorPen > 0 ? `·穿甲${Math.round(armorPen * 100)}%` : '';
      detail = `攻${finalAtk} | 速${attacksPerSec}/s | 暴${Math.round(critRate * 100)}%(${critMult.toFixed(1)}×) | ${counterText}${penTag}${hitTag}`;
    }

    ctx.textAlign = 'left';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = elem.color;
    const head = `【${cfg.subtitle ?? cfg.hanzi} Lv.${tier}·${tierName}】`;
    ctx.fillText(head, bx + 8, barY + barH / 2);

    const headW = ctx.measureText(head).width;
    ctx.font = `bold 11px sans-serif`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(detail, bx + 10 + headW, barY + barH / 2, bw - headW - 18);

    ctx.restore();
  }

  private renderFurnaceDefenseLine(ctx: CanvasRenderingContext2D, w: number): void {
    const { x: cx, y: cy, r } = this.furnaceCenter;
    ctx.save();

    const grad = ctx.createLinearGradient(16, cy, w - 16, cy);
    grad.addColorStop(0, 'rgba(201, 138, 43, 0.05)');
    grad.addColorStop(0.5, 'rgba(201, 138, 43, 0.65)');
    grad.addColorStop(1, 'rgba(201, 138, 43, 0.05)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, cy + 4);
    ctx.lineTo(w - 16, cy + 4);
    ctx.stroke();

    const hpBarW = Math.min(118, w * 0.3);
    const hpBarX = 18;
    const hpBarY = cy - 8;
    drawRoundedRect(ctx, hpBarX, hpBarY, hpBarW, 11, 5.5);
    ctx.fillStyle = 'rgba(31, 27, 24, 0.22)';
    ctx.fill();

    const hpPct = Math.max(0, Math.min(1, this.session.furnace.hp / this.session.furnace.maxHp));
    if (hpPct > 0) {
      drawRoundedRect(ctx, hpBarX, hpBarY, hpBarW * hpPct, 11, 5.5);
      ctx.fillStyle = PALETTE.jadeGreen;
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    const shieldStr = this.session.furnace.shield > 0 ? ` +盾${this.session.furnace.shield}` : '';
    ctx.fillText(
      `丹炉 ${this.session.furnace.hp}/${this.session.furnace.maxHp}${shieldStr}`,
      hpBarX,
      hpBarY - 9
    );

    const qiRatio = this.session.furnace.qi / 100;
    const ready = qiRatio >= 1;

    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * qiRatio);
    ctx.strokeStyle = ready ? PALETTE.cinnabar : PALETTE.gold;
    ctx.lineWidth = ready ? 3.5 : 2.8;
    ctx.stroke();

    const fImg = this.assets.get('furnace_jade');
    if (ready) {
      const pulse = 1 + Math.sin(this.animTime * 7) * 0.06;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);
      if (fImg) ctx.drawImage(fImg, -r, -r, r * 2, r * 2);
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.font = `bold 10px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText('点炉震天!', cx, cy + r + 8);
    } else if (fImg) {
      ctx.drawImage(fImg, cx - r, cy - r, r * 2, r * 2);
    }

    this.registerButton('btn_furnace_nova', cx - r - 8, cy - r - 8, (r + 8) * 2, (r + 8) * 2, () => {
      if (this.session.castFurnaceNova()) {
        this.platform.vibrateShort('medium');
      } else {
        this.showToast(`丹炉灵气充能中 (${Math.floor(this.session.furnace.qi)}%)，合成或融字可聚气`);
      }
    });

    const canUndo = this.session.board.canUndoAutoMerge();
    const autoBtnW = 86;
    const autoBtnH = 28;
    const autoBtnX = w - autoBtnW - 16;
    const autoBtnY = cy - autoBtnH / 2;

    drawRoundedRect(ctx, autoBtnX, autoBtnY, autoBtnW, autoBtnH, 8);
    ctx.fillStyle = canUndo ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = canUndo ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = canUndo ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(canUndo ? '撤销合凡' : '一键合凡', autoBtnX + autoBtnW / 2, autoBtnY + autoBtnH / 2);

    this.registerButton('btn_auto_merge', autoBtnX, autoBtnY, autoBtnW, autoBtnH, () => {
      if (this.session.board.canUndoAutoMerge()) {
        this.session.undoAutoMergeBasic();
        this.showToast('已撤回方才的一键合凡');
      } else {
        const pairs = this.session.triggerAutoMergeBasic();
        if (pairs > 0) {
          this.showToast(`合凡功成：合并 ${pairs} 对 Lv.1 凡字（1.5秒内可撤销）`, 1.5);
        } else {
          this.showToast('当前无可合并的 Lv.1 凡品字');
        }
      }
    });

    ctx.restore();
  }

  private renderBaguaBoard(ctx: CanvasRenderingContext2D, screenW: number): void {
    const { x, y, w, h } = this.boardRect;
    const cellSize = w / 5;
    const pad = 3.2;

    ctx.save();
    drawRoundedRect(ctx, x - 5, y - 5, w + 10, h + 10, 14);
    ctx.fillStyle = 'rgba(221, 209, 188, 0.75)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 2;
    ctx.stroke();

    const nextUnlockTarget = this.session.board.getNextLockedCell();
    let previewBannerText = '';

    for (const cell of this.session.board.cells) {
      const cx = x + cell.col * cellSize + pad;
      const cy = y + cell.row * cellSize + pad;
      const cw = cellSize - pad * 2;
      const ch = cellSize - pad * 2;

      drawRoundedRect(ctx, cx, cy, cw, ch, 10);
      if (!cell.unlocked) {
        ctx.fillStyle = PALETTE.boardSlotLocked;
        ctx.fill();
        ctx.strokeStyle = 'rgba(182, 155, 114, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const isNextUnlock = nextUnlockTarget === cell;
        ctx.font = `bold ${isNextUnlock ? 11 : 13}px ${SERIF_FONT}`;
        ctx.fillStyle = isNextUnlock ? PALETTE.gold : PALETTE.inkSubtle;
        ctx.fillText(isNextUnlock ? '40灵解封' : '封', cx + cw / 2, cy + ch / 2);

        if (isNextUnlock) {
          this.registerButton(`unlock_${cell.row}_${cell.col}`, cx, cy, cw, ch, () => {
            if (!this.session.unlockNextBoardCellBySpirit()) {
              this.showToast(`灵石不足 ${BALANCE_CONSTANTS.UNLOCK_CELL_COST}（或等待每 5 波免费解封 2 格）`);
            }
          });
        }
        continue;
      }

      const isInspected = this.session.inspectedCell === cell && cell.tile !== null;
      ctx.fillStyle = cell.isFrontRow ? 'rgba(232, 214, 198, 0.92)' : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = isInspected
        ? PALETTE.goldBright
        : cell.isFrontRow
          ? 'rgba(200, 62, 55, 0.28)'
          : PALETTE.boardLine;
      ctx.lineWidth = isInspected ? 2.2 : 1.1;
      ctx.stroke();

      if (cell.isFrontRow && !cell.tile) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `10px ${SERIF_FONT}`;
        ctx.fillStyle = 'rgba(200, 62, 55, 0.32)';
        ctx.fillText('前排', cx + cw / 2, cy + ch / 2);
      }

      if (this.draggingCell?.tile && cell.tile && cell !== this.draggingCell) {
        const prev = this.session.mergeRule.previewMerge(this.draggingCell.tile, cell.tile);
        if (prev.canMerge) {
          drawRoundedRect(ctx, cx - 1, cy - 1, cw + 2, ch + 2, 10);
          ctx.strokeStyle = prev.isFusion ? PALETTE.cinnabar : PALETTE.goldBright;
          ctx.lineWidth = 2.6;
          ctx.stroke();

          if (this.hoverCell === cell && prev.label && prev.resultCharKey && prev.resultTier) {
            const nextAtk = getCharPanelAtk(prev.resultCharKey, prev.resultTier);
            previewBannerText = `${prev.label} (面板攻→${nextAtk})`;
          }
        }
      }

      if (this.session.selectingBrushTarget && cell.tile && cell.tile.charKey !== 'wildcard_dao') {
        drawRoundedRect(ctx, cx, cy, cw, ch, 10);
        ctx.strokeStyle = PALETTE.cinnabar;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (cell.tile) {
        const isDraggingSelf = this.draggingCell === cell;
        ctx.save();
        if (isDraggingSelf) ctx.globalAlpha = 0.32;

        let scale = 1;
        if (cell.tile.mergeAnimTimer > 0) {
          const p = cell.tile.mergeAnimTimer / 0.36;
          scale = 1 + Math.sin(p * Math.PI) * 0.18;
        }
        const drawSz = cw * scale;
        const surf = this.tileCache.getTileSurface(cell.tile.charKey, cell.tile.tier, cw);
        ctx.drawImage(surf, cx + (cw - drawSz) / 2, cy + (ch - drawSz) / 2, drawSz, drawSz);
        ctx.restore();
      }
    }

    if (previewBannerText || this.session.selectingBrushTarget) {
      const text = this.session.selectingBrushTarget
        ? '请轻点棋盘上任意字块定向改字（再次点灵笔取消）'
        : previewBannerText;
      const bw = Math.min(screenW - 28, text.length * 13 + 32);
      const bx = (screenW - bw) / 2;
      const by = y - 30;
      drawRoundedRect(ctx, bx, by, bw, 25, 12.5);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.94)';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(text, screenW / 2, by + 12.5, bw - 16);
    }

    ctx.restore();
  }

  private renderBattleBottomDeck(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    deckH: number
  ): void {
    const topY = h - deckH;
    ctx.save();

    const brushBoxX = 14;
    const brushBoxY = topY + 10;
    const brushBoxW = 76;
    const brushBoxH = deckH - 20;
    this.brushBoxRect = { x: brushBoxX, y: brushBoxY, w: brushBoxW, h: brushBoxH };

    drawRoundedRect(ctx, brushBoxX, brushBoxY, brushBoxW, brushBoxH - 24, 12);
    ctx.fillStyle = this.session.selectingBrushTarget
      ? 'rgba(200, 62, 55, 0.18)'
      : 'rgba(221, 209, 188, 0.85)';
    ctx.fill();
    ctx.strokeStyle = this.session.selectingBrushTarget ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const brushImg = this.assets.get('spirit_brush');
    if (brushImg) {
      ctx.drawImage(brushImg, brushBoxX + 17, brushBoxY + 3, 42, 42);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(
      `灵笔×${this.session.brushCount}`,
      brushBoxX + brushBoxW / 2,
      brushBoxY + brushBoxH - 34
    );

    this.registerButton('btn_spirit_brush', brushBoxX, brushBoxY, brushBoxW, brushBoxH - 24, () => {
      if (this.session.brushCount <= 0) {
        this.showToast('暂无【朱砂灵笔】，每过 5 关或斩杀妖将/魔尊必得！');
        return;
      }
      this.sound.playClick();
      this.session.selectingBrushTarget = !this.session.selectingBrushTarget;
    });

    // 左下：【属性速查】高亮朱砂描边键（点开查看所有融合攻击力、神通倍率与五灵克制）
    const guideY = brushBoxY + brushBoxH - 21;
    drawRoundedRect(ctx, brushBoxX, guideY, brushBoxW, 21, 6);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fill();
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText('属性速查', brushBoxX + brushBoxW / 2, guideY + 10.5);
    this.registerButton('btn_battle_guide', brushBoxX, guideY, brushBoxW, 21, () => {
      this.sound.playClick();
      this.inBattleGuideOpen = true;
    });

    const meltW = 78;
    const meltH = deckH - 20;
    const meltX = w - meltW - 14;
    const meltY = topY + 10;
    this.meltRect = { x: meltX, y: meltY, w: meltW, h: meltH };

    drawRoundedRect(ctx, meltX, meltY, meltW, meltH, 12);
    ctx.fillStyle = this.hoverMelt ? 'rgba(200, 62, 55, 0.22)' : 'rgba(221, 209, 188, 0.85)';
    ctx.fill();
    ctx.strokeStyle = this.hoverMelt ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.lineWidth = this.hoverMelt ? 2.2 : 1.5;
    ctx.stroke();

    const meltImg = this.assets.get('furnace_melt');
    if (meltImg) {
      const mSz = this.hoverMelt ? 50 : 44;
      ctx.drawImage(meltImg, meltX + (meltW - mSz) / 2, meltY + 4, mSz, mSz);
    }

    const threshold = this.session.getMeltThreshold();
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('拖此化丹', meltX + meltW / 2, meltY + meltH - 24);
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(`道字 ${this.session.meltProgress}/${threshold}`, meltX + meltW / 2, meltY + meltH - 9);

    const drawCost = this.session.getCurrentDrawCost();
    const canAfford = this.session.spiritStones >= drawCost;
    const summonX = brushBoxX + brushBoxW + 10;
    const summonW = meltX - summonX - 10;
    const summonY = topY + 12;
    const summonH = deckH - 24;
    this.summonRect = { x: summonX, y: summonY, w: summonW, h: summonH };

    this.drawPlaqueButton(
      ctx,
      canAfford ? 'primary' : 'secondary',
      summonX,
      summonY,
      summonW,
      summonH,
      '聚灵抽字',
      `灵石 ${this.session.spiritStones} · 耗 ${drawCost}`
    );
    this.registerButton('btn_summon', summonX, summonY, summonW, summonH, () => {
      if (!this.session.summonTile()) {
        if (this.session.spiritStones < drawCost) {
          this.showToast(`灵石不足 ${drawCost}，击败妖兽或拖废字入右方熔炉可获灵石`);
        } else {
          this.showToast('丹阵已满！请合成同级字，或将闲置字拖入右下【炼丹熔炉】');
        }
      } else {
        this.platform.vibrateShort('light');
      }
    });

    ctx.restore();
  }

  // ==================== 3. 4-Tab 全数值属性速查与神通图鉴（主页 & 战斗内共用） ====================
  private renderCodexScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    isBattleOverlay: boolean
  ): void {
    if (isBattleOverlay) {
      ctx.fillStyle = 'rgba(20, 17, 14, 0.76)';
      ctx.fillRect(0, 0, w, h);
    } else {
      this.drawFullBackground(ctx, 'bg_home', w, h);
    }

    // 顶部栏
    ctx.save();
    ctx.fillStyle = 'rgba(243, 237, 226, 0.96)';
    ctx.fillRect(0, 0, w, 108);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.beginPath();
    ctx.moveTo(0, 108);
    ctx.lineTo(w, 108);
    ctx.stroke();

    drawRoundedRect(ctx, 14, 14, 68, 34, 8);
    ctx.fillStyle = isBattleOverlay ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = isBattleOverlay ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(isBattleOverlay ? '返回战局' : '◀ 归宗', 48, 31);
    this.registerButton('btn_close_codex', 14, 14, 68, 34, () => {
      this.sound.playClick();
      if (isBattleOverlay) this.inBattleGuideOpen = false;
      else this.screen = 'home';
    });

    ctx.font = `26px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('属性面板 & 克制速查录', w / 2 + 24, 31);

    // 4 个切换分页按钮
    const tabs: Array<{ id: CodexTab; label: string }> = [
      { id: 'fusion', label: '绝世融合(6)' },
      { id: 'idiom', label: '四字神通(4)' },
      { id: 'basic', label: '基础八字(8)' },
      { id: 'counter_boss', label: '五灵克制&Boss' }
    ];
    const tabGap = 6;
    const tabW = (w - 24 - tabGap * 3) / 4;
    const tabY = 60;
    tabs.forEach((t, i) => {
      const tx = 12 + i * (tabW + tabGap);
      const active = this.codexTab === t.id;
      drawRoundedRect(ctx, tx, tabY, tabW, 36, 8);
      ctx.fillStyle = active ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.stroke();
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(t.label, tx + tabW / 2, tabY + 18, tabW - 6);
      this.registerButton(`tab_${t.id}`, tx, tabY, tabW, 36, () => {
        this.sound.playClick();
        this.codexTab = t.id;
      });
    });

    // 内容列表背景托底（战斗内弹层保证 100% 易读）
    if (isBattleOverlay) {
      ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
      ctx.fillRect(0, 108, w, h - 108);
    }

    const startY = 120;
    const availH = h - startY - 12;

    if (this.codexTab === 'fusion') {
      const cardH = Math.min(96, Math.floor((availH - 30) / 6));
      FUSION_RECIPES.forEach((rec, i) => {
        const aCfg = ALL_CHARS_MAP[rec.a];
        const bCfg = ALL_CHARS_MAP[rec.b];
        const fCfg = FUSION_CHARS[i];
        const elem = ELEMENT_META[fCfg.element];
        const cy = startY + i * (cardH + 5);

        drawRoundedRect(ctx, 14, cy, w - 28, cardH, 9);
        ctx.fillStyle = '#FAF6EE';
        ctx.fill();
        ctx.strokeStyle = PALETTE.boardLine;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // 左侧实时绘制 Lv.2 玉牌预览
        const iconSz = Math.min(54, cardH - 12);
        const surf = this.tileCache.getTileSurface(fCfg.key, 2, iconSz);
        ctx.drawImage(surf, 22, cy + (cardH - iconSz) / 2, iconSz, iconSz);

        const textX = 28 + iconSz;
        ctx.textAlign = 'left';
        ctx.font = `bold 13px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText(
          `【${aCfg.hanzi}+${bCfg.hanzi}】→ ${fCfg.hanzi}·${fCfg.subtitle} [${elem.short}属]`,
          textX,
          cy + cardH * 0.25,
          w - textX - 22
        );

        // 硬核攻击/攻速/暴击/穿甲面板行
        const atkLv2 = getCharPanelAtk(fCfg.key, 2);
        const atkLv6 = getCharPanelAtk(fCfg.key, 6);
        const aps = fCfg.atkInterval > 0 ? `${(1 / fCfg.atkInterval).toFixed(2)}次/s` : '常驻光环';
        const hitStr = fCfg.trueStrike ? ' · 必中破闪' : '';
        ctx.font = `bold 11px sans-serif`;
        ctx.fillStyle = PALETTE.cinnabar;
        ctx.fillText(
          `Lv.2攻 ${atkLv2} → Lv.6攻 ${atkLv6} | 速 ${aps} | 暴 ${Math.round(fCfg.critRate * 100)}%(${fCfg.critMult}×) | 穿甲${Math.round(fCfg.armorPen * 100)}%${hitStr}`,
          textX,
          cy + cardH * 0.53,
          w - textX - 22
        );

        ctx.font = `11px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.fillText(
          fCfg.desc.replace(/^【[^】]+】/, ''),
          textX,
          cy + cardH * 0.8,
          w - textX - 22
        );
      });
    } else if (this.codexTab === 'idiom') {
      const cardH = Math.min(126, Math.floor((availH - 24) / 4));
      IDIOMS.forEach((idm, idx) => {
        const elem = ELEMENT_META[idm.element];
        const cy = startY + idx * (cardH + 8);

        drawRoundedRect(ctx, 14, cy, w - 28, cardH, 10);
        ctx.fillStyle = '#FAF6EE';
        ctx.fill();
        ctx.strokeStyle = PALETTE.gold;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.font = `bold 15px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText(
          `【${idm.name}】 需在场：${idm.requiredHanzi.join(' + ')}`,
          24,
          cy + cardH * 0.22,
          w - 48
        );

        ctx.font = `bold 12px sans-serif`;
        ctx.fillStyle = PALETTE.cinnabar;
        ctx.fillText(
          `威力：${idm.atkScalePercent}%全队总攻 + ${idm.flatBaseDmg}×关卡固伤 | 冷却 ${idm.cooldownSec}s | 必中+35%穿甲`,
          24,
          cy + cardH * 0.48,
          w - 48
        );

        ctx.font = `bold 11px ${SERIF_FONT}`;
        ctx.fillStyle = elem.color;
        ctx.fillText(idm.counterTip, 24, cy + cardH * 0.7, w - 48);

        ctx.font = `11px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.fillText(idm.desc, 24, cy + cardH * 0.88, w - 48);
      });
    } else if (this.codexTab === 'basic') {
      const cardH = Math.min(72, Math.floor((availH - 42) / 8));
      BASIC_CHARS.forEach((c, idx) => {
        const elem = ELEMENT_META[c.element];
        const cy = startY + idx * (cardH + 5);

        drawRoundedRect(ctx, 14, cy, w - 28, cardH, 8);
        ctx.fillStyle = '#FAF6EE';
        ctx.fill();
        ctx.strokeStyle = PALETTE.boardLine;
        ctx.lineWidth = 1;
        ctx.stroke();

        const iconSz = Math.min(46, cardH - 8);
        const surf = this.tileCache.getTileSurface(c.key, 1, iconSz);
        ctx.drawImage(surf, 20, cy + (cardH - iconSz) / 2, iconSz, iconSz);

        const tx = 26 + iconSz;
        ctx.textAlign = 'left';
        ctx.font = `bold 13px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        const atk1 = getCharPanelAtk(c.key, 1);
        const atk6 = getCharPanelAtk(c.key, 6);
        const statLine =
          c.key === 'zhen'
            ? '十字4格友军：攻速+35% · 伤害+25% · 暴击+8%'
            : c.key === 'ju'
              ? 'Lv.1→6每3秒产灵：4 → 10 → 24 → 56 → 130 → 300'
              : `Lv.1攻 ${atk1} → Lv.6攻 ${atk6} | 暴 ${Math.round(c.critRate * 100)}% | 穿甲 ${Math.round(c.armorPen * 100)}%`;

        ctx.fillText(`【${c.hanzi}】${c.roleLabel}`, tx, cy + cardH * 0.3, w - tx - 18);
        ctx.font = `bold 11px sans-serif`;
        ctx.fillStyle = elem.color;
        ctx.fillText(statLine, tx, cy + cardH * 0.68, w - tx - 18);
      });
    } else {
      // Tab 4：五灵相克环 & 10关/50关/100关 Boss 弱点总表
      drawRoundedRect(ctx, 14, startY, w - 28, 108, 10);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText('【五灵循环相克法则】克制伤害 +50%+破甲 · 被克伤害 -25%', w / 2, startY + 24, w - 44);

      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(
        '【金(剑/御)】克【风】 → 【风】克【雷】 → 【雷(诛)】克【冰】',
        w / 2,
        startY + 54,
        w - 40
      );
      ctx.fillText(
        '→ 【冰(劫)】克【火】 → 【火(焚/炼)】克【金(重甲)】',
        w / 2,
        startY + 82,
        w - 40
      );

      const bossList: Array<{
        sprite: 'boss_bear' | 'boss_fox' | 'boss_tortoise' | 'boss_tiger' | 'boss_demon50' | 'boss_emperor100';
        title: string;
        weak: string;
        traits: string;
      }> = [
        {
          sprite: 'boss_bear',
          title: '10/60关妖将 · 黑风裂山熊妖 [风属]',
          weak: '弱【金】(剑/御/万剑归宗) +50%伤',
          traits: '厚皮28甲 · 轻微闪避8%'
        },
        {
          sprite: 'boss_fox',
          title: '20/70关妖将 · 九尾幻月妖狐 [冰属]',
          weak: '弱【雷】(雷/诛/点石成金) 必中破闪+50%伤!',
          traits: '高闪避28% · 幻月微回血'
        },
        {
          sprite: 'boss_tortoise',
          title: '30/80关妖将 · 玄冥重甲魔龟 [金属]',
          weak: '弱【火】(火/焚/炼) 融甲+50%伤!',
          traits: '超高玄铁重甲75 · 抗普攻'
        },
        {
          sprite: 'boss_tiger',
          title: '40/90关妖将 · 雷牙插翼穷奇 [雷属]',
          weak: '弱【风】(风/御) 穿透+50%伤',
          traits: '疾速突袭 · 闪避18% · 护甲36'
        },
        {
          sprite: 'boss_demon50',
          title: '第50关大Boss · 赤焰焚天魔尊 [火属]',
          weak: '弱【冰】(冰/劫/冰火两重) +50%伤且封死回血!',
          traits: '赤甲50 · 闪避12% · 业火回血(击败送道字+2灵笔)'
        },
        {
          sprite: 'boss_emperor100',
          title: '第100关终极大Boss · 九幽太古妖皇 [冰属]',
          weak: '弱【雷】(诛仙雷剑/天雷) 必中斩首+50%伤!',
          traits: '帝威65甲 · 闪避18% · 太古回血(击败百劫飞升!)'
        }
      ];

      const bStartY = startY + 118;
      const bCardH = Math.min(68, Math.floor((availH - 124) / 6));
      bossList.forEach((b, idx) => {
        const by = bStartY + idx * (bCardH + 4);
        drawRoundedRect(ctx, 14, by, w - 28, bCardH, 8);
        ctx.fillStyle = idx >= 4 ? '#FFF5F2' : '#FAF6EE';
        ctx.fill();
        ctx.strokeStyle = idx >= 4 ? PALETTE.cinnabar : PALETTE.boardLine;
        ctx.lineWidth = idx >= 4 ? 1.5 : 1;
        ctx.stroke();

        const bImg = this.assets.get(b.sprite);
        const bSz = Math.min(48, bCardH - 8);
        if (bImg && bImg.width) {
          ctx.drawImage(bImg, 20, by + (bCardH - bSz) / 2, bSz, bSz);
        }

        const tx = 28 + bSz;
        ctx.textAlign = 'left';
        ctx.font = `bold 12px ${SERIF_FONT}`;
        ctx.fillStyle = idx >= 4 ? PALETTE.cinnabarDark : PALETTE.inkChar;
        ctx.fillText(b.title, tx, by + bCardH * 0.28, w - tx - 18);

        ctx.font = `bold 11px ${SERIF_FONT}`;
        ctx.fillStyle = '#B45309';
        ctx.fillText(b.weak, tx, by + bCardH * 0.56, w - tx - 18);

        ctx.font = `10px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.fillText(`词条：${b.traits}`, tx, by + bCardH * 0.82, w - tx - 18);
      });
    }

    ctx.restore();
  }

  // ==================== 4. 宗门灵根与仙途道号页 ====================
  private renderTalentsScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);
    this.renderSubpageHeader(ctx, w, '宗门灵根 · 永久道基', `可用修为：${this.save.data.cultivation}`);

    const startY = 122;
    const cardH = 102;
    const gap = 14;

    SECT_TALENTS.forEach((def, idx) => {
      const cy = startY + idx * (cardH + gap);
      const lv = this.save.data.talents[def.id] ?? 0;
      const isMax = lv >= def.maxLevel;
      const cost = this.save.getTalentUpgradeCost(def);
      const canBuy = !isMax && this.save.data.cultivation >= cost;

      drawRoundedRect(ctx, 18, cy, w - 36, cardH, 12);
      ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const surf = this.tileCache.getTileSurface(
        def.id === 'jianxin'
          ? 'jian'
          : def.id === 'juling'
            ? 'ju'
            : def.id === 'hulu'
              ? 'dun'
              : 'wildcard_dao',
        Math.min(6, Math.max(1, Math.ceil((lv + 1) / 2))),
        66
      );
      ctx.drawImage(surf, 30, cy + 18, 66, 66);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 17px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(`${def.name}  Lv.${lv}/${def.maxLevel}`, 108, cy + 34);

      ctx.font = `13px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(def.descPerLevel, 108, cy + 64);

      const btnW = 92;
      const btnH = 42;
      const bx = w - 30 - btnW;
      const by = cy + (cardH - btnH) / 2;
      drawRoundedRect(ctx, bx, by, btnW, btnH, 10);
      ctx.fillStyle = isMax ? PALETTE.boardSlotLocked : canBuy ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = canBuy ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(isMax ? '已圆满' : `${cost} 修为`, bx + btnW / 2, by + btnH / 2);

      this.registerButton(`up_talent_${def.id}`, bx, by, btnW, btnH, () => {
        if (this.save.upgradeTalent(def.id)) {
          this.sound.playMerge(false);
          this.showToast(`【${def.name}】晋升至 Lv.${this.save.data.talents[def.id]}`);
        } else if (!isMax) {
          this.showToast('修为不足，闯关结算或每日首登可获修为');
        }
      });
    });
  }

  private renderAchievementsScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);
    this.renderSubpageHeader(
      ctx,
      w,
      '仙途境界 · 敕封道号',
      `累计护炉 ${this.save.data.totalRuns} 局 · 最高第 ${this.save.data.bestWave} / 100 关`
    );

    REALM_TITLES.forEach((r, idx) => {
      const y = 126 + idx * 78;
      const unlocked = this.save.data.bestWave >= r.minWave;

      drawRoundedRect(ctx, 20, y, w - 40, 66, 12);
      ctx.fillStyle = unlocked ? 'rgba(243, 237, 226, 0.95)' : 'rgba(221, 209, 188, 0.55)';
      ctx.fill();
      ctx.strokeStyle = unlocked ? PALETTE.gold : PALETTE.boardLine;
      ctx.lineWidth = unlocked ? 1.8 : 1;
      ctx.stroke();

      drawRoundedRect(ctx, 32, y + 14, 52, 38, 8);
      ctx.fillStyle = unlocked ? PALETTE.cinnabar : PALETTE.inkSubtle;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(r.badge, 58, y + 33);

      ctx.textAlign = 'left';
      ctx.font = `bold 16px ${SERIF_FONT}`;
      ctx.fillStyle = unlocked ? PALETTE.inkChar : PALETTE.inkMuted;
      ctx.fillText(r.title, 98, y + 24);

      ctx.font = `12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(
        r.minWave === 0 ? '初入仙门即授道号' : `达成条件：镇守突破第 ${r.minWave} 关`,
        98,
        y + 46
      );
    });
  }

  private renderSubpageHeader(
    ctx: CanvasRenderingContext2D,
    w: number,
    title: string,
    sub: string
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(243, 237, 226, 0.92)';
    ctx.fillRect(0, 0, w, 98);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.beginPath();
    ctx.moveTo(0, 98);
    ctx.lineTo(w, 98);
    ctx.stroke();

    drawRoundedRect(ctx, 16, 22, 64, 36, 9);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('◀ 归宗', 48, 40);
    this.registerButton('btn_back_home', 16, 22, 64, 36, () => {
      this.sound.playClick();
      this.screen = 'home';
    });

    ctx.font = `28px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(title, w / 2 + 18, 38);

    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(sub, w / 2 + 18, 72);
    ctx.restore();
  }

  // ==================== 5. 战斗弹窗 ====================
  private renderRelicModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const choices = this.session.pendingRelicChoices!;
    this.drawModalBackdrop(ctx, w, h);

    const mw = w - 34;
    const mh = 420;
    const mx = 17;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '天降仙缘 · 择一心法');

    choices.forEach((rel, idx) => {
      const cy = my + 86 + idx * 102;
      drawRoundedRect(ctx, mx + 16, cy, mw - 32, 88, 10);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = rel.rarity === '仙' ? PALETTE.cinnabar : PALETTE.gold;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      drawRoundedRect(ctx, mx + 26, cy + 14, 34, 24, 6);
      ctx.fillStyle = rel.rarity === '仙' ? PALETTE.cinnabar : PALETTE.gold;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(`${rel.rarity}缘`, mx + 43, cy + 26);

      ctx.textAlign = 'left';
      ctx.font = `bold 16px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(rel.name, mx + 68, cy + 26);

      ctx.font = `12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      this.wrapText(ctx, rel.desc, mx + 26, cy + 54, mw - 52, 17);

      this.registerButton(`relic_${rel.id}`, mx + 16, cy, mw - 32, 88, () => {
        this.session.chooseRelic(rel);
      });
    });

    if (this.adManager.isEnabled()) {
      const adBtnY = my + mh - 46;
      drawRoundedRect(ctx, mx + 50, adBtnY, mw - 100, 36, 18);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText('观仙影 · 三道仙缘全收', w / 2, adBtnY + 18);
      this.registerButton('ad_relic_all', mx + 50, adBtnY, mw - 100, 36, () => {
        this.adManager.reward('RELIC_TAKE_ALL', () => {
          for (const r of choices) this.session.chooseRelic(r);
        });
      });
    }
  }

  private renderBrushModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const keys = this.session.brushChoices!;
    this.drawModalBackdrop(ctx, w, h);

    const mw = w - 36;
    const mh = 290;
    const mx = 18;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '朱砂灵笔 · 定向点化');

    ctx.textAlign = 'center';
    ctx.font = `13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('已为你优先推演可合成/醒神通的吉字，择一落笔：', w / 2, my + 78);

    const cardW = (mw - 52) / 3;
    const cardY = my + 104;
    const tier = this.session.brushTargetCell?.tile?.tier ?? 1;

    keys.forEach((k, idx) => {
      const cx = mx + 16 + idx * (cardW + 10);
      drawRoundedRect(ctx, cx, cardY, cardW, 118, 10);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const surf = this.tileCache.getTileSurface(k, tier, 64);
      ctx.drawImage(surf, cx + (cardW - 64) / 2, cardY + 12, 64, 64);

      const cfg = ALL_CHARS_MAP[k];
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(cfg?.roleLabel ?? '', cx + cardW / 2, cardY + 96, cardW - 8);

      this.registerButton(`brush_pick_${k}`, cx, cardY, cardW, 118, () => {
        this.session.applyBrushChoice(k);
        this.showToast(`灵笔改命：化为 Lv.${tier}【${cfg?.hanzi}】！`);
      });
    });

    const cancelY = my + mh - 46;
    drawRoundedRect(ctx, w / 2 - 54, cancelY, 108, 32, 16);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('收笔取消', w / 2, cancelY + 16);
    this.registerButton('brush_cancel', w / 2 - 54, cancelY, 108, 32, () => {
      this.session.brushTargetCell = null;
      this.session.brushChoices = null;
    });
  }

  private renderPauseModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawModalBackdrop(ctx, w, h);
    const mw = w - 64;
    const mh = 314;
    const mx = 32;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '丹阵暂歇');

    const b1Y = my + 82;
    this.drawPlaqueButton(ctx, 'primary', mx + 24, b1Y, mw - 48, 52, '继续护炉', '重返演武场');
    this.registerButton('pause_resume', mx + 24, b1Y, mw - 48, 52, () => {
      this.sound.playClick();
      this.session.paused = false;
    });

    const b2Y = b1Y + 64;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      mx + 24,
      b2Y,
      mw - 48,
      48,
      '重温新手教学',
      '从头演练合成与五行融合'
    );
    this.registerButton('pause_replay_tut', mx + 24, b2Y, mw - 48, 48, () => {
      this.sound.playClick();
      this.session.startNewRun('defense', true);
    });

    const b3Y = b2Y + 60;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      mx + 24,
      b3Y,
      mw - 48,
      48,
      '保存归宗',
      '保留当前关卡进度返回山门'
    );
    this.registerButton('pause_exit', mx + 24, b3Y, mw - 48, 48, () => {
      this.sound.playClick();
      this.save.saveBattleSnapshot(this.session.exportSnapshot());
      this.session.paused = false;
      this.screen = 'home';
    });
  }

  /** 首次游玩 4 步手把手交互式仙师指点引导层 */
  private renderTutorialOverlay(ctx: CanvasRenderingContext2D, w: number, _h: number): void {
    const step = this.session.tutorialStep;
    if (step <= 0) return;

    ctx.save();
    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 5.5);

    // 1. 演武场上方绘制【仙师传道卷轴卡片】（不挡下方棋盘与按钮操作！）
    const cardX = 14;
    const cardY = this.arenaRect.y + 6;
    const cardW = w - 28;
    const cardH = step === 4 ? 148 : 96;

    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 12);
    ctx.fillStyle = 'rgba(250, 246, 238, 0.96)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cinnabar;
    ctx.lineWidth = 2;
    ctx.stroke();

    drawRoundedRect(ctx, cardX + 4, cardY + 4, cardW - 8, cardH - 8, 9);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1;
    ctx.stroke();

    // 右上角【跳过指引】小按钮
    const skipW = 64;
    const skipH = 24;
    const skipX = cardX + cardW - skipW - 10;
    const skipY = cardY + 9;
    drawRoundedRect(ctx, skipX, skipY, skipW, skipH, 12);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('跳过指引', skipX + skipW / 2, skipY + skipH / 2);
    this.registerButton('tut_skip', skipX, skipY, skipW, skipH, () => {
      this.session.completeTutorial(true);
      this.showToast('已结束新手引导，祝道友武运昌隆！');
    });

    const stepTitles: Record<number, string> = {
      1: '仙师指点 (1/4) · 聚灵唤字',
      2: '仙师指点 (2/4) · 同字升阶',
      3: '仙师指点 (3/4) · 五行跨字融宝',
      4: '仙师指点 (4/4) · 破局三大秘诀'
    };

    ctx.textAlign = 'left';
    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(stepTitles[step] ?? '', cardX + 14, cardY + 21);

    ctx.font = `12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;

    if (step === 1) {
      this.wrapText(
        ctx,
        '初入山门，请点击下方闪烁的红色牌匾【聚灵抽字】，消耗灵石在八卦阵中唤出护宗玉字！',
        cardX + 14,
        cardY + 46,
        cardW - 28,
        18
      );

      // 高亮呼吸框围绕【聚灵抽字】按钮 + 动态箭头
      const sr = this.summonRect;
      drawRoundedRect(ctx, sr.x - 4, sr.y - 4, sr.w + 8, sr.h + 8, 14);
      ctx.strokeStyle = PALETTE.goldBright;
      ctx.lineWidth = 3 + pulse * 2;
      ctx.stroke();

      const bob = Math.sin(this.animTime * 6) * 5;
      ctx.textAlign = 'center';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText('▼ 点击此处唤出玉字 ▼', sr.x + sr.w / 2, sr.y - 14 + bob);
    } else if (step === 2) {
      this.wrapText(
        ctx,
        '按住一枚【Lv.1 剑】拖到另一枚同级【剑】上（或点右上方一键合凡），即可二合升至 Lv.2 灵品（战力翻 2.4 倍）！',
        cardX + 14,
        cardY + 46,
        cardW - 28,
        18
      );

      const jianCells = this.session.board.cells.filter(
        (c) => c.tile && c.tile.charKey === 'jian' && c.tile.tier === 1
      );
      if (jianCells.length >= 2) {
        this.drawCellGuideArrow(ctx, jianCells[1], jianCells[0], '#D97706', '拖合升 Lv.2');
      }
    } else if (step === 3) {
      this.wrapText(
        ctx,
        '本门核心绝学！将两枚 Lv.2 同级异字【剑】与【雷】拖到一起，可直接跨字融合为绝世神字【诛·诛仙雷剑】（必中+斩首Boss）！',
        cardX + 14,
        cardY + 46,
        cardW - 28,
        18
      );

      const jian2 = this.session.board.cells.find(
        (c) => c.tile && c.tile.charKey === 'jian' && c.tile.tier >= 2
      );
      const lei2 = this.session.board.cells.find(
        (c) => c.tile && c.tile.charKey === 'lei' && c.tile.tier >= 2
      );
      if (jian2 && lei2) {
        this.drawCellGuideArrow(ctx, lei2, jian2, PALETTE.cinnabar, '跨字融【诛仙雷剑】!');
      }
    } else if (step === 4) {
      ctx.font = `11.5px ${SERIF_FONT}`;
      ctx.fillText('① 废字拖入右下【熔炉】返80%灵石，满5次送万能升阶【道】字；', cardX + 14, cardY + 45, cardW - 28);
      ctx.fillText('② 凑齐指定四字自动放全屏神通，左下【灵笔】可定向三选一改字；', cardX + 14, cardY + 65, cardW - 28);
      ctx.fillText('③ 五灵相克(+50%伤)，随时点左下【属性速查】看配方与妖王弱点！', cardX + 14, cardY + 85, cardW - 28);

      // 高亮左下与右下功能槽
      for (const r of [this.brushBoxRect, this.meltRect]) {
        drawRoundedRect(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 13);
        ctx.strokeStyle = PALETTE.goldBright;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // 出师领奖按钮
      const okW = 228;
      const okH = 34;
      const okX = (w - okW) / 2;
      const okY = cardY + cardH - okH - 10;
      drawRoundedRect(ctx, okX, okY, okW, okH, 17);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
      ctx.strokeStyle = PALETTE.goldBright;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText('领悟出师 · 领 40 灵石开战！', w / 2, okY + okH / 2);
      this.registerButton('tut_finish', okX, okY, okW, okH, () => {
        this.session.completeTutorial(true);
      });
    }

    ctx.restore();
  }

  private drawCellGuideArrow(
    ctx: CanvasRenderingContext2D,
    fromCell: BoardCell,
    toCell: BoardCell,
    color: string,
    label: string
  ): void {
    const cellSz = this.boardRect.w / 5;
    const fx = this.boardRect.x + (fromCell.col + 0.5) * cellSz;
    const fy = this.boardRect.y + (fromCell.row + 0.5) * cellSz;
    const tx = this.boardRect.x + (toCell.col + 0.5) * cellSz;
    const ty = this.boardRect.y + (toCell.row + 0.5) * cellSz;

    ctx.save();
    for (const c of [fromCell, toCell]) {
      const cx = this.boardRect.x + c.col * cellSz + 2;
      const cy = this.boardRect.y + c.row * cellSz + 2;
      drawRoundedRect(ctx, cx, cy, cellSz - 4, cellSz - 4, 10);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    const midX = (fx + tx) / 2;
    const midY = Math.min(fy, ty) - 34;

    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -this.animTime * 28;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 12);
    ctx.quadraticCurveTo(midX, midY, tx, ty - 12);
    ctx.stroke();
    ctx.setLineDash([]);

    // 终点小三角箭头
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 6);
    ctx.lineTo(tx - 6, ty - 16);
    ctx.lineTo(tx + 6, ty - 16);
    ctx.closePath();
    ctx.fill();

    // 弧顶提示小胶囊
    const lw = label.length * 12 + 18;
    drawRoundedRect(ctx, midX - lw / 2, midY - 22, lw, 20, 10);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(label, midX, midY - 12);
    ctx.restore();
  }

  private renderSettlementModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawModalBackdrop(ctx, w, h);
    const mw = w - 34;
    const mh = 390;
    const mx = 17;
    const my = (h - mh) / 2;
    this.drawScrollPanel(
      ctx,
      mx,
      my,
      mw,
      mh,
      this.session.victory ? '百劫飞升 · 功德圆满' : '渡劫战报 · 道基永存'
    );

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `48px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(`镇守第 ${this.session.wave} 关`, w / 2, my + 104);

    ctx.font = `bold 15px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`结算获赠修为：+${this.session.earnedCultivation}`, w / 2, my + 148);

    ctx.font = `13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(this.session.endSummaryText, w / 2, my + 176);

    if (this.session.almostIdiomHint) {
      drawRoundedRect(ctx, mx + 20, my + 196, mw - 40, 32, 8);
      ctx.fillStyle = 'rgba(201, 138, 43, 0.16)';
      ctx.fill();
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabarDark;
      ctx.fillText(this.session.almostIdiomHint, w / 2, my + 212);
    }

    let btnY = my + 244;
    if (this.session.victory && !this.session.endlessMode) {
      this.drawPlaqueButton(
        ctx,
        'primary',
        mx + 24,
        btnY,
        mw - 48,
        52,
        '踏入无尽仙劫',
        '保留当前神阵冲击第 101+ 关'
      );
      this.registerButton('end_go_endless', mx + 24, btnY, mw - 48, 52, () => {
        this.sound.playUltimateChord();
        this.session.enterEndlessAfterVictory();
      });
      btnY += 60;
    } else {
      this.drawPlaqueButton(
        ctx,
        'primary',
        mx + 24,
        btnY,
        mw - 48,
        52,
        '重整丹阵 · 再战',
        '携新修为再度下山'
      );
      this.registerButton('end_retry', mx + 24, btnY, mw - 48, 52, () => {
        this.sound.playUltimateChord();
        this.session.startNewRun(this.session.mode);
      });
      btnY += 60;
    }

    const halfW = (mw - 58) / 2;
    this.drawPlaqueButton(ctx, 'secondary', mx + 24, btnY, halfW, 48, '题词传书', '生成水墨战报');
    this.registerButton('end_share_poster', mx + 24, btnY, halfW, 48, () => {
      this.sound.playClick();
      this.shareBattleReport();
    });

    const backX = mx + 24 + halfW + 10;
    this.drawPlaqueButton(ctx, 'secondary', backX, btnY, halfW, 48, '归返山门', '升级宗门灵根');
    this.registerButton('end_back_home', backX, btnY, halfW, 48, () => {
      this.sound.playClick();
      this.screen = 'home';
    });
  }

  // ==================== 6. 通用绘制与输入交互 ====================
  private drawFullBackground(
    ctx: CanvasRenderingContext2D,
    key: 'bg_home' | 'bg_battle' | 'bg_pvp',
    w: number,
    h: number
  ): void {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, PALETTE.paperLight);
    grad.addColorStop(1, PALETTE.paperWarm);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const img = this.assets.get(key);
    if (img && img.width && img.height) {
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }
  }

  private drawPlaqueButton(
    ctx: CanvasRenderingContext2D,
    variant: 'primary' | 'secondary',
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    subtitle?: string
  ): void {
    ctx.save();
    const img = this.assets.get(variant === 'primary' ? 'btn_primary' : 'btn_secondary');
    if (img && img.width) {
      ctx.drawImage(img, x, y, w, h);
    } else {
      drawRoundedRect(ctx, x, y, w, h, 12);
      ctx.fillStyle = variant === 'primary' ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isPrimary = variant === 'primary';
    const safeMaxW = w * (isPrimary ? 0.68 : 0.8);
    const mainFont = Math.min(Math.round(h * (subtitle ? 0.36 : 0.46)), 25);

    ctx.font = `${mainFont}px ${BRUSH_FONT}`;
    if (isPrimary) {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(90, 17, 14, 0.72)';
      ctx.strokeText(title, x + w / 2, y + h * (subtitle ? 0.39 : 0.51), safeMaxW);
      ctx.fillStyle = '#FFF8EC';
    } else {
      ctx.fillStyle = PALETTE.inkChar;
    }
    ctx.fillText(title, x + w / 2, y + h * (subtitle ? 0.39 : 0.51), safeMaxW);

    if (subtitle) {
      ctx.font = `bold ${Math.min(12, Math.max(10, Math.round(h * 0.155)))}px ${SERIF_FONT}`;
      ctx.fillStyle = isPrimary ? '#FCE6B4' : PALETTE.inkMuted;
      ctx.fillText(subtitle, x + w / 2, y + h * 0.66, safeMaxW);
    }
    ctx.restore();
  }

  private drawModalBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = 'rgba(24, 20, 17, 0.58)';
    ctx.fillRect(0, 0, w, h);
  }

  private drawScrollPanel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string
  ): void {
    drawRoundedRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = PALETTE.paperLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawRoundedRect(ctx, x + 6, y + 6, w - 12, h - 12, 10);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1;
    ctx.stroke();

    const orn = this.assets.get('scroll_ornament');
    if (orn) {
      ctx.drawImage(orn, x + (w - 220) / 2, y - 14, 220, 52);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `28px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(title, x + w / 2, y + 48);
  }

  private wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ): void {
    let line = '';
    let curY = y;
    for (const ch of text) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxWidth && line.length > 0) {
        ctx.fillText(line, x, curY);
        line = ch;
        curY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, curY);
  }

  private async shareBattleReport(): Promise<void> {
    if (!FEATURE_FLAGS.enableShare) return;
    const posterCanvas = this.posterRenderer.renderPoster(this.session, this.save.data.bestWave);
    const title =
      this.session.mode === 'daily_seed'
        ? `今日渡劫我守到第 ${this.session.wave} 关，同样的字牌你能过几关？`
        : `五灵成阵！我在《汉字修仙》镇守至第 ${this.session.wave} 关！`;
    await this.platform.shareContent({
      title,
      query: `mode=${this.session.mode}`,
      posterCanvas
    });
    this.save.data.totalShares += 1;
    this.save.persist();
    this.telemetry.track('share_and_retention', {
      scene: 'settlement_poster',
      wave: this.session.wave
    });
    this.showToast(
      this.platform.platformName === 'web'
        ? '已为你导出高清宋代水墨渡劫战报图！'
        : '已唤起道友传书分享'
    );
  }

  private async shareCurrentHonor(): Promise<void> {
    if (!FEATURE_FLAGS.enableShare) return;
    const realm = getRealmByBestWave(this.save.data.bestWave);
    await this.platform.shareContent({
      title: `吾已修成【${realm.title}】，邀道友共闯百关天劫！`
    });
    this.telemetry.track('share_and_retention', {
      scene: 'home_invite',
      bestWave: this.save.data.bestWave
    });
    this.showToast(
      this.platform.platformName === 'web'
        ? '邀友口令已复制，可发送给好友同修！'
        : '已唤起道友传书'
    );
  }

  private registerButton(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    onClick: () => void
  ): void {
    this.hitButtons.push({ id, x, y, w, h, onClick });
  }

  handlePointerDown(px: number, py: number): void {
    const modalBlocking =
      this.screen === 'battle' &&
      Boolean(
        this.session.pendingRelicChoices ||
          this.session.brushChoices ||
          this.inBattleGuideOpen ||
          this.session.paused ||
          this.session.runEnded
      );

    if (this.screen === 'battle' && !modalBlocking) {
      const cell = this.hitTestBoardCell(px, py);
      if (cell && cell.unlocked && cell.tile) {
        this.session.inspectedCell = cell;
        if (this.session.selectingBrushTarget) {
          if (!this.session.openBrushOnCell(cell)) {
            this.showToast('万能【道】字无需改写，请选择其他基础字块');
          }
          return;
        }
        this.draggingCell = cell;
        this.dragStartPos = { x: px, y: py };
        this.dragX = px;
        this.dragY = py;
        this.hoverCell = cell;
        this.hoverMelt = false;
        return;
      }
    }

    for (let i = this.hitButtons.length - 1; i >= 0; i--) {
      const b = this.hitButtons[i];
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
        b.onClick();
        return;
      }
    }
  }

  handlePointerMove(px: number, py: number): void {
    if (!this.draggingCell) return;
    this.dragX = px;
    this.dragY = py;
    this.hoverCell = this.hitTestBoardCell(px, py);
    this.hoverMelt = this.isInsideRect(px, py, this.meltRect);
  }

  handlePointerUp(px: number, py: number): void {
    if (!this.draggingCell) return;
    const from = this.draggingCell;
    this.draggingCell = null;
    this.hoverCell = null;

    // 轻点未拖动：仅选中该字块在上方属性栏查看完整实时面板
    if (Math.hypot(px - this.dragStartPos.x, py - this.dragStartPos.y) < 8) {
      this.hoverMelt = false;
      this.session.inspectedCell = from;
      this.sound.playClick();
      return;
    }

    if (this.isInsideRect(px, py, this.meltRect)) {
      this.hoverMelt = false;
      if (this.session.meltCellTile(from)) {
        this.platform.vibrateShort('light');
      }
      return;
    }

    this.hoverMelt = false;
    const to = this.hitTestBoardCell(px, py);
    if (to && to.unlocked && to !== from) {
      if (this.session.moveOrMergeCell(from, to)) {
        this.platform.vibrateShort('light');
      }
    }
  }

  private hitTestBoardCell(px: number, py: number): BoardCell | null {
    const { x, y, w, h } = this.boardRect;
    if (px < x || px > x + w || py < y || py > y + h) return null;
    const col = Math.floor(((px - x) / w) * 5);
    const row = Math.floor(((py - y) / h) * 5);
    return this.session.board.getCell(row, col) ?? null;
  }

  private isInsideRect(
    px: number,
    py: number,
    r: { x: number; y: number; w: number; h: number }
  ): boolean {
    return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
  }
}
