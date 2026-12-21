// 检查本地脚本运行环境、工作区路径和可选工具。零第三方依赖，Node.js 24 直接运行。
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

function findPlaywrightChromium(home) {
  const cacheRoots = process.platform === 'darwin'
    ? [path.join(home, 'Library/Caches/ms-playwright')]
    : process.platform === 'win32'
      ? [path.join(process.env.LOCALAPPDATA ?? path.join(home, 'AppData/Local'), 'ms-playwright')]
      : [path.join(home, '.cache/ms-playwright')];
  for (const cache of cacheRoots) {
    if (!existsSync(cache)) continue;
    const dirs = readdirSync(cache, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name.startsWith('chromium'))
      .map((e) => e.name)
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidates = [
        path.join(cache, dir, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
        path.join(cache, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(cache, dir, 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(cache, dir, 'chrome-linux/chrome'),
        path.join(cache, dir, 'chrome-win/chrome.exe'),
      ];
      const hit = candidates.find((exe) => existsSync(exe));
      if (hit) return hit;
    }
  }
  return false;
}

function defaultHasBrowser(runCmd, home) {
  const systemPaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  for (const exe of systemPaths) {
    if (existsSync(exe)) return exe;
  }
  const pw = findPlaywrightChromium(home);
  if (pw) return pw;
  const locator = process.platform === 'win32' ? 'where' : 'which';
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const found = runCmd(locator, [bin]);
    if (found.ok && found.stdout) return found.stdout.split(/\r?\n/)[0];
  }
  return false;
}

function checkWorkspace(project, workspaceSetting) {
  const workspace = path.resolve(project, workspaceSetting);
  const relative = path.relative(project, workspace);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    return { workspace, required: true, ok: false, detail: workspace, fix: '将 PMCODER_ROOT 设为当前项目内的工作区子目录' };
  }
  let current = project;
  for (const segment of relative.split(path.sep)) {
    current = path.join(current, segment);
    const stat = lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) {
      return { workspace, required: true, ok: false, detail: current, fix: '工作区路径不能经过软链接' };
    }
    if (stat && !stat.isDirectory()) {
      return { workspace, required: true, ok: false, detail: current, fix: '工作区路径不能指向普通文件' };
    }
  }
  const exists = existsSync(workspace);
  return {
    workspace,
    required: false,
    ok: exists,
    detail: exists ? workspace : `${workspace}（尚未初始化，需要跟踪变更时按需创建）`,
    fix: '需要跟踪变更时运行 workspace.mjs create <变更名>',
  };
}

export function doctor(cwd = process.cwd(), opts = {}) {
  const project = path.resolve(cwd);
  const nodeVersion = opts.nodeVersion ?? process.version;
  const home = opts.homeDir ?? homedir();
  const workspaceSetting = opts.workspaceRoot ?? process.env.PMCODER_ROOT ?? 'openspec';
  const runCmd = opts.runCmd ?? ((cmd, args) => {
    const res = spawnSync(cmd, args, { encoding: 'utf8' });
    return { ok: res.status === 0, stdout: res.stdout?.trim() };
  });
  const checks = [];
  const push = (id, name, required, ok, detail, fix) => {
    checks.push({ id, name, required, ok, detail, ...(ok ? {} : { fix }) });
  };
  push('node', 'Node.js 运行时', true, Number(nodeVersion.replace(/^v/, '').split('.')[0]) >= 24,
    nodeVersion, '升级到 Node.js >= 24');
  const projectOk = existsSync(project) && statSync(project).isDirectory();
  push('project', '项目目录', true, projectOk, project, '用 --root 指定已有项目目录');
  const ws = projectOk
    ? checkWorkspace(project, workspaceSetting)
    : { workspace: path.resolve(project, workspaceSetting), required: false, ok: false, detail: '项目目录不可用', fix: '先修正 --root 指向已有项目目录' };
  push('workspace', '跟踪工作区', ws.required, ws.ok, ws.detail, ws.fix);
  const skills = [path.join(project, '.agents/skills'), path.join(project, '.claude/skills'), path.join(project, 'skills'),
    path.join(home, '.agents/skills'), path.join(home, '.claude/skills'), path.join(home, '.gemini/config/skills')];
  const installed = skills.find((dir) => existsSync(path.join(dir, 'pmcoder/SKILL.md')));
  push('skills', 'PMCoder 技能目录', false, Boolean(installed), installed ?? '未找到导航技能', '注册 pmcoder 技能');
  if (installed) {
    const missingDeps = readdirSync(installed, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.') && existsSync(path.join(installed, e.name, 'scripts/package.json')) && !existsSync(path.join(installed, e.name, 'scripts/node_modules')))
      .map((e) => e.name)
      .sort();
    push(
      'skill-deps',
      '技能脚本依赖',
      false,
      missingDeps.length === 0,
      missingDeps.length === 0 ? '全部就绪' : `待安装：${missingDeps.join('、')}`,
      `运行 node "${path.join(installed, 'pmcoder/scripts/sync-skills.mjs')}" --install`,
    );
  }
  const browser = opts.hasBrowser ? opts.hasBrowser() : defaultHasBrowser(runCmd, home);
  push('browser', 'Chrome / Chromium 浏览器', false, Boolean(browser), browser || '未检测到浏览器', '安装 Chrome 或运行 npx playwright-core install chromium');
  const uv = runCmd('uv', ['--version']);
  push('uv', 'uv', false, uv.ok, uv.stdout || '未检测到 uv', '安装 uv 后运行 POC 与项目检索');
  const required = checks.filter((c) => c.required);
  const optional = checks.filter((c) => !c.required);
  return {
    ok: required.every((c) => c.ok),
    step: 'doctor',
    project,
    workspace: ws.workspace,
    scriptsDir: import.meta.dirname,
    summary: {
      requiredPassed: required.filter((c) => c.ok).length,
      requiredTotal: required.length,
      optionalPassed: optional.filter((c) => c.ok).length,
      optionalTotal: optional.length,
    },
    checks,
  };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const result = doctor(values.root);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}
