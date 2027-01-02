import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import fg from 'fast-glob';
import { parse, parseDocument } from 'yaml';
import { z } from 'zod';
import { fail, inside } from './project.mjs';
import { checkPlan } from '../skills/truss-plan/scripts/check-plan.mjs';
import { assets, catalog } from './skills.mjs';

const filename = z.string().min(1).regex(/^[^\\:]+$/);
const declaration = z.record(filename, z.array(filename));
export const schemaName = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
const validators = new Map([
  ['check-plan', file => checkPlan(path.dirname(file))],
  ['check-proposal', async file => {
    const { checkProposal } = await import('../skills/truss-prd/scripts/check-proposal.mjs');
    return checkProposal(file);
  }],
  ['check-module-format', async specPath => {
    const { checkModuleSpec } = await import('../skills/truss-implspec/scripts/check-module-format.mjs');
    return checkModuleSpec({ specPath });
  }],
  ['check-service-format', async specPath => {
    const { checkServiceSpec } = await import('../skills/truss-implspec/scripts/check-service-format.mjs');
    return checkServiceSpec({ specPath });
  }],
  ['check-view-format', async specPath => {
    const { checkViewSpec } = await import('../skills/truss-implspec/scripts/check-view-format.mjs');
    return (await checkViewSpec({ specPath })).report;
  }],
]);
export const binding = z.strictObject({
  output: filename,
  when: z.string().trim().min(1).optional(),
  required: z.boolean().optional(),
  skill: z.string().trim().min(1).optional(),
  template: filename.optional(),
  instruction: z.string().trim().min(1).optional(),
  validate: z.strictObject({ tool: z.enum([...validators.keys()]) }).optional(),
  requires: z.array(schemaName).optional(),
  after: z.array(schemaName).optional(),
});
const policySchema = z.strictObject({ when: z.string().trim().min(1).optional(), artifacts: z.record(schemaName, binding) });
const compiled = binding.omit({ when: true, requires: true, after: true }).extend({ deps: z.array(filename) });
const text = z.string().trim().min(1);
export const autoArtifact = compiled.extend({
  type: schemaName.optional(),
  source: text.optional(),
  unit: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).optional(),
  reason: text,
  consumer: text,
  required: z.literal(true),
});
const manifest = z.record(filename, compiled);
const autoManifest = z.record(schemaName, autoArtifact.refine(
  item => Boolean(item.type) === Boolean(item.source), '注册产物必须同时保存 type 和 source'));
const presetDir = path.join(import.meta.dirname, 'presets');
const defaultSchema = 'default';
const defaultFile = path.join(import.meta.dirname, 'default-schema.yaml');
const configPath = 'truss/config.yaml';

function schemaPath(root, name) {
  if (!schemaName.safeParse(name).success) fail('SCHEMA', String(name), '名称以小写字母或数字开头，使用小写字母、数字和连字符');
  return inside(root, 'truss/schemas/' + name + '.yaml');
}

export function projectConfig(root) {
  const file = inside(root, configPath);
  const content = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const document = parseDocument(content);
  if (document.errors.length) throw document.errors[0];
  return { file, document };
}

function presetFiles(root) {
  const files = new Map();
  for (const file of fg.sync('*.yaml', { cwd: presetDir }).sort()) {
    files.set(path.basename(file, '.yaml'), path.join(presetDir, file));
  }
  const projectDir = inside(root, 'truss/schemas');
  for (const file of fg.sync('*.yaml', { cwd: projectDir, followSymbolicLinks: false }).sort()) {
    const name = path.basename(file, '.yaml');
    if (schemaName.safeParse(name).success && name !== 'auto') files.set(name, schemaPath(root, name));
  }
  return files;
}

export function presets(root) {
  const entries = [];
  for (const [name, file] of presetFiles(root)) {
    const raw = parse(readFileSync(file, 'utf8'));
    if (!raw?.when || !raw.artifacts || Array.isArray(raw.artifacts)) continue;
    const { when, artifacts } = policySchema.parse(raw);
    entries.push([name, { when, artifacts }]);
  }
  return Object.fromEntries(entries);
}

