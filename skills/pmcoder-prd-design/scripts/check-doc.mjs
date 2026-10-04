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

// ---------- 1. [待确认] 残留 ----------
const openIdx = prose.findIndex((l) => /^#{2,3}\s.*开放问题/.test(l.text));
for (const l of lines.map((t, i) => ({ text: t, no: i + 1 })))
  if (l.text.includes('[待确认')) fail(l.no, '文档出现 [待确认]');
if (openIdx >= 0) fail(prose[openIdx].no, '文档不应包含「开放问题」章节');

// ---------- 2. 章节编号固定 ----------
// 编号以模板骨架为准：被裁剪的章节或小节留空编号，后面的编号不前移。
// 下游技能按固定编号（第五章、5.1、5.6）读取文档，重新编号会让它们读错章节。
const CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const CHAPTERS = ['需求概览', '业务能力全景', '核心业务状态与规则', '各能力详述', '功能拆解与架构方案', '风险事项'];
const FIXED = {
  '1.1': '项目背景',
  '1.2': '需求矩阵',
  '1.3': '版本范围与边界',
  '1.4': '成功指标',
  '1.5': '用户旅程',
  '2.1': '能力清单',
  '2.2': '能力间关系',
  '2.3': '术语表',
  '5.1': '实现单元拆解',
  '5.2': '架构总览',
  '5.3': '数据实体概要',
  '5.4': '状态管理策略',
  '5.5': '页面架构与导航',
  '5.5.1': '全局页面框架',
  '5.5.2': '关键页面结构',
  '5.5.3': '视图导航拓扑',
  '5.6': '架构影响分析',
  '5.7': '设计决策',
  '6.1': '待验证技术前提',
};
// 第三章按实体逐个编号（3.1、3.2…），没有固定名称，在本章内连续编号
const SEQ_CHAPTERS = new Set([3]);
const cut = '；被裁剪的章节留空编号，后面的编号不前移';
let chapter = 0;
let sec = 0;
let sub = 0;
for (const l of prose) {
  const h2 = l.text.match(/^##\s+([一二三四五六七八九十]+)、\s*(.*)$/);
  if (h2) {
    const n = CN.indexOf(h2[1]) + 1;
    const name = CHAPTERS[n - 1];
    if (n <= chapter) fail(l.no, `章编号顺序错误：第${h2[1]}章出现在第${CN[chapter - 1]}章之后`);
    if (!name) fail(l.no, `模板中没有第${h2[1]}章`);
    else if (!h2[2].includes(name)) fail(l.no, `第${h2[1]}章应为「${name}」，实际「${h2[2].trim()}」${cut}`);
    chapter = n;
    sec = 0;
    sub = 0;
    continue;
  }
  const h3 = l.text.match(/^###\s+(?:\[[^\]]*\]\s*)?(\d+)\.(\d+)\s+(.*)$/);
  if (h3) {
    const [a, b] = [Number(h3[1]), Number(h3[2])];
    const key = `${a}.${b}`;
    if (a !== chapter) fail(l.no, `小节 ${key} 不属于所在的第${CN[chapter - 1] ?? '？'}章`);
    else if (b <= sec) fail(l.no, `小节编号顺序错误：${key} 出现在 ${a}.${sec} 之后`);
    else if (SEQ_CHAPTERS.has(a)) {
      if (b !== sec + 1) fail(l.no, `第${CN[a - 1]}章小节编号不连续：期望 ${a}.${sec + 1}，实际 ${key}`);
    } else if (FIXED[key]) {
      if (!h3[3].includes(FIXED[key])) fail(l.no, `${key} 应为「${FIXED[key]}」，实际「${h3[3].trim()}」${cut}`);
    } else warn(l.no, `模板中没有小节 ${key}，请确认是有意新增的小节`);
    sec = b;
    sub = 0;
    continue;
  }
  const h4 = l.text.match(/^####\s+(?:\[[^\]]*\]\s*)?(\d+)\.(\d+)\.(\d+)\s+(.*)$/);
  if (h4) {
    const [a, b, c] = h4.slice(1, 4).map(Number);
    const key = `${a}.${b}.${c}`;
    if (a !== chapter || b !== sec) fail(l.no, `子节 ${key} 不属于所在的 ${chapter}.${sec} 小节`);
    else if (c <= sub) fail(l.no, `子节编号顺序错误：${key} 出现在 ${a}.${b}.${sub} 之后`);
    else if (FIXED[key]) {
      if (!h4[4].includes(FIXED[key])) fail(l.no, `${key} 应为「${FIXED[key]}」，实际「${h4[4].trim()}」${cut}`);
    } else warn(l.no, `模板中没有子节 ${key}，请确认是有意新增的子节`);
    sub = c;
  }
  if (/^#{2,4}\s+\[(条件|叙事展开)/.test(l.text)) fail(l.no, '标题残留模板标记 [条件…] / [叙事展开]');
}

// ---------- 3. 能力清单 ↔ 能力详述 ↔ 实现单元拆解 ----------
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

// ---------- 4. 残留模板占位符（提示级） ----------
for (const l of prose) {
  const m = l.text.match(/\{[^{}\n]{1,24}\}/);
  if (m) warn(l.no, `疑似残留模板占位符：${m[0]}`);
}

// ---------- 5. 模糊词与行业用语（提示级） ----------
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
