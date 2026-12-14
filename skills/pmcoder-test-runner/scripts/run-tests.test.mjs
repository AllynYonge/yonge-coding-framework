// 验证不同测试框架的报告能正确归入对应的用例和文件，并保留最差执行状态。

import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from './run-tests.mjs';

test('从 Jest、Vitest、pytest、Playwright 原始报告识别用例与最差状态', () => {
  const sample = { testResults: [{ name: 'a.js', assertionResults: ['passed', 'pending', 'failed'].map((status) =>
    ({ fullName: 'TC-IT.1 order', status })) }] };
  for (const f of ['jest', 'vitest']) assert.equal(collect(f, sample, process.cwd())[0].status, 'failed');
  assert.equal(collect('pytest', { tests: [{ nodeid: 'a.py::test[TC-IT.1]', outcome: 'skipped' }] }, process.cwd())[0].file, 'a.py');
  const pw = { config: { rootDir: process.cwd() }, suites: [{ specs: [{ file: 'a.ts', title: 'TC-IT.1', tests: [{ results: [{ status: 'timedOut' }] }] }] }] };
  assert.equal(collect('playwright', pw, process.cwd())[0].status, 'failed');
});
