#!/usr/bin/env node
// style-detect.mjs — 用 impeccable 检测程序扫描风格的 Screens 预览（frameworks/<框架>/screens/*.html），并截取色觉模拟图和眯眼测试图。
// 用法：node style-detect.mjs <风格目录> [--screen <英文名>] [--direction <方向名>] [--scope type,layout]
//   先运行 build.mjs：要扫描的屏幕取自 build/index.json，默认全部屏幕，--screen 只扫一个。页面经 scripts/serve.mjs 的本地服务器打开。
//   --direction 给每个屏幕注入 web/directions/<方向名>.css 后扫描，产出写在 build/qa/<方向名>/。
//   --scope 只报告指定领域的规则（type、layout，逗号分隔），原样传给检测程序。
// 判定：检测到的每条问题，规则名（如 `side-tab`）出现在 DESIGN.md「已知取舍」一节里记为「已声明」，否则记为「未声明」。
// 依赖：extensions/vendor/impeccable 下的检测程序；截图用 playwright-core 和本机 Chrome（与 web-qa.mjs 相同）。
// 产出：<风格目录>/build/qa/ 下 detect.json、detect.md、<屏幕>-vision-*.png、<屏幕>-squint.png（指定 --direction 时在 build/qa/<方向名>/ 下）。
// 退出码：0 没有未声明的问题；1 有未声明的问题；2 用法或文件错误；3 缺少依赖、浏览器，或检测程序无法运行。

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync, execFile } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve } from '../../scripts/serve.mjs';

