import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createChange, normalizedDigest, readFields, updateFields } from './change-file.mjs';
import { check } from './gate.mjs';
import { autoConstraints, autoContext, defineAuto } from './auto-schema.mjs';
import { artifacts, candidates, checkSelection, readArtifacts, scopeContent, selectSchema, status, validateArtifacts, workflow } from './lifecycle.mjs';
import { activeSpec, knowledgeLinkage } from './context.mjs';
import { projectSkillLocations } from './hosts.mjs';
import { installedSkills } from './skills.mjs';
import { parsePlan } from '../skills/truss-plan/scripts/check-plan.mjs';
import { fail, fingerprint, head, inside, locked, resolveBase, save } from './project.mjs';

const workspace = 'truss';
const folder = workspace + '/changes';
const archive = folder + '/archive';
const specs = workspace + '/specs';
const datePrefix = /^\d{4}-\d{2}-\d{2}-/;
const unitId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');

function directories(root, dir) {
  const target = inside(root, dir);
  return existsSync(target)
    ? readdirSync(target, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
    : [];
}

function resolve(root, name) {
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name) || name === 'archive') fail('CHANGE', name, '使用小写字母、数字和连字符');
  const active = folder + '/' + name;
  return {
    active: directories(root, folder).includes(name) ? active : null,
    archived: directories(root, archive).filter(id => id.replace(datePrefix, '') === name).map(id => archive + '/' + id),
  };
}

function location(root, name) {
  const { active, archived } = resolve(root, name);
  if (archived.length > 1) fail('CONFLICT', name, '归档中存在多个同名目录：' + archived.join('、'));
  if (active && archived.length) fail('CONFLICT', name, '同名变更同时存在于进行中与归档目录，保留一个');
  const dir = active ?? archived[0];
  if (!dir) fail('MISSING', name, '用 change list 核对变更名');
  return dir;
}

function read(root, name) {
  const dir = location(root, name);
  const file = inside(root, dir + '/change.md');
  if (!existsSync(file)) fail('MISSING', dir, '该目录没有 change.md，无法按变更核对目标与证据');
  return { ...readFields(file), name, dir, archived: dir.startsWith(archive + '/') };
}

// 直接对持久化输入取摘要，排除发布登记和证据。
function semanticRevision(change) {
  const { revision, file, dir, archived, name, evidence, bugfixPaths, rules, units, publishing, ...inputs } = change;
  return normalizedDigest(inputs);
}

function evidenceSummary(results) {
  return results.filter(item => item.evidence && item.status !== 'stale')
    .map(({ id, evidence: { hash, version, exit, rework } }) =>
      ({ id, hash, version, exit, ...(rework && { rework }) }));
}

function repairPaths(change, changed) {
  let files = changed ?? change.bugfixPaths;
  if (!files) {
    const plan = inside(path.dirname(change.file), 'plan.md');
    if (!existsSync(plan)) return [];
    const { tasks, errors } = parsePlan(readFileSync(plan, 'utf8'));
    if (errors.length) return [];
    files = [...tasks.values()].flatMap(task => task.files);
  }
  return files.filter(file => !file.startsWith('truss/') && file !== '.gitignore' &&
    !projectSkillLocations.some(({ folder }) => file.startsWith(folder + '/')));
}

function repairUnits(change) {
  return [...Object.keys(change.units ?? {}), ...directories(path.dirname(change.file), 'units')];
}

function repeatedRepairs(root, change, paths, errors) {
  const byPath = new Map(paths.map(file => [file, new Set()]));
  const byUnit = new Map(repairUnits(change).map(id => [id, new Set()]));
  if (!byPath.size && !byUnit.size) return [];
  for (const id of directories(root, archive)) {
    const name = id.replace(datePrefix, '');
    if (name === change.name) continue;
    try {
      const file = inside(root, archive + '/' + id + '/change.md');
      if (!existsSync(file)) continue;
      const past = readFields(file);
      if (past.schema !== 'bugfix' || past.publishing) continue;
      for (const file of repairPaths(past)) byPath.get(file)?.add(name);
      for (const unit of repairUnits(past)) byUnit.get(unit)?.add(name);
    } catch (error) {
      errors.push({ source: archive + '/' + id, code: error.code ?? 'INVALID', message: error.message });
    }
  }
  const matches = [];
  for (const [key, groups] of [['path', byPath], ['unit', byUnit]]) {
    for (const [value, names] of groups) {
      if (change.schema === 'bugfix') names.add(change.name);
      if (names.size >= 2) matches.push({ [key]: value, changes: [...names] });
    }
  }
  return matches;
}

