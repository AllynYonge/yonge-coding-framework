// PMCoder 统一 CLI 入口，按变更名自动解析根目录、变更目录与脚本路径。

import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { json, run } from './files.mjs';
import { accept, advance, init, plan } from './pipeline.mjs';
import { acceptGroupReview, inspectPlan } from './task-plan.mjs';
import { acceptance, resolveTestPlan, snapshot, verify } from './evidence.mjs';
import { findOpenspecDir } from './rule-refs.mjs';
import { readState } from './files.mjs';

const here = import.meta.dirname;
const repoRoot = path.resolve(here, '../../../..');

function cliJson(args, cwd) {
  return JSON.parse(execFileSync('openspec', args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
}

function locateChange(name, store, cwd = process.cwd()) {
  const storeArgs = store ? ['--store', store] : [];
  const status = cliJson(['status', '--change', name, '--json', ...storeArgs], cwd);
  const root = findOpenspecDir(status.changeRoot);
  return {
    changeRoot: status.changeRoot,
    project: root ? path.dirname(root) : cwd,
    schemaName: status.schemaName,
    schemaDir: path.dirname(here),
    storeArgs,
  };
}

function archiveInstructions(name, store, cwd = process.cwd()) {
  const storeArgs = store ? ['--store', store] : [];
  const data = cliJson(['instructions', 'archive', '--change', name, '--json', ...storeArgs], cwd);
  if (data.lifecycleError) throw new Error('先解决归档生命周期错误');
  return data.archive;
}

export async function dispatch(argv, cwd = process.cwd()) {
  const dash = argv.indexOf('--');
  const head = dash >= 0 ? argv.slice(0, dash) : argv;
  const tail = dash >= 0 ? argv.slice(dash + 1) : [];
  const [command, ...rest] = head;
  const { values } = parseArgs({
    args: rest,
    allowPositionals: false,
    options: {
      change: { type: 'string' },
      store: { type: 'string' },
      template: { type: 'string' },
      id: { type: 'string' },
      approval: { type: 'string' },
      task: { type: 'string' },
      audit: { type: 'boolean' },
      reviewed: { type: 'string' },
      'accept-review': { type: 'string' },
      evidence: { type: 'string' },
      raw: { type: 'string' },
      scope: { type: 'string' },
      check: { type: 'boolean' },
      finish: { type: 'boolean' },
    },
  });
  const name = values.change;
  if (!command || !name) throw new Error('用法：node pmcoder.mjs <命令> --change <变更名> [选项]');

  if (command === 'init') {
    if (!values.template) throw new Error('需要 --template proposal 或 minor-change');
    return init(name, values.template, { create: true, project: cwd, store: values.store });
  }
  if (command === 'archive-plan' || command === 'archive-sync') {
    if (!values.scope) throw new Error('需要 --scope <scope.json>');
    const archive = archiveInstructions(name, values.store, cwd);
    process.env.PMCODER_SCHEMA_DIR = archive.schemaDir;
    const modPath = path.join(repoRoot, 'skills/pmcoder-archive-change/scripts',
      command === 'archive-plan' ? 'archive-plan.mjs' : 'archive-sync.mjs');
    const mod = await import(pathToFileURL(modPath));
    const scope = json(values.scope);
    return command === 'archive-plan'
      ? mod.archivePlan(archive, scope, Boolean(values.check))
      : mod.sync(archive, scope, Boolean(values.finish), values.store);
  }

  const { changeRoot, project, schemaDir } = locateChange(name, values.store, cwd);
  if (command === 'plan') return plan(changeRoot);
  if (command === 'advance') return advance(changeRoot);
  if (command === 'accept') {
    if (!values.id || !values.approval) throw new Error('需要 --id <节点ID> 与 --approval <JSON路径或->');
    return accept(changeRoot, values.id, json(values.approval));
  }
  if (command === 'tasks') {
    const tasksFile = path.join(changeRoot, 'tasks.md');
    if (values['accept-review']) {
      return acceptGroupReview(tasksFile, project, values['accept-review'], values.evidence);
    }
    return inspectPlan(tasksFile, {
      audit: Boolean(values.audit),
      task: values.task,
      ...(values.reviewed !== undefined ? { reviewed: values.reviewed.split(/[,，]/).map((s) => s.trim()) } : {}),
    });
  }
  if (command === 'test') {
    if (!tail.length) throw new Error('在 -- 后提供实际测试命令');
    const runner = path.join(repoRoot, 'skills/pmcoder-test-runner/scripts/run-tests.mjs');
    if (!existsSync(runner)) throw new Error('未找到测试执行脚本 ' + runner);
    const out = execFileSync(process.execPath, [runner, schemaDir, changeRoot, project, values.raw ?? '-', ...tail],
      { cwd: project, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    return JSON.parse(out);
  }
  if (command === 'verify') {
    const testPlan = resolveTestPlan(changeRoot, project);
    const state = readState(changeRoot);
    if (!state.tests) return snapshot(changeRoot, project, testPlan);
    return verify(changeRoot, project, testPlan, state.tests);
  }
  if (command === 'acceptance') {
    return acceptance(changeRoot, project, values.approval ? json(values.approval) : undefined);
  }
  throw new Error('未知命令：' + command);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  await run(argv[0] ?? 'pmcoder', () => dispatch(argv));
}
