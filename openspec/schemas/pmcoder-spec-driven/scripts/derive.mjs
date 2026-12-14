// 从规约明细生成 ER 图、接口总览和测试统计，支持校验与写回。

import { globSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toString as text } from 'mdast-util-to-string';
import { markdownTable } from 'markdown-table';
import { markdown } from './task-context.mjs';
import { run, save, replaceNodes } from './files.mjs';
import { findOpenspecDir } from './rule-refs.mjs';

export const table = (rows) => markdownTable(rows.map((row) => row.map((s) => String(s).replaceAll('|', '\\|'))));

export function rows(nodes) {
  return nodes.filter((n) => n.type === 'table').flatMap((n) => {
    const [head, ...body] = n.children;
    return body.map((row) => Object.fromEntries(head.children.map((key, i) =>
      [text(key).trim(), row.children[i] ? text(row.children[i]).trim() : ''])));
  });
}

export function sections(nodes, pattern) {
  const matches = [];
  for (const [i, n] of nodes.entries()) {
    if (n.type !== 'heading') continue;
    const match = text(n).trim().match(pattern);
    if (!match) continue;
    const end = nodes.findIndex((m, j) => j > i && m.type === 'heading' && m.depth <= n.depth);
    matches.push({ match, body: nodes.slice(i + 1, end < 0 ? nodes.length : end), line: n.position.start.line });
  }
  return matches;
}

function unique(map, id, value) {
  if (!id || map.has(id)) throw new Error('缺失或重复定义 ' + id);
  map.set(id, value);
}

const types = {
  FT: ['功能测试', '场景主流程'], ET: ['异常测试', '场景异常分支'],
  ST: ['状态测试', '组件状态分支'], BT: ['边界测试', '字段约束边界'], IT: ['集成测试', '服务集成验证'],
};

// 明细是计数依据。既有文档里的优先级、来源允许只写在规划表。
export function testSummary(source) {
  const nodes = markdown.parse(source).children;
  const plan = new Map();
  for (const row of rows(nodes)) if ('TC-ID' in row) unique(plan, row['TC-ID'], row);
  const cases = new Map();
  const details = sections(nodes, /^(TC-[\w.-]+)\s*[:：]?\s*(.*)$/);
  for (const { match: [, id, title], body } of details) {
    const type = id.match(/^TC-(?:\d+\.(FT|ET)|(ST|BT|IT))\.\d+$/);
    if (!type || !title || !body.some((n) => n.type === 'table')) throw new Error('核对用例编号、标题和明细 ' + id);
    const attrs = new Map(rows(body).filter((r) => r.属性).map((r) => [r.属性, r.值]));
    for (const list of body.filter((n) => n.type === 'list')) {
      for (const item of list.children) {
        const entry = text(item).match(/^([^：:\n]+)[：:]\s*(.+)/);
        if (entry && !attrs.has(entry[1].trim())) attrs.set(entry[1].trim(), entry[2].trim());
      }
    }
    const existing = plan.get(id);
    const priority = attrs.get('优先级') ?? existing?.优先级;
    const fallbackOrigin = ['关联页面', '关联组件', '关联服务', '关联 API'].map((k) => attrs.get(k)).filter(Boolean).join(' / ');
    const origin = attrs.get('关联场景/来源') ?? existing?.['关联场景/来源'] ?? (fallbackOrigin || undefined);
    if (!/^P[012]$/.test(priority) || !origin || (attrs.has('用例ID') && attrs.get('用例ID') !== id)) {
      throw new Error('核对用例 ID、优先级和来源 ' + id);
    }
    unique(cases, id, { id, type: type[1] ?? type[2], title: existing?.测试点 || title, priority, origin });
  }
  for (const id of plan.keys()) if (!cases.has(id)) throw new Error('缺少用例明细 ' + id);
  if (!cases.size) throw new Error('未找到用例明细');
  const all = [...cases.values()];
  const stats = [['类型', '数量']];
  const coverage = [['测试类型', '用例数量', '关联来源', '覆盖范围']];
  for (const [type, [name, range]] of Object.entries(types)) {
    const group = all.filter((c) => c.type === type);
    if (!group.length) continue;
    stats.push([name + ' (' + type + ')', group.length]);
    coverage.push([type + ' (' + name + ')', group.length, [...new Set(group.map((c) => c.origin))].join('、'), range]);
  }
  stats.push(['**总计**', all.length]);
  return { ok: true, ids: [...cases.keys()], summary: table([['TC-ID', '测试点', '优先级', '关联场景/来源'],
    ...all.map((c) => [c.id, c.title, c.priority, c.origin])]), stats: table(stats), coverage: table(coverage) };
}

