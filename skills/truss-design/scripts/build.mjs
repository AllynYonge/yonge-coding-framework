#!/usr/bin/env node
// build.mjs — 由 design-styles/<slug>/ 的 tokens.json 与 DESIGN.md 生成全部 build/ 产物：
//   CSS 变量、Tailwind v4 主题、pencil 变量、index.json（单元清单与版本），并做结构、对比度与单元清单校验；
//   风格目录有 web/ 时复制查看页，有 pencil/ 时生成 pencil-overview.js。
// 用法：node build.mjs <风格目录> [--activate]（如 design-styles/blueprint-console，每个风格单独运行一次）
// 结构约定见 ../references/tokens-schema.md 与 ../references/design-template.md。
// 退出码：0 通过（可能有警告）；1 有错误（只写 report.md，不写其他产物）；2 用法或文件错误。

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { buildSync } from 'esbuild';
import { pencilOverview } from './lib/pencil-overview.mjs';
import { wantedFonts, readFontsIndex, isCurrent } from './lib/fonts.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('-')));
const dir = args[0];
if (!dir) {
  console.error('用法：node build.mjs <风格目录> [--activate]');
  process.exit(2);
}
const tokensPath = path.join(dir, 'tokens.json');
let root;
try {
  root = JSON.parse(fs.readFileSync(tokensPath, 'utf8'));
} catch (e) {
  console.error(`无法读取或解析 ${tokensPath}：${e.message}`);
  process.exit(2);
}
const designPath = path.join(dir, 'DESIGN.md');
if (!fs.existsSync(designPath)) {
  console.error(`找不到 ${designPath}。风格目录需要 DESIGN.md（模板见 references/design-template.md），未生成任何产物。`);
  process.exit(2);
}
const designText = fs.readFileSync(designPath, 'utf8');

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

// ---------- meta ----------
const meta = root.meta || {};
const modes = Array.isArray(meta.modes) && meta.modes.length ? meta.modes : null;
if (!modes) err('meta.modes 必须是非空数组');
const allModes = modes || ['light'];
const defaultMode = allModes.includes(meta.defaultMode) ? meta.defaultMode : allModes[0];
if (modes && !modes.includes(meta.defaultMode)) err(`meta.defaultMode「${meta.defaultMode}」不在 meta.modes 中`);
if (!meta.name) err('缺少 meta.name');
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.slug || '')) err(`meta.slug「${meta.slug}」必须是英文小写连字符`);
// 风格自由度：high / medium / low
const FREEDOM_LABEL = { high: '高', medium: '中', low: '低' };
const freedom = meta.styleFreedom;
if (!(freedom in FREEDOM_LABEL)) err('meta.styleFreedom 必须是 "high"、"medium" 或 "low"');

// ---------- 展开 token ----------
const TYPES = ['color', 'dimension', 'fontFamily', 'fontWeight', 'number', 'duration', 'cubicBezier', 'shadow'];
const tokens = [];
const primitiveTokens = [];
function walk(node, trail, target, source) {
  if (!node || typeof node !== 'object') return;
  if ('$value' in node || '$type' in node) {
    if (trail.some((part) => !/^[a-zA-Z0-9_-]+$/.test(part))) err(`${source}：token 路径只能包含字母、数字、下划线和连字符`);
    target.push({ name: trail.join('-'), type: node.$type, raw: node.$value, description: node.$description, source });
    return;
  }
  for (const [k, v] of Object.entries(node)) if (k !== '$description') walk(v, [...trail, k], target, `${source}.${k}`);
}
const hasText = (v) => typeof v === 'string' && v.trim() !== '';
const groupDescriptions = {};
if (!root.semantic || typeof root.semantic !== 'object') err('缺少 semantic');
else {
  walk(root.semantic, [], tokens, 'semantic');
  for (const [g, node] of Object.entries(root.semantic)) {
    if (!node || typeof node !== 'object' || '$value' in node) continue;
    if (hasText(node.$description)) groupDescriptions[g] = node.$description;
    else err(`semantic.${g}：分组缺少 $description（写这组 token 的整体用法）`);
  }
  for (const t of tokens) if (!hasText(t.description)) err(`${t.source}：缺少 $description（写它用在哪里）`);
}
if (root.primitive !== undefined) {
  if (!root.primitive || typeof root.primitive !== 'object') err('primitive 必须是对象');
  else walk(root.primitive, ['primitive'], primitiveTokens, 'primitive');
}
const allTokens = [...primitiveTokens, ...tokens];
const sources = new Map();
for (const t of allTokens) {
  if (sources.has(t.name)) err(`CSS 变量名称冲突：${sources.get(t.name)} 与 ${t.source} 都输出 --ds-${t.name}`);
  sources.set(t.name, t.source);
}
const byName = new Map(tokens.map((t) => [t.name, t]));

// ---------- 解析别名与模式 ----------
const ALIAS = /^\{([^{}]+)\}$/;
const isModeMap = (v) =>
  v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0 && Object.keys(v).every((k) => allModes.includes(k));

