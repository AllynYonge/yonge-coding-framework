import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

// 用法：node build-view-spec.mjs <实现单元目录>
// 读取 <目录>/spec.md 与 <目录>/prototype.html，核对引用，通过后把标注数据、文档和查看器写回 prototype.html
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1，不写入文件
const here = path.dirname(fileURLToPath(import.meta.url));
const viewerDir = path.join(here, '..', 'assets', 'view-prototype');
const unitDir = path.resolve(process.argv[2] ?? '');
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

function tables(num) {
  return section(num)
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

// §1 页面清单
const pageRows = tables('1')[0] ?? [];
const pages = pageRows.filter((r) => RE.page.test(r.key)).map((r) => ({ id: r.key, name: r.text('名称') }));

// §3.1 状态枚举的全部取值；§3.3 状态画面
const enumValues = tables('3.1').flatMap((rows) => rows.map((r) => r.key.replace(/`/g, '')));
const sceneRows = tables('3.3')[0] ?? [];
requireCols(sceneRows, '3.3', ['画面', '名称', '展示的状态']);
const scenes = sceneRows.map((r) => ({ id: r.key, page: r.key.split('@')[0], title: r.text('名称'), states: cellHtml(r.cell('展示的状态')) }));
// 「展示的状态」列中用行内代码写出的枚举值
const shownStates = new Set();
for (const r of sceneRows) if (r.cell('展示的状态')) visit(r.cell('展示的状态'), 'inlineCode', (n) => shownStates.add(n.value));

// §4 业务规则
const ruleRows = tables('4')[0] ?? [];
const rules = Object.fromEntries(ruleRows.filter((r) => /^BR-\d+$/.test(r.key)).map((r) => [r.key, cellHtml(r.cell('规则'))]));

// §5 组件树：根节点行和「├──」「└──」后的标识符是组件名，其余行是说明
const tree = section('5').find((n) => n.type === 'code')?.value ?? '';
const components = new Set(tree.split('\n').map((l) => l.match(/^(?:[│\s]*[├└]──\s*)?([A-Z][A-Za-z0-9]+)/)?.[1]).filter(Boolean));
if (!components.size) fail('COMPONENT_TREE_MISSING', 'spec.md §5', '§5 没有组件树代码块', '在 §5 写一个代码块，每行以组件名开头');

// §7.1 用户操作
const opRows = tables('7.1')[0] ?? [];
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

// —— 核对 ——
const htmlTree = unified().use(rehypeParse).parse(html);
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
  const annos = selectAll('[data-anno]', el).map((n) => n.properties.dataAnno);
  if (!annos.length) fail('SCENE_WITHOUT_ANNO', `prototype.html data-scene="${el.properties.dataScene}"`, '画面中没有任何标注', '给画面里有规则的元素加 data-anno');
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
fill('wireframe-style', await readFile(path.join(viewerDir, 'wireframe.css'), 'utf8'));
fill('viewer-script', await readFile(path.join(viewerDir, 'viewer.js'), 'utf8'));
fill('spec-data', JSON.stringify(payload).replace(/</g, '\\u003c'));
await writeFile(protoPath, toHtml(htmlTree, { allowDangerousHtml: true }));

report.written = true;
console.log(JSON.stringify(report, null, 2));
