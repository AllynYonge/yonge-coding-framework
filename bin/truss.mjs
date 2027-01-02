#!/usr/bin/env node
import { realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { runTool } from '../lib/skills.mjs';
import { init, doctor, shouldPromptSkills, promptSkills, skillLocations } from '../lib/hosts.mjs';
import { context } from '../lib/context.mjs';
import { bindChange, changes, checkChange } from '../lib/changes.mjs';
import { impact } from '../lib/gate.mjs';
import { project, fail, locked, comparison } from '../lib/project.mjs';

const string = { type: 'string' };
const flag = { type: 'boolean' };
const dependencies = { type: 'string', multiple: true };
const commands = ['init', 'doctor', 'tool <id> <name> [args...]', 'context [query]', 'change list|create|schema|show|scope|stage|publish [name]', 'impact', 'check'];
async function main() {
  if (process.argv[2] === 'tool') {
    if (process.argv.slice(3, 5).includes('--link')) fail('ARGUMENT', '--link', '仅 truss init 支持 --link');
    return runTool(process.argv[3], process.argv[4], process.argv.slice(5));
  }
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    root: string, host: string, skills: string, global: flag, path: string, source: string, change: string, limit: string,
    include: string, exclude: string, 'add-dep': dependencies, 'remove-dep': dependencies, file: string, revision: string, link: flag,
    rule: string, unit: string, to: string, refresh: string, goal: string, schema: string, base: string, run: flag, force: flag, review: flag, receipt: string, help: flag,
  } });
  const [command, action, name] = positionals;
  if (values.link && command !== 'init') fail('ARGUMENT', '--link', '仅 truss init 支持 --link');
  if (!command || values.help) return { commands, create: 'change create <name> --goal <目标> [--schema <名称>] [--include <产物ID列表>] [--base <Git引用>] [--review]',
    init: 'init [--host <宿主>] [--skills <动作列表|all|none>] [--global] [--link]（用目录软链安装技能）',
    check: 'check [--change <name>] [--base <ref>] [--review] [--run [--force] | --receipt <file>]',
    suggestions: 'change show、check --change、change publish 传 --host <宿主> 按当前宿主筛选技能',
    schema: 'change schema [name --file <yaml> [--revision <schemaRevision>]]',
    scope: 'change scope <name> [--include <产物ID列表>] [--exclude <产物ID列表>] [--add-dep 文件:前置文件] [--remove-dep 文件:前置文件]（依赖参数可重复）' };
  if (values.force && (command !== 'check' || !values.run)) {
    fail('ARGUMENT', '--force', '完整重跑用 check --run --force');
  }
  if ((values.file !== undefined || values.revision !== undefined) &&
      (command !== 'change' || action !== 'schema' || !name || !values.file)) {
    fail('ARGUMENT', '--file', '使用 change schema <name> --file <yaml> [--revision <schemaRevision>]');
  }
  if (values.include !== undefined && (command !== 'change' || !['create', 'scope'].includes(action))) {
    fail('ARGUMENT', '--include', '在 change create 或 change scope 时选择产物');
  }
  for (const key of ['exclude', 'add-dep', 'remove-dep']) {
    if (values[key] !== undefined && (command !== 'change' || action !== 'scope')) {
      fail('ARGUMENT', '--' + key, '使用 change scope 调整产物及依赖');
    }
  }
  if (values.schema !== undefined && (command !== 'change' || action !== 'create')) {
    fail('ARGUMENT', '--schema', '在 change create 时选择 Schema');
  }
  const root = realpathSync(values.root || process.cwd());
  if ((command === 'change' && ['show', 'publish'].includes(action)) || (command === 'check' && values.change)) {
    values.skillLocations = skillLocations(values.host);
  }
  switch (command) {
    case 'init': {
      const options = { ...values };
      if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY || !shouldPromptSkills(root, options)) {
        return init(root, options);
      }
      options.skills = await promptSkills({ root, host: options.host, global: options.global });
      const result = init(root, options);
      const scope = options.global ? '全局技能安装完成' : '项目初始化完成';
      console.log(result.skills.length ? `${scope}，已安装或更新 ${result.skills.length} 个技能。` : `${scope}。`);
      return;
    }
    case 'doctor': return doctor(root, values);
    case 'context': return context(root, { ...values, query: positionals.slice(1).join(' ') });
    case 'change': {
      const workspace = project(root);
      const execute = () => changes(workspace, action, name, values);
      return action === 'publish' ? locked({ common: workspace.cache }, execute) : execute();
    }
    case 'impact': {
      const workspace = project(root);
      return impact(workspace, comparison(workspace, await bindChange(workspace, { ...values, run: false }))).report;
    }
    case 'check': {
      const workspace = project(root);
      const bind = () => bindChange(workspace, values);
      if (!values.run && !values.receipt) return checkChange(workspace, comparison(workspace, await bind()));
      if (!values.change) return locked(workspace, () => checkChange(workspace, comparison(workspace, values)));
      // 验收和发布串行，运行检查命令期间允许其他命令独立更新变更字段。
      return locked({ common: workspace.cache }, async () => checkChange(workspace, await locked(workspace, bind)));
    }
    default: fail('COMMAND', command, '使用 truss --help');
  }
}

try {
  const output = await main();
  if (output) console.log(JSON.stringify({ ok: true, ...output }));
  if (output?.ok === false) process.exitCode = 1;
} catch (error) {
  const { code = 'INVALID', message } = error;
  const fix = code === 'ELOCKED' ? '等待当前写入结束，再重试同一命令' : error.fix ?? '核对命令、配置、路径与运行环境后重试';
  console.log(JSON.stringify({ ok: false, completed: [], errors: [{ code, message, fix }] }));
  process.exitCode = 1;
}
