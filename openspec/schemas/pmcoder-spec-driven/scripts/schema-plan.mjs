// 核对交付清单与需求单元，按依赖生成并校验当前变更的 OpenSpec 配置。

import { existsSync, globSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parse, parseDocument, stringify } from 'yaml';
import { digest, json, read, save, within } from './files.mjs';
import { findOpenspecDir, proposalRules } from './rule-refs.mjs';
import { markdown } from './task-context.mjs';
import { rows, sections } from './derive.mjs';
import { unitSource } from './impact.mjs';

export function sourceSchema(dir, template) {
  const root = findOpenspecDir(dir);
  if (!root) throw new Error('需要 openspec 下的变更目录');
  const base = parse(read(within(root, 'schemas/pmcoder-spec-driven/schema.yaml')));
  const choices = base.dynamic.proposal.templates;
  if (!choices.includes(template)) throw new Error('需求模板须为 ' + choices.join(' 或 '));
  return base;
}

function deliveryUnits(dir, root, input) {
  const md = read(within(dir, 'proposal.md'));
  const { duplicates } = proposalRules(md);
  if (duplicates.length) throw new Error('重复业务规则 ' + duplicates.join(', '));
  const nodes = markdown.parse(md).children;
  const records = sections(nodes, /^5\.1\s/).flatMap(({ body }) => rows(body)).filter((r) => '实现单元 ID' in r);
  if (!records.length) throw new Error('核对 proposal.md 5.1 实现单元表');
  const modules = new Map();
  for (const f of globSync('specs/features/*/units/*/spec.md', { cwd: root })) {
    const id = path.basename(path.dirname(f));
    if (modules.has(id)) throw new Error('多个模块定义了同名单元 ' + id);
    modules.set(id, f.split(path.sep)[2]);
  }
  const units = new Map();
  for (const row of records) {
    if (row.类型 === '无') continue;
    const id = row['实现单元 ID'];
    const kind = id.match(/^[a-z0-9-]+-(view|service)-[a-z0-9-]+$/)?.[1];
    if (!kind || units.has(id)) throw new Error('单元名称无效或重复 ' + id);
    const output = input.units[id];
    if (!['tasks', 'spec', 'prototype'].includes(output)) throw new Error('核对交付清单中的单元 ' + id);
    if (output === 'prototype' && kind !== 'view') throw new Error('服务单元不能交付页面原型 ' + id);
    units.set(id, { id, kind, output, module: modules.get(id), source: unitSource(nodes, row, dir) });
  }
  for (const id of Object.keys(input.units)) if (!units.has(id)) throw new Error('需求表缺少指定单元 ' + id);
  return [...units.values()];
}

function graph(base, units, input) {
  const nodes = [];
  const groups = new Map();
  const remaining = new Set(input.artifacts);
  if (remaining.size !== input.artifacts.length || input.artifacts.some((f) => typeof f !== 'string' || path.basename(f) !== f)) {
    throw new Error('共享工件必须逐个填写文件名且不可重复');
  }
  for (const { id, generates, requires } of base.artifacts) {
    const rule = base.dynamic[id];
    const deps = requires.flatMap((key) => {
      if (!groups.has(key)) throw new Error('前置工件必须先声明 ' + key);
      return groups.get(key).filter((n) => key !== 'spec' || !rule.specKind || n.kind === rule.specKind).map((n) => n.id);
    });
    if (!deps.length && requires.length) deps.push('proposal');
    const group = [];
    groups.set(id, group);
    function add(name, files, review, kind) {
      if (!Array.isArray(review) || !review.length) throw new Error('缺少审核要求 ' + id);
      const first = name.replace(':', '-');
      const artifacts = files.map((file, i) => i ? first + '-' + path.parse(file).name : first);
      group.push({ id: name, kind });
      nodes.push({ id: name, artifacts, files, requires: deps, review });
    }
    if (id === 'spec') {
      for (const unit of units) {
        if (unit.output === 'tasks') continue;
        const folder = 'specs/' + unit.id + '/';
        const visual = unit.output === 'prototype';
        add('spec:' + unit.id, [folder + 'spec.md', ...(visual ? [folder + 'prototype.html'] : [])],
          visual ? [...rule.review, ...rule.prototype.review] : rule.review, unit.kind);
      }
    } else if (id === 'proposal' || id === 'tasks') {
      add(id, [generates], rule.review);
    } else {
      const files = [...remaining].filter((f) => path.matchesGlob(f, generates)).sort();
      for (const f of files) remaining.delete(f);
      if (files.length) add(id, files, rule.review);
    }
  }
  if (remaining.size) throw new Error('未声明的共享工件 ' + [...remaining].join(', '));
  return nodes;
}

