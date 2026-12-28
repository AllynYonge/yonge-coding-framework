import { readFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdText } from 'mdast-util-to-string';
import { isDelta, mergeDelta, specUnitId } from './merge-unit-spec.mjs';
import { resolveRefs } from '../../_shared/scripts/rule-refs.mjs';

// 用法：node check-module-format.mjs <实现单元目录>
//      node check-module-format.mjs --spec <spec.md>
// 读取模块单元 <目录>/spec.md，核对三章结构、概述字段、外部使用方式与运行约束表、MOD-xxx 小节与处理规则表，以及全文规则引用
// 增量规范按单元 ID 查找基准，核对合并结果
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1
const RE = {
  modId: /\(ID:\s*(MOD-\d+)\)/,
};

const SEC = { '1': '模块概述', '2': '对外契约与运行约束', '3': '核心逻辑与不变式' };
const sec = (num) => `spec.md 第 ${num} 章「${SEC[num]}」`;

export async function checkModuleSpec({ unitDir, specPath, unitId }) {
  const resolvedSpec = specPath ? path.resolve(specPath) : path.join(path.resolve(unitDir), 'spec.md');
  const resolvedUnitDir = path.dirname(resolvedSpec);

  const errors = [];
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });

  if (!existsSync(resolvedSpec)) {
    return { ok: false, unit: path.basename(resolvedUnitDir), errors: [{ code: 'FILE_MISSING', where: resolvedSpec, message: '文件不存在', fix: '先按 templates/impl.md 的 module 块写出 spec.md' }], written: false };
  }

  let md = await readFile(resolvedSpec, 'utf8');
  let basePath = '';
  if (isDelta(md)) {
    const merged = await mergeDelta(resolvedUnitDir, md);
    if (!merged.ok) {
      return { ok: false, mode: 'delta-merge', unit: path.basename(resolvedUnitDir), base: merged.base, errors: merged.errors, written: false };
    }
    basePath = merged.base;
    md = merged.md;
  }

  const mdTree = unified().use(remarkParse).use(remarkGfm).parse(md);

  function section(num) {
    const head = new RegExp(`^${num}[.\\s]`);
    const kids = mdTree.children;
    const start = kids.findIndex((n) => n.type === 'heading' && n.depth === 2 && head.test(mdText(n).trim()));
    if (start < 0) {
      fail('SECTION_MISSING', sec(num), `找不到以「## ${num}」开头的「${SEC[num]}」标题`, '按 templates/impl.md 的 module 块补齐章节标题，标题编号必须保留');
      return [];
    }
    const end = kids.findIndex((n, i) => i > start && n.type === 'heading' && n.depth <= 2);
    return kids.slice(start + 1, end < 0 ? undefined : end);
  }

  function parseTable(t) {
    const [head, ...body] = t.children;
    const cols = head.children.map((c) => mdText(c).trim());
    return {
      cols,
      rows: body.map((r) => ({
        key: mdText(r.children[0]).trim(),
        cells: r.children,
      })),
    };
  }

  // 规则引用核对覆盖合并后的全文
  const resolved = resolveRefs({ md, tree: mdTree, specPath: resolvedSpec, label: basePath ? '合并后的 spec.md' : 'spec.md' });
  errors.push(...resolved.errors);

  // 第 1 章：模块概述
  const sec1 = section('1');
  if (sec1.length) {
    const text1 = sec1.map((n) => mdText(n)).join('\n');
    for (const field of ['模块职责', '运行与依赖边界', '关联实现单元 ID', '关联上游能力']) {
      if (!text1.includes(field)) {
        fail('OVERVIEW_FIELD_MISSING', sec('1'), `缺少「${field}」项`, '按 templates/impl.md 的 module 块第 1 章补齐：模块职责、运行与依赖边界、关联实现单元 ID、关联上游能力');
      }
    }
  }

  // 第 2 章：对外契约与运行约束
  const sec2 = section('2');
  let totalEntries = 0;
  let totalConstraints = 0;
  if (sec2.length) {
    const tables2 = sec2.filter((n) => n.type === 'table').map((n) => ({ node: n, ...parseTable(n) }));
    const entryTable = tables2.find((t) => t.cols[0] === '使用方式');
    if (!entryTable) {
      fail('ENTRY_TABLE_MISSING', sec('2'), '缺少「外部使用方式」表格', '按 templates/impl.md 的 module 块第 2.1 节写出「使用方式 | 类别 | 输入/触发条件 | 输出/副作用 | 失败表现」表格');
    } else {
      totalEntries = entryTable.rows.length;
      for (const col of ['使用方式', '类别', '输入/触发条件', '输出/副作用', '失败表现']) {
        if (!entryTable.cols.includes(col)) fail('COLUMN_MISSING', `${sec('2')}「外部使用方式」表`, `表格缺少「${col}」列`, '表头必须为：使用方式 | 类别 | 输入/触发条件 | 输出/副作用 | 失败表现');
      }
      if (!entryTable.rows.length) {
        fail('ROW_MISSING', `${sec('2')}「外部使用方式」表`, '「外部使用方式」表格没有数据行', '至少列出 1 种使用方式及其输入或触发条件、结果和失败表现');
      }
    }

    const constraintTable = tables2.find((t) => t.cols[0] === '维度');
    if (!constraintTable) {
      fail('CONSTRAINT_TABLE_MISSING', sec('2'), '缺少「运行与兼容约束」表格', '按 templates/impl.md 的 module 块第 2.2 节写出「维度 | 约束规则」表格');
    } else {
      totalConstraints = constraintTable.rows.length;
      for (const col of ['维度', '约束规则']) {
        if (!constraintTable.cols.includes(col)) fail('COLUMN_MISSING', `${sec('2')}「运行与兼容约束」表`, `表格缺少「${col}」列`, '表头必须为：维度 | 约束规则');
      }
      if (!constraintTable.rows.length) {
        fail('ROW_MISSING', `${sec('2')}「运行与兼容约束」表`, '「运行与兼容约束」表格没有数据行', '至少写明 1 条兼容、副作用或运行约束');
      }
    }
  }

  // 第 3 章：核心逻辑与不变式
  const sec3 = section('3');
  const modIds = new Set();
  let totalSteps = 0;
  if (sec3.length) {
    const h3Indices = sec3.map((n, i) => (n.type === 'heading' && n.depth === 3 ? i : -1)).filter((i) => i >= 0);
    if (!h3Indices.length) {
      fail('MOD_SECTION_MISSING', sec('3'), '没有找到任何三级核心逻辑子章节', '在「核心逻辑与不变式」章按「### 3.1 {逻辑名称} (ID: MOD-001)」格式写出核心逻辑小节');
    }
    for (let idx = 0; idx < h3Indices.length; idx++) {
      const startIdx = h3Indices[idx];
      const endIdx = idx + 1 < h3Indices.length ? h3Indices[idx + 1] : sec3.length;
      const headingText = mdText(sec3[startIdx]).trim();
      const bodyNodes = sec3.slice(startIdx + 1, endIdx);
      const idMatch = headingText.match(RE.modId);
      const modId = idMatch?.[1] ?? '';
      const where = `spec.md 第 3 章「${headingText}」`;

      if (!modId) {
        fail('MOD_ID_INVALID', where, '子章节标题缺少合法的 (ID: MOD-xxx) 标记', '标题末尾加上 (ID: MOD-xxx)，例如：### 3.1 参数解析与校验 (ID: MOD-001)');
      } else if (modIds.has(modId)) {
        fail('MOD_ID_DUPLICATE', where, `核心逻辑编号 ${modId} 重复`, '每个核心逻辑小节必须使用唯一的 MOD-xxx 编号');
      } else {
        modIds.add(modId);
      }

      const nonTableText = bodyNodes.filter((n) => n.type !== 'table').map((n) => mdText(n)).join('\n');
      if (!nonTableText.includes('前置条件与不变式')) {
        fail('MOD_FIELD_MISSING', where, '缺少「前置条件与不变式」说明', '每个 MOD-xxx 小节必须包含「前置条件与不变式」与「处理规则」表');
      }

      const tablesInMod = bodyNodes.filter((n) => n.type === 'table').map((n) => ({ node: n, ...parseTable(n) }));
      const ruleTable = tablesInMod.find((t) => t.cols[0] === '步骤/分支');
      if (!ruleTable) {
        fail('RULE_TABLE_MISSING', where, '缺少「处理规则」表格', '在 MOD-xxx 小节中写出以「步骤/分支」为首列的「处理规则」表');
      } else {
        totalSteps += ruleTable.rows.length;
        for (const col of ['步骤/分支', '处理内容', '输入', '输出']) {
          if (!ruleTable.cols.includes(col)) fail('COLUMN_MISSING', `${where}「处理规则」表`, `表格缺少「${col}」列`, '处理规则表头必须包含：步骤/分支、处理内容、输入、输出、校验/约束');
        }
        if (!ruleTable.cols.some((c) => c.startsWith('校验/约束'))) {
          fail('COLUMN_MISSING', `${where}「处理规则」表`, '表格缺少「校验/约束」列', '处理规则表头第 5 列必须为「校验/约束」');
        }
        if (!ruleTable.rows.length) {
          fail('ROW_MISSING', `${where}「处理规则」表`, '「处理规则」表格没有数据行', '至少写出 1 条处理步骤或分支规则');
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    mode: 'check',
    unit: unitId ?? specUnitId(resolvedSpec),
    ...(basePath ? { base: basePath } : {}),
    stats: {
      mods: modIds.size,
      entries: totalEntries,
      constraints: totalConstraints,
      steps: totalSteps,
      rules: new Set(resolved.refs.filter((r) => r.key).map((r) => r.key)).size,
    },
    errors,
    written: false,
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
    console.log(JSON.stringify({ ok: false, unit: '', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: '用法：node check-module-format.mjs <实现单元目录>；或 --spec <spec.md>' }], written: false }, null, 2));
    process.exit(1);
  }
  const report = await checkModuleSpec({ unitDir: unitArg, specPath: specArg });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
