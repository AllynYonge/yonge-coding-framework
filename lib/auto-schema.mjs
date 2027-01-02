import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import picomatch from 'picomatch';
import { parse } from 'yaml';
import { z } from 'zod';
import { binding, presets, projectConfig, schemaName, validatePolicy } from './lifecycle.mjs';
import { projectSkillFolders } from './hosts.mjs';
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
const selection = binding.omit({ required: true, when: true }).partial().extend({
  type: schemaName.optional(),
  source: text.optional(),
  unit: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).optional(),
  reason: text,
  consumer: text,
});
const definition = z.strictObject({
  artifacts: z.record(schemaName, selection).refine(items => Object.keys(items).length > 0, '至少声明一项产物'),
  decisions: z.record(text, z.strictObject({ applies: z.boolean(), reason: text })).default({}),
});
const snapshot = z.strictObject({ definition, registry, files: z.record(text, z.array(text)).optional() });

function persisted({ definition, registry }) {
  return { definition, registry };
}

export function autoContext(root) {
  return { presets: presets(root), registry: registry.parse(artifactRegistry(root, projectSkillFolders)), constraints: constraintsFor(root) };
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

function compile(dir, draft, available) {
  const policy = Object.create(null);
  const selected = Object.create(null);
  for (const [id, entry] of Object.entries(draft.artifacts)) {
    const { type, unit, ...fields } = entry;
    const source = chooseProvider(entry, available);
    if (type) {
      const used = [selected[type] ?? []].flat();
      if (!used.includes(source)) used.push(source);
      selected[type] = used.length === 1 ? used[0] : used;
    }
    const item = { ...source, ...fields, required: true };
    if (!item.output) fail('SCHEMA', id, '填写 output 或指定注册类型 type');
    if (source?.validate && (source.output !== item.output || source.validate.tool !== item.validate.tool)) {
      fail('SCHEMA', id, '保留注册类型的校验器及其对应的路径');
    }
    if (unit) {
      if (!item.output.includes('{unit-id}')) fail('SCHEMA', id, 'unit 对应含 {unit-id} 的路径');
      item.output = item.output.replaceAll('{unit-id}', unit);
    }
    policy[id] = item;
  }
  const files = validatePolicy(dir, policy);
  return { artifactPolicy: { ...policy }, autoSchema: { definition: draft, registry: { ...selected }, files } };
}

function violations(project, change, draft, constraints) {
  const errors = [];
  const require = new Set(constraints.required);
  const conditions = new Set();
  let paths;
  for (const rule of constraints.rules) {
    if (rule.when) {
      conditions.add(rule.when);
      const decision = Object.hasOwn(draft.decisions, rule.when) && draft.decisions[rule.when];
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
  for (const key of Object.keys(draft.decisions)) {
    if (!conditions.has(key)) errors.push({ code: 'SCHEMA_DECISION', message: key, fix: '使用项目 auto.rules 中的 when 原文' });
  }
  const included = new Set(Object.values(draft.artifacts).map(item => item.type));
  for (const id of require) {
    if (!included.has(id)) errors.push({ code: 'ARTIFACT_REQUIRED', message: id, fix: '用 change schema 补齐项目要求的产物类型' });
  }
  return errors;
}

export function readAuto(project, change, strict = false) {
  if (!change.auto) return change;
  const dir = inside(project.root, change.dir);
  if (change.autoSchema === undefined) {
    if (strict || change.archived) fail('SCHEMA_REQUIRED', change.name, '用 change schema <name> --file <文件> 定义产物或恢复快照');
    return change;
  }
  const saved = snapshot.parse(change.autoSchema);
  const resolved = compile(dir, saved.definition, saved.registry);
  if (!isDeepStrictEqual(saved.registry, resolved.autoSchema.registry) ||
      (saved.files && !isDeepStrictEqual(saved.files, resolved.autoSchema.files))) {
    fail('SCHEMA', change.name, '恢复一致的 Auto 快照并通过 change schema 修订');
  }
  const schemaErrors = change.archived ? [] : violations(project, change, saved.definition, constraintsFor(project.root));
  if (strict && schemaErrors.length) {
    const { code, message, fix } = schemaErrors[0];
    fail(code, message, fix);
  }
  return { ...change, ...resolved, schemaErrors, schemaRevision: normalizedDigest(persisted(saved)) };
}

function constraintsFor(root) {
  return autoConfig.parse(projectConfig(root).document.toJS()?.auto ?? {});
}

export function defineAuto(project, change, options) {
  if (!change.auto) fail('SCHEMA', change.name, '选择 Auto 变更，命名模板通过 change scope 调整');
  if (change.archived || change.publishing) fail('READ_ONLY', change.name, '仅可调整进行中且尚未发布的变更');
  const current = readAuto(project, change);
  if (options.revision !== current.schemaRevision) fail('CONFLICT', change.name, '重读 change show，合并决定后提供 --revision <schemaRevision>');
  const dir = inside(project.root, change.dir);
  const draft = definition.parse(parse(readFileSync(options.file, 'utf8')));
  const context = autoContext(project.root);
  const available = { ...context.registry, ...current.autoSchema?.registry };
  const { autoSchema } = compile(dir, draft, available);
  const errors = violations(project, change, draft, context.constraints);
  if (errors.length) return { ok: false, completed: [], errors };
  const saved = persisted(autoSchema);
  updateFields(change.file, { autoSchema: saved });
  return { name: change.name, schema: change.schema, schemaRevision: normalizedDigest(saved), autoSchema };
}
