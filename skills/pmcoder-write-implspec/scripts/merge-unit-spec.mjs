import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdText } from 'mdast-util-to-string';
import rehypeParse from 'rehype-parse';
import { select, selectAll } from 'hast-util-select';
import { toHtml } from 'hast-util-to-html';
import { resolveRefs, linkRefs, ownChange, workspaceRoot, envWorkspaceRoot } from './rule-refs.mjs';
import { readSpecIndex } from './spec-index.mjs';

// 增量规范与基准规范合并：按章节标题键与表格行键定位，输出内容全部取自两份源文件的原文片段，不重新排版
// 增量规范的格式见 pmcoder-write-implspec 技能的 references/delta.md

const DELTA_TITLE = /（增量）\s*$/;
const MARK = /（(新增|删除|整节替换)）\s*$/;
const ROW_OPS = new Set(['新增', '修改', '删除', '锚点']);

const parse = (src) => unified().use(remarkParse).use(remarkGfm).parse(src);
const start = (n) => n.position.start.offset;
const end = (n) => n.position.end.offset;

export const isDelta = (md) => {
  const h1 = parse(md).children.find((n) => n.type === 'heading' && n.depth === 1);
  return !!h1 && DELTA_TITLE.test(mdText(h1));
};

const UNIT_ID = /[a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:view|service|module)-[a-z0-9]+(?:-[a-z0-9]+)*/g;
export function titleUnitId(md) {
  const title = parse(md).children.find(node => node.type === 'heading' && node.depth === 1);
  return title ? mdText(title).match(UNIT_ID)?.[0] ?? '' : '';
}

