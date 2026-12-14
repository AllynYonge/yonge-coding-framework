// 业务与方案设计文档的确定性检查，返回结构化 JSON 结果。

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { read, run } from './files.mjs';

const UNIT_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:view|service)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VAGUE = [
  ['部分情况', '写明具体是哪些情况'],
  ['适当', '写明具体的处理方式或数值'],
  ['尽量', '写明必须达到的结果，或允许不达到的条件'],
  ['尽可能', '写明必须达到的结果，或允许不达到的条件'],
  ['合理的', '写明判断标准'],
  ['等等', '列全，或写明范围'],
  ['对齐', '改用「一致」「达成共识」等具体说法'],
  ['落地', '改用「实现」「上线」「执行」等具体说法'],
  ['赋能', '写明具体提供了什么能力'],
  ['抓手', '写明具体的手段或入口'],
];

const cells = (line) => line.split('|').slice(1, -1).map((c) => c.trim());

export function checkProposal(raw, label = 'proposal.md') {
  const lines = raw.split(/\r?\n/);
  const errors = [];
  const warnings = [];
  const fail = (code, line, message, fix) => errors.push({ code, where: label + ':' + line, message, fix });
  const warn = (code, line, message, fix) => warnings.push({ code, where: label + ':' + line, message, fix });

  const inCode = [];
  let fence = false;
  for (const l of lines) {
    if (/^\s*(```|~~~)/.test(l)) {
      inCode.push(true);
      fence = !fence;
      continue;
    }
    inCode.push(fence);
  }
  const prose = lines.map((text, i) => ({ text, no: i + 1 })).filter((_, i) => !inCode[i]);

  for (const l of prose) {
    if (l.text.includes('[待确认')) fail('UNCONFIRMED', l.no, '文档出现 [待确认]', '补齐确认结论后移除标记');
    if (/^#{2,3}\s.*开放问题/.test(l.text)) fail('OPEN_QUESTIONS', l.no, '文档包含「开放问题」章节', '澄清后移入正文或删除章节');
    const placeholder = l.text.match(/\{[^{}\n]{1,24}\}/);
    if (placeholder) warn('PLACEHOLDER', l.no, '疑似残留模板占位符：' + placeholder[0], '替换为实际内容');
  }

  const caps = new Map();
  for (const l of prose) {
    const m = l.text.match(/^\|\s*(CAP-\d+)\s*\|/);
    if (m && !caps.has(m[1])) {
      const cols = cells(l.text);
      caps.set(m[1], { no: l.no, priority: cols[cols.length - 1] ?? '' });
    }
  }
  if (!caps.size) fail('CAPS_MISSING', 1, '未找到能力清单（以「| CAP-n |」开头的表格行）', '补充 2.1 能力清单表格');

  const details = new Map();
  for (let i = 0; i < prose.length; i++) {
    const m = prose[i].text.match(/^###\s+(CAP-\d+)/);
    if (!m) continue;
    let j = i + 1;
    while (j < prose.length && !/^#{2,3}\s/.test(prose[j].text)) j++;
    details.set(m[1], prose.slice(i, j).map((l) => l.text).join('\n'));
  }
  for (const [cap, info] of caps) {
    const detail = details.get(cap);
    if (!detail) {
      fail('CAP_DETAIL_MISSING', info.no, cap + ' 缺少能力详述（### ' + cap + '）', '在第四章补充对应能力详述');
      continue;
    }
    if (/P0|P1/.test(info.priority) && !/验收要点/.test(detail)) {
      fail('ACCEPTANCE_MISSING', info.no, cap + '（' + info.priority + '）缺少「验收要点」', '补充可观察的验收要点');
    }
  }

  const unitIdx = prose.findIndex((l) => /^###\s.*实现单元/.test(l.text));
  const covered = new Set();
  if (unitIdx < 0) {
    fail('UNITS_MISSING', 1, '缺少「实现单元」小节', '补充 5.1 实现单元表格');
  } else {
    for (let j = unitIdx + 1; j < prose.length && !/^#{2,3}\s/.test(prose[j].text); j++) {
      const t = prose[j].text;
      if (!t.startsWith('|') || /^\|\s*:?-{2,}/.test(t) || /实现单元 ID/.test(t)) continue;
      const [type, idCell, source] = cells(t);
      const id = (idCell ?? '').replace(/`/g, '');
      if (!['新增', '修改', '无'].includes(type)) fail('UNIT_TYPE', prose[j].no, '实现单元类型无效：' + type, '使用 新增、修改 或 无');
      if (type !== '无' && !UNIT_RE.test(id)) fail('UNIT_ID', prose[j].no, '实现单元 ID 不符合格式：' + id, '使用 {domain}-{view|service}-{feature}');
      for (const c of (source ?? '').match(/CAP-\d+/g) ?? []) covered.add(c);
    }
    for (const [cap, info] of caps) {
      if (!covered.has(cap)) fail('CAP_UNCOVERED', info.no, cap + ' 未被任何实现单元的「需求来源」引用', '在 5.1 实现单元表中关联 ' + cap);
    }
  }

  for (const l of prose) {
    for (const [word, hint] of VAGUE) {
      if (l.text.includes(word)) warn('VAGUE_WORD', l.no, '模糊词或行业用语「' + word + '」', hint);
    }
  }

  return { ok: errors.length === 0, capabilities: caps.size, covered: covered.size, errors, warnings };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , file] = process.argv;
  await run('check-doc', () => {
    if (!file) throw new Error('用法：node check-doc.mjs <文档路径>');
    return checkProposal(read(file), file);
  });
}
