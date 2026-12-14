// 验证任务引用能精确定位，且依赖未满足或文件冲突时不会错误派发。

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { acceptGroupReview, parsePlan, schedule, inspectPlan } from './task-plan.mjs';

function fixture(t, content) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'task-plan-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'openspec/changes/demo');
  for (const [name, value] of Object.entries(content)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, value);
  }
  return path.join(dir, 'tasks.md');
}

const task = (id, file, dep = '无（可并行）') =>
  '- [ ] ' + id + ' 配置\n  文件：' + file + '\n  依赖：' + dep + '\n';
const first = '## 1. 共享\n' + task('1.1', 'src/base.ts');

test('用例编号仅存于总表时不计为可派发的用例', async (t) => {
  const file = fixture(t, {
    'tasks.md': first + '  引用：testcase.md :: "TC-IT.1"\n',
    'testcase.md': '| TC-ID | 测试点 |\n|---|---|\n| TC-IT.1 | 查询 |',
  });
  assert.equal((await inspectPlan(file)).errors[0].code, 'REF_CASE');
});

test('已勾选仍须组审查，通过后两个独立组进入同一批', () => {
  const plan = parsePlan(first.replace('[ ]', '[x]') +
    '## 2. 页面 [依赖: 1]\n' + task('2.1', 'ui.ts') + task('2.2', 'ui.test.ts', '2.1') +
    '## 3. 服务 [依赖: 1]\n' + task('3.1', 'api.ts'));
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(schedule(plan, []).ready, []);
  assert.deepEqual(schedule(plan, []).review, ['1']);
  assert.deepEqual(schedule(plan, ['1']).ready, ['2.1', '3.1']);
  assert.deepEqual(schedule(plan, ['1', '2']).ready, []);
});

test('归一化后相同路径和目录交集互斥，排除代码块里的示例', () => {
  const plan = parsePlan(first + '## 2. 页面\n' + task('2.1', 'src/x/../BASE.ts') +
    task('2.2', 'src/') + task('2.3', 'src2/test.ts') + '\n~~~md\n- [ ] 9.1 示例\n~~~');
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(schedule(plan, []).ready, ['1.1', '2.3']);
});

test('错误计划在派发前阻断', () => {
  for (const [input, code] of [
    [first + task('1.2', 'b', '1.1').replace('[ ]', '[x]'), 'PROGRESS_CONFLICT'],
    [first + '## 2. 数据 [依赖: 1]\n' + task('2.1', 'b').replace('[ ]', '[x]'), 'PROGRESS_CONFLICT'],
    [first + '- [ ] 1.2 配置\n  文件：b\n', 'DEPENDENCY_REQUIRED'],
    [first + task('1.1', 'b'), 'TASK_DUPLICATE'],
    [first + task('1.2', 'b', '1.3'), 'DEPENDENCY_UNKNOWN'],
    [first + task('1.2', 'b', '1.3') + task('1.3', 'c', '1.2'), 'DEPENDENCY_CYCLE'],
    [first.replace('共享', '共享 [依赖: 2]') + '## 2. 数据 [依赖: 1]\n' + task('2.1', 'b'), 'DEPENDENCY_CYCLE'],
    [first + task('1.2', '../b'), 'FILES_REQUIRED'],
    [first + '  引用：失效\n', 'REFERENCE_SYNTAX'],
  ]) assert.ok(parsePlan(input).errors.some((e) => e.code === code), code);
});

test('未完成上游审查时，不能借用下游的勾选提前解锁', () => {
  const plan = parsePlan((first + '## 2. 页面 [依赖: 1]\n' + task('2.1', 'ui.ts')).replaceAll('[ ]', '[x]'));
  assert.deepEqual(schedule(plan, []).review, ['1']);
  assert.deepEqual(schedule(plan, ['1']).review, ['2']);
  assert.equal(schedule(plan, ['2']).errors[0].code, 'REVIEW_INVALID');
});

