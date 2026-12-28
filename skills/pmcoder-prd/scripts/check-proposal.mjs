import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import { toString as mdText } from 'mdast-util-to-string';
import { visit } from 'unist-util-visit';

// 用法：node check-proposal.mjs <文档路径> [--template auto|proposal|product-brief]
// 基于 Markdown AST 校验业务与方案设计文档的确定性结构、编号覆盖与残留标记。
const markdown = unified().use(remarkParse).use(remarkGfm);
const rules = JSON.parse(readFileSync(path.join(import.meta.dirname, 'proposal-rules.json'), 'utf8'));
const unitIdRe = new RegExp(rules.unitIdPattern);
const briefSections = new Set(['层级说明', '顶部结构', '模块说明']);
const emptySectionPlaceholders = new Set(rules.emptySectionPlaceholders);

const lineOf = (node) => node.position?.start.line ?? 1;
const item = (code, file, line, message, fix) => ({ code, where: `${path.basename(file)}:${line}`, message, fix });

function detectTemplate(tree, requested) {
  if (requested && requested !== 'auto') return requested;
  const h1 = tree.children.find((n) => n.type === 'heading' && n.depth === 1);
  const title = h1 ? mdText(h1) : '';
  if (title.includes('产品解决方案')) return 'product-brief';
  const h2s = tree.children.filter((n) => n.type === 'heading' && n.depth === 2).map((n) => mdText(n).trim());
  if (h2s.length > 0 && h2s.every((t) => briefSections.has(t))) return 'product-brief';
  return 'proposal';
}