// 章节键：行内 ID（SVC-003、MOD-001）> 编号（2、3.1）> 去掉标记后的标题全文
function sectionKey(text) {
  const t = text.replace(MARK, '').trim();
  return t.match(/\(ID:\s*([A-Z]+-\d+)\)/)?.[1] ?? t.match(/\b(?:SVC|MOD)-\d+\b/)?.[0] ?? t.match(/^(\d+(?:\.\d+)*)[.\s]/)?.[1] ?? t;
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
  const stats = { sectionsAdded: 0, sectionsReplaced: 0, sectionsDeleted: 0, rowsAdded: 0, rowsModified: 0, rowsDeleted: 0, patchesApplied: 0 };
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });
  // 本次改写的基准内容（键 → 基准原文），用于检测过时增量；补丁块靠逐字匹配原文自带保护，不记录
  const touched = {};
  const base = sectionTree(baseMd);
  const delta = sectionTree(deltaMd);

  const h1 = delta.children.find((s) => s.depth === 1);
  if (!h1 || !DELTA_TITLE.test(mdText(h1.heading))) fail('DELTA_TITLE_MISSING', '增量规范标题', '一级标题没有以「（增量）」结尾', '标题只写单元名称和 ID，例如「# {页面名称} ({unit-id})（增量）」');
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
        return Object.assign((cells) => cells.slice(0, w).join(' | '), { width: w });
      };
      const items = dRows.map((r) => {
        const cells = r.children.map((c) => mdText(c).trim());
        const raw = r.children.slice(1).map((c) => (c.children.length ? deltaMd.slice(start(c.children[0]), end(c.children.at(-1))) : ''));
        return { op: cells[0], cells: cells.slice(1), raw, text: `| ${raw.join(' | ')} |`, line: r.position.start.line };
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
        if (i?.op === '删除') {
          touched[`${where}「${k}」整行`] = baseMd.slice(start(row), end(row));
          return (stats.rowsDeleted++, []);
        }
        // 修改行只写有变化的单元格：留空的单元格沿用基准原文；冲突检测也只看本次写了的单元格
        if (i?.op === '修改') {
          stats.rowsModified++;
          const baseRaw = (c) => (c?.children.length ? baseMd.slice(start(c.children[0]), end(c.children.at(-1))) : '');
          cols.forEach((c, idx) => {
            if (i.raw[idx] && idx >= key.width) touched[`${where}「${k}」${c}列`] = baseRaw(row.children[idx]);
          });
          return [`| ${cols.map((_, idx) => i.raw[idx] || baseRaw(row.children[idx])).join(' | ')} |`];
        }
        return [baseMd.slice(start(row), end(row))];
      });
      // 基准表格没有数据行时，新行接在表格（含分隔行）末尾
      if (baseRows.length) edits.push({ from: start(baseRows[0]), to: end(baseRows.at(-1)), text: merged.join('\n') });
      else edits.push({ from: end(table), to: end(table), text: `\n${merged.join('\n')}` });
    }
    return edits;
  }

  // diff 补丁块：以「@@」行分隔多段；每段中空格开头为上下文、「-」开头为删除、「+」开头为新增
  // 上下文与删除行拼成原文，必须在基准章节（表格合并之后）中恰好出现一次，替换为上下文与新增行
  function applyPatch(text, node, where) {
    const pWhere = `${where}（增量第 ${node.position.start.line} 行的 diff 补丁块）`;
    // 段内空行视为空的上下文行（编辑器常会删掉行尾空格）
    const hunks = node.value
      .split(/^@@.*$/m)
      .map((h) => h.split('\n').filter((l, i, a) => !(l === '' && (i === 0 || i === a.length - 1))).map((l) => l || ' '))
      .filter((h) => h.length);
    for (const lines of hunks) {
      const bad = lines.find((l) => !/^[ +-]/.test(l));
      if (bad !== undefined) {
        fail('DELTA_PATCH_LINE_INVALID', pWhere, `补丁行「${bad.slice(0, 40)}」没有以空格、- 或 + 开头`, '每行第一个字符必须是空格（上下文）、-（删除）或 +（新增）');
        continue;
      }
      const from = lines.filter((l) => l[0] !== '+').map((l) => l.slice(1)).join('\n');
      const to = lines.filter((l) => l[0] !== '-').map((l) => l.slice(1)).join('\n');
      const count = from ? text.split(from).length - 1 : 0;
      if (count !== 1) {
        fail(count ? 'DELTA_PATCH_AMBIGUOUS' : 'DELTA_PATCH_NOT_FOUND', pWhere, count ? `补丁原文在基准章节中出现了 ${count} 次` : `补丁原文在基准章节中找不到：「${from.slice(0, 60)}」`, count ? '增加上下文行，使原文在章节中只出现一次' : '上下文行与删除行必须与基准章节原文逐字一致（含缩进与标点）');
        continue;
      }
      stats.patchesApplied++;
      text = text.replace(from, () => to);
    }
    return text;
  }

  function render(b, d, where) {
    if (!d) return baseMd.slice(b.start, b.end);
    if (d.mark === '整节替换') {
      touched[`${where}整节`] = baseMd.slice(b.start, b.end);
      return (stats.sectionsReplaced++, stripMark(deltaMd, d));
    }
    const isPatch = (n) => n.type === 'code' && n.lang === 'diff';
    const own = d.blocks.filter((n) => n.type !== 'table' && n.type !== 'thematicBreak' && !isPatch(n));
    if (own.length) fail('DELTA_SECTION_CONTENT', `${where}（增量第 ${own[0].position.start.line} 行）`, '不带标记的章节只能包含表格、diff 补丁块和子章节', '段落、列表、代码块的改动写成 ```diff 补丁块；整节基本重写时把章节标题标记为（整节替换）');
    const edits = mergeTables(b, d, where).sort((x, y) => y.from - x.from);
    let ownText = baseMd.slice(b.start, ownEnd(b));
    for (const e of edits) ownText = ownText.slice(0, e.from - b.start) + e.text + ownText.slice(e.to - b.start);
    for (const p of d.blocks.filter(isPatch)) ownText = applyPatch(ownText, p, where);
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
        if (dc?.mark === '删除') {
          const bc = b.children[baseKeys.indexOf(k)];
          touched[`章节「${mdText(bc.heading).trim()}」整节`] = baseMd.slice(bc.start, bc.end);
          return (stats.sectionsDeleted++, '');
        }
        return render(b.children[baseKeys.indexOf(k)], dc, `章节「${mdText(b.children[baseKeys.indexOf(k)].heading).trim()}」`);
      })
      // 文档末尾的基准章节后面可能紧跟新增章节，每个章节统一以空行结尾
      .map((piece) => (piece ? piece.replace(/\n*$/, '\n\n') : ''))
      .join('');
  }

  const md = baseMd.slice(0, ownEnd(baseH1)) + renderChildren(baseH1, h1, '增量规范');
  // 被替换的末尾章节可能不以换行结尾，保证合并结果以单个换行结束
  return { ok: errors.length === 0, md: errors.length ? '' : md.replace(/\n*$/, '\n'), stats, errors, touched };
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
  // 合并后的画面来自两份原型，归档保留完整画面，避免旧编写区在重建时覆盖合并结果
  const removeSource = (node) => {
    if (!node.children) return;
    node.children = node.children.filter((child) => !(child.tagName === 'template' && child.properties?.id === 'scene-source'));
    node.children.forEach(removeSource);
  };
  removeSource(base);
  return { ok: true, html: toHtml(base, { allowDangerousHtml: true }), missing };
}

