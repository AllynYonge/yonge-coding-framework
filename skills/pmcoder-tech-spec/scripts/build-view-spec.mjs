import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssUrl from 'postcss-url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeSlug from 'rehype-slug';
import rehypeStringify from 'rehype-stringify';
import rehypeParse from 'rehype-parse';
import { toString as mdText } from 'mdast-util-to-string';
import { toHast } from 'mdast-util-to-hast';
import { toHtml } from 'hast-util-to-html';
import { toString as hastText } from 'hast-util-to-string';
import { select, selectAll } from 'hast-util-select';
import { visit } from 'unist-util-visit';

// 用法：node build-view-spec.mjs <实现单元目录> [--style <样式表路径或远程URL>...]
// 读取 <目录>/spec.md 与 <目录>/prototype.html，核对引用，通过后把视觉依据样式、标注数据、文档和查看器写回 prototype.html
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1，不写入文件
const here = path.dirname(fileURLToPath(import.meta.url));
const viewerDir = path.join(here, '..', 'assets', 'view-prototype');
const argv = process.argv.slice(2);
const styleArgs = [];
let unitArg = '';
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--style' && argv[i + 1]) styleArgs.push(argv[++i]);
  else if (!argv[i].startsWith('--') && !unitArg) unitArg = argv[i];
}
if (!unitArg) {
  console.log(JSON.stringify({ ok: false, unit: '', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: '用法：node build-view-spec.mjs <实现单元目录> [--style <样式表路径或远程URL>]' }], written: false }, null, 2));
  process.exit(1);
}
const unitDir = path.resolve(unitArg);
const specPath = path.join(unitDir, 'spec.md');
const protoPath = path.join(unitDir, 'prototype.html');

const errors = [];
const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });

for (const [file, fix] of [
  [specPath, '先按 references/view-spec-guide.md 写出 spec.md'],
  [protoPath, '从 assets/view-prototype/template.html 复制一份为 prototype.html 再绘制画面'],
]) {
  if (!existsSync(file)) {
    console.log(JSON.stringify({ ok: false, unit: path.basename(unitDir), errors: [{ code: 'FILE_MISSING', where: file, message: '文件不存在', fix }], written: false }, null, 2));
    process.exit(1);
  }
}

const RE = {
  event: /E-[A-Z]+-\d+/g,
  rule: /BR-\d+/g,
  page: /^PAGE-\d+(?:-\d+)*$/,
  scene: /^PAGE-\d+(?:-\d+)*@[a-z][a-z0-9-]*$/,
  anno: /^[A-Z][A-Za-z0-9]*(?:\.[a-z][A-Za-z0-9]*)?$/,
  vpVariant: /^(?:max-)?(?:sm|md|lg|xl|2xl):/,
};

const md = await readFile(specPath, 'utf8');
const html = await readFile(protoPath, 'utf8');
const mdTree = unified().use(remarkParse).use(remarkGfm).parse(md);

// 按编号取章节内容：'6' 对应「## 6. xxx」，'3.3' 对应「### 3.3 xxx」
function section(num) {
  const depth = num.includes('.') ? 3 : 2;
  const head = new RegExp(`^${num.replace('.', '\\.')}[.\\s]`);
  const kids = mdTree.children;
  const start = kids.findIndex((n) => n.type === 'heading' && n.depth === depth && head.test(mdText(n).trim()));
  if (start < 0) {
    fail('SECTION_MISSING', `spec.md §${num}`, `找不到 ${'#'.repeat(depth)} ${num} 章节`, '按 view-spec 模板补齐章节标题，标题编号必须保留');
    return [];
  }
  const end = kids.findIndex((n, i) => i > start && n.type === 'heading' && n.depth <= depth);
  return kids.slice(start + 1, end < 0 ? undefined : end);
}

const cellHtml = (cell) =>
  toHtml(toHast({ type: 'root', children: cell.children }, { allowDangerousHtml: true }), { allowDangerousHtml: true }).trim();

function tables(num, nodes = section(num)) {
  return nodes
    .filter((n) => n.type === 'table')
    .map((t) => {
      const [head, ...body] = t.children;
      const cols = head.children.map((c) => mdText(c).trim());
      return body.map((r) => ({
        key: mdText(r.children[0]).trim(),
        cols,
        cell: (name) => r.children[cols.indexOf(name)],
        text: (name) => (cols.includes(name) ? mdText(r.children[cols.indexOf(name)]).trim() : ''),
      }));
    });
}

