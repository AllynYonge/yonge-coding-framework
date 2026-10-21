import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdText } from 'mdast-util-to-string';
import { visit, SKIP } from 'unist-util-visit';
import rehypeParse from 'rehype-parse';
import { select, selectAll } from 'hast-util-select';
import { toHtml } from 'hast-util-to-html';

// 增量规范与基准规范合并：按章节标题键与表格行键定位，输出内容全部取自两份源文件的原文片段，不重新排版
// 增量规范的写法见 references/delta-spec.md

const DELTA_TITLE = /（增量）\s*$/;
const MARK = /（(新增|删除|整节替换)）\s*$/;
const ROW_OPS = new Set(['新增', '修改', '删除', '锚点']);
const QUALIFY_REF = /CAP-\d+(?:\/BR-\d+)?|BR-\d+/g;

const parse = (src) => unified().use(remarkParse).use(remarkGfm).parse(src);
const start = (n) => n.position.start.offset;
const end = (n) => n.position.end.offset;

export const isDelta = (md) => {
  const h1 = parse(md).children.find((n) => n.type === 'heading' && n.depth === 1);
  return !!h1 && DELTA_TITLE.test(mdText(h1));
};

// 章节键：编号（2、3.1）> 行内 ID（SVC-003）> 去掉标记后的标题全文
function sectionKey(text) {
  const t = text.replace(MARK, '').trim();
  return t.match(/^(\d+(?:\.\d+)*)[.\s]/)?.[1] ?? t.match(/\b[A-Z]+-\d+\b/)?.[0] ?? t;
}

// 把文档切成章节树：每个章节记录标题、自身区域（到第一个子标题为止）和子章节，区间为 [标题起点, 下一个同级或更高级标题起点)
function sectionTree(src) {
  const kids = parse(src).children;
  const root = { depth: 0, key: '', start: 0, end: src.length, blocks: [], children: [], heading: null };
  const stack = [root];
  for (const n of kids) {
    if (n.type === 'heading') {
      while (stack.at(-1).depth >= n.depth) stack.at(-1).end = start(n), stack.pop();
      const sec = { depth: n.depth, key: sectionKey(mdText(n)), mark: mdText(n).match(MARK)?.[1] ?? '', start: start(n), end: src.length, blocks: [], children: [], heading: n };
      stack.at(-1).children.push(sec);
      stack.push(sec);
    } else stack.at(-1).blocks.push(n);
  }
  while (stack.length > 1) stack.pop();
  return root;
}

const ownEnd = (sec) => sec.children[0]?.start ?? sec.end;

// 新增项按增量中相邻的已有项定位：跟在前一个已有项之后；前面没有已有项时放在后一个已有项之前；都没有时追加到末尾
function place(baseKeys, deltaItems, isNew) {
  const out = baseKeys.map((k) => ({ key: k }));
  let pending = [];
  let anchor = null;
  const flush = (beforeKey) => {
    if (!pending.length) return;
    let at = anchor ? out.findIndex((x) => x.key === anchor) + 1 : beforeKey ? out.findIndex((x) => x.key === beforeKey) : out.length;
    for (const item of pending) out.splice(at++, 0, { key: item.key, item });
    if (anchor) anchor = pending.at(-1).key;
    pending = [];
  };
  for (const item of deltaItems) {
    if (isNew(item)) pending.push(item);
    else {
      flush(item.key);
      anchor = item.key;
    }
  }
  flush(null);
  return out;
}

