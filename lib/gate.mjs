import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, readFileSync, mkdtempSync, rmSync, mkdirSync, copyFileSync, symlinkSync, lstatSync, readlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import picomatch from 'picomatch';
import { parseDocument } from 'yaml';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { digest, fail, fingerprint, git, inside, save, scan } from './project.mjs';
import { schemaName } from './lifecycle.mjs';
import { autoConfig } from './auto-schema.mjs';

const configFile = 'truss/config.yaml';
const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/).refine(id => id !== 'independent-review');
const strings = z.array(z.string().min(1));
const config = z.strictObject({
  schema: schemaName.optional(),
  auto: autoConfig.optional(),
  checks: z.record(name, z.strictObject({ command: strings.min(1), inputs: strings.default([]) })).default({}),
  rules: z.record(name, z.strictObject({
    paths: strings.min(1), contracts: strings.default([]), consumers: strings.default([]),
    checks: z.array(name).min(1), review: z.boolean().default(false),
  })).default({}),
});

function policies({ root, repo }, base) {
  const local = inside(root, configFile);
  const current = existsSync(local) ? readFileSync(local, 'utf8') : '{}';
  const sources = [current];
  if (repo && base && git(root, 'ls-tree', base, '--', configFile)) {
    sources.push(git(root, 'show', base + ':' + configFile));
  }
  const versions = [...new Set(sources)].map(text => {
    const doc = parseDocument(text);
    if (doc.errors.length) throw doc.errors[0];
    const { checks, rules } = config.parse(doc.contents === null ? {} : doc.toJS());
    return { checks, rules };
  });
  return versions.filter((value, i) => i === 0 || !isDeepStrictEqual(value, versions[0]));
}

const match = patterns => picomatch(patterns, { dot: true, nonegate: true });
const systemFiles = match(['truss/changes/**', 'truss/knowledge/**', 'truss/poc/**']);
const datePrefix = /^\d{4}-\d{2}-\d{2}-/;
// 归档把变更目录移到 archive/<日期>-<名称>，证据版本按归档前的路径计算，续跑时才能复用
const canonical = file => file.replace(/^truss\/changes\/archive\/\d{4}-\d{2}-\d{2}-/, 'truss/changes/');
const linkPattern = /\]\(\s*([^)\s]+)\s*\)|^[ \t]*\[[^\]]+\]:[ \t]*(\S+)/gm;
const fencePattern = /(```[\s\S]*?```|~~~[\s\S]*?~~~)/g;

// 归档把变更目录移深一层，并重写其中指向项目文件的相对链接。
// 摘要把链接换成解析后的项目内路径：先按归档前的目录解析，找不到时按当前目录解析，结果归一回进行中的路径。
// 重写器不改代码块、失效链接与 plan.md，三者按同一顺序解析后结果不变；known 是 publish 自己会写入的目标，视为已存在
function resolveLinks(root, file, text, known) {
  const dirs = new Set([path.posix.dirname(canonical(file)), path.posix.dirname(file)]);
  const from = (dir, part) => {
    const resolved = path.posix.normalize(path.posix.join(dir, part));
    return resolved.startsWith('../') ? null : resolved;
  };
  const locate = part => {
    for (const dir of dirs) {
      const resolved = from(dir, part);
      if (resolved && (known.has(resolved) || existsSync(path.join(root, resolved)))) return resolved;
    }
    return null;
  };
  return text.split(fencePattern).map((segment, index) => index % 2 ? segment : segment.replace(linkPattern, (whole, inline, definition) => {
    const url = inline ?? definition;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(url)) return whole;
    const at = url.indexOf('#');
    const part = at >= 0 ? url.slice(0, at) : url;
    if (!part) return whole;
    let decoded;
    try {
      decoded = decodeURI(part);
    } catch {
      return whole;
    }
    const resolved = locate(decoded);
    return resolved ? whole.replace(url, canonical(resolved) + (at >= 0 ? url.slice(at) : '')) : whole;
  })).join('');
}

// 归档后旧路径已从工作树消失、新路径指向同一份内容，按归档前的路径归并后计算版本
// 发布目标由 publish 写入并核对结果，不参与版本计算，重跑 publish 时已有证据才继续有效
function stableEntries(project, options, entries) {
  const managed = new Set(options.targets ?? []);
  const known = new Set([...managed, ...Object.keys(options.publishing || {})]);
  const stable = new Map();
  for (const [file, hash] of entries) {
    if (managed.has(file)) continue;
    const key = canonical(file);
    const value = hash && file.endsWith('.md') && changeInput(file, options.change)
      ? digest(resolveLinks(project.root, file, readFileSync(path.join(project.root, file), 'utf8'), known))
      : hash;
    if (!stable.has(key) || stable.get(key) === null) stable.set(key, value);
  }
  return [...stable].sort(([left], [right]) => left.localeCompare(right));
}