function lookup(p) {
  let cur = root;
  for (const seg of p.split('.')) {
    if (!cur || typeof cur !== 'object' || !(seg in cur)) return null;
    cur = cur[seg];
  }
  return cur && typeof cur === 'object' && '$value' in cur ? cur : null;
}

function resolve(v, mode, seen = new Set()) {
  if (typeof v === 'string') {
    const m = v.match(ALIAS);
    if (!m) return v;
    if (seen.has(m[1])) throw new Error(`别名循环引用：${[...seen, m[1]].join(' → ')}`);
    const t = lookup(m[1]);
    if (!t) throw new Error(`别名无法解析：{${m[1]}}`);
    return resolve(t.$value, mode, new Set([...seen, m[1]]));
  }
  if (Array.isArray(v)) return v.map((x) => resolve(x, mode, seen));
  if (v && typeof v === 'object') {
    if (isModeMap(v)) {
      if (!(mode in v)) throw new Error(`缺少模式「${mode}」的取值`);
      return resolve(v[mode], mode, seen);
    }
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = resolve(x, mode, seen);
    return o;
  }
  return v;
}

// ---------- 校验单个值 ----------
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function normHex(h) {
  let s = h.slice(1);
  if (s.length === 3) s = [...s].map((c) => c + c).join('');
  return '#' + s.toUpperCase();
}
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

function checkValue(type, v) {
  switch (type) {
    case 'color':
      if (typeof v !== 'string' || !HEX.test(v)) return `颜色必须是十六进制，得到 ${JSON.stringify(v)}`;
      return null;
    case 'dimension':
    case 'duration':
    case 'number':
      return isNum(v) && v >= 0 ? null : `必须是非负数字，得到 ${JSON.stringify(v)}`;
    case 'fontWeight':
      return isNum(v) && v >= 100 && v <= 900 ? null : `字重必须是 100～900，得到 ${JSON.stringify(v)}`;
    case 'fontFamily':
      if (typeof v === 'string' && v) return null;
      return Array.isArray(v) && v.length && v.every((x) => typeof x === 'string' && x) ? null : '字体必须是字符串或字符串数组';
    case 'cubicBezier':
      return Array.isArray(v) && v.length === 4 && v.every(isNum) ? null : '缓动必须是 4 个数字的数组';
    case 'shadow': {
      if (v === 'none') return null;
      const layers = Array.isArray(v) ? v : [v];
      for (const l of layers) {
        if (!l || typeof l !== 'object') return '阴影必须是 "none"、对象或对象数组';
        for (const k of ['offsetX', 'offsetY', 'blur']) if (!isNum(l[k])) return `阴影缺少数字字段 ${k}`;
        if (l.spread !== undefined && !isNum(l.spread)) return '阴影 spread 必须是数字';
        if (typeof l.color !== 'string' || !HEX.test(l.color)) return '阴影 color 必须是十六进制颜色';
      }
      return null;
    }
    default:
      return `未知的 $type「${type}」`;
  }
}

function normalize(type, v) {
  if (type === 'color') return normHex(v);
  if (type === 'shadow' && v !== 'none') {
    return (Array.isArray(v) ? v : [v]).map((l) => ({ ...l, spread: l.spread ?? 0, color: normHex(l.color) }));
  }
  return v;
}

// resolved: name -> {type, values: {mode: value}}
const resolved = new Map();
for (const t of allTokens) {
  if (!TYPES.includes(t.type)) {
    err(`${t.name}：未知或缺少 $type「${t.type}」`);
    continue;
  }
  const values = {};
  let ok = true;
  for (const mode of allModes) {
    try {
      const v = resolve(t.raw, mode);
      const problem = checkValue(t.type, v);
      if (problem) {
        err(`${t.name}（${mode}）：${problem}`);
        ok = false;
      } else values[mode] = normalize(t.type, v);
    } catch (e) {
      err(`${t.name}（${mode}）：${e.message}`);
      ok = false;
    }
  }
  if (ok) resolved.set(t.name, { type: t.type, values });
}

const semanticResolved = new Map(tokens.filter((t) => resolved.has(t.name)).map((t) => [t.name, resolved.get(t.name)]));

// ---------- 必需 token ----------
const REQUIRED = {
  color: [['bg', 'surface', 'surface-alt', 'text', 'text-muted', 'text-on-accent', 'border', 'border-strong', 'accent', 'accent-hover', 'focus-ring', 'success', 'warning', 'danger', 'info'], 'color'],
  font: [['heading', 'body', 'mono'], 'fontFamily'],
  'font-size': [['xs', 'sm', 'md', 'lg', 'xl', '2xl'], 'dimension'],
  'font-weight': [['regular', 'medium', 'bold'], 'fontWeight'],
  'line-height': [['tight', 'body'], 'number'],
  radius: [['sm', 'md', 'lg'], 'dimension'],
  space: [['1', '2', '3', '4', '6', '8'], 'dimension'],
  'border-width': [['thin', 'thick'], 'dimension'],
  shadow: [['sm', 'md'], 'shadow'],
  motion: [['duration-fast', 'duration-normal', 'ease-standard'], null],
};
const MOTION_TYPES = { 'duration-fast': 'duration', 'duration-normal': 'duration', 'ease-standard': 'cubicBezier' };
for (const [group, [keys, type]] of Object.entries(REQUIRED)) {
  for (const k of keys) {
    const name = `${group}-${k}`;
    const want = type || MOTION_TYPES[k];
    const t = byName.get(name);
    if (!t) err(`缺少必需 token：${name}（${want}）`);
    else if (t.type !== want) err(`${name}：$type 应为 ${want}，实际为 ${t.type}`);
  }
}