function repairSignals(project, change, result, entries, errors) {
  const { root } = project;
  const signals = [];
  function suggest(action, targets, evidence, fix) {
    for (const skill of targets) entries.get(skill).reasons.push(action);
    signals.push({ action, blocking: false, skills: targets, ...evidence, fix });
  }
  const guard = 'mistake-to-guard';
  const testing = 'truss-testing';
  const skills = [guard, testing].filter(skill => entries.has(skill));
  if (!skills.length) return signals;
  const paths = repairPaths(change, project.repo && result.base && !change.archived ? result.changed : undefined);
  const matches = repeatedRepairs(root, change, paths, errors);
  if (matches.length) {
    const fix = [];
    if (entries.has(guard)) fix.push('按 ' + guard + ' 核对共同根因，确认重复后用架构、类型或 lint 加固，按路径接入 truss/config.yaml');
    if (entries.has(testing)) fix.push('按 ' + testing + ' 提炼不变量或属性测试');
    suggest('repeated-bugfix', skills, { matches }, fix.join('。'));
  }
  const checks = result.results.filter(item => item.status === 'passed' && item.evidence.rework)
    .map(({ id, evidence }) => ({ id, ...evidence.rework }));
  if (checks.length && entries.has(guard)) {
    suggest('rework', [guard], { checks }, '按 ' + guard + ' 核对失败和修订原因，确认是否重复发生');
  }
  return signals;
}

function suggestions(project, change, options, phase, result) {
  const report = { phase, suggestedSkills: [], signals: [] };
  if (change.publishing || (!phase && !result) || result?.nextSteps.some(step => step.action === 'retry-snapshot')) return report;
  const { skills, errors } = installedSkills(project.root, options.skillLocations, phase);
  if (result) report.signals = repairSignals(project, change, result, skills, errors);
  for (const entry of skills.values()) {
    if (!entry.reasons.length) continue;
    if (!options.host) entry.needsHostCheck = true;
    report.suggestedSkills.push(entry);
  }
  if (errors.length) report.suggestionErrors = errors;
  return report;
}

async function guidance(project, change, options, dependencies, validation, result) {
  const { phase } = await workflow(change, dependencies, validation, () => result);
  const { signals, ...report } = suggestions(project, change, options, phase, result);
  if (!result) return { ...report, nextSteps: [] };
  return { ...knowledgeLinkage(project.root, result.changed), ...report, nextSteps: [...result.nextSteps, ...signals] };
}

function ruleTarget(root, change, target) {
  if (!target?.endsWith('.md') || target === 'index.md') fail('RULE', target, '指定相对 ' + specs + ' 的 Markdown 文件，不能是 index.md');
  const dest = specs + '/' + target;
  return { dest, file: inside(root, dest), draft: inside(root, change.dir + '/rules/' + target) };
}

