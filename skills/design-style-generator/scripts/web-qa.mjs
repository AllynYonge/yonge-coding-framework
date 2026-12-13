#!/usr/bin/env node
// web-qa.mjs — 用本机 Chrome 检查风格的网页产物：单元文件夹里的每个预览（build/index.json 登记的 preview），以及查看页 web/index.html。
// 用法：node web-qa.mjs <风格目录> [--interactions <交互检查文件>] [--direction <方向名>]
//   先运行 build.mjs：要检查的预览取自 build/index.json。脚本自己用 serve.mjs 启动服务器，检查完关闭。
//   默认交互检查文件 web/qa-interactions.mjs（存在时自动运行）。
//   --direction：给每个预览注入 web/directions/<方向名>.css 后检查，查看页用 ?direction=<方向名> 打开，产出写在 build/qa/<方向名>/。
// 检查：每个预览的交互状态、写死数值（预览的 <style> 与 web/ 下的 CSS 文件）、[hidden] 与 1fr、横向溢出、字体（含字体与样式表不从外网加载）、控制台报错；
//   Screens 的预览按每种模式和灰度各截一张全页图；查看页逐个打开导航里的分区与单元，确认都能渲染。
// 依赖：playwright-core（不自带浏览器，使用本机 Chrome）。找不到时打印安装命令并以退出码 3 退出，由 agent 询问用户是否安装。
// 产出：<风格目录>/build/qa/*.png 与 build/qa/report.md（指定 --direction 时在 build/qa/<方向名>/ 下）。
// 退出码：0 全部通过（可能有警告）；1 有不通过项；2 用法或文件错误；3 缺少依赖或浏览器。
//
// 交互检查文件格式（可选，写本风格示例屏幕里特有的点击检查）：
//   export default async function (page, { open, check, shot, modes }) {
//     await open('frameworks/list-page/screens/order-list.html');    // 打开一个预览（路径相对风格目录），重新打开即恢复初始状态
//     await page.click('#deleteBtn');
//     check('删除确认弹窗打开', await page.locator('dialog').evaluate((d) => d.open));
//     await shot('delete-dialog');             // 保存到 build/qa/interaction-delete-dialog.png
//   }

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';

// ---------- 参数 ----------
const args = process.argv.slice(2);
const dir = args.find((a, i) => !a.startsWith('--') && !['--interactions', '--direction'].includes(args[i - 1]));
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
if (!dir) {
  console.error('用法：node web-qa.mjs <风格目录> [--interactions <交互检查文件>] [--direction <方向名>]');
  process.exit(2);
}
const interactionsPath = opt('--interactions') ? path.resolve(opt('--interactions')) : path.resolve(dir, 'web/qa-interactions.mjs');
const direction = opt('--direction');
if (direction !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(direction)) {
  console.error('--direction 需要英文小写短名，如 newspaper');
  process.exit(2);
}
const indexPath = path.resolve(dir, 'build/index.json');
if (!fs.existsSync(indexPath)) {
  console.error(`找不到 ${indexPath}：先运行 build.mjs`);
  process.exit(2);
}
if (!fs.existsSync(path.resolve(dir, 'web/index.html'))) {
  console.error(`${path.resolve(dir, 'web/index.html')} 不存在：这个风格没有网页产物（只选了 pencil 时不运行本脚本），或还没运行 build.mjs`);
  process.exit(2);
}
if (direction && !fs.existsSync(path.resolve(dir, `web/directions/${direction}.css`))) {
  console.error(`找不到 web/directions/${direction}.css`);
  process.exit(2);
}
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const modes = index.modes;
const outDir = path.resolve(dir, 'build/qa', direction || '');

// 要检查的预览：kind 决定是否截图（屏幕截图，组件与框架只检查）；rel 相对风格目录，shot 是截图文件名前缀
const previews = [];
const missing = [];
for (const kind of ['components', 'frameworks']) {
  for (const u of index.units[kind]) (u.preview ? previews.push({ kind, rel: u.preview, shot: `${kind}-${u.en}` }) : missing.push(`${kind}/${u.en}/preview.html`));
}
for (const f of index.units.frameworks) {
  for (const s of f.screens) (s.preview ? previews.push({ kind: 'screens', rel: s.preview, shot: `screens-${s.en}` }) : missing.push(`frameworks/${f.en}/screens/${s.en}.html`));
}