// 中文字体
const CJK = /(\bSC\b|\bTC\b|\bJP\b|\bKR\b|CJK|Han\b|PingFang|Hiragino|LXGW|思源|宋|黑|楷|霞鹜|苹方)/i;
for (const f of ['font-heading', 'font-body']) {
  const t = resolved.get(f);
  if (!t) continue;
  const list = [].concat(t.values[defaultMode]);
  if (!list.some((x) => CJK.test(x))) warn(`${f} 没有中文字体；如果界面含中文，请在数组中加入一个中文字体（如 Noto Sans SC）`);
}

// ---------- 对比度 ----------
function rgba(hex) {
  const s = hex.slice(1);
  return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16), a: s.length === 8 ? parseInt(s.slice(6, 8), 16) / 255 : 1 };
}
function over(fg, bg) {
  const a = fg.a;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}
function lum({ r, g, b }) {
  const f = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(fgHex, bgHex, baseHex) {
  const base = rgba(baseHex || '#FFFFFF');
  let bg = rgba(bgHex);
  if (bg.a < 1) bg = over(bg, { ...base, a: 1 });
  let fg = rgba(fgHex);
  if (fg.a < 1) fg = over(fg, bg);
  const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}
const PAIRS = [
  ['text', ['bg', 'surface', 'surface-alt'], 4.5],
  ['text-muted', ['bg', 'surface'], 4.5],
  ['text-on-accent', ['accent', 'accent-hover'], 4.5],
  ['accent', ['bg', 'surface'], 3],
  ['border-strong', ['bg'], 3],
  ['focus-ring', ['bg'], 3],
  ['success', ['surface'], 3],
  ['warning', ['surface'], 3],
  ['danger', ['surface'], 3],
  ['info', ['surface'], 3],
].map(([fg, bgs, min]) => [fg, bgs, min, '内置']);
// meta.contrastPairs：风格自定义的颜色组合（如 on-account 在 account-1～6 上）
if (meta.contrastPairs !== undefined) {
  if (!Array.isArray(meta.contrastPairs)) err('meta.contrastPairs 必须是数组');
  else
    meta.contrastPairs.forEach((p, i) => {
      const bgs = [].concat(p?.bg ?? []);
      const min = p?.min ?? 4.5;
      if (typeof p?.fg !== 'string' || !bgs.length || !bgs.every((b) => typeof b === 'string') || !isNum(min)) {
        err(`meta.contrastPairs[${i}]：需要 fg（字符串）、bg（字符串或数组），min 可选且为数字`);
        return;
      }
      const missing = [p.fg, ...bgs].filter((n) => resolved.get(`color-${n}`)?.type !== 'color');
      if (missing.length) {
        err(`meta.contrastPairs[${i}]：找不到颜色 token ${missing.map((n) => `color-${n}`).join('、')}（名称不带 color- 前缀）`);
        return;
      }
      PAIRS.push([p.fg, bgs, min, '自定义']);
    });
}
const contrastRows = [];
for (const mode of allModes) {
  const c = (n) => resolved.get(`color-${n}`)?.values[mode];
  for (const [fg, bgs, min, source] of PAIRS) {
    for (const bg of bgs) {
      if (!c(fg) || !c(bg)) continue;
      const ratio = contrast(c(fg), c(bg), c('bg'));
      const pass = ratio >= min;
      contrastRows.push({ mode, fg, bg, ratio, min, pass, source });
      if (!pass) {
        const msg = `对比度不达标（${mode}）：color-${fg} 在 color-${bg} 上为 ${ratio.toFixed(2)}，要求 ≥ ${min}`;
        freedom === 'low' ? err(msg + '（低自由度要求必须达标）') : warn(msg + '（如保留，请写进规范「已知取舍」）');
      }
    }
  }
}

// ---------- 单元清单（DESIGN.md 的两张清单表 ↔ 单元文件夹）----------
// 表以紧接在上方的标题识别；列名见 design-template.md「单元清单表」。写进 index.json `summary` 的是单元 README 标题后的第一段
const KINDS = [
  { kind: 'components', heading: '组件清单', name: '组件' },
  { kind: 'frameworks', heading: '框架清单', name: '框架' },
];
const EN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const plain = (s) => s.replace(/`/g, '').trim();
const units = { components: [], frameworks: [] };
const tables = {};
let lastHeading = '';
for (const tok of marked.lexer(designText)) {
  if (tok.type === 'heading') lastHeading = tok.text.trim();
  if (tok.type !== 'table') continue;
  const k = KINDS.find((x) => lastHeading.includes(x.heading));
  if (!k) continue;
  if (tables[k.kind]) err(`DESIGN.md：「${k.heading}」下有多张表，只能有一张`);
  tables[k.kind] = tok;
}
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
const seenEn = new Map();
const claim = (en, where) => {
  if (!EN.test(en)) err(`DESIGN.md ${where}：英文名「${en}」必须是英文小写连字符`);
  else if (seenEn.has(en)) err(`DESIGN.md ${where}：英文名「${en}」与 ${seenEn.get(en)} 重复（英文名同时是文件名和 pencil 节点名，必须全局唯一）`);
  else seenEn.set(en, where);
};
for (const k of KINDS) {
  const t = tables[k.kind];
  if (!t) {
    err(`DESIGN.md：缺少「${k.heading}」表（放在标题含「${k.heading}」的小节下）`);
    continue;
  }
  const cols = t.header.map((h) => plain(h.text));
  const col = (n) => cols.indexOf(n);
  const need = [...(k.kind === 'components' ? ['分类'] : []), k.name, '英文名', ...(k.kind === 'frameworks' ? ['屏幕'] : [])];
  const missing = need.filter((n) => col(n) < 0);
  if (missing.length) {
    err(`DESIGN.md「${k.heading}」表缺少列：${missing.join('、')}（现有列：${cols.join('、')}）`);
    continue;
  }
  t.rows.forEach((row, i) => {
    const cell = (n) => plain(row[col(n)]?.text ?? '');
    const where = `「${k.heading}」第 ${i + 1} 行`;
    const en = cell('英文名');
    claim(en, where);
    const readme = path.join(dir, k.kind, en, 'README.md');
    if (!fs.existsSync(readme)) err(`${where}：找不到 ${k.kind}/${en}/README.md`);
    const readmeText = fs.existsSync(readme) ? fs.readFileSync(readme, 'utf8') : '';
    const summary = readmeText.replace(/^#[^\n]*\n+/, '').split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, '').trim();
    if (readmeText && (!summary || /^[#|`>\-*]/.test(summary))) err(`${where}：${k.kind}/${en}/README.md 标题后的第一段必须是说明（组件描述）`);
    const unit = { en, name: cell(k.name), summary, readme: `${k.kind}/${en}/README.md`, hash: readmeText ? hash(readmeText) : null };
    if (k.kind === 'components') unit.category = cell('分类');
    if (k.kind === 'frameworks') {
      unit.screens = cell('屏幕').split(/[、,，\s]+/).filter(Boolean);
      if (!unit.screens.length) err(`${where}：框架「${en}」没有屏幕，每个框架至少登记一个屏幕`);
      unit.screens.forEach((s) => claim(s, `${where}的屏幕`));
    }
    units[k.kind].push(unit);
  });
  const listed = new Set(units[k.kind].map((u) => u.en));
  const folderPath = path.join(dir, k.kind);
  if (fs.existsSync(folderPath)) {
    for (const f of fs.readdirSync(folderPath, { withFileTypes: true })) {
      if (f.isDirectory() && !listed.has(f.name)) err(`${k.kind}/${f.name}/ 没有登记在 DESIGN.md「${k.heading}」表里：登记它，或删掉这个文件夹`);
    }
  }
}
// 单元预览放在单元文件夹里，web/ 下不再有按类别分的预览目录；全部预览共用的文件叫 shared.css / shared.js
for (const legacy of ['components', 'frameworks', 'screens']) {
  if (fs.existsSync(path.join(dir, 'web', legacy))) err(`web/${legacy}/ 是旧的预览位置：把 web/${legacy}/<英文名>.html 移到 ${legacy === 'screens' ? 'frameworks/<框架>/screens/<英文名>.html' : `${legacy}/<英文名>/preview.html`}，改好其中的相对引用后删掉 web/${legacy}/`);
}
for (const ext of ['css', 'js']) {
  if (fs.existsSync(path.join(dir, 'web', `components.${ext}`))) err(`web/components.${ext} 是旧文件名：改名为 web/shared.${ext}，并把全部预览里对它的引用改成 shared.${ext}`);
}

