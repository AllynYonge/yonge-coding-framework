#!/usr/bin/env node
// 业务与方案设计文档的确定性检查：只检查机器能判定的格式项，语义质量仍由质量自检负责。
// 用法：node check-doc.mjs <文档路径>
// 退出码：0 通过，1 有 FAIL，2 用法错误。

import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('用法：node check-doc.mjs <文档路径>');
  process.exit(2);
}

let raw;
try {
  raw = readFileSync(file, 'utf8');
} catch (e) {
  console.error(`无法读取文件：${file}（${e.code ?? e.message}）`);
  process.exit(2);
}

const lines = raw.split(/\r?\n/);
const fails = [];
const warns = [];
const fail = (line, msg) => fails.push(`L${line}: ${msg}`);
const warn = (line, msg) => warns.push(`L${line}: ${msg}`);

// 标记代码块内的行，后续检查跳过这些行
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
const prose = lines.map((l, i) => ({ text: l, no: i + 1 })).filter((_, i) => !inCode[i]);

// ---------- 1. 模板残留物 ----------
// [待确认] 和「开放问题」章节是阻断项；{占位符} 只提示，正文里可能有正当的花括号
const openIdx = prose.findIndex((l) => /^#{2,3}\s.*开放问题/.test(l.text));
for (const l of prose)
  if (l.text.includes('[待确认')) fail(l.no, '文档出现 [待确认]');
if (openIdx >= 0) fail(prose[openIdx].no, '文档不应包含「开放问题」章节');
for (const l of prose) {
  const m = l.text.match(/\{[^{}\n]{1,24}\}/);
  if (m) warn(l.no, `疑似残留模板占位符：${m[0]}`);
}

// ---------- 2. 能力清单 ↔ 能力详述 ↔ 实现单元拆解 ----------
const cells = (t) => t.split('|').slice(1, -1).map((c) => c.trim());
const caps = new Map(); // CAP-n -> { no, priority }
for (const l of prose) {
  const m = l.text.match(/^\|\s*(CAP-\d+)\s*\|/);
  if (m && !caps.has(m[1])) {
    const c = cells(l.text);
    caps.set(m[1], { no: l.no, priority: c[c.length - 1] });
  }
}
if (caps.size === 0) fail(1, '未找到能力清单（以「| CAP-n |」开头的表格行）');

// 能力详述：### CAP-n 标题到下一个 ###/## 标题之间的内容
const details = new Map();
for (let i = 0; i < prose.length; i++) {
  const m = prose[i].text.match(/^###\s+(CAP-\d+)/);
  if (!m) continue;
  let j = i + 1;
  while (j < prose.length && !/^#{2,3}\s/.test(prose[j].text)) j++;
  details.set(m[1], prose.slice(i, j).map((l) => l.text).join('\n'));
}
for (const [cap, info] of caps) {
  const d = details.get(cap);
  if (!d) {
    fail(info.no, `${cap} 在第四章没有对应的能力详述（### ${cap}：…）`);
    continue;
  }
  if (/P0|P1/.test(info.priority) && !/验收要点/.test(d)) fail(info.no, `${cap}（${info.priority}）的能力详述缺少「验收要点」`);
}

// 实现单元拆解表
const unitIdx = prose.findIndex((l) => /^###\s.*实现单元拆解/.test(l.text));
const UNIT_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*-(?:view|service)-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const covered = new Set();
if (unitIdx < 0) {
  fail(1, '缺少「实现单元拆解」小节');
} else {
  for (let j = unitIdx + 1; j < prose.length && !/^#{2,3}\s/.test(prose[j].text); j++) {
    const t = prose[j].text;
    if (!t.startsWith('|') || /^\|\s*:?-{2,}/.test(t) || /实现单元 ID/.test(t)) continue;
    const [type, idCell, source] = cells(t);
    const id = (idCell ?? '').replace(/`/g, '');
    if (!['新增', '修改', '无'].includes(type)) fail(prose[j].no, `实现单元类型应为 新增/修改/无，实际「${type}」`);
    if (type !== '无' && !UNIT_RE.test(id)) fail(prose[j].no, `实现单元 ID 不符合 {domain}-{view|service}-{feature}：「${id}」`);
    for (const c of (source ?? '').match(/CAP-\d+/g) ?? []) covered.add(c);
  }
  for (const [cap, info] of caps) if (!covered.has(cap)) fail(info.no, `${cap} 没有被任何实现单元的「需求来源」引用`);
}

// ---------- 3. 模糊词与行业用语（提示级） ----------
// 词表只在这里维护；SKILL.md「文档编写规范」只举例，不重复列全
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
for (const l of prose) {
  for (const [word, hint] of VAGUE)
    if (l.text.includes(word)) warn(l.no, `模糊词或行业用语「${word}」：${hint}`);
}

// ---------- 输出 ----------
console.log(`检查文件：${file}`);
console.log(`能力 ${caps.size} 个，实现单元覆盖 ${covered.size} 个能力`);
for (const f of fails) console.log(`FAIL ${f}`);
for (const w of warns) console.log(`WARN ${w}`);
console.log(fails.length ? `结果：${fails.length} 项 FAIL，${warns.length} 项 WARN` : `结果：通过（${warns.length} 项 WARN）`);
process.exit(fails.length ? 1 : 0);
