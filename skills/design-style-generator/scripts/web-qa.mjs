#!/usr/bin/env node
// web-qa.mjs — 用本机 Chrome 自检 design-styles/<slug>/web/ui-guidelines.html。
// 用法：node web-qa.mjs <风格目录> [--flows <流程文件>] [--page <相对风格目录的 html 路径>] [--direction <方向名>]
//   默认页面 web/ui-guidelines.html；默认流程文件 web/qa-flows.mjs（存在时自动运行）。
//   --direction：检查展示页里的某个衍生方向，用 ?direction=<方向名> 打开页面，产出写在 build/qa/<方向名>/。
// 依赖：playwright-core（不自带浏览器，使用本机 Chrome）。找不到时打印安装命令并以退出码 3 退出，由 agent 询问用户是否安装。
// 产出：<风格目录>/build/qa/*.png 与 build/qa/report.md（指定 --direction 时在 build/qa/<方向名>/ 下）。
// 退出码：0 全部通过（可能有警告）；1 有不通过项；2 用法或文件错误；3 缺少依赖或浏览器。
//
// 流程文件格式（可选，写本风格特有的点击检查）：
//   export default async function (page, { check, shot, reload }) {
//     await page.click('#deleteBtn');
//     check('删除确认弹窗打开', await page.locator('dialog').evaluate((d) => d.open));
//     await shot('delete-dialog');   // 保存到 build/qa/flow-delete-dialog.png
//     await reload();                 // 重新加载页面，恢复初始状态
//   }

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// ---------- 参数 ----------
const args = process.argv.slice(2);
const dir = args.find((a, i) => !a.startsWith('--') && !['--flows', '--page', '--direction'].includes(args[i - 1]));
const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
if (!dir) {
  console.error('用法：node web-qa.mjs <风格目录> [--flows <流程文件>] [--page <html 路径>] [--direction <方向名>]');
  process.exit(2);
}
const pagePath = path.resolve(dir, opt('--page') || 'web/ui-guidelines.html');
const flowsPath = opt('--flows') ? path.resolve(opt('--flows')) : path.resolve(dir, 'web/qa-flows.mjs');
const direction = opt('--direction');
if (direction !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(direction)) {
  console.error('--direction 需要英文小写短名，如 newspaper');
  process.exit(2);
}
const outDir = path.resolve(dir, 'build/qa', direction || '');
if (!fs.existsSync(pagePath)) {
  console.error(`找不到页面：${pagePath}`);
  process.exit(2);
}
let tokens;
try {
  tokens = JSON.parse(fs.readFileSync(path.resolve(dir, 'tokens.json'), 'utf8'));
} catch (e) {
  console.error(`无法读取 tokens.json：${e.message}`);
  process.exit(2);
}
const modes = tokens.meta?.modes?.length ? tokens.meta.modes : ['light'];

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

