#!/usr/bin/env node
// style-detect.mjs — 用 impeccable 检测程序扫描 design-styles/<slug>/web/showcase.html，并截取色觉模拟图和眯眼测试图。
// 用法：node style-detect.mjs <风格目录> [--page <相对风格目录的 html 路径>] [--direction <方向名>] [--scope type,layout]
//   默认页面 web/showcase.html。--direction 用 ?direction=<方向名> 打开页面，产出写在 build/qa/<方向名>/。
//   --scope 只报告指定领域的规则（type、layout，逗号分隔），原样传给检测程序。
// 判定：检测到的每条问题，规则名（如 `side-tab`）出现在 style-spec.md「已知取舍」一节里记为「已声明」，否则记为「未声明」。
//   规范还没写（第 3 步）时全部记为「未声明」，给用户看代表页时逐条说明。
// 依赖：extensions/vendor/impeccable 下的检测程序；截图用 playwright-core 和本机 Chrome（与 web-qa.mjs 相同）。
// 产出：<风格目录>/build/qa/ 下 detect.json、detect.md、vision-*.png、squint.png（指定 --direction 时在 build/qa/<方向名>/ 下）。
// 退出码：0 没有未声明的问题；1 有未声明的问题；2 用法或文件错误；3 缺少依赖、浏览器，或检测程序无法运行。

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ---------- 参数 ----------
const args = process.argv.slice(2);
const VALUE_FLAGS = ['--page', '--direction', '--scope'];
const dir = args.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
if (!dir) {
  console.error('用法：node style-detect.mjs <风格目录> [--page <html 路径>] [--direction <方向名>] [--scope type,layout]');
  process.exit(2);
}
const pagePath = path.resolve(dir, opt('--page') || 'web/showcase.html');
const direction = opt('--direction');
const scope = opt('--scope');
if (direction !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(direction)) {
  console.error('--direction 需要英文小写短名，如 newspaper');
  process.exit(2);
}
if (scope !== undefined && !/^(type|layout)(,(type|layout))*$/.test(scope)) {
  console.error('--scope 只能是 type、layout，或用逗号连接，如 type,layout');
  process.exit(2);
}
if (!fs.existsSync(pagePath)) {
  console.error(`找不到页面：${pagePath}`);
  process.exit(2);
}
const outDir = path.resolve(dir, 'build/qa', direction || '');

// ---------- 检测程序 ----------
const here = path.dirname(fileURLToPath(import.meta.url));
const detector = path.resolve(here, '../vendor/impeccable/scripts', process.platform === 'win32' ? 'impeccable.cmd' : 'impeccable');
if (!fs.existsSync(detector)) {
  console.error(`找不到检测程序：${detector}\n扩展目录不完整，按 extensions/EXTENSIONS.md 重新复制 vendor/impeccable。`);
  process.exit(3);
}

// ---------- 加载 playwright-core：当前项目 → 风格目录 → 全局 npm ----------
async function loadPlaywright() {
  const bases = [process.cwd(), path.resolve(dir)];
  try {
    bases.push(execSync('npm root -g', { encoding: 'utf8' }).trim());
  } catch {}
  for (const base of bases) {
    for (const name of ['playwright-core', 'playwright']) {
      try {
        const p = createRequire(path.join(base, 'noop.js')).resolve(name);
        return await import(pathToFileURL(p).href);
      } catch {}
      try {
        const pkg = path.join(base, name, 'package.json');
        if (fs.existsSync(pkg)) return await import(pathToFileURL(createRequire(pkg).resolve(name)).href);
      } catch {}
    }
  }
  return null;
}
const pw = await loadPlaywright();
if (!pw) {
  console.error('缺少依赖 playwright-core。请先询问用户是否安装，同意后在项目根目录运行：\n  npm i -D playwright-core\n然后重新运行本脚本。');
  process.exit(3);
}
const chromium = pw.chromium || pw.default?.chromium;

