// 验证任务清单在派发前能拦住格式、依赖与引用错误，且并行批次不会让同一文件被两个子代理同时修改。

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkTasks } from './check-tasks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

function change(t, files) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'check-tasks-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'openspec/changes/demo');
  for (const [name, content] of Object.entries(files)) {
    const file = name.startsWith('/') ? path.join(root, name) : path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

const task = (id, file, { dep = '无（可并行）', verb = '配置', extra = '', done = false } = {}) =>
  `- [${done ? 'x' : ' '}] ${id} ${verb}模块\n  文件：${file}\n  依赖：${dep}\n${extra}`;
const codes = async (dir) => (await checkTasks(dir)).errors.map((e) => e.code);

test('跨组依赖未完成的组整组等待，同组任务按依赖与文件冲突分批', async (t) => {
  const dir = change(t, {
    'tasks.md': '## 1. 共享\n' + task('1.1', 'src/base.ts') + task('1.2', 'src/') + task('1.3', 'src2/x.ts') + task('1.4', 'src/a.ts', { dep: '1.1' }) +
      '## 2. 页面 [依赖: 1]\n' + task('2.1', 'ui.ts') + '\n```md\n- [ ] 9.1 代码块里的示例\n```\n',
  });
  const r = await checkTasks(dir);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.ready, ['1.1', '1.3'], '1.2 的目录包含 1.1 的文件，不能同批');
  const blocked = Object.fromEntries(r.blocked.map((b) => [b.id, b]));
  assert.deepEqual(blocked['1.2'].conflicts, ['1.1']);
  assert.deepEqual(blocked['1.4'].tasks, ['1.1']);
  assert.deepEqual(blocked['2.1'].groups, ['1']);
  assert.equal(r.total, 5);
});

test('前置组全部勾选后下游组进入可派发批次', async (t) => {
  const dir = change(t, { 'tasks.md': '## 1. 共享\n' + task('1.1', 'a.ts', { done: true }) + '## 2. 页面 [依赖: 1]\n' + task('2.1', 'A.ts') });
  const r = await checkTasks(dir);
  assert.deepEqual(r.ready, ['2.1']);
  assert.equal(r.groups[0].done, true);
});

test('结构、依赖与进度错误在派发前报出，且不给出可派发任务', async (t) => {
  const first = '## 1. 共享\n' + task('1.1', 'a.ts');
  const cases = [
    [first + task('1.2', 'b.ts', { dep: '' }), 'DEPENDENCY_EMPTY'],
    [first + task('1.1', 'b.ts'), 'TASK_DUPLICATE'],
    [first + task('1.2', 'b.ts', { dep: '1.3' }), 'DEPENDENCY_UNKNOWN'],
    [first + task('1.2', 'b.ts', { dep: '1.3' }) + task('1.3', 'c.ts', { dep: '1.2' }), 'DEPENDENCY_CYCLE'],
    ['## 1. 共享 [依赖: 2]\n' + task('1.1', 'a.ts') + '## 2. 数据 [依赖: 1]\n' + task('2.1', 'b.ts'), 'DEPENDENCY_CYCLE'],
    [first + task('1.2', '../b.ts'), 'FILES_REQUIRED'],
    [first + task('1.2', 'src/*.ts'), 'FILES_REQUIRED'],
    [first + task('1.2', ''), 'FILES_REQUIRED'],
    [first + task('1.2', 'b.ts', { extra: '  引用：随便写写\n' }), 'REFERENCE_SYNTAX'],
    [first + task('1.2', 'b.ts', { dep: '1.1', done: true }), 'PROGRESS_CONFLICT'],
    [first + '## 2. 数据 [依赖: 1]\n' + task('2.1', 'b.ts', { done: true }), 'PROGRESS_CONFLICT'],
    [first + '- [ ] 2.1 放错组\n', 'TASK_ID'],
    ['# 空计划\n', 'TASKS_EMPTY'],
  ];
  for (const [md, code] of cases) {
    const dir = change(t, { 'tasks.md': md, 'spec.md': 'A' });
    const r = await checkTasks(dir);
    assert.ok(r.errors.some((e) => e.code === code), `${code}: ${JSON.stringify(r.errors)}`);
    assert.equal(r.ready, undefined, code);
  }
});

