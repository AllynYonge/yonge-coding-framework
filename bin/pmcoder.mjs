#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import catalog from '../domains/catalog.json' with { type: 'json' };
import { init, install, update, doctor } from '../lib/hosts.mjs';
import { context } from '../lib/context.mjs';
import { bindTask, tasks } from '../lib/tasks.mjs';
import { impact, check } from '../lib/gate.mjs';
import { project, fail, locked, comparison } from '../lib/project.mjs';

const string = { type: 'string' };
const flag = { type: 'boolean' };
const commands = ['init', 'install', 'update', 'doctor', 'skill [id]', 'context [query]', 'task list|create|stage|show|finish [name]', 'status [name]', 'impact', 'check'];
let step = 'pmcoder';
async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    root: string, host: string, skills: string, global: flag, path: string, source: string, task: string, limit: string,
    spec: string, refresh: string, goal: string, base: string, run: flag, review: flag, receipt: string, help: flag,
  } });
  const [command, action, name] = positionals;
  if (!command || values.help) return { commands };
  step = command;
  const root = realpathSync(values.root || process.cwd());
  switch (command) {
    case 'init': return init(root, values);
    case 'update': return update(root, values);
    case 'install': return install(root, values);
    case 'doctor': return doctor(root, values);
    case 'skill': {
      if (!action) return { skills: catalog };
      const skill = catalog.find(item => item.id === action);
      if (!skill) fail('SKILL', action, '用 pmcoder skill 查看动作');
      return { ...skill, method: readFileSync(new URL('../domains/' + skill.file, import.meta.url), 'utf8') };
    }
    case 'context': return context(root, { ...values, query: positionals.slice(1).join(' ') });
    case 'task': return tasks(project(root), action, name, values);
    case 'status': return tasks(project(root), action ? 'show' : 'list', action, values);
    case 'impact': {
      const workspace = project(root);
      return impact(workspace, comparison(workspace, bindTask(workspace, { ...values, run: false }))).report;
    }
    case 'check': {
      const workspace = project(root);
      const verify = () => check(workspace, comparison(workspace, bindTask(workspace, values)));
      return values.run || values.receipt ? locked(workspace, verify) : verify();
    }
    default: fail('COMMAND', command, '使用 pmcoder --help');
  }
}

try {
  const output = await main();
  console.log(JSON.stringify({ ok: true, ...output, step }));
  if (output.ok === false) process.exitCode = 1;
} catch (error) {
  const { code = 'INVALID', message } = error;
  const fix = code === 'ELOCKED' ? '等待当前写入结束，再重试同一命令' : error.fix ?? '核对命令、配置、路径与运行环境后重试';
  console.log(JSON.stringify({ ok: false, step, completed: [], errors: [{ code, message, fix }] }));
  process.exitCode = 1;
}
