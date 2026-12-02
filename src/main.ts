import { SoundEngine } from './audio/SoundEngine';
import { BattleSession } from './core/BattleSession';
import { SaveSystem } from './core/SaveSystem';
import { Telemetry } from './core/Telemetry';
import { AdManager } from './platform/AdManager';
import { WebAdapter } from './platform/WebAdapter';
import { AssetLoader } from './render/AssetLoader';
import { GameAppRenderer } from './render/GameAppRenderer';

async function bootstrapWeb(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const shell = document.getElementById('app-shell') as HTMLElement;
  const ctx = canvas.getContext('2d')!;

  const platform = new WebAdapter();
  const assets = new AssetLoader();
  await assets.loadAll();

  const save = new SaveSystem(platform);
  const sound = new SoundEngine();
  sound.setMuted(save.data.muted);
  const telemetry = new Telemetry(platform);
  const adManager = new AdManager(platform);
  const session = new BattleSession(save, sound, telemetry);
  const app = new GameAppRenderer(platform, assets, save, sound, telemetry, adManager, session);

  // #12 切后台自动保存棋盘快照
  platform.onHide(() => {
    if (app.screen === 'battle' && !session.runEnded) {
      save.saveBattleSnapshot(session.exportSnapshot());
    }
  });

  let logicalW = 390;
  let logicalH = 844;
  let lockedDpr = 0;

  function resize(): void {
    if (lockedDpr > 0) return;
    const rect = shell.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    logicalW = Math.max(320, rect.width);
    logicalH = Math.max(568, rect.height);
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  (window as any).__HX_APP__ = {
    app,
    save,
    session,
    lockResolution(lw: number, lh: number, dpr: number) {
      lockedDpr = dpr;
      logicalW = lw;
      logicalH = lh;
      canvas.width = Math.round(lw * dpr);
      canvas.height = Math.round(lh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      app.render(ctx, logicalW, logicalH);
    },
    capturePng(): string {
      app.render(ctx, logicalW, logicalH);
      return canvas.toDataURL('image/png');
    }
  };

  window.addEventListener('resize', resize);
  resize();

  function toCanvasCoords(clientX: number, clientY: number): [number, number] {
    const rect = canvas.getBoundingClientRect();
    return [clientX - rect.left, clientY - rect.top];
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    const [x, y] = toCanvasCoords(e.clientX, e.clientY);
    app.handlePointerDown(x, y);
  });

  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = toCanvasCoords(e.clientX, e.clientY);
    app.handlePointerMove(x, y);
  });

  canvas.addEventListener('pointerup', (e) => {
    const [x, y] = toCanvasCoords(e.clientX, e.clientY);
    app.handlePointerUp(x, y);
  });

  canvas.addEventListener('pointercancel', (e) => {
    const [x, y] = toCanvasCoords(e.clientX, e.clientY);
    app.handlePointerUp(x, y);
  });

  let lastTs = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    app.update(dt);
    app.render(ctx, logicalW, logicalH);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

bootstrapWeb();