// ---------- 加载 playwright-core：技能 scripts/ → 当前项目 → 风格目录 → 全局 npm ----------
async function loadPlaywright() {
  const bases = [path.dirname(fileURLToPath(import.meta.url)), process.cwd(), path.resolve(dir)];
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
        // 全局目录下的包不会被 require 解析到，直接按路径找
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

let browser;
try {
  browser = process.env.CHROME_PATH
    ? await chromium.launch({ executablePath: process.env.CHROME_PATH })
    : await chromium.launch({ channel: 'chrome' });
} catch (e) {
  console.error(`无法启动本机 Chrome：${e.message.split('\n')[0]}\n请安装 Google Chrome，或用环境变量 CHROME_PATH 指定浏览器可执行文件。`);
  process.exit(3);
}

// ---------- 服务器与结果记录 ----------
const stylesRoot = path.dirname(path.resolve(dir));
const { server, url: rootUrl } = await serve(stylesRoot, 4700);
const styleUrl = `${rootUrl}${path.basename(path.resolve(dir))}/`;
const webUrl = `${styleUrl}web/`;
fs.mkdirSync(outDir, { recursive: true });
const results = []; // {group, name, status: PASS/FAIL/WARN, detail}
const rec = (group, name, status, detail = '') => results.push({ group, name, status, detail });
const consoleErrors = [];
const externalLoads = new Set(); // 从外网加载的字体与样式表
const fontLoads = new Map(); // family -> {declared, loaded:Set}

async function newPage() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  // 本地页面的点击、悬停等操作不该等很久：等不到就是元素不可操作，5 秒后记为问题；页面加载仍用默认的 30 秒
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(30000);
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(`${page.url()}：${m.text()}${m.location()?.url ? `（${m.location().url}）` : ''}`));
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()}：页面异常：${e.message}`));
  // 只记真正去了外网的请求：重新打开页面会中止进行中的本地字体请求，浏览器随即改用 fonts.css 里的在线地址又被中止（ERR_ABORTED），这不算
  const external = (r) => ['font', 'stylesheet'].includes(r.resourceType()) && !r.url().startsWith(rootUrl);
  page.on('requestfinished', (r) => external(r) && externalLoads.add(r.url()));
  page.on('requestfailed', (r) => external(r) && r.failure()?.errorText !== 'net::ERR_ABORTED' && externalLoads.add(`${r.url()}（${r.failure()?.errorText}）`));
  return page;
}
// 打开一个预览（rel 相对风格目录）；指定方向时注入覆盖文件
async function open(page, rel) {
  await page.goto(styleUrl + rel, { waitUntil: 'networkidle' });
  if (direction) {
    await page.evaluate(([d, href]) => {
      document.documentElement.dataset.direction = d;
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
    }, [direction, `${webUrl}directions/${direction}.css`]);
    await page.waitForLoadState('networkidle');
  }
  await page.evaluate(() => document.fonts.ready);
}
const setMode = (page, m) => page.evaluate((m) => (document.documentElement.dataset.theme = m), m);
const shotName = (shot, suffix) => `${shot}-${suffix}.png`;
// ---------- 写死数值的判断规则 ----------
function declarations(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const stack = [];
  let buf = '';
  for (const ch of css) {
    if (ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (ch === '}') {
      if (buf.trim()) out.push(...buf.split(';').map((d) => [stack.join(' '), d]));
      stack.pop();
      buf = '';
    } else if (ch === ';' && stack.length) {
      out.push([stack.join(' '), buf]);
      buf = '';
    } else buf += ch;
  }
  return out
    .map(([sel, d]) => {
      const i = d.indexOf(':');
      return i < 0 ? null : { sel, prop: d.slice(0, i).trim().toLowerCase(), value: d.slice(i + 1).trim() };
    })
    .filter((d) => d && d.prop && !d.prop.startsWith('--') && !/@font-face|@keyframes/.test(d.sel));
}
// 去掉 var(...) 后再判断，避免把回退值和变量名当成写死值
const stripVars = (v) => {
  let s = v, prev;
  do {
    prev = s;
    s = s.replace(/var\([^()]*\)/g, '');
  } while (s !== prev);
  return s;
};
const COLOR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch|color)\(|\b(white|black|red|blue|green|gray|grey|orange|yellow|purple|pink)\b/i;
const RULES = [
  [/^(color|background|background-color|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|fill|stroke|box-shadow|text-shadow|text-decoration(-color)?|caret-color|accent-color)$/, (v) => COLOR.test(v), '颜色'],
  [/^(font-size|font)$/, (v) => /\d(px|rem|em|pt)\b/.test(v), '字号'],
  [/^font-weight$/, (v) => /\b\d{3}\b/.test(v), '字重'],
  [/^line-height$/, (v) => /\d/.test(v), '行高'],
  [/^border(-(top|right|bottom|left))?(-(start|end))?(-width)?$|^outline(-width)?$/, (v) => /[1-9]\d*(\.\d+)?px/.test(v), '描边'],
  [/radius/, (v) => /[1-9]\d*(\.\d+)?(px|rem|em)/.test(v), '圆角'],
  [/^(padding|margin|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block))?(-(start|end))?$/, (v) => /[1-9]\d*(\.\d+)?(px|rem|em)/.test(v), '间距'],
  [/^(box-shadow|text-shadow)$/, (v) => /[1-9]\d*(\.\d+)?px/.test(v), '阴影'],
  [/^(transition|transition-duration|animation|animation-duration)$/, (v) => /\b\d+(\.\d+)?m?s\b/.test(v), '动效时长'],
];
function hardcoded(css) {
  const hard = [];
  for (const d of declarations(css)) {
    const v = stripVars(d.value);
    for (const [re, test, kind] of RULES) if (re.test(d.prop) && test(v)) hard.push(`${kind}｜${d.sel} { ${d.prop}: ${d.value} }`);
  }
  return [...new Set(hard)];
}

// ---------- 交互状态 ----------
const STATE_CLASS = /\b(is|state)-(hover|active|pressed|focus|disabled|error|loading|selected|current|dragging)\b/;
const PROPS = ['background-color', 'background-image', 'color', 'border-top-color', 'border-bottom-color', 'border-left-color', 'border-top-width', 'box-shadow', 'outline-style', 'outline-color', 'outline-width', 'transform', 'translate', 'scale', 'text-decoration-line', 'opacity', 'filter'];
async function checkStates(page, rel) {
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  const candidates = await page.evaluate((stateRe) => {
    const re = new RegExp(stateRe);
    const sel = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=switch], [role=checkbox], [tabindex]:not([tabindex="-1"])';
    const seen = new Map();
    let i = 0;
    for (const el of document.querySelectorAll(sel)) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.visibility === 'hidden' || el.closest('dialog:not([open]), [hidden], [inert]')) continue;
      if (el.closest('[data-state]') || re.test(el.className?.baseVal ?? el.className ?? '')) continue; // 静态样张不参与
      const sig = [el.tagName, el.type || '', el.getAttribute('role') || '', [...el.classList].sort().join('.'), el.disabled ? 'disabled' : ''].join('|');
      if (seen.has(sig)) continue;
      el.setAttribute('data-qa-id', ++i);
      seen.set(sig, { id: i, sig, label: `${el.tagName.toLowerCase()}${el.classList.length ? '.' + [...el.classList].join('.') : ''}${el.type && el.tagName === 'INPUT' ? `[type=${el.type}]` : ''}`, disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', textLike: /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName), choice: /^(checkbox|radio)$/.test(el.type) || /^(checkbox|radio|switch)$/.test(el.getAttribute('role') || '') });
    }
    return [...seen.values()].slice(0, 60);
  }, STATE_CLASS.source);
  const styleOf = (id) => page.evaluate(([id, props]) => {
    const cs = getComputedStyle(document.querySelector(`[data-qa-id="${id}"]`));
    return props.map((p) => cs.getPropertyValue(p)).join(';');
  }, [id, PROPS]);
  const neutral = async () => {
    await page.mouse.move(1, 1);
    await page.evaluate(() => document.activeElement?.blur());
  };
  for (const c of candidates) {
    const name = `${rel} ${c.label}`;
    const loc = page.locator(`[data-qa-id="${c.id}"]`);
    try {
      await loc.scrollIntoViewIfNeeded({ timeout: 2000 });
      await neutral();
      const base = await styleOf(c.id);
      if (c.disabled) {
        // 禁用：与去掉 disabled 的副本比较
        const same = await page.evaluate((id) => {
          const el = document.querySelector(`[data-qa-id="${id}"]`);
          const twin = el.cloneNode(true);
          twin.removeAttribute('disabled');
          twin.removeAttribute('aria-disabled');
          twin.removeAttribute('data-qa-id');
          el.after(twin);
          const a = getComputedStyle(el), b = getComputedStyle(twin);
          const diff = ['background-color', 'color', 'border-top-color', 'opacity', 'cursor', 'box-shadow', 'filter'].some((p) => a.getPropertyValue(p) !== b.getPropertyValue(p));
          twin.remove();
          return !diff;
        }, c.id);
        rec('交互状态', `${name} 禁用`, same ? 'FAIL' : 'PASS', same ? '禁用与可用样式完全相同' : '');
        continue;
      }
      // 用鼠标移到元素中心，不用 loc.hover()：只在父元素悬停时才出现的按钮（pointer-events:none）会让 hover() 一直等到超时。
      // 先移到中心让父元素进入悬停、按钮变得可点，再移动 1px 让浏览器重新判定光标下的元素
      const hb = await loc.boundingBox();
      await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
      await page.mouse.move(hb.x + hb.width / 2 + 1, hb.y + hb.height / 2);
      const hover = await styleOf(c.id);
      await neutral();
      // 用键盘把焦点移到元素上，触发 :focus-visible
      await page.evaluate((id) => {
        const el = document.querySelector(`[data-qa-id="${id}"]`);
        const prev = document.createElement('button');
        prev.setAttribute('data-qa-tmp', '');
        prev.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
        el.before(prev);
        prev.focus();
      }, c.id);
      await page.keyboard.press('Tab');
      const focused = await page.evaluate((id) => document.activeElement?.getAttribute('data-qa-id') === String(id), c.id);
      const focus = focused ? await styleOf(c.id) : null;
      await page.evaluate(() => document.querySelectorAll('[data-qa-tmp]').forEach((x) => x.remove()));
      await neutral();
      let active = null;
      if (!c.textLike) {
        // 按下后移开再松开，不触发点击
        const box = await loc.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        active = await styleOf(c.id);
        await page.mouse.move(1, 1);
        await page.mouse.up();
      }
      await neutral();
      const miss = [];
      if (hover === base) miss.push('悬停');
      if (focus === null) miss.push('聚焦（Tab 无法到达）');
      else if (focus === base) miss.push('聚焦');
      if (active !== null && active === base && active === hover) miss.push('按下');
      // 复选、单选、开关的规范状态里通常没有悬停，只缺悬停时记为警告
      const optionalHover = c.choice && miss.length === 1 && miss[0] === '悬停';
      rec('交互状态', name, miss.length ? (optionalHover ? 'WARN' : 'FAIL') : 'PASS', miss.length ? `与默认样式相同：${miss.join('、')}` : '');
    } catch (e) {
      rec('交互状态', name, 'WARN', `无法操作：${e.message.split('\n')[0]}`);
    }
  }
}
// ---------- 单个预览 ----------
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'emoji', 'math']);
const families = [...new Set(Object.values(index.tokens.semantic).flatMap((g) => g.tokens).filter((t) => t.type === 'fontFamily')
  .flatMap((t) => Object.values(t.values).flat()).filter((f) => !GENERIC.has(f)))];

async function checkPreview({ kind, rel, shot }) {
  const page = await newPage();
  try {
    await open(page, rel);
    if (kind === 'screens') {
      for (const m of modes) {
        await setMode(page, m);
        await page.screenshot({ path: path.join(outDir, shotName(shot, m)), fullPage: true });
        rec('截图', `${rel}（${m}）`, 'PASS', path.relative(dir, path.join(outDir, shotName(shot, m))));
      }
      await page.addStyleTag({ content: 'html{filter:grayscale(1)}' });
      await page.screenshot({ path: path.join(outDir, shotName(shot, 'gray')), fullPage: true });
      rec('截图', `${rel}（灰度）`, 'PASS', path.relative(dir, path.join(outDir, shotName(shot, 'gray'))));
      await open(page, rel);
    }
    // 字体：只看页面实际用到的字重，未用到的字重不加载属正常
    const fonts = await page.evaluate((fams) => fams.map((f) => {
      const mine = [...document.fonts].filter((x) => x.family.replace(/["']/g, '') === f);
      return { f, declared: mine.length, loaded: mine.filter((x) => x.status === 'loaded').map((x) => x.weight) };
    }), families);
    for (const s of fonts) {
      const agg = fontLoads.get(s.f) || { declared: 0, loaded: new Set() };
      agg.declared += s.declared;
      s.loaded.forEach((w) => agg.loaded.add(w));
      fontLoads.set(s.f, agg);
    }
    const inline = await page.evaluate(() => [...document.querySelectorAll('style:not([data-qa])')].map((s) => s.textContent).join('\n'));
    const hard = hardcoded(inline);
    rec('写死数值', `${rel} 的 <style>（${hard.length} 处）`, hard.length ? 'FAIL' : 'PASS', hard.slice(0, 40).join('\n'));
    for (const m of modes) {
      await setMode(page, m);
      const layout = await page.evaluate(() => {
        const hiddenVisible = [...document.querySelectorAll('[hidden]')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.id ? `#${el.id}` : `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`);
        const bareFr = [];
        for (const sheet of document.styleSheets) {
          let rules;
          try {
            rules = [...sheet.cssRules];
          } catch {
            continue;
          }
          const visit = (list) => list.forEach((r) => {
            if (r.cssRules) visit([...r.cssRules]);
            const v = r.style?.getPropertyValue('grid-template-columns') || r.style?.getPropertyValue('grid-template') || '';
            if (/(^|[\s(,])\d*\.?\d+fr\b/.test(v.replace(/minmax\([^)]*\)/g, ''))) bareFr.push(`${r.selectorText} { grid-template-columns: ${v} }`);
          });
          visit(rules);
        }
        const doc = document.documentElement;
        return { hiddenVisible, bareFr: [...new Set(bareFr)], overflow: doc.scrollWidth - doc.clientWidth };
      });
      if (m === modes[0]) {
        if (layout.hiddenVisible.length) rec('布局', `${rel} 带 hidden 属性但仍可见`, 'FAIL', layout.hiddenVisible.join('、') + '（display:flex/grid 覆盖了 [hidden]，补一条 [hidden]{display:none !important}）');
        if (layout.bareFr.length) rec('布局', `${rel} 网格列只写 1fr（应写 minmax(0,1fr)）`, 'FAIL', layout.bareFr.join('\n'));
      }
      if (layout.overflow > 0) rec('布局', `${rel} 横向溢出（${m}）`, 'FAIL', `页面比视口宽 ${layout.overflow}px`);
    }
    await setMode(page, index.defaultMode);
    await checkStates(page, rel);
  } catch (e) {
    rec('预览', rel, 'FAIL', `无法检查：${e.message.split('\n')[0]}`);
  } finally {
    await page.close();
  }
}