// 单元的发布目标：增量单元由索引定位基准，新单元取 stage 登记的目标；原型输出路径随主规范
// 验收时（strict 为假）解析不出目标的单元先跳过，索引登记是发布前的要求；发布时逐项核对
async function unitTargets(root, change, strict) {
  const { baseProtoPath, findBaseSpec, isDelta } = await import('../skills/truss-implspec/scripts/merge-unit-spec.mjs');
  const { readSpecIndex } = await import('./spec-index.mjs');
  const catalog = readSpecIndex(path.join(root, workspace));
  const units = [];
  for (const id of directories(root, change.dir + '/units')) {
    const dir = path.join(inside(root, change.dir + '/units'), id);
    const spec = path.join(dir, 'spec.md');
    if (!existsSync(spec)) fail('UNIT', id, '单元目录缺少 spec.md');
    const delta = isDelta(readFileSync(spec, 'utf8'));
    const proto = existsSync(path.join(dir, 'prototype.html'));
    const entry = catalog?.entries.get(id);
    let dest;
    if (delta) {
      const hits = await findBaseSpec(dir, id);
      if (hits.length !== 1) {
        if (!strict) continue;
        fail('UNIT_BASE', id, '在 ' + specs + '/index.md 为该单元登记唯一的主规范');
      }
      dest = hits[0];
      if (!entry || entry.status !== 'active' || entry.specPath !== dest) {
        if (!strict) continue;
        fail('UNIT_INDEX', id, '索引中的主规范与合并基准不一致：' + relative(root, dest));
      }
    } else {
      const target = change.units?.[id];
      if (!target) {
        if (!strict) continue;
        fail('UNIT_TARGET', id, '用 change stage ' + change.name + ' --unit ' + id + ' --to <specs 相对路径> 登记新单元目标');
      }
      dest = inside(root, specs + '/' + target);
      if (!change.archived && existsSync(dest)) {
        if (!strict) continue;
        fail('CONFLICT', dest, '新单元目标已存在，核对是否已被其他变更发布');
      }
      if (!entry || entry.status !== 'active' || (entry.specPath && entry.specPath !== dest)) {
        if (!strict) continue;
        fail('UNIT_INDEX', id, '在 ' + specs + '/index.md 把该单元登记为指向 ' + relative(root, dest) + ' 的活跃主规范');
      }
    }
    units.push({ id, delta, dest, protoOut: proto ? (delta ? baseProtoPath(dest) : dest.slice(0, -3) + '.html') : '' });
  }
  return { units, catalog };
}

export async function bindChange(project, options) {
  if (!options.change) return options;
  const { root } = project;
  const change = read(root, options.change);
  if (change.base && options.base !== undefined && change.base !== options.base) {
    fail('BASE', options.base, '核对变更中已绑定的目标分支 ' + change.base);
  }
  const requested = (options.review && !change.review) || (options.base !== undefined && !change.base);
  if (requested && !options.run) {
    fail('READ_ONLY', '新增验收要求需要写入变更', '使用 check --change ' + change.name + ' --run 并附上 --review 或 --base');
  }
  if (options.run && (requested || !Object.hasOwn(change, 'start'))) {
    if (options.base !== undefined) resolveBase(project, options.base);
    const patch = {};
    if (options.review && !change.review) patch.review = true;
    if (options.base !== undefined && !change.base) patch.base = options.base;
    if (!Object.hasOwn(change, 'start')) patch.start = head(project);
    updateFields(change.file, patch);
    return bindChange(project, options);
  }
  const publishing = {};
  for (const [target, baseline] of Object.entries(change.rules || {})) {
    const { dest, file, draft } = ruleTarget(root, change, target);
    const text = readFileSync(draft, 'utf8');
    if (!activeSpec(text)) fail('RULE', draft, '填写可生效的规则正文及有效元数据');
    const applied = existsSync(file) && readFileSync(file, 'utf8') === text;
    if (!applied && fingerprint(root, dest) !== baseline) {
      fail('CONFLICT', dest, '用 change stage ' + change.name + ' --rule ' + target + ' 查看 current，合并草稿后追加 --refresh <current> 并重新验收');
    }
    publishing[dest] = { text, applied, baseline };
  }
  // 单元主规范与主原型由 publish 写入并核对结果，不参与影响与证据版本，重跑 publish 时已有证据才继续有效
  const { units } = await unitTargets(root, change, false);
  const targets = units.flatMap(unit => [unit.dest, unit.protoOut].filter(Boolean)).map(file => relative(root, file));
  return { ...options, goal: semanticRevision(change), start: change.start, review: change.review, base: change.base, publishing, targets };
}