// 增量原型中替换的基准画面（键 → 基准画面 HTML），用于检测过时增量
export function sceneTouches(baseHtml, deltaHtml) {
  const baseScenes = new Map(selectAll('[data-scene]', parseHtml(baseHtml)).map((n) => [n.properties.dataScene, toHtml(n)]));
  return Object.fromEntries(selectAll('[data-scene]', parseHtml(deltaHtml)).map((n) => n.properties.dataScene).filter((id) => baseScenes.has(id)).map((id) => [`画面「${id}」`, baseScenes.get(id)]));
}

// 过时增量：同一单元的其他活跃增量是对着改写前的主规范写的，原样归档会覆盖本次写入的内容
// 对新主规范合并失败，或其改写的位置在新旧主规范中内容不同，即为过时；对旧主规范本就合并不了的增量与本次写入无关
// 规范与原型各传 { md, html }，html 不存在时传 null
export function staleDelta(oldBase, newBase, delta) {
  const after = mergeSpec(newBase.md, delta.md);
  if (!after.ok) return after.errors.map(({ code, where, message }) => ({ code, where, message }));
  const before = mergeSpec(oldBase.md, delta.md);
  if (!before.ok) return [];
  const scenes = (html) => (html && delta.html ? sceneTouches(html, delta.html) : {});
  const t0 = { ...before.touched, ...scenes(oldBase.html) };
  const t1 = { ...after.touched, ...scenes(newBase.html) };
  return [...new Set([...Object.keys(t0), ...Object.keys(t1)])]
    .filter((k) => t0[k] !== t1[k])
    .map((k) => ({ code: 'DELTA_STALE', where: k, message: '本次写入改了这处内容，该增量是对着改写前的内容写的', before: t0[k] ?? '', after: t1[k] ?? '' }));
}

// 项目中除 selfDir 外、改写同一单元的活跃增量：changes/{change}/specs/{unit-id}/，不含 archive/
async function activeDeltas(outPath, unitId, selfDir) {
  const root = workspaceRoot(outPath) ?? envWorkspaceRoot();
  if (!root) return [];
  const changes = path.join(root, 'changes');
  if (!existsSync(changes)) return [];
  const hits = [];
  for (const c of await readdir(changes, { withFileTypes: true })) {
    const dir = path.join(changes, c.name, 'specs', unitId);
    const spec = path.join(dir, 'spec.md');
    if (!c.isDirectory() || c.name === 'archive' || dir === selfDir || !existsSync(spec)) continue;
    const md = await readFile(spec, 'utf8');
    if (!isDelta(md)) continue;
    const proto = path.join(dir, 'prototype.html');
    hits.push({ change: c.name, dir, md, html: existsSync(proto) ? await readFile(proto, 'utf8') : null });
  }
  return hits;
}