// ---------- 执行：多个标签页并行 ----------
if (missing.length) rec('覆盖', `缺少预览（${missing.length} 个）`, 'FAIL', missing.join('\n'));
else rec('覆盖', `全部单元都有预览（${previews.length} 个）`, 'PASS');
// 预览检查、查看页导航、交互检查互不依赖，同时进行；交互检查里有真实计时（如导出进度），放在前面不占用总时间
const queue = [...previews];
await Promise.all([
  ...Array.from({ length: 4 }, async () => {
    while (queue.length) await checkPreview(queue.shift());
  }),
  checkViewer(),
  runInteractions(),
]);

for (const [f, s] of fontLoads) {
  if (s.loaded.size) rec('字体', f, 'PASS', `已加载字重 ${[...s.loaded].join('/')}`);
  else if (s.declared) rec('字体', f, 'FAIL', '已声明网页字体但没有任何字重加载成功（检查预览对 assets/fonts/fonts.css 的引用；本地缺分片且联网失败时，标准错误输出里有「字体准备失败」）');
  else rec('字体', f, 'WARN', '预览没有以网页字体加载它（assets/fonts/ 里没有这款字体，或预览没有引用 fonts.css）；是否显示取决于本机是否安装');
}
rec('字体', '字体与样式表都从本地加载', externalLoads.size ? 'FAIL' : 'PASS', externalLoads.size ? `预览直接引用了外网字体或样式表（换成 assets/fonts/fonts.css），或本地服务器没取到分片、浏览器改用了在线地址（看标准错误输出里的「字体准备失败」）：\n${[...externalLoads].join('\n')}` : '');

