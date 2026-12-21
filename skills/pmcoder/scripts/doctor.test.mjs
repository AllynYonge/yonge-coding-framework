import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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

test('工作区支持 PMCODER_ROOT，越界或指向文件时作为必需项失败', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'doctor-ws-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'custom-ws'));
  writeFileSync(path.join(root, 'not-a-dir'), 'x');
  const baseOpts = { homeDir: root, hasBrowser: () => false, runCmd: () => ({ ok: false }) };

  const valid = doctor(root, { ...baseOpts, workspaceRoot: 'custom-ws' });
  assert.equal(valid.ok, true);
  assert.equal(valid.checks.find((c) => c.id === 'workspace').ok, true);

  const escaped = doctor(root, { ...baseOpts, workspaceRoot: '../outside' });
  assert.equal(escaped.ok, false);
  assert.equal(escaped.checks.find((c) => c.id === 'workspace').required, true);

  const fileWs = doctor(root, { ...baseOpts, workspaceRoot: 'not-a-dir' });
  assert.equal(fileWs.ok, false);
  assert.equal(fileWs.checks.find((c) => c.id === 'workspace').required, true);
});

test('已安装技能目录存在未装依赖的脚本时在 skill-deps 中提示安装命令', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'doctor-deps-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, '.agents/skills/pmcoder'), { recursive: true });
  mkdirSync(path.join(root, '.agents/skills/demo/scripts'), { recursive: true });
  writeFileSync(path.join(root, '.agents/skills/pmcoder/SKILL.md'), '---\nname: pmcoder\n---\n');
  writeFileSync(path.join(root, '.agents/skills/demo/scripts/package.json'), '{"name":"demo"}');
  const baseOpts = { homeDir: root, hasBrowser: () => false, runCmd: () => ({ ok: false }) };

  const before = doctor(root, baseOpts);
  const depCheck = before.checks.find((c) => c.id === 'skill-deps');
  assert.equal(depCheck.ok, false);
  assert.match(depCheck.detail, /demo/);
  assert.match(depCheck.fix, /sync-skills\.mjs/);

  mkdirSync(path.join(root, '.agents/skills/demo/scripts/node_modules'), { recursive: true });
  const after = doctor(root, baseOpts);
  assert.equal(after.checks.find((c) => c.id === 'skill-deps').ok, true);
});
