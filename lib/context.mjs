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
  spec: 'truss/specs/**/*.md',
  knowledge: 'truss/knowledge/**/*.md',
  change: 'truss/changes/**/*.md',
  poc: 'truss/poc/*/poc-report.md',
  project: ['**/README*.md', '**/{docs,handbook,adr}/**/*.md'],
};
const datePrefix = /^\d{4}-\d{2}-\d{2}-/;
const privatePath = /(^|[/._-])(private|secrets?|credentials?|node_modules|vendor)([/._-]|$)/i;
const effective = status => status === undefined || status === 'active' || status === 'effective';

// 变更名对应进行中的目录与归档目录；归档目录名带日期前缀
function inChange(file, change) {
  const hit = file.match(/^truss\/changes\/(?:archive\/(\d{4}-\d{2}-\d{2}-))?([^/]+)\//);
  return Boolean(hit) && hit[2].replace(datePrefix, '') === change;
}

function discover(root, source) {
  const ignore = ['**/node_modules/**', '**/vendor/**'];
  if (source === 'project') ignore.push('truss/**');
  const files = fg.sync(sources[source], { cwd: root, followSymbolicLinks: false, ignore });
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
  return Boolean(body.trim()) && effective(attributes.status) && conditions.safeParse(attributes).success;
}

function match(root, source, path, target, terms) {
  const file = inside(root, path);
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  const text = readFileSync(file, 'utf8');
  if (source === 'spec' && !activeSpec(text)) return;
  const { body, bodyBegin, attributes } = frontMatter(text);
  if (source === 'knowledge' && !effective(attributes.status)) return;
  const parsed = conditions.safeParse(source === 'spec' || source === 'knowledge' ? attributes : {});
  if (!parsed.success) fail('CONTEXT', path, parsed.error.message);
  const scope = parsed.data;
  const { headings, references } = describe(body, path);
  const change = source === 'change' && posix.basename(path) === 'change.md';
  const goal = change && typeof attributes.goal === 'string' ? attributes.goal : undefined;
  const selected = [];
  if (change) {
    for (const [id, item] of Object.entries(attributes.artifacts ?? {})) {
      if (typeof item?.output !== 'string' || !Array.isArray(item.deps)) continue;
      selected.push(id, item.type, item.reason, item.consumer);
      for (const file of [item.output, ...item.deps]) {
        if (typeof file !== 'string' || posix.isAbsolute(file) || file.split('/').includes('..')) continue;
        const ref = posix.join(posix.dirname(path), file);
        if (!references.has(ref)) references.set(ref, -1);
      }
    }
  }
  const title = typeof attributes.title === 'string' ? attributes.title : headings.values().next().value ?? goal ?? posix.basename(path);
  const lines = body.split(/\r?\n/);
  const named = target ? lines.findIndex(line => line.includes(target)) : -1;
  if (target && path !== target) {
    const inScope = scope.paths.length ? picomatch(scope.paths, { dot: true, nonegate: true })(target) : references.has(target) || named >= 0;
    if (!inScope) return;
  }
  // 命中位置先取路径指定行、指向目标的引用行或首个非空行，关键词再按命中数与标题权重提升
  let best = named >= 0 ? named : references.get(target) ?? lines.findIndex(line => line.trim());
  if (best < 0 && !goal && !lines.some(line => line.trim())) return;
  const metadata = [title, path, goal, ...selected, ...scope.tags, ...scope.paths, ...scope.evidence, ...references.keys(), ...Object.keys(scope.dependencies)].join(' ').toLowerCase();
  const found = new Set(terms.filter(term => metadata.includes(term)));
  let rank = 0;
  for (const [i, line] of lines.entries()) {
    const lower = line.toLowerCase();
    const hits = terms.filter(term => lower.includes(term));
    if (!hits.length) continue;
    for (const term of hits) found.add(term);
    const weight = hits.length * (headings.has(i) ? 2 : 1);
    if (weight > rank) {
      best = i;
      rank = weight;
    }
  }
  if (terms.length && !found.size) return;
  const reviewReasons = review(root, scope);
  const snippet = best < 0 ? goal ?? title : lines[best].trim();
  const line = best < 0 ? Math.max(1, text.split(/\r?\n/).findIndex(value => value.includes(snippet)) + 1) : bodyBegin + best;
  return {
    source, path, title, line, snippet: snippet.slice(0, 400),
    ...scope, references: [...references.keys()], needsReview: reviewReasons.length > 0, reviewReasons,
    score: found.size * (terms.length * 2 + 1) + rank,
  };
}

export function context(root, { source, change, query = '', path, limit = '10' } = {}) {
  if (source !== undefined && source !== 'all' && !Object.hasOwn(sources, source)) {
    fail('SOURCE', source, '选择 ' + [...Object.keys(sources), 'all'].join('、'));
  }
  if (!/^\d+$/.test(limit) || Number(limit) < 1 || !Number.isSafeInteger(Number(limit))) {
    fail('LIMIT', limit, '指定正整数');
  }
  if (change !== undefined) {
    if (!change || /^[.]/.test(change) || /[\\/]/.test(change) || (source && !['change', 'all'].includes(source))) {
      fail('CHANGE', change, '指定单个变更名称和 change 来源');
    }
    source ??= 'change';
  }
  if (path !== undefined) inside(root, path);
  const words = [...segmenter.segment(query.toLowerCase())].filter(word => word.isWordLike).map(word => word.segment);
  const terms = [...new Set(words)];
  const matches = [];
  for (const kind of Object.keys(sources)) {
    if (source === undefined ? kind === 'change' : source !== 'all' && source !== kind) continue;
    for (const file of discover(root, kind)) {
      if (kind === 'change' && change && !inChange(file, change)) continue;
      if (/(^|[/.\-_])(private|secrets?|credentials?|node_modules|vendor)([/.\-_]|$)/i.test(file)) continue;
      const result = match(root, kind, file, path, terms);
      if (result) matches.push(result);
    }
  }
  matches.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  return { results: matches.slice(0, Number(limit)), total: matches.length };
}

// 按生效知识的 paths、evidence 与复核依据对照本次改动，仅给出非阻断提示
export function knowledgeLinkage(root, changed = []) {
  const staleKnowledge = [];
  const affectedKnowledge = [];
  for (const file of discover(root, 'knowledge')) {
    if (privatePath.test(file)) continue;
    const absolute = inside(root, file);
    if (!lstatSync(absolute, { throwIfNoEntry: false })?.isFile()) continue;
    const { body, attributes } = frontMatter(readFileSync(absolute, 'utf8'));
    if (!effective(attributes.status)) continue;
    const parsed = conditions.safeParse(attributes);
    if (!parsed.success) fail('CONTEXT', file, parsed.error.message);
    const scope = parsed.data;
    const title = typeof attributes.title === 'string' ? attributes.title : describe(body, file).headings.values().next().value ?? posix.basename(file);
    const reviewReasons = review(root, scope);
    if (reviewReasons.length) staleKnowledge.push({ path: file, title, reviewReasons });
    const inPaths = scope.paths.length ? picomatch(scope.paths, { dot: true, nonegate: true }) : null;
    const evidence = new Set(scope.evidence);
    const matchedFiles = changed.filter(item => (inPaths && inPaths(item)) || evidence.has(item));
    if (matchedFiles.length) affectedKnowledge.push({ path: file, title, matchedFiles });
  }
  staleKnowledge.sort((a, b) => a.path.localeCompare(b.path));
  affectedKnowledge.sort((a, b) => a.path.localeCompare(b.path));
  return { staleKnowledge, affectedKnowledge };
}
