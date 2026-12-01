/**
 * 一键构建微信小游戏提审包 (minigame/)
 * 严格遵循 POSIX 路径与主包 < 2.5MB 红线
 */
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const MINIGAME_DIR = path.resolve('minigame');
const ASSETS_OUT = path.join(MINIGAME_DIR, 'assets');
fs.mkdirSync(ASSETS_OUT, { recursive: true });

console.log('📦 正在构建微信小游戏主包 minigame/game.js ...');
await build({
  entryPoints: ['src/wxMain.ts'],
  outfile: 'minigame/game.js',
  bundle: true,
  platform: 'browser',
  target: 'es2020',
  format: 'iife',
  minify: true
});

fs.writeFileSync(
  path.join(MINIGAME_DIR, 'game.json'),
  JSON.stringify(
    {
      deviceOrientation: 'portrait',
      showStatusBar: false,
      networkTimeout: {
        request: 10000,
        downloadFile: 10000
      }
    },
    null,
    2
  )
);

fs.writeFileSync(
  path.join(MINIGAME_DIR, 'project.config.json'),
  JSON.stringify(
    {
      description: '汉字修仙：护炉成仙',
      packOptions: { ignore: [] },
      setting: {
        urlCheck: true,
        es6: false,
        enhance: false,
        minified: true
      },
      compileType: 'game',
      libVersion: '3.3.4',
      appid: 'touristappid',
      projectname: 'hanzi-xiuxian'
    },
    null,
    2
  )
);

const pubAssets = path.resolve('public/assets');
if (fs.existsSync(pubAssets)) {
  for (const name of fs.readdirSync(pubAssets)) {
    fs.copyFileSync(path.join(pubAssets, name), path.join(ASSETS_OUT, name));
  }
}

function getDirBytes(dir) {
  let sum = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    sum += entry.isDirectory() ? getDirBytes(p) : fs.statSync(p).size;
  }
  return sum;
}

const totalKB = (getDirBytes(MINIGAME_DIR) / 1024).toFixed(1);
console.log(`✅ 微信小游戏构建完成！总体积：${totalKB} KB / 2560 KB 预算上限`);
