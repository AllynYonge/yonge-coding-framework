// 在 OpenSpec 工件状态上核对审核版本，执行检查并记录审核结果。

import { existsSync, globSync, realpathSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { binding, sourceSchema, statusFor } from './schema-plan.mjs';
import { digest, hashFile, json, read, readState, run, save, within, writeState } from './files.mjs';
import { markdown } from './task-context.mjs';
import { derive } from './derive.mjs';
import { checkProposal } from './check-doc.mjs';
import { inspectPlan } from './task-plan.mjs';
import { impact } from './impact.mjs';
import { findOpenspecDir } from './rule-refs.mjs';

const here = import.meta.dirname;
const execute = promisify(execFile);
const signature = (value) => digest(JSON.stringify(value));
const hash = (file) => existsSync(file) ? hashFile(file) : null;
const config = (dir) => within(dir, 'pmcoder.json');

function artifactHash(file) {
  if (!existsSync(file)) return null;
  if (path.basename(file) !== 'tasks.md') return hashFile(file);
  // 勾选属于实施进度。任务内容、依赖和引用变化仍会使计划审核失效。
  return digest(JSON.stringify(markdown.parse(read(file)), (key, value) =>
    key === 'position' ? undefined : key === 'checked' && typeof value === 'boolean' ? false : value));
}

export function init(dir, template, { create = false, project, store } = {}) {
  if (create || (project && !existsSync(dir))) {
    const name = path.basename(dir);
    const cwd = project ?? process.cwd();
    const storeArgs = store ? ['--store', store] : [];
    const pre = JSON.parse(execFileSync('openspec', ['instructions', 'create', '--json', ...storeArgs], { cwd, encoding: 'utf8' }));
    if (pre.lifecycleError) throw new Error('先解决创建生命周期错误');
    execFileSync('openspec', ['new', 'change', name, '--schema', 'pmcoder-spec-driven', '--json', ...storeArgs], { cwd, encoding: 'utf8' });
    const status = JSON.parse(execFileSync('openspec', ['status', '--change', name, '--json', ...storeArgs], { cwd, encoding: 'utf8' }));
    dir = status.changeRoot;
  }
  const { name: schema } = sourceSchema(dir, template);
  const meta = parse(read(within(dir, '.openspec.yaml')));
  if (path.basename(path.dirname(realpathSync(dir))) !== 'changes' || meta.schema !== schema ||
      meta.preset || meta.archive_state || existsSync(within(dir, 'proposal.md'))) throw new Error('仅初始化本次新建的 PMCoder 变更');
  const written = save(config(dir), JSON.stringify({ template }, null, 2) + '\n', null);
  return { ok: true, schema, template, changeRoot: dir, written, next: 'proposal' };
}

function collect(dir, write = false) {
  if (!existsSync(config(dir))) {
    const { schema } = parse(read(within(dir, '.openspec.yaml')));
    if (schema.startsWith('pmcoder-auto-')) throw new Error('恢复变更的 pmcoder.json 后再继续');
    return { ok: false, phase: 'planning', schema, fix: '缺少 pmcoder.json，先执行 init 初始化变更并确认交付清单' };
  }
  if (!existsSync(within(dir, 'proposal.md'))) {
    const { template } = json(config(dir));
    sourceSchema(dir, template);
    return { ok: true, phase: 'planning', ready: [{ id: 'proposal', template,
      artifacts: ['proposal'], files: ['proposal.md'], state: 'create' }] };
  }
  const result = binding(dir, write);
  if (!result.ok) return result;
  const { units, input, base, pending, written, schema } = result;
  const root = findOpenspecDir(dir);
  const project = path.dirname(root);
  const status = pending ? null : statusFor(dir, schema);
  const versions = new Map();
  const direct = units.filter((u) => u.output === 'tasks').map((u) => u.id);
  const tools = new Map();
  for (const node of result.nodes) {
    const { id, files, requires } = node;
    const artifact = base.artifacts.find((a) => a.id === id.split(':')[0]);
    const unit = units.find((u) => id === 'spec:' + u.id);
    if (id === 'tasks') node.direct = direct;
    const scripts = checks(node);
    const rules = scripts.length && scripts.concat('pipeline.mjs', 'package-lock.json').map((script) => {
      if (!tools.has(script)) tools.set(script, hashFile(path.join(here, script)));
      return tools.get(script);
    });
    const sources = [...(input.sources?.[id] ?? [])].sort();
    const baselines = [];
    if (unit?.module) {
      const base = path.join(root, 'specs/features', unit.module, 'units', unit.id);
      baselines.push(hash(path.join(base, 'spec.md')), hash(path.join(base, unit.id + '.html')));
    }
    if (files.some((f) => f.endsWith('/prototype.html'))) {
      const components = within(dir, path.dirname(files[0]) + '/components.json');
      baselines.push(hash(components));
      if (existsSync(components)) {
        for (const item of Object.values(json(components))) {
          for (const f of [...item.files, item.html]) baselines.push(hashFile(within(project, f)));
        }
      }
      const manifest = path.join(project, 'design-styles/manifest.json');
      baselines.push(hash(manifest));
      const active = existsSync(manifest) && json(manifest).active;
      const cwd = active ? within(project, 'design-styles/' + active) : project;
      const pattern = active ? '**/*.{css,md,json}' : '{src,styles,app}/**/*.css';
      for (const f of globSync(pattern, { cwd }).sort()) baselines.push([f, hashFile(within(cwd, f))]);
    }
    for (const f of files) if (input.base?.[f]) baselines.push(hashFile(within(path.join(root, 'specs'), input.base[f])));
    const output = files.map((f) => artifactHash(within(dir, f)));
    const deps = requires.map((k) => k === 'proposal' && unit?.source ?
      [unit.source, versions.get(k).inputs] : versions.get(k).version);
    const template = hashFile(within(root, 'schemas/' + base.name + '/templates/' + artifact.template));
    const inputs = signature([artifact, template, node, deps, unit, baselines, sources.map((f) => [f, hashFile(within(project, f))])]);
    // 需求审核包含交付清单。单元规范只跟踪自己的需求来源和共享约束。
    const version = signature([inputs, output, id === 'proposal' ? [units.map((u) => [u.id, u.output]), [...input.artifacts].sort()] : null]);
    versions.set(id, { ...node, inputs, version, checker: rules ? signature(rules) : null });
  }
  return { ok: true, status, nodes: [...versions.values()], written, schema: schema.name, pending };
}

// 写入审核或检查记录后，沿用刚核实的工件快照，仅重算依赖就绪状态。
function schedule(dir, snapshot) {
  if (!snapshot.nodes) return snapshot;
  const { status, pending } = snapshot;
  const states = new Map(status?.artifacts.map((a) => [a.id, a.status]));
  const stored = readState(dir).nodes;
  const reviewed = new Map();
  for (const node of snapshot.nodes) {
    const { id, version, inputs, review, requires } = node;
    const prior = stored[id] ?? null;
    const artifacts = node.artifacts.map((key) => states.get(key));
    const complete = artifacts.every((state) => state === 'done');
    const available = pending ? id === 'proposal' : complete || artifacts.includes('ready');
    const ready = available && requires.every((key) => reviewed.get(key).state === 'done');
    const valid = prior?.version === version && review.every((key) => prior.evidence?.[key]?.trim());
    const stale = !!prior?.version && !valid;
    const checkVersion = node.checker && signature([version, node.checker]);
    const checked = !!checkVersion && prior?.checked === checkVersion;
    const state = !ready ? 'blocked' : !pending && !complete ? 'create' :
      valid ? (checkVersion && !checked ? 'check' : 'done') :
      stale && prior.inputs !== inputs ? 'revise' : 'review';
    reviewed.set(id, { ...node, state, stale, checked, checkVersion,
      ...(stale && { changed: prior.inputs !== inputs ? 'inputs' : 'output' }) });
  }
  const nodes = [...reviewed.values()];
  const ready = nodes.filter((n) => !['blocked', 'done'].includes(n.state));
  return { ok: true, nodes, ready, written: snapshot.written, schema: snapshot.schema, pending,
    phase: status?.isPlanningComplete && nodes.every((n) => n.state === 'done') ? 'apply' : 'planning' };
}

export function plan(dir, write = false) {
  return schedule(dir, collect(dir, write));
}

function checks(node) {
  if (node.id === 'proposal') return ['check-doc.mjs'];
  if (node.id.startsWith('spec:')) {
    if (node.files.some((f) => f.endsWith('/prototype.html'))) {
      return ['build-view-prototype.mjs', 'check-view-layout.mjs', 'check-view-format.mjs',
        'viewer/viewer.js', 'viewer/viewer.css', 'viewer/scene.css', 'rule-refs.mjs', 'merge-unit-spec.mjs'];
    }
    return [node.id.includes('-view-') ? 'check-view-format.mjs' : 'check-service-format.mjs', 'rule-refs.mjs', 'merge-unit-spec.mjs'];
  }
  if (node.id === 'tasks') return ['task-plan.mjs', 'task-context.mjs', 'impact.mjs'];
  if (node.id === 'api-design' || node.id === 'data-model') return ['derive.mjs', 'impact.mjs'];
  return node.id === 'testcase' ? ['derive.mjs'] : [];
}

async function checkLocal(dir, node) {
  const results = [];
  const output = node.files.map((f) => artifactHash(within(dir, f)));
  const command = async (script, ...args) => {
    const { stdout } = await execute(process.execPath, [path.join(here, script), ...args], { cwd: path.dirname(findOpenspecDir(dir)), maxBuffer: 16 * 1024 * 1024 });
    return JSON.parse(stdout);
  };
  const file = within(dir, node.files[0]);
  if (node.id === 'proposal') {
    results.push(checkProposal(read(file), 'proposal.md'));
  }
  if (node.id.startsWith('spec:')) {
    const folder = path.dirname(file);
    if (node.files.some((f) => f.endsWith('/prototype.html'))) {
      const components = path.join(folder, 'components.json');
      results.push(await command('build-view-prototype.mjs', folder, ...(existsSync(components) ? ['--components', components] : [])));
      output[1] = hashFile(within(dir, node.files[1]));
      results.push(await command('check-view-layout.mjs', folder));
    } else results.push(await command(node.id.includes('-view-') ? 'check-view-format.mjs' : 'check-service-format.mjs', folder));
  }
  const kind = { 'data-model': 'er', 'api-design': 'api', testcase: 'tests' }[node.id];
  if (kind) for (const [i, f] of node.files.entries()) {
    const base = existsSync(config(dir)) && json(config(dir)).base?.[f];
    const main = base && within(path.join(findOpenspecDir(dir), 'specs'), base);
    results.push(derive(kind, within(dir, f), main, '--write'));
    results.push(derive(kind, within(dir, f), main, '--check'));
    output[i] = hashFile(within(dir, f));
  }
  return { results, version: node.id === 'proposal' ? node.version : signature([node.inputs, output, null]) };
}

// 只复用节点自身的检查。任务引用和跨文档约束可能来自其他变更，每次按现状核对。
async function check(dir, node) {
  const reused = node.checked;
  const { results, version } = reused || node.id === 'tasks'
    ? { results: [], version: node.version } : await checkLocal(dir, node);
  if (node.id === 'tasks') results.push(await inspectPlan(within(dir, node.files[0])));
  if (node.id === 'tasks' || node.id === 'api-design' || node.id === 'data-model') {
    const { ok, errors, unknown } = impact(dir, {}, node.direct);
    results.push({ ok, errors, unknown });
  }
  return { id: node.id, ok: results.every((r) => r.ok), version, reused, results };
}

// 只对已存在的工件做自动处理。独立评审和人工决策需显式交接证据。
export async function advance(dir) {
  const before = plan(dir, true);
  if (!before.ok || !before.nodes) return before;
  const jobs = before.ready.filter((node) => node.state !== 'create' && checks(node).length);
  const settled = await Promise.allSettled(jobs.map((node) => check(dir, node)));
  const reports = settled.map((r, i) => r.status === 'fulfilled' ? r.value :
    { ok: false, id: jobs[i].id, message: r.reason.stdout || r.reason.message });
  const snapshot = jobs.length ? collect(dir) : null;
  const current = snapshot ? schedule(dir, snapshot) : before;
  let written = before.written || reports.some((r) => r.results?.some((item) => item.written));
  for (const [i, report] of reports.entries()) {
    if (!report.ok) continue;
    const node = current.ready?.find((n) => n.id === report.id);
    if (!node || node.state === 'create' || node.version !== report.version || current.pending ||
        node.checker !== jobs[i].checker) {
      report.ok = false;
      report.message = '检查期间输入发生变化，重新推进';
      continue;
    }
    if (report.reused) continue;
    if (writeState(dir, (s) => ({ ...s, nodes: { ...s.nodes, [node.id]: { ...(s.nodes[node.id] ?? {}), checked: node.checkVersion } } }))) {
      written = true;
    }
  }
  const ok = current.ok && !current.pending && reports.every((r) => r.ok);
  const next = snapshot && written ? schedule(dir, snapshot) : current;
  return { ok, schema: current.schema, written,
    phase: next.phase, ready: next.ready, reports, ...(!ok && { fix: '处理报告中的错误，再推进当前批次' }) };
}

export async function accept(dir, id, approval) {
  const before = plan(dir);
  if (!before.ok) return before;
  if (before.pending || !before.nodes) throw new Error('先运行 advance 核对当前动态配置');
  const node = before.ready.find((n) => n.id === id);
  if (!node || !['review', 'revise'].includes(node.state) || node.version !== approval.version) throw new Error('节点不可确认，核实依赖和当前版本 ' + id);
  if (!node.review.every((key) => typeof approval.evidence?.[key] === 'string' && approval.evidence[key].trim())) {
    throw new Error('补齐独立审查或确认记录 ' + node.review.join(', '));
  }
  const report = await check(dir, node);
  if (!report.ok) return { ...report, fix: '先修复未通过的检查' };
  const snapshot = collect(dir);
  const latest = schedule(dir, snapshot).ready?.find((n) => n.id === id);
  if (snapshot.pending || report.version !== node.version || latest?.version !== node.version ||
      latest.checker !== node.checker) throw new Error('检查期间发生变化，按最新版本重新审核 ' + id);
  const record = {
    inputs: node.inputs,
    version: node.version,
    evidence: approval.evidence,
    ...(node.checkVersion && { checked: node.checkVersion }),
    ...(id === 'proposal' && { snapshot: read(within(dir, 'proposal.md')) }),
    ...(id.startsWith('spec:') && { proposalSnapshot: read(within(dir, 'proposal.md')) }),
  };
  const written = writeState(dir, (s) => ({ ...s, nodes: { ...s.nodes, [id]: record } }));
  return { ok: true, written, id, revised: node.stale, reused: report.reused, ready: schedule(dir, snapshot).ready };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , action, dir, id, approval] = process.argv;
  await run(action, () => {
    if (action === 'init') return init(dir, id);
    if (action === 'plan') return plan(dir);
    if (action === 'advance') return advance(dir);
    if (action === 'accept') return accept(dir, id, json(approval));
    throw new Error('需要 init、plan、advance 或 accept');
  });
}
