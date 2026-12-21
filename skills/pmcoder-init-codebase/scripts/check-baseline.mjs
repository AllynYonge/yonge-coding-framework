import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { toString as mdText } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { checkModuleSpec } from '../../pmcoder-write-implspec/scripts/check-module-format.mjs';
import { checkServiceSpec } from '../../pmcoder-write-implspec/scripts/check-service-format.mjs';
import { checkViewSpec } from '../../pmcoder-write-implspec/scripts/check-view-format.mjs';
import { findBaseSpec, isDelta } from '../../pmcoder-write-implspec/scripts/merge-unit-spec.mjs';
import { readSpecIndex } from '../../pmcoder-write-implspec/scripts/spec-index.mjs';

const markdown = unified().use(remarkParse).use(remarkGfm);
const checks = new Map([
  ['module', checkModuleSpec],
  ['service', checkServiceSpec],
  ['view', async options => (await checkViewSpec(options)).report],
]);

function linksTo(node, target) {
  let found = false;
  visit(node, 'link', link => {
    if (path.posix.normalize(link.url) === target) found = true;
  });
  return found;
}

function hasSpecLink(file, id) {
  if (!existsSync(file)) return false;
  const { children } = markdown.parse(readFileSync(file, 'utf8'));
  let inUnit = false;
  for (const node of children) {
    if (node.type === 'heading' && node.depth <= 2) {
      inUnit = node.depth === 2 && mdText(node).trim() === id;
    } else if (inUnit && linksTo(node, 'units/' + id + '/spec.md')) {
      return true;
    }
  }
  return false;
}

export async function checkBaseline(root, ids = []) {
  const features = path.resolve(root, 'specs/features');
  const catalog = readSpecIndex(root);
  const index = catalog?.index ?? path.join(features, 'feature-index.md');
  const errors = catalog?.errors ?? [];
  const completed = [];
  const fail = (code, where, message, fix) => errors.push({ code, where, message, fix });
  const rows = catalog?.entries ?? new Map();
  if (!catalog && existsSync(index)) {
    let domain;
    for (const node of markdown.parse(readFileSync(index, 'utf8')).children) {
      if (node.type === 'heading' && node.depth === 2) domain = mdText(node).trim();
      if (!domain || node.type !== 'table') continue;
      for (const row of node.children.slice(1)) {
        const [id, type, , , status] = row.children.map(cell => mdText(cell).trim());
        if (ids.length ? !ids.includes(id) : status !== 'active') continue;
        rows.set(id, { domain, type, status, row, duplicate: rows.has(id) });
      }
    }
  }
  const targets = new Set(ids.length ? ids : [...rows.keys()].filter(id => rows.get(id).status === 'active'));
  if (errors.length) return { ok: false, step: 'check-baseline', expected: targets.size, completed, errors };
  if (!targets.size) fail('EMPTY_SCOPE', index, '没有活跃单元', '核对工作区和初始化清单');
  for (const id of targets) {
    const entry = rows.get(id);
    if (entry?.duplicate) {
      fail('UNIT_DUPLICATE', index, id, '按单元 ID 唯一登记');
      continue;
    }
    if (!entry || entry.status !== 'active' || !checks.has(entry.type)) {
      fail('UNIT_INVALID', index, id, '核对索引中的单元 ID、类型和活跃状态');
      continue;
    }
    const { domain, type, row } = entry;
    const specPath = entry.specPath ?? path.join(features, domain, 'units', id, 'spec.md');
    const before = errors.length;
    if (!catalog) {
      const requirement = path.join(features, domain, 'requirement.md');
      if (!linksTo(row, domain + '/requirement.md#' + id) || !hasSpecLink(requirement, id)) {
        fail('UNIT_LINK', requirement, id, '从索引链接到该单元二级标题，并在该章节链接到本单元主规范');
      }
      const hits = await findBaseSpec(features, id);
      if (hits.length !== 1 || hits[0] !== specPath) {
        fail('UNIT_BASE', specPath, id, '在索引所属模块下提供唯一主规范');
        continue;
      }
    }
    const source = readFileSync(specPath, 'utf8');
    const { children } = markdown.parse(source);
    const title = children.find(node => node.type === 'heading' && node.depth === 1);
    if (isDelta(source) || !title || !mdText(title).split(/[^a-zA-Z0-9-]+/).includes(id)) {
      fail('UNIT_TITLE', specPath, id, '使用含本单元 ID 的完整规范标题');
      continue;
    }
    for (const [position, node] of children.entries()) {
      if (node.type !== 'heading' || node.depth !== 2) continue;
      const next = children[position + 1];
      if (!next || (next.type === 'heading' && next.depth <= 2)) {
        fail('SECTION_EMPTY', specPath, mdText(node), '按实现依据补齐本章正文');
      }
    }
    const report = await checks.get(type)({ specPath, unitId: id });
    for (const error of report.errors) errors.push({ unit: id, ...error });
    if (errors.length === before) completed.push(id);
  }
  return { ok: !errors.length, step: 'check-baseline', expected: targets.size, completed, errors };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ options: { root: { type: 'string' } }, allowPositionals: true });
  const result = await checkBaseline(values.root ?? process.env.PMCODER_ROOT ?? 'openspec', positionals);
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
}
