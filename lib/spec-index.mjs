import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { toString as mdText } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';

const markdown = unified().use(remarkParse).use(remarkGfm);
const parseFile = file => markdown.parse(readFileSync(file, 'utf8'));
const text = cell => mdText(cell).trim();

function localFile(dir, cell, extension) {
  const links = [];
  if (cell) visit(cell, 'link', node => links.push(node.url));
  if (links.length !== 1) return null;
  const [url] = links;
  if (path.isAbsolute(url) || /[:?#]/.test(url) || !url.endsWith(extension)) return null;
  let decoded;
  try {
    decoded = decodeURI(url);
  } catch {
    return { error: 'INVALID_ENCODING', url };
  }
  const file = path.resolve(dir, decoded);
  if (!file.startsWith(dir + path.sep) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  return realpathSync(file).startsWith(realpathSync(dir) + path.sep) ? { file } : null;
}

// 只在入口文件缺失时交给原有布局处理。索引中的业务分组不参与路径计算。
export function readSpecIndex(root, load = parseFile) {
  const dir = path.resolve(root, 'specs');
  const index = path.join(dir, 'index.md');
  if (!existsSync(index)) return null;
  const entries = new Map();
  const errors = [];
  const owners = new Map();
  const groups = new Set();
  const fail = (node, code, message, fix) => errors.push({ code, where: index + ':' + node.position.start.line, message, fix });
  let group = '';
  for (const node of load(index).children) {
    if (node.type === 'heading') group = text(node);
    if (node.type !== 'table') continue;
    const [header, ...rows] = node.children;
    const columns = header.children.map(text).map(name => name === '实现单元 ID' ? '单元 ID' : name);
    if (!columns.includes('单元 ID') && !columns.includes('主规范')) continue;
    if (!columns.includes('单元 ID') || !columns.includes('主规范') || new Set(columns).size !== columns.length) {
      fail(header, 'INDEX_COLUMNS', '单元表列缺失或重复', '使用唯一的单元 ID 和主规范列');
      continue;
    }
    groups.add(group);
    for (const row of rows) {
      const cell = name => row.children[columns.indexOf(name)];
      const value = name => cell(name) ? text(cell(name)) : '';
      const id = value('单元 ID');
      const inferredType = id.match(/-(view|service|module)-/)?.[1];
      const declaredType = columns.includes('类型') ? value('类型') : '';
      const type = declaredType || inferredType;
      const status = columns.includes('状态') ? value('状态') : 'active';
      if (!id || !['view', 'service', 'module'].includes(type) || !/^(active|deprecated|replaced-by:\S+)$/.test(status)) {
        fail(row, 'UNIT_INVALID', '无效单元 ' + id, '核对单元 ID、类型和状态');
        continue;
      }
      if (declaredType && inferredType && declaredType !== inferredType) {
        fail(row, 'UNIT_TYPE_CONFLICT', id + ' 的显式类型与 ID 类型冲突', '让类型列与单元 ID 中的 view、service 或 module 一致');
      }
      if (entries.has(id)) {
        fail(row, 'UNIT_DUPLICATE', '重复登记 ' + id, '每个单元 ID 只登记一次');
        continue;
      }
      const specRef = localFile(dir, cell('主规范'), '.md');
      if (specRef?.error) fail(row, specRef.error, id + ' 的主规范链接编码无效', '修正百分号编码后再登记');
      const specPath = specRef?.file ?? null;
      const entry = { id, type, status, specPath };
      entries.set(id, entry);
      if (!specPath || specPath === index) {
        fail(row, 'UNIT_BASE', id + ' 主规范无效', '直链 specs 内一份已存在的 Markdown 主规范');
        continue;
      }
      const title = load(specPath).children.find(child => child.type === 'heading' && child.depth === 1);
      if (!title || !text(title).split(/[^a-zA-Z0-9-]+/).includes(id) || text(title).endsWith('（增量）')) {
        fail(row, 'UNIT_TITLE', id + ' 与主规范标题不符', '核对完整主规范的一级标题和单元 ID');
      }
      if (type === 'view') {
        if (['', '—', '-'].includes(value('原型'))) {
          entry.protoPath = specPath.slice(0, -3) + '.html';
        } else {
          const protoRef = localFile(dir, cell('原型'), '.html');
          if (protoRef?.error) fail(row, protoRef.error, id + ' 的原型链接编码无效', '修正百分号编码后再登记');
          entry.protoPath = protoRef?.file ?? null;
          if (!entry.protoPath) fail(row, 'UNIT_PROTO', id + ' 原型无效', '链接到库内已有 HTML 原型');
        }
      }
      for (const file of [specPath, entry.protoPath]) {
        if (!file) continue;
        const key = existsSync(file) ? realpathSync(file) : file;
        if (!key.startsWith(realpathSync(dir) + path.sep) && existsSync(file)) {
          fail(row, 'UNIT_LINK', file + ' 超出规范库', '使用库内文件');
        }
        if (owners.has(key)) fail(row, 'UNIT_DUPLICATE', id + ' 与 ' + owners.get(key) + ' 共用 ' + file, '为各单元分别登记文件');
        owners.set(key, id);
      }
    }
  }
  return { index, entries, errors, modules: groups.size };
}
