// 比较需求变更，沿引用追踪受影响的规范、用例、任务和代码文件。

import { existsSync, globSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { changeName, findOpenspecDir, proposalRules, resolveRefs, scanRefs } from './rule-refs.mjs';
import { isDelta, mergeSpec } from './merge-unit-spec.mjs';
import { markdown } from './task-context.mjs';
import { parsePlan } from './task-plan.mjs';
import { rows, sections, dictionary } from './derive.mjs';
import { digest, read, readState, run } from './files.mjs';
import { toString as text } from 'mdast-util-to-string';

const parse = (s) => markdown.parse(s).children;
const distinct = (values) => [...new Set(values)];
const unitTable = (n) => n.type === 'table' && n.children[0].children.some((c) => text(c).trim() === '实现单元 ID');

// 单元只跟踪自己的 5.1 行、引用的能力和共享约束。来源不明时复核整份需求。
export function unitSource(nodes, row, dir) {
  const selected = new Set(row.需求来源?.match(/CAP-\d+/g));
  if (!selected.size) return null;
  const spec = path.join(dir, 'specs', row['实现单元 ID'], 'spec.md');
  if (existsSync(spec)) {
    const md = read(spec);
    for (const ref of scanRefs(markdown.parse(md), md)) {
      if (!ref.prefix || ref.prefix === changeName(path.basename(dir))) selected.add(ref.local.split('/')[0]);
    }
  }
  const tables = new Set(sections(nodes, /^5\.1\s/).flatMap(({ body }) => body.filter(unitTable)));
  let exclude = false;
  const content = nodes.filter((n) => {
    if (n.type === 'heading' && n.depth <= 3) {
      const cap = text(n).match(/^(CAP-\d+)\b/)?.[1];
      exclude = !!cap && !selected.has(cap);
    }
    return !exclude;
  }).map((n) => tables.has(n) ? row : n);
  return digest(JSON.stringify(content, (key, value) => key === 'position' ? undefined : value));
}

function proposal(source) {
  const { anchors, rules, duplicates } = proposalRules(source);
  const facts = new Map([...anchors, ...rules]);
  const nodes = parse(source);
  const enums = new Map();
  for (const { match, body } of sections(nodes, /^(?:3\.\d+|5\.[1345])\s+.+/)) {
    const shared = body.filter((n) => {
      if (!/^5\.1\s/.test(match[0]) || !unitTable(n)) return true;
      for (const row of rows([n])) facts.set('5.1/' + row['实现单元 ID'], JSON.stringify(row));
      return false;
    });
    facts.set(match[0], shared.map((n) => source.slice(n.position.start.offset, n.position.end.offset)).join('\n'));
    const states = rows(body).filter((r) => r.状态标识).map((r) => r.状态标识);
    const entity = match[0].match(/[A-Z]\w*/)?.[0];
    if (states.length && entity) enums.set(entity, states);
  }
  const fields = new Map();
  const units = new Map();
  for (const r of rows(nodes)) {
    if (r['实现单元 ID'] && r.类型 !== '无') units.set(r['实现单元 ID'], r.需求来源);
    const name = r['实体（含英文名）']?.match(/[A-Z]\w*/)?.[0];
    if (name) fields.set(name, r['核心业务字段（标准英文标识）']?.match(/[a-zA-Z_]\w*/g) ?? []);
  }
  return { facts, fields, units, enums, duplicates };
}

function differences(before, current, name) {
  return distinct([...before.keys(), ...current.keys()]).filter((k) => before.get(k) !== current.get(k)).map((k) => ({
    key: k.startsWith('CAP-') ? name + ':' + k : k, before: before.get(k) ?? null, after: current.get(k) ?? null,
  }));
}

export function impact(dir, baselines = {}, direct = []) {
  dir = realpathSync(dir);
  const root = findOpenspecDir(dir);
  const name = changeName(path.basename(dir));
  const source = proposal(read(path.join(dir, 'proposal.md')));
  const errors = [], unknown = [], units = [], services = new Map(), documents = new Map();
  const error = (code, where, message, fix) => errors.push({ code, where, message, fix });
  for (const id of source.duplicates) error('DUPLICATE', 'proposal.md', id, '保证同一变更内的编号唯一');
  const base = new Map();
  for (const file of globSync('features/*/units/*/spec.md', { cwd: path.join(root, 'specs') })) {
    const unit = path.basename(path.dirname(file));
    if (base.has(unit)) error('AMBIGUOUS_UNIT', file, unit, '消除主规范中重名的单元');
    base.set(unit, path.join(root, 'specs', file));
  }
  for (const file of globSync('specs/*/spec.md', { cwd: dir }).sort()) {
    const unit = path.basename(path.dirname(file));
    let md = read(path.join(dir, file));
    if (isDelta(md)) {
      if (path.basename(path.dirname(dir)) === 'archive' || !base.has(unit)) {
        unknown.push({ unit, reason: '缺少当时的主规范，只检查增量原文' });
      } else {
        const merged = mergeSpec(read(base.get(unit)), md);
        if (!merged.ok) errors.push(...merged.errors);
        else md = merged.md;
      }
    }
    documents.set(unit, { md, file, nodes: parse(md) });
  }
  for (const unit of source.units.keys()) if (!documents.has(unit) && !direct.includes(unit)) {
    unknown.push({ unit, reason: '核实新增单元或未生成的实现规范' });
  }
  for (const [unit, file] of base) if (unit.includes('-service-') && !documents.has(unit)) {
    documents.set(unit, { file, nodes: parse(read(file)) });
  }
  for (const [unit, doc] of documents) {
    if (!unit.includes('-service-')) continue;
    for (const { match: [, id] } of sections(doc.nodes, /ID[：:]\s*(SVC-\d+)/)) {
      const owners = services.get(id) ?? [];
      if (owners.includes(unit)) error('SVC_DUPLICATE', doc.file, id, '修正单元内重复编号');
      services.set(id, [...owners, unit]);
    }
  }
  const has = (file) => existsSync(path.join(dir, file));
  const load = (file) => read(path.join(dir, file));
  const plan = has('tasks.md') ? parsePlan(load('tasks.md'), true) : null;
  if (plan) errors.push(...plan.errors);
  if (plan) for (const unit of direct) {
    const tasks = [...plan.tasks.values()].filter((t) => t.refs.some((ref) =>
      ref.file === 'proposal.md' && ref.anchor === unit));
    if (!tasks.some((t) => t.verification)) error('UNIT_UNCOVERED', 'tasks.md', unit,
      '补充 proposal.md :: "' + unit + '" 引用和验证方法');
    units.push({ unit, tasks: tasks.map((t) => t.id), files: distinct(tasks.flatMap((t) => t.files)) });
  }
  const tests = has('testcase.md') ? rows(parse(load('testcase.md'))).filter((r) => r['TC-ID']) : [];
  const dataNodes = has('data-model.md') ? parse(load('data-model.md')) : [];
  const data = dictionary(dataNodes);
  for (const { match: [, entity], body } of sections(dataNodes, /^3\.\d+.*[（(](\w+)\.status[）)]/)) {
    const values = rows(body).map((r) => r.枚举值).filter(Boolean);
    const expected = source.enums.get(entity);
    if (!expected) unknown.push({ entity, reason: '核实状态来源及枚举范围' });
    else if (expected.some((v) => !values.includes(v)) || values.some((v) => !expected.includes(v))) {
      error('ENUM_MISMATCH', 'data-model.md', entity, '核对状态标识 ' + expected.join('、'));
    }
  }
  function field(entity, key, file) {
    const physical = key.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
    if (source.fields.has(entity) && !source.fields.get(entity).includes(key)) {
      unknown.push({ file, field: entity + '.' + key, reason: '未列入核心字段，核实扩展字段或名称变化' });
    }
    if (data.has(entity) && !data.get(entity).has(physical) && !data.get(entity).has(key)) {
      error('FIELD_UNKNOWN', file, entity + '.' + key, '核对完整字典、派生字段或明确列名映射');
    }
    if (!data.has(entity) && !source.fields.has(entity)) unknown.push({ file, field: entity + '.' + key, reason: '无字段来源' });
  }
  for (const file of ['api.md', 'ipc.md'].filter(has)) {
    for (const r of rows(parse(load(file)))) if (r.字段) {
      const pair = r.来源字段?.match(/^(\w+)\.(\w+)$/);
      if (pair) field(pair[1], pair[2], file);
      else if (r.来源字段 !== '—') unknown.push({ file, field: r.字段, reason: '缺少明确来源字段' });
    }
  }
  const state = readState(dir);
  for (const [unit, { md, file, nodes }] of documents) {
    if (md === undefined) continue;
    const { refs, errors: invalid } = resolveRefs({ md, tree: markdown.parse(md), specPath: path.join(dir, file), label: file });
    errors.push(...invalid);
    const scenes = new Set();
    for (const r of rows(nodes)) {
      if (r.画面 && scenes.has(r.画面)) error('SCENE_DUPLICATE', file, r.画面, '修正单元内重复画面');
      if (r.画面) scenes.add(r.画面);
      if (r.实体 && /^\w+$/.test(r.字段)) field(r.实体, r.字段, file);
      for (const [, owner, id] of (r.后端能力 ?? '').matchAll(/(?:([\w-]+-service-[\w-]+)[：:\s]+)?(SVC-\d+)/g)) {
        const options = services.get(id) ?? [];
        if (!options.length || (owner && !options.includes(owner))) error('SVC_UNKNOWN', file, id, '核对服务单元与编号');
        else if (!owner && options.length > 1) error('SVC_AMBIGUOUS', file, id, '注明服务单元 ' + options.join('、'));
      }
    }
    const manual = baselines[unit];
    const baselineText = typeof manual === 'string' ? read(manual) :
      manual?.text ?? state.nodes['spec:' + unit]?.proposalSnapshot ?? state.nodes.proposal?.snapshot ?? null;
    const changes = baselineText !== null ? differences(proposal(baselineText).facts, source.facts, name) : null;
    if (!changes) unknown.push({ unit, reason: '没有已确认的来源版本，整单元复核' });
    const related = changes?.filter(({ key }) => key.startsWith('5.1/') ? key === '5.1/' + unit : !key.startsWith(name + ':') ||
      refs.some((r) => (r.key ?? r.raw).split('/')[0] === key.split('/')[0]) ||
      source.units.get(unit)?.match(/CAP-\d+/g)?.includes(key.split(':')[1].split('/')[0]));
    const cases = tests.filter((r) => !changes || related.some(({ key }) => key.startsWith(name + ':') &&
      new RegExp('(?<![\\w:-])(?:' + RegExp.escape(name) + ':)?' + RegExp.escape(key.slice(name.length + 1)) +
        '(?![\\w-])').test(r['关联场景/来源'] ?? ''))).map((r) => r['TC-ID']);
    const tasks = [...(plan?.tasks.values() ?? [])].filter((t) => t.refs.some((ref) =>
      (ref.file === 'testcase.md' && cases.includes(ref.anchor)) ||
      ((!changes || related.length) && (ref.file === file || ref.file.startsWith(path.dirname(file) + '/')))));
    units.push({ unit, changes, related: related?.map((r) => r.key), cases: distinct([...cases, ...tasks.flatMap((t) =>
      t.refs.filter((r) => r.file === 'testcase.md').map((r) => r.anchor))]), tasks: tasks.map((t) => t.id), files: distinct(tasks.flatMap((t) => t.files)) });
  }
  const reopen = new Set();
  if (plan) {
    for (const item of units) {
      if (!item.related?.length) continue;
      for (const id of item.tasks) if (plan.tasks.get(id)?.done) reopen.add(id);
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of plan.tasks.values()) {
        if (!t.done || reopen.has(t.id)) continue;
        const depTask = t.requires.some((id) => reopen.has(id));
        const depGroup = plan.groups.get(t.group)?.requires.some((g) =>
          plan.groups.get(g)?.members.some((id) => reopen.has(id)));
        if (depTask || depGroup) {
          reopen.add(t.id);
          grew = true;
        }
      }
    }
  }
  return { ok: !errors.length, errors, unknown, units, reopenTasks: [...reopen].sort() };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , dir, ...args] = process.argv;
  await run('impact', () => {
    if (args.length % 2) throw new Error('每个单元 ID 后提供已确认的 proposal.md 路径');
    const baselines = {};
    for (let i = 0; i < args.length; i += 2) baselines[args[i]] = args[i + 1];
    return impact(dir, baselines);
  });
}
