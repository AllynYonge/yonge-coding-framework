// 核对当前版本的测试证据，并将用户验收绑定到审核通过的计划、实现和测试。

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testSummary } from './derive.mjs';
import { digest, hashFile, json, read, readState, run, save, within, writeState } from './files.mjs';
import { plan as workflow } from './pipeline.mjs';
import { parsePlan } from './task-plan.mjs';

const pair = ({ id, file }) => JSON.stringify([id, file]);
const TC_RE = /(?<![\w.-])TC-(?:\d+\.(?:FT|ET)|ST|BT|IT)\.\d+(?![\w.-])/g;

function expandFiles(project, rel) {
  const target = within(project, rel);
  const stat = statSync(target, { throwIfNoEntry: false });
  if (!stat) return [];
  if (!stat.isDirectory()) return [rel.split(path.sep).join('/')];
  const out = [];
  for (const child of readdirSync(target).sort()) {
    if (child === 'node_modules' || child === '.git') continue;
    out.push(...expandFiles(project, path.join(rel, child)));
  }
  return out;
}

function detectFramework(project) {
  const pkgPath = path.join(project, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = json(pkgPath);
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    if (deps.vitest) return 'vitest';
    if (deps.jest) return 'jest';
    if (deps['@playwright/test']) return 'playwright';
    if (typeof pkg.scripts?.test === 'string' && pkg.scripts.test.includes('node --test')) return 'node';
  }
  const pyPath = path.join(project, 'pyproject.toml');
  if (existsSync(pyPath) && read(pyPath).includes('pytest')) return 'pytest';
  return undefined;
}

export function resolveTestPlan(dir, project, explicit) {
  const planFile = within(dir, 'test-plan.json');
  const raw = explicit ?? (existsSync(planFile) ? json(planFile) : {});
  const tasksPath = within(dir, 'tasks.md');
  const tasksFiles = existsSync(tasksPath)
    ? [...new Set([...parsePlan(read(tasksPath), true).tasks.values()].flatMap((t) => t.files))]
        .flatMap((rel) => expandFiles(project, rel))
    : [];
  const sources = Array.isArray(raw.sources) && raw.sources.length ? raw.sources : [...new Set(tasksFiles)].sort();
  let expected = raw.expected;
  if (!Array.isArray(expected)) {
    const cases = new Set(testSummary(readFileSync(path.join(dir, 'testcase.md'), 'utf8')).ids);
    const seen = new Set();
    expected = [];
    for (const rel of sources) {
      const text = readFileSync(within(project, rel), 'utf8');
      for (const id of text.match(TC_RE) ?? []) {
        if (!cases.has(id)) continue;
        const entry = { id, file: rel };
        const key = pair(entry);
        if (seen.has(key)) continue;
        seen.add(key);
        expected.push(entry);
      }
    }
  }
  const framework = raw.framework ?? detectFramework(project);
  return { ...raw, ...(framework ? { framework } : {}), sources, expected, conflicts: raw.conflicts ?? [] };
}

// 同一用例可由多个文件验证，预期清单在执行前确定。
export function snapshot(dir, project, plan) {
  const cases = testSummary(readFileSync(path.join(dir, 'testcase.md'), 'utf8')).ids;
  const expected = plan.expected;
  if (!Array.isArray(expected) || !Array.isArray(plan.sources) || !plan.sources.length ||
      new Set(expected.map(pair)).size !== expected.length ||
      expected.some((e) => !e.id || !e.file) || cases.some((id) => !expected.some((e) => e.id === id))) {
    throw new Error('列出被测文件，为每条详细用例声明唯一的编号与测试文件组合');
  }
  const hash = createHash('sha256');
  const add = (name, data) => hash.update(JSON.stringify([name, data.length])).update(data);
  add('testcase.md', readFileSync(path.join(dir, 'testcase.md')));
  add('expected', Buffer.from(JSON.stringify(expected)));
  const { conflicts = [] } = plan;
  if (!Array.isArray(conflicts)) throw new Error('conflicts 必须是未决冲突数组');
  if (conflicts.length) add('conflicts', Buffer.from(JSON.stringify(conflicts)));
  const root = realpathSync(project);
  const files = [...new Set([...plan.sources, ...expected.map((e) => e.file)])].sort();
  for (const file of files) {
    const real = realpathSync(path.resolve(root, file));
    if (path.isAbsolute(file) || !real.startsWith(root + path.sep)) throw new Error('文件超出项目目录 ' + file);
    add(file, readFileSync(real));
  }
  return { ok: true, version: hash.digest('hex'), files, expected, conflicts };
}

export function matchResults(expected, rows) {
  const actual = new Set();
  for (const row of rows) {
    if (actual.has(pair(row)) || !['passed', 'failed', 'skipped'].includes(row.status)) {
      throw new Error('重复结果或无法识别的状态 ' + pair(row));
    }
    actual.add(pair(row));
  }
  const planned = new Set(expected.map(pair));
  return { missing: expected.filter((e) => !actual.has(pair(e))), unexpected: rows.filter((r) => !planned.has(pair(r))) };
}

