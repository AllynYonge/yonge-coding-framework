import { readFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeStringify from 'rehype-stringify';
import { toString as mdText } from 'mdast-util-to-string';
import { toHast } from 'mdast-util-to-hast';
import { toHtml } from 'hast-util-to-html';
import { visit, SKIP } from 'unist-util-visit';
import { isDelta, mergeSpec, findBaseSpec, requiredScenes, baseProtoPath } from './merge-unit-spec.mjs';

// 用法：node check-view-format.mjs <实现单元目录>
//      node check-view-format.mjs --spec <spec.md>
// 读取页面单元 <目录>/spec.md，核对章节结构、表格列、组件树、状态枚举、标注与事件双向引用及 proposal.md 规则引用
// spec.md 是增量规范时，先与主规范 openspec/specs/features/*/units/<目录名>/spec.md 合并，核对基于合并结果并输出 requiredScenes
// 只读校验，不读取也不写入 prototype.html；输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1

export const RE = {
  event: /E-[A-Z]+-\d+/g,
  rule: /(?:CAP-\d+\/)?BR-\d+/g,
  page: /^PAGE-\d+(?:-\d+)*$/,
  scene: /^PAGE-\d+(?:-\d+)*@[a-z][a-z0-9-]*$/,
  anno: /^[A-Z][A-Za-z0-9]*(?:\.[a-z][A-Za-z0-9]*)?$/,
  vpVariant: /^(?:max-)?(?:sm|md|lg|xl|2xl):/,
};

const SEC = { '1': '阅读指引', '2': '页面数据需求', '3': '状态模型', '3.1': '状态取值', '3.2': '状态画面', '4': '组件结构与分工', '5': '界面元素', '6': '操作与时序', '6.1': '用户操作', '6.2': '页面生命周期与系统事件' };
export const sec = (num) => `spec.md ${num.includes('.') ? `第 ${num} 节` : `第 ${num} 章`}「${SEC[num]}」`;

const cellHtml = (cell) =>
  !cell ? '' : toHtml(toHast({ type: 'root', children: cell.children }, { allowDangerousHtml: true }), { allowDangerousHtml: true }).trim();

function bareRules(cell) {
  const ids = [];
  if (cell)
    visit(cell, (n) => {
      if (n.type === 'link') return SKIP;
      if (n.type === 'text' || n.type === 'inlineCode') ids.push(...(n.value.match(RE.rule) ?? []));
    });
  return ids;
}

const extraFields = (row, skip) =>
  row.cols.filter((c) => !skip.includes(c) && !['', '—', '-'].includes(row.text(c))).map((c) => [c, cellHtml(row.cell(c))]);

export async function checkViewSpec({ specPath }) {
  const unitDir = path.dirname(specPath);
  const unit = path.basename(unitDir);
  const mode = 'check';
  const errors = [];
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });

  if (!existsSync(specPath)) {
    return {
      report: { ok: false, mode, unit, errors: [{ code: 'FILE_MISSING', where: specPath, message: '文件不存在', fix: '先按 references/unit-spec/view-spec-format.md 写出 spec.md' }], written: false },
      parsed: null,
    };
  }

  let md = await readFile(specPath, 'utf8');
  let basePath = '';
  let delta = null;
  if (isDelta(md)) {
    const hits = await findBaseSpec(unitDir, unit);
    const merged = hits.length === 1 ? mergeSpec(await readFile(hits[0], 'utf8'), md) : null;
    if (!merged?.ok) {
      const errs = merged?.errors ?? [{ code: hits.length > 1 ? 'BASE_AMBIGUOUS' : 'BASE_NOT_FOUND', where: hits.join('、') || `openspec/specs/features/*/units/${unit}/spec.md`, message: hits.length > 1 ? '多个功能模块下有同名实现单元' : '找不到增量规范的基准', fix: '尚未上线的实现单元写完整规范，标题不加（增量）；已上线的单元确认主规范中存在 units/{unit-id}/spec.md' }];
      return {
        report: { ok: false, mode: 'delta-merge', unit, base: hits[0] ?? '', errors: errs, written: false },
        parsed: null,
      };
    }
    basePath = hits[0];
    const baseProto = baseProtoPath(basePath);
    const baseHtml = existsSync(baseProto) ? await readFile(baseProto, 'utf8') : null;
    delta = requiredScenes(await readFile(basePath, 'utf8'), merged.md, baseHtml);
    md = merged.md;
  }

  if (/^###\s+3\.3\s/m.test(md) || /^##\s+7\.\s/m.test(md)) {
    return {
      report: { ok: false, mode, unit, errors: [{ code: 'SPEC_OLD_FORMAT', where: specPath, message: 'spec.md 仍是旧版 7 章结构（含 3.3「状态画面」、第 4 章「业务规则」、第 7 章「操作与时序」）', fix: '按 references/unit-spec/normalize.md 转换为统一格式：删除 2.2「只在页面运行时存在的数据」、3.2「状态流转」、第 4 章「业务规则」，其余章节前移（组件结构与分工 5→4、界面元素 6→5、操作与时序 7→6），规则引用改为 proposal.md 的 CAP-x/BR-xx' }], written: false },
      parsed: null,
    };
  }

  const mdTree = unified().use(remarkParse).use(remarkGfm).parse(md);

  function section(num) {
    const depth = num.includes('.') ? 3 : 2;
    const head = new RegExp(`^${num.replace('.', '\\.')}[.\\s]`);
    const kids = mdTree.children;
    const start = kids.findIndex((n) => n.type === 'heading' && n.depth === depth && head.test(mdText(n).trim()));
    if (start < 0) {
      fail('SECTION_MISSING', sec(num), `找不到以「${'#'.repeat(depth)} ${num}」开头的「${SEC[num]}」标题`, '按 view-spec 模板补齐章节标题，标题编号必须保留');
      return [];
    }
    const end = kids.findIndex((n, i) => i > start && n.type === 'heading' && n.depth <= depth);
    return kids.slice(start + 1, end < 0 ? undefined : end);
  }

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
    for (const n of names) if (!cols.includes(n)) fail('COLUMN_MISSING', sec(num), `表格缺少「${n}」列`, `表头必须包含：${names.join('、')}`);
    return names.every((n) => cols.includes(n));
  }

  const sec1 = section('1');
  section('2');
  const pageRows = tables('1', sec1)[0] ?? [];
  const pages = pageRows.filter((r) => RE.page.test(r.key)).map((r) => ({ id: r.key, name: r.text('名称') }));

  const enumValues = tables('3.1').flatMap((rows) => rows.map((r) => r.key.replace(/`/g, '')));
  const sceneRows = tables('3.2')[0] ?? [];
  requireCols(sceneRows, '3.2', ['画面', '名称', '展示的状态']);
  const scenes = sceneRows.map((r) => ({ id: r.key, page: r.key.split('@')[0], title: r.text('名称'), states: cellHtml(r.cell('展示的状态')) }));
  const shownStates = new Set();
  for (const r of sceneRows) if (r.cell('展示的状态')) visit(r.cell('展示的状态'), 'inlineCode', (n) => shownStates.add(n.value));

  const rules = {};
  const proposalPath = path.resolve(unitDir, '..', '..', 'proposal.md');
  let hasProposalRules = false;
  if (existsSync(proposalPath)) {
    try {
      const propMd = await readFile(proposalPath, 'utf8');
      let curCap = '';
      for (const line of propMd.split(/\r?\n/)) {
        const capMatch = line.match(/^###\s+(CAP-\d+)/);
        if (capMatch) {
          curCap = capMatch[1];
          continue;
        }
        if (curCap) {
          const brMatch = line.match(/^\s*-\s*(BR-\d+)[：:]\s*(.+)$/);
          if (brMatch) {
            const inlineHtml = String(
              await unified().use(remarkParse).use(remarkGfm).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeStringify, { allowDangerousHtml: true }).process(brMatch[2].trim()),
            ).trim();
            rules[`${curCap}/${brMatch[1]}`] = inlineHtml;
          }
        }
      }
      hasProposalRules = Object.keys(rules).length > 0;
    } catch (e) {
      // proposal.md 不存在或解析失败时仅跳过规则引用核对
    }
  }

  const tree = section('4').find((n) => n.type === 'code')?.value ?? '';
  const components = new Set(tree.split('\n').map((l) => l.match(/^(?:[│├└─\s])*([A-Z][A-Za-z0-9]*)/)?.[1]).filter(Boolean));
  if (!components.size) fail('COMPONENT_TREE_MISSING', sec('4'), '没有组件树代码块', '在「组件结构与分工」章写一个代码块，每行以组件名开头');

  const opRows = tables('6.1')[0] ?? [];
  section('6.2');
  requireCols(opRows, '6.1', ['事件', '操作']);
  const events = {};
  for (const r of opRows) {
    const ids = r.key.match(RE.event) ?? [];
    if (!ids.length) fail('EVENT_ID_INVALID', `${sec('6.1')}「${r.key}」`, '「事件」列没有合法的事件编号', '事件编号格式为 E-组件缩写-两位序号，例如 E-ESM-05');
    const bare = r.cols.filter((c) => !['事件', '操作'].includes(c)).flatMap((c) => bareRules(r.cell(c)));
    for (const id of ids) events[id] = { title: r.text('操作'), fields: extraFields(r, ['事件', '操作']), bare };
  }

  const annoRows = tables('5')[0] ?? [];
  const ruleColName = annoRows[0]?.cols.includes('关联规则') ? '关联规则' : '规则';
  requireCols(annoRows, '5', ['标注', '元素', '操作', ruleColName]);
  const annotations = annoRows.map((r, i) => ({
    id: r.key,
    n: i + 1,
    element: r.text('元素'),
    fields: extraFields(r, ['标注', '元素', '操作', ruleColName]),
    actions: r.text('操作').match(RE.event) ?? [],
    rules: r.text(ruleColName).match(RE.rule) ?? [],
    bare: bareRules(r.cell(ruleColName)),
  }));

  const specAnnos = new Set(annotations.map((a) => a.id));
  const pageIds = new Set(pages.map((p) => p.id));

  for (const a of annotations) {
    const where = `${sec('5')}「${a.id}」`;
    if (!RE.anno.test(a.id)) fail('ANNO_ID_INVALID', where, '标注编号格式不合法', '格式为「组件名」或「组件名.元素键」，元素键用小驼峰');
    if (!components.has(a.id.split('.')[0])) fail('ANNO_UNKNOWN_COMPONENT', where, `组件 ${a.id.split('.')[0]} 不在「组件结构与分工」章的组件树中`, '修正标注编号的组件名，或在该组件树中补上该组件');
    for (const e of a.actions) if (!events[e]) fail('REF_UNKNOWN_EVENT', where, `引用的 ${e} 不在「用户操作」表中`, `在「用户操作」表补上 ${e}，或修正引用`);
    if (hasProposalRules) for (const b of a.bare) if (!rules[b]) fail('REF_UNKNOWN_RULE', where, `引用的 ${b} 不在上游 proposal.md 中`, `核对 proposal.md 第四章对应的 CAP-x/BR-xx 编号，或修正引用`);
  }

  const referenced = new Set(annotations.flatMap((a) => a.actions));
  for (const id of Object.keys(events)) if (!referenced.has(id)) fail('EVENT_UNREFERENCED', `${sec('6.1')}「${id}」`, '没有任何界面元素触发这个操作', `在「界面元素」章触发它的元素行「操作」列写上 ${id}；系统触发的事件写到「页面生命周期与系统事件」节`);
  if (hasProposalRules) for (const [id, e] of Object.entries(events)) for (const b of e.bare) if (!rules[b]) fail('REF_UNKNOWN_RULE', `${sec('6.1')}「${id}」`, `引用的 ${b} 不在上游 proposal.md 中`, `核对 proposal.md 第四章对应的 CAP-x/BR-xx 编号，或修正引用`);

  for (const s of scenes) {
    const where = `${sec('3.2')}「${s.id}」`;
    if (!RE.scene.test(s.id)) fail('SCENE_ID_INVALID', where, '画面编号格式不合法', '格式为「页面编号@状态键」，例如 PAGE-001@rendering');
    if (!pageIds.has(s.page)) fail('SCENE_UNKNOWN_PAGE', where, `页面 ${s.page} 不在「阅读指引」章的页面清单中`, '修正画面编号，或在「阅读指引」章补上该页面');
  }
  for (const v of enumValues) if (!shownStates.has(v)) fail('STATE_NOT_SHOWN', `${sec('3.1')}「${v}」`, '没有任何状态画面展示这个取值', '在「状态画面」表某个画面的「展示的状态」中用行内代码写出该取值，并在原型中画出');

  const report = {
    ok: errors.length === 0,
    mode,
    unit,
    ...(basePath ? { base: basePath } : {}),
    ...(delta ? { requiredScenes: Object.fromEntries(delta.required) } : {}),
    stats: { pages: pages.length, scenes: scenes.length, annotations: annotations.length, events: Object.keys(events).length, rules: Object.keys(rules).length },
    errors,
    written: false,
  };

  return {
    report,
    parsed: { unitDir, md, proposalPath, delta, pages, pageIds, scenes, annotations, specAnnos, events, rules },
  };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  let unitArg = '';
  let specArg = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--spec' && argv[i + 1]) specArg = argv[++i];
    else if (!argv[i].startsWith('--') && !unitArg) unitArg = argv[i];
  }
  if (!unitArg && !specArg) {
    console.log(JSON.stringify({ ok: false, unit: '', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: '用法：node check-view-format.mjs <实现单元目录>；或 --spec <spec.md>' }], written: false }, null, 2));
    process.exit(1);
  }
  const specPath = specArg ? path.resolve(specArg) : path.join(path.resolve(unitArg), 'spec.md');
  const { report } = await checkViewSpec({ specPath });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