test('引用必须能在规范、原型与用例中定位，用例编号不能误命中更长编号', async (t) => {
  const ref = (s) => '## 1. 页面\n' + task('1.1', 'ui.ts', { verb: '实现', extra: `  引用：${s}\n` });
  const files = {
    'specs/u/spec.md': '# u\n\n| 标注 | 说明 |\n|---|---|\n| Foo.bar | 目标 |\n',
    'specs/u/prototype.html': '<main id="scenes"><section data-scene="PAGE-1@x"></section></main>',
    'testcase.md': '| TC-ID | 测试点 |\n|---|---|\n| TC-ST.1 | 总表 |\n\n### TC-ST.10: 另一个用例\n',
    '/openspec/specs/features/m/requirement.md': '## 主规范章节\n',
  };
  const ok = change(t, { ...files, 'tasks.md': ref('specs/u/spec.md :: "Foo.bar", specs/u/prototype.html :: "PAGE-1@x", ../../specs/features/m/requirement.md :: "主规范章节", testcase.md :: "TC-ST.10"') });
  const r = await checkTasks(ok);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.coverage, { total: 1, referenced: 1, unmapped: [] });
  for (const [s, code] of [
    ['specs/u/spec.md :: "Foo.ba"', 'REF_ANCHOR'],
    ['specs/u/prototype.html :: "PAGE-1@y"', 'REF_ANCHOR'],
    ['testcase.md :: "TC-ST.1"', 'REF_CASE'],
    ['specs/x/spec.md :: "A"', 'REF_FILE'],
    ['../../../outside.md :: "A"', 'REF_SCOPE'],
  ]) assert.deepEqual(await codes(change(t, { ...files, 'tasks.md': ref(s) })), [code], s);
});

test('还原范围按单元计算，能发现同名画面、整页遗漏和未覆盖的错误状态', async (t) => {
  const proto = '<main id="scenes"><section data-scene="PAGE-1@ready"></section><section data-scene="PAGE-1@error"></section></main>';
  const dir = change(t, {
    'tasks.md': '- [ ] 1. 还原列表\n  引用：specs/a/prototype.html :: "PAGE-1@ready"\n',
    'specs/a/prototype.html': proto,
    'specs/b/prototype.html': proto,
  });
  const result = await checkTasks(dir);
  assert.equal(result.ok, true, '实际范围由任务目标确定');
  assert.deepEqual(result.sceneCoverage, [
    { file: 'specs/a/prototype.html', total: 2, referenced: 1, unmapped: ['PAGE-1@error'] },
    { file: 'specs/b/prototype.html', total: 2, referenced: 0, unmapped: ['PAGE-1@ready', 'PAGE-1@error'] },
  ]);
});

test('平铺计划共享验证依据，未知文件边界独占批次，恢复时只读取当前勾选状态', async (t) => {
  const plan = '- [ ] 1. 实现命令\n- [ ] 2. 测试命令\n  文件：cli.test.ts\n  依赖：1\n- [ ] 3. 编写帮助\n  文件：README.md\n  依赖：1\n\n## 验证\n\n运行 npm test，检查退出码为零。';
  const dir = change(t, { 'tasks.md': plan });
  const first = await checkTasks(dir);
  assert.equal(first.ok, true, JSON.stringify(first.errors));
  assert.deepEqual(first.ready, ['1']);
  assert.equal(first.total, 3);
  writeFileSync(path.join(dir, 'tasks.md'), plan.replace('[ ]', '[x]'));
  const next = await checkTasks(dir);
  assert.equal(next.done, 1);
  assert.deepEqual(next.ready, ['2', '3']);
});

test('实现与测试文件分离时，缺少依赖声明的任务单独执行；明确契约后允许并行', async (t) => {
  const first = '## 1. 退款\n- [ ] 1.1 实现退款\n  文件：src/refund.ts\n';
  const second = '- [ ] 1.2 测试退款\n  文件：tests/refund.test.ts\n';
  const run = (md) => checkTasks(change(t, { 'tasks.md': md }));
  const independent = '  依赖：无（可并行）\n';
  for (const text of [first + second, first + independent + second, first + second + independent]) {
    const result = await run(text);
    assert.equal(result.ok, true);
    assert.deepEqual(result.ready, ['1.1']);
  }
  assert.deepEqual((await run(first + independent + second + independent)).ready, ['1.1', '1.2']);
  assert.deepEqual((await run(first + second + '  依赖：1.1\n')).blocked[0].tasks, ['1.1']);
  assert.deepEqual((await run(first + '  依赖：1.2\n' + second)).ready, ['1.2']);
});

