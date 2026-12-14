// 运行项目测试，按用例编号和文件汇总各框架的报告，并记录被测版本。

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function collect(framework, report, project) {
  const grouped = new Map();
  const priority = ['passed', 'skipped', 'failed'];
  function add(file, title, status) {
    if (!priority.includes(status)) throw new Error('未知测试状态 ' + status);
    const ids = title.match(/(?<![\w.-])TC-(?:\d+\.(?:FT|ET)|ST|BT|IT)\.\d+(?![\w.-])/g) ?? [];
    for (const id of ids) {
      const row = { id, file: path.relative(project, path.resolve(project, file)).split(path.sep).join('/'), status };
      const key = JSON.stringify([row.id, row.file]);
      if (!grouped.has(key) || priority.indexOf(grouped.get(key).status) < priority.indexOf(status)) grouped.set(key, row);
    }
  }
  if (['vitest', 'jest'].includes(framework)) {
    for (const suite of report.testResults) for (const a of suite.assertionResults) {
      add(suite.name, a.fullName, ['pending', 'todo', 'disabled'].includes(a.status) ? 'skipped' : a.status);
    }
  } else if (framework === 'pytest') {
    for (const t of report.tests) add(t.nodeid.split('::')[0], t.nodeid, t.outcome === 'error' ? 'failed' : t.outcome);
  } else if (framework === 'playwright') {
    const walk = (s) => {
      for (const spec of s.specs) for (const t of spec.tests) {
        const last = t.results.at(-1);
        if (!last) continue;
        add(path.resolve(report.config.rootDir, spec.file), spec.title,
          ['timedOut', 'interrupted'].includes(last.status) ? 'failed' : last.status);
      }
      s.suites?.forEach(walk);
    };
    report.suites.forEach(walk);
  } else if (framework === 'node') {
    for (const t of report) add(t.file, t.name, t.status);
  } else throw new Error('未配置报告类型 ' + framework);
  return [...grouped.values()];
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , schemaDir, dir, project, rawArg, ...command] = process.argv;
  const shared = (file) => import(pathToFileURL(path.resolve(schemaDir, 'scripts', file)));
  const { resolveTestPlan, snapshot, matchResults } = await shared('evidence.mjs');
  const { hashFile, json, run, within, writeState } = await shared('files.mjs');
  await run('run', () => {
    const raw = !rawArg || rawArg === '-' || rawArg === 'auto'
      ? '.pmcoder/runs/run-' + Date.now() + '-' + randomUUID().slice(0, 8) + '.json'
      : rawArg;
    const file = within(dir, raw);
    if (!command.length || existsSync(file)) throw new Error('指定测试命令和本轮独有的报告路径');
    mkdirSync(path.dirname(file), { recursive: true });
    const plan = resolveTestPlan(dir, project);
    const { version, conflicts } = snapshot(dir, project, plan);
    const env = { ...process.env, PMCODER_REPORT: file };
    delete env.NODE_TEST_CONTEXT;
    const child = spawnSync(command[0], command.slice(1), { cwd: project, stdio: ['ignore', 2, 2], env });
    if (child.error) throw child.error;
    if (child.signal || version !== snapshot(dir, project, resolveTestPlan(dir, project)).version) throw new Error('运行中断或被测内容已改变，需重新执行');
    const actual = collect(plan.framework, json(within(dir, raw)), project);
    const results = { version, actual, exitCode: child.status, raw: { file: raw, hash: hashFile(file) } };
    const written = writeState(dir, (s) => ({ ...s, tests: results }));
    const { missing, unexpected } = matchResults(plan.expected, actual);
    const ok = child.status === 0 && !conflicts.length && !missing.length && !unexpected.length && actual.every((r) => r.status === 'passed');
    return { ok, version, raw, written, actual, missing, unexpected, conflicts, exitCode: child.status,
      ...(!ok && { fix: conflicts.length ? '核实验收依据，解决冲突后重测' : '检查失败、跳过或漏跑的测试' }) };
  });
}
