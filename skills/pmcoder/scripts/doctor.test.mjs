import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { doctor } from './doctor.mjs';

test('空项目只探测可选工具，缺少它们也能跟踪', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'doctor-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const opts = { homeDir: root, hasBrowser: () => false, runCmd(cmd) {
    assert.equal(cmd, 'uv');
    return { ok: false };
  } };
  const result = doctor(root, opts);
  assert.equal(result.ok, true);
  assert.equal(result.summary.optionalPassed, 0);
  assert.deepEqual(readdirSync(root), []);
  const old = doctor(root, { ...opts, nodeVersion: 'v22.0.0' });
  assert.equal(old.ok, false);
  assert.match(old.checks.find((c) => c.id === 'node').fix, /24/);
});

test('CLI 检查指定目录，路径错误返回诊断', () => {
  const run = (root) => spawnSync(process.execPath, [path.join(import.meta.dirname, 'doctor.mjs'), '--root', root], { encoding: 'utf8' });
  const result = run(import.meta.dirname);
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).project, import.meta.dirname);
  const missing = run(import.meta.filename);
  assert.equal(missing.status, 1);
  assert.ok(JSON.parse(missing.stdout).checks.find((c) => c.id === 'project').fix);
});