// 每个输出单独声明，避免 glob 匹配到一份文件就放行整个阶段。
function compile(base, nodes) {
  const templates = new Map(base.artifacts.map((a) => [a.id, a]));
  const ids = new Map();
  const artifacts = [];
  for (const node of nodes) {
    const source = node.id.split(':')[0];
    const original = templates.get(source);
    for (const [i, generates] of node.files.entries()) {
      const id = node.artifacts[i];
      if (artifacts.some((a) => a.id === id)) throw new Error('工件编号冲突 ' + id);
      const requires = node.requires.flatMap((key) => ids.get(key));
      if (i && source === 'spec') requires.push(node.artifacts[0]);
      const instruction = original.instruction + '\n本节点 ' + node.id + ' 对应 ' + generates +
        '。仅交付 ' + node.files.join('、') + '。';
      artifacts.push({ ...original, id, instruction, generates, requires });
    }
    ids.set(node.id, node.artifacts);
  }
  const specs = artifacts.filter((a) => a.id.startsWith('spec-')).map((a) => a.id);
  const outputs = base.archive.outputs.filter(({ id }) => {
    if (['data-model', 'api', 'ipc'].includes(id)) return artifacts.some((a) => a.generates === id + '.md');
    return true;
  }).map((o) => ({ ...o, requires: [...new Set(o.requires.flatMap((key) =>
    key === 'spec' ? (specs.length ? specs : ['proposal']) : ids.get(key)))] }));
  const { dynamic, ...definition } = base;
  const schema = { ...definition, artifacts, apply: { ...base.apply, requires: artifacts.map((a) => a.id) },
    archive: { ...base.archive, outputs } };
  schema.name = 'pmcoder-auto-' + digest(JSON.stringify(schema)).slice(0, 16);
  return schema;
}

function materialize(dir, baseDir, schema) {
  const destination = within(path.dirname(baseDir), schema.name);
  const file = path.join(destination, 'schema.yaml');
  const text = stringify(schema, { lineWidth: 0 });
  if (!existsSync(destination)) {
    mkdirSync(destination);
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    for (const folder of ['templates', 'scripts']) {
      symlinkSync(path.relative(destination, path.join(baseDir, folder)), path.join(destination, folder), linkType);
    }
    save(file, text, null);
  } else if (read(file) !== text || ['templates', 'scripts'].some((folder) =>
    realpathSync(path.join(destination, folder)) !== realpathSync(path.join(baseDir, folder)))) {
    throw new Error('同名配置内容冲突 ' + destination);
  }
  const validation = JSON.parse(execFileSync('openspec', ['schema', 'validate', schema.name, '--json'],
    { cwd: path.dirname(findOpenspecDir(dir)), encoding: 'utf8' }));
  if (!validation.valid || realpathSync(validation.path) !== realpathSync(destination)) throw new Error('校验生成配置失败 ' + schema.name);
  return schema;
}

export function gcSchemas(root) {
  const referenced = new Set();
  for (const rel of globSync('{changes,changes/archive}/*/.openspec.yaml', { cwd: root })) {
    const meta = parse(read(within(root, rel)));
    if (typeof meta?.schema === 'string') referenced.add(meta.schema);
  }
  const removed = [];
  for (const rel of globSync('schemas/pmcoder-auto-*', { cwd: root })) {
    const name = path.basename(rel);
    if (!/^pmcoder-auto-[a-f0-9]{16}$/.test(name) || referenced.has(name)) continue;
    rmSync(within(root, rel), { recursive: true, force: true });
    removed.push(name);
  }
  return removed;
}

export function statusFor(dir, schema) {
  const status = JSON.parse(execFileSync('openspec', ['status', '--change', path.basename(dir), '--json'],
    { cwd: path.dirname(findOpenspecDir(dir)), encoding: 'utf8' }));
  if (realpathSync(status.changeRoot) !== realpathSync(dir) || status.schemaName !== schema.name) {
    throw new Error('OpenSpec 返回的变更目录或配置不一致');
  }
  return status;
}

export function binding(dir, write = false) {
  const root = findOpenspecDir(dir);
  if (!root || path.dirname(realpathSync(dir)) !== realpathSync(path.join(root, 'changes'))) throw new Error('仅支持活跃变更');
  const file = within(dir, '.openspec.yaml');
  const original = read(file);
  const doc = parseDocument(original);
  if (doc.errors.length) throw doc.errors[0];
  const current = doc.get('schema');
  const input = json(within(dir, 'pmcoder.json'));
  const base = sourceSchema(dir, input.template);
  if (doc.has('preset') || doc.has('archive_state') ||
      (current !== base.name && !/^pmcoder-auto-[a-f0-9]{16}$/.test(current))) throw new Error('保留当前工作流 ' + current);
  if (!input.units || typeof input.units !== 'object' || Array.isArray(input.units) || !Array.isArray(input.artifacts)) {
    return { ok: false, phase: 'planning', fix: '根据已确认的需求在 pmcoder.json 中补齐 units 和 artifacts 交付清单' };
  }
  const units = deliveryUnits(dir, root, input);
  const nodes = graph(base, units, input);
  for (const f of ['api.md', 'ipc.md', 'data-model.md', 'testcase.md']) {
    if (existsSync(within(dir, f)) && !input.artifacts.includes(f)) throw new Error('现有工件与交付清单冲突 ' + f);
  }
  nodes.find((n) => n.id === 'proposal').template = input.template;
  base.artifacts.find((a) => a.id === 'proposal').instruction += '本次使用 `--template ' + input.template + '`。\n';
  const schema = compile(base, nodes);
  const pending = current !== schema.name;
  if (write && pending) {
    materialize(dir, within(root, 'schemas/' + base.name), schema);
    doc.set('schema', schema.name);
    save(file, doc.toString(), original);
    gcSchemas(root);
  } else if (!pending) {
    const bound = within(root, 'schemas/' + current + '/schema.yaml');
    if (read(bound) !== stringify(schema, { lineWidth: 0 })) throw new Error('生成配置与来源不一致 ' + current);
  }
  return { ok: true, written: write && pending, pending: pending && !write, schema, nodes, units, input, base };
}
