/**
 * 调用本地 TOAPIS_API_KEY (https://toapis.cn, gpt-image-2) 生成 1K 宋代国风水墨美术资产
 * 严格遵循用户指令：resolution 固定为 '1k'，全站统一宋代宣纸水墨岩彩风格、零文字、零塑料 AI 感
 */
import fs from 'node:fs';
import path from 'node:path';

const apiKey = process.env.TOAPIS_API_KEY || process.env.TOAPI_API_KEY;
const baseUrl = process.env.TOAPI_BASE_URL || 'https://toapis.cn';
const model = process.env.TOAPI_MODEL || 'gpt-image-2';

if (!apiKey) {
  console.error('❌ 未检测到环境变量 TOAPIS_API_KEY');
  process.exit(1);
}

const args = process.argv.slice(2);
const onlyIdx = args.indexOf('--only');
const onlyFile = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const force = args.includes('--force');

const configPath = path.resolve('tools/toapi-assets/prompts.json');
const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
const rawDir = path.resolve(config.rawDir);
fs.mkdirSync(rawDir, { recursive: true });

const items = onlyFile
  ? config.items.filter((i) => i.rawFile === onlyFile || i.outFile === onlyFile)
  : config.items;

if (items.length === 0) {
  console.error(`❌ 未在 prompts.json 中找到目标资产：${onlyFile}`);
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${apiKey}`,
  'Content-Type': 'application/json'
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function generateOne(item) {
  const targetFile = path.join(rawDir, item.rawFile);
  if (!force && fs.existsSync(targetFile) && fs.statSync(targetFile).size > 4096) {
    console.log(`⏭️ 已存在原始图，跳过：${item.rawFile}`);
    return true;
  }

  console.log(`🎨 [toapi 1K] 提交任务：${item.rawFile} -> ${item.outFile} (${item.size}) ...`);
  try {
    const createRes = await fetch(`${baseUrl}/v1/images/generations`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        prompt: item.prompt,
        size: item.size || '1:1',
        resolution: '1k',
        n: 1
      })
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      console.error(`❌ 创建失败 ${item.rawFile} (${createRes.status}): ${errText.slice(0, 260)}`);
      return false;
    }

    const createJson = await createRes.json();
    const taskId = createJson.id;
    if (!taskId) {
      // 兼容直接同步返回 data[0].url 的情况
      const directUrl = createJson?.data?.[0]?.url || createJson?.result?.data?.[0]?.url;
      if (directUrl) {
        const imgRes = await fetch(directUrl);
        const buf = Buffer.from(await imgRes.arrayBuffer());
        fs.writeFileSync(targetFile, buf);
        console.log(`✅ [完成] ${item.rawFile} (${(buf.length / 1024).toFixed(1)} KB)`);
        return true;
      }
      console.error(`❌ 未返回任务 ID (${item.rawFile}):`, JSON.stringify(createJson).slice(0, 240));
      return false;
    }

    for (let i = 0; i < 75; i++) {
      await sleep(3000);
      const pollRes = await fetch(`${baseUrl}/v1/images/generations/${taskId}`, { headers });
      if (!pollRes.ok) continue;
      const pollJson = await pollRes.json();
      const status = pollJson.status;

      if (status === 'completed') {
        const imgUrl = pollJson?.result?.data?.[0]?.url || pollJson?.data?.[0]?.url;
        if (!imgUrl) {
          console.error(`❌ 完成但无 URL (${item.rawFile})`);
          return false;
        }
        const imgRes = await fetch(imgUrl);
        const buf = Buffer.from(await imgRes.arrayBuffer());
        fs.writeFileSync(targetFile, buf);
        console.log(`✅ [完成] ${item.rawFile} (${(buf.length / 1024).toFixed(1)} KB)`);
        return true;
      }

      if (status === 'failed') {
        console.error(`❌ 渲染失败 (${item.rawFile}):`, JSON.stringify(pollJson).slice(0, 240));
        return false;
      }
    }
    console.error(`❌ 轮询超时 (${item.rawFile})`);
    return false;
  } catch (err) {
    console.error(`❌ 网络异常 (${item.rawFile}):`, err);
    return false;
  }
}

// 3 并发池高效出图
const CONCURRENCY = 3;
let cursor = 0;
let allOk = true;

async function worker() {
  while (cursor < items.length) {
    const idx = cursor++;
    const ok = await generateOne(items[idx]);
    if (!ok) allOk = false;
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, () => worker()));
process.exit(allOk ? 0 : 1);
