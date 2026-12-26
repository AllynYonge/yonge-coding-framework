// 框架源码仓库的宿主注册与技能校验。
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { inspectSkills, install } from '../../../lib/hosts.mjs';

const SKILL_LINK_DIRS = ['.agents/skills', '.claude/skills'];
const MANAGED_SYMLINKS = [
  ['.claude/CLAUDE.md', '../CLAUDE.md'],
  ['AGENTS.md', 'CLAUDE.md'],
];
const OPTIONAL_SYMLINKS = [
  ['poc/runner.py', '../skills/pmcoder-poc/assets/poc-runner/runner.py'],
  ['poc/index.html', '../skills/pmcoder-poc/assets/poc-runner/index.html'],
];

const stripCodeBlocks = (md) => md.replace(/```[\s\S]*?```/g, '');

function resolveContext({ repo, skillsDir } = {}) {
  if (repo) {
    const repoRoot = path.resolve(repo);
    return { repoRoot, skillsDir: path.join(repoRoot, 'skills'), isFrameworkRepo: true };
  }
  const resolvedSkillsDir = path.resolve(skillsDir ?? path.resolve(import.meta.dirname, '../..'));
  const parent = path.dirname(resolvedSkillsDir);
  const isFrameworkRepo = path.basename(resolvedSkillsDir) === 'skills'
    && existsSync(path.join(parent, 'README.md'))
    && existsSync(path.join(parent, 'CLAUDE.md'));
  return { repoRoot: isFrameworkRepo ? parent : null, skillsDir: resolvedSkillsDir, isFrameworkRepo };
}

function listSkills(skillsDir) {
  if (!existsSync(skillsDir)) return [];
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.') && existsSync(path.join(skillsDir, entry.name, 'SKILL.md')))
    .map((entry) => entry.name)
    .sort();
}

function ensureSymlink(linkPath, expectedTarget, { check, errors, changes, where }) {
  const stat = lstatSync(linkPath, { throwIfNoEntry: false });
  if (!stat) {
    if (check) {
      errors.push({ code: 'SYMLINK_MISSING', where, message: `缺少软链接，应指向 ${expectedTarget}`, fix: '运行 node skills/pmcoder/scripts/sync-skills.mjs 同步软链接' });
      return;
    }
    mkdirSync(path.dirname(linkPath), { recursive: true });
    symlinkSync(expectedTarget, linkPath);
    changes.push({ action: 'created', where, target: expectedTarget });
    return;
  }
  const actual = stat.isSymbolicLink() ? readlinkSync(linkPath) : null;
  if (actual !== expectedTarget) {
    if (check) {
      errors.push({
        code: stat.isSymbolicLink() ? 'SYMLINK_TARGET_MISMATCH' : 'SYMLINK_NOT_LINK',
        where,
        message: stat.isSymbolicLink() ? `软链目标为 ${actual}，应为相对路径 ${expectedTarget}` : '该路径不是软链接',
        fix: '运行 node skills/pmcoder/scripts/sync-skills.mjs 重建相对路径软链',
      });
      return;
    }
    rmSync(linkPath, { recursive: true, force: true });
    symlinkSync(expectedTarget, linkPath);
    changes.push({ action: 'updated', where, target: expectedTarget });
    return;
  }
  if (!existsSync(linkPath)) {
    errors.push({ code: 'SYMLINK_BROKEN', where, message: `软链目标不存在：${expectedTarget}`, fix: '核对目标路径是否存在' });
  }
}