// ---------- 输出 ----------
const buildDir = path.join(dir, 'build');
fs.mkdirSync(buildDir, { recursive: true });
const HEADER = `/* 由 build.mjs 根据 tokens.json 生成，请勿手改。修改请改 tokens.json 后重新运行。变量后的注释是它的用途。 */`;
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'emoji', 'math']);

function css(type, v) {
  switch (type) {
    case 'color':
      return v;
    case 'dimension':
      return v === 0 ? '0' : `${v}px`;
    case 'duration':
      return `${v}ms`;
    case 'fontFamily':
      return [].concat(v).map((f) => (GENERIC.has(f) ? f : `"${f}"`)).join(', ');
    case 'cubicBezier':
      return `cubic-bezier(${v.join(', ')})`;
    case 'shadow':
      return v === 'none' ? 'none' : v.map((l) => `${l.offsetX}px ${l.offsetY}px ${l.blur}px ${l.spread}px ${l.color}`).join(', ');
    default:
      return String(v);
  }
}
const otherModes = allModes.filter((m) => m !== defaultMode);
const schemeOf = (m) => (m === 'dark' || m === 'light' ? `  color-scheme: ${m};\n` : '');

function block(selector, entries, mode) {
  if (!entries.length) return '';
  const note = (n) => (n ? ` /* ${n.replace(/\*\//g, '* /')} */` : '');
  return `${selector} {\n${schemeOf(mode)}${entries.map(([k, v, n]) => `  ${k}: ${v};${note(n)}`).join('\n')}\n}\n`;
}
const descriptionOf = new Map(allTokens.map((t) => [t.name, t.description]));