function requireCols(rows, num, names) {
  const cols = rows[0]?.cols ?? [];
  for (const n of names) if (!cols.includes(n)) fail('COLUMN_MISSING', `spec.md §${num}`, `表格缺少「${n}」列`, `表头必须包含：${names.join('、')}`);
  return names.every((n) => cols.includes(n));
}

// 除指定列外的其余列，按表头顺序作为说明字段输出；值为「—」或空的列不输出
const extraFields = (row, skip) =>
  row.cols.filter((c) => !skip.includes(c) && !['', '—', '-'].includes(row.text(c))).map((c) => [c, cellHtml(row.cell(c))]);

// §1 页面清单；§2 页面数据需求
const sec1 = section('1');
section('2');
const pageRows = tables('1', sec1)[0] ?? [];
const pages = pageRows.filter((r) => RE.page.test(r.key)).map((r) => ({ id: r.key, name: r.text('名称') }));

// §3.1 状态枚举的全部取值；§3.2 状态流转；§3.3 状态画面
const enumValues = tables('3.1').flatMap((rows) => rows.map((r) => r.key.replace(/`/g, '')));
section('3.2');
const sceneRows = tables('3.3')[0] ?? [];
requireCols(sceneRows, '3.3', ['画面', '名称', '展示的状态']);
const scenes = sceneRows.map((r) => ({ id: r.key, page: r.key.split('@')[0], title: r.text('名称'), states: cellHtml(r.cell('展示的状态')) }));
// 「展示的状态」列中用行内代码写出的枚举值
const shownStates = new Set();
for (const r of sceneRows) if (r.cell('展示的状态')) visit(r.cell('展示的状态'), 'inlineCode', (n) => shownStates.add(n.value));

// §4 业务规则
const ruleRows = tables('4')[0] ?? [];
const rules = Object.fromEntries(ruleRows.filter((r) => /^BR-\d+$/.test(r.key)).map((r) => [r.key, cellHtml(r.cell('规则'))]));

// §5 组件树：根节点行与缩进子组件行的 PascalCase 标识符是组件名，其余行是说明
const tree = section('5').find((n) => n.type === 'code')?.value ?? '';
const components = new Set(tree.split('\n').map((l) => l.match(/^(?:[│├└─\s])*([A-Z][A-Za-z0-9]*)/)?.[1]).filter(Boolean));
if (!components.size) fail('COMPONENT_TREE_MISSING', 'spec.md §5', '§5 没有组件树代码块', '在 §5 写一个代码块，每行以组件名开头');

// §7.1 用户操作；§7.2 页面生命周期与系统事件
const opRows = tables('7.1')[0] ?? [];
section('7.2');
requireCols(opRows, '7.1', ['事件', '操作']);
const events = {};
for (const r of opRows) {
  const ids = r.key.match(RE.event) ?? [];
  if (!ids.length) fail('EVENT_ID_INVALID', `spec.md §7.1「${r.key}」`, '「事件」列没有合法的事件编号', '事件编号格式为 E-组件缩写-两位序号，例如 E-ESM-05');
  for (const id of ids) events[id] = { title: r.text('操作'), fields: extraFields(r, ['事件', '操作']) };
}

// §6 界面元素表
const annoRows = tables('6')[0] ?? [];
requireCols(annoRows, '6', ['标注', '元素', '操作', '规则']);
const annotations = annoRows.map((r, i) => ({
  id: r.key,
  n: i + 1,
  element: r.text('元素'),
  fields: extraFields(r, ['标注', '元素', '操作', '规则']),
  actions: r.text('操作').match(RE.event) ?? [],
  rules: r.text('规则').match(RE.rule) ?? [],
}));

// —— 视觉依据样式 ——
const REMOTE = /^https?:\/\//i;
const TW_IMPORT = /^tailwindcss(?:\/.*)?$/;
const importUri = (params) => params.match(/^(?:url\()?\s*['"]?([^'")\s]+)/)?.[1] ?? '';
// 选择器开头的 html、:root、:host、body 指向页面根元素，在画面中改为画面根元素 :scope
const GLOBAL_SEL = /^(?:(?:html|:root|:host)\s*>?\s*)?(?:html|:root|:host|body)(?![\w-])/;
// 这些 at 规则里的选择器不是元素选择器，或由 Tailwind 自行处理，不放进 @scope
const SCOPE_SKIP = new Set(['keyframes', '-webkit-keyframes', 'theme', 'utility', 'custom-variant', 'variant', 'font-face', 'property', 'page', 'scope']);

// 把样式规则放进 @scope (.vw-screen)：只在画面内生效，不改变选择器优先级，查看器和「规范文档」标签页不受影响
// 只定义 CSS 变量的规则保持全局：主题变量在 :root 上互相引用，移进画面会使引用失效
function scopeRules(root) {
  const targets = [];
  root.walkRules((rule) => {
    for (let p = rule.parent; p.type !== 'root'; p = p.parent) if (p.type === 'rule' || SCOPE_SKIP.has(p.name)) return;
    if (rule.nodes.every((n) => n.type === 'comment' || (n.type === 'decl' && n.prop.startsWith('--')))) return;
    targets.push(rule);
  });
  for (const rule of targets) {
    rule.selectors = rule.selectors.map((s) => s.replace(GLOBAL_SEL, ':scope'));
    rule.replaceWith(postcss.atRule({ name: 'scope', params: '(.vw-screen)', nodes: [rule.clone()] }));
  }
  return root.toString();
}

const projectRoot = (() => {
  for (let d = unitDir; ; d = path.dirname(d)) {
    if (existsSync(path.join(d, '.git'))) return d;
    if (path.dirname(d) === d) return null;
  }
})();
const GLOBAL_CSS_CANDIDATES = ['src/styles/globals.css', 'src/index.css', 'src/app/globals.css', 'app/globals.css', 'styles/globals.css'];
const visualRefs = await (async () => {
  if (styleArgs.length) return styleArgs;
  if (!projectRoot) return [];
  const manifestPath = path.join(projectRoot, 'design-styles', 'manifest.json');
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    if (manifest.active) return [`design-styles/${manifest.active}/build/tailwind-theme.css`];
  }
  const found = GLOBAL_CSS_CANDIDATES.find((rel) => existsSync(path.join(projectRoot, rel)));
  return found ? [found] : [];
})();
if (!visualRefs.length) {
  fail('VISUAL_SOURCE_MISSING', projectRoot ?? unitDir, '找不到可用的视觉依据样式表', '按 view-spec-guide §3.1 先用 design-style-generator 生成风格（产出 design-styles/manifest.json 与 build/tailwind-theme.css），或在项目中提供全局样式入口，或通过 --style <样式表路径或远程URL> 显式指定');
}
const remoteSheets = visualRefs.filter((r) => REMOTE.test(r));
const visualCss = [];
for (const ref of visualRefs.filter((r) => !REMOTE.test(r))) {
  const where = `视觉依据样式表「${ref}」`;
  if (!projectRoot) {
    fail('PROJECT_ROOT_NOT_FOUND', where, '实现单元目录向上找不到 git 仓库根目录，无法解析本地路径', '把实现单元目录放在项目的 git 仓库内，本地路径写相对仓库根目录的路径');
    break;
  }
  const file = path.join(projectRoot, ref);
  if (!existsSync(file)) {
    fail('VISUAL_FILE_MISSING', where, `文件不存在：${file}`, '本地路径必须相对项目根目录（git 仓库根目录）；确认风格目录已生成 build/，或改写为项目中实际存在的样式文件');
    continue;
  }
  // 内嵌本地 @import 的文件和 url() 引用的字体、图片；Tailwind 自身的导入留到下面删除
  const result = await postcss([postcssImport({ filter: (uri) => !TW_IMPORT.test(uri) }), postcssUrl({ url: 'inline' })])
    .process(await readFile(file, 'utf8'), { from: file })
    .catch((e) => void fail('VISUAL_CSS_ERROR', where, e.message, '修正该样式文件或它导入的文件，使其能被解析'));
  if (!result) continue;
  result.root.walkAtRules((at) => {
    const uri = importUri(at.params);
    if (at.name === 'import' && TW_IMPORT.test(uri)) at.remove(); // 画面已引入 Tailwind 主题、工具类和限定在画面内的 preflight
    else if (at.name === 'import' && REMOTE.test(uri)) {
      remoteSheets.push(uri);
      at.remove();
    } else if (at.name === 'source') at.remove(); // 只影响 Tailwind 扫描源码的范围，与画面无关
    else if (['plugin', 'config', 'tailwind'].includes(at.name)) fail('VISUAL_UNSUPPORTED', where, `原型中的 Tailwind v4 浏览器运行时不能执行 @${at.name} ${at.params}`, '按 view-spec-guide §3.2 另建原型专用适配样式表作为样式资产：导入兼容部分，把主题改写为 @theme，插件或组件库样式改写为普通 CSS');
  });
  result.root.walkDecls((d) => {
    for (const [, u] of d.value.matchAll(/url\(\s*['"]?([^'")]+)/g)) {
      if (!/^(?:data:|https?:|#)/i.test(u)) fail('VISUAL_ASSET_UNRESOLVED', `${where} ${d.prop}`, `无法内嵌 url(${u})`, '改为相对该样式文件的本地路径或 https 地址；站点根路径（以 / 开头）的资源无法定位');
    }
  });
  visualCss.push(`/* 视觉依据：${ref} */\n${scopeRules(result.root)}`);
}

// —— 核对 ——
const htmlTree = unified().use(rehypeParse).parse(html);
if (select('#wireframe-style', htmlTree)) fail('PROTOTYPE_OLD_FORMAT', 'prototype.html', '原型是旧版灰度线框（含 #wireframe-style）', '按 SKILL.md 步骤 2B 第 1 点询问用户是否转换为新格式；确认后从 assets/view-prototype/template.html 重新复制并按视觉依据重画画面');
const sceneEls = selectAll('[data-scene]', htmlTree);
const htmlScenes = new Set(sceneEls.map((n) => n.properties.dataScene));
const htmlAnnos = new Set(selectAll('[data-anno]', htmlTree).map((n) => n.properties.dataAnno));
const specAnnos = new Set(annotations.map((a) => a.id));
const pageIds = new Set(pages.map((p) => p.id));

for (const a of annotations) {
  const where = `spec.md §6「${a.id}」`;
  if (!RE.anno.test(a.id)) fail('ANNO_ID_INVALID', where, '标注编号格式不合法', '格式为「组件名」或「组件名.元素键」，元素键用小驼峰');
  if (!components.has(a.id.split('.')[0])) fail('ANNO_UNKNOWN_COMPONENT', where, `组件 ${a.id.split('.')[0]} 不在 §5 组件树中`, '修正标注编号的组件名，或在组件树中补上该组件');
  if (!htmlAnnos.has(a.id)) fail('ANNO_MISSING_IN_HTML', where, '原型中没有 data-anno 为该编号的元素', `在 prototype.html 对应元素上加 data-anno="${a.id}"`);
  for (const e of a.actions) if (!events[e]) fail('REF_UNKNOWN_EVENT', where, `引用的 ${e} 不在 §7.1 中`, `在 §7.1 补上 ${e}，或修正引用`);
  for (const b of a.rules) if (!rules[b]) fail('REF_UNKNOWN_RULE', where, `引用的 ${b} 不在 §4 中`, `在 §4 补上 ${b}，或修正引用`);
}
for (const id of htmlAnnos) if (!specAnnos.has(id)) fail('ANNO_MISSING_IN_SPEC', `prototype.html data-anno="${id}"`, '§6 界面元素表没有这个标注', '在 §6 补一行，或删除该 data-anno');

const referenced = new Set(annotations.flatMap((a) => a.actions));
for (const id of Object.keys(events)) if (!referenced.has(id)) fail('EVENT_UNREFERENCED', `spec.md §7.1「${id}」`, '没有任何界面元素触发这个操作', `在 §6 触发它的元素行「操作」列写上 ${id}；系统触发的事件写到 §7.2`);
for (const [id, e] of Object.entries(events)) for (const b of e.fields.map((f) => f[1]).join(' ').match(RE.rule) ?? []) if (!rules[b]) fail('REF_UNKNOWN_RULE', `spec.md §7.1「${id}」`, `引用的 ${b} 不在 §4 中`, `在 §4 补上 ${b}，或修正引用`);

for (const s of scenes) {
  const where = `spec.md §3.3「${s.id}」`;
  if (!RE.scene.test(s.id)) fail('SCENE_ID_INVALID', where, '画面编号格式不合法', '格式为「页面编号@状态键」，例如 PAGE-001@rendering');
  if (!pageIds.has(s.page)) fail('SCENE_UNKNOWN_PAGE', where, `页面 ${s.page} 不在 §1 页面清单中`, '修正画面编号，或在 §1 补上该页面');
  if (!htmlScenes.has(s.id)) fail('SCENE_MISSING_IN_HTML', where, '原型中没有该画面', `在 prototype.html 加 <section class="scene" data-scene="${s.id}">`);
}
for (const id of htmlScenes) if (!scenes.some((s) => s.id === id)) fail('SCENE_MISSING_IN_SPEC', `prototype.html data-scene="${id}"`, '§3.3 状态画面清单没有这个画面', '在 §3.3 补一行，或删除该画面');
for (const v of enumValues) if (!shownStates.has(v)) fail('STATE_NOT_SHOWN', `spec.md §3.1「${v}」`, '没有任何状态画面展示这个取值', '在 §3.3 某个画面的「展示的状态」中用行内代码写出该取值，并在原型中画出');
for (const el of sceneEls) {
  const sceneWhere = `prototype.html data-scene="${el.properties.dataScene}"`;
  const annos = selectAll('[data-anno]', el).map((n) => n.properties.dataAnno);
  if (!annos.length) fail('SCENE_WITHOUT_ANNO', sceneWhere, '画面中没有任何标注', '给画面里有规则的元素加 data-anno');
  visit(el, 'element', (n) => {
    if (n.properties?.style !== undefined) {
      fail('SCENE_INLINE_STYLE', `${sceneWhere} <${n.tagName}>`, '画面元素使用了禁用的行内 style 属性', '删除 style 属性，改用视觉依据样式表提供的类名');
    }
    for (const cls of n.properties?.className ?? []) {
      if (RE.vpVariant.test(String(cls))) {
        fail('SCENE_VIEWPORT_VARIANT', `${sceneWhere} <${n.tagName}>「${cls}」`, '画面使用了浏览器视口断点变体，查看器切换视口时不会生效', '改用容器查询变体 @7xl:（1280）、@8xl:（1440）、@9xl:（1920）');
      }
    }
  });
}

const report = {
  ok: errors.length === 0,
  unit: path.basename(unitDir),
  stats: { pages: pages.length, scenes: scenes.length, annotations: annotations.length, events: Object.keys(events).length, rules: Object.keys(rules).length },
  errors,
  written: false,
};
if (errors.length) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(1);
}

// —— 生成 ——
const known = new Set([...pageIds, ...scenes.map((s) => s.id), ...Object.keys(rules), ...Object.keys(events), ...specAnnos]);
// 给文档中以编号开头的表格行加锚点，供查看器从标注跳转到文档
const rowAnchors = () => (tree) => {
  const used = new Set();
  visit(tree, 'element', (node) => {
    if (node.tagName !== 'tr') return;
    const first = node.children.find((c) => c.type === 'element');
    if (!first || first.tagName !== 'td') return;
    const text = hastText(first).trim();
    const ids = [text, ...(text.match(RE.event) ?? [])].filter((id) => known.has(id) && !used.has(id));
    ids.forEach((id) => used.add(id));
    first.children.unshift(...ids.map((id) => ({ type: 'element', tagName: 'span', properties: { id: `ref-${id}` }, children: [] })));
    if (specAnnos.has(text)) node.properties.dataAnnoRow = text;
  });
};
const docHtml = String(
  await unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeSlug).use(rowAnchors).use(rehypeStringify, { allowDangerousHtml: true }).process(md),
);

const payload = { unit: report.unit, pages, scenes, annotations, events, rules, docHtml };
const fill = (id, text) => {
  const node = select(`#${id}`, htmlTree);
  if (!node) throw new Error(`prototype.html 缺少 id="${id}" 的元素；从模板复制该元素`);
  node.children = [{ type: 'text', value: text }];
};
fill('viewer-style', await readFile(path.join(viewerDir, 'viewer.css'), 'utf8'));
// 画面样式：基础样式 + 限定在画面内的 preflight + 视觉依据；远程样式表（字体）单独放进 #scene-fonts，@import 必须位于样式表开头
const require = createRequire(import.meta.url);
const preflight = scopeRules(postcss.parse(await readFile(require.resolve('tailwindcss/preflight.css'), 'utf8')));
fill('scene-fonts', [...new Set(remoteSheets)].map((u) => `@import url("${u}");`).join('\n'));
fill('scene-style', [await readFile(path.join(viewerDir, 'scene.css'), 'utf8'), `@layer base {\n${preflight}\n}`, ...visualCss].join('\n\n'));
fill('viewer-script', await readFile(path.join(viewerDir, 'viewer.js'), 'utf8'));
fill('spec-data', JSON.stringify(payload).replace(/</g, '\\u003c'));
await writeFile(protoPath, toHtml(htmlTree, { allowDangerousHtml: true }));

report.written = true;
console.log(JSON.stringify(report, null, 2));
