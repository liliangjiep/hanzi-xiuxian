import { SoundEngine } from '../audio/SoundEngine';
import { BALANCE_CONSTANTS, FEATURE_FLAGS } from '../config/featureFlags';
import { PVP_DIFFICULTIES } from '../config/progressionLimits';
import { BattleSession } from '../core/BattleSession';
import { PvpDuelSession } from '../core/PvpDuelSession';
import { SeededRng } from '../core/rng';
import { SaveSystem } from '../core/SaveSystem';
import { TaihuangSession } from '../core/TaihuangSession';
import { Telemetry } from '../core/Telemetry';
import { AppScreen, BoardCell, EnemyUnit } from '../core/types';
import {
  ALL_CHARS_MAP,
  BASIC_CHARS,
  FUSION_CHARS,
  FUSION_RECIPES,
  getCharPanelAtk,
  isFusionRecipeUnlocked,
  SECRET_UNLOCK_CHARS
} from '../data/chars';
import { ELEMENT_META, getWeaknessHint } from '../data/elements';
import { IDIOMS } from '../data/idioms';
import {
  buildLeaderboard,
  getRegionOption,
  LeaderboardScope,
  LeaderboardTab,
  REGIONS
} from '../data/leaderboard';
import { formatCompactNum, PALETTE, TIER_STYLES } from '../data/palette';
import { getPvpArenaConfig, PVP_ARENAS } from '../data/pvpArenas';
import { SHOP_ITEMS } from '../data/shop';
import {
  getSpellCooldownSec,
  getSpellUpgradeCost,
  IMMORTAL_SPELLS,
  resolveSpellEvolution
} from '../data/spells';
import {
  getRealmAvatarPower,
  getRealmStage,
  REALM_STAGES,
  SECT_TALENTS,
  SEVEN_DAY_REWARDS,
  TalentCategory
} from '../data/talents';
import { CODEX_BOSS_ROSTER } from '../data/waves';
import { AdManager } from '../platform/AdManager';
import { CloudRankPeer, IPlatformAdapter } from '../platform/IPlatformAdapter';
import { AssetLoader, getCharFigurineKey } from './AssetLoader';
import { EffectSystem } from './EffectSystem';
import { ExtraModesRenderer } from './ExtraModesRenderer';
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

export interface SafeAreaInsets {
  top: number;
  bottom: number;
  capsuleLeft: number;
  capsuleBottom: number;
}

type CodexTab = 'fusion' | 'secret' | 'basic' | 'idiom' | 'counter_boss';
type RealmEraTab = 'mortal' | 'immortal' | 'spells';

export class GameAppRenderer {
  public screen: AppScreen = 'home';
  private hitButtons: HitButton[] = [];
  private animTime = 0;
  private toastText = '';
  private toastTimer = 0;
  private pvpPrepModalOpen = false;
  private breakthroughFlashTimer = 0;
  private safeArea: SafeAreaInsets = {
    top: 0,
    bottom: 0,
    capsuleLeft: 9999,
    capsuleBottom: 0
  };

  // 各二级页面分页状态
  private codexTab: CodexTab = 'fusion';
  private codexPage = 0;
  private talentTab: TalentCategory = 'root';
  private realmEraTab: RealmEraTab = 'mortal';
  private rankTab: LeaderboardTab = 'endless';
  private rankScope: LeaderboardScope = 'national';
  private useChapterSkip = true;
  private cloudPeersCache: Record<string, CloudRankPeer[]> = {};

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

  private inBattleGuideOpen = false;

  private readonly tileCache: TileCache;
  private readonly effects = new EffectSystem();
  private readonly posterRenderer: PosterRenderer;
  private readonly pvpSession: PvpDuelSession;
  private readonly taihuangSession: TaihuangSession;
  private readonly extraRenderer: ExtraModesRenderer;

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
    this.pvpSession = new PvpDuelSession(this.save, this.sound);
    this.taihuangSession = new TaihuangSession(this.save, this.sound);
    this.extraRenderer = new ExtraModesRenderer(
      this.platform,
      this.assets,
      this.save,
      this.sound,
      this.adManager,
      this.tileCache,
      this.pvpSession,
      this.taihuangSession,
      () => {
        this.inBattleGuideOpen = false;
        this.screen = 'home';
      },
      () => {
        this.inBattleGuideOpen = true;
      },
      (msg) => this.showToast(msg)
    );

