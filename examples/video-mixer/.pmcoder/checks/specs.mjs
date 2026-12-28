import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const workspace = '.pmcoder';

function markdownFiles(dir) {
  const base = path.join(workspace, dir);
  if (!existsSync(base)) return [];
  return readdirSync(base, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.md'))
    .map(entry => path.join(entry.parentPath ?? entry.path, entry.name));
}

const files = [...markdownFiles('specs'), ...markdownFiles('knowledge')];
const errors = [];
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const end = text.startsWith('---') ? text.indexOf('\n---', 3) : -1;
  const body = end >= 0 ? text.slice(text.indexOf('\n', end + 1) + 1) : text;
  if (!body.trim()) errors.push({ file, message: '正文为空' });
  else if (!/^# \S/m.test(body)) errors.push({ file, message: '缺少一级标题' });
}

console.log(JSON.stringify({ ok: !errors.length, step: 'specs', files: files.length, errors }, null, 2));
if (errors.length) process.exit(1);