export function initSchemas(root) {
  const { file, document } = projectConfig(root);
  const configured = document.has('schema');
  const schema = configured ? document.get('schema') : 'auto';
  const source = schema === 'auto' ? null : schemaPath(root, schema);
  const template = schemaPath(root, defaultSchema);
  const files = [];
  if (!configured) {
    for (const [name, presetFile] of presetFiles(root)) {
      const target = schemaPath(root, name);
      if (!existsSync(target)) files.push({ path: target, status: 'missing', content: readFileSync(presetFile, 'utf8') });
    }
    if (!existsSync(template)) {
      const content = readFileSync(defaultFile, 'utf8');
      files.push({ path: template, status: 'missing', content });
    }
    document.set('schema', schema);
    files.push({ path: file, status: existsSync(file) ? 'outdated' : 'missing', content: document.toString() });
  } else if (source && !existsSync(source)) {
    const builtin = presetFiles(root).get(schema);
    if (source === template) {
      const content = readFileSync(defaultFile, 'utf8');
      files.push({ path: template, status: 'missing', content });
    } else if (builtin) {
      files.push({ path: source, status: 'missing', content: readFileSync(builtin, 'utf8') });
    } else {
      fail('SCHEMA', source, '创建项目指定的 Schema 或修正 config.yaml 的 schema');
    }
  }
  return { schema, files };
}

// requires 强制纳入前置产物，after 仅在双方均入选时规定顺序。
function prerequisites(item, selected) {
  const refs = new Set(item.requires);
  for (const id of item.after ?? []) if (selected.has(id)) refs.add(id);
  return [...refs];
}

const reserved = ['change.md', 'archive-progress.json', 'evidence'];

function validateOutput(dir, file, paths = reserved) {
  inside(dir, file);
  if (paths.some(other => other === file || file.startsWith(other + '/') || other.startsWith(file + '/')) ||
      /[*?{}<>\x00-\x1f]/.test(file) || !file.trim() || file === '__proto__') {
    fail('SCHEMA', file, '使用唯一、具体且未被 CLI 占用的产物路径');
  }
}

export function validatePolicy(dir, policy) {
  const ids = new Set(Object.keys(policy));
  const paths = [...reserved];
  const all = Object.create(null);
  for (const [id, item] of Object.entries(policy)) {
    const file = item.output;
    validateOutput(dir, file, paths);
    paths.push(file);
    if (item.template) inside(dir, item.template);
    if (item.validate?.tool === 'check-plan' && file !== 'plan.md') {
      fail('SCHEMA', file, 'check-plan 对应变更目录顶层的 plan.md');
    }
    for (const ref of [...(item.requires ?? []), ...(item.after ?? [])]) {
      if (!ids.has(ref)) fail('SCHEMA', id + ' → ' + ref, '依赖项使用同一模板内的产物 ID');
    }
    all[file] = item.deps ?? prerequisites(item, ids).map(ref => policy[ref].output);
  }
  for (const file of new Set(Object.values(all).flat())) {
    if (Object.hasOwn(all, file)) continue;
    validateOutput(dir, file, paths);
    paths.push(file);
  }
  return resolveArtifacts(dir, all);
}

function template(root, name, dir) {
  const projectFile = schemaPath(root, name);
  const source = presetFiles(root).get(name) ?? (name === defaultSchema ? defaultFile : projectFile);
  if (!statSync(source, { throwIfNoEntry: false })?.isFile()) {
    fail('SCHEMA', source, '恢复 truss/schemas/' + name + '.yaml 或在创建时选择已有模板');
  }
  const content = readFileSync(source, 'utf8');
  const raw = parse(content);
  if (!raw?.artifacts || Array.isArray(raw.artifacts)) {
    const files = declaration.parse(raw);
    const artifacts = Object.fromEntries(Object.entries(files).map(([output, deps]) => [output, { output, deps }]));
    return { artifacts };
  }
  const { artifacts: policy } = policySchema.parse(raw);
  validatePolicy(dir, policy);
  return { policy };
}

