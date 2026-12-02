import { SoundEngine } from './audio/SoundEngine';
import { BattleSession } from './core/BattleSession';
import { SaveSystem } from './core/SaveSystem';
import { Telemetry } from './core/Telemetry';
import { AdManager } from './platform/AdManager';
import { WechatAdapter } from './platform/WechatAdapter';
import { AssetLoader } from './render/AssetLoader';
import { GameAppRenderer } from './render/GameAppRenderer';

declare const wx: any;
declare const GameGlobal: any;

async function bootstrapWechat(): Promise<void> {
  const sysInfo = wx.getSystemInfoSync();
  const logicalW = sysInfo.windowWidth;
  const logicalH = sysInfo.windowHeight;
  // 控制真机显存占用：DPR 上限锁定 2.0，兼顾清晰度与 iOS 闪退防护
  const dpr = Math.min(sysInfo.pixelRatio || 2, 2.0);

  // 计算全面屏安全区与右上角微信胶囊按钮避让区域
  let safeTop = typeof sysInfo.statusBarHeight === 'number' ? sysInfo.statusBarHeight : 20;
  let safeBottom = 0;
  if (sysInfo.safeArea) {
    if (typeof sysInfo.safeArea.top === 'number') {
      safeTop = Math.max(safeTop, sysInfo.safeArea.top);
    }
    if (typeof sysInfo.safeArea.bottom === 'number') {
      safeBottom = Math.max(0, logicalH - sysInfo.safeArea.bottom);
    }
  }
  let capsuleLeft = logicalW - 96;
  let capsuleBottom = safeTop + 36;
  if (typeof wx.getMenuButtonBoundingClientRect === 'function') {
    try {
      const menuRect = wx.getMenuButtonBoundingClientRect();
      if (menuRect && menuRect.width > 0 && menuRect.height > 0) {
        capsuleLeft = Math.min(capsuleLeft, menuRect.left - 8);
        capsuleBottom = Math.max(capsuleBottom, menuRect.bottom + 6);
      }
    } catch {
      // 部分模拟器或基础库不可用时使用默认避让区
    }
  }

  const canvas = wx.createCanvas();
  if (typeof GameGlobal !== 'undefined') {
    GameGlobal.canvas = canvas;
  }
  canvas.width = Math.round(logicalW * dpr);
  canvas.height = Math.round(logicalH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const platform = new WechatAdapter();
  const assets = new AssetLoader();
  await assets.loadAll();

  const save = new SaveSystem(platform);
  const sound = new SoundEngine();
  sound.setMuted(save.data.muted);
  const telemetry = new Telemetry(platform);
  const adManager = new AdManager(platform);
  const session = new BattleSession(save, sound, telemetry);
  const app = new GameAppRenderer(platform, assets, save, sound, telemetry, adManager, session);
  app.setSafeArea({
    top: safeTop,
    bottom: safeBottom,
    capsuleLeft,
    capsuleBottom
  });

  // 监听微信真机内存告警，及时释放字块离屏缓存与瞬时特效池
  if (typeof wx.onMemoryWarning === 'function') {
    wx.onMemoryWarning(() => {
      app.handleMemoryWarning();
      if (typeof wx.triggerGC === 'function') {
        try {
          wx.triggerGC();
        } catch {
          // 忽略 GC 异常
        }
      }
    });
  }

  // 启动后异步拉取微信云开发存档（清缓存或换手机重进时无感恢复仙籍，不阻塞首屏启动）
  void save.syncFromCloudOnBoot((msg, muted) => {
    sound.setMuted(muted);
    app.showToast(msg, 3.2);
  });

  // #12 微信切后台保存棋盘快照，并立即将最新养成修为推送至云数据库
  platform.onHide(() => {
    if (app.screen === 'battle' && !session.runEnded) {
      save.saveBattleSnapshot(session.exportSnapshot());
    }
    void save.flushCloudSync();
  });

  wx.onTouchStart((res: any) => {
    const t = res.touches?.[0];
    if (t) app.handlePointerDown(t.clientX, t.clientY);
  });

  wx.onTouchMove((res: any) => {
    const t = res.touches?.[0];
    if (t) app.handlePointerMove(t.clientX, t.clientY);
  });

  wx.onTouchEnd((res: any) => {
    const t = res.changedTouches?.[0];
    if (t) app.handlePointerUp(t.clientX, t.clientY);
  });

  let lastTs = Date.now();
  const raf = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame : setTimeout;
  function loop(): void {
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    try {
      app.update(dt);
      app.render(ctx, logicalW, logicalH);
    } catch (err) {
      console.error('[HanziXiuxian] frame error:', err);
    }
    raf(loop);
  }
  raf(loop);
}

bootstrapWechat();
