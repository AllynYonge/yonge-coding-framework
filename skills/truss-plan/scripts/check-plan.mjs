import { existsSync, globSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import rehypeParse from 'rehype-parse';
import { selectAll } from 'hast-util-select';
import { toString as mdText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';

// 用法：truss tool plan check-plan <变更目录> [--implspec-dir <实现规范技能目录>]
// 校验已声明的文件、依赖和引用，核对勾选进度。
// 再按依赖与「文件：」计算当前可以并行派发的一批任务（ready），其余列在 blocked 中并注明等待的组、任务或冲突的任务
// 输出一个 JSON：ok=false 时 errors 中每条带 code / where / message / fix，退出码为 1；errors 非空时不给出 ready
const markdown = unified().use(remarkParse).use(remarkGfm);
const split = (value) => value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
const issue = (code, line, message, fix) => ({ code, where: `plan.md:${line}`, message, fix });

function taskFields(id, line, body, errors) {
  const fields = {};
  for (const [, key, value] of body.matchAll(/^[ \t]*(文件|依赖|引用|技能|验证)[:：][ \t]*(.*)$/gm)) {
    if (key in fields) errors.push(issue('FIELD_DUPLICATE', line, `${id} 的「${key}」写了多次`, '每个字段只写一行'));
    fields[key] = value.trim();
  }
  const files = split(fields.文件 ?? '').map((f) => path.posix.normalize(f.replaceAll('\\', '/')).replace(/\/$/, ''));
  if ((fields.文件 !== undefined && !files.length) || files.some((f) => !f || f === '.' || f === '..' || f.startsWith('../') || path.win32.isAbsolute(f) || /[*?]/.test(f))) {
    errors.push(issue('FILES_REQUIRED', line, `${id} 的「文件：」缺失或不是项目内的具体路径`, '列出项目内的相对路径，不用通配符'));
  }
  if (fields.依赖 !== undefined && !split(fields.依赖).length) errors.push(issue('DEPENDENCY_EMPTY', line, id, '填写前置编号或省略依赖字段'));
  const requires = !fields.依赖 || /^无(?:（可并行）)?$/.test(fields.依赖) ? [] : split(fields.依赖);
  const refs = [];
  const rest = (fields.引用 ?? '').replace(/([^,，"\n]+?\.(?:md|html))\s*::\s*"([^"\n]+)"/g, (_, file, anchor) => {
    refs.push({ file: file.trim(), anchor });
    return '';
  });
  if (fields.引用 !== undefined && (!refs.length || /[^\s,，]/.test(rest))) {
    errors.push(issue('REFERENCE_SYNTAX', line, `${id} 的「引用：」写法不对`, '写成 文件路径 :: "锚点"，多项用逗号分隔'));
  }
  return { files, requires, refs, canBatch: files.length > 0 && fields.依赖 !== undefined };
}

// 依赖只能指向同一层级中存在的编号（任务依赖限组内，跨组写在组标题），且不能成环
function checkDependencies(items, errors, sameGroup) {
  const visiting = new Set();
  const visited = new Set();
  function check(item) {
    if (visited.has(item.id)) return;
    visiting.add(item.id);
    for (const id of item.requires) {
      const dep = items.get(id);
      if (!dep || (sameGroup && dep.group !== item.group)) {
        errors.push(issue('DEPENDENCY_UNKNOWN', item.line, `${item.id} 依赖的 ${id} 不存在${sameGroup ? '或不在同组' : ''}`, '核对编号；跨组依赖写在组标题的 [依赖: N] 中'));
      } else if (visiting.has(id)) {
        errors.push(issue('DEPENDENCY_CYCLE', item.line, `${item.id} 与 ${id} 循环依赖`, '解除循环依赖'));
      } else check(dep);
    }
    visiting.delete(item.id);
    visited.add(item.id);
  }
  for (const item of items.values()) check(item);
}

const groupDone = (plan, id) => plan.groups.get(id).members.every((m) => plan.tasks.get(m).done);

// 已勾选的任务，其前置任务或前置组却未完成：进度与依赖矛盾
function checkProgress(plan, errors) {
  for (const t of plan.tasks.values()) {
    if (!t.done) continue;
    const openTask = t.requires.filter((id) => plan.tasks.get(id)?.done === false);
    const openGroup = plan.groups.get(t.group).requires.filter((id) => plan.groups.has(id) && !groupDone(plan, id));
    if (openTask.length || openGroup.length) {
      errors.push(issue('PROGRESS_CONFLICT', t.line, `${t.id} 已勾选，但前置 ${[...openTask, ...openGroup.map((g) => '组 ' + g)].join('、')} 未完成`, '核实前置任务和本项的完成状态'));
    }
  }
}

// 平铺任务共享一个隐式组。用 GFM 识别复选框，忽略代码示例。
export function parsePlan(source) {
  const groups = new Map();
  const tasks = new Map();
  const errors = [];
  const warnings = [];
  let group;
  visit(markdown.parse(source), (node) => {
    const line = node.position?.start.line;
    if (node.type === 'heading' && node.depth <= 2) {
      const title = mdText(node);
      const id = node.depth === 2 && title.match(/^(\d+)\.\s/)?.[1];
      group = undefined;
      if (!id) return;
      if (groups.has(id)) errors.push(issue('GROUP_DUPLICATE', line, `组号 ${id} 重复`, '使用唯一的组号'));
      const deps = title.match(/\[依赖[:：]\s*([^\]]+)\]/);
      if (title.includes('[依赖') && (!deps || !split(deps[1]).length)) errors.push(issue('GROUP_SYNTAX', line, title, '写成 [依赖: N]'));
      group = { id, line, title, requires: deps ? split(deps[1]) : [], members: [] };
      groups.set(id, group);
    }
    if (node.type !== 'listItem' || node.checked == null) return;
    const body = node.children.filter((p) => p.type === 'paragraph').map((p) => mdText(p)).join('\n');
    if (!group) {
      if (!groups.has('')) groups.set('', { id: '', title: '任务', requires: [], members: [] });
      group = groups.get('');
    }
    const id = group.id ? body.match(/^(\d+\.\d+)\s+\S/)?.[1] : body.match(/^(\d+)\.\s+\S/)?.[1];
    if (!id || (group.id && !id.startsWith(group.id + '.'))) {
      errors.push(issue('TASK_ID', line, body.split('\n')[0], '使用 N. 描述，分组时在 ## N. 下使用 N.M 描述'));
      return;
    }
    if (tasks.has(id)) errors.push(issue('TASK_DUPLICATE', line, `任务 ${id} 重复`, '使用唯一的任务编号'));
    const title = body.split('\n')[0].slice(id.length + 1).trim();
    // 开发验收工具本身时也可能引用这些命令，交给执行者核实，保留原有调度。
    if (/\bpublishable\b|\bcheck\b[^\n]*?--run\b/.test(body)) {
      warnings.push(issue('ACCEPTANCE_TASK', line, id + ' 可能依赖整体验收', '核对任务能否独立验证。将本变更的最终检查和发布状态移到复选框外的「验证」段'));
    }
    tasks.set(id, { id, title, group: group.id, line, done: node.checked, ...taskFields(id, line, body, errors) });
    group.members.push(id);
  });
  if (!tasks.size) errors.push(issue('TASKS_EMPTY', 1, '没有可执行的任务', '写出 - [ ] 1. 任务描述'));
  for (const g of groups.values()) if (!g.members.length) errors.push(issue('GROUP_EMPTY', g.line, `组 ${g.id} 没有任务`, '补齐组内任务或删除该组'));
  return { groups, tasks, errors, warnings };
}

// 可派发的一批：前置组全部完成、组内前置任务完成，且「文件：」与同批已选任务无路径重叠（相同或互为父子目录）
// 路径比较忽略大小写，按大小写不敏感的文件系统保守判断
export function schedule(plan) {
  const ready = [];
  const blocked = [];
  const occupied = new Map();
  for (const task of plan.tasks.values()) {
    if (task.done) continue;
    const groups = plan.groups.get(task.group).requires.filter((id) => !groupDone(plan, id));
    const tasks = task.requires.filter((id) => !plan.tasks.get(id).done);
    // 只有文件边界和依赖都明确时才有并行依据。
    const names = task.canBatch ? task.files.map((f) => f.normalize('NFC').toLowerCase()) : ['*'];
    const conflicts = new Set();
    for (const name of names) {
      for (const [used, id] of occupied) if (name === '*' || used === '*' || name === used || name.startsWith(used + '/') || used.startsWith(name + '/')) conflicts.add(id);
    }
    if (groups.length || tasks.length || conflicts.size) {
      blocked.push({ id: task.id, groups, tasks, conflicts: [...conflicts] });
      continue;
    }
    for (const name of names) occupied.set(name, task.id);
    ready.push(task.id);
  }
  return { ready, blocked };
}

const inside = (dir, file) => file.startsWith(dir + path.sep);

// 从包内定位实现规范的增量合并工具。
function defaultImplspecDir() {
  const sibling = path.resolve(import.meta.dirname, '../../truss-implspec');
  return existsSync(path.join(sibling, 'scripts/merge-unit-spec.mjs')) ? sibling : '';
}

// 归档将变更目录移深一层（changes/<name> -> changes/archive/YYYY-MM-DD-<name>），基于 Markdown AST 重写变更内非 plan.md 的相对路径链接
export function rewriteArchivedLinks(oldDir, newDir, scopeDirs = []) {
  const resolvedOld = path.resolve(oldDir);
  const resolvedNew = path.resolve(newDir);
  const scopes = scopeDirs.map((d) => path.resolve(d));
  let rewritten = 0;
  for (const rel of globSync('**/*.md', { cwd: resolvedNew }).sort()) {
    if (rel === 'plan.md') continue;
    const file = path.join(resolvedNew, rel);
    const source = readFileSync(file, 'utf8');
    const oldFileDir = path.dirname(path.join(resolvedOld, rel));
    const newFileDir = path.dirname(file);
    const edits = [];
    visit(markdown.parse(source), (node) => {
      if ((node.type !== 'link' && node.type !== 'definition') || !node.url || !node.position) return;
      const rawUrl = node.url;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(rawUrl)) return;
      const hashIdx = rawUrl.indexOf('#');
      const filePart = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
      const hashPart = hashIdx >= 0 ? rawUrl.slice(hashIdx) : '';
      if (!filePart) return;
      const decoded = decodeURI(filePart);
      const beforeTarget = path.resolve(oldFileDir, decoded);
      const afterTarget = path.resolve(newFileDir, decoded);
      if (beforeTarget === resolvedNew || inside(resolvedNew, beforeTarget)) return;
      if (!scopes.some((d) => inside(d, beforeTarget))) return;
      if (!existsSync(beforeTarget) || existsSync(afterTarget)) return;
      const nextFilePart = encodeURI(path.relative(newFileDir, beforeTarget).split(path.sep).join('/'));
      const nextUrl = nextFilePart + hashPart;
      if (nextUrl === rawUrl) return;
      const start = node.position.start.offset;
      const end = node.position.end.offset;
      const snippet = source.slice(start, end);
      const needle = node.type === 'link' ? `(${rawUrl}` : rawUrl;
      const idx = snippet.lastIndexOf(needle);
      if (idx < 0) return;
      const urlStart = start + idx + (node.type === 'link' ? 1 : 0);
      edits.push({ from: urlStart, to: urlStart + rawUrl.length, text: nextUrl });
    });
    if (!edits.length) continue;
    edits.sort((a, b) => b.from - a.from);
    let updated = source;
    for (const e of edits) updated = updated.slice(0, e.from) + e.text + updated.slice(e.to);
    writeFileSync(file, updated);
    rewritten += edits.length;
  }
  return rewritten;
}

// 引用文档的锚点索引：Markdown 按标题或正文片段匹配锚点文字，原型按画面编号 data-scene
// 活跃变更的增量规范先与主规范合并；已归档变更的增量已并入主规范，按原文读取
async function loadDocument(file, archived, implspecDir) {
  const source = readFileSync(file, 'utf8');
  if (file.endsWith('.html')) {
    const tree = unified().use(rehypeParse).parse(source);
    const selector = path.basename(file) === 'prototype.html' ? '#scenes [data-scene]' : '[data-scene]';
    const scenes = selectAll(selector, tree).map((n) => n.properties.dataScene);
    return { scenes, count: (anchor) => scenes.filter((id) => id === anchor).length };
  }
  let md = source;
  let nodes = markdown.parse(md).children;
  const title = nodes.find((n) => n.type === 'heading' && n.depth === 1);
  if (!archived && path.basename(file) === 'spec.md' && title && mdText(title).trimEnd().endsWith('（增量）')) {
    const script = implspecDir && path.resolve(implspecDir, 'scripts/merge-unit-spec.mjs');
    if (!script || !existsSync(script)) return { error: '请用 --implspec-dir 指定含 scripts/merge-unit-spec.mjs 的 truss-implspec 技能目录' };
    const { findBaseSpec, mergeSpec } = await import(pathToFileURL(script));
    const dir = path.dirname(file);
    const hits = await findBaseSpec(dir, path.basename(dir));
    if (hits.length !== 1) return { error: `增量规范需要唯一的主规范，找到 ${hits.length} 份` };
    const merged = mergeSpec(readFileSync(hits[0], 'utf8'), source);
    if (!merged.ok) return { error: merged.errors.map((e) => e.message).join('、') };
    md = merged.md;
    nodes = markdown.parse(md).children;
  }
  const cases = nodes.filter((n) => n.type === 'heading').map((n) => mdText(n).match(/^(TC-[\w.-]+?)(?=[:：\s]|$)/)?.[1]).filter(Boolean);
  const texts = [];
  visit({ type: 'root', children: nodes }, (n) => {
    if (n.position && ['heading', 'paragraph', 'tableCell', 'listItem', 'code', 'inlineCode'].includes(n.type)) {
      texts.push(mdText(n), md.slice(n.position.start.offset, n.position.end.offset));
    }
  });
  return {
    cases,
    count: (anchor) => {
      const boundary = new RegExp('(?<![\\w.-])' + RegExp.escape(anchor) + '(?![\\w.-])');
      return texts.some((t) => boundary.test(t)) ? 1 : 0;
    },
  };
}

// 引用只能指向变更目录或主规范 specs 下的文件；用例引用必须命中 testcase.md 中唯一的用例标题
async function checkReferences(dir, tasks, errors, implspecDir) {
  const parent = path.dirname(dir);
  const archived = path.basename(parent) === 'archive' && path.basename(path.dirname(parent)) === 'changes';
  const changes = archived ? path.dirname(parent) : parent;
  const root = path.dirname(changes);
  const allowed = [dir];
  if (path.basename(changes) === 'changes') {
    allowed.push(path.join(root, 'specs'));
  }
  const testcase = path.join(dir, 'testcase.md');
  const docs = new Map();
  const linkedCases = new Set();
  const linkedScenes = new Map();
  const reported = new Set();
  for (const task of tasks.values()) {
    for (const { file, anchor } of task.refs) {
      const fail = (code, message, fix) => errors.push(issue(code, task.line, `${task.id} 引用 ${file} :: "${anchor}"：${message}`, fix));
      // 归档保留任务原文；指向主规范的相对路径按移动前的目录深度解析。
      const original = path.resolve(changes, path.basename(dir), file);
      const target = archived && inside(path.join(root, 'specs'), original) ? original : path.resolve(dir, file);
      if (path.isAbsolute(file) || !allowed.some((d) => inside(d, target))) {
        fail('REF_SCOPE', '超出变更目录与主规范范围', '使用相对变更目录的路径');
        continue;
      }
      if (!existsSync(target) || !statSync(target).isFile()) {
        fail('REF_FILE', '找不到引用文件', '核对相对变更目录的路径');
        continue;
      }
      const real = realpathSync(target);
      if (!allowed.filter((d) => existsSync(d)).some((d) => inside(realpathSync(d), real))) {
        fail('REF_SCOPE', '链接指向范围外的文件', '引用变更目录或主规范中的真实文件');
        continue;
      }
      if (!docs.has(real)) docs.set(real, await loadDocument(real, archived, implspecDir));
      const doc = docs.get(real);
      if (doc.error) {
        if (!reported.has(real)) errors.push({ code: 'REF_DELTA', where: file, message: `${task.id} 等任务引用的增量规范无法与主规范合并：${doc.error}`, fix: '用 merge-unit-spec.mjs 核对并修正该增量' });
        reported.add(real);
        continue;
      }
      if (target === testcase && anchor.startsWith('TC-')) {
        if (doc.cases.filter((id) => id === anchor).length !== 1) fail('REF_CASE', '没有唯一的用例明细标题', '核对 testcase.md 中的详细用例标题');
        else linkedCases.add(anchor);
        continue;
      }
      const hits = doc.count(anchor);
      if (!hits) fail('REF_ANCHOR', '文件中找不到锚点', '改用规范中实际存在的编号、标题或画面编号');
      else if (file.endsWith('.html') && hits > 1) fail('SCENE_DUPLICATE', '原型中画面编号重复', '核对原型构建结果');
      else if (doc.scenes) {
        if (!linkedScenes.has(real)) linkedScenes.set(real, new Set());
        linkedScenes.get(real).add(anchor);
      }
    }
  }
  const result = {};
  if (existsSync(testcase)) {
    const { cases } = docs.get(realpathSync(testcase)) ?? (await loadDocument(testcase, archived));
    result.coverage = { total: cases.length, referenced: linkedCases.size, unmapped: cases.filter((id) => !linkedCases.has(id)) };
  }
  // 按单元分别核对，两个页面可以使用相同的画面编号。
  const sceneCoverage = [];
  for (const file of globSync('units/*/prototype.html', { cwd: dir }).sort()) {
    const real = realpathSync(path.join(dir, file));
    if (!inside(realpathSync(dir), real) || !statSync(real).isFile()) {
      errors.push({ code: 'REF_SCOPE', where: file, message: '原型路径无效', fix: '核对单元目录中的原型文件' });
      continue;
    }
    const { scenes } = docs.get(real) ?? await loadDocument(real, archived);
    const refs = linkedScenes.get(real);
    const unmapped = scenes.filter((id) => !refs?.has(id));
    sceneCoverage.push({ file: file.split(path.sep).join('/'), total: scenes.length, referenced: scenes.length - unmapped.length, unmapped });
  }
  if (sceneCoverage.length) result.sceneCoverage = sceneCoverage;
  return result;
}

export async function checkPlan(changeDir, implspecDir) {
  const resolvedImplspec = implspecDir === undefined ? defaultImplspecDir() : implspecDir;
  const dir = path.resolve(changeDir);
  const file = path.join(dir, 'plan.md');
  if (!existsSync(file)) {
    return { ok: false, step: 'plan', change: path.basename(dir), errors: [{ code: 'FILE_MISSING', where: file, message: '文件不存在', fix: '按计划示例编写 plan.md' }] };
  }
  const plan = parsePlan(readFileSync(file, 'utf8'));
  const { errors } = plan;
  checkDependencies(plan.groups, errors, false);
  checkDependencies(plan.tasks, errors, true);
  if (!errors.some((e) => e.code.startsWith('DEPENDENCY_'))) checkProgress(plan, errors);
  const coverage = await checkReferences(dir, plan.tasks, errors, resolvedImplspec);
  const tasks = [...plan.tasks.values()];
  const result = {
    ok: errors.length === 0,
    step: 'plan',
    change: path.basename(dir),
    total: tasks.length,
    tasks,
    done: tasks.filter((t) => t.done).length,
    groups: [...plan.groups.values()].map((g) => ({ id: g.id, title: g.title, requires: g.requires, tasks: g.members, done: groupDone(plan, g.id) })),
    ...coverage,
    warnings: plan.warnings,
    errors,
  };
  return errors.length ? result : { ...result, ...schedule(plan) };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const { values, positionals: [dir] } = parseArgs({ allowPositionals: true, options: { 'implspec-dir': { type: 'string' } } });
  if (!dir) {
    console.log(JSON.stringify({ ok: false, step: 'plan', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少变更目录参数', fix: '用法：node check-plan.mjs <变更目录>' }] }, null, 2));
    process.exit(1);
  }
  const result = await checkPlan(dir, values['implspec-dir']);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