export function mergeSpec(baseMd, deltaMd) {
  const errors = [];
  const stats = { sectionsAdded: 0, sectionsReplaced: 0, sectionsDeleted: 0, rowsAdded: 0, rowsModified: 0, rowsDeleted: 0 };
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });
  const base = sectionTree(baseMd);
  const delta = sectionTree(deltaMd);

  const h1 = delta.children.find((s) => s.depth === 1);
  if (!h1 || !DELTA_TITLE.test(mdText(h1.heading))) fail('DELTA_TITLE_MISSING', '增量规范标题', '一级标题没有以「（增量）」结尾', '标题写作「# {unit-id} 页面实现规范（增量）」或「# {unit-id} 服务实现规范（增量）」');
  const baseH1 = base.children.find((s) => s.depth === 1);
  if (!baseH1) fail('BASE_TITLE_MISSING', '基准规范标题', '基准规范没有一级标题', '基准规范必须是完整规范');
  if (errors.length) return { ok: false, md: '', stats, errors };
  for (const b of h1.blocks) fail('DELTA_PREAMBLE', `增量规范第 ${b.position.start.line} 行`, '一级标题与第一个章节之间有内容，合并时无处安放', '删除该内容；变更说明写在 proposal.md');

  // 渲染章节：不带标记的章节逐表合并行、递归子章节；（整节替换）和（新增）取增量原文；（删除）跳过
  // 取自增量的章节统一以空行结尾，避免与后面的基准章节标题粘连
  const stripMark = (src, sec) => (src.slice(sec.start, end(sec.heading)).replace(MARK, '') + src.slice(end(sec.heading), sec.end)).replace(/\n*$/, '\n\n');

  function mergeTables(b, d, where) {
    const baseTables = b.blocks.filter((n) => n.type === 'table');
    const edits = [];
    for (const dt of d.blocks.filter((n) => n.type === 'table')) {
      const [dHead, ...dRows] = dt.children;
      const dCols = dHead.children.map((c) => mdText(c).trim());
      const tWhere = `${where} 第 ${dt.position.start.line} 行的表格`;
      if (dCols[0] !== '变更') {
        fail('DELTA_TABLE_NO_OP_COLUMN', tWhere, '增量表格的第一列不是「变更」', '在表头最前面加「变更」列，取值为 新增 / 修改 / 删除 / 锚点');
        continue;
      }
      const cols = dCols.slice(1);
      const candidates = baseTables.filter((t) => JSON.stringify(t.children[0].children.map((c) => mdText(c).trim())) === JSON.stringify(cols));
      if (!candidates.length) {
        fail('DELTA_TABLE_HEADER_MISMATCH', tWhere, `基准章节中没有表头为「${cols.join(' | ')}」的表格`, '表头必须与基准表格逐字一致；需要改动表头时，把该章节标记为（整节替换）');
        continue;
      }
      // 行键：在基准表格中能唯一区分各行的最短前缀列
      const keyOf = (t) => {
        const rows = t.children.slice(1).map((r) => r.children.map((c) => mdText(c).trim()));
        let w = 1;
        while (w < cols.length && new Set(rows.map((r) => r.slice(0, w).join(' | '))).size < rows.length) w++;
        return (cells) => cells.slice(0, w).join(' | ');
      };
      const items = dRows.map((r) => {
        const cells = r.children.map((c) => mdText(c).trim());
        const raw = r.children.slice(1).map((c) => (c.children.length ? deltaMd.slice(start(c.children[0]), end(c.children.at(-1))) : ''));
        return { op: cells[0], cells: cells.slice(1), text: `| ${raw.join(' | ')} |`, line: r.position.start.line };
      });
      const existing = items.filter((i) => i.op !== '新增');
      const table =
        candidates.length === 1
          ? candidates[0]
          : candidates.find((t) => existing.length && existing.every((i) => t.children.slice(1).some((r) => keyOf(t)(r.children.map((c) => mdText(c).trim())) === keyOf(t)(i.cells))));
      if (!table) {
        fail('DELTA_TABLE_AMBIGUOUS', tWhere, '基准章节有多张同表头表格，无法确定要合并到哪一张', '在增量表格中至少写一行「修改」或「锚点」，指向目标表格中的已有行');
        continue;
      }
      const key = keyOf(table);
      const baseRows = table.children.slice(1);
      const baseKeys = baseRows.map((r) => key(r.children.map((c) => mdText(c).trim())));
      for (const i of items) {
        i.key = key(i.cells);
        const rWhere = `${tWhere}「${i.key}」（第 ${i.line} 行）`;
        if (!ROW_OPS.has(i.op)) fail('DELTA_ROW_OP_INVALID', rWhere, `「变更」列取值「${i.op}」不合法`, '取值只能是 新增 / 修改 / 删除 / 锚点');
        else if (i.op === '新增' && baseKeys.includes(i.key)) fail('DELTA_ROW_EXISTS', rWhere, '新增的行在基准表格中已存在', '改为「修改」，或更换行键');
        else if (i.op !== '新增' && !baseKeys.includes(i.key)) fail('DELTA_ROW_NOT_FOUND', rWhere, `要${i.op}的行在基准表格中不存在`, '核对行键（前几列）是否与基准表格逐字一致，或改为「新增」');
      }
      const byKey = new Map(items.map((i) => [i.key, i]));
      const merged = place(baseKeys, items, (i) => i.op === '新增').flatMap(({ key: k, item }) => {
        if (item) return [(stats.rowsAdded++, item.text)];
        const i = byKey.get(k);
        const row = baseRows[baseKeys.indexOf(k)];
        if (i?.op === '删除') return (stats.rowsDeleted++, []);
        if (i?.op === '修改') return [(stats.rowsModified++, i.text)];
        return [baseMd.slice(start(row), end(row))];
      });
      // 基准表格没有数据行时，新行接在表格（含分隔行）末尾
      if (baseRows.length) edits.push({ from: start(baseRows[0]), to: end(baseRows.at(-1)), text: merged.join('\n') });
      else edits.push({ from: end(table), to: end(table), text: `\n${merged.join('\n')}` });
    }
    return edits;
  }

  function render(b, d, where) {
    if (!d) return baseMd.slice(b.start, b.end);
    if (d.mark === '整节替换') return (stats.sectionsReplaced++, stripMark(deltaMd, d));
    const own = d.blocks.filter((n) => n.type !== 'table' && n.type !== 'thematicBreak');
    if (own.length) fail('DELTA_SECTION_CONTENT', `${where}（增量第 ${own[0].position.start.line} 行）`, '不带标记的章节只能包含表格和子章节', '把该章节标题标记为（整节替换）并写出完整章节内容');
    const edits = mergeTables(b, d, where).sort((x, y) => y.from - x.from);
    let ownText = baseMd.slice(b.start, ownEnd(b));
    for (const e of edits) ownText = ownText.slice(0, e.from - b.start) + e.text + ownText.slice(e.to - b.start);
    return ownText + renderChildren(b, d, where);
  }

  function renderChildren(b, d, where) {
    const baseKeys = b.children.map((c) => c.key);
    const dupes = (list) => list.filter((k, i) => list.indexOf(k) !== i);
    for (const k of dupes(d.children.map((c) => c.key))) fail('DELTA_SECTION_DUPLICATE', `${where}「${k}」`, '增量中同一章节出现了多次', '合并为一个章节');
    for (const c of d.children) {
      const cWhere = `章节「${mdText(c.heading).trim()}」`;
      if (c.mark === '新增' && baseKeys.includes(c.key)) fail('DELTA_SECTION_EXISTS', cWhere, '标记为（新增）的章节在基准中已存在', '改为不带标记（逐行合并）或（整节替换）');
      if (c.mark !== '新增' && !baseKeys.includes(c.key)) fail('DELTA_SECTION_NOT_FOUND', cWhere, '基准中找不到该章节', '核对章节编号或 ID 是否与基准一致；确实是新章节时标记为（新增）');
    }
    const byKey = new Map(d.children.map((c) => [c.key, c]));
    return place(baseKeys, d.children, (c) => c.mark === '新增')
      .map(({ key: k, item }) => {
        if (item) return (stats.sectionsAdded++, stripMark(deltaMd, item));
        const dc = byKey.get(k);
        if (dc?.mark === '删除') return (stats.sectionsDeleted++, '');
        return render(b.children[baseKeys.indexOf(k)], dc, `章节「${mdText(b.children[baseKeys.indexOf(k)].heading).trim()}」`);
      })
      // 文档末尾的基准章节后面可能紧跟新增章节，每个章节统一以空行结尾
      .map((piece) => (piece ? piece.replace(/\n*$/, '\n\n') : ''))
      .join('');
  }

  const md = baseMd.slice(0, ownEnd(baseH1)) + renderChildren(baseH1, h1, '增量规范');
  // 被替换的末尾章节可能不以换行结尾，保证合并结果以单个换行结束
  return { ok: errors.length === 0, md: errors.length ? '' : md.replace(/\n*$/, '\n'), stats, errors };
}