export function selectSchema(root, requested, dir, include) {
  const schema = requested ?? projectConfig(root).document.get('schema');
  if (schema === undefined || schema === 'auto') {
    if (include !== undefined) fail('SCHEMA', '--include', '使用 --schema 指定命名模板，Auto 用 change schema 定义产物');
    return { schema, artifacts: {} };
  }
  const { policy, artifacts } = template(root, schema, dir);
  const selected = scopeContent(dir, policy, artifacts ?? {}, { include });
  validatePolicy(dir, selected);
  return { schema, artifacts: selected };
}

export function candidates(root, change) {
  if (!change.schema || change.archived || change.schema === 'auto') return;
  return template(root, change.schema, inside(root, change.dir)).policy;
}

export function checkSelection(policy, selected) {
  const errors = [];
  const ids = new Set(Object.keys(selected));
  for (const [id, rule] of Object.entries(policy ?? {})) {
    if (!ids.has(id)) {
      if (rule.required) errors.push({ code: 'ARTIFACT_REQUIRED', message: id, fix: '用 change scope --include ' + id + ' 补齐必需项' });
      continue;
    }
    for (const ref of prerequisites(rule, ids)) {
      if (!ids.has(ref) || !selected[id].deps.includes(selected[ref].output)) {
        fail('ARTIFACT_REQUIRED', id + ' → ' + ref, '用 change scope --include ' + id + ' 恢复模板要求的依赖');
      }
    }
  }
  return errors;
}

function bindingFields({ when, requires, after, ...fields }) {
  return fields;
}

export function scopeContent(dir, policy, current, options) {
  const { include, exclude, 'add-dep': add = [], 'remove-dep': remove = [] } = options;
  if (!policy && (include !== undefined || exclude !== undefined)) fail('SCHEMA', dir, '路径映射请用 --add-dep 或 --remove-dep');
  const files = Object.create(null);
  const byFile = new Map();
  for (const [id, item] of Object.entries(current)) {
    files[item.output] = item.deps;
    byFile.set(item.output, id);
  }
  function relation(value) {
    const pair = value.split(':').map(file => file.trim());
    if (pair.length !== 2 || !pair.every(file => filename.safeParse(file).success)) {
      fail('ARGUMENT', value, '使用 文件:前置文件，例如 plan.md:review.md');
    }
    for (const file of pair) validateOutput(dir, file);
    return pair;
  }
  const removals = remove.map(relation);
  for (const [file, dep] of removals) {
    if (!files[file]?.includes(dep)) fail('ARTIFACT', file + ':' + dep, '用 change show 核对已有依赖');
    files[file] = files[file].filter(item => item !== dep);
  }
  for (const value of add) {
    const [file, dep] = relation(value);
    files[file] = [...new Set([...(files[file] ?? []), dep])];
  }
  policy ??= {};
  // 已选项的输出与绑定来自快照，只有候选和依赖规则取自当前模板。
  policy = Object.fromEntries(Object.entries(policy).map(([id, item]) =>
    [id, Object.hasOwn(current, id) ? { ...item, output: current[id].output } : item]));
  const selected = new Set();
  const existing = new Set([...Object.keys(files), ...Object.values(files).flat()]);
  for (const [id, item] of Object.entries(policy)) {
    if (existing.has(item.output) || item.required) selected.add(id);
  }
  function ids(value, excluding = false) {
    if (value === undefined) return [];
    const requested = value.split(',').map(id => id.trim());
    for (const id of requested) {
      if (excluding && Object.hasOwn(current, id)) continue;
      if (!Object.hasOwn(policy, id)) fail('ARTIFACT_ID', id, '可选产物：' + Object.keys(policy).join('、'));
    }
    return requested;
  }
  const removed = new Set(ids(exclude, true));
  for (const id of removed) selected.delete(id);
  for (const id of ids(include)) selected.add(id);
  // Set 迭代会继续处理新增的前置，直到依赖闭合。
  for (const id of selected) {
    for (const dep of policy[id].requires ?? []) selected.add(dep);
  }
  for (const id of removed) {
    if (policy[id]?.required || current[id]?.required || selected.has(id)) fail('ARTIFACT_REQUIRED', id, '保留必需项及已选产物的前置，核对选择范围');
    delete files[(current[id] ?? policy[id]).output];
  }
  for (const id of selected) {
    const item = policy[id];
    const previous = (files[item.output] ?? []).filter(file =>
      !(item.after ?? []).some(dep => removed.has(dep) && policy[dep].output === file));
    const deps = prerequisites(item, selected).map(ref => policy[ref].output);
    files[item.output] = [...new Set([...previous, ...deps])];
  }
  const referenced = new Set(Object.values(files).flat());
  for (const id of removed) {
    if (referenced.has((current[id] ?? policy[id]).output)) {
      fail('ARTIFACT_REQUIRED', id, '先核对 change.md 中引用该产物的自定义依赖');
    }
  }
  for (const [file, dep] of removals) {
    if (files[file]?.includes(dep)) fail('ARTIFACT_REQUIRED', file + ':' + dep, '保留模板约束的依赖，核对增删参数');
  }
  for (const id of selected) {
    const file = policy[id].output;
    if (byFile.has(file) && byFile.get(file) !== id) fail('SCHEMA', file, '核对当前模板与已选产物的路径冲突');
    byFile.set(file, id);
  }
  const result = Object.create(null);
  for (const [output, deps] of Object.entries(files)) {
    const id = byFile.get(output) ?? output;
    if (Object.hasOwn(result, id)) fail('SCHEMA', id, '额外文件路径不能与其他产物 ID 重名');
    const saved = Object.hasOwn(current, id) ? current[id] : undefined;
    const fields = saved ?? (selected.has(id) ? bindingFields(policy[id]) : { output });
    if (fields.output !== output) fail('SCHEMA', output, '额外文件路径不能与其他产物 ID 重名');
    result[id] = { ...fields, deps };
  }
  return { ...result };
}