// Tailwind 命名空间映射
function twName(name, type) {
  const primitive = name.startsWith('primitive-');
  const key = primitive ? name.slice(10) : name;
  const suffix = (value) => primitive ? `primitive-${value}` : value;
  if (key.startsWith('color-') && type === 'color') return `--color-${suffix(key.slice(6))}`;
  if (key.startsWith('font-size-') && type === 'dimension') return `--text-${suffix(key.slice(10))}`;
  if (key.startsWith('font-weight-') && type === 'fontWeight') return `--font-weight-${suffix(key.slice(12))}`;
  if (key.startsWith('font-') && type === 'fontFamily') return `--font-${suffix(key.slice(5))}`;
  if (key.startsWith('line-height-') && type === 'number') return `--leading-${suffix(key.slice(12))}`;
  if (key.startsWith('radius-') && type === 'dimension') return `--radius-${suffix(key.slice(7))}`;
  if (key.startsWith('shadow-') && type === 'shadow') return `--shadow-${suffix(key.slice(7))}`;
  if (key.startsWith('motion-ease-') && type === 'cubicBezier') return `--ease-${suffix(key.slice(12))}`;
  if (key.startsWith('space-') && type === 'dimension') return `--spacing-${suffix(key.slice(6))}`;
  if ((key.startsWith('size-') || key.startsWith('layout-')) && type === 'dimension') return `--spacing-${suffix(key)}`;
  return null;
}

function utility(name, type) {
  const primitive = name.startsWith('primitive-');
  const key = primitive ? name.slice(10) : name;
  const suffix = (value) => primitive ? `primitive-${value}` : value;
  if (key.startsWith('border-width-') && type === 'dimension') return { name: `border-${suffix(key.slice(13))}`, property: 'border-width' };
  if (key.startsWith('motion-duration-') && type === 'duration') return { name: `duration-${suffix(key.slice(16))}`, property: 'transition-duration' };
  return null;
}

const themeTokens = new Map();
const utilityTokens = new Map();
for (const [name, t] of resolved) {
  const tw = twName(name, t.type);
  const custom = utility(name, t.type);
  const target = tw || custom?.name;
  const mapping = tw ? themeTokens : utilityTokens;
  if (!target) continue;
  if (mapping.has(target)) err(`Tailwind 名称冲突：${mapping.get(target)} 与 ${name} 都映射到 ${target}`);
  mapping.set(target, name);
}
if (resolved.size !== allTokens.length && !errors.length) err('token 导出数量与输入数量不一致');