export function verify(dir, project, plan, results) {
  const { version, expected, conflicts } = snapshot(dir, project, plan);
  // 冲突会撤销本轮结果。清空冲突后内容摘要可能相同，仍需一次新的执行。
  if (conflicts.length) results.invalidated = true;
  const { missing, unexpected } = matchResults(expected, results.actual);
  const stale = results.invalidated === true || version !== results.version;
  const passed = results.actual.filter((r) => r.status === 'passed');
  const failed = results.actual.filter((r) => r.status === 'failed');
  const skipped = results.actual.filter((r) => r.status === 'skipped');
  const reportPath = path.join(dir, 'test-report.md');
  const reportMatches = existsSync(reportPath) ? readFileSync(reportPath, 'utf8').includes(version) : Boolean(results.raw);
  const rawMatches = results.raw ? results.exitCode === 0 && hashFile(within(dir, results.raw.file)) === results.raw.hash : !plan.framework;
  const ok = rawMatches && !stale && reportMatches && !conflicts.length && !missing.length && !unexpected.length && !failed.length && !skipped.length;
  return { ok, version, stale, reportMatches, missing, unexpected, conflicts, passed: passed.length,
    rawMatches, executed: passed.length + failed.length, failed, skipped,
    ...(!ok && { fix: conflicts.length ? '核实冲突的验收依据，解决后重测' : '核对清单、测试报告和结果，修正后用当前版本重测' }) };
}

function verifyRun(dir, project, record = false) {
  const plan = resolveTestPlan(dir, project);
  const state = readState(dir);
  const legacyFile = within(dir, 'test-results.json');
  const results = state.tests ?? (existsSync(legacyFile) ? json(legacyFile) : null);
  if (!results) throw new Error('尚未运行测试，先执行 run-tests.mjs 采集当前版本证据');
  if (record && Array.isArray(plan.conflicts) && plan.conflicts.length && !results.invalidated) {
    const updated = { ...results, invalidated: true };
    const written = writeState(dir, (s) => ({ ...s, tests: updated }));
    if (existsSync(legacyFile)) save(legacyFile, JSON.stringify(updated, null, 2) + '\n');
    return { ok: false, stale: true, written, conflicts: plan.conflicts, fix: '核实冲突的验收依据，解决后重测' };
  }
  return verify(dir, project, plan, results);
}

// 脚手架任务可以声明目录，目录内的新增、删除和修改都影响验收。
function implementation(project, name) {
  const file = within(project, name);
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory()) return hashFile(file);
  return readdirSync(file).sort().map((child) => [child, implementation(project, path.join(name, child))]);
}

// 查询只读。只有用户确认了展示给他的版本，才把验收写回任务审核记录。
export function acceptance(dir, project, approval) {
  const current = workflow(dir);
  if (!current.ok || current.phase !== 'apply') throw new Error('先完成当前版本的规划和审核');
  const { tasks, errors } = parsePlan(read(within(dir, 'tasks.md')));
  const items = [...tasks.values()];
  if (errors.length || items.some((t) => !t.done)) throw new Error('修正计划并完成全部任务后再验收');
  const tests = current.nodes.some((n) => n.id === 'testcase') ? verifyRun(dir, project) : null;
  if (tests && !tests.ok) return { ...tests, accepted: false };
  const files = [...new Set(items.flatMap((t) => t.files))].sort();
  const sources = files.map((name) => [name, implementation(project, name)]);
  const missing = sources.filter(([, hash]) => hash === null).map(([name]) => name);
  const state = readState(dir);
  const tasksNode = state.nodes.tasks;
  if (!tasksNode?.version) throw new Error('缺少任务计划审核记录');
  const version = digest(JSON.stringify([tasksNode.version, sources, tests?.version]));
  const complete = (entry) => entry?.version === version &&
    JSON.stringify(entry.deleted ?? []) === JSON.stringify(missing) &&
    [entry.verification, entry.confirmation].every((v) => typeof v === 'string' && v.trim());
  if (approval !== undefined) {
    if (!complete(approval)) throw new Error('核对当前版本、已确认删除的文件、验证结果和用户明确验收记录');
    const written = writeState(dir, (s) => ({ ...s, acceptance: approval }));
    return { ok: true, accepted: true, version, written };
  }
  const accepted = complete(state.acceptance);
  return { ok: accepted, accepted, version, files, missing, ...(accepted ? { evidence: state.acceptance } :
    { stale: !!state.acceptance, fix: '核实当前实现，展示验证结果并取得用户验收' }) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , step, dir, project, approval] = process.argv;
  await run(step, () => {
    if (step === 'acceptance') return acceptance(dir, project, approval ? json(approval) : undefined);
    if (step === 'verify') return verifyRun(dir, project, true);
    if (step === 'snapshot') return snapshot(dir, project, resolveTestPlan(dir, project));
    throw new Error('需要 snapshot、verify 或 acceptance');
  });
}