// 共享样式与方向覆盖文件里的写死数值（变量定义 --ds-… 不算）
for (const f of index.files.filter((p) => /^web\/(?!_viewer\/).*\.css$/.test(p))) {
  const hard = hardcoded(fs.readFileSync(path.resolve(dir, f), 'utf8'));
  rec('写死数值', `${f}（${hard.length} 处）`, hard.length ? 'FAIL' : 'PASS', hard.slice(0, 40).join('\n'));
}

// 查看页：逐个打开导航里的分区与单元，确认都能渲染（body[data-route] 等于路由名表示完成，等于 error 表示出错）
async function checkViewer() {
  const page = await newPage();
  await page.goto(`${webUrl}index.html${direction ? `?direction=${direction}` : ''}`, { waitUntil: 'networkidle' });
  const routes = await page.evaluate(() => [...document.querySelectorAll('#v-nav a')].map((a) => a.dataset.route));
  const broken = [];
  for (const r of routes) {
    await page.evaluate((r) => { location.hash = `#/${r}`; }, r);
    await page.waitForFunction((r) => [r, 'error'].includes(document.body.dataset.route), r, { timeout: 10000 }).catch(() => {});
    const state = await page.evaluate(() => [document.body.dataset.route, document.querySelector('.v-error')?.textContent]);
    if (state[0] !== r) broken.push(`${r}：${state[1] || '渲染超时'}`);
  }
  rec('查看页', `导航里的 ${routes.length} 个分区与单元`, broken.length || !routes.length ? 'FAIL' : 'PASS', broken.join('\n') || (routes.length ? '' : '导航为空'));
  await page.close();
}