// ---------- 1. 运行检测：静态扫描文件 + 渲染后扫描页面 ----------
// 静态扫描能读到 <style> 和链接的 CSS（如字体名）；渲染扫描能发现布局类问题，并按 ?direction= 打开衍生方向。
// --no-config：不读取项目根目录的 DESIGN.md 和 .impeccable 配置，它们属于项目，不属于当前风格。
const pageUrl = (() => {
  const u = new URL(pathToFileURL(pagePath).href);
  if (direction) u.searchParams.set('direction', direction);
  return u.href;
})();
const runDetect = (target) => {
  const r = spawnSync(detector, ['detect', '--json', '--no-config', ...(scope ? ['--scope', scope] : []), target], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // 检测程序退出码：0 无问题，2 有问题，1 无法扫描
  if (r.error || (r.status !== 0 && r.status !== 2)) {
    console.error(`检测程序无法扫描 ${target}：${(r.error?.message || r.stderr || `退出码 ${r.status}`).trim().split('\n').slice(-3).join('\n')}`);
    process.exit(3);
  }
  return JSON.parse(r.stdout || '[]');
};
const seen = new Set();
const findings = [];
const rendered = runDetect(pageUrl);
const renderedRules = new Set(rendered.map((f) => f.antipattern));
// 同一规则渲染扫描已经报过（带位置），就不再保留静态扫描里没有位置的那条
const staticOnly = runDetect(pagePath).filter((f) => !renderedRules.has(f.antipattern));
for (const [source, list] of [['渲染', rendered], ['静态', staticOnly]]) {
  for (const f of list) {
    const key = [f.antipattern, f.snippet, f.selector || ''].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push({ ...f, source });
  }
}

// ---------- 2. 对照规范「已知取舍」 ----------
const specPath = path.resolve(dir, 'style-spec.md');
const tradeoffs = (() => {
  if (!fs.existsSync(specPath)) return null;
  const text = fs.readFileSync(specPath, 'utf8');
  const start = text.search(/^##\s*已知取舍\s*$/m);
  if (start < 0) return '';
  const rest = text.slice(start).replace(/^##[^\n]*\n/, '');
  const end = rest.search(/^##\s/m);
  return end < 0 ? rest : rest.slice(0, end);
})();
for (const f of findings) f.declared = tradeoffs !== null && tradeoffs.includes(f.antipattern);

// ---------- 3. 截图：色觉模拟 + 眯眼测试 ----------
let browser;
try {
  browser = process.env.CHROME_PATH
    ? await chromium.launch({ executablePath: process.env.CHROME_PATH })
    : await chromium.launch({ channel: 'chrome' });
} catch (e) {
  console.error(`无法启动本机 Chrome：${e.message.split('\n')[0]}\n请安装 Google Chrome，或用环境变量 CHROME_PATH 指定浏览器可执行文件。`);
  process.exit(3);
}
fs.mkdirSync(outDir, { recursive: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(pageUrl, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
// 底部切换条只用于对比；动效关掉，避免入场动画中的元素被截成空白
await page.addStyleTag({ content: '[data-direction-switcher]{display:none!important}*,*::before,*::after{transition:none!important;animation:none!important}' });
const cdp = await page.context().newCDPSession(page);
const SHOTS = [
  ['protanopia', 'vision-protanopia.png', '红色盲'],
  ['deuteranopia', 'vision-deuteranopia.png', '绿色盲'],
  ['tritanopia', 'vision-tritanopia.png', '蓝色盲'],
  ['achromatopsia', 'vision-achromatopsia.png', '全色盲'],
  ['blurredVision', 'squint.png', '眯眼测试（模糊）'],
];
const shots = [];
for (const [type, file, label] of SHOTS) {
  await cdp.send('Emulation.setEmulatedVisionDeficiency', { type });
  await page.screenshot({ path: path.join(outDir, file), fullPage: true });
  shots.push({ label, file: path.relative(dir, path.join(outDir, file)) });
}
await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' });
await browser.close();

// ---------- 报告 ----------
fs.writeFileSync(path.join(outDir, 'detect.json'), JSON.stringify(findings, null, 2));
const undeclared = findings.filter((f) => !f.declared);
const declared = findings.filter((f) => f.declared);
const specNote = tradeoffs === null ? '规范还没写，全部记为未声明' : tradeoffs === '' ? 'style-spec.md 里没有「已知取舍」一节，全部记为未声明' : '规则名出现在 style-spec.md「已知取舍」里的记为已声明';
const line = (f) => `- \`${f.antipattern}\`（${f.name}，${f.source}扫描）：${f.snippet}${f.selector ? `　位置：\`${f.selector}\`` : ''}`;
let md = `# 检测报告\n\n- 页面：\`${path.relative(process.cwd(), pagePath)}\`${direction ? `\n- 方向：${direction}` : ''}${scope ? `\n- 范围：${scope}` : ''}\n- 结果：${undeclared.length} 条未声明，${declared.length} 条已声明（${specNote}）\n\n`;
md += '未声明的问题按 design-principles.md 第六节「重要」级处理：修改设计，或确认是有意为之后写进「已知取舍」，并带上规则名。检测干净不代表设计质量合格，仍要按 extensions/references/ 人工检查。\n';
md += `\n## 未声明\n\n${undeclared.length ? undeclared.map(line).join('\n') : '无'}\n`;
md += `\n## 已声明\n\n${declared.length ? declared.map(line).join('\n') : '无'}\n`;
md += `\n## 截图（需要人工查看）\n\n${shots.map((s) => `- ${s.label}：\`${s.file}\``).join('\n')}\n\n色觉模拟图：靠颜色区分的信息（状态、图表分类、选中）在每一张里都还能分出来。眯眼测试图：仍能按先后认出主要元素、次要元素和主要分组。\n`;
fs.writeFileSync(path.join(outDir, 'detect.md'), md);
console.log(`${undeclared.length ? '不通过' : '通过'}：${undeclared.length} 条未声明，${declared.length} 条已声明。报告：${path.join(outDir, 'detect.md')}`);
for (const f of undeclared) console.log(`  未声明 [${f.antipattern}] ${f.snippet}`);
process.exit(undeclared.length ? 1 : 0);
