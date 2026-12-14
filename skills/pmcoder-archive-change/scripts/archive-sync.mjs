// 按归档进度合并单元规范、重建原型并更新索引，校验通过后标记完成。

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { archivePlan, scripts, shared, requireShared } from './archive-plan.mjs';

const { toString: text } = requireShared('mdast-util-to-string');
const { parseDocument } = requireShared('yaml');
const { markdown } = await shared('task-context.mjs');
const { sections, table } = await shared('derive.mjs');
const { digest, hashFile, json, read, readState, replaceNodes, run, save, within, writeState } = await shared('files.mjs');
const { gcSchemas } = await shared('schema-plan.mjs');

// 只更新模板中按主键定位的行，其他行保留原始 Markdown。
export function updateRow(source, header, key, cells, section) {
  const nodes = markdown.parse(source).children;
  const area = section ? sections(nodes, new RegExp('^' + RegExp.escape(section) + '$')).flatMap((s) => s.body) : nodes;
  const targets = area.filter((n) => n.type === 'table' && n.children[0].children.map((c) => text(c)).includes(header));
  if (targets.length !== 1) throw new Error('核对表格 ' + header + ' ' + (section ?? ''));
  const node = targets[0];
  const columns = node.children[0].children.map((c) => text(c));
  if (cells.length !== columns.length) throw new Error('表头与写入内容不符 ' + header);
  const index = columns.indexOf(header);
  const matched = node.children.slice(1).filter((r) => text(r.children[index]) === key);
  if (matched.length > 1) throw new Error('主键重复 ' + key);
  const row = table([columns, cells]).split('\n').at(-1);
  if (matched.length) return replaceNodes(source, [[matched[0], row]]);
  const end = node.position.end.offset;
  return source.slice(0, end) + (source.includes('\r\n') ? '\r\n' : '\n') + row + source.slice(end);
}

export function renderEntry(source, entry, scope) {
  const feature = entry.id === 'feature-index';
  const log = entry.id === 'changelog-index';
  const header = feature ? '实现单元 ID' : log ? '变更名称' : '来源变更';
  for (const row of entry.rows ?? []) {
    const module = feature ? (entry.modules?.[row.key] ?? scope.units?.[row.key]?.module) : undefined;
    if (feature && module && !sections(markdown.parse(source).children, new RegExp('^' + RegExp.escape(module) + '$')).length && scope.modules?.[module]) {
      const nl = source.includes('\r\n') ? '\r\n' : '\n';
      source = source.trimEnd() + nl + nl + '## ' + module + nl + nl + scope.modules[module] + nl + nl +
        '**目录**：[specs/features/' + module + '/](./' + module + '/)' + nl + nl +
        table([['实现单元 ID', '类型', '说明', '来源变更', '状态', '链接']]) + nl;
    }
    source = updateRow(source, header, row.key, row.cells, module);
  }
  for (const [unit, value] of Object.entries(entry.scenes ?? {})) {
    const body = sections(markdown.parse(source).children, new RegExp('^' + RegExp.escape(unit) + '$'));
    const targets = body.flatMap((s) => s.body.filter((n) => n.type === 'table' && text(n.children[0].children[0]) === '页面'));
    if (targets.length !== 1) throw new Error('核对原型索引章节 ' + unit);
    source = replaceNodes(source, [[targets[0], value]]);
  }
  return source;
}

