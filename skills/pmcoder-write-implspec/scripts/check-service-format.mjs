import { readFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdText } from 'mdast-util-to-string';
import { isDelta, mergeSpec, findBaseSpec } from './merge-unit-spec.mjs';
import { resolveRefs } from './rule-refs.mjs';

// 用法：node check-service-format.mjs <实现单元目录>
//      node check-service-format.mjs --spec <spec.md>
// 读取服务单元 <目录>/spec.md，核对三章结构、概述字段、容错表、SVC-xxx 小节与表格，以及全文的规则引用（一律写成「变更名:CAP-x/BR-yy」，须能在该变更的 proposal.md 中找到）
// spec.md 是增量规范时，先与主规范 specs/features/*/units/<目录名>/spec.md 合并，核对基于合并结果
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1
const RE = {
  svcId: /\(ID:\s*(SVC-\d+)\)/,
};

const SEC = { '1': '服务概述', '2': '触发、调度与全局容错', '3': '核心业务逻辑' };
const sec = (num) => `spec.md 第 ${num} 章「${SEC[num]}」`;

export async function checkServiceSpec({ unitDir, specPath }) {
  const resolvedSpec = specPath ? path.resolve(specPath) : path.join(path.resolve(unitDir), 'spec.md');
  const resolvedUnitDir = path.dirname(resolvedSpec);

  const errors = [];
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });

  if (!existsSync(resolvedSpec)) {
    return { ok: false, unit: path.basename(resolvedUnitDir), errors: [{ code: 'FILE_MISSING', where: resolvedSpec, message: '文件不存在', fix: '先按 templates/impl.md 的 service 块写出 spec.md' }], written: false };
  }

  let md = await readFile(resolvedSpec, 'utf8');
  let basePath = '';
  if (isDelta(md)) {
    const hits = await findBaseSpec(resolvedUnitDir, path.basename(resolvedUnitDir));
    const merged = hits.length === 1 ? mergeSpec(await readFile(hits[0], 'utf8'), md) : null;
    if (!merged?.ok) {
      const errs = merged?.errors ?? [{ code: hits.length > 1 ? 'BASE_AMBIGUOUS' : 'BASE_NOT_FOUND', where: hits.join('、') || `specs/features/*/units/${path.basename(resolvedUnitDir)}/spec.md`, message: hits.length > 1 ? '多个功能模块下有同名实现单元' : '找不到增量规范的基准', fix: '尚未上线的实现单元写完整规范，标题不加（增量）；已上线的单元确认主规范中存在 units/{unit-id}/spec.md' }];
      return { ok: false, mode: 'delta-merge', unit: path.basename(resolvedUnitDir), base: hits[0] ?? '', errors: errs, written: false };
    }
    basePath = hits[0];
    md = merged.md;
  }

  const mdTree = unified().use(remarkParse).use(remarkGfm).parse(md);

  function section(num) {
    const head = new RegExp(`^${num}[.\\s]`);
    const kids = mdTree.children;
    const start = kids.findIndex((n) => n.type === 'heading' && n.depth === 2 && head.test(mdText(n).trim()));
    if (start < 0) {
      fail('SECTION_MISSING', sec(num), `找不到以「## ${num}」开头的「${SEC[num]}」标题`, '按 templates/impl.md 的 service 块补齐章节标题，标题编号必须保留');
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

// 第 1 章：服务概述
const sec1 = section('1');
if (sec1.length) {
  const text1 = sec1.map((n) => mdText(n)).join('\n');
  for (const field of ['服务职责', '服务类型', '关联实现单元 ID', '关联上游能力']) {
    if (!text1.includes(field)) {
      fail('OVERVIEW_FIELD_MISSING', sec('1'), `缺少「${field}」项`, '按 templates/impl.md 的 service 块第 1 章补齐：服务职责、服务类型、关联实现单元 ID、关联上游能力');
    }
  }
}

// 第 2 章：触发、调度与全局容错
const sec2 = section('2');
if (sec2.length) {
  const tNode = sec2.find((n) => n.type === 'table');
  if (!tNode) {
    fail('TABLE_MISSING', sec('2'), '缺少容错规则表格', '按 templates/impl.md 的 service 块第 2 章写出「属性 | 规则与参数」表格');
  } else {
    const { cols, rows } = parseTable(tNode);
    for (const col of ['属性', '规则与参数']) {
      if (!cols.includes(col)) fail('COLUMN_MISSING', sec('2'), `表格缺少「${col}」列`, '表头必须为：属性 | 规则与参数');
    }
    const rowKeys = new Set(rows.map((r) => r.key));
    for (const prop of ['触发与调度', '并发与互斥锁', '超时与重试策略', '幂等与补偿原则']) {
      if (!rowKeys.has(prop)) fail('ROW_MISSING', sec('2'), `表格缺少「${prop}」行`, '第 2 章表格必须包含：触发与调度、并发与互斥锁、超时与重试策略、幂等与补偿原则');
    }
  }
}

// 第 3 章：核心业务逻辑
const sec3 = section('3');
const svcIds = new Set();
let totalSteps = 0;
let totalCaps = 0;
if (sec3.length) {
  const h3Indices = sec3.map((n, i) => (n.type === 'heading' && n.depth === 3 ? i : -1)).filter((i) => i >= 0);
  if (!h3Indices.length) {
    fail('SVC_SECTION_MISSING', sec('3'), '没有找到任何三级业务逻辑子章节', '在「核心业务逻辑」章按「### 3.1 {业务逻辑名称} (ID: SVC-001)」格式写出业务逻辑小节');
  }
  for (let idx = 0; idx < h3Indices.length; idx++) {
    const startIdx = h3Indices[idx];
    const endIdx = idx + 1 < h3Indices.length ? h3Indices[idx + 1] : sec3.length;
    const headingText = mdText(sec3[startIdx]).trim();
    const bodyNodes = sec3.slice(startIdx + 1, endIdx);
    const idMatch = headingText.match(RE.svcId);
    const svcId = idMatch?.[1] ?? '';
    const where = `spec.md 第 3 章「${headingText}」`;

    if (!svcId) {
      fail('SVC_ID_INVALID', where, '子章节标题缺少合法的 (ID: SVC-xxx) 标记', '标题末尾加上 (ID: SVC-xxx)，例如：### 3.1 库存水位扫描 (ID: SVC-001)');
    } else if (svcIds.has(svcId)) {
      fail('SVC_ID_DUPLICATE', where, `业务逻辑编号 ${svcId} 重复`, '每个业务逻辑小节必须使用唯一的 SVC-xxx 编号');
    } else {
      svcIds.add(svcId);
    }

    const nonTableText = bodyNodes.filter((n) => n.type !== 'table').map((n) => mdText(n)).join('\n');
    for (const field of ['触发条件', '前置条件', '状态变更', '事务边界']) {
      if (!nonTableText.includes(field)) {
        fail('SVC_FIELD_MISSING', where, `缺少「${field}」说明`, '每个 SVC-xxx 小节必须包含：触发条件、前置条件、处理流程表、状态变更、事务边界');
      }
    }

    const tablesInSvc = bodyNodes.filter((n) => n.type === 'table').map((n) => ({ node: n, ...parseTable(n) }));
    const flowTable = tablesInSvc.find((t) => t.cols[0] === '步骤');
    if (!flowTable) {
      fail('FLOW_TABLE_MISSING', where, '缺少「处理流程」表格', '在 SVC-xxx 小节中写出以「步骤」为首列的「处理流程」表');
    } else {
      totalSteps += flowTable.rows.length;
      for (const col of ['步骤', '处理内容', '输入', '输出']) {
        if (!flowTable.cols.includes(col)) fail('COLUMN_MISSING', `${where}「处理流程」表`, `表格缺少「${col}」列`, '处理流程表头必须包含：步骤、处理内容、输入、输出、校验/约束');
      }
      if (!flowTable.cols.some((c) => c.startsWith('校验/约束'))) {
        fail('COLUMN_MISSING', `${where}「处理流程」表`, '表格缺少「校验/约束」列', '处理流程表头第 5 列必须为「校验/约束」（或「校验/约束（含异常分支与变更名:CAP-x/BR-xx 引用）」）');
      }
    }

    const capTable = tablesInSvc.find((t) => t.cols[0] === '能力名称');
    if (capTable) {
      totalCaps += capTable.rows.length;
      for (const col of ['能力名称', '操作类型', '输入概要', '输出概要', '备注']) {
        if (!capTable.cols.includes(col)) fail('COLUMN_MISSING', `${where}「对外能力概要」表`, `表格缺少「${col}」列`, '对外能力概要表头必须为：能力名称 | 操作类型 | 输入概要 | 输出概要 | 备注');
      }
    }
  }
}

  return {
    ok: errors.length === 0,
    mode: 'check',
    unit: path.basename(resolvedUnitDir),
    ...(basePath ? { base: basePath } : {}),
    stats: { svcs: svcIds.size, steps: totalSteps, capabilities: totalCaps, rules: new Set(resolved.refs.filter((r) => r.key).map((r) => r.key)).size },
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
    console.log(JSON.stringify({ ok: false, unit: '', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少实现单元目录参数', fix: '用法：node check-service-format.mjs <实现单元目录>；或 --spec <spec.md>' }], written: false }, null, 2));
    process.exit(1);
  }
  const report = await checkServiceSpec({ unitDir: unitArg, specPath: specArg });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
