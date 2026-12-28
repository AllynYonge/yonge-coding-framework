// 调用项目的静态渲染命令，记录组件源码和 HTML 摘要，供原型构建时核对。

import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const read = (file) => readFileSync(file, 'utf8');
const hashFile = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

function within(root, file) {
  const target = path.resolve(root, file);
  let parent = target;
  while (!existsSync(parent)) parent = path.dirname(parent);
  const base = realpathSync(root);
  if (!target.startsWith(path.resolve(root) + path.sep) ||
      (realpathSync(parent) !== base && !realpathSync(parent).startsWith(base + path.sep))) {
    throw new Error('路径超出范围 ' + file);
  }
  return target;
}

function saveJson(file, data) {
  const present = existsSync(file);
  if (present && lstatSync(file).isSymbolicLink()) throw new Error('不能覆盖链接 ' + file);
  const content = JSON.stringify(data, null, 2) + '\n';
  if (present && read(file) === content) return false;
  const tmp = file + '.' + randomUUID();
  writeFileSync(tmp, content, { flag: 'wx', mode: present ? lstatSync(file).mode : 0o600 });
  renameSync(tmp, file);
  return true;
}

async function run(step, action) {
  try {
    const result = await action();
    console.log(JSON.stringify({ written: false, ...result, step }));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, step, message: error.message, fix: error.fix ?? '核对参数与来源文件' }));
    process.exitCode = 1;
  }
}

export async function render(project, config, command) {
  if (!command.length) throw new Error('提供项目已有的静态渲染命令');
  const sources = JSON.parse(read(config));
  const hashes = Object.values(sources).map((item) => Object.fromEntries(item.files.map((f) => [f, hashFile(within(project, f))])));
  const result = spawnSync(command[0], command.slice(1), { cwd: project, stdio: ['ignore', 2, 2] });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('渲染命令未通过');
  for (const [i, item] of Object.values(sources).entries()) {
    if (item.files.some((f) => hashes[i][f] !== hashFile(within(project, f)))) throw new Error('渲染期间来源变化');
    item.hashes = hashes[i];
    item.output = hashFile(within(project, item.html));
  }
  return { ok: true, written: saveJson(config, sources) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , config, ...command] = process.argv;
  await run('render', () => render(process.cwd(), config, command));
}
