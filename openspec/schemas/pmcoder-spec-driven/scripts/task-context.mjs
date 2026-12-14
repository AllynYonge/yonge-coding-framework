// 定位并提取任务引用的规范片段、原型画面和测试用例，报告失效引用。

import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import rehypeParse from 'rehype-parse';
import { selectAll } from 'hast-util-select';
import { toString as mdText } from 'mdast-util-to-string';
import { findBaseSpec, isDelta, mergeSpec } from './merge-unit-spec.mjs';
import { findOpenspecDir } from './rule-refs.mjs';

export const markdown = unified().use(remarkParse).use(remarkGfm);
const html = unified().use(rehypeParse);
const read = (file) => readFileSync(file, 'utf8');
const inside = (dir, file) => file.startsWith(dir + path.sep);

function indexMarkdown(source) {
  const nodes = markdown.parse(source).children;
  const raw = (node) => source.slice(node.position.start.offset, node.position.end.offset);
  const headings = nodes.filter((n) => n.type === 'heading');
  const cases = headings.map((n) => mdText(n).match(/^(TC-[\w.-]+)(?=[:：\s]|$)/)?.[1]).filter(Boolean);
  function lookup(anchor) {
    const matches = [];
    const boundary = new RegExp('(?<![\\w.-])' + RegExp.escape(anchor) + '(?![\\w.-])');
    const hit = (node) => boundary.test(mdText(node)) || boundary.test(raw(node));
    for (const node of nodes) {
      if (node.type === 'heading' && hit(node)) {
        const end = headings.find((h) => h.depth <= node.depth && h.position.start.offset > node.position.start.offset);
        matches.push({ line: node.position.start.line, text: source.slice(node.position.start.offset, end?.position.start.offset).trimEnd() });
      }
    }
    if (matches.length) return matches;
    for (const node of nodes) {
      if (!hit(node)) continue;
      if (node.type === 'table') {
        const [head, ...rows] = node.children;
        const selected = rows.filter(hit);
        const header = source.slice(head.position.start.offset, rows[0]?.position.start.offset ?? node.position.end.offset);
        for (const row of selected) matches.push({ line: row.position.start.line, text: header + raw(row) });
        if (selected.length) continue;
      }
      matches.push({ line: node.position.start.line, text: raw(node) });
    }
    return matches;
  }
  return { cases, lookup };
}

// 使用构建后展开的画面，避免把查看器、内嵌文档、其他画面一并派发。
function indexPrototype(source) {
  const scenes = selectAll('#scenes [data-scene]', html.parse(source));
  return {
    lookup: (id) => scenes.filter((n) => n.properties.dataScene === id).map(({ position }) => ({
      line: position.start.line, text: source.slice(position.start.offset, position.end.offset),
    })),
  };
}

async function loadDocument(file, archived) {
  const source = read(file);
  if (file.endsWith('.html')) return indexPrototype(source);
  if (path.basename(file) !== 'spec.md' || !isDelta(source)) return indexMarkdown(source);
  if (archived) return { ...indexMarkdown(source), origin: 'archived-delta' };
  const dir = path.dirname(file);
  const hits = await findBaseSpec(dir, path.basename(dir));
  if (hits.length !== 1) return { error: '增量规范需要唯一的主规范，找到 ' + hits.length + ' 份' };
  const merged = mergeSpec(read(hits[0]), source);
  if (!merged.ok) return { error: merged.errors.map((e) => e.message).join('、') };
  return { ...indexMarkdown(merged.md), origin: 'merged', base: hits[0] };
}

export async function collectReferences(dir, tasks, audit) {
  const root = findOpenspecDir(dir);
  const archived = root && inside(path.join(root, 'changes', 'archive'), dir);
  const allowed = [dir];
  if (root) allowed.push(path.join(root, 'specs'));
  const docs = new Map();
  const context = [];
  const errors = [];
  const linked = new Set();
  const testcase = path.join(dir, 'testcase.md');
  let count = 0;
  for (const task of tasks) {
    for (const { file, anchor } of task.refs) {
      count++;
      const fail = (code, message, fix) => errors.push({
        code, where: 'tasks.md:' + task.line, task: task.id, file, anchor, message, fix,
      });
      const target = path.resolve(dir, file);
      if (path.isAbsolute(file) || !allowed.some((d) => inside(d, target))) {
        fail('REF_SCOPE', '引用超出规范目录', '使用变更目录或主规范中的相对路径');
        continue;
      }
      if (!existsSync(target) || !statSync(target).isFile()) {
        fail('REF_FILE', '找不到引用文件', '核对相对于任务文件的位置');
        continue;
      }
      const real = realpathSync(target);
      if (!allowed.some((d) => inside(d, real)) || path.extname(real) !== path.extname(file)) {
        fail('REF_SCOPE', '链接目标超出范围或类型不符', '引用范围内同类型的文件');
        continue;
      }
      if (!docs.has(real)) docs.set(real, await loadDocument(real, archived));
      const doc = docs.get(real);
      if (doc.error) {
        fail('REF_DELTA', doc.error, '核对主规范和增量合并结果');
        continue;
      }
      if (target === testcase && anchor.startsWith('TC-') && doc.cases.filter((id) => id === anchor).length !== 1) {
        fail('REF_CASE', '未找到唯一的用例明细', '核对 testcase.md 中的详细用例标题');
        continue;
      }
      const fragments = doc.lookup(anchor);
      if (!fragments.length) {
        fail('REF_ANCHOR', '引用无法定位', '核对定义中的编号、标题或画面编号');
        continue;
      }
      if (file.endsWith('.html') && fragments.length > 1) {
        fail('SCENE_DUPLICATE', '同一单元内画面编号重复', '核对原型构建结果');
        continue;
      }
      if (target === testcase) linked.add(anchor);
      if (tasks.length === 1 && !audit) context.push({ file, anchor, origin: doc.origin, base: doc.base, fragments });
    }
  }
  let coverage;
  if (!audit && existsSync(testcase) && !inside(dir, realpathSync(testcase))) {
    errors.push({ code: 'REF_SCOPE', where: testcase, message: '测试规约越界', fix: '使用本变更内的测试规约' });
  } else if (!audit && existsSync(testcase)) {
    const { cases } = docs.get(realpathSync(testcase)) ?? indexMarkdown(read(testcase));
    const unmapped = cases.filter((id) => !linked.has(id));
    coverage = { total: cases.length, referenced: cases.length - unmapped.length, unmapped };
  }
  return { count, context, errors, coverage };
}
