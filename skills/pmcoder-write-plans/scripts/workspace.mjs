// 跟踪只使用变更目录及任务原文。所有命令从项目根目录执行。
import { existsSync, lstatSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const datePrefix = /^\d{4}-\d{2}-\d{2}-/;
const step = process.argv[2] ?? 'workspace';
const root = path.resolve(process.env.PMCODER_ROOT ?? 'openspec');
const changes = path.join(root, 'changes');
const archive = path.join(changes, 'archive');
const paths = { root, changes, archive, specs: path.join(root, 'specs') };
const fail = (code, message, fix) => ({ ok: false, errors: [{ code, message, fix }] });
const entries = (dir) => existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];

async function run() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'implspec-dir': { type: 'string' } } });
  const name = positionals[1];
  const relative = path.relative(process.cwd(), root);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    return fail('ROOT', root, '将 PMCODER_ROOT 设为当前项目内的工作区子目录');
  }
  let parent = process.cwd();
  for (const segment of relative.split(path.sep)) {
    parent = path.join(parent, segment);
    if (lstatSync(parent, { throwIfNoEntry: false })?.isSymbolicLink()) return fail('DIRECTORY', parent, '工作区路径不能经过链接');
  }
  for (const dir of [root, changes, archive, paths.specs]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) {
      return fail('DIRECTORY', dir, '核对工作区目录，禁止使用链接或普通文件');
    }
  }
  const active = entries(changes).filter((id) => id !== 'archive');
  const archived = entries(archive);
  if (step === 'list' && positionals.length === 1) return { ok: true, active, archived };
  if (!['create', 'status', 'archive'].includes(step) || positionals.length !== 2 || !/^[a-z0-9][a-z0-9-]*$/.test(name) || name === 'archive' || datePrefix.test(name)) {
    return fail('ARGUMENT', positionals.join(' '), '使用 list 或 create|status|archive <小写变更名>，不含日期前缀');
  }
  const changeRoot = path.join(changes, name);
  const history = archived.filter((id) => id.replace(datePrefix, '') === name);
  if (step === 'create') {
    if (history.length || lstatSync(changeRoot, { throwIfNoEntry: false })) return fail('CONFLICT', name, '接续已有变更或选择唯一名称');
    mkdirSync(changes, { recursive: true });
    mkdirSync(changeRoot);
    return { ok: true, changeRoot };
  }
  if (!active.includes(name)) return fail('MISSING', name, history.length ? '核对归档目录：' + history.join('、') : '运行 list 核对变更名');
  const { checkTasks, rewriteArchivedLinks } = await import('./check-tasks.mjs');
  const plan = await checkTasks(changeRoot, values['implspec-dir']);
  if (step === 'status' || !plan.ok) return { ...plan, changeRoot };
  if (!plan.total || plan.done !== plan.total) return fail('INCOMPLETE', name, '完成并验证所有任务后再归档');
  const archivedAs = new Date().toISOString().slice(0, 10) + '-' + name;
  const target = path.join(archive, archivedAs);
  if (history.length || lstatSync(target, { throwIfNoEntry: false })) return fail('CONFLICT', name, '核对同名历史，保留已有目录');
  mkdirSync(archive, { recursive: true });
  renameSync(changeRoot, target);
  const rewrittenLinks = rewriteArchivedLinks(changeRoot, target, [root, process.cwd()]);
  return { ok: true, archivedAs, path: target, rewrittenLinks };
}

try {
  const result = await run();
  console.log(JSON.stringify({ ...paths, ...result, step }));
  if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ...paths, step, ...fail(error.code, error.message, '核对路径、权限及任务依赖；运行 list 确认当前位置') }));
  process.exitCode = 1;
}