function validateWorkflows({ skillsDir, skillSet, isFrameworkRepo, strict, errors, warnings }) {
  const pmcoderDir = path.join(skillsDir, 'pmcoder');
  if (!existsSync(path.join(pmcoderDir, 'SKILL.md'))) return 0;

  const extendingDoc = path.join(pmcoderDir, 'references/extending.md');
  if (!existsSync(extendingDoc)) {
    errors.push({ code: 'EXTENDING_DOC_MISSING', where: 'pmcoder/references/extending.md', message: '缺少扩展规范文件 references/extending.md', fix: '补齐 pmcoder/references/extending.md' });
  }

  const pmcoderBody = stripCodeBlocks(readFileSync(path.join(pmcoderDir, 'SKILL.md'), 'utf8'));
  const registered = new Set([...pmcoderBody.matchAll(/\(workflows\/([a-z0-9-]+)\.md\)/g)].map((m) => m[1]));
  const workflowsDir = path.join(pmcoderDir, 'workflows');
  const actual = new Set(
    existsSync(workflowsDir)
      ? readdirSync(workflowsDir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3))
      : [],
  );

  for (const id of actual) {
    if (!registered.has(id)) {
      errors.push({
        code: 'WORKFLOW_UNREGISTERED',
        where: `pmcoder/workflows/${id}.md`,
        message: `预设流程 ${id} 未在 pmcoder/SKILL.md 路由表中登记`,
        fix: `在 pmcoder/SKILL.md 预设流程路由表补充 [workflows/${id}.md](workflows/${id}.md)`,
      });
    }
  }
  for (const id of registered) {
    if (!actual.has(id)) {
      errors.push({
        code: 'WORKFLOW_FILE_MISSING',
        where: 'pmcoder/SKILL.md',
        message: `预设流程路由表指向不存在的文件：workflows/${id}.md`,
        fix: `创建 pmcoder/workflows/${id}.md 或移除失效路由行`,
      });
    }
  }

  for (const id of actual) {
    const file = path.join(workflowsDir, `${id}.md`);
    const body = stripCodeBlocks(readFileSync(file, 'utf8'));
    const linked = new Set([...body.matchAll(/\.\.\/\.\.\/([a-z0-9-]+)\/SKILL\.md/g)].map((m) => m[1]));
    if (linked.size === 0) {
      errors.push({
        code: 'WORKFLOW_SKILLS_EMPTY',
        where: `pmcoder/workflows/${id}.md`,
        message: `预设流程 ${id} 未通过 ../../<skill>/SKILL.md 链接任何原子技能`,
        fix: '使用 [skill-name](../../skill-name/SKILL.md) 绑定至少一个原子技能',
      });
    }
    const referenced = new Set(linked);
    for (const m of body.matchAll(/`(pmcoder(?:-[a-z0-9]+)+)`/g)) referenced.add(m[1]);
    for (const name of referenced) {
      if (skillSet.has(name)) continue;
      if (isFrameworkRepo || strict) {
        errors.push({
          code: 'WORKFLOW_SKILL_UNKNOWN',
          where: `pmcoder/workflows/${id}.md`,
          message: `预设流程 ${id} 引用了不存在的技能：${name}`,
          fix: `核对技能名拼写，或在技能池中补齐 ${name}`,
        });
      } else {
        warnings.push({
          code: 'WORKFLOW_SKILL_NOT_INSTALLED',
          where: `pmcoder/workflows/${id}.md`,
          message: `预设流程 ${id} 引用了当前技能池未安装的技能：${name}`,
          fix: `如需执行该预设流程，请一并安装 ${name}`,
        });
      }
    }
  }
  return actual.size;
}

