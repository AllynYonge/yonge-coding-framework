// 校验任务清单，结合依赖、组审查状态和文件冲突计算可并行执行的任务。

import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { toString as mdText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';
import { markdown, collectReferences } from './task-context.mjs';
import { digest, hashFile, readState, within, writeState } from './files.mjs';
import { findOpenspecDir } from './rule-refs.mjs';

const split = (value) => value.split(/[,，]/).map((s) => s.trim());
const issue = (code, line, message, fix) => ({ code, where: 'tasks.md:' + line, message, fix });

// 任务由 GFM 复选框标识。仅解析模板定义的组号和字段，代码块中的示例不参与调度。
export function parsePlan(source, audit = false) {
  const groups = new Map();
  const tasks = new Map();
  const errors = [];
  let group;
  visit(markdown.parse(source), (node) => {
    const line = node.position?.start.line;
    if (node.type === 'heading' && node.depth <= 2) {
      const title = mdText(node);
      const id = node.depth === 2 && title.match(/^(\d+)\.\s/)?.[1];
      group = undefined;
      if (!id) return;
      if (groups.has(id)) errors.push(issue('GROUP_DUPLICATE', line, id, '使用唯一的组号'));
      const deps = title.match(/\[依赖[:：]\s*([^\]]+)\]/);
      if (!deps && title.includes('[依赖')) errors.push(issue('GROUP_SYNTAX', line, title, '使用 [依赖: N]'));
      group = { id, line, title, requires: deps ? split(deps[1]) : [], members: [] };
      groups.set(id, group);
    }
    if (node.type !== 'listItem' || node.checked == null) return;
    const text = source.slice(node.position.start.offset, node.position.end.offset);
    const body = node.children.filter((part) => part.type === 'paragraph').map((part) => mdText(part)).join('\n');
    const id = body.match(/^(\d+\.\d+)\s/)?.[1];
    if (!id || !group || !id.startsWith(group.id + '.')) {
      errors.push(issue('TASK_ID', line, body.split('\n')[0], '将 N.M 任务放入对应的 ## N. 任务组'));
      return;
    }
    if (tasks.has(id)) errors.push(issue('TASK_DUPLICATE', line, id, '使用唯一的任务编号'));
    const fields = {};
    for (const [, key, value] of body.matchAll(/^[ \t]*(文件|依赖|引用|技能|验证)[:：][ \t]*(.*)$/gm)) {
      if (key in fields) errors.push(issue('FIELD_DUPLICATE', line, id + ' ' + key, '每个字段只写一行'));
      fields[key] = value.trim();
    }
    const files = fields.文件 ? split(fields.文件).map((f) => path.posix.normalize(f.replaceAll('\\', '/')).replace(/\/$/, '')) : [];
    const deps = fields.依赖;
    const requires = !deps || /^无(?:（可并行）)?$/.test(deps) ? [] : split(deps);
    if (!audit) {
      if (!deps) errors.push(issue('DEPENDENCY_REQUIRED', line, id, '声明组内依赖或无（可并行）'));
      if (!files.length || files.some((f) => !f || f === '.' || f === '..' || f.startsWith('../') || path.win32.isAbsolute(f) || /[*?]/.test(f))) {
        errors.push(issue('FILES_REQUIRED', line, id, '列出项目内的具体相对路径'));
      }
      if (/^\d+\.\d+\s+(实现|测试|还原)/.test(body) && !fields.引用) {
        errors.push(issue('REFERENCE_REQUIRED', line, id, '补充可定位的规范引用'));
      }
    }
    const refs = [];
    const refLine = fields.引用 ?? (audit ? body.split('→').at(-1) : '');
    const rest = refLine.replace(/([^,，"：\n]+?\.(?:md|html))\s*::\s*"([^"\n]+)"/g, (_, file, anchor) => {
      refs.push({ file: file.trim(), anchor });
      return '';
    });
    if (fields.引用 !== undefined && (!refs.length || /[^\s,，]/.test(rest))) {
      errors.push(issue('REFERENCE_SYNTAX', line, id, '使用 文件路径 :: "锚点"，多项用逗号分隔'));
    }
    group.members.push(id);
    tasks.set(id, { id, group: group.id, line, done: node.checked, text, files, requires, refs, verification: fields.验证 });
  });
  if (!tasks.size) errors.push(issue('TASKS_EMPTY', 1, '没有可用任务', '核对任务文件与复选框'));
  if (!audit) {
    for (const g of groups.values()) {
      if (!g.members.length) errors.push(issue('GROUP_EMPTY', g.line, g.id, '补齐组内任务'));
    }
    checkDependencies(groups, errors);
    checkDependencies(tasks, errors);
    for (const t of tasks.values()) {
      if (!t.done) continue;
      const openTask = t.requires.some((id) => tasks.get(id)?.done === false);
      const openGroup = groups.get(t.group).requires.some((id) => groups.get(id)?.members.some((key) => !tasks.get(key).done));
      if (openTask || openGroup) errors.push(issue('PROGRESS_CONFLICT', t.line, t.id, '核实前置任务和本项完成状态'));
    }
  }
  return { groups, tasks, errors };
}

function checkDependencies(items, errors) {
  const visiting = new Set();
  const visited = new Set();
  function check(item) {
    if (visited.has(item.id)) return;
    visiting.add(item.id);
    for (const id of item.requires) {
      const dep = items.get(id);
      if (!dep || dep.group !== item.group) {
        errors.push(issue('DEPENDENCY_UNKNOWN', item.line, item.id + ' → ' + id, '检查编号，跨组依赖写在组标题中'));
      } else if (visiting.has(id)) {
        errors.push(issue('DEPENDENCY_CYCLE', item.line, item.id + ' → ' + id, '解除循环依赖'));
      } else check(dep);
    }
    visiting.delete(item.id);
    visited.add(item.id);
  }
  for (const item of items.values()) check(item);
}

export function schedule({ groups, tasks }, reviewed) {
  const complete = [...groups.values()].filter((g) => g.members.every((id) => tasks.get(id).done)).map((g) => g.id);
  const errors = reviewed.filter((id) => !complete.includes(id)).map((id) =>
    issue('REVIEW_INVALID', 1, id, '只传入本次执行已完成并通过审查的组号'));
  const review = complete.filter((id) => !reviewed.includes(id) && groups.get(id).requires.every((dep) => reviewed.includes(dep)));
  for (const id of reviewed) {
    if (groups.get(id)?.requires.some((dep) => !reviewed.includes(dep))) {
      errors.push(issue('REVIEW_INVALID', groups.get(id).line, id, '先核实上游组审查证据'));
    }
  }
  const ready = [];
  const blocked = [];
  const occupied = new Map();
  for (const task of tasks.values()) {
    if (task.done) continue;
    const groupsNeeded = groups.get(task.group).requires.filter((id) => !reviewed.includes(id));
    const pending = task.requires.filter((id) => !tasks.get(id).done);
    const names = task.files.map((file) => file.normalize('NFC').toLowerCase());
    const conflicts = new Set();
    for (const file of names) {
      for (const [used, id] of occupied) {
        if (file === used || file.startsWith(used + '/') || used.startsWith(file + '/')) conflicts.add(id);
      }
    }
    if (groupsNeeded.length || pending.length || conflicts.size) {
      blocked.push({ id: task.id, groups: groupsNeeded, tasks: pending, conflicts: [...conflicts] });
      continue;
    }
    for (const name of names) occupied.set(name, task.id);
    ready.push(task.id);
  }
  return { review, ready: errors.length || review.length ? [] : ready, blocked, errors };
}

export function fileDigest(project, name) {
  const file = within(project, name);
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isDirectory()) return hashFile(file);
  return readdirSync(file).sort().map((child) => [child, fileDigest(project, path.join(name, child))]);
}

export function groupVersion(group, tasks, project) {
  const members = group.members.map((id) => {
    const t = tasks.get(id);
    const files = [...new Set(t.files)].sort().map((f) => [f, fileDigest(project, f)]);
    return [t.id, t.text, t.requires, t.refs, t.verification ?? null, files];
  });
  return digest(JSON.stringify([group.id, group.requires, members]));
}

export function validGroupReviews(plan, dir, project) {
  const stored = readState(dir).groupReviews ?? {};
  const valid = [];
  for (const [id, group] of plan.groups) {
    const entry = stored[id];
    if (!entry || typeof entry.evidence !== 'string' || !entry.evidence.trim()) continue;
    if (!group.members.every((m) => plan.tasks.get(m).done)) continue;
    if (entry.version === groupVersion(group, plan.tasks, project)) valid.push(id);
  }
  return valid;
}

export function acceptGroupReview(file, project, groupId, evidence) {
  if (typeof evidence !== 'string' || !evidence.trim()) throw new Error('提供组级代码审查证据');
  const dir = path.dirname(realpathSync(file));
  const plan = parsePlan(readFileSync(file, 'utf8'));
  if (plan.errors.length) throw new Error('先修正任务清单错误');
  const group = plan.groups.get(groupId);
  if (!group) throw new Error('未找到任务组 ' + groupId);
  if (!group.members.every((id) => plan.tasks.get(id).done)) throw new Error('任务组尚未全部完成 ' + groupId);
  const current = validGroupReviews(plan, dir, project);
  const missingUpstream = group.requires.filter((dep) => !current.includes(dep));
  if (missingUpstream.length) throw new Error('先完成上游任务组审查 ' + missingUpstream.join(', '));
  const version = groupVersion(group, plan.tasks, project);
  const written = writeState(dir, (s) => ({
    ...s,
    groupReviews: { ...(s.groupReviews ?? {}), [groupId]: { version, evidence: evidence.trim() } },
  }));
  const reviewed = [...new Set([...current, groupId])];
  return { ok: true, step: 'review-group', group: groupId, version, written, ...schedule(plan, reviewed) };
}

export async function inspectPlan(file, { audit = false, task, reviewed } = {}) {
  const source = readFileSync(file, 'utf8');
  const plan = parsePlan(source, audit);
  const { tasks, groups, errors } = plan;
  const selected = task ? tasks.get(task) : null;
  if (task && !selected) errors.push(issue('TASK_UNKNOWN', 1, task, '使用清单中的 N.M 编号'));
  const dir = path.dirname(realpathSync(file));
  const refs = await collectReferences(dir, selected ? [selected] : [...tasks.values()], audit);
  errors.push(...refs.errors);
  const result = {
    step: audit ? 'audit' : task ? 'context' : 'plan',
    total: tasks.size, done: [...tasks.values()].filter((t) => t.done).length,
    references: refs.count, errors,
  };
  if (selected && !errors.length) Object.assign(result, { task: selected, group: groups.get(selected.group).title, context: refs.context });
  if (!task && !audit && !errors.length) {
    let effectiveReviewed = reviewed;
    if (effectiveReviewed === undefined) {
      const root = findOpenspecDir(dir);
      effectiveReviewed = root ? validGroupReviews(plan, dir, path.dirname(root)) : [];
    }
    const batch = schedule(plan, effectiveReviewed);
    Object.assign(result, batch, { reviewed: effectiveReviewed, coverage: refs.coverage });
  }
  return { ...result, ok: result.errors.length === 0, written: false };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      audit: { type: 'boolean' }, task: { type: 'string' }, reviewed: { type: 'string' },
      'accept-review': { type: 'string' }, evidence: { type: 'string' },
    } });
    if (values['accept-review']) {
      if (positionals.length !== 1 || !values.evidence) {
        throw new Error('用法 node task-plan.mjs <tasks.md> --accept-review <组号> --evidence <审查记录>');
      }
      const root = findOpenspecDir(path.dirname(realpathSync(positionals[0])));
      if (!root) throw new Error('需要在 openspec 变更目录下登记组审查');
      const result = acceptGroupReview(positionals[0], path.dirname(root), values['accept-review'], values.evidence);
      console.log(JSON.stringify(result));
    } else {
      if (positionals.length !== 1 || Object.keys(values).length > 1 || Object.values(values).includes('')) {
        throw new Error('用法 node task-plan.mjs <tasks.md> [--audit | --task N.M | --reviewed 1,2 | --accept-review N --evidence "..."]');
      }
      const result = await inspectPlan(positionals[0], {
        ...values,
        ...(values.reviewed !== undefined ? { reviewed: split(values.reviewed) } : {}),
      });
      console.log(JSON.stringify(result));
      if (!result.ok) process.exitCode = 1;
    }
  } catch (err) {
    console.log(JSON.stringify({ ok: false, step: 'plan', written: false, errors: [{
      code: err.code ?? 'PLAN_INPUT', where: err.path ?? 'argv', message: err.message, fix: '检查参数、变更目录和引用文件',
    }] }));
    process.exitCode = 1;
  }
}