const execute = (name, args, project) => JSON.parse(execFileSync(name, args, { cwd: project, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));

export async function sync(config, scope, finish = false, store) {
  const { archived, changeRoot, specsRoot, targetName } = config;
  const project = path.dirname(path.dirname(specsRoot));
  if (!archived || path.basename(changeRoot) !== targetName ||
      realpathSync(changeRoot) !== realpathSync(path.join(specsRoot, '../changes/archive', targetName))) throw new Error('只同步已移动的归档');
  const meta = within(changeRoot, '.openspec.yaml');
  const original = read(meta);
  const doc = parseDocument(original);
  if (doc.errors.length) throw doc.errors[0];
  if (doc.get('archive_state') !== 'in_progress') throw new Error('仅可处理进行中的归档');
  const completed = { ...readState(changeRoot).archive };
  const saveProgress = () => writeState(changeRoot, (s) => ({ ...s, archive: completed }));
  const written = [];
  const stop = (message) => ({ ok: false, written: Boolean(written.length), files: written, completed, fix: message });
  let plan = await archivePlan(config, scope);
  if (!plan.ok) return plan;
  for (const entry of plan.files.filter((e) => ['view-unit-spec', 'service-unit-spec'].includes(e.id))) {
    const out = within(specsRoot, entry.file);
    const unit = path.basename(path.dirname(out));
    const src = within(changeRoot, 'specs/' + unit);
    const proto = plan.files.find((e) => e.id === 'view-unit-prototype' && path.dirname(e.file) === path.dirname(entry.file));
    const html = proto && within(specsRoot, proto.file);
    const input = digest(hashFile(path.join(src, 'spec.md')) + (html ? hashFile(path.join(src, 'prototype.html')) : ''));
    let record = completed[entry.file];
    if (record && (record.input !== input || record.output !== hashFile(out))) return stop('已合并的文件变化，核实冲突 ' + entry.file);
    if (!record) {
      const args = [path.join(scripts, 'merge-unit-spec.mjs'), src, '--out', out];
      if (html) args.push('--proto-out', html);
      const merged = execute(process.execPath, args, project);
      if (!merged.ok) return stop(merged.errors);
      record = { input, output: hashFile(out), stale: merged.staleDeltas };
      completed[entry.file] = record;
      written.push(entry.file);
      saveProgress();
    }
    if (record.stale.length && scope.resolved?.[unit] !== digest(JSON.stringify(record.stale))) {
      return { ...stop('按用户确认处理其他活跃增量 ' + unit), conflict: digest(JSON.stringify(record.stale)) };
    }
    if (html && !record.prototype) {
      const result = execute(process.execPath, [path.join(scripts, 'build-view-prototype.mjs'), '--spec', out, '--proto', html], project);
      if (!result.ok) return stop(result.errors);
      record.prototype = hashFile(html);
      written.push(proto.file);
      saveProgress();
    }
    if (html && record.prototype !== hashFile(html)) return stop('主原型版本变化 ' + proto.file);
  }
  plan = await archivePlan(config, scope);
  if (!plan.ok) return { ...stop('核实合并后的规范'), errors: plan.errors };
  const staged = [];
  for (const entry of plan.files) {
    if (entry.id.includes('-unit-')) continue;
    const out = within(specsRoot, entry.file);
    const old = existsSync(out) ? read(out) : null;
    const supplied = scope.documents?.[entry.file];
    let content = old;
    if (supplied) {
      const candidate = read(within(changeRoot, supplied.file));
      if (old !== null && digest(old) !== supplied.base && old !== candidate && digest(old) !== completed[entry.file]?.output) {
        return stop('归档目标与核准的基准不符 ' + entry.file);
      }
      content = candidate;
    } else if (!['feature-index', 'changelog-index'].includes(entry.id) &&
      (old === null || scope.approved?.[entry.file] !== digest(old)) && completed[entry.file]?.output !== (old === null ? null : digest(old))) {
      return stop('需要核实语义内容或提供已审阅文档 ' + entry.file);
    }
    if (content === null && entry.id === 'changelog-index') content = '# 变更索引\n\n' + table([['日期', '变更名称', '概要', '详细记录']]) + '\n';
    if (content === null && entry.id === 'feature-index' && scope.modules) content = '# 功能模块索引\n';
    if (content === null) return stop('缺少模块说明和表头 ' + entry.file);
    content = renderEntry(content, entry, scope);
    if (content !== old) staged.push({ file: entry.file, out, old, content });
  }
  for (const { file, out, old, content } of staged) {
    mkdirSync(path.dirname(out), { recursive: true });
    if (save(out, content, old)) written.push(file);
    completed[file] = { output: digest(content) };
    saveProgress();
  }
  const checked = await archivePlan(config, scope, true);
  if (!checked.ok) return { ...stop('修正链接和索引再继续'), errors: checked.errors };
  const validation = [];
  let cleanedSchemas = [];
  if (finish) {
    for (const { file } of checked.files) {
      const args = ['validate', file, '--json'];
      if (store) args.push('--store', store);
      const result = execute('openspec', args, project);
      if (realpathSync(result.root.path) !== realpathSync(project)) return stop('验证项目与归档目录不一致 ' + file);
      validation.push(...result.items);
      if (!result.items.some((i) => i.id === file && i.valid) || result.items.some((i) => !i.valid)) return stop('校验失败 ' + file);
    }
    if (doc.has('schema')) doc.set('schema', 'pmcoder-spec-driven');
    doc.set('archive_state', 'done');
    save(meta, doc.toString(), original);
    written.push('.openspec.yaml');
    rmSync(path.join(changeRoot, '.pmcoder'), { recursive: true, force: true });
    cleanedSchemas = gcSchemas(path.dirname(specsRoot));
  }
  return { ok: true, written: !!written.length, files: written, retained: checked.retained, direct: checked.direct, completed, validation, cleanedSchemas, done: finish };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , input, scope, mode, store] = process.argv;
  await run('archive-sync', () => {
    if (!['--sync', '--finish'].includes(mode)) throw new Error('指定 --sync 或 --finish');
    const instructions = json(input);
    if (instructions.lifecycleError) throw new Error('先解决生命周期错误');
    return sync(instructions.archive, json(scope), mode === '--finish', store);
  });
}
