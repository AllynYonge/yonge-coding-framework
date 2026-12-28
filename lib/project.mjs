import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { homedir } from 'node:os';
import fg from 'fast-glob';
import lockfile from 'proper-lockfile';
import writeAtomic from 'write-file-atomic';

export function fail(code, message, fix) {
  throw Object.assign(new Error(message), { code, fix });
}

export function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function inside(root, relative) {
  if (!relative || path.isAbsolute(relative) || relative.split(/[\\/]/).some(s => !s || s === '.' || s === '..')) {
    fail('PATH', relative, '使用项目内相对路径');
  }
  let file = root;
  for (const part of relative.split('/')) {
    file = path.join(file, part);
    if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) {
      fail('LINK', relative, '使用工作区内的真实路径');
    }
  }
  return file;
}

export function save(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeAtomic.sync(file, text, { mode: 0o600 });
}

export function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore','pipe','pipe'] });
}

export function project(root) {
  const repo = existsSync(path.join(root, '.git'));
  const common = repo ? path.resolve(root, git(root, 'rev-parse', '--git-common-dir').trim())
    : path.join(process.env.XDG_CACHE_HOME || path.join(homedir(), '.cache'), 'pmcoder', digest(root));
  return { root, repo, common, cache: path.join(common, 'pmcoder', digest(root)) };
}

export async function locked(project, action) {
  mkdirSync(project.common, { recursive: true });
  const release = await lockfile.lock(project.common, { lockfilePath: path.join(project.common, 'pmcoder.lock') });
  try {
    return await action();
  } finally {
    await release();
  }
}

export function head({ root, repo }) {
  if (!repo) return null;
  return git(root, 'rev-parse', '--revs-only', 'HEAD').trim() || null;
}

export function resolveBase({ root, repo }, ref) {
  if (!repo) fail('BASE', ref, '在 Git 仓库根目录指定比较版本');
  const result = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--end-of-options', ref + '^{commit}'], { cwd: root, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) fail('BASE', '无法解析基线 ' + ref, '使用指向已有提交的分支、标签或提交 ID');
  return result.stdout.trim();
}

// 即时检查按工作树和分支保留上一次验收的起点，显式基线优先。
export function comparison(project, options) {
  if (!project.repo || options.change || options.base) return options;
  const branch = git(project.root, 'rev-parse', '--abbrev-ref', '--revs-only', 'HEAD').trim();
  const record = path.join(project.cache, 'base-' + digest(branch) + '.json');
  const current = head(project);
  const previous = existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : null;
  let start = previous ? previous.start : current;
  if (previous?.passed && previous.head !== current) start = previous.head;
  if (!previous && current && !git(project.root, 'diff', '--name-only', current, '--')) {
    start = git(project.root, 'rev-parse', '--revs-only', 'HEAD^').trim() || null;
  }
  return { ...options, start, record, head: current };
}

export function fingerprint(root, file) {
  const target = path.join(root, file);
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (!stat) return null;
  if (stat.isSymbolicLink()) return 'link:' + readlinkSync(target);
  if (!stat.isFile()) fail('INPUT', file, '将子仓库或特殊文件单独声明为检查输入');
  return stat.mode + ':' + digest(readFileSync(target));
}

export function scan(project, ref) {
  const { root, repo } = project;
  if (!repo) {
    if (ref != null) fail('BASE', ref, '在 Git 仓库根目录指定比较版本');
    const files = fg.sync('**/*', { cwd: root, dot: true, followSymbolicLinks: false, ignore: ['**/node_modules/**', '**/.git/**'] });
    return { base: null, files, changed: files };
  }
  const files = git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);
  const unborn = !git(root, 'rev-parse', '--revs-only', 'HEAD').trim();
  if (ref === null || (unborn && !ref)) return { base: null, files, changed: files };
  const base = resolveBase(project, ref ?? 'HEAD');
  const changed = git(root, 'diff', '--name-only', '--no-renames', '-z', base, '--').split('\0').filter(Boolean);
  const extra = git(root, 'ls-files', '-z', '--others', '--exclude-standard').split('\0').filter(Boolean);
  return { base, files, changed: [...new Set([...changed, ...extra])].sort() };
}