export function impact(project, options = {}) {
  const { root } = project;
  const scanResult = scan(project, options.base ?? options.start);
  const { base, files } = scanResult;
  let changed = scanResult.changed;
  const policiesByVersion = policies(project, base);
  if (options.base && options.start !== undefined && options.start !== base) {
    const initial = scan(project, options.start);
    const paths = new Set([...changed, ...initial.changed]);
    changed = [...paths].sort();
    for (const policy of policies(project, initial.base)) {
      if (!policiesByVersion.some(existing => isDeepStrictEqual(existing, policy))) policiesByVersion.push(policy);
    }
  }
  const affected = new Map();
  const required = new Set();
  const checkPaths = new Map();
  const unresolved = new Set();
  const covered = new Set();
  // 发布目标由 publish 写入并核对结果，验收时还不是候选内容，不参与影响
  const targets = new Set(options.targets ?? []);
  const relevant = [...new Set([...changed.filter(file => !systemFiles(file) && !targets.has(file)), ...Object.keys(options.publishing || {})])].sort();
  const policyChanged = policiesByVersion.length > 1;
  let review = Boolean(options.review);
  for (const policy of policiesByVersion) {
    for (const [id, rule] of Object.entries(policy.rules)) {
      const patterns = [...rule.paths, ...rule.contracts, ...rule.consumers];
      const hits = relevant.filter(match(patterns));
      if (!hits.length && !policyChanged) continue;
      hits.forEach(file => covered.add(file));
      for (const check of rule.checks) {
        required.add(check);
        const paths = checkPaths.get(check) ?? new Set();
        for (const file of hits) paths.add(file);
        checkPaths.set(check, paths);
      }
      review ||= rule.review;
      const item = affected.get(id) ?? { id, hits: [], contracts: [], consumers: [] };
      for (const [key, values] of Object.entries({ hits, contracts: rule.contracts, consumers: rule.consumers })) {
        item[key] = [...new Set([...item[key], ...values])].sort();
      }
      affected.set(id, item);
    }
  }
  const checks = { ...policiesByVersion[0].checks };
  for (const [index, policy] of policiesByVersion.slice(1).entries()) {
    for (const id of [...required]) {
      const prior = policy.checks[id];
      if (prior && !Object.hasOwn(checks, id)) {
        checks[id] = prior;
      } else if (prior && JSON.stringify(prior) !== JSON.stringify(checks[id])) {
        const baselineId = 'baseline-' + id + ':required' + (index || '');
        checks[baselineId] = prior;
        checkPaths.set(baselineId, checkPaths.get(id));
        required.add(baselineId);
      }
    }
  }
  const behind = Boolean(options.base && base && !git(root, 'merge-base', 'HEAD', base).trim().startsWith(base));
  const manifest = inside(root, 'package.json');
  const hasTest = existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf8')).scripts?.test;
  if (hasTest && (!required.size || relevant.some(file => !covered.has(file) && file !== configFile))) {
    checks['npm:test'] = { command: ['npm', 'test'], inputs: [] };
    required.add('npm:test');
  }
  const high = match(['**/*openapi*', '**/*.proto', '**/migrations/**', '**/schema.prisma', '**/*.graphql', '**/*.graphqls']);
  for (const file of relevant.filter(high)) {
    review = true;
    if (!covered.has(file)) unresolved.add('需要为公共契约配置检查 ' + file);
  }
  if (policiesByVersion.length > 1) review = true;
  if (!required.size) unresolved.add('请配置匹配的 rules 和 checks，或提供 npm test');
  for (const id of required) {
    if (!Object.hasOwn(checks, id)) unresolved.add('缺少检查定义 ' + id);
  }
  const requiredChecks = [...required].sort();
  const rules = [...affected.values()];
  const report = { base, changed, affected: rules, requiredChecks, review, unresolved: [...unresolved] };
  if (behind) report.unresolved.unshift('目标基线已前进，合入最新目标后重新验收');
  return { report, checks, files, checkPaths, behind, missingPolicy: unresolved.size > 0 };
}

function snapshot(project, options) {
  const { report, checks, files, checkPaths, behind, missingPolicy } = impact(project, options);
  const publishing = options.publishing || {};
  const inputs = [...new Set([...files, ...report.changed, ...Object.keys(publishing)])].sort();
  // Git 会同时列出已删除的软链和替代它的目录下的文件。
  const directories = new Set();
  for (const file of files) {
    let parent = path.posix.dirname(file);
    while (parent !== '.' && !directories.has(parent)) {
      directories.add(parent);
      parent = path.posix.dirname(parent);
    }
  }
  const entries = inputs.filter(file => !systemFiles(file) || changeInput(file, options.change))
    .filter(file => !directories.has(file))
    .map(file => [file, Object.hasOwn(publishing, file) ? digest(publishing[file].text) : fingerprint(project.root, file)]);
  const stable = stableEntries(project, options, entries);
  const version = digest(JSON.stringify([report.base, report.affected, checks, stable, options.change, options.goal, report.review]));
  return { report, checks, entries, version, checkPaths, behind, missingPolicy };
}

