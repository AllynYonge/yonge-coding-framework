// 调用项目的静态渲染命令，记录组件源码和 HTML 摘要，供原型构建时核对。

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function render(schemaDir, project, config, command) {
  if (!command.length) throw new Error('提供项目已有的静态渲染命令');
  const { hashFile, read, saveJson, within } = await import(pathToFileURL(path.resolve(schemaDir, 'scripts/files.mjs')));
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
  const [, , schemaDir, config, ...command] = process.argv;
  const { run } = await import(pathToFileURL(path.resolve(schemaDir, 'scripts/files.mjs')));
  await run('render', () => render(schemaDir, process.cwd(), config, command));
}