export function apiSummary(source, base) {
  const nodes = markdown.parse(source).children;
  const definitions = new Map();
  const existing = new Map();
  if (base) for (const r of rows(markdown.parse(base).children)) {
    if (r.编号?.startsWith('API-')) unique(existing, r.编号, r.接口);
  }
  const codes = new Set(rows(nodes).filter((r) => r.含义).map((r) => r.code));
  for (const { match: [, id, endpoint], body } of sections(nodes, /^(API-\d+)\s+(.+)$/)) {
    const attrs = new Map();
    for (const list of body.filter((n) => n.type === 'list')) for (const item of list.children) {
      const entry = text(item).match(/^([^：:\n]+)[：:]\s*(.+)/);
      if (entry) attrs.set(entry[1], entry[2]);
    }
    const type = attrs.get('类型')?.match(/^(Query|Command|Event)\b/)?.[1];
    const preload = attrs.get('preload 暴露') ?? attrs.get('preload 订阅');
    const access = attrs.get('认证') ?? (preload && (/^否/.test(preload) ? '否' : '是'));
    const caller = attrs.get('调用方') ?? attrs.get('订阅方');
    const purpose = attrs.get('用途') ?? attrs.get('调用语义') ?? attrs.get('触发条件');
    if (!type || !access || !caller || !purpose) throw new Error(id + ' 缺少类型、访问控制、调用方或用途');
    if (existing.has(id) && existing.get(id) !== endpoint) throw new Error(id + ' 与模块已有接口冲突');
    for (const r of rows(body)) if (r.code && r.触发条件 && !codes.has(r.code)) throw new Error(id + ' 未声明错误码 ' + r.code);
    unique(definitions, id, [id, '`' + endpoint + '`', type, purpose, access, caller]);
  }
  if (!definitions.size) throw new Error('未找到 API 编号及接口定义');
  return { ok: true, ids: [...definitions.keys()], summary: table([['编号', '接口', '类型', '用途', '访问控制', '调用方'], ...definitions.values()]) };
}

export function dictionary(nodes) {
  const entities = new Map();
  const archive = sections(nodes, /^实体定义$/)[0];
  const entries = archive ? sections(archive.body, /^([A-Za-z_]\w*)/) : sections(nodes, /^2\.\d+\s+([A-Za-z_]\w*)/);
  for (const { match: [, entity], body } of entries) {
    const fields = new Map();
    for (const row of rows(body)) {
      if ('字段名' in row) unique(fields, row.字段名, row);
      else if (archive && '字段' in row && '约束' in row) unique(fields, row.字段, row);
    }
    if (!fields.size) throw new Error(entity + ' 缺少字段定义');
    unique(entities, entity, fields);
  }
  return entities;
}