export function readArtifacts(change) {
  if (change.artifacts === undefined && !change.schema) return {};
  const format = change.schema === 'auto' ? autoManifest : manifest;
  const result = format.safeParse(change.artifacts);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = ['artifacts', ...issue.path].join('.');
    const detail = change.artifacts === undefined ? '缺少产物清单' : issue.message;
    fail('ARTIFACT', change.file + ' ' + field + ' ' + detail,
      '核对 change.md 中的 artifacts，每项需有 output 和 deps。旧归档仅供查阅，活跃变更请按当前格式重建清单');
  }
  return result.data;
}

// 声明里的文件和被引用的前置文件都属于本次交付。按依赖深度给出补齐批次。
export function artifacts(dir, change) {
  const result = validatePolicy(dir, change.artifacts);
  const byFile = new Map(result.items.map(item => [item.file, item]));
  for (const [id, { output, deps, ...fields }] of Object.entries(change.artifacts)) {
    Object.assign(byFile.get(output), fields, { id, required: Boolean(fields.required) });
  }
  return result;
}

// 宿主按实际可用技能安排写作，显式声明的校验独立使用包内检查器。
export async function validateArtifacts(dir, dependencies) {
  const errors = [];
  let plan;
  for (const item of dependencies.items) {
    if (!item.validate || item.missing) continue;
    const tool = item.validate.tool;
    const validate = validators.get(tool);
    if (!validate) fail('SCHEMA', tool, '核对 validate.tool 与已支持的校验器');
    const report = await validate(inside(dir, item.file));
    if (tool === 'check-plan') plan = report;
    item.validation = { ok: report.ok, errors: report.errors };
    for (const error of report.errors) errors.push({ ...error, artifact: item.file, tool });
  }
  if (!plan && existsSync(inside(dir, 'plan.md'))) plan = await checkPlan(dir);
  return { plan, errors };
}

