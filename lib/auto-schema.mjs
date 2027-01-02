import { readFileSync } from 'node:fs';
import picomatch from 'picomatch';
import { parse } from 'yaml';
import { z } from 'zod';
import { autoArtifact, binding, presets, projectConfig, readArtifacts, schemaName, validatePolicy } from './lifecycle.mjs';
import { projectSkillLocations } from './hosts.mjs';
import { fail, inside, scan } from './project.mjs';
import { normalizedDigest, updateFields } from './change-file.mjs';
import { artifactRegistry } from './skills.mjs';

const text = z.string().trim().min(1);
const required = z.array(schemaName).min(1);
export const autoConfig = z.strictObject({
  required: z.array(schemaName).default([]),
  rules: z.array(z.union([
    z.strictObject({ when: text, require: required }),
    z.strictObject({ paths: z.array(text).min(1), require: required }),
  ])).default([]),
});
const provider = binding.omit({ required: true, requires: true, after: true }).extend({ source: text.optional() });
const registry = z.record(schemaName, z.union([provider, z.array(provider).min(2)]));
const decisions = z.record(text, z.strictObject({ applies: z.boolean(), reason: text }));
const selection = autoArtifact.partial({ output: true, required: true, deps: true }).extend({
  requires: binding.shape.requires, after: binding.shape.after,
});
const definition = z.strictObject({
  artifacts: z.record(schemaName, selection).refine(items => Object.keys(items).length > 0, '至少声明一项产物'),
  decisions: decisions.default({}),
});

export function autoContext(root) {
  return { presets: presets(root), registry: registry.parse(artifactRegistry(root, projectSkillLocations)), constraints: constraintsFor(root) };
}

function chooseProvider(entry, available) {
  const { type, source, skill } = entry;
  if (!type) {
    if (source) fail('SCHEMA', source, '指定 source 时同时填写 type');
    return;
  }
  if (!Object.hasOwn(available, type)) fail('ARTIFACT_ID', type, '从 registry 选择类型，自定义产物直接填写 output');
  const candidates = [available[type]].flat();
  const matches = candidates.filter(item => source ? item.source === source : candidates.length === 1 || item.skill === skill);
  if (matches.length !== 1) fail('ARTIFACT_SOURCE', type, '由 Agent 从 registry 候选中选择 source：' + candidates.map(item => item.source).join('、'));
  return matches[0];
}

function compile(dir, draft, available, current) {
  const policy = Object.create(null);
  for (const [id, entry] of Object.entries(draft.artifacts)) {
    const { type, unit, deps, requires, after, ...fields } = entry;
    if (deps && (requires || after)) fail('SCHEMA', id, '选择 deps 文件路径或 requires、after 产物 ID 其中一种写法');
    const prior = Object.hasOwn(current, id) ? current[id] : undefined;
    const reuse = prior && type && type === prior.type && unit === prior.unit &&
      (entry.source ? entry.source === prior.source : !entry.skill || entry.skill === prior.skill);
    const provider = reuse ? prior : chooseProvider(entry, available);
    const { when, ...defaults } = provider ?? {};
    const item = { ...defaults, ...fields, required: true };
    if (type) item.type = type;
    if (!item.output) fail('SCHEMA', id, '填写 output 或指定注册类型 type');
    if (unit) {
      if (item.output.includes('{unit-id}')) item.output = item.output.replaceAll('{unit-id}', unit);
      else if (prior?.unit !== unit || item.output !== prior.output) fail('SCHEMA', id, 'unit 对应含 {unit-id} 的路径');
      item.unit = unit;
    }
    const bound = unit && provider ? provider.output.replaceAll('{unit-id}', unit) : provider?.output;
    if (provider?.validate && (bound !== item.output || provider.validate.tool !== item.validate.tool)) {
      fail('SCHEMA', id, '保留注册类型的校验器及其对应的路径');
    }
    policy[id] = { ...item, deps, requires, after };
  }
  const graph = validatePolicy(dir, policy);
  const paths = new Map(graph.items.map(item => [item.file, item.requires]));
  return Object.fromEntries(Object.entries(policy).map(([id, { requires, after, ...item }]) =>
    [id, { ...item, deps: paths.get(item.output) }]));
}

