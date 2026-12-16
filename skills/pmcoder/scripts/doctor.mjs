// 检查本地脚本运行环境和可选工具。
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

function defaultHasBrowser(runCmd) {
  for (const exe of [chromium.executablePath(), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']) {
    if (existsSync(exe)) return exe;
  }
  const locator = process.platform === 'win32' ? 'where' : 'which';
  for (const bin of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const found = runCmd(locator, [bin]);
    if (found.ok && found.stdout) return found.stdout.split(/\r?\n/)[0];
  }
  return false;
}

export function doctor(cwd = process.cwd(), opts = {}) {
  const project = path.resolve(cwd);
  const nodeVersion = opts.nodeVersion ?? process.version;
  const home = opts.homeDir ?? homedir();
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
  push('project', '项目目录', true, existsSync(project) && statSync(project).isDirectory(), project, '用 --root 指定已有项目目录');
  const skills = [path.join(project, '.agents/skills'), path.join(project, '.claude/skills'), path.join(project, 'skills'),
    path.join(home, '.agents/skills'), path.join(home, '.claude/skills'), path.join(home, '.gemini/config/skills')];
  const installed = skills.find((dir) => existsSync(path.join(dir, 'pmcoder/SKILL.md')));
  push('skills', 'PMCoder 技能目录', false, Boolean(installed), installed ?? '未找到导航技能', '注册 pmcoder 技能');
  const browser = opts.hasBrowser ? opts.hasBrowser() : defaultHasBrowser(runCmd);
  push('browser', 'Chrome / Chromium 浏览器', false, Boolean(browser), browser || '未检测到浏览器', '安装 Chrome 或运行 npx playwright-core install chromium');
  const uv = runCmd('uv', ['--version']);
  push('uv', 'uv', false, uv.ok, uv.stdout || '未检测到 uv', '安装 uv 后运行 POC 与项目检索');
  const required = checks.filter((c) => c.required);
  const optional = checks.filter((c) => !c.required);
  return {
    ok: required.every((c) => c.ok), step: 'doctor', project, scriptsDir: import.meta.dirname,
    summary: {
      requiredPassed: required.filter((c) => c.ok).length, requiredTotal: required.length,
      optionalPassed: optional.filter((c) => c.ok).length, optionalTotal: optional.length,
    },
    checks,
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const result = doctor(values.root);
  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}