// ---------- 结果记录 ----------
fs.mkdirSync(outDir, { recursive: true });
const results = []; // {group, name, status: PASS/FAIL/WARN, detail}
const rec = (group, name, status, detail = '') => results.push({ group, name, status, detail });
const withQuery = (extra) => {
  const u = new URL(pathToFileURL(pagePath).href);
  if (direction) u.searchParams.set('direction', direction);
  if (extra) u.searchParams.set(extra, '');
  return u.href.replace(/=(&|$)/g, '$1');
};
const url = withQuery();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
page.on('pageerror', (e) => consoleErrors.push('页面异常：' + e.message));
const load = async (u = url) => {
  await page.goto(u, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // 衍生方向的底部切换条只用于对比，不参与截图和检查
  await page.addStyleTag({ content: '[data-direction-switcher]{display:none!important}' });
};
const setMode = (m) => page.evaluate((m) => (document.documentElement.dataset.theme = m), m);

// ---------- 1. 截图：每种模式 + 灰度 ----------
await load();
for (const m of modes) {
  await setMode(m);
  await page.screenshot({ path: path.join(outDir, `${m}-full.png`), fullPage: true });
  rec('截图', `${m} 全页`, 'PASS', path.relative(dir, path.join(outDir, `${m}-full.png`)));
}
await load(withQuery('gray'));
await page.screenshot({ path: path.join(outDir, 'gray-full.png'), fullPage: true });
rec('截图', '灰度全页（?gray）', 'PASS', path.relative(dir, path.join(outDir, 'gray-full.png')));
await load();

// ---------- 2. 字体 ----------
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'emoji', 'math']);
const families = new Set();
(function walk(n) {
  if (!n || typeof n !== 'object') return;
  if (n.$type === 'fontFamily') {
    const v = n.$value;
    [].concat(typeof v === 'object' && !Array.isArray(v) ? Object.values(v).flat() : v).forEach((f) => typeof f === 'string' && !GENERIC.has(f) && !f.startsWith('{') && families.add(f));
    return;
  }
  Object.values(n).forEach(walk);
})(tokens.semantic);
const fontState = await page.evaluate((fams) => {
  const faces = [...document.fonts];
  return fams.map((f) => {
    const mine = faces.filter((x) => x.family.replace(/["']/g, '') === f);
    // 只判断页面实际用到的字重：未用到的字重不会加载，属正常
    return { f, declared: mine.length, loaded: mine.filter((x) => x.status === 'loaded').map((x) => x.weight), local: document.fonts.check(`16px "${f}"`) };
  });
}, [...families]);
for (const s of fontState) {
  if (s.loaded.length) rec('字体', s.f, 'PASS', `已加载字重 ${[...new Set(s.loaded)].join('/')}`);
  else if (s.declared) rec('字体', s.f, 'FAIL', '已声明网页字体但没有任何字重加载成功（检查字体链接和用到的字重）');
  else rec('字体', s.f, 'WARN', '页面没有以网页字体加载它；是否显示取决于本机是否安装');
}

// ---------- 3. 交互状态 ----------
await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
const STATE_CLASS = /\b(is|state)-(hover|active|pressed|focus|disabled|error|loading|selected|current|dragging)\b/;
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

const PROPS = ['background-color', 'background-image', 'color', 'border-top-color', 'border-bottom-color', 'border-left-color', 'border-top-width', 'box-shadow', 'outline-style', 'outline-color', 'outline-width', 'transform', 'translate', 'scale', 'text-decoration-line', 'opacity', 'filter'];
const styleOf = (id) => page.evaluate(([id, props]) => {
  const cs = getComputedStyle(document.querySelector(`[data-qa-id="${id}"]`));
  return props.map((p) => cs.getPropertyValue(p)).join(';');
}, [id, PROPS]);
const neutral = async () => {
  await page.mouse.move(1, 1);
  await page.evaluate(() => document.activeElement?.blur());
};

for (const c of candidates) {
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
      rec('交互状态', `${c.label} 禁用`, same ? 'FAIL' : 'PASS', same ? '禁用与可用样式完全相同' : '');
      continue;
    }
    await loc.hover();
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
    rec('交互状态', c.label, miss.length ? (optionalHover ? 'WARN' : 'FAIL') : 'PASS', miss.length ? `与默认样式相同：${miss.join('、')}` : '');
  } catch (e) {
    rec('交互状态', c.label, 'WARN', `无法操作：${e.message.split('\n')[0]}`);
  }
}
if (!candidates.length) rec('交互状态', '可交互元素', 'WARN', '页面上没有找到可见的可交互元素');

// ---------- 4. 写死数值扫描（页面自己的 <style>）----------
const cssText = await page.evaluate(() => [...document.querySelectorAll('style:not([data-qa])')].map((s) => s.textContent).join('\n'));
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
const hard = [];
for (const d of declarations(cssText)) {
  const v = stripVars(d.value);
  for (const [re, test, kind] of RULES) if (re.test(d.prop) && test(v)) hard.push(`${kind}｜${d.sel} { ${d.prop}: ${d.value} }`);
}
const uniqHard = [...new Set(hard)];
rec('写死数值', `<style> 中的写死值（${uniqHard.length} 处）`, uniqHard.length ? 'FAIL' : 'PASS', uniqHard.slice(0, 40).join('\n'));

// ---------- 5. 布局问题 ----------
for (const m of modes) {
  await setMode(m);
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
    rec('布局', '带 hidden 属性但仍可见的元素', layout.hiddenVisible.length ? 'FAIL' : 'PASS', layout.hiddenVisible.join('、') + (layout.hiddenVisible.length ? '（display:flex/grid 覆盖了 [hidden]，补一条 [hidden]{display:none !important}）' : ''));
    rec('布局', '网格列只写 1fr（应写 minmax(0,1fr)）', layout.bareFr.length ? 'FAIL' : 'PASS', layout.bareFr.join('\n'));
  }
  rec('布局', `横向溢出（${m}）`, layout.overflow > 0 ? 'FAIL' : 'PASS', layout.overflow > 0 ? `页面比视口宽 ${layout.overflow}px` : '');
}

// ---------- 6. 本风格的流程检查（可选）----------
if (fs.existsSync(flowsPath)) {
  await load();
  const check = (name, ok, detail = '') => rec('流程', name, ok ? 'PASS' : 'FAIL', detail);
  const shot = (name) => page.screenshot({ path: path.join(outDir, `flow-${name}.png`) });
  try {
    const mod = await import(pathToFileURL(flowsPath).href);
    await mod.default(page, { check, shot, reload: load, modes });
  } catch (e) {
    rec('流程', `运行 ${path.basename(flowsPath)}`, 'FAIL', e.message.split('\n')[0]);
  }
} else rec('流程', '流程文件', 'WARN', `没有 ${path.relative(process.cwd(), flowsPath)}，只做了通用检查；规范「关键流程」需要另外验证`);

rec('控制台', '报错与页面异常', consoleErrors.length ? 'FAIL' : 'PASS', [...new Set(consoleErrors)].join('\n'));
await browser.close();

// ---------- 报告 ----------
const count = (s) => results.filter((r) => r.status === s).length;
const mark = { PASS: '通过', FAIL: '不通过', WARN: '警告' };
let md = `# 网页自检报告：${tokens.meta?.name || ''}\n\n- 页面：\`${path.relative(process.cwd(), pagePath)}\`${direction ? `\n- 方向：${direction}` : ''}\n- 模式：${modes.join(' / ')}\n- 结果：${count('PASS')} 通过，${count('FAIL')} 不通过，${count('WARN')} 警告\n\n`;
md += '脚本做不到、仍需人工检查的：看截图判断灰度区分度与深色模式可读性；弹窗的焦点移入、Esc 关闭与焦点返回（除非流程文件已覆盖）。\n';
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
process.exit(count('FAIL') ? 1 : 0);