function violations(project, change, draft, constraints) {
  const errors = [];
  const require = new Set(constraints.required);
  const conditions = new Set();
  let paths;
  for (const rule of constraints.rules) {
    if (rule.when) {
      conditions.add(rule.when);
      const decision = Object.hasOwn(draft.decisions ?? {}, rule.when) && draft.decisions[rule.when];
      if (!decision) errors.push({ code: 'SCHEMA_DECISION', message: rule.when, fix: '在 decisions 中填写 applies 和 reason' });
      if (!decision?.applies) continue;
    } else {
      if (!paths) {
        paths = scan(project, change.start).changed;
        if (change.base) paths = paths.concat(scan(project, change.base).changed);
        paths = paths.filter(file => !file.startsWith('truss/changes/'));
      }
      const matches = picomatch(rule.paths, { dot: true, nonegate: true });
      if (!paths.some(file => matches(file))) continue;
    }
    for (const id of rule.require) require.add(id);
  }
  for (const key of Object.keys(draft.decisions ?? {})) {
    if (!conditions.has(key)) errors.push({ code: 'SCHEMA_DECISION', message: key, fix: '使用项目 auto.rules 中的 when 原文' });
  }
  const included = new Set(Object.values(draft.artifacts).map(item => item.type));
  for (const id of require) {
    if (!included.has(id)) errors.push({ code: 'ARTIFACT_REQUIRED', message: id, fix: '用 change schema 补齐项目要求的产物类型' });
  }
  return errors;
}

function revision({ artifacts, decisions }) {
  return normalizedDigest({ artifacts, decisions });
}

export function autoConstraints(project, change) {
  const { artifacts } = change;
  if (!Object.keys(artifacts).length) {
    if (change.archived) fail('SCHEMA_REQUIRED', change.name, '恢复归档中的产物快照');
    return { schemaErrors: [{ code: 'SCHEMA_REQUIRED', message: change.name, fix: '用 change schema <name> --file <文件> 定义产物' }] };
  }
  const saved = { artifacts, decisions: decisions.optional().parse(change.decisions) };
  const schemaErrors = change.archived ? [] : violations(project, change, saved, constraintsFor(project.root));
  return { decisions: saved.decisions, schemaErrors, schemaRevision: revision(saved) };
}

function constraintsFor(root) {
  return autoConfig.parse(projectConfig(root).document.toJS()?.auto ?? {});
}

export function defineAuto(project, change, options) {
  if (change.schema !== 'auto') fail('SCHEMA', change.name, '选择 Auto 变更，命名模板通过 change scope 调整');
  if (change.archived || change.publishing) fail('READ_ONLY', change.name, '仅可调整进行中且尚未发布的变更');
  const current = readArtifacts(change);
  const { schemaRevision } = autoConstraints(project, { ...change, artifacts: current });
  if (options.revision !== schemaRevision) fail('CONFLICT', change.name, '重读 change show，合并决定后提供 --revision <schemaRevision>');
  const dir = inside(project.root, change.dir);
  const draft = definition.parse(parse(readFileSync(options.file, 'utf8')));
  const context = autoContext(project.root);
  const artifacts = compile(dir, draft, context.registry, current);
  const saved = { artifacts, decisions: Object.keys(draft.decisions).length ? draft.decisions : undefined };
  const errors = violations(project, change, saved, context.constraints);
  if (errors.length) return { ok: false, completed: [], errors };
  updateFields(change.file, saved);
  return { name: change.name, schema: change.schema, schemaRevision: revision(saved), ...saved };
}