test('按单元精确读取画面和表格，测试引用不能误命中更长编号', async (t) => {
  const file = fixture(t, {
    'tasks.md': first + '  引用：a/prototype.html :: "PAGE-1@x", spec.md :: "Foo.bar", testcase.md :: "TC-ST.1"\n',
    'a/prototype.html': '<main id="scenes"><section data-scene="PAGE-1@x">目标</section><section data-scene="PAGE-1@y">其他</section></main>',
    'b/prototype.html': '<main id="scenes"><section data-scene="PAGE-1@x">同名</section></main>',
    'spec.md': '| 标注 | 说明 |\n|---|---|\n| Foo.bar | 目标 |\n| Foo.bars | 其他 |\n',
    'testcase.md': '### TC-ST.1: 示例\n\n目标\n\n### TC-ST.10: 示例\n\n其他',
  });
  const result = await inspectPlan(file, { task: '1.1' });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.context.length, 3);
  assert.match(result.context[1].fragments[0].text, /标注/);
  assert.doesNotMatch(JSON.stringify(result.context), /其他|同名/);
  assert.deepEqual((await inspectPlan(file)).coverage, { total: 2, referenced: 1, unmapped: ['TC-ST.10'] });
});

test('活跃增量读取合并后的完整章节及基准', async (t) => {
  const file = fixture(t, {
    'tasks.md': first + '  引用：specs/a/spec.md :: "状态"\n',
    'specs/a/spec.md': '# 服务（增量）\n\n## 2. 下一步（新增）\n\n其他',
    '../../specs/features/demo/units/a/spec.md': '# 服务\n\n## 1. 状态\n\n有效',
  });
  const result = await inspectPlan(file, { task: '1.1' });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(result.context[0].origin, 'merged');
  assert.match(result.context[0].fragments[0].text, /有效/);
});

test('审计旧格式，悬空锚点与越界软链接均有明确定位', async (t) => {
  const file = fixture(t, {
    'tasks.md': '## 1. 服务\n- [x] 1.1 描述 → spec.md :: "SVC-001", other.md :: "隐私"\n',
    'spec.md': '# SVC-0010', '../other.md': '隐私',
  });
  symlinkSync('../other.md', path.join(path.dirname(file), 'other.md'));
  const report = await inspectPlan(file, { audit: true });
  assert.deepEqual(report.errors.map((e) => e.code), ['REF_ANCHOR', 'REF_SCOPE']);
  assert.equal(report.errors[0].where, 'tasks.md:2');
  assert.equal(report.ready, undefined);
});

test('CLI 失败时只输出 JSON 且退出码非零', (t) => {
  const file = fixture(t, { 'tasks.md': first + '  引用：missing.md :: "标题"\n' });
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./task-plan.mjs', import.meta.url)), file], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  const report = JSON.parse(result.stdout);
  assert.equal(report.errors[0].code, 'REF_FILE');
  assert.equal(report.written, false);
  assert.equal(report.ready, undefined);
});

test('组审查凭据按代码文件哈希存入 .pmcoder/state.json，代码变动后自动失效', async (t) => {
  const file = fixture(t, {
    'tasks.md': first.replace('[ ]', '[x]') + '## 2. 页面 [依赖: 1]\n' + task('2.1', 'src/ui.ts'),
    '../../../src/base.ts': 'export const v = 1;\n',
  });
  const project = path.resolve(path.dirname(file), '../../..');
  assert.deepEqual((await inspectPlan(file)).review, ['1']);
  const accepted = acceptGroupReview(file, project, '1', '组 1 代码审查通过');
  assert.equal(accepted.ok, true);
  assert.deepEqual((await inspectPlan(file)).ready, ['2.1']);
  writeFileSync(path.join(project, 'src/base.ts'), 'export const v = 2;\n');
  const invalidated = await inspectPlan(file);
  assert.deepEqual(invalidated.review, ['1']);
  assert.deepEqual(invalidated.ready, []);
});
