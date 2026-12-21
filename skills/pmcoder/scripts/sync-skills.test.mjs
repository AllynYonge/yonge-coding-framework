import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deploySkills, syncSkills } from './sync-skills.mjs';

function makeFrameworkRepo(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'sync-skills-repo-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(path.join(root, 'CLAUDE.md'), '# rules\n');
  mkdirSync(path.join(root, 'skills/pmcoder/workflows'), { recursive: true });
  mkdirSync(path.join(root, 'skills/pmcoder/references'), { recursive: true });
  mkdirSync(path.join(root, 'skills/alpha'), { recursive: true });
  mkdirSync(path.join(root, 'skills/beta'), { recursive: true });
  writeFileSync(path.join(root, 'skills/pmcoder/SKILL.md'), '---\nname: pmcoder\n---\n| `demo` | 测试 | [workflows/demo.md](workflows/demo.md) |\n');
  writeFileSync(path.join(root, 'skills/pmcoder/references/extending.md'), '# extending\n');
  writeFileSync(path.join(root, 'skills/pmcoder/workflows/demo.md'), '# demo\n1. [alpha](../../alpha/SKILL.md)\n');
  writeFileSync(path.join(root, 'skills/alpha/SKILL.md'), '---\nname: alpha\n---\n');
  writeFileSync(path.join(root, 'skills/beta/SKILL.md'), '---\nname: beta\n---\n');
  writeFileSync(path.join(root, 'README.md'), '[pmcoder](skills/pmcoder/SKILL.md) [alpha](skills/alpha/SKILL.md) [beta](skills/beta/SKILL.md)\n');
  return root;
}

test('框架仓库 sync 收敛相对软链并清理多余注册项，随后 check 通过', (t) => {
  const root = makeFrameworkRepo(t);
  mkdirSync(path.join(root, '.agents/skills'), { recursive: true });
  mkdirSync(path.join(root, '.claude/skills'), { recursive: true });
  symlinkSync(path.join(root, 'skills/alpha'), path.join(root, '.agents/skills/alpha'));
  symlinkSync('/nonexistent/external-skill', path.join(root, '.agents/skills/stale'));
  symlinkSync(path.join(root, 'CLAUDE.md'), path.join(root, '.claude/CLAUDE.md'));

  const before = syncSkills({ repo: root, check: true });
  assert.equal(before.ok, false);
  assert.ok(before.errors.some((e) => e.code === 'SYMLINK_EXTRA'));
  assert.ok(before.errors.some((e) => e.code === 'SYMLINK_TARGET_MISMATCH'));
  assert.ok(before.errors.some((e) => e.code === 'SYMLINK_MISSING'));

  const synced = syncSkills({ repo: root, check: false });
  assert.equal(synced.ok, true, JSON.stringify(synced.errors));
  assert.equal(readlinkSync(path.join(root, '.agents/skills/alpha')), '../../skills/alpha');
  assert.equal(readlinkSync(path.join(root, '.claude/skills/beta')), '../../skills/beta');
  assert.equal(readlinkSync(path.join(root, '.claude/CLAUDE.md')), '../CLAUDE.md');
  assert.equal(readlinkSync(path.join(root, 'AGENTS.md')), 'CLAUDE.md');

  const after = syncSkills({ repo: root, check: true });
  assert.equal(after.ok, true, JSON.stringify(after.errors));
  assert.equal(after.skillsCount, 3);
  assert.equal(after.workflowsCount, 1);
});

test('check 拦截 README 漏登记、引用幽灵技能与禁用 lockfile', (t) => {
  const root = makeFrameworkRepo(t);
  syncSkills({ repo: root });
  writeFileSync(path.join(root, 'README.md'), '[pmcoder](skills/pmcoder/SKILL.md) [alpha](skills/alpha/SKILL.md) [ghost](skills/ghost/SKILL.md)\n');
  mkdirSync(path.join(root, 'skills/alpha/scripts'), { recursive: true });
  writeFileSync(path.join(root, 'skills/alpha/scripts/package-lock.json'), '{}');

  const res = syncSkills({ repo: root, check: true });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.code === 'README_SKILL_MISSING'));
  assert.ok(res.errors.some((e) => e.code === 'README_SKILL_UNKNOWN'));
  assert.ok(res.errors.some((e) => e.code === 'LOCKFILE_FORBIDDEN'));
});

test('check 拦截未登记的预设流程、失效路由与引用不存在的原子技能', (t) => {
  const root = makeFrameworkRepo(t);
  syncSkills({ repo: root });
  writeFileSync(path.join(root, 'skills/pmcoder/SKILL.md'), '---\nname: pmcoder\n---\n[workflows/missing.md](workflows/missing.md)\n[workflows/demo.md](workflows/demo.md)\n');
  writeFileSync(path.join(root, 'skills/pmcoder/workflows/orphan.md'), '# orphan\n1. [alpha](../../alpha/SKILL.md)\n');
  writeFileSync(path.join(root, 'skills/pmcoder/workflows/demo.md'), '# demo\n1. [ghost](../../ghost/SKILL.md)\n');

  const res = syncSkills({ repo: root, check: true });
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.ok(codes.has('WORKFLOW_UNREGISTERED'));
  assert.ok(codes.has('WORKFLOW_FILE_MISSING'));
  assert.ok(codes.has('WORKFLOW_SKILL_UNKNOWN'));
});

