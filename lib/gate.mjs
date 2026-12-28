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

const configFile = '.pmcoder/config.yaml';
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
const systemFiles = match(['.pmcoder/changes/**', '.pmcoder/knowledge/**', '.pmcoder/poc/**']);
const datePrefix = /^\d{4}-\d{2}-\d{2}-/;
// 归档把变更目录移到 archive/<日期>-<名称>，证据版本按归档前的路径计算，续跑时才能复用
const canonical = file => file.replace(/^\.pmcoder\/changes\/archive\/\d{4}-\d{2}-\d{2}-/, '.pmcoder/changes/');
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
  if (options.base && base && !git(root, 'merge-base', 'HEAD', base).trim().startsWith(base)) {
    unresolved.add('目标基线已前进，合入最新目标后重新验收');
  }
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
  return { report, checks, files, checkPaths };
}

function snapshot(project, options) {
  const { report, checks, files, checkPaths } = impact(project, options);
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
  return { report, checks, entries, version, checkPaths };
}

// 变更目录下的设计、计划、单元与规则草稿参与验收；change.md 由 CLI 维护，evidence/ 存放复核回执
function changeInput(file, change) {
  if (!change) return false;
  const hit = file.match(/^\.pmcoder\/changes\/(?:archive\/(\d{4}-\d{2}-\d{2}-))?([^/]+)\/(.*)$/);
  if (!hit || hit[2].replace(datePrefix, '') !== change) return false;
  const rest = hit[3];
  return rest !== 'change.md' && rest !== 'archive-progress.json' && !rest.startsWith('evidence/');
}

function candidate(project, options, entries) {
  const dir = mkdtempSync(path.join(tmpdir(), 'pmcoder-candidate-'));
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

async function runCheck(project, id, command, version, cwd) {
  const [executable, ...args] = command;
  const run = spawn(executable, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  const chunks = [];
  run.stdout.on('data', chunk => chunks.push(chunk));
  run.stderr.on('data', chunk => chunks.push(chunk));
  const [exit, signal] = await once(run, 'close');
  const log = path.join(project.cache, version, encodeURIComponent(id) + '.log');
  const output = Buffer.concat(chunks);
  save(log, output);
  return { id, command, version, exit, signal, log, hash: digest(output) };
}

function evaluate(receipt, version, command) {
  if (!receipt) return 'missing';
  if (version !== receipt.version || JSON.stringify(receipt.command) !== JSON.stringify(command)) return 'stale';
  if (receipt.error || receipt.exit !== 0) return 'failed';
  if (!existsSync(receipt.log) || digest(readFileSync(receipt.log)) !== receipt.hash) return 'missing';
  return 'passed';
}

export async function check(project, options = {}) {
  const { report, checks, entries, version, checkPaths } = snapshot(project, options);
  const receiptPath = path.join(project.cache, 'checks-' + digest(options.change || '') + '.json');
  const previous = existsSync(receiptPath) ? JSON.parse(readFileSync(receiptPath, 'utf8')) : {};
  const receipts = { ...previous.receipts };
  const runId = options.run ? randomUUID() : previous.runId;
  const persist = () => save(receiptPath, JSON.stringify({ version, runId, receipts }));
  const remember = passed => {
    if (options.record) save(options.record, JSON.stringify({ start: options.start, head: options.head, passed }));
  };
  if (options.run) {
    remember(false);
    delete receipts['independent-review'];
    for (const id of report.requiredChecks) delete receipts[id];
    persist();
  }
  const results = [];
  for (const id of report.requiredChecks) {
    if (!Object.hasOwn(checks, id)) continue;
    const { command, inputs } = checks[id];
    const included = match(inputs);
    const selected = inputs.length ? entries.filter(([file]) => included(file) || file === configFile ||
      changeInput(file, options.change) || checkPaths.get(id).has(file) || Object.hasOwn(options.publishing || {}, file)) : entries;
    const key = inputs.length ? digest(JSON.stringify([command, inputs, stableEntries(project, options, selected), report.base, options.goal])) : version;
    if (options.run) {
      const isolated = Object.keys(options.publishing || {}).length > 0;
      const cwd = isolated ? candidate(project, options, entries) : project.root;
      try {
        receipts[id] = await runCheck(project, id, command, key, cwd);
      } finally {
        if (isolated) rmSync(cwd, { recursive: true, force: true });
      }
      persist();
    }
    results.push({ id, status: evaluate(receipts[id], key, command), evidence: receipts[id] });
  }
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
      persist();
    }
    const receipt = receipts['independent-review'];
    results.push({ id: 'independent-review', status: evaluate(receipt, reviewVersion, ['review']), evidence: receipt });
  }
  if (snapshot(project, options).version !== version) report.unresolved.push('检查期间候选内容发生变化，重新运行');
  const ok = !report.unresolved.length && results.every(item => item.status === 'passed');
  if (options.run || options.receipt) remember(ok);
  return { ...report, version, reviewVersion, results, ok, completed: results.filter(item => item.status === 'passed').map(item => item.id),
    errors: ok ? [] : [{ code: 'BLOCKED', message: '验收尚有缺口', fix: '处理 unresolved 及未通过项，运行 check --run，按要求提供独立复核' }] };
}