function indexedUnit(file) {
  const root = workspaceRoot(file);
  if (!root || !path.resolve(file).startsWith(path.join(root, 'specs') + path.sep)) return;
  const index = readSpecIndex(root);
  if (index) return [...index.entries.values()].find(entry => entry.specPath === path.resolve(file));
}

export function specUnitId(file) {
  return indexedUnit(file)?.id ?? path.basename(path.dirname(file));
}

export function baseProtoPath(file) {
  const entry = indexedUnit(file);
  if (entry?.protoPath) return entry.protoPath;
  const dir = path.dirname(file);
  const stem = path.basename(file) === 'spec.md' ? path.basename(dir) : path.parse(file).name;
  return path.join(dir, stem + '.html');
}

async function legacyBases(root, unitId) {
  if (!root) return [];
  const features = path.join(root, 'specs', 'features');
  if (!existsSync(features)) return [];
  const hits = [];
  for (const m of await readdir(features, { withFileTypes: true })) {
    const p = path.join(features, m.name, 'units', unitId, 'spec.md');
    if (m.isDirectory() && existsSync(p)) hits.push(p);
  }
  return hits;
}

async function lookupBase(fromDir, id) {
  const root = workspaceRoot(fromDir) ?? envWorkspaceRoot();
  const index = root && readSpecIndex(root);
  if (!index) return { hits: await legacyBases(root, id), errors: [] };
  const entry = index.entries.get(id);
  const hits = !index.errors.length && entry?.status === 'active' ? [entry.specPath] : [];
  return { hits, errors: index.errors, index: index.index, protoPath: entry?.protoPath };
}

export async function findBaseSpec(fromDir, unitId) {
  return (await lookupBase(fromDir, unitId)).hits;
}

export async function mergeDelta(unitDir, md, explicitBase = '') {
  const id = path.basename(unitDir);
  const titledId = titleUnitId(md);
  if (titledId && titledId !== id) {
    return { ok: false, base: '', errors: [{ code: 'UNIT_ID_MISMATCH', where: path.join(unitDir, 'spec.md'), message: '增量标题中的单元 ID ' + titledId + ' 与目录 ' + id + ' 不一致', fix: '让增量目录和一级标题使用同一单元 ID' }] };
  }
  const lookup = explicitBase ? { hits: [path.resolve(explicitBase)], errors: [] } : await lookupBase(unitDir, id);
  if (lookup.errors.length) return { ok: false, errors: lookup.errors, base: '' };
  const [base] = lookup.hits;
  if (!base || lookup.hits.length > 1 || !existsSync(base)) {
    const ambiguous = lookup.hits.length > 1;
    const error = {
      code: ambiguous ? 'BASE_AMBIGUOUS' : 'BASE_NOT_FOUND',
      where: lookup.index ?? (lookup.hits.join('、') || unitDir),
      message: id + (ambiguous ? ' 有多个基准' : ' 找不到活跃基准'),
      fix: '核对单元 ID 和主规范登记，独立文件可用 --base 指定基准',
    };
    return { ok: false, base: '', errors: [error] };
  }
  const source = await readFile(base, 'utf8');
  return { ...mergeSpec(source, md), base, source, protoPath: lookup.protoPath };
}