export function erDiagram(source, base) {
  const nodes = markdown.parse(source).children;
  const entities = dictionary(nodes);
  if (!entities.size) throw new Error('未找到数据字典，请核实实体定义');
  const known = new Map();
  const byModule = new Map();
  const baseItems = !base ? [] : Array.isArray(base) ? base : [base];
  for (const item of baseItems) {
    const md = typeof item === 'string' ? item : item.source;
    const mod = typeof item === 'string' ? null : item.module;
    for (const [name, fields] of dictionary(markdown.parse(md).children)) {
      known.set(name, fields);
      if (mod) byModule.set(mod + '.' + name, fields);
    }
  }
  for (const [name, fields] of entities) known.set(name, fields);
  const diagram = ['erDiagram'];
  const quote = (s) => '"' + s.replaceAll('"', '&quot;') + '"';
  for (const r of rows(nodes)) if ('主实体' in r) {
    if (!known.has(r.主实体) || !known.has(r.从实体)) throw new Error('未定义关系端点 ' + r.主实体 + ' / ' + r.从实体);
    const relation = r.关系.match(/(?:\|\||\|o|\}\||\}o)(?:--|\.\.)(?:\|\||o\||\|\{|o\{)/)?.[0];
    if (!relation) throw new Error('关系列需明确 Mermaid 两端基数 ' + r.关系);
    diagram.push('    ' + r.主实体 + ' ' + relation + ' ' + r.从实体 + ' : ' + quote(r.业务说明));
  }
  for (const [entity, fields] of entities) {
    diagram.push('    ' + entity + ' {');
    for (const [name, row] of fields) {
      const keys = row.约束.match(/\b(PK|FK|UK)\b/g) ?? [];
      if (keys.includes('FK')) {
        const target = row.约束.match(/(?:^|[^\w.])(?:([a-z0-9-]+)\.)?(\w+)\.(\w+)\b/);
        const scoped = target?.[1] ? (byModule.get(target[1] + '.' + target[2]) ?? known.get(target[2])) : target && known.get(target[2]);
        if (!target || !scoped?.has(target[3])) throw new Error(entity + '.' + name + ' 外键目标待核实 ' + row.约束);
      }
      if (!/^\w+$/.test(name) || !row.类型) throw new Error('核实字段名和类型 ' + entity + '.' + name);
      const type = row.类型.replace(/[^\w()[\]-]/g, '_');
      const note = type === row.类型 ? row.描述 : row.类型 + ' ' + row.描述;
      diagram.push('        ' + [type, name, keys.join(', '), quote(note)].filter(Boolean).join(' '));
    }
    diagram.push('    }');
  }
  return { ok: true, entities: [...entities.keys()], diagram: diagram.join('\n') };
}

export function derive(step, file, base, mode) {
  const action = new Map([['tests', testSummary], ['api', apiSummary], ['er', erDiagram]]).get(step);
  if (!action || ![undefined, '--write', '--check'].includes(mode)) throw new Error('需要 tests、api 或 er 和可选 --write / --check');
  const source = readFileSync(file, 'utf8');
  let baseInput = base ? readFileSync(base, 'utf8') : null;
  if (step === 'er') {
    const root = findOpenspecDir(file);
    const scanned = root ? globSync('specs/features/*/data-model.md', { cwd: root }).sort().map((rel) => ({
      module: rel.split(path.sep)[2],
      source: readFileSync(path.join(root, rel), 'utf8'),
    })) : [];
    if (baseInput) scanned.push({ module: null, source: baseInput });
    baseInput = scanned.length ? scanned : null;
  }
  const result = action(source, baseInput);
  if (!mode) return result;
  const nodes = markdown.parse(source).children;
  const edits = [];
  function replace(heading, value, match) {
    const targets = sections(nodes, heading).flatMap(({ body }) => body.filter(match));
    if (targets.length !== 1) throw new Error('按模板保留唯一的生成区域 ' + heading);
    edits.push([targets[0], value]);
  }
  const column = (name) => (n) => n.type === 'table' && text(n.children[0].children[0]).trim() === name;
  if (step === 'er') {
    replace(/ER 关系图/, '~~~mermaid\n' + result.diagram + '\n~~~', (n) => n.type === 'code' && n.lang === 'mermaid');
    const info = sections(nodes, /^文档信息$/).flatMap(({ body }) => body.filter((n) => n.type === 'list')
      .flatMap((n) => n.children.filter((i) => text(i).startsWith('实体总数'))));
    if (info.length !== 1) throw new Error('核对文档信息中的实体总数');
    edits.push([info[0], '- **实体总数：** ' + result.entities.length + ' 个']);
  } else if (step === 'api') replace(/^接口总览$/, result.summary, column('编号'));
  else {
    replace(/^测试规划总表$/, result.summary, column('TC-ID'));
    replace(/^统计概览$/, result.stats, column('类型'));
    replace(/^测试覆盖概览$/, result.coverage, column('测试类型'));
  }
  const output = replaceNodes(source, edits);
  const changed = source !== output;
  if (mode === '--check' && changed) return { ok: false, file, fix: '重新运行 --write 更新派生区域' };
  return { ok: true, file, count: (result.ids ?? result.entities).length, written: changed && save(file, output, source) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , step, file, ...args] = process.argv;
  const mode = args.at(-1)?.startsWith('--') ? args.pop() : undefined;
  await run(step, () => {
    if (args.length > 1) throw new Error('只接受一份基准文件');
    return derive(step, file, args[0], mode);
  });
}
