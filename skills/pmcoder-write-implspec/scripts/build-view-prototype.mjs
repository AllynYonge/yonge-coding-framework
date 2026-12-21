import { readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { HtmlValidate } from 'html-validate';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import postcssUrl from 'postcss-url';
import selectorParser from 'postcss-selector-parser';
import { __unstable__loadDesignSystem as loadDesignSystem } from 'tailwindcss';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeSlug from 'rehype-slug';
import rehypeStringify from 'rehype-stringify';
import rehypeParse from 'rehype-parse';
import { toHtml } from 'hast-util-to-html';
import { toString as hastText } from 'hast-util-to-string';
import { select, selectAll } from 'hast-util-select';
import { visit } from 'unist-util-visit';
import { RE, sec, checkViewSpec } from './check-view-format.mjs';

const read = (file) => readFileSync(file, 'utf8');
const hashFile = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
function within(root, file) {
  const target = path.resolve(root, file);
  let parent = target;
  while (!existsSync(parent)) parent = path.dirname(parent);
  const base = realpathSync(root);
  if (!target.startsWith(path.resolve(root) + path.sep) ||
      (realpathSync(parent) !== base && !realpathSync(parent).startsWith(base + path.sep))) {
    throw new Error('路径超出范围 ' + file);
  }
  return target;
}

// 用法：node build-view-prototype.mjs <实现单元目录> [--style <样式表路径或远程URL>...] [--previous <上轮构建报告>] [--component <变更组件>...]
//      node build-view-prototype.mjs --spec <spec.md> --proto <原型 html> [--style <样式表路径或远程URL>...]
// 先调用 checkViewSpec 核对 spec.md，再核对原型 HTML 结构与标注对齐，通过后把视觉依据样式、标注数据、文档和查看器写回原型文件
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1，不写入文件
const SLOTS = ['viewer-style', 'scene-fonts', 'scene-style', 'spec-data', 'viewer-script'];
const here = path.dirname(fileURLToPath(import.meta.url));
const viewerDir = path.join(here, 'viewer');

// —— 原型 HTML 结构与对齐核对 ——
function embedComponents(tree, project, sources) {
  const inputs = {};
  const roots = [tree, ...selectAll('template#scene-source', tree).map((n) => n.content)];
  for (const root of roots) {
    for (const slot of selectAll('[data-production]', root)) {
      const key = slot.properties.dataProduction;
      const item = sources[key];
      if (!Object.hasOwn(sources, key) || !item.files?.length) throw new Error('缺少生产组件来源 ' + key);
      const hashes = Object.fromEntries(item.files.map((f) => [f, hashFile(within(project, f))]));
      if (item.files.some((f) => item.hashes?.[f] !== hashes[f])) throw new Error('生产组件已变更，请重新渲染 ' + key);
      const html = within(project, item.html);
      if (hashFile(html) !== item.output) throw new Error('静态渲染结果已改变 ' + key);
      const fragment = unified().use(rehypeParse, { fragment: true }).parse(read(html));
      if (!fragment.children.length || selectAll('script, iframe, object, embed, style, link, [data-production]', fragment).length ||
          selectAll('*', fragment).some((n) => Object.keys(n.properties).some((p) => /^on/i.test(p)))) {
        throw new Error('组件需要静态 HTML ' + key);
      }
      slot.children = fragment.children;
      inputs[key] = { ...hashes, [item.html]: item.output };
    }
  }
  if (!Object.keys(inputs).length) throw new Error('原型缺少 data-production 挂载位置');
  return { inputs, html: toHtml(tree, { allowDangerousHtml: true }) };
}

export async function buildViewPrototype({
  unitDir: unitArg = '',
  specPath: specArg = '',
  protoPath: protoArg = '',
  styleArgs = [],
  componentsPath = '',
  previousPath,
  changedComponents = [],
  project = process.cwd(),
}) {
  const specPath = specArg ? path.resolve(specArg) : path.join(path.resolve(unitArg), 'spec.md');
  const unitDir = path.dirname(specPath);
  const protoPath = protoArg ? path.resolve(protoArg) : path.join(unitDir, 'prototype.html');

  const { report, parsed } = await checkViewSpec({ specPath });
  if (report.mode === 'check') report.mode = 'build';
  if (!parsed) return report;
  if (!existsSync(protoPath)) {
    report.ok = false;
    report.errors.push({ code: 'FILE_MISSING', where: protoPath, message: '文件不存在', fix: '从 scripts/viewer/prototype.html 复制一份为 prototype.html 再绘制画面；若只校验 spec.md 请运行 check-view-format.mjs' });
    return report;
  }

  const { md, own, delta, pages, pageIds, scenes, annotations, specAnnos, events, rules } = parsed;
  const fail = (code, where, message, fix) => report.errors.push({ code, where, message, fix });

  let html = await readFile(protoPath, 'utf8');
  if (componentsPath) {
    const tree = unified().use(rehypeParse).parse(html);
    const result = embedComponents(tree, project, JSON.parse(await readFile(componentsPath, 'utf8')));
    report.components = result.inputs;
    html = result.html;
  }
const htmlTree = unified().use(rehypeParse).parse(html);

// 手写区语法核对：rehype-parse 会自动补全标签，闭合错误在解析结果里看不出来，所以另用 html-validate 检查原文片段
// 只保留结构性规则：语义与无障碍规则会产生大量与本规范无关的噪声，重复的 landmark 在多个画面中本来就是常态
const STRUCTURAL_RULES = ['close-order', 'close-attr', 'no-dup-attr', 'no-dup-id', 'no-dup-class', 'element-permitted-content', 'element-permitted-occurrences', 'element-permitted-parent', 'void-content', 'no-implicit-close', 'no-missing-references'];
const scenesNode = select('#scenes', htmlTree);
if (scenesNode?.position && !select('template#scene-source', htmlTree)) {
  const fragment = html.slice(scenesNode.position.start.offset, scenesNode.position.end.offset);
  const vh = new HtmlValidate({ extends: [], rules: Object.fromEntries(STRUCTURAL_RULES.map((r) => [r, 'error'])) });
  const result = await vh.validateString(fragment);
  for (const m of result.results[0]?.messages ?? []) {
    const line = scenesNode.position.start.line + m.line - 1;
    fail('PROTO_HTML_INVALID', `prototype.html 第 ${line} 行`, `${m.ruleId}：${m.message}`, '修正手写区的标签闭合、属性重复或元素嵌套；标签必须按顺序闭合');
  }
}

// 公共布局与状态差异保存在惰性的 template 中，#scenes 始终承载可直接渲染、归档的完整画面
const sourceTemplates = selectAll('template#scene-source', htmlTree);
if (sourceTemplates.length > 1) fail('LAYOUT_SOURCE_DUPLICATE', 'prototype.html', '存在多个 #scene-source', '只保留一个公共布局编写区');
const sourceTemplate = sourceTemplates[0];
if (sourceTemplate && scenesNode) {
  const source = sourceTemplate.content;
  const vh = new HtmlValidate({ extends: [], rules: Object.fromEntries(STRUCTURAL_RULES.map((r) => [r, 'error'])) });
  // 检查原文，防止 HTML 解析器的自动闭合掩盖错误
  const rawResult = await vh.validateString(html.slice(sourceTemplate.position.start.offset, sourceTemplate.position.end.offset));
  for (const m of rawResult.results[0]?.messages ?? []) {
    fail('PROTO_HTML_INVALID', `prototype.html 第 ${sourceTemplate.position.start.line + m.line - 1} 行`, `${m.ruleId}：${m.message}`, '修正公共布局编写区的标签闭合与嵌套');
  }
  const definitions = selectAll('[data-layout]', source);
  const layouts = new Map();
  for (const node of source.children.filter((n) => n.type === 'element')) {
    if (!Object.hasOwn(node.properties, 'dataLayout') && !Object.hasOwn(node.properties, 'dataScene')) {
      fail('LAYOUT_SOURCE_INVALID', '#scene-source', '编写区直属元素必须是公共布局或状态画面', '将页面内容放入 data-layout 或 section[data-scene] 内');
    }
  }
  for (const layout of definitions) {
    const name = layout.properties.dataLayout;
    if (!name || layouts.has(name)) fail('LAYOUT_NAME_INVALID', '#scene-source', `公共布局名称为空或重复：${name}`, '为每个公共布局填写唯一的 data-layout');
    layouts.set(name, layout);
    if (!source.children.includes(layout) || !layout.properties.className?.includes('vw-screen') || layout.tagName !== 'div') fail('LAYOUT_ROOT_INVALID', `公共布局 ${name}`, '公共布局根元素必须是编写区直属的 div.vw-screen', '将公共布局根元素写成 <div class="vw-screen ..." data-layout="名称">');
  }
  const inputs = selectAll('[data-scene]', source);
  const ids = new Set();
  const expanded = [];
  for (const input of inputs) {
    const id = input.properties.dataScene;
    const name = input.properties.dataUseLayout;
    const where = `#scene-source ${id}`;
    if (!source.children.includes(input) || input.tagName !== 'section' || !input.properties.className?.includes('scene')) fail('LAYOUT_SCENE_INVALID', where, '状态画面必须是编写区直属的 section.scene', '使用 <section class="scene" data-scene="画面编号">');
    if (ids.has(id)) fail('LAYOUT_SCENE_DUPLICATE', where, '画面编号重复', '每个画面只定义一次');
    ids.add(id);
    if (!name) {
      expanded.push(structuredClone(input));
      continue;
    }
    const layout = layouts.get(name);
    if (!layout) {
      fail('LAYOUT_NOT_FOUND', where, `公共布局不存在：${name}`, '引用本编写区中已定义的 data-layout');
      continue;
    }
    const fills = new Map();
    if (input.children.some((n) => n.type === 'text' && n.value.trim())) fail('LAYOUT_FILL_INVALID', where, '画面内容必须放入 data-fill 区域', '将画面中的文字放进对应的 data-fill 元素');
    for (const fill of input.children.filter((n) => n.type === 'element')) {
      const key = fill.properties.dataFill;
      if (!key || fills.has(key)) fail('LAYOUT_FILL_INVALID', where, `变化区域名称为空或重复：${key}`, '各变化区域使用唯一的 data-fill，与布局中的 slot name 一致');
      fills.set(key, fill.children);
    }
    const screen = structuredClone(layout);
    delete screen.properties.dataLayout;
    const slots = selectAll('slot', screen);
    const names = new Set();
    for (const slot of slots) {
      const key = slot.properties.name;
      if (!key || names.has(key) || slot.children.some((n) => n.type === 'element' || (n.type === 'text' && n.value.trim()))) fail('LAYOUT_SLOT_INVALID', `公共布局 ${name}`, `slot 名称为空、重复或包含内容：${key}`, '每个变化区域声明唯一且空的 <slot name="区域名"></slot>');
      names.add(key);
      if (!fills.has(key)) fail('LAYOUT_FILL_MISSING', where, `缺少变化区域：${key}`, '为每个 slot 填写 data-fill；空区域也必须显式填写');
    }
    for (const key of fills.keys()) if (!names.has(key)) fail('LAYOUT_FILL_UNKNOWN', where, `布局没有对应区域：${key}`, '使 data-fill 与 slot name 逐字一致');
    visit(screen, 'element', (node) => {
      node.children = node.children.flatMap((child) => child.tagName === 'slot' ? structuredClone(fills.get(child.properties.name) ?? []) : [child]);
    });
    const scene = structuredClone(input);
    delete scene.properties.dataUseLayout;
    scene.children = [{ type: 'text', value: '\n' }, screen, { type: 'text', value: '\n' }];
    expanded.push(scene);
  }
  if (!inputs.length) fail('LAYOUT_SCENES_MISSING', '#scene-source', '公共布局编写区没有状态画面', '为状态画面表中的每个画面添加 section[data-scene]');
  if (report.errors.length) {
    report.ok = false;
    return report;
  }
  scenesNode.children = expanded.flatMap((scene) => [{ type: 'text', value: '\n' }, scene]).concat({ type: 'text', value: '\n' });
  const expandedResult = await vh.validateString(toHtml(scenesNode));
  for (const m of expandedResult.results[0]?.messages ?? []) fail('PROTO_HTML_INVALID', 'prototype.html #scenes（公共布局展开结果）', `${m.ruleId}：${m.message}`, '修正公共布局与变化区域拼合后的嵌套或重复 ID');
}
if (select('#wireframe-style', htmlTree)) {
  fail('PROTOTYPE_OLD_FORMAT', 'prototype.html', '原型是旧版灰度线框（含 #wireframe-style）', '从 scripts/viewer/prototype.html 重新复制并按视觉依据重画画面');
}
if (!select('#scenes', htmlTree)) {
  fail('PROTOTYPE_SLOT_MISSING', 'prototype.html', '缺少 id="scenes" 的手写区', '从 scripts/viewer/prototype.html 复制完整骨架，把画面写在 <main id="scenes"> 内');
}
for (const slot of SLOTS) {
  if (!select(`#${slot}`, htmlTree)) {
    fail('PROTOTYPE_SLOT_MISSING', 'prototype.html', `缺少 id="${slot}" 的挂载元素`, '从 scripts/viewer/prototype.html 复制完整骨架，保留 #viewer-style、#scene-fonts、#scene-style、#spec-data、#viewer-script 五个空元素');
  }
}
const sceneEls = selectAll('[data-scene]', htmlTree);
const htmlScenes = new Set(sceneEls.map((n) => n.properties.dataScene));
const htmlAnnos = new Set(selectAll('[data-anno]', htmlTree).map((n) => n.properties.dataAnno));

for (const a of annotations) {
  const annoRequired = !delta || delta.annos.added.includes(a.id) || delta.annos.modified.includes(a.id);
  if (annoRequired && !htmlAnnos.has(a.id)) fail('ANNO_MISSING_IN_HTML', `${sec('5')}「${a.id}」`, '原型中没有 data-anno 为该编号的元素', `在 prototype.html 对应元素上加 data-anno="${a.id}"`);
}
for (const id of htmlAnnos) if (!specAnnos.has(id)) fail('ANNO_MISSING_IN_SPEC', `prototype.html data-anno="${id}"`, '「界面元素」章的表格没有这个标注', '在「界面元素」章补一行，或删除该 data-anno');

for (const s of scenes) {
  const where = `${sec('3.2')}「${s.id}」`;
  if (!delta && !htmlScenes.has(s.id)) fail('SCENE_MISSING_IN_HTML', where, '原型中没有该画面', `在 prototype.html 加 <section class="scene" data-scene="${s.id}">`);
  if (delta?.required.has(s.id) && !htmlScenes.has(s.id)) fail('SCENE_MISSING_IN_HTML', where, `增量原型缺少该画面：${delta.required.get(s.id)}`, `从主规范原型复制该画面到 prototype.html 并按本次改动重画；新画面加 <section class="scene" data-scene="${s.id}">`);
}
for (const id of htmlScenes) if (!scenes.some((s) => s.id === id)) fail('SCENE_MISSING_IN_SPEC', `prototype.html data-scene="${id}"`, '「状态画面」表没有这个画面', '在「状态画面」表补一行，或删除该画面');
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
  fail('VISUAL_SOURCE_MISSING', projectRoot ?? unitDir, '找不到可用的视觉依据样式表', '先用 design-style-generator 生成风格（产出 design-styles/manifest.json 与 build/tailwind-theme.css），或在项目中提供含 Tailwind v4 主题或 CSS 变量的全局样式入口，或通过 --style <样式表路径或远程URL> 显式指定');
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
    else if (['plugin', 'config', 'tailwind'].includes(at.name)) fail('VISUAL_UNSUPPORTED', where, `原型中的 Tailwind v4 浏览器运行时不能执行 @${at.name} ${at.params}`, '另建原型专用适配样式表并通过 --style <适配样式表路径> 传入：导入兼容部分，把主题改写为 @theme，插件或组件库样式改写为普通 CSS');
  });
  result.root.walkDecls((d) => {
    for (const [, u] of d.value.matchAll(/url\(\s*['"]?([^'")]+)/g)) {
      if (!/^(?:data:|https?:|#)/i.test(u)) fail('VISUAL_ASSET_UNRESOLVED', `${where} ${d.prop}`, `无法内嵌 url(${u})`, '改为相对该样式文件的本地路径或 https 地址；站点根路径（以 / 开头）的资源无法定位');
    }
  });
  // design-style-generator 的样式表旁边有 index.json，记下风格版本，供判断原型是否过期
  const indexFile = path.join(path.dirname(file), 'index.json');
  const version = existsSync(indexFile) ? JSON.parse(await readFile(indexFile, 'utf8')).version : null;
  visualCss.push(`/* 视觉依据：${ref}${version ? ` · version ${version}` : ''} */\n${scopeRules(result.root)}`);
}

// —— 画面类名与图标核对 ——
// 用与画面相同的样式（scene.css + 画面内 preflight + 视觉依据）加载 Tailwind 设计系统，判定每个类名是否有样式定义、是否用任意值硬编码视觉属性
const require = createRequire(import.meta.url);
const twDir = path.dirname(require.resolve('tailwindcss/package.json'));
const preflight = scopeRules(postcss.parse(await readFile(require.resolve('tailwindcss/preflight.css'), 'utf8')));
const sceneStyle = [await readFile(path.join(viewerDir, 'scene.css'), 'utf8'), `@layer base {\n${preflight}\n}`, ...visualCss].join('\n\n');
// 颜色、字号、圆角、阴影只允许用主题类；任意值落到这些属性上即为硬编码
const VISUAL_PROP = /^(?:color|fill|stroke|font-size|box-shadow|text-shadow)$|-color$|radius$|^--tw-(?:shadow|inset-shadow|drop-shadow|text-shadow|gradient-(?:from|via|to))$/;
// 只作标记、本身不产生样式的类
const MARKER = /^(?:group|peer)(?:\/[\w-]+)?$/;
if (!report.errors.some((e) => e.code.startsWith('VISUAL_'))) {
  const ds = await loadDesignSystem(sceneStyle, {
    base: here,
    loadStylesheet: async (id) => {
      const file = path.join(twDir, id === 'tailwindcss' ? 'index.css' : `${id.slice('tailwindcss/'.length)}.css`);
      return { path: file, base: path.dirname(file), content: await readFile(file, 'utf8') };
    },
  });
  const defined = new Set();
  const collect = selectorParser((sel) => sel.walkClasses((c) => void defined.add(c.value)));
  postcss.parse(sceneStyle).walkRules((rule) => void collect.processSync(rule.selector));
  const verdicts = new Map();
  const judge = (cls) => {
    if (verdicts.has(cls)) return verdicts.get(cls);
    let verdict = null;
    const css = ds.candidatesToCss([cls])[0];
    if (!css && !defined.has(cls) && !MARKER.test(cls)) verdict = 'unknown';
    else if (css) {
      const arbitrary = [...ds.parseCandidate(cls)].some((c) => {
        const v = c.kind === 'arbitrary' ? c.value : c.kind === 'functional' && c.value?.kind === 'arbitrary' ? c.value.value : null;
        return v !== null && !v.startsWith('var(');
      });
      let hit = false;
      if (arbitrary) postcss.parse(css).walkDecls((d) => void (hit ||= VISUAL_PROP.test(d.prop)));
      if (hit) verdict = 'arbitrary';
    }
    verdicts.set(cls, verdict);
    return verdict;
  };
  for (const el of sceneEls) {
    const sceneWhere = `prototype.html data-scene="${el.properties.dataScene}"`;
    const reported = new Set();
    visit(el, 'element', (n) => {
      if (n === el) return;
      for (const cls of (n.properties?.className ?? []).map(String)) {
        const verdict = judge(cls);
        if (!verdict || reported.has(cls)) continue;
        reported.add(cls);
        if (verdict === 'unknown') fail('SCENE_UNKNOWN_CLASS', `${sceneWhere} <${n.tagName}>「${cls}」`, '类名在视觉依据样式表与 Tailwind 中都没有定义，画面上不产生任何样式', '改用风格规范列出的组件类或主题类；确需新样式时回到视觉依据补充变量（见 view-spec-guide.md「视觉依据规范」节）');
        else fail('SCENE_ARBITRARY_VALUE', `${sceneWhere} <${n.tagName}>「${cls}」`, '用任意值硬编码了颜色、字号、圆角或阴影', '改用视觉依据样式表中的主题类；所需数值不存在时回到视觉依据补充变量。固定布局尺寸（如 w-[240px]）不受此限');
      }
    });
  }
}
const iconSets = new Map();
for (const n of selectAll('#scenes iconify-icon', htmlTree)) {
  const set = String(n.properties.icon ?? '').split(':')[0];
  iconSets.set(set, (iconSets.get(set) ?? 0) + 1);
}
if (iconSets.size > 1) {
  fail('SCENE_MIXED_ICONSET', 'prototype.html iconify-icon', `同一原型混用了 ${iconSets.size} 个图标集：${[...iconSets].map(([s, c]) => `${s}（${c} 处）`).join('、')}`, '按风格规范指定的图标集统一改写 icon 属性，只保留一个图标集');
}

// 手写区与各画面在 prototype.html 中的行号区间，供按画面分段读取，不必整份读入生成区
const sceneLines = (text) => {
  const main = select('#scenes', unified().use(rehypeParse).parse(text));
  if (!main) return undefined;
  const range = (n) => [n.position.start.line, n.position.end.line];
  const shared = select('template#scene-source', unified().use(rehypeParse).parse(text));
  const source = shared ? {
    layouts: Object.fromEntries(selectAll('[data-layout]', shared.content).map((n) => [n.properties.dataLayout, range(n)])),
    items: Object.fromEntries(selectAll('[data-scene]', shared.content).map((n) => [n.properties.dataScene, range(n)])),
  } : undefined;
  return { scenes: range(main), items: Object.fromEntries(selectAll('[data-scene]', main).map((n) => [n.properties.dataScene, range(n)])), ...(source ? { source } : {}) };
};
report.lines = sceneLines(html);

// 共享样式和字体变化会影响所有画面，远程资源无法仅凭地址证明内容一致。
report.visualHash = createHash('sha256').update(sceneStyle).update(JSON.stringify(remoteSheets)).digest('hex');
report.externalAssets = remoteSheets.length > 0 || /url\(\s*['"]?(?!data:)[^'"\s]/i.test(sceneStyle) ||
  selectAll('#scenes [src], #scenes [srcset], #scenes iconify-icon', htmlTree).some((el) =>
    el.tagName === 'iconify-icon' || el.properties.srcSet || !String(el.properties.src).startsWith('data:'));
const annoIndex = {};
for (const el of selectAll('#scenes [data-scene]', htmlTree)) {
  for (const n of selectAll('[data-anno]', el)) {
    const anno = String(n.properties.dataAnno);
    for (const key of new Set([anno, anno.split('.')[0]])) annoIndex[key] ??= new Set(), annoIndex[key].add(el.properties.dataScene);
  }
}
report.annoIndex = Object.fromEntries(Object.entries(annoIndex).map(([k, v]) => [k, [...v].sort()]));
report.hashes = Object.fromEntries(selectAll('#scenes [data-scene]', htmlTree).map((el) => [el.properties.dataScene, createHash('sha1').update(toHtml(el)).digest('hex').slice(0, 12)]));

// 只报告可比性和画面差异，复审范围由技能结合交互与共享组件判断。
const previous = previousPath ? JSON.parse(read(previousPath)) : null;
const ids = Object.keys(report.hashes);
const related = new Set();
for (const key of changedComponents) {
  for (const index of [previous?.annoIndex, report.annoIndex]) {
    if (index && Object.hasOwn(index, key)) for (const id of index[key]) related.add(id);
  }
}
report.diff = {
  comparable: Boolean(previous?.ok && previous.hashes && previous.annoIndex && report.unit &&
    previous.unit === report.unit && previous.visualHash === report.visualHash &&
    previous.externalAssets === false && !report.externalAssets &&
    changedComponents.every((key) => Object.hasOwn(previous.annoIndex, key) || Object.hasOwn(report.annoIndex, key))),
  changed: ids.filter((id) => previous?.hashes?.[id] !== report.hashes[id]),
  removed: Object.keys(previous?.hashes ?? {}).filter((id) => !Object.hasOwn(report.hashes, id)),
  related: ids.filter((id) => related.has(id)),
};

const viewerScript = await readFile(path.join(viewerDir, 'viewer.js'), 'utf8');
try {
  new Function(viewerScript);
} catch (e) {
  fail('VIEWER_SCRIPT_SYNTAX_ERROR', 'scripts/viewer/viewer.js', `查看器脚本语法错误：${e.message}`, '修复 scripts/viewer/viewer.js 中的 JavaScript 语法错误');
}

report.ok = report.errors.length === 0;
if (!report.ok) return report;

// —— 生成 ——
// 增量原型只标注本次新增和修改的元素；未改动元素保留 data-anno 供归档合并后的主规范原型使用，但不显示编号
const shownAnnos = delta ? annotations.filter((a) => delta.annos.added.includes(a.id) || delta.annos.modified.includes(a.id)) : annotations;
const shownIds = new Set(shownAnnos.map((a) => a.id));
const known = new Set([...pageIds, ...scenes.map((s) => s.id), ...Object.keys(rules), ...Object.keys(events), ...specAnnos]);
// 表格外包一层可横向滚动的容器，列内容过宽时不再撑破文档卡片
const wrapTables = () => (tree) => {
  visit(tree, 'element', (node, index, parent) => {
    if (node.tagName !== 'table' || !parent || parent.properties?.className?.includes('vw-table-wrap')) return;
    parent.children[index] = { type: 'element', tagName: 'div', properties: { className: ['vw-table-wrap'] }, children: [node] };
  });
};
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
    if (shownIds.has(text)) node.properties.dataAnnoRow = text;
  });
};
const docHtml = String(
  await unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeSlug).use(rowAnchors).use(wrapTables).use(rehypeStringify, { allowDangerousHtml: true }).process(md),
);

// 本变更的 proposal.md 渲染为「业务方案」标签页：给第四章各 CAP 小节下的 BR 列表项加锚点 rule-CAP-x-BR-yy，供本变更的规则链接跳转；其他变更的规则只在悬停说明中显示
const ruleAnchors = () => (tree) => {
  let cap = '';
  visit(tree, 'element', (node) => {
    if (/^h[1-6]$/.test(node.tagName)) {
      const m = hastText(node).trim().match(/^(CAP-\d+)/);
      if (node.tagName === 'h3') cap = m ? m[1] : '';
      else if (/^h[12]$/.test(node.tagName)) cap = '';
      return;
    }
    if (node.tagName !== 'li' || !cap) return;
    const br = hastText(node).trim().match(/^(BR-\d+)[：:]/);
    if (br && rules[`${own.name}:${cap}/${br[1]}`]) node.properties.id = `rule-${cap}-${br[1]}`;
  });
};
const proposalHtml = own?.proposalFile
  ? String(
      await unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeSlug).use(ruleAnchors).use(wrapTables).use(rehypeStringify, { allowDangerousHtml: true }).process(await readFile(own.proposalFile, 'utf8')),
    )
  : null;

// 增量原型的画面导航只列出原型中实际画出的画面
const payload = { unit: report.unit, delta: !!delta, pages, scenes: delta ? scenes.filter((s) => htmlScenes.has(s.id)) : scenes, annotations: shownAnnos, events, rules, ownChange: own?.name ?? null, docHtml, proposalHtml };
const fill = (id, text) => {
  const node = select(`#${id}`, htmlTree);
  if (!node) throw new Error(`prototype.html 缺少 id="${id}" 的元素；从模板复制该元素`);
  node.children = [{ type: 'text', value: text }];
};
fill('viewer-style', await readFile(path.join(viewerDir, 'viewer.css'), 'utf8'));
// 画面样式：基础样式 + 限定在画面内的 preflight + 视觉依据；远程样式表（字体）单独放进 #scene-fonts，@import 必须位于样式表开头
fill('scene-fonts', [...new Set(remoteSheets)].map((u) => `@import url("${u}");`).join('\n'));
fill('scene-style', sceneStyle);
fill('viewer-script', viewerScript);
fill('spec-data', JSON.stringify(payload).replace(/</g, '\\u003c'));
const output = toHtml(htmlTree, { allowDangerousHtml: true });
await writeFile(protoPath, output);

  report.lines = sceneLines(output);
  report.written = true;
  return report;
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const styleArgs = [];
  const changedComponents = [];
  let previousPath;
  let unitArg = '';
  let specArg = '';
  let protoArg = '';
  let componentsPath = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--style' && argv[i + 1]) styleArgs.push(argv[++i]);
    else if (argv[i] === '--spec' && argv[i + 1]) specArg = argv[++i];
    else if (argv[i] === '--proto' && argv[i + 1]) protoArg = argv[++i];
    else if (argv[i] === '--components' && argv[i + 1]) componentsPath = argv[++i];
    else if (argv[i] === '--previous' && argv[i + 1]) previousPath = argv[++i];
    else if (argv[i] === '--component' && argv[i + 1]) changedComponents.push(argv[++i]);
    else if (!argv[i].startsWith('--') && !unitArg) unitArg = argv[i];
  }
  if (!unitArg && !specArg) {
    console.log(JSON.stringify({ ok: false, mode: 'build', unit: '', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: '用法：node build-view-prototype.mjs <实现单元目录> [--style <样式表路径或远程URL>]；或 --spec <spec.md> --proto <原型 html>' }], written: false }, null, 2));
    process.exit(1);
  }
  const report = await buildViewPrototype({ unitDir: unitArg, specPath: specArg, protoPath: protoArg, styleArgs, componentsPath, previousPath, changedComponents });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