test('已迁移技能池的 check 校验预设路由且不干扰目标项目里的其他第三方技能', (t) => {
  const app = mkdtempSync(path.join(tmpdir(), 'migrated-app-'));
  t.after(() => rmSync(app, { recursive: true, force: true }));
  const pool = path.join(app, '.agents/skills');
  mkdirSync(path.join(pool, 'pmcoder/workflows'), { recursive: true });
  mkdirSync(path.join(pool, 'pmcoder/references'), { recursive: true });
  mkdirSync(path.join(pool, 'alpha'), { recursive: true });
  mkdirSync(path.join(pool, 'third-party-custom'), { recursive: true });
  writeFileSync(path.join(pool, 'pmcoder/SKILL.md'), '---\nname: pmcoder\n---\n[workflows/demo.md](workflows/demo.md)\n');
  writeFileSync(path.join(pool, 'pmcoder/references/extending.md'), '# ext\n');
  writeFileSync(path.join(pool, 'pmcoder/workflows/demo.md'), '# demo\n1. [alpha](../../alpha/SKILL.md)\n2. [uninstalled](../../uninstalled/SKILL.md)\n');
  writeFileSync(path.join(pool, 'alpha/SKILL.md'), '---\nname: alpha\n---\n');
  writeFileSync(path.join(pool, 'third-party-custom/SKILL.md'), '---\nname: third-party-custom\n---\n');

  const res = syncSkills({ skillsDir: pool, check: true });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.environment, 'skill-pool');
  assert.ok(res.warnings.some((w) => w.code === 'WORKFLOW_SKILL_NOT_INSTALLED'));
  assert.equal(existsSync(path.join(pool, 'third-party-custom/SKILL.md')), true);
});

test('deploy 按需复制选定技能时排除 node_modules 并保留目标项目的已有第三方技能', (t) => {
  const repo = makeFrameworkRepo(t);
  const app = mkdtempSync(path.join(tmpdir(), 'deploy-target-'));
  t.after(() => rmSync(app, { recursive: true, force: true }));

  mkdirSync(path.join(repo, 'skills/alpha/scripts/node_modules/fake'), { recursive: true });
  writeFileSync(path.join(repo, 'skills/alpha/scripts/package.json'), '{"name":"alpha"}');
  writeFileSync(path.join(repo, 'skills/alpha/scripts/node_modules/fake/index.js'), '');
  mkdirSync(path.join(app, '.agents/skills/my-existing'), { recursive: true });
  writeFileSync(path.join(app, '.agents/skills/my-existing/SKILL.md'), '---\nname: my-existing\n---\n');

  const res = deploySkills(app, { repo, mode: 'copy', skills: ['pmcoder', 'alpha'] });
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.deepEqual(res.deployed, ['pmcoder', 'alpha']);
  assert.equal(existsSync(path.join(app, '.agents/skills/alpha/scripts/package.json')), true);
  assert.equal(existsSync(path.join(app, '.agents/skills/alpha/scripts/node_modules')), false);
  assert.equal(existsSync(path.join(app, '.agents/skills/beta')), false);
  assert.equal(existsSync(path.join(app, '.agents/skills/my-existing/SKILL.md')), true);
});

test('check 拦截 pmcoder-engineering 模式索引漏登、失效链接与跨分类重名 ID', (t) => {
  const root = makeFrameworkRepo(t);
  mkdirSync(path.join(root, 'skills/pmcoder-engineering/patterns/execution'), { recursive: true });
  mkdirSync(path.join(root, 'skills/pmcoder-engineering/patterns/contracts'), { recursive: true });
  writeFileSync(path.join(root, 'skills/pmcoder-engineering/patterns/execution/safe-retry.md'), '# retry\n');
  writeFileSync(path.join(root, 'skills/pmcoder-engineering/SKILL.md'), '---\nname: pmcoder-engineering\n---\n| `safe-retry` | 适用 | [patterns/execution/safe-retry.md](patterns/execution/safe-retry.md) |\n');
  writeFileSync(path.join(root, 'README.md'), '[pmcoder](skills/pmcoder/SKILL.md) [alpha](skills/alpha/SKILL.md) [beta](skills/beta/SKILL.md) [pmcoder-engineering](skills/pmcoder-engineering/SKILL.md)\n');
  syncSkills({ repo: root });

  const clean = syncSkills({ repo: root, check: true });
  assert.equal(clean.ok, true, JSON.stringify(clean.errors));
  assert.equal(clean.patternsCount, 1);

  writeFileSync(path.join(root, 'skills/pmcoder-engineering/patterns/contracts/safe-retry.md'), '# dup\n');
  writeFileSync(path.join(root, 'skills/pmcoder-engineering/patterns/unlisted.md'), '# unlisted\n');
  writeFileSync(path.join(root, 'skills/pmcoder-engineering/SKILL.md'), '---\nname: pmcoder-engineering\n---\n| `safe-retry` | 适用 | [patterns/execution/safe-retry.md](patterns/execution/safe-retry.md) |\n| `ghost` | 适用 | [patterns/contracts/ghost.md](patterns/contracts/ghost.md) |\n');

  const broken = syncSkills({ repo: root, check: true });
  assert.equal(broken.ok, false);
  const codes = new Set(broken.errors.map((e) => e.code));
  assert.ok(codes.has('PATTERN_ID_DUPLICATE'));
  assert.ok(codes.has('PATTERN_UNINDEXED'));
  assert.ok(codes.has('PATTERN_FILE_MISSING'));
});
