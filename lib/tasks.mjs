import { existsSync, readFileSync, readdirSync } from 'node:fs';
import frontMatter from 'front-matter';
import { stringify } from 'yaml';
import { check } from './gate.mjs';
import { activeSpec } from './context.mjs';
import { digest, fail, fingerprint, head, inside, locked, resolveBase, save } from './project.mjs';

const folder = '.pmcoder/tasks';
function location(root, name) {
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) fail('TASK', name, '使用小写字母、数字和连字符');
  return inside(root, folder + '/' + name + '/task.md');
}

function read(root, name) {
  const file = location(root, name);
  const raw = readFileSync(file, 'utf8');
  const { attributes, body } = frontMatter(raw);
  return { ...attributes, name, body, file, revision: digest(raw) };
}

function write({ file, body, revision, name, ...fields }) {
  if (revision && digest(readFileSync(file)) !== revision) fail('CONFLICT', name, '重新读取任务后再更新');
  save(file, '---\n' + stringify(fields) + '---\n' + body);
}

function spec(root, name, target) {
  if (!target?.endsWith('.md')) fail('SPEC', target, '指定相对 specs 的 Markdown 文件');
  const dest = '.pmcoder/specs/' + target;
  const draft = folder + '/' + name + '/specs/' + target;
  return { dest, file: inside(root, dest), draft: inside(root, draft) };
}

function semanticRevision(task) {
  const { revision, file, status, verified, evidence, ...inputs } = task;
  return digest(JSON.stringify(inputs));
}

export function bindTask(project, options) {
  if (!options.task) return options;
  const { root } = project;
  const task = read(root, options.task);
  if (task.base && options.base !== undefined && task.base !== options.base) {
    fail('BASE', options.base, '核对任务中已绑定的目标分支 ' + task.base);
  }
  const requested = (options.review && !task.review) || (options.base !== undefined && !task.base);
  if (requested && !options.run) {
    fail('READ_ONLY', '新增验收要求需要写入任务', '使用 check --task ' + task.name + ' --run 并附上 --review 或 --base');
  }
  if (options.run && (requested || !Object.hasOwn(task, 'start'))) {
    if (options.base !== undefined) resolveBase(project, options.base);
    task.review ||= Boolean(options.review);
    task.base ??= options.base;
    if (!Object.hasOwn(task, 'start')) task.start = head(project);
    write(task);
    return bindTask(project, options);
  }
  const publishing = {};
  for (const [target, baseline] of Object.entries(task.specs || {})) {
    const { dest, file, draft } = spec(root, task.name, target);
    const text = readFileSync(draft, 'utf8');
    if (!activeSpec(text)) fail('SPEC', draft, '填写可生效的规范正文及有效元数据');
    const applied = existsSync(file) && readFileSync(file, 'utf8') === text;
    if (!applied && fingerprint(root, dest) !== baseline) {
      fail('CONFLICT', dest, '用 task stage ' + task.name + ' --spec ' + target + ' 查看 current，合并草稿后追加 --refresh <current> 并重新验收');
    }
    publishing[dest] = { text, applied, baseline };
  }
  return { ...options, goal: semanticRevision(task), start: task.start, review: task.review, base: task.base, publishing };
}

async function finish(project, task) {
  const { root } = project;
  const options = bindTask(project, { task: task.name });
  const result = await check(project, options);
  if (!result.ok) return result;
  if (read(root, task.name).revision !== task.revision) fail('CONFLICT', task.name, '重新核对任务');
  for (const [dest, change] of Object.entries(options.publishing)) {
    const file = inside(root, dest);
    if (!change.applied) save(file, change.text);
    if (readFileSync(file, 'utf8') !== change.text) fail('WRITE', dest, '检查写入结果后继续');
  }
  task.status = 'done';
  task.verified = result.version;
  task.evidence = result.results.map(({ id, evidence }) => ({ id, hash: evidence.hash, version: evidence.version, exit: evidence.exit }));
  write(task);
  return read(root, task.name);
}

export function tasks(project, action, name, options) {
  const { root } = project;
  if (action === 'list') {
    const dir = inside(root, folder);
    const names = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name) : [];
    return { tasks: names.map(id => {
      const item = read(root, id);
      return { name: id, goal: item.goal, status: item.status || 'active', file: item.file };
    }) };
  }
  if (action === 'show') return read(root, name);
  return locked(project, () => {
    const file = location(root, name);
    if (action === 'create') {
      if (!options.goal?.trim()) fail('GOAL', name, '用 --goal 指明交付目标');
      if (existsSync(file)) fail('EXISTS', name, '用 task show 查看已有任务');
      if (options.base !== undefined) resolveBase(project, options.base);
      write({ file, goal: options.goal, status: 'active', start: head(project), review: Boolean(options.review), base: options.base, body: '' });
      return read(root, name);
    }
    const task = read(root, name);
    if (action === 'finish') return finish(project, task);
    if (action === 'stage' && task.status !== 'done') {
      const { dest, file: current, draft } = spec(root, name, options.spec);
      task.specs ??= {};
      const observed = fingerprint(root, dest);
      const token = observed ?? 'absent';
      const registered = Object.hasOwn(task.specs, options.spec);
      if (options.refresh !== undefined && (!registered || token !== options.refresh)) {
        fail('CONFLICT', dest, '重新运行 task stage 查看最新 current 并核实合并结果');
      }
      if (!registered || options.refresh !== undefined) {
        task.specs[options.spec] = observed;
        if (!existsSync(draft)) save(draft, existsSync(current) ? readFileSync(current) : '');
        write(task);
      }
      return { draft, dest, current: token, baseline: task.specs[options.spec] };
    }
    fail('ACTION', action, '选择 create、list、show、stage 或 finish，核对任务状态');
  });
}
