import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import lockfile from 'proper-lockfile';

function project(t, root = '项目 资料') {
  const cwd = realpathSync(mkdtempSync(path.join(tmpdir(), 'pmcoder todo ')));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, PMCODER_ROOT: root };
  function run(args, error) {
    const res = spawnSync(process.execPath, [path.join(import.meta.dirname, 'todo.mjs'), ...args], { cwd, env, encoding: 'utf8' });
    assert.equal(res.stderr, '');
    assert.equal(res.status, error ? 1 : 0, res.stdout);
    const result = JSON.parse(res.stdout);
    assert.equal(result.ok, !error);
    assert.equal(result.step, args[0]);
    if (error) {
      assert.equal(result.errors[0].code, error, res.stdout);
      assert.ok(result.errors[0].fix);
    } else assert.deepEqual(result.errors, []);
    return result;
  }
  return { run, cwd, env, todos: path.join(cwd, root, 'todos') };
}

test('查空项目不初始化工作区，一句标题即可记录，重复添加保护原文', (t) => {
  const { run, cwd, env } = project(t);
  delete env.PMCODER_ROOT;
  assert.equal(run(['list', '--all']).total, 0);
  run(['show', 'clear-search'], 'MISSING');
  assert.ok(!existsSync(path.join(cwd, 'openspec')));
  const { item } = run(['add', 'clear-search', '--title', '搜索框增加清空按钮']);
  assert.equal(item.file, path.join(cwd, 'openspec/todos/clear-search.md'));
  assert.equal(item.status, 'open');
  assert.equal(item.priority, undefined);
  assert.equal(item.tags, undefined);
  assert.match(item.created, /^\d{4}-\d{2}-\d{2}$/);
  run(['add', item.id, '--title', '重复'], 'CONFLICT');
  assert.deepEqual(run(['list']).items, [item]);
});

test('用正文查找、按标签过滤，调整优先级保留手写内容，过期版本和并发写入均被拦截', (t) => {
  const { run, todos } = project(t);
  const { item } = run(['add', 'rank', '--title', '搜索: 排序', '--tag', '检索', '--tag', '体验', '--priority', '高']);
  const body = '\n## 复现\n\n输入 API 名\n\n---\n\n精确匹配靠后\n';
  writeFileSync(item.file, readFileSync(item.file, 'utf8') + body);
  run(['update', item.id, '--rev', item.rev, '--body', '旧内容'], 'REVISION');
  assert.equal(run(['list', '--query', 'api', '--tag', '体验']).total, 1);
  assert.equal(run(['list', '--query', 'api', '--tag', '其他']).total, 0);
  const current = run(['show', item.id]);
  const update = ['update', item.id, '--rev', current.item.rev, '--priority', '', '--tag', '搜索'];
  const release = lockfile.lockSync(todos);
  try {
    run(update, 'ELOCKED');
  } finally {
    release();
  }
  const changed = run(update).item;
  assert.equal(changed.priority, undefined);
  assert.deepEqual(changed.tags, ['搜索']);
  assert.ok(run(['show', item.id]).body.endsWith(body));
  assert.equal(changed.created, item.created);
});

test('取消、重启、完成共用一个标识，归档可检索，核销需要依据', (t) => {
  const { run, todos } = project(t);
  const id = 'local-search';
  const original = run(['add', id, '--title', '评估本地检索', '--body', '对比离线召回']).item;
  const cancelled = run(['cancel', id, '--rev', original.rev, '--result', '用户取消']).item;
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.file, path.join(todos, 'archive', id + '.md'));
  assert.ok(!existsSync(original.file));
  assert.equal(run(['list']).total, 0);
  run(['add', id, '--title', '重复'], 'CONFLICT');
  const reopened = run(['reopen', id, '--rev', cancelled.rev]).item;
  assert.equal(reopened.status, 'open');
  assert.equal(reopened.file, original.file);
  assert.equal(reopened.resolution.result, '用户取消');
  run(['done', id, '--rev', reopened.rev], 'RESULT');
  const done = run(['done', id, '--rev', reopened.rev, '--result', '实测见报告']).item;
  assert.equal(done.status, 'done');
  assert.deepEqual(run(['list', '--all', '--query', '实测']).items, [done]);
  assert.match(run(['show', id]).body, /对比离线召回/);
  run(['update', id, '--rev', done.rev, '--title', '覆盖'], 'STATE');
});

test('待办与变更多对多，变更移入归档后重新计算进行中，不能代替验收', (t) => {
  const { run, cwd, env } = project(t);
  const changes = path.join(cwd, env.PMCODER_ROOT, 'changes');
  const { item } = run(['add', 'search', '--title', '优化搜索']);
  const link = ['update', item.id, '--rev', item.rev, '--change', 'rank', '--change', 'index'];
  run(link, 'CHANGE');
  for (const name of ['rank', 'index', 'archive']) mkdirSync(path.join(changes, name), { recursive: true });
  assert.deepEqual(run(link).item.activeChanges, ['rank', 'index']);
  run(['add', 'latency', '--title', '测量延迟', '--change', 'rank']);
  assert.equal(run(['list', '--change', 'rank']).total, 2);
  renameSync(path.join(changes, 'rank'), path.join(changes, 'archive/rank'));
  assert.deepEqual(run(['show', item.id]).item.activeChanges, ['index']);
  assert.deepEqual(run(['show', 'latency']).item.activeChanges, []);
  assert.equal(run(['list']).total, 2);
});

test('拒绝越界、软链接、无效参数和损坏的待办文件', (t) => {
  const { run, cwd, env, todos } = project(t);
  run(['add', '../outside', '--title', '越界'], 'ARGUMENT');
  run(['list', '--title', '错误'], 'ERR_PARSE_ARGS_UNKNOWN_OPTION');
  run(['add', 'invalid', '--title', ' '], 'FORMAT');
  writeFileSync(path.join(todos, 'invalid.md'), '缺少元数据');
  run(['list'], 'FORMAT');
  symlinkSync(cwd, path.join(todos, 'archive'));
  run(['list'], 'DIRECTORY');
  env.PMCODER_ROOT = '..';
  run(['list'], 'ROOT');
});
