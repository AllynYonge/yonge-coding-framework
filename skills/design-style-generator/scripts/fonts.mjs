// fonts.mjs — 把风格 tokens 用到的网页字体从 Fontsource 全部下载到 <风格目录>/assets/fonts/。
// 用法：node fonts.mjs <风格目录>
//   先运行 build.mjs：字体族与字重取自 build/index.json（semantic 里 fontFamily 与 fontWeight 类型的 token，含全部模式）。
//   平时不用手动运行：serve.mjs（查看页、web-qa、style-detect 都经过它）打开预览时，本地没有的分片会从在线取回并存到本地，
//   同时在后台运行本脚本补全。要一次下载完（如复制到其他项目前、准备离线使用）时运行本脚本。
//   通用字体名（sans-serif 等）不下载；Fontsource 没有收录的字体（如系统自带的 PingFang SC）记为「未下载」，只在本机安装了它的设备上显示。
//   重复运行：已下载的文件跳过；字体版本变化时重新下载这款字体；tokens 不再使用的字体与字重会删除。
//   同一风格同时只运行一个（assets/fonts/.download.lock），已有一个在运行时直接退出。
// 产出：assets/fonts/<字体 id>/*.woff2 与 LICENSE、fonts.css、fonts.json（complete 表示已全部下载）、README.md。
//   下载完成后重新运行 build.mjs，更新 build/index.json 的文件清单。
// 退出码：0 完成，或已有一个在运行（见输出）；1 下载失败（已下载的文件保留，重新运行即可续传）；2 用法或文件错误。
// 标准输出最后一行是 JSON 结果。

import fs from 'node:fs';
import path from 'node:path';
import { wantedFromIndex, readFontsIndex, planFonts, writeFontsIndex, download } from './lib/fonts.mjs';

const CONCURRENCY = 8;
const dir = process.argv[2];
if (!dir) {
  console.error('用法：node fonts.mjs <风格目录>');
  process.exit(2);
}
const indexPath = path.resolve(dir, 'build/index.json');
if (!fs.existsSync(indexPath)) {
  console.error(`找不到 ${indexPath}：先运行 build.mjs`);
  process.exit(2);
}
const fontsDir = path.resolve(dir, 'assets/fonts');
fs.mkdirSync(fontsDir, { recursive: true });

// ---------- 同一风格只运行一个 ----------
const lock = path.join(fontsDir, '.download.lock');
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
if (fs.existsSync(lock) && alive(Number(fs.readFileSync(lock, 'utf8')))) {
  console.log(JSON.stringify({ step: 'fonts', outcome: 'skipped', reason: `已有进程 ${fs.readFileSync(lock, 'utf8')} 在下载这个风格的字体` }));
  process.exit(0);
}
fs.writeFileSync(lock, String(process.pid));
process.on('exit', () => fs.rmSync(lock, { force: true }));

// ---------- 1. 按 tokens 列出要的字体文件 ----------
const previous = readFontsIndex(fontsDir);
const plan = await planFonts(wantedFromIndex(JSON.parse(fs.readFileSync(indexPath, 'utf8'))));

// ---------- 2. 清理：不再使用的字体、版本变化的字体、不再使用的字重 ----------
for (const old of previous?.families ?? []) {
  const now = plan.families.find((r) => r.id === old.id);
  if (!now || now.version !== old.version) fs.rmSync(path.join(fontsDir, old.id), { recursive: true, force: true });
}
for (const r of plan.families) {
  const famDir = path.join(fontsDir, r.id);
  if (!fs.existsSync(famDir)) continue;
  // 别的进程正在写的临时文件（.part）不动
  for (const f of fs.readdirSync(famDir)) if (!f.endsWith('.part') && !plan.files[`${r.id}/${f}`]) fs.rmSync(path.join(famDir, f), { force: true });
}

// ---------- 3. 先写 fonts.css（本地没有的分片用在线地址），再下载 ----------
writeFontsIndex(fontsDir, plan, false);
let downloaded = 0;
let reused = 0;
const failures = [];
const queue = Object.entries(plan.files);
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (queue.length) {
    const [rel, url] = queue.shift();
    const file = path.join(fontsDir, rel);
    if (fs.existsSync(file)) {
      reused++;
      continue;
    }
    try {
      await download(url, file);
      downloaded++;
    } catch (e) {
      failures.push(`${url}：${e.cause?.code || e.message}`);
    }
  }
}));

const result = {
  step: 'fonts',
  families: plan.families.map((r) => ({ family: r.family, id: r.id, weights: r.weights, missingWeights: r.missingWeights })),
  skipped: plan.skipped, downloaded, reused,
};
if (failures.length) {
  console.log(`下载失败 ${failures.length} 个文件（已完成 ${downloaded + reused} 个，保留在 assets/fonts/；缺的分片在浏览器里改用在线地址）：\n  ${failures.slice(0, 10).join('\n  ')}`);
  console.log(JSON.stringify({ ...result, outcome: 'failed', failed: failures.length, next: `检查网络后重新运行 node fonts.mjs ${dir}，已下载的文件会跳过` }));
  process.exit(1);
}

writeFontsIndex(fontsDir, plan, true);
for (const r of plan.families) if (r.missingWeights.length) console.log(`警告 ${r.family} 没有字重 ${r.missingWeights.join('、')}，浏览器会用相近字重合成`);
if (plan.skipped.length) console.log(`警告 Fontsource 没有收录：${plan.skipped.join('、')}。它们只在本机安装了的设备上显示；要随风格分发，换成 Fontsource 收录的字体`);
console.log(`完成：${plan.families.length} 款字体，${plan.faces.length} 个分片（新下载 ${downloaded} 个文件，跳过已有 ${reused} 个）。接着重新运行 build.mjs 更新文件清单。`);
console.log(JSON.stringify({ ...result, outcome: 'passed', next: `node build.mjs ${dir}` }));