function resolveArtifacts(dir, definitions) {
  const visiting = new Set();
  const items = new Map();
  const batches = [];
  function resolve(file) {
    if (items.has(file)) return items.get(file);
    if (visiting.has(file)) fail('ARTIFACT_CYCLE', [...visiting, file].join(' → '), '解除产物之间的循环依赖');
    const target = inside(dir, file);
    visiting.add(file);
    const requires = Object.hasOwn(definitions, file) ? definitions[file] : [];
    const pending = requires.map(resolve).filter(item => item.state !== 'ready');
    const stat = statSync(target, { throwIfNoEntry: false });
    const missing = !stat?.isFile() || stat.size === 0;
    const state = pending.length ? 'blocked' : missing ? 'missing' : 'ready';
    const level = pending.reduce((depth, dep) => Math.max(depth, dep.level + 1), 0);
    if (state !== 'ready') (batches[level] ??= []).push(file);
    const item = { file, requires, missing, state, level, blockedBy: pending.map(dep => dep.file) };
    items.set(file, item);
    visiting.delete(file);
    return item;
  }
  for (const file of Object.keys(definitions)) resolve(file);
  return { items: [...items.values()], batches };
}

function revisionImpact(input, dependencies, plan) {
  const files = new Set([input]);
  for (const item of dependencies.items) {
    if (item.requires.some(file => files.has(file))) files.add(item.file);
  }
  const tasks = new Set();
  const groups = new Set();
  const byGroup = new Map(plan?.groups.map(group => [group.id, group.requires]));
  let size;
  do {
    size = tasks.size;
    for (const task of plan?.tasks ?? []) {
      if (task.refs.some(ref => files.has(path.posix.normalize(ref.file))) ||
          task.requires.some(id => tasks.has(id)) || byGroup.get(task.group).some(id => groups.has(id))) {
        tasks.add(task.id);
        groups.add(task.group);
      }
    }
  } while (tasks.size !== size);
  return { files: [...files], tasks: [...tasks] };
}

export async function workflow(change, dependencies, { plan, errors }, verify) {
  const step = (state, nextAction, phase = state) => ({ state, nextAction, phase });
  if (change.publishing) return step('interrupted', 'retry-publish', null);
  if (change.archived) return step('archived', null, null);
  if (change.schema === 'auto' && !dependencies.items.length) return step('planning', 'define-schema');
  if (change.schemaErrors?.length) return { ...step('blocked', change.candidates ? 'scope' : 'define-schema', 'planning'), errors: change.schemaErrors };
  if (dependencies.batches.length) return step('blocked', 'complete-artifacts', 'planning');
  if (plan && !plan.ok) return step('blocked', 'repair-plan', 'planning');
  if (errors.length) return step('blocked', 'repair-artifacts', 'planning');
  if (plan && plan.done < plan.total) return step('implementing', 'implement');
  const gate = await verify();
  if (gate.ok) return { ...step('publishable', 'publish'), gate };
  if (!change.schema && !plan && !gate.results.some(item => item.evidence)) return { ...step('planning', 'plan'), gate };
  return { ...step('verifying', 'check'), gate };
}

export async function status(project, change, verify, input) {
  const dir = inside(project.root, change.dir);
  const dependencies = artifacts(dir, change);
  for (const item of dependencies.items) {
    if (!item.template) continue;
    const projectFile = inside(project.root, item.template);
    if (item.source?.startsWith('.')) {
      const local = inside(project.root, path.posix.dirname(item.source) + '/' + item.template);
      if (statSync(local, { throwIfNoEntry: false })?.isFile()) {
        item.templatePath = local;
        continue;
      }
    }
    const method = catalog.find(entry => entry.dir === item.skill);
    const bundled = method && assets(method.id).get(item.template);
    item.templatePath = statSync(projectFile, { throwIfNoEntry: false })?.isFile() ? projectFile : bundled ?? null;
  }
  const files = fg.sync('**/*', { cwd: dir, followSymbolicLinks: false, ignore: ['evidence/**', 'archive-progress.json'] }).sort();
  const validation = await validateArtifacts(dir, dependencies);
  const plan = validation.plan ?? null;
  const progress = plan && { total: plan.total, done: plan.done, remaining: plan.total - plan.done };
  const result = { files, dependencies, progress, plan };
  if (input) {
    inside(dir, input);
    result.impact = revisionImpact(input, dependencies, plan);
  }
  return { ...result, ...await workflow(change, dependencies, validation, verify) };
}
