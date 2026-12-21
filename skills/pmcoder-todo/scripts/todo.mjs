import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import lockfile from 'proper-lockfile';
import frontmatter from 'remark-frontmatter';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import writeAtomic from 'write-file-atomic';
import { Document, parseDocument } from 'yaml';

const root = path.resolve(process.env.PMCODER_ROOT ?? 'openspec');
const todos = path.join(root, 'todos');
const archive = path.join(todos, 'archive');
const step = process.argv[2] ?? 'todo';
const markdown = unified().use(remarkParse).use(frontmatter);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const stat = (file) => lstatSync(file, { throwIfNoEntry: false });
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const completed = [];

function check(condition, code, message, fix) {
  if (!condition) throw Object.assign(new Error(message), { code, fix });
}

function checkDirectories() {
  const relative = path.relative(process.cwd(), root);
  check(relative && !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..',
    'ROOT', root, '将 PMCODER_ROOT 设为当前项目内的子目录');
  let dir = process.cwd();
  for (const segment of [...relative.split(path.sep), 'todos', 'archive']) {
    dir = path.join(dir, segment);
    const info = stat(dir);
    check(!info || info.isDirectory(), 'DIRECTORY', dir, '核对目录，禁止使用软链接或普通文件');
  }
}

function options() {
  const string = { type: 'string' };
  const repeated = { ...string, multiple: true };
  const fields = { title: string, body: string, priority: string, tag: repeated, change: repeated };
  const close = { rev: string, result: string };
  const commands = {
    list: { all: { type: 'boolean' }, query: string, tag: string, change: string },
    show: {}, add: fields, update: { ...fields, rev: string },
    done: close, cancel: close, reopen: { rev: string },
  };
  check(Object.hasOwn(commands, step), 'COMMAND', step, '使用 ' + Object.keys(commands).join('、'));
  const { values, positionals } = parseArgs({ args: process.argv.slice(3), options: commands[step], allowPositionals: true });
  const [id] = positionals;
  check(step === 'list' ? !positionals.length : positionals.length === 1 && slug.test(id),
    'ARGUMENT', positionals.join(' '), 'list 无需标识，其他操作指定一个小写 kebab-case 标识');
  return { id, ...values };
}

function isActive(name) {
  return stat(path.join(root, 'changes'))?.isDirectory() && stat(path.join(root, 'changes', name))?.isDirectory();
}

function validate(data, file) {
  check(nonempty(data?.title) && /^\d{4}-\d{2}-\d{2}$/.test(data.created) &&
    Number.isFinite(Date.parse(data.created)) && new Date(data.created).toISOString().startsWith(data.created),
    'FORMAT', file, '填写 title 和有效的 created 日期（YYYY-MM-DD）');
  for (const key of ['tags', 'changes']) {
    const entries = data[key];
    if (entries === undefined) continue;
    check(Array.isArray(entries) && entries.every(nonempty), 'FORMAT', file, key + ' 应为非空文本组成的列表');
  }
  check(data.priority === undefined || nonempty(data.priority), 'FORMAT', file, 'priority 应为文本');
  check(data.changes?.every((name) => name !== 'archive' && /^[a-z0-9][a-z0-9-]*$/.test(name)) ?? true,
    'FORMAT', file, 'changes 填写变更名');
}

function read(id) {
  const active = path.join(todos, id + '.md');
  const history = path.join(archive, id + '.md');
  const open = stat(active);
  const closed = stat(history);
  check(!(open && closed), 'CONFLICT', id, '核对活跃与归档目录中的同名文件');
  if (!open && !closed) return;
  const file = open ? active : history;
  check((open ?? closed).isFile(), 'FILE', file, '待办须为普通 Markdown 文件');
  const source = readFileSync(file, 'utf8');
  const header = markdown.parse(source).children[0];
  check(header?.type === 'yaml', 'FORMAT', file, '在文件开头填写 YAML 元数据');
  const doc = parseDocument(header.value);
  check(!doc.errors.length && !doc.warnings.length, 'YAML', file, [...doc.errors, ...doc.warnings].join('\n'));
  const data = doc.toJS();
  validate(data, file);
  const status = open ? 'open' : data.resolution?.status;
  check(open || ['done', 'cancelled'].includes(status), 'FORMAT', file, '核对归档记录 resolution.status');
  const activeChanges = (data.changes ?? []).filter(isActive);
  const rev = createHash('sha256').update(file).update(source).digest('hex');
  const item = { ...data, id, file, status, activeChanges, rev };
  return { item, doc, body: source.slice(header.position.end.offset) };
}

