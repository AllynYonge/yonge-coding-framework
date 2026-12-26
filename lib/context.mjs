import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import fg from 'fast-glob';
import frontMatter from 'front-matter';
import MarkdownIt from 'markdown-it';
import picomatch from 'picomatch';
import { z } from 'zod';
import { fail, git, inside } from './project.mjs';

const markdown = new MarkdownIt();
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
const list = z.array(z.string().min(1)).default([]);
const conditions = z.object({
  paths: list,
  tags: list,
  evidence: list,
  dependencies: z.record(z.string(), z.string().min(1)).default({}),
});
const sources = {
  spec: '.pmcoder/specs/**/*.md',
  knowledge: '.pmcoder/knowledge/**/*.md',
  task: '.pmcoder/tasks/*/**/*.md',
  project: ['**/README*.md', '**/{docs,handbook,adr}/**/*.md'],
};

function discover(root, source) {
  const files = fg.sync(sources[source], {
    cwd: root, followSymbolicLinks: false, ignore: ['**/node_modules/**', '**/vendor/**'],
  });
  if (source !== 'project' || !existsSync(join(root, '.git'))) return files;
  const visible = git(root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.md');
  const allowed = new Set(visible.split('\0'));
  return files.filter(file => allowed.has(file));
}

function review(root, { dependencies, evidence }) {
  const reasons = [];
  for (const file of evidence) {
    if (!lstatSync(inside(root, file), { throwIfNoEntry: false })?.isFile()) {
      reasons.push({ type: 'missing-evidence', path: file });
    }
  }
  if (!Object.keys(dependencies).length) return reasons;
  const manifest = inside(root, 'package.json');
  const pkg = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : {};
  const declared = { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies, ...pkg.optionalDependencies };
  for (const [name, expected] of Object.entries(dependencies)) {
    const actual = Object.hasOwn(declared, name) ? declared[name] : null;
    if (expected !== actual) {
      reasons.push({ type: 'dependency', name, expected, actual });
    }
  }
  return reasons;
}

function describe(body, path) {
  const tokens = markdown.parse(body, {});
  const headings = new Map();
  const references = new Map();
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'heading_open') headings.set(token.map[0], tokens[index + 1].content);
    if (token.type !== 'inline') continue;
    for (const link of token.children.filter(child => child.type === 'link_open')) {
      const target = link.attrGet('href').split(/[?#]/)[0];
      if (!target || target.startsWith('/') || /^[a-z]+:/i.test(target)) continue;
      const file = posix.join(posix.dirname(path), markdown.normalizeLinkText(target));
      if (file !== '..' && !file.startsWith('../')) references.set(file, token.map?.[0]);
    }
  }
  return { headings, references };
}

export function activeSpec(text) {
  const { attributes, body } = frontMatter(text);
  return Boolean(body.trim()) && [undefined, 'active', 'effective'].includes(attributes.status) && conditions.safeParse(attributes).success;
}

function match(root, source, path, target, terms) {
  const file = inside(root, path);
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  const text = readFileSync(file, 'utf8');
  if (source === 'spec' && !activeSpec(text)) return;
  const { body, bodyBegin, attributes } = frontMatter(text);
  if (source === 'knowledge' && ![undefined, 'active', 'effective'].includes(attributes.status)) return;
  const managed = source === 'spec' || source === 'knowledge';
  const parsed = conditions.safeParse(managed ? attributes : {});
  if (!parsed.success) fail('CONTEXT', path, parsed.error.message);
  const scope = parsed.data;
  const { headings, references } = describe(body, path);
  const title = typeof attributes.title === 'string' ? attributes.title : headings.values().next().value ?? posix.basename(path);
  const lines = body.split(/\r?\n/);
  const index = target ? lines.findIndex(line => line.includes(target)) : -1;
  if (target && path !== target) {
    if (scope.paths.length) {
      if (!picomatch(scope.paths, { dot: true, nonegate: true })(target)) return;
    } else if (!references.has(target) && index === -1) return;
  }
  let best = index >= 0 ? index : references.get(target) ?? lines.findIndex(line => line.trim());
  if (best < 0) return;
  const fields = [title, path, ...scope.tags, ...scope.paths, ...scope.evidence, ...references.keys(), ...Object.keys(scope.dependencies)];
  const metadata = fields.join(' ').toLowerCase();
  const found = new Set(terms.filter(term => metadata.includes(term)));
  let score = 0;
  for (const [i, line] of lines.entries()) {
    const text = line.toLowerCase();
    const hits = terms.filter(term => text.includes(term));
    if (!hits.length) continue;
    for (const term of hits) found.add(term);
    const rank = hits.length * (headings.has(i) ? 2 : 1);
    if (rank > score) {
      best = i;
      score = rank;
    }
  }
  if (terms.length && !found.size) return;
  const reviewReasons = review(root, scope);
  return {
    source, path, title, line: bodyBegin + best, snippet: lines[best].trim().slice(0, 400),
    ...scope, references: [...references.keys()], needsReview: reviewReasons.length > 0, reviewReasons,
    score: found.size * (terms.length * 2 + 1) + score,
  };
}

export function context(root, { source, task, query = '', path, limit = '10' } = {}) {
  if (source !== undefined && source !== 'all' && !Object.hasOwn(sources, source)) {
    fail('SOURCE', source, '选择 spec、knowledge、project、task 或 all');
  }
  if (!/^\d+$/.test(limit) || Number(limit) < 1 || !Number.isSafeInteger(Number(limit))) {
    fail('LIMIT', limit, '指定正整数');
  }
  if (task !== undefined) {
    if (!task || /^[.]/.test(task) || /[\\/]/.test(task) || (source && !['task', 'all'].includes(source))) {
      fail('TASK', task, '指定单个任务名称和 task 来源');
    }
    source ??= 'task';
  }
  if (path !== undefined) inside(root, path);
  const words = [...segmenter.segment(query.toLowerCase())].filter(word => word.isWordLike).map(word => word.segment);
  const terms = [...new Set(words)];
  const matches = [];
  for (const kind of Object.keys(sources)) {
    if (source === undefined ? kind === 'task' : source !== 'all' && source !== kind) continue;
    for (const file of discover(root, kind)) {
      if (kind === 'task' && task && !file.startsWith('.pmcoder/tasks/' + task + '/')) continue;
      if (/(^|[/.\-_])(private|secrets?|credentials?|node_modules|vendor)([/.\-_]|$)/i.test(file)) continue;
      const result = match(root, kind, file, path, terms);
      if (result) matches.push(result);
    }
  }
  matches.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return { results: matches.slice(0, Number(limit)), total: matches.length };
}