// ---------- 参数 ----------
const args = process.argv.slice(2);
const VALUE_FLAGS = ['--screen', '--direction', '--scope'];
const dir = args.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.includes(args[i - 1]));
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
if (!dir) {
  console.error('用法：node style-detect.mjs <风格目录> [--screen <英文名>] [--direction <方向名>] [--scope type,layout]');
  process.exit(2);
}
const indexPath = path.resolve(dir, 'build/index.json');
if (!fs.existsSync(indexPath)) {
  console.error(`找不到 ${indexPath}：先运行 build.mjs`);
  process.exit(2);
}
const allScreens = JSON.parse(fs.readFileSync(indexPath, 'utf8')).units.frameworks.flatMap((f) => f.screens).filter((s) => s.preview);
const screens = opt('--screen') ? allScreens.filter((s) => s.en === opt('--screen')) : allScreens;
if (!screens.length) {
  console.error(opt('--screen') ? `没有屏幕「${opt('--screen')}」的预览（frameworks/<框架>/screens/${opt('--screen')}.html）` : '没有任何屏幕预览（frameworks/<框架>/screens/*.html），先做 Screens');
  process.exit(2);
}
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
if (direction && !fs.existsSync(path.resolve(dir, `web/directions/${direction}.css`))) {
  console.error(`找不到 web/directions/${direction}.css`);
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

// ---------- 加载 playwright-core：技能 scripts/ → 当前项目 → 风格目录 → 全局 npm ----------
async function loadPlaywright() {
  const bases = [path.resolve(here, '../../scripts'), process.cwd(), path.resolve(dir)];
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
// 静态扫描能读到 <style> 和链接的 CSS（如字体名）；渲染扫描能发现布局类问题。
// --no-config：不读取项目根目录的 DESIGN.md 和 .impeccable 配置，它们属于项目，不属于当前风格。
// 有方向时扫描临时副本：放在原预览旁边（相对路径不变），链接方向覆盖文件，扫描完删除
const { server, url: rootUrl } = await serve(path.dirname(path.resolve(dir)), 4750);
const slug = path.basename(path.resolve(dir));
const tmpFiles = [];
const targets = screens.map((s) => {
  const rel = s.preview;
  if (!direction) return { en: s.en, file: path.resolve(dir, rel), url: `${rootUrl}${slug}/${rel}` };
  const html = fs.readFileSync(path.resolve(dir, rel), 'utf8')
    .replace(/<\/head>/i, `<link rel="stylesheet" href="${path.posix.relative(path.posix.dirname(rel), `web/directions/${direction}.css`)}"></head>`)
    .replace(/<html([^>]*)>/i, `<html$1 data-direction="${direction}">`);
  const tmpRel = path.posix.join(path.posix.dirname(rel), `.detect-${s.en}.html`);
  fs.writeFileSync(path.resolve(dir, tmpRel), html);
  tmpFiles.push(path.resolve(dir, tmpRel));
  return { en: s.en, file: path.resolve(dir, tmpRel), url: `${rootUrl}${slug}/${tmpRel}` };
});
// 异步运行：检测程序要访问本进程里的服务器，同步等待会卡住服务器
const runDetect = (target) => new Promise((resolve) => {
  execFile(detector, ['detect', '--json', '--no-config', ...(scope ? ['--scope', scope] : []), target], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    const status = error ? error.code : 0;
    // 检测程序退出码：0 无问题，2 有问题，1 无法扫描
    if (status !== 0 && status !== 2) {
      console.error(`检测程序无法扫描 ${target}：${(stderr || error?.message || `退出码 ${status}`).trim().split('\n').slice(-3).join('\n')}`);
      process.exit(3);
    }
    resolve(JSON.parse(stdout || '[]'));
  });
});
const seen = new Set();
const findings = [];
for (const t of targets) {
  const rendered = await runDetect(t.url);
  const renderedRules = new Set(rendered.map((f) => f.antipattern));
  // 同一规则渲染扫描已经报过（带位置），就不再保留静态扫描里没有位置的那条
  const staticOnly = (await runDetect(t.file)).filter((f) => !renderedRules.has(f.antipattern));
  for (const [source, list] of [['渲染', rendered], ['静态', staticOnly]]) {
    for (const f of list) {
      const key = [t.en, f.antipattern, f.snippet, f.selector || ''].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({ ...f, screen: t.en, source });
    }
  }
}

// ---------- 2. 对照规范「已知取舍」 ----------
const specPath = path.resolve(dir, 'DESIGN.md');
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
const SHOTS = [
  ['protanopia', 'vision-protanopia.png', '红色盲'],
  ['deuteranopia', 'vision-deuteranopia.png', '绿色盲'],
  ['tritanopia', 'vision-tritanopia.png', '蓝色盲'],
  ['achromatopsia', 'vision-achromatopsia.png', '全色盲'],
  ['blurredVision', 'squint.png', '眯眼测试（模糊）'],
];
const shots = [];
for (const t of targets) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(t.url, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // 动效关掉，避免入场动画中的元素被截成空白
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  const cdp = await page.context().newCDPSession(page);
  for (const [type, file, label] of SHOTS) {
    await cdp.send('Emulation.setEmulatedVisionDeficiency', { type });
    const out = path.join(outDir, `${t.en}-${file}`);
    await page.screenshot({ path: out, fullPage: true });
    shots.push({ label: `${t.en} ${label}`, file: path.relative(dir, out) });
  }
  await page.close();
}
await browser.close();
server.close();
for (const f of tmpFiles) fs.rmSync(f, { force: true });

// ---------- 报告 ----------
fs.writeFileSync(path.join(outDir, 'detect.json'), JSON.stringify(findings, null, 2));
const undeclared = findings.filter((f) => !f.declared);
const declared = findings.filter((f) => f.declared);
const specNote = tradeoffs === null ? '规范还没写，全部记为未声明' : tradeoffs === '' ? 'DESIGN.md 里没有「已知取舍」一节，全部记为未声明' : '规则名出现在 DESIGN.md「已知取舍」里的记为已声明';
const line = (f) => `- \`${f.antipattern}\`（${f.name}，${f.screen}，${f.source}扫描）：${f.snippet}${f.selector ? `　位置：\`${f.selector}\`` : ''}`;
let md = `# 检测报告\n\n- 屏幕：${targets.map((t) => `\`${t.en}\``).join('、')}${direction ? `\n- 方向：${direction}` : ''}${scope ? `\n- 范围：${scope}` : ''}\n- 结果：${undeclared.length} 条未声明，${declared.length} 条已声明（${specNote}）\n\n`;
md += '未声明的问题按「有意的设计取舍」处理：修改设计，或确认是有意为之后写进「已知取舍」，并带上规则名。检测干净不代表设计质量合格，仍要按 extensions/references/ 人工检查。\n';
md += `\n## 未声明\n\n${undeclared.length ? undeclared.map(line).join('\n') : '无'}\n`;
md += `\n## 已声明\n\n${declared.length ? declared.map(line).join('\n') : '无'}\n`;
md += `\n## 截图（需要人工查看）\n\n${shots.map((s) => `- ${s.label}：\`${s.file}\``).join('\n')}\n\n色觉模拟图：靠颜色区分的信息（状态、图表分类、选中）在每一张里都还能分出来。眯眼测试图：仍能按先后认出主要元素、次要元素和主要分组。\n`;
fs.writeFileSync(path.join(outDir, 'detect.md'), md);
console.log(`${undeclared.length ? '不通过' : '通过'}：${undeclared.length} 条未声明，${declared.length} 条已声明。报告：${path.join(outDir, 'detect.md')}`);
for (const f of undeclared) console.log(`  未声明 [${f.antipattern}] ${f.snippet}`);
process.exit(undeclared.length ? 1 : 0);
