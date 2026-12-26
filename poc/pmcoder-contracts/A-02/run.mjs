import { globSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const require = createRequire(path.join(root, 'skills/pmcoder-write-plans/scripts/package.json'));
const { unified } = require('unified');
const { default: remarkParse } = require('remark-parse');
const { toString: title } = require('mdast-util-to-string');
const parser = unified().use(remarkParse);
const { corpus, subject, query } = JSON.parse(readFileSync(process.env.POC_PARAMS, 'utf8'));
const cwd = path.resolve(root, corpus);

function discover() {
  const files = globSync('**/spec.md', { cwd });
  return files.filter(file => path.basename(path.dirname(file)) === subject).sort();
}

function search(files) {
  const hits = { active: [], tasks: [] };
  for (const file of files) {
    const tree = parser.parse(readFileSync(path.join(cwd, file), 'utf8'));
    const source = file.split(path.sep)[0];
    const group = { specs: 'active', changes: 'tasks' }[source];
    if (!group) throw new Error(file);
    for (const node of tree.children) {
      if (node.type !== 'heading' || !title(node).includes(query)) continue;
      hits[group].push({ file, heading: title(node), line: node.position.start.line });
    }
  }
  return hits;
}

const files = discover();
const first = search(files);
const removed = search(files.filter(file => !first.active.some(hit => hit.file === file)));
const rebuilt = search(discover());
console.log(JSON.stringify({ node: process.version, files, first, removed, rebuilt }, null, 2));
if (files.length < 2 || !first.tasks.length || first.active.length !== 1 ||
    removed.active.length || !removed.tasks.length || JSON.stringify(first) !== JSON.stringify(rebuilt)) {
  process.exitCode = 1;
}