export function checkProposal(filePath, templateOpt = 'auto') {
  const file = path.resolve(filePath);
  if (!existsSync(file)) {
    return {
      ok: false,
      step: 'check-proposal',
      file: filePath,
      template: templateOpt,
      stats: { capabilities: 0, rules: 0, units: 0 },
      errors: [{ code: 'FILE_MISSING', where: filePath, message: '文档不存在', fix: '传入已生成的文档路径' }],
      warnings: [],
    };
  }

  const source = readFileSync(file, 'utf8');
  const tree = markdown.parse(source);
  const template = detectTemplate(tree, templateOpt);
  const errors = [];
  const warnings = [];

  // 通用 AST 检查：残留 HTML 注释、禁用章节、待确认标记、占位符与模糊词
  visit(tree, (node) => {
    const line = lineOf(node);
    if (node.type === 'html' && /<!--[\s\S]*?-->/.test(node.value)) {
      errors.push(item('TEMPLATE_COMMENT_REMAINING', file, line, '文档中残留模板 HTML 注释', '替换为实际内容或删除注释'));
    }
    if (node.type === 'heading' && node.depth <= 4) {
      const text = mdText(node).trim();
      if (node.depth <= 3) {
        for (const forbidden of rules.forbiddenHeadings) {
          if (text.includes(forbidden)) {
            errors.push(item('FORBIDDEN_SECTION', file, line, `包含禁止出现的章节「${forbidden}」`, '将未决事项澄清收敛或转入风险事项后删除该章节'));
          }
        }
      }
      for (const marker of rules.headingConditionMarkers) {
        if (text.includes(marker)) {
          errors.push(item('TEMPLATE_CONDITION_REMAINING', file, line, `标题残留模板条件或叙事标记「${marker}」`, '输出文档时移除 [条件：…] 与 [叙事展开] 标记，未命中的章节整节省略'));
        }
      }
    }
    if (node.type === 'text') {
      for (const marker of rules.blockingMarkers) {
        if (node.value.includes(marker)) {
          errors.push(item('UNCONFIRMED_MARKER', file, line, `存在未消解的确认标记「${marker}」`, '完成澄清确认并替换为确定表述'));
        }
      }
      const placeholder = node.value.match(/\{[^{}\s]{1,24}\}|<[\u4e00-\u9fff][^>\n]{0,40}>/);
      if (placeholder) {
        warnings.push(item('PLACEHOLDER_SUSPECTED', file, line, `疑似未替换的模板占位符：${placeholder[0]}`, '确认并替换为实际业务内容'));
      }
      for (const [word, hint] of rules.vagueWords) {
        if (node.value.includes(word)) {
          warnings.push(item('VAGUE_WORD', file, line, `正文出现模糊词「${word}」`, hint));
        }
      }
    }
  });

  // 空壳章节检查：拦截无子标题且无正文的章节、仅有表头的空表章节与占位词占坑章节
  for (let i = 0; i < tree.children.length; i += 1) {
    const node = tree.children[i];
    if (node.type !== 'heading' || node.depth < 2 || node.depth > 4) continue;
    const title = mdText(node).trim();
    const contentNodes = [];
    let j = i + 1;
    while (j < tree.children.length && tree.children[j].type !== 'heading') {
      const child = tree.children[j];
      if (child.type !== 'thematicBreak' && child.type !== 'html') {
        contentNodes.push(child);
      }
      j += 1;
    }
    const nextHeading = j < tree.children.length ? tree.children[j] : null;
    if (contentNodes.length === 0) {
      if (!nextHeading || nextHeading.depth <= node.depth) {
        errors.push(item('EMPTY_SECTION', file, lineOf(node), `章节「${title}」无实质内容`, '补充实际业务内容，或整节省略该可选章节'));
      }
      continue;
    }
    if (contentNodes.every((n) => n.type === 'table' && n.children.length <= 1)) {
      errors.push(item('EMPTY_SECTION', file, lineOf(node), `章节「${title}」表格缺少数据行`, '补充实际数据行，或整节省略该可选章节'));
      continue;
    }
    if (contentNodes.every((n) => n.type === 'paragraph' || n.type === 'list' || n.type === 'blockquote')) {
      const bodyText = contentNodes.map((n) => mdText(n).trim()).filter(Boolean).join('\n').trim();
      if (!bodyText || emptySectionPlaceholders.has(bodyText)) {
        errors.push(item('EMPTY_SECTION', file, lineOf(node), `章节「${title}」仅填写占位词「${bodyText || '空'}」`, '无实质内容的可选章节应整节省略，禁止填写占位词占坑'));
      }
    }
  }

  if (template === 'product-brief') {
    const h2Nodes = tree.children.filter((n) => n.type === 'heading' && n.depth === 2);
    const seen = new Set();
    for (const h of h2Nodes) {
      const title = mdText(h).trim();
      seen.add(title);
      if (!briefSections.has(title)) {
        errors.push(item('BRIEF_SECTION_EXTRA', file, lineOf(h), `产品方案模板不允许出现章节「${title}」`, '只保留「层级说明」「顶部结构」「模块说明」三个二级章节'));
      }
    }
    for (const req of briefSections) {
      if (!seen.has(req)) {
        errors.push(item('BRIEF_SECTION_MISSING', file, 1, `缺少必需章节「${req}」`, `补齐 ## ${req} 章节`));
      }
    }
    return {
      ok: errors.length === 0,
      step: 'check-proposal',
      file: filePath,
      template,
      stats: { capabilities: 0, rules: 0, units: 0 },
      errors,
      warnings,
    };
  }

  // proposal 结构校验
  const featTable = new Map();
  const featDetails = new Map();
  let rulesCount = 0;
  let unitsCount = 0;

  let currentFeat = null;
  let currentFeatDepth = 0;
  let unitSectionDepth = 0;
  let unitTableFound = false;
  const mappedFeats = new Set();

  for (const node of tree.children) {
    const line = lineOf(node);

    if (node.type === 'heading') {
      const text = mdText(node).trim();
      if (unitSectionDepth && node.depth <= unitSectionDepth) {
        unitSectionDepth = 0;
      }
      if (currentFeat && node.depth <= currentFeatDepth) {
        currentFeat = null;
        currentFeatDepth = 0;
      }

      if (node.depth <= 3) {
        const featMatch = text.match(/^(FEAT-\d+)(?=[:：\s]|$)/);
        if (featMatch) {
          const featId = featMatch[1];
          if (featDetails.has(featId)) {
            errors.push(item('FEAT_DETAIL_DUPLICATE', file, line, `能力详述 ${featId} 重复定义`, '合并或修正能力编号'));
          } else {
            featDetails.set(featId, { line, hasAcHeading: false, hasAcItem: false, rules: new Set() });
          }
          currentFeat = featId;
          currentFeatDepth = node.depth;
          continue;
        }
        if (text.includes('实现单元')) {
          unitSectionDepth = node.depth;
          continue;
        }
      }

      if (currentFeat && node.depth === currentFeatDepth + 1 && text.includes('验收要点')) {
        featDetails.get(currentFeat).hasAcHeading = true;
      }
      continue;
    }

    if (currentFeat) {
      const detail = featDetails.get(currentFeat);
      visit(node, 'listItem', (li) => {
        const firstPara = li.children.find((c) => c.type === 'paragraph');
        if (!firstPara) return;
        const text = mdText(firstPara).trim();
        const brMatch = text.match(/^(BR-\d+)[：:]/);
        if (brMatch) {
          const brId = brMatch[1];
          if (detail.rules.has(brId)) {
            errors.push(item('RULE_DUPLICATE', file, lineOf(li), `${currentFeat} 下业务规则 ${brId} 重复`, '使用连续唯一的 BR 编号'));
          } else {
            detail.rules.add(brId);
            rulesCount += 1;
          }
        }
        if (/^AC-\d+[：:]/.test(text)) {
          detail.hasAcItem = true;
        }
      });
    }

    if (node.type === 'table') {
      const rows = node.children.slice(1);
      if (unitSectionDepth && !unitTableFound) {
        unitTableFound = true;
        for (const row of rows) {
          const rowLine = lineOf(row);
          const cells = row.children.map((c) => mdText(c).trim());
          const [unitType = '', unitId = '', sources = ''] = cells;
          if (!rules.unitTypes.includes(unitType)) {
            errors.push(item('UNIT_TYPE_INVALID', file, rowLine, `实现单元类型「${unitType}」无效`, `类型须为 ${rules.unitTypes.join(' / ')}`));
          }
          for (const m of sources.matchAll(/FEAT-\d+/g)) mappedFeats.add(m[0]);
          if (unitType !== '无') {
            unitsCount += 1;
            if (!unitIdRe.test(unitId)) {
              errors.push(item('UNIT_ID_INVALID', file, rowLine, `实现单元 ID「${unitId}」不符合命名规范`, '使用 {domain}-{view|service|module}-{feature} 全小写中划线格式'));
            }
          }
        }
        continue;
      }

      const featRows = rows.filter((r) => /^FEAT-\d+$/.test(mdText(r.children[0] ?? '').trim()));
      if (featRows.length > 0) {
        for (const row of featRows) {
          const rowLine = lineOf(row);
          const featId = mdText(row.children[0]).trim();
          const priority = mdText(row.children.at(-1) ?? '').trim();
          if (featTable.has(featId)) {
            errors.push(item('FEAT_DUPLICATE', file, rowLine, `能力清单中 ${featId} 重复`, '保持能力编号唯一'));
          } else {
            featTable.set(featId, { priority, line: rowLine });
          }
        }
      }
    }
  }

  if (featTable.size === 0) {
    errors.push(item('FEAT_TABLE_MISSING', file, 1, '缺少包含 FEAT-x 行的能力清单表', '补齐 2.1 能力清单表格'));
  }

  for (const [featId, info] of featTable) {
    const detail = featDetails.get(featId);
    if (!detail) {
      errors.push(item('FEAT_DETAIL_MISSING', file, info.line, `能力 ${featId} 缺少第四章能力详述`, `在第四章补齐 ### ${featId} 详述`));
      continue;
    }
    if (/^P[01]$/i.test(info.priority) && (!detail.hasAcHeading || !detail.hasAcItem)) {
      errors.push(item('AC_MISSING', file, detail.line, `${info.priority} 能力 ${featId} 缺少验收要点或 AC-xx 条目`, `在 ${featId} 下补齐 #### 验收要点 及可观察的 AC-xx 条目`));
    }
  }

  if (!unitTableFound) {
    errors.push(item('UNIT_TABLE_MISSING', file, 1, '缺少 5.1 实现单元表', '补齐 5.1 实现单元章节与表格'));
  } else {
    for (const [featId, info] of featTable) {
      if (!mappedFeats.has(featId)) {
        errors.push(item('FEAT_UNMAPPED', file, info.line, `能力 ${featId} 未被 5.1 实现单元表覆盖`, '在 5.1 实现单元表的需求来源列补充该能力'));
      }
    }
  }

  return {
    ok: errors.length === 0,
    step: 'check-proposal',
    file: filePath,
    template,
    stats: { capabilities: featTable.size, rules: rulesCount, units: unitsCount },
    errors,
    warnings,
  };
}

if (process.argv[1] && realpathSync(path.resolve(process.argv[1])) === fileURLToPath(import.meta.url)) {
  const { values, positionals: [docPath] } = parseArgs({
    allowPositionals: true,
    options: { template: { type: 'string', default: 'auto' } },
  });
  if (!docPath) {
    console.log(JSON.stringify({ ok: false, step: 'check-proposal', errors: [{ code: 'ARG_MISSING', where: 'argv', message: '缺少文档路径参数', fix: '用法：node check-proposal.mjs <文档路径> [--template auto|proposal|product-brief]' }] }, null, 2));
    process.exit(1);
  }
  const result = checkProposal(docPath, values.template);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
}