export async function mergeUnit({ unitDir: unitArg, basePath: optBase = '', outPath = '', protoOutPath = '' }) {
  const unitDir = path.resolve(unitArg);
  const specPath = path.join(unitDir, 'spec.md');
  if (!existsSync(specPath)) return { ok: false, unit: path.basename(unitDir), errors: [{ code: 'FILE_MISSING', where: specPath, message: '文件不存在', fix: '确认实现单元目录下有 spec.md' }], written: false };
  const deltaMd = await readFile(specPath, 'utf8');
  const delta = isDelta(deltaMd);
  const titledId = titleUnitId(deltaMd);
  if (delta && titledId && titledId !== path.basename(unitDir)) {
    return { ok: false, unit: path.basename(unitDir), mode: 'delta', base: '', errors: [{ code: 'UNIT_ID_MISMATCH', where: specPath, message: '增量标题中的单元 ID ' + titledId + ' 与目录 ' + path.basename(unitDir) + ' 不一致', fix: '让增量目录和一级标题使用同一单元 ID' }], written: false };
  }
  const indexed = delta ? (optBase ? { hits: [path.resolve(optBase)], errors: [] } : await lookupBase(unitDir, path.basename(unitDir))) : null;
  if (indexed?.errors.length) return { ok: false, unit: path.basename(unitDir), mode: 'delta', base: '', errors: indexed.errors, written: false };
  const indexedBase = indexed?.hits.length === 1 ? indexed.hits[0] : '';
  if (indexed && (!indexedBase || !existsSync(indexedBase))) {
    return { ok: false, unit: path.basename(unitDir), mode: 'delta', base: '', errors: [{ code: indexed.hits.length > 1 ? 'BASE_AMBIGUOUS' : 'BASE_NOT_FOUND', where: indexed.index ?? unitDir, message: '找不到唯一的活跃单元基准：' + path.basename(unitDir), fix: '核对索引登记或通过 --base 指定真实主规范' }], written: false };
  }
  const progress = outPath ? archiveProgress(unitDir, outPath, protoOutPath, indexedBase) : null;
  if (progress?.done) return progress.done;
  const result = delta ? await mergeDelta(unitDir, deltaMd, optBase) : { ok: true, md: deltaMd, base: '', stats: {} };
  const basePath = result.base;
  if (!result.ok) return { ok: false, unit: path.basename(unitDir), mode: 'delta', base: basePath, stats: result.stats, errors: result.errors, written: false };
  // 规则引用：核对合并后全文的引用，并把还不是链接的引用改写成指向各自 proposal.md 的链接（路径相对输出文件）
  const resolved = resolveRefs({ md: result.md, tree: parse(result.md), specPath, label: delta ? '合并后的 spec.md' : 'spec.md' });
  if (resolved.errors.length) return { ok: false, unit: path.basename(unitDir), mode: delta ? 'delta' : 'full', base: basePath, stats: result.stats, errors: resolved.errors, written: false };
  const linked = linkRefs(result.md, resolved.refs, outPath || specPath);
  const md = linked.md;
  const r = { ok: true, unit: path.basename(unitDir), mode: delta ? 'delta' : 'full', base: basePath, stats: { ...result.stats, refsLinked: linked.linked }, errors: [], written: false };
  // 写入前留下被覆盖的主规范与原型，写入后与新内容对比，找出过时增量
  const readIf = async (p) => (p && existsSync(path.resolve(p)) ? readFile(path.resolve(p), 'utf8') : null);
  const oldBase = { md: await readIf(outPath), html: await readIf(protoOutPath) };
  let newHtml = oldBase.html;
  // 原型：增量原型按画面合并进主规范原型；完整原型或主规范尚无原型时整份写入。写入后需用 build-view-prototype.mjs --spec/--proto 按合并后的规范重新构建
  if (protoOutPath) {
    const protoIn = path.join(unitDir, 'prototype.html');
    if (!existsSync(protoIn)) return { ...r, ok: false, errors: [{ code: 'FILE_MISSING', where: protoIn, message: '文件不存在', fix: '页面单元必须有 prototype.html；服务单元不要传 --proto-out' }] };
    const baseProto = result.protoPath ?? (basePath ? baseProtoPath(basePath) : '');
    let html = await readFile(protoIn, 'utf8');
    if (baseProto && existsSync(baseProto)) {
      const m = mergePrototype(await readFile(baseProto, 'utf8'), html, result.md);
      if (!m.ok) return { ...r, ok: false, errors: [{ code: 'PROTO_SCENE_MISSING', where: protoIn, message: `基准原型和增量原型中都没有画面：${m.missing.join('、') || '#scenes 容器'}`, fix: '在增量原型中补画这些画面，或在增量规范「状态画面」表中删除它们' }] };
      html = m.html;
    }
    r.protoOut = path.resolve(protoOutPath);
    newHtml = html;
  }
  if (outPath) {
    r.out = path.resolve(outPath);
    r.staleDeltas = [];
    if (oldBase.md !== null)
      for (const d of await activeDeltas(r.out, path.basename(unitDir), unitDir)) {
        const items = staleDelta(oldBase, { md, html: newHtml }, d);
        if (items.length) r.staleDeltas.push({ change: d.change, dir: d.dir, items });
      }
  } else r.md = md;
  if (progress) return progress.commit(r, oldBase, md, newHtml);
  if (r.protoOut) {
    await mkdir(path.dirname(r.protoOut), { recursive: true });
    await writeFile(r.protoOut, newHtml);
  }
  if (r.out) {
    await mkdir(path.dirname(r.out), { recursive: true });
    await writeFile(r.out, md);
    r.written = true;
  }
  return r;
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

// 先记录待写入结果，再逐文件原子替换。中断后按摘要确认写入位置，避免重放增量。
function archiveProgress(unitDir, outPath, protoOutPath, basePath) {
  const change = ownChange(path.join(unitDir, 'spec.md'));
  if (!change || path.basename(path.dirname(change.dir)) !== 'archive') return null;
  const unit = path.basename(unitDir);
  const file = path.join(change.dir, 'archive-progress.json');
  const out = path.resolve(outPath);
  const protoOut = protoOutPath && path.resolve(protoOutPath);
  const relative = (p) => p && path.relative(change.dir, p).split(path.sep).join('/');
  const read = (p) => readFileSync(p, 'utf8');
  const input = sha256(read(path.join(unitDir, 'spec.md')) + (protoOutPath && existsSync(path.join(unitDir, 'prototype.html')) ? read(path.join(unitDir, 'prototype.html')) : ''));
  const all = existsSync(file) ? JSON.parse(read(file)) : { units: {} };
  const save = () => {
    writeFileSync(file + '.tmp', JSON.stringify(all, null, 2) + '\n');
    renameSync(file + '.tmp', file);
  };
  const conflict = (message) => ({ ok: false, unit, mode: 'archive-progress', progress: file, errors: [{ code: 'ARCHIVE_PROGRESS_CONFLICT', where: `${file} units.${unit}`, message, fix: '保留现场，核对归档输入、目标、待写文件及已合并内容，解决冲突后用原参数继续' }], written: false });
  const hash = (p) => existsSync(p) ? sha256(read(p)) : null;
  const finish = (entry, report) => {
    const remaining = [];
    for (const [key, item] of Object.entries(entry.pending)) {
      const target = key === 'spec' ? out : protoOut;
      const current = hash(target);
      if (current === item.after) continue;
      const staged = target + '.pmcoder-' + item.after;
      if (current !== item.before || hash(staged) !== item.after) return conflict(`待写入文件或目标已变化 ${target}`);
      remaining.push({ staged, target });
    }
    for (const { staged, target } of remaining) renameSync(staged, target);
    delete entry.pending;
    save();
    return { ...report, written: remaining.length > 0, skipped: !remaining.length };
  };
  async function commit(r, old, md, html) {
    const pending = {};
    for (const [key, target, before, content] of [['spec', out, old.md, md], ['proto', protoOut, old.html, html]]) {
      if (!target) continue;
      await mkdir(path.dirname(target), { recursive: true });
      const after = sha256(content);
      const staged = target + '.pmcoder-' + after;
      if (before !== content && hash(staged) !== after) writeFileSync(staged, content, { flag: 'wx' });
      pending[key] = { before: before === null ? null : sha256(before), after };
    }
    const staleDeltas = r.staleDeltas.map((d) => ({ ...d, dir: relative(d.dir) }));
    const entry = { input, output: sha256(md), out: relative(out), protoOut: relative(protoOut), base: basePath ? path.resolve(basePath) : '', staleDeltas, pending };
    all.units[unit] = entry;
    save();
    return finish(entry, r);
  }
  const record = all.units[unit];
  if (!record) return { commit };
  if (record.base === undefined && relative(basePath) === record.out) {
    record.base = basePath ? path.resolve(basePath) : '';
    save();
  }
  if ((record.base ?? '') !== (basePath ? path.resolve(basePath) : '')) return { done: conflict('索引中的主规范目标已变化') };
  if (record.input !== input) return { done: conflict('单元规范或原型来源在合并后改动过') };
  if (record.out !== relative(out) || record.protoOut !== relative(protoOut)) return { done: conflict('归档目标与原记录不符') };
  const staleDeltas = record.staleDeltas.map((d) => ({ ...d, dir: path.resolve(change.dir, d.dir) }));
  const report = { ok: true, unit, mode: 'archive-progress', skipped: true, out, ...(protoOut ? { protoOut } : {}), staleDeltas, errors: [], written: false };
  if (record.pending) return { done: finish(record, report) };
  if (hash(out) !== record.output) return { done: conflict('主规范在合并后被改动或删除') };
  if (protoOut && !existsSync(protoOut)) return { done: conflict('已合并的主原型缺失') };
  return { done: report };
}

// 用法：node merge-unit-spec.mjs <实现单元目录> [--base <基准 spec.md>] [--out <输出路径>] [--proto-out <原型输出路径>]
// 实现单元目录下的 spec.md 是增量时与基准合并，是完整规范时原样输出；输出中「变更名:FEAT-x/BR-yy」形式的规则引用统一改写成指向该变更 proposal.md 中 FEAT-x 章节的相对链接，引用写法不合法或找不到来源时失败（REF_* 错误）
// --out 覆盖已有主规范时，检查同一单元的其他活跃增量是否因本次写入而过时，结果在 staleDeltas 中，不影响本次写入
// 归档写入记入归档目录的 archive-progress.json；重跑时命中记录返回 skipped: true 与当时的 staleDeltas，记录与文件不符时报 ARCHIVE_PROGRESS_CONFLICT
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1，不写入文件；未指定 --out 时 JSON 中带合并结果 md
// 通过软链接调用时 argv[1] 是链接路径，需解析为真实路径再比较
if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = { base: '', out: '', 'proto-out': '', unit: '' };
  for (let i = 0; i < argv.length; i++) {
    if (['--base', '--out', '--proto-out'].includes(argv[i]) && argv[i + 1]) opt[argv[i].slice(2)] = argv[++i];
    else if (!argv[i].startsWith('--') && !opt.unit) opt.unit = argv[i];
  }
  const report = (r, code) => (console.log(JSON.stringify(r, null, 2)), process.exit(code));
  const usage = '用法：node merge-unit-spec.mjs <实现单元目录> [--base <基准 spec.md>] [--out <输出路径>] [--proto-out <原型输出路径>]';
  if (!opt.unit) report({ ok: false, errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: usage }], written: false }, 1);
  const r = await mergeUnit({ unitDir: opt.unit, basePath: opt.base, outPath: opt.out, protoOutPath: opt['proto-out'] });
  report(r, r.ok ? 0 : 1);
}
