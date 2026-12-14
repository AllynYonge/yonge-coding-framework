// 验证增量合并只更新目标行，并能识别主规范冲突和缺失的修改对象。

import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSpec, staleDelta } from './merge-unit-spec.mjs';

const base = '# 服务\n\n## 1. 状态\n\n| ID | 值 |\n|---|---|\n| A | 原文 |\n| B | 保留 |\n';
const delta = '# 服务（增量）\n\n## 1. 状态\n\n| 变更 | ID | 值 |\n|---|---|---|\n| 修改 | A | 当前 |\n';

test('更新指定行，保留同表其他约束', () => {
  const result = mergeSpec(base, delta);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.match(result.md, /当前/);
  assert.match(result.md, /保留/);
  assert.doesNotMatch(result.md, /原文/);
});

test('主规范中同一行被另一变更修改后须重新核对', () => {
  const doc = (md) => ({ md, html: null });
  assert.deepEqual(staleDelta(doc(base), doc(base.replace('保留', '其他')), doc(delta)), []);
  const conflicts = staleDelta(doc(base), doc(base.replace('原文', '冲突')), doc(delta));
  assert.deepEqual(conflicts.map((c) => c.code), ['DELTA_STALE']);
});

test('找不到修改对象时禁止把修改当成新增', () => {
  const result = mergeSpec(base, delta.replace(' A ', ' C '));
  assert.equal(result.ok, false);
  assert.ok(result.errors.length);
});
