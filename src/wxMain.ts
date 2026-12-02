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
  const dpr = Math.min(sysInfo.pixelRatio || 2, 2.5);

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
    app.update(dt);
    app.render(ctx, logicalW, logicalH);
    raf(loop);
  }
  raf(loop);
}

bootstrapWechat();