function readSelection(project, change, strict = false) {
  const selection = { ...change, artifacts: readArtifacts(change), candidates: candidates(project.root, change) };
  const constraints = change.schema === 'auto'
    ? autoConstraints(project, selection)
    : { schemaErrors: checkSelection(selection.candidates, selection.artifacts) };
  if (strict && constraints.schemaErrors.length) {
    const { code, message, fix } = constraints.schemaErrors[0];
    fail(code, message, fix);
  }
  return { ...selection, ...constraints };
}

async function describeChange(project, change, options) {
  if (change.archived && change.schema && (!change.artifacts || Object.values(change.artifacts).some(Array.isArray))) {
    const { name, dir, goal, schema, archived, file, body } = change;
    return { name, dir, goal, schema, archived, file, body, state: 'archived', phase: null, suggestedSkills: [], progress: null, nextAction: null,
      errors: [{ code: 'ARTIFACT', message: file, fix: '归档缺少统一产物快照，仅供查阅原文' }] };
  }
  const selection = readSelection(project, change);
  const verify = async () => check(project, await bindChange(project, { change: change.name }));
  const { gate, ...result } = await status(project, selection, verify, options?.path);
  if (!options) return result;
  const { signals, ...advice } = suggestions(project, change, options, result.phase, gate);
  if (gate) result.acceptance = { ok: gate.ok, unresolved: gate.unresolved, review: gate.review,
    nextSteps: [...gate.nextSteps, ...signals], reviewVersion: gate.reviewVersion,
    checks: gate.results.map(({ id, status }) => ({ id, status })) };
  return { ...selection, ...result, ...advice };
}

async function list(project) {
  const { root } = project;
  const describe = async (dir, name) => {
    const file = inside(root, dir + '/change.md');
    const archived = dir.startsWith(archive + '/');
    const summary = { name, dir, managed: existsSync(file), goal: null };
    if (archived) summary.archivedAs = path.basename(dir);
    if (!summary.managed) return { ...summary, state: 'unmanaged', progress: null };
    try {
      const change = readFields(file);
      summary.goal = change.goal ?? null;
      summary.schema = change.schema;
      const { state, progress, nextAction, errors } = await describeChange(project, { ...change, name, dir, archived });
      return { ...summary, state, progress, nextAction, errors };
    } catch (error) {
      return { ...summary, state: 'blocked', errors: [{ code: error.code ?? 'INVALID', message: error.message, fix: error.fix ?? '核对变更文件' }] };
    }
  };
  return {
    active: await Promise.all(directories(root, folder).filter(id => id !== 'archive').map(id => describe(folder + '/' + id, id))),
    archived: await Promise.all(directories(root, archive).map(id => describe(archive + '/' + id, id.replace(datePrefix, '')))),
  };
}

async function stage(project, change, options) {
  const { root } = project;
  if (options.rule !== undefined) {
    const { dest, file: current, draft } = ruleTarget(root, change, options.rule);
    change.rules ??= {};
    const observed = fingerprint(root, dest);
    const token = observed ?? 'absent';
    const registered = Object.hasOwn(change.rules, options.rule);
    if (options.refresh !== undefined && (!registered || token !== options.refresh)) {
      fail('CONFLICT', dest, '重新运行 change stage 查看最新 current 并核实合并结果');
    }
    if (!registered || options.refresh !== undefined) {
      change.rules[options.rule] = observed;
      if (!existsSync(draft)) save(draft, existsSync(current) ? readFileSync(current) : '');
      updateFields(change.file, { rules: change.rules });
    }
    return { draft: relative(root, draft), dest, current: token, baseline: change.rules[options.rule] };
  }
  if (options.unit !== undefined) {
    const { isDelta } = await import('../skills/truss-implspec/scripts/merge-unit-spec.mjs');
    if (!unitId.test(options.unit)) fail('UNIT', options.unit, '使用小写字母、数字和连字符的单元 ID');
    const target = options.to;
    if (!target?.endsWith('.md') || target === 'index.md') {
      fail('UNIT_TARGET', target, '用 --to 指定 ' + specs + ' 下的 Markdown 路径，不能是 index.md');
    }
    const dest = specs + '/' + target;
    const spec = inside(root, change.dir + '/units/' + options.unit + '/spec.md');
    if (!existsSync(spec)) fail('UNIT', options.unit, '先在变更目录创建 units/' + options.unit + '/spec.md');
    if (isDelta(readFileSync(spec, 'utf8'))) fail('UNIT', options.unit, '增量单元由索引定位基准，不需要登记目标');
    if (existsSync(inside(root, dest))) fail('EXISTS', dest, '新单元目标必须尚不存在；修改已有主规范请写成增量规范');
    change.units ??= {};
    change.units[options.unit] = target;
    updateFields(change.file, { units: change.units });
    return { unit: options.unit, dest, current: 'absent' };
  }
  fail('ARGUMENT', 'stage', '指定 --rule <文件> 或 --unit <id> --to <specs 相对路径>');
}