function list({ all, query, tag, change }) {
  const items = [];
  for (const dir of all ? [todos, archive] : [todos]) {
    if (!stat(dir)) continue;
    for (const name of readdirSync(dir).sort()) {
      if (!name.endsWith('.md')) continue;
      const id = path.basename(name, '.md');
      check(slug.test(id), 'FORMAT', name, '文件名使用小写 kebab-case');
      const { item, body } = read(id);
      if (tag && !item.tags?.includes(tag)) continue;
      if (change && !item.changes?.includes(change)) continue;
      const text = [id, item.title, ...(item.tags ?? []), item.resolution?.result, body].join('\n');
      if (query && !text.toLowerCase().includes(query.toLowerCase())) continue;
      items.push(item);
    }
  }
  return { total: items.length, items };
}

function write(file, doc, body) {
  writeAtomic.sync(file, '---\n' + doc.toString() + '---' + body);
}

function save(opts, current) {
  const { id, title, priority, tag, change } = opts;
  const file = path.join(todos, id + '.md');
  const doc = current?.doc ?? new Document({ created: new Intl.DateTimeFormat('sv-SE').format(new Date()) });
  if (title !== undefined) doc.set('title', title.trim());
  if (priority === '') doc.delete('priority');
  else if (priority !== undefined) doc.set('priority', priority);
  for (const [key, values] of [['tags', tag], ['changes', change]]) {
    if (!values) continue;
    if (values.length === 1 && values[0] === '') doc.delete(key);
    else doc.set(key, [...new Set(values)]);
  }
  const data = doc.toJS();
  validate(data, file);
  for (const name of data.changes ?? []) {
    check(current?.item.changes?.includes(name) || isActive(name), 'CHANGE', name, '先核对活跃变更名');
  }
  const body = opts.body === undefined ? current?.body ?? '\n' : '\n\n' + opts.body + '\n';
  write(file, doc, body);
}

function mutate(opts) {
  const { id, rev, result } = opts;
  const current = read(id);
  if (step === 'add') {
    check(!current, 'CONFLICT', id, '运行 show 核对已有内容，再补充或重启');
    save(opts);
  } else {
    check(current, 'MISSING', id, '用 list --all 核对标识');
    const { item, doc, body } = current;
    check(rev === item.rev, 'REVISION', id, '重新 show 并核对最新内容，传入 --rev');
    check((step === 'reopen') === (item.status !== 'open'), 'STATE', id, '核对当前状态，归档项须先重启');
    if (step === 'update') save(opts, current);
    else if (step === 'reopen') renameSync(item.file, path.join(todos, id + '.md'));
    else {
      check(nonempty(result), 'RESULT', id, '用 --result 记录完成依据或取消原因');
      mkdirSync(archive, { recursive: true });
      doc.set('resolution', { status: step === 'done' ? 'done' : 'cancelled', result });
      write(item.file, doc, body);
      completed.push('resolution');
      renameSync(item.file, path.join(archive, id + '.md'));
    }
  }
  completed.push(step);
  return { item: read(id).item };
}

function run() {
  const opts = options();
  checkDirectories();
  if (step === 'list') return list(opts);
  if (step === 'show') {
    const current = read(opts.id);
    check(current, 'MISSING', opts.id, '用 list --all 核对标识');
    return { item: current.item, body: current.body };
  }
  if (step === 'add') mkdirSync(todos, { recursive: true });
  check(stat(todos), 'MISSING', todos, '用 list 核对待办目录');
  const release = lockfile.lockSync(todos);
  try {
    return mutate(opts);
  } finally {
    release();
  }
}

try {
  console.log(JSON.stringify({ ok: true, step, todos, ...run(), errors: [] }));
} catch (error) {
  const { code, message, fix = '核对参数、路径和权限，重新读取待办后再操作' } = error;
  console.log(JSON.stringify({ ok: false, step, todos, completed, errors: [{ code, message, fix }] }));
  process.exitCode = 1;
}