    const loginBonus = this.save.claimDailyLoginBonusIfEligible();
    if (loginBonus > 0) {
      this.showToast(`今日入山修道 · 获赠 ${loginBonus} 修为（右上可领七日仙缘礼）`);
    }
  }

  /** 注入全面屏安全区与微信右上角胶囊避让参数 */
  setSafeArea(insets: SafeAreaInsets): void {
    this.safeArea = { ...insets };
    this.extraRenderer.setSafeArea(insets);
  }

  /** 响应微信真机内存告警，立即清理离屏字块缓存与瞬时特效池 */
  handleMemoryWarning(): void {
    this.tileCache.clear();
    this.effects.clear();
    this.extraRenderer.clearEffects();
  }

  showToast(msg: string, duration = 2.2): void {
    this.toastText = msg;
    this.toastTimer = duration;
  }

  private refreshCloudPeers(tab: LeaderboardTab, scope = this.rankScope): void {
    if (!this.platform.fetchCloudPeers || scope === 'friends') return;
    const todayKey = SeededRng.getTodayKey();
    const regionCode = scope === 'region' ? this.save.data.regionCode : undefined;
    const cacheKey = `${scope}_${regionCode ?? 'all'}_${tab}`;
    void this.platform
      .fetchCloudPeers(tab, todayKey, regionCode)
      .then((peers) => {
        if (Array.isArray(peers) && peers.length > 0) {
          this.cloudPeersCache[cacheKey] = peers;
        }
      })
      .catch(() => {
        // ignore
      });
  }

  update(dt: number): void {
    this.animTime += dt;
    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }
    if (this.breakthroughFlashTimer > 0) {
      this.breakthroughFlashTimer = Math.max(0, this.breakthroughFlashTimer - dt);
    }

    if (this.screen === 'battle') {
      if (!this.inBattleGuideOpen) {
        this.session.update(dt);
      }
      this.effects.consumeEvents(this.session.visualEvents, this.arenaRect, this.boardRect);
      this.effects.update(dt);
    } else if (this.screen === 'pvp_battle' || this.screen === 'taihuang_battle') {
      if (!this.inBattleGuideOpen) {
        this.extraRenderer.update(this.screen, dt);
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.hitButtons = [];
    ctx.save();

    if (this.screen === 'battle' && this.effects.screenShakeTimer > 0) {
      const mag = 4.5 * (this.effects.screenShakeTimer / 0.28);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    if (
      this.screen !== 'battle' &&
      this.screen !== 'pvp_battle' &&
      this.screen !== 'taihuang_battle'
    ) {
      this.sound.setBgmMode('home');
    }

    if (this.screen === 'home') {
      this.renderHomeScreen(ctx, w, h);
    } else if (this.screen === 'battle') {
      this.renderBattleScreen(ctx, w, h);
    } else if (this.screen === 'pvp_battle') {
      this.drawFullBackground(ctx, 'bg_pvp', w, h);
      this.extraRenderer.renderPvpScreen(
        ctx,
        w,
        h,
        this.animTime,
        (id, x, y, bw, bh, cb) => this.registerButton(id, x, y, bw, bh, cb),
        (c, v, x, y, bw, bh, t, s) => this.drawPlaqueButton(c, v, x, y, bw, bh, t, s)
      );
      if (this.inBattleGuideOpen) {
        this.renderCodexScreen(ctx, w, h, true);
      }
    } else if (this.screen === 'taihuang_battle') {
      this.drawFullBackground(ctx, 'bg_battle', w, h);
      this.extraRenderer.renderTaihuangScreen(
        ctx,
        w,
        h,
        this.animTime,
        (id, x, y, bw, bh, cb) => this.registerButton(id, x, y, bw, bh, cb),
        (c, v, x, y, bw, bh, t, s) => this.drawPlaqueButton(c, v, x, y, bw, bh, t, s)
      );
      if (this.inBattleGuideOpen) {
        this.renderCodexScreen(ctx, w, h, true);
      }
    } else if (this.screen === 'shop') {
      this.drawFullBackground(ctx, 'bg_home', w, h);
      this.extraRenderer.renderShopScreen(
        ctx,
        w,
        h,
        (id, x, y, bw, bh, cb) => this.registerButton(id, x, y, bw, bh, cb),
        (c, v, x, y, bw, bh, t, s) => this.drawPlaqueButton(c, v, x, y, bw, bh, t, s)
      );
    } else if (this.screen === 'bounty') {
      this.drawFullBackground(ctx, 'bg_home', w, h);
      this.extraRenderer.renderBountyScreen(
        ctx,
        w,
        h,
        (id, x, y, bw, bh, cb) => this.registerButton(id, x, y, bw, bh, cb)
      );
    } else if (this.screen === 'talents') {
      this.renderTalentsScreen(ctx, w, h);
    } else if (this.screen === 'codex') {
      this.renderCodexScreen(ctx, w, h, false);
    } else if (this.screen === 'achievements') {
      this.renderRealmBreakthroughScreen(ctx, w, h);
    } else if (this.screen === 'signin') {
      this.renderSignInScreen(ctx, w, h);
    } else if (this.screen === 'leaderboard') {
      this.renderLeaderboardScreen(ctx, w, h);
    }

    if (this.toastTimer > 0 && this.toastText) {
      const alpha = Math.min(1, this.toastTimer * 2.5);
      ctx.save();
      ctx.globalAlpha = alpha;
      const tw = Math.min(w - 32, Math.max(210, this.toastText.length * 13.5 + 32));
      const tx = (w - tw) / 2;
      const ty =
        this.screen === 'home' ? h * 0.485 : Math.max(58, this.furnaceCenter.y - 68);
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

    // v4.2 渡劫破境天雷全屏金紫光效
    if (this.breakthroughFlashTimer > 0) {
      const alpha = Math.min(0.65, (this.breakthroughFlashTimer / 1.2) * 0.65);
      ctx.save();
      ctx.fillStyle = `rgba(245, 158, 11, ${alpha * 0.45})`;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = `rgba(124, 58, 237, ${alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.52, 0);
      ctx.lineTo(w * 0.44, h * 0.34);
      ctx.lineTo(w * 0.56, h * 0.52);
      ctx.lineTo(w * 0.48, h * 0.85);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // ==================== 1. 宋代宣纸水墨宗门主页 ====================
  private renderHomeScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);

    const realm = getRealmStage(this.save.data.realmIndex);
    const btCheck = this.save.canBreakthroughNextRealm();
    const canBreakNow = btCheck.hasNext && btCheck.waveMet && btCheck.cultivationMet;
    const topY = Math.max(this.safeArea.top + 6, Math.max(12, h * 0.02));

    // 左上：境界尊号玉牒（点击直达 18 重境界突破页；微信真机自动避让右上胶囊）
    const hasCapsule = this.safeArea.capsuleBottom > 0;
    const realmBoxW = hasCapsule
      ? Math.min(182, Math.max(140, this.safeArea.capsuleLeft - 22))
      : Math.min(182, w - 186);
    drawRoundedRect(ctx, 14, topY, realmBoxW, 40, 20);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.9)';
    ctx.fill();
    ctx.strokeStyle = canBreakNow ? PALETTE.cinnabar : PALETTE.boardLine;
    ctx.lineWidth = canBreakNow ? 1.8 : 1.2;
    ctx.stroke();

    drawRoundedRect(ctx, 20, topY + 6, 44, 28, 12);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(realm.badge, 42, topY + 20);

    ctx.textAlign = 'left';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(realm.title, 70, topY + 14, realmBoxW - 78);
    ctx.font = `bold 11px sans-serif`;
    ctx.fillStyle = canBreakNow ? PALETTE.cinnabar : PALETTE.gold;
    const cloudSynced = this.platform.getCloudStatus?.() === 'synced';
    ctx.fillText(
      canBreakNow
        ? `修为 ${formatCompactNum(this.save.data.cultivation)} · 可渡劫!`
        : `修为：${formatCompactNum(this.save.data.cultivation)}${cloudSynced ? ' · 云档' : ''}`,
      70,
      topY + 29,
      realmBoxW - 78
    );
    if (canBreakNow) {
      ctx.beginPath();
      ctx.arc(14 + realmBoxW - 8, topY + 8, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fill();
    }
    this.registerButton('top_realm_jump', 14, topY, realmBoxW, 40, () => {
      this.sound.playClick();
      this.realmEraTab = this.save.data.realmIndex >= 10 ? 'immortal' : 'mortal';
      this.screen = 'achievements';
    });

    // 右上并列：【悬赏令】 + 【签到礼】 + 【仙乐/静音】（微信真机自动下沉至胶囊按钮正下方，彻底杜绝遮挡）
    const signCanClaim = this.save.canSignToday();
    const bountyReady = this.save.hasUnclaimedBounty();
    const rightBtnY = hasCapsule ? Math.max(topY + 2, this.safeArea.capsuleBottom + 4) : topY + 2;
    const signBtnW = 48;
    const signBtnX = w - 12 - 36 - 5 - signBtnW;
    const bountyBtnW = 48;
    const bountyBtnX = signBtnX - 5 - bountyBtnW;

    drawRoundedRect(ctx, bountyBtnX, rightBtnY, bountyBtnW, 34, 9);
    ctx.fillStyle = bountyReady ? PALETTE.cinnabar : 'rgba(243, 237, 226, 0.9)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `bold 11.5px ${SERIF_FONT}`;
    ctx.fillStyle = bountyReady ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText('悬赏令', bountyBtnX + bountyBtnW / 2, rightBtnY + 17);
    if (bountyReady) {
      ctx.beginPath();
      ctx.arc(bountyBtnX + bountyBtnW - 5, rightBtnY + 5, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FDE68A';
      ctx.fill();
    }
    this.registerButton('btn_open_bounty', bountyBtnX, rightBtnY, bountyBtnW, 34, () => {
      this.sound.playClick();
      this.screen = 'bounty';
    });

    drawRoundedRect(ctx, signBtnX, rightBtnY, signBtnW, 34, 9);
    ctx.fillStyle = signCanClaim ? PALETTE.cinnabar : 'rgba(243, 237, 226, 0.9)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `bold 11.5px ${SERIF_FONT}`;
    ctx.fillStyle = signCanClaim ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText('签到礼', signBtnX + signBtnW / 2, rightBtnY + 17);
    if (signCanClaim) {
      ctx.beginPath();
      ctx.arc(signBtnX + signBtnW - 5, rightBtnY + 5, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FDE68A';
      ctx.fill();
    }
    this.registerButton('btn_open_signin', signBtnX, rightBtnY, signBtnW, 34, () => {
      this.sound.playClick();
      this.screen = 'signin';
    });

    const muteX = w - 48;
    drawRoundedRect(ctx, muteX, rightBtnY, 36, 34, 9);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.9)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 11.5px ${SERIF_FONT}`;
    ctx.fillStyle = this.save.data.muted ? PALETTE.inkSubtle : PALETTE.inkChar;
    ctx.fillText(this.save.data.muted ? '静音' : '仙乐', muteX + 18, rightBtnY + 17);
    this.registerButton('toggle_mute', muteX, rightBtnY, 38, 34, () => {
      this.save.data.muted = !this.save.data.muted;
      this.sound.setMuted(this.save.data.muted);
      this.save.persist();
      if (!this.save.data.muted) this.sound.playClick();
    });

    // 标题与祥云顶饰（确保位于胶囊下方安全区域）
    const orn = this.assets.get('scroll_ornament');
    const titleBaseY = Math.max(h * 0.125, rightBtnY + 42);
    if (orn) {
      const ow = Math.min(w * 0.72, 276);
      const oh = ow * 0.25;
      ctx.drawImage(orn, (w - ow) / 2, titleBaseY - oh * 0.65, ow, oh);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(Math.min(52, w * 0.135))}px ${BRUSH_FONT}`;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(243, 237, 226, 0.95)';
    ctx.strokeText('汉字修仙', w / 2, titleBaseY + 36);
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('汉字修仙', w / 2, titleBaseY + 36);

    const subTagW = Math.min(w - 44, 312);
    const subTagY = titleBaseY + 65;
    drawRoundedRect(ctx, (w - subTagW) / 2, subTagY, subTagW, 23, 11.5);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(182, 155, 114, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `bold 11.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('炼气筑基 · 破界飞升 · 十八重仙途证道祖', w / 2, subTagY + 11.5);

    // 中央青玉护宗丹炉（v4.2 随 18 重境界 4 阶视觉进化：青铜古炉 -> 翡翠青玉炉 -> 紫金八卦仙鼎 -> 鸿蒙九龙圣鼎）
    const centerY = h * 0.382;
    const bobOffset = Math.sin(this.animTime * 2.1) * 4.5;
    const auraRadius = Math.min(w * 0.22, 84);
    const rIdx = this.save.data.realmIndex;
    const furnaceTierColor =
      rIdx >= 10 ? '#F59E0B' : rIdx >= 5 ? '#7C3AED' : rIdx >= 2 ? '#2F9E77' : 'rgba(201, 138, 43, 0.45)';
    const furnaceTierName =
      rIdx >= 10 ? '鸿蒙九龙圣鼎' : rIdx >= 5 ? '紫金八卦仙鼎' : rIdx >= 2 ? '翡翠青玉灵炉' : '青铜古丹炉';

    ctx.save();
    ctx.translate(w / 2, centerY + 12);
    ctx.rotate(this.animTime * (rIdx >= 10 ? 0.52 : 0.28));
    ctx.strokeStyle = furnaceTierColor;
    ctx.lineWidth = rIdx >= 5 ? 2.2 : 1.5;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
    ctx.stroke();
    if (rIdx >= 10) {
      ctx.rotate(-this.animTime * 0.9);
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, auraRadius * 0.84, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();

    const furnaceImg = this.assets.get('furnace_jade');
    const fSize = Math.min(w * 0.38, h * 0.19, 152);
    if (furnaceImg) {
      ctx.drawImage(furnaceImg, (w - fSize) / 2, centerY - fSize / 2 + bobOffset, fSize, fSize);
    }
    const tierTagY = centerY + fSize * 0.46;
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = rIdx >= 10 ? '#B45309' : PALETTE.inkMuted;
    ctx.fillText(`✦ ${furnaceTierName} ✦`, w / 2, tierTagY);

    const chapterStart = this.save.getUnlockedChapterStartWave();
    if (chapterStart > 1) {
      // 允许玩家一键切换“章节直达”或“从第1关重修”（位于丹炉品阶铭牌下方 14px，绝不重叠）
      const swW = 228;
      const swH = 24;
      const swX = (w - swW) / 2;
      const swY = tierTagY + 14;
      drawRoundedRect(ctx, swX, swY, swW, swH, 12);
      ctx.fillStyle = 'rgba(243, 237, 226, 0.9)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabarDark;
      ctx.fillText(
        this.useChapterSkip
          ? `传送阵开启：直达第 ${chapterStart} 关 (点击切回1关)`
          : `当前从第 1 关出发 (点击直达第 ${chapterStart} 关)`,
        w / 2,
        swY + 12
      );
      this.registerButton('toggle_chapter_skip', swX, swY, swW, swH, () => {
        this.sound.playClick();
        this.useChapterSkip = !this.useChapterSkip;
      });
    } else if (this.save.getHighestWaveOverall() > 0) {
      ctx.font = `bold 11.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(
        `最高渡劫：第 ${this.save.getHighestWaveOverall()} 关（满10关开启章节传送阵）`,
        w / 2,
        tierTagY + 20
      );
    }

    const savedSnap = this.save.loadBattleSnapshot();
    if (savedSnap) {
      const resumeW = 204;
      const resumeH = 28;
      const rx = (w - resumeW) / 2;
      const ry = centerY - fSize * 0.62;
      drawRoundedRect(ctx, rx, ry, resumeW, resumeH, 14);
      ctx.fillStyle = 'rgba(47, 158, 119, 0.94)';
      ctx.fill();
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(`继续第 ${savedSnap.wave} 关未竟天劫 ▶`, w / 2, ry + 14);
      this.registerButton('resume_snap', rx, ry, resumeW, resumeH, () => {
        this.sound.playClick();
        this.session.restoreSnapshot(savedSnap);
        this.screen = 'battle';
      });
    }

    // 主模式大按钮：【下山镇妖 · 凡仙主线】
    const targetStartWave = chapterStart > 1 && this.useChapterSkip ? chapterStart : 1;
    const mainBtnW = Math.min(w * 0.82, 326);
    const mainBtnH = Math.round(mainBtnW * 0.285);
    const mainBtnX = (w - mainBtnW) / 2;
    const mainBtnY = h * 0.542;
    this.drawPlaqueButton(
      ctx,
      'primary',
      mainBtnX,
      mainBtnY,
      mainBtnW,
      mainBtnH,
      '下山镇妖',
      targetStartWave > 1
        ? `第 ${targetStartWave} 关携资出发 · 冲击仙界十八境`
        : '凡尘300关飞升 · 仙界1500关证道祖'
    );
    this.registerButton('start_defense', mainBtnX, mainBtnY, mainBtnW, mainBtnH, () => {
      this.sound.playUltimateChord();
      this.session.startNewRun('defense', false, targetStartWave);
      this.screen = 'battle';
    });

    // 双核心冲榜副模式：【万劫无尽榜】 + 【每日渡劫】
    const subGap = 10;
    const row1Y = mainBtnY + mainBtnH + 10;
    const subW = (w - 36 - subGap) / 2;
    const subH = 60;

    const bestEndless = Math.max(this.save.data.bestEndlessWave, this.save.data.bestWave);
    this.drawPlaqueButton(
      ctx,
      'secondary',
      18,
      row1Y,
      subW,
      subH,
      '万劫无尽榜',
      bestEndless > 0 ? `最高 ${bestEndless} 层 · 无限冲榜` : '无限闯关 · 争天骄榜首'
    );
    this.registerButton('start_endless', 18, row1Y, subW, subH, () => {
      this.sound.playUltimateChord();
      this.session.startNewRun('endless_tower', false, 1);
      this.screen = 'battle';
    });

    const todayKey = SeededRng.getTodayKey();
    const todayBest = this.save.data.dailyBestMap[todayKey] ?? 0;
    const rightSubX = 18 + subW + subGap;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      rightSubX,
      row1Y,
      subW,
      subH,
      '每日渡劫',
      todayBest > 0 ? `今日最佳：${todayBest}关` : '全服同题 · 公平擂台'
    );
    this.registerButton('start_daily', rightSubX, row1Y, subW, subH, () => {
      this.sound.playUltimateChord();
      this.session.startNewRun('daily_seed', false, 1);
      this.screen = 'battle';
    });

    // 三模式矩阵全面启用：【万仙个人论道】 & 【太荒九曲塔防】
    const row2Y = row1Y + subH + 8;
    const miniH = 54;
    const curArena = getPvpArenaConfig(this.save.data.selectedArenaId);
    const curPvpDiff = this.save.getPvpDifficultyConfig();
    this.drawPlaqueButton(
      ctx,
      'secondary',
      18,
      row2Y,
      subW,
      miniH,
      '万仙论道 1v1',
      `第${this.save.data.pvpStage}阶 · ${curPvpDiff.name}·${curArena.name.slice(0, 3)}`
    );
    this.registerButton('mode_pvp_start', 18, row2Y, subW, miniH, () => {
      this.sound.playClick();
      this.pvpPrepModalOpen = true;
    });

    const thStage = this.save.data.taihuangStage;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      rightSubX,
      row2Y,
      subW,
      miniH,
      '太荒九曲阵',
      `第 ${thStage}/1500 关 · 盘山塔防`
    );
    this.registerButton('mode_taihuang_start', rightSubX, row2Y, subW, miniH, () => {
      this.sound.playUltimateChord();
      this.taihuangSession.startRun();
      this.screen = 'taihuang_battle';
    });

    // 底部 5 大核心长留导航玉印：永久道基 | 万宝仙阁 | 仙途境界 | 天骄排行 | 属性图鉴
    const homeBottomSafe = Math.max(this.safeArea.bottom, 10);
    const navH = 50;
    const navY = h - homeBottomSafe - navH - 22;
    const navGap = 6;
    const navW = (w - 28 - navGap * 4) / 5;
    const canUpgradeAny = SECT_TALENTS.some((t) => {
      if (this.save.data.realmIndex < t.unlockRealmIndex) return false;
      const lv = this.save.data.talents[t.id] ?? 0;
      const cap = this.save.getEffectiveTalentCap(t);
      return lv < cap && this.save.data.cultivation >= this.save.getTalentUpgradeCost(t);
    });

    const navItems = [
      {
        id: 'nav_talents',
        title: '永久道基',
        sub: '四大秘卷',
        dot: canUpgradeAny,
        action: () => {
          this.sound.playClick();
          this.screen = 'talents';
        }
      },
      {
        id: 'nav_shop',
        title: '万宝仙阁',
        sub: '秘传字/法宝',
        dot:
          this.save.canClaimDailyShopGift() ||
          SECRET_UNLOCK_CHARS.some(
            (c) =>
              c.unlockSource === 'shop_cultivation' &&
              !this.save.data.unlockedChars.includes(c.key) &&
              this.save.data.realmIndex >= (c.unlockRealmIndex ?? 0) &&
              this.save.data.cultivation >= (c.unlockCostCultivation ?? 999999)
          ) ||
          SHOP_ITEMS.some(
            (it) =>
              (it.unlockRealmIndex ?? 0) > 0 &&
              this.save.data.realmIndex >= (it.unlockRealmIndex ?? 0) &&
              (this.save.data.shopItems[it.id] ?? 0) === 0 &&
              this.save.data.cultivation >= it.costCultivation
          ),
        action: () => {
          this.sound.playClick();
          this.screen = 'shop';
        }
      },
      {
        id: 'nav_realm',
        title: '仙途境界',
        sub: `${realm.badge}·渡劫`,
        dot: canBreakNow,
        action: () => {
          this.sound.playClick();
          this.realmEraTab = this.save.data.realmIndex >= 10 ? 'immortal' : 'mortal';
          this.screen = 'achievements';
        }
      },
      {
        id: 'nav_rank',
        title: '天骄排行',
        sub: '无尽金榜',
        action: () => {
          this.sound.playClick();
          this.screen = 'leaderboard';
          this.refreshCloudPeers(this.rankTab);
        }
      },
      {
        id: 'nav_codex',
        title: '属性图鉴',
        sub: '数值/克制',
        action: () => {
          this.sound.playClick();
          this.codexTab = 'fusion';
          this.screen = 'codex';
        }
      }
    ];

    navItems.forEach((item, idx) => {
      const nx = 14 + idx * (navW + navGap);
      drawRoundedRect(ctx, nx, navY, navW, navH, 9);
      ctx.fillStyle = 'rgba(243, 237, 226, 0.93)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(item.title, nx + navW / 2, navY + 19, navW - 4);

      ctx.font = `10px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(item.sub, nx + navW / 2, navY + 37, navW - 4);

      if (item.dot) {
        ctx.beginPath();
        ctx.arc(nx + navW - 7, navY + 7, 4, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.cinnabar;
        ctx.fill();
      }

      this.registerButton(item.id, nx, navY, navW, navH, item.action);
    });

    // 合规必显：《健康游戏忠告》48字（位于底栏下方安全区内，清晰不遮挡按钮）
    const noticeY = navY + navH + 8;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `9px ${SERIF_FONT}`;
    ctx.fillStyle = 'rgba(92, 83, 73, 0.78)';
    ctx.fillText('抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。', w / 2, noticeY, w - 20);
    ctx.fillText('适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。', w / 2, noticeY + 11, w - 20);
    ctx.restore();

    // v4.2 万仙论道 1v1 战前【演武帖】备战弹窗（大按钮选四档难度 + 六大古战场）
    if (this.pvpPrepModalOpen) {
      this.renderPvpPrepModal(ctx, w, h);
    }
  }

  /** v4.2 万仙论道 1v1 战前【演武帖】备战弹窗：四档难度自选 + 六大古战场大按钮 */
  private renderPvpPrepModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawModalBackdrop(ctx, w, h);
    const mw = w - 28;
    const mh = Math.min(h - 60, 468);
    const mx = 14;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '万仙论道 · 演武帖');

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(`当前天梯：第 ${this.save.data.pvpStage}/1500 阶 · 择难度与古战场出战`, w / 2, my + 72);

    // 1. 四档难度选择（简单 / 普通 / 困难 / 宗师）
    const diffTop = my + 90;
    const diffGap = 6;
    const diffW = (mw - 32 - diffGap * 3) / 4;
    const curDiff = this.save.getPvpDifficultyConfig();
    PVP_DIFFICULTIES.forEach((d, idx) => {
      const dx = mx + 16 + idx * (diffW + diffGap);
      const unlocked = this.save.data.realmIndex >= d.unlockRealmIndex;
      const active = curDiff.id === d.id;
      drawRoundedRect(ctx, dx, diffTop, diffW, 56, 9);
      ctx.fillStyle = active ? d.tagColor : unlocked ? '#FAF6EE' : PALETTE.boardSlotLocked;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.lineWidth = active ? 2 : 1;
      ctx.stroke();

      ctx.font = `bold 12.5px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : unlocked ? PALETTE.inkChar : PALETTE.inkSubtle;
      ctx.fillText(unlocked ? d.name : `🔒${d.name}`, dx + diffW / 2, diffTop + 17);
      ctx.font = `bold 10px sans-serif`;
      ctx.fillStyle = active ? '#FDE68A' : PALETTE.gold;
      ctx.fillText(`×${d.cultivationMult}修`, dx + diffW / 2, diffTop + 34);
      ctx.font = `9px ${SERIF_FONT}`;
      ctx.fillStyle = active ? 'rgba(255,255,255,0.88)' : PALETTE.inkMuted;
      ctx.fillText(`限${d.maxRankAdvanceStage}阶`, dx + diffW / 2, diffTop + 47);

      this.registerButton(`pvp_diff_${d.id}`, dx, diffTop, diffW, 56, () => {
        if (!unlocked) {
          this.showToast(`突破至【${getRealmStage(d.unlockRealmIndex).badge}】境即可开启【${d.name}】难度！`);
          return;
        }
        this.sound.playClick();
        this.save.setPvpDifficulty(d.id);
      });
    });

    // 2. 六大古战场（2行 × 3列 大按钮，彻底告别 56×26px 蚂蚁按钮！）
    const arTop = diffTop + 68;
    const arGap = 8;
    const arW = (mw - 32 - arGap * 2) / 3;
    const arH = 58;
    PVP_ARENAS.forEach((ar, idx) => {
      const r = Math.floor(idx / 3);
      const c = idx % 3;
      const ax = mx + 16 + c * (arW + arGap);
      const ay = arTop + r * (arH + 8);
      const unlocked = this.save.data.realmIndex >= ar.unlockRealmIndex;
      const active = this.save.data.selectedArenaId === ar.id;

      drawRoundedRect(ctx, ax, ay, arW, arH, 9);
      ctx.fillStyle = active ? ar.accentColor : unlocked ? '#FAF6EE' : PALETTE.boardSlotLocked;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.lineWidth = active ? 2 : 1;
      ctx.stroke();

      ctx.font = `bold 11.5px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : unlocked ? PALETTE.inkChar : PALETTE.inkSubtle;
      ctx.fillText(unlocked ? ar.name.slice(0, 5) : `🔒${ar.name.slice(0, 4)}`, ax + arW / 2, ay + 18, arW - 6);
      ctx.font = `9.5px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FDE68A' : PALETTE.inkMuted;
      ctx.fillText(unlocked ? `${ar.lawName} · ×${ar.cultivationMult}修` : `${getRealmStage(ar.unlockRealmIndex).badge}解锁`, ax + arW / 2, ay + 40, arW - 6);

      this.registerButton(`pvp_prep_arena_${ar.id}`, ax, ay, arW, arH, () => {
        if (!unlocked) {
          this.showToast(`突破至【${getRealmStage(ar.unlockRealmIndex).badge}】境解锁【${ar.name}】！`);
          return;
        }
        this.sound.playClick();
        this.save.data.selectedArenaId = ar.id;
        this.save.persist();
      });
    });

    const selectedAr = getPvpArenaConfig(this.save.data.selectedArenaId);
    ctx.font = `11px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(
      `法则：${selectedAr.lawDesc}`,
      w / 2,
      arTop + arH * 2 + 24,
      mw - 28
    );

    const startY = my + mh - 102;
    this.drawPlaqueButton(
      ctx,
      'primary',
      mx + 22,
      startY,
      mw - 44,
      48,
      `登台论道（${curDiff.name} · ×${(curDiff.cultivationMult * selectedAr.cultivationMult).toFixed(1)}修）`,
      '点击立即开战 · 支持随时暂停归宗'
    );
    this.registerButton('pvp_prep_go', mx + 22, startY, mw - 44, 48, () => {
      this.pvpPrepModalOpen = false;
      this.sound.playUltimateChord();
      this.pvpSession.startMatch();
      this.screen = 'pvp_battle';
    });

    const closeY = startY + 56;
    drawRoundedRect(ctx, w / 2 - 58, closeY, 116, 32, 16);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('暂缓出战', w / 2, closeY + 16);
    this.registerButton('pvp_prep_close', w / 2 - 58, closeY, 116, 32, () => {
      this.sound.playClick();
      this.pvpPrepModalOpen = false;
    });
  }

  // ==================== 2. 战斗演武页 ====================
  private renderBattleScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_battle', w, h);

    // 微信胶囊与全面屏安全区：顶部内容区下沉至胶囊下方，底部留出 iOS Home 条空间
    const topSafeOffset = Math.max(
      this.safeArea.top,
      this.safeArea.capsuleBottom > 0 ? this.safeArea.capsuleBottom : 0
    );
    const barContentH = Math.max(46, Math.round(h * 0.066));
    const topBarH = topSafeOffset + barContentH;
    const bottomSafe = this.safeArea.bottom;
    const bottomBarH = Math.max(100, Math.round(h * 0.146)) + bottomSafe;
    const inspectBarH = 30;
    const furnaceZoneH = Math.max(50, Math.round(h * 0.07));

    // v4.2 蓝队地图尺度优化：主线 5×5 棋盘微缩至 h * 0.362，释放 +22~28px 给上方战场，视野更舒展！
    const maxBoardSize = Math.min(w - 28, Math.round(h * 0.362));
    const boardX = Math.round((w - maxBoardSize) / 2);
    const boardY = h - bottomBarH - maxBoardSize - 4;
    this.boardRect = { x: boardX, y: boardY, w: maxBoardSize, h: maxBoardSize };

    const inspectBarY = boardY - inspectBarH - 5;
    const furnaceY = inspectBarY - furnaceZoneH * 0.48;
    this.furnaceCenter = { x: w / 2, y: furnaceY, r: Math.round(furnaceZoneH * 0.46) };

    const arenaTop = topBarH + 4;
    const arenaH = Math.max(100, furnaceY - this.furnaceCenter.r - 6 - arenaTop);
    this.arenaRect = { x: 12, y: arenaTop, w: w - 24, h: arenaH };

    this.renderBattleTopBar(ctx, w, topBarH, topSafeOffset);
    this.renderArenaBattlefield(ctx, w);
    this.renderFurnaceDefenseLine(ctx, w);
    this.renderSpellOrInspectBar(ctx, w, inspectBarY, inspectBarH);
    this.renderBaguaBoard(ctx, w);
    this.renderBattleBottomDeck(ctx, w, h, bottomBarH - bottomSafe, bottomSafe);
    this.effects.render(ctx, w, h);

    if (this.draggingCell?.tile) {
      const cellPx = this.boardRect.w / 5;
      const liftSize = cellPx * 1.14;
      const surf = this.tileCache.getTileSurface(
        this.draggingCell.tile.charKey,
        this.draggingCell.tile.tier,
        liftSize
      );
      const dx = this.dragX - liftSize / 2;
      const dy = this.dragY - liftSize / 2;
      ctx.save();
      // 用轻量半透明投影框替代高开销 shadowBlur，保证中低端真机 60FPS 拖拽流畅
      drawRoundedRect(ctx, dx + 3, dy + 6, liftSize, liftSize, 10);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.24)';
      ctx.fill();
      ctx.drawImage(surf, dx, dy, liftSize, liftSize);
      drawRoundedRect(ctx, dx, dy, liftSize, liftSize, 10);
      ctx.strokeStyle = PALETTE.goldBright;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    if (
      this.session.tutorialStep > 0 &&
      !this.session.paused &&
      !this.inBattleGuideOpen &&
      !this.session.pendingRevivePrompt &&
      !this.session.runEnded
    ) {
      this.renderTutorialOverlay(ctx, w, h);
    }

    if (this.session.pendingRevivePrompt) {
      this.renderReviveModal(ctx, w, h);
    } else if (this.session.pendingRelicChoices) {
      this.renderRelicModal(ctx, w, h);
    } else if (this.session.pendingEncounterChoices) {
      this.renderEncounterModal(ctx, w, h);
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

  private renderBattleTopBar(
    ctx: CanvasRenderingContext2D,
    w: number,
    barH: number,
    topOffset = 0
  ): void {
    const contentH = barH - topOffset;
    const midY = topOffset + contentH / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(243, 237, 226, 0.9)';
    ctx.fillRect(0, 0, w, barH);
    ctx.strokeStyle = 'rgba(182, 155, 114, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, barH);
    ctx.lineTo(w, barH);
    ctx.stroke();

    drawRoundedRect(ctx, 10, topOffset + 7, 50, contentH - 14, 8);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('暂歇', 35, midY);
    this.registerButton('btn_pause', 10, topOffset + 7, 50, contentH - 14, () => {
      this.sound.playClick();
      this.session.paused = !this.session.paused;
    });

    const centerX = w * 0.49;
    ctx.font = `bold 14px ${SERIF_FONT}`;
    ctx.fillStyle = this.session.isBossWave ? PALETTE.cinnabar : PALETTE.inkChar;
    ctx.fillText(this.session.waveTitle, centerX, topOffset + contentH * 0.34, w - 138);

    if (this.session.isWaveEnraged) {
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = '#991B1B';
      ctx.fillText('🔥【天魔狂暴】妖兽已免控加速冲炉！速用淬阵或雷符破局！', centerX, topOffset + contentH * 0.74, w - 138);
    } else if (this.session.waveElapsedSec >= 33) {
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText(
        `⚠️ 距天魔狂暴免控仅余 ${Math.max(1, Math.ceil(45 - this.session.waveElapsedSec))} 秒！`,
        centerX,
        topOffset + contentH * 0.74,
        w - 138
      );
    } else if (this.session.activeIdioms.length > 0) {
      const badgeStr = this.session.activeIdioms
        .map((i) => `印【${i.name}·${ELEMENT_META[i.element].short}】`)
        .join(' ');
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText(badgeStr, centerX, topOffset + contentH * 0.74, w - 138);
    } else {
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = this.session.isBossWave ? '#B45309' : PALETTE.inkMuted;
      ctx.fillText(this.session.waveElementHint, centerX, topOffset + contentH * 0.74, w - 138);
    }

    const spdW = 56;
    const spdX = w - spdW - 10;
    drawRoundedRect(ctx, spdX, topOffset + 7, spdW, contentH - 14, 8);
    ctx.fillStyle = this.session.speedScale === 2 ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = this.session.speedScale === 2 ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(`${this.session.speedScale}× 速`, spdX + spdW / 2, midY);
    this.registerButton('btn_speed', spdX, topOffset + 7, spdW, contentH - 14, () => {
      this.sound.playClick();
      this.session.speedScale = this.session.speedScale === 1 ? 2 : 1;
    });

    ctx.restore();
  }

  private renderArenaBattlefield(ctx: CanvasRenderingContext2D, screenW: number): void {
    const { x, y, w, h } = this.arenaRect;
    const biome = this.session.currentBiome;
    ctx.save();

    // 1. 30 关大秘境天光水墨滤镜 + 实时天气微粒（竹叶/劲风/火星/飞雪/剑芒/紫电）
    drawRoundedRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = biome.skyTint;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = biome.particleColor;
    ctx.strokeStyle = biome.particleColor;
    for (let i = 0; i < 12; i++) {
      const seed = i * 73.17;
      const px = x + (((seed + this.animTime * (biome.particleKind === 'wind' ? 95 : 26)) % w) + w) % w;
      const dirY = biome.particleKind === 'ember' ? -34 : 28;
      const py = y + (((seed * 1.9 + this.animTime * dirY) % h) + h) % h;
      if (biome.particleKind === 'wind' || biome.particleKind === 'sword_spark') {
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + 12, py + (biome.particleKind === 'wind' ? 2 : -5));
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, biome.particleKind === 'snow' ? 2.3 : 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 左上角秘境地貌与环境法则微缩铭牌（Boss 战自动让位给中央 Boss 血条）
    if (!this.session.getActiveBoss()) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `bold 9.5px ${SERIF_FONT}`;
      ctx.fillStyle = biome.accentColor;
      ctx.fillText(`⛰ ${biome.name} · ${biome.lawTitle}`, x + 6, y + 4);
    }

    // 引导向当前动态丹炉阵位的行军虚线轨迹
    ctx.strokeStyle = 'rgba(75, 89, 104, 0.15)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 6]);
    for (const lane of [0.2, 0.5, 0.8]) {
      const targetCoreX =
        this.session.activeCoreXs.length > 1
          ? lane < 0.5
            ? this.session.activeCoreXs[0]
            : this.session.activeCoreXs[1]
          : this.session.activeCoreXs[0] ?? 0.5;
      ctx.beginPath();
      ctx.moveTo(x + w * lane, y + 8);
      ctx.lineTo(x + w * targetCoreX, y + h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 2. 绘制可交互战场机关：【赤阳丹火桶】（点击直接引爆清场！）与【天罡困妖拒马桩】
    for (const prop of this.session.props) {
      if (prop.exploded) continue;
      const px = x + prop.x * w;
      const py = y + prop.y * h;
      if (prop.kind === 'fire_barrel') {
        const pulse = 1 + Math.sin(this.animTime * 8) * 0.08;
        ctx.beginPath();
        ctx.arc(px, py + 2, 18 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(200, 62, 55, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(200, 62, 55, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const bImg = this.assets.get('prop_fire_barrel');
        if (bImg && bImg.width) {
          ctx.drawImage(bImg, px - 17 * pulse, py - 18 * pulse, 34 * pulse, 34 * pulse);
        } else {
          ctx.fillStyle = '#C83E37';
          ctx.beginPath();
          ctx.arc(px, py, 13, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 8.5px ${SERIF_FONT}`;
        ctx.fillStyle = '#991B1B';
        ctx.fillText('💥点爆', px, py + 20);
        this.registerButton(`detonate_${prop.id}`, px - 24, py - 24, 48, 48, () => {
          this.session.detonateFireBarrel(prop.id);
          this.platform.vibrateShort('medium');
        });
      } else {
        const barImg = this.assets.get('prop_barricade');
        if (barImg && barImg.width) {
          ctx.save();
          if (prop.hitFlash > 0) ctx.globalAlpha = 0.65;
          ctx.drawImage(barImg, px - 19, py - 16, 38, 34);
          ctx.restore();
        }
        const pct = Math.max(0, prop.hp / prop.maxHp);
        ctx.fillStyle = 'rgba(31,27,24,0.45)';
        ctx.fillRect(px - 15, py - 19, 30, 3);
        ctx.fillStyle = '#D97706';
        ctx.fillRect(px - 15, py - 19, 30 * pct, 3);
      }
    }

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

    // 3. 升级版五灵神兵弹道（月牙剑罡三段拖尾、流火陨星尾焰、旋转冰魄枪、旋风双刃）
    for (const p of this.session.projectiles) {
      const px = x + p.x * w;
      const py = y + p.y * h;
      const angle = Math.atan2(p.vy, p.vx);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);

      if (p.style === 'sword' || p.style === 'zhu_sword' || p.style === 'yu_blade') {
        const isBig = p.style === 'zhu_sword';
        // 剑影拖尾
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = isBig ? 5 : 3.5;
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(4, 0);
        ctx.stroke();

        // 凌厉剑芯与月牙剑锋
        ctx.globalAlpha = 0.94;
        ctx.strokeStyle = isBig ? '#EDE9FE' : '#FFFBEB';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        ctx.lineTo(9, 0);
        ctx.stroke();

        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(3, 0, isBig ? 8.5 : 6.5, -0.85, 0.85);
        ctx.stroke();
      } else if (p.style === 'fire' || p.style === 'fen_wave') {
        const r = p.style === 'fen_wave' ? 7 : 5;
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.moveTo(-r * 3.2, 0);
        ctx.lineTo(0, -r * 0.9);
        ctx.lineTo(0, r * 0.9);
        ctx.closePath();
        ctx.fill();

        ctx.globalAlpha = 0.95;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.arc(1, 0, r * 0.48, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.style === 'ice') {
        ctx.globalAlpha = 0.38;
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(2, 0);
        ctx.stroke();

        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-2, -4.2);
        ctx.lineTo(-7, 0);
        ctx.lineTo(-2, 4.2);
        ctx.closePath();
        ctx.fill();
      } else if (p.style === 'wind') {
        ctx.rotate(this.animTime * 14);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.3;
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, -0.4, 1.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, Math.PI - 0.4, Math.PI + 1.8);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    const orderedEnemies = [...this.session.enemies].sort((a, b) => {
      if ((a.trait === 'boss') !== (b.trait === 'boss')) {
        return a.trait === 'boss' ? 1 : -1;
      }
      return a.y - b.y;
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    orderedEnemies.forEach((e, idx) => {
      const ex = x + e.x * w;
      const ey = y + e.y * h;
      const r = e.radius;
      const elemMeta = ELEMENT_META[e.element];

      if (this.session.isWaveEnraged) {
        ctx.beginPath();
        ctx.arc(ex, ey, r + 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      } else if (e.freezeTimer > 0) {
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

      const bossImg = e.bossSpriteKey ? this.assets.get(e.bossSpriteKey) : undefined;
      if (e.trait === 'boss' && bossImg && bossImg.width) {
        const drawSz = r * 2.55;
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

        // v4.2 Boss 护体罡气盾（紫色外环）与 2 秒天魔蓄力红条预警
        if ((e.aegisShield ?? 0) > 0) {
          ctx.beginPath();
          ctx.arc(ex, ey, r * 1.26, 0, Math.PI * 2);
          ctx.strokeStyle = '#7C3AED';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        if ((e.chargeTimer ?? 0) > 0) {
          const pct = 1 - (e.chargeTimer ?? 0) / (e.chargeDuration ?? 2.0);
          const cw = r * 2.2;
          drawRoundedRect(ctx, ex - cw / 2, ey - r * 1.48, cw, 6, 3);
          ctx.fillStyle = 'rgba(31,27,24,0.65)';
          ctx.fill();
          drawRoundedRect(ctx, ex - cw / 2, ey - r * 1.48, cw * Math.max(0.05, pct), 6, 3);
          ctx.fillStyle = '#EF4444';
          ctx.fill();
          ctx.font = `bold 9.5px ${SERIF_FONT}`;
          ctx.fillStyle = '#DC2626';
          ctx.fillText('⚠️蓄力·点冰/时打断', ex, ey - r * 1.72);
        }
      } else {
        const mobImg = e.mobSpriteKey ? this.assets.get(e.mobSpriteKey) : undefined;
        if (mobImg && mobImg.width) {
          // v5.0 6 类水墨国风妖兽立绘 + 行军正弦颠簸步态 + 自动转向 + 受击挤压白闪！
          const bob = e.freezeTimer > 0 ? 0 : Math.sin(this.animTime * 11 + idx * 1.7) * 2.2;
          const drawSz = r * 2.38;
          const flipX = (e.vxDir ?? 0) > 0.002 ? -1 : 1;
          const squashX = e.hitFlashTimer > 0 ? 1.15 : 1.0;
          const squashY = e.hitFlashTimer > 0 ? 0.86 : 1.0;

          // 脚底水墨投影与属性光圈
          ctx.beginPath();
          ctx.ellipse(ex, ey + r * 0.72, r * 0.85, r * 0.36, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(31, 27, 24, 0.22)';
          ctx.fill();
          ctx.strokeStyle = elemMeta.color;
          ctx.lineWidth = 1.3;
          ctx.stroke();

          ctx.save();
          ctx.translate(ex, ey + bob);
          ctx.scale(flipX * squashX, squashY);
          if (e.hitFlashTimer > 0) ctx.globalAlpha = 0.72;
          ctx.drawImage(mobImg, -drawSz / 2, -drawSz / 2, drawSz, drawSz);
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
      }

      const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
      const bw = r * 2.1;
      const bh = e.trait === 'boss' ? 5.5 : 3.5;
      const bx = ex - bw / 2;
      const by = ey - r - (e.trait === 'boss' ? 14 : 9);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.38)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = e.trait === 'boss' ? PALETTE.cinnabar : elemMeta.color;
      ctx.fillRect(bx, by, bw * hpRatio, bh);

      if (e.trait !== 'boss') {
        ctx.font = `bold 9px ${SERIF_FONT}`;
        ctx.fillStyle = elemMeta.color;
        ctx.fillText(elemMeta.short, ex + r + 5, by + 2);
      }
    });

    const activeBoss = this.session.getActiveBoss();
    if (activeBoss) {
      this.renderActiveBossHud(ctx, screenW, y + 2, activeBoss);
    }

    // 10/30 关换图与丹炉移位水墨卷轴提示（3 秒渐隐，不阻断战斗）
    if (this.session.stageShiftBannerTimer > 0) {
      const alpha = Math.min(0.95, this.session.stageShiftBannerTimer * 0.8);
      ctx.save();
      ctx.globalAlpha = alpha;
      const sw = Math.min(w - 12, 346);
      const sh = 42;
      const sx = x + (w - sw) / 2;
      const sy = y + (activeBoss ? 52 : 18);
      drawRoundedRect(ctx, sx, sy, sw, sh, 9);
      ctx.fillStyle = 'rgba(31, 27, 24, 0.88)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.goldBright;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 11.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FDE68A';
      ctx.fillText(this.session.stageShiftBannerTitle, sx + sw / 2, sy + 14, sw - 16);
      ctx.font = `9.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(this.session.stageShiftBannerSub, sx + sw / 2, sy + 30, sw - 16);
      ctx.restore();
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

  private renderInspectedTileBar(
    ctx: CanvasRenderingContext2D,
    _w: number,
    barY: number,
    barH: number
  ): void {
    const bx = 12;
    const bw = _w - 24;
    const closeW = 52;

    ctx.save();
    drawRoundedRect(ctx, bx, barY, bw, barH, 8);
    ctx.fillStyle = 'rgba(243, 237, 226, 0.95)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    const cell = this.session.inspectedCell;
    const stats = cell ? this.session.getTileLiveStats(cell) : null;
    if (!stats) {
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
      detail = `十字4格攻速+35%·伤害+25%·暴击+8%`;
    } else if (cfg.key === 'ju' || cfg.key === 'fusion_xian') {
      const per3s = (TIER_STYLES[tier]?.juProducePer3s ?? 6) * (cfg.key === 'fusion_xian' ? 2 : 1);
      detail = `每3秒+${per3s}灵 | 攻${finalAtk} | 暴${Math.round(critRate * 100)}%`;
    } else if (cfg.key === 'dun' || cfg.key === 'fusion_lian') {
      detail = `前排每${cfg.atkInterval}s叠盾 · 反伤近战`;
    } else {
      const hitTag = trueStrike ? '·必中' : '';
      const penTag = armorPen > 0 ? `·穿${Math.round(armorPen * 100)}%` : '';
      detail = `攻${finalAtk} | ${attacksPerSec}/s | 暴${Math.round(critRate * 100)}%(${critMult.toFixed(1)}×) | ${counterText}${penTag}${hitTag}`;
    }

    ctx.textAlign = 'left';
    ctx.font = `bold 10.5px ${SERIF_FONT}`;
    ctx.fillStyle = elem.color;
    const head = `【${cfg.hanzi}·Lv.${tier}${tierName}】`;
    ctx.fillText(head, bx + 7, barY + barH / 2);

    const headW = ctx.measureText(head).width;
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(detail, bx + 9 + headW, barY + barH / 2, Math.max(60, bw - headW - closeW - 18));

    // 右侧一键切回 4 枚本命仙法栏按钮
    const cx = bx + bw - closeW - 3;
    const cy = barY + 3;
    const ch = barH - 6;
    drawRoundedRect(ctx, cx, cy, closeW, ch, 6);
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 9.5px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText('✕仙法', cx + closeW / 2, barY + barH / 2);
    this.registerButton('btn_close_tile_inspect', cx, barY, closeW + 3, barH, () => {
      this.sound.playClick();
      this.session.inspectedCell = null;
    });

    ctx.restore();
  }

  /**
   * v4.2 红队小屏优化：棋盘上方 30px 黄金槽位常态渲染【4枚本命仙法玉符】，
   * 仅当玩家轻点字块时显示简明检视浮标（右侧带 ✕仙法 一键切回），零像素挤压战场！
   */
  private renderSpellOrInspectBar(
    ctx: CanvasRenderingContext2D,
    w: number,
    barY: number,
    barH: number
  ): void {
    // 若激活了五行 3/5 同源共鸣，在仙法栏右上方空域展示共鸣徽标（避开左侧🔥淬阵按钮）
    if (this.session.elementResonance.actives.length > 0) {
      const resLabel = this.session.elementResonance.actives.map((a) => a.label).join(' · ');
      ctx.save();
      ctx.textAlign = 'right';
      ctx.font = `bold 9px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabarDark;
      ctx.fillText(`✦共鸣:${resLabel}`, w - 14, barY - 6, w * 0.46);
      ctx.restore();
    }

    if (this.session.tutorialStep === 0 && this.session.inspectedCell?.tile) {
      this.renderInspectedTileBar(ctx, w, barY, barH);
      return;
    }

    const gap = 6;
    const totalW = w - 24;
    const btnW = (totalW - gap * 3) / 4;
    ctx.save();

    IMMORTAL_SPELLS.forEach((sp, idx) => {
      const st = this.session.getSpellRuntimeState(sp.id);
      const bx = 12 + idx * (btnW + gap);
      drawRoundedRect(ctx, bx, barY, btnW, barH, 8);
      if (!st.unlocked) {
        ctx.fillStyle = 'rgba(207, 193, 168, 0.72)';
        ctx.fill();
        ctx.strokeStyle = PALETTE.boardLine;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 9.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkSubtle;
        ctx.fillText(`🔒${getRealmStage(sp.unlockRealmIndex).badge}`, bx + btnW / 2, barY + barH / 2);
        this.registerButton(`cast_spell_${sp.id}`, bx, barY, btnW, barH, () => {
          this.showToast(
            this.session.isTalentsFrozen()
              ? '每日公平同题仅开放前两诀 Lv.1 基础仙法'
              : `突破至【${getRealmStage(sp.unlockRealmIndex).badge}】境并在【仙途境界-本命仙法】研习解锁！`
          );
        });
        return;
      }

      ctx.fillStyle = st.ready ? st.evo.color : 'rgba(65, 58, 52, 0.82)';
      ctx.fill();
      ctx.strokeStyle = st.ready ? st.evo.accentColor : PALETTE.boardLine;
      ctx.lineWidth = st.ready ? 1.8 : 1;
      ctx.stroke();

      // 冷却进度条
      if (st.cdLeft > 0) {
        const ratio = Math.min(1, st.cdLeft / st.maxCd);
        drawRoundedRect(ctx, bx, barY, btnW * ratio, barH, 8);
        ctx.fillStyle = 'rgba(20, 17, 14, 0.42)';
        ctx.fill();
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 10.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      const label =
        st.cdLeft > 0
          ? `${st.evo.shortBadge} ${Math.ceil(st.cdLeft)}s`
          : `✦${st.evo.shortBadge}`;
      ctx.fillText(label, bx + btnW / 2, barY + barH / 2, btnW - 6);

      this.registerButton(`cast_spell_${sp.id}`, bx, barY, btnW, barH, () => {
        if (!this.session.castImmortalSpell(sp.id)) {
          if (st.cdLeft > 0) {
            this.showToast(`【${st.evo.name}】调息中，余 ${Math.ceil(st.cdLeft)} 秒`);
          }
        } else {
          this.platform.vibrateShort('medium');
        }
      });
    });

    ctx.restore();
  }

  /** v4.2 云游散仙奇遇弹窗（3选1，可跳过） */
  private renderEncounterModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const choices = this.session.pendingEncounterChoices;
    if (!choices) return;
    this.drawModalBackdrop(ctx, w, h);
    const mw = w - 34;
    const mh = 396;
    const mx = 17;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '云游散仙 · 天命奇遇');

    choices.forEach((ch, idx) => {
      const cy = my + 82 + idx * 90;
      drawRoundedRect(ctx, mx + 16, cy, mw - 32, 78, 10);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 14.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabarDark;
      ctx.fillText(`${ch.title}  [${ch.tag}]`, mx + 26, cy + 24, mw - 52);

      ctx.font = `11.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkMuted;
      this.wrapText(ctx, ch.desc, mx + 26, cy + 48, mw - 52, 16);

      this.registerButton(`enc_${ch.id}`, mx + 16, cy, mw - 32, 78, () => {
        this.session.chooseEncounter(ch.id);
      });
    });

    const skipY = my + mh - 42;
    drawRoundedRect(ctx, w / 2 - 56, skipY, 112, 30, 15);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('抱拳辞别', w / 2, skipY + 15);
    this.registerButton('enc_skip', w / 2 - 56, skipY, 112, 30, () => {
      this.session.chooseEncounter('skip');
    });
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

    const hpBarW = Math.min(108, w * 0.28);
    const hpBarX = 12;
    const hpBarY = cy - 13;
    drawRoundedRect(ctx, hpBarX, hpBarY, hpBarW, 9, 4.5);
    ctx.fillStyle = 'rgba(31, 27, 24, 0.22)';
    ctx.fill();

    const hpPct = Math.max(0, Math.min(1, this.session.furnace.hp / this.session.furnace.maxHp));
    if (hpPct > 0) {
      drawRoundedRect(ctx, hpBarX, hpBarY, hpBarW * hpPct, 9, 4.5);
      ctx.fillStyle = PALETTE.jadeGreen;
      ctx.fill();
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    const shieldStr =
      this.session.furnace.shield > 0
        ? `+盾${formatCompactNum(this.session.furnace.shield)}`
        : '';
    ctx.fillText(
      `炉${formatCompactNum(this.session.furnace.hp)}${shieldStr}`,
      hpBarX,
      hpBarY - 8,
      hpBarW + 24
    );

    // 【核心新增】丹炉左下【🔥淬阵升威】按钮：无限消耗溢出灵石永久提升本局全军攻击力与护盾！
    const temperCost = this.session.getTemperCost();
    const canTemper = this.session.spiritStones >= temperCost;
    const tpW = hpBarW + 16;
    const tpH = 22;
    const tpY = hpBarY + 13;
    drawRoundedRect(ctx, hpBarX, tpY, tpW, tpH, 7);
    ctx.fillStyle = canTemper ? '#C83E37' : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = canTemper ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = `bold 9.5px ${SERIF_FONT}`;
    ctx.fillStyle = canTemper ? '#FAF6EE' : PALETTE.inkMuted;
    ctx.fillText(
      `🔥淬阵Lv.${this.session.temperLevel}(${formatCompactNum(temperCost)}灵)`,
      hpBarX + tpW / 2,
      tpY + tpH / 2,
      tpW - 4
    );
    this.registerButton('btn_temper_spirit', hpBarX, tpY, tpW, tpH, () => {
      if (!this.session.temperArrayWithSpirit()) {
        this.sound.playClick();
        this.showToast(
          `丹火淬阵需 ${formatCompactNum(temperCost)} 灵石：每级使全场字块伤害永久+18%并叠盾！`
        );
      }
    });

    const qiRatio = this.session.furnace.qi / 100;
    const ready = qiRatio >= 1;
    const fImg = this.assets.get('furnace_jade');
    const guardCell = this.session.getBestGuardianCell();

    // v5.0 动态渲染 1 尊或双生 2 尊护宗丹炉（随每 10 关左崖/右桥/双生炉/云辇巡行实时平移！）
    const coreXs = this.session.activeCoreXs.length > 0 ? this.session.activeCoreXs : [0.5];
    coreXs.forEach((normX, idx) => {
      // 限制在左右按钮之间安全走廊 (hpBarX+tpW+r+8 .. talX-r-8) 内优雅移动，既清晰偏左/偏右又绝不压按钮！
      const minSafeX = hpBarX + tpW + r + 8;
      const maxSafeX = w - 134 - r;
      const drawCx =
        minSafeX < maxSafeX
          ? minSafeX + Math.max(0, Math.min(1, (normX - 0.18) / 0.64)) * (maxSafeX - minSafeX)
          : cx;
      const drawR = coreXs.length > 1 ? Math.round(r * 0.84) : r;

      // 丹炉残血赤红警示波纹
      if (hpPct < 0.35) {
        ctx.beginPath();
        ctx.arc(drawCx, cy, drawR + 6 + Math.sin(this.animTime * 10) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.72)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(drawCx, cy, drawR + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * qiRatio);
      ctx.strokeStyle = ready ? PALETTE.cinnabar : PALETTE.gold;
      ctx.lineWidth = ready ? 3.2 : 2.4;
      ctx.stroke();

      if (ready) {
        const pulse = 1 + Math.sin(this.animTime * 7) * 0.06;
        ctx.save();
        ctx.translate(drawCx, cy);
        ctx.scale(pulse, pulse);
        if (fImg) ctx.drawImage(fImg, -drawR, -drawR, drawR * 2, drawR * 2);
        ctx.restore();
      } else if (fImg) {
        ctx.drawImage(fImg, drawCx - drawR, cy - drawR, drawR * 2, drawR * 2);
      }

      // 炉前【本命护法灵将】实体投影（对标赵云贴身护阿斗！）
      if (idx === 0 && guardCell?.tile) {
        const figKey = getCharFigurineKey(guardCell.tile.charKey);
        const figImg = this.assets.get(figKey);
        const gx = drawCx;
        const gy = cy - drawR - 7;
        if (figImg && figImg.width) {
          const lunge = this.session.guardianSlashAnim > 0 ? -5 : Math.sin(this.animTime * 5) * 1.5;
          ctx.drawImage(figImg, gx - 13, gy - 16 + lunge, 26, 26);
        }
        if (this.session.guardianSlashAnim > 0) {
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(gx, gy, 28, Math.PI * 1.1, Math.PI * 1.9);
          ctx.stroke();
        }
      }

      this.registerButton(
        `btn_furnace_nova_${idx}`,
        drawCx - drawR - 8,
        cy - drawR - 8,
        (drawR + 8) * 2,
        (drawR + 8) * 2,
        () => {
          if (this.session.castFurnaceNova()) {
            this.platform.vibrateShort('medium');
          } else {
            this.showToast(`丹炉灵气充能中 (${Math.floor(this.session.furnace.qi)}%)，合成或融字可聚气`);
          }
        }
      );
    });
    if (ready) {
      ctx.textAlign = 'center';
      ctx.font = `bold 9.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText('点炉震天!', cx, cy + r + 8);
    }

    const canUndo = this.session.board.canUndoAutoMerge();
    const autoBtnW = 64;
    const autoBtnH = 26;
    const autoBtnX = w - autoBtnW - 12;
    const autoBtnY = cy - autoBtnH / 2;

    // 右侧仅放置【⚡雷符】+【一键合凡】，确保与中央丹炉保持充足间距（绝不重叠！）
    const talCnt = this.save.getThunderTalismanCount();
    const stoneCnt = this.save.getAscendStoneCount();
    const talW = Math.min(54, Math.max(46, autoBtnX - (cx + r + 14)));
    const talX = autoBtnX - talW - 5;
    drawRoundedRect(ctx, talX, autoBtnY, talW, autoBtnH, 8);
    ctx.fillStyle = talCnt > 0 ? '#6D28D9' : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.font = `bold 10px ${SERIF_FONT}`;
    ctx.fillStyle = '#FAF6EE';
    ctx.fillText(`⚡雷×${talCnt}`, talX + talW / 2, autoBtnY + autoBtnH / 2);
    this.registerButton('btn_defense_thunder', talX, autoBtnY, talW, autoBtnH, () => {
      if (!this.session.castThunderTalisman()) {
        this.showToast(
          this.session.isTalentsFrozen()
            ? '每日公平同题禁用法宝，凭真本事一决高下！'
            : '暂无【紫霄神雷符】，可在主页底部【万宝仙阁】用修为兑换！'
        );
      }
    });

    // 【升阶神石】移至丹炉右上方空位（位于一键合凡正上方），彻底杜绝与中央丹炉、左下淬阵任何重叠！
    if (stoneCnt > 0 && !this.session.isTalentsFrozen()) {
      const stW = autoBtnW;
      const stH = 22;
      const stX = autoBtnX;
      const stY = autoBtnY - stH - 4;
      drawRoundedRect(ctx, stX, stY, stW, stH, 7);
      ctx.fillStyle = '#D97706';
      ctx.fill();
      ctx.font = `bold 9.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(`神石×${stoneCnt}`, stX + stW / 2, stY + stH / 2);
      this.registerButton('btn_defense_ascend', stX, stY, stW, stH, () => {
        if (!this.session.useAscendStone()) {
          this.showToast('本局神石已达上限或全盘已满鸿蒙品');
        }
      });
    }

    drawRoundedRect(ctx, autoBtnX, autoBtnY, autoBtnW, autoBtnH, 8);
    ctx.fillStyle = canUndo ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = canUndo ? PALETTE.goldBright : PALETTE.boardLine;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `bold 11px ${SERIF_FONT}`;
    ctx.fillStyle = canUndo ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(canUndo ? '撤销' : '一键合凡', autoBtnX + autoBtnW / 2, autoBtnY + autoBtnH / 2);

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
        const hasShovel = this.session.shovelCount > 0;
        const canTapUnlock = hasShovel || isNextUnlock;
        ctx.font = `bold ${canTapUnlock ? 10.5 : 13}px ${SERIF_FONT}`;
        ctx.fillStyle = hasShovel ? '#B45309' : isNextUnlock ? PALETTE.gold : PALETTE.inkSubtle;
        ctx.fillText(
          hasShovel ? `⛏铲(${this.session.shovelCount})` : isNextUnlock ? '40灵解封' : '封',
          cx + cw / 2,
          cy + ch / 2
        );

        if (canTapUnlock) {
          this.registerButton(`unlock_${cell.row}_${cell.col}`, cx, cy, cw, ch, () => {
            if (this.session.shovelCount > 0) {
              this.session.unlockCellWithShovel(cell);
            } else if (!this.session.unlockNextBoardCellBySpirit()) {
              this.showToast(`暂无乾坤灵铲且灵石不足 ${BALANCE_CONSTANTS.UNLOCK_CELL_COST}（每2~3波掉灵铲）`);
            }
          });
        }
        continue;
      }

      const isInspected = this.session.inspectedCell === cell && cell.tile !== null;
      const isVanguardCol = this.session.currentFormation.vanguardCols.includes(cell.col);
      ctx.fillStyle = cell.veinBuff
        ? 'rgba(254, 243, 199, 0.94)'
        : cell.isFrontRow
          ? 'rgba(232, 214, 198, 0.92)'
          : isVanguardCol
            ? 'rgba(253, 248, 235, 0.94)'
            : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = isInspected
        ? PALETTE.goldBright
        : cell.veinBuff
          ? '#D97706'
          : isVanguardCol
            ? 'rgba(217, 119, 6, 0.52)'
            : cell.isFrontRow
              ? 'rgba(200, 62, 55, 0.28)'
              : PALETTE.boardLine;
      ctx.lineWidth = isInspected || cell.veinBuff ? 2.2 : isVanguardCol ? 1.45 : 1.1;
      ctx.stroke();

      if (cell.veinBuff && !cell.tile) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 9.5px ${SERIF_FONT}`;
        ctx.fillStyle = '#B45309';
        ctx.fillText(
          cell.veinBuff === 'speed' ? '✦疾风眼' : cell.veinBuff === 'crit' ? '✦破军眼' : '✦灵脉眼',
          cx + cw / 2,
          cy + ch / 2
        );
      } else if (cell.isFrontRow && !cell.tile) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `10px ${SERIF_FONT}`;
        ctx.fillStyle = 'rgba(200, 62, 55, 0.36)';
        ctx.fillText(isVanguardCol ? '前排·近卫' : '前排', cx + cw / 2, cy + ch / 2);
      } else if (isVanguardCol && !cell.tile) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `9.5px ${SERIF_FONT}`;
        ctx.fillStyle = 'rgba(180, 83, 9, 0.36)';
        ctx.fillText('⚔近卫', cx + cw / 2, cy + ch / 2);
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
        let offX = 0;
        let offY = 0;
        if (cell.tile.mergeAnimTimer > 0) {
          const p = cell.tile.mergeAnimTimer / 0.36;
          scale = 1 + Math.sin(p * Math.PI) * 0.18;
        } else if ((cell.tile.recoilTimer ?? 0) > 0) {
          // v5.0 对标《赵云与阿斗》汉字动态出招：玉字开火瞬间朝目标方向蓄力弹射前冲！
          const rp = Math.sin(((cell.tile.recoilTimer ?? 0) / 0.16) * Math.PI);
          const ang = cell.tile.recoilAngle ?? -Math.PI / 2;
          offX = Math.cos(ang) * rp * 5.2;
          offY = Math.sin(ang) * rp * 5.2;
          scale = 1 + rp * 0.06;
        }
        const drawSz = cw * scale;
        const surf = this.tileCache.getTileSurface(cell.tile.charKey, cell.tile.tier, cw);
        ctx.drawImage(
          surf,
          cx + (cw - drawSz) / 2 + offX,
          cy + (ch - drawSz) / 2 + offY,
          drawSz,
          drawSz
        );

        // 若被【紫微堕仙剑帝】剑气封印，绘制赤金剑锁遮罩提示
        if ((cell.tile.sealedTimer ?? 0) > 0) {
          drawRoundedRect(ctx, cx + 2, cy + 2, cw - 4, ch - 4, 9);
          ctx.fillStyle = 'rgba(153, 27, 27, 0.55)';
          ctx.fill();
          ctx.strokeStyle = '#FCA5A5';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `bold 12px ${SERIF_FONT}`;
          ctx.fillStyle = '#FEF2F2';
          ctx.fillText('剑封!', cx + cw / 2, cy + ch / 2);
        }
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
    deckH: number,
    bottomSafe = 0
  ): void {
    const topY = h - deckH - bottomSafe;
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
        this.showToast('暂无【朱砂灵笔】，每过 5 关、签到或斩杀妖将必得！');
        return;
      }
      this.sound.playClick();
      this.session.selectingBrushTarget = !this.session.selectingBrushTarget;
    });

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

  // ==================== 3. 三大秘卷 · 10 项永久道基页（彻底修复右侧按钮压字！） ====================
  private renderTalentsScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);

    const realm = getRealmStage(this.save.data.realmIndex);
    this.renderSubpageHeader(
      ctx,
      w,
      '宗门道基 · 长生秘卷',
      `修为：${this.save.data.cultivation}  |  当前${realm.badge}境上限 Lv.${realm.talentCap}`
    );

    // 4 大天书秘卷切换标签（16 项长线道基）
    const tabs: Array<{ id: TalentCategory; label: string; unlockIdx: number }> = [
      { id: 'root', label: '凡尘卷(4)', unlockIdx: 0 },
      { id: 'sword', label: '杀伐卷(4)', unlockIdx: 1 },
      { id: 'sect', label: '兵阵卷(4)', unlockIdx: 2 },
      { id: 'immortal', label: '道祖卷(4)', unlockIdx: 2 }
    ];
    const tabY = 106;
    const tabGap = 6;
    const tabW = (w - 28 - tabGap * 3) / 4;

    tabs.forEach((t, i) => {
      const tx = 14 + i * (tabW + tabGap);
      const active = this.talentTab === t.id;
      const locked = this.save.data.realmIndex < t.unlockIdx;
      drawRoundedRect(ctx, tx, tabY, tabW, 34, 8);
      ctx.fillStyle = active ? PALETTE.cinnabar : locked ? PALETTE.boardSlotLocked : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(
        locked ? `🔒${t.label}` : t.label,
        tx + tabW / 2,
        tabY + 17,
        tabW - 8
      );
      this.registerButton(`tal_tab_${t.id}`, tx, tabY, tabW, 34, () => {
        this.sound.playClick();
        this.talentTab = t.id;
      });
    });

    const filtered = SECT_TALENTS.filter((t) => t.category === this.talentTab);
    const startY = 150;
    const availH = h - startY - 18;
    const cardH = Math.min(104, Math.floor((availH - (filtered.length - 1) * 10) / filtered.length));

    filtered.forEach((def, idx) => {
      const cy = startY + idx * (cardH + 10);
      const lv = this.save.data.talents[def.id] ?? 0;
      const lockedByRealm = this.save.data.realmIndex < def.unlockRealmIndex;
      const cap = this.save.getEffectiveTalentCap(def);
      const isTrueMax = lv >= def.maxLevel;
      const isRealmCapped = !isTrueMax && lv >= cap;
      const cost = this.save.getTalentUpgradeCost(def);
      const canBuy = !lockedByRealm && !isTrueMax && !isRealmCapped && this.save.data.cultivation >= cost;

      drawRoundedRect(ctx, 16, cy, w - 32, cardH, 12);
      ctx.fillStyle = lockedByRealm ? 'rgba(221, 209, 188, 0.72)' : 'rgba(243, 237, 226, 0.95)';
      ctx.fill();
      ctx.strokeStyle = canBuy ? PALETTE.gold : PALETTE.boardLine;
      ctx.lineWidth = canBuy ? 1.8 : 1.3;
      ctx.stroke();

      // 左侧玉石图标（尺寸收敛至 58px，留出宽裕中栏文字区）
      const iconSz = Math.min(58, cardH - 18);
      const surf = this.tileCache.getTileSurface(
        def.iconCharKey,
        Math.min(6, 1 + Math.floor(lv / 8)),
        iconSz
      );
      ctx.drawImage(surf, 26, cy + (cardH - iconSz) / 2, iconSz, iconSz);

      // 右侧升级按钮坐标先算好，严格限制中间文字最大宽度防遮挡！
      const btnW = 90;
      const btnH = 40;
      const bx = w - 26 - btnW;
      const by = cy + (cardH - btnH) / 2;

      const textX = 26 + iconSz + 10;
      const maxTextW = bx - textX - 10; // 核心防压字约束！

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(`${def.name}  Lv.${lv}/${cap}`, textX, cy + 28, maxTextW);

      ctx.font = `12px ${SERIF_FONT}`;
      ctx.fillStyle = lockedByRealm ? '#7C2D12' : '#332C26';
      const unlockStage = getRealmStage(def.unlockRealmIndex);
      this.wrapText(
        ctx,
        lockedByRealm ? `需突破至【${unlockStage.badge}】境开启` : def.shortDesc,
        textX,
        cy + 54,
        maxTextW,
        17
      );

      drawRoundedRect(ctx, bx, by, btnW, btnH, 10);
      ctx.fillStyle =
        lockedByRealm || isTrueMax
          ? PALETTE.boardSlotLocked
          : isRealmCapped
            ? '#FFF5F2'
            : canBuy
              ? PALETTE.cinnabar
              : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = isRealmCapped ? PALETTE.cinnabar : PALETTE.boardLine;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 12px ${SERIF_FONT}`;
      ctx.fillStyle = canBuy ? '#FAF6EE' : isRealmCapped ? PALETTE.cinnabar : PALETTE.inkChar;
      const btnLabel = lockedByRealm
        ? `${unlockStage.badge}开启`
        : isTrueMax
          ? '已臻圆满'
          : isRealmCapped
            ? '去渡劫升限'
            : `${cost} 修为`;
      ctx.fillText(btnLabel, bx + btnW / 2, by + btnH / 2, btnW - 8);

      this.registerButton(`up_talent_${def.id}`, bx, by, btnW, btnH, () => {
        if (isRealmCapped || lockedByRealm) {
          this.sound.playClick();
          this.screen = 'achievements';
          this.showToast('突破更高修仙大境界，即可解锁更高道基等级上限！');
          return;
        }
        const res = this.save.upgradeTalent(def.id);
        if (res === 'ok') {
          this.sound.playMerge(false);
          this.showToast(`【${def.name}】精进至 Lv.${this.save.data.talents[def.id]}`);
        } else if (res === 'no_cultivation') {
          this.showToast(`修为不足 ${cost}，可通过闯关、无尽榜或七日签到获取`);
        }
      });
    });
  }

  // ==================== 4. 18 重凡仙渡劫突破页（炼气→飞升→真仙→道祖） ====================
  private renderRealmBreakthroughScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);

    const curRealm = getRealmStage(this.save.data.realmIndex);
    const bt = this.save.canBreakthroughNextRealm();
    const highestWave = this.save.getHighestWaveOverall();

    this.renderSubpageHeader(
      ctx,
      w,
      '十八重仙途 · 渡劫飞升',
      `当前尊号：【${curRealm.title}】 | 最高闯至第 ${highestWave} 关`
    );

    // 顶部【渡劫台】大卡片
    const stageCardY = 106;
    const stageCardH = 114;
    drawRoundedRect(ctx, 16, stageCardY, w - 32, stageCardH, 12);
    ctx.fillStyle = 'rgba(250, 246, 238, 0.96)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const curAv = getRealmAvatarPower(this.save.data.realmIndex);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(
      `威压：攻+${Math.round(curRealm.atkBonusRatio * 100)}% · 炉+${curRealm.hpBonusFlat} · 本尊仙术【${curAv.activeName}】`,
      24,
      stageCardY + 21,
      w - 48
    );

    if (bt.hasNext && bt.nextStage) {
      const ns = bt.nextStage;
      const ready = bt.waveMet && bt.cultivationMet;
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(
        `下一境【${ns.badge}·${ns.title.split('·')[1] ?? ''}】：需破第 ${ns.reqWave} 关(${highestWave}/${ns.reqWave}) & ${ns.breakthroughCost} 修为`,
        28,
        stageCardY + 48,
        w - 56
      );

      const btnW = w - 64;
      const btnH = 38;
      const bx = 32;
      const by = stageCardY + 66;
      drawRoundedRect(ctx, bx, by, btnW, btnH, 19);
      ctx.fillStyle = ready ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = ready ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = `bold 14px ${SERIF_FONT}`;
      ctx.fillStyle = ready ? '#FAF6EE' : PALETTE.inkMuted;
      ctx.fillText(
        ready
          ? `⚡ 引九霄天雷渡劫 · 晋升【${ns.badge}】境！`
          : !bt.waveMet
            ? `尚需闯过第 ${ns.reqWave} 关方可引动天劫`
            : `尚需积攒 ${ns.breakthroughCost - this.save.data.cultivation} 修为方可渡劫`,
        w / 2,
        by + btnH / 2,
        btnW - 20
      );

      this.registerButton('btn_do_breakthrough', bx, by, btnW, btnH, () => {
        if (this.save.breakthroughNextRealm()) {
          this.sound.playUltimateChord();
          this.breakthroughFlashTimer = 1.2;
          const after = getRealmStage(this.save.data.realmIndex);
          this.realmEraTab = after.index >= 10 ? 'immortal' : 'mortal';
          this.showToast(`⚡天雷渡劫功成！晋升【${after.title}】，仙法自动蜕变进阶！`, 3.4);
        } else {
          this.sound.playClick();
          this.showToast('尚未满足渡劫所需的最高关卡或修为条件');
        }
      });
    } else {
      ctx.textAlign = 'center';
      ctx.font = `bold 15px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText('已臻鸿蒙万古至高【道祖】之境，万劫不磨！', w / 2, stageCardY + 68);
    }

    // 凡尘十境 vs 仙界八境 vs 本命仙法(4) 三标签切换
    const tabY = stageCardY + stageCardH + 8;
    const tabGap = 6;
    const tabW = (w - 32 - tabGap * 2) / 3;
    const eraTabs: Array<{ id: RealmEraTab; label: string }> = [
      { id: 'mortal', label: '凡尘十境' },
      { id: 'immortal', label: '仙界八境' },
      { id: 'spells', label: '✦本命仙法(4)' }
    ];
    eraTabs.forEach((et, idx) => {
      const tx = 16 + idx * (tabW + tabGap);
      const active = this.realmEraTab === et.id;
      drawRoundedRect(ctx, tx, tabY, tabW, 32, 8);
      ctx.fillStyle = active ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = PALETTE.boardLine;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.font = `bold 11.5px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(et.label, tx + tabW / 2, tabY + 16);
      this.registerButton(`era_tab_${et.id}`, tx, tabY, tabW, 32, () => {
        this.sound.playClick();
        this.realmEraTab = et.id;
      });
    });

    const listTop = tabY + 40;
    const availH = h - listTop - 12;

    if (this.realmEraTab === 'spells') {
      // v4.2 四大本命仙法研习面板（6 阶随境自动进化 + 修为研习 Lv.1~20）
      const cardGap = 8;
      const cardH = Math.min(92, Math.floor((availH - cardGap * 3) / 4));
      const lvCap = this.save.getSpellLevelCap();
      IMMORTAL_SPELLS.forEach((sp, idx) => {
        const cy = listTop + idx * (cardH + cardGap);
        const curLv = this.save.getSpellLevel(sp.id);
        const evo = resolveSpellEvolution(sp.id, this.save.data.realmIndex);
        const cost = getSpellUpgradeCost(sp.id, curLv);
        const realmMet = this.save.data.realmIndex >= sp.unlockRealmIndex;
        const canAct = realmMet && curLv < lvCap && this.save.data.cultivation >= cost;

        drawRoundedRect(ctx, 16, cy, w - 32, cardH, 10);
        ctx.fillStyle = curLv > 0 ? '#FAF6EE' : 'rgba(221, 209, 188, 0.72)';
        ctx.fill();
        ctx.strokeStyle = curLv > 0 ? evo.color : PALETTE.boardLine;
        ctx.lineWidth = curLv > 0 ? 1.8 : 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 13.5px ${SERIF_FONT}`;
        ctx.fillStyle = evo.color;
        ctx.fillText(
          `【${evo.name}】${evo.stage}阶 · ${curLv > 0 ? `Lv.${curLv}/${lvCap}` : '未习得'}`,
          26,
          cy + cardH * 0.28,
          w - 140
        );

        ctx.font = `10.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.fillText(
          `${evo.desc} (CD ${getSpellCooldownSec(sp.id, Math.max(1, curLv))}s)`,
          26,
          cy + cardH * 0.68,
          w - 134
        );

        const bW = 86;
        const bH = 34;
        const bX = w - 24 - bW;
        const bY = cy + (cardH - bH) / 2;
        drawRoundedRect(ctx, bX, bY, bW, bH, 8);
        ctx.fillStyle = canAct ? PALETTE.cinnabar : PALETTE.boardSlotLocked;
        ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = `bold 11px ${SERIF_FONT}`;
        ctx.fillStyle = canAct ? '#FAF6EE' : PALETTE.inkMuted;
        const btnText = !realmMet
          ? `${getRealmStage(sp.unlockRealmIndex).badge}解锁`
          : curLv >= lvCap
            ? '本境已满'
            : curLv === 0
              ? `领悟(${formatCompactNum(cost)})`
              : `研习(${formatCompactNum(cost)})`;
        ctx.fillText(btnText, bX + bW / 2, bY + bH / 2, bW - 6);

        this.registerButton(`upgrade_spell_${sp.id}`, bX, bY, bW, bH, () => {
          const r = this.save.upgradeSpell(sp.id);
          if (r === 'ok') {
            this.sound.playUltimateChord();
            this.showToast(`【${evo.name}】研习突破至 Lv.${this.save.getSpellLevel(sp.id)}！`);
          } else if (r === 'locked_realm') {
            this.showToast(`需先突破至【${getRealmStage(sp.unlockRealmIndex).badge}】境！`);
          } else if (r === 'max_level') {
            this.showToast('已达当前境界研习上限，突破大境后可继续升重！');
          } else {
            this.showToast(`修为不足，需要 ${formatCompactNum(cost)} 修为`);
          }
        });
      });
      return;
    }

    const list = REALM_STAGES.filter((r) =>
      this.realmEraTab === 'mortal' ? r.index < 10 : r.index >= 10
    );
    // 双列紧凑排布（凡尘10个=5行×2列；仙界8个=4行×2列），一屏尽览全貌零拥挤！
    const rows = Math.ceil(list.length / 2);
    const cellH = Math.min(58, Math.floor((availH - (rows - 1) * 6) / rows));
    const cellW = (w - 38) / 2;

    list.forEach((st, i) => {
      const r = Math.floor(i / 2);
      const c = i % 2;
      const cx = 16 + c * (cellW + 6);
      const cy = listTop + r * (cellH + 6);
      const reached = this.save.data.realmIndex >= st.index;
      const isCurrent = this.save.data.realmIndex === st.index;

      drawRoundedRect(ctx, cx, cy, cellW, cellH, 9);
      ctx.fillStyle = isCurrent
        ? '#FFF5F2'
        : reached
          ? 'rgba(243, 237, 226, 0.96)'
          : 'rgba(221, 209, 188, 0.58)';
      ctx.fill();
      ctx.strokeStyle = isCurrent ? PALETTE.cinnabar : reached ? PALETTE.gold : PALETTE.boardLine;
      ctx.lineWidth = isCurrent ? 2 : 1;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = reached ? PALETTE.cinnabarDark : PALETTE.inkChar;
      ctx.fillText(
        `${st.index + 1}.【${st.badge}】${st.reqWave}关`,
        cx + 8,
        cy + cellH * 0.34,
        cellW - 16
      );

      ctx.font = `10.5px sans-serif`;
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText(
        `攻+${Math.round(st.atkBonusRatio * 100)}% · 炉+${st.hpBonusFlat} · 限Lv.${st.talentCap}`,
        cx + 8,
        cy + cellH * 0.72,
        cellW - 16
      );
    });
  }

  // ==================== 5. 七日仙缘轮回签到页 ====================
  private renderSignInScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);

    const canSign = this.save.canSignToday();
    const curCycleDay = this.save.getCurrentSignCycleDay();

    this.renderSubpageHeader(
      ctx,
      w,
      '七日仙缘 · 轮回纳福',
      `已累计签到 ${this.save.data.signTotalDays} 天 · 领满七日自动开启新一轮仙缘`
    );

    const gridTop = 118;
    const cardGap = 10;
    const cardW = (w - 36 - cardGap * 2) / 3;
    const cardH = 118;

    // 第 1 ~ 6 天（2行 × 3列）
    for (let i = 0; i < 6; i++) {
      const rw = SEVEN_DAY_REWARDS[i];
      const row = Math.floor(i / 3);
      const col = i % 3;
      const cx = 18 + col * (cardW + cardGap);
      const cy = gridTop + row * (cardH + cardGap);

      const claimedInCycle =
        rw.day < curCycleDay || (rw.day === curCycleDay && !canSign);
      const isTodayTarget = rw.day === curCycleDay && canSign;

      drawRoundedRect(ctx, cx, cy, cardW, cardH, 12);
      ctx.fillStyle = isTodayTarget
        ? '#FFF5F2'
        : claimedInCycle
          ? 'rgba(221, 209, 188, 0.72)'
          : 'rgba(250, 246, 238, 0.95)';
      ctx.fill();
      ctx.strokeStyle = isTodayTarget ? PALETTE.cinnabar : PALETTE.boardLine;
      ctx.lineWidth = isTodayTarget ? 2.2 : 1.2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 13px ${SERIF_FONT}`;
      ctx.fillStyle = isTodayTarget ? PALETTE.cinnabar : PALETTE.inkChar;
      ctx.fillText(`第 ${rw.day} 天 · ${rw.title}`, cx + cardW / 2, cy + 22, cardW - 10);

      ctx.font = `24px ${BRUSH_FONT}`;
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(`+${rw.cultivation} 修为`, cx + cardW / 2, cy + 58, cardW - 10);

      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = claimedInCycle ? PALETTE.jadeGreen : PALETTE.inkMuted;
      ctx.fillText(
        claimedInCycle
          ? '✓ 已收入囊中'
          : rw.bonusBrush > 0
            ? `额外赠灵笔×${rw.bonusBrush}`
            : '道基精进资粮',
        cx + cardW / 2,
        cy + 94,
        cardW - 10
      );
    }

    // 第 7 天鸿蒙大礼横幅大卡
    const d7 = SEVEN_DAY_REWARDS[6];
    const d7Y = gridTop + (cardH + cardGap) * 2 + 4;
    const d7H = 98;
    const d7Claimed = curCycleDay === 7 && !canSign;
    const d7Today = curCycleDay === 7 && canSign;

    drawRoundedRect(ctx, 18, d7Y, w - 36, d7H, 14);
    ctx.fillStyle = d7Today ? '#FFF5F2' : 'rgba(250, 246, 238, 0.96)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cinnabar;
    ctx.lineWidth = 2;
    ctx.stroke();

    const brushImg = this.assets.get('spirit_brush');
    if (brushImg) {
      ctx.drawImage(brushImg, 32, d7Y + 17, 64, 64);
    }

    ctx.textAlign = 'left';
    ctx.font = `bold 16px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(`第 7 天大奖 · ${d7.title}`, 108, d7Y + 28, w - 132);

    ctx.font = `bold 14px sans-serif`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(`修为 +${d7.cultivation}  ·  朱砂灵笔 +${d7.bonusBrush}`, 108, d7Y + 54, w - 132);

    ctx.font = `12px ${SERIF_FONT}`;
    ctx.fillStyle = d7Claimed ? PALETTE.jadeGreen : PALETTE.inkMuted;
    ctx.fillText(
      d7Claimed ? '✓ 本轮鸿蒙大奖已领取，明日开启新轮回！' : '满七日必得海量修为与双支改命灵笔',
      108,
      d7Y + 78,
      w - 132
    );

    // 底部签到主按钮
    const btnW = Math.min(w - 56, 290);
    const btnH = 56;
    const bx = (w - btnW) / 2;
    const by = d7Y + d7H + 22;
    this.drawPlaqueButton(
      ctx,
      canSign ? 'primary' : 'secondary',
      bx,
      by,
      btnW,
      btnH,
      canSign ? '签到纳福' : '今日已纳福',
      canSign
        ? `立即领取第 ${curCycleDay} 天仙缘厚礼`
        : `备用灵笔匣：${this.save.data.bonusBrushPool} 支 · 明日再来`
    );
    this.registerButton('btn_claim_signin', bx, by, btnW, btnH, () => {
      const rw = this.save.claimSevenDaySign();
      if (rw) {
        this.sound.playUltimateChord();
        this.showToast(
          `签到成功！获赠 ${rw.cultivation} 修为${rw.bonusBrush > 0 ? ` + 灵笔×${rw.bonusBrush}` : ''}`
        );
      } else {
        this.sound.playClick();
        this.showToast('今日仙缘礼已领，明日零点重置！');
      }
    });
  }

  // ==================== 6. 五榜 × 三域（好友/本省/全国）九州天骄风云榜 ====================
  private renderLeaderboardScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawFullBackground(ctx, 'bg_home', w, h);

    const todayKey = SeededRng.getTodayKey();
    const regOpt = getRegionOption(this.save.data.regionCode);
    const cacheKey = `${this.rankScope}_${this.rankScope === 'region' ? regOpt.code : 'all'}_${this.rankTab}`;
    const board = buildLeaderboard(
      this.rankTab,
      this.rankScope,
      regOpt.code,
      {
        bestMainWave: this.save.data.bestWave,
        bestEndlessWave: this.save.data.bestEndlessWave,
        bestTaihuangWave: Math.max(
          this.save.data.bestTaihuangWave,
          this.save.data.taihuangStage - 1
        ),
        pvpWave: Math.max(0, this.save.data.pvpStage - 1),
        realmIndex: this.save.data.realmIndex,
        todayDailyWave: this.save.data.dailyBestMap[todayKey] ?? 0
      },
      this.cloudPeersCache[cacheKey] ?? []
    );

    const scopeTitle =
      this.rankScope === 'friends'
        ? '微信好友榜'
        : this.rankScope === 'region'
          ? `${regOpt.shortName}榜`
          : '全国全服榜';

    this.renderSubpageHeader(
      ctx,
      w,
      '九州天骄 · 风云金榜',
      `【${scopeTitle}】第 ${board.playerRank.rank} 名${
        board.nextTarget
          ? ` · 距【${board.nextTarget.name}】仅差 ${Math.max(1, board.nextTarget.scoreWave - board.playerRank.scoreWave)} 关`
          : ' · 已登顶榜首！'
      }`
    );

    // 第一排：3 大榜单地域范围切换（微信好友 | 本省地域(点击可换省份) | 全国全服）
    const scopeY = 101;
    const scopeGap = 6;
    const scopeW = (w - 28 - scopeGap * 2) / 3;
    const scopes: Array<{ id: LeaderboardScope; label: string }> = [
      { id: 'friends', label: '👥 微信好友' },
      { id: 'region', label: `📍 ${regOpt.shortName}↻` },
      { id: 'national', label: '🌏 全国全服' }
    ];
    scopes.forEach((sc, idx) => {
      const sx = 14 + idx * (scopeW + scopeGap);
      const active = this.rankScope === sc.id;
      drawRoundedRect(ctx, sx, scopeY, scopeW, 28, 14);
      ctx.fillStyle = active ? '#1F2937' : 'rgba(243, 237, 226, 0.94)';
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FDE68A' : PALETTE.inkChar;
      ctx.fillText(sc.label, sx + scopeW / 2, scopeY + 14, scopeW - 6);

      this.registerButton(`rank_scope_${sc.id}`, sx, scopeY, scopeW, 28, () => {
        this.sound.playClick();
        if (sc.id === 'region' && this.rankScope === 'region') {
          const curIdx = REGIONS.findIndex((r) => r.code === regOpt.code);
          const nextReg = REGIONS[(curIdx + 1) % REGIONS.length];
          this.save.setRegionCode(nextReg.code);
          this.showToast(`已切换本省赛区：【${nextReg.shortName} · ${nextReg.fullName}】`);
          this.refreshCloudPeers(this.rankTab, 'region');
          return;
        }
        this.rankScope = sc.id;
        if (sc.id === 'region') {
          this.showToast(`当前赛区：${regOpt.shortName}（再次点击可切换其他省份）`);
        }
        this.refreshCloudPeers(this.rankTab, sc.id);
      });
    });

    // 第二排：5 大玩法分榜切换（万劫无尽 | 太荒九曲 | 万仙论道 | 每日渡劫 | 仙途境界）
    const tabs: Array<{ id: LeaderboardTab; label: string }> = [
      { id: 'endless', label: '无尽榜' },
      { id: 'taihuang', label: '太荒九曲' },
      { id: 'pvp', label: '万仙论道' },
      { id: 'daily', label: '每日渡劫' },
      { id: 'realm', label: '仙途境界' }
    ];
    const tabY = scopeY + 34;
    const tabGap = 4;
    const tabW = (w - 28 - tabGap * 4) / 5;
    tabs.forEach((t, i) => {
      const tx = 14 + i * (tabW + tabGap);
      const active = this.rankTab === t.id;
      drawRoundedRect(ctx, tx, tabY, tabW, 30, 7);
      ctx.fillStyle = active ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(t.label, tx + tabW / 2, tabY + 15, tabW - 4);
      this.registerButton(`rank_tab_${t.id}`, tx, tabY, tabW, 30, () => {
        this.sound.playClick();
        this.rankTab = t.id;
        this.refreshCloudPeers(t.id, this.rankScope);
      });
    });

    // 展示前 8 名 + 若玩家在 8 名开外则固定在最后两行展示上一名与玩家本人！
    const displayRows = board.list.slice(0, 8);
    if (!displayRows.some((r) => r.isPlayer)) {
      if (board.nextTarget && !displayRows.includes(board.nextTarget)) {
        displayRows[6] = board.nextTarget;
      }
      displayRows[7] = board.playerRank;
    }

    const listTop = tabY + 37;
    const bottomAreaH = 64 + this.safeArea.bottom;
    const availH = h - listTop - bottomAreaH;
    const rowGap = 5;
    const rowH = Math.min(50, Math.floor((availH - 7 * rowGap) / 8));

    const unitSuffix =
      this.rankTab === 'pvp'
        ? '阶'
        : this.rankTab === 'taihuang'
          ? '关'
          : this.rankTab === 'daily'
            ? '关'
            : '层';

    displayRows.forEach((entry, idx) => {
      const ry = listTop + idx * (rowH + rowGap);
      drawRoundedRect(ctx, 14, ry, w - 28, rowH, 8);
      ctx.fillStyle = entry.isPlayer ? '#FFF5F2' : 'rgba(250, 246, 238, 0.94)';
      ctx.fill();
      ctx.strokeStyle = entry.isPlayer
        ? PALETTE.cinnabar
        : entry.rank <= 3
          ? PALETTE.gold
          : PALETTE.boardLine;
      ctx.lineWidth = entry.isPlayer || entry.rank <= 3 ? 1.7 : 1;
      ctx.stroke();

      // 排名徽章
      const rkX = 32;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 13px sans-serif`;
      ctx.fillStyle =
        entry.rank === 1
          ? '#C83E37'
          : entry.rank === 2
            ? '#D97706'
            : entry.rank === 3
              ? '#7C3AED'
              : PALETTE.inkMuted;
      ctx.fillText(`#${entry.rank}`, rkX, ry + rowH / 2);

      // 境界印
      drawRoundedRect(ctx, 52, ry + (rowH - 20) / 2, 40, 20, 5);
      ctx.fillStyle = entry.isPlayer ? PALETTE.cinnabar : PALETTE.inkMountain;
      ctx.fill();
      ctx.font = `bold 10.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#FAF6EE';
      ctx.fillText(entry.realmBadge, 72, ry + rowH / 2);

      // 姓名与宗门/地区
      ctx.textAlign = 'left';
      ctx.font = `bold 12.5px ${SERIF_FONT}`;
      ctx.fillStyle = entry.isPlayer ? PALETTE.cinnabarDark : PALETTE.inkChar;
      ctx.fillText(
        `${entry.name} · ${entry.sect}`,
        100,
        ry + rowH / 2,
        w - 192
      );

      // 右侧层数/关卡成绩
      ctx.textAlign = 'right';
      ctx.font = `bold 13px sans-serif`;
      ctx.fillStyle = PALETTE.cinnabar;
      ctx.fillText(
        this.rankTab === 'daily'
          ? `今日 ${entry.scoreWave} 关`
          : `${entry.scoreWave} ${unitSuffix}`,
        w - 24,
        ry + rowH / 2
      );
    });

    // 底部双按钮：【立即冲对应榜单】 + 【分享战绩】（严格避开 iOS Home 条安全区）
    const btnY = h - 56 - this.safeArea.bottom;
    const halfW = (w - 38) / 2;
    const goTitle =
      this.rankTab === 'taihuang'
        ? '冲太荒榜'
        : this.rankTab === 'pvp'
          ? '冲论道榜'
          : this.rankTab === 'daily'
            ? '冲今日榜'
            : this.rankTab === 'realm'
              ? '前往渡劫'
              : '冲无尽榜';
    this.drawPlaqueButton(
      ctx,
      'primary',
      14,
      btnY,
      halfW,
      44,
      goTitle,
      '立即挑战刷新名次'
    );
    this.registerButton('rank_go_fight', 14, btnY, halfW, 44, () => {
      this.sound.playUltimateChord();
      if (this.rankTab === 'taihuang') {
        this.taihuangSession.startRun();
        this.screen = 'taihuang_battle';
      } else if (this.rankTab === 'pvp') {
        this.pvpSession.startMatch();
        this.screen = 'pvp_battle';
      } else if (this.rankTab === 'realm') {
        this.realmEraTab = this.save.data.realmIndex >= 10 ? 'immortal' : 'mortal';
        this.screen = 'achievements';
      } else {
        this.session.startNewRun(
          this.rankTab === 'daily' ? 'daily_seed' : 'endless_tower',
          false,
          1
        );
        this.screen = 'battle';
      }
    });

    const shareX = 14 + halfW + 10;
    this.drawPlaqueButton(ctx, 'secondary', shareX, btnY, halfW, 44, '分享战绩', '记录当前仙榜排名');
    this.registerButton('rank_share', shareX, btnY, halfW, 44, () => {
      this.sound.playClick();
      this.shareCurrentHonor(board.playerRank.rank);
    });
  }

  // ==================== 7. 4-Tab 全数值属性速查录 ====================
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

    ctx.save();
    const backY = Math.max(14, Math.min(46, this.safeArea.top > 0 ? this.safeArea.top + 4 : 14));
    const tabY = Math.max(backY + 42, this.safeArea.capsuleBottom > 0 ? this.safeArea.capsuleBottom + 4 : 60);
    const headerH = tabY + 42;
    ctx.fillStyle = 'rgba(243, 237, 226, 0.96)';
    ctx.fillRect(0, 0, w, headerH);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.beginPath();
    ctx.moveTo(0, headerH);
    ctx.lineTo(w, headerH);
    ctx.stroke();

    drawRoundedRect(ctx, 14, backY, 68, 32, 8);
    ctx.fillStyle = isBattleOverlay ? PALETTE.cinnabar : PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = isBattleOverlay ? '#FAF6EE' : PALETTE.inkChar;
    ctx.fillText(isBattleOverlay ? '返回战局' : '◀ 归宗', 48, backY + 16);
    this.registerButton('btn_close_codex', 14, backY, 68, 32, () => {
      this.sound.playClick();
      if (isBattleOverlay) this.inBattleGuideOpen = false;
      else this.screen = 'home';
    });

    ctx.font = `24px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    const titleMaxW = Math.max(120, Math.min(w - 110, this.safeArea.capsuleLeft - 96));
    ctx.fillText('属性面板 & 克制速查录', 90 + titleMaxW / 2, backY + 16, titleMaxW);

    const tabs: Array<{ id: CodexTab; label: string }> = [
      { id: 'fusion', label: '融合(8)' },
      { id: 'secret', label: '秘传字(7)' },
      { id: 'basic', label: '基础(8)' },
      { id: 'idiom', label: '神通(4)' },
      { id: 'counter_boss', label: '克制&Boss' }
    ];
    const tabGap = 4;
    const tabW = (w - 20 - tabGap * 4) / 5;
    tabs.forEach((t, i) => {
      const tx = 10 + i * (tabW + tabGap);
      const active = this.codexTab === t.id;
      drawRoundedRect(ctx, tx, tabY, tabW, 36, 7);
      ctx.fillStyle = active ? PALETTE.cinnabar : PALETTE.boardSlotBg;
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.goldBright : PALETTE.boardLine;
      ctx.stroke();
      ctx.font = `bold 11px ${SERIF_FONT}`;
      ctx.fillStyle = active ? '#FAF6EE' : PALETTE.inkChar;
      ctx.fillText(t.label, tx + tabW / 2, tabY + 18, tabW - 4);
      this.registerButton(`tab_${t.id}`, tx, tabY, tabW, 36, () => {
        this.sound.playClick();
        this.codexTab = t.id;
        this.codexPage = 0;
      });
    });

    if (isBattleOverlay) {
      ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
      ctx.fillRect(0, headerH, w, h - headerH);
    }

    const startY = headerH + 8;
    const bottomSafe = Math.max(12, this.safeArea.bottom + 8);
    const pagerH = 44;
    const availH = h - startY - bottomSafe;

    const renderPager = (totalPages: number, pageY: number) => {
      if (totalPages <= 1) return;
      const curPage = Math.min(this.codexPage, totalPages - 1);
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
      this.registerButton('codex_prev_page', prevX, pageY, btnW, btnH, () => {
        if (curPage > 0) {
          this.sound.playClick();
          this.codexPage = curPage - 1;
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
      this.registerButton('codex_next_page', nextX, pageY, btnW, btnH, () => {
        if (curPage < totalPages - 1) {
          this.sound.playClick();
          this.codexPage = curPage + 1;
        }
      });
    };

    if (this.codexTab === 'fusion') {
      const pageSize = 4;
      const totalPages = Math.ceil(FUSION_CHARS.length / pageSize);
      const page = Math.min(this.codexPage, totalPages - 1);
      const slice = FUSION_CHARS.slice(page * pageSize, (page + 1) * pageSize);
      const listH = availH - pagerH - 6;
      const cardH = Math.min(118, Math.floor((listH - 3 * 8) / 4));

      slice.forEach((fCfg, i) => {
        const rec = FUSION_RECIPES.find((r) => r.resultKey === fCfg.key)!;
        const aCfg = ALL_CHARS_MAP[rec.a];
        const bCfg = ALL_CHARS_MAP[rec.b];
        const elem = ELEMENT_META[fCfg.element];
        const unlocked = isFusionRecipeUnlocked(fCfg.key, this.save.data.unlockedChars);
        const cy = startY + i * (cardH + 8);

        drawRoundedRect(ctx, 14, cy, w - 28, cardH, 10);
        ctx.fillStyle = unlocked ? '#FAF6EE' : 'rgba(235, 226, 211, 0.92)';
        ctx.fill();
        ctx.strokeStyle = unlocked ? PALETTE.gold : PALETTE.boardLine;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        const iconSz = Math.min(64, cardH - 18);
        const surf = this.tileCache.getTileSurface(fCfg.key, unlocked ? 6 : 2, iconSz);
        ctx.drawImage(surf, 20, cy + (cardH - iconSz) / 2, iconSz, iconSz);

        const textX = 28 + iconSz;
        const maxTextW = w - textX - 22;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 14.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText(
          `【${aCfg?.hanzi}+${bCfg?.hanzi}】→ ${fCfg.hanzi}·${fCfg.subtitle} [${elem.short}]`,
          textX,
          cy + 22,
          maxTextW
        );

        const atkLv2 = getCharPanelAtk(fCfg.key, 2);
        const atkLv9 = formatCompactNum(getCharPanelAtk(fCfg.key, 9));
        ctx.font = `bold 12px ${SERIF_FONT}`;
        ctx.fillStyle = unlocked ? '#1E3A5F' : '#7C2D12';
        ctx.fillText(
          unlocked
            ? `✓ 已领悟 | Lv.2攻${atkLv2} → Lv.9攻${atkLv9} | 暴击${Math.round(fCfg.critRate * 100)}%`
            : `未解锁：${fCfg.unlockRequirementText ?? ''}`,
          textX,
          cy + 45,
          maxTextW
        );

        ctx.font = `12px ${SERIF_FONT}`;
        ctx.fillStyle = '#332C26';
        this.wrapText(
          ctx,
          fCfg.desc.replace(/^【[^】]+】/, ''),
          textX,
          cy + 68,
          maxTextW,
          17
        );
      });
      renderPager(totalPages, h - bottomSafe - 36);
    } else if (this.codexTab === 'secret') {
      const pageSize = 4;
      const totalPages = Math.ceil(SECRET_UNLOCK_CHARS.length / pageSize);
      const page = Math.min(this.codexPage, totalPages - 1);
      const slice = SECRET_UNLOCK_CHARS.slice(page * pageSize, (page + 1) * pageSize);
      const listH = availH - pagerH - 6;
      const cardH = Math.min(118, Math.floor((listH - 3 * 8) / 4));

      slice.forEach((c, idx) => {
        const unlocked = this.save.data.unlockedChars.includes(c.key);
        const cy = startY + idx * (cardH + 8);
        drawRoundedRect(ctx, 14, cy, w - 28, cardH, 10);
        ctx.fillStyle = unlocked ? '#FFFDF8' : 'rgba(235, 226, 211, 0.92)';
        ctx.fill();
        ctx.strokeStyle = unlocked ? PALETTE.jadeGreen : PALETTE.gold;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        const iconSz = Math.min(64, cardH - 18);
        const surf = this.tileCache.getTileSurface(c.key, unlocked ? 7 : 2, iconSz);
        ctx.drawImage(surf, 20, cy + (cardH - iconSz) / 2, iconSz, iconSz);

        const tx = 28 + iconSz;
        const maxTextW = w - tx - 22;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 14.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText(
          `【${c.hanzi}·${c.subtitle}】${c.roleLabel}`,
          tx,
          cy + 22,
          maxTextW
        );

        ctx.font = `bold 12px ${SERIF_FONT}`;
        ctx.fillStyle = unlocked ? '#065F46' : '#7C2D12';
        ctx.fillText(
          unlocked
            ? `✓ 已领悟 | Lv.9攻 ${formatCompactNum(getCharPanelAtk(c.key, 9))}`
            : `获取途径：${c.unlockRequirementText ?? ''}`,
          tx,
          cy + 45,
          maxTextW
        );

        ctx.font = `12px ${SERIF_FONT}`;
        ctx.fillStyle = '#332C26';
        this.wrapText(ctx, c.desc, tx, cy + 68, maxTextW, 17);
      });
      renderPager(totalPages, h - bottomSafe - 36);
    } else if (this.codexTab === 'idiom') {
      const cardH = Math.min(128, Math.floor((availH - 24) / 4));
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
        ctx.textBaseline = 'middle';
        ctx.font = `bold 15px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        ctx.fillText(
          `【${idm.name}】 需在场：${idm.requiredHanzi.join(' + ')}`,
          22,
          cy + cardH * 0.22,
          w - 44
        );

        ctx.font = `bold 12.5px ${SERIF_FONT}`;
        ctx.fillStyle = '#7C2D12';
        ctx.fillText(
          `威力：${idm.atkScalePercent}%全队总攻 + ${idm.flatBaseDmg}×关卡 | 冷却 ${idm.cooldownSec}s`,
          22,
          cy + cardH * 0.48,
          w - 44
        );

        ctx.font = `bold 12px ${SERIF_FONT}`;
        ctx.fillStyle = elem.color;
        ctx.fillText(idm.counterTip, 22, cy + cardH * 0.7, w - 44);

        ctx.font = `12px ${SERIF_FONT}`;
        ctx.fillStyle = '#332C26';
        ctx.fillText(idm.desc, 22, cy + cardH * 0.88, w - 44);
      });
    } else if (this.codexTab === 'basic') {
      const pageSize = 4;
      const totalPages = Math.ceil(BASIC_CHARS.length / pageSize);
      const page = Math.min(this.codexPage, totalPages - 1);
      const slice = BASIC_CHARS.slice(page * pageSize, (page + 1) * pageSize);
      const listH = availH - pagerH - 6;
      const cardH = Math.min(118, Math.floor((listH - 3 * 8) / 4));

      slice.forEach((c, idx) => {
        const cy = startY + idx * (cardH + 8);

        drawRoundedRect(ctx, 14, cy, w - 28, cardH, 10);
        ctx.fillStyle = '#FAF6EE';
        ctx.fill();
        ctx.strokeStyle = PALETTE.boardLine;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        const iconSz = Math.min(64, cardH - 18);
        const surf = this.tileCache.getTileSurface(c.key, 1, iconSz);
        ctx.drawImage(surf, 20, cy + (cardH - iconSz) / 2, iconSz, iconSz);

        const tx = 28 + iconSz;
        const maxTextW = w - tx - 22;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 14.5px ${SERIF_FONT}`;
        ctx.fillStyle = PALETTE.inkChar;
        const atk1 = getCharPanelAtk(c.key, 1);
        const atk9 = formatCompactNum(getCharPanelAtk(c.key, 9));
        const statLine =
          c.key === 'zhen'
            ? '十字4格友军：攻速+35% · 伤害+25% · 暴击+8%'
            : c.key === 'ju'
              ? 'Lv.1→9每3秒产灵：4 → 10 → … → 300 → 2800'
              : `Lv.1攻 ${atk1} → Lv.9攻 ${atk9} | 暴击 ${Math.round(c.critRate * 100)}% | 穿甲 ${Math.round(c.armorPen * 100)}%`;

        ctx.fillText(`【${c.hanzi}】${c.roleLabel}`, tx, cy + 22, maxTextW);
        ctx.font = `bold 12px ${SERIF_FONT}`;
        ctx.fillStyle = '#1E3A5F';
        ctx.fillText(statLine, tx, cy + 45, maxTextW);

        ctx.font = `12px ${SERIF_FONT}`;
        ctx.fillStyle = '#332C26';
        this.wrapText(ctx, c.desc, tx, cy + 68, maxTextW, 17);
      });
      renderPager(totalPages, h - bottomSafe - 36);
    } else {
      drawRoundedRect(ctx, 14, startY, w - 28, 68, 9);
      ctx.fillStyle = '#FAF6EE';
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 13.5px ${SERIF_FONT}`;
      ctx.fillStyle = '#7C2D12';
      ctx.fillText('【五灵相克法则】克制伤害 +50%+破甲 · 被克伤害 -25%', w / 2, startY + 21, w - 36);

      ctx.font = `bold 12.5px ${SERIF_FONT}`;
      ctx.fillStyle = PALETTE.inkChar;
      ctx.fillText(
        '【金】克【风】→【风】克【雷】→【雷】克【冰】→【冰】克【火】→【火】克【金】',
        w / 2,
        startY + 46,
        w - 32
      );

      const pageSize = 4;
      const totalPages = Math.ceil(CODEX_BOSS_ROSTER.length / pageSize);
      const page = Math.min(this.codexPage, totalPages - 1);
      const slice = CODEX_BOSS_ROSTER.slice(page * pageSize, (page + 1) * pageSize);

      const bStartY = startY + 76;
      const listH = availH - 76 - pagerH - 6;
      const bCardH = Math.min(98, Math.floor((listH - 3 * 7) / 4));
      slice.forEach((b, localIdx) => {
        const idx = page * pageSize + localIdx;
        const by = bStartY + localIdx * (bCardH + 7);
        const elem = ELEMENT_META[b.element];
        const isMajor = idx >= 4;
        drawRoundedRect(ctx, 14, by, w - 28, bCardH, 9);
        ctx.fillStyle = idx >= 6 ? '#FDF4FF' : isMajor ? '#FFF7ED' : '#FAF6EE';
        ctx.fill();
        ctx.strokeStyle = idx >= 6 ? '#9333EA' : isMajor ? PALETTE.gold : PALETTE.boardLine;
        ctx.lineWidth = isMajor ? 1.5 : 1.1;
        ctx.stroke();

        const bImg = this.assets.get(b.spriteKey);
        const bSz = Math.min(56, bCardH - 14);
        if (bImg && bImg.width) {
          ctx.drawImage(bImg, 20, by + (bCardH - bSz) / 2, bSz, bSz);
        }

        const tx = 28 + bSz;
        const maxTextW = w - tx - 20;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = `bold 14px ${SERIF_FONT}`;
        ctx.fillStyle = idx >= 6 ? '#581C87' : PALETTE.inkChar;
        ctx.fillText(
          `【${b.stageBadge}】${b.name} [${elem.short}属]`,
          tx,
          by + 24,
          maxTextW
        );

        ctx.font = `12px ${SERIF_FONT}`;
        ctx.fillStyle = '#332C26';
        this.wrapText(ctx, b.desc, tx, by + 50, maxTextW, 17);
      });
      renderPager(totalPages, h - bottomSafe - 36);
    }

    ctx.restore();
  }

  private renderSubpageHeader(
    ctx: CanvasRenderingContext2D,
    w: number,
    title: string,
    sub: string
  ): void {
    ctx.save();
    const backY = Math.max(20, Math.min(34, this.safeArea.top + 4));
    ctx.fillStyle = 'rgba(243, 237, 226, 0.94)';
    ctx.fillRect(0, 0, w, 96);
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.beginPath();
    ctx.moveTo(0, 96);
    ctx.lineTo(w, 96);
    ctx.stroke();

    drawRoundedRect(ctx, 14, backY, 62, 32, 9);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('◀ 归宗', 45, backY + 16);
    this.registerButton('btn_back_home', 14, backY, 62, 32, () => {
      this.sound.playClick();
      this.screen = 'home';
    });

    ctx.font = `25px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(title, w / 2 + 22, backY + 16, w - 104);

    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(sub, w / 2, Math.max(76, backY + 46), w - 28);
    ctx.restore();
  }

  // ==================== 8. 【合规改造】丹炉濒碎 · 逆天续命弹窗（无诱导分享） ====================
  private renderReviveModal(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    this.drawModalBackdrop(ctx, w, h);
    const mw = w - 36;
    const mh = 326;
    const mx = 18;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '丹炉濒碎 · 逆天续命');

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold 15px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(`当前已闯至第 ${this.session.wave} 关，岂能功亏一篑！`, w / 2, my + 86, mw - 32);

    ctx.font = `13px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText('激活宗门护道阵：震退清场 + 丹炉回血60% + 赐【道】字！', w / 2, my + 116, mw - 32);

    const b1Y = my + 146;
    const useVideo = this.adManager.isEnabled();
    this.drawPlaqueButton(
      ctx,
      'primary',
      mx + 22,
      b1Y,
      mw - 44,
      56,
      useVideo ? '观仙影 · 逆天续命' : '宗门护道 · 免费续命',
      '每局限 1 次 · 立即重振丹阵再战'
    );
    this.registerButton('btn_revive_confirm', mx + 22, b1Y, mw - 44, 56, async () => {
      this.sound.playClick();
      if (useVideo) {
        await this.adManager.reward('REVIVE_FURNACE', () => {
          this.session.executeRevive();
        });
      } else {
        // 零诱导合规：无激励视频时直接免费触发每局限 1 次宗门护道续命，不捆绑强制分享
        this.session.executeRevive();
      }
    });

    const b2Y = b1Y + 66;
    const halfBtnW = (mw - 54) / 2;
    drawRoundedRect(ctx, mx + 22, b2Y, halfBtnW, 36, 18);
    ctx.fillStyle = '#FEF9E7';
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.stroke();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = '#9A6B16';
    ctx.fillText('分享给好友', mx + 22 + halfBtnW / 2, b2Y + 18);
    this.registerButton('btn_revive_share_opt', mx + 22, b2Y, halfBtnW, 36, async () => {
      this.sound.playClick();
      await this.platform.shareContent({
        title: `我在《汉字修仙》闯到了第 ${this.session.wave} 关，一起来切磋阵法！`,
        query: `wave=${this.session.wave}`
      });
    });

    const declineX = mx + 22 + halfBtnW + 10;
    drawRoundedRect(ctx, declineX, b2Y, halfBtnW, 36, 18);
    ctx.fillStyle = PALETTE.boardSlotBg;
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardLine;
    ctx.stroke();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText('结算修为', declineX + halfBtnW / 2, b2Y + 18);
    this.registerButton('btn_revive_decline', declineX, b2Y, halfBtnW, 36, () => {
      this.sound.playClick();
      this.session.declineReviveAndFinish();
    });
  }

  // ==================== 9. 其余战斗弹窗 ====================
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
    const mh = 368;
    const mx = 32;
    const my = (h - mh) / 2;
    this.drawScrollPanel(ctx, mx, my, mw, mh, '丹阵暂歇');

    const b1Y = my + 78;
    this.drawPlaqueButton(ctx, 'primary', mx + 24, b1Y, mw - 48, 50, '继续护炉', '重返演武场');
    this.registerButton('pause_resume', mx + 24, b1Y, mw - 48, 50, () => {
      this.sound.playClick();
      this.session.paused = false;
    });

    const bMuteY = b1Y + 60;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      mx + 24,
      bMuteY,
      mw - 48,
      46,
      this.save.data.muted ? '仙乐音效：已静音' : '仙乐音效：已开启',
      '点击随时切换古筝国风音效'
    );
    this.registerButton('pause_toggle_mute', mx + 24, bMuteY, mw - 48, 46, () => {
      this.save.data.muted = !this.save.data.muted;
      this.sound.setMuted(this.save.data.muted);
      this.save.persist();
      if (!this.save.data.muted) this.sound.playClick();
    });

    const b2Y = bMuteY + 56;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      mx + 24,
      b2Y,
      mw - 48,
      46,
      '重温新手教学',
      '从头演练合成与五行融合'
    );
    this.registerButton('pause_replay_tut', mx + 24, b2Y, mw - 48, 46, () => {
      this.sound.playClick();
      this.session.startNewRun('defense', true, 1);
    });

    const b3Y = b2Y + 56;
    this.drawPlaqueButton(
      ctx,
      'secondary',
      mx + 24,
      b3Y,
      mw - 48,
      46,
      '保存归宗',
      '保留当前关卡进度返回山门'
    );
    this.registerButton('pause_exit', mx + 24, b3Y, mw - 48, 46, () => {
      this.sound.playClick();
      this.save.saveBattleSnapshot(this.session.exportSnapshot());
      this.session.paused = false;
      this.screen = 'home';
    });
  }

  private renderTutorialOverlay(ctx: CanvasRenderingContext2D, w: number, _h: number): void {
    const step = this.session.tutorialStep;
    if (step <= 0) return;

    ctx.save();
    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 5.5);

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
      ctx.fillText(
        '① 废字拖入右下【熔炉】返80%灵石，满5次送万能升阶【道】字；',
        cardX + 14,
        cardY + 45,
        cardW - 28
      );
      ctx.fillText(
        '② 凑齐指定四字自动放全屏神通，左下【灵笔】可定向三选一改字；',
        cardX + 14,
        cardY + 65,
        cardW - 28
      );
      ctx.fillText(
        '③ 五灵相克(+50%伤)，随时点左下【属性速查】看配方与妖王弱点！',
        cardX + 14,
        cardY + 85,
        cardW - 28
      );

      for (const r of [this.brushBoxRect, this.meltRect]) {
        drawRoundedRect(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 13);
        ctx.strokeStyle = PALETTE.goldBright;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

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

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tx, ty - 6);
    ctx.lineTo(tx - 6, ty - 16);
    ctx.lineTo(tx + 6, ty - 16);
    ctx.closePath();
    ctx.fill();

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
    const mh = 436;
    const mx = 17;
    const my = (h - mh) / 2;
    this.drawScrollPanel(
      ctx,
      mx,
      my,
      mw,
      mh,
      this.session.victory ? '破界飞升 · 功德圆满' : '渡劫战报 · 道基永存'
    );

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `42px ${BRUSH_FONT}`;
    ctx.fillStyle = PALETTE.cinnabar;
    ctx.fillText(
      this.session.mode === 'endless_tower'
        ? `无尽天梯第 ${this.session.wave} 层`
        : `镇守第 ${this.session.wave} 关`,
      w / 2,
      my + 96
    );

    ctx.font = `bold 15px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkChar;
    ctx.fillText(`结算获赠修为：+${this.session.earnedCultivation}`, w / 2, my + 136);

    ctx.font = `12.5px ${SERIF_FONT}`;
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.fillText(this.session.endSummaryText, w / 2, my + 162);

    // 预留流量主核心激励位 DOUBLE_CULTIVATION（一期每日免费赐福3次，二期开流量主无缝转激励视频双倍修为）
    const useAd = this.adManager.isEnabled();
    const freeLeft = this.save.getRemainingSettleWelfare();
    const canWf = !this.session.welfareBonusClaimed && (useAd || freeLeft > 0);
    const wfY = my + 186;
    drawRoundedRect(ctx, mx + 24, wfY, mw - 48, 40, 10);
    ctx.fillStyle = canWf ? '#FEF9E7' : PALETTE.boardSlotLocked;
    ctx.fill();
    ctx.strokeStyle = canWf ? PALETTE.gold : PALETTE.boardLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.font = `bold 12px ${SERIF_FONT}`;
    ctx.fillStyle = canWf ? '#9A6B16' : PALETTE.inkMuted;
    ctx.fillText(
      this.session.welfareBonusClaimed
        ? '✓ 本局赐福修为已加领'
        : useAd
          ? `🎬 观仙影赐福 · 额外再领 +${this.session.earnedCultivation} 双倍修为`
          : freeLeft > 0
            ? `🎁 宗门赐福 · 免费加领 +50% 修为 (今日余 ${freeLeft}/3 次)`
            : '今日免费赐福已满（明日重置）',
      w / 2,
      wfY + 20,
      mw - 58
    );
    this.registerButton('end_welfare_double', mx + 24, wfY, mw - 48, 40, async () => {
      if (!canWf) return;
      if (useAd) {
        await this.adManager.reward('DOUBLE_CULTIVATION', () => {
          const extra = this.save.consumeSettleWelfareBonus(this.session.earnedCultivation, true);
          if (extra > 0) {
            this.session.earnedCultivation += extra;
            this.session.welfareBonusClaimed = true;
            this.sound.playUltimateChord();
            this.showToast(`仙影赐福！额外入账 +${extra} 修为！`);
          }
        });
      } else {
        const extra = this.save.consumeSettleWelfareBonus(this.session.earnedCultivation, false);
        if (extra > 0) {
          this.session.earnedCultivation += extra;
          this.session.welfareBonusClaimed = true;
          this.sound.playUltimateChord();
          this.showToast(`宗门赐福！额外获赠 +${extra} 修为！`);
        }
      }
    });

    let btnY = wfY + 50;
    if (this.session.victory && !this.session.endlessMode) {
      this.drawPlaqueButton(
        ctx,
        'primary',
        mx + 24,
        btnY,
        mw - 48,
        52,
        '飞升仙界继续闯关',
        '保留当前神阵冲击第 301+ 仙界关'
      );
      this.registerButton('end_go_endless', mx + 24, btnY, mw - 48, 52, () => {
        this.sound.playUltimateChord();
        this.session.enterEndlessAfterVictory();
      });
      btnY += 60;
    } else {
      const nextStart =
        this.session.mode === 'defense' && this.useChapterSkip
          ? this.save.getUnlockedChapterStartWave()
          : 1;
      this.drawPlaqueButton(
        ctx,
        'primary',
        mx + 24,
        btnY,
        mw - 48,
        52,
        '重整丹阵 · 再战',
        nextStart > 1 ? `从第 ${nextStart} 关传送阵再度出发` : '携新修为再度冲击榜单'
      );
      this.registerButton('end_retry', mx + 24, btnY, mw - 48, 52, () => {
        this.sound.playUltimateChord();
        this.session.startNewRun(this.session.mode, false, nextStart);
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
    this.drawPlaqueButton(ctx, 'secondary', backX, btnY, halfW, 48, '归返山门', '升道基/看榜单');
    this.registerButton('end_back_home', backX, btnY, halfW, 48, () => {
      this.sound.playClick();
      this.screen = 'home';
    });
  }

  // ==================== 10. 通用绘制与输入 ====================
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
    const mainFont = Math.min(Math.round(h * (subtitle ? 0.36 : 0.46)), 24);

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
      ctx.font = `bold ${Math.min(11.5, Math.max(9.5, Math.round(h * 0.155)))}px ${SERIF_FONT}`;
      ctx.fillStyle = isPrimary ? '#FCE6B4' : PALETTE.inkMuted;
      ctx.fillText(subtitle, x + w / 2, y + h * 0.66, safeMaxW);
    }
    ctx.restore();
  }

  private drawModalBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = 'rgba(24, 20, 17, 0.6)';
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
    const posterCanvas = this.posterRenderer.renderPoster(this.session, this.save.data.realmIndex);
    const title =
      this.session.mode === 'daily_seed'
        ? `今日渡劫我守到第 ${this.session.wave} 关，同样的字牌你能过几关？`
        : this.session.mode === 'endless_tower'
          ? `万劫无尽榜我冲到了第 ${this.session.wave} 层！敢来破我的记录吗？`
          : `十八重仙途！我在《汉字修仙》镇守至第 ${this.session.wave} 关！`;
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

  private async shareCurrentHonor(rankNum?: number): Promise<void> {
    if (!FEATURE_FLAGS.enableShare) return;
    const realm = getRealmStage(this.save.data.realmIndex);
    const rankStr = rankNum ? `位列九州风云榜第 ${rankNum} 名，` : '';
    await this.platform.shareContent({
      title: `吾已修成【${realm.title}】，${rankStr}邀道友共闯十八重仙劫！`
    });
    this.telemetry.track('share_and_retention', {
      scene: 'home_or_rank_invite',
      bestWave: this.save.getHighestWaveOverall()
    });
    this.showToast(
      this.platform.platformName === 'web'
        ? '天骄战绩口令已复制，可发送给好友比拼！'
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
        this.session.pendingRevivePrompt ||
          this.session.pendingRelicChoices ||
          this.session.pendingEncounterChoices ||
          this.session.brushChoices ||
          this.inBattleGuideOpen ||
          this.session.paused ||
          this.session.runEnded
      );

    if (this.screen === 'battle' && !modalBlocking) {
      const cell = this.hitTestBoardCell(px, py);
      if (cell && cell.unlocked && cell.tile) {
        if (this.session.selectingBrushTarget) {
          if (!this.session.openBrushOnCell(cell)) {
            this.showToast('融合神字与万能【道】无需改写，请点选基础字块');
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

    // 模式二（万仙个人论道）棋盘拖拽与灵笔改字交互（暂停/弹窗期间放行给底层弹窗按钮）
    if (
      this.screen === 'pvp_battle' &&
      !this.inBattleGuideOpen &&
      !this.pvpSession.paused &&
      !this.pvpSession.ended &&
      !this.pvpSession.pendingRevivePrompt &&
      !this.pvpSession.brushChoices
    ) {
      const r = this.extraRenderer.pvpBoardRect;
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        const col = Math.floor(((px - r.x) / r.w) * 5);
        const row = Math.floor(((py - r.y) / r.h) * 5);
        const cell = this.pvpSession.playerBoard.getCell(row, col);
        if (cell && cell.unlocked && cell.tile) {
          this.pvpSession.inspectedCell = cell;
          if (this.pvpSession.selectingBrushTarget) {
            if (!this.pvpSession.openBrushOnCell(cell)) {
              this.showToast('融合神字与万能【道】无需改写，请点选基础字块');
            }
            return;
          }
          this.extraRenderer.pvpDraggingCell = cell;
          this.extraRenderer.pvpDragX = px;
          this.extraRenderer.pvpDragY = py;
          return;
        }
      }
    }

    // 模式三（太荒九曲阵）18 座灵脉阵台 3D 修士拖拽合成与灵笔改命交互（暂停/弹窗期间放行给底层弹窗按钮）
    if (
      this.screen === 'taihuang_battle' &&
      !this.inBattleGuideOpen &&
      !this.taihuangSession.paused &&
      !this.taihuangSession.ended &&
      !this.taihuangSession.pendingRevivePrompt &&
      !this.taihuangSession.brushChoices
    ) {
      const pad = this.extraRenderer.hitTestTaihuangPad(px, py);
      if (pad && pad.unlocked && pad.tile) {
        this.taihuangSession.inspectedPad = pad;
        if (this.taihuangSession.selectingBrushTarget) {
          if (!this.taihuangSession.openBrushOnPad(pad)) {
            this.showToast('融合神字与万能麒麟无需改写，请点选基础修士');
          }
          return;
        }
        this.extraRenderer.thDraggingPad = pad;
        this.extraRenderer.thDragStart = { x: px, y: py };
        this.extraRenderer.thDragX = px;
        this.extraRenderer.thDragY = py;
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
    if (this.extraRenderer.pvpDraggingCell) {
      this.extraRenderer.pvpDragX = px;
      this.extraRenderer.pvpDragY = py;
      return;
    }
    if (this.extraRenderer.thDraggingPad) {
      this.extraRenderer.thDragX = px;
      this.extraRenderer.thDragY = py;
      return;
    }
    if (!this.draggingCell) return;
    this.dragX = px;
    this.dragY = py;
    this.hoverCell = this.hitTestBoardCell(px, py);
    this.hoverMelt = this.isInsideRect(px, py, this.meltRect);
  }

  handlePointerUp(px: number, py: number): void {
    if (this.extraRenderer.pvpDraggingCell) {
      const from = this.extraRenderer.pvpDraggingCell;
      this.extraRenderer.pvpDraggingCell = null;
      if (this.isInsideRect(px, py, this.extraRenderer.pvpMeltRect)) {
        this.pvpSession.meltCellTile(from);
        return;
      }
      const r = this.extraRenderer.pvpBoardRect;
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        const col = Math.floor(((px - r.x) / r.w) * 5);
        const row = Math.floor(((py - r.y) / r.h) * 5);
        const to = this.pvpSession.playerBoard.getCell(row, col);
        if (to && to.unlocked && to !== from) {
          this.pvpSession.moveOrMergeCell(from, to);
        }
      }
      return;
    }

    if (this.extraRenderer.thDraggingPad) {
      const from = this.extraRenderer.thDraggingPad;
      this.extraRenderer.thDraggingPad = null;
      if (
        Math.hypot(px - this.extraRenderer.thDragStart.x, py - this.extraRenderer.thDragStart.y) < 8
      ) {
        this.taihuangSession.inspectedPad = from;
        this.sound.playClick();
        return;
      }
      if (this.isInsideRect(px, py, this.extraRenderer.thMeltRect)) {
        this.taihuangSession.meltPadTile(from);
        return;
      }
      const to = this.extraRenderer.hitTestTaihuangPad(px, py);
      if (to && to.unlocked && to !== from) {
        this.taihuangSession.moveOrMergePad(from, to);
      }
      return;
    }

    if (!this.draggingCell) return;
    const from = this.draggingCell;
    this.draggingCell = null;
    this.hoverCell = null;

    if (Math.hypot(px - this.dragStartPos.x, py - this.dragStartPos.y) < 8) {
      this.hoverMelt = false;
      this.session.inspectedCell = this.session.inspectedCell === from ? null : from;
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
