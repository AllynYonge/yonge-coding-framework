import { existsSync, globSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import GithubSlugger from 'github-slugger';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';
import { readSpecIndex } from '../../pmcoder-write-implspec/scripts/spec-index.mjs';

// 用法：node check-specs.mjs [--root <工作区目录>]
// 基于 Markdown AST 校验 specs 与 changes/archive 下的站内链接、锚点以及功能索引与变更索引的一致性。
const markdown = unified().use(remarkParse).use(remarkGfm);
const lineOf = (node) => node.position?.start.line ?? 1;

function collectHeadings(file) {
  const tree = markdown.parse(readFileSync(file, 'utf8'));
  const slugger = new GithubSlugger();
  const anchors = new Set();
  const h2Titles = new Set();
  visit(tree, 'heading', (node) => {
    const text = mdText(node).trim();
    const slug = slugger.slug(text);
    anchors.add(slug);
    anchors.add(slug.toLowerCase());
    if (node.depth === 2) h2Titles.add(text);
  });
  return { tree, anchors, h2Titles };
}

export function checkSpecs(rootDir = process.env.PMCODER_ROOT || 'openspec') {
  const root = path.resolve(rootDir);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    return {
      ok: false,
      step: 'check-specs',
      root: rootDir,
      stats: { filesChecked: 0, linksChecked: 0, modules: 0, units: 0, changelogs: 0 },
      errors: [{ code: 'ROOT_MISSING', where: rootDir, message: '工作区目录不存在', fix: '核对 --root 或 PMCODER_ROOT 参数' }],
    };
  }

  const errors = [];
  const docCache = new Map();
  const loadDoc = (absPath) => {
    const key = realpathSync(absPath);
    if (!docCache.has(key)) docCache.set(key, collectHeadings(key));
    return docCache.get(key);
  };

  const scanPatterns = ['specs/**/*.md', 'changes/archive/**/*.md'];
  const files = scanPatterns.flatMap((pattern) =>
    globSync(pattern, { cwd: root }).map((rel) => ({ rel: rel.split(path.sep).join('/'), abs: path.join(root, rel) })),
  ).sort((a, b) => a.rel.localeCompare(b.rel));

  let linksChecked = 0;
  for (const { rel, abs } of files) {
    const { tree } = loadDoc(abs);
    visit(tree, (node) => {
      if ((node.type !== 'link' && node.type !== 'definition') || !node.url) return;
      const rawUrl = node.url.trim();
      if (!rawUrl || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(rawUrl)) return;
      linksChecked += 1;
      try {
        decodeURI(rawUrl);
      } catch {
        errors.push({ code: 'INVALID_LINK_ENCODING', where: rel + ':' + lineOf(node), message: '链接编码无效：' + rawUrl, fix: '修正百分号编码后重新运行校验' });
        return;
      }
      const hashIdx = rawUrl.indexOf('#');
      const filePart = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
      const hashPart = hashIdx >= 0 ? rawUrl.slice(hashIdx + 1) : '';
      const targetPath = filePart
        ? (filePart.startsWith('/') ? path.resolve(root, filePart.slice(1)) : path.resolve(path.dirname(abs), decodeURI(filePart)))
        : abs;
      if (!existsSync(targetPath)) {
        errors.push({
          code: 'BROKEN_LINK',
          where: `${rel}:${lineOf(node)}`,
          message: `链接目标不存在：${rawUrl}`,
          fix: '修正相对路径或补齐目标文件',
        });
        return;
      }
      if (hashPart && statSync(targetPath).isFile() && targetPath.endsWith('.md')) {
        const decodedAnchor = decodeURIComponent(hashPart);
        const { anchors } = loadDoc(targetPath);
        if (!anchors.has(decodedAnchor) && !anchors.has(decodedAnchor.toLowerCase())) {
          errors.push({
            code: 'BROKEN_ANCHOR',
            where: `${rel}:${lineOf(node)}`,
            message: `目标文档中找不到锚点 #${decodedAnchor}（${rawUrl}）`,
            fix: '核对目标文档标题或修正锚点',
          });
        }
      }
    });
  }

  const catalog = readSpecIndex(root, file => loadDoc(file).tree);
  if (catalog) errors.push(...catalog.errors);
  let modules = catalog?.modules ?? 0;
  let units = catalog?.entries.size ?? 0;
  const featureIndexPath = path.join(root, 'specs/features/feature-index.md');
  if (!catalog && existsSync(featureIndexPath)) {
    const { tree } = loadDoc(featureIndexPath);
    let currentModule = '';
    const seenUnits = new Map();
    for (const node of tree.children) {
      if (node.type === 'heading' && node.depth === 2) {
        currentModule = mdText(node).trim();
        modules += 1;
        continue;
      }
      if (node.type === 'table' && currentModule) {
        const reqPath = path.join(root, 'specs/features', currentModule, 'requirement.md');
        const reqTitles = existsSync(reqPath) ? loadDoc(reqPath).h2Titles : null;
        for (const row of node.children.slice(1)) {
          const unitId = mdText(row.children[0] ?? '').trim();
          if (!unitId) continue;
          units += 1;
          if (seenUnits.has(unitId)) {
            errors.push({
              code: 'UNIT_DUPLICATE',
              where: `specs/features/feature-index.md:${lineOf(row)}`,
              message: `实现单元 ${unitId} 在功能索引中重复登记`,
              fix: '保留唯一所属模块并删除重复行',
            });
          } else {
            seenUnits.set(unitId, currentModule);
          }
          if (!reqTitles || !reqTitles.has(unitId)) {
            errors.push({
              code: 'UNIT_REQUIREMENT_MISSING',
              where: `specs/features/${currentModule}/requirement.md`,
              message: `模块 ${currentModule} 的 requirement.md 缺少 ## ${unitId} 章节`,
              fix: `在 specs/features/${currentModule}/requirement.md 中补齐 ## ${unitId}`,
            });
          }
        }
      }
    }
  }

  let changelogs = 0;
  const seenChanges = new Set();
  for (const { rel, abs } of files) {
    if (!rel.startsWith('specs/')) continue;
    const { tree } = loadDoc(abs);
    for (const node of tree.children) {
      if (node.type !== 'table') continue;
      const columns = node.children[0].children.map(cell => mdText(cell).trim());
      const nameColumn = columns.indexOf('变更名称');
      if (nameColumn < 0 || !columns.includes('日期')) continue;
      for (const row of node.children.slice(1)) {
        const changeName = mdText(row.children[nameColumn] ?? '').trim();
        if (!changeName) continue;
        changelogs += 1;
        if (seenChanges.has(changeName)) {
          errors.push({
            code: 'CHANGELOG_DUPLICATE',
            where: rel + ':' + lineOf(row),
            message: `变更 ${changeName} 在变更索引中重复登记`,
            fix: '删除重复的变更索引行',
          });
        } else {
          seenChanges.add(changeName);
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    step: 'check-specs',
    root: rootDir,
    stats: { filesChecked: files.length, linksChecked, modules, units, changelogs },
    errors,
  };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { root: { type: 'string' } } });
  const result = checkSpecs(values.root ?? process.env.PMCODER_ROOT ?? 'openspec');
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