function validatePatterns({ skillsDir, errors }) {
  const engDir = path.join(skillsDir, 'pmcoder-engineering');
  const skillFile = path.join(engDir, 'SKILL.md');
  if (!existsSync(skillFile)) return 0;

  const body = stripCodeBlocks(readFileSync(skillFile, 'utf8'));
  const indexed = new Set([...body.matchAll(/\(patterns\/([a-z0-9-]+(?:\/[a-z0-9-]+)?)\.md\)/g)].map((m) => m[1]));
  const patternsDir = path.join(engDir, 'patterns');
  const actual = new Map();
  const idOwners = new Map();

  if (existsSync(patternsDir)) {
    for (const entry of readdirSync(patternsDir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isFile() && entry.name.endsWith('.md')) {
        const id = entry.name.slice(0, -3);
        actual.set(id, id);
        if (idOwners.has(id)) {
          errors.push({ code: 'PATTERN_ID_DUPLICATE', where: `pmcoder-engineering/patterns/${entry.name}`, message: `工程模式 ID 重复：${id}（另见 ${idOwners.get(id)}）`, fix: '确保跨分类模式文件名唯一' });
        } else {
          idOwners.set(id, `patterns/${entry.name}`);
        }
      } else if (entry.isDirectory()) {
        const subDir = path.join(patternsDir, entry.name);
        for (const sub of readdirSync(subDir, { withFileTypes: true })) {
          if (!sub.isFile() || !sub.name.endsWith('.md') || sub.name.startsWith('.')) continue;
          const id = sub.name.slice(0, -3);
          const rel = `${entry.name}/${id}`;
          actual.set(rel, id);
          if (idOwners.has(id)) {
            errors.push({ code: 'PATTERN_ID_DUPLICATE', where: `pmcoder-engineering/patterns/${rel}.md`, message: `工程模式 ID 重复：${id}（另见 ${idOwners.get(id)}）`, fix: '确保跨分类模式文件名唯一' });
          } else {
            idOwners.set(id, `patterns/${rel}.md`);
          }
        }
      }
    }
  }

  for (const rel of actual.keys()) {
    if (!indexed.has(rel)) {
      errors.push({
        code: 'PATTERN_UNINDEXED',
        where: `pmcoder-engineering/patterns/${rel}.md`,
        message: `工程模式未登记到 pmcoder-engineering/SKILL.md 模式索引：${rel}`,
        fix: `在 pmcoder-engineering/SKILL.md 的模式索引表中补充 [patterns/${rel}.md](patterns/${rel}.md)`,
      });
    }
  }
  for (const rel of indexed) {
    if (!actual.has(rel)) {
      errors.push({
        code: 'PATTERN_FILE_MISSING',
        where: 'pmcoder-engineering/SKILL.md',
        message: `模式索引指向不存在的文件：patterns/${rel}.md`,
        fix: `创建 patterns/${rel}.md 或移除失效索引行`,
      });
    }
  }
  return actual.size;
}

function syncCatalog(root, check) {
  const errors = [];
  const changes = [];
  const catalog = JSON.parse(readFileSync(path.join(root, 'domains/catalog.json'), 'utf8'));
  for (const { id, file } of catalog) {
    if (!existsSync(path.join(root, 'domains', file))) {
      errors.push({ code: 'METHOD_MISSING', where: file, message: id, fix: '核对专业方法清单和文件' });
    }
  }
  for (const [host, folder] of [['codex', '.agents/skills'], ['claude', '.claude/skills']]) {
    const dir = path.join(root, folder);
    if (existsSync(dir)) {
      for (const link of readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, link.name);
        if (link.name === 'project-context' || !link.isSymbolicLink() || readlinkSync(file) !== '../../skills/' + link.name) continue;
        if (check) errors.push({ code: 'SKILL_LINK', where: file, fix: '运行技能同步命令' });
        else {
          rmSync(file);
          changes.push({ action: 'unlinked', where: file });
        }
      }
    }
    const context = path.join(dir, 'project-context');
    ensureSymlink(context, '../../skills/project-context', { check, errors, changes, where: context });
    if (check) {
      for (const file of inspectSkills(root, host)) {
        if (file.status !== 'current') errors.push({ code: 'SKILL_ENTRY', where: file.path, message: file.status, fix: '核对受管入口并同步技能' });
      }
    } else {
      changes.push(...install(root, { host }).files.filter(file => file.status !== 'current'));
    }
  }
  for (const [where, target] of [...MANAGED_SYMLINKS, ...OPTIONAL_SYMLINKS]) {
    const file = path.join(root, where);
    if (MANAGED_SYMLINKS.some(([name]) => name === where) || lstatSync(file, { throwIfNoEntry: false })) {
      ensureSymlink(file, target, { check: true, errors, changes, where });
    }
  }
  return { ok: !errors.length, step: 'sync-skills', mode: check ? 'check' : 'sync', environment: 'framework-repo',
    skillsCount: catalog.length + 1, changes, errors, warnings: [] };
}