const written = [];
if (errors.length) {
  // 删除上次成功生成的旧产物，避免下游读到与 tokens.json 不一致的文件
  for (const f of ['tokens.css', 'tailwind-theme.css', 'pencil-variables.json', 'index.json', 'pencil-overview.js']) fs.rmSync(path.join(buildDir, f), { force: true });
} else {
  // tokens.css：用途注释只写在默认模式的块里，其他模式不重复
  const entries = (mode) =>
    [...resolved].map(([n, t]) => [`--ds-${n}`, css(t.type, t.values[mode]), mode === defaultMode ? descriptionOf.get(n) : undefined]);
  let variablesCss = block(`:root, [data-theme="${defaultMode}"]`, entries(defaultMode), defaultMode);
  for (const m of otherModes) variablesCss += '\n' + block(`[data-theme="${m}"]`, entries(m), m);
  fs.writeFileSync(path.join(buildDir, 'tokens.css'), HEADER + '\n\n' + variablesCss);
  written.push('build/tokens.css');

  // tailwind-theme.css
  const themeEntries = [...themeTokens].map(([tw, name]) => [tw, `var(--ds-${name})`]);
  themeEntries.push(['--spacing', 'var(--ds-space-1)']);
  let tw = HEADER + '\n/* 用法：在主样式文件 @import "tailwindcss"; 之后引入本文件。主题：设置 data-theme 为 tokens.json 声明的模式名。 */\n\n';
  if (allModes.includes('dark')) tw += '@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));\n\n';
  tw += variablesCss + '\n';
  tw += `@theme inline static {\n${themeEntries.map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;
  for (const [className, name] of utilityTokens) {
    tw += `\n@utility ${className} {\n  ${utility(name, resolved.get(name).type).property}: var(--ds-${name});\n}\n`;
  }
  fs.writeFileSync(path.join(buildDir, 'tailwind-theme.css'), tw);
  written.push('build/tailwind-theme.css');

  // pencil-variables.json
  const themed = (vals, map = (x) => x) => {
    const uniq = new Set(allModes.map((m) => JSON.stringify(vals[m])));
    if (uniq.size === 1) return map(vals[defaultMode]);
    return allModes.map((m) => ({ value: map(vals[m]), theme: { mode: m } }));
  };
  const variables = {};
  const shadows = {};
  for (const [n, t] of semanticResolved) {
    switch (t.type) {
      case 'color':
        variables[n] = { type: 'color', value: themed(t.values) };
        break;
      case 'dimension':
      case 'number':
        variables[n] = { type: 'number', value: themed(t.values) };
        break;
      case 'fontWeight':
        variables[n] = { type: 'string', value: themed(t.values, String) };
        break;
      case 'fontFamily': {
        const first = (v) => [].concat(v).find((f) => !GENERIC.has(f)) || [].concat(v)[0];
        variables[n] = { type: 'string', value: themed(t.values, first) };
        const cjk = (v) => [].concat(v).find((f) => CJK.test(f));
        if (allModes.every((m) => cjk(t.values[m]))) variables[`${n}-cjk`] = { type: 'string', value: themed(t.values, cjk) };
        break;
      }
      case 'shadow': {
        const layersByMode = Object.fromEntries(allModes.map((m) => [m, t.values[m] === 'none' ? [] : t.values[m]]));
        const count = Math.max(...allModes.map((m) => layersByMode[m].length));
        const effects = [];
        for (let i = 0; i < count; i++) {
          const layer = (m) => layersByMode[m][i] || { offsetX: 0, offsetY: 0, blur: 0, spread: 0, color: '#00000000' };
          const suffix = count > 1 ? `-${i + 1}` : '';
          const field = (key, varKey, type) => {
            const vals = Object.fromEntries(allModes.map((m) => [m, layer(m)[key]]));
            const differs = new Set(allModes.map((m) => JSON.stringify(vals[m]))).size > 1;
            if (type === 'color' || differs) {
              const vn = `${n}${suffix}-${varKey}`;
              variables[vn] = { type, value: themed(vals) };
              return `$${vn}`;
            }
            return vals[defaultMode];
          };
          effects.push({
            type: 'shadow',
            shadowType: 'outer',
            offset: { x: field('offsetX', 'x', 'number'), y: field('offsetY', 'y', 'number') },
            blur: field('blur', 'blur', 'number'),
            color: field('color', 'color', 'color'),
          });
          if (allModes.some((m) => layer(m).spread)) warn(`${n}：pencil 不支持阴影 spread，已忽略`);
        }
        shadows[n] = effects;
        break;
      }
      default:
        break; // duration / cubicBezier：pencil 不支持动效
    }
  }
  const pencil = {
    _comment: '由 build.mjs 生成。variables 直接传给 SetVariables(variables)；shadows 是 effect 数组，用于节点的 effect 属性。动效 token 不输出。',
    themeAxis: 'mode',
    modes: allModes,
    defaultMode,
    variables,
    shadows,
  };
  fs.writeFileSync(path.join(buildDir, 'pencil-variables.json'), JSON.stringify(pencil, null, 2) + '\n');
  written.push('build/pencil-variables.json');

  // index.json：查看页与下游读取的单元清单、解析后的 token、文件清单和版本
  const hasWeb = fs.existsSync(path.join(dir, 'web'));
  const preview = (rel) => (fs.existsSync(path.join(dir, rel)) ? rel : null);
  for (const kind of ['components', 'frameworks']) for (const u of units[kind]) u.preview = preview(`${kind}/${u.en}/preview.html`);
  for (const f of units.frameworks) f.screens = f.screens.map((en) => ({ en, preview: preview(`frameworks/${f.en}/screens/${en}.html`) }));
  const tokenGroups = {};
  for (const t of tokens) {
    const r = resolved.get(t.name);
    const g = t.source.split('.')[1];
    (tokenGroups[g] ??= { description: groupDescriptions[g], tokens: [] }).tokens.push({
      name: t.name, cssVar: `--ds-${t.name}`, type: r.type, values: r.values, description: t.description,
      css: Object.fromEntries(allModes.map((m) => [m, css(r.type, r.values[m])])),
      tailwind: twName(t.name, r.type) || utility(t.name, r.type)?.name || null,
    });
  }
  const files = [];
  const SKIP = new Set(['build/qa', 'web/_viewer']);
  // 字体分片有几百个，不进文件清单；assets/fonts/ 里的 fonts.css、fonts.json、README.md 和 LICENSE 仍然登记
  const listFiles = (rel) => {
    for (const f of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${f.name}` : f.name;
      if (f.name.startsWith('.') || SKIP.has(p) || /\.(woff2?|ttf|otf)$/.test(f.name)) continue;
      if (f.isDirectory()) listFiles(p);
      else files.push(p);
    }
  };
  const readmes = KINDS.flatMap((k) => units[k.kind].map((u) => u.readme)).filter((p) => fs.existsSync(path.join(dir, p)));
  const version = hash([tokensPath, designPath, ...readmes.map((p) => path.join(dir, p))].map((p) => fs.readFileSync(p, 'utf8')).join('\0'));
  const index = {
    _comment: '由 build.mjs 生成，请勿手改。version 随 tokens.json、DESIGN.md 与单元 README 的内容变化；hash 用于下游只同步变化的部分。',
    slug: meta.slug, name: meta.name, modes: allModes, defaultMode, styleFreedom: freedom,
    version, hashes: { tokens: hash(fs.readFileSync(tokensPath)), design: hash(designText) },
    entry: 'DESIGN.md', units,
    tokens: { semantic: tokenGroups, primitive: primitiveTokens.map((t) => ({ name: t.name, cssVar: `--ds-${t.name}`, type: t.type, values: resolved.get(t.name).values })) },
    pencil: { variables: Object.keys(variables), shadows },
    files: [],
  };

  // 查看页：只有选了网页（有 web/）的风格才复制
  if (hasWeb) {
    const viewerSrc = fileURLToPath(new URL('./viewer/', import.meta.url));
    const viewerDst = path.join(dir, 'web', '_viewer');
    fs.rmSync(viewerDst, { recursive: true, force: true });
    fs.cpSync(viewerSrc, viewerDst, { recursive: true, filter: (p) => !['index.html', 'viewer.js'].includes(path.basename(p)) });
    // viewer.js 连同 marked、turndown 打包成一个文件。浏览器在 file:// 下不加载外部模块脚本，所以 index.html 用普通脚本引用它；
    // viewer.js 有顶层 await，包在异步函数里才能作为普通脚本运行
    buildSync({
      entryPoints: [path.join(viewerSrc, 'viewer.js')], outfile: path.join(viewerDst, 'viewer.bundle.js'),
      bundle: true, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'warning',
      banner: { js: '(async () => {' }, footer: { js: '})();' },
    });
    // 查看页自己的字体（Geist）从 npm 包复制，只复制 index.html 引用的字重
    for (const [pkg, ws] of [['geist', [400, 500, 600]], ['geist-mono', [400, 500]]]) {
      const src = path.dirname(fileURLToPath(import.meta.resolve(`@fontsource/${pkg}/LICENSE`)));
      const dst = path.join(viewerDst, 'vendor', pkg);
      fs.mkdirSync(path.join(dst, 'files'), { recursive: true });
      fs.copyFileSync(path.join(src, 'LICENSE'), path.join(dst, 'LICENSE'));
      for (const w of ws) fs.copyFileSync(path.join(src, `${w}.css`), path.join(dst, `${w}.css`));
      const pick = new RegExp(`-(${ws.join('|')})-normal\\.woff2?$`);
      for (const f of fs.readdirSync(path.join(src, 'files'))) if (pick.test(f)) fs.copyFileSync(path.join(src, 'files', f), path.join(dst, 'files', f));
    }
    fs.copyFileSync(path.join(viewerSrc, 'index.html'), path.join(dir, 'web', 'index.html'));
    written.push('web/index.html', 'web/_viewer/');

    // 网页字体：assets/fonts/ 由 serve.mjs 按需生成并在后台补全（或由 fonts.mjs 一次下载完），这里核对它是否按当前 tokens 全部下载
    const want = wantedFonts(tokens.map((t) => resolved.get(t.name)));
    const fontsIndex = readFontsIndex(path.join(dir, 'assets', 'fonts'));
    if (!isCurrent(fontsIndex, want) || !fontsIndex.complete) warn(`assets/fonts/ ${fontsIndex ? (isCurrent(fontsIndex, want) ? '还没有全部下载' : '与 tokens 用到的字体族或字重不一致') : '还没有生成'}（现在用到：${want.families.join('、') || '无'}；字重 ${want.weights.join('、')}）。用 serve.mjs 打开预览时会自动生成并在后台补全；要一次下载完，运行 node <skill-dir>/scripts/fonts.mjs ${dir} 再重跑 build.mjs`);
  }

  // pencil Overview 绘制脚本：只有选了 pencil（有 pencil/）的风格才生成
  if (fs.existsSync(path.join(dir, 'pencil'))) {
    fs.writeFileSync(path.join(buildDir, 'pencil-overview.js'), pencilOverview(index, defaultMode));
    written.push('build/pencil-overview.js');
  }

  listFiles('');
  if (!files.includes('build/index.json')) files.push('build/index.json');
  index.files = files.sort();
  fs.writeFileSync(path.join(buildDir, 'index.json'), JSON.stringify(index, null, 2) + '\n');
  written.push('build/index.json');

  // file:// 打开查看页时浏览器不允许 fetch 本地文件，查看页改从这份快照里取文本：文件清单里所有文本文件，加上查看页自己的图标。
  // web/ 下的 JS 模块各自打包成不依赖其他文件的版本（modules），预览里的 import 在 file:// 下被浏览器拦截，查看页用它们代替；
  // import.meta.url 由查看页在模块前写入 __ds_module_url。
  // 快照反映最近一次 build，改了文件后重跑 build.mjs 才会更新
  if (hasWeb) {
    const viewerDst = path.join(dir, 'web', '_viewer');
    const texts = {};
    for (const f of index.files) if (/\.(md|json|css|js|mjs|html|svg)$/.test(f)) texts[f] = fs.readFileSync(path.join(dir, f), 'utf8');
    const modules = {};
    for (const f of index.files) {
      if (!f.startsWith('web/') || !/\.m?js$/.test(f)) continue;
      modules[f] = buildSync({
        entryPoints: [path.join(dir, f)], write: false, bundle: true, format: 'esm', platform: 'browser', target: 'es2022', logLevel: 'warning',
        define: { 'import.meta.url': '__ds_module_url' },
      }).outputFiles[0].text;
    }
    const iconsDir = path.join(viewerDst, 'icons');
    const icons = Object.fromEntries(fs.readdirSync(iconsDir).map((f) => [f.replace(/\.svg$/, ''), fs.readFileSync(path.join(iconsDir, f), 'utf8')]));
    fs.writeFileSync(path.join(viewerDst, 'offline-data.js'), `window.__DS_OFFLINE__ = ${JSON.stringify({ texts, modules, icons })};\n`);
  }

  // 更新父级目录的 manifest.json（如 design-styles/manifest.json）
  const parentDir = path.dirname(path.resolve(dir));
  const manifestPath = path.join(parentDir, 'manifest.json');
  let manifest = { active: meta.slug, styles: [] };
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (!Array.isArray(manifest.styles)) manifest.styles = [];
    } catch {
      manifest = { active: meta.slug, styles: [] };
    }
  }
  const activateArg = flags.has('--activate') || flags.has('-a');
  if (activateArg || !manifest.active) {
    manifest.active = meta.slug;
  }
  const parentBase = path.basename(parentDir);
  const usageRelPath = `${parentBase}/${meta.slug}/DESIGN.md`;
  const existingIdx = manifest.styles.findIndex((s) => s.slug === meta.slug);
  const styleEntry = {
    slug: meta.slug,
    name: meta.name,
    usage: usageRelPath,
  };
  if (existingIdx >= 0) {
    manifest.styles[existingIdx] = { ...manifest.styles[existingIdx], ...styleEntry };
  } else {
    manifest.styles.push(styleEntry);
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
}

