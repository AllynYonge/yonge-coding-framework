// 提供文件读写、路径检查、摘要计算、Markdown 局部替换与命令行 JSON 输入输出。

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const read = (file) => readFileSync(file, 'utf8');
export const json = (file) => JSON.parse(read(file === '-' ? 0 : file));
export const digest = (data) => createHash('sha256').update(data).digest('hex');
export const hashFile = (file) => digest(readFileSync(file));

export async function run(step, action) {
  try {
    const result = await action();
    console.log(JSON.stringify({ written: false, ...result, step }));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.log(JSON.stringify({ ok: false, step, message: error.message, completed: error.completed, fix: error.fix ?? '核对参数、来源文件与模板字段' }));
    process.exitCode = 1;
  }
}

export function within(root, file) {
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

export function save(file, content, prior) {
  const present = existsSync(file);
  if (present && lstatSync(file).isSymbolicLink()) throw new Error('不能覆盖链接 ' + file);
  const current = present ? read(file) : null;
  if (prior !== undefined && current !== prior) throw new Error('来源已修改，请重新计算 ' + file);
  if (current === content) return false;
  const tmp = file + '.' + randomUUID();
  writeFileSync(tmp, content, { flag: 'wx', mode: present ? lstatSync(file).mode : 0o600 });
  renameSync(tmp, file);
  return true;
}

export const saveJson = (file, data) => save(file, JSON.stringify(data, null, 2) + '\n');

export const stateFile = (dir) => within(dir, '.pmcoder/state.json');

export function readState(dir) {
  const file = stateFile(dir);
  const raw = existsSync(file) ? json(file) : {};
  return { nodes: {}, groupReviews: {}, archive: {}, ...raw };
}

export function writeState(dir, update) {
  const file = stateFile(dir);
  const current = readState(dir);
  const next = typeof update === 'function' ? update(current) : { ...current, ...update };
  mkdirSync(path.dirname(file), { recursive: true });
  return saveJson(file, next);
}

export function replaceNodes(source, edits) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  let boundary = source.length;
  for (const [node, replacement] of edits.sort(([a], [b]) => b.position.start.offset - a.position.start.offset)) {
    const { start, end } = node.position;
    if (end.offset > boundary) throw new Error('目标区域重复 ' + start.line);
    source = source.slice(0, start.offset) + replacement.replace(/\r?\n/g, newline) + source.slice(end.offset);
    boundary = start.offset;
  }
  return source;
}