// 把裸写的 CAP-x、CAP-x/BR-yy 改写成指向来源 proposal.md 的链接：编号只在各自的 proposal.md 内有效，合并进主规范后必须带上出处
// 已在链接中的编号不动；行内代码整体是一个编号时，整段行内代码作为链接文字
export function qualifyRules(md, href) {
  const edits = [];
  visit(parse(md), (n) => {
    if (n.type === 'link' || n.type === 'code') return SKIP;
    if (n.type === 'inlineCode') {
      if (new RegExp(`^(?:${QUALIFY_REF.source})$`).test(n.value)) edits.push({ at: start(n), len: end(n) - start(n), text: `[${md.slice(start(n), end(n))}](${href})` });
      return;
    }
    if (n.type !== 'text') return;
    // 在原文片段上匹配，偏移不受转义符影响
    for (const m of md.slice(start(n), end(n)).matchAll(QUALIFY_REF)) edits.push({ at: start(n) + m.index, len: m[0].length, text: `[${m[0]}](${href})` });
  });
  edits.sort((x, y) => y.at - x.at);
  for (const e of edits) md = md.slice(0, e.at) + e.text + md.slice(e.at + e.len);
  return md;
}

// 取章节下第一张表格的行：键为第一列，值为除规则引用列外的内容（规则引用不影响画面）
function rowMap(md, num) {
  const find = (sec) => sec.children.find((c) => c.key === num) ?? sec.children.map(find).find(Boolean);
  const sec = find(sectionTree(md));
  const table = sec?.blocks.find((n) => n.type === 'table');
  if (!table) return new Map();
  const [head, ...rows] = table.children;
  const cols = head.children.map((c) => mdText(c).trim());
  const keep = cols.map((c, i) => i > 0 && !['关联规则', '规则'].includes(c));
  return new Map(rows.map((r) => [mdText(r.children[0]).trim().replace(/`/g, ''), r.children.filter((_, i) => keep[i]).map((c) => mdText(c).trim()).join(' | ')]));
}

const rowDiff = (before, after) => ({
  added: [...after.keys()].filter((k) => !before.has(k)),
  modified: [...after.keys()].filter((k) => before.has(k) && before.get(k) !== after.get(k)),
  deleted: [...before.keys()].filter((k) => !after.has(k)),
});

const parseHtml = (html) => unified().use(rehypeParse).parse(html);
const sceneAnnos = (el) => selectAll('[data-anno]', el).map((n) => n.properties.dataAnno).concat(el.properties.dataAnno ?? []);

// 增量原型必须画出的画面：「状态画面」表新增或修改的画面，以及基准原型中受本次界面元素改动影响的画面
// 受影响：画面里有被修改或删除的标注，或有与新增标注同组件的标注（新增元素会出现在该组件所在的画面里）
export function requiredScenes(baseMd, mergedMd, baseHtml) {
  const scenes = rowDiff(rowMap(baseMd, '3.2'), rowMap(mergedMd, '3.2'));
  const annos = rowDiff(rowMap(baseMd, '5'), rowMap(mergedMd, '5'));
  const required = new Map([...scenes.added, ...scenes.modified].map((id) => [id, `「状态画面」表中${scenes.added.includes(id) ? '新增' : '修改'}了该画面`]));
  if (baseHtml === null) {
    for (const id of rowMap(mergedMd, '3.2').keys()) if (!required.has(id)) required.set(id, '主规范没有该单元的原型，增量原型必须画出全部画面');
    return { required, annos };
  }
  const touched = new Set([...annos.modified, ...annos.deleted]);
  const comps = new Set(annos.added.map((a) => a.split('.')[0]));
  for (const el of selectAll('[data-scene]', parseHtml(baseHtml))) {
    const id = el.properties.dataScene;
    if (required.has(id) || scenes.deleted.includes(id)) continue;
    const hit = sceneAnnos(el).find((a) => touched.has(a) || comps.has(a.split('.')[0]));
    if (hit) required.set(id, `基准画面中的标注 ${hit} ${touched.has(hit) ? '在本次被修改或删除' : '所在组件新增了元素'}`);
  }
  return { required, annos };
}

// 按画面编号合并原型：同编号画面用增量替换，新增画面加入，「状态画面」表已删除的画面移除，顺序跟随合并后的「状态画面」表
export function mergePrototype(baseHtml, deltaHtml, mergedMd) {
  const base = parseHtml(baseHtml);
  const root = select('#scenes', base);
  const pick = (tree) => new Map(selectAll('[data-scene]', tree).map((n) => [n.properties.dataScene, n]));
  const fromBase = pick(base);
  const fromDelta = pick(parseHtml(deltaHtml));
  const order = [...rowMap(mergedMd, '3.2').keys()];
  const missing = order.filter((id) => !fromDelta.has(id) && !fromBase.has(id));
  if (!root || missing.length) return { ok: false, html: '', missing };
  root.children = order.flatMap((id) => [{ type: 'text', value: '\n' }, fromDelta.get(id) ?? fromBase.get(id)]).concat({ type: 'text', value: '\n' });
  return { ok: true, html: toHtml(base, { allowDangerousHtml: true }), missing };
}

// 主规范中与基准规范配套的原型：openspec/specs/features/{module}/prototypes/{unit-id}.html
export const baseProtoPath = (baseSpecPath) => path.join(path.dirname(baseSpecPath), '..', '..', 'prototypes', `${path.basename(path.dirname(baseSpecPath))}.html`);

// 在项目的主规范中查找实现单元当前的完整规范：openspec/specs/features/{module}/units/{unit-id}/spec.md
export async function findBaseSpec(fromDir, unitId) {
  for (let d = path.resolve(fromDir); ; d = path.dirname(d)) {
    const features = path.join(d, 'openspec', 'specs', 'features');
    if (existsSync(features)) {
      const hits = [];
      for (const m of await readdir(features, { withFileTypes: true })) {
        const p = path.join(features, m.name, 'units', unitId, 'spec.md');
        if (m.isDirectory() && existsSync(p)) hits.push(p);
      }
      return hits;
    }
    if (path.dirname(d) === d) return [];
  }
}

// 用法：node merge-spec.mjs <实现单元目录> [--base <基准 spec.md>] [--out <输出路径>] [--qualify <来源 proposal.md>] [--proto-out <原型输出路径>]
// 实现单元目录下的 spec.md 是增量时与基准合并，是完整规范时原样输出；--qualify 把裸写的 CAP-x/BR-yy 改写成指向来源 proposal.md 的相对链接
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1，不写入文件；未指定 --out 时 JSON 中带合并结果 md
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = { base: '', out: '', qualify: '', 'proto-out': '', unit: '' };
  for (let i = 0; i < argv.length; i++) {
    if (['--base', '--out', '--qualify', '--proto-out'].includes(argv[i]) && argv[i + 1]) opt[argv[i].slice(2)] = argv[++i];
    else if (!argv[i].startsWith('--') && !opt.unit) opt.unit = argv[i];
  }
  const report = (r, code) => (console.log(JSON.stringify(r, null, 2)), process.exit(code));
  const usage = '用法：node merge-spec.mjs <实现单元目录> [--base <基准 spec.md>] [--out <输出路径>] [--qualify <来源 proposal.md>] [--proto-out <原型输出路径>]';
  if (!opt.unit) report({ ok: false, errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: usage }], written: false }, 1);
  const unitDir = path.resolve(opt.unit);
  const specPath = path.join(unitDir, 'spec.md');
  if (!existsSync(specPath)) report({ ok: false, unit: path.basename(unitDir), errors: [{ code: 'FILE_MISSING', where: specPath, message: '文件不存在', fix: '确认实现单元目录下有 spec.md' }], written: false }, 1);
  const deltaMd = await readFile(specPath, 'utf8');
  const delta = isDelta(deltaMd);
  let result = { ok: true, md: deltaMd, stats: {}, errors: [] };
  let basePath = '';
  if (delta) {
    const hits = opt.base ? [path.resolve(opt.base)] : await findBaseSpec(unitDir, path.basename(unitDir));
    if (hits.length !== 1 || !existsSync(hits[0]))
      report({ ok: false, unit: path.basename(unitDir), mode: 'delta', errors: [{ code: hits.length > 1 ? 'BASE_AMBIGUOUS' : 'BASE_NOT_FOUND', where: hits.join('、') || `openspec/specs/features/*/units/${path.basename(unitDir)}/spec.md`, message: hits.length > 1 ? '多个功能模块下有同名实现单元' : '找不到基准规范', fix: '用 --base 显式指定基准 spec.md；尚未上线的实现单元写完整规范，标题不加（增量）' }], written: false }, 1);
    basePath = hits[0];
    result = mergeSpec(await readFile(basePath, 'utf8'), deltaMd);
  }
  if (!result.ok) report({ ok: false, unit: path.basename(unitDir), mode: 'delta', base: basePath, stats: result.stats, errors: result.errors, written: false }, 1);
  let md = result.md;
  if (opt.qualify) {
    const out = opt.out ? path.resolve(opt.out) : specPath;
    md = qualifyRules(md, path.relative(path.dirname(out), path.resolve(opt.qualify)).split(path.sep).join('/'));
  }
  const r = { ok: true, unit: path.basename(unitDir), mode: delta ? 'delta' : 'full', base: basePath, stats: result.stats, errors: [], written: false };
  // 原型：增量原型按画面合并进主规范原型；完整原型或主规范尚无原型时整份写入。写入后需用 build-view-spec.mjs --spec/--proto 按合并后的规范重新构建
  if (opt['proto-out']) {
    const protoIn = path.join(unitDir, 'prototype.html');
    if (!existsSync(protoIn)) report({ ...r, ok: false, errors: [{ code: 'FILE_MISSING', where: protoIn, message: '文件不存在', fix: '页面单元必须有 prototype.html；服务单元不要传 --proto-out' }] }, 1);
    const baseProto = basePath ? baseProtoPath(basePath) : '';
    let html = await readFile(protoIn, 'utf8');
    if (baseProto && existsSync(baseProto)) {
      const m = mergePrototype(await readFile(baseProto, 'utf8'), html, result.md);
      if (!m.ok) report({ ...r, ok: false, errors: [{ code: 'PROTO_SCENE_MISSING', where: protoIn, message: `基准原型和增量原型中都没有画面：${m.missing.join('、') || '#scenes 容器'}`, fix: '在增量原型中补画这些画面，或在增量规范「状态画面」表中删除它们' }] }, 1);
      html = m.html;
    }
    await mkdir(path.dirname(path.resolve(opt['proto-out'])), { recursive: true });
    await writeFile(path.resolve(opt['proto-out']), html);
    r.protoOut = path.resolve(opt['proto-out']);
  }
  if (opt.out) {
    await mkdir(path.dirname(path.resolve(opt.out)), { recursive: true });
    await writeFile(path.resolve(opt.out), md);
    r.written = true;
    r.out = path.resolve(opt.out);
  } else r.md = md;
  report(r, 0);
}
