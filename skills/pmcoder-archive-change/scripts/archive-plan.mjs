// 按归档声明列出待更新的文件和索引条目，检查必需来源与文档链接。

import { existsSync, globSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

// 归档和框架使用同一套 Markdown、HTML 与 YAML 依赖。
function resolveSchemaDir() {
  if (process.env.PMCODER_SCHEMA_DIR) return process.env.PMCODER_SCHEMA_DIR;
  const inputArg = process.argv[2];
  if (inputArg && inputArg !== '-' && existsSync(inputArg)) {
    try {
      const parsed = JSON.parse(readFileSync(inputArg, 'utf8'));
      if (parsed?.archive?.schemaDir) return parsed.archive.schemaDir;
    } catch {}
  }
  const local = path.resolve(import.meta.dirname, '../../../openspec/schemas/pmcoder-spec-driven');
  if (existsSync(path.join(local, 'scripts'))) return local;
  throw new Error('缺少 schemaDir，请传入含 archive.schemaDir 的指令文件或设置 PMCODER_SCHEMA_DIR');
}

export const scripts = realpathSync(path.resolve(resolveSchemaDir(), 'scripts'));
export const shared = (file) => import(pathToFileURL(path.join(scripts, file)));
export const requireShared = createRequire(path.join(scripts, 'package.json'));
const { visit } = requireShared('unist-util-visit');
const { toString: text } = requireShared('mdast-util-to-string');
const { default: GithubSlugger } = requireShared('github-slugger');
const { unified } = requireShared('unified');
const { default: rehypeParse } = requireShared('rehype-parse');
const { selectAll } = requireShared('hast-util-select');
const { markdown } = await shared('task-context.mjs');
const { rows, sections, table } = await shared('derive.mjs');
const { changeName } = await shared('rule-refs.mjs');
const { checkViewSpec } = await shared('check-view-format.mjs');
const { hashFile, json, run, within } = await shared('files.mjs');
const { parsePlan } = await shared('task-plan.mjs');

function lookupIndexedUnit(specsRoot, id) {
  const indexFile = path.join(specsRoot, 'features/feature-index.md');
  if (!existsSync(indexFile)) return null;
  const nodes = markdown.parse(readFileSync(indexFile, 'utf8')).children;
  for (const sec of sections(nodes, /^([a-z0-9][a-z0-9-]*)$/)) {
    for (const row of rows(sec.body)) {
      if (row['实现单元 ID'] === id) return { module: sec.match[1], description: row.说明 };
    }
  }
  return null;
}

const read = (file) => readFileSync(file, 'utf8');
const relative = (file, target) => path.relative(path.dirname(file), target).split(path.sep).join('/');
const links = (node) => {
  const result = [];
  visit(node, 'link', (n) => { result.push(n.url); });
  return result;
};

export function brokenLinks(file, root) {
  const errors = [];
  const anchors = new Map();
  for (const url of links(markdown.parse(read(file)))) {
    if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
    const [pathname, hash] = url.split('#').map(decodeURIComponent);
    const target = pathname ? path.resolve(path.dirname(file), pathname) : file;
    if (!existsSync(target) || !realpathSync(target).startsWith(realpathSync(root) + path.sep)) {
      errors.push(url);
      continue;
    }
    if (!hash || !/\.(md|html)$/.test(target)) continue;
    if (!anchors.has(target)) {
      const ids = new Set();
      if (target.endsWith('.md')) {
        const slugger = new GithubSlugger();
        visit(markdown.parse(read(target)), 'heading', (n) => { ids.add(slugger.slug(text(n))); });
      } else {
        const tree = unified().use(rehypeParse).parse(read(target));
        for (const n of selectAll('[id], #scenes [data-scene]', tree)) {
          if (n.properties.id) ids.add(n.properties.id);
          if (n.properties.dataScene) ids.add(n.properties.dataScene);
        }
      }
      anchors.set(target, ids);
    }
    if (!anchors.get(target).has(hash)) errors.push(url);
  }
  return errors;
}

export async function archivePlan(config, scope, check = false) {
  const { mode, specsRoot, changeRoot, targetName, archived, outputs } = config;
  if (realpathSync(path.join(config.schemaDir, 'scripts')) !== scripts) throw new Error('归档配置与脚本目录不一致');
  if (mode !== 'outputs' || !outputs.length || !scope.summary) throw new Error('需要归档配置与变更概要');
  const target = archived ? changeRoot : path.join(path.dirname(changeRoot), 'archive', targetName);
  if (check && !archived) throw new Error('移动后重新读取归档配置');
  if (!archived && existsSync(target)) throw new Error('目标归档已存在 ' + target);
  const name = changeName(targetName);
  const date = targetName.match(/^\d{4}-\d{2}-\d{2}(?=-)/)?.[0];
  if (!date) throw new Error('核对归档目录日期 ' + targetName);
  const files = [], skipped = [], errors = [];
  const manifest = path.join(changeRoot, 'pmcoder.json');
  const dynamic = existsSync(manifest);
  const delivery = dynamic ? json(manifest).units : null;
  if (dynamic && (!delivery || typeof delivery !== 'object' || Array.isArray(delivery))) throw new Error('核实 pmcoder.json 交付单元');
  const changed = scope.units ?? {};
  const units = globSync('specs/*/spec.md', { cwd: changeRoot }).sort().map((file) => {
    const unit = path.basename(path.dirname(file));
    const parts = unit.match(/^([a-z0-9-]+)-(view|service)-([a-z0-9-]+)$/);
    if (delivery && !Object.hasOwn(delivery, unit)) throw new Error('交付清单未包含变更规范 ' + unit);
    const item = changed[unit];
    const prototype = item?.prototype ?? (delivery && delivery[unit] === 'prototype');
    if (!parts || !item?.description || !item.module || !/^[a-z0-9][a-z0-9-]*$/.test(item.module) ||
        (parts[2] === 'view' && typeof prototype !== 'boolean')) throw new Error('核实单元、模块、说明与原型选择 ' + unit);
    if (delivery?.[unit] === 'prototype' && !prototype) throw new Error('交付清单要求原型 ' + unit);
    if (!archived) for (const url of brokenLinks(path.join(changeRoot, file), path.dirname(specsRoot))) errors.push({ file, url });
    return { ...item, prototype, unit, domain: parts[1], type: parts[2], feature: parts[3] };
  });
  const specIds = new Set(units.map((u) => u.unit));
  const retained = [];
  const direct = [];
  let plan;
  for (const [id, output] of Object.entries(delivery ?? {})) {
    if (specIds.has(id)) continue;
    const parts = id.match(/^([a-z0-9-]+)-(view|service)-([a-z0-9-]+)$/);
    if (output !== 'tasks' || !parts) throw new Error('归档范围遗漏交付单元 ' + id);
    const matches = globSync('features/*/units/' + id + '/spec.md', { cwd: specsRoot });
    if (matches.length > 1) throw new Error('多个模块定义了同名单元 ' + id);
    if (matches.length === 1) {
      const file = matches[0];
      if (!scope.approved?.[file]) throw new Error('归档范围遗漏交付单元，核实主规范 ' + id);
      const spec = within(specsRoot, file);
      if (hashFile(spec) !== scope.approved[file]) throw new Error('主规范版本变化，重新核实 ' + id);
      plan ??= parsePlan(read(path.join(changeRoot, 'tasks.md')), true);
      const tasks = [...plan.tasks.values()].filter((t) => t.refs.some((r) => r.file === 'proposal.md' && r.anchor === id));
      if (plan.errors.length || !tasks.some((t) => t.verification) || tasks.some((t) => !t.done)) {
        throw new Error('核对任务进度、需求引用与验证方法 ' + id);
      }
      if (check) for (const url of brokenLinks(spec, path.dirname(specsRoot))) errors.push({ file, url });
      retained.push({ file, module: file.split('/')[1], tasks: tasks.map((t) => t.id) });
    } else {
      const meta = changed[id] ?? lookupIndexedUnit(specsRoot, id);
      if (!meta?.module || !meta.description || !/^[a-z0-9][a-z0-9-]*$/.test(meta.module)) {
        throw new Error('归档范围遗漏交付单元，核实模块与说明 ' + id);
      }
      plan ??= parsePlan(read(path.join(changeRoot, 'tasks.md')), true);
      const tasks = [...plan.tasks.values()].filter((t) => t.refs.some((r) => r.file === 'proposal.md' && r.anchor === id));
      if (plan.errors.length || !tasks.some((t) => t.verification) || tasks.some((t) => !t.done)) {
        throw new Error('核对任务进度、需求引用与验证方法 ' + id);
      }
      direct.push({ unit: id, domain: parts[1], type: parts[2], feature: parts[3],
        module: meta.module, description: meta.description, prototype: false, tasks: tasks.map((t) => t.id) });
    }
  }
  const directIds = new Set(direct.map((u) => u.unit));
  for (const unit of Object.keys(changed)) {
    if (!specIds.has(unit) && !directIds.has(unit)) throw new Error('缺少规范 ' + unit);
  }
  const indexedUnits = [...units, ...direct];
  const modules = [...new Set(units.map((u) => u.module))];
  const directModules = [...new Set(direct.map((u) => u.module))];
  for (const output of outputs) {
    const { id, missing, whenMissing, generates } = output;
    if (missing && whenMissing === 'error') {
      errors.push({ id, missing: output.requires.filter((r) => !r.present).map((r) => r.id) });
      continue;
    }
    if ((missing && whenMissing === 'skip') || (['api', 'ipc'].includes(id) && !existsSync(path.join(changeRoot, id + '.md'))) ||
        (id === 'feature-index' && !indexedUnits.length)) {
      skipped.push(id);
      continue;
    }
    let entries = [{}];
    if (generates.includes('{domain}')) entries = units.filter((u) => generates.includes('}-' + u.type + '-{') &&
      (id !== 'view-unit-prototype' || u.prototype));
    else if (generates.includes('{module}')) {
      const targets = new Set(modules);
      if (id !== 'ui-wireframe') for (const mod of directModules) targets.add(mod);
      if (['api', 'ipc', 'data-model', 'feature-arch'].includes(id)) {
        for (const item of retained) targets.add(item.module);
      }
      if (id === 'requirement') {
        for (const item of retained) {
          if (scope.documents?.['features/' + item.module + '/requirement.md']) targets.add(item.module);
        }
      }
      entries = [...targets].filter((m) => id !== 'ui-wireframe' ||
        units.some((u) => u.module === m && u.type === 'view')).map((module) => ({ module }));
    }
    if (!entries.length) skipped.push(id);
    for (const item of entries) {
      const file = generates.replace(/\{(\w+)\}/g, (_, key) => item[key] ?? '{' + key + '}');
      const out = path.resolve(specsRoot, file);
      if (file.includes('{') || !out.startsWith(specsRoot + path.sep)) throw new Error('未解析的产出路径 ' + file);
      if (scope.omit?.[file] && ['feature-arch', 'project-arch', 'system-arch', 'api', 'ipc', 'data-model'].includes(id)) {
        skipped.push({ file, reason: scope.omit[file] });
        continue;
      }
      const exists = existsSync(out);
      const entry = { id, file, exists, source: relative(out, target) + '/' };
      files.push(entry);
      if (check && !exists) errors.push({ file, reason: '缺少产出' });
      if (!file.endsWith('.md')) continue;
      const records = exists ? rows(markdown.parse(read(out)).children) : [];
      const index = (key, value, cells) => {
        const matches = records.filter((row) => row[key] === value && (key !== '来源变更' || '日期' in row));
        if (matches.length > 1 || (check && !matches.length)) errors.push({ file, key, value, count: matches.length });
        return { key: value, action: matches.length ? 'update' : 'insert', cells };
      };
      if (id === 'feature-index') {
        entry.modules = Object.fromEntries(indexedUnits.map((u) => [u.unit, u.module]));
        entry.rows = indexedUnits.map((u) => {
          const prior = records.find((r) => r['实现单元 ID'] === u.unit);
          const href = relative(out, path.join(specsRoot, 'features', u.module, 'requirement.md')) + '#' + u.unit;
          return index('实现单元 ID', u.unit, ['`' + u.unit + '`', u.type, u.description, prior?.来源变更 ?? name,
            prior?.状态 ?? 'active', '[requirement.md#' + u.unit + '](' + href + ')']);
        });
      }
      if (id === 'changelog-index') {
        const detail = outputs.find((o) => o.id === 'changelog-entry').generates;
        entry.rows = [index('变更名称', name, [date, name, scope.summary, '[查看](' + relative(out, path.join(specsRoot, detail)) + ')'])];
      }
      if (item.module && !item.unit) {
        const from = ['api', 'ipc', 'data-model'].includes(id) ? id + '.md' : 'proposal.md';
        entry.rows = [index('来源变更', name, [date, '[' + name + '](' + entry.source + from + ')', scope.summary])];
      }
      if (id === 'ui-wireframe' && archived) {
        entry.scenes = {};
        for (const u of units.filter((u) => u.module === item.module && u.type === 'view' && u.prototype)) {
          const dir = path.join(path.dirname(out), 'units', u.unit);
          const specPath = path.join(dir, 'spec.md');
          if (!existsSync(specPath)) continue;
          const { report, parsed } = await checkViewSpec({ specPath });
          if (!report.ok) errors.push(...report.errors);
          else entry.scenes[u.unit] = table([['页面', '状态画面'], ...parsed.pages.map((p) =>
            [p.id + ' ' + p.name, parsed.scenes.filter((s) => s.page === p.id).map((s) =>
              '[' + s.title + '](' + relative(out, path.join(dir, u.unit + '.html')) + '#' + s.id + ')').join('、')])]);
        }
      }
      if (check && exists) for (const url of brokenLinks(out, path.dirname(specsRoot))) errors.push({ file, url });
    }
  }
  return { ok: !errors.length, files, retained, direct, skipped, errors, ...(errors.length && { fix: '核对缺失来源、索引键和相对链接，再运行同一检查' }) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , input, scope, mode] = process.argv;
  await run('archive', () => {
    if (mode && mode !== '--check') throw new Error('校验参数应为 --check');
    return archivePlan(json(input).archive, json(scope), mode === '--check');
  });
}
