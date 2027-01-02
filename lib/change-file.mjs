import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Document, isMap, parse, parseDocument } from 'yaml';
import { digest, fail, inside, save } from './project.mjs';

export function normalizedDigest(value) {
  return digest(JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
      : item));
}

// 保留开头的分隔符，让解析器在原文件坐标系中报告位置。
function frontmatter(file, raw) {
  const header = /^\uFEFF?---[ \t]*\r?\n[\s\S]*?^(?=---[ \t]*\r?$|\.\.\.[ \t]*\r?$)/m.exec(raw);
  if (header?.index !== 0) fail('YAML', file + ':1:1', '用独占一行的 --- 包围 YAML 头部');
  const source = header[0];
  const document = parseDocument(source, { keepSourceTokens: true });
  const error = document.errors[0];
  if (error) {
    const { line, col } = error.linePos[0];
    fail('YAML', file + ':' + line + ':' + col + ' ' + error.message, '检查该位置及上一行的缩进、冒号、引号和括号配对');
  }
  if (!isMap(document.contents)) fail('YAML', file + ':2:1', '将变更字段写成 YAML 键值映射');
  const tail = raw.slice(source.length);
  const body = tail.replace(/^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/, '');
  return { document, source, tail, body };
}

export function readFields(file) {
  const raw = readFileSync(file, 'utf8');
  const { document, body } = frontmatter(file, raw);
  const fields = document.toJS();
  if (!Object.hasOwn(fields, 'artifacts') && !Object.hasOwn(fields, 'autoSchema')) {
    const legacy = inside(path.dirname(file), 'artifacts.yaml');
    if (existsSync(legacy)) fields[fields.auto ? 'autoSchema' : 'artifacts'] = parse(readFileSync(legacy, 'utf8'));
  }
  return { ...fields, file, body, revision: digest(raw) };
}

export function createChange(file, fields) {
  save(file, '---\n' + new Document(fields).toString() + '---\n');
}

export function updateFields(file, patch) {
  const raw = readFileSync(file, 'utf8');
  const { document, source, tail } = frontmatter(file, raw);
  const fields = document.toJS();
  const map = document.contents;
  const indent = ' '.repeat(map.srcToken.indent);
  const edits = [];
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  for (const [key, value] of Object.entries(patch)) {
    if (isDeepStrictEqual(fields[key], value)) continue;
    const pair = map.items.find(item => item.key.value === key);
    let start = pair ? pair.key.range[0] - indent.length : source.length;
    let end = pair?.value.range[2] ?? source.length;
    if (map.flow) {
      // 行内映射只替换值，新增项放在左花括号之后，保留原有分隔符和注释。
      if (value === undefined) {
        const comma = pair.srcToken.start.find(token => token.type === 'comma');
        start = comma?.offset ?? pair.key.range[0];
        end = comma ? pair.value.range[1] : map.items[1]?.key.range[0] ?? pair.value.range[1];
        edits.push({ start, end, text: '' });
      } else {
        const field = new Document(value);
        const text = field.toString({ collectionStyle: 'flow', lineWidth: 0 }).trimEnd();
        const offset = map.range[0] + 1;
        edits.push(pair ? { start: pair.value.range[0], end: pair.value.range[1], text }
          : { start: offset, end: offset, text: key + ': ' + text + (map.items.length ? ', ' : '') });
      }
      continue;
    }
    if (value === undefined) {
      document.delete(key);
      edits.push({ start, end, text: '' });
      continue;
    }
    const node = document.createNode(value);
    if (pair) {
      node.commentBefore = pair.value.commentBefore;
      node.comment = pair.value.comment;
    }
    document.set(key, node);
    // 仅序列化目标键。整份文档转字符串会折叠连续空行并调整未改字段的缩进。
    const field = new Document({});
    field.set(key, node);
    const text = field.toString().replace(/^(?=.)/gm, indent).replaceAll('\n', newline);
    edits.push({ start, end, text });
  }
  if (!edits.length) return;
  let result = source;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    result = result.slice(0, start) + text + result.slice(end);
  }
  save(file, result + tail);
}