// report.md
const list = (arr) => (arr.length ? arr.map((x) => `- ${x}`).join('\n') : '- 无');
let report = `# tokens 校验报告：${meta.name || '(未命名)'}\n\n`;
report += `- 风格目录：\`${dir}\`\n- 模式：${allModes.join(' / ')}（默认 ${defaultMode}）\n- 风格自由度：${FREEDOM_LABEL[freedom] ?? '未设置'}\n- primitive token 数：${primitiveTokens.length}\n- semantic token 数：${tokens.length}\n- CSS 变量数（每种模式）：${resolved.size}\n\n`;
report += `## 导出覆盖\n\n| 来源 | CSS 变量（两份文件均包含） | Tailwind 主题变量 / 工具类 |\n|---|---|---|\n`;
report += allTokens.map((t) => `| ${t.source} | --ds-${t.name} | ${twName(t.name, t.type) || utility(t.name, t.type)?.name || '通过 CSS 变量使用'} |`).join('\n') + '\n\n';
report += `## 单元\n\n- 组件 ${units.components.length} · 框架 ${units.frameworks.length}（屏幕 ${units.frameworks.reduce((n, f) => n + f.screens.length, 0)}）\n\n`;
report += `## 错误（${errors.length}）\n\n${list(errors)}\n\n## 警告（${warnings.length}）\n\n${list(warnings)}\n\n`;
report += `## 对比度\n\n| 模式 | 前景 | 背景 | 对比度 | 要求 | 结果 | 来源 |\n|---|---|---|---|---|---|---|\n`;
report += contrastRows.map((r) => `| ${r.mode} | color-${r.fg} | color-${r.bg} | ${r.ratio.toFixed(2)} | ≥ ${r.min} | ${r.pass ? '通过' : '不达标'} | ${r.source} |`).join('\n') + '\n\n';
report += `## 生成的文件\n\n${errors.length ? '- 有错误，未生成其他产物' : list(written.map((w) => `\`${w}\``))}\n`;
// pencil 的 width/height 引用变量会被静默丢弃，这些 token 在 pencil 里只能写成数字
const sizeTokens = [...semanticResolved].filter(([n]) => n.startsWith('size-') || n.startsWith('layout-')).map(([n, t]) => `\`${n}\` = ${t.values[defaultMode]}`);
if (!errors.length && sizeTokens.length) {
  report += `\n## pencil 使用提示\n\n以下 token 通常用作宽高。pencil 的 \`width\`/\`height\` 引用变量会被静默丢弃，在 pencil 里请直接写数字（默认模式的值）：\n\n${list(sizeTokens)}\n`;
}
fs.writeFileSync(path.join(buildDir, 'report.md'), report);

console.log(`${errors.length ? '失败' : '通过'}：${errors.length} 个错误，${warnings.length} 个警告。报告：${path.join(buildDir, 'report.md')}`);
for (const e of errors) console.log('  错误 ' + e);
for (const w of warnings) console.log('  警告 ' + w);
console.log(JSON.stringify({
  step: 'build',
  outcome: errors.length ? 'failed' : 'passed',
  completed: [...written, 'build/report.md'],
  counts: { primitive: primitiveTokens.length, semantic: tokens.length, cssVariables: errors.length ? 0 : resolved.size, components: units.components.length, frameworks: units.frameworks.length },
  errors,
  warnings,
  report: path.join(buildDir, 'report.md'),
}));
process.exit(errors.length ? 1 : 0);