// 在独立规范库内按正式路径预演发布，项目内其他文件只用于校验链接。
async function preview(root, change, archivedAs, units, publishing) {
  const { checkSpecs } = await import('../skills/truss/scripts/check-specs.mjs');
  const scratch = mkdtempSync(path.join(tmpdir(), 'truss-publish-'));
  try {
    for (const name of readdirSync(root)) {
      if (name !== workspace) symlinkSync(path.join(root, name), path.join(scratch, name));
    }
    cpSync(path.join(root, workspace), path.join(scratch, workspace), { recursive: true, verbatimSymlinks: true });
    const relocate = file => file && inside(scratch, relative(root, file));
    const candidates = units.map(unit => ({ ...unit, dest: relocate(unit.dest), protoOut: relocate(unit.protoOut) }));
    const report = await applyPublication(scratch, change, archivedAs, candidates, publishing);
    const checks = checkSpecs(path.join(scratch, workspace));
    // 存量归档笔记允许保留未解析的历史引用，正式规范与单元引用必须可解析。
    const errors = [...report.errors, ...checks.errors.filter(error =>
      !error.where.startsWith('changes/archive/') || error.where.includes('/units/'))];
    if (errors.length) return { ok: false, name: change.name, completed: [], errors: errors.map(error => ({
      ...error, where: error.where?.replace(scratch, root), message: error.message?.replaceAll(scratch, root),
    })) };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export async function checkChange(project, options) {
  if (!options.change) return check(project, options);
  const change = readSelection(project, read(project.root, options.change), true);
  if ((options.run || options.receipt) && !change.archived) {
    options.recordEvidence = results => locked(project, () => {
      const current = read(project.root, options.change);
      if (current.archived || semanticRevision(current) !== options.goal) {
        fail('CONFLICT', options.change, '验收期间变更输入已改变，核对 change.md 后重新验收');
      }
      updateFields(current.file, { evidence: evidenceSummary(results) });
    });
  }
  const dir = inside(project.root, change.dir);
  const dependencies = artifacts(dir, change);
  const validation = await validateArtifacts(dir, dependencies);
  const { errors } = validation;
  for (const item of dependencies.items) {
    if (item.missing) errors.push({ code: 'ARTIFACT', artifact: item.file, tool: item.validate?.tool,
      message: '缺少待校验的产物 ' + item.file, fix: '补齐产物后重新验收' });
  }
  if (errors.length) return { ok: false, completed: [], errors, ...await guidance(project, change, options, dependencies, validation) };
  const result = await check(project, options);
  return { ...result, ...await guidance(project, change, options, dependencies, validation, result) };
}

async function publish(project, change, request) {
  const { root } = project;
  const dir = inside(root, change.dir);
  const dependencies = artifacts(dir, readSelection(project, change, true));
  const pending = dependencies.batches;
  if (pending.length) fail('ARTIFACT', change.name, '按依赖补齐 ' + pending.flat().join('、'));
  const validation = await validateArtifacts(dir, dependencies);
  if (validation.errors.length) return { ok: false, completed: [], errors: validation.errors,
    ...await guidance(project, change, request, dependencies, validation) };
  const options = await bindChange(project, { change: change.name });
  const result = await check(project, options);
  const advice = await guidance(project, change, request, dependencies, validation, result);
  if (!result.ok) return { ...result, ...advice };
  if (read(root, change.name).revision !== change.revision) fail('CONFLICT', change.name, '重新核对变更');
  if (validation.plan) {
    const report = validation.plan;
    if (!report.ok) fail('PLAN', change.name, '按 check-plan 报告修正 plan.md：' + report.errors.map(error => error.code + '@' + error.where).join('、'));
    if (!report.total || report.done !== report.total) fail('INCOMPLETE', change.name, '完成并验证 plan.md 中的全部任务后再发布');
  }
  const { units, catalog } = await unitTargets(root, change, true);
  const reserved = new Set(units.flatMap(unit => [unit.dest, unit.protoOut].filter(Boolean)));
  for (const entry of catalog?.entries.values() ?? []) {
    for (const file of [entry.specPath, entry.protoPath]) if (file) reserved.add(file);
  }
  for (const dest of Object.keys(options.publishing)) {
    if (reserved.has(inside(root, dest))) fail('RULE_TARGET', dest, '规则目标已被单元主规范或原型占用');
  }
  const archivedAs = change.archived ? path.basename(change.dir) : new Date().toISOString().slice(0, 10) + '-' + change.name;
  if (!change.archived) {
    const targets = [...options.targets, ...Object.keys(options.publishing), specs + '/index.md'];
    const versions = targets.map(file => fingerprint(root, file));
    const failure = await preview(root, change, archivedAs, units, options.publishing);
    if (failure) return { ...failure, ...advice };
    const verified = await check(project, await bindChange(project, { change: change.name }));
    if (!verified.ok || verified.reviewVersion !== result.reviewVersion || read(root, change.name).revision !== change.revision ||
        targets.some((file, i) => versions[i] !== fingerprint(root, file))) {
      fail('CONFLICT', change.name, '预检期间输入发生变化，重新核对验收');
    }
    updateFields(change.file, { publishing: true });
  }
  const report = await applyPublication(root, change, archivedAs, units, options.publishing);
  if (report.errors.length) return { ...report, ok: false, completed: report.units.map(unit => unit.id), ...advice };
  const current = read(root, change.name);
  for (const target of Object.keys(current.rules || {})) {
    current.rules[target] = fingerprint(root, specs + '/' + target);
  }
  const evidence = evidenceSummary(result.results);
  const patch = { rules: current.rules, publishing: undefined, evidence };
  if (change.schema === 'bugfix' && project.repo && result.base && !change.archived) {
    patch.bugfixPaths = repairPaths(change, result.changed);
  }
  updateFields(current.file, patch);
  return { ...report, evidence, ...advice };
}

async function applyPublication(root, change, archivedAs, units, publishing) {
  const { rewriteArchivedLinks } = await import('../skills/truss-plan/scripts/check-plan.mjs');
  const { mergeUnit } = await import('../skills/truss-implspec/scripts/merge-unit-spec.mjs');
  const { readSpecIndex } = await import('./spec-index.mjs');
  let dir = inside(root, change.dir);
  let rewrittenLinks = 0;
  if (!change.archived) {
    const target = inside(root, archive + '/' + archivedAs);
    mkdirSync(path.dirname(target), { recursive: true });
    renameSync(dir, target);
    rewrittenLinks = rewriteArchivedLinks(dir, target, [root]);
    dir = target;
  }
  const merged = [];
  const errors = [];
  for (const unit of units) {
    const report = await mergeUnit({ unitDir: path.join(dir, 'units', unit.id), outPath: unit.dest, protoOutPath: unit.protoOut });
    if (!report.ok) {
      errors.push(...report.errors.map(error => ({ ...error, unit: unit.id })));
      continue;
    }
    merged.push({
      id: unit.id,
      dest: relative(root, unit.dest),
      protoOut: unit.protoOut ? relative(root, unit.protoOut) : '',
      skipped: Boolean(report.skipped),
      staleDeltas: report.staleDeltas ?? [],
    });
  }
  const published = [];
  for (const [dest, entry] of Object.entries(publishing)) {
    const file = inside(root, dest);
    if (!entry.applied) save(file, entry.text);
    if (readFileSync(file, 'utf8') !== entry.text) {
      errors.push({ code: 'WRITE', where: dest, message: '写入结果与草稿不一致', fix: '检查写入结果后重跑 change publish' });
      continue;
    }
    published.push(dest);
  }
  const settled = readSpecIndex(path.join(root, workspace));
  for (const unit of units) {
    const entry = settled?.entries.get(unit.id);
    if (!entry || entry.status !== 'active' || entry.specPath !== unit.dest) {
      errors.push({ code: 'UNIT_INDEX', where: specs + '/index.md', message: unit.id + ' 未登记为指向 ' + relative(root, unit.dest) + ' 的活跃主规范', fix: '修正索引登记后重跑 change publish' });
    } else if (unit.protoOut && entry.protoPath !== unit.protoOut) {
      errors.push({ code: 'UNIT_PROTO', where: specs + '/index.md', message: unit.id + ' 的原型未登记为 ' + relative(root, unit.protoOut), fix: '修正索引中的原型列后重跑 change publish' });
    }
  }
  return {
    name: change.name,
    archivedAs,
    dir: relative(root, dir),
    rewrittenLinks,
    units: merged,
    rules: published,
    indexErrors: settled?.errors ?? [],
    errors,
  };
}

export async function changes(project, action, name, options) {
  const { root } = project;
  if (action === 'list') return list(project);
  if (action === 'schema' && !options.file) {
    if (name) fail('ARGUMENT', name, '查询注册表用 change schema，提交定义时加 --file <yaml>');
    return autoContext(root);
  }
  if (action === 'show') return describeChange(project, read(root, name), options);
  return locked(project, async () => {
    if (action === 'schema') return defineAuto(project, read(root, name), options);
    if (action === 'create') {
      if (!options.goal?.trim()) fail('GOAL', name, '用 --goal 指明交付目标');
      const { active, archived } = resolve(root, name);
      if (active || archived.length) fail('EXISTS', name, '用 change show 查看已有变更');
      if (options.base !== undefined) resolveBase(project, options.base);
      const dir = inside(root, folder + '/' + name);
      const selection = selectSchema(root, options.schema, dir, options.include);
      const context = selection.schema === 'auto' ? autoContext(root) : null;
      createChange(path.join(dir, 'change.md'), {
        goal: options.goal, start: head(project), review: Boolean(options.review), base: options.base,
        ...selection,
      });
      const change = read(root, name);
      return context ? { ...change, ...context, state: 'planning', nextAction: 'define-schema' } : change;
    }
    if (action === 'scope') {
      const change = read(root, name);
      if (change.schema === 'auto') fail('SCHEMA', name, '用 change schema <name> --file <yaml> 修订 Auto 产物');
      if (change.archived || change.publishing) fail('READ_ONLY', name, '仅可调整进行中且尚未发布的变更');
      if (!['include', 'exclude', 'add-dep', 'remove-dep'].some(key => options[key] !== undefined)) {
        fail('ARGUMENT', name, '用 --include、--exclude 选择产物或用 --add-dep、--remove-dep 调整文件依赖');
      }
      const dir = inside(root, change.dir);
      const selected = scopeContent(dir, candidates(root, change), readArtifacts(change), options);
      const dependencies = artifacts(dir, { artifacts: selected });
      updateFields(change.file, { artifacts: selected });
      return { name, schema: change.schema, artifacts: selected, dependencies };
    }
    if (action === 'publish') return publish(project, read(root, name), options);
    if (action === 'stage') return stage(project, read(root, name), options);
    fail('ACTION', action, '选择 create、schema、list、show、scope、stage 或 publish');
  });
}