// change.md 通过变更语义摘要参与验收，注释与证据不计入版本。
function changeInput(file, change) {
  if (!change) return false;
  const hit = file.match(/^truss\/changes\/(?:archive\/(\d{4}-\d{2}-\d{2}-))?([^/]+)\/(.*)$/);
  if (!hit || hit[2].replace(datePrefix, '') !== change) return false;
  const rest = hit[3];
  return rest !== 'change.md' && rest !== 'archive-progress.json' && !rest.startsWith('evidence/');
}

function candidate(project, options, entries) {
  const dir = mkdtempSync(path.join(tmpdir(), 'truss-candidate-'));
  try {
    for (const [file, hash] of entries) {
      if (!hash) continue;
      const target = inside(dir, file);
      mkdirSync(path.dirname(target), { recursive: true });
      if (Object.hasOwn(options.publishing, file)) {
        save(target, options.publishing[file].text);
        continue;
      }
      const source = path.join(project.root, file);
      if (lstatSync(source).isSymbolicLink()) symlinkSync(readlinkSync(source), target);
      else copyFileSync(source, target);
    }
    const deps = path.join(project.root, 'node_modules');
    if (existsSync(deps)) symlinkSync(deps, path.join(dir, 'node_modules'), 'junction');
    return dir;
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

async function runCheck({ id, command, version, log }, cwd) {
  const [executable, ...args] = command;
  const run = spawn(executable, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const chunks = [];
  run.stdout.on('data', chunk => chunks.push(chunk));
  run.stderr.on('data', chunk => chunks.push(chunk));
  const [exit, signal] = await once(run, 'close');
  const output = Buffer.concat(chunks);
  save(log, output);
  return { id, command, version, exit, signal, log, hash: digest(output) };
}

function evaluate(receipt, { id, version, command, log }) {
  if (!receipt) return 'missing';
  if (receipt.id !== id || version !== receipt.version || !isDeepStrictEqual(receipt.command, command)) return 'stale';
  if (receipt.error || receipt.signal || receipt.exit !== 0) return 'failed';
  if (receipt.log !== log || !lstatSync(log, { throwIfNoEntry: false })?.isFile() || digest(readFileSync(log)) !== receipt.hash) return 'missing';
  return 'passed';
}

// 只认同一检查有实测日志的失败与新版通过，重试本身不能证明发生过修订。
function reworkEvent(cache, prior, current) {
  if (!prior || current.exit !== 0 || prior.id !== current.id || !isDeepStrictEqual(prior.command, current.command)) return;
  if (prior.exit === 0) return prior.rework;
  if (!(prior.exit > 0) || prior.signal || prior.version === current.version) return;
  const log = path.join(cache, prior.version, encodeURIComponent(prior.id) + '.log');
  if (prior.log === log && lstatSync(log, { throwIfNoEntry: false })?.isFile() && digest(readFileSync(log)) === prior.hash) {
    return { from: prior.version, to: current.version };
  }
}

function guidance({ report, behind, missingPolicy }, results, changed, options) {
  const steps = [];
  if (behind) steps.push({ action: 'update-base', fix: '合入最新目标基线后重新验收' });
  if (missingPolicy) {
    steps.push({ action: 'resolve-policy', fix: '按 unresolved 补齐 truss/config.yaml 的 rules、checks 或项目测试入口' });
  }
  if (changed) steps.push({ action: 'retry-snapshot', fix: '确认候选内容稳定后重新验收' });
  const checks = results.filter(item => item.id !== 'independent-review');
  const failed = checks.filter(item => item.status === 'failed').map(item => item.id);
  const pending = checks.filter(item => ['missing', 'stale'].includes(item.status)).map(item => item.id);
  const scope = options.change ? ' --change ' + options.change : (options.review ? ' --review' : '');
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
  const command = 'truss check' + scope + (options.root ? ' --root ' + quote(options.root) : '') +
    (options.base && !options.change ? ' --base ' + quote(options.base) : '');
  if (failed.length) steps.push({ action: 'repair-check', checks: failed,
    fix: '查看失败项 evidence.log 并修复' + (pending.length ? '' : '，再执行 ' + command + ' --run') });
  if (pending.length) steps.push({ action: 'run-checks', checks: pending, fix: '执行 ' + command + ' --run' });
  if (!steps.length && report.review && results.at(-1).status !== 'passed') {
    steps.push({ action: 'request-review', fix: '将 reviewVersion、差异和原始日志交给未参与设计与实施的独立复核者，取得 PASS 回执后执行 ' + command + ' --receipt <文件>' });
  }
  return steps;
}

export async function check(project, options = {}) {
  const initial = snapshot(project, options);
  const { report, checks, entries, version, checkPaths } = initial;
  const receiptPath = path.join(project.cache, 'checks-' + digest(options.change || '') + '.json');
  const previous = existsSync(receiptPath) ? JSON.parse(readFileSync(receiptPath, 'utf8')) : {};
  const receipts = { ...previous.receipts };
  let runId = previous.runId;
  const persist = () => save(receiptPath, JSON.stringify({ version, runId, receipts }));
  const remember = passed => {
    if (options.record) save(options.record, JSON.stringify({ start: options.start, head: options.head, passed }));
  };
  const plans = [];
  const pending = [];
  const executed = [];
  const reused = [];
  const isolated = Object.keys(options.publishing || {}).length > 0;
  for (const id of report.requiredChecks) {
    if (!Object.hasOwn(checks, id)) continue;
    const { command, inputs } = checks[id];
    const included = match(inputs);
    const selected = inputs.length ? entries.filter(([file]) => included(file) || file === configFile ||
      changeInput(file, options.change) || checkPaths.get(id).has(file) || Object.hasOwn(options.publishing || {}, file)) : entries;
    const key = inputs.length ? digest(JSON.stringify([command, inputs, stableEntries(project, options, selected), report.base, options.goal])) : version;
    const plan = { id, command, version: key, log: path.join(project.cache, key, encodeURIComponent(id) + '.log') };
    plans.push(plan);
    if (!options.run) continue;
    if (!options.force && evaluate(receipts[id], plan) === 'passed') reused.push(id);
    else pending.push(plan);
  }
  if (pending.length) {
    remember(false);
    runId = randomUUID();
    delete receipts['independent-review'];
    for (const { id } of pending) delete receipts[id];
    // 执行中断时，旧成功不能覆盖本轮失败。候选稳定后才提交新证据。
    persist();
    for (const plan of pending) {
      const cwd = isolated ? candidate(project, options, entries) : project.root;
      try {
        const receipt = await runCheck(plan, cwd);
        const rework = options.change && reworkEvent(project.cache, previous.receipts?.[plan.id], receipt);
        if (rework) receipt.rework = rework;
        receipts[plan.id] = receipt;
        executed.push(plan.id);
      } finally {
        if (isolated) rmSync(cwd, { recursive: true, force: true });
      }
    }
  }
  const results = plans.map(plan => ({ id: plan.id, status: evaluate(receipts[plan.id], plan), evidence: receipts[plan.id] }));
  // 执行方式只用于展示，不参与独立复核版本。
  const reviewVersion = digest(JSON.stringify([version, runId, results]));
  if (report.review) {
    if (options.receipt) {
      if (report.unresolved.length || results.some(r => r.status !== 'passed')) fail('PENDING', '复核缺少有效的实测依据', '完成所有检查后再独立复核');
      const source = path.resolve(project.root, options.receipt);
      const review = z.object({ version: z.string(), reviewer: z.string().trim().min(1),
        verdict: z.literal('PASS'), findings: z.string().trim().min(1) }).parse(JSON.parse(readFileSync(source, 'utf8')));
      if (review.version !== reviewVersion) fail('STALE_REVIEW', '复核回执与本次验收不匹配', '使用当前 reviewVersion 重新取得独立复核');
      const log = path.join(project.cache, version, 'review.json');
      const text = JSON.stringify(review);
      save(log, text);
      receipts['independent-review'] = { version: reviewVersion, command: ['review'], reviewer: review.reviewer, log, hash: digest(text), exit: 0 };
    }
    const receipt = receipts['independent-review'];
    const expected = { version: reviewVersion, command: ['review'], log: path.join(project.cache, version, 'review.json') };
    results.push({ id: 'independent-review', status: evaluate(receipt, expected), evidence: receipt });
  }
  const changed = snapshot(project, options).version !== version;
  if (!changed && options.recordEvidence) await options.recordEvidence(results);
  if (!changed && (pending.length || (report.review && options.receipt))) persist();
  const nextSteps = guidance(initial, results, changed, options);
  if (changed) report.unresolved.push('检查期间候选内容发生变化，重新运行');
  const ok = !report.unresolved.length && results.every(item => item.status === 'passed');
  if (options.run || options.receipt) remember(ok);
  return { ...report, version, reviewVersion, results, ok, completed: results.filter(item => item.status === 'passed').map(item => item.id),
    executed, reused, nextSteps,
    errors: ok ? [] : [{ code: 'BLOCKED', message: '验收尚有缺口', fix: nextSteps.map(step => step.fix).join('。') }] };
}