test('分组和文件声明相互独立；普通任务仍遵循显式依赖', async (t) => {
  const dir = change(t, { 'tasks.md': '## 1. 重构\n- [ ] 1.1 实现\n  文件：src/a\n- [ ] 1.2 测试\n- [ ] 1.3 验证\n  依赖：1.1\n' });
  const result = await checkTasks(dir);
  assert.deepEqual(result.ready, ['1.1']);
  assert.deepEqual(result.blocked[0].conflicts, ['1.1']);
  assert.deepEqual(result.blocked[1].tasks, ['1.1']);
  const cycle = '- [ ] 1. A\n  依赖：2\n- [ ] 2. B\n  依赖：1';
  assert.deepEqual(await codes(change(t, { 'tasks.md': cycle })), ['DEPENDENCY_CYCLE']);
});

test('CLI 输出 JSON，有错误时退出码为 1', (t) => {
  const dir = change(t, { 'tasks.md': '# 空\n' });
  const r = spawnSync(process.execPath, [path.join(here, 'check-tasks.mjs'), dir], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).errors[0].code, 'TASKS_EMPTY');
});

test('缺少合并工具时阻止活跃增量放行；归档后按原文定位且不再合并', async (t) => {
  const base = '# u\n\n## 1. 状态\n\n| ID | 值 |\n|---|---|\n| A | 原文 |\n';
  const delta = '# u（增量）\n\n## 1. 状态\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 新增 | NEW-ROW | 新 |\n';
  const tasks = (anchor) => '## 1. 服务\n' + task('1.1', 'a.ts', { verb: '实现', extra: `  引用：specs/u/spec.md :: "${anchor}"\n` });
  const active = change(t, { 'specs/u/spec.md': delta, '/openspec/specs/features/m/units/u/spec.md': base, 'tasks.md': tasks('A') });
  const result = await checkTasks(active, null);
  assert.equal(result.ready, undefined);
  assert.equal(result.errors[0].code, 'REF_DELTA');
  assert.match(result.errors[0].message, /--implspec-dir/);

  const autoResult = await checkTasks(active);
  assert.equal(autoResult.ok, true, JSON.stringify(autoResult.errors));
  assert.deepEqual(autoResult.ready, ['1.1']);

  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'check-tasks-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'openspec/changes/archive/2026-01-01-demo');
  mkdirSync(path.join(dir, 'specs/u'), { recursive: true });
  mkdirSync(path.join(root, 'openspec/specs/features/m/units/u'), { recursive: true });
  writeFileSync(path.join(dir, 'specs/u/spec.md'), delta);
  writeFileSync(path.join(root, 'openspec/specs/features/m/units/u/spec.md'), base.replace('| A | 原文 |', '| A | 原文 |\n| NEW-ROW | 新 |'));
  writeFileSync(path.join(dir, 'tasks.md'), tasks('NEW-ROW'));
  assert.deepEqual(await codes(dir), []);
});

test('workspace archive 自动重写变更内非 tasks.md 的相对路径链接且跳过代码块', (t) => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'ws-archive-links-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ws = path.join(here, 'workspace.mjs');
  const run = (...args) => spawnSync(process.execPath, [ws, ...args], { cwd: root, encoding: 'utf8' });

  assert.equal(run('create', 'rename-copy').status, 0);
  mkdirSync(path.join(root, 'openspec/specs/features/m'), { recursive: true });
  writeFileSync(path.join(root, 'openspec/specs/features/m/data-model.md'), '# 模型\n\n## 实体\n');
  const changeDir = path.join(root, 'openspec/changes/rename-copy');
  writeFileSync(path.join(changeDir, 'tasks.md'), '- [x] 1. 完成验证\n');
  writeFileSync(
    path.join(changeDir, 'data-model.md'),
    '基准：[模型](../../specs/features/m/data-model.md#实体)\n\n```md\n[示例](../../specs/features/m/data-model.md)\n```\n',
  );

  const archived = JSON.parse(run('archive', 'rename-copy').stdout);
  assert.equal(archived.ok, true, JSON.stringify(archived.errors));
  assert.equal(archived.rewrittenLinks, 1);
  const content = readFileSync(path.join(archived.path, 'data-model.md'), 'utf8');
  assert.match(content, /\(\.\.\/\.\.\/\.\.\/specs\/features\/m\/data-model\.md#实体\)/);
  assert.match(content, /```md\n\[示例\]\(\.\.\/\.\.\/specs\/features\/m\/data-model\.md\)\n```/);
});
