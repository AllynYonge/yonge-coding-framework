import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkSpecs } from './check-specs.mjs';

const exampleRoot = path.resolve(import.meta.dirname, '../../../examples/video-mixer/openspec');

function withWorkspace(files, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'specs-check-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('视频混剪示例的主规范与归档通过一致性校验', () => {
  const res = checkSpecs(exampleRoot);
  assert.equal(res.ok, true, JSON.stringify(res.errors, null, 2));
  assert.equal(res.stats.modules >= 1, true);
  assert.equal(res.stats.units >= 1, true);
  assert.equal(res.stats.changelogs >= 1, true);
});

test('单文件日志按变更名称去重，架构入口可独立存在', () => {
  const result = withWorkspace({
    'specs/index.md': '[变更日志](记录.md)\n',
    'specs/记录.md': '| 变更名称 | 日期 |\n|---|---|\n| init-from-codebase | 今天 |\n| init-from-codebase | 昨天 |',
  }, checkSpecs);
  assert.deepEqual(result.errors.map(item => item.code), ['CHANGELOG_DUPLICATE']);
  assert.equal(result.stats.units, 0);
});

test('链接百分号编码无效时报告结构化位置', () => {
  const result = withWorkspace({ 'specs/index.md': '[错误](notes%f.md)\n' }, checkSpecs);
  assert.deepEqual(result.errors.map(item => item.code), ['INVALID_LINK_ENCODING']);
});

test('捕获断链、错误锚点、重复单元、缺失 requirement 章节和重复变更索引', () => {
  const res = withWorkspace({
    'specs/features/feature-index.md': [
      '# 功能模块索引',
      '',
      '## demo',
      '',
      '| 实现单元 ID | 类型 | 链接 |',
      '|---|---|---|',
      '| `demo-view-home` | view | [missing](./demo/requirement.md#no-such-anchor) |',
      '| `demo-view-home` | view | [gone](./demo/not-found.md) |',
      '| `demo-service-api` | service | [ok](./demo/requirement.md#demo-view-home) |',
      '',
    ].join('\n'),
    'specs/features/demo/requirement.md': '# demo\n\n## demo-view-home\n内容\n',
    'specs/changelog/PR-change-index.md': [
      '# 变更索引',
      '',
      '| 日期 | 变更名称 |',
      '|---|---|',
      '| 2026-10-25 | feat-a |',
      '| 2026-10-26 | feat-a |',
      '',
    ].join('\n'),
  }, (dir) => checkSpecs(dir));

  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  for (const code of ['BROKEN_LINK', 'BROKEN_ANCHOR', 'UNIT_DUPLICATE', 'UNIT_REQUIREMENT_MISSING', 'CHANGELOG_DUPLICATE']) {
    assert.equal(codes.has(code), true, `expected ${code}, got ${[...codes]}`);
  }
});

test('统一归档结构兼容无 proposal.md 的 module 单元与零契约增量的内部重构', () => {
  const res = withWorkspace({
    'changes/archive/2026-10-26-add-cli-runner/specs/cli-module-runner/spec.md': '# 执行器 模块实现规范(cli-module-runner)\n\n## 3. 核心逻辑与不变式\n\n### 3.1 参数解析 (ID: MOD-001)\n',
    'changes/archive/2026-10-26-add-cli-runner/tasks.md': '- [x] 1. 实现参数解析\n',
    'changes/archive/2026-10-27-refactor-cli/tasks.md': '- [x] 1. 精简参数解析实现\n',
    'specs/features/feature-index.md': [
      '# 功能模块索引',
      '',
      '## cli-runner',
      '',
      '| 实现单元 ID | 类型 | 说明 | 来源变更 | 状态 | 链接 |',
      '|---|---|---|---|---|---|',
      '| `cli-module-runner` | module | 命令行执行器 | add-cli-runner | active | [requirement.md#cli-module-runner](./cli-runner/requirement.md#cli-module-runner) |',
      '',
    ].join('\n'),
    'specs/features/cli-runner/units/cli-module-runner/spec.md': '# 执行器 模块实现规范(cli-module-runner)\n',
    'specs/features/cli-runner/requirement.md': [
      '# cli-runner — 需求与实现规范',
      '',
      '## 变更历史',
      '',
      '| 日期 | 来源变更 | 变更说明 |',
      '|---|---|---|',
      '| 2026-10-26 | [add-cli-runner](../../../changes/archive/2026-10-26-add-cli-runner/specs/cli-module-runner/spec.md) | 新增 CLI 执行器模块 |',
      '| 2026-10-27 | [refactor-cli](../../../changes/archive/2026-10-27-refactor-cli/tasks.md) | 内部实现精简，无对外契约变更 |',
      '',
      '## cli-module-runner',
      '',
      '**主规范**：[units/cli-module-runner/spec.md](units/cli-module-runner/spec.md)',
      '',
    ].join('\n'),
    'specs/changelog/PR-change-index.md': [
      '# 变更索引',
      '',
      '| 日期 | 变更名称 | 摘要 | 详情 |',
      '|---|---|---|---|',
      '| 2026-10-26 | add-cli-runner | 新增 CLI 执行器 | [2026-10-26-add-cli-runner](PR-change/2026-10-26-add-cli-runner.md) |',
      '| 2026-10-27 | refactor-cli | 内部重构 | [2026-10-27-refactor-cli](PR-change/2026-10-27-refactor-cli.md) |',
      '',
    ].join('\n'),
    'specs/changelog/PR-change/2026-10-26-add-cli-runner.md': [
      '# 变更记录：add-cli-runner',
      '',
      '> 来源：[specs/cli-module-runner/spec.md](../../../changes/archive/2026-10-26-add-cli-runner/specs/cli-module-runner/spec.md)',
      '',
    ].join('\n'),
    'specs/changelog/PR-change/2026-10-27-refactor-cli.md': [
      '# 变更记录：refactor-cli',
      '',
      '> 来源：[tasks.md](../../../changes/archive/2026-10-27-refactor-cli/tasks.md)',
      '',
    ].join('\n'),
  }, (dir) => checkSpecs(dir));

  assert.equal(res.ok, true, JSON.stringify(res.errors, null, 2));
  assert.equal(res.stats.modules, 1);
  assert.equal(res.stats.units, 1);
  assert.equal(res.stats.changelogs, 2);
});
