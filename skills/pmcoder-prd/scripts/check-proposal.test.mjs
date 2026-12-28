import assert from 'node:assert/strict';
import { globSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { checkProposal } from './check-proposal.mjs';

const archive = path.resolve(import.meta.dirname, '../../../examples/video-mixer/.pmcoder/changes/archive');

function withDoc(content, fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'prd-check-'));
  const file = path.join(dir, 'proposal.md');
  writeFileSync(file, content);
  try {
    return fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const validProposal = `# demo - 业务与方案设计文档

## 二、业务能力全景

### 2.1 能力清单

| 编号 | 能力名称 | 一句话描述 | 触发方式 | 时效预期 | 优先级 |
|---|---|---|---|---|---|
| FEAT-1 | 管理条目 | 创建与编辑条目 | 用户操作 | 即时 | P0 |

## 四、各能力详述

### FEAT-1：**管理条目**

#### 业务规则

- BR-01：名称不可为空。

#### 验收要点

- AC-01：提交空名称时提示错误，不创建条目（对应 FEAT-1/BR-01）

## 五、功能拆解与架构方案

### 5.1 实现单元

| 类型 | 实现单元 ID | 需求来源 | 变更说明 | 拆解说明 |
|---|---|---|---|---|
| 新增 | \`demo-view-list\` | FEAT-1 | 列表页 | 页面粒度 |
`;

test('视频混剪示例的两份归档 proposal.md 通过校验', () => {
  function archivedProposal(name) {
    const files = globSync('????-??-??-' + name + '/proposal.md', { cwd: archive });
    assert.equal(files.length, 1, name);
    return checkProposal(path.join(archive, files[0]));
  }
  const mvp = archivedProposal('local-video-mixer-mvp');
  assert.equal(mvp.ok, true, JSON.stringify(mvp.errors));
  assert.equal(mvp.template, 'proposal');
  assert.equal(mvp.stats.capabilities, 2);
  assert.equal(mvp.stats.units, 4);

  const rename = archivedProposal('project-rename-copy');
  assert.equal(rename.ok, true, JSON.stringify(rename.errors));
  assert.equal(rename.stats.capabilities, 2);
  assert.equal(rename.stats.units, 2);
});

test('最小完整 proposal 通过校验且自动识别模板', () => {
  const res = withDoc(validProposal, (f) => checkProposal(f));
  assert.equal(res.ok, true);
  assert.equal(res.template, 'proposal');
  assert.deepEqual(res.stats, { capabilities: 1, rules: 1, units: 1 });
});

test('拦截残留 HTML 注释、开放问题章节和待确认标记', () => {
  const doc = `${validProposal}\n<!-- TODO -->\n## 开放问题\n- 导出上限 [待确认: 待定]\n`;
  const res = withDoc(doc, (f) => checkProposal(f));
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  assert.equal(codes.has('TEMPLATE_COMMENT_REMAINING'), true);
  assert.equal(codes.has('FORBIDDEN_SECTION'), true);
  assert.equal(codes.has('UNCONFIRMED_MARKER'), true);
});

test('拦截重复能力、缺失详述、重复规则、缺失 P0 验收要点与非法单元', () => {
  const doc = `# bad - 业务与方案设计文档

### 2.1 能力清单

| 编号 | 能力名称 | 优先级 |
|---|---|---|
| FEAT-1 | 能力一 | P0 |
| FEAT-1 | 重复能力 | P1 |
| FEAT-2 | 能力二 | P0 |

## 四、各能力详述

### FEAT-1：**能力一**

#### 业务规则

- BR-01：规则一
- BR-01：规则重复

### FEAT-1：**重复详述**

## 五、功能拆解与架构方案

### 5.1 实现单元

| 类型 | 实现单元 ID | 需求来源 |
|---|---|---|
| 删除 | \`BadUnit\` | FEAT-1 |
`;
  const res = withDoc(doc, (f) => checkProposal(f));
  assert.equal(res.ok, false);
  const codes = new Set(res.errors.map((e) => e.code));
  for (const code of ['FEAT_DUPLICATE', 'FEAT_DETAIL_DUPLICATE', 'RULE_DUPLICATE', 'FEAT_DETAIL_MISSING', 'AC_MISSING', 'UNIT_TYPE_INVALID', 'UNIT_ID_INVALID', 'FEAT_UNMAPPED']) {
    assert.equal(codes.has(code), true, `expected ${code}, got ${[...codes]}`);
  }
});

test('检测模糊词并忽略代码块中的内容', () => {
  const doc = `${validProposal}\n请在合适时机提示用户。\n\n\`\`\`text\n[待确认: 代码示例中的文本]\n\`\`\`\n`;
  const res = withDoc(doc, (f) => checkProposal(f));
  assert.equal(res.ok, true);
  assert.equal(res.warnings.some((w) => w.code === 'VAGUE_WORD'), true);
});

test('product-brief 模板校验必需章节、拒绝多余章节并提示尖括号占位符', () => {
  const good = `# 示例产品\n\n## 层级说明\n1. 账号\n\n## 顶部结构\n1. 切换\n\n## 模块说明\n### 一级模块：首页\n目标：完成处理\n`;
  const bad = `# 示例产品\n\n## 层级说明\n1. 账号\n\n## 额外章节\n内容\n`;
  const placeholder = `# <产品名称>\n\n## 层级说明\n1. 账号\n\n## 顶部结构\n1. 切换\n\n## 模块说明\n### 一级模块：首页\n目标：完成处理\n`;
  assert.equal(withDoc(good, (f) => checkProposal(f)).ok, true);
  const badRes = withDoc(bad, (f) => checkProposal(f, 'product-brief'));
  assert.equal(badRes.ok, false);
  assert.equal(badRes.errors.some((e) => e.code === 'BRIEF_SECTION_EXTRA'), true);
  assert.equal(badRes.errors.some((e) => e.code === 'BRIEF_SECTION_MISSING'), true);
  const phRes = withDoc(placeholder, (f) => checkProposal(f, 'product-brief'));
  assert.equal(phRes.ok, true);
  assert.equal(phRes.warnings.some((w) => w.code === 'PLACEHOLDER_SUSPECTED' && w.message.includes('<产品名称>')), true);
});

test('仅保留必选契约核的 proposal 自动识别并校验 P0/P1 验收要点', () => {
  const baseCompact = `# demo - 业务与方案设计文档

## 二、业务能力全景

### 2.1 能力清单

| 编号 | 能力名称 | 一句话描述 | 触发方式 | 时效预期 | 优先级 |
|---|---|---|---|---|---|
| FEAT-1 | 调整排序 | 列表改为按更新时间倒序 | 用户操作 | 即时 | P0 |

## 四、各能力详述

### FEAT-1：**调整排序**

#### 业务规则

- BR-01：列表默认按更新时间倒序展示。

## 五、功能拆解与架构方案

### 5.1 实现单元

| 类型 | 实现单元 ID | 需求来源 | 变更说明 | 拆解说明 |
|---|---|---|---|---|
| 修改 | \`demo-view-list\` | FEAT-1 | 改动前：按名称排序<br>改动后：按更新时间倒序 | 已有页面 |
`;
  const missingAc = withDoc(baseCompact, (f) => checkProposal(f));
  assert.equal(missingAc.template, 'proposal');
  assert.equal(missingAc.ok, false);
  assert.equal(missingAc.errors.some((e) => e.code === 'AC_MISSING'), true);

  const withAc = baseCompact.replace(
    '- BR-01：列表默认按更新时间倒序展示。',
    '- BR-01：列表默认按更新时间倒序展示。\n\n#### 验收要点\n\n- AC-01：打开列表页时条目按更新时间倒序展示（对应 FEAT-1/BR-01）',
  );
  const passRes = withDoc(withAc, (f) => checkProposal(f));
  assert.equal(passRes.template, 'proposal');
  assert.equal(passRes.ok, true, JSON.stringify(passRes.errors));
});

test('实现单元表支持 module 类型单元 ID', () => {
  const withModule = validProposal.replace(
    '| 新增 | `demo-view-list` | FEAT-1 | 列表页 | 页面粒度 |',
    '| 新增 | `demo-view-list` | FEAT-1 | 列表页 | 页面粒度 |\n| 新增 | `parser-module-markdown` | FEAT-1 | 解析器模块 | 能力模块粒度 |',
  );
  const res = withDoc(withModule, (f) => checkProposal(f));
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.stats.units, 2);
});

test('拦截标题残留条件标记与空壳章节，放行含子标题的父级章节', () => {
  const bad = `${validProposal}
### [条件：存在领域专有术语] 2.3 术语表

| 术语 | 定义 |
|---|---|

### [叙事展开] 1.1 项目背景

## 六、风险事项

N/A

#### 约束与依赖

- 无
`;
  const badRes = withDoc(bad, (f) => checkProposal(f));
  assert.equal(badRes.ok, false);
  assert.equal(badRes.errors.filter((e) => e.code === 'TEMPLATE_CONDITION_REMAINING').length, 2);
  assert.equal(badRes.errors.filter((e) => e.code === 'EMPTY_SECTION').length, 4);

  const validWithTechPremiseOnly = `${validProposal}
## 六、风险事项

### 6.1 待验证技术前提

| # | 技术前提 | 维度 | 关联能力 | 不成立时对方案的影响 |
|---|---|---|---|---|
| T-1 | 我们认为本地解析器在 10MB 输入下可在 200ms 内完成 | 性能与规模 | FEAT-1 | 需改为后台异步解析 |
`;
  const passRes = withDoc(validWithTechPremiseOnly, (f) => checkProposal(f));
  assert.equal(passRes.ok, true, JSON.stringify(passRes.errors));
});