export function syncSkills(opts = {}) {
  const { repo, skillsDir, check = false, strict = false } = opts;
  const ctx = resolveContext({ repo, skillsDir });
  if (ctx.isFrameworkRepo && existsSync(path.join(ctx.repoRoot, 'domains/catalog.json'))) return syncCatalog(ctx.repoRoot, check);
  const skills = listSkills(ctx.skillsDir);
  const skillSet = new Set(skills);
  const errors = [];
  const warnings = [];
  const changes = [];

  if (ctx.isFrameworkRepo) {
    for (const relDir of SKILL_LINK_DIRS) {
      const dir = path.join(ctx.repoRoot, relDir);
      if (!check) mkdirSync(dir, { recursive: true });
      if (existsSync(dir)) {
        for (const entry of readdirSync(dir)) {
          if (entry.startsWith('.')) continue;
          if (!skillSet.has(entry)) {
            const full = path.join(dir, entry);
            const where = `${relDir}/${entry}`;
            if (check) {
              errors.push({ code: 'SYMLINK_EXTRA', where, message: `存在本仓 skills/ 之外的注册项：${entry}`, fix: '运行 node skills/pmcoder/scripts/sync-skills.mjs 清理多余软链' });
            } else {
              rmSync(full, { recursive: true, force: true });
              changes.push({ action: 'removed', where });
            }
          }
        }
      }
      for (const name of skills) {
        ensureSymlink(path.join(dir, name), `../../skills/${name}`, { check, errors, changes, where: `${relDir}/${name}` });
      }
    }

    for (const [relLink, expectedTarget] of MANAGED_SYMLINKS) {
      const targetFile = path.resolve(path.dirname(path.join(ctx.repoRoot, relLink)), expectedTarget);
      if (existsSync(targetFile)) {
        ensureSymlink(path.join(ctx.repoRoot, relLink), expectedTarget, { check, errors, changes, where: relLink });
      }
    }

    if (check) {
      for (const [relLink, expectedTarget] of OPTIONAL_SYMLINKS) {
        const full = path.join(ctx.repoRoot, relLink);
        if (lstatSync(full, { throwIfNoEntry: false })) {
          ensureSymlink(full, expectedTarget, { check: true, errors, changes, where: relLink });
        }
      }
      const readmePath = path.join(ctx.repoRoot, 'README.md');
      if (existsSync(readmePath)) {
        const readme = readFileSync(readmePath, 'utf8');
        const mentioned = new Set([...readme.matchAll(/skills\/([a-z0-9-]+)\//g)].map((m) => m[1]));
        for (const name of skills) {
          if (!mentioned.has(name)) {
            errors.push({ code: 'README_SKILL_MISSING', where: 'README.md', message: `README.md 未登记本仓技能：${name}`, fix: `在 README.md 的能力入口补充 ${name}` });
          }
        }
        for (const name of mentioned) {
          if (!skillSet.has(name)) {
            errors.push({ code: 'README_SKILL_UNKNOWN', where: 'README.md', message: `README.md 引用了不存在的技能：${name}`, fix: `从 README.md 移除 ${name}` });
          }
        }
      }
      const rootLock = path.join(ctx.repoRoot, 'package-lock.json');
      if (existsSync(rootLock)) {
        errors.push({ code: 'LOCKFILE_FORBIDDEN', where: 'package-lock.json', message: '仓库根目录不允许保留 package-lock.json', fix: '删除 package-lock.json' });
      }
      for (const name of skills) {
        const skillLock = path.join(ctx.skillsDir, name, 'scripts/package-lock.json');
        if (existsSync(skillLock)) {
          errors.push({ code: 'LOCKFILE_FORBIDDEN', where: `skills/${name}/scripts/package-lock.json`, message: `技能目录不允许保留 package-lock.json：${name}`, fix: `删除 skills/${name}/scripts/package-lock.json` });
        }
      }
    }
  }

  const workflowsCount = check
    ? validateWorkflows({ skillsDir: ctx.skillsDir, skillSet, isFrameworkRepo: ctx.isFrameworkRepo, strict, errors, warnings })
    : 0;
  const patternsCount = check
    ? validatePatterns({ skillsDir: ctx.skillsDir, errors })
    : 0;

  return {
    ok: errors.length === 0,
    step: 'sync-skills',
    mode: check ? 'check' : 'sync',
    environment: ctx.isFrameworkRepo ? 'framework-repo' : 'skill-pool',
    skillsDir: ctx.skillsDir,
    skillsCount: skills.length,
    ...(check ? { workflowsCount, patternsCount } : { changes }),
    warnings,
    errors,
  };
}

export function installSkills({ repo, skillsDir, force = false } = {}) {
  const ctx = resolveContext({ repo, skillsDir });
  const skills = listSkills(ctx.skillsDir);
  const installed = [];
  const skipped = [];
  const errors = [];

  for (const name of skills) {
    const scriptsDir = path.join(ctx.skillsDir, name, 'scripts');
    if (!existsSync(path.join(scriptsDir, 'package.json'))) continue;
    if (existsSync(path.join(scriptsDir, 'node_modules')) && !force) {
      skipped.push(name);
      continue;
    }
    const res = spawnSync('npm', ['install', '--no-package-lock', '--no-audit', '--no-fund'], { cwd: scriptsDir, encoding: 'utf8' });
    if (res.status !== 0) {
      errors.push({
        code: 'INSTALL_FAILED',
        where: `${name}/scripts`,
        message: (res.stderr || res.stdout || 'npm install 失败').trim(),
        fix: `在 ${scriptsDir} 手动运行 npm install --no-package-lock`,
      });
      continue;
    }
    const accidentalLock = path.join(scriptsDir, 'package-lock.json');
    if (existsSync(accidentalLock)) rmSync(accidentalLock, { force: true });
    installed.push(name);
  }

  return {
    ok: errors.length === 0,
    step: 'install-skills',
    skillsDir: ctx.skillsDir,
    installed,
    skipped,
    errors,
  };
}

export function deploySkills(targetDir, { repo, skillsDir, mode = 'copy', skills } = {}) {
  const ctx = resolveContext({ repo, skillsDir });
  const allSkills = listSkills(ctx.skillsDir);
  const skillSet = new Set(allSkills);
  const errors = [];

  if (mode !== 'copy' && mode !== 'symlink') {
    return {
      ok: false,
      step: 'deploy-skills',
      errors: [{ code: 'DEPLOY_MODE_INVALID', where: 'mode', message: `不支持的部署模式：${mode}`, fix: '使用 --mode copy 或 --mode symlink' }],
    };
  }

  const selected = skills?.length ? skills : allSkills;
  for (const name of selected) {
    if (!skillSet.has(name)) {
      errors.push({ code: 'DEPLOY_SKILL_UNKNOWN', where: 'skills', message: `技能池中不存在技能：${name}`, fix: `核对可用技能：${allSkills.join(', ')}` });
    }
  }
  if (errors.length) {
    return { ok: false, step: 'deploy-skills', source: ctx.skillsDir, target: targetDir, mode, deployed: [], errors };
  }

  const absTarget = path.resolve(targetDir);
  const destDir = path.basename(absTarget) === 'skills' ? absTarget : path.join(absTarget, '.agents/skills');
  mkdirSync(destDir, { recursive: true });

  const deployed = [];
  for (const name of selected) {
    const src = path.join(ctx.skillsDir, name);
    const dst = path.join(destDir, name);
    if (lstatSync(dst, { throwIfNoEntry: false })) rmSync(dst, { recursive: true, force: true });
    if (mode === 'symlink') {
      symlinkSync(src, dst);
    } else {
      cpSync(src, dst, {
        recursive: true,
        filter: (entryPath) => {
          const base = path.basename(entryPath);
          return base !== 'node_modules' && base !== 'package-lock.json';
        },
      });
    }
    deployed.push(name);
  }

  return {
    ok: true,
    step: 'deploy-skills',
    source: ctx.skillsDir,
    target: destDir,
    mode,
    deployed,
    errors: [],
  };
}

export function runFrameworkTests({ repo } = {}) {
  const ctx = resolveContext({ repo });
  if (!ctx.isFrameworkRepo) {
    return {
      ok: false,
      step: 'test-framework',
      suites: [],
      errors: [{ code: 'NOT_FRAMEWORK_REPO', where: ctx.skillsDir, message: '--test 仅支持在框架源码仓库根目录运行', fix: '使用 --repo 指定框架仓库目录' }],
    };
  }

  const installRes = installSkills({ repo: ctx.repoRoot });
  if (!installRes.ok) {
    return { ok: false, step: 'test-framework', suites: [], errors: installRes.errors };
  }

  const commands = [
    ['pmcoder-scripts', process.execPath, ['--test', 'skills/pmcoder/scripts/doctor.test.mjs', 'skills/pmcoder/scripts/sync-skills.test.mjs']],
    ['pmcoder-write-prd', 'npm', ['test', '--prefix', 'skills/pmcoder-write-prd/scripts']],
    ['pmcoder-write-plans', 'npm', ['test', '--prefix', 'skills/pmcoder-write-plans/scripts']],
    ['pmcoder-todo', 'npm', ['test', '--prefix', 'skills/pmcoder-todo/scripts']],
    ['pmcoder-write-implspec', 'npm', ['test', '--prefix', 'skills/pmcoder-write-implspec/scripts']],
    ['pmcoder-workflow-integration', 'npm', ['run', 'test:workflow', '--prefix', 'skills/pmcoder-write-implspec/scripts']],
    ['pmcoder-archive-change', 'npm', ['test', '--prefix', 'skills/pmcoder-archive-change/scripts']],
    ['project-context-config', 'bun', ['test', 'skills/project-context/scripts/lib/skill-config.test.ts']],
    ['pmcoder-poc', 'uv', ['run', '--with', 'pyyaml', '--with', 'python-dotenv', '--with', 'python-frontmatter', '--with', 'markdown-it-py', 'python', '-m', 'unittest', 'discover', '-s', 'skills/pmcoder-poc/tests']],
    ['check-specs', process.execPath, ['skills/pmcoder-archive-change/scripts/check-specs.mjs']],
  ];

  const suites = [];
  const errors = [];
  for (const [name, cmd, args] of commands) {
    const started = Date.now();
    const res = spawnSync(cmd, args, { cwd: ctx.repoRoot, encoding: 'utf8' });
    const durationMs = Date.now() - started;
    const ok = res.status === 0;
    suites.push({ name, ok, durationMs });
    if (!ok) {
      errors.push({
        code: 'TEST_SUITE_FAILED',
        where: name,
        message: `${cmd} ${args.join(' ')} 退出码 ${res.status}`,
        output: (res.stderr || res.stdout || '').trim().slice(-1500),
      });
    }
  }

  const checkStarted = Date.now();
  const checkRes = syncSkills({ repo: ctx.repoRoot, check: true });
  suites.push({ name: 'sync-skills-check', ok: checkRes.ok, durationMs: Date.now() - checkStarted });
  if (!checkRes.ok) errors.push(...checkRes.errors);

  return {
    ok: errors.length === 0,
    step: 'test-framework',
    suites,
    errors,
  };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      check: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
      install: { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      test: { type: 'boolean', default: false },
      deploy: { type: 'string' },
      mode: { type: 'string', default: 'copy' },
      skills: { type: 'string' },
      repo: { type: 'string' },
      'skills-dir': { type: 'string' },
    },
  });

  let result;
  if (values.test) {
    result = runFrameworkTests({ repo: values.repo });
  } else if (values.install) {
    result = installSkills({ repo: values.repo, skillsDir: values['skills-dir'], force: values.force });
  } else if (values.deploy) {
    const list = values.skills ? values.skills.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : undefined;
    result = deploySkills(values.deploy, { repo: values.repo, skillsDir: values['skills-dir'], mode: values.mode, skills: list });
  } else {
    result = syncSkills({ repo: values.repo, skillsDir: values['skills-dir'], check: values.check, strict: values.strict });
  }
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