// ---------- 本风格示例屏幕的交互检查（可选）----------
async function runInteractions() {
  if (!fs.existsSync(interactionsPath)) return rec('交互', '交互检查文件', 'WARN', `没有 ${path.relative(process.cwd(), interactionsPath)}，只做了通用检查；DESIGN.md「流程保持方式」登记的任务需要另外验证`);
  const page = await newPage();
  const check = (name, ok, detail = '') => rec('交互', name, ok ? 'PASS' : 'FAIL', detail);
  const shot = (name) => page.screenshot({ path: path.join(outDir, `interaction-${name}.png`) });
  try {
    const mod = await import(pathToFileURL(interactionsPath).href);
    await mod.default(page, { open: (rel) => open(page, rel), check, shot, modes });
  } catch (e) {
    rec('交互', `运行 ${path.basename(interactionsPath)}`, 'FAIL', e.message.split('\n')[0]);
  }
  await page.close();
}

rec('控制台', '报错与页面异常', consoleErrors.length ? 'FAIL' : 'PASS', [...new Set(consoleErrors)].join('\n'));
await browser.close();
server.close();

// ---------- 报告 ----------
const count = (s) => results.filter((r) => r.status === s).length;
const mark = { PASS: '通过', FAIL: '不通过', WARN: '警告' };
let md = `# 网页自检报告：${index.name}\n\n- 风格目录：\`${path.relative(process.cwd(), path.resolve(dir))}\`${direction ? `\n- 方向：${direction}` : ''}\n- 模式：${modes.join(' / ')}\n- 预览：${previews.length} 个\n- 结果：${count('PASS')} 通过，${count('FAIL')} 不通过，${count('WARN')} 警告\n\n`;
md += '脚本做不到、仍需人工检查的：看 Screens 截图判断灰度区分度与深色模式可读性；弹窗的焦点移入、Esc 关闭与焦点返回（除非交互检查文件已覆盖）。\n';
for (const g of [...new Set(results.map((r) => r.group))]) {
  md += `\n## ${g}\n\n`;
  for (const r of results.filter((x) => x.group === g)) {
    md += `- ${mark[r.status]}　${r.name}${r.detail && !r.detail.includes('\n') ? `：${r.detail}` : ''}\n`;
    if (r.detail.includes('\n')) md += r.detail.split('\n').map((l) => `  - \`${l}\``).join('\n') + '\n';
  }
}
fs.writeFileSync(path.join(outDir, 'report.md'), md);
console.log(`${count('FAIL') ? '不通过' : '通过'}：${count('PASS')} 通过，${count('FAIL')} 不通过，${count('WARN')} 警告。报告：${path.join(outDir, 'report.md')}`);
for (const r of results.filter((x) => x.status !== 'PASS')) console.log(`  ${mark[r.status]} [${r.group}] ${r.name}${r.detail ? '：' + r.detail.split('\n')[0] : ''}`);
console.log(JSON.stringify({ step: 'web-qa', outcome: count('FAIL') ? 'failed' : 'passed', counts: { pass: count('PASS'), fail: count('FAIL'), warn: count('WARN') }, previews: previews.length, report: path.join(outDir, 'report.md') }));
process.exit(count('FAIL') ? 1 : 0);
